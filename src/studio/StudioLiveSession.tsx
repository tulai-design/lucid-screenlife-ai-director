import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import AIAgentLanes, { type AgentLane, type AgentStep, type ToolKind } from '@/components/kokonutui/ai-agent-lanes';
import { Button } from '@/components/ui/button';
import { STUDIO_ROLES, type StudioRole } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, isDirectorTool } from '../director/capabilities';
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

export default function StudioLiveSession({ messages, active, roundId, compact, onClose }: {
  messages: ProjectMessage[];
  active: boolean;
  roundId?: string;
  compact: boolean;
  onClose(): void;
}) {
  const [now, setNow] = useState(Date.now);
  const { round, replies } = useMemo(() => {
    const round = active ? messages.find(message => message.id === roundId)
      : messages.filter(message => message.role === 'user' && message.roundId).at(-1);
    const replies = round?.roundId ? messages.filter(message => message.role === 'assistant' && message.roundId === round.roundId && message.startedAt) : [];
    return { round, replies };
  }, [messages, active, roundId]);
  const startedAt = round?.startedAt ?? now;
  const relative = (timestamp: number) => Math.max(0, (timestamp - startedAt) / 1000);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 350);
    return () => window.clearInterval(timer);
  }, [active]);

  const lanes = new Map<StudioRole, AgentLane>();
  lanes.set('director', { id: 'director', name: STUDIO_ROLES.director.name, avatar: <MemberIcon member="director" />, steps: [] });
  for (const message of replies) {
    const member = message.member ?? 'director';
    const lane: AgentLane = lanes.get(member) ?? { id: member, name: STUDIO_ROLES[member].name, avatar: <MemberIcon member={member} />, steps: [] };
    const running = active && message.replyStatus === 'streaming';
    const steps: AgentStep[] = (message.tools ?? []).flatMap(tool => {
      if (tool.startedAt === undefined) return [];
      return [{
        id: `${message.id}:${tool.id}`, tool: toolKind(tool.name),
        label: isDirectorTool(tool.name) ? DIRECTOR_TOOLS[tool.name].name : '读取角色技能',
        start: relative(tool.startedAt), end: tool.endedAt ? relative(tool.endedAt) : running ? undefined : relative(message.endedAt ?? tool.startedAt),
        result: tool.detail,
      }];
    });
    const start = relative(message.startedAt!);
    const firstTool = steps[0]?.start;
    const end = firstTool ?? (running ? undefined : relative(message.endedAt ?? message.startedAt!));
    lane.steps.push({ id: message.id, tool: member === 'director' ? 'think' : 'write', label: message.task ?? (message.receives?.length ? '整理成员交付' : '处理群主消息'),
      start, end: end === undefined ? undefined : Math.max(start + 0.001, end) }, ...steps);
    lane.summary = running ? undefined : laneSummary(message);
    lanes.set(member, lane);
  }
  const elapsed = active ? relative(Math.max(now, Date.now())) : Math.max(0.01, ...replies.map(message => relative(message.endedAt ?? message.startedAt!)));
  const blocked = replies.some(message => message.videoExport?.status === 'approval' || message.proposal?.status === 'pending' || message.manuscriptProposal?.status === 'pending');
  const failed = replies.at(-1)?.failure || replies.at(-1)?.replyStatus === 'interrupted';
  const stopped = replies.some(message => message.replyStatus === 'stopped');
  const status = active ? `运行中 · ${elapsed.toFixed(1)} 秒` : blocked ? '等待群主确认' : stopped ? '本轮已停止' : failed ? '本轮需要处理' : '本轮已结束';
  const body = replies.length ? <AIAgentLanes className="studio-live-lanes" lanes={[...lanes.values()]} elapsed={elapsed} liveLabel={status} />
    : <p className="studio-live-empty" role="status">{active ? '正在连接导演' : '发送消息后可在这里查看进度'}</p>;

  return <aside className={compact ? 'studio-live-panel studio-live-overlay' : 'studio-live-panel'} aria-label="本轮进度">
    <header className="studio-live-heading"><h2>本轮进度</h2>
      <Button variant="ghost" size="icon-sm" aria-label="关闭本轮进度" onClick={onClose}><X size={17} /></Button>
    </header>
    {body}
    {[...lanes.values()].some(lane => lane.summary) && <ul className="studio-live-deliveries" aria-label="成员交付状态">
      {[...lanes.values()].filter(lane => lane.summary).map(lane => <li key={lane.id}>
        <span>{lane.name}</span><small>{lane.summary}</small>
      </li>)}
    </ul>}
  </aside>;
}
