import type { PublicationArtwork } from '../portfolio/publicationArtwork.ts';
import { isLocalProject, type WorkspaceDeletion } from '../director/workspaceTools.ts';
import {
  EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT, RESEARCH_TEXT_LIMIT, isManuscriptDraft,
  type AgentAsset, type AgentDelivery, type AgentMessage, type AgentToolCall, type GeneratedImage, type ManuscriptDraft, type ManuscriptProposal, type ScriptProposal, type SearchSource, type RoleConfig, type SpecialistRole, type StudioRole,
} from '../director/agentProtocol.ts';
import { ASSET_ID, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, referencedAssets } from '../director/projectAssets.ts';
import { sameStageFraming, type ExportJobState, type StageFraming, type VideoExportOptions } from '../director/stageApi.ts';
import type { ContextSummary, ContextUsage } from '../director/contextProtocol';
import { completeStageCheck, proposalFromCandidate, type ScriptCandidate } from '../director/scriptDelivery.ts';
import { normalizeSourceUrl } from '../director/citations.ts';
import { beginQueuedMessage, EMPTY_QUEUE, finishQueuedMessage, isProposalStale, type ChatMessageQueue, type QueuePause, type QueuedChatMessage } from './messageQueue.ts';

export { isProposalStale } from './messageQueue.ts';

export interface StageCheckSnapshot {
  script: string;
  scene?: string;
  framing?: StageFraming;
}

export type ProjectToolCall = AgentToolCall & { stageCheckSnapshot?: StageCheckSnapshot; startedAt?: number; endedAt?: number };

export interface ProjectVideoExport {
  requestId: string;
  options: VideoExportOptions;
  revision: number;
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
  id: string;
  role: AgentMessage['role'] | 'system';
  tools?: ProjectToolCall[];
  citationSources?: SearchSource[];
  attachments?: (string | Omit<AgentAsset, 'image'>)[];
  modelLabel?: string;
  task?: string;
  assignedBy?: 'director' | 'owner';
  receives?: AgentDelivery[];
  roundId?: string;
  startedAt?: number;
  endedAt?: number;
  videoExport?: ProjectVideoExport;
  workspaceDeletions?: WorkspaceDeletion[];
  failure?: string;
  thoughts?: MessageThought[];
  modelUsage?: ContextUsage[];
  replyStatus?: 'streaming' | 'stopped' | 'interrupted';
  manuscriptProposal?: ManuscriptProposal & { episodeId: string; previousId: string | null; status: 'pending' | 'applied' | 'rejected' };
  proposal?: ScriptProposal & {
    baseRevision: number;
    before: string;
    episodeId?: string;
    manuscriptId?: string | null;
    exportAfterApply?: VideoExportOptions;
    status: 'pending' | 'applied' | 'rejected';
  };
}

export interface StudioProject {
  id: string;
  title: string;
  description: string;
  baseUrl: string | null;
  bundledAssets: string[];
  lastEpisodeNumber?: number;
  updatedAt: number;
}

export interface StudioEpisode {
  id: string;
  projectId: string;
  number: number;
  title: string;
  summary: string;
  scriptFile: string;
  script: string;
  revision: number;
  allowLegacyScriptEditing?: boolean;
  directScript?: boolean;
  selectedManuscriptId?: string;
  scriptManuscriptId?: string;
  publicationArtwork?: PublicationArtwork;
  publicationDraft?: { title: string; description: string; genre: string };
  updatedAt: number;
}

interface ResourceBase {
  id: string;
  projectId: string;
  title: string;
  createdAt: number;
}

export interface ManuscriptResource extends ResourceBase {
  kind: 'manuscript';
  text: string;
  chatId: string;
  messageId: string;
}

export interface ResearchResource extends ResourceBase, SearchSource {
  kind: 'research';
}

export type ProjectResource = ManuscriptResource | ResearchResource;

export interface StudioChat {
  id: string;
  projectId: string;
  episodeId: string;
  title: string;
  messages: ProjectMessage[];
  members: SpecialistRole[];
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
type LegacyStudioProject = Omit<StudioProject, 'description'> & EpisodeScript & { messages?: ProjectMessage[]; members?: SpecialistRole[] };

export const NEW_CHAT_TITLE = '新对话';
export const MAX_CHAT_TITLE_LENGTH = 120;
export const legacyChatId = (projectId: string) => `legacy:${projectId}`;
export const defaultEpisodeId = (projectId: string) => `episode:${projectId}:1`;

function blankChat(projectId: string, episodeId: string, id: string = crypto.randomUUID(), updatedAt = Date.now()): StudioChat {
  return { projectId, episodeId, id, title: NEW_CHAT_TITLE, messages: [], members: [], updatedAt };
}

function defaultEpisode(projectId: string, updatedAt: number, initial?: Partial<EpisodeScript>): StudioEpisode {
  return {
    id: defaultEpisodeId(projectId), projectId, number: 1, title: '第 1 集', summary: '',
    scriptFile: initial?.scriptFile || 'episode-01.jsonl', script: initial?.script ?? '', revision: initial?.revision ?? 0,
    allowLegacyScriptEditing: Boolean(initial?.script?.trim()), updatedAt,
  };
}

export interface ProjectAsset {
  id: string;
  projectId: string;
  name: string;
  type: string;
  file: Blob;
  addedAt: number;
  source?: { kind: 'generated' } | { kind: 'web'; url: string };
}

export type ProjectSummary = Pick<StudioProject, 'id' | 'title' | 'description' | 'updatedAt'>;
const DB_NAME = 'win7-director-studio';
let opening: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      opening = undefined;
      reject(new Error('请关闭其他导演台标签页，再刷新以升级本地项目库'));
    };
    request.onupgradeneeded = event => {
      const db = request.result;
      if (event.oldVersion === 0) {
        db.createObjectStore('projects', { keyPath: 'id' });
        db.createObjectStore('assets', { keyPath: 'id' }).createIndex('project', 'projectId');
      }
      const tx = request.transaction!;
      const chats = event.oldVersion < 2 ? db.createObjectStore('chats', { keyPath: 'id' }) : tx.objectStore('chats');
      if (event.oldVersion < 2) chats.createIndex('project', 'projectId');
      const episodes = db.createObjectStore('episodes', { keyPath: 'id' });
      episodes.createIndex('project', 'projectId');
      db.createObjectStore('resources', { keyPath: 'id' }).createIndex('project', 'projectId');
      if (!event.oldVersion) return;

      const cursor = tx.objectStore('projects').openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        const { messages = [], members = [], script, scriptFile, revision, ...project } = row.value as LegacyStudioProject;
        const episode = defaultEpisode(project.id, project.updatedAt, { script, scriptFile, revision });
        episodes.add(episode);
        if (event.oldVersion === 1) {
          const chat = blankChat(project.id, episode.id, legacyChatId(project.id), project.updatedAt);
          chats.add({ ...chat, messages, members, title: messages.length || members.length ? '项目对话' : NEW_CHAT_TITLE });
        } else {
          let hadChats = false;
          const threads = chats.index('project').openCursor(project.id);
          threads.onsuccess = () => {
            const entry = threads.result;
            if (entry) {
              hadChats = true;
              entry.update({ ...entry.value, episodeId: episode.id });
              entry.continue();
            } else if (!hadChats) {
              chats.add(blankChat(project.id, episode.id, legacyChatId(project.id), project.updatedAt));
            }
          };
        }
        row.update({ ...project, description: '' });
        row.continue();
      };
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => {
      if (!blocked) { opening = undefined; reject(request.error); }
    };
  });
  return opening;
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write<T>(stores: string | string[], run: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const db = await database();
  const tx = db.transaction(stores, 'readwrite');
  const complete = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('本地保存已中断'));
  });
  try {
    const [value] = await Promise.all([run(tx), complete]);
    return value;
  } catch (error) {
    try { tx.abort(); } catch { /* Already closed. */ }
    throw error;
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await database();
  const records: StudioProject[] = await result(db.transaction('projects').objectStore('projects').getAll());
  return records.map(({ id, title, description, updatedAt }) => ({ id, title, description: description ?? '', updatedAt })).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<StudioProject | undefined> {
  const db = await database();
  return result(db.transaction('projects').objectStore('projects').get(id));
}

export async function createProject(project: StudioProject, script?: Partial<EpisodeScript>): Promise<StudioProject> {
  return write(['projects', 'episodes', 'chats'], async tx => {
    const store = tx.objectStore('projects');
    const existing: StudioProject | undefined = await result(store.get(project.id));
    if (existing) return existing;
    const episode = defaultEpisode(project.id, project.updatedAt, script);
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
  return episodes.sort((a, b) => a.number - b.number);
}

function episodeFields(title: string, summary: string) {
  if (!title.trim() || title.trim().length > EPISODE_TITLE_LIMIT || summary.trim().length > EPISODE_SUMMARY_LIMIT) {
    throw new Error('请检查剧集名称和简介的长度');
  }
  return { title: title.trim(), summary: summary.trim() };
}

export async function createEpisode(projectId: string, title: string, summary: string) {
  const fields = episodeFields(title, summary);
  return write(['projects', 'episodes', 'chats'], async tx => {
    const projects = tx.objectStore('projects');
    const project: StudioProject | undefined = await result(projects.get(projectId));
    if (!project) throw new Error('本地项目不存在');
    const store = tx.objectStore('episodes');
    const others: StudioEpisode[] = await result(store.index('project').getAll(projectId));
    const number = others.reduce((latest, episode) => Math.max(latest, episode.number), project.lastEpisodeNumber ?? 0) + 1;
    const episode: StudioEpisode = {
      ...defaultEpisode(projectId, Date.now()), ...fields, id: crypto.randomUUID(), number,
      scriptFile: `episode-${String(number).padStart(2, '0')}.jsonl`,
    };
    const chat = blankChat(projectId, episode.id);
    await Promise.all([
      result(store.add(episode)), result(tx.objectStore('chats').add(chat)), result(projects.put({ ...project, lastEpisodeNumber: number })),
    ]);
    return { episode, chat };
  });
}

async function ownedEpisode(tx: IDBTransaction, projectId: string, id: string): Promise<StudioEpisode> {
  const episode: StudioEpisode | undefined = await result(tx.objectStore('episodes').get(id));
  if (!episode || episode.projectId !== projectId) throw new Error('找不到这个项目中的剧集');
  return episode;
}

export async function updateEpisode(projectId: string, id: string, change: (episode: StudioEpisode) => StudioEpisode): Promise<StudioEpisode> {
  return write('episodes', async tx => {
    const episode = await ownedEpisode(tx, projectId, id);
    const next = { ...change(episode), updatedAt: Date.now() };
    await result(tx.objectStore('episodes').put(next));
    return next;
  });
}

export async function getEpisodeForExport(projectId: string, episodeId: string) {
  const db = await database();
  return ownedEpisode(db.transaction('episodes'), projectId, episodeId);
}

export function updateEpisodeInfo(projectId: string, id: string, title?: string, summary?: string) {
  return updateEpisode(projectId, id, episode => ({
    ...episode, ...episodeFields(title ?? episode.title, summary ?? episode.summary),
  }));
}

export async function selectEpisodeManuscript(projectId: string, episodeId: string, resourceId: string | undefined) {
  return write(['episodes', 'resources'], async tx => {
    const episode = await ownedEpisode(tx, projectId, episodeId);
    if (resourceId) {
      const resource: ProjectResource | undefined = await result(tx.objectStore('resources').get(resourceId));
      if (!resource || resource.kind !== 'manuscript' || resource.projectId !== projectId) throw new Error('请选用当前项目里的原稿');
    }
    const next = { ...episode, selectedManuscriptId: resourceId, directScript: resourceId ? false : episode.directScript, updatedAt: Date.now() };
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
  return write('chats', async tx => {
    const chats = tx.objectStore('chats');
    const stored = await ownedChat(tx, projectId, id);
    const next = { ...change(stored), updatedAt: Date.now() };
    await result(chats.put(next));
    return next;
  });
}

export function sendQueuedMessage(projectId: string, id: string, entry: QueuedChatMessage, preparedEpisode: StudioEpisode,
  prepare: (stored: StudioChat, files: ProjectAsset[]) => StudioChat, signal: AbortSignal) {
  // Remove the pending entry, append its user message, and register any attachments in one transaction.
  return write(['chats', 'episodes', 'assets'], async tx => {
    const chat = await ownedChat(tx, projectId, id);
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const queue = beginQueuedMessage(chat, episode, entry);
    if (!queue || episode.id !== preparedEpisode.id || episode.revision !== preparedEpisode.revision ||
      episode.script !== preparedEpisode.script || episode.selectedManuscriptId !== preparedEpisode.selectedManuscriptId) return;
    signal.throwIfAborted();
    const assets = projectFiles(projectId, entry.files);
    const next = { ...prepare(chat, assets), messageQueue: queue, updatedAt: Date.now() };
    await Promise.all([result(tx.objectStore('chats').put(next)), ...assets.map(asset => result(tx.objectStore('assets').add(asset)))]);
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

export async function applyChatProposal(projectId: string, chatId: string, messageId: string, status: 'applied' | 'rejected') {
  return write(['episodes', 'chats'], async tx => {
    const chats = tx.objectStore('chats');
    const chat: StudioChat | undefined = await result(chats.get(chatId));
    if (!chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const proposal = chat.messages.find(message => message.id === messageId)?.proposal;
    if (!proposal || proposal.status !== 'pending') return { episode, chat };
    const applied = status === 'applied';
    if (applied && isProposalStale(episode, proposal)) {
      throw new Error('本集定稿或剧本已更新，请让导演重新提出改动');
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

export async function decideManuscriptProposal(projectId: string, chatId: string, messageId: string, status: 'applied' | 'rejected') {
  return write(['episodes', 'chats', 'resources'], async tx => {
    const chats = tx.objectStore('chats');
    const chat: StudioChat | undefined = await result(chats.get(chatId));
    if (!chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
    const episode = await ownedEpisode(tx, projectId, chat.episodeId);
    const message = chat.messages.find(item => item.id === messageId);
    const proposal = message?.manuscriptProposal;
    if (!message || proposal?.status !== 'pending') return { episode, chat };
    let nextEpisode = episode;
    if (status === 'applied') {
      if (proposal.episodeId !== episode.id || ((episode.selectedManuscriptId ?? null) !== proposal.previousId &&
        episode.selectedManuscriptId !== proposal.resourceId)) throw new Error('本集定稿已有变化，请让导演重新建议');
      const resource: ProjectResource | undefined = await result(tx.objectStore('resources').get(proposal.resourceId));
      if (resource?.kind !== 'manuscript' || resource.projectId !== projectId) throw new Error('找不到当前项目的这份原稿');
      nextEpisode = { ...episode, selectedManuscriptId: resource.id, directScript: false, updatedAt: Date.now() };
      await result(tx.objectStore('episodes').put(nextEpisode));
    }
    const nextChat = {
      ...chat, updatedAt: Date.now(),
      messages: chat.messages.map(item => item === message ? { ...item, manuscriptProposal: { ...proposal, status } } : item),
    };
    await result(chats.put(nextChat));
    return { episode: nextEpisode, chat: nextChat };
  });
}

// Earlier studio versions already persisted the exact input of every stage
// check in the originating chat. Recover it without asking a model to rewrite it.
export function passedCandidates(chat: StudioChat): ScriptCandidate[] {
  const accepted: ScriptCandidate[] = [];
  const seen = new Set<string>();
  const failed = new Map<string, (StageFraming | undefined)[]>();
  for (const message of [...chat.messages].reverse()) {
    for (const tool of [...(message.tools ?? [])].reverse()) {
      const script = tool.stageCheckSnapshot?.script;
      if (!script || seen.has(script)) continue;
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

export function reviewedCandidate(episode: StudioEpisode, candidate: ScriptCandidate, exportAfterApply?: VideoExportOptions): NonNullable<ProjectMessage['proposal']> {
  return {
    ...proposalFromCandidate(episode.script, candidate), before: episode.script, baseRevision: episode.revision,
    episodeId: episode.id, manuscriptId: episode.selectedManuscriptId ?? null, status: 'pending', exportAfterApply,
  };
}

export function stageCandidateForTool(tool: ProjectToolCall): ScriptCandidate | undefined {
  const script = tool.stageCheckSnapshot?.script;
  if (script && tool.name === 'test_scene' && tool.state === 'done' && tool.stageCheckId && ASSET_ID.test(tool.stageCheckId) &&
      tool.stageCheck && completeStageCheck(script, tool.stageCheck)) {
    return { checkId: tool.stageCheckId, script, report: tool.stageCheck,
      ...(tool.stageCheckSnapshot?.framing && { framing: tool.stageCheckSnapshot.framing }) };
  }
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

export async function deleteLocalProject(projectId: string) {
  if (!isLocalProject(projectId)) throw new Error('只能删除本地项目');
  const childStores = ['episodes', 'chats', 'resources', 'assets'];
  await write(['projects', ...childStores], async tx => {
    const projects = tx.objectStore('projects');
    if (!await result(projects.getKey(projectId))) throw new Error('本地项目已删除或不存在');
    await Promise.all(childStores.map(async name => {
      const store = tx.objectStore(name);
      const keys = await result(store.index('project').getAllKeys(projectId));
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
  await write('assets', async tx => {
    const store = tx.objectStore('assets');
    const asset: ProjectAsset | undefined = await result(store.get(assetId));
    if (!asset || asset.projectId !== projectId) throw new Error('素材已删除或不存在');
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
  if (!isManuscriptDraft(draft) || !ASSET_ID.test(saveId) || !ASSET_ID.test(messageId)) throw new Error('原稿标题、正文或来源无效');
  const id = `manuscript:${chatId}:${saveId}`;
  return write(['chats', 'resources'], async tx => {
    const chat: StudioChat | undefined = await result(tx.objectStore('chats').get(chatId));
    const message = chat?.messages.find(item => item.id === messageId);
    if (!chat || chat.projectId !== projectId || message?.role !== 'assistant' || (message.member !== 'director' && message.member !== 'writer')) {
      throw new Error('找不到这份原稿在当前群聊中的来源');
    }
    const store = tx.objectStore('resources');
    const existing: ManuscriptResource | undefined = await result(store.get(id));
    if (existing) return existing;
    const resource: ManuscriptResource = {
      id, projectId, title: draft.title.trim(), kind: 'manuscript', text: draft.text, chatId, messageId, createdAt: Date.now(),
    };
    await result(store.add(resource));
    return resource;
  });
}

export function sourceUrl(value: string): string {
  const url = normalizeSourceUrl(value);
  if (!url) throw new Error('请使用有效的 HTTP 或 HTTPS 链接');
  return url;
}

export async function saveProjectResearch(projectId: string, source: SearchSource): Promise<ResearchResource> {
  const url = sourceUrl(source.url);
  const id = `research:${projectId}:${url}`;
  return write(['projects', 'resources'], async tx => {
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
    return saved;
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

export async function addProjectFiles(projectId: string, files: File[], source?: ProjectAsset['source']): Promise<ProjectAsset[]> {
  const assets = projectFiles(projectId, files, source);
  return write(['projects', 'assets'], async tx => {
    if (!await result(tx.objectStore('projects').getKey(projectId))) throw new Error('本地项目不存在');
    const store = tx.objectStore('assets');
    await Promise.all(assets.map(item => result(store.add(item))));
    return assets;
  });
}

export async function saveGeneratedImage(projectId: string, { id, name, type, base64 }: GeneratedImage): Promise<ProjectAsset> {
  if (!ASSET_ID.test(id) || !['image/png', 'image/jpeg', 'image/webp'].includes(type) ||
      !base64 || base64.length > Math.ceil(MAX_PROJECT_ASSET_BYTES / 3) * 4) throw new Error('生成图片的数据无效');
  const encoded = atob(base64);
  const pixels = new Uint8Array(encoded.length);
  for (let index = 0; index < encoded.length; index++) pixels[index] = encoded.charCodeAt(index);
  if (!pixels.length || pixels.length > MAX_PROJECT_ASSET_BYTES) throw new Error('生成图片超出素材大小限制');
  const asset: ProjectAsset = { id, name, type, projectId, file: new Blob([pixels], { type }), addedAt: Date.now(), source: { kind: 'generated' } };
  return write(['projects', 'assets'], async tx => {
    const project = await result(tx.objectStore('projects').getKey(projectId));
    if (!project) throw new Error('找不到生成图片所属的项目');
    const store = tx.objectStore('assets');
    const previous = await result(store.get(id)) as ProjectAsset | undefined;
    if (previous) {
      if (previous.projectId !== projectId) throw new Error('生成图片的素材 ID 冲突');
      return previous;
    }
    await result(store.add(asset));
    return asset;
  });
}

export function assetsForScript(script: string, assets: ProjectAsset[]): ProjectAsset[] {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  return referencedAssets(script).map(id => {
    const asset = byId.get(id);
    if (!asset) throw new Error(`找不到剧本引用的本地素材 ${id}`);
    return asset;
  });
}
