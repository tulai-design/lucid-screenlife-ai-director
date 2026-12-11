import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Film, Globe, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ExportJobState } from '../director/stageApi';
import { STUDIO_SESSION_EXPIRED, STUDIO_SESSION_REQUIRED } from '../director/studioAuth';
import { PORTFOLIO_API, PUBLISH_API, PUBLISH_LIMITS, workHref, type PublishedWork, type PublishEpisodeInput } from '../portfolio/publication';
import type { StudioEpisode, StudioProject } from './projectStore';

export function belongsToEpisode(job: ExportJobState | null, project: StudioProject, episode: StudioEpisode) {
  return job?.episode?.episodeId === episode.id && job.episode.projectId === project.id && job.episode.revision === episode.revision &&
    (job.expiresAt ?? Infinity) > Date.now();
}

async function encodeCover(file: File): Promise<NonNullable<PublishEpisodeInput['cover']>> {
  if (file.size === 0 || file.size > PUBLISH_LIMITS.coverBytes || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 4 MiB 以内的 JPEG、PNG 或 WebP 图片');
  }
  const reader = new FileReader();
  const image = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取这张封面'));
    reader.readAsDataURL(file);
  });
  return { type: file.type as NonNullable<PublishEpisodeInput['cover']>['type'], base64: image.slice(image.indexOf(',') + 1) };
}

export default function PublishEpisodeDialog({ project, episode, job, selectedJob, exportBlocker, startExport, onClose }: {
  project: StudioProject;
  episode: StudioEpisode;
  job: ExportJobState | null;
  selectedJob?: ExportJobState;
  exportBlocker?: string;
  startExport(): Promise<ExportJobState | undefined>;
  onClose(): void;
}) {
  const [work, setWork] = useState<PublishedWork>();
  const [title, setTitle] = useState(project.title.slice(0, PUBLISH_LIMITS.title));
  const [description, setDescription] = useState(project.description.slice(0, PUBLISH_LIMITS.description));
  const [genre, setGenre] = useState('');
  const [cover, setCover] = useState<File>();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<PublishedWork>();
  const matching = belongsToEpisode(job, project, episode) ? job
    : selectedJob && belongsToEpisode(selectedJob, project, episode) ? selectedJob : null;
  const ready = matching?.status === 'completed';
  const rendering = matching && ['preparing', 'rendering', 'encoding'].includes(matching.status);
  const published = work?.episodes.find(item => item.id === episode.id);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${PORTFOLIO_API}/${encodeURIComponent(project.id)}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 404) return;
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('当前部署没有连接作品发布服务');
      const item: PublishedWork = await response.json();
      if (controller.signal.aborted) return;
      setWork(item);
      setTitle(item.title);
      setDescription(item.description);
      setGenre(item.genre ?? '');
    }).catch(error => { if (!controller.signal.aborted) setError(error.message ?? '读取已发布作品失败'); }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [project.id]);

  async function render() {
    setError('');
    setExporting(true);
    try {
      if (!await startExport()) setError('无法启动导出，请查看舞台的导出状态。');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法启动导出'); }
    finally { setExporting(false); }
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (pending || !ready || !matching) return;
    setPending(true);
    setError('');
    try {
      const input: PublishEpisodeInput = {
        projectId: project.id, episodeId: episode.id, exportId: matching.id, revision: episode.revision, projectTitle: title, projectDescription: description,
        genre, episodeNumber: episode.number, episodeTitle: episode.title.slice(0, PUBLISH_LIMITS.title),
        episodeDescription: episode.summary.slice(0, PUBLISH_LIMITS.description), cover: cover && await encodeCover(cover),
      };
      const response = await fetch(PUBLISH_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('当前部署没有连接作品发布服务');
      const result = await response.json();
      if (response.status === 401 && result.code === STUDIO_SESSION_REQUIRED) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
      if (!response.ok) throw new Error(result.message || '发布失败');
      setSaved(result);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '发布失败'); }
    finally { setPending(false); }
  }

  async function remove() {
    setPending(true);
    setError('');
    try {
      const response = await fetch(PUBLISH_API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id, episodeId: episode.id }) });
      const result = await response.json();
      if (response.status === 401 && result.code === STUDIO_SESSION_REQUIRED) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
      if (!response.ok) throw new Error(result.message || '下架失败');
      setWork(result ?? undefined);
      setConfirmRemoval(false);
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : '下架失败'); }
    finally { setPending(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="studio-dialog studio-publish-dialog" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{saved ? '本集已发布' : published ? '更新已发布的剧集' : '发布本集'}</DialogTitle>
        <DialogDescription>第 {episode.number} 集 · {episode.title}</DialogDescription>
      </DialogHeader>
      {confirmRemoval ? <>
        <p>下架后，观众将无法在作品集中播放本集。</p>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter><Button variant="ghost" disabled={pending} onClick={() => setConfirmRemoval(false)}><ArrowLeft size={14} /> 返回</Button>
          <Button variant="destructive" disabled={pending} onClick={() => void remove()}><Trash2 size={14} /> {pending ? '正在下架…' : '确认下架本集'}</Button></DialogFooter>
      </> : saved ? <><p role="status">成片已存到服务器，并加入《{saved.title}》的剧集列表。</p>
        <DialogFooter><Button variant="ghost" onClick={onClose}><Check size={14} /> 完成</Button><Button asChild><a href={workHref(saved.id, episode.id)} target="_blank" rel="noreferrer">查看发布页面 <ArrowUpRight size={15} /></a></Button></DialogFooter></> :
        <form className="studio-dialog-form" onSubmit={event => void publish(event)}>
          <Label htmlFor="publish-title">作品名称</Label>
          <Input id="publish-title" disabled={pending || loading} value={title} onChange={event => setTitle(event.target.value)} required maxLength={PUBLISH_LIMITS.title} />
          <Label htmlFor="publish-description">作品简介</Label>
          <Textarea id="publish-description" disabled={pending || loading} value={description} onChange={event => setDescription(event.target.value)} rows={3} maxLength={PUBLISH_LIMITS.description} />
          <Label htmlFor="publish-genre">类型（选填）</Label>
          <Input id="publish-genre" disabled={pending || loading} value={genre} onChange={event => setGenre(event.target.value)} placeholder="例如悬疑、青春" maxLength={PUBLISH_LIMITS.genre} />
          <Label htmlFor="publish-cover">封面（选填）</Label>
          <Input id="publish-cover" disabled={pending} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => setCover(event.target.files?.[0])} />
          <div className="studio-publish-status">
            {ready ? <p>已选中本集导出的 MP4。</p> : rendering || exporting ? <p role="status">正在导出成片{matching?.status === 'rendering' && matching.totalSteps > 0 ? ` · ${matching.stepIndex + 1} / ${matching.totalSteps}` : '…'}</p> :
              <><p>{matching?.message ?? exportBlocker ?? '发布前请导出本集成片。'}</p>
                <Button type="button" variant="outline" size="sm" disabled={Boolean(exportBlocker)} onClick={() => void render()}><Film size={14} /> 导出本集 MP4</Button></>}
          </div>
          {error && <p className="studio-dialog-error" role="alert">{error}</p>}
          <DialogFooter>
            {published && <Button type="button" variant="ghost" className="studio-danger-ghost" disabled={pending} onClick={() => { setError(''); setConfirmRemoval(true); }}><Trash2 size={14} /> 下架本集</Button>}
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}><X size={14} /> 取消</Button>
            <Button type="submit" disabled={!ready || pending || loading || !title.trim()}><Globe size={15} /> {pending ? '正在发布…' : published ? '确认更新' : '确认公开发布'}</Button>
          </DialogFooter>
        </form>}
    </DialogContent>
  </Dialog>;
}
