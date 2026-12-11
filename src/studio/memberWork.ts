import type { ProjectMessage } from './projectStore';
import { diagnosticSummary } from './diagnosticPresentation';

export function memberWorkStatus(message: ProjectMessage, running: boolean) {
  if (running) return message.assignedBy === 'owner' ? '收到你的点名' : '正在处理派工';
  if (message.replyStatus === 'stopped') return '已停止';
  if (message.replyStatus === 'interrupted' || message.replyStatus === 'streaming') return '回复中断';
  if (message.handoff?.outcome?.status === 'REVISE') return '待返修';
  if (message.failure || message.handoff?.state === 'blocked') return '需要处理';
  return '已汇报';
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
