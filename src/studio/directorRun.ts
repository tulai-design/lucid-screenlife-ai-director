import type { ComposerMessage } from '@/components/kokonutui/ai-composer';
import {
  AGENT_ASSET_CATALOG_LIMIT, MANUSCRIPT_CATALOG_LIMIT, MANUSCRIPT_REASON_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES, isSpecialistRole,
  type AgentAsset, type AgentMessage, type GeneratedImage, type ManuscriptDraft, type ManuscriptSaveResult, type RoleSettings, type SpecialistRole,
} from '../director/agentProtocol';
import { LOCAL_SKILL_ID, type DirectorSkill } from '../director/capabilities';
import type { FramePreset, VideoExportOptions } from '../director/stageApi';
import { loadBundledImage, prepareAgentAsset, requestDirector, submitManuscriptSave, submitStageCheck, submitVideoExportReceipt, type DirectorUpdate } from './agentClient';
import { startChatVideoExport, updateChatVideoExport } from './chatVideoExport';
import { checkStagePlayback } from './checkStagePlayback';
import {
  MAX_CHAT_TITLE_LENGTH, NEW_CHAT_TITLE, type ManuscriptResource, type ProjectAsset, type ProjectMessage, type ProjectResource, type ProjectVideoExport,
  type StageCheckSnapshot, type StudioChat, type StudioEpisode, type StudioProject,
} from './projectStore';
import type { DirectorRunProgress } from './useDirectorRuns';

const STREAM_PAINT_INTERVAL = 32;
const STREAM_SAVE_INTERVAL = 550;

export type BundledAgentAsset = Omit<AgentAsset, 'image'> & { src: string };

interface DirectorRunContext {
  project: StudioProject;
  episode: StudioEpisode;
  assets: ProjectAsset[];
  bundled: ReadonlyMap<string, BundledAgentAsset>;
  resources: ProjectResource[];
  manuscriptEpisodes: ReadonlyMap<string, number>;
  framePreset: FramePreset;
  videoExport?: VideoExportOptions;
  roles: RoleSettings;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  onAddFiles(files: File[]): Promise<ProjectAsset[]>;
  onGeneratedImage(image: GeneratedImage): Promise<ProjectAsset>;
  onSaveManuscript(messageId: string, saveId: string, draft: ManuscriptDraft): Promise<ManuscriptResource>;
  onCommit(change: (stored: StudioChat) => StudioChat): Promise<StudioChat>;
}

export function joinedMessage(id: string, member: SpecialistRole, invitedBy: 'owner' | 'director'): ProjectMessage {
  return { id, role: 'system', member, text: `${invitedBy === 'owner' ? '你' : '导演'}邀请了${STUDIO_ROLES[member].name}加入群聊` };
}

export function invitedMembers(messages: Iterable<ProjectMessage>) {
  const members: SpecialistRole[] = [];
  for (const message of messages) if (message.role === 'system' && isSpecialistRole(message.member)) members.push(message.member);
  return members;
}

function localReference(asset: ProjectAsset) {
  return { ref: `asset:${asset.id}`, name: asset.name, type: asset.type, file: asset.file };
}

export function attachImage(message: ProjectMessage, asset: ProjectAsset) {
  const { ref, name, type } = localReference(asset);
  const attachments = message.attachments ?? [];
  if (attachments.some(item => typeof item !== 'string' && item.ref === ref)) return message;
  return { ...message, attachments: [...attachments, { ref, name, type }] };
}

export function mergeMessages(stored: ProjectMessage[], live: ReadonlyMap<string, ProjectMessage>) {
  const known = new Set(stored.map(message => message.id));
  const invited = new Set(invitedMembers(stored));
  const messages = stored.map(message => message.replyStatus === 'streaming' ? live.get(message.id) ?? message : message);
  for (const message of live.values()) {
    if (known.has(message.id)) continue;
    if (message.role === 'system' && isSpecialistRole(message.member)) {
      if (invited.has(message.member)) continue;
      invited.add(message.member);
    }
    messages.push(message);
  }
  return messages;
}

export async function runDirectorConversation(message: ComposerMessage, context: DirectorRunContext, stopSignal: AbortSignal, publish: (progress: DirectorRunProgress) => void) {
  const {
    project, episode, assets, bundled, resources, manuscriptEpisodes, framePreset, videoExport, roles, skills, disabledSkills,
    onAddFiles, onGeneratedImage, onSaveManuscript, onCommit,
  } = context;
  const browserTools = new AbortController();
  const signal = AbortSignal.any([stopSignal, browserTools.signal]);
  const run = new Map<string, ProjectMessage>();
  const stageLibrary = new Map(assets.map(asset => [asset.id, asset]));
  const checkScripts = new Map<string, StageCheckSnapshot>();
  let paintTimer: number | undefined;
  let saveTimer: number | undefined;
  let checkpointed = false;
  let finished = false;
  const base = episode;
  const roundId = crypto.randomUUID();
  let sent = false;
  let error = '';

  function showRun() {
    if (!signal.aborted) publish({ roundId, liveMessages: new Map(run) });
  }

  function persist() {
    const snapshot = new Map(run);
    return onCommit(stored => ({
      ...stored,
      messages: mergeMessages(stored.messages, snapshot),
      members: [...new Set([...stored.members, ...invitedMembers(snapshot.values())])],
    }));
  }

  function receive(update: DirectorUpdate) {
    const current = run.get(update.id);
    switch (update.type) {
      case 'member-joined':
        run.set(update.id, joinedMessage(update.id, update.member, update.invitedBy));
        break;
      case 'message-start':
        run.set(update.id, { id: update.id, member: update.member, role: 'assistant', modelLabel: update.modelLabel, task: update.task,
          assignedBy: update.assignedBy, receives: update.receives, roundId, startedAt: Date.now(), text: '', replyStatus: 'streaming' });
        break;
      case 'text-delta':
        if (current) run.set(update.id, { ...current, text: current.text + update.delta });
        break;
      case 'tool': {
        if (!current) break;
        const tools = new Map(current.tools?.map(tool => [tool.id, tool]));
        const tool = update.tool;
        const stageCheckSnapshot = tool.stageCheckId ? checkScripts.get(tool.stageCheckId) : undefined;
        const time = Date.now();
        tools.set(tool.id, { ...tool, stageCheckSnapshot, startedAt: tools.get(tool.id)?.startedAt ?? time,
          endedAt: tool.state === 'running' ? undefined : time });
        run.set(update.id, { ...current, tools: [...tools.values()] });
        break;
      }
      case 'generated-image':
        return onGeneratedImage(update.image).then(asset => {
          stageLibrary.set(asset.id, asset);
          const reply = run.get(update.id);
          if (!reply || signal.aborted) return;
          run.set(update.id, attachImage(reply, asset));
          showRun();
          void persist().catch(() => {});
        });
      case 'save-manuscript':
        return (async () => {
          let outcome: ManuscriptSaveResult;
          try {
            if (!current) throw new Error('当前群聊未收到原稿来源');
            await persist();
            signal.throwIfAborted();
            const resource = await onSaveManuscript(update.id, update.saveId, update.draft);
            outcome = { saved: true, id: resource.id, title: resource.title, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT), episodeNumber: base.number };
          } catch (failure) {
            signal.throwIfAborted();
            outcome = { saved: false, error: failure instanceof Error && failure.message.trim() ? failure.message.slice(0, 500) : '浏览器保存原稿失败' };
          }
          await submitManuscriptSave(update.saveId, outcome, signal);
        })();
      case 'manuscript-proposal':
        if (current?.member === 'director') {
          run.set(update.id, { ...current, manuscriptProposal: {
            ...update.proposal, episodeId: base.id, previousId: base.selectedManuscriptId ?? null, status: 'pending',
          } });
        }
        break;
      case 'stage-check-script':
        checkScripts.set(update.checkId, { script: update.script, scene: update.scene });
        break;
      case 'stage-check': {
        const { script, scene, checkId } = update.check;
        checkScripts.set(checkId, { script, scene });
        return checkStagePlayback(update.check, { baseUrl: project.baseUrl, library: stageLibrary, preset: framePreset }, signal)
          .then(report => submitStageCheck(checkId, report, signal));
      }
      case 'video-export': {
        if (!current) break;
        const record: ProjectVideoExport = {
          requestId: update.requestId, options: update.options, revision: base.revision,
          status: update.autoStart ? 'submitting' : 'approval',
        };
        run.set(update.id, { ...current, videoExport: record });
        showRun();
        if (!update.autoStart) break;
        return (async () => {
          await persist();
          const receipt = await startChatVideoExport(project, episode, record, async result => {
            const reply = run.get(update.id);
            if (reply) run.set(update.id, updateChatVideoExport(reply, record.requestId, result));
            showRun();
            if (signal.aborted) {
              await onCommit(stored => ({
                ...stored, messages: stored.messages.map(message => message.id === update.id
                  ? updateChatVideoExport(message, record.requestId, result) : message),
              }));
            } else await persist();
          }, signal);
          if (!signal.aborted) await submitVideoExportReceipt(record.requestId, receipt, signal);
        })();
      }
      case 'reasoning-delta':
      case 'reasoning-end': {
        if (!current) break;
        const thoughts = new Map(current.thoughts?.map(thought => [thought.step, thought]));
        const previous = thoughts.get(update.step);
        if (update.type === 'reasoning-delta') {
          thoughts.set(update.step, { step: update.step, text: (previous?.text ?? '') + update.delta });
        } else if (previous) {
          thoughts.set(update.step, { ...previous, durationMs: update.durationMs });
        }
        run.set(update.id, { ...current, thoughts: [...thoughts.values()] });
        break;
      }
      case 'message-end':
        if (current) run.set(update.id, { ...current, endedAt: Date.now(), replyStatus: undefined, text: update.text ?? current.text, failure: update.failure,
          proposal: update.proposal && {
            ...update.proposal, before: base.script, baseRevision: base.revision, episodeId: base.id,
            manuscriptId: base.selectedManuscriptId ?? null, status: 'pending', exportAfterApply: update.exportAfterApply,
          } });
        break;
    }
    if (paintTimer === undefined) paintTimer = window.setTimeout(() => {
      paintTimer = undefined;
      showRun();
    }, STREAM_PAINT_INTERVAL);
    if (!checkpointed || update.type === 'member-joined' || update.type === 'message-end') {
      checkpointed = true;
      window.clearTimeout(saveTimer);
      saveTimer = undefined;
      void persist().catch(() => {});
    } else if (saveTimer === undefined) saveTimer = window.setTimeout(() => {
      saveTimer = undefined;
      void persist().catch(() => {});
    }, STREAM_SAVE_INTERVAL);
  }

  function cancelTimers() {
    window.clearTimeout(paintTimer);
    window.clearTimeout(saveTimer);
  }

  try {
    const mentions = message.sources.flatMap(source => {
      const member = source.id.startsWith('member:') ? source.id.slice('member:'.length) : undefined;
      return isSpecialistRole(member) ? [member] : [];
    });
    const selected = message.sources.filter(source => source.kind === 'file');
    const selectedResearch = message.sources.filter(source => source.kind === 'web');
    if (selected.length + selectedResearch.length + message.files.length > 6) throw new Error('一条消息最多引用 6 项项目资源');
    const research = selectedResearch.map(source => {
      const resource = resources.find(resource => resource.kind === 'research' && resource.id === source.id);
      if (resource?.kind !== 'research') throw new Error(`找不到 ${source.label}，请重新选择资料。`);
      return resource;
    });
    const manuscript = resources.find(resource => resource.kind === 'manuscript' && resource.id === base.selectedManuscriptId);
    const manuscriptCatalog = resources.flatMap(resource => {
      if (resource.kind !== 'manuscript') return [];
      return [{ id: resource.id, title: resource.title, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT),
        episodeNumber: manuscriptEpisodes.get(resource.chatId) }];
    }).sort((first, second) => Number(second.episodeNumber === base.number) - Number(first.episodeNumber === base.number)).slice(0, MANUSCRIPT_CATALOG_LIMIT);
    const references = await Promise.all(selected.map(async source => {
      const builtin = bundled.get(source.id);
      if (builtin) {
        const { src, ...asset } = builtin;
        const file = asset.type.startsWith('image/') ? await loadBundledImage(src, asset.name, signal) : undefined;
        return prepareAgentAsset(asset, file, signal);
      }
      const asset = assets.find(candidate => candidate.id === source.id);
      if (!asset) throw new Error(`找不到 ${source.label}，请重新选择素材。`);
      const { file, ...metadata } = localReference(asset);
      return prepareAgentAsset(metadata, file, signal);
    }));
    const attachments = await Promise.all(message.files.map(async file => {
      const { image } = await prepareAgentAsset({ ref: '', name: file.name, type: file.type }, file, signal);
      return image;
    }));
    signal.throwIfAborted();
    const added = await onAddFiles(message.files);
    for (const asset of added) stageLibrary.set(asset.id, asset);
    const preparedAssets = [...references, ...added.map((asset, index) => ({ ref: `asset:${asset.id}`, name: asset.name, type: asset.type, image: attachments[index] }))];
    const user: ProjectMessage = {
      id: roundId, roundId, startedAt: Date.now(), role: 'user', text: message.text.trim() || '请查看我引用的资源。',
      attachments: [
        ...preparedAssets.map(({ ref, name, type }) => ({ ref, name, type })),
        ...research.map(resource => ({ ref: resource.id, name: resource.title, type: 'text/uri-list' })),
      ],
    };
    signal.throwIfAborted();
    const firstLine = user.text.trim().split(/\r?\n/, 1)[0];
    const title = [...firstLine].slice(0, MAX_CHAT_TITLE_LENGTH).join('');
    const saved = await onCommit(stored => ({ ...stored, title: stored.title === NEW_CHAT_TITLE && !stored.messages.some(item => item.role === 'user') ? title : stored.title,
      messages: [...stored.messages, user] }));
    sent = true;
    showRun();
    const history = saved.messages.flatMap<AgentMessage>(item => item.role !== 'system' && item.text.trim() ? [{
      role: item.role, member: item.member, text: item.id === user.id ? item.text : item.text.slice(0, 12000),
    }] : []).slice(-20);
    const enabled = new Set(skills.filter(skill => !disabledSkills.includes(skill.id)).map(skill => skill.id));
    const activeRoles: RoleSettings = Object.fromEntries((['director', ...SPECIALIST_ROLES] as const).map(role => [
      role, { ...roles[role], skillIds: roles[role]?.skillIds?.filter(id => enabled.has(id)) },
    ]));
    const assigned = new Set(Object.values(activeRoles).flatMap(role => role.skillIds ?? []));
    const assetCatalog = [
      ...[...bundled.values()].map(({ ref, name, type }) => ({ ref, name, type })),
      ...assets.map(({ id, name, type }) => ({ ref: `asset:${id}`, name: name.slice(0, 255), type })),
    ].slice(0, AGENT_ASSET_CATALOG_LIMIT);
    await requestDirector({
      profileId: message.model, title: project.title, projectDescription: project.description, script: base.script, messages: history, assets: preparedAssets,
      episode: {
        number: base.number, title: base.title, summary: base.summary, allowLegacyScriptEditing: base.allowLegacyScriptEditing,
        manuscript: manuscript?.kind === 'manuscript' ? { title: manuscript.title, text: manuscript.text } : undefined,
      },
      research: research.map(({ title, url, snippet }) => ({ title, url, snippet })),
      assetCatalog, stageCheck: true, manuscriptStorage: true, manuscriptCatalog,
      videoExport,
      team: { members: saved.members, mentions, roles: activeRoles },
      skills: skills.filter(skill => LOCAL_SKILL_ID.test(skill.id) && assigned.has(skill.id)),
    }, signal, receive);
    signal.throwIfAborted();
    cancelTimers();
    await persist();
    finished = true;
  } catch (failure) {
    browserTools.abort();
    cancelTimers();
    if (run.size) {
      for (const [id, reply] of run) if (reply.replyStatus === 'streaming') {
        const tools = reply.tools?.map(tool => tool.state === 'running'
          ? { ...tool, state: 'error' as const, detail: tool.detail ? `回复已中断 · ${tool.detail}` : '回复已中断' } : tool);
        run.set(id, { ...reply, tools, endedAt: Date.now(), replyStatus: stopSignal.aborted ? 'stopped' : 'interrupted' });
      }
      try { await persist(); finished = true; }
      catch { error = '当前回复尚未保存到浏览器。'; }
    }
    if (!stopSignal.aborted) error ||= failure instanceof Error ? failure.message : '导演请求失败';
  } finally {
    cancelTimers();
    publish({
      roundId,
      liveMessages: !finished && run.size ? new Map(run) : undefined,
      error: error || undefined,
      unsent: !sent && (error || stopSignal.aborted) ? { text: message.text, files: message.files } : undefined,
    });
  }
}
