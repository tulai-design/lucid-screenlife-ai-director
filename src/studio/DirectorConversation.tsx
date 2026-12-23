import { demoWorkspace, studioPreferences, tulaiWorkspace, studioIdentity } from './demoConfig';
import { chatTerms, CreditPause, minimumCharge, visionUnavailable, type ChatTerms } from '../director/tulai';
import { CreditNotice, useStudioWallet } from './TulaiOrders';
import { demoScripts, guide, sampleProject } from './demoFlow';
import DemoGuide from './DemoGuide';
import { productionStageFor } from '../stages/production';
import { supportsPublication } from '../stages/registry';
import { reviewVersions } from './manuscriptReview';
import InlineCut, { ShotQuote } from './InlineCut';
import { withShot, type ShotReference } from './shotReference';
import ManuscriptReviewCard from './ManuscriptReviewCard';
import DesignPlanCard from './DesignPlanCard';
import type { DesignChange } from './designPlanStore';
import ChatMedia from './ChatMedia';
import { useChatGeneration } from './ChatGeneration';
import { mediaPreviewMessage } from './chatMediaAttachments';
import MediaChargeCard, { type PendingCharge } from './MediaChargeCard';
import RunRecovery, { useRecoveryRuns } from './RunRecoveryNotice';
import DiagnosticDetails from './DiagnosticDetails';
import { diagnosticSummary, stageFailureSummary, toolDiagnosticSections } from './diagnosticPresentation';
import type { RecoveryRun } from '../director/recoveryProtocol';
import { ArtifactDeliveries } from './ArtifactLibrary';
import { artifactCandidates } from './productionArtifacts';
import { readArtifact } from './artifactStore';
import { sameArtifact } from '../director/artifactProtocol';
import { StudioModelIcon } from './StudioModelIcon';
import { composerActivity } from './components/composer/composerActivity';
import { useStudioComposerEffects } from './components/composer/ComposerEffects';
import './components/composer/ComposerMentions.css';
import './components/composer/ComposerToolbar.css';
import type { WorkspaceDeletion } from '../director/workspaceTools';
import { chatRoles, type WorkspaceAction } from './workspaceActions';
import WorkspaceDeletionCard from './WorkspaceDeletionCard';
import ProjectBibleCard from './ProjectBibleCard';
import VisualApprovalCard from './VisualApprovalCard';
import { decideVisualApproval } from './visualApprovalStore';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity, ArrowUpRight, Bookmark, Check, ChevronDown, Clapperboard, Clock3, CodeXml, Copy, ExternalLink, Globe, Image as ImageIcon, Music2, Paperclip, Play, Plug, Settings2, Users, X,
} from 'lucide-react';
import AIChat from '@/components/kokonutui/ai-chat';
import AIComposer, { composerMentions, type ComposerMessage, type ComposerSource } from '@/components/kokonutui/ai-composer';
import AIDiffReview, { type DiffHunk } from '@/components/kokonutui/ai-diff-review';
import AIHandoff, { HandoffJoinedNotice } from '@/components/kokonutui/ai-handoff';
import AIMessageQueue from '@/components/kokonutui/ai-message-queue';
import AIModelSelector from '@/components/kokonutui/ai-model-selector';
import AIReasoning from '@/components/kokonutui/ai-reasoning';
import AISources from '@/components/kokonutui/ai-sources';
import AIToolCalls from '@/components/kokonutui/ai-tool-calls';
import { Button } from '@/components/ui/button';
import {
  APIMART_TASK_ID, SPECIALIST_ROLES, STUDIO_ROLES, isSpecialistRole,
  type AgentToolCall, type GeneratedImage, type ManuscriptDraft,
  type ModelProfile, type RoleSettings, type SearchSource, type SpecialistRole,
} from '../director/agentProtocol';
import type { DirectorSkill, ToolSettings } from '../director/capabilities';
import { effortLevels, REASONING_LABELS, supportedEffort, type ReasoningEffort } from '../director/modelReasoning';
import { ASSET_TYPES, MAX_PROJECT_ASSET_BYTES } from '../director/projectAssets';
import { formatBytes, formatMimeLabel } from './MediaPreviewDialog';
import { recoverImage, requestCompaction } from './agentClient';
import { compactChat, contextHistory, historyTooLarge } from './chatContext';
import { validateDeliveredScript, type ScriptCandidate } from '../director/scriptDelivery';
import { attachImage, bundledAgentAssets, invitedMembers, joinedMessage, mergeMessages, runDirectorConversation } from './directorRun';
import { withProductionLock } from './runFence';
import { MAX_CHAT_MESSAGE_LENGTH, hasQueueApproval, waitingForVisual } from './messageQueue';
import type { useMessageQueues } from './useMessageQueues';
import type { useDirectorRuns } from './useDirectorRuns';
import type { StageFraming, VideoExportOptions } from '../director/stageApi';
import MessageMarkdown from './MessageMarkdown';
import {
  isProposalStale, sourceUrl, reviewedCandidate, stageCandidateForTool, type ProjectToolCall, type StageCheckSnapshot,
  type CutAction, type DraftAction, type ManuscriptResource, type MessageThought, type ProjectAsset, type ProjectMessage, type ProjectResource, type ProjectVideoExport, type StudioChat, type StudioEpisode, type StudioProject,
} from './projectStore';
import StudioTeam, { MemberIcon } from './StudioTeam';
import StudioWelcome, { WelcomeCrew } from './StudioWelcome';
import StageCheckResult from './StageCheckResult';
import ChatImages from './ChatImages';
import ChatExportCard from './ChatExportCard';
import { episodeWorks } from './episodeWorks';
import StudioLiveSession, { type SessionView } from './StudioLiveSession';
import CollaborationSummary from './CollaborationSummary';
import { collaborationGroups, memberWorkStatus, summarizeMemberWork } from './memberWork';
import StudioContextMeter, { type ContextDraft } from './StudioContextMeter';

const EFFORT_HINTS: Record<ReasoningEffort, string> = {
  none: '关闭思考模式，直接生成回复。',
  minimal: '尽快回复，适合改字和调整格式。',
  low: '简短思考，适合润色几句台词。',
  medium: '兼顾速度和推理，适合推敲一场戏。',
  high: '深入梳理情节和人物动机，耗时较长。',
  xhigh: '适合核对多条故事线，耗时和用量更高。',
  max: '用最高强度推理，耗时和用量可能显著增加。',
};

const TOOL_LABELS: Record<string, [string, string]> = {
  read_script: ['正在读取剧本', '已读取剧本'],
  list_assets: ['正在查询项目素材', '已查询项目素材'],
  inspect_stage: ['正在查询舞台能力', '已查询舞台能力'],
  test_scene: ['正在后台静音试跑', '场次试跑通过'],
  propose_script_edits: ['正在校验改动', '已校验剧本改动'],
  save_manuscript: ['正在保存项目原稿', '已保存项目原稿'],
  propose_design: ['正在整理拍摄方案', '已整理拍摄方案'],
  propose_manuscript: ['正在评估定稿', '已提出定稿建议'],
  invite_member: ['正在邀请成员', '已邀请成员'],
  delegate_to_member: ['成员正在处理任务', '成员已交付'],
  inspect_workspace: ['正在读取工作区', '已读取工作区'],
  set_publication_artwork: ['正在设置发布图片', '已保存发布图片'],
  update_workspace_info: ['正在保存基本信息', '已保存基本信息'],
  delete_workspace_item: ['正在准备删除提案', '已提交删除提案'],
  configure_member: ['正在配置群聊成员', '已配置群聊成员'],
  create_episode: ['正在创建剧集', '已创建剧集'],
  read_episode: ['正在读取剧集', '已读取剧集'],
  propose_project_bible: ['正在整理全剧设定', '已处理设定提案'],
  save_project_resource: ['正在保存项目资料', '已保存项目资料'],
  search_project_resources: ['正在查找项目资料', '已查找项目资料'],
  create_skill: ['正在保存技能', '已保存技能'],
  read_skill: ['正在读取技能', '已读取技能'],
  web_search: ['正在搜索网页', '已返回搜索来源'],
  prepare_media: ['正在准备素材草稿', '已准备素材草稿'],
  generate_image: ['正在生成图片', '已生成图片'],
  save_asset: ['正在保存素材', '已保存素材'],
  inspect_media_generation: ['正在核对媒体生成能力', '已核对媒体生成能力'],
  export_wav: ['正在请求混音', '已发送混音请求'],
  export_mp4: ['正在请求导出', '已发送导出请求'],
  prepare_episode_publication: ['正在准备发布', '已准备发布'],
};

interface Props {
  runs: ReturnType<typeof useDirectorRuns>;
  messageQueues: ReturnType<typeof useMessageQueues>;
  project: StudioProject;
  episode: StudioEpisode;
  chat: StudioChat;
  recentChats: StudioChat[];
  episodeChats: StudioChat[];
  visible: boolean;
  shot?: ShotReference;
  onPinShot(shot?: ShotReference): void;
  workTarget?: string;
  onWorkTargetUsed(): void;
  onLocateWork(source: { chatId: string; messageId: string }): void;
  onSelectChat(id: string): void;
  onOpenCreatedEpisode(episodeId: string, chatId: string): void;
  onOpenPublication(episodeId: string): void;
  onOpenResources(tab?: 'manuscripts' | 'research' | 'media', manuscriptId?: string): void;
  resources: ProjectResource[];
  manuscriptEpisodes: ReadonlyMap<string, number>;
  draft?: ContextDraft;
  suggestion?: { text: string };
  onSuggestionUsed(): void;
  onDraftChange(draft: ContextDraft): void;
  assets: ProjectAsset[];
  framing: StageFraming;
  videoExport?: VideoExportOptions;
  isExportSubmitting(requestId: string): boolean;
  onExportDecision(messageId: string, record: ProjectVideoExport, approved: boolean): Promise<void>;
  models: ModelProfile[];
  roles: RoleSettings;
  toolSettings?: ToolSettings;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  onDirectorModelChange(id: string): void;
  onSettings(): void;
  onConfigureCapacity(profileId?: string): void;
  onAssets(): void;
  onImportImage(url: string): void;
  onWorkspace: WorkspaceAction;
  charges: PendingCharge[];
  workspaceEpisodes: StudioEpisode[];
  onDeleteWorkspace(proposal: WorkspaceDeletion): Promise<unknown>;
  onBibleDecision(messageId: string, proposalId: string, approved: boolean): Promise<unknown>;
  onNotice(message: string, status?: 'done' | 'error'): void;
  onSaveManuscript(messageId: string, saveId: string, draft: ManuscriptDraft): Promise<ManuscriptResource>;
  onSaveResearch(source: SearchSource): Promise<unknown>;
  onChatList(opener: HTMLButtonElement): void;
  onRename(title: string): Promise<unknown>;
  onDeleteChat(): void;
  onAddFiles(files: File[]): Promise<ProjectAsset[]>;
  onMediaSaved(asset: ProjectAsset): void;
  onGeneratedImage(image: GeneratedImage): Promise<ProjectAsset>;
  onCommit(change: (stored: StudioChat) => StudioChat): Promise<StudioChat>;
  onDecision(id: string, status: CutAction, expected: NonNullable<ProjectMessage['proposal']>): Promise<unknown>;
  onSaveDesign(id: string, change: DesignChange): Promise<StudioChat>;
  onManuscriptDecision(id: string, action: DraftAction, card: NonNullable<ProjectMessage['manuscriptProposal']>, terms?: ChatTerms[]): Promise<{ episode: StudioEpisode; chat: StudioChat }>;
  onPreview(script: string, options: { framing?: StageFraming; throughLine?: number; cutVersion?: number; positionMs?: number }): void;
  onViewScript(): void;
  onSaveExample?(base: StudioEpisode, script: string): Promise<StudioEpisode>;
  onOpenCheckLine(check: StageCheckSnapshot, line: number): void;
  previewBusy: boolean;
  projectPicker(side: 'top' | 'bottom'): ReactNode;
  authoring: ReactNode;
  dubbingCard?: ReactNode;
}

function diffHunks(proposal: NonNullable<ProjectMessage['proposal']>): DiffHunk[] {
  const before = proposal.before ? proposal.before.split(/\r?\n/) : [];
  let adjustment = 0;
  return proposal.edits.map(edit => {
    const added = edit.replacement ? edit.replacement.split(/\r?\n/) : [];
    if (added.at(-1) === '') added.pop();
    const start = edit.startLine + adjustment;
    adjustment += added.length - edit.deleteCount;
    return {
      start,
      lines: [
        ...before.slice(edit.startLine - 1, edit.startLine - 1 + edit.deleteCount).map(text => ({ type: 'remove' as const, text })),
        ...added.map(text => ({ type: 'add' as const, text })),
      ],
    };
  });
}

function ToolTrace({ tools, inheritedSources, savedUrls, onSave, onRecover, onOpenCheckLine, onCandidate, candidateDisabled, currentScript, reviewedCandidates }: {
  tools: ProjectToolCall[];
  inheritedSources?: SearchSource[];
  savedUrls: ReadonlySet<string>;
  onSave(source: SearchSource): Promise<unknown>;
  onRecover(tool: AgentToolCall, taskId: string): Promise<void>;
  onOpenCheckLine(check: StageCheckSnapshot, line: number): void;
  onCandidate(candidate: ScriptCandidate): Promise<void>;
  reviewedCandidates: ScriptCandidate[];
  candidateDisabled: boolean;
  currentScript: string;
}) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const unique = new Map<string, SearchSource>();
  for (const source of [...(inheritedSources ?? []), ...tools.flatMap(tool => tool.sources ?? [])]) {
    try {
      const url = sourceUrl(source.url);
      unique.set(url, { ...source, url });
    } catch { /* Only valid public links can be displayed or saved. */ }
  }
  const sources = [...unique.values()];
  const activeImage = tools.find(tool => tool.name === 'generate_image' && tool.state === 'running' && tool.detail);
  const failedImage = tools.find(tool => tool.name === 'generate_image' && tool.state === 'error' && /APIMart|生图任务/.test(tool.detail ?? ''));
  const taskId = failedImage?.detail?.split(' · ').at(-1);
  async function save(source: SearchSource) {
    setPending(source.url);
    setError('');
    try { await onSave(source); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '资料保存失败'); }
    finally { setPending(undefined); }
  }
  async function recover(tool: AgentToolCall, id: string) {
    setRecovering(true);
    setRecoveryError('');
    try { await onRecover(tool, id); }
    catch (failure) { setRecoveryError(failure instanceof Error ? failure.message : '图片取回失败'); }
    finally { setRecovering(false); }
  }
  return <>{tools.length > 0 && <AIToolCalls className="studio-tool-trace" calls={tools.map(tool => {
    const [running, done] = TOOL_LABELS[tool.name] ?? [tool.name, tool.name];
    const finished = tool.state !== 'error' ? done : tool.name === 'generate_image' ? '图片任务未入库'
      : tool.name === 'test_scene' ? tool.stageCheck?.status === 'unavailable' ? '试跑未完成' : '试跑未通过' : '工具执行失败';
    const summary = tool.state === 'error' ? tool.stageCheck && tool.stageCheck.status !== 'passed'
      ? stageFailureSummary(tool.stageCheck) : diagnosticSummary(tool.detail ?? tool.trace?.error?.message) : undefined;
    const sections = summary ? toolDiagnosticSections(tool) : [];
    return { id: tool.id, tool: tool.name, running, done: finished,
      result: tool.detail, error: summary,
      action: summary && sections.length > 0 ? <DiagnosticDetails title={`${finished} · ${running.replace(/^正在/, '')}`} summary={summary} sections={sections} label="详情" /> : undefined,
      state: tool.state === 'running' ? 'input-available' : tool.state === 'done' ? 'output-available' : 'output-error' };
  })} />}
    {activeImage && <p className="studio-tool-progress" role="status">{activeImage.detail}</p>}
    {!tulaiWorkspace && failedImage && taskId?.startsWith('task_') && APIMART_TASK_ID.test(taskId) && <div className="studio-tool-recovery">
      <Button variant="ghost" size="xs" disabled={recovering} onClick={() => void recover(failedImage, taskId)}>
        {recovering ? '正在取回图片…' : '取回原图'}
      </Button>
      {recoveryError && <p className="studio-member-error" role="status">{recoveryError}</p>}
    </div>}
    {sources.length > 0 && <AISources label={`搜索来源 · ${sources.length} 条`} className="studio-search-panel"
      sources={sources.map(source => ({ ...source, id: source.url }))}
      renderAction={({ id, title }) => {
        const source = unique.get(id);
        if (!source) return null;
        const saved = savedUrls.has(source.url);
        const label = saved ? '已存入项目' : pending === id ? '正在保存' : '存入项目';
        return <Button variant="ghost" size="sm" className="studio-source-save" aria-label={`${label} ${title ?? source.url}`} title={label}
          disabled={Boolean(pending) || saved} onClick={() => void save(source)}>
          {saved ? <Check size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
          <span>{label}</span>
        </Button>;
      }} />}
    {tools.map(tool => {
      const report = tool.stageCheck;
      if (!report) return null;
      const check = tool.stageCheckSnapshot;
      const candidate = reviewedCandidates.find(candidate => candidate.checkId === tool.stageCheckId) ?? stageCandidateForTool(tool);
      return <StageCheckResult key={tool.id} id={tool.id} report={report} label={check?.scene} framing={check?.framing} purpose={check?.purpose}
        onOpenLine={check ? line => onOpenCheckLine(check, line) : undefined}
        onReview={candidate && candidate.script !== currentScript ? () => onCandidate(candidate) : undefined} reviewDisabled={candidateDisabled || !candidate?.artifacts} />;
    })}
    {error && <p className="studio-member-error" role="status">{error}</p>}
  </>;
}

function tryResourceHost(url: string) {
  try { return new URL(url).hostname; }
  catch { return undefined; }
}

function ReasoningPanel({ thoughts, streaming }: { thoughts: MessageThought[]; streaming: boolean }) {
  const complete = thoughts.every(thought => thought.durationMs !== undefined);
  const seconds = complete ? thoughts.reduce((total, thought) => total + (thought.durationMs ?? 0), 0) / 1000 : undefined;
  return <AIReasoning className="studio-reasoning" streaming={streaming && !complete} seconds={seconds}
    steps={thoughts.map(({ step, text }) => ({ id: `thought-${step}`, kind: 'thought', text }))}
    renderThought={(step, live) => <MessageMarkdown text={step.text} streaming={live} />} />;
}

function ProposalMedia({ stageId, script }: { stageId: StudioProject['stageId']; script: string }) {
  const summary = useMemo(() => {
    const stage = productionStageFor(stageId);
    if (!('dubbing' in stage)) return;
    const sheet = stage.dubbing.read(script);
    if (sheet.error) return;
    const pictures = sheet.usage.filter(resource => resource.type === 'image' && resource.lines.length);
    const images = new Set(pictures.flatMap(resource => resource.assetId ? [resource.assetId] : [])).size;
    const builtins = pictures.filter(resource => !resource.assetId).length;
    const voiced = sheet.lines.filter(line => line.assetId).length;
    return [`项目图片 ${images} 张`, builtins && `内置画面 ${builtins} 张`, sheet.visualNote,
      `配音绑定 ${voiced}/${sheet.lines.length} 句`, `缺配 ${sheet.lines.length - voiced} 句`].filter(Boolean).join(' · ');
  }, [script, stageId]);
  return summary ? <p className="studio-episode-kicker">{summary}</p> : null;
}

export default function DirectorConversation({
  runs, messageQueues, project, episode, chat, charges, recentChats, episodeChats, visible, shot, onPinShot, workTarget, onLocateWork, onWorkTargetUsed, onSelectChat, onOpenCreatedEpisode, onOpenPublication, onOpenResources, resources, manuscriptEpisodes, draft, suggestion, onSuggestionUsed, onDraftChange, assets, framing, videoExport,
  isExportSubmitting, onExportDecision, models, roles, skills, toolSettings,
  disabledSkills, onDirectorModelChange, onSettings, onConfigureCapacity, onAssets, onImportImage, onSaveManuscript, onWorkspace, workspaceEpisodes, onDeleteWorkspace, onBibleDecision, onSaveResearch, onChatList, onRename, onDeleteChat,
  onNotice, onAddFiles, onMediaSaved, onGeneratedImage, onCommit, onDecision, onSaveDesign, onManuscriptDecision, onPreview, onViewScript, onSaveExample, onOpenCheckLine, previewBusy, projectPicker, authoring, dubbingCard,
}: Props) {
  const active = runs.activeChats.has(chat.id);
  const liveMessages = runs.current?.liveMessages;
  const compacting = runs.current?.compacting;
  const status = active ? (liveMessages?.size ? 'streaming' : 'submitted') : 'ready';
  const queue = chat.messageQueue;
  const waitingImage = waitingForVisual(chat);
  let queueStatus: string | undefined;
  if (queue?.paused === 'interrupted') queueStatus = queue.items.some(entry => entry.visualDecision)
    ? '选图决定已保存，请先处理本集未完成的任务' : '上一轮中断，待发消息已保留';
  else if (queue?.paused === 'failed') queueStatus = '发送遇到问题，队列已暂停';
  else if (queue?.paused) queueStatus = '队列已暂停';
  else if (waitingImage) queueStatus = waitingImage.status === 'pending' ? '等待确认关键图片' : '图片已退回，等待重做或调整待发消息';
  else if (queue?.items.length && hasQueueApproval(chat, episode)) queueStatus = '等待确认后继续';
  else if (queue?.immediateId) queueStatus = active ? '等待当前轮结束后发送' : '即将发送';
  const [error, setError] = useState('');
  const startupError = error || (!runs.current?.roundId ? runs.current?.error : undefined);
  useEffect(() => {
    if (startupError) onNotice(startupError, 'error');
  }, [startupError, onNotice]);
  const [contextDraft, setContextDraft] = useState<ContextDraft>(draft ?? { text: '', files: [] });
  const [effortByModel, setEffortByModel] = useState<ReadonlyMap<string, ReasoningEffort | 'default'>>(() => new Map());
  const [applying, setApplying] = useState(false);
  const [localSeed, setLocalSeed] = useState<string>();
  const generation = useChatGeneration({ project, chat, visible, assets, onAssets, onSaved: onMediaSaved,
    onLibrary: () => onOpenResources('media') });
  const [teamOpen, setTeamOpen] = useState(false);
  const [starterPending, setStarterPending] = useState<SpecialistRole>();
  const starterLock = useRef(false);
  const [copiedId, setCopiedId] = useState<string>();
  const [reviewId, setReviewId] = useState<string>();
  const [sessionView, setSessionView] = useState<SessionView>('overview');
  const [liveOpen, setLiveOpen] = useState(false);
  const [workId, setWorkId] = useState<string>();
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 1120px)').matches);
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 810px)').matches);
  useEffect(() => {
    const media = matchMedia('(max-width: 810px)');
    const sync = () => setPhone(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const conversationRef = useRef<HTMLElement>(null);
  const panelOpener = useRef<HTMLElement | null>(null);
  const imageRecovery = useRef<AbortController | null>(null);
  const directorProfile = roles.director?.profileId;
  const model = directorProfile ? models.find(profile => profile.id === directorProfile) : tulaiWorkspace ? undefined : models.find(profile => profile.configured) ?? models[0];
  function effortFor(profile: ModelProfile | undefined): ReasoningEffort | 'default' | undefined {
    const picked = profile && effortByModel.get(profile.id);
    return picked === 'default' ? picked : supportedEffort(profile, picked);
  }
  const selectorOptions = models.map(profile => {
    const levels = effortLevels(profile);
    const defaultEffort = supportedEffort(profile, profile.reasoningEffort);
    return { id: profile.id, name: profile.label, description: profile.tulai ? undefined : profile.model, status: profile.configured ? undefined : '待连接',
      icon: <StudioModelIcon model={profile.model} />,
      defaultEffort: effortFor(profile) ?? defaultEffort ?? 'default',
      efforts: [{ id: 'default', label: '自动', hint: profile.tulai ? '使用此档位的默认思考强度。' : '使用模型和接口的默认思考强度。' },
        ...levels.map(level => ({ id: level, label: REASONING_LABELS[level], hint: EFFORT_HINTS[level] }))],
    };
  });
  const bundled = useMemo(() => bundledAgentAssets(project), [project]);

  const conversation = useMemo(() => liveMessages ? mergeMessages(chat.messages, liveMessages) : chat.messages, [chat.messages, liveMessages]);
  const works = useMemo(() => episodeWorks(episode, [{ ...chat, messages: conversation }, ...episodeChats.filter(row => row.id !== chat.id)], resources, assets),
    [episode, episodeChats, chat, conversation, resources, assets]);
  const sample = demoWorkspace && project.id === sampleProject && project.stageId === 'galgame';
  const guideKey = `guide:${chat.id}`;
  const [guiding, setGuiding] = useState(() => sample && studioPreferences.getItem(guideKey) === 'open');
  const guideStep = useMemo(() => {
    if (!sample) return 0;
    const completed = new Set(chat.messages.map(item => item.demo?.step));
    const next = guide.findIndex(row => !completed.has(row.id));
    return next < 0 ? guide.length : next;
  }, [sample, chat.messages]);
  const examples = useMemo(() => sample ? conversation.flatMap(item => {
    const ending = item.demo?.ending;
    return ending ? [{ id: item.id, script: demoScripts[ending], step: item.demo?.step }] : [];
  }) : [], [sample, conversation]);
  const [activeCut, setActiveCut] = useState<string>();
  useEffect(() => { if (!visible || previewBusy) setActiveCut(undefined); }, [visible, previewBusy]);
  useEffect(() => {
    if (!visible || !shot) return;
    const frame = requestAnimationFrame(() => conversationRef.current?.querySelector<HTMLTextAreaElement>('.studio-composer textarea')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [visible, shot]);
  const [detailCutId, setDetailCutId] = useState<string>();
  const [compareCutId, setCompareCutId] = useState<string>();
  const recoveryRuns = useRecoveryRuns(project.id, chat.id, active, chat.updatedAt);
  const [compactPause, setCompactPause] = useState<string>();
  const recovery = recoveryRuns.find(row => !['completed', 'superseded', 'background'].includes(row.status));
  const wallet = useStudioWallet();
  const paused = tulaiWorkspace && !active && recovery?.status === 'paused' && Boolean(recovery.pausedTier);
  const pausedTier = paused ? models.find(profile => profile.id === recovery.pausedTier)?.tulai : undefined;
  const low = Boolean(!active && wallet && model?.tulai && wallet.available < minimumCharge(model.tulai.rate));
  const needCredits = pausedTier && wallet ? wallet.available < minimumCharge(pausedTier.rate) : low;
  const summaryTier = compactPause && models.find(profile => profile.id === compactPause)?.tulai;
  const summaryLow = Boolean(!active && wallet && summaryTier && wallet.available < minimumCharge(summaryTier.rate));
  const backgroundRuns = new Set(recoveryRuns.filter(row => row.status === 'background').map(row => row.id));
  const drafts = useMemo(() => reviewVersions(conversation, resources, episode), [conversation, resources, episode]);
  const cutVersions = useMemo(() => new Map(conversation.filter(item => item.proposal?.roughCut).map((item, i) => [item.id, i + 1])), [conversation]);
  const messages = useMemo(() => new Map(conversation.map(message => [message.id, message])), [conversation]);
  const members = useMemo(() => [...new Set([...chat.members, ...invitedMembers(liveMessages?.values() ?? [])])]
    .filter(member => !chat.removedMembers?.includes(member)), [chat.members, chat.removedMembers, liveMessages]);

  const videoAssets = useMemo(() => new Set(assets.filter(asset => asset.type.startsWith('video/')).map(asset => asset.id)), [assets]);
  const sources = useMemo<ComposerSource[]>(() => {
    const crew: ComposerSource[] = members.map(member => ({ id: `member:${member}`, label: STUDIO_ROLES[member].name, detail: STUDIO_ROLES[member].description, kind: 'chat' }));
    const labels = new Set<string>(SPECIALIST_ROLES.map(member => STUDIO_ROLES[member].name));
    const source = ({ label: name, ...metadata }: ComposerSource): ComposerSource => {
      const plain = name.replace(/[\s@]+/g, '·');
      let label = plain;
      for (let suffix = 2; labels.has(label); suffix++) label = `${plain}(${suffix})`;
      labels.add(label);
      return { ...metadata, label, searchText: name };
    };
    const media = [...assets].sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id)).map(asset => {
      const image = asset.type.startsWith('image/');
      return source({ id: asset.id, label: asset.name, kind: 'file', detail: `${formatMimeLabel(asset.type)} · ${formatBytes(asset.file.size)}`, image: image ? asset.file : undefined });
    });
    const library = Array.from(bundled, ([id, asset]) => source({ id, label: asset.name, kind: 'file', detail: `内置 · ${formatMimeLabel(asset.type)}` }));
    const research = [...resources].reverse().flatMap(resource => resource.kind === 'research' ? [
      source({ id: resource.id, label: resource.title, kind: 'web', detail: tryResourceHost(resource.url), tokens: Math.ceil((resource.snippet?.length ?? 0) / 4) }),
    ] : []);
    return [...crew, ...media.slice(-2).reverse(), ...research, ...media.slice(0, -2).reverse(), ...library];
  }, [assets, bundled, members, resources]);

  function renderMentionIcon(source: ComposerSource) {
    const member = source.id.startsWith('member:') ? source.id.slice(7) : undefined;
    if (isSpecialistRole(member)) return <MemberIcon member={member} />;
    if (source.image) return null;
    const builtin = bundled.get(source.id);
    if (builtin?.type.startsWith('image/')) return <img className="studio-mention-thumbnail" src={builtin.src} alt="" loading="lazy" />;
    const video = builtin?.type.startsWith('video/') || videoAssets.has(source.id);
    const Icon = source.kind === 'web' ? Globe : video ? Clapperboard : Music2;
    return <span className="studio-mention-file-icon"><Icon size={15} aria-hidden="true" /></span>;
  }
  const context = useMemo(() => ({ chatId:chat.id, project, episode, assets, bundled, resources, manuscriptEpisodes, framing,
    videoExport, roles, skills, disabledSkills }), [project, episode, assets, bundled, resources, manuscriptEpisodes, framing,
    videoExport, roles, skills, disabledSkills, chat.id]);
  const savedUrls = useMemo(() => new Set(resources.flatMap(resource => resource.kind === 'research' ? [resource.url] : [])), [resources]);

  useEffect(() => () => imageRecovery.current?.abort(), []);
  useEffect(() => {
    if (!reviewId) return;
    const message = conversationRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(reviewId)}"]`);
    if (!message) return;
    message.focus({ preventScroll: true });
    message.scrollIntoView({ block: 'start', behavior: 'instant' });
    setReviewId(undefined);
  }, [reviewId, conversation]);
  useEffect(() => {
    const media = matchMedia('(max-width: 1120px)');
    const resize = () => setCompact(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  async function recoverOriginalImage(messageId: string, tool: AgentToolCall, taskId: string) {
    if (imageRecovery.current) throw new Error('正在取回另一张图片，请稍后再试');
    const recovery = new AbortController();
    imageRecovery.current = recovery;
    try {
      const image = await recoverImage(taskId, recovery.signal);
      recovery.signal.throwIfAborted();
      const asset = await onGeneratedImage(image);
      await onCommit(stored => ({
        ...stored,
        messages: stored.messages.map(message => message.id === messageId ? {
          ...attachImage(message, asset),
          tools: message.tools?.map(call => call.id === tool.id ? { ...call, state: 'done', image: { ...call.image, assetRef: `asset:${asset.id}` }, detail: `已取回原图并保存 · ${taskId}` } : call),
        } : message),
      }));
    } finally { imageRecovery.current = null; }
  }

  async function invite(member: SpecialistRole) {
    await onCommit(stored => stored.members.includes(member) ? stored : {
      ...stored,
      members: [...stored.members, member],
      removedMembers: stored.removedMembers?.filter(role => role !== member),
      messages: [...stored.messages, joinedMessage(crypto.randomUUID(), member, 'owner')],
    });
  }

  async function removeMember(member: SpecialistRole) {
    if (active) throw new Error('请在本轮结束后移出成员');
    await withProductionLock(project.id, episode.id, new AbortController().signal, () => onCommit(stored => stored.members.includes(member) ? {
      ...stored,
      members: stored.members.filter(role => role !== member),
      removedMembers: [...new Set([...stored.removedMembers ?? [], member])],
      messages: [...stored.messages, { id: crypto.randomUUID(), role: 'system', member, membershipEvent: 'removed', text: `你将${STUDIO_ROLES[member].name}移出了群聊` }],
    } : stored));
    onNotice(`已将${STUDIO_ROLES[member].name}移出群聊`);
  }

  function termsFor(id: string) {
    if (tulaiWorkspace) return chatTerms(models, id, chatRoles(roles, chat));
  }

  function resumeRun(record:RecoveryRun) {
    setError('');
    const snapshot=record.snapshot;if(!snapshot)return;
    if(!models.find(profile=>profile.id===snapshot.profileId)?.configured){setError('原任务模型尚未连接，请先恢复模型配置');return;}
    runs.start(chat.id, (signal, publish) => runDirectorConversation({
      text: snapshot.messages.at(-1)?.text ?? '继续原任务', model: snapshot.profileId, sources: [], files: [],
    }, {
      ...context, resumeId: record.id, tulaiTerms: termsFor(snapshot.profileId),
      reasoningEffort: effortFor(models.find(profile => profile.id === snapshot.profileId)),
      onAddFiles, onGeneratedImage, onSaveManuscript, onWorkspace, onCommit,
    }, signal, publish));
  }

  function missingVision(profile: ModelProfile | undefined, message: ComposerMessage) {
    if (!profile?.tulai || profile.tulai.chat.vision) return false;
    return message.files.some(file => file.type.startsWith('image/')) || message.sources.some(source =>
      source.kind === 'file' && (bundled.get(source.id) ?? assets.find(asset => asset.id === source.id))?.type.startsWith('image/'));
  }

  function send(message: ComposerMessage) {
    setError('');
    setCompactPause(undefined);
    const started = !waitingForVisual(chat, message) && runs.start(chat.id, async (signal, publish) => {
      const profile = models.find(item => item.id === message.model);
      if (!profile?.configured) {
        publish({ error: '所选模型尚未连接，请打开模型设置。', unsent: { text: message.text, files: message.files } });
        return { sent: false, status: 'failed' };
      }
      if (missingVision(profile, message)) {
        publish({ error: visionUnavailable, unsent: { text: message.text, files: message.files } });
        return { sent: false, status: 'failed' };
      }
      if (message.text.trim().length > MAX_CHAT_MESSAGE_LENGTH) {
        publish({ error: `每条群聊消息最多 ${MAX_CHAT_MESSAGE_LENGTH} 字符。`, unsent: { text: message.text, files: message.files } });
        return { sent: false, status: 'failed' };
      }
      if (historyTooLarge([...contextHistory(chat), { role: 'user', text: message.text }])) {
        publish({ error: '待发送的对话内容过长，请先压缩上下文，再继续创作', unsent: { text: message.text, files: message.files } });
        return { sent: false, status: 'failed' };
      }
      return runDirectorConversation(message, {
        ...context, tulaiTerms: termsFor(message.model),
        reasoningEffort: effortFor(profile),
        onAddFiles, onGeneratedImage, onSaveManuscript, onWorkspace, onCommit,
      }, signal, publish);
    });
    if (!started) void queueMessage(message, 'next').catch(error => {
      runs.reportError(chat.id, error instanceof Error ? error.message : '待发消息保存失败。', message);
    });
  }

  function queueMessage(message: ComposerMessage, mode: 'next' | 'immediate') {
    setError('');
    const profile = models.find(item => item.id === message.model);
    if (missingVision(profile, message)) return Promise.reject(new Error(visionUnavailable));
    const effort = effortFor(profile) ?? supportedEffort(profile, profile?.reasoningEffort) ?? 'default';
    return messageQueues.enqueue(chat, message, effort, mode === 'immediate', termsFor(message.model));
  }

  async function queueAction(action: () => Promise<unknown>) {
    setError('');
    try { await action(); }
    catch (error) {
      setError(error instanceof Error ? error.message : '待发消息保存失败。');
      throw error;
    }
  }

  const [storedCandidates, setStoredCandidates] = useState<ScriptCandidate[]>([]);
  useEffect(() => {
    let live = true;
    const refresh = () => { void artifactCandidates(project.id, episode.id, episode.revision, chat.id).then(items => { if (live) setStoredCandidates(items); }, () => { if (live) setStoredCandidates([]); }); };
    refresh(); window.addEventListener('lucid:artifacts-changed', refresh);
    return () => { live = false; window.removeEventListener('lucid:artifacts-changed', refresh); };
  }, [project.id, episode.id, episode.revision, chat.id, episode.selectedManuscriptId, episode.manuscriptApprovalId, active]);
  async function offerCandidate(candidate: ScriptCandidate) {
    const current = (await artifactCandidates(project.id, episode.id, episode.revision, chat.id)).find(item => item.checkId === candidate.checkId && item.script === candidate.script);
    if (!current) { setError('该候选已过期，请重新试跑。'); return; }
    candidate = current;
    if (active || applying || candidate.script === episode.script) return;
    setApplying(true);
    setError('');
    try {
      validateDeliveredScript(episode.stageId, candidate.script, [...assets.map(asset => ({ ref: `asset:${asset.id}` })), ...bundled.values()], episode.script);
      const readyToReview = (message: ProjectMessage) => message.proposal?.status === 'pending' &&
        message.proposal.script === candidate.script && !isProposalStale(episode, message.proposal);
      const stored = await onCommit(stored => {
        if (!stored.messages.some(message => message.tools?.some(tool => tool.stageCheckId === candidate.checkId &&
          tool.stageCheckSnapshot?.script === candidate.script && stageCandidateForTool(tool)))) throw new Error('找不到候选稿对应的试跑记录');
        if (stored.messages.some(readyToReview)) return stored;
        return { ...stored, messages: [...stored.messages, { id: crypto.randomUUID(), role: 'assistant', member: 'director', text: '', proposal: reviewedCandidate(episode, candidate) }] };
      });
      if (compact) setLiveOpen(false);
      setReviewId(stored.messages.find(readyToReview)?.id);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法准备候选稿'); }
    finally { setApplying(false); }
  }

  function compress(profile: ModelProfile) {
    setError('');
    setCompactPause(undefined);
    runs.start(chat.id, async (signal, publish) => {
      try {
        await compactChat(chat, profile.id, profile.contextWindow, signal,
          (completed, total) => publish({ compacting: { completed, total } }),
          (input, signal) => requestCompaction(input, signal, chatTerms([profile], profile.id)), onCommit);
      } catch (failure) {
        if (!(failure instanceof CreditPause)) throw failure;
        setCompactPause(failure.tierId);
      }
    });
  }

  function restoreContext() {
    if (runs.isRunning(chat.id)) throw new Error('请等本轮任务结束后恢复');
    return onCommit(stored => {
      if (stored.contextSummary?.id !== chat.contextSummary?.id) throw new Error('摘要已更新，请重新查看后操作');
      return { ...stored, contextSummary: undefined };
    });
  }

  async function audition(message: ProjectMessage, before: boolean) {
    const proposal = message.proposal;
    const comparison = proposal?.comparison;
    if (!comparison || !proposal.artifacts || previewBusy) return;
    setError('');
    try {
      const ref = before ? comparison.parent : proposal.artifacts.candidate;
      const candidate = await readArtifact({ projectId: project.id, episodeId: episode.id, actor: 'owner' }, ref);
      if (candidate.kind !== 'script_candidate' || candidate.body.originChatId !== chat.id ||
          !before && (!candidate.body.parentCandidate || !sameArtifact(candidate.body.parentCandidate, comparison.parent))) {
        throw Error('无法核对前后版本，请重新选择粗剪。');
      }
      const source = conversation.find(row => row.proposal?.artifacts && sameArtifact(row.proposal.artifacts.candidate, ref));
      onPreview(candidate.body.script, { framing: candidate.body.execution.framing, throughLine: before ? comparison.beforeEnd : comparison.afterEnd,
        cutVersion: source && cutVersions.get(source.id) });
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法读取试听版本'); }
  }

  function preview(message: ProjectMessage, positionMs?: number) {
    const proposal = message.proposal;
    if (!proposal) return;
    onPreview(proposal.script, { framing: proposal.checkFraming, cutVersion: cutVersions.get(message.id), positionMs });
    if (proposal.roughCut) rememberCut(message.id);
  }

  function rememberCut(id: string) {
    if (chat.previewedCutId === id) return;
    void onCommit(stored => ({ ...stored, previewedCutId: id }))
      .catch(() => setError('未能记录观看版本，修改时请注明粗剪编号。'));
  }

  function signalDelivery(id: string) {
    const container = conversationRef.current;
    if (!container || !visible || document.hidden || !Element.prototype.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = container.querySelector('.creation-works-trigger small');
    const source = container.querySelector(`[data-message-id="${CSS.escape(id)}"] :is(.creation-paper, .creation-film, .studio-visual-approval, .studio-design-card)`);
    if (!target || !source || !source.getClientRects().length || !target.getClientRects().length) return;
    const from = source.getBoundingClientRect(), to = target.getBoundingClientRect();
    const x = from.right - 22, y = Math.max(from.top + 20, to.bottom + 12);
    if (y > innerHeight || from.bottom < to.bottom) return;
    const dot = document.createElement('span');
    dot.className = 'creation-delivery';
    dot.dataset.role = conversation.find(message => message.id === id)?.member ?? 'director';
    dot.setAttribute('aria-hidden', 'true');
    document.body.append(dot);
    const dx = to.left + to.width / 2 - x, dy = to.top + to.height / 2 - y;
    const animation = dot.animate([
      { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 0 },
      { transform: `translate(${x + dx * .55}px, ${y + dy * .15}px)`, opacity: 1, offset: .35 },
      { transform: `translate(${x + dx}px, ${y + dy}px) scale(.4)`, opacity: 0 },
    ], { duration: 490, easing: 'cubic-bezier(.25,.7,.35,1)' });
    animation.finished.then(() => dot.remove(), () => dot.remove());
    target.animate([{ scale: 1 }, { scale: 1.23 }, { scale: 1 }], { delay: 305, duration: 245 });
  }

  async function decide(message: ProjectMessage, status: CutAction | 'preview') {
    const proposal = message.proposal;
    if (proposal?.status !== 'pending' || applying) return;
    setApplying(true);
    setError('');
    try {
      await onDecision(message.id, status === 'preview' ? 'applied' : status, proposal);
      if (status !== 'rejected') signalDelivery(message.id);
      if (status === 'preview') onOpenPublication(episode.id);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法应用剧本改动'); }
    finally { setApplying(false); }
  }

  async function decideManuscript(message: ProjectMessage, action: DraftAction) {
    if (!message.manuscriptProposal || applying || active) return;
    setApplying(true);
    setError('');
    try {
      await onManuscriptDecision(message.id, action, message.manuscriptProposal, termsFor(message.manuscriptProposal.model));
      if (action !== 'rejected') signalDelivery(message.id);
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法处理定稿建议'); }
    finally { setApplying(false); }
  }

  const isStreaming = (message?: ProjectMessage) => message?.replyStatus === 'streaming' && Boolean(active && liveMessages?.has(message.id) || message.roundId && backgroundRuns.has(message.roundId));
  const working = new Set(conversation.filter(isStreaming).map(message => message.member ?? 'director'));
  const isEmpty = !conversation.some(message => message.role !== 'system');
  const { groups, grouped } = useMemo(() => collaborationGroups(conversation, new Set([
    ...charges.map(request => request.taskId), ...(chat.visualApprovals ?? []).map(row => row.taskId),
  ])), [conversation, charges, chat.visualApprovals]);
  const transcript = useMemo(() => (isEmpty ? [] : conversation).filter(row => !grouped.has(row.id)).map(message => {
    if (message.visualDecision || message.manuscriptDecision || message.designPick) return { id: message.id, role: 'system' as const, text: message.text };
    if (message.role === 'assistant' && isSpecialistRole(message.member)) return { id: message.id, role: 'assistant' as const, text: '' };
    return message;
  }), [conversation, grouped, isEmpty]);

  function openWork(id?: string, opener?: HTMLElement, view: SessionView = 'overview') {
    setSessionView(view);
    if (!liveOpen) panelOpener.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setWorkId(id);
    setLiveOpen(true);
  }

  function closeWork() {
    setLiveOpen(false);
  }

  function jumpToMessage(messageId: string) {
    const target = conversationRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus({ preventScroll: true });
    }
    if (compact) setLiveOpen(false);
  }

  useEffect(() => {
    if (!workTarget) return;
    const frame = requestAnimationFrame(() => {
      setReviewId(workTarget);
      onWorkTargetUsed();
    });
    return () => cancelAnimationFrame(frame);
  }, [workTarget, onWorkTargetUsed]);

  async function copyReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(current => current === id ? undefined : current), 1800);
    } catch { /* Clipboard may be unavailable. */ }
  }


  function renderByline(item: ProjectMessage, copyText?: string) {
    const member = item.member ?? 'director';
    const streaming = isStreaming(item);
    const copied = copiedId === item.id;
    return <div className="studio-message-model" data-author={member}>
      <MemberIcon member={member} working={streaming} animated={streaming} />
      <strong>{STUDIO_ROLES[member].name}</strong>
      {item.modelLabel && <span className="studio-byline-model">{item.modelLabel}</span>}
      {!streaming && copyText?.trim() && <Button variant="ghost" size="icon-xs" className="studio-message-copy"
        aria-label={copied ? '已复制' : '复制回复'} title={copied ? '已复制' : '复制回复'}
        onClick={() => void copyReply(item.id, copyText)}>
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </Button>}
    </div>;
  }

  function renderIdentity(item: ProjectMessage) {
    const member = item.member ?? 'director';
    const streaming = isStreaming(item);
    const latest = item.modelUsage?.at(-1);
    const active = tulaiWorkspace && latest?.status === 'streaming' ? latest : undefined;
    const preparing = active?.stream?.toolMs !== undefined;
    const waiting = active
      ? preparing ? '正在准备工具调用…' : active.stream?.responseMs !== undefined ? '模型正在生成…' : '正在等待模型响应…'
      : '正在接收回复…';
    const showStatus = active ? !item.tools?.some(tool => tool.state === 'running')
      && (preparing || !item.thoughts?.some(thought => thought.step === active.step))
      : !item.thoughts?.length && !item.tools?.length;
    return <>
      {renderByline(item, item.text)}
      {item.task && <p className="studio-member-brief">{item.assignedBy === 'owner' ? '群主点名' : '导演派工'} · {item.task}</p>}
      {item.receives?.length ? <div className="studio-message-handoffs">{item.receives.map(delivery => <AIHandoff key={delivery.id}
        transfer={{ from: STUDIO_ROLES[delivery.member].name, to: STUDIO_ROLES[member].name,
          task: messages.get(delivery.id)?.task,
          onOpen: () => openWork(delivery.id) }} />)}</div> : null}
      {item.thoughts?.length ? <ReasoningPanel thoughts={item.thoughts} streaming={streaming} /> : null}
      {streaming && !item.text && !item.internalText && showStatus && !charges.some(request => request.taskId === item.id) && <p className="studio-review-state" role="status">{waiting}</p>}
    </>;
  }

  function renderMemberMessage(item: ProjectMessage, member: SpecialistRole) {
    const running = isStreaming(item);
    const label = memberWorkStatus(item, running);
    const needsStatus = !running && !item.failure && label !== '已汇报';
    const direct = item.assignedBy === 'owner' && !item.failure && Boolean(item.text);
    const summary = running || direct ? undefined : summarizeMemberWork(item);
    return <div className="studio-member-message" data-running={running} data-failed={Boolean(item.failure)}>
      {renderByline(item, summary?.text ?? item.text)}
      {running && <span className="sr-only" role="status">{label}</span>}
      {direct && renderReply(item, running)}
      {summary?.text && <p className="studio-member-message-body">{summary.text}</p>}
      {needsStatus && <p className="studio-member-message-progress">{label}</p>}
      <Button variant="ghost" size="xs" className="studio-member-message-link"
        aria-label={`查看${STUDIO_ROLES[member].name}的工作详情`} title={item.task}
        aria-expanded={liveOpen && workId === item.id} onClick={event => openWork(item.id, event.currentTarget)}>
        <Activity size={12} aria-hidden="true" />
        <span>{summary?.excerpt && !item.failure ? '查看完整交付' : '工作详情'}</span>
        <ArrowUpRight size={12} aria-hidden="true" />
      </Button>
    </div>;
  }

  function renderReply(item: ProjectMessage, streaming: boolean) {
    return <MessageMarkdown text={item.text} streaming={streaming} onSaveImage={onImportImage}
      sources={item.citationSources ?? item.tools?.flatMap(tool => tool.sources ?? []) ?? []} />;
  }

  function renderExample(item: ProjectMessage) {
    if (!sample || !item.demo?.ending) return null;
    const index = examples.findIndex(row => row.id === item.id);
    const cut = (i: number) => {
      const { id, script } = examples[i];
      return { id, version: i + 1, proposal: { script, status: episode.script === script ? 'applied' as const : 'pending' as const } };
    };
    const editable = Object.values(demoScripts).includes(episode.script);
    return <section className="studio-proposal" aria-label="示例粗剪" data-inline="true">
      <InlineCut project={project} assets={assets} framing={framing} cut={cut(index)} previous={index > 0 ? cut(index - 1) : undefined}
        active={activeCut === item.id && visible && !previewBusy} disabled={previewBusy || !visible}
        onActivate={() => setActiveCut(item.id)}
        onStage={(id, positionMs) => {
          const selected = examples.find(row => row.id === id);
          if (selected) onPreview(selected.script, { positionMs });
        }} onPin={onPinShot} canApply={editable && !active && !applying && !!onSaveExample}
        onApply={async () => {
          if (!onSaveExample || !editable || applying) return;
          setApplying(true);
          try {
            await onSaveExample(episode, examples[index].script);
            onNotice('已更新本集的示例剧本');
          } catch (error) { onNotice(error instanceof Error ? error.message : '示例保存失败', 'error'); }
          finally { setApplying(false); }
        }} />
      {!editable && <p className="studio-review-state">你已手动修改剧本。两版示例仍可播放，保留你的编辑。</p>}
    </section>;
  }

  function renderMedia(item: ProjectMessage) {
    const streaming = isStreaming(item);
    const preview = mediaPreviewMessage(item, assets);
    return <>
      <ChatImages message={preview} assets={assets} streaming={streaming} onAssets={onAssets} projectId={project.id} />
      <ChatMedia message={preview} assets={assets} streaming={streaming} projectId={project.id} />
    </>;
  }

  /** 与媒体（图片、音频、视频）一一对应的工件入口贴在媒体上，其余的收进回复末尾的一行标签。 */
  function inlineDeliveries(item: ProjectMessage) {
    const attached = new Set(item.attachments?.flatMap(attachment => typeof attachment === 'string' ? [attachment] : [attachment.ref]));
    const mediaRefs = new Set(assets.filter(asset => attached.has(`asset:${asset.id}`) && /^(image|audio|video)\//.test(asset.type)).map(asset => `asset:${asset.id}`));
    const all = item.artifactDeliveries ?? [];
    return { rest: all.filter(delivery => !mediaRefs.has(delivery.ref.id)) };
  }

  function renderDetails(item: ProjectMessage, inThread = false) {
    const proposal = item.proposal;
    const historical = proposal?.status === 'applied' && (proposal.script !== episode.script || proposal.baseRevision + 1 !== episode.revision);
    const proposalTitle = historical ? `应用时快照 · 第 ${proposal.baseRevision + 1} 版`
      : proposal?.status === 'applied' ? '本集剧本' : proposal?.roughCut ? `粗剪 v${cutVersions.get(item.id)}` : '剧本候选';
    const comparison = proposal?.comparison;
    const previous = comparison && conversation.find(row => row.proposal?.artifacts && sameArtifact(row.proposal.artifacts.candidate, comparison.parent));
    const inline = inThread && proposal?.roughCut;
    const detailsOpen = !inline || detailCutId === item.id;
    const earlier = comparison ? previous : inline && cutVersions.get(item.id)! > 1
      ? conversation.find(row => cutVersions.get(row.id) === cutVersions.get(item.id)! - 1) : undefined;
    const cutMs = proposal?.checkReport?.evidence?.steps.at(-1)?.endMs;
    const qc = proposal && (storedCandidates.find(candidate => candidate.qcReview && candidate.script === proposal.script &&
      (candidate.checkId === proposal.checkId || candidate.artifacts && proposal.artifacts &&
        sameArtifact(candidate.artifacts.candidate, proposal.artifacts.candidate)))?.qcReview ?? proposal.qcReview);
    const reviewLabel = !qc ? '尚无审片结论' : qc.verdict === 'PASS' ? '审片通过' : [qc.findings.length ? `${qc.findings.length} 项待修` : '',
      Object.values(qc.rules).includes('unavailable') ? '有未测项，需人工复核' : ''].filter(Boolean).join(' · ') || '审片待修';
    const stale = proposal?.status === 'pending' && isProposalStale(episode, proposal);
    const interrupted = item.replyStatus === 'interrupted' || item.replyStatus === 'streaming' && !isStreaming(item);
    const tools = interrupted ? item.tools?.map(tool => tool.state === 'running'
      ? { ...tool, state: 'error' as const, detail: tool.detail ? `回复已中断 · ${tool.detail}` : '回复已中断' } : tool) : item.tools;
    const traceTools = (tools ?? []).filter(tool => (!item.videoExport || !['export_mp4', 'export_wav'].includes(tool.name)) &&
      (!inThread || tool.name !== 'generate_image' || tool.state === 'error'));
    return <>
      {Boolean(item.attachments?.length) && <div className="studio-chat-attachments" data-owner={item.role === 'user'}>{item.attachments?.map((attachment, index) => {
        const name = typeof attachment === 'string' ? attachment : attachment.name;
        const ref = typeof attachment === 'string' ? undefined : attachment.ref;
        const Icon = typeof attachment !== 'string' && attachment.type.startsWith('image/') ? ImageIcon : Paperclip;
        const src = ref && bundled.get(`bundled:${ref}`)?.src;
        if (src) return <a key={`${ref}-${index}`} href={src} target="_blank" rel="noreferrer" title={ref}><Icon size={13} /> {name}</a>;
        const asset = ref?.startsWith('asset:') ? assets.find(asset => ref === `asset:${asset.id}`) : undefined;
        if (asset) {
          if (item.role === 'assistant' && /^(image|audio|video)\//.test(asset.type)) return null;
          return <Button key={`${ref}-${index}`} variant="ghost" size="xs" aria-label={`在资源库查看 ${name}`} title={ref} onClick={onAssets}><Icon size={13} /> {name}</Button>;
        }
        const resource = ref?.startsWith('research:') && resources.find(item => item.id === ref);
        if (resource && resource.kind === 'research') return <a key={`${ref}-${index}`} href={resource.url} target="_blank" rel="noreferrer" title={resource.url}><ExternalLink size={13} /> {name}</a>;
        return <span key={`${ref ?? name}-${index}`} title={ref}><Icon size={13} /> {name}</span>;
      })}</div>}
      {(traceTools.length || item.text.includes('](#source-') && item.citationSources?.length) ? <ToolTrace
        tools={traceTools}
        inheritedSources={item.text.includes('](#source-') && !tools?.some(tool => tool.sources?.length) ? item.citationSources : undefined}
        savedUrls={savedUrls} onSave={onSaveResearch}
        onRecover={(tool, taskId) => recoverOriginalImage(item.id, tool, taskId)} onOpenCheckLine={onOpenCheckLine}
        reviewedCandidates={storedCandidates} onCandidate={offerCandidate} candidateDisabled={active || applying} currentScript={episode.script} /> : null}
      {item.publicationLinks?.filter(link => workspaceEpisodes.some(row => row.id === link.episodeId)).map(link =>
        <Button key={link.episodeId} variant="outline" size="sm" title={link.title} onClick={() => onOpenPublication(link.episodeId)}>
          <Globe size={15} /> 打开第 {link.number} 集发布设置
        </Button>)}
      {item.createdEpisodes?.filter(link => workspaceEpisodes.some(row => row.id === link.episodeId)).map(link =>
        <Button key={link.episodeId} variant="outline" size="sm" title={link.title} onClick={() => onOpenCreatedEpisode(link.episodeId, link.chatId)}>
          <Clapperboard size={15} /> 打开第 {link.number} 集 <ArrowUpRight size={13} />
        </Button>)}
      {item.bibleProposals?.map(proposal => <ProjectBibleCard key={proposal.id} proposal={proposal}
        revision={project.continuity?.revision ?? 0} busy={isStreaming(item)}
        onDecision={approved => onBibleDecision(item.id, proposal.id, approved)} />)}
      {item.workspaceDeletions?.map(proposal => <WorkspaceDeletionCard key={proposal.id} proposal={proposal}
        busy={active} exists={proposal.projectId === project.id && (!proposal.episodeId || workspaceEpisodes.some(row => row.id === proposal.episodeId))}
        onDecision={approved => approved ? onDeleteWorkspace(proposal) : onCommit(stored => ({
          ...stored, messages: stored.messages.map(message => message.id === item.id ? {
            ...message, workspaceDeletions: message.workspaceDeletions?.map(row => row.id === proposal.id ? { ...row, status: 'declined' } : row),
          } : message),
        }))} />)}
      {chat.visualApprovals?.filter(approval => approval.taskId === item.id).map(approval => <VisualApprovalCard key={approval.id}
        waiting={waitingImage?.id === approval.id && !queue?.paused} queue={queue}
        submitted={Boolean(approval.continuationId && conversation.some(row => row.role === 'user' && row.roundId === approval.continuationId))}
        approval={approval} asset={assets.find(asset => `asset:${asset.id}` === approval.target.id)} busy={active}
        onDecision={async (action, reason) => {
          if ((action === 'cut' || action === 'redo') && !model?.configured) { onSettings(); return; }
          await decideVisualApproval(approval, action, reason, model?.id, model && termsFor(model.id));
          await onCommit(stored => stored);
          if (action === 'select' || action === 'cut') signalDelivery(item.id);
        }} />)}
      {item.videoExport && <ChatExportCard key={item.videoExport.requestId} record={item.videoExport}
        submissionActive={isStreaming(item) || isExportSubmitting(item.videoExport.requestId)}
        onDecision={approved => onExportDecision(item.id, item.videoExport!, approved)}
        onUpdate={result => onCommit(stored => ({ ...stored, messages: stored.messages.map(message => {
          if (message.id !== item.id || message.videoExport?.requestId !== item.videoExport?.requestId) return message;
          if (result.status === 'approval') return { ...message, videoExport: result };
          const status = message.videoExport?.status;
          return status === 'submitted' || status === 'expired' && result.status === 'released'
            ? { ...message, videoExport: result } : message;
        }) }))} />}
      {inlineDeliveries(item).rest.length > 0 && <ArtifactDeliveries projectId={project.id} actions={generation.artifactActions} deliveries={inlineDeliveries(item).rest} />}
      {item.failure && <div className="studio-message-diagnostic">
        <p className="studio-member-error studio-diagnostic-summary" role="status">{diagnosticSummary(item.failure)}</p>
        <DiagnosticDetails title="回复失败" summary={diagnosticSummary(item.failure)} sections={[{ title: '错误原因', text: item.failure }]} />
      </div>}
      {item.replyStatus === 'stopped' && <p className="studio-review-state">已停止，已保留收到的内容</p>}
      {interrupted && <p className="studio-review-state">回复中断，已保留收到的内容</p>}
      {item.designPlan && <DesignPlanCard key={item.id} plan={item.designPlan} busy={active || applying}
        onSave={async change => {
          const saved = await onSaveDesign(item.id, { ...change, tulaiTerms: termsFor(item.designPlan!.model) });
          signalDelivery(item.id);
          return saved.messages.find(entry => entry.id === item.id)!.designPlan!;
        }} />}
      {proposal && <section className="studio-proposal" aria-label="剧本候选" data-inline={inline || undefined}>
        {inline && <InlineCut project={project} assets={assets} framing={framing}
          cut={{ id: item.id, version: cutVersions.get(item.id)!, proposal }}
          previous={earlier?.proposal?.roughCut ? { id: earlier.id, proposal: earlier.proposal, version: cutVersions.get(earlier.id)! } : undefined}
          active={activeCut === item.id && visible && !previewBusy} disabled={previewBusy || !visible}
          onActivate={() => setActiveCut(item.id)} onViewed={rememberCut} onStage={(id, positionMs) => preview(messages.get(id)!, positionMs)}
          onPin={onPinShot} canApply={!stale && !applying} onApply={() => void decide(item, 'applied')} />}
        <div className="studio-proposal-head" data-applied={proposal.status === 'applied'}>
          <span className="studio-proposal-icon"><CodeXml size={16} /></span>
          <div>
            <strong>{proposalTitle} · {episode.scriptFile}</strong>
            <p className="studio-episode-kicker">{cutMs ? `${(cutMs / 1000).toFixed(2)} 秒 · ` : ''}{proposal.checkReport ? `${proposal.checkReport.checkedSteps} 步已试跑通过` : 'JSONL 剧本变更'} · {reviewLabel}</p>
            {detailsOpen && <ProposalMedia stageId={project.stageId} script={proposal.script} />}
          </div>
          {inline && <Button className="creation-cut-more" variant="ghost" size="sm" aria-expanded={detailsOpen}
            onClick={() => setDetailCutId(detailsOpen ? undefined : item.id)}>
            {detailsOpen ? '收起' : '版本详情'}<ChevronDown />
          </Button>}
          <span className="studio-profile-state" data-connected={proposal.status === 'applied'}>
            {proposal.status === 'applied' ? '已应用' : proposal.status === 'rejected' ? '已舍弃' : proposal.kept ? '已保留' : '待审阅'}
          </span>
        </div>
        {comparison && <div aria-label="修改前后试听">
          <p>{comparison.changes.join(' · ') || proposal.summary}</p>
          <p className="studio-episode-kicker">从头回放至第 {comparison.scene} 场第 {comparison.beat} 拍结束</p>
          <div className="studio-proposal-actions">
            <Button size="sm" variant="outline" disabled={previewBusy} onClick={() => void audition(item, true)}>
              <Play size={14} /> 试听修改前{previous && ` v${cutVersions.get(previous.id)}`}
            </Button>
            <Button size="sm" variant="outline" disabled={previewBusy} onClick={() => void audition(item, false)}>
              <Play size={14} /> 试听修改后 v{cutVersions.get(item.id)}
            </Button>
          </div>
        </div>}
        {detailsOpen && proposal.roughCut && <Button size="sm" variant="ghost" aria-expanded={compareCutId === item.id}
          onClick={() => setCompareCutId(compareCutId === item.id ? undefined : item.id)}>
          {compareCutId === item.id ? '收起对比' : '与正式剧本对比'}
        </Button>}
        {detailsOpen && (!proposal.roughCut || compareCutId === item.id) && <AIDiffReview readOnly files={[{ path: episode.scriptFile, hunks: diffHunks(proposal) }]} />}
        {proposal.status === 'pending' ? <div className="studio-proposal-actions">
          {detailsOpen && <>
            {!inline && <Button variant="outline" size="sm" disabled={previewBusy} onClick={() => preview(item)}><Play size={14} /> {proposal.roughCut ? `播放粗剪 v${cutVersions.get(item.id)}` : '预览改动'}</Button>}
            <Button variant="ghost" size="sm" disabled={applying} onClick={() => void decide(item, 'rejected')}>舍弃</Button>
            {!inline && <Button size="sm" disabled={stale || applying} onClick={() => void decide(item, 'applied')}>应用到本集剧本</Button>}
            {proposal.roughCut && <>
              {!proposal.kept && <Button variant="outline" size="sm" disabled={stale || applying} onClick={() => void decide(item, 'keep')}>保留粗剪</Button>}
              {!demoWorkspace && !tulaiWorkspace && supportsPublication(project.stageId) && <Button variant="outline" size="sm" disabled={stale || applying} onClick={() => void decide(item, 'preview')}>应用并打开发布预览</Button>}
            </>}
          </>}
          {proposal.exportAfterApply && !stale && <p className="studio-review-state">应用这版后可确认导出 {proposal.exportAfterApply.format === 'wav' ? 'WAV' : 'MP4'}。</p>}
          {stale && <p>本集定稿、剧本或画幅已更新，请按当前版本重新试跑。</p>}
        </div> : <div className="studio-proposal-actions"><p className="studio-review-state">{historical ? `以上为应用时的画面、时长和配音统计，当前剧本为第 ${episode.revision} 版` : proposal.status === 'applied' ? '已应用到本集剧本' : '已舍弃'}</p>
          {proposal.status === 'applied' && <Button size="sm" variant="outline" onClick={onViewScript}><ExternalLink size={13} /> 查看本集剧本</Button>}</div>}
      </section>}
    </>;
  }

  const activeSuggestion = suggestion?.text ?? localSeed;
  async function startWithMember(text: string, member?: SpecialistRole) {
    if (starterLock.current || active) return false;
    starterLock.current = true;
    setStarterPending(member);
    try {
      if (member && !members.includes(member)) await invite(member);
      if (!contextDraft.text.includes(text.trim())) setLocalSeed(text);
      else conversationRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
      return true;
    } catch (failure) { onNotice(failure instanceof Error ? failure.message : '无法邀请成员', 'error'); return false; }
    finally { starterLock.current = false; setStarterPending(undefined); }
  }
  const contextMeter = <StudioContextMeter context={context} chat={chat} draft={shot ? { ...contextDraft, text: withShot(contextDraft.text, shot) } : contextDraft} model={model} models={models} settings={toolSettings} runs={runs}
    onCompact={compress} onRestore={restoreContext} onConfigureCapacity={onConfigureCapacity} />;

  const activity = composerActivity(active ? runs.current : undefined, charges.map(request => request.taskId),
    recoveryRuns.some(row => row.id === runs.current?.roundId && row.status === 'waiting_approval'));
  const activeRole = activity.role;
  const activityLabel = activity.tool ? TOOL_LABELS[activity.tool]?.[0] ?? '正在使用工具' : activity.label;
  const { fieldBackdrop, fieldOverlay } = useStudioComposerEffects({
    welcome: isEmpty,
    phase: activity.phase,
    visible,
    startedAt: runs.current?.startedAt,
  });
  return <section ref={conversationRef} className="studio-conversation" data-welcome={isEmpty} data-active={active || undefined} data-working-role={activeRole} data-live-panel={liveOpen && !compact} aria-label="创作群聊">
    {generation.dialog}
    <StudioTeam showActions={!isEmpty} title={chat.title} members={members} roles={chatRoles(roles, chat)} profiles={models} director={model} working={working} busy={active}
      liveOpen={liveOpen && sessionView !== 'works'} onToggleLive={() => liveOpen && sessionView !== 'works' ? closeWork() : openWork()}
      worksOpen={liveOpen && sessionView === 'works'} workCount={works.length}
      onToggleWorks={() => liveOpen && sessionView === 'works' ? closeWork() : openWork(undefined, undefined, 'works')}
      detailsOpen={teamOpen} onDetailsOpenChange={setTeamOpen}
      onInvite={invite} onRemoveMember={removeMember} onSettings={onSettings} onChatList={onChatList} onRename={onRename} onDeleteChat={onDeleteChat} />
    <AIChat
      hideReplyActions
      messages={transcript}
      status={compacting ? 'ready' : status}
      className="studio-thread"
      empty={<WelcomeCrew members={members} onManage={() => setTeamOpen(true)} />}
      isMessageStreaming={message => isStreaming(messages.get(message.id))}
      beforeMessage={message => {
        const item = messages.get(message.id);
        if (item?.visualDecision || item?.manuscriptDecision || item?.designPick) return null;
        if (item?.role === 'user') return null;
        if (item?.role !== 'assistant') return null;
        const group = groups.get(item.id);
        if (group) return <CollaborationSummary items={group}>
          {group.map(row => isSpecialistRole(row.member) && <div key={row.id}>{renderMemberMessage(row, row.member)}</div>)}
        </CollaborationSummary>;
        return isSpecialistRole(item.member) ? renderMemberMessage(item, item.member) : renderIdentity(item);
      }}
      renderSystem={message => {
        const item = messages.get(message.id);
        if (!isSpecialistRole(item?.member)) return <p className="studio-group-event">{message.text}</p>;
        if (item.membershipEvent === 'removed') return <p className="studio-group-event">{item.text}</p>;
        const name = STUDIO_ROLES[item.member].name;
        const inviter = item.text.startsWith('你邀请了') ? '你' : item.text.startsWith('导演邀请了') ? '导演' : undefined;
        return <HandoffJoinedNotice className="studio-group-join" avatar={<MemberIcon member={item.member} />}>
          <strong>{name}</strong> 加入群聊{inviter && <span className="studio-group-inviter"> · {inviter}邀请</span>}
        </HandoffJoinedNotice>;
      }}
      renderUser={message => <MessageMarkdown text={message.text} />}
      renderReply={(message, streaming) => {
        const item = messages.get(message.id);
        return item && renderReply(item, streaming);
      }}
      afterMessage={message => {
        const item = messages.get(message.id);
        return item && <>
          {charges.filter(request => request.taskId === item.id).map(request => <MediaChargeCard key={request.id} request={request} />)}
          {renderMedia(item)}
          {generation.suggestions(item)}
          {renderExample(item)}
          {item.manuscriptProposal && <ManuscriptReviewCard card={item.manuscriptProposal} episode={episode} episodes={workspaceEpisodes} resources={resources}
            versions={drafts} busy={active || applying} onModify={version => void startWithMember(`请修改第 ${version} 版原稿，`)}
            onDecide={action => void decideManuscript(item, action)} />}
          {(!isSpecialistRole(item.member) || item.proposal || item.designPlan || item.videoExport ||
            chat.visualApprovals?.some(row => row.taskId === item.id)) && renderDetails(item, true)}
        </>;
      }}
      composer={<div className="studio-conversation-footer">
        {!model?.configured && <div className="studio-connect-banner" role="status">
          <Settings2 size={15} aria-hidden="true" />
          <span>{tulaiWorkspace ? studioIdentity()!.tasks ? '为导演选择创作档位。' : '使用图来 AI 与剧组一起创作。' : '连接导演模型，让剧组开始创作。'}</span>
          <Button variant="outline" size="xs" onClick={onSettings}><Plug size={13} /> {tulaiWorkspace ? '角色与模型' : '配置模型'}</Button>
        </div>}
        {waitingImage && <Button size="xs" variant="outline" onClick={() => jumpToMessage(waitingImage.taskId)}>
          {waitingImage.status === 'pending' ? '前往选图' : '查看退回的图片'}
        </Button>}
        <AIMessageQueue className="studio-message-queue" running={active} paused={Boolean(queue?.paused)} waiting={queueStatus}
          queue={queue?.items.map(entry => ({ id: entry.id, text: entry.text, detail: entry.files.map(file => file.name).join('、') || undefined })) ?? []}
          onReorder={ids => queueAction(() => messageQueues.reorder(chat, ids))}
          onRemove={id => queueAction(() => messageQueues.remove(chat, id))}
          onSendNow={id => queueAction(() => messageQueues.sendNow(chat, id))}
          onResume={() => queueAction(() => messageQueues.resume(chat))}
          onEdit={(id, text) => queueAction(() => {
            const entry = queue?.items.find(item => item.id === id);
            const available = new Map(sources.map(source => [source.label, source]));
            for (const source of entry?.sources ?? []) available.set(source.label, source);
            const mentioned = composerMentions(text, [...available.values()]).map(({ image: _image, ...source }) => source);
            if (mentioned.filter(source => source.kind === 'file' || source.kind === 'web').length + (entry?.files.length ?? 0) > 6) {
              throw new Error('一条消息最多引用 6 项项目资源');
            }
            return messageQueues.edit(chat, id, text, mentioned);
          })} />
        <AIComposer className="studio-composer" sendDisabled={low} defaultValue={draft?.text ?? ''} defaultFiles={draft?.files} onDraftChange={next => { setContextDraft(next); onDraftChange(next); }}
          fieldBackdrop={fieldBackdrop} fieldOverlay={<>{fieldOverlay}{shot && <ShotQuote shot={shot} assets={assets} onRemove={() => onPinShot()} />}</>}
          example={guiding && !active && !queue?.items.length ? guide[guideStep]?.prompt : undefined}
          suggestion={activeSuggestion} onSuggestionUsed={() => { if (suggestion) onSuggestionUsed(); setLocalSeed(undefined); }}
          inputLabel="群聊消息" mentionLabel="点名成员或引用资源" sources={sources}
          mentionGroup={source => source.kind === 'chat' ? '群聊成员' : '项目资源'} renderMentionIcon={renderMentionIcon} selectedModel={model?.id ?? '选择导演模型'}
          contextHint=""
          contextLead={<>
            {sample && <DemoGuide step={guideStep} open={guiding} busy={active} draft={contextDraft.text}
              onToggle={() => {
                studioPreferences.setItem(guideKey, guiding ? 'closed' : 'open');
                setGuiding(!guiding);
              }} onFill={setLocalSeed} onWatch={() => {
                const cut = examples.find(row => row.step === 'revise');
                if (cut) { jumpToMessage(cut.id); setActiveCut(cut.id); }
              }} />}
            {!guiding && dubbingCard}
            {paused ? <CreditNotice low={needCredits} onResume={() => resumeRun(recovery)} /> : <>
              <RunRecovery record={recovery} active={active} messages={conversation} onResume={resumeRun} />
              {(low || summaryLow) && <CreditNotice low />}
            </>}
            {active && working.size > 0 && <div className="studio-working-bar" aria-label="正在协作的成员">
              {[...working].map(role => <Button key={role} variant="outline" size="xs" className="studio-working-chip"
                aria-current={role === activeRole || undefined}
                aria-label={`${STUDIO_ROLES[role].name}正在协作，查看成员工作`} title={`${STUDIO_ROLES[role].name}正在协作`} onClick={event => openWork(undefined, event.currentTarget)}>
                <MemberIcon member={role} working animated={visible && role === activeRole && activity.phase !== 'approval'} /><span>{STUDIO_ROLES[role].name}</span>
              </Button>)}
            </div>}
          </>}
          modelControl={model ? <AIModelSelector onManage={onSettings} className="studio-composer-model-selector" models={selectorOptions} disabled={active}
            value={{ model: model.id, effort: effortFor(model) ?? supportedEffort(model, model.reasoningEffort) ?? 'default' }}
            onChange={({ model: id, effort }) => {
              if (id !== model.id) { onDirectorModelChange(id); return; }
              const selected = effort === 'default' ? effort : supportedEffort(model, effort);
              if (selected) setEffortByModel(previous => new Map(previous).set(id, selected));
            }} /> : <div className="studio-composer-model-selector">
              <Button variant="ghost" data-model-selector-trigger="" aria-label="配置导演模型" onClick={onSettings}>
                <span><Plug aria-hidden="true" /></span><span data-model-name="">{tulaiWorkspace ? '选择档位' : '配置模型'}</span>
              </Button>
            </div>}
          inlineFooter={phone}
          footer={<div className="studio-composer-footer-actions">
            {projectPicker(isEmpty ? 'bottom' : 'top')}<div className="studio-composer-utilities">{authoring}{contextMeter}</div>
          </div>}
          placeholder={conversation.length ? '发消息给创作群…' : demoWorkspace ? '试试「换个悬疑结尾」，或点「舞台」播放示例…' : '聊聊你想拍的故事，输入 @ 点名成员或引用素材…'}
          accept={ASSET_TYPES.join(',')} maxFiles={6} maxFileSize={MAX_PROJECT_ASSET_BYTES}
          status={paused ? 'paused' : status} runStartedAt={runs.current?.startedAt} activityLabel={activityLabel}
          restoreDraft={runs.current?.unsent} onDraftRestored={() => runs.clearUnsent(chat.id)}
          onSubmit={message => {
            send({ ...message, text: withShot(message.text, shot) });
            if (shot) onPinShot();
          }} onQueue={async (message, mode) => {
            await queueMessage({ ...message, text: withShot(message.text, shot) }, mode);
            if (shot) onPinShot();
          }} queuePending={Boolean(queue?.items.length)}
          onStop={() => { void queueAction(() => messageQueues.stop(chat)).catch(() => {}); }} />
        {isEmpty && <StudioWelcome members={members} episode={episode} projectTitle={project.title.split('（')[0]}
          busy={active} inviting={starterPending} onStart={startWithMember}
          recentChats={recentChats} assets={assets} resources={resources} onChat={onSelectChat} onResources={onOpenResources}
          onReference={id => {
            const source = sources.find(item => item.id === id);
            if (source) setLocalSeed(`@${source.label} `);
          }} />}
      </div>}
    />
    {liveOpen && <StudioLiveSession messages={conversation} episode={episode} resources={resources} assets={assets}
      skills={skills} disabledSkills={disabledSkills} toolSettings={toolSettings}
      active={active} roundId={runs.current?.roundId} compact={compact}
      selectedId={workId} onSelect={setWorkId} onClose={closeWork}
      works={works} view={sessionView} setView={setSessionView} onOpenResources={onOpenResources} onOpenWork={item => {
        if (item.source?.chatId === chat.id) jumpToMessage(item.source.messageId);
        else if (item.source) onLocateWork(item.source);
        else if (item.kind === 'script') { closeWork(); onViewScript(); }
        else if (item.manuscriptId) { closeWork(); onOpenResources('manuscripts', item.manuscriptId); }
      }}
      onStop={() => { void queueAction(() => messageQueues.stop(chat)).catch(() => {}); }}
      restoreFocus={() => panelOpener.current?.focus()}
      renderWork={item => <>{renderIdentity(item)}{item.text && renderReply(item, isStreaming(item))}{renderMedia(item)}{renderDetails(item)}</>} />}
  </section>;
}
