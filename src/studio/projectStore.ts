import type { AgentAsset, AgentMessage, AgentToolCall, GeneratedImage, ScriptProposal, SpecialistRole } from '../director/agentProtocol';
import { ASSET_ID, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, referencedAssets } from '../director/projectAssets';

export interface MessageThought {
  step: number;
  text: string;
  durationMs?: number;
}

export interface ProjectMessage extends Omit<AgentMessage, 'role'> {
  id: string;
  role: AgentMessage['role'] | 'system';
  tools?: AgentToolCall[];
  attachments?: (string | Omit<AgentAsset, 'image'>)[];
  modelLabel?: string;
  task?: string;
  assignedBy?: 'director' | 'owner';
  failure?: string;
  thoughts?: MessageThought[];
  replyStatus?: 'streaming' | 'stopped' | 'interrupted';
  proposal?: ScriptProposal & { baseRevision: number; before: string; status: 'pending' | 'applied' | 'rejected' };
}

export interface StudioProject {
  id: string;
  title: string;
  scriptFile: string;
  script: string;
  baseUrl: string | null;
  bundledAssets: string[];
  revision: number;
  updatedAt: number;
}

export interface StudioChat {
  id: string;
  projectId: string;
  title: string;
  messages: ProjectMessage[];
  members: SpecialistRole[];
  updatedAt: number;
  pinned?: boolean;
}

export type StudioChatSummary = Pick<StudioChat, 'id' | 'projectId' | 'title' | 'updatedAt' | 'pinned'>;

export function summarizeChat({ id, projectId, title, updatedAt, pinned }: StudioChat): StudioChatSummary {
  return { id, projectId, title, updatedAt, pinned };
}

type LegacyStudioProject = StudioProject & { messages?: ProjectMessage[]; members?: SpecialistRole[] };

export const NEW_CHAT_TITLE = '新对话';
export const MAX_CHAT_TITLE_LENGTH = 120;
export const legacyChatId = (projectId: string) => `legacy:${projectId}`;

function blankChat(projectId: string, id: string = crypto.randomUUID(), updatedAt = Date.now()): StudioChat {
  return { projectId, id, title: NEW_CHAT_TITLE, messages: [], members: [], updatedAt };
}

export interface ProjectAsset {
  id: string;
  projectId: string;
  name: string;
  type: string;
  file: Blob;
  addedAt: number;
}

export type ProjectSummary = Pick<StudioProject, 'id' | 'title' | 'updatedAt'>;
const DB_NAME = 'win7-director-studio';
let opening: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (event.oldVersion === 0) {
        db.createObjectStore('projects', { keyPath: 'id' });
        db.createObjectStore('assets', { keyPath: 'id' }).createIndex('project', 'projectId');
      }
      const chats = db.createObjectStore('chats', { keyPath: 'id' });
      chats.createIndex('project', 'projectId');
      if (event.oldVersion !== 1) return;
      const cursor = request.transaction!.objectStore('projects').openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        const { messages = [], members = [], ...project } = row.value as LegacyStudioProject;
        const chat = blankChat(project.id, legacyChatId(project.id), project.updatedAt);
        chats.add({ ...chat, messages, members, title: messages.length || members.length ? '项目对话' : NEW_CHAT_TITLE });
        row.update(project);
        row.continue();
      };
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => { opening = undefined; reject(request.error); };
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
  return records.map(({ id, title, updatedAt }) => ({ id, title, updatedAt })).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<StudioProject | undefined> {
  const db = await database();
  return result(db.transaction('projects').objectStore('projects').get(id));
}

export async function createProject(project: StudioProject): Promise<StudioProject> {
  return write(['projects', 'chats'], async tx => {
    const store = tx.objectStore('projects');
    const existing: StudioProject | undefined = await result(store.get(project.id));
    if (existing) return existing;
    await result(store.add(project));
    await result(tx.objectStore('chats').add(blankChat(project.id)));
    return project;
  });
}

export async function listChats(projectId: string): Promise<StudioChat[]> {
  const db = await database();
  const chats: StudioChat[] = await result(db.transaction('chats').objectStore('chats').index('project').getAll(projectId));
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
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

export async function createChat(projectId: string): Promise<StudioChat> {
  const chat = blankChat(projectId);
  return write(['projects', 'chats'], async tx => {
    if (!await result(tx.objectStore('projects').getKey(projectId))) throw new Error('本地项目不存在');
    await result(tx.objectStore('chats').add(chat));
    return chat;
  });
}

export async function updateChat(projectId: string, id: string, change: (stored: StudioChat) => StudioChat): Promise<StudioChat> {
  return write('chats', async tx => {
    const chats = tx.objectStore('chats');
    const stored: StudioChat | undefined = await result(chats.get(id));
    if (!stored || stored.projectId !== projectId) throw new Error('找不到这条对话');
    const next = { ...change(stored), updatedAt: Date.now() };
    await result(chats.put(next));
    return next;
  });
}

export async function applyChatProposal(projectId: string, chatId: string, messageId: string, status: 'applied' | 'rejected') {
  return write(['projects', 'chats'], async tx => {
    const projects = tx.objectStore('projects');
    const chats = tx.objectStore('chats');
    const [project, chat]: [StudioProject | undefined, StudioChat | undefined] = await Promise.all([
      result(projects.get(projectId)), result(chats.get(chatId)),
    ]);
    if (!project || !chat || chat.projectId !== projectId) throw new Error('找不到这条对话');
    const proposal = chat.messages.find(message => message.id === messageId)?.proposal;
    if (!proposal || proposal.status !== 'pending') return { project, chat };
    const applied = status === 'applied';
    if (applied && (project.revision !== proposal.baseRevision || project.script !== proposal.before)) {
      throw new Error('剧本已更新，请让导演基于当前版本重新提出改动');
    }
    const updatedAt = Date.now();
    const nextChat = { ...chat, updatedAt, messages: chat.messages.map(message => message.id === messageId ? { ...message, proposal: { ...proposal, status } } : message) };
    const nextProject = applied ? { ...project, script: proposal.script, revision: project.revision + 1, updatedAt } : project;
    await Promise.all([result(chats.put(nextChat)), applied && result(projects.put(nextProject))]);
    return { project: nextProject, chat: nextChat };
  });
}

export async function updateProject(id: string, change: (project: StudioProject) => StudioProject): Promise<StudioProject> {
  return write('projects', async tx => {
    const store = tx.objectStore('projects');
    const project: StudioProject | undefined = await result(store.get(id));
    if (!project) throw new Error('本地项目不存在');
    const next = { ...change(project), updatedAt: Date.now() };
    await result(store.put(next));
    return next;
  });
}

export async function listAssets(projectId: string): Promise<ProjectAsset[]> {
  const db = await database();
  return result(db.transaction('assets').objectStore('assets').index('project').getAll(projectId));
}

export async function addProjectFiles(projectId: string, files: File[]): Promise<ProjectAsset[]> {
  const assets = files.map(file => {
    if (!isSupportedAsset(file.type)) throw new Error(`暂不支持 ${file.name} 的文件格式`);
    if (!file.size || file.size > MAX_PROJECT_ASSET_BYTES) throw new Error(`${file.name} 须小于或等于 25 MB`);
    return { id: crypto.randomUUID(), projectId, name: file.name, type: file.type, file, addedAt: Date.now() };
  });
  return write('assets', async tx => {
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
  const asset = { id, name, type, projectId, file: new Blob([pixels], { type }), addedAt: Date.now() };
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
