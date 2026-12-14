import StudioMediaPlayer from './StudioMediaPlayer';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Film, AudioLines, Trash2, X } from 'lucide-react';
import AITerminal from '@/components/kokonutui/ai-terminal';
import AIToolApproval from '@/components/kokonutui/ai-tool-approval';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { EXPORT_PATH, EXPORT_QUALITY_LABELS, STAGE_SCALE_LABELS, exportFrame, exportMedia, type ExportJobState } from '../director/stageApi';
import type { ProjectVideoExport } from './projectStore';
import { exportLabel, renderProgress, exportActive, exportApiRequest, exportErrorStatus, exportSize } from './videoExportClient';

export default function ChatExportCard({ record, submissionActive, onDecision, onUpdate }: {
  record: ProjectVideoExport;
  submissionActive: boolean;
  onDecision(approved: boolean): Promise<void>;
  onUpdate(result: ProjectVideoExport): Promise<unknown>;
}) {
  const [latest, setLatest] = useState<ExportJobState>();
  const [error, setError] = useState('');
  const [playbackError, setPlaybackError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [expiryObserved, setExpiryObserved] = useState(false);
  const saveResult = useRef(onUpdate);
  saveResult.current = onUpdate;
  const job = latest ?? record.job;
  const expiry = job?.expiresAt;
  const jobId = job?.id;

  useEffect(() => {
    if (!jobId || record.status !== 'submitted' || record.job?.status === 'failed' || record.job?.status === 'cancelled') return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function poll() {
      try {
        const next = await exportApiRequest<ExportJobState>(`${EXPORT_PATH}/${jobId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setLatest(next);
        setError('');
        if (!exportActive(next) && (next.status !== 'completed' || next.status !== record.job?.status)) {
          await saveResult.current({ ...record, job: next });
        }
        if (controller.signal.aborted) return;
        if (exportActive(next) || next.status === 'completed') {
          const delay = exportActive(next) ? 700 : Math.min(20_000, Math.max(1_000, (next.expiresAt ?? Infinity) - Date.now()));
          timer = window.setTimeout(poll, delay);
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (exportErrorStatus(failure) === 404) {
          setExpiryObserved(true);
          void saveResult.current({ ...record, status: 'expired' }).catch(() => {});
        }
        else {
          setError('暂时无法读取导出状态，正在重试');
          timer = window.setTimeout(poll, 5000);
        }
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [jobId, record.status, record.job?.status]);

  async function action(run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await run(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '导出操作失败'); }
    finally { setBusy(false); }
  }

  const expired = record.status === 'expired' || expiryObserved || Boolean(expiry && expiry <= Date.now());
  const ready = record.status === 'submitted' && job?.status === 'completed' && !expired;
  const active = record.status === 'submitted' && job && exportActive(job) && !expired;
  const needsApproval = record.status === 'approval' || (record.status === 'submitting' && !submissionActive && !job);
  const { preset, resolution, stageScale = 'normal', quality = 'standard' } = record.options;
  const frame = exportFrame(preset, resolution);
  const dimensions = `${frame.width}×${frame.height}`;
  const progress = job && renderProgress(job);
  const audio = record.options.format === 'wav';
  const { label } = exportMedia(record.options);
  const Icon = audio ? AudioLines : Film;
  const format = audio ? '48 kHz · 16 位 · 立体声' : `${preset} · ${dimensions} · ${EXPORT_QUALITY_LABELS[quality]}`;
  const status = record.status === 'released' ? '已清理服务器文件' : expired ? '文件已过期'
    : record.status === 'declined' ? '已跳过导出' : record.status === 'failed' ? '导出失败'
      : record.status === 'submitting' ? '正在提交导出' : job ? exportLabel(job) : '等待导出';

  if (needsApproval) return <div className="studio-chat-export">
    <AIToolApproval className="studio-export-approval" allowAlways={false} labels={{ allow: '确认导出', deny: '暂不导出' }}
      calls={[{ id: record.requestId, tool: audio ? 'export_wav' : 'export_mp4', title: `导出本集 ${label}`,
        input: audio ? { 原声混音: format, 配音: record.options.coverage ?? '仅含已绑定录音', 说明: '不合成配音，设备朗读不入成品' } : { 画幅: preset, 分辨率: dimensions, 内容: STAGE_SCALE_LABELS[stageScale], 画质: EXPORT_QUALITY_LABELS[quality] },
        icon: <Icon size={16} />, state: 'approval-requested', disabled: busy }]}
      onRespond={(_id, approved) => void action(() => onDecision(approved))} />
    {error && <p role="alert" className="studio-member-error">{error}</p>}
  </div>;

  const logs = (job?.logs ?? []).map(log => `${log.line ? `L${log.line} · ` : ''}${log.message}`).join('\n');
  return <section className="studio-chat-export" aria-label={`${label} 导出`}>
    <div className="studio-chat-export-heading">
      <Icon size={16} aria-hidden="true" /><strong>导出 {label}</strong><span>{format}</span>
    </div>
    {job?.mix && <p className="studio-chat-export-status">本集剧本第 {record.revision} 版 · {job.mix.durationMs / 1000} 秒 · {record.voiceCounts
      ? `绑定 ${record.voiceCounts.bound} · 已确认 ${record.voiceCounts.confirmed} · 缺配 ${record.voiceCounts.missing}`
      : job.mix.coverage}</p>}
    {job?.frames && <p className="studio-chat-export-status">本集剧本第 {record.revision} 版 · {(job.frames.durationMs / 1000).toFixed(2)} 秒</p>}
    {!ready && <p className="studio-chat-export-status" role="status">
      {status}{active && progress && ` · ${progress.text}`}
    </p>}
    {active && progress && <Progress aria-label="导出进度" value={100 * progress.fraction} />}
    {(record.error || (!ready && job?.message) || error) && <p role="alert" className="studio-member-error">{error || record.error || job?.message}</p>}
    {ready && audio && <StudioMediaPlayer key={jobId} src={`${EXPORT_PATH}/${jobId}/preview`} name="本集原声试听" />}
    {ready && !audio && <video className="studio-chat-video" aria-label="本集成片预览" controls playsInline preload="none"
      src={`${EXPORT_PATH}/${jobId}/preview`} onError={() => setPlaybackError(true)} onLoadedData={() => setPlaybackError(false)}
      style={{ aspectRatio: frame.width / frame.height, width: `min(100%, ${380 * frame.width / frame.height}px)` }} />}
    {ready && playbackError && <p role="status" className="studio-chat-export-status">暂时无法播放，可下载 MP4 查看。</p>}
    <div className="studio-chat-export-actions">
      {ready && <Button size="sm" asChild><a href={`${EXPORT_PATH}/${jobId}/file`}><Download size={15} /> 下载 {label}{job.sizeBytes !== undefined && ` · ${exportSize(job.sizeBytes)}`}</a></Button>}
      {active && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void action(async () => {
        const next = await exportApiRequest<ExportJobState>(`${EXPORT_PATH}/${jobId}`, { method: 'DELETE' });
        setLatest(next);
      })}><X size={14} /> 取消导出</Button>}
      {ready && <Button variant="ghost" size="sm" className="studio-danger-ghost" disabled={busy} onClick={() => void action(async () => {
        await exportApiRequest(`${EXPORT_PATH}/${jobId}`, { method: 'DELETE' });
        await onUpdate({ ...record, status: 'released', job });
      })}><Trash2 size={14} /> {audio ? '清理音频' : '清理成片'}</Button>}
      {logs && <Button variant="ghost" size="sm" aria-expanded={showLog} onClick={() => setShowLog(open => !open)}>
        {showLog ? <ChevronUp size={14} /> : <ChevronDown size={14} />} 日志
      </Button>}
      {(expired || record.status === 'failed' || job?.status === 'failed' || job?.status === 'cancelled') &&
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void action(() => onUpdate({
          ...record, status: 'approval', requestId: crypto.randomUUID(), job: undefined, error: undefined,
        }))}>重新导出</Button>}
    </div>
    {ready && expiry !== undefined && <p className="studio-chat-export-status">
      下载有效至 <time dateTime={new Date(expiry).toISOString()}>{new Date(expiry).toLocaleTimeString('zh-CN')}</time>
    </p>}
    {logs && showLog && <AITerminal className="studio-export-terminal" command={audio ? 'WAV 混音日志' : 'MP4 渲染日志'} output={logs}
      label={status} state={active ? 'input-available' : job?.status === 'failed' || job?.status === 'cancelled' ? 'output-error' : 'output-available'} tailLines={8} />}
  </section>;
}
