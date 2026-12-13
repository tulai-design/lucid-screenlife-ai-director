import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity, ArrowLeft, BookOpen, CheckCircle2, ChevronDown, Clapperboard, CodeXml, FileText, Film, FolderOpen, Globe2, Image as ImageIcon, Layers, Wrench, X,
} from 'lucide-react';
import AIAgentLanes, { type AgentLane, type AgentStep, type ToolKind } from '@/components/kokonutui/ai-agent-lanes';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { isSpecialistRole, SPECIALIST_ROLES, STUDIO_ROLES, type StudioRole } from '../director/agentProtocol';
import { connectionReady, DIRECTOR_TOOLS, isDirectorTool, type DirectorSkill, type ToolSettings } from '../director/capabilities';
import { groupMemberTasks, memberTaskStatus, memberWorkStatus } from './memberWork';
import type { ProjectAsset, ProjectMessage, ProjectResource, StudioEpisode } from './projectStore';
import StudioRunDetail from './StudioRunDetail';
import StudioLaneTasks from './StudioLaneTasks';
import { MemberIcon } from './StudioTeam';

function toolKind(name: string): ToolKind {
  if (name === 'web_search') return 'search';
  if (name.startsWith('read_') || name === 'list_assets' || name === 'inspect_stage') return 'read';
  return 'write';
}

function laneSummary(message: ProjectMessage) {
  if (message.handoff?.state === 'blocked') return memberWorkStatus(message, false);
  if (message.failure || message.replyStatus === 'interrupted') return '需要处理';
  if (message.replyStatus === 'stopped') return '已停止';
  if (message.proposal?.status === 'pending' || message.manuscriptProposal?.status === 'pending') return '待审阅';
  if (message.videoExport?.status === 'approval') return '等待确认导出';
  return '已交付';
}

interface SessionOutput {
  id: string;
  kind: 'manuscript' | 'script' | 'image' | 'video';
  title: string;
  meta: string;
  status?: string;
  messageId: string;
}

export default function StudioLiveSession({
  messages, episode, resources, assets, skills, disabledSkills, toolSettings, active, roundId, compact,
  selectedId, onSelect, onClose, onJumpToMessage, onViewScript, onOpenResources, onStop, restoreFocus, renderWork,
}: {
  messages: ProjectMessage[];
  episode: StudioEpisode;
  resources: ProjectResource[];
  assets: ProjectAsset[];
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  toolSettings?: ToolSettings;
  active: boolean;
  roundId?: string;
  compact: boolean;
  selectedId?: string;
  onSelect(id?: string): void;
  onClose(): void;
  onJumpToMessage(messageId: string): void;
  onViewScript(): void;
  onOpenResources(tab?: 'manuscripts' | 'research' | 'media'): void;
  onStop(): void;
  restoreFocus(): void;
  renderWork(message: ProjectMessage): ReactNode;
}) {
  const [view, setView] = useState<'overview' | 'run'>('overview');
  const [selectedLane, setSelectedLane] = useState('director');
  const [now, setNow] = useState(Date.now);
  const details = useRef<HTMLElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const selected = messages.find(message => message.id === selectedId && message.role === 'assistant' && isSpecialistRole(message.member));
  const selectedRound = selected?.roundId;

  const { round, replies } = useMemo(() => {
    const displayedRound = selectedRound ?? roundId;
    const round = (displayedRound && messages.find(message => message.role === 'user' && message.roundId === displayedRound)) ||
      (!active ? messages.filter(message => message.role === 'user' && message.roundId).at(-1) : undefined);
    const replies = round?.roundId ? messages.filter(message => message.role === 'assistant' && message.roundId === round.roundId) : [];
    return { round, replies };
  }, [messages, active, roundId, selectedRound]);

  const runningRound = Boolean(active && roundId && roundId === round?.roundId);
  const work = useMemo(() => {
    const visible = round ? replies : messages;
    return groupMemberTasks(selected && !visible.includes(selected) ? [...visible, selected] : visible);
  }, [round, replies, messages, selected]);
  const startedAt = round?.startedAt ?? now;
  const relative = (timestamp: number) => Math.max(0, (timestamp - startedAt) / 1000);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 350);
    return () => window.clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (selectedId) setView('overview');
    else if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || view !== 'overview') return;
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, compact, view]);

  const outputs = useMemo<SessionOutput[]>(() => {
    const items: SessionOutput[] = [];
    const seen = new Set<string>();
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.proposal && !seen.has(`script:${msg.id}`)) {
        seen.add(`script:${msg.id}`);
        items.push({
          id: `script:${msg.id}`,
          kind: 'script',
          title: episode.scriptFile,
          meta: msg.proposal.checkReport ? `${msg.proposal.checkReport.checkedSteps} 步已试跑` : 'JSONL 提案',
          status: msg.proposal.status === 'applied' ? '已应用' : msg.proposal.status === 'rejected' ? '已舍弃' : '待审阅',
          messageId: msg.id,
        });
      }
      if (msg.manuscriptProposal && !seen.has(`ms:${msg.manuscriptProposal.resourceId}`)) {
        seen.add(`ms:${msg.manuscriptProposal.resourceId}`);
        const res = resources.find(item => item.id === msg.manuscriptProposal?.resourceId);
        items.push({
          id: `ms:${msg.manuscriptProposal.resourceId}`,
          kind: 'manuscript',
          title: res?.title ?? '故事原稿',
          meta: '定稿建议',
          status: msg.manuscriptProposal.status === 'saved' ? '已保存' : msg.manuscriptProposal.status === 'applied' ? '已定稿' : msg.manuscriptProposal.status === 'rejected' ? '未采用' : msg.manuscriptProposal.status === 'superseded' ? '历史原稿' : '待审阅',
          messageId: msg.id,
        });
      }
      if (msg.videoExport && !seen.has(`video:${msg.videoExport.requestId}`)) {
        seen.add(`video:${msg.videoExport.requestId}`);
        items.push({
          id: `video:${msg.videoExport.requestId}`,
          kind: 'video',
          title: `成片导出 · ${msg.videoExport.options.preset}`,
          meta: msg.videoExport.options.resolution,
          status: msg.videoExport.job?.status === 'completed' ? '已完成' : msg.videoExport.status === 'approval' ? '待确认' : '导出任务',
          messageId: msg.id,
        });
      }
      for (const tool of msg.tools ?? []) {
        const ref = tool.image?.assetRef;
        if (tool.name === 'generate_image' && tool.state === 'done' && ref && !seen.has(`img:${ref}`)) {
          seen.add(`img:${ref}`);
          const asset = assets.find(item => `asset:${item.id}` === ref);
          items.push({
            id: `img:${ref}`,
            kind: 'image',
            title: asset?.name ?? '生成图片',
            meta: 'AI 配图',
            status: '已存入素材库',
            messageId: msg.id,
          });
        }
      }
    }
    return items.slice(0, 8);
  }, [messages, episode.scriptFile, resources, assets]);

  const lanes = new Map<StudioRole, AgentLane>();
  lanes.set('director', { id: 'director', name: STUDIO_ROLES.director.name, avatar: <MemberIcon member="director" />, steps: [] });
  for (const member of SPECIALIST_ROLES) {
    const tasks = work.get(member);
    if (!tasks?.length) continue;
    const statuses = tasks.map(task => memberTaskStatus(task.attempts[0], runningRound).state);
    const activeCount = statuses.filter(status => status === 'active').length;
    const attentionCount = statuses.filter(status => status === 'attention').length;
    lanes.set(member, {
      id: member, name: STUDIO_ROLES[member].name, taskCount: tasks.length, steps: [],
      avatar: <MemberIcon member={member} working={activeCount > 0} />,
      taskStatus: [activeCount ? `${activeCount} 进行中` : '', attentionCount ? `${attentionCount} 待处理` : ''].filter(Boolean).join(' · '),
    });
  }
  for (const message of replies) {
    const member = message.member ?? 'director';
    const lane: AgentLane = lanes.get(member) ?? { id: member, name: STUDIO_ROLES[member].name, avatar: <MemberIcon member={member} />, steps: [] };
    const running = runningRound && message.replyStatus === 'streaming';
    if (message.startedAt === undefined) continue;
    const steps: AgentStep[] = (message.tools ?? []).flatMap(tool => {
      if (tool.startedAt === undefined) return [];
      return [{
        id: `${message.id}:${tool.id}`, tool: toolKind(tool.name),
        label: isDirectorTool(tool.name) ? DIRECTOR_TOOLS[tool.name].name : '读取角色技能',
        start: relative(tool.startedAt), end: tool.endedAt ? relative(tool.endedAt) : running ? undefined : relative(message.endedAt ?? tool.startedAt),
        result: tool.detail,
      }];
    });
    const start = relative(message.startedAt);
    const firstTool = steps[0]?.start;
    const end = firstTool ?? (running ? undefined : relative(message.endedAt ?? message.startedAt));
    lane.steps.push({ id: message.id, tool: member === 'director' ? 'think' : 'write', label: message.task ?? (message.receives?.length ? '整理成员交付' : '处理群主消息'),
      start, end: end === undefined ? undefined : Math.max(start + 0.001, end) }, ...steps);
    lane.summary = running ? undefined : laneSummary(message);
    lanes.set(member, lane);
  }
  const elapsed = runningRound ? relative(Math.max(now, Date.now())) : Math.max(0.01, ...replies.map(message => relative(message.endedAt ?? message.startedAt ?? startedAt)));
  const blocked = replies.some(message => message.videoExport?.status === 'approval' || message.proposal?.status === 'pending' || message.manuscriptProposal?.status === 'pending');
  const failed = replies.at(-1)?.failure || replies.at(-1)?.replyStatus === 'interrupted';
  const stopped = replies.some(message => message.replyStatus === 'stopped');
  const status = runningRound ? `运行中 · ${elapsed.toFixed(1)} 秒` : blocked ? '等待群主确认' : stopped ? '本轮已停止' : failed ? '本轮需要处理' : '本轮已结束';
  const selectedManuscript = resources.find(item => item.kind === 'manuscript' && item.id === episode.selectedManuscriptId);
  const researchCount = resources.filter(item => item.kind === 'research').length;
  const enabledSkills = skills.filter(item => !disabledSkills.includes(item.id));
  const enabledServices = (['web_search', 'generate_image'] as const).filter(id =>
    toolSettings && !toolSettings.disabled.includes(id) && connectionReady(toolSettings, id));

  const heading = <header className="studio-live-heading">
    <div className="studio-live-heading-title">
      <Activity size={15} aria-hidden="true" />
      {compact ? <DialogTitle>会话工作台</DialogTitle> : <h2>会话工作台</h2>}
    </div>
    <Button variant="ghost" size="icon-sm" aria-label="关闭会话工作台" onClick={() => { onClose(); if (!compact) restoreFocus(); }}><X size={16} /></Button>
  </header>;

  const body = <div className="studio-live-scroll" data-view={view} ref={scrollArea}>
    <div className="studio-run-switch" role="group" aria-label="会话工作台视图">
      <Button size="xs" variant="ghost" aria-pressed={view === 'overview'} onClick={() => setView('overview')}><Layers size={13} />概览</Button>
      <Button size="xs" variant="ghost" aria-pressed={view === 'run'} onClick={() => { if (selectedId) onSelect(); setView('run'); }}><Activity size={13} />运行详情</Button>
    </div>
    {view === 'run' ? <StudioRunDetail messages={messages} activeRoundId={roundId} active={active} now={now} onStop={onStop} /> : <>
    <details className="studio-inspector-group" open>
      <summary><ChevronDown size={14} /><span>协作进度</span>{runningRound && <small className="studio-inspector-live-tag">进行中</small>}</summary>
      <div className="studio-inspector-body">
        {lanes.size > 1 || lanes.get('director')?.steps.length ? <AIAgentLanes className="studio-live-lanes"
          lanes={[...lanes.values()]} elapsed={elapsed} liveLabel={status} selectedLaneId={selected?.member ?? selectedLane}
          onLaneSelect={id => { setSelectedLane(id); if (selectedId) onSelect(); }}
          renderLaneContent={lane => {
            if (!isSpecialistRole(lane.id)) return undefined;
            const tasks = work.get(lane.id);
            return <>
              {tasks?.length ? <div hidden={Boolean(selected)}>
                <StudioLaneTasks key={`${round?.roundId ?? ''}:${lane.id}`} name={lane.name} tasks={tasks} running={runningRound} onSelect={onSelect} />
              </div> : null}
              {selected && <div className="studio-lane-work">
                <Button variant="ghost" size="sm" className="studio-work-back" onClick={() => {
                  setSelectedLane(lane.id);
                  onSelect();
                  scrollArea.current?.querySelector<HTMLButtonElement>(`[data-agent-lane="${lane.id}"]`)?.focus({ preventScroll: true });
                }}><ArrowLeft size={14} /> 返回{lane.name}的派工记录</Button>
                <article className="studio-work-details" aria-label="成员工作详情" tabIndex={-1} ref={details}>{renderWork(selected)}</article>
              </div>}
            </>;
          }} /> :
            <p className="studio-live-empty" role="status">{active ? '正在连接导演…' : '群聊派工或工具调用后，会在这里展示实时进度。'}</p>}
      </div>
    </details>

    <details className="studio-inspector-group" open>
      <summary><ChevronDown size={14} /><span>本轮产出</span><small>{outputs.length}</small></summary>
      <div className="studio-inspector-body">
        {outputs.length > 0 ? <ul className="studio-inspector-outputs">
          {outputs.map(item => {
            const Icon = item.kind === 'script' ? CodeXml : item.kind === 'manuscript' ? FileText : item.kind === 'image' ? ImageIcon : Film;
            return <li key={item.id}>
              <Button variant="ghost" className="studio-inspector-output-row" onClick={() => {
                if (item.kind === 'script' && item.status === '已应用') onViewScript();
                else onJumpToMessage(item.messageId);
              }}>
                <span className="studio-inspector-output-icon" data-kind={item.kind}><Icon size={15} /></span>
                <span className="studio-inspector-output-copy">
                  <strong title={item.title}>{item.title}</strong>
                  <small>{item.meta}</small>
                </span>
                {item.status && <span className="studio-inspector-output-state">{item.status}</span>}
              </Button>
            </li>;
          })}
        </ul> : <p className="studio-live-empty">本对话生成的原稿、剧本提案和图片会集中收纳在这里。</p>}
      </div>
    </details>

    <details className="studio-inspector-group" open>
      <summary><ChevronDown size={14} /><span>会话上下文</span></summary>
      <div className="studio-inspector-body">
        <dl className="studio-inspector-context">
          <div>
            <dt><Clapperboard size={13} /> 当前剧集</dt>
            <dd title={episode.title}>第 {episode.number} 集 · {episode.script.trim() ? '已有 JSONL' : '待编排'}</dd>
          </div>
          <div>
            <dt><CheckCircle2 size={13} /> 故事定稿</dt>
            <dd title={selectedManuscript?.title}>{selectedManuscript ? selectedManuscript.title : '未选定稿'}</dd>
          </div>
          <div>
            <dt><FolderOpen size={13} /> 项目资源</dt>
            <dd><Button variant="ghost" size="xs" className="studio-inspector-inline-link" onClick={() => onOpenResources('media')}>
              <Layers size={12} /> {assets.length} 素材 · {researchCount} 资料
            </Button></dd>
          </div>
          <div>
            <dt><BookOpen size={13} /> 启用技能</dt>
            <dd>{enabledSkills.length} 项可用</dd>
          </div>
          <div>
            <dt><Wrench size={13} /> 外部服务</dt>
            <dd>{enabledServices.length ? enabledServices.map(id => DIRECTOR_TOOLS[id].name).join('、') : '仅内置工具'}</dd>
          </div>
        </dl>
        {enabledServices.includes('web_search') && <p className="studio-inspector-footnote"><Globe2 size={12} /> 已接入联网搜索与素材检索</p>}
      </div>
    </details>
    </>}
  </div>;

  if (!compact) return <aside className="studio-live-panel" data-view={view} aria-label="会话工作台">{heading}{body}</aside>;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-live-panel studio-live-drawer" showCloseButton={false} aria-describedby={undefined}
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
      {heading}{body}
    </DialogContent>
  </Dialog>;
}
