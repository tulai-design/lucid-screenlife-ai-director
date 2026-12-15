import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Image as ImageIcon, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DEFAULT_COVER_CROP, type CoverCrop, type PublicationArtwork, type PublicationTitleFont } from '../portfolio/publicationArtwork';
import CoverCropEditor from './CoverCropEditor';
import { useObjectUrl } from './MediaPreviewDialog';
import type { ArtworkSource } from './publicationImages';

export type ArtworkKind = 'cover' | 'titleImage';
const LABELS = { cover: '封面', titleImage: '图片标题' } as const;

function ArtworkThumbnail({ source }: { source: ArtworkSource }) {
  const url = useObjectUrl(source.file) || source.url;
  return url ? <img src={url} alt="" loading="lazy" /> : <ImageIcon size={17} aria-hidden="true" />;
}

function CoverPreview({ source, crop, disabled, onCrop }: {
  source: ArtworkSource; crop: CoverCrop; disabled: boolean; onCrop(crop: CoverCrop): void;
}) {
  const url = useObjectUrl(source.file) || source.url;
  const [loaded, setLoaded] = useState<{ url: string; width: number; height: number }>();
  const [failed, setFailed] = useState<string>();
  const [revision, setRevision] = useState(0);
  const size = loaded?.url === url ? loaded : undefined;

  useEffect(() => {
    if (!url) return;
    let current = true;
    const image = new Image();
    image.src = url;
    void image.decode().then(() => {
      if (current) setLoaded({ url, width: image.naturalWidth, height: image.naturalHeight });
    }, () => { if (current) setFailed(url); });
    return () => { current = false; };
  }, [url]);

  return url && size ? <CoverCropEditor key={revision} url={url} media={size} initial={crop} disabled={disabled}
    onChange={onCrop} onReset={() => { onCrop(DEFAULT_COVER_CROP); setRevision(value => value + 1); }} />
    : <div className="studio-publication-cover-retained" role="status">{url && failed === url ? '图片无法预览' : '正在读取图片…'}</div>;
}

export default function PublicationArtworkFields({ picker, setPicker, defaultCover, artwork, images, publishedCover, publishedTitle, title, titleFont, disabled, onChange, onUpload }: {
  picker?: ArtworkKind;
  setPicker(kind?: ArtworkKind): void;
  defaultCover: string;
  artwork: PublicationArtwork;
  images: ArtworkSource[];
  publishedCover?: string;
  publishedTitle?: string;
  title: string;
  titleFont: PublicationTitleFont;
  disabled: boolean;
  onChange(patch: PublicationArtwork): void;
  onUpload(file: File): Promise<ArtworkSource>;
}) {
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const coverPicker = useRef<HTMLButtonElement>(null);
  const titlePicker = useRef<HTMLButtonElement>(null);
  const pickerPanel = useRef<HTMLDivElement>(null);
  const lastPicker = useRef<ArtworkKind | undefined>(undefined);
  useEffect(() => {
    if (picker) {
      const panel = pickerPanel.current;
      if (!matchMedia('(pointer: coarse), (max-width: 600px)').matches) {
        panel?.querySelector('input')?.focus({ preventScroll: true });
      }
      panel?.scrollIntoView({ block: 'nearest' });
    } else if (lastPicker.current) {
      (lastPicker.current === 'cover' ? coverPicker : titlePicker).current?.focus();
    }
    lastPicker.current = picker;
  }, [picker]);
  const cover = artwork.cover;
  const matches = images.filter(source => source.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  function choose(kind: ArtworkKind, ref: string) {
    if (kind === 'cover' && ref !== cover?.ref) onChange({ cover: { ref, crop: DEFAULT_COVER_CROP } });
    if (kind === 'titleImage' && ref !== artwork.titleImage) onChange({ titleImage: ref });
    setPicker(undefined);
    setError('');
  }

  async function upload(kind: ArtworkKind, file: File) {
    setUploading(true);
    setError('');
    try {
      const source = await onUpload(file);
      choose(kind, source.ref);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法上传发布图片'); }
    finally { setUploading(false); }
  }

  const coverSource = images.find(image => image.ref === cover?.ref);
  const titleSource = images.find(image => image.ref === artwork.titleImage);
  const retainedCover = artwork.cover === undefined ? publishedCover : undefined;
  const retainedTitle = artwork.titleImage === undefined ? publishedTitle : undefined;
  const titleUrl = useObjectUrl(titleSource?.file) || titleSource?.url || retainedTitle;

  function togglePicker(kind: ArtworkKind) {
    setPicker(picker === kind ? undefined : kind);
    setQuery('');
    setError('');
  }

  function artworkHeader(kind: ArtworkKind, name: string, canClear: boolean) {
    return <header className="studio-publication-image-heading">
      <ImageIcon size={15} aria-hidden="true" />
      <div><strong>{LABELS[kind]}</strong><small title={name}>{name}</small></div>
      <Button ref={kind === 'cover' ? coverPicker : titlePicker} type="button" variant="ghost" size="sm" disabled={disabled || uploading} aria-expanded={picker === kind}
        aria-label={`从素材库选择${LABELS[kind]}`} onClick={() => togglePicker(kind)}>
        {picker === kind ? '收起' : '选图'} <ChevronDown size={13} />
      </Button>
      {canClear && <Button type="button" variant="ghost" size="icon-xs" disabled={disabled || uploading}
        aria-label={`移除${LABELS[kind]}`} onClick={() => {
          onChange(kind === 'cover' ? { cover: null } : { titleImage: null });
          if (picker === kind) setPicker(undefined);
        }}><X size={14} /></Button>}
    </header>;
  }

  return <div className="studio-publication-artwork">
    {artworkHeader('cover', coverSource?.name ?? (cover ? '素材已移除' : retainedCover ? '沿用已发布封面' : '默认封面'), Boolean(cover || retainedCover))}
    <div className="studio-publication-artwork-slot">
      {picker ? <div ref={pickerPanel} className="studio-publication-picker" role="region" aria-label={`${LABELS[picker]}素材`}>
        <div className="studio-publication-picker-tools">
          <Input type="search" aria-label={`搜索${LABELS[picker]}素材`} placeholder="搜索图片" value={query}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
          <Label className="studio-publication-upload">
            <Upload size={14} aria-hidden="true" />{uploading ? '正在上传…' : '上传图片'}
            <Input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="sr-only"
              aria-label={`上传${LABELS[picker]}`} disabled={disabled || uploading} onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) void upload(picker, file);
              }} />
          </Label>
        </div>
        {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        {matches.length ? <ul>{matches.map(image => <li key={image.ref}>
          <Button type="button" variant="ghost" disabled={disabled || uploading}
            aria-pressed={(picker === 'cover' ? cover?.ref : artwork.titleImage) === image.ref}
            title={image.name} onClick={() => choose(picker, image.ref)}>
            <span><ArtworkThumbnail source={image} /></span><small>{image.name}</small>
          </Button>
        </li>)}</ul> : <p className="studio-publication-empty">{query ? '没有匹配的图片' : '素材库暂无图片'}</p>}
      </div> : <>
        {coverSource && cover
          ? <CoverPreview key={coverSource.ref} source={coverSource} crop={cover.crop} disabled={disabled}
            onCrop={crop => { if (Math.abs(crop.zoom - cover.crop.zoom) > 1e-5 || Math.abs(crop.x - cover.crop.x) > 1e-5 ||
              Math.abs(crop.y - cover.crop.y) > 1e-5) onChange({ cover: { ...cover, crop } }); }} />
          : <div className="studio-publication-cover-retained"><img src={retainedCover || defaultCover} alt="封面预览" /></div>}
        <div className="studio-publication-title-overlay">
          {titleUrl ? <img src={titleUrl} alt="图片标题预览" /> :
            <span className="studio-publication-title-preview publication-title-text" data-title-font={titleFont}>{title}</span>}
        </div>
      </>}
    </div>
    {artworkHeader('titleImage', titleSource?.name ?? (artwork.titleImage ? '素材已移除' : retainedTitle ? '沿用已发布图片' : '使用文字标题'), Boolean(artwork.titleImage || retainedTitle))}
  </div>;
}
