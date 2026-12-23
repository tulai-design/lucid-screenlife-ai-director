import { demoWorkspace } from './demoConfig';
import { DEFAULT_STAGE, type ProductionStageId } from '../stages/registry.ts';
import type { PublicationArtwork } from '../portfolio/publicationArtwork';
import { saveDesignPlan, type DesignChange } from './designPlanStore';
import { useEffect, useRef, useState } from 'react';
import { loadStoryProject, loadStoryRegistry, type StoryProjectManifest } from '../director/storyLoader';
import {
  addProjectFiles, approveVoice, saveVoiceProfile, applyChatProposal, createChat, createEpisode, createProject, decideManuscriptProposal, deleteChat, deleteEpisode, deleteLocalProject,
  deleteProjectAsset, deleteProjectResource, getProject, listAssets, listChatSummaries, listChats,
  listEpisodes, listProjects, listResources, saveAgentManuscript, saveGeneratedImage, saveProjectResearch, saveProjectNote, saveProjectCover, selectEpisodeManuscript, decideProjectBible,
  getChat, getEpisodeForExport, sendQueuedMessage, settleQueuedMessage, summarizeChat, updateChat, updateEpisode, updateEpisodeInfo, updateProjectInfo,
  type CutAction, type DraftAction, type ProjectMessage, type CreateEpisodeOptions, type ProjectAsset, type ProjectResource, type ProjectSummary, type StudioChat, type StudioChatSummary, type StudioEpisode, type StudioProject,
} from './projectStore';
import type { GeneratedImage, ManuscriptDraft, SearchSource } from '../director/agentProtocol';
import { saveGeneratedMedia } from './projectStore';
import { saveProjectAsset } from './saveProjectAsset';
import type { GeneratedMedia } from '../director/mediaGeneration';
import type { ArtifactScope } from './artifactStore';
import type { RunFence } from '../director/recoveryProtocol';
import type { StageFraming } from '../director/stageApi';
import { EMPTY_QUEUE, type ChatMessageQueue, type ChatScope, type QueuePause } from './messageQueue';

const BLANK: StudioProject = {
  stageId: DEFAULT_STAGE.id,
  id: '', title: '导演台', description: '', baseUrl: null, bundledAssets: [], updatedAt: 0,
};

async function loadProject(id: string): Promise<StudioProject> {
  const saved = await getProject(id);
  if (saved) return saved;
  if (id === 'draft') return createProject({ ...BLANK, id, title: '本地草稿', updatedAt: Date.now() }, { script: '' });
  if (id.startsWith('local-')) throw new Error('本地项目不存在');
  const builtIn = await loadStoryProject(id);
  if (!builtIn) throw new Error('无法读取内置剧本');
  return createProject({
    ...BLANK, stageId: builtIn.stageId, id, title: builtIn.title, description: builtIn.description, baseUrl: builtIn.baseUrl, bundledAssets: builtIn.assets ?? [], updatedAt: Date.now(),
  }, { scriptFile: builtIn.scriptFile, script: builtIn.script });
}

async function loadContents(id: string) {
  const [assets, chats, episodes, resources] = await Promise.all([listAssets(id), listChats(id), listEpisodes(id), listResources(id)]);
  return { assets, chats, episodes, resources };
}

export function useStudioProjects(report: (message: string) => void) {
  const [builtIns, setBuiltIns] = useState<StoryProjectManifest[]>([]);
  const [library, setLibrary] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState(BLANK);
  const [episodes, setEpisodes] = useState<StudioEpisode[]>([]);
  const [resources, setResources] = useState<ProjectResource[]>([]);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [chats, setChats] = useState<StudioChat[]>([]);
  const [chatSummaries, setChatSummaries] = useState<StudioChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const current = useRef(project.id);
  const episodeState = useRef(episodes);
  const writes = useRef(Promise.resolve());
  const pending = useRef(0);
  const switching = useRef(false);

  function show(next: StudioProject, contents: Awaited<ReturnType<typeof loadContents>>) {
    current.current = next.id;
    episodeState.current = contents.episodes;
    setProject(next);
    setEpisodes(contents.episodes);
    setAssets(contents.assets);
    setResources(contents.resources);
    setChats(contents.chats);
    setChatSummaries(items => [...contents.chats.map(summarizeChat), ...items.filter(item => item.projectId !== next.id)]);
    setSaveError(false);
  }

  function showChat(chat: StudioChat) {
    setChatSummaries(items => [summarizeChat(chat), ...items.filter(item => item.id !== chat.id)]);
    if (current.current !== chat.projectId) return;
    setChats(items => [chat, ...items.filter(item => item.id !== chat.id)].sort((a, b) => b.updatedAt - a.updatedAt));
  }

  function showEpisode(next: StudioEpisode) {
    if (current.current !== next.projectId) return;
    const optimistic = episodeState.current.find(item => item.id === next.id);
    const row = optimistic && optimistic.revision > next.revision
      ? { ...next, script: optimistic.script, revision: optimistic.revision, scriptManuscriptId: optimistic.scriptManuscriptId }
      : next;
    episodeState.current = [...episodeState.current.filter(item => item.id !== next.id), row].sort((a, b) => a.number - b.number);
    setEpisodes(episodeState.current);
  }

  function showResource(resource: ProjectResource) {
    if (current.current !== resource.projectId) return;
    setResources(items => [resource, ...items.filter(item => item.id !== resource.id)].sort((a, b) => b.createdAt - a.createdAt));
  }

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        if (demoWorkspace) await (await import('./demoWorkspace')).prepareDemo();
        const [built, stored] = await Promise.all([loadStoryRegistry(), listProjects()]);
        const shared = new URLSearchParams(location.search).get('story');
        const preferred = shared && (shared === 'draft' || stored.some(item => item.id === shared) || built.some(item => item.id === shared)) ? shared : undefined;
        const id = preferred ?? stored.find(item => item.id.startsWith('local-'))?.id ?? built[0]?.id ?? 'draft';
        const opened = await loadProject(id);
        const [contents, freshLibrary, summaries] = await Promise.all([loadContents(id), listProjects(), listChatSummaries()]);
        if (!live) return;
        setBuiltIns(built);
        setLibrary(freshLibrary);
        setChatSummaries(summaries);
        show(opened, contents);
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
      if (current.current === id) setSaveError(false);
      return value;
    }).catch((error: unknown) => {
      if (current.current === id) setSaveError(true);
      throw error;
    }).finally(() => {
      pending.current--;
      if (!pending.current) setSaving(false);
    });
  }

  function showProjectDetails(next: StudioProject) {
    const { id, title, description, stageId, updatedAt, libraryCover } = next;
    setLibrary(items => [{ id, title, description, stageId, updatedAt, libraryCover }, ...items.filter(item => item.id !== id)]);
    if (current.current === id) setProject(next);
  }

  function updateProjectDetails(id: string, title?: string, description?: string) {
    return save(id, () => updateProjectInfo(id, title, description), showProjectDetails);
  }

  function updateProjectCover(id: string, choice: string | null, upload?: File) {
    return save(id, () => saveProjectCover(id, choice, upload), ({ project, image }) => {
      showProjectDetails(project);
      if (image && current.current === id) setAssets(items => [...items, image]);
    });
  }

  function commitChat(projectId: string, id: string, change: (stored: StudioChat) => StudioChat) {
    return save(projectId, () => updateChat(projectId, id, change), showChat);
  }

  function updateMessageQueue(scope: ChatScope, change: (queue: ChatMessageQueue) => ChatMessageQueue) {
    return commitChat(scope.projectId, scope.id, chat => ({ ...chat, messageQueue: change(chat.messageQueue ?? EMPTY_QUEUE) }));
  }

  async function readQueuedConversation({ projectId, episodeId, id }: ChatScope) {
    await writes.current;
    const [project, episode, chat, assets, resources, episodes] = await Promise.all([
      getProject(projectId), getEpisodeForExport(projectId, episodeId), getChat(projectId, id),
      listAssets(projectId), listResources(projectId), listEpisodes(projectId),
    ]);
    if (!project || chat.episodeId !== episode.id) throw new Error('找不到待发消息所属的剧集');
    return { project, episode, chat, assets, resources, episodes };
  }

  function beginQueuedMessage(...args: Parameters<typeof sendQueuedMessage>) {
    return save(args[0], () => sendQueuedMessage(...args), saved => {
      if (!saved) return;
      showChat(saved.chat);
      if (current.current === saved.chat.projectId && saved.assets.length) setAssets(items => [...items, ...saved.assets]);
    });
  }

  function finishQueuedMessage(scope: ChatScope, id: string, pause?: QueuePause) {
    return save(scope.projectId, () => settleQueuedMessage(scope.projectId, scope.id, id, pause), showChat);
  }

  function decide(projectId: string, chatId: string, messageId: string, status: CutAction, expected: NonNullable<ProjectMessage['proposal']>) {
    return save(projectId, () => applyChatProposal(projectId, chatId, messageId, status, expected), ({ episode, chat }) => {
      if (status === 'applied') showEpisode(episode);
      showChat(chat);
    });
  }

  function saveDesign(projectId: string, chatId: string, id: string, change: DesignChange) {
    return save(projectId, () => saveDesignPlan(projectId, chatId, id, change), showChat);
  }

  function decideManuscript(projectId: string, chatId: string, messageId: string, action: DraftAction,
    expected: NonNullable<ProjectMessage['manuscriptProposal']>, terms?: import('../director/tulai').ChatTerms[]) {
    return save(projectId, () => decideManuscriptProposal(projectId, chatId, messageId, action, expected, terms), ({ episode, chat }) => {
      if (action === 'cut' || action === 'plan') showEpisode(episode);
      showChat(chat);
    });
  }

  function editScript(projectId: string, episodeId: string, script: string, fromImport = false) {
    const before = episodeState.current.find(item => item.id === episodeId && item.projectId === projectId);
    if (!before || script === before.script) return;
    const retainManuscript = !fromImport && Boolean(script.trim());
    showEpisode({ ...before, script, revision: before.revision + 1, scriptManuscriptId: retainManuscript ? before.scriptManuscriptId : undefined });
    void save(projectId, () => updateEpisode(projectId, episodeId, stored => ({
      ...stored, script, revision: Math.max(stored.revision + 1, before.revision + 1),
      scriptManuscriptId: retainManuscript ? stored.scriptManuscriptId : undefined,
    })), showEpisode).catch(() => report('浏览器保存失败，当前剧本仍可下载'));
  }

  function saveTimeline(base: StudioEpisode, script: string) {
    return save(base.projectId, () => updateEpisode(base.projectId, base.id, stored => {
      if (stored.stageId !== base.stageId || stored.revision !== base.revision || stored.script !== base.script) {
        throw Error('本集已有新版本。剪辑草稿仍保留在这里，可先下载草稿，重新打开最新剧本再调整。');
      }
      return { ...stored, script, revision: stored.revision + 1 };
    }), showEpisode);
  }

  function showOpenedProject(project: StudioProject) {
    // Writes from chats running in the background must land before the snapshot or after show().
    const opening = writes.current.then(async () => {
      const [contents, library] = await Promise.all([loadContents(project.id), listProjects()]);
      setLibrary(library);
      show(project, contents);
    });
    writes.current = opening.then(() => {}, () => {});
    return opening;
  }

  async function open(id: string) {
    if (id === current.current || loading || switching.current) return false;
    switching.current = true;
    setLoading(true);
    try {
      await writes.current;
      const opened = await loadProject(id);
      await showOpenedProject(opened);
      return true;
    } catch (failure) {
      report(failure instanceof Error ? failure.message : '无法加载项目');
      return false;
    } finally { switching.current = false; setLoading(false); }
  }

  async function create(title: string, description: string, stageId: ProductionStageId) {
    if (loading || switching.current) throw new Error('正在打开项目，请稍候');
    switching.current = true;
    setLoading(true);
    try {
      await writes.current;
      const created = await createProject({ ...BLANK, stageId, id: `local-${crypto.randomUUID()}`, title, description, updatedAt: Date.now() });
      await showOpenedProject(created);
      return created;
    } finally { switching.current = false; setLoading(false); }
  }

  async function removeProject(id: string) {
    if (switching.current) throw new Error('正在打开项目，请稍候');
    switching.current = true;
    setLoading(true);
    try {
      await save(id, () => deleteLocalProject(id), () => {
        setLibrary(items => items.filter(item => item.id !== id));
        setChatSummaries(items => items.filter(item => item.projectId !== id));
        if (current.current === id) show(BLANK, { assets: [], chats: [], episodes: [], resources: [] });
      });
      if (current.current) return;
      const stored = await listProjects();
      const fallback = stored.find(item => item.id.startsWith('local-'))?.id ?? builtIns[0]?.id;
      if (fallback) {
        try { await showOpenedProject(await loadProject(fallback)); }
        catch { report('项目已删除，无法打开下一个项目'); }
      }
    } finally {
      switching.current = false;
      setLoading(false);
    }
  }

  function removeEpisode(projectId: string, id: string) {
    return save(projectId, () => deleteEpisode(projectId, id), removed => {
      setChatSummaries(items => items.filter(item => item.episodeId !== id || item.projectId !== projectId));
      if (current.current !== projectId) return;
      const deleted = episodeState.current.find(item => item.id === id);
      if (deleted) setProject(item => ({ ...item, lastEpisodeNumber: Math.max(item.lastEpisodeNumber ?? 0, deleted.number) }));
      episodeState.current = episodeState.current.filter(item => item.id !== id);
      setEpisodes(episodeState.current);
      setChats(items => items.filter(item => !removed.includes(item.id)));
    });
  }

  function removeChat(projectId: string, chatId: string) {
    return save(projectId, () => deleteChat(projectId, chatId), ({ deletedId, replacement }) => {
      setChatSummaries(items => {
        const filtered = items.filter(item => item.id !== deletedId);
        return replacement ? [summarizeChat(replacement), ...filtered] : filtered;
      });
      if (current.current !== projectId) return;
      setChats(items => {
        const filtered = items.filter(item => item.id !== deletedId);
        return replacement ? [replacement, ...filtered].sort((a, b) => b.updatedAt - a.updatedAt) : filtered;
      });
    });
  }

  function removeResource(projectId: string, resourceId: string) {
    return save(projectId, () => deleteProjectResource(projectId, resourceId), ({ updatedEpisodes }) => {
      if (current.current !== projectId) return;
      setResources(items => items.filter(item => item.id !== resourceId));
      if (updatedEpisodes.length) {
        const byId = new Map(updatedEpisodes.map(item => [item.id, item]));
        episodeState.current = episodeState.current.map(item => byId.get(item.id) ?? item);
        setEpisodes(episodeState.current);
      }
    });
  }

  function removeAsset(projectId: string, assetId: string) {
    return save(projectId, () => deleteProjectAsset(projectId, assetId), () => {
      const clearCover = <T extends ProjectSummary>(item: T) => item.id === projectId && item.libraryCover === `asset:${assetId}`
        ? { ...item, libraryCover: undefined } : item;
      setLibrary(items => items.map(clearCover));
      if (current.current !== projectId) return;
      setProject(clearCover);
      setAssets(items => items.filter(item => item.id !== assetId));
    });
  }

  function addFiles(id: string, files: File[], source?: ProjectAsset['source'], take?: ProjectAsset['voiceTake']) {
    if (!files.length) return Promise.resolve([]);
    return save(id, () => addProjectFiles(id, files, source, take), saved => {
      if (current.current === id) setAssets(items => [...items, ...saved]);
    });
  }

  function addGeneratedImage(id: string, image: GeneratedImage) {
    return save(id, () => saveGeneratedImage(id, image), saved => {
      if (current.current === id) setAssets(items => items.some(asset => asset.id === saved.id) ? items : [...items, saved]);
    });
  }

  function newChat(projectId: string, episodeId: string) {
    return save(projectId, () => createChat(projectId, episodeId), showChat);
  }

  function newEpisode(projectId: string, title: string, summary: string, options?: CreateEpisodeOptions) {
    return save(projectId, () => createEpisode(projectId, title, summary, options), ({ episode, chat }) => {
      if (current.current === projectId) setProject(currentProject => ({ ...currentProject,
        lastEpisodeNumber: Math.max(currentProject.lastEpisodeNumber ?? 0, episode.number),
      }));
      showEpisode(episode);
      showChat(chat);
    });
  }

  function updateEpisodeDetails(projectId: string, id: string, title?: string, summary?: string) {
    return save(projectId, () => updateEpisodeInfo(projectId, id, title, summary), showEpisode);
  }

  function updatePublicationArtwork(projectId: string, id: string, patch: PublicationArtwork, draft?: StudioEpisode['publicationDraft']) {
    return save(projectId, () => updateEpisode(projectId, id, episode => ({
      ...episode, publicationArtwork: { ...episode.publicationArtwork, ...patch },
      publicationDraft: draft ?? episode.publicationDraft,
    })), showEpisode);
  }

  function selectManuscript(projectId: string, episodeId: string, resourceId: string | undefined) {
    return save(projectId, () => selectEpisodeManuscript(projectId, episodeId, resourceId), showEpisode);
  }

  function saveManuscript(projectId: string, chatId: string, messageId: string, saveId: string, draft: ManuscriptDraft) {
    return save(projectId, () => saveAgentManuscript(projectId, chatId, messageId, saveId, draft), showResource);
  }

  function saveResearch(projectId: string, source: SearchSource, fence?: RunFence, signal?: AbortSignal) {
    return save(projectId, () => saveProjectResearch(projectId, source, fence, signal), showResource);
  }

  function saveNote(projectId: string, title: string, text: string, fence?: RunFence, signal?: AbortSignal) {
    return save(projectId, () => saveProjectNote(projectId, title, text, fence, signal), showResource);
  }

  return {
    receiveGeneration: (asset: ProjectAsset) => {
      if (current.current === asset.projectId) setAssets(items => items.some(item => item.id === asset.id) ? items : [...items, asset]);
    },
    saveAsset: (project: StudioProject, command: Parameters<typeof saveProjectAsset>[1], scope: ArtifactScope, signal: AbortSignal) =>
      save(project.id, () => saveProjectAsset(project, command, scope, signal), ({ asset }) => {
        if (current.current === project.id) setAssets(items => items.some(item => item.id === asset.id) ? items : [...items, asset]);
      }),
    addGeneratedMedia: (id: string, media: GeneratedMedia, scope: ArtifactScope) => save(id, () => saveGeneratedMedia(id, media, scope), saved => {
      if (current.current === id) setAssets(items => items.some(asset => asset.id === saved.id) ? items : [...items, saved]);
    }),
    project, episodes, resources, assets, chats, chatSummaries, builtIns, library, loading, saving, saveError, open, create, removeProject, removeEpisode, removeChat, removeResource, removeAsset,
    saveVoiceProfile: (...args: Parameters<typeof saveVoiceProfile>) => save(args[0], () => saveVoiceProfile(...args), next => {
      if (current.current === next.id) setProject(next);
    }),
    approveVoice: (...args: Parameters<typeof approveVoice>) => save(args[0].projectId, () => approveVoice(...args), showEpisode),
    newChat, commitChat, decide, addFiles, addGeneratedImage, editScript, saveTimeline, newEpisode, updateProjectDetails, updateProjectCover, updateEpisodeDetails, updatePublicationArtwork,
    selectManuscript, saveManuscript, saveResearch, saveNote, decideManuscript, saveDesign,
    updateEpisodeFraming: (projectId: string, episodeId: string, framing: StageFraming) => save(projectId,
      () => updateEpisode(projectId, episodeId, episode => ({ ...episode, framing })), showEpisode),
    decideBible: (projectId: string, chatId: string, messageId: string, proposalId: string, approved: boolean) =>
      save(projectId, () => decideProjectBible(projectId, chatId, messageId, proposalId, approved), saved => {
        if (current.current === projectId) setProject(saved.project);
        showChat(saved.chat);
      }),
    updateMessageQueue, readQueuedConversation, beginQueuedMessage, finishQueuedMessage,
  };
}
