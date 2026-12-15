import type { StudioRole } from '../../../director/agentProtocol';
import type { ProjectToolCall } from '../../projectStore';
import type { DirectorRunProgress } from '../../useDirectorRuns';

export interface ComposerActivity {
  phase: 'idle' | 'waiting' | 'thinking' | 'tool' | 'approval' | 'replying';
  role?: StudioRole;
  label?: string;
  tool?: string;
}

/** Only foreground work drives the rim. A delegation stays open while the specialist works. */
export function composerActivity(run: DirectorRunProgress | undefined, approvalTasks: readonly string[], waitingForApproval: boolean): ComposerActivity {
  if (!run || run.error) return { phase: 'idle' };
  if (run.compacting) return { phase: 'tool', role: 'director', label: '正在整理上下文' };

  let latest = -1;
  let hasReply = false;
  let activity: ComposerActivity = { phase: 'waiting', role: 'director', label: '等待回复' };
  for (const message of run.liveMessages?.values() ?? []) {
    if (message.role !== 'assistant') continue;
    hasReply = true;
    if (message.replyStatus !== 'streaming' || message.failure) continue;
    const role = message.member ?? 'director';
    if (approvalTasks.includes(message.id)) return { phase: 'approval', role, label: '等待确认' };
    let tool: ProjectToolCall | undefined;
    for (const item of message.tools ?? []) {
      if (item.state === 'running' && (!tool || (item.startedAt ?? 0) >= (tool.startedAt ?? 0))) tool = item;
    }
    const time = tool?.startedAt ?? message.startedAt ?? 0;
    if (time < latest) continue;
    latest = time;
    if (tool) activity = { phase: 'tool', role, tool: tool.name };
    else if (message.text && message.assignedBy !== 'director') activity = { phase: 'replying', role, label: '正在回复' };
    else if (message.thoughts?.length) activity = { phase: 'thinking', role, label: '正在思考' };
    else activity = { phase: 'waiting', role, label: message.assignedBy === 'director' ? '正在协作' : '等待回复' };
  }
  if (waitingForApproval) return { phase: 'approval', role: activity.role, label: '等待确认' };
  if (run.stageCheck && (!activity.tool || activity.tool === 'test_scene')) return { phase: 'tool', role: activity.role, label: '正在试跑' };
  // During persistence the last message has closed. Do not flash back to 'waiting'.
  if (latest < 0 && hasReply) return { phase: 'idle', label: '正在保存对话' };
  return activity;
}
