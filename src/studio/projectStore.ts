import { canConfirmTake } from './dubbingReview.ts';
import { requestedMedia } from '../director/creationIntent.ts';
import { FISH_MODEL, profileSchema, profileFor, type VoiceApproval, type VoiceProfile, type VoiceTake } from '../director/speech.ts';
import { productionStageFor } from '../stages/production.ts';
import { matchesStage, productionManifest, stageBinding, type ProductionStageId } from '../stages/registry.ts';
import { requireDraftAction } from './messageQueue.ts';
import { requireVisualDecision } from './visualApprovalStore.ts';
import { requireDesignPick, type DesignPlan } from './designPlanStore.ts';
import { assertRunFence } from './runFence.ts';
import type { RunFence } from '../director/recoveryProtocol.ts';
import { approvalSchema } from '../director/productionProtocol.ts';
import { hashContract, PRODUCTION_PROTOCOL } from '../director/productionContract.ts';
import { listArtifacts, saveArtifact, readArtifact, ARTIFACT_STORES, currentArtifact, requireManuscriptApproval, mediaArtifact, putMediaArtifact, type ArtifactScope } from './artifactStore.ts';
import { artifactRef, sameArtifact, type ArtifactRef } from '../director/artifactProtocol.ts';
import { validateCoreDialogue } from '../director/candidateContent.ts';
import { database, result, write } from './workspaceDatabase.ts';
import type { PublicationArtwork } from '../portfolio/publicationArtwork.ts';
import { isLocalProject, type WorkspaceDeletion } from '../director/workspaceTools.ts';
import {
  EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT, RESEARCH_TEXT_LIMIT, isManuscriptDraft,
  type AgentAsset, type AgentDelivery, type AgentMessage, type AgentToolCall, type GeneratedImage, type ManuscriptDraft, type ManuscriptProposal, type ScriptProposal, type SearchSource, type RoleConfig, type SpecialistRole, type StudioRole,
} from '../director/agentProtocol.ts';
import { ASSET_ID, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES } from '../director/projectAssets.ts';
import { sameStageFraming, type ExportJobState, type StageFraming, type MediaExportOptions } from '../director/stageApi.ts';
import type { StageCheckPurpose } from '../director/stageCheckProtocol.ts';
import type { ContextSummary, ContextUsage } from '../director/contextProtocol';
import { completeStageCheck, proposalFromCandidate, type ScriptCandidate } from '../director/scriptDelivery.ts';
import { normalizeSourceUrl } from '../director/citations.ts';
import type { BibleProposal, EpisodeLink, PublicationLink } from '../director/seriesWorkspace.ts';
import { beginQueuedMessage, EMPTY_QUEUE, finishQueuedMessage, isProposalStale, type ChatMessageQueue, type QueuePause, type QueuedChatMessage } from './messageQueue.ts';

export { isProposalStale } from './messageQueue.ts';

export interface StageCheckSnapshot {
  script: string;
  scene?: string;
  framing?: StageFraming;
  purpose?: StageCheckPurpose;
}

export type ProjectToolCall = AgentToolCall & { stageCheckSnapshot?: StageCheckSnapshot; startedAt?: number; endedAt?: number };

export interface ProjectVideoExport {
  requestId: string;
  options: MediaExportOptions;
  revision: number;
  voiceCounts?: Pick<import('../director/speech').VoiceReviewSummary, 'bound' | 'confirmed' | 'missing'>;
  status: 'approval' | 'submitting' | 'submitted' | 'failed' | 'declined' | 'expired' | 'released';
  job?: ExportJobState;
  error?: string;
}

export interface MessageThought {
  step: number;
  text: string;
  durationMs?: number;
  startedAt?: number;
}

export interface ProjectMessage extends Omit<AgentMessage, 'role'> {
  demo?: import('./demoFlow.ts').DemoDelivery;
  id: string;
  role: AgentMessage['role'] | 'system';
  tools?: ProjectToolCall[];
  citationSources?: SearchSource[];
  attachments?: (string | Omit<AgentAsset, 'image'>)[];
  modelLabel?: string;
  task?: string;
  assignedBy?: 'director' | 'owner';
  membershipEvent?: 'joined' | 'removed';
  receives?: AgentDelivery[];
  roundId?: string;
  runFence?: RunFence;
  startedAt?: number;
  endedAt?: number;
  videoExport?: ProjectVideoExport;
  workspaceDeletions?: WorkspaceDeletion[];
  createdEpisodes?: EpisodeLink[];
  publicationLinks?: PublicationLink[];
  bibleProposals?: BibleProposal[];
  failure?: string;
  thoughts?: MessageThought[];
  internalText?: string;
  handoff?: import('../director/handoffProtocol').HandoffRecord;
  artifactDeliveries?: { ref: ArtifactRef; summary: string }[];
  modelUsage?: ContextUsage[];
  modelRequests?: import('../director/modelDiagnostics').RequestDiagnostic[];
  replyStatus?: 'streaming' | 'paused' | 'stopped' | 'interrupted';
  manuscriptProposal?: ManuscriptProposal & Pick<QueuedChatMessage, 'model' | 'reasoningEffort'> & {
    continuation?: { id: string; action: 'cut' | 'plan' };
    episodeId: string; previousId: string | null; status: 'saved' | 'pending' | 'applied' | 'rejected' | 'superseded';
    creativeBrief?: import('../director/creativeBrief.ts').CreativeBrief;
  };
  designPlan?: DesignPlan;
  editorialNotes?: import('../director/agentProtocol.ts').EditorialNote[];
  designPick?: QueuedChatMessage['designPick'];
  visualDecision?: QueuedChatMessage['visualDecision'];
  manuscriptDecision?: QueuedChatMessage['manuscriptDecision'];
  proposal?: ScriptProposal & {
    baseRevision: number;
    before: string;
    episodeId?: string;
    manuscriptId?: string | null;
    kept?: boolean;
    comparison?: { parent: ArtifactRef; scene: number; beat: number; beforeEnd: number; afterEnd: number; changes: string[] };
    exportAfterApply?: MediaExportOptions;
    status: 'pending' | 'applied' | 'rejected';
  };
}

export interface StudioProject {
  readonly stageId: ProductionStageId;
  id: string;
  title: string;
  description: string;
  baseUrl: string | null;
  bundledAssets: string[];
  /** Library-only artwork. This never changes published episode covers. */
  libraryCover?: string;
  voiceProfiles?: VoiceProfile[];
  lastEpisodeNumber?: number;
  continuity?: { revision: number; text: string; updatedAt: number };
  updatedAt: number;
}

export interface StudioEpisode {
  voiceApprovals?: VoiceApproval[];
  readonly stageId: ProductionStageId;
  id: string;
  projectId: string;
  number: number;
  title: string;
  summary: string;
  scriptFile: string;
  script: string;
  revision: number;
  directScript?: boolean;
  selectedManuscriptId?: string;
  manuscriptApprovalId?: string;
  scriptManuscriptId?: string;
  publicationArtwork?: PublicationArtwork;
  publicationDraft?: { title: string; description: string; genre: string };
  framing?: StageFraming;
  updatedAt: number;
}

interface ResourceBase {
  id: string;
  projectId: string;
  title: string;
  createdAt: number;
}

export interface ManuscriptResource extends ResourceBase {
  shootingSource?: boolean;
  parent?: ArtifactRef;
  episodeSources?: import('../director/agentProtocol').AgentInput['episodeSources'];
  artifact: ArtifactRef;
  kind: 'manuscript';
  text: string;
  chatId: string;
  messageId: string;
}

export interface ResearchResource extends ResourceBase, SearchSource {
  kind: 'research';
}

export interface ProjectNote extends ResourceBase {
  kind: 'note';
  text: string;
}

export type ProjectResource = ManuscriptResource | ResearchResource | ProjectNote;

export interface StudioChat {
  visualApprovals?: import('../director/visualApproval').VisualApproval[];
  runControl?: { runId:string; attempt:number; token:string };
  id: string;
  projectId: string;
  episodeId: string;
  title: string;
  messages: ProjectMessage[];
  previewedCutId?: string;
  members: SpecialistRole[];
  removedMembers?: SpecialistRole[];
  memberSettings?: Partial<Record<SpecialistRole, Omit<RoleConfig, 'profileId'>>>;
  updatedAt: number;
  pinned?: boolean;
  contextSummary?: ContextSummary;
  contextUsage?: Partial<Record<StudioRole, ContextUsage>>;
  messageQueue?: ChatMessageQueue;
}

export type StudioChatSummary = Omit<StudioChat, 'messages' | 'members' | 'contextSummary' | 'contextUsage' | 'messageQueue'> & {
  videoExports?: ProjectVideoExport[];
};

export function summarizeChat({ id, projectId, episodeId, title, updatedAt, pinned, messages }: StudioChat): StudioChatSummary {
  const videoExports = messages.flatMap(({ videoExport }) => videoExport &&
    ['approval', 'submitting', 'submitted', 'failed'].includes(videoExport.status) ? [videoExport] : []);
  return { id, projectId, episodeId, title, updatedAt, pinned, videoExports: videoExports.length ? videoExports : undefined };
}

type EpisodeScript = Pick<StudioEpisode, 'script' | 'scriptFile' | 'revision'>;

export const NEW_CHAT_TITLE = '新对话';
export const MAX_CHAT_TITLE_LENGTH = 120;
export const defaultEpisodeId = (projectId: string) => `episode:${projectId}:1`;

function blankChat(projectId: string, episodeId: string, id: string = crypto.randomUUID(), updatedAt = Date.now()): StudioChat {
  return { projectId, episodeId, id, title: NEW_CHAT_TITLE, messages: [], members: [], updatedAt };
}

function defaultEpisode(projectId: string, updatedAt: number, stageId: ProductionStageId, initial?: Partial<EpisodeScript>): StudioEpisode {
  return {
    id: defaultEpisodeId(projectId), projectId, stageId, number: 1, title: '第 1 集', summary: '',
    scriptFile: initial?.scriptFile || 'episode-01.jsonl', script: initial?.script ?? '', revision: initial?.revision ?? 0,
    updatedAt,
  };
}

export interface ProjectAsset {
  voiceTake?: VoiceTake;
  id: string;
  projectId: string;
  name: string;
  type: string;
  file: Blob;
  addedAt: number;
  source?: { kind: 'generated'; music?: boolean; proposalId?: string } | { kind: 'web'; url: string };
  /** 音乐封面（仅 Suno 生成的音乐有）。 */
  cover?: Blob;
}

export type ProjectSummary = Pick<StudioProject, 'id' | 'title' | 'description' | 'stageId' | 'updatedAt' | 'libraryCover'>;
export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await database();
  const records: StudioProject[] = await result(db.transaction('projects').objectStore('projects').getAll());
  return records.map(({ id, title, description, stageId, updatedAt, libraryCover }) => ({ id, title, stageId, libraryCover, description: description ?? '', updatedAt })).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<StudioProject | undefined> {
  const db = await database();
  const project = await result<StudioProject | undefined>(db.transaction('projects').objectStore('projects').get(id));
  if (project) productionManifest(project.stageId);
  return project;
}

export async function createProject(project: StudioProject, script?: Partial<EpisodeScript>): Promise<StudioProject> {
  return write(['projects', 'episodes', 'chats'], async tx => {
    const store = tx.objectStore('projects');
    const existing: StudioProject | undefined = await result(store.get(project.id));
    productionManifest(project.stageId);
    if (existing && existing.stageId !== project.stageId) throw new Error('已有项目不能更换舞台');
    if (existing) return existing;
    const episode = defaultEpisode(project.id, project.updatedAt, project.stageId, script);
    await Promise.all([
      result(store.add(project)), result(tx.objectStore('episodes').add(episode)),
      result(tx.objectStore('chats').add(blankChat(project.id, episode.id))),
    ]);
    return project;
  });
}

export async function listEpisodes(projectId: string): Promise<StudioEpisode[]> {
  const db = await database();
  const episodes: StudioEpisode[] = await result(db.transaction('episodes').objectStore('episodes').index('project').getAll(projectId));
  const project = await getProject(projectId);
  if (episodes.some(episode => episode.stageId !== project?.stageId)) throw new Error('剧集与项目舞台不一致');
  return episodes.sort((a, b) => a.number - b.number);
}

function episodeFields(title: string, summary: string) {
  if (!title.trim() || title.trim().length > EPISODE_TITLE_LIMIT || summary.trim().length > EPISODE_SUMMARY_LIMIT) {
    throw new Error('请检查剧集名称和简介的长度');
  }
  return { title: title.trim(), summary: summary.trim() };
}

export interface CreateEpisodeOptions {
  expectedNumber?: number;
  templateEpisodeNumber?: number;
  framing?: StageFraming;
  operationId?: string;
  fence?: RunFence;
  signal?: AbortSignal;
}

export async function createEpisode(projectId: string, title: string, summary: string, options: CreateEpisodeOptions = {}) {
  const fields = episodeFields(title, summary);
  return write(['projects', 'episodes', 'chats', 'runLeases', 'workspaceReceipts'], async tx => {
    options.signal?.throwIfAborted();
    if (options.fence) await assertRunFence(tx, options.fence);
    const projects = tx.objectStore('projects');
    const project: StudioProject | undefined = await result(projects.get(projectId));
    if (!project) throw new Error('本地项目不存在');
    const store = tx.objectStore('episodes');
    const chats = tx.objectStore('chats');
    const operations = tx.objectStore('workspaceReceipts');
    if (options.operationId) {
      const receipt = await result<{ projectId: string; episodeId: string; chatId: string } | undefined>(operations.get(options.operationId));
      if (receipt) {
        const episode = await ownedEpisode(tx, projectId, receipt.episodeId);
        const chat = await ownedChat(tx, projectId, receipt.chatId);
        if (receipt.projectId !== projectId || chat.episodeId !== episode.id) throw new Error('新建剧集的回执不属于当前项目');
        return { episode, chat };
      }
    }
    const others: StudioEpisode[] = await result(store.index('project').getAll(projectId));
    const number = others.reduce((latest, episode) => Math.max(latest, episode.number), project.lastEpisodeNumber ?? 0) + 1;
    if (options.expectedNumber !== undefined && options.expectedNumber !== number) throw new Error(`当前可新建的是第 ${number} 集，未创建指定集号。`);
    const template = options.templateEpisodeNumber === undefined ? undefined : others.find(item => item.number === options.templateEpisodeNumber);
    if (options.templateEpisodeNumber !== undefined && !template) throw new Error('当前项目没有指定的模板剧集');
    const templateChat = template && (await result<StudioChat[]>(chats.index('project').getAll(projectId)))
      .filter(item => item.episodeId === template.id).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))[0];
    const episode: StudioEpisode = {
      ...defaultEpisode(projectId, Date.now(), productionManifest(project.stageId).id), ...fields, id: crypto.randomUUID(), number,
      scriptFile: `episode-${String(number).padStart(2, '0')}.jsonl`,
      framing: template ? template.framing ?? options.framing : undefined,
    };
    const chat = blankChat(projectId, episode.id);
    if (templateChat) {
      chat.members = templateChat.members;
      chat.memberSettings = templateChat.memberSettings;
    }
    await Promise.all([
      result(store.add(episode)), result(chats.add(chat)), result(projects.put({ ...project, lastEpisodeNumber: number })),
    ]);
    if (options.operationId) await result(operations.add({ id: options.operationId, projectId, episodeId: episode.id, chatId: chat.id }));
    options.signal?.throwIfAborted();
    return { episode, chat };
  });
}

async function ownedEpisode(tx: IDBTransaction, projectId: string, id: string): Promise<StudioEpisode> {
  const episode: StudioEpisode | undefined = await result(tx.objectStore('episodes').get(id));
  if (!episode || episode.projectId !== projectId) throw new Error('找不到这个项目中的剧集');
  productionManifest(episode.stageId);
  return episode;
}

export async function updateEpisode(projectId: string, id: string, change: (episode: StudioEpisode) => StudioEpisode): Promise<StudioEpisode> {
  return write('episodes', async tx => {
    const episode = await ownedEpisode(tx, projectId, id);
    const { stageId } = episode;
    const next = { ...change(episode), updatedAt: Date.now() };
    if (next.stageId !== stageId || next.id !== id || next.projectId !== projectId) throw new Error('不能修改剧集所属项目或舞台');
    await result(tx.objectStore('episodes').put(next));
    return next;
  });
}

export async function getEpisodeForExport(projectId: string, episodeId: string) {
  const db = await database();
  const tx = db.transaction(['projects', 'episodes']);
  const episode = await ownedEpisode(tx, projectId, episodeId);
  const project = await result<StudioProject | undefined>(tx.objectStore('projects').get(projectId));
  if (project?.stageId !== episode.stageId) throw new Error('剧集与项目舞台不一致');
  return episode;
}

export function updateEpisodeInfo(projectId: string, id: string, title?: string, summary?: string) {
  return updateEpisode(projectId, id, episode => ({
    ...episode, ...episodeFields(title ?? episode.title, summary ?? episode.summary),
  }));
}

export async function decideProjectBible(projectId: string, chatId: string, messageId: string, proposalId: string, approved: boolean) {
  return write(['projects', 'chats'], async tx => {
    const projects = tx.objectStore('projects');
    const project = await result<StudioProject | undefined>(projects.get(projectId));
    if (!project) throw new Error('本地项目不存在');
    const chat = await ownedChat(tx, projectId, chatId);
    const message = chat.messages.find(item => item.id === messageId && item.member === 'director');
    const proposal = message?.bibleProposals?.find(item => item.id === proposalId);
    if (!proposal || proposal.status !== 'pending') throw new Error('这份设定提案已处理或不存在');
    const revision = project.continuity?.revision ?? 0;
    if (approved && proposal.baseRevision !== revision) throw new Error('全剧设定已有更新，请让导演基于当前版本重新提议');
    const now = Date.now();
    const updated = approved ? { ...project, updatedAt: now, continuity: { revision: revision + 1, text: proposal.text, updatedAt: now } } : project;
    const next: StudioChat = { ...chat, updatedAt: now, messages: chat.messages.map(item => item.id === messageId
      ? { ...item, bibleProposals: item.bibleProposals?.map(row => row.id === proposalId ? { ...row, status: approved ? 'applied' : 'rejected' } : row) }
      : item) };
    if (approved) await result(projects.put(updated));
    await result(tx.objectStore('chats').put(next));
    return { project: updated, chat: next };
  });
}

export async function selectEpisodeManuscript(projectId: string, episodeId: string, resourceId: string | undefined) {
  return write(ARTIFACT_STORES, async tx => {
    const episode = await ownedEpisode(tx, projectId, episodeId);
    let manuscriptApprovalId: string | undefined;
    if (resourceId) {
      const resource: ProjectResource | undefined = await result(tx.objectStore('resources').get(resourceId));
      if (!resource || resource.kind !== 'manuscript' || resource.projectId !== projectId || resource.artifact.episodeId !== episodeId) throw new Error('请选用本集的原稿');
      await currentArtifact(tx, resource.artifact);
      manuscriptApprovalId = await approveManuscript(tx, episode, resource.artifact);
    }
    const next = { ...episode, selectedManuscriptId: resourceId, manuscriptApprovalId, directScript: resourceId ? false : episode.directScript, updatedAt: Date.now() };
    await result(tx.objectStore('episodes').put(next));
    return next;
  });
}

export async function listChats(projectId: string): Promise<StudioChat[]> {
  const db = await database();
  const chats: StudioChat[] = await result(db.transaction('chats').objectStore('chats').index('project').getAll(projectId));
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getChat(projectId: string, id: string) {
  const db = await database();
  return ownedChat(db.transaction('chats'), projectId, id);
}

async function ownedChat(tx: IDBTransaction, projectId: string, id: string): Promise<StudioChat> {
  const chat: StudioChat | undefined = await result(tx.objectStore('chats').get(id));
  if (!chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
  return chat;
}

export async function listChatSummaries(): Promise<StudioChatSummary[]> {
  const db = await database();
  const cursor = db.transaction('chats').objectStore('chats').openCursor();
  return new Promise((resolve, reject) => {
    const summaries: StudioChatSummary[] = [];
    cursor.onerror = () => reject(cursor.error);
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) { resolve(summaries); return; }
      summaries.push(summarizeChat(row.value as StudioChat));
      row.continue();
    };
  });
}

export async function createChat(projectId: string, episodeId: string): Promise<StudioChat> {
  const chat = blankChat(projectId, episodeId);
  return write(['episodes', 'chats'], async tx => {
    await ownedEpisode(tx, projectId, episodeId);
    await result(tx.objectStore('chats').add(chat));
    return chat;
  });
}

export async function updateChat(projectId: string, id: string, change: (stored: StudioChat) => StudioChat): Promise<StudioChat> {
  return write(['chats','productionRuns','runLeases'], async tx => {
    const chats = tx.objectStore('chats');
    const stored = await ownedChat(tx, projectId, id);
    const next = { ...change(stored), updatedAt: Date.now() };
    const previous = new Map(stored.messages.map(message => [message.id, message]));
    const background = new Map(next.messages.flatMap(message => message.runFence && message.runFence.token !== next.runControl?.token &&
      previous.get(message.id) !== message && (!previous.has(message.id) || previous.get(message.id)?.replyStatus === 'streaming')
      ? [[message.runFence.token, message.runFence] as const] : []));
    for (const backgroundFence of background.values()) await assertRunFence(tx, backgroundFence);
    const fence=[...next.messages].reverse().find(message=>message.runFence?.token===next.runControl?.token&&message.replyStatus==='streaming')?.runFence;
    if(fence)await assertRunFence(tx,fence);
    await result(chats.put(next));
    const control=next.runControl;
    if(control){const store=tx.objectStore('productionRuns'),run=await result(store.get(control.runId));if(run&&run.attempt===control.attempt&&next.messages.some(message=>message.roundId===run.id&&(message.proposal?.status==='pending'||message.manuscriptProposal?.status==='pending'&&!message.manuscriptProposal.automatic||message.videoExport?.status==='approval'||message.workspaceDeletions?.some(item=>item.status==='pending'))))await result(store.put({...run,stage:'PROPOSED',status:run.status==='running'?'running':'waiting_approval',revision:run.revision+1,updatedAt:Date.now()}));}
    return next;
  });
}

export async function sendQueuedMessage(projectId: string, id: string, entry: QueuedChatMessage, preparedEpisode: StudioEpisode,
  prepare: (stored: StudioChat, files: ProjectAsset[]) => StudioChat, signal: AbortSignal) {
  const assets = projectFiles(projectId, entry.files);
  const artifacts = await Promise.all(assets.map(mediaArtifact));
  // Remove the pending entry, append its user message, and register any attachments in one transaction.
  return write(['chats', 'episodes', 'assets', 'artifacts', 'artifactHeads', 'approvals', 'projects', 'resources'], async tx => {
    const chat = await ownedChat(tx, projectId, id);
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const queue = beginQueuedMessage(chat, episode, entry);
    if (!queue || episode.id !== preparedEpisode.id || episode.revision !== preparedEpisode.revision ||
      episode.script !== preparedEpisode.script || episode.selectedManuscriptId !== preparedEpisode.selectedManuscriptId) return;
    const stored = chat.messageQueue?.items.find(item => item.id === entry.id);
    if (stored?.visualDecision || entry.visualDecision) {
      if (!stored?.visualDecision || JSON.stringify(stored.visualDecision) !== JSON.stringify(entry.visualDecision) ||
          stored.text !== entry.text || stored.model !== entry.model) throw Error('关键图任务已变化');
      await requireVisualDecision(tx, chat, stored.visualDecision, entry.id);
    }
    if (entry.designPick) await requireDesignPick(tx, chat, episode, entry.designPick, entry.id);
    if (entry.manuscriptDecision) {
      const { approvalId, artifact } = entry.manuscriptDecision;
      requireDraftAction(chat, entry.id, entry.manuscriptDecision);
      if (episode.manuscriptApprovalId !== approvalId) throw new Error('本集定稿已变更，无法继续上次确认的任务');
      await requireManuscriptApproval(tx, episode, artifact);
      await currentArtifact(tx, artifact);
    }
    signal.throwIfAborted();
    const next = { ...prepare(chat, assets), messageQueue: queue, updatedAt: Date.now() };
    await Promise.all([result(tx.objectStore('chats').put(next)), ...assets.map((asset, i) => Promise.all([result(tx.objectStore('assets').add(asset)), putMediaArtifact(tx, artifacts[i])]))]);
    return { chat: next, assets };
  });
}

export function settleQueuedMessage(projectId: string, id: string, entryId: string, pause?: QueuePause) {
  return updateChat(projectId, id, chat => {
    const current = chat.messageQueue ?? EMPTY_QUEUE;
    const queue = finishQueuedMessage(current, entryId, pause);
    if (pause !== 'interrupted') return { ...chat, messageQueue: queue };
    const messages = chat.messages.map(message => message.roundId === entryId && message.replyStatus === 'streaming'
      ? { ...message, replyStatus: 'interrupted' as const, endedAt: Date.now() } : message);
    return { ...chat, messages, messageQueue: { ...queue, paused: queue.immediateId || !queue.items.length ? undefined : 'interrupted' } };
  });
}

export type CutAction = 'applied' | 'rejected' | 'keep';
export async function applyChatProposal(projectId: string, chatId: string, messageId: string, status: CutAction,
  expected?: NonNullable<ProjectMessage['proposal']>) {
  let source: ArtifactRef | undefined;
  let verifiedProposal: NonNullable<ProjectMessage['proposal']> | undefined;
  if (status === 'applied') {
    const chat = await getChat(projectId, chatId);
    const episode = await getEpisodeForExport(projectId, chat.episodeId);
    const proposal = chat.messages.find(message => message.id === messageId)?.proposal;
    if (!proposal?.artifacts) throw new Error('缺少候选稿和试跑凭证');
    const scope = { projectId, episodeId: episode.id, actor: 'owner' as const };
    const [candidate, check] = await Promise.all([readArtifact(scope, proposal.artifacts.candidate), readArtifact(scope, proposal.artifacts.check)]);
    if (candidate.kind !== 'script_candidate' || check.kind !== 'script_check' || !sameArtifact(check.body.candidate, artifactRef(candidate)) ||
        candidate.body.originChatId !== undefined && candidate.body.originChatId !== chatId ||
        candidate.body.script !== proposal.script || check.body.checkId !== proposal.checkId ||
        candidate.body.baseRevision !== undefined && candidate.body.baseRevision !== proposal.baseRevision) throw new Error('提案与已保存的候选或剧本版本不一致');
    source = candidate.body.manuscript;
    const manuscript = await readArtifact(scope, source);
    if (manuscript.kind !== 'manuscript') throw Error('找不到该候选的拍摄依据');
    validateCoreDialogue(candidate.body.script, manuscript);
    const report = check.body.runtimeReport;
    if (!completeStageCheck(candidate.body.script, report) || report.evidence?.sourceHash !== await hashContract(candidate.body.script) ||
        !sameStageFraming(candidate.body.execution.framing, report.evidence.framing) ||
        proposal.checkFraming && !sameStageFraming(proposal.checkFraming, report.evidence.framing)) throw new Error('该候选尚未完成对应画幅的全稿试跑');
    verifiedProposal = proposal;
  }
  return write(ARTIFACT_STORES, async tx => {
    const chats = tx.objectStore('chats');
    const chat: StudioChat | undefined = await result(chats.get(chatId));
    if (!chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const proposal = chat.messages.find(message => message.id === messageId)?.proposal;
    if (!proposal || expected && (expected.script !== proposal.script || expected.checkId !== proposal.checkId ||
        JSON.stringify(expected.artifacts) !== JSON.stringify(proposal.artifacts))) throw Error('候选版本已变化，请刷新查看');
    if (proposal.status !== 'pending') {
      if (proposal.status === status && (status !== 'applied' || episode.revision === proposal.baseRevision + 1 && episode.script === proposal.script)) return { episode, chat };
      throw Error('该候选已处理，请刷新查看');
    }
    if (status === 'keep') {
      if (!proposal.roughCut || isProposalStale(episode, proposal)) throw Error('请从当前粗剪中选择');
      if (proposal.kept) return { episode, chat };
      const next: StudioChat = { ...chat, updatedAt: Date.now(), messages: chat.messages.map(item =>
        item.id === messageId ? { ...item, proposal: { ...proposal, kept: true } } : item) };
      await result(chats.put(next));
      return { episode, chat: next };
    }
    const applied = status === 'applied';
    if (applied) {
      if (!source || !proposal.artifacts || JSON.stringify(proposal) !== JSON.stringify(verifiedProposal)) throw new Error('提案已变化，请重新查看');
      for (const ref of [source, proposal.artifacts.candidate, proposal.artifacts.check]) await currentArtifact(tx, ref);
      if (episode.selectedManuscriptId) await requireManuscriptApproval(tx, episode, source);
    }
    if (applied && isProposalStale(episode, proposal)) {
      throw new Error('本集定稿、剧本或画幅已更新，请按当前版本重新试跑。');
    }
    const updatedAt = Date.now();
    const nextChat: StudioChat = { ...chat, updatedAt, messages: chat.messages.map(message => message.id === messageId ? {
      ...message, proposal: { ...proposal, status },
      ...(applied && proposal.exportAfterApply && { videoExport: {
        requestId: crypto.randomUUID(), options: proposal.exportAfterApply, revision: episode.revision + 1, status: 'approval',
      } }),
    } : message) };
    const nextEpisode = applied ? {
      ...episode, script: proposal.script, revision: episode.revision + 1,
      scriptManuscriptId: episode.selectedManuscriptId, directScript: !episode.selectedManuscriptId, updatedAt,
    } : episode;
    await Promise.all([result(chats.put(nextChat)), applied && result(tx.objectStore('episodes').put(nextEpisode))]);
    return { episode: nextEpisode, chat: nextChat };
  });
}

export type DraftAction = 'saved' | 'cut' | 'plan' | 'rejected';
export async function decideManuscriptProposal(projectId: string, chatId: string, messageId: string, action: DraftAction,
  expected: NonNullable<ProjectMessage['manuscriptProposal']>, tulaiTerms?: QueuedChatMessage['tulaiTerms']) {
  return write(ARTIFACT_STORES, async tx => {
    const chats = tx.objectStore('chats');
    const chat: StudioChat | undefined = await result(chats.get(chatId));
    if (!chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const message = chat.messages.find(item => item.id === messageId);
    const proposal = message?.manuscriptProposal;
    const status = action === 'cut' || action === 'plan' ? 'applied' : action;
    if (!message || !proposal || proposal.episodeId !== episode.id || !sameArtifact(expected.artifact, proposal.artifact)) throw Error('原稿版本已变化');
    if (proposal.status === status && (status !== 'applied' || proposal.continuation?.action === action)) return { episode, chat };
    if (proposal.status !== expected.status || !['pending', 'saved'].includes(proposal.status)) throw Error('原稿已在另一窗口处理，请刷新查看');
    if (action !== 'rejected') await currentArtifact(tx, proposal.artifact);
    let continuation = proposal.continuation;
    let nextEpisode = episode;
    let messageQueue = chat.messageQueue;
    if (action === 'cut' || action === 'plan') {
      if (proposal.episodeId !== episode.id || ((episode.selectedManuscriptId ?? null) !== proposal.previousId &&
        episode.selectedManuscriptId !== proposal.resourceId)) throw new Error('本集定稿已有变化，请让导演重新建议');
      const resource: ProjectResource | undefined = await result(tx.objectStore('resources').get(proposal.resourceId));
      if (resource?.kind !== 'manuscript' || resource.projectId !== projectId || resource.artifact.episodeId !== episode.id || !sameArtifact(resource.artifact, proposal.artifact)) throw new Error('找不到本集的这份原稿');
      const manuscriptApprovalId = await approveManuscript(tx, episode, resource.artifact);
      nextEpisode = { ...episode, selectedManuscriptId: resource.id, manuscriptApprovalId, directScript: false, updatedAt: Date.now() };
      await result(tx.objectStore('episodes').put(nextEpisode));
      // Commit the answer and the next step together. A repeated click sees an applied proposal.
      continuation = { id: crypto.randomUUID(), action };
      const owner = chat.messages.slice().reverse().find(item => item.role === 'user');
      const media = action === 'cut' && owner && owner.id === message.roundId ? requestedMedia(owner.text) : undefined;
      const entry: QueuedChatMessage = {
        id: continuation.id, version: 0, model: proposal.model, reasoningEffort: proposal.reasoningEffort, tulaiTerms,
        text: action === 'plan' ? `已确认原稿《${resource.title}》，请先出拍摄方案，暂不开拍。` : `已确认原稿《${resource.title}》，继续编排本集剧本。`, sources: [], files: [],
        manuscriptDecision: { action, approvalId: manuscriptApprovalId, artifact: resource.artifact,
          ...(media?.image && { image: true }), ...(media?.speech && { speech: true }) },
      };
      // This explicit card click starts a fresh turn even after a failed writer response.
      messageQueue = { ...messageQueue, items: [entry, ...messageQueue?.items ?? []], immediateId: entry.id, paused: undefined };
    }
    const nextChat: StudioChat = {
      ...chat, messageQueue, updatedAt: Date.now(),
      messages: chat.messages.map(item => item === message ? { ...item, manuscriptProposal: { ...proposal, status, continuation } } : item),
    };
    await result(chats.put(nextChat));
    return { episode: nextEpisode, chat: nextChat };
  });
}

// Read previously checked candidates from this workspace, preserving exact source.
export function passedCandidates(chat: StudioChat): ScriptCandidate[] {
  const accepted: ScriptCandidate[] = [];
  const seen = new Set<string>();
  const failed = new Map<string, (StageFraming | undefined)[]>();
  for (const message of [...chat.messages].reverse()) {
    for (const tool of [...(message.tools ?? [])].reverse()) {
      const script = tool.stageCheckSnapshot?.script;
      if (!script || tool.stageCheckSnapshot?.purpose === 'probe' || seen.has(script)) continue;
      if (tool.stageCheck?.status === 'failed') {
        failed.set(script, [...(failed.get(script) ?? []), tool.stageCheckSnapshot?.framing]);
        continue;
      }
      const candidate = stageCandidateForTool(tool);
      if (!candidate) continue;
      const framing = candidate.framing;
      if (failed.get(script)?.some(check => !check || !framing || sameStageFraming(check, framing))) continue;
      accepted.push(candidate);
      seen.add(script);
      if (accepted.length === 4) return accepted;
    }
  }
  return accepted;
}

export function reviewedCandidate(episode: StudioEpisode, candidate: ScriptCandidate, exportAfterApply?: MediaExportOptions): NonNullable<ProjectMessage['proposal']> {
  if (!matchesStage(candidate.report.evidence, stageBinding(episode.stageId))) throw new Error('候选与剧集舞台版本不一致');
  return {
    ...proposalFromCandidate(episode.script, candidate), before: episode.script, baseRevision: episode.revision,
    episodeId: episode.id, manuscriptId: episode.selectedManuscriptId ?? null, status: 'pending', exportAfterApply,
  };
}

export function stageCandidateForTool(tool: ProjectToolCall): ScriptCandidate | undefined {
  const script = tool.stageCheckSnapshot?.script;
  if (script && tool.stageCheckSnapshot?.purpose !== 'probe' && tool.name === 'test_scene' && tool.state === 'done' && tool.stageCheckId && ASSET_ID.test(tool.stageCheckId) &&
      tool.stageCheck && completeStageCheck(script, tool.stageCheck)) {
    return { checkId: tool.stageCheckId, script, report: tool.stageCheck, ...(tool.stageCheck.artifacts && { artifacts: tool.stageCheck.artifacts }),
      ...(tool.stageCheckSnapshot?.framing && { framing: tool.stageCheckSnapshot.framing }) };
  }
}

export async function saveVoiceProfile(id: string, role: Pick<VoiceProfile, 'actor' | 'speaker'>, value?: VoiceProfile) {
  return write('projects', async tx => {
    const store = tx.objectStore('projects');
    const project = await result<StudioProject | undefined>(store.get(id));
    if (!project) throw new Error('本地项目不存在');
    const profiles = (project.voiceProfiles ?? []).filter(item => item.actor !== role.actor || item.speaker !== role.speaker);
    if (value) profiles.push(profileSchema.parse({ ...value, actor: role.actor, speaker: role.speaker }));
    if (profiles.length > 300) throw new Error('每个项目最多保存 300 个声音档案');
    const next = { ...project, voiceProfiles: profiles, updatedAt: Date.now() };
    await result(store.put(next));
    return next;
  });
}

export async function approveVoice(episode: StudioEpisode, node: string, take?: { assetId: string; durationMs: number; fromChat?: boolean }) {
  return write(['projects', 'episodes', 'assets'], async tx => {
    const current = await ownedEpisode(tx, episode.projectId, episode.id);
    const project = await result<StudioProject | undefined>(tx.objectStore('projects').get(episode.projectId));
    const stage = productionStageFor(current.stageId);
    if (!project || !('dubbing' in stage) || current.revision !== episode.revision || current.script !== episode.script) throw new Error('剧本已更新，请重新核对台词');
    const voiceApprovals = (current.voiceApprovals ?? []).filter(item => item.node !== node);
    if (take) {
      const asset = await result<ProjectAsset | undefined>(tx.objectStore('assets').get(take.assetId));
      if (asset?.projectId !== current.projectId || !asset.type.startsWith('audio/')) throw new Error('本项目找不到该录音');
      const line = stage.dubbing.read(current.script).lines.find(row => row.node === node);
      if (!line) throw new Error('请重新核对台词');
      const profile = profileFor(project.voiceProfiles, line);
      if (take.fromChat && (!asset.voiceTake || !canConfirmTake(asset.voiceTake, current.id, line, profile))) {
        throw new Error('录音与本句或当前音色不符，请重新核对');
      }
      voiceApprovals.push({ node, text: line.text, actor: line.actor, speaker: line.speaker, assetId: asset.id, profile });
    }
    const script = stage.dubbing.bind(current.script, node, take);
    const next = { ...current, script, voiceApprovals, revision: current.revision + 1, updatedAt: Date.now() };
    await result(tx.objectStore('episodes').put(next));
    return next;
  });
}

export async function updateProjectInfo(id: string, title?: string, description?: string): Promise<StudioProject> {
  return write('projects', async tx => {
    const store = tx.objectStore('projects');
    const project: StudioProject | undefined = await result(store.get(id));
    if (!project) throw new Error('本地项目不存在');
    const fields = episodeFields(title ?? project.title, description ?? project.description);
    const next = { ...project, title: fields.title, description: fields.summary, updatedAt: Date.now() };
    await result(store.put(next));
    return next;
  });
}

// Commit the uploaded image, its resource record and the cover choice together.
export async function saveProjectCover(id: string, choice: string | null, upload?: File) {
  const image = upload && projectFiles(id, [upload])[0];
  if (image && !image.type.startsWith('image/')) throw new Error('请选择图片');
  const artifact = image && await mediaArtifact(image);
  return write(['projects', 'assets', ...(image ? ['artifacts', 'artifactHeads'] : [])], async tx => {
    const projects = tx.objectStore('projects');
    const project = await result<StudioProject | undefined>(projects.get(id));
    if (!project) throw new Error('本地项目不存在');
    const assets = tx.objectStore('assets');
    if (image) {
      await result(assets.add(image));
      await putMediaArtifact(tx, artifact);
    } else if (choice?.startsWith('asset:')) {
      const asset = await result<ProjectAsset | undefined>(assets.get(choice.slice(6)));
      if (asset?.projectId !== id || !asset.type.startsWith('image/')) throw new Error('请选择本项目的图片');
    }
    const next = { ...project, libraryCover: image ? `asset:${image.id}` : choice ?? undefined, updatedAt: Date.now() };
    await result(projects.put(next));
    return { project: next, image };
  });
}

export async function deleteLocalProject(projectId: string) {
  if (!isLocalProject(projectId)) throw new Error('只能删除本地项目');
  const childStores = ARTIFACT_STORES.filter(name => name !== 'projects');
  await write(['projects', ...childStores], async tx => {
    const projects = tx.objectStore('projects');
    if (!await result(projects.getKey(projectId))) throw new Error('本地项目已删除或不存在');
    await Promise.all(childStores.map(async name => {
      const store = tx.objectStore(name);
      const keys = await result(store.index(['episodes', 'chats', 'resources', 'assets'].includes(name) ? 'project' : 'projectId').getAllKeys(projectId));
      await Promise.all(keys.map(key => result(store.delete(key))));
    }));
    await result(projects.delete(projectId));
  });
}

export async function deleteEpisode(projectId: string, episodeId: string) {
  return write(['projects', 'episodes', 'chats'], async tx => {
    const episode = await ownedEpisode(tx, projectId, episodeId);
    const projects = tx.objectStore('projects');
    const project: StudioProject | undefined = await result(projects.get(projectId));
    if (!project) throw new Error('本地项目不存在');
    const chats = tx.objectStore('chats');
    const rows: StudioChat[] = await result(chats.index('project').getAll(projectId));
    const removed = rows.filter(chat => chat.episodeId === episodeId).map(chat => chat.id);
    await Promise.all([
      result(tx.objectStore('episodes').delete(episodeId)),
      result(projects.put({ ...project, lastEpisodeNumber: Math.max(project.lastEpisodeNumber ?? 0, episode.number) })),
      ...removed.map(id => result(chats.delete(id))),
    ]);
    return removed;
  });
}

export async function deleteChat(projectId: string, chatId: string): Promise<{ deletedId: string; replacement?: StudioChat }> {
  return write('chats', async tx => {
    const store = tx.objectStore('chats');
    const chat: StudioChat | undefined = await result(store.get(chatId));
    if (!chat || chat.projectId !== projectId) throw new Error('对话已删除或不存在');
    const rows: StudioChat[] = await result(store.index('project').getAll(projectId));
    const siblings = rows.filter(item => item.episodeId === chat.episodeId && item.id !== chatId);
    await result(store.delete(chatId));
    if (siblings.length > 0) return { deletedId: chatId };
    const replacement = blankChat(projectId, chat.episodeId);
    await result(store.add(replacement));
    return { deletedId: chatId, replacement };
  });
}

export async function deleteProjectResource(projectId: string, resourceId: string): Promise<{ updatedEpisodes: StudioEpisode[] }> {
  return write(['resources', 'episodes'], async tx => {
    const resources = tx.objectStore('resources');
    const resource: ProjectResource | undefined = await result(resources.get(resourceId));
    if (!resource || resource.projectId !== projectId) throw new Error('资源已删除或不存在');
    await result(resources.delete(resourceId));
    const updatedEpisodes: StudioEpisode[] = [];
    if (resource.kind === 'manuscript') {
      const episodesStore = tx.objectStore('episodes');
      const episodes: StudioEpisode[] = await result(episodesStore.index('project').getAll(projectId));
      const now = Date.now();
      for (const ep of episodes) {
        if (ep.selectedManuscriptId === resourceId) {
          const next: StudioEpisode = { ...ep, selectedManuscriptId: undefined, updatedAt: now };
          await result(episodesStore.put(next));
          updatedEpisodes.push(next);
        }
      }
    }
    return { updatedEpisodes };
  });
}

export async function deleteProjectAsset(projectId: string, assetId: string): Promise<void> {
  await write(['assets', 'projects'], async tx => {
    const store = tx.objectStore('assets');
    const asset: ProjectAsset | undefined = await result(store.get(assetId));
    if (!asset || asset.projectId !== projectId) throw new Error('素材已删除或不存在');
    const projects = tx.objectStore('projects');
    const project = await result<StudioProject | undefined>(projects.get(projectId));
    if (project?.libraryCover === `asset:${assetId}`) await result(projects.put({ ...project, libraryCover: undefined }));
    await result(store.delete(assetId));
  });
}

export async function listResources(projectId: string): Promise<ProjectResource[]> {
  const db = await database();
  const resources: ProjectResource[] = await result(db.transaction('resources').objectStore('resources').index('project').getAll(projectId));
  return resources.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveAgentManuscript(
  projectId: string, chatId: string, messageId: string, saveId: string, draft: ManuscriptDraft,
): Promise<ManuscriptResource> {
  if (!isManuscriptDraft(draft) || !ASSET_ID.test(saveId) || !ASSET_ID.test(messageId)) throw new Error('原稿结构或来源无效');
  const chat = await getChat(projectId, chatId);
  const message = chat.messages.find(item => item.id === messageId);
  if (message?.member !== 'writer' && message?.member !== 'director') throw new Error('找不到原稿来源成员');
  const saved = await saveArtifact({ projectId, episodeId: chat.episodeId, chatId, runId: message.roundId ?? saveId, taskId: messageId, actor: message.member, fence: message.runFence },
    { kind: 'manuscript', body: { title: draft.title, scenes: draft.scenes, ...(draft.markdown && { markdown: draft.markdown }) }, summary: draft.title, idempotencyKey: draft.idempotencyKey, manuscriptParent: draft.previous });
  if (saved.kind !== 'manuscript') throw new Error('原稿存储类型错误');
  // Return exactly the resource written in the artifact transaction, including
  // its prior episodes and parent, so a newly shown card matches a reloaded card.
  const db = await database();
  const resource = await result<ProjectResource | undefined>(db.transaction('resources').objectStore('resources').get(saved.id));
  if (resource?.kind !== 'manuscript' || !sameArtifact(resource.artifact, artifactRef(saved))) throw new Error('刚保存的原稿已变更或移除。');
  return resource;
}

export function sourceUrl(value: string): string {
  const url = normalizeSourceUrl(value);
  if (!url) throw new Error('请使用有效的 HTTP 或 HTTPS 链接');
  return url;
}

export async function saveProjectResearch(projectId: string, source: SearchSource, fence?: RunFence, signal?: AbortSignal): Promise<ResearchResource> {
  const url = sourceUrl(source.url);
  const id = `research:${projectId}:${url}`;
  return write(['projects', 'resources', 'runLeases'], async tx => {
    signal?.throwIfAborted();
    if (fence) await assertRunFence(tx, fence);
    if (!await result(tx.objectStore('projects').getKey(projectId))) throw new Error('本地项目不存在');
    const store = tx.objectStore('resources');
    const previous: ResearchResource | undefined = await result(store.get(id));
    const saved: ResearchResource = {
      id, projectId, kind: 'research', url, title: previous?.title ?? (source.title.trim() || new URL(url).hostname).slice(0, 255),
      snippet: previous?.snippet || source.snippet?.trim().slice(0, RESEARCH_TEXT_LIMIT),
      provider: previous?.provider || source.provider?.slice(0, 100),
      searchedAt: previous?.searchedAt ?? (source.searchedAt && source.searchedAt <= Date.now() && source.searchedAt > 0 ? source.searchedAt : undefined),
      createdAt: previous?.createdAt ?? Date.now(),
    };
    await result(store.put(saved));
    signal?.throwIfAborted();
    return saved;
  });
}

export async function saveProjectNote(projectId: string, title: string, text: string, fence?: RunFence, signal?: AbortSignal): Promise<ProjectNote> {
  const digest = await hashContract({ title, text });
  const id = `note:${projectId}:${digest.slice(7)}`;
  return write(['projects', 'resources', 'runLeases'], async tx => {
    signal?.throwIfAborted();
    if (fence) await assertRunFence(tx, fence);
    if (!await result(tx.objectStore('projects').getKey(projectId))) throw new Error('本地项目不存在');
    const store = tx.objectStore('resources');
    const previous = await result<ProjectNote | undefined>(store.get(id));
    if (previous) return previous;
    const note: ProjectNote = { id, projectId, kind: 'note', title, text, createdAt: Date.now() };
    await result(store.add(note));
    signal?.throwIfAborted();
    return note;
  });
}

export async function listAssets(projectId: string): Promise<ProjectAsset[]> {
  const db = await database();
  return result(db.transaction('assets').objectStore('assets').index('project').getAll(projectId));
}

function projectFiles(projectId: string, files: File[], source?: ProjectAsset['source']): ProjectAsset[] {
  return files.map(file => {
    if (!isSupportedAsset(file.type)) throw new Error(`暂不支持 ${file.name} 的文件格式`);
    if (!file.size || file.size > MAX_PROJECT_ASSET_BYTES) throw new Error(`${file.name} 须小于或等于 25 MB`);
    return { id: crypto.randomUUID(), projectId, name: file.name, type: file.type, file, addedAt: Date.now(), source };
  });
}

export async function addProjectFiles(projectId: string, files: File[], source?: ProjectAsset['source'], voiceTake?: VoiceTake): Promise<ProjectAsset[]> {
  const assets = projectFiles(projectId, files, source);
  if (voiceTake && assets.length === 1) assets[0].voiceTake = voiceTake;
  const artifacts = await Promise.all(assets.map(mediaArtifact));
  return write(['projects', 'assets', 'artifacts', 'artifactHeads'], async tx => {
    if (!await result(tx.objectStore('projects').getKey(projectId))) throw new Error('本地项目不存在');
    const store = tx.objectStore('assets');
    await Promise.all(assets.map((item, i) => Promise.all([result(store.add(item)), putMediaArtifact(tx, artifacts[i])])));
    return assets;
  });
}

export async function saveGeneratedImage(projectId: string, { id, name, type, base64 }: GeneratedImage, generation?: { scope: ArtifactScope; taskId: string }): Promise<ProjectAsset> {
  if (!ASSET_ID.test(id) || !['image/png', 'image/jpeg', 'image/webp'].includes(type) ||
      !base64 || base64.length > Math.ceil(MAX_PROJECT_ASSET_BYTES / 3) * 4) throw new Error('生成图片的数据无效');
  const encoded = atob(base64);
  const pixels = new Uint8Array(encoded.length);
  for (let index = 0; index < encoded.length; index++) pixels[index] = encoded.charCodeAt(index);
  if (!pixels.length || pixels.length > MAX_PROJECT_ASSET_BYTES) throw new Error('生成图片超出素材大小限制');
  const asset: ProjectAsset = { id, name, type, projectId, file: new Blob([pixels], { type }), addedAt: Date.now(), source: { kind: 'generated' } };
  const artifact = await mediaArtifact(asset);
  if (generation && artifact?.kind === 'asset') {
    await saveArtifact(generation.scope, { kind: 'asset', body: { ...artifact.body, origin: { kind: 'generated', provider: 'APIMart', taskId: generation.taskId } }, summary: name, idempotencyKey: `image:${generation.taskId}`, media: asset });
    return asset;
  }
  return write(['projects', 'assets', 'artifacts', 'artifactHeads'], async tx => {
    const project = await result(tx.objectStore('projects').getKey(projectId));
    if (!project) throw new Error('找不到生成图片所属的项目');
    const store = tx.objectStore('assets');
    const previous = await result(store.get(id)) as ProjectAsset | undefined;
    if (previous) {
      if (previous.projectId !== projectId) throw new Error('生成图片的素材 ID 冲突');
      return previous;
    }
    await result(store.add(asset));
    await putMediaArtifact(tx, artifact);
    return asset;
  });
}

export function assetsForScript(stageId: ProductionStageId, script: string, assets: ProjectAsset[]): ProjectAsset[] {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  return productionStageFor(stageId).referencedAssets(script).map(id => {
    const asset = byId.get(id);
    if (!asset) throw new Error(`找不到剧本引用的本地素材 ${id}`);
    return asset;
  });
}

async function approveManuscript(tx: IDBTransaction, episode: StudioEpisode, ref: ArtifactRef) {
  const artifact = await currentArtifact(tx, ref);
  const approval = approvalSchema.parse({ protocolVersion: PRODUCTION_PROTOCOL, id: crypto.randomUUID(), projectId: episode.projectId,
    episodeId: episode.id, runId: artifact.runId, action: 'manuscript', target: ref, status: 'approved', requestedBy: 'director', decidedBy: 'owner', decidedAt: Date.now() });
  await result(tx.objectStore('approvals').add(approval));
  return approval.id;
}

export async function saveGeneratedMedia(projectId: string, media: import('../director/mediaGeneration').GeneratedMedia, scope: ArtifactScope) {
  const maximum = media.type.startsWith('video/') ? MAX_RENDER_ASSET_BYTES : MAX_PROJECT_ASSET_BYTES;
  if (!ASSET_ID.test(media.id) || !isSupportedAsset(media.type) || !/^(audio|video)\//.test(media.type) ||
      media.base64.length > Math.ceil(maximum / 3) * 4) throw new Error('生成媒体格式或大小无效');
  const existing = (await listAssets(projectId)).find(asset => asset.id === media.id);
  if (existing) {
    const artifact = await readArtifact({ ...scope, actor: 'owner' }, (await listArtifacts(projectId)).find(item => item.ref.id === 'asset:' + media.id)!.ref);
    if (artifact.kind !== 'asset' || artifact.body.origin.kind !== 'generated' || artifact.body.origin.taskId !== media.providerTaskId) throw new Error('媒体来源冲突');
    return existing;
  }
  const bytes = Uint8Array.from(atob(media.base64), char => char.charCodeAt(0));
  if (!bytes.length || bytes.length > maximum) throw new Error('生成媒体超出素材容量');
  const asset: ProjectAsset = { voiceTake: media.voiceTake, id: media.id, projectId, name: media.name, type: media.type, file: new Blob([bytes], { type: media.type }), addedAt: Date.now(), source: media.model === 'suno' ? { kind: 'generated', music: true } : { kind: 'generated' } };
  if (media.coverBase64 && /^image\/(jpeg|png|webp)$/.test(media.coverType ?? '') && media.coverBase64.length < 7_000_000) {
    asset.cover = new Blob([Uint8Array.from(atob(media.coverBase64), char => char.charCodeAt(0))], { type: media.coverType });
  }
  const artifact = await mediaArtifact(asset);
  if (!artifact || artifact.kind !== 'asset') throw new Error('无法创建媒体工件');
  const origin = JSON.parse(JSON.stringify({ kind: 'generated', provider: media.model === FISH_MODEL ? 'Fish Audio' : 'APIMart', taskId: media.providerTaskId, model: media.model,
    resultIndex: media.resultIndex, durationSeconds: media.durationSeconds, credits: media.credits, cost: media.cost, lyrics: media.lyrics,
    taskType: media.taskType, trackType: media.trackType, billableDurationMs: media.billableDurationMs }));
  await saveArtifact(scope, { kind: 'asset', body: { ...artifact.body, origin }, summary: media.name,
    idempotencyKey: 'media:' + media.providerTaskId + ':' + media.id, media: asset });
  return asset;
}
