import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { listRecoveryRuns } from './runRecovery';
import { RUN_CHANGED } from './runFence';
import { RUN_STAGE_LABELS,type RecoveryRun } from '../director/recoveryProtocol';
import { StatusIsland, type IslandTask } from '@/components/kokonutui/status-island';
import type { ExportJobState } from '../director/stageApi';
import { EXPORT_PATH, exportMedia } from '../director/stageApi';
import type { ProjectVideoExport, StudioChatSummary } from './projectStore';
import { exportLabel, renderProgress, exportActive, exportApiRequest, exportErrorStatus, exportSize } from './videoExportClient';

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
    id, status: running ? 'running' : job.status === 'failed' ? 'error' : 'done',
    label: exportLabel(job),
    detail: job.status === 'failed' ? job.message : [job.title, job.mix && `${job.mix.durationMs / 1000} 秒`, job.frames && `${job.frames.durationMs / 1000} 秒`,
      ready && job.sizeBytes !== undefined && exportSize(job.sizeBytes)].filter(Boolean).join(' · '),
    progress: renderProgress(job)?.fraction,
    persistent: ready,
    action: running ? { label: '取消', onClick: actions.cancel }
      : ready ? { label: `下载 ${exportMedia(job).label}`, onClick: () => download(`${EXPORT_PATH}/${job.id}/file`) } : undefined,
    secondaryAction: ready ? { label: job.format === 'wav' ? '清理音频' : '清理成片', onClick: actions.release } : undefined,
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
  for(const record of recoveries.filter(record=>record.chatId!==currentChatId&&['paused','failed','waiting_approval'].includes(record.status))){
    const chat=chats.find(chat=>chat.id===record.chatId);
    if(chat && RUN_STAGE_LABELS[record.lastCompletedStage])all.push({id:`recovery:${record.id}`,status:record.status==='failed'?'error':'done',persistent:true,
      label:record.status==='waiting_approval'?'制作待确认':'制作可继续',detail:`${chat.title} · ${RUN_STAGE_LABELS[record.lastCompletedStage]}`,
      action:{label:'打开任务',onClick:()=>openChat(chat)}});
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
      all.push({ id: `chat-export-approval:${record.requestId}`, status: 'done', persistent: true,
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
  const ordered = [...all.filter(task => task.status === 'done'), ...all.filter(task => task.status === 'running'),
    ...all.filter(task => task.status === 'error'), ...notices];
  const visible = ordered.filter(task => task.status === 'running' || !dismissed.has(task.id));
  function dismiss(id: string) {
    if (notices.some(notice => notice.id === id)) onDismiss(id);
    else {
      for (const task of exports) {
        if (id === `${task.format}:${task.job?.id}` || id.startsWith(`${task.format}-error:`) && !task.job) task.dismiss();
      }
      setDismissed(previous => new Set([...Array.from(previous).slice(-127), id]));
    }
  }

  if (mobileAnchor) return createPortal(<StatusIsland compact tasks={visible} onDismiss={dismiss} dismissAfter={6500} />, mobileAnchor);

  return createPortal(<div className="studio-activity" data-visible={visible.length > 0} data-collapsed={collapsed}>
    <div hidden={collapsed} className="studio-activity-expanded">
      <StatusIsland className="studio-activity-island" tasks={visible} onDismiss={dismiss} dismissAfter={3800} />
      {visible.length > 0 && <Button variant="ghost" size="icon-sm" className="studio-activity-collapse" aria-label="收起通知与任务" title="收起通知与任务" onClick={() => setCollapsed(true)}><ChevronDown size={15} /></Button>}
    </div>
    {collapsed && visible.length > 0 && <Button variant="secondary" className="studio-activity-compact" aria-label={`展开通知与任务（${visible.length} 项）`} title="展开通知与任务" onClick={() => setCollapsed(false)}>
      <Bell size={15} /><span>{visible.length}</span>{visible.some(task => task.status === 'error') && <i aria-label="有失败任务" />}
    </Button>}
  </div>,document.body);
}
