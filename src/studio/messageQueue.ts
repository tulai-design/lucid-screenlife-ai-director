import { sameArtifact } from '../director/artifactProtocol.ts';
import { visualCutIntent } from '../director/creationIntent.ts';
import { matchesStage, stageBinding } from '../stages/registry.ts';
import { sameStageFraming, type StageFraming } from '../director/stageApi.ts';
import type { ComposerMessage } from '../components/kokonutui/ai-composer';
import type { ManuscriptDecision } from '../director/agentProtocol';
import type { ReasoningEffort } from '../director/modelReasoning';
import type { ProjectMessage, StudioChat, StudioEpisode } from './projectStore';

export type QueuedReasoning = ReasoningEffort | 'default';
export type QueuePause = 'stopped' | 'failed' | 'interrupted';

export interface QueuedChatMessage extends ComposerMessage {
  id: string;
  version: number;
  reasoningEffort?: QueuedReasoning;
  tulaiTerms?: import('../director/tulai.ts').ChatTerms[];
  visualDecision?: import('../director/visualApproval.ts').VisualDecision;
  manuscriptDecision?: ManuscriptDecision;
  designPick?: import('./designPlanStore.ts').DesignPick;
}

export interface ChatMessageQueue {
  items: QueuedChatMessage[];
  immediateId?: string;
  activeId?: string;
  paused?: QueuePause;
}

export interface ChatScope { id: string; episodeId: string; projectId: string }

export const EMPTY_QUEUE: ChatMessageQueue = { items: [] };
export const MAX_CHAT_MESSAGE_LENGTH = 60_000;

// A confirmed cut can be used as a parent for one new edit, never as a second application.
export function isCurrentAppliedCut(episode: StudioEpisode, proposal: ProjectMessage['proposal'], framing?: StageFraming) {
  return Boolean(proposal?.roughCut && proposal.status === 'applied' && proposal.artifacts &&
    proposal.baseRevision + 1 === episode.revision && proposal.episodeId === episode.id &&
    proposal.script === episode.script && (proposal.manuscriptId ?? null) === (episode.selectedManuscriptId ?? null) &&
    proposal.checkFraming && framing && sameStageFraming(proposal.checkFraming, framing) &&
    (!episode.framing || sameStageFraming(episode.framing, framing)) &&
    matchesStage(proposal.checkReport?.evidence, stageBinding(episode.stageId)));
}

export function isProposalStale(episode: StudioEpisode, proposal: NonNullable<ProjectMessage['proposal']>) {
  return Boolean(proposal.checkReport?.evidence && !matchesStage(proposal.checkReport.evidence, stageBinding(episode.stageId))) ||
    (proposal.episodeId !== undefined && proposal.episodeId !== episode.id) ||
    (episode.selectedManuscriptId ?? null) !== (proposal.manuscriptId ?? null) ||
    Boolean(episode.framing && proposal.checkFraming && !sameStageFraming(episode.framing, proposal.checkFraming)) ||
    episode.revision !== proposal.baseRevision || episode.script !== proposal.before;
}

export function putQueuedMessage(queue: ChatMessageQueue, message: QueuedChatMessage, immediate: boolean): ChatMessageQueue {
  return immediate ? { ...queue, items: [message, ...queue.items], immediateId: message.id, paused: undefined }
    : { ...queue, items: [...queue.items, message] };
}

export function prioritizeQueuedMessage(queue: ChatMessageQueue, id: string): ChatMessageQueue {
  const message = queue.items.find(item => item.id === id);
  return message ? { ...queue, items: [message, ...queue.items.filter(item => item.id !== id)], immediateId: id, paused: undefined } : queue;
}

export function removeQueuedMessage(queue: ChatMessageQueue, id: string): ChatMessageQueue {
  const items = queue.items.filter(item => item.id !== id);
  return { ...queue, items, immediateId: queue.immediateId === id ? undefined : queue.immediateId, paused: items.length ? queue.paused : undefined };
}

export function reorderQueuedMessages(queue: ChatMessageQueue, ids: readonly string[]): ChatMessageQueue {
  const byId = new Map(queue.items.map(item => [item.id, item]));
  const reordered = [...new Set(ids)].flatMap(id => byId.get(id) ?? []);
  const shown = new Set(reordered.map(item => item.id));
  return { ...queue, items: [...reordered, ...queue.items.filter(item => !shown.has(item.id))] };
}

export function requireDraftAction(chat: StudioChat, runId: string, decision: ManuscriptDecision) {
  const card = chat.messages.find(item => item.manuscriptProposal?.continuation?.id === runId)?.manuscriptProposal;
  if (card?.status !== 'applied' || card.continuation?.action !== decision.action ||
      card.artifact.id !== decision.artifact.id || card.artifact.revision !== decision.artifact.revision ||
      card.artifact.contentHash !== decision.artifact.contentHash) throw Error('原稿续作与确认卡不一致');
}

export function queueHead(queue?: ChatMessageQueue) {
  return queue?.items.find(item => item.id === queue.immediateId) ?? queue?.items[0];
}

export function waitingForVisual(chat: StudioChat, entry: ComposerMessage | QueuedChatMessage | undefined = queueHead(chat.messageQueue)) {
  if (!entry || !chat.visualApprovals?.length || 'version' in entry && (entry.visualDecision || entry.manuscriptDecision || entry.designPick)) return;
  const intent = visualCutIntent(entry.text);
  const refs = new Set(entry.text.match(/asset:[\w-]+/g));
  for (const source of entry.sources) if (source.kind === 'file') refs.add(`asset:${source.id}`);
  return chat.visualApprovals.find(item => {
    if (item.action !== 'visual_asset' || item.chatId !== chat.id || item.episodeId !== chat.episodeId ||
        item.projectId !== chat.projectId || !['pending', 'rejected'].includes(item.status)) return false;
    if (refs.size) return Boolean(intent) && refs.has(item.target.id);
    return intent === 'image' || intent === 'cut' && item.beats.length > 0;
  });
}

export function hasQueueApproval(chat: StudioChat, episode: StudioEpisode) {
  return chat.messages.some(({ proposal, manuscriptProposal, videoExport, bibleProposals }) =>
    proposal?.status === 'pending' && !proposal.roughCut && !isProposalStale(episode, proposal) ||
    manuscriptProposal?.status === 'pending' && !manuscriptProposal.automatic && manuscriptProposal.episodeId === episode.id &&
      (manuscriptProposal.previousId === (episode.selectedManuscriptId ?? null) || manuscriptProposal.resourceId === episode.selectedManuscriptId) ||
    videoExport?.status === 'approval' && videoExport.revision === episode.revision ||
    bibleProposals?.some(item => item.status === 'pending'),
  );
}

/** A card may resume only its own failed turn or the cut blocked on that specific image. */
export function canPassCheckpoint(chat: StudioChat, checkpoint: { id: string; chatId: string; status: string }) {
  const queue = chat.messageQueue;
  const immediate = queue?.items.find(item => item.id === queue.immediateId);
  if (!immediate) return false;
  const decision = immediate.visualDecision;
  if (!decision && !immediate.manuscriptDecision) return true;
  if (checkpoint.status !== 'failed' || checkpoint.chatId !== chat.id) return false;
  if (decision) {
    const approval = chat.visualApprovals?.find(item => item.id === decision.approvalId);
    if (!approval || approval.continuationId !== immediate.id || approval.chatId !== chat.id || approval.episodeId !== chat.episodeId ||
        approval.projectId !== chat.projectId || approval.decidedBy !== 'owner' || !sameArtifact(approval.target, decision.target) ||
        approval.status !== (decision.action === 'cut' ? 'approved' : 'rejected')) return false;
    if (approval.runId === checkpoint.id) return true;
    // The image may have been generated in an earlier turn. Match the structured storage error, never model prose.
    const lastTrial = chat.messages.filter(message => message.roundId === checkpoint.id).flatMap(message => message.tools ?? [])
      .reverse().find(tool => tool.name === 'test_scene' && tool.stageCheckSnapshot?.purpose !== 'probe');
    return Boolean(lastTrial?.stageCheck?.status === 'unavailable' && lastTrial.stageCheck.issues.some(issue =>
      issue.target === `visualApprovals.${approval.id}`));
  }
  return chat.messages.some(message =>
    message.roundId === checkpoint.id && message.manuscriptProposal?.status === 'applied' &&
    message.manuscriptProposal.continuation?.id === immediate.id);
}

export function nextQueuedMessage(chat: StudioChat, episode: StudioEpisode) {
  const queue = chat.messageQueue;
  if (!queue?.items.length || queue.activeId || queue.paused) return;
  const immediate = queue.items.find(item => item.id === queue.immediateId);
  if (waitingForVisual(chat, immediate ?? queue.items[0])) return;
  if (immediate && !immediate.manuscriptDecision && !immediate.visualDecision) return immediate;
  return hasQueueApproval(chat, episode) ? undefined : immediate ?? queue.items[0];
}

export function interruptedRoundId(chat: StudioChat) {
  const lastUser = [...chat.messages].reverse().find(message => message.role === 'user');
  if (!lastUser?.roundId || chat.messages.some(message => message.roundId === lastUser.roundId && message.proposal?.roughCut)) return;
  return chat.messages.some(message => message.roundId === lastUser.roundId && message.replyStatus === 'streaming') ? lastUser.roundId : undefined;
}

export function beginQueuedMessage(chat: StudioChat, episode: StudioEpisode, message: QueuedChatMessage) {
  const next = nextQueuedMessage(chat, episode);
  if (next?.id !== message.id || next.version !== message.version) return;
  return { ...removeQueuedMessage(chat.messageQueue ?? EMPTY_QUEUE, message.id), activeId: message.id, paused: undefined };
}

export function finishQueuedMessage(queue: ChatMessageQueue, id: string, pause?: QueuePause): ChatMessageQueue {
  if (queue.activeId !== id) return queue;
  const canContinue = !queue.items.length || (queue.immediateId && !queue.paused);
  return { ...queue, activeId: undefined, paused: canContinue ? undefined : pause ?? queue.paused };
}
