import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import AIAgentLanes, { type AgentLane, type AgentStep, type ToolKind } from '@/components/kokonutui/ai-agent-lanes';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { isSpecialistRole, STUDIO_ROLES, type StudioRole } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, isDirectorTool } from '../director/capabilities';
import { memberWorkStatus } from './memberWork';
import type { ProjectMessage } from './projectStore';
import { MemberIcon } from './StudioTeam';

function toolKind(name: string): ToolKind {
  if (name === 'web_search') return 'search';
  if (name.startsWith('read_') || name === 'list_assets' || name === 'inspect_stage') return 'read';
  return 'write';
}

function laneSummary(message: ProjectMessage) {
  if (message.failure || message.replyStatus === 'interrupted') return '需要处理';
  if (message.replyStatus === 'stopped') return '已停止';
  if (message.proposal?.status === 'pending' || message.manuscriptProposal?.status === 'pending') return '待审阅';
  if (message.videoExport?.status === 'approval') return '等待确认导出';
  return '已交付';
}

export default function StudioLiveSession({ messages, active, roundId, compact, selectedId, onSelect, onClose, restoreFocus, renderWork }: {
  messages: ProjectMessage[];
  active: boolean;
  roundId?: string;
  compact: boolean;
  selectedId?: string;
  onSelect(id?: string): void;
  onClose(): void;
  restoreFocus(): void;
  renderWork(message: ProjectMessage): ReactNode;
}) {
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
  const startedAt = round?.startedAt ?? now;
  const relative = (timestamp: number) => Math.max(0, (timestamp - startedAt) / 1000);

  useEffect(() => {
    if (!runningRound) return;
    const timer = window.setInterval(() => setNow(Date.now()), 350);
    return () => window.clearInterval(timer);
  }, [runningRound]);

  useEffect(() => {
    if (!selectedId) { if (scrollArea.current) scrollArea.current.scrollTop = 0; return; }
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, compact]);

  const lanes = new Map<StudioRole, AgentLane>();
  lanes.set('director', { id: 'director', name: STUDIO_ROLES.director.name, avatar: <MemberIcon member="director" />, steps: [] });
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
  const work = (round ? replies : messages).filter(message => message.role === 'assistant' && isSpecialistRole(message.member));
  if (selected && !work.some(message => message.id === selected.id)) work.unshift(selected);
  const heading = <header className="studio-live-heading">{compact ? <DialogTitle>成员工作</DialogTitle> : <h2>成员工作</h2>}
    <Button variant="ghost" size="icon-sm" aria-label="关闭成员工作" onClick={() => { onClose(); if (!compact) restoreFocus(); }}><X size={17} /></Button>
  </header>;
  const body = <div className="studio-live-scroll" ref={scrollArea}>
    {selected && <Button variant="ghost" size="sm" className="studio-work-back" onClick={() => onSelect()}>查看当前轮</Button>}
    {work.length > 0 && <div className="studio-work-switch" role="group" aria-label="成员记录">
      {work.map(message => {
        const member = message.member;
        if (!isSpecialistRole(member)) return null;
        const running = runningRound && message.replyStatus === 'streaming';
        const label = `${STUDIO_ROLES[member].name} · ${message.task || memberWorkStatus(message, running)}`;
        return <Button key={message.id} size="sm" variant="ghost" title={label} aria-pressed={message.id === selectedId} onClick={() => onSelect(message.id)}>
          <MemberIcon member={member} working={running} /><span>{label}</span>
        </Button>;
      })}
    </div>}
    {selected ? <article className="studio-work-details" aria-label="成员工作详情" tabIndex={-1} ref={details}>{renderWork(selected)}</article> :
      lanes.size > 1 || lanes.get('director')?.steps.length ? <AIAgentLanes className="studio-live-lanes" lanes={[...lanes.values()]} elapsed={elapsed} liveLabel={status} /> :
        <p className="studio-live-empty" role="status">{active ? '正在连接导演' : '群聊派工后可在这里查看进度'}</p>}
  </div>;

  if (!compact) return <aside className="studio-live-panel" aria-label="成员工作">{heading}{body}</aside>;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-live-panel studio-live-drawer" showCloseButton={false} aria-describedby={undefined}
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
      {heading}{body}
    </DialogContent>
  </Dialog>;
}
