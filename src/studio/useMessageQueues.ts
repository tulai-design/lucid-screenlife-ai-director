import { productionLock } from './runFence';
import { workspaceKey } from './demoConfig';
import { listRecoveryRuns } from './runRecovery';
import type { WorkspaceAction } from './workspaceActions';
import { useEffect, useRef } from 'react';
import { STUDIO_STORAGE_NAMESPACE } from '../branding';
import type { ModelProfile, RoleSettings } from '../director/agentProtocol';
import type { DirectorSkill } from '../director/capabilities';
import { supportedEffort } from '../director/modelReasoning';
import { isSupportedAsset, MAX_PROJECT_ASSET_BYTES } from '../director/projectAssets';
import type { StageFraming, VideoExportOptions } from '../director/stageApi';
import { bundledAgentAssets, runDirectorConversation } from './directorRun';
import {
  MAX_CHAT_MESSAGE_LENGTH, canPassCheckpoint, interruptedRoundId, nextQueuedMessage, prioritizeQueuedMessage, putQueuedMessage,
  removeQueuedMessage, reorderQueuedMessages,
  type ChatScope, type QueuePause, type QueuedChatMessage, type QueuedReasoning,
} from './messageQueue';
import type { ComposerMessage } from '@/components/kokonutui/ai-composer';
import type { DirectorRunOutcome, useDirectorRuns } from './useDirectorRuns';
import type { useStudioProjects } from './useStudioProjects';

interface Inputs {
  projects: ReturnType<typeof useStudioProjects>;
  runs: ReturnType<typeof useDirectorRuns>;
  profiles: ModelProfile[];
  modelsAvailable: boolean;
  roles: RoleSettings;
  onWorkspace: WorkspaceAction;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  framing: StageFraming;
  videoExport?: VideoExportOptions;
}

async function withQueueLock(id: string, run: () => Promise<void>) {
  if (!navigator.locks) return run();
  await navigator.locks.request(workspaceKey(`${STUDIO_STORAGE_NAMESPACE}:message-queue:${id}`), { ifAvailable: true }, async lock => {
    if (lock) await run();
  });
}

type RunningRound = Promise<DirectorRunOutcome | void>;

function modelProblem(profiles: ModelProfile[], id: string, reasoning?: QueuedReasoning) {
  const profile = profiles.find(item => item.id === id);
  if (!profile?.configured) return '待发消息选用的模型未连接，请在模型设置中连接后继续。';
  if (reasoning && reasoning !== 'default' && !supportedEffort(profile, reasoning)) {
    return '待发消息的思考档位已不可用，请在模型设置中恢复配置，或重新添加这条消息。';
  }
}

export function useMessageQueues(input: Inputs) {
  const current = useRef(input);
  current.current = input;
  const drains = useRef(new Map<string, { controller: AbortController; wake: boolean }>());

  useEffect(() => {
    const active = drains.current;
    return () => {
      for (const { controller } of active.values()) controller.abort();
      active.clear();
    };
  }, []);

  function schedule(scope: ChatScope, wake = false, round?: RunningRound) {
    const running = drains.current.get(scope.id);
    if (running) { running.wake ||= wake; return; }
    const controller = new AbortController();
    const state = { controller, wake: false };
    drains.current.set(scope.id, state);
    void withQueueLock(scope.id, () => drain(scope, controller.signal, round)).catch((error: unknown) => {
      if (!controller.signal.aborted) current.current.runs.reportError(scope.id, error instanceof Error ? error.message : '无法读取待发消息');
    }).finally(() => {
      if (drains.current.get(scope.id) !== state) return;
      drains.current.delete(scope.id);
      if (state.wake && !controller.signal.aborted) schedule(scope);
    });
  }

  async function drain(scope: ChatScope, signal: AbortSignal, pendingRound?: RunningRound) {
    while (!signal.aborted) {
      const { projects, runs } = current.current;
      const currentRound = await (runs.wait(scope.id) ?? pendingRound);
      pendingRound = undefined;
      if (signal.aborted) return;
      if(navigator.locks){const locks=await navigator.locks.query();if(locks.held?.some(lock=>lock.name===productionLock(scope.projectId,scope.episodeId)))return;}
      const snapshot = await projects.readQueuedConversation(scope);
      if (signal.aborted) return;
      const { chat, episode, project, assets, resources, episodes } = snapshot;
      const blocked = (await listRecoveryRuns(scope.projectId)).some(record => record.episodeId === scope.episodeId &&
        ['running', 'paused', 'failed'].includes(record.status) && !canPassCheckpoint(chat, record));
      if (blocked) {
        if(chat.messageQueue?.items.length&&!chat.messageQueue.paused)await projects.updateMessageQueue(scope,queue=>({...queue,paused:'interrupted'}));
        return;
      }
      const interrupted = chat.messageQueue?.activeId ?? interruptedRoundId(chat);
      if (interrupted) {
        await projects.finishQueuedMessage(scope, interrupted, 'interrupted');
        if (!chat.messageQueue?.items.length) return;
        continue;
      }
      if (currentRound && currentRound.status !== 'completed' && chat.messageQueue?.items.length && !chat.messageQueue.paused && !chat.messageQueue.immediateId) {
        await projects.updateMessageQueue(scope, queue => queue.immediateId || !queue.items.length ? queue
          : { ...queue, paused: currentRound.status === 'failed' ? 'failed' : 'stopped' });
        return;
      }
      const entry = nextQueuedMessage(chat, episode);
      if (!entry || !current.current.modelsAvailable) return;
      const { profiles, roles, framing, videoExport, skills, disabledSkills, onWorkspace } = current.current;
      const reason = modelProblem(profiles, entry.model, entry.reasoningEffort);
      if (reason) {
        await projects.updateMessageQueue(scope, queue => ({ ...queue, paused: 'failed' }));
        runs.reportError(scope.id, reason);
        return;
      }
      const episodeNumbers = new Map(episodes.map(item => [item.id, item.number]));
      const manuscriptEpisodes = new Map(current.current.projects.chatSummaries.flatMap(thread => {
        const number = episodeNumbers.get(thread.episodeId);
        return number === undefined ? [] : [[thread.id, number] as const];
      }));
      if (signal.aborted) return;
      const flight = runs.start(scope.id, (runSignal, publish) => runDirectorConversation(entry, {
        chatId:scope.id, project, episode, assets, bundled: bundledAgentAssets(project), resources, manuscriptEpisodes, framing, videoExport,
        roles, skills, disabledSkills, onWorkspace, reasoningEffort: entry.reasoningEffort,
        tulaiTerms: entry.tulaiTerms,
        onAddFiles: files => projects.addFiles(scope.projectId, files),
        onGeneratedImage: image => projects.addGeneratedImage(scope.projectId, image),
        onSaveManuscript: (messageId, saveId, draft) => projects.saveManuscript(scope.projectId, scope.id, messageId, saveId, draft),
        onCommit: change => projects.commitChat(scope.projectId, scope.id, change),
      }, runSignal, publish, {
        entry, begin: (prepare, startSignal) => projects.beginQueuedMessage(scope.projectId, scope.id, entry, episode, prepare, startSignal),
      }));
      if (!flight) continue;
      const outcome = await flight;
      if (signal.aborted) return;
      const pause: QueuePause | undefined = outcome?.status === 'failed' ? 'failed' : outcome?.status === 'stopped' ? 'stopped' : undefined;
      if (outcome?.sent) await projects.finishQueuedMessage(scope, entry.id, pause);
      else if (pause) await projects.updateMessageQueue(scope, queue => {
        if (!queue.items.length || (queue.immediateId && queue.immediateId !== entry.id)) return queue;
        return { ...queue, paused: pause };
      });
    }
  }

  useEffect(() => {
    for (const chat of input.projects.chats) {
      const episode = input.projects.episodes.find(item => item.id === chat.episodeId);
      if (episode && (chat.messageQueue?.activeId || nextQueuedMessage(chat, episode))) schedule(chat);
    }
  }, [input.projects.chats, input.projects.episodes, input.modelsAvailable, input.profiles]);

  async function enqueue(scope: ChatScope, message: ComposerMessage, reasoningEffort: QueuedReasoning | undefined, immediate: boolean,
    tulaiTerms?: QueuedChatMessage['tulaiTerms']) {
    if (message.text.trim().length > MAX_CHAT_MESSAGE_LENGTH) throw new Error(`每条群聊消息最多 ${MAX_CHAT_MESSAGE_LENGTH} 字符。`);
    const { profiles, projects, runs } = current.current;
    const problem = modelProblem(profiles, message.model, reasoningEffort);
    if (problem) throw new Error(problem);
    if (message.sources.filter(source => source.kind === 'file' || source.kind === 'web').length + message.files.length > 6) {
      throw new Error('一条消息最多引用 6 项项目资源');
    }
    for (const file of message.files) {
      if (!isSupportedAsset(file.type) || !file.size || file.size > MAX_PROJECT_ASSET_BYTES) throw new Error(`请检查 ${file.name} 的格式和大小。`);
    }
    const entry = { ...message, tulaiTerms, id: crypto.randomUUID(), version: 0, reasoningEffort,
      sources: message.sources.map(({ image: _image, ...source }) => source) };
    const running = runs.wait(scope.id);
    await projects.updateMessageQueue(scope, queue => putQueuedMessage(queue, entry, immediate));
    if (immediate && running) runs.stop(scope.id, running);
    schedule(scope, true, running);
  }

  async function sendNow(scope: ChatScope, id: string) {
    const { projects, profiles, runs } = current.current;
    const running = runs.wait(scope.id);
    let picked = false;
    await projects.updateMessageQueue(scope, queue => {
      const item = queue.items.find(entry => entry.id === id);
      if (!item) return queue;
      const problem = modelProblem(profiles, item.model, item.reasoningEffort);
      if (problem) throw new Error(problem);
      picked = true;
      return prioritizeQueuedMessage(queue, id);
    });
    if (!picked) return;
    if (running) runs.stop(scope.id, running);
    schedule(scope, true);
  }

  async function stop(scope: ChatScope) {
    const { projects, runs } = current.current;
    const running = runs.wait(scope.id);
    if (!running) return;
    try {
      await projects.updateMessageQueue(scope, queue => queue.items.length ? { ...queue, paused: 'stopped', immediateId: undefined } : queue);
    } finally {
      runs.stop(scope.id, running);
    }
  }

  async function resume(scope: ChatScope) {
    await current.current.projects.updateMessageQueue(scope, queue => ({ ...queue, paused: undefined }));
    schedule(scope, true);
  }

  return {
    enqueue, sendNow, stop, resume,
    remove: (scope: ChatScope, id: string) => current.current.projects.updateMessageQueue(scope, queue => removeQueuedMessage(queue, id)),
    reorder: (scope: ChatScope, ids: readonly string[]) => current.current.projects.updateMessageQueue(scope, queue => reorderQueuedMessages(queue, ids)),
    edit(scope: ChatScope, id: string, text: string, sources: ComposerMessage['sources']) {
      if (text.length > MAX_CHAT_MESSAGE_LENGTH) throw new Error(`每条群聊消息最多 ${MAX_CHAT_MESSAGE_LENGTH} 字符。`);
      return current.current.projects.updateMessageQueue(scope, queue => ({ ...queue,
        items: queue.items.map(item => item.id === id ? { ...item, text, sources, version: item.version + 1 } : item),
      }));
    },
  };
}
