import { useState } from 'react';
import { ChevronDown, Crop, Image as ImageIcon, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_COVER_CROP, coverRect, type CoverCrop, type PublicationArtwork } from '../portfolio/publicationArtwork';
import CoverCropDialog from './CoverCropDialog';
import { useObjectUrl } from './MediaPreviewDialog';
import type { ArtworkSource } from './publicationImages';

type ArtworkKind = 'cover' | 'titleImage';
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
  const [editing, setEditing] = useState(false);
  const size = loaded?.url === url ? loaded : undefined;
  const rect = size && coverRect(size.width, size.height, crop);
  return <>
    <button type="button" className="studio-publication-cover-crop" disabled={disabled || !size}
      aria-label="裁剪封面" onClick={() => setEditing(true)}>
      {url && failed !== url ? <img src={url} alt="" onLoad={event => setLoaded({
        url, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight,
      })} onError={() => setFailed(url)} style={size && rect ? {
        width: `${size.width / rect.width * 100}%`, height: `${size.height / rect.height * 100}%`,
        left: `${-rect.left / rect.width * 100}%`, top: `${-rect.top / rect.height * 100}%`,
      } : { visibility: 'hidden' }} /> : <span>图片无法预览</span>}
      {size && <span className="studio-publication-crop-badge"><Crop size={13} /> 裁剪</span>}
    </button>
    {editing && url && <CoverCropDialog url={url} name={source.name} initial={crop} onClose={() => setEditing(false)}
      onApply={next => { onCrop(next); setEditing(false); }} />}
  </>;
}

export default function PublicationArtworkFields({ artwork, images, publishedCover, publishedTitle, disabled, onChange, onUpload }: {
  artwork: PublicationArtwork;
  images: ArtworkSource[];
  publishedCover?: string;
  publishedTitle?: string;
  disabled: boolean;
  onChange(patch: PublicationArtwork): void;
  onUpload(file: File): Promise<ArtworkSource>;
}) {
  const [picker, setPicker] = useState<ArtworkKind>();
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const cover = artwork.cover;
  const matches = images.filter(source => source.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  function choose(kind: ArtworkKind, ref: string) {
    onChange(kind === 'cover' ? { cover: { ref, crop: cover?.ref === ref ? cover.crop : DEFAULT_COVER_CROP } } : { titleImage: ref });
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

  return <div className="studio-publication-artwork">
    {(['cover', 'titleImage'] as const).map(kind => {
      const ref = kind === 'cover' ? cover?.ref : artwork.titleImage;
      const source = images.find(image => image.ref === ref);
      const publishedUrl = kind === 'cover' ? publishedCover : publishedTitle;
      const retained = artwork[kind] === undefined && publishedUrl;
      const label = LABELS[kind];
      return <section key={kind} className="studio-publication-image">
        <header>
          <ImageIcon size={15} aria-hidden="true" />
          <div><strong>{label}</strong><small>{source?.name || (ref ? '素材已移除' : retained ? '沿用已发布图片' : kind === 'cover' ? '默认封面' : '使用文字标题')}</small></div>
          <Button type="button" variant="ghost" size="sm" disabled={disabled || uploading} aria-expanded={picker === kind}
            aria-label={`从素材库选择${label}`} onClick={() => { setPicker(picker === kind ? undefined : kind); setQuery(''); setError(''); }}>
            选图 <ChevronDown size={13} />
          </Button>
          {(ref || retained) && <Button type="button" variant="ghost" size="icon-xs" disabled={disabled || uploading}
            aria-label={`移除${label}`} onClick={() => onChange(kind === 'cover' ? { cover: null } : { titleImage: null })}><X size={14} /></Button>}
        </header>
        {picker === kind && <div className="studio-publication-picker" role="region" aria-label={`${label}素材`}>
          <div className="studio-publication-picker-tools">
            <input type="search" aria-label="搜索图片" placeholder="搜索图片" value={query} onChange={event => setQuery(event.target.value)} />
            <label className="studio-publication-upload">
              <Upload size={14} aria-hidden="true" />{uploading ? '正在上传…' : '上传图片'}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="sr-only"
                aria-label={`上传${label}`} disabled={disabled || uploading} onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  if (file) void upload(kind, file);
                }} />
            </label>
          </div>
          {error && <p role="alert" className="studio-dialog-error">{error}</p>}
          {matches.length ? <ul>{matches.map(image => <li key={image.ref}>
            <button type="button" disabled={disabled || uploading} aria-pressed={ref === image.ref} title={image.name} onClick={() => choose(kind, image.ref)}>
              <span><ArtworkThumbnail source={image} /></span><small>{image.name}</small>
            </button>
          </li>)}</ul> : <p className="studio-publication-empty">{query ? '没有匹配的图片' : '素材库暂无图片'}</p>}
        </div>}
        {kind === 'cover' && source && cover
          ? <CoverPreview key={source.ref} source={source} crop={cover.crop} disabled={disabled} onCrop={crop => onChange({ cover: { ...cover, crop } })} />
        : source || retained ? <div className={kind === 'cover' ? 'studio-publication-cover-retained' : 'studio-publication-title-preview'}>
          {source ? <ArtworkThumbnail source={source} /> : <img src={retained || undefined} alt={label} />}
        </div> : null}
      </section>;
    })}
  </div>;
}
