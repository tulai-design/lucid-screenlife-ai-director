import { useEffect, useRef, useState } from 'react';
import { loadStoryProject, loadStoryRegistry, type StoryProjectManifest } from '../director/storyLoader';
import {
  addProjectFiles, applyChatProposal, createChat, createProject, getProject, listAssets, listChatSummaries, listChats, listProjects, saveGeneratedImage, summarizeChat, updateChat, updateProject,
  type ProjectAsset, type ProjectSummary, type StudioChat, type StudioChatSummary, type StudioProject,
} from './projectStore';
import type { GeneratedImage } from '../director/agentProtocol';

const BLANK: StudioProject = {
  id: '', title: '导演台', scriptFile: 'story.jsonl', script: '', baseUrl: null, bundledAssets: [], revision: 0, updatedAt: 0,
};

function legacyDraft(id: string): string | null {
  try { return localStorage.getItem(`win7-stage:studio:${id}`); }
  catch { return null; }
}

async function loadProject(id: string): Promise<StudioProject> {
  const saved = await getProject(id);
  if (saved) return saved;
  if (id === 'draft') return createProject({ ...BLANK, id, title: '本地草稿', script: legacyDraft(id) ?? '', updatedAt: Date.now() });
  if (id.startsWith('local-')) throw new Error('本地项目不存在');
  const builtIn = await loadStoryProject(id);
  if (!builtIn) throw new Error('无法读取内置剧本');
  return createProject({
    ...BLANK, id, title: builtIn.title, scriptFile: builtIn.scriptFile, script: legacyDraft(id) ?? builtIn.script,
    baseUrl: builtIn.baseUrl, bundledAssets: builtIn.assets ?? [], updatedAt: Date.now(),
  });
}

export function useStudioProjects(report: (message: string) => void) {
  const [builtIns, setBuiltIns] = useState<StoryProjectManifest[]>([]);
  const [library, setLibrary] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState(BLANK);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [chats, setChats] = useState<StudioChat[]>([]);
  const [chatSummaries, setChatSummaries] = useState<StudioChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const current = useRef(project);
  const writes = useRef(Promise.resolve());
  const pending = useRef(0);
  const switching = useRef(false);

  function show(next: StudioProject) {
    current.current = next;
    setProject(next);
  }

  function showChat(chat: StudioChat) {
    setChatSummaries(items => [summarizeChat(chat), ...items.filter(item => item.id !== chat.id)]);
    if (current.current.id !== chat.projectId) return;
    setChats(items => [chat, ...items.filter(item => item.id !== chat.id)].sort((a, b) => b.updatedAt - a.updatedAt));
  }

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [built, stored] = await Promise.all([loadStoryRegistry(), listProjects()]);
        const legacy = legacyDraft('draft');
        const shared = new URLSearchParams(location.search).get('story');
        const preferred = shared && (shared === 'draft' || stored.some(item => item.id === shared) || built.some(item => item.id === shared)) ? shared : undefined;
        const id = preferred ?? stored.find(item => item.id.startsWith('local-'))?.id ?? built[0]?.id ?? 'draft';
        const opened = await loadProject(id);
        const [media, threads] = await Promise.all([listAssets(id), listChats(id)]);
        if (legacy !== null && id !== 'draft' && !stored.some(item => item.id === 'draft')) await loadProject('draft');
        if (!live) return;
        setBuiltIns(built);
        const [freshLibrary, summaries] = await Promise.all([listProjects(), listChatSummaries()]);
        if (!live) return;
        setLibrary(freshLibrary);
        setChatSummaries(summaries);
        setAssets(media);
        setChats(threads);
        show(opened);
      } catch (failure) {
        if (live) report(failure instanceof Error ? failure.message : '无法打开浏览器项目库');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  function save<T>(id: string, write: () => Promise<T>, receive: (value: T) => void) {
    pending.current++;
    setSaving(true);
    const operation = writes.current.then(write);
    writes.current = operation.then(() => {}, () => {});
    return operation.then(value => {
      receive(value);
      if (current.current.id === id) setSaveError(false);
      return value;
    }).catch((error: unknown) => {
      if (current.current.id === id) setSaveError(true);
      throw error;
    }).finally(() => {
      pending.current--;
      if (!pending.current) setSaving(false);
    });
  }

  function showSavedProject(next: StudioProject) {
    setLibrary(items => {
      const summary = { id: next.id, title: next.title, updatedAt: next.updatedAt };
      return [summary, ...items.filter(item => item.id !== next.id)];
    });
    if (current.current.id === next.id) {
      const optimistic = current.current;
      show(optimistic.revision > next.revision ? { ...next, script: optimistic.script, revision: optimistic.revision } : next);
    }
  }

  function commitChat(projectId: string, id: string, change: (stored: StudioChat) => StudioChat) {
    return save(projectId, () => updateChat(projectId, id, change), showChat);
  }

  function decide(projectId: string, chatId: string, messageId: string, status: 'applied' | 'rejected') {
    return save(projectId, () => applyChatProposal(projectId, chatId, messageId, status), ({ project: next, chat }) => {
      if (status === 'applied') showSavedProject(next);
      showChat(chat);
    });
  }

  function editScript(script: string) {
    const before = current.current;
    if (!before.id || script === before.script) return;
    show({ ...before, script, revision: before.revision + 1 });
    void save(before.id, () => updateProject(before.id, stored => ({ ...stored, script, revision: Math.max(stored.revision + 1, before.revision + 1) })), showSavedProject)
      .catch(() => report('浏览器保存失败，当前剧本仍可下载'));
  }

  async function open(id: string) {
    if (id === current.current.id || loading || switching.current) return false;
    switching.current = true;
    setLoading(true);
    try {
      await writes.current;
      const opened = await loadProject(id);
      const [media, threads, library] = await Promise.all([listAssets(id), listChats(id), listProjects()]);
      setLibrary(library);
      setAssets(media);
      setChats(threads);
      setChatSummaries(items => [...threads.map(summarizeChat), ...items.filter(item => item.projectId !== id)]);
      setSaveError(false);
      show(opened);
      return true;
    } catch (failure) {
      report(failure instanceof Error ? failure.message : '无法加载项目');
      return false;
    } finally { switching.current = false; setLoading(false); }
  }

  async function create(title: string) {
    if (loading || switching.current) throw new Error('正在打开项目，请稍候');
    switching.current = true;
    setLoading(true);
    try {
      await writes.current;
      const created = await createProject({ ...BLANK, id: `local-${crypto.randomUUID()}`, title, updatedAt: Date.now() });
      const [library, threads] = await Promise.all([listProjects(), listChats(created.id)]);
      setLibrary(library);
      setAssets([]);
      setChats(threads);
      setSaveError(false);
      show(created);
      for (const chat of threads) showChat(chat);
      return created;
    } finally { switching.current = false; setLoading(false); }
  }

  async function addFiles(id: string, files: File[]) {
    const saved = await addProjectFiles(id, files);
    if (current.current.id === id) setAssets(items => [...items, ...saved]);
    return saved;
  }

  async function addGeneratedImage(id: string, image: GeneratedImage) {
    const saved = await saveGeneratedImage(id, image);
    if (current.current.id === id) setAssets(items => items.some(asset => asset.id === saved.id) ? items : [...items, saved]);
    return saved;
  }

  function newChat(projectId: string) {
    return save(projectId, () => createChat(projectId), showChat);
  }

  return { project, assets, chats, chatSummaries, builtIns, library, loading, saving, saveError, open, create, newChat, commitChat, decide, addFiles, addGeneratedImage, editScript };
}
