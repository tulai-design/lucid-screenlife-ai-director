import { directorFetch } from './demoConfig.ts';
import StudioModal from './StudioModal';
import { productionManifest, stageBinding } from '../stages/registry.ts';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Globe, Info, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { StageFraming } from '../director/stageApi';
import PublicationArtworkFields, { type ArtworkKind } from './PublicationArtworkFields';
import { encodePublicationImage, publicationImages, type ArtworkSource } from './publicationImages';
import { isPublicationTitleFont, PUBLICATION_TITLE_FONTS, type PublicationArtwork } from '../portfolio/publicationArtwork';
import { publicationReplay } from './publicationReplay';
import { STUDIO_SESSION_EXPIRED, STUDIO_SESSION_REQUIRED } from '../director/studioAuth';
import { PORTFOLIO_API, PUBLISH_API, PUBLISH_LIMITS, workHref, type PublishedWork, type PublishEpisodeInput } from '../portfolio/publication';
import { episodeLabel } from './EpisodeLibrary';
import type { ProjectAsset, StudioEpisode, StudioProject } from './projectStore';

type DraftDetails = NonNullable<StudioEpisode['publicationDraft']>;

export default function PublishEpisodeDialog({ project, episode, assets, framing, onSaveDraft, onUploadArtwork, onNotice, onStartTask, onClose }: {
  project: StudioProject;
  episode: StudioEpisode;
  assets: ProjectAsset[];
  framing: StageFraming;
  onSaveDraft(patch: PublicationArtwork, details: DraftDetails): Promise<unknown>;
  onUploadArtwork(file: File): Promise<ArtworkSource>;
  onClose(): void;
  onNotice(message: string): void;
  onStartTask(label: string): () => void;
}) {
  const [work, setWork] = useState<PublishedWork>();
  const [details, setDetails] = useState<DraftDetails>(() => episode.publicationDraft ?? {
    title: project.title.slice(0, PUBLISH_LIMITS.title), description: project.description.slice(0, PUBLISH_LIMITS.description), genre: '',
  });
  const { title, description, genre } = details;
  const [hasLocalDraft] = useState(() => Boolean(episode.publicationDraft));
  const [artworkPatch, setArtworkPatch] = useState<PublicationArtwork>({});
  const [uploaded, setUploaded] = useState<ArtworkSource[]>([]);
  const [imageUploading, setImageUploading] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const artwork = { ...episode.publicationArtwork, ...artworkPatch };
  const images = useMemo(() => publicationImages(project, assets), [project, assets]);
  const availableImages = [...images, ...uploaded.filter(image => !images.some(existing => existing.ref === image.ref))];
  const missingImage = [artwork.cover?.ref, artwork.titleImage].find(ref => ref && !availableImages.some(image => image.ref === ref));
  const hasArtworkPatch = Object.keys(artworkPatch).length > 0;
  const baseline = episode.publicationDraft ?? (work ? { title: work.title, description: work.description, genre: work.genre ?? '' } : {
    title: project.title.slice(0, PUBLISH_LIMITS.title), description: project.description.slice(0, PUBLISH_LIMITS.description), genre: '',
  });
  const dirty = hasArtworkPatch || title !== baseline.title || description !== baseline.description || genre !== baseline.genre;
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [picker, setPicker] = useState<ArtworkKind>();
  const [confirmRemoval, setConfirmRemoval] = useState<'episode' | 'work'>();
  const wholeWork = confirmRemoval === 'work';
  const removalLabel = wholeWork ? '整部作品' : '本集';
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<PublishedWork>();
  const replay = useMemo(() => publicationReplay(episode.stageId, episode.script, project.baseUrl, assets), [assets, episode.stageId, episode.script, project.baseUrl]);
  const published = work?.episodes.find(item => item.id === episode.id);
  const titleFont = artwork.titleFont ?? published?.titleFont ?? 'sans';

  useEffect(() => {
    const controller = new AbortController();
    void directorFetch(`${PORTFOLIO_API}/${encodeURIComponent(project.id)}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 404) return;
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('当前部署没有连接作品发布服务');
      const item: PublishedWork = await response.json();
      if (controller.signal.aborted) return;
      setWork(item);
      if (!hasLocalDraft) setDetails({ title: item.title, description: item.description, genre: item.genre ?? '' });
    }).catch(error => { if (!controller.signal.aborted) setError(error.message ?? '读取已发布作品失败'); }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [project.id, hasLocalDraft]);

  function changeDetails(patch: Partial<DraftDetails>) {
    setDetails(current => ({ ...current, ...patch }));
    setDraftSaved(false);
  }

  async function saveDraft() {
    setPending(true);
    setError('');
    try {
      await onSaveDraft(artworkPatch, details);
      setArtworkPatch({});
      setDraftSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存发布草稿'); }
    finally { setPending(false); }
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (pending || imageUploading || loading || !replay.files || missingImage) return;
    const end = onStartTask('正在发布本集');
    setPending(true);
    setError('');
    try {
      const coverSource = availableImages.find(image => image.ref === artwork.cover?.ref);
      const titleSource = availableImages.find(image => image.ref === artwork.titleImage);
      const [cover, titleImage] = await Promise.all([
        coverSource ? encodePublicationImage(coverSource, artwork.cover?.crop) : artwork.cover === null ? null : undefined,
        titleSource ? encodePublicationImage(titleSource) : artwork.titleImage === null ? null : undefined,
      ]);
      const input: PublishEpisodeInput = {
        stageBinding: stageBinding(episode.stageId),
        projectId: project.id, episodeId: episode.id, script: episode.script, baseUrl: project.baseUrl, framing, projectTitle: title, projectDescription: description,
        genre, episodeNumber: episode.number, episodeTitle: episode.title.slice(0, PUBLISH_LIMITS.title),
        episodeDescription: episode.summary.slice(0, PUBLISH_LIMITS.description), cover, titleImage, titleFont,
      };
      const manifest = JSON.stringify(input);
      const form = new FormData();
      form.set('request', manifest);
      for (const asset of replay.files) form.set(`asset:${asset.id}`, asset.file, asset.name);
      if (dirty) {
        await onSaveDraft(artworkPatch, details);
        setArtworkPatch({});
        setDraftSaved(true);
      }
      const response = await directorFetch(PUBLISH_API, { method: 'POST', body: form });
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('当前部署没有连接作品发布服务');
      const result = await response.json();
      if (response.status === 401 && result.code === STUDIO_SESSION_REQUIRED) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
      if (!response.ok) throw new Error(result.message || '发布失败');
      setSaved(result);
      onNotice('本集已发布');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '发布失败'); }
    finally { setPending(false); end(); }
  }

  async function remove() {
    if (!work || !confirmRemoval) return;
    const end = onStartTask('正在下架' + removalLabel);
    setPending(true);
    setError('');
    try {
      const response = await directorFetch(PUBLISH_API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wholeWork
          ? { projectId: project.id, scope: 'work', updatedAt: work.updatedAt }
          : { projectId: project.id, episodeId: episode.id, updatedAt: work.updatedAt }) });
      const result = await response.json();
      if (response.status === 401 && result.code === STUDIO_SESSION_REQUIRED) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
      if (!response.ok) throw new Error(result.message || '下架失败');
      setWork(result ?? undefined);
      setConfirmRemoval(undefined);
      onNotice('已下架' + removalLabel);
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : '下架失败'); }
    finally { setPending(false); end(); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending && !imageUploading) onClose(); }}>
    <StudioModal className={`studio-publish-dialog${confirmRemoval ? ' studio-delete-dialog' : saved ? '' : ' studio-publish-details'}`}
      showCloseButton={!pending && !imageUploading} onEscapeKeyDown={event => {
        if (picker && !confirmRemoval && !saved) {
          event.preventDefault();
          if (!imageUploading && !event.isComposing) setPicker(undefined);
        }
      }}>
      <DialogHeader>
        <DialogTitle>{confirmRemoval ? '下架' + removalLabel : saved ? '本集已发布' : published ? '更新已发布的剧集' : '发布本集'}</DialogTitle>
        <DialogDescription>{wholeWork ? `《${work?.title}》` : episodeLabel(episode)}</DialogDescription>
      </DialogHeader>
      {confirmRemoval ? <>
        <p className="studio-modal-body">{wholeWork
          ? `全部 ${work?.episodes.length} 集将从首页移除，所有公开回放链接将失效。`
          : work?.episodes.length === 1
            ? '这是唯一已发布的剧集。下架后作品将从首页移除，本集公开回放链接将失效。'
            : '本集公开回放链接将失效，其他已发布剧集仍可观看。'}导演台中的剧本和素材会保留，可重新发布。</p>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter><Button variant="ghost" disabled={pending} onClick={() => setConfirmRemoval(undefined)}><ArrowLeft size={14} /> 返回</Button>
          <Button variant="destructive" disabled={pending} onClick={() => void remove()}><Trash2 size={14} /> {pending ? '正在下架…' : '确认下架' + removalLabel}</Button></DialogFooter>
      </> : saved ? <><p className="studio-modal-body" role="status">《{saved.title}》已在首页放映厅公开，观众可以在浏览器里回放本集。</p>
        <DialogFooter><Button variant="ghost" onClick={onClose}>完成</Button><Button asChild><a href={workHref(saved.id, episode.id)} target="_blank" rel="noreferrer">查看发布页面 <ArrowUpRight size={15} /></a></Button></DialogFooter></> :
        <form className="studio-publish-form" onSubmit={event => void publish(event)}>
          <div className="studio-publish-columns">
            <div className="studio-publish-fields">
              <Label htmlFor="publish-title">作品名称</Label>
              <Input id="publish-title" disabled={pending || loading} value={title} onChange={event => changeDetails({ title: event.target.value })} required maxLength={PUBLISH_LIMITS.title} />
              <div className="studio-publish-label">
                <Label htmlFor="publish-description">作品简介</Label>
                <span>{description.length} / {PUBLISH_LIMITS.description}</span>
              </div>
              <Textarea id="publish-description" placeholder="写几句放映厅里展示的故事简介" disabled={pending || loading} value={description} onChange={event => changeDetails({ description: event.target.value })} rows={4} maxLength={PUBLISH_LIMITS.description} />
              <Label htmlFor="publish-genre">类型（选填）</Label>
              <Input id="publish-genre" disabled={pending || loading} value={genre} onChange={event => changeDetails({ genre: event.target.value })} placeholder="例如悬疑、青春" maxLength={PUBLISH_LIMITS.genre} />
              <Label htmlFor="publish-title-font">标题字体</Label>
              <Select value={titleFont} disabled={pending || loading} onValueChange={value => {
                if (isPublicationTitleFont(value)) { setArtworkPatch(previous => ({ ...previous, titleFont: value })); setDraftSaved(false); }
              }}>
                <SelectTrigger id="publish-title-font"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-project-options" position="popper">{Object.entries(PUBLICATION_TITLE_FONTS).map(([key, label]) =>
                  <SelectItem key={key} value={key}><span className="publication-title-text" data-title-font={key}>{label}</span></SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <PublicationArtworkFields picker={picker} setPicker={setPicker}
              defaultCover={productionManifest(episode.stageId).defaultPublicationCover} artwork={artwork} images={availableImages} publishedCover={published?.coverUrl} publishedTitle={published?.titleImageUrl}
              title={title.trim() || project.title} titleFont={titleFont}
              disabled={pending || loading} onChange={patch => { setArtworkPatch(previous => ({ ...previous, ...patch })); setDraftSaved(false); }}
              onUpload={async file => {
                setImageUploading(true);
                try {
                  const source = await onUploadArtwork(file);
                  setUploaded(current => [...current, source]);
                  return source;
                } finally { setImageUploading(false); }
              }} />
          </div>
          {missingImage && <p role="alert" className="studio-dialog-error">请重新选择或移除已删除的发布图片。</p>}
          {error && <p className="studio-dialog-error" role="alert">{error}</p>}
          <DialogFooter>
            <div className="studio-publish-status" data-error={Boolean(replay.error)}>
              <Info size={14} aria-hidden="true" />
              <div>
                <p>{replay.error ?? `放映厅 · ${productionManifest(episode.stageId).shortName} · ${framing.preset} · ${replay.files?.length ?? 0} 项素材`}</p>
                {draftSaved && <p role="status">草稿已保存</p>}
                {published?.videoUrl && <p>更新后将以浏览器回放替换旧 MP4。</p>}
              </div>
            </div>
            <div className="studio-publish-actions">
              {work && <Button type="button" variant="ghost" className="studio-danger-ghost" disabled={pending || imageUploading} onClick={() => { setError(''); setConfirmRemoval('work'); }}>下架整部作品</Button>}
              {published && <Button type="button" variant="ghost" className="studio-danger-ghost" disabled={pending || imageUploading} onClick={() => { setError(''); setConfirmRemoval('episode'); }}><Trash2 size={14} /> 下架本集</Button>}
              <Button type="button" variant="outline" disabled={pending || imageUploading} onClick={onClose}>取消</Button>
              <Button type="button" variant="outline" disabled={!dirty || pending || imageUploading || loading}
                onClick={() => void saveDraft()}>保存草稿</Button>
              <Button type="submit" disabled={!replay.files || pending || imageUploading || loading || !title.trim() || Boolean(missingImage)}><Globe size={15} /> {pending ? '正在发布…' : published ? '确认更新' : '确认公开发布'}</Button>
            </div>
          </DialogFooter>
        </form>}
    </StudioModal>
  </Dialog>;
}
