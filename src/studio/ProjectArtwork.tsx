import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ImagePlus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import StudioModal from './StudioModal';
import { useObjectUrl } from './MediaPreviewDialog';
import { listAssets, type ProjectAsset } from './projectStore';
import { defaultLandscape, galleryPicture, landscapes, type GalleryEntry, type GalleryPicture } from './projectGallery';
import { isLocalProject } from '../director/workspaceTools';
import { isSupportedAsset, MAX_PROJECT_ASSET_BYTES } from '../director/projectAssets';

export function GalleryImage({ picture, fallback, thumbnail }: { picture: GalleryPicture; fallback: string; thumbnail?: boolean }) {
  const local = useObjectUrl(picture.file);
  const source = local || picture.url;
  const [failed, setFailed] = useState<string>();
  const url = source && source !== failed ? source : fallback;
  const crop = url === source && picture.crop;
  const position = crop ? `${crop.x * 100}% ${crop.y * 100}%` : '50% 50%';
  return <span className="studio-project-picture" aria-hidden="true">
    {!thumbnail && <img src={url} alt="" className="studio-project-light" decoding="async" />}
    <span className="studio-project-frame">
      <img src={url} alt="" decoding="async" loading={thumbnail ? 'lazy' : 'eager'} onError={() => setFailed(url)}
        style={{ objectPosition: position, transformOrigin: position, '--zoom': crop ? crop.zoom : 1 } as CSSProperties} />
    </span>
  </span>;
}

/** Only read an inactive project's assets as its cover approaches the viewport. Retain one picture. */
export function ProjectArtwork({ entry, assets }: { entry: GalleryEntry; assets?: ProjectAsset[] }) {
  const host = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<GalleryPicture>();
  const { id, libraryCover, cover } = entry;
  const needsAssets = !assets && !libraryCover?.startsWith('landscape:') &&
    (isLocalProject(id) || libraryCover?.startsWith('asset:') || cover?.ref.startsWith('asset:'));
  useEffect(() => {
    if (!needsAssets || !host.current) return;
    let active = true;
    const observer = new IntersectionObserver(([item]) => {
      if (!item.isIntersecting) return;
      observer.disconnect();
      void listAssets(id).then(files => {
        if (active) setPreview(galleryPicture(entry, files));
      }, () => { if (active) setPreview(undefined); });
    }, { rootMargin: '220px' });
    observer.observe(host.current);
    return () => { active = false; observer.disconnect(); };
  }, [id, needsAssets, libraryCover, cover?.ref, cover?.crop.x, cover?.crop.y, cover?.crop.zoom]);
  return <span className="studio-project-art" ref={host}>
    <GalleryImage picture={(needsAssets && preview) || galleryPicture(entry, assets ?? [])} fallback={defaultLandscape(id).url} />
  </span>;
}

function Thumbnail({ image, active, select }: {
  image: GalleryPicture & { name: string }; active: boolean; select(): void;
}) {
  const url = useObjectUrl(image.file) || image.url;
  const [failed, setFailed] = useState(false);
  return <Button type="button" variant="ghost" aria-pressed={active} disabled={failed} onClick={select}
    title={image.name} aria-label={image.name}>
    {failed ? '无法预览' : url && <img alt="" loading="lazy" src={url} onError={() => setFailed(true)} />}
    {active && <Check size={14} />}
  </Button>;
}

export function ProjectCoverDialog({ entry, assets, onSave, onClose }: {
  entry: GalleryEntry; assets?: ProjectAsset[];
  onSave(choice: string | null, upload?: File): Promise<unknown>; onClose(): void;
}) {
  const [files, setFiles] = useState(assets);
  const [choice, setChoice] = useState(entry.libraryCover ?? '');
  const [upload, setUpload] = useState<File>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (assets) return;
    let active = true;
    void listAssets(entry.id).then(items => { if (active) setFiles(items); }, () => {
      if (active) setError('无法读取项目素材，请重新打开。');
    });
    return () => { active = false; };
  }, [entry.id, assets]);

  const images = (files ?? []).filter(asset => asset.type.startsWith('image/')).sort((a, b) => b.addedAt - a.addedAt);
  const available = [...landscapes, ...images.map(({ id, name, file }) => ({ ref: `asset:${id}`, name, file }))];
  const selected = choice === 'upload' || available.some(item => item.ref === choice) ? choice : '';
  const picture = selected === 'upload' ? { file: upload } : galleryPicture(entry, images, selected);
  function choose(ref: string) { setError(''); setChoice(ref); }
  async function checkUpload(file: File) {
    if (!file.type.startsWith('image/') || !isSupportedAsset(file.type)) return setError('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。');
    if (file.size > MAX_PROJECT_ASSET_BYTES) return setError('请使用不超过 25 MB 的图片。');
    setChecking(true);
    try {
      const image = await createImageBitmap(file);
      image.close();
      setUpload(file);
      choose('upload');
    } catch { setError('无法读取图片，请换一张。'); }
    finally { setChecking(false); }
  }
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(selected || null, selected === 'upload' ? upload : undefined);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '封面保存失败');
      setSaving(false);
    }
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <StudioModal className="studio-project-cover-dialog" showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>更换项目封面</DialogTitle>
        <DialogDescription>仅更换项目页封面。上传的图片会存入本项目的素材库。</DialogDescription>
      </DialogHeader>
      <div className="studio-modal-body">
        <fieldset disabled={saving || checking}>
          <div className="studio-project-cover-preview">
            <GalleryImage picture={picture} fallback={defaultLandscape(entry.id).url} />
            <strong>{entry.title}</strong>
          </div>
          <div className="studio-project-cover-tools">
            <Button variant="ghost" aria-pressed={!selected} onClick={() => choose('')}><RotateCcw /> 自动选图</Button>
            <Button variant="ghost" onClick={() => picker.current?.click()}><ImagePlus /> 上传图片</Button>
            <Input type="file" hidden ref={picker} accept="image/png,image/jpeg,image/webp,image/gif,image/avif" aria-label="上传项目封面"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) void checkUpload(file);
                event.currentTarget.value = '';
              }} />
          </div>
          <h3>风景</h3>
          <div className="studio-project-choices">
            {landscapes.map(image => <Thumbnail key={image.ref} image={image} active={selected === image.ref} select={() => choose(image.ref)} />)}
          </div>
          {(images.length > 0 || upload) && <>
            <h3>项目图片</h3>
            <div className="studio-project-choices">
              {upload && <Thumbnail key={upload.name + upload.lastModified} image={{ name: upload.name, file: upload }} active={selected === 'upload'} select={() => choose('upload')} />}
              {images.map(asset => <Thumbnail key={asset.id} image={asset} active={selected === `asset:${asset.id}`} select={() => choose(`asset:${asset.id}`)} />)}
            </div>
          </>}
        </fieldset>
      </div>
      {error && <p role="alert" className="studio-dialog-error">{error}</p>}
      <DialogFooter>
        <Button variant="ghost" disabled={saving} onClick={onClose}>取消</Button>
        <Button disabled={saving || checking || !files || selected === (entry.libraryCover ?? '')} onClick={() => void save()}>{saving ? '正在保存…' : '保存封面'}</Button>
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}
