import { Menu } from '@base-ui/react/menu';
import StudioModal from './StudioModal';
import StarterIcon from './StarterIcon';
import StudioMediaPlayer from './StudioMediaPlayer';
import { useEffect, useRef, useState } from 'react';
import { AudioLines, ChevronLeft, ChevronRight, Download, Ellipsis, ExternalLink, FileImage, FolderOpen, Globe, Link2, Trash2, Video, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ProjectAsset } from './projectStore';

export type MediaEntry =
  | { key: string; kind: 'local'; asset: ProjectAsset; name: string; type: string; isImage: boolean; isAudio: boolean }
  | { key: string; kind: 'bundled'; path: string; url: string; name: string; type: string; isImage: boolean; isAudio: boolean };


export function formatBytes(bytes: number) {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMimeLabel(type: string) {
  const sub = type.split('/')[1];
  return sub ? sub.replace(/^x-/, '').replace(/mpeg/i, 'MP3').toUpperCase() : 'FILE';
}

export function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

export function useObjectUrl(file?: Blob) {
  const [object, setObject] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!file) { setObject(undefined); return; }
    const url = URL.createObjectURL(file);
    setObject({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return object && object.file === file ? object.url : '';
}

export function MediaArt({ entry }: { entry: MediaEntry }) {
  const local = useObjectUrl(entry.isImage && entry.kind === 'local' ? entry.asset.file : undefined);
  const src = entry.kind === 'local' ? local : entry.url;
  const [failed, setFailed] = useState(false);
  if (entry.isImage && src && !failed) return <img loading="lazy" decoding="async" src={src} alt="" onError={() => setFailed(true)} />;
  const Icon = entry.isImage ? FileImage : entry.isAudio ? AudioLines : Video;
  return <Icon />;
}

export default function MediaPreviewDialog({ items, index, onChangeIndex, onDelete, onNotice, onClose, onOpenLibrary, restoreFocus }: {
  items: MediaEntry[];
  index: number;
  onChangeIndex(next: number): void;
  onDelete?(asset: ProjectAsset): void;
  onNotice?(message: string, status?: 'done' | 'error'): void;
  onOpenLibrary?(): void;
  restoreFocus?(): void;
  onClose(): void;
}) {
  const item = items[index];
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [notice, setNotice] = useState('');
  const [imageInfo, setImageInfo] = useState<{ src: string; width: number; height: number }>();
  const [failedSrc, setFailedSrc] = useState<string>();
  useEffect(() => {
    const area = canvas.current;
    if (!zoomed || !area) return;
    // Keep the subject in view on zoom and when the phone rotates.
    const observer = new ResizeObserver(() => {
      area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
      area.scrollTop = (area.scrollHeight - area.clientHeight) / 2;
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [zoomed]);
  useEffect(() => {
    setNotice(''); setZoomed(false);
    const el = strip.current;
    const active = el?.querySelector<HTMLElement>('[aria-current="true"]');
    if (el && active) el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
  }, [item?.key]);
  function notify(message: string, status?: 'done' | 'error') { setNotice(message); onNotice?.(message, status); }
  const blobUrl = useObjectUrl(item?.kind === 'local' ? item.asset.file : undefined);

  useEffect(() => {
    if (items.length <= 1) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element) || !event.target.closest('.studio-media-preview-dialog')
        || event.target.closest('[role="menu"], input, textarea, [contenteditable="true"], audio, video, [role="slider"], [data-zoomed="true"]')) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); onChangeIndex((index - 1 + items.length) % items.length); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); onChangeIndex((index + 1) % items.length); }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [index, items.length, onChangeIndex]);

  if (!item) return null;
  const src = item.kind === 'local' ? blobUrl : item.url;
  const kind = item.isImage ? 'image' : item.isAudio ? 'audio' : item.type.startsWith('video/') ? 'video' : 'other';
  const label = { image: '图片', audio: '音频', video: '视频', other: '素材' }[kind];
  const sourceLabel = item.kind === 'bundled' ? '剧本内置素材'
    : item.asset.source?.kind === 'generated' ? `AI 生成${label}`
    : item.asset.source?.kind === 'web' ? '网页导入' : `项目${label}`;

  async function copyRef() {
    if (item.kind !== 'local') return;
    try { await navigator.clipboard.writeText(`asset:${item.asset.id}`); notify(`已复制 ${item.name} 的引用`); }
    catch { notify('当前浏览器无法写入剪贴板', 'error'); }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <StudioModal ref={surface} className="studio-asset-preview-dialog studio-media-preview-dialog" restoreFocus={restoreFocus} data-kind={kind}>
      <DialogHeader className="studio-asset-preview-header">
        <div className="studio-asset-preview-title">
          <DialogTitle aria-live="polite" title={item.name}>{item.name}</DialogTitle>
          <DialogDescription className="studio-asset-preview-meta">
            <span>{formatMimeLabel(item.type)}</span>
            {item.kind === 'local' && <span>{formatBytes(item.asset.file.size)}</span>}
            <span>{sourceLabel}</span>
            {src && imageInfo?.src === src && <span>{imageInfo.width} × {imageInfo.height}</span>}
            {items.length > 1 && <span className="studio-asset-preview-count">{index + 1} / {items.length}</span>}
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="studio-asset-preview-stage" data-kind={kind}>
        {kind === 'image' ? (
          src && failedSrc === src ? <p role="status" className="studio-media-preview-error">无法显示这张图片，可下载后查看。</p>
            : src ? <>
              <img className="studio-preview-light" src={src} alt="" aria-hidden="true" />
              <div className="studio-preview-canvas" ref={canvas} key={src} data-zoomed={zoomed} tabIndex={zoomed ? 0 : undefined}>
                <img src={src} alt={item.name} onError={() => setFailedSrc(src)}
                  onLoad={event => setImageInfo({ src, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
              </div>
              <Button className="studio-preview-zoom" variant="ghost" size="icon" aria-label={zoomed ? '适应窗口' : '放大图片'}
                title={zoomed ? '适应窗口' : '放大图片'} onClick={() => setZoomed(!zoomed)}>{zoomed ? <ZoomOut /> : <ZoomIn />}</Button>
            </> : <FileImage size={32} />
        ) : kind === 'audio' ? <div className="studio-audio-preview-card">
          <StarterIcon role="sound_designer" />
          {item.kind === 'local' && item.asset.voiceTake && <blockquote>{item.asset.voiceTake.text}</blockquote>}
          {src && <StudioMediaPlayer key={src} src={src} name={item.name} showSeekButtons take={item.kind === 'local' ? item.asset.file : undefined} />}
        </div> : kind === 'video' ? src && <StudioMediaPlayer key={src} src={src} name={item.name} video />
          : <p className="studio-media-preview-error">暂不支持内嵌预览此格式</p>}
      </div>
      {items.length > 1 && <div className="studio-preview-nav" role="group" aria-label="切换素材">
        <Button variant="ghost" size="icon" aria-label="上一个素材" title="上一个（←）"
          onClick={() => onChangeIndex((index - 1 + items.length) % items.length)}><ChevronLeft /></Button>
        <div className="studio-preview-strip" ref={strip}>
          {items.map((entry, i) => <Button key={entry.key} variant="ghost" aria-label={`预览 ${entry.name}`} title={entry.name}
            aria-current={index === i || undefined} onClick={() => onChangeIndex(i)}><MediaArt entry={entry} /></Button>)}
        </div>
        <Button variant="ghost" size="icon" aria-label="下一个素材" title="下一个（→）"
          onClick={() => onChangeIndex((index + 1) % items.length)}><ChevronRight /></Button>
      </div>}

      <DialogFooter className="studio-asset-preview-footer">
        {notice && <span className="studio-media-preview-notice" role="status">{notice}</span>}
        <Menu.Root>
          <Menu.Trigger render={<Button variant="ghost" className="studio-preview-more" aria-label="更多素材操作" />}><Ellipsis /></Menu.Trigger>
          <Menu.Portal container={surface}><Menu.Positioner side="top" align="start" sideOffset={5} className="z-50">
            <Menu.Popup className="studio-project-menu">
              {src && <Menu.LinkItem href={src} target="_blank" rel="noreferrer"><ExternalLink />新标签打开</Menu.LinkItem>}
              {onOpenLibrary && <Menu.Item onClick={() => { onClose(); onOpenLibrary(); }}><FolderOpen />在资源库查看</Menu.Item>}
              {item.kind === 'local' && item.asset.source?.kind === 'web' && <Menu.LinkItem href={item.asset.source.url} target="_blank" rel="noreferrer"><Globe />原始来源</Menu.LinkItem>}
              {item.kind === 'local' && onDelete && <Menu.Item className="studio-project-remove" onClick={() => requestAnimationFrame(() => onDelete(item.asset))}><Trash2 />删除素材</Menu.Item>}
            </Menu.Popup>
          </Menu.Positioner></Menu.Portal>
        </Menu.Root>
        {item.kind === 'local' && <Button variant="outline" size="sm" onClick={() => void copyRef()}><Link2 />复制引用</Button>}
        {src && <Button size="sm" onClick={() => triggerDownload(src, item.name)}><Download />下载</Button>}
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}

