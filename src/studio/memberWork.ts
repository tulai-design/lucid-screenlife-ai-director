import type { ProjectMessage } from './projectStore';
import { diagnosticSummary } from './diagnosticPresentation';
import { isSpecialistRole, type SpecialistRole } from '../director/agentProtocol';

export function memberWorkStatus(message: ProjectMessage, running: boolean) {
  if (running) return message.assignedBy === 'owner' ? '收到你的点名' : '正在处理派工';
  if (message.replyStatus === 'paused') return '已暂停';
  if (message.replyStatus === 'stopped') return '已停止';
  if (message.replyStatus === 'interrupted' || message.replyStatus === 'streaming') return '回复中断';
  if (message.handoff?.outcome?.status === 'REVISE') return '待返修';
  if (message.failure || message.handoff?.state === 'blocked') return '需要处理';
  return '已汇报';
}

export function memberTaskStatus(message: ProjectMessage, runningRound: boolean) {
  const running = runningRound && message.replyStatus === 'streaming';
  const label = memberWorkStatus(message, running);
  const state = running ? 'active' : label === '已汇报' || label === '已停止' ? 'finished' : 'attention';
  return { label, state } as const;
}

export interface MemberTask {
  id: string;
  attempts: ProjectMessage[];
}

export function groupMemberTasks(messages: ProjectMessage[]) {
  const byRole = new Map<SpecialistRole, Map<string, ProjectMessage[]>>();
  for (const message of messages) {
    if (message.role !== 'assistant' || !isSpecialistRole(message.member)) continue;
    const id = message.handoff?.envelope.taskId ?? message.id;
    const byTask = byRole.get(message.member) ?? new Map<string, ProjectMessage[]>();
    const attempts = byTask.get(id) ?? [];
    attempts.push(message);
    byTask.set(id, attempts);
    byRole.set(message.member, byTask);
  }
  return new Map([...byRole].map(([role, tasks]) => [role, [...tasks].map(([id, attempts]): MemberTask => ({
    id, attempts: attempts.reverse().sort((a, b) => (b.handoff?.envelope.attempt ?? 0) - (a.handoff?.envelope.attempt ?? 0)),
  }))]));
}

export function summarizeMemberWork(message: ProjectMessage) {
  if (message.failure) return { text: diagnosticSummary(message.failure), excerpt: true };
  const source = message.text;
  const prose = source.replace(/^[ \t]*```[^\n]*\n[\s\S]*?(?:^[ \t]*```[^\n]*|(?![\s\S]))/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+)/gm, '')
    .replace(/\*\*|__|`/g, '').trim();
  const limit = 140;
  const parts = Array.from(prose);
  if (parts.length > limit) return { text: `${parts.slice(0, limit).join('').trimEnd()}…`, excerpt: true };
  if (prose) return { text: prose, excerpt: prose !== source.trim() };
  if (source.trim()) return { text: '已交付内容，可在工作详情中查看。', excerpt: true };
  const result = message.tools?.filter(tool => tool.state === 'done' && tool.detail).at(-1)?.detail;
  return { text: result ?? '', excerpt: false };
}

/** Only coalesce consecutive internal handoffs. All user requests, decisions and failures stay in place. */
export function collaborationGroups(messages: ProjectMessage[], reserved: ReadonlySet<string>) {
  const groups = new Map<string, ProjectMessage[]>();
  const grouped = new Set<string>();
  let batch: ProjectMessage[] = [];
  for (const row of messages) {
    if (!row.roundId || row.role !== 'assistant' || row.assignedBy !== 'director' || !isSpecialistRole(row.member) ||
      reserved.has(row.id) || row.replyStatus || row.failure || !row.text.trim() || row.designPlan || row.manuscriptProposal ||
      row.proposal || row.videoExport || row.attachments?.length || row.artifactDeliveries?.length || row.citationSources?.length ||
      row.workspaceDeletions?.length || row.createdEpisodes?.length || row.publicationLinks?.length || row.bibleProposals?.length ||
      row.tools?.some(t => t.state !== 'done' || t.media || t.image || t.stageCheck || t.sources?.length) || memberWorkStatus(row, false) !== '已汇报') {
      batch = [];
      continue;
    }
    if (batch[0]?.roundId !== row.roundId) batch = [];
    batch.push(row);
    if (batch.length === 2) groups.set(batch[0].id, batch);
    if (batch.length >= 2) grouped.add(row.id);
  }
  return { groups, grouped };
}
