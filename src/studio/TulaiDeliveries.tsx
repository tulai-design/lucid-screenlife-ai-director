import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, CircleDashed, Image as ImageIcon, Play, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { creditText } from '../director/tulai';
import { generationNames } from '../director/tulaiMedia';
import { studioIdentity } from './demoConfig';
import { beginTulai } from './tulaiSession';
import { forgetGeneration, generationJobs, generationOf, readGeneration, storeGeneration, type GenerationJob } from './tulaiGenerationJobs';
import { checkGeneration, generationFiles, message, ReadLimited, type GenerationStatus, type Submission } from './tulaiGenerationClient';
import type { ProjectAsset } from './projectStore';
import StudioModal from './StudioModal';
import StudioMediaPlayer from './StudioMediaPlayer';
import './TulaiGeneration.css';

const labels = { queued: '排队中', submitting: '正在提交', running: '生成中', receiving: '正在取回',
  delivered: '已交付', failed: '生成失败', cancelled: '已取消', stopped: '已停止' };

type JobProps = { job: GenerationJob; initial?: GenerationStatus; onSaved(assets: ProjectAsset[], job: GenerationJob): void; onRemove(id: string): void };

export function GenerationRow({ job, initial, onSaved, onRemove }: JobProps) {
  const identity = studioIdentity()!;
  const kind = generationOf(job);
  const title = generationNames[kind];
  const image = kind === 'portrait' || kind === 'edit';
  const actionText = image ? '查看' + title : kind === 'video' ? '预览视频' : '试听' + title;
  const [row, setRow] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(!!job.fileHash);
  const [preview, setPreview] = useState<{ file: Blob; url: string }[]>();
  const [revision, refresh] = useState(0);
  const end = row && ['cancelled', 'stopped', 'failed', 'delivered'].includes(row.status);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (!identity.tasks || end || busy || local) return;
    const poll = new AbortController();
    let timer: number;
    let interval = 3000;
    async function update() {
      if (document.visibilityState === 'visible') {
        try {
          const next = await checkGeneration(job, 'details', poll.signal);
          if (poll.signal.aborted) return;
          setRow(next);
          setError('');
          if (['cancelled', 'stopped', 'failed', 'delivered'].includes(next.status)) return;
        } catch (failure) {
          if (poll.signal.aborted) return;
          setError(message(failure));
          if (failure instanceof ReadLimited) timer = window.setTimeout(update, failure.delay);
          return;
        }
      }
      if (!poll.signal.aborted) timer = window.setTimeout(update, interval);
      interval = Math.min(30_000, interval * 2);
    }
    if (initial && !revision) timer = window.setTimeout(update, interval);
    else void update();
    return () => { poll.abort(); window.clearTimeout(timer); };
  }, [identity.tasks, job, end, revision, busy, local]);
  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => () => { preview?.forEach(item => URL.revokeObjectURL(item.url)); }, [preview]);
  async function act(action: 'cancel' | 'file' | 'save' | 'hide') {
    if (controller.current) return;
    const current = new AbortController();
    controller.current = current;
    const signal = current.signal;
    setBusy(true);
    setError('');
    try {
      if (action === 'cancel') {
        setRow(await checkGeneration(job, 'cancel', signal));
      } else if (action === 'file') {
        const files = await generationFiles(job, row!, signal);
        signal.throwIfAborted();
        setPreview(files.map(file => ({ file, url: URL.createObjectURL(file) })));
      } else {
        if (action === 'save') {
          const assets = preview ? await storeGeneration(job, preview.map(item => item.file), signal) : await readGeneration(job);
          signal.throwIfAborted();
          setLocal(true);
          setPreview(undefined);
          onSaved(assets, job);
          const saved = await checkGeneration(job, 'save', signal);
          if (!saved.saved) throw Error('本机已保存，云端标记待同步。');
        }
        await forgetGeneration(job);
        onRemove(job.id);
      }
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof DOMException && failure.name === 'QuotaExceededError'
        ? '本机空间不足。释放空间后可再次保存，无需重新生成。' : message(failure));
    } finally {
      controller.current = undefined;
      if (!signal.aborted) setBusy(false);
    }
  }
  const cost = row && (row.held ? '暂占 ' + creditText(row.held) :
    row.released ? '释放 ' + creditText(row.released) : creditText(row.charged));
  return <div className="studio-portrait-job">
    {local || row?.status === 'delivered' ? <Check size={17} aria-hidden="true" /> :
      end ? <X size={17} aria-hidden="true" /> : <CircleDashed size={17} aria-hidden="true" />}
    <div>
      <strong>{job.take?.speaker ?? title} · {job.tier} · {job.prompt}</strong>
      <Button variant="link" size="xs" asChild>
        <a href={identity.account + '/tasks?product=lucid&id=' + encodeURIComponent(job.order)} target="_blank" rel="noopener noreferrer">
          {local ? '已存入本机' : row ? labels[row.status] + ' · ' + cost : '核对原单'} · #{job.order.slice(0, 8)}<ArrowUpRight size={12} />
        </a>
      </Button>
      {error && !preview && <p role="alert" className="studio-dialog-error">{error}</p>}
    </div>
    <div className="studio-portrait-actions">
      {!identity.tasks ? <Button size="sm" variant="outline" onClick={() => void beginTulai(undefined, 'tasks').catch(f => setError(message(f)))}>重新授权</Button> :
        local ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('save')}>同步状态</Button> :
        row?.available && row.status === 'delivered' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act('file')}>
          {image ? <ImageIcon /> : <Play />}{busy ? '正在取回…' : actionText}</Button> :
        row?.canCancel ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act('cancel')}>取消生成</Button> : null}
      {error && !end && !local && <Button size="icon-sm" variant="ghost" aria-label="重新核对订单" onClick={() => refresh(n => n + 1)}><RefreshCw /></Button>}
      {(end || error || local) && <Button size="icon-sm" variant="ghost" aria-label="移除本地记录" title="仅移除本地记录，订单保留在账号中心"
        disabled={busy} onClick={() => void act('hide')}><X /></Button>}
    </div>
    {preview && <Dialog open onOpenChange={open => { if (!open && !busy) setPreview(undefined); }}>
      <StudioModal className="studio-portrait-dialog" showCloseButton={!busy}>
        <DialogHeader><DialogTitle>取回{title}</DialogTitle>
          <DialogDescription>{job.tier} · {cost}</DialogDescription></DialogHeader>
        <div className="studio-modal-body">
          {preview.map(({ file, url }, index) => image
            ? <img key={url} className="studio-portrait-preview" src={url} alt={job.prompt} />
            : <div className="studio-generation-player" key={url}>
              {preview.length > 1 && <strong>候选 {index + 1}</strong>}
              <StudioMediaPlayer video={kind === 'video'} src={url} take={kind === 'speech' ? file : undefined}
                name={title + (preview.length > 1 ? ' ' + (index + 1) : '')} />
            </div>)}
          {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => setPreview(undefined)}>稍后</Button>
          <Button disabled={busy} onClick={() => void act('save')}>{busy ? '保存中…' : preview.length > 1 ? '两首存入项目' : '存入项目'}</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
  </div>;
}

export function useGenerationOrders(projectId: string | undefined, submitted?: Submission, speechEpisode?: string) {
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    const load = () => void generationJobs(projectId).then(list => {
      if (active) { setJobs(speechEpisode ? list.filter(job => generationOf(job) === 'speech' && job.episodeId === speechEpisode) : list); setFailure(false); }
    }).catch(() => { if (active) setFailure(true); });
    load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [projectId, submitted, speechEpisode]);
  const remove = (id: string) => setJobs(rows => rows.filter(row => row.id !== id));
  return { jobs, failure, remove };
}

export function GenerationJobs({ projectId, submitted, onSaved, speechEpisode }: {
  projectId: string; submitted?: Submission; speechEpisode?: string; onSaved(assets: ProjectAsset[], job: GenerationJob): void;
}) {
  const { jobs, failure, remove } = useGenerationOrders(projectId, submitted, speechEpisode);
  if (failure) return <p className="studio-dialog-error" role="alert">无法读取本机素材记录，请在图来账号中心查看原单。</p>;
  return jobs.length ? <section className="studio-portrait-jobs" aria-label={jobs.every(job => generationOf(job) === 'portrait') ? '立绘订单' : '素材订单'}>
    {jobs.map(job => <GenerationRow key={job.id} job={job} initial={submitted?.job.id === job.id ? submitted.status : undefined}
      onSaved={onSaved} onRemove={remove} />)}
  </section> : null;
}
