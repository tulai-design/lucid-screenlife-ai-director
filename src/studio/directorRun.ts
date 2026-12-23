import { demoWorkspace } from './demoConfig';
import { CreditPause, type ChatTerms } from '../director/tulai';
import { matchesStage, stageBinding } from '../stages/registry.ts';
import { checkBeatResult, locateBeat, targetsBeat, type BeatRange } from '../director/beatRevision';
import { editorialDrafts, planDraft, planningConversation, reviewState, reviewTarget, selectedEditorialNotes } from './manuscriptReview';
import { authorBrief, creativeBrief, revisionBrief } from '../director/creativeBrief';
import { selectedMaterials } from '../director/productionContext';
import { designRequest } from '../director/designPlan';
import { loadDesignDecision } from './designPlanStore';
import { durableReceipt } from './workspaceReceipts';
import { claimRun, releaseRoughCut, settleRun, fenceFor, listRecoveryRuns, resumeHandoffs } from './runRecovery';
import { announceRun, checkRunFence, maintainRunLease, withProductionLock } from './runFence';
import type { RunFence, ReceiptBinding } from '../director/recoveryProtocol';
import { getChat, listAssets, listEpisodes, listResources } from './projectStore';
import { prepareProjectBible } from './projectBible';
import { cancelHandoffs } from './handoffStore';
import { artifactIssues, manuscriptMarkdown } from '../director/artifactValidation';
import { bibleProposalSchema, episodeLinkSchema, publicationLinkSchema } from '../director/seriesWorkspace';
import { continuationEpisodes, creativeMode, draftViewRequest, prosePaste, roughCutSource, writingMode } from '../director/creationIntent';
import { listArtifacts, readArtifact, saveArtifact } from './artifactStore';
import { artifactCandidates, persistCandidate, persistTrial } from './productionArtifacts';
import type { WorkspaceResult } from '../director/workspaceTools';
import { chatRoles, type WorkspaceAction } from './workspaceActions';
import type { ComposerMessage } from '@/components/kokonutui/ai-composer';
import {
  MANUSCRIPT_REASON_LIMIT, STUDIO_ROLES, isSpecialistRole,
  type GeneratedImage, type ManuscriptDraft, type ManuscriptSaveResult, type ScriptProposal, type SpecialistRole, type StudioRole,
} from '../director/agentProtocol';
import type { ContextUsage } from '../director/contextProtocol';
import { bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import { compactedPrefix, contextHistory, historyTooLarge, prepareContextInput, type BundledAgentAsset } from './chatContext';
import type { StageFraming } from '../director/stageApi';
import { isCurrentAppliedCut } from './messageQueue';
import { loadBundledImage, prepareAgentAsset, requestDirector, submitManuscriptSave, submitWorkspaceReceipt, submitStageCheck, submitVideoExportReceipt, type DirectorUpdate } from './agentClient';
import { startChatVideoExport, updateChatVideoExport } from './chatVideoExport';
import { checkStagePlayback } from './checkStagePlayback';
import { STAGE_CHECK_MAX_ISSUES, type StageCheckReport } from '../director/stageCheckProtocol';
import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol';
import {
  MAX_CHAT_TITLE_LENGTH, NEW_CHAT_TITLE, type ManuscriptResource, type ProjectAsset, type ProjectMessage, type ProjectVideoExport,
  type sendQueuedMessage, type StageCheckSnapshot, type StudioChat,
} from './projectStore';
import type { QueuedChatMessage } from './messageQueue';
import type { DirectorRunOutcome, DirectorRunProgress, RunningStageCheck } from './useDirectorRuns';

const STREAM_SAVE_INTERVAL = 550;

export function bundledAgentAssets({ baseUrl, bundledAssets }: Pick<Parameters<typeof prepareContextInput>[0]['project'], 'baseUrl' | 'bundledAssets'>): ReadonlyMap<string, BundledAgentAsset> {
  return new Map(bundledAssets.flatMap(path => {
    const type = bundledAssetType(path);
    const src = baseUrl && /^\/stories\/[\w-]+\/$/.test(baseUrl) && resolveStoryAssetUrl(path, baseUrl);
    if (!type || !src) return [];
    const asset = { ref: path, src, type, name: path.split('/').pop() ?? path };
    return [[`bundled:${path}`, asset] as const];
  }));
}

type DirectorRunContext = Parameters<typeof prepareContextInput>[0] & {
  chatId: string; resumeId?: string;
  tulaiTerms?: ChatTerms[];
  framing: StageFraming;
  onWorkspace: WorkspaceAction;
  onAddFiles(files: File[]): Promise<ProjectAsset[]>;
  onGeneratedImage(image: GeneratedImage): Promise<ProjectAsset>;
  onSaveManuscript(messageId: string, saveId: string, draft: ManuscriptDraft): Promise<ManuscriptResource>;
  onCommit(change: (stored: StudioChat) => StudioChat): Promise<StudioChat>;
};

export function joinedMessage(id: string, member: SpecialistRole, invitedBy: 'owner' | 'director'): ProjectMessage {
  return { id, role: 'system', member, membershipEvent: 'joined', text: `${invitedBy === 'owner' ? '你' : '导演'}邀请了${STUDIO_ROLES[member].name}加入群聊` };
}

export function invitedMembers(messages: Iterable<ProjectMessage>) {
  const members = new Set<SpecialistRole>();
  for (const message of messages) {
    if (message.role !== 'system' || !isSpecialistRole(message.member)) continue;
    if (message.membershipEvent === 'removed') members.delete(message.member);
    else members.add(message.member);
  }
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
  const messages = stored.map(message => {
    const incoming = live.get(message.id);
    if (!incoming || message.replyStatus !== 'streaming' && (incoming.runFence?.attempt ?? 0) <= (message.runFence?.attempt ?? 0)) return message;
    // A background review may finish after the author has applied or rejected this cut.
    return { ...incoming, proposal: message.proposal ?? incoming.proposal,
      manuscriptProposal: message.manuscriptProposal && message.manuscriptProposal.status !== 'pending'
        ? message.manuscriptProposal : incoming.manuscriptProposal ?? message.manuscriptProposal };
  });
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

interface QueueSubmission {
  entry: QueuedChatMessage;
  begin(prepare: Parameters<typeof sendQueuedMessage>[4], signal: AbortSignal): ReturnType<typeof sendQueuedMessage>;
}

export async function runDirectorConversation(message: ComposerMessage, context: DirectorRunContext, stopSignal: AbortSignal,
  publish: (progress: DirectorRunProgress) => void, queued?: QueueSubmission): Promise<DirectorRunOutcome> {
  return withProductionLock(context.project.id, context.episode.id, stopSignal, owned => new Promise<DirectorRunOutcome>((resolve, reject) => {
    void runConversation(message, context, stopSignal, publish, queued, owned, () => resolve({ sent: true, status: 'completed' })).then(resolve, reject);
  }));
}

async function runConversation(message: ComposerMessage, context: DirectorRunContext, stopSignal: AbortSignal, publish: (progress:DirectorRunProgress)=>void, queued:QueueSubmission|undefined,ownedWebLock:boolean, onPlayable: () => void):Promise<DirectorRunOutcome> {
  const {
    project, episode, assets, bundled, resources, framing,
    onAddFiles, onGeneratedImage, onSaveManuscript, onCommit,
  } = context;
  const browserTools = new AbortController();
  const signal = AbortSignal.any([stopSignal, browserTools.signal]);
  const run = new Map<string, ProjectMessage>();
  const contextUsage: Partial<Record<StudioRole, ContextUsage>> = {};
  const stageLibrary = new Map(assets.map(asset => [asset.id, asset]));
  const checkScripts = new Map<string, StageCheckSnapshot>();
  const runningChecks = new Map<string, RunningStageCheck>();
  let paintTimer: number | undefined;
  let saveTimer: number | undefined;
  let background = false;
  let checkpointed = false;
  let finished = false;
  const base = episode;
  const roundId = context.resumeId ?? queued?.entry.id ?? crypto.randomUUID();
  let fence:RunFence|undefined;
  let planAnchors: string[] | undefined;
  let planRequest = '';
  let exportConflict: string | undefined;
  let voiceCounts: ProjectVideoExport['voiceCounts'];
  let localEdit: { ref: ArtifactRef; script: string; range: BeatRange } | undefined;
  let lockedSource: ArtifactRef | undefined;
  let lockedMaterials: ArtifactRef[] = [];
  let planAttachments: ArtifactRef[] = [];
  let selectedBrief = creativeBrief();
  let releaseLease:(()=>void)|undefined;
  let recoveryRecord:Awaited<ReturnType<typeof claimRun>>|undefined;
  let sent = false;
  let chatId = '';
  let error = '';
  let status: DirectorRunOutcome['status'] = 'completed';

  function showRun() {
    if (!background && !signal.aborted) publish({ roundId, liveMessages: new Map(run), contextUsage: { ...contextUsage }, stageCheck: [...runningChecks.values()].at(-1) });
  }

  function persist() {
    const snapshot = new Map(run);
    const usageSnapshot = { ...contextUsage };
    return onCommit(stored => {
      if (background && fence) {
        // An optional result may update only its own still-streaming messages.
        if (!stored.messages.some(item => item.runFence?.token === fence?.token && item.proposal?.roughCut)) throw Error('粗剪所属对话已变化');
        return { ...stored, messages: mergeMessages(stored.messages, snapshot) };
      }
      if(fence && (stored.runControl?.token!==fence.token||stored.runControl.attempt!==fence.attempt))throw new Error('旧运行不能覆盖新执行记录');
      return {
        ...stored,
        messages: reviewState(mergeMessages(stored.messages, snapshot)),
        previewedCutId: [...snapshot.values()].some(message => message.proposal?.roughCut) ? undefined : stored.previewedCutId,
        members: [...new Set([...stored.members, ...invitedMembers(snapshot.values())])].filter(member => !stored.removedMembers?.includes(member)),
        contextUsage: { ...stored.contextUsage, ...usageSnapshot },
      };
    });
  }

  function pendingProposal(proposal: ScriptProposal): NonNullable<ProjectMessage['proposal']> {
    const result = localEdit && checkBeatResult(localEdit.script, proposal.script, localEdit.range);
    const comparison = localEdit && result && {
      parent: localEdit.ref, scene: Number(localEdit.range.sceneId.slice(6)), beat: Number(localEdit.range.beatId.slice(5)),
      beforeEnd: localEdit.range.end, afterEnd: result.end, changes: result.changes,
    };
    return { ...proposal, comparison, before: base.script, baseRevision: base.revision, episodeId: base.id,
      manuscriptId: base.selectedManuscriptId ?? null, status: 'pending' };
  }

  function attachManuscript(id: string, resource: ManuscriptResource) {
    const reply = run.get(id)!;
    run.set(id, { ...reply, manuscriptProposal: {
      resourceId: resource.id, artifact: resource.artifact, automatic: true, reason: '', creativeBrief: selectedBrief,
      model: message.model, reasoningEffort: context.reasoningEffort, episodeId: base.id,
      previousId: base.selectedManuscriptId ?? null, status: 'pending',
    } });
  }

  function receive(update: DirectorUpdate) {
    const current = run.get(update.id);
    if('binding'in update&&update.binding&&fence&&(update.binding.runId!==fence.runId||update.binding.token!==fence.token||update.binding.attempt!==fence.attempt||update.binding.taskId!==update.id))throw new Error('拒绝其他运行或旧 attempt 的请求');
    switch (update.type) {
      case 'member-joined':
        run.set(update.id, joinedMessage(update.id, update.member, update.invitedBy));
        break;
      case 'message-start':
        run.set(update.id, { id: update.id, member: update.member, role: 'assistant', modelLabel: update.modelLabel, task: update.task,
          ...(update.roughCut && { proposal: pendingProposal({ ...update.roughCut, roughCut: true }) }),
          assignedBy: update.assignedBy, receives: update.receives, roundId, runFence:fence, startedAt: Date.now(), text: '', replyStatus: 'streaming' });
        if (update.roughCut && fence && !background) {
          const activeFence = fence;
          return (async () => {
            cancelTimers();
            paintTimer = saveTimer = undefined;
            await persist();
            await releaseRoughCut(activeFence);
            background = true;
            publish({ roundId });
            onPlayable();
          })();
        }
        break;
      case 'context-usage':
        contextUsage[update.usage.member] = update.usage;
        if (current) {
          run.set(update.id, { ...current, modelUsage: [...(current.modelUsage ?? []).filter(usage => update.usage.requestKey ? usage.requestKey !== update.usage.requestKey : usage.step !== update.usage.step), update.usage] });
        }
        break;
      case 'model-request':
        if (current) run.set(update.id, { ...current, modelRequests: [
          ...(current.modelRequests ?? []).filter(request => request.id !== update.diagnostic.id), update.diagnostic,
        ] });
        break;
      case 'member-text':
        if (current) run.set(update.id, { ...current, internalText: (current.internalText ?? '') + update.delta });
        break;
      case 'handoff': {
        if (!current) break;
        const restored = context.resumeId && update.record.outputArtifacts.find(ref => ref.kind === 'manuscript');
        run.set(update.id, { ...current, handoff: update.record, manuscriptProposal: current.manuscriptProposal ?? (restored ? {
          artifact: restored, resourceId: restored.id, automatic: true, reason: '', creativeBrief: selectedBrief,
          model: message.model, reasoningEffort: context.reasoningEffort, episodeId: base.id,
          previousId: base.selectedManuscriptId ?? null, status: 'pending',
        } : undefined) });
        announceRun();
        break;
      }
      case 'artifact-saved': {
        if (!current) break;
        const deliveries = current.artifactDeliveries ?? [];
        if (deliveries.some(({ ref }) => ref.id === update.artifact.id && ref.revision >= update.artifact.revision)) break;
        // A solo director can generate and use a new asset within the same run.
        if (update.artifact.kind === 'asset' && !lockedMaterials.some(ref => ref.id === update.artifact.id)) {
          lockedMaterials.push(update.artifact);
        }
        run.set(update.id, { ...current, artifactDeliveries: [
          ...deliveries.filter(({ ref }) => ref.id !== update.artifact.id), { ref: update.artifact, summary: update.summary },
        ] });
        break;
      }
      case 'context-summary':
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
      case 'citation-sources':
        if (current) run.set(update.id, { ...current, citationSources: update.sources });
        break;
      case 'workspace-request':
        return (async () => {
          let receipt: WorkspaceResult;
          if(fence)await checkRunFence(fence);
          try {
            if (!current?.member) throw new Error('找不到工作区操作来源');
            signal.throwIfAborted();
            if (update.command.name === 'read_media_reference') {
              receipt = await context.onWorkspace({ projectId: project.id, episodeId: episode.id, id: chatId, runId: roundId, taskId: update.id, fence }, update.command, signal, async () => {}, current.member);
              await submitWorkspaceReceipt(update.requestId, receipt, signal, update.binding);
              return;
            }
            receipt = await durableReceipt(update.binding!,update.command,()=>context.onWorkspace({ projectId: project.id, episodeId: episode.id, id: chatId, runId: roundId, taskId: update.id, fence }, update.command.name === 'checkpoint_handoff' && update.command.outcome ? { ...update.command, archive: { text: run.get(update.id)?.internalText ?? '', tools: run.get(update.id)?.tools ?? [], thoughts: run.get(update.id)?.thoughts ?? [] } } : update.command, signal, async proposal => {
              signal.throwIfAborted();
              const reply = run.get(update.id);
              if (!reply) throw new Error('找不到删除提案来源');
              run.set(update.id, { ...reply, workspaceDeletions: [...reply.workspaceDeletions ?? [], { ...proposal, status: 'pending' }] });
              try { await persist(); }
              catch (error) {
                const latest = run.get(update.id);
                if (latest) run.set(update.id, { ...latest, workspaceDeletions: latest.workspaceDeletions?.filter(item => item.id !== proposal.id) });
                throw error;
              }
              showRun();
            }, current.member!));
            if (!('error' in receipt) && (update.command.name === 'create_episode' || update.command.name === 'propose_project_bible' || update.command.name === 'prepare_episode_publication')) {
              const reply = run.get(update.id);
              if (!reply) throw new Error('找不到工作区回执来源');
              if (update.command.name === 'create_episode') {
                const link = episodeLinkSchema.parse(receipt.output);
                if (!reply.createdEpisodes?.some(item => item.episodeId === link.episodeId)) {
                  run.set(update.id, { ...reply, createdEpisodes: [...reply.createdEpisodes ?? [], link] });
                }
              } else if (update.command.name === 'prepare_episode_publication') {
                const link = publicationLinkSchema.parse(receipt.output);
                if (!reply.publicationLinks?.some(item => item.episodeId === link.episodeId)) {
                  run.set(update.id, { ...reply, publicationLinks: [...reply.publicationLinks ?? [], link] });
                }
              } else if (receipt.output.status === 'approval-required') {
                const proposal = bibleProposalSchema.parse(receipt.output.proposal);
                if (!reply.bibleProposals?.some(item => item.id === proposal.id)) {
                  run.set(update.id, { ...reply, bibleProposals: [...reply.bibleProposals ?? [], { ...proposal, status: 'pending' }] });
                }
              }
              await persist();
              showRun();
            }
            if (update.command.name === 'persist_generated_image') {
              const { toolId } = update.command;
              const asset = await onGeneratedImage(update.command.image);
              stageLibrary.set(asset.id, asset);
              const reply = run.get(update.id);
              if (reply) run.set(update.id, { ...attachImage(reply, asset), tools: reply.tools?.map(tool => tool.id === toolId
                ? { ...tool, image: { ...tool.image, assetRef: `asset:${asset.id}` } } : tool) });
              showRun();
            }
            if (!('error' in receipt) && (update.command.name === 'persist_generated_media' || update.command.name === 'save_asset')) {
              const mediaId = update.command.name === 'persist_generated_media' ? update.command.media.id
                : typeof receipt.output.ref === 'string' ? receipt.output.ref.slice(6) : undefined;
              const asset = (await listAssets(project.id)).find(asset => asset.id === mediaId);
              if (asset) {
                stageLibrary.set(asset.id, asset);
                const reply = run.get(update.id);
                if (reply) {
                  const toolId = update.command.name === 'persist_generated_media' ? update.command.toolId : undefined;
                  const tools = toolId ? reply.tools?.map(tool => tool.id === toolId && tool.media ? {
                    ...tool, media: { ...tool.media, assetRefs: [...new Set([...tool.media.assetRefs ?? [], `asset:${asset.id}`])] },
                  } : tool) : reply.tools;
                  run.set(update.id, { ...attachImage(reply, asset), tools });
                }
                showRun();
              }
            }
          } catch (error) {
            receipt = { error: (error instanceof Error ? error.message : '工作区操作失败').slice(0, 500), issues: artifactIssues(error) };
          }
          await submitWorkspaceReceipt(update.requestId, receipt, signal,update.binding);
        })();
      case 'save-manuscript':
        return (async () => {
          let outcome: ManuscriptSaveResult;
          try {
            if (!current) throw new Error('当前群聊未收到原稿来源');
            await persist();
            signal.throwIfAborted();
            const resource = await durableReceipt(update.binding!,update.draft,()=>onSaveManuscript(update.id, update.saveId, update.draft));
            attachManuscript(update.id, resource);
            await persist();
            outcome = { saved: true, id: resource.id, title: resource.title, artifact: resource.artifact, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT), episodeNumber: base.number };
          } catch (failure) {
            signal.throwIfAborted();
            outcome = { saved: false, error: failure instanceof Error && failure.message.trim() ? failure.message.slice(0, 500) : '浏览器保存原稿失败', issues: artifactIssues(failure) };
          }
          await submitManuscriptSave(update.saveId, outcome, signal,update.binding);
        })();
      case 'manuscript-proposal':
        if (current?.member === 'director') {
          const supplied = [...run.values()].find(item => item.manuscriptProposal && sameArtifact(item.manuscriptProposal.artifact, update.proposal.artifact));
          if (supplied && supplied.id !== current.id) break;
          run.set(update.id, { ...current, manuscriptProposal: {
            ...update.proposal, creativeBrief: selectedBrief, model: message.model, reasoningEffort: context.reasoningEffort,
            episodeId: base.id, previousId: base.selectedManuscriptId ?? null, status: base.selectedManuscriptId === update.proposal.resourceId ? 'applied' : 'pending',
          } });
        }
        break;
      case 'stage-check-script':
        checkScripts.set(update.checkId, { script: update.script, scene: update.scene, framing: update.framing, purpose: update.purpose });
        break;
      case 'stage-check': {
        const { script, scene, checkId, purpose } = update.check;
        const probe = purpose === 'probe';
        const checkedFraming = update.check.framing ?? framing;
        checkScripts.set(checkId, { script, scene, framing: checkedFraming, purpose });
        return (async () => {
          let report: StageCheckReport;
          try {
            report = await durableReceipt(update.binding!,update.check,async()=>{
              if (!matchesStage(update.check.stageBinding, stageBinding(project.stageId))) throw Error('试跑任务与项目舞台或版本不一致');
              if (!current?.member) throw Error('找不到本次试跑的发起成员');
              const scope = { projectId: project.id, episodeId: episode.id, chatId, runId: roundId, taskId: update.id, actor: current.member, fence };
              let source: Extract<ProductionArtifact, { kind: 'manuscript' }> | undefined;
              const dependencies = current.handoff?.envelope.inputArtifacts.map(({ summary: _summary, ...ref }) => ref) ?? lockedMaterials;
              let candidate = update.check.candidateArtifact;
              if (!probe) {
                const sourceRef = dependencies.find(ref => ref.kind === 'manuscript') ?? lockedSource;
                if (!sourceRef) throw Error('缺少本次拍摄依据。独立片段请使用临时试跑。');
                const locked = await readArtifact(scope, sourceRef);
                if (locked.kind !== 'manuscript') throw Error('拍摄依据类型无效');
                source = locked;
                if (localEdit && !candidate) {
                  if (!dependencies.some(ref => sameArtifact(ref, localEdit!.ref))) throw Error('本次派工未锁定选中的父候选');
                  checkBeatResult(localEdit.script, script, localEdit.range);
                }
                candidate ??= await persistCandidate(scope, script, checkId, checkedFraming, sourceRef, dependencies, base.revision, selectedBrief);
              }
              const trial = new AbortController();
              const checked = await checkStagePlayback(update.check, {
                baseUrl: project.baseUrl, library: stageLibrary, ...checkedFraming, manuscript: source?.body,
                onSurface(surface) {
                  if (surface) runningChecks.set(checkId, {
                    id: checkId, scene: probe ? (scene ? `临时试跑 · ${scene}` : '临时试跑') : scene ?? (update.check.throughLine ? `截至第 ${update.check.throughLine} 行` : '全稿'),
                    realtime: update.check.mode === 'playback', surface,
                    stop: () => trial.abort(new Error('已停止本次试跑')),
                  });
                  else runningChecks.delete(checkId);
                  showRun();
                },
              }, AbortSignal.any([signal, trial.signal])).catch((error): StageCheckReport => {
                signal.throwIfAborted();
                if (!trial.signal.aborted) throw error;
                return { status: 'unavailable' as const, checkedSteps: 0, issues: [{ line: 0, code: 'stage' as const, message: '已停止本次试跑' }] };
              });
              if (source && checked.evidence) {
                checked.artifacts = await persistTrial(scope, script, checkId, checked, artifactRef(source), dependencies, candidate);
              }
              return checked;
            });
          } catch(error) {
            signal.throwIfAborted();
            const problems = artifactIssues(error).slice(0, STAGE_CHECK_MAX_ISSUES);
            report = { status: problems.some(item => item.path[0] === 'candidate') ? 'failed' : 'unavailable', checkedSteps: 0,
              issues: problems.map(item => ({ line: item.lines?.start ?? 0, code: item.code === 'ASSET_MISSING' ? 'asset' : 'stage',
                target: item.path.join('.').slice(0, 250), message: item.message })) };
          }
          await submitStageCheck(checkId,report,signal,update.binding);
        })();
      }
      case 'video-export': {
        if (!current) break;
        if (exportConflict) {
          run.set(update.id, { ...current, videoExport: { requestId: update.requestId, options: update.options,
            revision: base.revision, status: 'failed', error: exportConflict } });
          showRun();
          if (update.autoStart) return submitVideoExportReceipt(update.requestId, { status: 'failed', reason: exportConflict }, signal, update.binding);
          break;
        }
        const record: ProjectVideoExport = {
          requestId: update.requestId, options: update.options, revision: base.revision,
          ...(update.options.format === 'wav' && { voiceCounts }),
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
          if (!signal.aborted) await submitVideoExportReceipt(record.requestId, receipt, signal,update.binding);
        })();
      }
      case 'reasoning-delta':
      case 'reasoning-end': {
        if (!current) break;
        const thoughts = new Map(current.thoughts?.map(thought => [thought.step, thought]));
        const previous = thoughts.get(update.step);
        if (update.type === 'reasoning-delta') {
          thoughts.set(update.step, { step: update.step, startedAt: previous?.startedAt ?? Date.now(), text: (previous?.text ?? '') + update.delta });
        } else if (previous) {
          thoughts.set(update.step, { ...previous, durationMs: update.durationMs });
        }
        run.set(update.id, { ...current, thoughts: [...thoughts.values()] });
        break;
      }
      case 'message-end':
        if (current) run.set(update.id, { ...current, endedAt: Date.now(), replyStatus: undefined, text: update.text ?? current.text, failure: update.failure,
          ...(update.editorialNotes && { editorialNotes: update.editorialNotes }),
          ...(update.designDraft && { designPlan: {
            baseRevision: base.revision, selectedManuscriptId: base.selectedManuscriptId, approvalId: base.manuscriptApprovalId,
            model: message.model, reasoningEffort: context.reasoningEffort, request: planRequest, manuscript: lockedSource, anchors: planAnchors,
            creativeBrief: creativeBrief(selectedBrief, update.designBrief),
            attachments: planAttachments, assets: lockedMaterials.filter(ref => ref.kind === 'asset'), sections: update.designDraft, versions: [],
          } }),
          ...(update.proposal && { proposal: { ...pendingProposal(update.proposal), exportAfterApply: update.exportAfterApply } }) });
        break;
    }
    if (paintTimer === undefined) paintTimer = window.requestAnimationFrame(() => {
      paintTimer = undefined;
      showRun();
    });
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
    if (paintTimer !== undefined) window.cancelAnimationFrame(paintTimer);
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
    let preparedAssets = references;
    const user: ProjectMessage = {
      id: roundId, roundId, startedAt: Date.now(), role: 'user', text: message.text.trim() || '请查看我引用的资源。',
      visualDecision: queued?.entry.visualDecision, manuscriptDecision: queued?.entry.manuscriptDecision, designPick: queued?.entry.designPick,
    };
    const firstLine = user.text.trim().split(/\r?\n/, 1)[0];
    const title = [...firstLine].slice(0, MAX_CHAT_TITLE_LENGTH).join('');
    const append = (stored: StudioChat, added: ProjectAsset[]) => {
      signal.throwIfAborted();
      for (const asset of added) stageLibrary.set(asset.id, asset);
      preparedAssets = [...references, ...added.map((asset, index) => ({ ref: `asset:${asset.id}`, name: asset.name, type: asset.type, image: attachments[index] }))];
      const entry = { ...user, attachments: [
        ...preparedAssets.map(({ ref, name, type }) => ({ ref, name, type })),
        ...research.map(resource => ({ ref: resource.id, name: resource.title, type: 'text/uri-list' })),
      ] };
      const next = { ...stored, title: stored.title === NEW_CHAT_TITLE && !stored.messages.some(item => item.role === 'user') ? title : stored.title,
        messages: [...stored.messages, entry] };
      if (historyTooLarge(contextHistory(next))) throw new Error('待发送的对话内容过长，请先压缩上下文，再继续创作');
      return next;
    };
    signal.throwIfAborted();
    const saved = context.resumeId ? await getChat(project.id,context.chatId) : queued ? (await queued.begin(append, signal))?.chat : await onAddFiles(message.files).then(added => onCommit(stored => append(stored, added)));
    if (!saved) return { sent: false, status: 'completed' };
    sent = true;
    chatId = saved.id;
    signal.throwIfAborted();
    showRun();
    recoveryRecord=context.resumeId?(await listRecoveryRuns(project.id,context.chatId)).find(record=>record.id===context.resumeId):undefined;
    const snapshot = recoveryRecord?.snapshot;
    if (context.resumeId && !snapshot) throw new Error('恢复快照不存在');
    // The card answer references constraints in the preceding conversation.
    const history = snapshot ? snapshot.manuscriptDecision ? snapshot.messages : snapshot.messages.slice(-1) : contextHistory(saved);
    // Current attachments already travel in the dedicated assets/research fields.
    if(!context.resumeId)history[history.length - 1] = { role: 'user', text: user.text };
    if (demoWorkspace) {
      const { respond } = await import('./demoServices');
      const input = prepareContextInput(context, saved, message.model, history, preparedAssets, research, mentions, []);
      selectedBrief = input.creativeBrief;
      await respond(input, signal, async event => {
        if (event.type === 'message-end' && event.manuscript) {
          await persist();
          signal.throwIfAborted();
          const resource = await onSaveManuscript(event.id, crypto.randomUUID(), {
            idempotencyKey: crypto.randomUUID(), title: project.title, markdown: event.manuscript, scenes: [],
          });
          signal.throwIfAborted();
          attachManuscript(event.id, resource);
        }
        const current = run.get(event.id);
        if (current && (event.media || event.demo)) {
          run.set(event.id, { ...current, demo: event.demo, attachments: event.media });
        }
        return receive(event);
      });
      signal.throwIfAborted();
      cancelTimers();
      await persist();
      finished = true;
      return { sent: true, status: 'completed' };
    }
    const cuts = saved.messages.filter(item => item.proposal?.roughCut);
    const rejected = new Set(cuts.filter(item => item.proposal?.status === 'rejected').map(item => item.proposal?.artifacts?.candidate.id));
    const command = prosePaste(history.at(-1)?.text ?? '').request;
    const version = /(?:^|按|改|在|用|基于|粗剪|导出|\s)v\s*(\d+)(?![\d.])/i.exec(command);
    const target = version ? cuts[Number(version[1]) - 1] : cuts.find(item => item.id === saved.previewedCutId);
    const namedCut = version || target && /这版|这一版|正在预览|刚才那版/.test(command);
    if (namedCut && (cuts.length || /粗剪/.test(command)) && !isCurrentAppliedCut(episode, target?.proposal, framing)) {
      exportConflict = target ? '指定的粗剪与本集已保存剧本不一致。请先应用目标版本，再导出。' : '找不到指定的粗剪版本，请检查版本号。';
    }
    const preferred = target?.proposal?.artifacts?.candidate.id;
    const applied = version && targetsBeat(command) && isCurrentAppliedCut(episode, target?.proposal, framing)
      ? target?.proposal : undefined;
    const available = snapshot?.scriptCandidates ?? await artifactCandidates(project.id, episode.id, applied?.baseRevision ?? episode.revision, chatId, { preferred, rejected });
    const input = prepareContextInput({ ...context, roles: chatRoles(context.roles, saved) }, saved, message.model, history,
      preparedAssets, research, mentions.filter(member => saved.members.includes(member)), available);
    if (input.voiceReview) {
      const { bound, confirmed, missing } = input.voiceReview;
      voiceCounts = { bound, confirmed, missing };
    }
    if (snapshot?.manuscriptDecision) input.contextSummary = snapshot.contextSummary;
    input.visualDecision = snapshot?.visualDecision ?? user.visualDecision;
    input.manuscriptDecision = snapshot?.manuscriptDecision ?? user.manuscriptDecision;
    input.designDecision = snapshot?.designDecision ?? (user.designPick && await loadDesignDecision(saved, user.designPick));
    if (input.designDecision) {
      input.scriptCandidates = [];
      input.messages = history.slice(-1);
    }
    if (snapshot) {
      input.reviewDraft = snapshot.reviewDraft;
      input.editorialDrafts = snapshot.editorialDrafts;
      input.episodeSources = snapshot.episodeSources;
      input.proseReference = snapshot.proseReference;
    }
    const mode = creativeMode(input);
    if (!snapshot && mode === 'write') {
      const requested = continuationEpisodes(command, episode.number);
      if (requested.length) {
        const [episodes, library] = await Promise.all([listEpisodes(project.id), listResources(project.id)]);
        input.episodeSources = requested.map(episodeNumber => {
          const prior = episodes.find(item => item.number === episodeNumber);
          const draft = library.find(item => item.id === prior?.selectedManuscriptId);
          if (!prior?.manuscriptApprovalId || draft?.kind !== 'manuscript' || draft.artifact.episodeId !== prior.id) {
            throw new Error(`第${episodeNumber}集还没有可承接的定稿，请先选定原稿。`);
          }
          return { episodeNumber, artifact: draft.artifact };
        });
        // A continuation creates a new draft in this episode. Other local drafts aren't its parent.
        input.reviewDraft = undefined;
      }
    }
    const targetDraft = reviewTarget(saved.messages, resources, episode, command);
    if (mode === 'editorial' && !snapshot) input.editorialDrafts = editorialDrafts(targetDraft, command);
    const viewingDraft = draftViewRequest(command) && (!available.length || /稿|编剧|正文/.test(command));
    const missingDraft = mode === 'revise' || mode === 'rewrite' && targetDraft.explicit && /原稿|稿子|编剧/.test(command) ||
      viewingDraft && (targetDraft.versions.length || /原稿|稿子/.test(command));
    const ambiguousEdit = targetDraft.available.length > 1 && (mode === 'rewrite' ||
      !available.length && mode !== 'cut' && /修改|换成|改成|试试用/.test(command));
    const needsSelection = mode === 'editorial' ? !input.editorialDrafts?.length : !input.reviewDraft && (missingDraft || ambiguousEdit);
    if (!snapshot && !input.visualDecision && !input.manuscriptDecision && !input.designDecision && needsSelection) {
      const choices = targetDraft.versions.map((ref, i) => {
        const draft = targetDraft.available.find(item => sameArtifact(item.artifact, ref));
        return draft && `第 ${i + 1} 版《${draft.title}》`;
      }).filter(Boolean);
      const text = choices.length ? `需要${mode === 'editorial' ? '审阅哪些' : '看或修改哪份'}原稿？可以指定${choices.join('、')}。` : targetDraft.available.length ? '本集有多份原稿，请告诉我原稿标题或从原稿卡选择「提出修改」。' : '本集还没有可以打开的原稿。可以先聊聊想写的故事。';
      await onCommit(stored => ({ ...stored, messages: [...stored.messages, { id: crypto.randomUUID(), role: 'assistant', member: 'director', roundId, text }] }));
      finished = true;
      return { sent: true, status: 'completed' };
    }
    const reviewSource = input.reviewDraft;
    if ((mode === 'revise' || mode === 'rewrite') && reviewSource) {
      input.selectedNotes = snapshot ? snapshot.selectedNotes : selectedEditorialNotes(saved.messages, reviewSource, command);
      if (input.selectedNotes?.length) {
        input.messages = input.messages.slice(-1);
        input.contextSummary = undefined;
      }
    }
    if (mode === 'revise' && reviewSource) {
      const selected = await readArtifact({ projectId: project.id, episodeId: episode.id, actor: 'owner' }, reviewSource);
      input.revisingProse = selected.kind === 'manuscript' && !!selected.body.markdown && !selected.body.scenes.length;
    }
    const reviewed = reviewSource && saved.messages.slice().reverse().find(item => item.manuscriptProposal && sameArtifact(item.manuscriptProposal.artifact, reviewSource))?.manuscriptProposal;
    if (!writingMode(mode) && mode !== 'review' && mode !== 'explore') input.reviewDraft = undefined;
    if (mode === 'plan') planRequest = designRequest(snapshot?.messages ?? input.messages);
    if (snapshot) input.creativeBrief = snapshot.creativeBrief;
    else if (input.designDecision) input.creativeBrief = input.designDecision.creativeBrief;
    else if (mode === 'review' && reviewed?.creativeBrief) input.creativeBrief = reviewed.creativeBrief;
    else if (input.manuscriptDecision) {
      const pick = input.manuscriptDecision;
      const proposal = saved.messages.slice().reverse().find(item => item.manuscriptProposal?.status === 'applied' && sameArtifact(item.manuscriptProposal.artifact, pick.artifact));
      const request = proposal?.roundId && saved.messages.find(item => item.id === proposal.roundId && item.role === 'user');
      if (proposal?.manuscriptProposal?.creativeBrief) input.creativeBrief = proposal.manuscriptProposal.creativeBrief;
      else if (request) input.creativeBrief = authorBrief(prosePaste(request.text).request);
    } else if (planRequest && planRequest !== user.text) input.creativeBrief = authorBrief(planRequest);
    const confirmed = await prepareProjectBible(project, episode, chatId, roundId, framing, ['plan', 'review', 'explore', 'editorial'].includes(mode));
    if (!snapshot && !input.visualDecision && version && mode === 'cut' && !input.designDecision) {
      const ref = target?.proposal?.artifacts?.candidate;
      const selected = available.find(item => ref && item.artifacts && sameArtifact(ref, item.artifacts.candidate));
      if (!selected) throw new Error('指定的粗剪已过期或不可用，请选择当前版本。');
      input.scriptCandidates = [selected];
    }
    if (input.episode && mode === 'plan' && !input.manuscriptDecision) {
      const source = snapshot ? snapshot.episode?.source?.artifact :
        planDraft(targetDraft, command, confirmed?.approved ? input.episode.manuscript?.artifact : undefined);
      if (source && !confirmed?.approved) {
        const draft = await readArtifact({ projectId: project.id, episodeId: episode.id, actor: 'owner' }, source);
        if (draft.kind !== 'manuscript') throw Error('请重新选择拍摄方案的原稿。');
        input.episode.source = { title: draft.body.title, text: manuscriptMarkdown(draft.stageId, draft.body), artifact: artifactRef(draft) };
      }
      const material = input.episode.manuscript ?? input.episode.source;
      if (!snapshot && material) {
        const card = saved.messages.slice().reverse().find(item => item.manuscriptProposal &&
          sameArtifact(item.manuscriptProposal.artifact, material.artifact))?.manuscriptProposal;
        const conversation = planningConversation(saved.messages.slice(compactedPrefix(saved)), command);
        input.messages = conversation;
        input.contextSummary = undefined;
        planRequest = designRequest(conversation);
        input.creativeBrief = revisionBrief(card?.creativeBrief, authorBrief(planRequest), command);
      }
    }
    if (input.episode && mode === 'cut') {
      const scope = { projectId: project.id, episodeId: episode.id, chatId, runId: roundId, taskId: roundId, actor: 'owner' as const };
      const prior = input.scriptCandidates?.[0]?.artifacts?.candidate;
      const { reuse, text } = roughCutSource(saved.messages.flatMap(item => item.role === 'system' ? [] :
        [{ role: item.role, member: item.member, text: item.text }]), Boolean(prior));
      const request = history.at(-1)?.text ?? '';
      const scoped = !input.visualDecision && !input.designDecision && !input.manuscriptDecision && targetsBeat(request) &&
        (Boolean(prior) || cuts.length > 0) && !/换个故事|新故事|重新开拍/.test(request);
      const pinnedCut = snapshot ? cuts.find(item => prior && item.proposal?.artifacts && sameArtifact(item.proposal.artifacts.candidate, prior))
        : target ?? cuts.filter(item => item.proposal?.status !== 'rejected').at(-1);
      if (scoped && (!prior || rejected.has(prior.id) || pinnedCut && (!pinnedCut.proposal?.artifacts || !sameArtifact(pinnedCut.proposal.artifacts.candidate, prior)))) {
        throw Error('指定粗剪已过期或不可用，请重新选择要修改的版本。');
      }
      input.parentCandidate = snapshot ? snapshot.parentCandidate : !input.manuscriptDecision && (scoped || reuse || version || input.visualDecision?.action === 'cut') ? prior : undefined;
      const parent = input.parentCandidate && await readArtifact(scope, input.parentCandidate);
      if (parent && (parent.kind !== 'script_candidate' || parent.body.originChatId !== chatId ||
          parent.body.baseRevision !== episode.revision && !(applied?.artifacts && sameArtifact(applied.artifacts.candidate, parent) &&
            parent.body.baseRevision === applied.baseRevision && parent.body.script === episode.script) ||
          confirmed?.approved && (!input.episode.manuscript || !sameArtifact(input.episode.manuscript.artifact, parent.body.manuscript)))) {
        throw Error('选定的粗剪与当前会话或原稿不一致');
      }
      if (parent) {
        if (scoped) {
          try {
            localEdit = { ref: artifactRef(parent), script: parent.body.script, range: locateBeat(parent.body, request) };
          } catch (error) {
            const text = error instanceof Error ? error.message : '请选择要修改的场次和节拍。';
            await onCommit(stored => ({ ...stored, messages: [...stored.messages, { id: crypto.randomUUID(), role: 'assistant', member: 'director', roundId, text }] }));
            finished = true;
            return { sent: true, status: 'completed' };
          }
        }
        input.scriptCandidates = input.scriptCandidates?.filter(item => item.artifacts && sameArtifact(item.artifacts.candidate, parent));
        if (!snapshot) input.creativeBrief = revisionBrief(parent.body.creativeBrief, input.creativeBrief, user.text);
      } else input.scriptCandidates = [];
      if (!confirmed?.approved) {
        const pinned = input.designDecision?.manuscript ?? snapshot?.episode?.source?.artifact ?? parent?.body.manuscript ??
          (reviewed && reviewed.status !== 'rejected' && text !== user.text ? reviewSource : undefined);
        if (pinned && reviewed?.creativeBrief && sameArtifact(pinned, reviewed.artifact) && !snapshot && !parent) {
          input.creativeBrief = creativeBrief(reviewed.creativeBrief, input.creativeBrief);
        }
        if (input.visualDecision && !pinned && !episode.script.trim()) throw Error('图片已选定，请先提供原稿或粗剪再更新。');
        const title = `拍摄依据 · 第 ${episode.number} 集`;
        const source = pinned ? await readArtifact(scope, pinned) : await saveArtifact(scope, {
          kind: 'manuscript', shootingSource: true, summary: title, idempotencyKey: `${roundId}:source`, body: { title, markdown: input.visualDecision ? episode.script : text, scenes: [] },
        }, signal);
        if (source.kind !== 'manuscript') throw new Error('无法锁定拍摄原文');
        input.episode.source = { title: source.body.title, text: manuscriptMarkdown(source.stageId, source.body), artifact: artifactRef(source) };
        if (!pinned && text !== user.text && saved.messages.some(item => item.role === 'user' && item.text === text)) {
          input.creativeBrief = creativeBrief(authorBrief(text), input.creativeBrief);
        }
      }
    }
    // Keep this run's own completed checks available on resume without changing its editing baseline.
    if (snapshot && recoveryRecord?.outputs.some(ref => ref.kind === 'script_check')) {
      const restored = await artifactCandidates(project.id, episode.id, episode.revision, chatId, { rejected, outputs: recoveryRecord.outputs });
      const prior = input.scriptCandidates ?? [];
      const ordered = input.parentCandidate ? [...prior, ...restored] : [...restored, ...prior];
      input.scriptCandidates = [...new Map(ordered.map(item => [item.checkId, item])).values()].slice(0, 4);
    }
    const availableMedia = snapshot && [...snapshot.artifacts.map(item => item.ref), ...(recoveryRecord?.outputs ?? [])]
      .filter(ref => ref.kind === 'asset');
    const artifacts = (await listArtifacts(project.id))
      .filter(({ status, ref }) => status === 'current' && (!ref.episodeId || ref.episodeId === episode.id) &&
        (ref.kind !== 'asset' || !availableMedia || availableMedia.some(item => sameArtifact(item, ref))) &&
        (ref.kind !== 'script_candidate' || input.scriptCandidates?.some(item => item.artifacts?.candidate && sameArtifact(item.artifacts.candidate, ref))) &&
        (ref.kind !== 'design_sheet' || input.designDecision?.sheets.some(sheet => sameArtifact(sheet.ref, ref))))
      .map(({ ref, summary, authorRole }) => ({ ref, summary, authorRole }));
    const prepared = {
      ...input, projectBible: confirmed?.bible, artifacts, workspaceTools: true,
      episode: input.episode && { ...input.episode, manuscript: confirmed?.approved ? input.episode.manuscript : undefined, sceneIds: confirmed?.sceneIds },
      artifactScope: { projectId: project.id, episodeId: episode.id, runId: roundId },
    };
    if (snapshot) {
      prepared.assets = snapshot.assets;
      prepared.assetCatalog = snapshot.assetCatalog?.filter(item => !item.ref.startsWith('asset:') || artifacts.some(({ref}) => ref.id === item.ref));
      prepared.team = { ...prepared.team!, mentions: [] };
    }
    lockedSource = prepared.episode?.manuscript?.artifact ?? prepared.episode?.source?.artifact;
    selectedBrief = prepared.creativeBrief;
    const materials = selectedMaterials(prepared);
    if (planRequest) planAttachments = materials.filter(ref => ref.kind === 'asset');
    lockedMaterials = [...materials.filter(ref => ref.kind !== 'asset'),
      ...prepared.artifacts.filter(item => item.ref.kind === 'asset').map(item => item.ref)];
    if (planRequest && lockedSource) {
      const source = await readArtifact({ projectId: project.id, episodeId: episode.id, actor: 'owner' }, lockedSource);
      if (source.kind === 'manuscript' && source.body.scenes.length) {
        planAnchors = source.body.scenes.flatMap(scene => [scene.id, ...scene.beats.map(beat => `${scene.id} / ${beat.id}`)]);
      }
    }
    const claimed=await claimRun(prepared,chatId,ownedWebLock,context.resumeId);
    fence=fenceFor(claimed);releaseLease=maintainRunLease(fence,error=>browserTools.abort(error));
    await onCommit(stored=>stored);
    const recovery=context.resumeId?{tasks:await resumeHandoffs(project.id,roundId),outputs:claimed.outputs,toolReturn:claimed.toolReturn}:undefined;
    await requestDirector({...prepared,runFence:fence,recovery},signal,receive,context.tulaiTerms);
    signal.throwIfAborted();
    cancelTimers();
    await persist();
    finished = true;
    const directorReply = [...run.values()].reverse().find(message => message.member === 'director' && message.role === 'assistant');
    const replies = [...run.values()];
    const blocked = directorReply?.designPlan ? undefined : replies.find((reply, index) => {
      const outcome = reply.handoff?.outcome;
      if (!reply.failure && (!outcome || outcome.status === 'DONE' || reply.member === 'qc_reviewer' && outcome.status === 'REVISE')) return false;
      const task = reply.handoff?.envelope;
      return !task || !replies.slice(index + 1).some(later => later.member === reply.member && later.handoff?.outcome?.status === 'DONE' &&
        later.handoff.envelope.expectedOutput === task.expectedOutput && later.handoff.envelope.objective === task.objective &&
        later.handoff.envelope.inputArtifacts.length === task.inputArtifacts.length &&
        task.inputArtifacts.every(ref => later.handoff!.envelope.inputArtifacts.some(input => sameArtifact(input, ref))) &&
        later.handoff.envelope.sceneScope.join() === task.sceneScope.join());
    });
    if (directorReply?.failure||blocked) status = 'failed';
    if(fence)await settleRun(fence,status==='failed'?'failed':'completed',directorReply?.failure??blocked?.failure??blocked?.handoff?.outcome?.summary??'');
  } catch (failure) {
    const paused = failure instanceof CreditPause;
    browserTools.abort();
    if(fence) { try { await checkRunFence(fence); await cancelHandoffs(project.id, roundId); } catch { /* A replacement attempt owns its tasks now. */ } }
    cancelTimers();
    for (const usage of Object.values(contextUsage)) if (usage.status === 'streaming') contextUsage[usage.member] = { ...usage, status: 'interrupted' };
    if (run.size) {
      for (const [id, reply] of run) if (reply.replyStatus === 'streaming') {
        const endedAt = Date.now();
        const tools = reply.tools?.map(tool => tool.state === 'running'
          ? { ...tool, state: 'error' as const, detail: tool.detail ? `回复已中断 · ${tool.detail}` : '回复已中断' } : tool);
        const modelRequests = reply.modelRequests?.map(request => request.status === 'running'
          ? { ...request, endedAt, status: stopSignal.aborted ? 'cancelled' as const : 'failed' as const }
          : request);
        const modelUsage = reply.modelUsage?.map(usage => usage.status === 'streaming'
          ? { ...usage, endedAt, status: 'interrupted' as const } : usage);
        run.set(id, { ...reply, tools, modelRequests, modelUsage, endedAt, replyStatus: paused ? 'paused' : stopSignal.aborted ? 'stopped' : 'interrupted' });
      }
      try { await persist(); finished = true; }
      catch { error = '当前回复尚未保存到浏览器。'; }
    }
    status = stopSignal.aborted || paused ? 'stopped' : 'failed';
    if (status === 'failed') error ||= failure instanceof Error ? failure.message : '导演请求失败';
    const reason = paused ? failure.message : error || '已手动停止，可从检查点继续';
    if(fence)await settleRun(fence,status==='stopped'?'paused':'failed',reason,paused ? failure.tierId : undefined,paused ? failure.toolReturn : undefined).catch(()=>{});
  } finally {
    releaseLease?.();
    cancelTimers();
    if (!background) publish({
      roundId,
      liveMessages: !finished && run.size ? new Map(run) : undefined,
      error: error || undefined,
      unsent: !queued && !sent && (error || stopSignal.aborted) ? { text: message.text, files: message.files } : undefined,
    });
  }
  return { sent, status };
}
