import type { ProjectMessage } from './projectStore';

export function memberWorkStatus(message: ProjectMessage, running: boolean) {
  if (running) return message.assignedBy === 'owner' ? '收到你的点名' : '正在处理派工';
  if (message.replyStatus === 'stopped') return '已停止';
  if (message.replyStatus === 'interrupted' || message.replyStatus === 'streaming') return '回复中断';
  if (message.failure) return '需要处理';
  return '已汇报';
}

export function summarizeMemberWork(message: ProjectMessage, running: boolean) {
  const source = running ? message.task : message.failure || message.text || message.task;
  if (!source) return;
  const text = source.slice(0, 640).replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(text);
  return chars.length > 96 ? `${chars.slice(0, 96).join('')}…` : text || message.task;
}
