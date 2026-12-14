import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { listRecoveryRuns } from './runRecovery';
import { RUN_CHANGED } from './runFence';
import { RUN_STAGE_LABELS,type RecoveryRun } from '../director/recoveryProtocol';
import { StatusIsland, type IslandTask } from '@/components/kokonutui/status-island';
import type { ExportJobState } from '../director/stageApi';
import { EXPORT_PATH, exportMedia } from '../director/stageApi';
import type { ProjectVideoExport, StudioChatSummary } from './projectStore';
import { exportLabel, renderProgress, exportActive, exportApiRequest, exportErrorStatus, exportSize } from './videoExportClient';

// The island shows the last item. Keep immediate feedback visible above background work.
const priority: Record<IslandTask['status'], number> = {
  cancelled: 0, done: 1, paused: 2, running: 3, error: 4, waiting: 5,
};

function download(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = '';
  anchor.click();
}

function jobTask(id: string, job: ExportJobState, actions: { cancel(): void; release(): void }): IslandTask {
  const running = exportActive(job);
  const ready = job.status === 'completed';
  return {
    id, status: running ? 'running' : job.status === 'failed' ? 'error' : ready ? 'done' : 'cancelled',
    label: exportLabel(job),
    detail: job.status === 'failed' ? job.message : [job.title, job.mix && `${job.mix.durationMs / 1000} 秒`, job.frames && `${job.frames.durationMs / 1000} 秒`,
      ready && job.sizeBytes !== undefined && exportSize(job.sizeBytes)].filter(Boolean).join(' · '),
    progress: renderProgress(job)?.fraction,
    persistent: ready,
    action: ready ? { label: `下载 ${exportMedia(job).label}`, onClick: () => download(`${EXPORT_PATH}/${job.id}/file`) } : undefined,
    secondaryAction: running ? { label: '取消', onClick: actions.cancel }
      : ready ? { label: job.format === 'wav' ? '清理音频' : '清理成片', onClick: actions.release } : undefined,
  };
}

/** Active chat exports remain visible when their conversation card isn't mounted. */
function useChatJobs(chats: StudioChatSummary[], enabled: boolean) {
  const [jobs, setJobs] = useState<Record<string, ExportJobState | null>>({});
  const ids = new Set<string>();
  const now = Date.now();
  for (const chat of chats) for (const record of chat.videoExports ?? []) {
    if (record.status !== 'submitted' || !record.job) continue;
    const { job } = record;
    if (exportActive(job) || job.status === 'completed' && (job.expiresAt ?? Infinity) > now) ids.add(job.id);
  }
  const query = enabled ? [...ids].sort().join(',') : '';
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const requested = query.split(',');
    let remaining = requested;
    let timer: number | undefined;
    async function poll() {
      const updates = await Promise.all(remaining.map(async id => {
        try { return [id, await exportApiRequest<ExportJobState>(`${EXPORT_PATH}/${id}`, { signal: controller.signal })] as const; }
        catch (error) { return [id, exportErrorStatus(error) === 404 ? null : undefined] as const; }
      }));
      if (controller.signal.aborted) return;
      setJobs(previous => {
        const next = { ...previous };
        for (const [id, job] of updates) if (job !== undefined) next[id] = job;
        return next;
      });
      remaining = updates.filter(([, job]) => job === undefined || job !== null && (exportActive(job) || job.status === 'completed'))
        .map(([id]) => id);
      if (remaining.length) {
        const active = updates.some(([, job]) => job === undefined || job && exportActive(job));
        const expiry = Math.min(...updates.map(([, job]) => job?.expiresAt ?? Infinity));
        const delay = active ? 1100 : Math.max(1000, Math.min(20_000, expiry - Date.now()));
        timer = window.setTimeout(poll, delay);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query]);
  return jobs;
}

export default function StudioActivity({ mobileAnchor, tasks, notices, onDismiss, exports, chats, currentChatId, monitorChatExports, isSubmitting, openChat, updateChatExport, notify }: {
  mobileAnchor: HTMLDivElement | null;
  tasks: IslandTask[];
  notices: IslandTask[];
  onDismiss(id: string): void;
  exports: { format: string; job: ExportJobState | null; starting: boolean; error: string; cancel(): Promise<unknown>; release(): Promise<unknown>; dismiss(): void }[];
  chats: StudioChatSummary[];
  currentChatId?: string;
  monitorChatExports: boolean;
  isSubmitting(chatId: string, requestId: string): boolean;
  openChat(chat: StudioChatSummary): void;
  updateChatExport(chat: StudioChatSummary, requestId: string, patch: Partial<ProjectVideoExport>): Promise<unknown>;
  notify(message: string, status?: IslandTask['status']): void;
}) {
  const jobs = useChatJobs(chats, monitorChatExports);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState(false);
  const [recoveries,setRecoveries]=useState<RecoveryRun[]>([]);
  const recoveryKey=chats.map(chat=>`${chat.id}:${chat.updatedAt}`).join(',');
  useEffect(()=>{
    let live=true;
    const update=()=>{void Promise.all([...new Set(chats.map(chat=>chat.projectId))].map(project=>listRecoveryRuns(project))).then(groups=>{if(live)setRecoveries(groups.flat());},()=>{});};
    update();window.addEventListener(RUN_CHANGED,update);
    return()=>{live=false;window.removeEventListener(RUN_CHANGED,update);};
  },[recoveryKey]);
  const all = [...tasks];
  for (const record of recoveries) {
    if (record.chatId === currentChatId || !['paused', 'failed', 'waiting_approval'].includes(record.status)) continue;
    const chat = chats.find(item => item.id === record.chatId);
    const stage = RUN_STAGE_LABELS[record.lastCompletedStage];
    if (!chat || !stage) continue;
    const status = record.status === 'failed' ? 'error' : record.status === 'waiting_approval' ? 'waiting' : 'paused';
    all.push({ id: `recovery:${record.id}`, status, persistent: true,
      label: status === 'waiting' ? '制作待确认' : status === 'error' ? '制作中断，可继续' : '制作可继续',
      detail: `${chat.title} · ${stage}`, action: { label: '打开任务', onClick: () => openChat(chat) } });
  }
  for (const task of exports) {
    const { format, starting, job, error } = task;
    if (starting) all.push({ id: `${format}-submit`, label: `正在提交 ${format.toUpperCase()}`, status: 'running' });
    if (job) all.push(jobTask(`${format}:${job.id}`, job, {
      cancel: () => { void task.cancel(); },
      release: () => { void task.release(); },
    }));
    if (error) all.push({ id: `${format}-error:${job?.id ?? ''}:${error}`, label: `${format.toUpperCase()} 导出失败`, status: 'error', detail: error });
  }
  for (const chat of chats) for (const record of chat.videoExports ?? []) {
    const submitting = record.status === 'submitting' && isSubmitting(chat.id, record.requestId);
    if (record.status === 'approval' || record.status === 'submitting' && !submitting) {
      all.push({ id: `chat-export-approval:${record.requestId}`, status: 'waiting', persistent: true,
        label: '导出待确认', detail: chat.title, action: { label: '打开对话', onClick: () => openChat(chat) } });
    }
    if (submitting) all.push({ id: `chat-export:${record.requestId}`, status: 'running', label: '正在提交对话导出', detail: chat.title });
    if (record.status === 'failed') all.push({ id: `chat-export:${record.requestId}`, status: 'error', label: '导出失败', detail: record.error,
      action: { label: '打开对话', onClick: () => openChat(chat) } });
    if (record.status !== 'submitted' || !record.job) continue;
    const latest = jobs[record.job.id];
    const job = (exportActive(record.job) || record.job.status === 'completed') && latest !== undefined ? latest : record.job;
    if (!job || (job.expiresAt ?? Infinity) <= Date.now()) continue;
    const jobId = job.id;
    const requestId = record.requestId;
    async function cancel() {
      try {
        const result = await exportApiRequest<ExportJobState>(`${EXPORT_PATH}/${jobId}`, { method: 'DELETE' });
        if (!exportActive(result)) await updateChatExport(chat, requestId, { job: result });
      } catch (error) { notify(error instanceof Error ? error.message : '取消导出失败', 'error'); }
    }
    async function release() {
      try {
        await exportApiRequest(`${EXPORT_PATH}/${jobId}`, { method: 'DELETE' });
        await updateChatExport(chat, requestId, { status: 'released' });
        notify('已清理服务器成片');
      } catch (error) { notify(error instanceof Error ? error.message : '清理成片失败', 'error'); }
    }
    all.push(jobTask(`chat-export:${record.requestId}`, job, { cancel: () => void cancel(), release: () => void release() }));
  }
  const ordered = all.sort((a, b) => priority[a.status] - priority[b.status]).concat(notices);
  const visible = ordered.filter(task => task.status === 'running' || !dismissed.has(`${task.status}:${task.id}`));
  function dismiss(id: string) {
    const item = visible.find(task => task.id === id);
    if (!item || item.status === 'running' || item.dismissible === false) return;
    if (notices.some(notice => notice.id === id)) onDismiss(id);
    else {
      for (const task of exports) {
        if (id === `${task.format}:${task.job?.id}` || id.startsWith(`${task.format}-error:`) && !task.job) task.dismiss();
      }
      setDismissed(previous => new Set([...Array.from(previous).slice(-127), `${item.status}:${id}`]));
    }
  }

  if (mobileAnchor) return createPortal(<StatusIsland compact tasks={visible} onDismiss={dismiss} dismissAfter={6500} />, mobileAnchor);

  return createPortal(<div className="studio-activity" data-visible={visible.length > 0} data-collapsed={collapsed}>
    <StatusIsland collapsed={collapsed} onCollapsedChange={setCollapsed} tasks={visible} onDismiss={dismiss} dismissAfter={3800} />
  </div>,document.body);
}
