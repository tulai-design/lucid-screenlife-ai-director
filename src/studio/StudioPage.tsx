import { studioPreferences, demoWorkspace, studioBasePath, tulaiWorkspace, studioIdentity, draftForChat, rememberDraft } from './demoConfig';
import { clock, cutArtwork, shotCue, shotReference, stepSummary, type ShotReference } from './shotReference';
import { reviewDubbing } from './dubbingReview';
import StudioMediaPlayer from './StudioMediaPlayer';
import { Menu } from '@base-ui/react/menu';
import { Slider } from '@base-ui/react/slider';
import { DEFAULT_STAGE, stageBinding, supportsPublication, supportsExport, type ProductionStageId } from '../stages/registry.ts';
import StudioActivity from './StudioActivity';
import { useStudioNotices } from './useStudioNotices';
import type { IslandTask } from '@/components/kokonutui/status-island';
import type { PendingCharge } from './MediaChargeCard';
import { MEDIA_APPROVAL_MS, type MediaCharge, type WorkspaceDeletion } from '../director/workspaceTools';
import { createWorkspaceAction, type ChargeTarget } from './workspaceActions';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  RiArrowLeftLine, RiCloseLine, RiCodeBoxLine,
  RiCrosshair2Line, RiDownload2Line, RiErrorWarningLine,
  RiFilmLine, RiPauseFill, RiPlayFill, RiStopFill, RiUpload2Line,
} from '@remixicon/react';
import { AudioLines, ChevronDown, ChevronRight, Maximize, Minimize, Clapperboard, FileText, Globe, Info, ListChecks, MonitorPlay, PanelRight, Scissors, Terminal, X } from 'lucide-react';
import { timelines } from '../stages/installed/timelines';
import ParticleButton from '@/components/kokonutui/particle-button';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { productionStageFor } from '../stages/production.ts';
import { sceneMarkers } from '../director/scriptScenes';
import type { StageCheckReport } from '../director/stageCheckProtocol';
import {
  DEFAULT_VIDEO_OPTIONS, EXPORT_PATH, EXPORT_QUALITY_LABELS, EXPORT_RESOLUTIONS, FRAME_RATIOS, INITIAL_STAGE_PROGRESS, STAGE_SCALE_LABELS,
  exportFrame, isExportQuality, isExportResolution, isFramePreset, isStageScale,
  type DirectorStageApi, type StageFraming, type StageRunOptions, type VideoExportOptions,
} from '../director/stageApi';
import { STUDIO_SESSION_EXPIRED, studioLoginUrl } from '../director/studioAuth';
import ScriptEditor, { focusScriptLine } from './ScriptEditor';
import StageCheckResult from './StageCheckResult';
import StageCheckScriptDialog, { type StageCheckLineTarget } from './StageCheckScriptDialog';
import StageMonitor from './StageMonitor';
import { useMediaExports } from './useMediaExports';
import { browserMp4Supported, chooseBrowserMp4, renderBrowserMp4 } from './browserMp4';
import { useStudioProjects } from './useStudioProjects';
import ModelsPage, { MODELS_PAGE_TITLE } from './ModelsPage';
import ModelDialog from './ModelDialog';
import ProjectLibrary, { NewProjectDialog } from './ProjectLibrary';
import { byLastEdit, latestProjectChats } from './projectGallery';
import EpisodeLibrary, { episodeLabel } from './EpisodeLibrary';
import PublicationsPage from './PublicationsPage';
import PublishEpisodeDialog from './PublishEpisodeDialog';
import ResourceLibrary, { type ResourceLocation } from './ResourceLibrary';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useDirectorModels } from './useDirectorModels';
import { useDirectorRuns, type RunningStageCheck } from './useDirectorRuns';
import StageCheckPreview from './StageCheckPreview';
import { useMessageQueues } from './useMessageQueues';
import { assetsForScript, type ProjectAsset, type ProjectVideoExport, type StageCheckSnapshot, type StudioChatSummary, type StudioEpisode } from './projectStore';
import { startChatVideoExport, updateChatVideoExport } from './chatVideoExport';
import { selectedRoleTools } from '../director/capabilities';
import { PRODUCT_NAME, STUDIO_STORAGE_NAMESPACE } from '../branding';
import { ChatPicker, EpisodePicker, ProjectPicker } from './StudioChats';
import StudioNavigation, { type StudioSection } from './StudioNavigation';
import { useCapabilities } from './useCapabilities';
import { checkStagePlayback } from './checkStagePlayback';
import { studioAuthenticationRequired } from './studioAuthClient';
import './theme.css';
import './studio.css';
import './StudioPageFrame.css';
import './StudioModal.css';
import './ModelsPage.css';
import './StudioMenus.css';
import './StudioActivity.css';
import './ProjectLibrary.css';
import './EpisodeLibrary.css';
import './ResourceLibrary.css';
import './StudioCapabilities.css';
import './PublicationsPage.css';
import './StudioPreviews.css';
import './StudioSound.css';
import './Creation.css';
import './Markdown.css';

const DirectorConversation = lazy(() => import('./DirectorConversation'));
const SkillsPage = lazy(() => import('./SkillsPage'));
const ChatDubbing = lazy(() => import('./DubbingDesk').then(module => ({ default: module.ChatDubbing })));
const DubbingDesk = lazy(() => import('./DubbingDesk'));
const TimelineEditor = lazy(() => import('./TimelineEditor'));
const ToolsPage = lazy(() => import('./ToolsPage'));
const COMPACT_WORKSPACE = '(max-width: 960px)';

type View = 'conversation' | 'script' | 'stage';
type ResourceTab = ResourceLocation;
type ProposalPreview = { script: string; framing: StageFraming; throughLine?: number; cutVersion?: number };

interface StudioLocation {
  projectId: string;
  episodeId?: string;
  chatId?: string;
  view: View;
  resourceTab?: ResourceTab;
  initialManuscriptId?: string;
}

const EMPTY_EPISODE: StudioEpisode = {
  stageId: DEFAULT_STAGE.id,
  id: '', projectId: '', number: 1, title: '第 1 集', summary: '', scriptFile: 'episode-01.jsonl', script: '', revision: 0, updatedAt: 0,
};

const VIDEO_SETTINGS_KEY = `${STUDIO_STORAGE_NAMESPACE}:studio:video-settings`;

function readVideoSettings(): VideoExportOptions {
  const defaults = DEFAULT_VIDEO_OPTIONS;
  try {
    const saved = JSON.parse(studioPreferences.getItem(VIDEO_SETTINGS_KEY) ?? 'null') as Partial<VideoExportOptions> | null;
    return {
      preset: isFramePreset(saved?.preset) ? saved.preset : defaults.preset,
      resolution: isExportResolution(saved?.resolution) ? saved.resolution : defaults.resolution,
      stageScale: isStageScale(saved?.stageScale) ? saved.stageScale : defaults.stageScale,
      quality: isExportQuality(saved?.quality) ? saved.quality : defaults.quality,
    };
  } catch { return defaults; }
}

const SECTION_PATH = {
  projects: `${studioBasePath}/projects`, create: studioBasePath, episodes: `${studioBasePath}/episodes`, resources: `${studioBasePath}/resources`,
  publications: `${studioBasePath}/publications`,
  skills: `${studioBasePath}/skills`, tools: `${studioBasePath}/tools`, settings: `${studioBasePath}/settings`,
} satisfies Record<StudioSection, string>;

function readSection(): StudioSection {
  const path = location.pathname.replace(/\/$/, '');
  if ((demoWorkspace || tulaiWorkspace) && path === SECTION_PATH.publications) return 'create';
  if (path === `${studioBasePath}/assets`) return 'resources';
  return (Object.keys(SECTION_PATH) as StudioSection[]).find(section => SECTION_PATH[section] === path) ?? 'create';
}

function readLocation(): StudioLocation {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  const tab = params.get('resource');
  return {
    projectId: params.get('story') ?? '',
    episodeId: params.get('episode') ?? undefined, chatId: params.get('chat') ?? undefined,
    view: view === 'script' || view === 'stage' ? view : 'conversation',
    resourceTab: tab === 'projects' || tab === 'scripts' || tab === 'research' || tab === 'media' || tab === 'manuscripts' ? tab
      : location.pathname.replace(/\/$/, '') === `${studioBasePath}/assets` ? 'media' : undefined,
  };
}

function sectionUrl(section: StudioSection, { projectId, episodeId, chatId, view, resourceTab }: StudioLocation) {
  const params = new URLSearchParams();
  if (projectId) params.set('story', projectId);
  if (episodeId) params.set('episode', episodeId);
  if (chatId) params.set('chat', chatId);
  if (section === 'create' && view !== 'conversation') params.set('view', view);
  if (section === 'resources' && resourceTab) params.set('resource', resourceTab);
  return `${SECTION_PATH[section]}${params.size ? `?${params}` : ''}`;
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
  const { notices, notify, dismiss, pendingTasks, beginTask } = useStudioNotices();
  const initialNotice = useRef(studioIdentity()?.notice);
  useEffect(() => {
    if (initialNotice.current) { notify(initialNotice.current); initialNotice.current = undefined; }
  }, []);
  const [signingOut, setSigningOut] = useState(false);
  const [expiring, setExpiring] = useState(false);
  const [renewing, setRenewing] = useState(false);
  useEffect(() => {
    if (!tulaiWorkspace) return;
    const timer = setTimeout(() => setExpiring(true), Math.max(0, studioIdentity()!.expiresAt - Date.now() - 120_000));
    return () => clearTimeout(timer);
  }, []);

  async function renewSession() {
    if (renewing || signingOut) return;
    setRenewing(true);
    try { await (await import('./tulaiSession')).beginTulai(undefined, 'renew'); }
    catch (error) {
      setRenewing(false);
      notify(error instanceof Error ? error.message : '请稍后重试。', 'error');
    }
  }
  const [mobileActivityAnchor, setMobileActivityAnchor] = useState<HTMLDivElement | null>(null);
  const [canExportLocally] = useState(browserMp4Supported);
  const [preferredExportMethod, setExportMethod] = useState<'browser' | 'server'>(canExportLocally ? 'browser' : 'server');
  const [localExport, setLocalExport] = useState<{ frames: number; controller: AbortController }>();
  const localExportRef = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => localExportRef.current?.abort(), []);
  const [checkingScene, setCheckingScene] = useState<number>();
  const [scenePreview, setScenePreview] = useState<RunningStageCheck>();
  const [sceneResult, setSceneResult] = useState<StageCheckSnapshot & { report: StageCheckReport }>();
  const [checkLineTarget, setCheckLineTarget] = useState<StageCheckLineTarget>();
  const sceneCheck = useRef<AbortController | null>(null);
  const projects = useStudioProjects(message => notify(message, 'error'));
  const { project, loading: loadingProject } = projects;
  const [route, setRoute] = useState(readLocation);
  const [section, setSection] = useState(readSection);
  const [chatListOpen, setChatListOpen] = useState(false);
  const chatListOpener = useRef<HTMLButtonElement | null>(null);
  const [creatingChat, setCreatingChat] = useState(false);
  const drafts = useRef(new Map<string, import('./StudioContextMeter').ContextDraft>());
  const [shots, setShots] = useState(new Map<string, ShotReference>());
  function pinShot(chatId: string, shot?: ShotReference) {
    setShots(previous => {
      const next = new Map(previous);
      if (shot) next.set(chatId, shot);
      else next.delete(chatId);
      return next;
    });
  }
  const [workTarget, setWorkTarget] = useState<{ chatId: string; messageId: string }>();
  const [composeSuggestion, setComposeSuggestion] = useState<{ chatId: string; text: string }>();
  const [imageLink, setImageLink] = useState<string>();
  const requestedChat = projects.chats.find(item => item.id === route.chatId);
  const episode = projects.episodes.find(item => item.id === route.episodeId)
    ?? projects.episodes.find(item => item.id === requestedChat?.episodeId)
    ?? (section === 'projects' ? byLastEdit(projects.episodes, latestProjectChats(projects.chats))[0] : projects.episodes[0]);
  const scriptDoc = episode ?? EMPTY_EPISODE;
  const episodeChats = projects.chats.filter(item => item.episodeId === episode?.id);
  const chat = episodeChats.find(item => item.id === route.chatId) ?? episodeChats[0];
  const recentChats = useMemo(() => projects.chats
    .filter(item => item.id !== chat?.id && item.messages.some(message => message.role !== 'system'))
    .slice(0, 2), [projects.chats, chat?.id]);
  const runs = useDirectorRuns(chat?.id);
  const manuscripts = projects.resources.filter(item => item.kind === 'manuscript');
  const projectOptions = [...projects.library, ...projects.builtIns
    .filter(item => !projects.library.some(project => project.id === item.id))];
  const { view } = route;
  const [focusMode, setFocusMode] = useState(false);
  const [exportOpen, setExportOpen] = useState(true);
  useEffect(() => {
    if (section !== 'create' || view !== 'stage') setFocusMode(false);
    if (!focusMode) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="dialog"], [role="listbox"]')) setFocusMode(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [focusMode, section, view]);
  const [stageOpen, setStageOpen] = useState(() => readSection() === 'create' && readLocation().view === 'stage');
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [deletingChat, setDeletingChat] = useState<Pick<StudioChatSummary, 'id' | 'projectId' | 'title'>>();
  const [publication, setPublication] = useState<string>();
  const publicationEpisode = projects.episodes.find(item => item.id === publication);
  const models = useDirectorModels(message => notify(message, 'error'));
  const [capacityModelId, setCapacityModelId] = useState<string>();
  const capacityModel = models.profiles.find(profile => profile.id === capacityModelId);
  const capabilities = useCapabilities(project.stageId);
  useEffect(() => {
    if (demoWorkspace || tulaiWorkspace || !studioAuthenticationRequired) return;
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
      if (tulaiWorkspace) { await (await import('./tulaiSession')).signOutTulai(); return; }
      const { studioAuthClient } = await import('./studioAuthClient');
      const { error } = await studioAuthClient.signOut();
      if (error) throw new Error(error.message || '无法退出登录。');
      location.replace(studioLoginUrl(location.pathname + location.search + location.hash));
    } catch (failure) {
      notify(failure instanceof Error ? failure.message : '无法退出登录。', 'error');
      setSigningOut(false);
    }
  }
  const [workspaceOpened, setWorkspaceOpened] = useState(() => readSection() === 'create');
  const [previewingProposal, setPreviewingProposal] = useState<ProposalPreview>();
  const [videoDefaults, setVideoSettings] = useState(readVideoSettings);
  const productionStage = productionStageFor(project.stageId);
  const exportMethod = tulaiWorkspace && supportsExport(project.stageId, 'browser') ? 'browser' :
    supportsExport(project.stageId, preferredExportMethod) ? preferredExportMethod : productionStage.exports[0];
  const fixedFraming = 'fixedFraming' in productionStage ? productionStage.fixedFraming : undefined;
  const canPublish = !demoWorkspace && !tulaiWorkspace && supportsPublication(project.stageId);
  const videoSettings = useMemo(() => ({ ...videoDefaults, ...episode?.framing, ...fixedFraming }), [videoDefaults, episode?.framing, fixedFraming]);
  const { preset, resolution, stageScale = DEFAULT_VIDEO_OPTIONS.stageScale, quality = DEFAULT_VIDEO_OPTIONS.quality } = videoSettings;
  const framing = useMemo(() => ({ preset, stageScale }), [preset, stageScale]);
  const monitorFraming = previewingProposal?.framing ?? framing;
  const [panel, setPanel] = useState<'scenes' | 'steps' | 'logs'>('scenes');
  const [selectedLine, setSelectedLine] = useState(1);
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [stageVersion, setStageVersion] = useState(0);
  const [stageReady, setStageReady] = useState(false);
  const [startingPreview, setStartingPreview] = useState(false);
  const [picking, setPicking] = useState(false);
  const stageRef = useRef<DirectorStageApi | null>(null);
  const resumeAfterSeek = useRef(false);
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
  const { video, mix, availability: exportAvailability } = useMediaExports();
  const latestRoles = useRef(models.roles);
  latestRoles.current = models.roles;
  const [charges, setCharges] = useState<PendingCharge[]>([]);
  function confirmCharge(charge: MediaCharge, signal: AbortSignal, target: ChargeTarget) {
    if (signal.aborted) return Promise.resolve(false);
    return new Promise<boolean>(resolve => {
      let settled = false;
      const id = crypto.randomUUID();
      const cancel = () => decide(false);
      const expiresAt = Date.now() + MEDIA_APPROVAL_MS;
      const timer = window.setTimeout(cancel, MEDIA_APPROVAL_MS);
      function decide(approved: boolean) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        setCharges(items => items.filter(item => item.decide !== decide));
        resolve(approved && !signal.aborted && Date.now() < expiresAt);
      }
      signal.addEventListener('abort', cancel, { once: true });
      setCharges(items => [...items, { ...target, id, charge, decide }]);
    });
  }
  const onWorkspace = createWorkspaceAction(projects, capabilities, () => latestRoles.current, framing, confirmCharge);

  async function deleteWorkspace(target: Pick<WorkspaceDeletion, 'projectId' | 'episodeId'>) {
    if (projects.chatSummaries.some(item => item.projectId === target.projectId &&
      (!target.episodeId || item.episodeId === target.episodeId) && runs.isRunning(item.id))) {
      throw new Error('请先结束或停止删除范围内正在运行的群聊。');
    }
    if (target.projectId === project.id && (!target.episodeId || target.episodeId === episode?.id)) {
      closeStage();
      resetEpisodeControls();
      setPublication(undefined);
    }
    if (target.episodeId) await projects.removeEpisode(target.projectId, target.episodeId);
    else await projects.removeProject(target.projectId);
    notify(target.episodeId ? '已删除剧集' : '已删除项目');
  }

  async function deleteChat(target: Pick<StudioChatSummary, 'id' | 'projectId' | 'title'>) {
    if (runs.isRunning(target.id)) throw new Error('请先停止正在生成的对话。');
    const result = await projects.removeChat(target.projectId, target.id);
    drafts.current.delete(target.id);
    rememberDraft(target.id);
    if (route.chatId === target.id || chat?.id === target.id) {
      const nextChatId = result.replacement?.id ?? projects.chats.find(item => item.episodeId === episode?.id && item.id !== target.id)?.id;
      if (section === 'create') navigate('create', { episodeId: episode?.id, chatId: nextChatId });
    }
    notify('已删除对话');
  }

  async function deleteResource(id: string) {
    await projects.removeResource(project.id, id);
    notify('已删除资源');
  }

  async function deleteAsset(id: string) {
    await projects.removeAsset(project.id, id);
    notify('已删除素材');
  }

  async function uploadProjectFiles(files: File[], source?: ProjectAsset['source']) {
    if (!files.length) return [];
    const end = beginTask('正在导入素材');
    try { return await projects.addFiles(project.id, files, source); }
    finally { end(); }
  }

  const messageQueues = useMessageQueues({ projects, runs, profiles: models.profiles, modelsAvailable: models.available, roles: models.roles,
    onWorkspace, skills: capabilities.skills, disabledSkills: capabilities.disabledSkills, framing,
    videoExport: exportAvailability?.available && supportsExport(project.stageId, 'server') ? videoSettings : undefined,
  });
  const exportSubmissions = useRef(new Set<string>());

  const { parseDirectorScript, serializeJsonl } = productionStage;
  const parsed = useMemo(() => parseDirectorScript(scriptDoc.script), [scriptDoc.script, parseDirectorScript]);
  // The editor and exports always use the episode. The monitor follows the cut and its audition range.
  const monitor = useMemo(() => {
    const script = previewingProposal?.script ?? scriptDoc.script;
    const { steps, errors } = previewingProposal ? parseDirectorScript(script) : parsed;
    const end = previewingProposal?.throughLine;
    const visible = end === undefined ? steps : steps.filter(step => step.line <= end);
    return { script, steps: visible, errors, scenes: sceneMarkers(script, visible) };
  }, [previewingProposal, scriptDoc.script, parsed]);
  const monitorValid = monitor.steps.length > 0 && !monitor.errors.length && !loadingProject;
  const errorLines = useMemo(() => new Set(parsed.errors.map(({ line }) => line)), [parsed.errors]);
  const selected = parsed.steps.find(({ line }) => line === selectedLine);
  const valid = parsed.steps.length > 0 && parsed.errors.length === 0 && !loadingProject;
  const previewBusy = startingPreview || progress.status !== 'idle';
  const frame = exportFrame(preset, resolution);

  useEffect(() => {
    try { studioPreferences.setItem(VIDEO_SETTINGS_KEY, JSON.stringify(videoDefaults)); } catch { /* Playback also works without storage. */ }
  }, [videoDefaults]);

  function changeFraming(change: Partial<StageFraming>) {
    setVideoSettings(settings => ({ ...settings, ...change }));
    if (episode) {
      void projects.updateEpisodeFraming(project.id, episode.id, { ...framing, ...change })
        .catch(error => notify(error instanceof Error ? error.message : '无法保存本集画幅', 'error'));
    }
    resetStage();
  }

  function resetStage(next?: { script: string; options: StageRunOptions }) {
    sceneCheck.current?.abort();
    sceneCheck.current = null;
    setCheckingScene(undefined);
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    stageRef.current?.stop();
    stageRef.current = null;
    resumeAfterSeek.current = false;
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current = [];
    if (previewingProposal) setSceneResult(undefined);
    setPreviewingProposal(undefined);
    replay.current = next ?? null;
    setProgress(INITIAL_STAGE_PROGRESS);
    setPicking(false);
    setStageReady(false);
    setStartingPreview(Boolean(next));
    stageVersionRef.current += 1;
    setStageVersion(stageVersionRef.current);
  }

  useEffect(() => {
    if (!demoWorkspace) document.title = `${PRODUCT_NAME} · 导演台`;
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
      notify('舞台加载超时，请重新播放', 'error');
    }, 12000);
    return () => window.clearTimeout(timeout);
  }, [startingPreview, stageReady]);

  useEffect(() => {
    if (loadingProject) return;
    const url = new URL(location.href);
    for (const [key, value] of [['story', project.id], ['episode', episode?.id], ['chat', chat?.id]] as const) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.replaceState(null, '', url);
    if (route.projectId === project.id && route.episodeId === episode?.id && route.chatId === chat?.id) return;
    setRoute(current => ({ ...current, projectId: project.id, episodeId: episode?.id, chatId: chat?.id }));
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

  function navigationTarget(next: StudioSection, destination: Partial<StudioLocation> = {}): StudioLocation {
    const scope = destination.projectId && destination.projectId !== project.id ? { projectId: destination.projectId }
      : { projectId: project.id, episodeId: episode?.id, chatId: chat?.id };
    const target: StudioLocation = { ...scope, view: 'conversation', ...destination };
    if (next !== 'resources') delete target.resourceTab;
    return target;
  }

  function navigate(next: StudioSection, destination: Partial<StudioLocation> = {}) {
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

  function showSection(next: StudioSection) {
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
    setEditingEpisode(undefined);
    setSceneResult(undefined);
    setCheckLineTarget(undefined);
    setSelectedLine(1);
    setPanel('scenes');
    if (editorRef.current) editorRef.current.scrollTop = 0;
  }

  async function chooseProject(id: string, next: StudioSection = 'create', requestedChat?: string) {
    if (id === project.id) {
      if (requestedChat) chooseChat(requestedChat);
      else if (next !== section || next === 'create' && view !== 'conversation') navigate(next, { resourceTab: next === 'resources' ? undefined : route.resourceTab });
      else if (next === 'resources' && route.resourceTab === 'projects') navigate(next, { resourceTab: undefined });
      return;
    }
    if (await projects.open(id)) {
      resetEpisodeControls();
      closeStage();
      navigate(next, { projectId: id, chatId: requestedChat, resourceTab: next === 'resources' ? undefined : route.resourceTab });
    }
  }

  async function createProject(title: string, description: string, stageId: ProductionStageId) {
    const created = await projects.create(title, description, stageId);
    resetEpisodeControls();
    closeStage();
    navigate('create', { projectId: created.id });
  }

  function chooseEpisode(id: string, next: StudioSection = 'create', chatId?: string) {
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
    if (!episode || !chat) return;
    setComposeSuggestion({ chatId: chat.id, text: episode.selectedManuscriptId ? '请根据群主选定的本集定稿，生成本集可回放的 JSONL 剧本，并提交供我审阅。请让脚本成员试跑场次，修正发现的问题。' : '请根据本集群聊中已确认的内容直接编排 JSONL 剧本，试跑通过后提交供我审阅。' });
    navigate('create');
  }

  function changeScript(script: string) {
    if (episode) projects.editScript(project.id, episode.id, script);
  }

  async function pinChat(chat: StudioChatSummary) {
    try { await projects.commitChat(chat.projectId, chat.id, stored => ({ ...stored, pinned: !stored.pinned })); }
    catch (failure) { notify(failure instanceof Error ? failure.message : '无法保存置顶状态', 'error'); }
  }

  async function createConversation() {
    if (!episode || loadingProject || creatingChat) return;
    const projectId = project.id;
    setCreatingChat(true);
    try {
      const created = await projects.newChat(projectId, episode.id);
      if (readLocation().episodeId === episode.id) chooseEpisode(created.episodeId, 'create', created.id);
    } catch (failure) { notify(failure instanceof Error ? failure.message : '无法新建对话', 'error'); }
    finally { setCreatingChat(false); }
  }

  function changeView(next: View) {
    if (next === view) return;
    const compact = matchMedia(COMPACT_WORKSPACE).matches;
    if (next === 'stage') setStageOpen(true);
    if (next === 'conversation' || (next === 'script' && (compact || previewingProposal) && stageOpen)) closeStage();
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
    requestAnimationFrame(() => {
      if (editorRef.current) focusScriptLine(editorRef.current, line);
    });
  }

  function openCheckLine(check: StageCheckSnapshot, line: number) {
    if (line < 1) return;
    const arrayScript = check.script.trimStart().startsWith('[');
    if (previewingProposal || arrayScript || check.script !== scriptDoc.script) {
      let source = check.script;
      if (arrayScript) {
        try {
          const steps: unknown = JSON.parse(source);
          if (Array.isArray(steps)) source = steps.map(step => JSON.stringify(step)).join('\n');
        } catch { /* Keep the original text for JSON syntax errors. */ }
      }
      if (line <= source.split('\n').length) setCheckLineTarget({ script: source, line, scene: check.scene });
      return;
    }
    if (line <= scriptDoc.script.split('\n').length) selectLine(line);
  }

  const cuts = useMemo(() => (chat?.messages ?? []).flatMap(item => item.proposal?.roughCut ? [item.proposal] : []), [chat?.messages]);
  // Identical scripts can belong to different deliveries. Keep the selected version when moving between players.
  const cutIndex = previewingProposal ? (previewingProposal.cutVersion ?? 0) - 1 : cuts.findIndex(cut =>
    cut.status === 'applied' && cut.baseRevision + 1 === scriptDoc.revision && cut.script === scriptDoc.script);
  const cue = useMemo(() => shotCue(project.stageId, monitor.script, progress.line), [project.stageId, monitor.script, progress.line]);
  function requestChange() {
    if (!chat || !cue) return;
    const version = cutIndex < 0 ? `本集剧本第 ${scriptDoc.revision} 版` : `粗剪 V${cutIndex + 1}`;
    pinShot(chat.id, shotReference(version, cue, progress, cutArtwork(project.stageId, monitor.script, projects.assets)));
    changeView('conversation');
  }

  function openMonitorLine(line: number) {
    if (previewingProposal) openCheckLine(previewingProposal, line);
    else selectLine(line);
  }

  function play(throughLine?: number, proposal?: ProposalPreview, compareMs?: number) {
    if ((!valid && proposal === undefined) || (previewBusy && compareMs === undefined) || loadingProject) return;
    if (fixedFraming && !proposal?.throughLine && proposal?.script === scriptDoc.script &&
      (!proposal.cutVersion || cuts[proposal.cutVersion - 1]?.status === 'applied' &&
        cuts[proposal.cutVersion - 1]?.baseRevision + 1 === scriptDoc.revision)) proposal = undefined;
    const source = proposal?.script ?? scriptDoc.script;
    const nextUrls = new Map<string, string>();
    try {
      for (const asset of assetsForScript(project.stageId, source, projects.assets)) nextUrls.set(asset.id, URL.createObjectURL(asset.file));
      const script = productionStage.resolveProjectAssets(source, id => nextUrls.get(id));
      if (view !== 'script' || matchMedia(COMPACT_WORKSPACE).matches) changeView('stage');
      resetStage({ script, options: { baseUrl: project.baseUrl, throughLine: throughLine ?? proposal?.throughLine, startMs: compareMs, startPaused: compareMs !== undefined } });
      previewUrls.current = [...nextUrls.values()];
      if (proposal) {
        setSceneResult(undefined);
        setPreviewingProposal(proposal);
      }
      setStageOpen(true);
    } catch (failure) {
      for (const url of nextUrls.values()) URL.revokeObjectURL(url);
      notify(failure instanceof Error ? failure.message : '无法准备舞台素材', 'error');
    }
  }

  async function checkScene(scene: { label: string; throughLine: number }) {
    if (!monitorValid || previewBusy || sceneCheck.current) return;
    const controller = new AbortController();
    sceneCheck.current = controller;
    setCheckingScene(scene.throughLine);
    setSceneResult(undefined);
    try {
      const checkId = crypto.randomUUID();
      const report = await checkStagePlayback({
        stageBinding: stageBinding(project.stageId), checkId, script: monitor.script, throughLine: scene.throughLine, scene: scene.label,
      }, {
        baseUrl: project.baseUrl, library: new Map(projects.assets.map(asset => [asset.id, asset])), ...monitorFraming,
        onSurface(surface) {
          setScenePreview(surface ? { id: checkId, scene: scene.label, realtime: false, surface, stop() {
            controller.abort();
            notify('已停止本次试跑');
          } } : undefined);
        },
      }, controller.signal);
      if (!controller.signal.aborted) {
        setSceneResult({ script: monitor.script, scene: scene.label, report, framing: monitorFraming });
        notify(report.status === 'passed' ? `试跑通过 · ${scene.label}` : `试跑需要检查 · ${scene.label}`,
          report.status === 'passed' ? 'done' : 'error');
      }
    } catch (error) {
      if (!controller.signal.aborted) notify(error instanceof Error ? error.message : '无法试跑场次', 'error');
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
        notify(result.line ? `第 ${result.line} 行 · ${result.message}` : result.message, 'error');
        setPanel('logs');
      }
    }).catch((failure) => {
      if (version === stageVersionRef.current) notify(failure instanceof Error ? failure.message : '舞台回放失败', 'error');
    }).finally(() => {
      if (version === stageVersionRef.current) setStartingPreview(false);
    });
  }

  function stopPreview() {
    if (stageRef.current) stageRef.current.stop();
    else resetStage();
  }

  async function exportEpisode(format: 'mp4' | 'wav') {
    if (demoWorkspace) return;
    if (!episode || localExportRef.current || video.busy || mix.busy) return;
    try {
      const payload = { ...videoSettings, stageBinding: stageBinding(scriptDoc.stageId), script: scriptDoc.script, baseUrl: project.baseUrl, title: exportTitle,
        episode: { projectId: project.id, episodeId: episode.id, revision: episode.revision },
      };
      const assets = assetsForScript(project.stageId, scriptDoc.script, projects.assets);
      if (format === 'wav') return await mix.start(payload, assets);
      if (exportMethod === 'server') return await video.start(payload, assets);
      const controller = new AbortController();
      localExportRef.current = controller;
      setLocalExport({ controller, frames: 0 });
      try {
        const handle = await chooseBrowserMp4(exportTitle);
        controller.signal.throwIfAborted();
        const result = await renderBrowserMp4(payload, assets, handle, controller.signal, frames => setLocalExport({ controller, frames }));
        notify(`MP4 已保存到本机 · ${result.seconds.toFixed(1)} 秒`);
      } catch (failure) {
        if (!(failure instanceof DOMException && failure.name === 'AbortError')) throw failure;
      } finally {
        localExportRef.current = undefined;
        setLocalExport(undefined);
      }
    } catch (failure) { notify(failure instanceof Error ? failure.message : '无法准备导出素材', 'error'); }
  }

  async function decideChatExport(messageId: string, record: ProjectVideoExport, approved: boolean) {
    if (!chat || !episode || exportSubmissions.current.has(record.requestId)) return;
    const tool = record.options.format === 'wav' ? 'export_wav' : 'export_mp4';
    if (approved && (!exportAvailability?.available || capabilities.settings?.disabled.includes(tool) ||
        !selectedRoleTools('director', models.roles.director?.toolIds).includes(tool))) {
      throw new Error('导出服务不可用，或导演未获授权。请检查工具和角色设置。');
    }
    const save = (result: ProjectVideoExport) => projects.commitChat(project.id, chat.id, stored => ({
      ...stored, messages: stored.messages.map(message => {
        if (message.id !== messageId || message.videoExport?.requestId !== record.requestId) return message;
        if (message.videoExport.status === 'declined' || message.videoExport.status === 'released' ||
            message.videoExport.status === 'submitted') return message;
        return updateChatVideoExport(message, record.requestId, result);
      }),
    }));
    exportSubmissions.current.add(record.requestId);
    try {
      if (!approved) { await save({ ...record, status: 'declined' }); return; }
      const submitting: ProjectVideoExport = { ...record, status: 'submitting', error: undefined };
      const saved = await save(submitting);
      if (!saved.messages.some(message => message.id === messageId && message.videoExport?.requestId === record.requestId &&
          message.videoExport?.status === 'submitting')) return;
      await startChatVideoExport(project, episode, submitting, save);
    } finally { exportSubmissions.current.delete(record.requestId); }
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
      notify(`已将 ${file.name} 导入本集`);
    } catch {
      if (request === importId.current) notify('无法读取选择的剧本文件', 'error');
    }
  }

  function downloadScript(asJson = false, draft?: string) {
    const content = draft ?? (asJson ? JSON.stringify(parsed.steps.map(({ step }) => step), null, 2) : scriptDoc.script);
    const url = URL.createObjectURL(new Blob([content], { type: asJson ? 'application/json;charset=utf-8' : 'application/x-ndjson;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = draft ? `剪辑草稿-${scriptDoc.scriptFile}` : asJson ? scriptDoc.scriptFile.replace(/\.[^.]+$/, '') + '.json' : scriptDoc.scriptFile;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const lineEditable = !scriptDoc.script.trimStart().startsWith('[');
  const fields = selected && productionStage.editorFields(selected.step);
  const selectableTarget = lineEditable && fields?.selectableTarget;
  const target = fields?.target ?? '';
  const durationKey = fields?.durationKey;
  const editableZoom = fields?.editableZoom;
  const stepFields = selected?.step as Record<string, unknown> | undefined;
  const duration = durationKey && stepFields ? stepFields[durationKey] as number | undefined : undefined;
  const zoom = stepFields?.zoom as number | undefined;
  const exportTitle = `${project.title.split('（')[0]} · ${episodeLabel(scriptDoc)}`;
  const exportBusy = video.busy || mix.busy || Boolean(localExport);
  const episodeJob = video.job?.episode?.projectId === project.id && video.job.episode.episodeId === episode?.id &&
    video.job.episode.revision === episode?.revision ? video.job : undefined;
  const [dubbingEpisode, setDubbingEpisode] = useState<string>();
  const [editingEpisode, setEditingEpisode] = useState<StudioEpisode>();
  const openTimeline = timelines[project.stageId];
  const review = useMemo(() => {
    if (!episode) return;
    if (section === 'tools' && dubbingEpisode === episode.id) return reviewDubbing({ lines: [], usage: [] }, episode, project.voiceProfiles, projects.assets);
    if (section === 'create' && 'dubbing' in productionStage && !previewingProposal) {
      return reviewDubbing(productionStage.dubbing.read(episode.script), episode, project.voiceProfiles, projects.assets);
    }
  }, [productionStage, episode, previewingProposal, section, project.voiceProfiles, projects.assets, dubbingEpisode]);
  const audio = useMemo(() => 'audioSummary' in productionStage && view === 'stage' && !previewingProposal
    ? productionStage.audioSummary(scriptDoc.script) : undefined, [productionStage, scriptDoc.script, view, previewingProposal]);
  const mixJob = mix.job?.episode?.projectId === project.id && mix.job.episode.episodeId === episode?.id &&
    mix.job.episode.revision === episode?.revision ? mix.job : undefined;
  const exportFeedback = video.busy || localExport ? 'pending'
    : exportMethod === 'browser' ? 'idle'
    : video.error || episodeJob?.status === 'failed' ? 'error'
      : episodeJob?.status === 'completed' ? 'success' : 'idle';
  const sharedBlocker = demoWorkspace ? '进入正式导演台后可发布和导出成片' : loadingProject ? '正在读取本集剧本' :
    parsed.errors.length ? '修正 JSONL 错误后才能导出' :
    !parsed.steps.length ? '本集需要先有可播放的 JSONL' :
    review?.blocker ? review.blocker :
    exportBusy ? '已有导出任务在运行' : undefined;
  const serverBlocker = !exportAvailability ? '正在检查导出服务' :
    !exportAvailability.available ? exportAvailability.message || '当前部署未提供导出服务' :
    video.releasing || mix.releasing ? '正在清理服务器文件' : undefined;
  const exportBlocker = sharedBlocker ?? (exportMethod === 'server' ? serverBlocker :
    canExportLocally ? undefined : '当前浏览器不支持本机逐帧导出，请使用支持此功能的 Chrome 或 Edge');
  const projectPicker = (next: StudioSection, side: 'top' | 'bottom' = 'bottom') => <ProjectPicker side={side} project={project} projects={projectOptions} loading={loadingProject} onSelect={id => void chooseProject(id, next)} />;

  const activityTasks: IslandTask[] = [...pendingTasks];
  if (localExport) activityTasks.push({ id: 'browser-export', status: 'running', label: '正在本机逐帧导出',
    detail: localExport.frames ? `已编码 ${localExport.frames} 帧` : '正在准备舞台和音轨',
    secondaryAction: { label: '取消', onClick: () => localExport.controller.abort() },
  });
  const currentChatId = section === 'create' && view === 'conversation' ? chat?.id : undefined;
  const currentChatRunning = currentChatId !== undefined && runs.activeChats.has(currentChatId);
  if (expiring) {
    const working = projects.saving || projects.saveError || runs.activeChats.size > 0 || exportBusy;
    const until = new Date(studioIdentity()!.expiresAt).toLocaleTimeString('zh-CN', { hour12: false });
    activityTasks.push({ id: 'tulai-identity', status: 'waiting', persistent: true, dismissible: false,
      label: renewing ? '正在连接图来账号' : '图来登录即将到期',
      detail: until + ' 到期' + (working ? ' · 请先完成当前操作' : ' · 已保存的项目会保留'),
      action: working || renewing ? undefined : { label: '继续登录', onClick: () => void renewSession() } });
  }
  if (projects.saving && !pendingTasks.length && !currentChatRunning) activityTasks.push({ id: 'saving', status: 'running', label: '正在保存工作区' });
  if (projects.saveError) activityTasks.push({ id: `save-error:${project.id}`, status: 'error', label: '有改动未能保存', persistent: true });
  if (section === 'create' && view !== 'conversation' && parsed.errors.length) {
    activityTasks.push({ id: `script-error:${scriptDoc.id}:${scriptDoc.revision}`, status: 'error', label: `${parsed.errors.length} 处剧本错误`, persistent: true,
      action: { label: '定位', onClick: () => { changeView('script'); selectLine(parsed.errors[0].line); } } });
  }
  if (checkingScene !== undefined) activityTasks.push({ id: 'stage-check', status: 'running', label: '正在试跑场次' });
  if (previewBusy && !focusMode) activityTasks.push({ id: 'stage-playback', status: progress.status === 'paused' ? 'paused' : 'running', dismissible: false,
    label: startingPreview && progress.status === 'idle' ? '正在准备舞台' : progress.status === 'paused' ? '舞台已暂停' : '正在回放舞台',
    progress: progress.totalSteps > 0 ? Math.max(0, progress.stepIndex + 1) / progress.totalSteps : undefined,
    secondaryAction: { label: '停止', onClick: stopPreview } });
  for (const [id, run] of runs.records) {
    if (currentChatId === id) continue;
    const { compacting, error, startedAt, liveMessages } = run.progress;
    const conversation = projects.chatSummaries.find(item => item.id === id);
    const name = conversation?.title;
    const openConversation = conversation && { label: '打开对话', onClick: () => void chooseProject(conversation.projectId, 'create', id) };
    const runId = `conversation:${id}:${startedAt ?? ''}`;
    if (run.active) {
      const waiting = charges.find(item => item.chatId === id);
      if (waiting) {
        activityTasks.push({ id: runId, status: 'waiting', dismissible: false, label: '媒体生成待确认', detail: name,
          action: { label: '查看', onClick: () => void chooseProject(waiting.projectId, 'create', id) } });
        continue;
      }
      const tools = [...(liveMessages?.values() ?? [])].flatMap(message => message.tools ?? []).filter(tool => tool.state === 'running');
      const generating = tools.find(tool => tool.name === 'generate_media' || tool.name === 'generate_speech')?.media?.kind;
      activityTasks.push({ id: runId, status: 'running',
        label: compacting ? '正在整理上下文' : tools.some(tool => tool.name === 'test_scene') ? '正在后台静音试跑'
          : tools.some(tool => tool.name === 'generate_image') ? '正在生成图片'
          : generating === 'video' ? '正在生成视频' : generating === 'music' ? '正在生成音乐'
          : generating === 'audio' ? '正在生成音频' : '创作群聊进行中',
        detail: name, progress: compacting?.total ? compacting.completed / compacting.total : undefined,
        action: openConversation,
        secondaryAction: { label: '停止', onClick: () => { if (!conversation) { runs.stop(id); return; } void messageQueues.stop(conversation).catch(failure => notify(failure instanceof Error ? failure.message : '无法停止群聊', 'error')); } },
      });
    } else if (error) activityTasks.push({ id: `${runId}:${error}`, status: 'error', label: error, detail: name, action: openConversation });
  }

  const pageTitle = section === 'settings' ? MODELS_PAGE_TITLE
    : section === 'create' && view !== 'conversation' ? (view === 'script' ? '剧本' : '舞台') : undefined;
  const trialPreview = scenePreview ?? (view === 'conversation' ? runs.current?.stageCheck : undefined);
  return (
    <main className="studio" data-focus-stage={section === 'create' && view === 'stage' && focusMode || undefined}>
      {section === 'create' && trialPreview && <StageCheckPreview key={trialPreview.id} check={trialPreview} />}
      <StudioNavigation section={section} pageTitle={pageTitle}
        projectId={project.id} chatId={chat?.id} projects={projectOptions} chats={projects.chatSummaries} episodes={projects.episodes}
        activeChats={runs.activeChats} activityAnchor={setMobileActivityAnchor}
        loading={loadingProject} canCreateChat={!loadingProject && Boolean(episode) && !creatingChat} signingOut={signingOut}
        href={item => sectionUrl(item, navigationTarget(item))} onNavigate={navigate}
        onOpenProject={(id, threadId) => void chooseProject(id, 'create', threadId)} onPin={item => void pinChat(item)}
        onDeleteChat={item => setDeletingChat(item)}
        onNewChat={() => void createConversation()} onNewProject={() => setNewProjectOpen(true)} onSignOut={!demoWorkspace && studioAuthenticationRequired ? () => void signOut() : undefined} />

      {editingEpisode && editingEpisode.id === episode?.id && openTimeline && <Suspense fallback={null}>
        <TimelineEditor key={editingEpisode.id} episode={editingEpisode} assets={projects.assets} open={openTimeline} title={exportTitle}
          framing={framing} baseUrl={project.baseUrl} onClose={() => setEditingEpisode(undefined)} onDownload={draft => downloadScript(false, draft)}
          onSave={async (base, script) => {
            const saved = await projects.saveTimeline(base, script);
            setEditingEpisode(undefined); resetStage(); setSceneResult(undefined);
            notify(`剪辑已保存到本集 · 第 ${saved.revision} 版`);
          }} />
      </Suspense>}
      {episode && review && dubbingEpisode === episode.id && <Suspense fallback={null}>
        <DubbingDesk key={episode.id} chatId={chat?.episodeId === episode.id ? chat.id : undefined} quick={section === 'tools'} review={review} episode={episode} projects={projects} capabilities={capabilities}
          selectedLine={selectedLine} onClose={() => setDubbingEpisode(undefined)} />
      </Suspense>}
      <div className="studio-main">
        {section === 'create' && view !== 'conversation' && <header className="studio-workbench-header">
          <div className="studio-workbench-left">
            <Button variant="outline" size="sm" className="studio-workbench-back" title="返回创作群聊" onClick={() => changeView('conversation')}><RiArrowLeftLine size={15} /><span>对话</span></Button>
            <div className="studio-workbench-title" title={exportTitle}>
              <h1>{exportTitle}</h1>
              <small>{monitor.errors.length ? `${monitor.errors.length} 个脚本错误` : `${monitor.steps.length} 步 · ${monitor.scenes.length} 场`}</small>
            </div>
          </div>
          <div className="studio-workbench-right">
            {openTimeline && episode && !previewingProposal && <Button variant="ghost" size="sm" className="tl-open" aria-label="剪辑轨道"
              title={valid ? '剪辑轨道' : '请先准备可播放的本集剧本'} disabled={!valid || exportBusy || projects.saving}
              onClick={() => { if (previewBusy) stopPreview(); setEditingEpisode(episode); }}><Scissors size={15} /><span>剪辑</span></Button>}
            {review && episode && <Button variant="ghost" size="sm" className="dub-open" aria-label="配音工作台" title="配音工作台" disabled={loadingProject || exportBusy}
              onClick={() => { if (previewBusy) stopPreview(); setDubbingEpisode(episode.id); }}><AudioLines size={15} /><span>配音</span></Button>}
            {view === 'script' && <Button variant="outline" size="sm" className="studio-split-toggle" aria-pressed={stageOpen}
              disabled={loadingProject || !scriptDoc.id} title={stageOpen ? '收起分屏预览' : '打开分屏舞台预览'}
              onClick={() => stageOpen ? closeStage() : setStageOpen(true)}>
              <PanelRight size={15} /><span>分屏预览</span>
            </Button>}
            {view === 'stage' && <Button variant="ghost" className="creation-focus" size="sm" aria-pressed={focusMode}
              aria-label={focusMode ? '退出专注审片' : '专注审片'} title={focusMode ? '退出专注审片 (Esc)' : '专注审片'} onClick={() => setFocusMode(!focusMode)}>
              {focusMode ? <Minimize /> : <Maximize />}<span>{focusMode ? '退出专注' : '专注审片'}</span>
            </Button>}
            <div className="studio-workbench-segment" role="group" aria-label="切换工作区视图">
              <Button variant="ghost" size="sm" aria-pressed={view === 'script'} disabled={loadingProject || !scriptDoc.id}
                onClick={() => changeView('script')}><RiCodeBoxLine size={15} /><span>剧本</span></Button>
              <Button variant="ghost" size="sm" aria-pressed={view === 'stage'} disabled={loadingProject || !scriptDoc.id}
                onClick={() => changeView('stage')}><MonitorPlay size={15} /><span>舞台</span></Button>
            </div>
          </div>
        </header>}

        {section === 'projects' && <ProjectLibrary key={project.id} project={project} library={projects.library} builtIns={projects.builtIns}
          episode={episode} episodes={projects.episodes} assets={projects.assets} chats={projects.chatSummaries}
          manuscriptCount={manuscripts.length} loading={loadingProject}
          onOpen={(id, threadId) => void chooseProject(id, 'create', threadId)} onCreate={() => setNewProjectOpen(true)}
          onOpenChat={() => navigate('create')} onOpenEpisodes={() => navigate('episodes')} onOpenResources={() => navigate('resources')}
          onUpdate={projects.updateProjectDetails} onCover={projects.updateProjectCover}
          onDelete={id => deleteWorkspace({ projectId: id })} />}
        {section === 'episodes' && <EpisodeLibrary key={project.id} project={project} episode={episode} episodes={projects.episodes}
          assets={projects.assets} parsed={parsed} manuscripts={manuscripts} projectPicker={projectPicker('episodes')} loading={loadingProject} onSelect={id => chooseEpisode(id, 'episodes')}
          onOpenChat={() => navigate('create')} onWriteScript={writeEpisodeScript} onOpenStage={() => navigate('create', { view: 'stage' })}
          onOpenScript={line => {
            if (line) setSelectedLine(line);
            navigate('create', { view: 'script' });
            if (line) requestAnimationFrame(() => { if (editorRef.current) focusScriptLine(editorRef.current, line); });
          }}
          onPublish={canPublish ? setPublication : undefined}
          onDelete={id => deleteWorkspace({ projectId: project.id, episodeId: id })}
          onCreate={createNewEpisode} onUpdate={(id, title, summary) => projects.updateEpisodeDetails(project.id, id, title, summary)}
          onChooseManuscript={(id, resourceId) => projects.selectManuscript(project.id, id, resourceId)} onNotice={notify} />}
        {section === 'resources' && <ResourceLibrary key={project.id} project={project} episodes={projects.episodes} resources={projects.resources}
          generationScope={tulaiWorkspace && episode && chat && chat.episodeId === episode.id
            ? { projectId: project.id, episodeId: episode.id, chatId: chat.id } : undefined}
          onMediaSaved={projects.receiveGeneration}
          assets={projects.assets} projectPicker={projectPicker('resources')} projectOptions={projectOptions} onOpenProject={id => void chooseProject(id, 'resources')} loading={loadingProject} folder={route.resourceTab} initialManuscriptId={route.initialManuscriptId}
          imageLink={imageLink} onImageLinkHandled={() => setImageLink(undefined)} onFolderChange={resourceTab => navigate('resources', { resourceTab })}
          onOpenEpisode={(episodeId, targetView = 'script') => {
            if (episodeId !== episode?.id) resetEpisodeControls();
            const threadId = episodeId === episode?.id ? chat?.id : projects.chats.find(item => item.episodeId === episodeId)?.id;
            navigate('create', { episodeId, chatId: threadId, view: targetView });
          }}
          onUpload={uploadProjectFiles} onSaveResearch={source => projects.saveResearch(project.id, source)}
          onDeleteResource={deleteResource} onDeleteAsset={deleteAsset} onNotice={notify} />}
        {section === 'publications' && !demoWorkspace && !tulaiWorkspace && <PublicationsPage onOpenEpisodes={() => navigate('episodes')} onNotice={notify} />}
        {section === 'settings' && <ModelsPage models={models} capabilities={capabilities} />}
        {section === 'skills' && <Suspense fallback={<p className="studio-empty">正在打开技能库…</p>}><SkillsPage capabilities={capabilities} roles={models.roles} /></Suspense>}
        {section === 'tools' && <Suspense fallback={<p className="studio-empty">正在打开工具配置…</p>}><ToolsPage capabilities={capabilities} roles={models.roles} onSpeech={episode && !loadingProject ? () => setDubbingEpisode(episode.id) : undefined} /></Suspense>}
        {workspaceOpened && <div className="studio-workspace" data-view={view} data-stage-open={stageOpen} hidden={section !== 'create'}>
          <div className="studio-authoring" hidden={view !== 'conversation'}>
            {chat && episode && !loadingProject && <Suspense fallback={<p className="studio-empty">正在打开创作群聊…</p>}><DirectorConversation key={chat.id}
              dubbingCard={view === 'conversation' && review && (review.rows.length > 0 || chat.messages.some(item =>
                item.role === 'user' && /配音|音色|试音|声音档案|fish\s*audio/i.test(item.text))) && <Suspense fallback={null}>
                <ChatDubbing key={episode.id} chatId={chat.id} review={review} episode={episode} projects={projects} capabilities={capabilities}
                  disabled={exportBusy || runs.activeChats.has(chat.id)} />
              </Suspense>}
              runs={runs} messageQueues={messageQueues} onWorkspace={onWorkspace} workspaceEpisodes={projects.episodes} onDeleteWorkspace={deleteWorkspace} project={project} episode={episode} chat={chat} assets={projects.assets} resources={projects.resources}
              charges={charges.filter(item => item.projectId === project.id && item.chatId === chat.id)}
              recentChats={recentChats} episodeChats={projects.chats}
              visible={section === 'create' && view === 'conversation' && !stageOpen && !trialPreview && !editingEpisode && !dubbingEpisode}
              shot={shots.get(chat.id)} onPinShot={shot => pinShot(chat.id, shot)}
              workTarget={workTarget?.chatId === chat.id ? workTarget.messageId : undefined}
              onWorkTargetUsed={() => setWorkTarget(undefined)}
              onLocateWork={target => { setWorkTarget(target); chooseChat(target.chatId); }}
              onSelectChat={chooseChat}
              onOpenCreatedEpisode={(episodeId, chatId) => chooseEpisode(episodeId, 'create', chatId)}
              onOpenPublication={setPublication}
              onSaveExample={demoWorkspace ? projects.saveTimeline : undefined}
              onBibleDecision={(messageId, proposalId, approved) => projects.decideBible(project.id, chat.id, messageId, proposalId, approved)}
              onOpenResources={(tab = 'manuscripts', initialManuscriptId) => navigate('resources', { resourceTab: tab, initialManuscriptId })}
              manuscriptEpisodes={new Map(projects.chats.flatMap(thread => {
                const number = projects.episodes.find(item => item.id === thread.episodeId)?.number;
                return number === undefined ? [] : [[thread.id, number] as const];
              }))}
              suggestion={composeSuggestion?.chatId === chat.id ? composeSuggestion : undefined}
              onSuggestionUsed={() => setComposeSuggestion(undefined)}
              framing={framing} videoExport={exportAvailability?.available && supportsExport(project.stageId, 'server') ? videoSettings : undefined}
              onNotice={notify}
              isExportSubmitting={id => exportSubmissions.current.has(id)} onExportDecision={decideChatExport}
              models={models.profiles} roles={models.roles} toolSettings={capabilities.settings}
              skills={capabilities.skills} disabledSkills={capabilities.disabledSkills} onMediaSaved={projects.receiveGeneration} onGeneratedImage={image => projects.addGeneratedImage(project.id, image)}
              onDirectorModelChange={id => models.configureRole('director', { profileId: id })}
              onAssets={() => navigate('resources', { resourceTab: 'media' })}
              onImportImage={url => { setImageLink(url); navigate('resources', { resourceTab: 'media' }); }}
              onSaveManuscript={(messageId, saveId, draft) => projects.saveManuscript(project.id, chat.id, messageId, saveId, draft)}
              onSaveResearch={source => projects.saveResearch(project.id, source)}
              authoring={<div className="studio-composer-tools" role="group" aria-label="本集工作区">
                <Button variant="ghost" size="sm" aria-label="剧本" title="剧本" disabled={loadingProject} onClick={() => changeView('script')}><FileText size={16} aria-hidden="true" /><span>剧本</span></Button>
                <Button variant="ghost" size="sm" aria-label="舞台" title="舞台" disabled={loadingProject} onClick={() => changeView('stage')}><MonitorPlay size={16} aria-hidden="true" /><span>舞台</span></Button>
              </div>}
              onChatList={button => { chatListOpener.current = button; setChatListOpen(true); }}
              draft={drafts.current.get(chat.id) ?? draftForChat(chat.id)}
              onDraftChange={draft => { drafts.current.set(chat.id, draft); rememberDraft(chat.id, draft.text); }}
              onRename={title => projects.commitChat(project.id, chat.id, stored => ({ ...stored, title }))}
              onDeleteChat={() => setDeletingChat(chat)}
              projectPicker={side => <div className="studio-composer-scope" role="group" aria-label="当前项目和剧集">
                {projectPicker('create', side)}<ChevronRight size={13} aria-hidden="true" />
                <EpisodePicker side={side} projectTitle={project.title} episode={episode} episodes={projects.episodes} loading={loadingProject} onSelect={chooseEpisode} /></div>}
              onSettings={() => navigate('settings')} onAddFiles={uploadProjectFiles}
              onConfigureCapacity={profileId => {
                if (!demoWorkspace && !tulaiWorkspace && models.available && models.profiles.some(profile => profile.id === profileId)) setCapacityModelId(profileId);
                else navigate('settings');
              }}
              onCommit={change => projects.commitChat(project.id, chat.id, change)} onDecision={(id, status, proposal) => projects.decide(project.id, chat.id, id, status, proposal)}
              onSaveDesign={(id, change) => projects.saveDesign(project.id, chat.id, id, change)}
              onManuscriptDecision={(id, action, card, terms) => projects.decideManuscript(project.id, chat.id, id, action, card, terms)}
              onPreview={(script, options) => play(undefined, { script, framing: options.framing ?? framing,
                throughLine: options.throughLine, cutVersion: options.cutVersion }, options.positionMs)} onViewScript={() => changeView('script')} onOpenCheckLine={openCheckLine} previewBusy={previewBusy} /></Suspense>}
          </div>

          {stageOpen && <section id="studio-viewer" className="studio-viewer" aria-label="预览与回放" ref={viewerRef} tabIndex={-1}>
            <div className="studio-preview-panel">
              <div className="studio-panel-head studio-preview-head">
                <div className="studio-panel-title-group">
                  <h2><MonitorPlay size={16} /><span>{previewingProposal?.throughLine ? '片段试听' : previewingProposal ? cutIndex >= 0 ? `粗剪 V${cutIndex + 1}` : '提案预览' : scriptDoc.revision ? `本集剧本 · v${scriptDoc.revision}` : '本集剧本'}</span></h2>
                  <span className="studio-profile-state" data-connected={progress.status === 'playing'}>
                    {progress.status === 'playing' ? '回放中' : progress.status === 'paused' ? '已暂停' : picking ? '点选锚点' : '就绪'}
                  </span>
                </div>
                {fixedFraming ? <span className="studio-profile-state">{productionStage.name} · {fixedFraming.preset}</span> : <div className="studio-framing-controls">
                  <Select value={monitorFraming.preset} disabled={previewBusy || !!previewingProposal} onValueChange={ratio => { if (isFramePreset(ratio)) changeFraming({ preset: ratio }); }}>
                    <SelectTrigger className="studio-render-select" aria-label="画幅" title="画幅"><SelectValue /></SelectTrigger>
                    <SelectContent align="end" position="popper">
                      {FRAME_RATIOS.map(ratio => <SelectItem key={ratio} value={ratio}>{ratio}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={monitorFraming.stageScale ?? 'normal'} disabled={previewBusy || !!previewingProposal} onValueChange={scale => { if (isStageScale(scale)) changeFraming({ stageScale: scale }); }}>
                    <SelectTrigger className="studio-render-select" aria-label="舞台内容大小"><SelectValue /></SelectTrigger>
                    <SelectContent align="end" position="popper">
                      {Object.entries(STAGE_SCALE_LABELS).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>}
                {view === 'script' && <Button variant="ghost" size="icon-sm" className="studio-monitor-close" aria-label="收起舞台" title="收起舞台" onClick={closeStage}><RiCloseLine size={15} /></Button>}
              </div>
              <StageMonitor key={`${project.id}:${project.stageId}:${stageVersion}`} stageId={project.stageId} framing={monitorFraming} picking={picking} onReady={onStageReady} onPick={(anchor) => { if (selectableTarget) changeStepField('target', anchor); if (view === 'stage' && matchMedia(COMPACT_WORKSPACE).matches) changeView('script'); else setPicking(false); }} />
              <div className="studio-transport">
                <Button size="sm" className="studio-button studio-primary" disabled={progress.status === 'idle' && (!monitorValid || startingPreview)} onClick={() => {
                  if (progress.status === 'playing') stageRef.current?.pause();
                  else if (progress.status === 'paused') stageRef.current?.resume();
                  else play(undefined, previewingProposal);
                }}>
                  {progress.status === 'playing' ? <><RiPauseFill size={17} /> 暂停</> : <><RiPlayFill size={17} /> {progress.status === 'paused' ? '继续' : '播放'}</>}
                </Button>
                <Button variant="outline" size="icon-sm" className="studio-icon-button" title="停止回放" aria-label="停止回放" disabled={!previewBusy} onClick={stopPreview}><RiStopFill size={16} /></Button>
                {progress.durationMs ? <>
                  <Slider.Root className="studio-cut-slider" value={progress.elapsedMs ?? 0} step={10} largeStep={1000} max={progress.durationMs}
                    onValueChange={value => {
                      const stage = stageRef.current;
                      if (stage?.getStatus() === 'playing') {
                        resumeAfterSeek.current = true;
                        stage.pause();
                      }
                      stage?.seek?.(value);
                    }} onValueCommitted={value => {
                      if (resumeAfterSeek.current && value < progress.durationMs!) stageRef.current?.resume();
                      resumeAfterSeek.current = false;
                    }}>
                    <Slider.Control><Slider.Track><Slider.Indicator /><Slider.Thumb aria-label="粗剪时间" getAriaValueText={() => clock(progress.elapsedMs ?? 0)} /></Slider.Track></Slider.Control>
                  </Slider.Root>
                  <span className="studio-step-counter">{clock(progress.elapsedMs ?? 0)} / {clock(progress.durationMs)}</span>
                </> : <><Progress className="studio-progress" aria-label="回放进度" value={progress.totalSteps ? (progress.stepIndex + 1) / progress.totalSteps * 100 : 0} />
                <span className="studio-step-counter">{progress.totalSteps ? `${Math.max(0, progress.stepIndex + 1)} / ${progress.totalSteps}` : `${monitor.steps.length} 步`}</span></>}
              </div>
              {(fixedFraming ? cuts.length > 0 || Boolean(cue) || Boolean(previewingProposal) : Boolean(cue)) && <div className="studio-cut-actions">
                {fixedFraming && cuts.length > 0 && <Select value={cutIndex < 0 ? 'episode' : String(cutIndex)} onValueChange={value => {
                  const cut = cuts[Number(value)];
                  play(undefined, cut ? { script: cut.script, framing: cut.checkFraming ?? framing, cutVersion: Number(value) + 1 } : undefined, progress.elapsedMs ?? 0);
                }}>
                  <SelectTrigger aria-label="同一时间比较版本" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{valid && <SelectItem value="episode">本集剧本</SelectItem>}
                    {cuts.map((cut, i) => <SelectItem key={i} value={String(i)}>粗剪 V{i + 1}{cut.status === 'applied' ? ' · 已应用' : ''}</SelectItem>)}
                  </SelectContent>
                </Select>}
                <span title={cue}>{cue ?? '正在预览'}</span>
                {progress.beatStartMs !== undefined && <Button size="sm" variant="ghost" onClick={() => {
                  stageRef.current?.seek?.(progress.beatStartMs!);
                  stageRef.current?.resume();
                }}>重播本句</Button>}
                <Button size="sm" variant="outline" disabled={!cue || !chat} onClick={requestChange}>让导演改这里</Button>
              </div>}
              {previewingProposal && <div className="studio-render-actions">
                <p className="studio-export-blocker"><Info size={13} aria-hidden="true" />{canPublish ? '预览不会改动本集。发布和导出使用本集已保存的剧本。' : '正在预览粗剪。如需导出此版，请先将它应用到本集剧本。'}</p>
              </div>}
              {view === 'stage' && !previewingProposal && productionStage.exports.length > 0 && <div className="studio-render-actions">
                <Button variant="ghost" size="sm" className="creation-export-toggle" aria-expanded={exportOpen} aria-controls="creation-render-options" onClick={() => setExportOpen(!exportOpen)}>
                  <ChevronDown />{exportOpen ? '导出设置' : `${resolution} · 导出设置`}
                </Button>
                <div className="studio-render-resolution" id="creation-render-options" hidden={!exportOpen}>
                  {!tulaiWorkspace && <Select value={exportMethod} disabled={exportBusy || productionStage.exports.length < 2} onValueChange={value => {
                    if (value === 'browser' || value === 'server') setExportMethod(value);
                  }}>
                    <SelectTrigger className="studio-render-select" aria-label="MP4 导出方式"><SelectValue /></SelectTrigger>
                    <SelectContent align="end" position="popper">
                      {productionStage.exports.map(method => <SelectItem key={method} value={method}>
                        {method === 'browser' ? '本机逐帧渲染' : 'serverRender' in productionStage ? '服务器逐帧渲染' : '服务器录制'}
                      </SelectItem>)}
                    </SelectContent>
                  </Select>}
                  <Select value={resolution} onValueChange={value => {
                    if (isExportResolution(value)) setVideoSettings(settings => ({ ...settings, resolution: value }));
                  }} disabled={exportBusy}>
                    <SelectTrigger className="studio-render-select" aria-label="导出分辨率"><SelectValue /></SelectTrigger>
                    <SelectContent align="start" position="popper">
                      {Object.keys(EXPORT_RESOLUTIONS).map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={quality} disabled={exportBusy} onValueChange={value => {
                    if (isExportQuality(value)) setVideoSettings(settings => ({ ...settings, quality: value }));
                  }}>
                    <SelectTrigger className="studio-render-select" aria-label="导出画质"><SelectValue /></SelectTrigger>
                    <SelectContent align="start" position="popper">
                      {Object.entries(EXPORT_QUALITY_LABELS).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <span className="studio-frame-label" aria-hidden="true">{frame.width} × {frame.height}</span>
                </div>
                <div className="studio-detail-actions">
                  {fixedFraming && valid && <span className="studio-export-edition">{cutIndex >= 0 ? `V${cutIndex + 1}` : `v${scriptDoc.revision}`}{episodeJob?.frames && ` · ${episodeJob.frames.durationMs / 1000}s`}</span>}
                  {canPublish && episode && <Button variant="outline" size="sm" disabled={loadingProject} onClick={() => setPublication(episode.id)}><Globe size={14} /> 发布</Button>}
                  <ParticleButton className="studio-button studio-render-button" size="default" status={exportFeedback}
                    pendingLabel="正在导出" successLabel="导出 MP4" errorLabel="重试导出"
                    disabled={Boolean(exportBlocker)} title={exportBlocker} aria-describedby={exportBlocker ? 'studio-export-blocker' : undefined}
                    onClick={() => void exportEpisode('mp4')}><RiFilmLine size={16} /> 导出 MP4</ParticleButton>
                </div>
                {audio && !tulaiWorkspace && <div className="studio-mix-export">
                  <p id="studio-mix-coverage" title="48 kHz · 16 位立体声">{audio.coverage}{review && review.unverified > 0 && ` · ${review.unverified} 句待核对`}
                    {exportMethod === 'browser' && serverBlocker && ` · ${serverBlocker}`}</p>
                  <div className="studio-mix-controls">
                    {'setTypingSound' in productionStage && <Label className="studio-typing-sound"
                      title={previewBusy ? '请先停止预览' : '打字音效'}>
                      打字音<Switch checked={audio.typingSound} disabled={!episode || !valid || previewBusy || exportBusy}
                        onCheckedChange={enabled => changeScript(productionStage.setTypingSound(scriptDoc.script, enabled))} />
                    </Label>}
                    <Button variant="outline" size="sm" disabled={Boolean(sharedBlocker || serverBlocker) || !audio.hasSound} title={sharedBlocker ?? serverBlocker}
                      aria-describedby="studio-mix-coverage" onClick={() => void exportEpisode('wav')}>
                      <AudioLines size={14} />{mix.busy ? '正在混音' : '导出 WAV'}</Button>
                  </div>
                  {mixJob?.status === 'completed' && <div className="studio-mix-result">
                    <StudioMediaPlayer key={mixJob.id} src={`${EXPORT_PATH}/${mixJob.id}/preview`} name="本集原声试听" />
                    <Button size="sm" asChild><a href={`${EXPORT_PATH}/${mixJob.id}/file`}><RiDownload2Line size={15} /> 下载 WAV</a></Button>
                  </div>}
                </div>}
                {'productionNote' in parsed && parsed.productionNote && <p className="studio-production-note"><Info size={13} aria-hidden="true" />{parsed.productionNote}</p>}
                {exportBlocker && <p className="studio-export-blocker" id="studio-export-blocker"><Info size={13} aria-hidden="true" /> {exportBlocker}</p>}
              </div>}
            </div>

            <Tabs className="studio-outline" value={panel} onValueChange={(value) => setPanel(value as typeof panel)} aria-label="回放细节">
              <div className="studio-outline-head">
                <TabsList className="studio-tabs" aria-label="回放视图">
                  <TabsTrigger value="scenes"><Clapperboard size={13} /> 场次 <span>{monitor.scenes.length}</span></TabsTrigger>
                  <TabsTrigger value="steps"><ListChecks size={13} /> 步骤 <span>{monitor.steps.length}</span></TabsTrigger>
                  <TabsTrigger value="logs"><Terminal size={13} /> 日志</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="scenes" className="studio-outline-content">
                {monitor.scenes.length ? monitor.scenes.map((scene) => <div className="studio-outline-row" key={scene.line}>
                  <Button variant="ghost" className="studio-row-button" title={scene.label} onClick={() => openMonitorLine(scene.line)}><span className="studio-line-ref">L{scene.line}</span><span>{scene.label}</span><small>{scene.count} 步</small></Button>
                  <Button variant="ghost" size="icon-sm" className="studio-icon-button" title="检查本场运行路径" aria-label={`试跑${scene.label}`} aria-busy={checkingScene === scene.throughLine} disabled={previewBusy || !monitorValid || checkingScene !== undefined} onClick={() => void checkScene(scene)}><ListChecks size={15} /></Button>
                  <Button variant="ghost" size="icon-sm" className="studio-icon-button" title="从头回放至本场结束" aria-label={`回放至${scene.label}`} disabled={previewBusy || !monitorValid} onClick={() => play(scene.throughLine, previewingProposal)}><RiPlayFill size={16} /></Button>
                </div>) : <p className="studio-empty">暂无可用场次</p>}
                {sceneResult?.report && <StageCheckResult id={sceneResult.scene ?? scriptDoc.id} report={sceneResult.report} framing={sceneResult.framing}
                  label={sceneResult.scene} onOpenLine={line => openCheckLine(sceneResult, line)} />}
              </TabsContent>
              <TabsContent value="steps" className="studio-outline-content">
                {monitor.steps.length ? monitor.steps.map((step) => <Button variant="ghost" className="studio-row-button studio-step-row" key={step.line} data-active={step.line === progress.line && progress.status !== 'idle'} onClick={() => openMonitorLine(step.line)}>
                  <span className="studio-line-ref">L{step.line}</span><code>{step.step.op}</code><span className="studio-step-summary">{stepSummary(step.step)}</span>
                </Button>) : <p className="studio-empty">暂无可执行步骤</p>}
              </TabsContent>
              <TabsContent value="logs" className="studio-outline-content">
                {progress.logs.length ? progress.logs.map((log, index) => <Button variant="ghost" className="studio-row-button studio-step-row" key={`${log.line}-${index}`} onClick={() => openMonitorLine(log.line)}><span className="studio-line-ref">L{log.line}</span><span>{log.message}</span></Button>) : <p className="studio-empty">播放剧本后显示运行日志</p>}
              </TabsContent>
            </Tabs>
          </section>}

          <aside className="studio-script-panel" aria-label="JSONL 编辑" hidden={view !== 'script'}>
            <div className="studio-panel-head studio-editor-head">
              <div className="studio-panel-title-group">
                <h2><RiCodeBoxLine size={16} /> <span title={scriptDoc.scriptFile}>{scriptDoc.scriptFile}</span></h2>
                <span className="studio-profile-state" data-connected={valid && !parsed.errors.length}>
                  {parsed.errors.length ? `${parsed.errors.length} 错误` : valid ? '校验通过' : '空白剧本'}
                </span>
              </div>
              <div className="studio-script-actions" role="group" aria-label="剧本文件">
                <Input key={episode?.id} type="file" hidden className="hidden" ref={importRef} accept=".jsonl,.json,.ndjson,.txt" onChange={event => void importScript(event)} />
                <Menu.Root>
                  <Menu.Trigger className="creation-file-menu" disabled={loadingProject || !scriptDoc.id}>剧本文件<ChevronDown size={14} /></Menu.Trigger>
                  <Menu.Portal><Menu.Positioner className="z-50" align="end" sideOffset={6}>
                    <Menu.Popup className="studio-project-menu">
                      <Menu.Item onClick={() => importRef.current?.click()}><RiUpload2Line />导入到本集</Menu.Item>
                      <Menu.Item onClick={() => downloadScript()}><RiDownload2Line />下载 JSONL</Menu.Item>
                      <Menu.Item disabled={!valid} onClick={() => downloadScript(true)}><RiDownload2Line />下载 JSON</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner></Menu.Portal>
                </Menu.Root>
              </div>
            </div>
            <ScriptEditor key={episode?.id} script={scriptDoc.script} selectedLine={selectedLine} activeLine={progress.status === 'idle' ? 0 : progress.line}
              errors={errorLines} editorRef={editorRef} disabled={loadingProject || !episode} onChange={changeScript} onSelectLine={setSelectedLine} />
            {parsed.errors.length > 0 && <Alert variant="destructive" className="studio-diagnostics">
              {parsed.errors.map(({ line, message }) => <Button variant="ghost" key={line} onClick={() => selectLine(line)}><RiErrorWarningLine size={15} /><code>L{line}</code><span>{message}</span></Button>)}
            </Alert>}
            <div className="studio-inspector">
              <div className="studio-inspector-title"><span className="studio-line-pill">L{selectedLine}</span>{selected && <code>{selected.step.op}</code>}</div>
              {selectableTarget && <div className="studio-target">
                <Input key={`${selectedLine}:${target}`} aria-label="目标锚点" defaultValue={target} placeholder="输入目标锚点" onBlur={(event) => { const value = event.currentTarget.value.trim(); if (value && value !== target) changeStepField('target', value); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                <Button variant="outline" size="icon-sm" className="studio-icon-button" aria-label="在舞台点选锚点" title="在舞台点选锚点" aria-pressed={picking} disabled={previewBusy} onClick={() => {
                  if (matchMedia(COMPACT_WORKSPACE).matches) changeView('stage');
                  else setStageOpen(true);
                  setPicking(!picking);
                }}><RiCrosshair2Line size={16} /></Button>
              </div>}
              {lineEditable && (durationKey || editableZoom) && <div className="studio-timing">
                {durationKey && <NumberField key={`${selectedLine}:${durationKey}:${duration}`} label="时长 ms" value={duration} min={durationKey === 'durationMs' ? 1 : 0} step={1} onChange={(value) => changeStepField(durationKey, value)} />}
                {durationKey === 'durationMs' && <NumberField key={`${selectedLine}:hold:${stepFields?.holdMs}`} label="句尾停顿 ms" value={Number(stepFields?.holdMs ?? 0)} min={0} step={100} onChange={value => changeStepField('holdMs', value)} />}
                {editableZoom && <NumberField key={`${selectedLine}:zoom:${zoom}`} label="缩放" value={zoom} min={0.1} step={0.05} onChange={(value) => changeStepField('zoom', value)} />}
              </div>}
              <Button variant="outline" size="sm" className="studio-button studio-play-here" disabled={!selected || !valid || previewBusy} onClick={() => play(selectedLine)}><RiPlayFill size={15} /> 播放至此</Button>
            </div>
          </aside>
        </div>}

        <StudioActivity mobileAnchor={mobileActivityAnchor} currentChatId={currentChatId} tasks={activityTasks} notices={notices} onDismiss={dismiss} exports={[video, mix]} chats={projects.chatSummaries}
          monitorChatExports={Boolean(exportAvailability?.available)} isSubmitting={(chatId, requestId) => exportSubmissions.current.has(requestId) || runs.isRunning(chatId)}
          openChat={chat => void chooseProject(chat.projectId, 'create', chat.id)} notify={notify}
          updateChatExport={(chat, requestId, patch) => projects.commitChat(chat.projectId, chat.id, stored => ({
            ...stored, messages: stored.messages.map(message => message.videoExport?.requestId === requestId
              ? updateChatVideoExport(message, requestId, { ...message.videoExport, ...patch }) : message),
          }))} />
      </div>
      <ChatPicker open={chatListOpen} projectTitle={exportTitle} chats={episodeChats} chatId={chat?.id} loading={loadingProject || creatingChat}
        activeChats={runs.activeChats} opener={chatListOpener} onSelect={chooseChat} onCreate={() => void createConversation()}
        onDelete={item => { setChatListOpen(false); setDeletingChat(item); }} onClose={() => setChatListOpen(false)} />
      {deletingChat && <WorkspaceDeleteDialog label={deletingChat.title} kind="chat" onDelete={() => deleteChat(deletingChat)} onClose={() => setDeletingChat(undefined)} />}
      {newProjectOpen && <NewProjectDialog onCreate={createProject} onClose={() => setNewProjectOpen(false)} />}
      {canPublish && publicationEpisode && <PublishEpisodeDialog key={publicationEpisode.id} project={project} episode={publicationEpisode}
        assets={projects.assets} framing={fixedFraming ?? publicationEpisode.framing ?? (publicationEpisode.id === episode?.id ? framing : DEFAULT_VIDEO_OPTIONS)} onNotice={notify} onStartTask={beginTask}
        onSaveDraft={(patch, draft) => projects.updatePublicationArtwork(project.id, publicationEpisode.id, patch, draft)}
        onUploadArtwork={async file => {
          if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
          const [asset] = await uploadProjectFiles([file]);
          return { ref: `asset:${asset.id}`, name: asset.name, file: asset.file };
        }} onClose={() => setPublication(undefined)} />}
      {capacityModel && <ModelDialog key={capacityModel.id} initial={capacityModel} profiles={models.profiles} available={models.available}
        focusContextWindow onClose={() => setCapacityModelId(undefined)} onChange={models.upsert} />}
      {checkLineTarget && <StageCheckScriptDialog target={checkLineTarget} onClose={() => setCheckLineTarget(undefined)} />}
    </main>
  );
}
