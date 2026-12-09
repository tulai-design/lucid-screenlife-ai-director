import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  RiArrowLeftLine, RiCheckboxCircleLine, RiClapperboardLine, RiCloseLine, RiCodeBoxLine,
  RiComputerLine, RiCrosshair2Line, RiDownload2Line, RiErrorWarningLine,
  RiFilmLine, RiFolder3Line, RiImage2Line, RiPauseFill, RiPlayFill, RiSettings3Line,
  RiSidebarUnfoldLine, RiSpeakAiLine, RiStopFill, RiUpload2Line, RiEditBoxLine,
  RiFolderAddLine,
} from '@remixicon/react';
import { BookOpen, Layers, ListChecks, LogOut, Wrench } from 'lucide-react';
import ParticleButton from '@/components/kokonutui/particle-button';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { parseDirectorScript, serializeJsonl } from '../director/parser';
import { resolveProjectAssets } from '../director/projectAssets';
import { sceneMarkers } from '../director/scriptScenes';
import { stageCheckSummary } from '../director/stageCheckProtocol';
import {
  FRAME_PRESETS, INITIAL_STAGE_PROGRESS, STUDIO_PATH, type DirectorStageApi, type FramePreset, type StageRunOptions,
} from '../director/stageApi';
import type { ParsedDirectorStep } from '../director/types';
import { STUDIO_SESSION_EXPIRED, studioLoginUrl } from '../director/studioAuth';
import ScriptEditor from './ScriptEditor';
import StageMonitor from './StageMonitor';
import { useVideoExport } from './useVideoExport';
import { useStudioProjects } from './useStudioProjects';
import ModelsPage from './ModelsPage';
import ProjectLibrary, { NewProjectDialog } from './ProjectLibrary';
import EpisodeLibrary, { episodeLabel } from './EpisodeLibrary';
import ResourceLibrary from './ResourceLibrary';
import { useDirectorModels } from './useDirectorModels';
import { assetsForScript, type StudioChatSummary, type StudioEpisode } from './projectStore';
import { APP_NAME } from '../branding';
import { ChatPicker, EpisodePicker, ProjectPicker } from './StudioChats';
import StudioProjectTree from './StudioProjectTree';
import { useCapabilities } from './useCapabilities';
import { checkStagePlayback } from './checkStagePlayback';
import { studioAuthenticationRequired } from './studioAuthClient';
import './theme.css';
import './studio.css';

const DirectorConversation = lazy(() => import('./DirectorConversation'));
const SkillsPage = lazy(() => import('./SkillsPage'));
const ToolsPage = lazy(() => import('./ToolsPage'));
const COMPACT_WORKSPACE = '(max-width: 960px)';

type Section = 'projects' | 'create' | 'episodes' | 'resources' | 'skills' | 'tools' | 'settings';
type View = 'conversation' | 'script' | 'stage';
type ResourceTab = 'manuscripts' | 'research' | 'media';

interface StudioLocation {
  projectId: string;
  episodeId?: string;
  chatId?: string;
  view: View;
  resourceTab?: ResourceTab;
}

const EMPTY_EPISODE: StudioEpisode = {
  id: '', projectId: '', number: 1, title: '第 1 集', summary: '', scriptFile: 'episode-01.jsonl', script: '', revision: 0, updatedAt: 0,
};

const SECTION_PATH = {
  projects: `${STUDIO_PATH}/projects`, create: STUDIO_PATH, episodes: `${STUDIO_PATH}/episodes`, resources: `${STUDIO_PATH}/resources`,
  skills: `${STUDIO_PATH}/skills`, tools: `${STUDIO_PATH}/tools`, settings: `${STUDIO_PATH}/settings`,
} satisfies Record<Section, string>;

const NAVIGATION = [
  { section: 'create', label: '创作', Icon: RiSpeakAiLine },
  { section: 'projects', label: '项目', Icon: RiFolder3Line },
  { section: 'episodes', label: '剧集', Icon: Layers },
  { section: 'resources', label: '资源库', Icon: RiImage2Line },
  { section: 'skills', label: '技能', Icon: BookOpen },
  { section: 'tools', label: '工具', Icon: Wrench },
  { section: 'settings', label: '模型', Icon: RiSettings3Line },
] as const;

function readSection(): Section {
  const path = location.pathname.replace(/\/$/, '');
  if (path === `${STUDIO_PATH}/assets`) return 'resources';
  return (Object.keys(SECTION_PATH) as Section[]).find(section => SECTION_PATH[section] === path) ?? 'create';
}

function readLocation(): StudioLocation {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  const tab = params.get('resource');
  return {
    projectId: params.get('story') ?? '',
    episodeId: params.get('episode') ?? undefined, chatId: params.get('chat') ?? undefined,
    view: view === 'script' || view === 'stage' ? view : 'conversation',
    resourceTab: tab === 'research' || tab === 'media' || tab === 'manuscripts' ? tab
      : location.pathname.replace(/\/$/, '') === `${STUDIO_PATH}/assets` ? 'media' : undefined,
  };
}

function sectionUrl(section: Section, { projectId, episodeId, chatId, view, resourceTab }: StudioLocation) {
  const params = new URLSearchParams();
  if (projectId) params.set('story', projectId);
  if (episodeId) params.set('episode', episodeId);
  if (chatId) params.set('chat', chatId);
  if (section === 'create' && view !== 'conversation') params.set('view', view);
  if (section === 'resources' && resourceTab) params.set('resource', resourceTab);
  return `${SECTION_PATH[section]}${params.size ? `?${params}` : ''}`;
}

function followLink(event: MouseEvent<HTMLAnchorElement>, open: () => void) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  open();
}

const EXPORT_LABELS = {
  preparing: '正在准备独立舞台', rendering: '正在回放剧本', encoding: '正在编码 MP4',
  completed: 'MP4 已就绪', failed: '导出失败', cancelled: '已取消导出',
};

function stepSummary(step: ParsedDirectorStep['step']) {
  if ('text' in step && typeof step.text === 'string') return step.text;
  if ('target' in step && typeof step.target === 'string') return step.target;
  if ('appId' in step) return step.appId;
  if ('ms' in step) return `${step.ms} ms`;
  if ('src' in step) return step.src;
  return '';
}

function NumberField({ label, value, min, step, onChange }: {
  label: string; value: number | undefined; min: number; step: number; onChange(value: number): void;
}) {
  return <Label className="studio-number">
    <span>{label}</span>
    <Input type="number" min={min} step={step} defaultValue={value} placeholder="默认" onBlur={(event) => {
      const next = event.currentTarget.valueAsNumber;
      if (Number.isFinite(next) && next >= min && next !== value) onChange(next);
      else event.currentTarget.value = value === undefined ? '' : String(value);
    }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
  </Label>;
}

export default function StudioPage() {
  const [notice, setNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [checkingScene, setCheckingScene] = useState<number>();
  const sceneCheck = useRef<AbortController | null>(null);
  const projects = useStudioProjects(setNotice);
  const { project, loading: loadingProject } = projects;
  const [route, setRoute] = useState(readLocation);
  const [chatListOpen, setChatListOpen] = useState(false);
  const chatListOpener = useRef<HTMLButtonElement | null>(null);
  const [creatingChat, setCreatingChat] = useState(false);
  const drafts = useRef(new Map<string, { text: string; files: File[] }>());
  const [composeSuggestion, setComposeSuggestion] = useState<{ chatId: string; text: string }>();
  const [imageLink, setImageLink] = useState<string>();
  const requestedChat = projects.chats.find(item => item.id === route.chatId);
  const episode = projects.episodes.find(item => item.id === route.episodeId)
    ?? projects.episodes.find(item => item.id === requestedChat?.episodeId) ?? projects.episodes[0];
  const scriptDoc = episode ?? EMPTY_EPISODE;
  const episodeChats = projects.chats.filter(item => item.episodeId === episode?.id);
  const chat = episodeChats.find(item => item.id === route.chatId) ?? episodeChats[0];
  const manuscripts = projects.resources.filter(item => item.kind === 'manuscript');
  const projectOptions = [...projects.library, ...projects.builtIns.filter(item => !projects.library.some(project => project.id === item.id))];
  const { view } = route;
  const [stageOpen, setStageOpen] = useState(() => readSection() === 'create' && readLocation().view === 'stage');
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const models = useDirectorModels(setNotice);
  const capabilities = useCapabilities();
  useEffect(() => {
    if (!studioAuthenticationRequired) return;
    let redirecting = false;
    function expired() {
      if (redirecting) return;
      redirecting = true;
      location.replace(studioLoginUrl(location.pathname + location.search + location.hash));
    }
    window.addEventListener(STUDIO_SESSION_EXPIRED, expired);
    return () => window.removeEventListener(STUDIO_SESSION_EXPIRED, expired);
  }, []);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { studioAuthClient } = await import('./studioAuthClient');
      const { error } = await studioAuthClient.signOut();
      if (error) throw new Error(error.message || '无法退出登录。');
      location.replace(studioLoginUrl(location.pathname + location.search + location.hash));
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : '无法退出登录。');
      setSigningOut(false);
    }
  }
  const [section, setSection] = useState(readSection);
  const [workspaceOpened, setWorkspaceOpened] = useState(() => readSection() === 'create');
  const [previewingProposal, setPreviewingProposal] = useState(false);
  const [preset, setPreset] = useState<FramePreset>('16:9');
  const [panel, setPanel] = useState<'scenes' | 'steps' | 'logs'>('scenes');
  const [selectedLine, setSelectedLine] = useState(1);
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [stageVersion, setStageVersion] = useState(0);
  const [stageReady, setStageReady] = useState(false);
  const [startingPreview, setStartingPreview] = useState(false);
  const [picking, setPicking] = useState(false);
  const stageRef = useRef<DirectorStageApi | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const stageVersionRef = useRef(0);
  const replay = useRef<{ script: string; options: StageRunOptions } | null>(null);
  const previewUrls = useRef<string[]>([]);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const viewerRef = useRef<HTMLElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const importId = useRef(0);
  const handlePop = useRef<() => void>(() => {});
  handlePop.current = () => {
    const next = readLocation();
    const nextSection = readSection();
    setImageLink(undefined);
    resetEpisodeControls();
    closeStage();
    setChatListOpen(false);
    const show = () => {
      setRoute(next);
      showSection(nextSection);
      if (next.view === 'stage' && nextSection === 'create') setStageOpen(true);
    };
    if (next.projectId && next.projectId !== project.id) {
      void projects.open(next.projectId).then(opened => { if (opened) show(); });
    } else show();
  };
  const video = useVideoExport();

  const parsed = useMemo(() => parseDirectorScript(scriptDoc.script), [scriptDoc.script]);
  const scenes = useMemo(() => sceneMarkers(scriptDoc.script, parsed.steps), [scriptDoc.script, parsed.steps]);
  const errorLines = useMemo(() => new Set(parsed.errors.map(({ line }) => line)), [parsed.errors]);
  const selected = parsed.steps.find(({ line }) => line === selectedLine);
  const valid = parsed.steps.length > 0 && parsed.errors.length === 0 && !loadingProject;
  const previewBusy = startingPreview || progress.status !== 'idle';
  const frame = FRAME_PRESETS[preset];

  function resetStage(next?: { script: string; options: StageRunOptions }) {
    sceneCheck.current?.abort();
    sceneCheck.current = null;
    setCheckingScene(undefined);
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    stageRef.current?.stop();
    stageRef.current = null;
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current = [];
    setPreviewingProposal(false);
    replay.current = next ?? null;
    setProgress(INITIAL_STAGE_PROGRESS);
    setPicking(false);
    setStageReady(false);
    setStartingPreview(Boolean(next));
    stageVersionRef.current += 1;
    setStageVersion(stageVersionRef.current);
  }

  useEffect(() => {
    document.title = APP_NAME;
    const onBack = () => handlePop.current();
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('popstate', onBack);
      sceneCheck.current?.abort();
      unsubscribeRef.current?.();
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    if (!startingPreview || stageReady) return;
    const timeout = window.setTimeout(() => {
      resetStage();
      setNotice('舞台加载超时，请重新播放');
    }, 12000);
    return () => window.clearTimeout(timeout);
  }, [startingPreview, stageReady]);

  useEffect(() => {
    if (!project.id || !episode || !chat || loadingProject) return;
    const url = new URL(location.href);
    if (url.searchParams.get('story') !== project.id || url.searchParams.get('episode') !== episode.id || url.searchParams.get('chat') !== chat.id) {
      url.searchParams.set('story', project.id);
      url.searchParams.set('episode', episode.id);
      url.searchParams.set('chat', chat.id);
      history.replaceState(null, '', url);
    }
    if (route.projectId === project.id && route.episodeId === episode.id && route.chatId === chat.id) return;
    setRoute(current => ({ ...current, projectId: project.id, episodeId: episode.id, chatId: chat.id }));
  }, [project.id, episode?.id, chat?.id, route.projectId, route.episodeId, route.chatId, loadingProject]);

  useEffect(() => {
    if (section === 'create' && stageOpen && view === 'stage') viewerRef.current?.focus({ preventScroll: true });
  }, [section, stageOpen, view]);

  useEffect(() => {
    if (view !== 'script' || !stageOpen) return;
    const compact = matchMedia(COMPACT_WORKSPACE);
    const onCompact = () => {
      if (compact.matches) closeStage();
    };
    onCompact();
    compact.addEventListener('change', onCompact);
    return () => compact.removeEventListener('change', onCompact);
  }, [view, stageOpen]);

  function navigationTarget(next: Section, destination: Partial<StudioLocation> = {}): StudioLocation {
    const scope = destination.projectId && destination.projectId !== project.id ? { projectId: destination.projectId }
      : { projectId: project.id, episodeId: episode?.id, chatId: chat?.id };
    const target: StudioLocation = { ...scope, view: 'conversation', ...destination };
    if (next !== 'resources') delete target.resourceTab;
    return target;
  }

  function navigate(next: Section, destination: Partial<StudioLocation> = {}) {
    if (loadingProject && !destination.projectId) return;
    const target = navigationTarget(next, destination);
    const url = sectionUrl(next, target);
    if (`${location.pathname}${location.search}` !== url) history.pushState(null, '', url);
    setRoute(target);
    if (next === 'create') {
      setChatListOpen(false);
      setPicking(false);
      if (target.view === 'stage') setStageOpen(true);
      else if (stageOpen) closeStage();
    }
    showSection(next);
  }

  function showSection(next: Section) {
    if (next === 'create') setWorkspaceOpened(true);
    else if (stageOpen) closeStage();
    setSection(next);
  }

  function closeStage() {
    resetStage();
    setStageOpen(false);
  }

  function resetEpisodeControls() {
    importId.current++;
    setSelectedLine(1);
    setPanel('scenes');
    if (editorRef.current) editorRef.current.scrollTop = 0;
  }

  async function chooseProject(id: string, next: Section = 'create', requestedChat?: string) {
    setNotice('');
    if (id === project.id) {
      if (requestedChat) chooseChat(requestedChat);
      else if (next !== section || next === 'create' && view !== 'conversation') navigate(next, { resourceTab: route.resourceTab });
      return;
    }
    if (await projects.open(id)) {
      resetEpisodeControls();
      closeStage();
      navigate(next, { projectId: id, chatId: requestedChat, resourceTab: route.resourceTab });
    }
  }

  async function createProject(title: string, description: string) {
    const created = await projects.create(title, description);
    resetEpisodeControls();
    setNotice('');
    closeStage();
    navigate('create', { projectId: created.id });
  }

  function chooseEpisode(id: string, next: Section = 'create', chatId?: string) {
    if (id !== episode?.id) resetEpisodeControls();
    const threadId = chatId ?? (id === episode?.id ? chat?.id : projects.chats.find(item => item.episodeId === id)?.id);
    navigate(next, { episodeId: id, chatId: threadId });
  }

  function chooseChat(id: string) {
    const selected = projects.chats.find(item => item.id === id);
    if (selected) chooseEpisode(selected.episodeId, 'create', selected.id);
  }

  async function createNewEpisode(title: string, summary: string) {
    const added = await projects.newEpisode(project.id, title, summary);
    chooseEpisode(added.episode.id, 'episodes', added.chat.id);
  }

  function writeEpisodeScript() {
    if (!episode?.selectedManuscriptId || !chat) return;
    setComposeSuggestion({ chatId: chat.id, text: '请根据群主选定的本集定稿，生成本集可回放的 JSONL 剧本，并提交供我审阅。请让脚本成员试跑场次，修正发现的问题。' });
    navigate('create');
  }

  function changeScript(script: string) {
    if (episode) projects.editScript(project.id, episode.id, script);
  }

  async function pinChat(chat: StudioChatSummary) {
    try { await projects.commitChat(chat.projectId, chat.id, stored => ({ ...stored, pinned: !stored.pinned })); }
    catch (failure) { setNotice(failure instanceof Error ? failure.message : '无法保存置顶状态'); }
  }

  async function createConversation() {
    if (!episode || loadingProject || creatingChat) return;
    const projectId = project.id;
    setCreatingChat(true);
    try {
      const created = await projects.newChat(projectId, episode.id);
      if (readLocation().episodeId === episode.id) chooseEpisode(created.episodeId, 'create', created.id);
    } catch (failure) { setNotice(failure instanceof Error ? failure.message : '无法新建对话'); }
    finally { setCreatingChat(false); }
  }

  function changeView(next: View) {
    if (next === view) return;
    const compact = matchMedia(COMPACT_WORKSPACE).matches;
    if (next === 'stage') setStageOpen(true);
    if (next === 'conversation' || (next === 'script' && compact && stageOpen)) closeStage();
    setRoute(current => ({ ...current, view: next }));
    setPicking(false);
    const url = new URL(location.href);
    if (next !== 'conversation') url.searchParams.set('view', next);
    else url.searchParams.delete('view');
    history.pushState(null, '', url);
  }

  function selectLine(line: number) {
    if (line <= 0) return;
    setSelectedLine(line);
    changeView('script');
    const start = scriptDoc.script.split('\n').slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
    requestAnimationFrame(() => {
      const textarea = editorRef.current;
      if (!textarea) return;
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(start, start);
      textarea.scrollTop = Math.max(0, (line - 2) * parseFloat(getComputedStyle(textarea).lineHeight));
      textarea.scrollLeft = 0;
    });
  }

  function play(throughLine?: number, proposal?: string) {
    if ((!valid && proposal === undefined) || previewBusy || loadingProject) return;
    setNotice('');
    const source = proposal ?? scriptDoc.script;
    const nextUrls = new Map<string, string>();
    try {
      for (const asset of assetsForScript(source, projects.assets)) nextUrls.set(asset.id, URL.createObjectURL(asset.file));
      const script = resolveProjectAssets(source, id => nextUrls.get(id));
      if (view !== 'script' || matchMedia(COMPACT_WORKSPACE).matches) changeView('stage');
      resetStage({ script, options: { baseUrl: project.baseUrl, throughLine } });
      previewUrls.current = [...nextUrls.values()];
      setPreviewingProposal(proposal !== undefined);
      setStageOpen(true);
    } catch (failure) {
      for (const url of nextUrls.values()) URL.revokeObjectURL(url);
      setNotice(failure instanceof Error ? failure.message : '无法准备舞台素材');
    }
  }

  async function checkScene(scene: { label: string; throughLine: number }) {
    if (!valid || previewBusy || sceneCheck.current) return;
    const controller = new AbortController();
    sceneCheck.current = controller;
    setCheckingScene(scene.throughLine);
    setNotice('');
    try {
      const report = await checkStagePlayback({
        checkId: crypto.randomUUID(), script: scriptDoc.script, throughLine: scene.throughLine,
      }, { baseUrl: project.baseUrl, library: new Map(projects.assets.map(asset => [asset.id, asset])), preset }, controller.signal);
      if (!controller.signal.aborted) setNotice(`${scene.label} · ${stageCheckSummary(report)}`);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : '无法试跑场次');
    } finally {
      if (sceneCheck.current === controller) {
        sceneCheck.current = null;
        setCheckingScene(undefined);
      }
    }
  }

  function onStageReady(api: DirectorStageApi) {
    if (stageRef.current === api) return;
    unsubscribeRef.current?.();
    stageRef.current = api;
    setStageReady(true);
    unsubscribeRef.current = api.subscribe(setProgress);
    const request = replay.current;
    if (!request) return;
    replay.current = null;
    const version = stageVersionRef.current;
    void api.run(request.script, request.options).then((result) => {
      if (version !== stageVersionRef.current) return;
      if (result.status === 'failed') {
        setNotice(result.line ? `第 ${result.line} 行 · ${result.message}` : result.message);
        setPanel('logs');
      }
    }).catch((failure) => {
      if (version === stageVersionRef.current) setNotice(failure instanceof Error ? failure.message : '舞台回放失败');
    }).finally(() => {
      if (version === stageVersionRef.current) setStartingPreview(false);
    });
  }

  function stopPreview() {
    if (stageRef.current) stageRef.current.stop();
    else resetStage();
  }

  async function exportVideo() {
    try {
      await video.start({ script: scriptDoc.script, baseUrl: project.baseUrl, title: exportTitle, preset }, assetsForScript(scriptDoc.script, projects.assets));
    } catch (failure) { setNotice(failure instanceof Error ? failure.message : '无法准备导出素材'); }
  }

  function changeStepField(field: string, value: string | number) {
    if (!selected || scriptDoc.script.trimStart().startsWith('[')) return;
    const lines = scriptDoc.script.split('\n');
    lines[selected.line - 1] = JSON.stringify({ ...selected.step, [field]: value });
    changeScript(lines.join('\n'));
  }

  async function importScript(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !episode || loadingProject) return;
    const request = ++importId.current;
    try {
      const text = (await file.text()).replace(/\r\n/g, '\n');
      if (request !== importId.current) return;
      const result = parseDirectorScript(text);
      const script = text.trimStart().startsWith('[') && result.errors.length === 0
        ? serializeJsonl(result.steps.map(({ step }) => step))
        : text;
      projects.editScript(project.id, episode.id, script, true);
      setSelectedLine(1);
      changeView('script');
      setNotice(`已将 ${file.name} 导入本集`);
    } catch {
      if (request === importId.current) setNotice('无法读取选择的剧本文件');
    }
  }

  function downloadScript(asJson = false) {
    const content = asJson ? JSON.stringify(parsed.steps.map(({ step }) => step), null, 2) : scriptDoc.script;
    const url = URL.createObjectURL(new Blob([content], { type: asJson ? 'application/json;charset=utf-8' : 'application/x-ndjson;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = asJson ? scriptDoc.scriptFile.replace(/\.[^.]+$/, '') + '.json' : scriptDoc.scriptFile;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const lineEditable = !scriptDoc.script.trimStart().startsWith('[');
  const selectableTarget = selected && lineEditable && (
    'target' in selected.step || ['type', 'cursor.click', 'cursor.dblclick', 'cursor.move', 'cursor.hover', 'camera.focus', 'camera.fit'].includes(selected.step.op)
  );
  const target = selected && 'target' in selected.step && typeof selected.step.target === 'string' ? selected.step.target : '';
  const selectedOp = selected?.step.op;
  const durationKey = selectedOp === 'wait' ? 'ms' : selected && (
    'duration' in selected.step || ['camera.focus', 'camera.fit', 'camera.macro', 'camera.reset', 'cursor.move', 'subtitle'].includes(selected.step.op)
  ) ? 'duration' : null;
  const editableZoom = selected && ('zoom' in selected.step || selectedOp === 'camera.focus' || selectedOp === 'camera.macro' || selectedOp === 'camera.cut');
  const stepFields = selected?.step as Record<string, unknown> | undefined;
  const duration = durationKey && stepFields ? stepFields[durationKey] as number | undefined : undefined;
  const zoom = stepFields?.zoom as number | undefined;
  const exportTitle = `${project.title.split('（')[0]} · ${episodeLabel(scriptDoc)}`;
  const exportStatus = video.starting ? '正在提交导出' : video.job && EXPORT_LABELS[video.job.status];
  const exportFeedback = video.busy ? 'pending'
    : video.error || video.job?.status === 'failed' ? 'error'
      : video.job?.status === 'completed' ? 'success' : 'idle';
  const showScriptStatus = section === 'create' && (view !== 'conversation' || projects.saveError);
  const projectPicker = (next: Section) => <ProjectPicker project={project} projects={projectOptions} loading={loadingProject} onSelect={id => void chooseProject(id, next)} />;

  return (
    <main className="studio">
      <aside className="studio-sidebar" aria-label="工作区">
        <div className="studio-brand" title={APP_NAME}><span className="studio-brand-icon"><RiClapperboardLine size={18} /></span><span>{APP_NAME}</span></div>
        <div className="studio-create-actions">
          <Button variant="outline" className="studio-new-chat" disabled={loadingProject || !scriptDoc.id || creatingChat} onClick={() => void createConversation()}><RiEditBoxLine size={17} /> 新建对话</Button>
          <Button variant="ghost" size="icon-sm" className="studio-new-project" aria-label="新建项目" title="新建项目" disabled={loadingProject} onClick={() => setNewProjectOpen(true)}><RiFolderAddLine size={17} /></Button>
        </div>
        <nav className="studio-main-nav" aria-label="导演台导航">
          {NAVIGATION.map(({ section: item, label, Icon }) => {
            const content = <><Icon size={17} aria-hidden="true" /><span>{label}</span></>;
            const current = section === item ? 'page' : undefined;
            return !loadingProject
              ? <Button asChild key={item} size="sm" variant="ghost" className="studio-nav-link">
                <a href={sectionUrl(item, navigationTarget(item))} aria-current={current}
                  onClick={event => followLink(event, () => navigate(item))}>{content}</a>
              </Button>
              : <Button key={item} disabled aria-current={current} size="sm" variant="ghost" className="studio-nav-link">{content}</Button>;
          })}
        </nav>
        <StudioProjectTree projectId={project.id} chatId={chat?.id} projects={projectOptions} chats={projects.chatSummaries} episodes={projects.episodes} loading={loadingProject}
          onOpen={(id, threadId) => void chooseProject(id, 'create', threadId)} onPin={item => void pinChat(item)} />
        <div className="studio-sidebar-footer">
          <Button asChild variant="ghost" className="studio-desktop-link"><a href="/" title="返回 Win7 桌面" aria-label="返回 Win7 桌面"><RiComputerLine size={17} /> <span>返回桌面</span></a></Button>
          {studioAuthenticationRequired && <Button variant="ghost" size="icon-sm" className="studio-sign-out" title="退出登录" aria-label="退出登录" disabled={signingOut} onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" /></Button>}
        </div>
      </aside>

      <div className="studio-main">
        {section === 'create' && view !== 'conversation' && <header className="studio-workbench-header">
          <Button variant="ghost" className="studio-workbench-back" title="返回对话" onClick={() => changeView('conversation')}><RiArrowLeftLine size={16} /> 对话</Button>
          <h1 className="studio-workbench-title" title={exportTitle}><span>{view === 'script' ? '剧本' : '舞台'}</span><small>{exportTitle}</small></h1>
          <Button variant="ghost" className="studio-workbench-switch" disabled={loadingProject || !scriptDoc.id}
            onClick={() => changeView(view === 'script' ? 'stage' : 'script')}>
            {view === 'script' ? <><RiSidebarUnfoldLine size={16} /> 舞台</> : <><RiCodeBoxLine size={16} /> 剧本</>}
          </Button>
        </header>}

        {(exportStatus || video.error) && <Alert className="studio-export" role="status">
          <RiFilmLine size={17} />
          <strong>{exportStatus || '导出失败'}</strong>
          {video.job?.title && <span className="studio-export-title" title={video.job.title}>{video.job.title}</span>}
          {video.job?.status === 'rendering' && video.job.totalSteps > 0 && <span>{video.job.stepIndex + 1} / {video.job.totalSteps} 步</span>}
          {(video.error || video.job?.message) && <span className="studio-error-text">{video.error || video.job?.message}</span>}
          {video.downloadUrl && <Button asChild className="studio-button studio-primary"><a href={video.downloadUrl}><RiDownload2Line size={16} /> 下载 MP4</a></Button>}
          {video.busy && video.job && <Button variant="outline" className="studio-button" onClick={() => void video.cancel()}>取消导出</Button>}
          {!video.busy && <Button variant="ghost" size="icon" className="studio-icon-button" aria-label="关闭导出信息" onClick={video.dismiss}><RiCloseLine size={19} /></Button>}
        </Alert>}

        {section === 'projects' && <ProjectLibrary key={project.id} project={project} library={projects.library} builtIns={projects.builtIns} loading={loadingProject}
          onOpen={id => void chooseProject(id)} onCreate={() => setNewProjectOpen(true)}
          onUpdate={(title, description) => projects.updateProjectDetails(project.id, title, description)} />}
        {section === 'episodes' && <EpisodeLibrary key={project.id} project={project} episode={episode} episodes={projects.episodes}
          manuscripts={manuscripts} projectPicker={projectPicker('episodes')} loading={loadingProject} onSelect={id => chooseEpisode(id, 'episodes')}
          onOpenChat={() => navigate('create')} onWriteScript={writeEpisodeScript} onOpenScript={() => navigate('create', { view: 'script' })}
          onCreate={createNewEpisode} onUpdate={(id, title, summary) => projects.updateEpisodeDetails(project.id, id, title, summary)}
          onChooseManuscript={(id, resourceId) => projects.selectManuscript(project.id, id, resourceId)} onNotice={setNotice} />}
        {section === 'resources' && <ResourceLibrary key={project.id} project={project} resources={projects.resources}
          assets={projects.assets} projectPicker={projectPicker('resources')} loading={loadingProject} tab={route.resourceTab ?? 'manuscripts'}
          imageLink={imageLink} onImageLinkHandled={() => setImageLink(undefined)} onTabChange={resourceTab => navigate('resources', { resourceTab })}
          onUpload={(files, source) => projects.addFiles(project.id, files, source)} onSaveResearch={source => projects.saveResearch(project.id, source)} onNotice={setNotice} />}
        {section === 'settings' && <ModelsPage models={models} capabilities={capabilities} />}
        {section === 'skills' && <Suspense fallback={<p className="studio-empty">正在打开技能库…</p>}><SkillsPage capabilities={capabilities} roles={models.roles} /></Suspense>}
        {section === 'tools' && <Suspense fallback={<p className="studio-empty">正在打开工具配置…</p>}><ToolsPage capabilities={capabilities} roles={models.roles} /></Suspense>}
        {workspaceOpened && <div className="studio-workspace" data-view={view} data-stage-open={stageOpen} hidden={section !== 'create'}>
          <div className="studio-authoring" hidden={view !== 'conversation'}>
            {chat && episode && !loadingProject && <Suspense fallback={<p className="studio-empty">正在打开创作群聊…</p>}><DirectorConversation key={chat.id}
              project={project} episode={episode} chat={chat} assets={projects.assets} resources={projects.resources}
              suggestion={composeSuggestion?.chatId === chat.id ? composeSuggestion : undefined}
              onSuggestionUsed={() => setComposeSuggestion(undefined)}
              framePreset={preset} models={models.profiles} roles={models.roles}
              skills={capabilities.skills} disabledSkills={capabilities.disabledSkills} onGeneratedImage={image => projects.addGeneratedImage(project.id, image)}
              onDirectorModelChange={id => models.configureRole('director', { profileId: id })}
              onAssets={() => navigate('resources', { resourceTab: 'media' })}
              onImportImage={url => { setImageLink(url); navigate('resources', { resourceTab: 'media' }); }}
              onManuscripts={() => navigate('episodes')}
              onSaveManuscript={(id, title) => projects.saveManuscript(project.id, chat.id, id, title)}
              onSaveResearch={source => projects.saveResearch(project.id, source)}
              authoring={<div className="studio-composer-tools" role="group" aria-label="本集工作区">
                <Button variant="ghost" size="sm" disabled={loadingProject} onClick={() => changeView('script')}><RiCodeBoxLine size={16} /> 剧本</Button>
                <Button variant="ghost" size="sm" disabled={loadingProject} onClick={() => changeView('stage')}><RiSidebarUnfoldLine size={16} /> 舞台</Button>
              </div>}
              onChatList={button => { chatListOpener.current = button; setChatListOpen(true); }}
              draft={drafts.current.get(chat.id)} onDraftChange={draft => { drafts.current.set(chat.id, draft); }}
              onRename={title => projects.commitChat(project.id, chat.id, stored => ({ ...stored, title }))}
              projectPicker={<div className="studio-composer-scope">{projectPicker('create')}
                <EpisodePicker episode={episode} episodes={projects.episodes} loading={loadingProject} onSelect={chooseEpisode} /></div>}
              onSettings={() => navigate('settings')} onAddFiles={files => projects.addFiles(project.id, files)}
              onCommit={change => projects.commitChat(project.id, chat.id, change)} onDecision={(id, status) => projects.decide(project.id, chat.id, id, status)}
              onPreview={script => play(undefined, script)} previewBusy={previewBusy} /></Suspense>}
          </div>

          {stageOpen && <section id="studio-viewer" className="studio-viewer" aria-label="预览与回放" ref={viewerRef} tabIndex={-1}>
            <div className="studio-preview-panel">
              <div className="studio-panel-head studio-preview-head">
                <h2>{previewingProposal ? '提案预览' : '舞台预览'}</h2>
                <ToggleGroup type="single" value={preset} disabled={previewBusy} className="studio-ratios" aria-label="画幅" onValueChange={(ratio) => {
                  if (ratio === '16:9' || ratio === '9:16') { setPreset(ratio); resetStage(); }
                }}>
                  {(['16:9', '9:16'] as const).map((ratio) => <ToggleGroupItem value={ratio} key={ratio}>{ratio}</ToggleGroupItem>)}
                </ToggleGroup>
                {view === 'script' && <Button variant="ghost" size="icon-sm" className="studio-monitor-close" aria-label="收起舞台" onClick={closeStage}><RiCloseLine size={15} /></Button>}
              </div>
              <StageMonitor key={stageVersion} preset={preset} picking={picking} onReady={onStageReady} onPick={(anchor) => { if (selectableTarget) changeStepField('target', anchor); if (view === 'stage' && matchMedia(COMPACT_WORKSPACE).matches) changeView('script'); else setPicking(false); }} />
              <div className="studio-transport">
                <Button className="studio-button studio-primary" disabled={progress.status === 'idle' && (!valid || startingPreview)} onClick={() => {
                  if (progress.status === 'playing') stageRef.current?.pause();
                  else if (progress.status === 'paused') stageRef.current?.resume();
                  else play();
                }}>
                  {progress.status === 'playing' ? <><RiPauseFill size={19} /> 暂停</> : <><RiPlayFill size={19} /> {progress.status === 'paused' ? '继续' : '播放'}</>}
                </Button>
                <Button variant="ghost" size="icon" className="studio-icon-button" title="停止回放" aria-label="停止回放" disabled={!previewBusy} onClick={stopPreview}><RiStopFill size={19} /></Button>
                <Progress className="studio-progress" aria-label="回放进度" value={progress.totalSteps ? (progress.stepIndex + 1) / progress.totalSteps * 100 : 0} />
                <span className="studio-step-counter">{progress.totalSteps ? `${Math.max(0, progress.stepIndex + 1)} / ${progress.totalSteps}` : `${parsed.steps.length} 步`}</span>
              </div>
              {view === 'stage' && <div className="studio-render-actions">
                <span className="studio-frame-label">{frame.width} × {frame.height}</span>
                <ParticleButton className="studio-button studio-render-button" size="default" status={exportFeedback}
                  pendingLabel="正在导出" successLabel="导出 MP4" errorLabel="重试导出"
                  disabled={!valid || !video.availability?.available || video.busy} title={video.availability?.message}
                  onClick={() => void exportVideo()}><RiFilmLine size={16} /> 导出 MP4</ParticleButton>
              </div>}
            </div>

            <Tabs className="studio-outline" value={panel} onValueChange={(value) => setPanel(value as typeof panel)} aria-label="回放细节">
              <TabsList className="studio-tabs" aria-label="回放视图">
                <TabsTrigger value="scenes">场次 <span>{scenes.length}</span></TabsTrigger>
                <TabsTrigger value="steps">步骤 <span>{parsed.steps.length}</span></TabsTrigger>
                <TabsTrigger value="logs">运行日志</TabsTrigger>
              </TabsList>
              <TabsContent value="scenes" className="studio-outline-content">
                {scenes.length ? scenes.map((scene) => <div className="studio-outline-row" key={scene.line}>
                  <Button variant="ghost" className="studio-row-button" title={scene.label} onClick={() => selectLine(scene.line)}><span className="studio-line-ref">L{scene.line}</span><span>{scene.label}</span><small>{scene.count} 步</small></Button>
                  <Button variant="ghost" size="icon-sm" className="studio-icon-button" title="检查本场运行路径" aria-label={`试跑${scene.label}`} aria-busy={checkingScene === scene.throughLine} disabled={previewBusy || !valid || checkingScene !== undefined} onClick={() => void checkScene(scene)}><ListChecks size={16} /></Button>
                  <Button variant="ghost" size="icon-sm" className="studio-icon-button" title="从头回放至本场结束" aria-label={`回放至${scene.label}`} disabled={previewBusy || !valid} onClick={() => play(scene.throughLine)}><RiPlayFill size={17} /></Button>
                </div>) : <p className="studio-empty">暂无可用场次</p>}
              </TabsContent>
              <TabsContent value="steps" className="studio-outline-content">
                {parsed.steps.map((step) => <Button variant="ghost" className="studio-row-button studio-step-row" key={step.line} data-active={step.line === progress.line && progress.status !== 'idle'} onClick={() => selectLine(step.line)}>
                  <span className="studio-line-ref">L{step.line}</span><code>{step.step.op}</code><span className="studio-step-summary">{stepSummary(step.step)}</span>
                </Button>)}
              </TabsContent>
              <TabsContent value="logs" className="studio-outline-content">
                {progress.logs.length ? progress.logs.map((log, index) => <Button variant="ghost" className="studio-row-button studio-step-row" key={`${log.line}-${index}`} onClick={() => selectLine(log.line)}><span className="studio-line-ref">L{log.line}</span><span>{log.message}</span></Button>) : <p className="studio-empty">播放剧本后显示运行日志</p>}
              </TabsContent>
            </Tabs>
          </section>}

          <aside className="studio-script-panel" aria-label="JSONL 编辑" hidden={view !== 'script'}>
            <div className="studio-panel-head studio-editor-head">
              <h2><RiCodeBoxLine size={16} /> <span title={scriptDoc.scriptFile}>{scriptDoc.scriptFile}</span></h2>
              <div className="studio-script-actions" role="group" aria-label="剧本文件">
                <Input key={episode?.id} type="file" hidden className="hidden" ref={importRef} accept=".jsonl,.json,.ndjson,.txt" onChange={event => void importScript(event)} />
                <Button variant="ghost" size="default" disabled={loadingProject || !scriptDoc.id} onClick={() => importRef.current?.click()} title="导入 JSONL 到本集"><RiUpload2Line size={16} /> 导入</Button>
                <Button variant="ghost" size="default" disabled={loadingProject || !scriptDoc.id} onClick={() => downloadScript()} title="下载 JSONL"><RiDownload2Line size={16} /> JSONL</Button>
                <Button variant="ghost" size="default" disabled={!valid} onClick={() => downloadScript(true)} title="下载 JSON"><RiDownload2Line size={16} /> JSON</Button>
              </div>
            </div>
            <ScriptEditor key={episode?.id} script={scriptDoc.script} selectedLine={selectedLine} activeLine={progress.status === 'idle' ? 0 : progress.line}
              errors={errorLines} editorRef={editorRef} disabled={loadingProject || !episode} onChange={changeScript} onSelectLine={setSelectedLine} />
            {parsed.errors.length > 0 && <Alert variant="destructive" className="studio-diagnostics">
              {parsed.errors.map(({ line, message }) => <Button variant="ghost" key={line} onClick={() => selectLine(line)}><RiErrorWarningLine size={16} /><code>L{line}</code><span>{message}</span></Button>)}
            </Alert>}
            <div className="studio-inspector">
              <div className="studio-inspector-title"><span>第 {selectedLine} 行</span>{selected && <code>{selected.step.op}</code>}</div>
              {selectableTarget && <div className="studio-target">
                <Input key={`${selectedLine}:${target}`} aria-label="目标锚点" defaultValue={target} placeholder="输入目标锚点" onBlur={(event) => { const value = event.currentTarget.value.trim(); if (value && value !== target) changeStepField('target', value); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                <Button variant="ghost" size="icon" className="studio-icon-button" aria-label="在舞台点选锚点" title="在舞台点选锚点" aria-pressed={picking} disabled={previewBusy} onClick={() => {
                  if (matchMedia(COMPACT_WORKSPACE).matches) changeView('stage');
                  else setStageOpen(true);
                  setPicking(!picking);
                }}><RiCrosshair2Line size={18} /></Button>
              </div>}
              <Button variant="ghost" className="studio-button studio-quiet" disabled={!selected || !valid || previewBusy} onClick={() => play(selectedLine)}><RiPlayFill size={15} /> 播放至此</Button>
              {lineEditable && (durationKey || editableZoom) && <div className="studio-timing">
                {durationKey && <NumberField key={`${selectedLine}:${durationKey}:${duration}`} label="时长 ms" value={duration} min={0} step={1} onChange={(value) => changeStepField(durationKey, value)} />}
                {editableZoom && <NumberField key={`${selectedLine}:zoom:${zoom}`} label="缩放" value={zoom} min={0.1} step={0.05} onChange={(value) => changeStepField('zoom', value)} />}
              </div>}
            </div>
          </aside>
        </div>}

        {(showScriptStatus || notice) && <footer className="studio-status">
          {showScriptStatus && (parsed.errors.length ? <span className="studio-error-text"><RiErrorWarningLine size={15} /> {parsed.errors.length} 个脚本错误</span> : <span><RiCheckboxCircleLine size={15} /> {valid ? 'JSONL 校验通过' : '等待剧本'}</span>)}
          {notice && <output role="status" title={notice}>{notice}</output>}
          {showScriptStatus && scriptDoc.id && <span className={projects.saveError ? 'studio-error-text' : ''}>{projects.saveError ? '有未保存改动' : projects.saving ? '正在保存' : '已保存到浏览器'}</span>}
          {stageOpen && <span className="studio-export-availability" title={video.availability?.message}>{video.availability?.available ? '本机导出可用' : video.availability?.message || '正在连接导出服务'}</span>}
        </footer>}
      </div>
      <ChatPicker open={chatListOpen} projectTitle={exportTitle} chats={episodeChats} chatId={chat?.id} loading={loadingProject || creatingChat}
        opener={chatListOpener} onSelect={chooseChat} onCreate={() => void createConversation()} onClose={() => setChatListOpen(false)} />
      {newProjectOpen && <NewProjectDialog onCreate={createProject} onClose={() => setNewProjectOpen(false)} />}
    </main>
  );
}
