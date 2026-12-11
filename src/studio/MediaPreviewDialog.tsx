import StudioMediaPlayer from './StudioMediaPlayer';
import { useEffect, useState } from 'react';
import { AudioLines, ChevronLeft, ChevronRight, Download, ExternalLink, FileImage, FolderOpen, Globe, Link2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
  const [notice, setNotice] = useState('');
  const [imageInfo, setImageInfo] = useState<{ src: string; width: number; height: number }>();
  const [failedSrc, setFailedSrc] = useState<string>();
  useEffect(() => { setNotice(''); }, [item?.key]);
  function notify(message: string, status?: 'done' | 'error') { setNotice(message); onNotice?.(message, status); }
  const blobUrl = useObjectUrl(item?.kind === 'local' ? item.asset.file : undefined);

  useEffect(() => {
    if (items.length <= 1) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"], audio, video')) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); onChangeIndex((index - 1 + items.length) % items.length); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); onChangeIndex((index + 1) % items.length); }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [index, items.length, onChangeIndex]);

  if (!item) return null;
  const src = item.kind === 'local' ? blobUrl : item.url;
  const sourceLabel = item.kind === 'bundled'
    ? '剧本内置素材'
    : item.asset.source?.kind === 'generated'
      ? 'AI 生成图片'
      : item.asset.source?.kind === 'web'
        ? '网页导入'
        : item.isImage ? '项目图片' : '项目音频';

  async function copyRef() {
    if (item.kind !== 'local') return;
    try { await navigator.clipboard.writeText(`asset:${item.asset.id}`); notify(`已复制 ${item.name} 的引用`); }
    catch { notify('当前浏览器无法写入剪贴板', 'error'); }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-asset-preview-dialog studio-media-preview-dialog"
      onCloseAutoFocus={event => { if (restoreFocus) { event.preventDefault(); restoreFocus(); } }}>
      <DialogHeader className="studio-asset-preview-header">
        <div className="studio-asset-preview-title">
          <DialogTitle title={item.name}>{item.name}</DialogTitle>
          <DialogDescription className="studio-asset-preview-meta">
            <span>{formatMimeLabel(item.type)}</span>
            {item.kind === 'local' && <span>{formatBytes(item.asset.file.size)}</span>}
            <span>{sourceLabel}</span>
            {src && imageInfo?.src === src && <span>{imageInfo.width} × {imageInfo.height}</span>}
            {items.length > 1 && <span className="studio-asset-preview-count">{index + 1} / {items.length}</span>}
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="studio-asset-preview-stage" data-kind={item.isImage ? 'image' : 'audio'}>
        {items.length > 1 && <Button variant="outline" size="icon-sm" className="studio-preview-nav is-prev" aria-label="上一个素材" title="上一个（←）"
          onClick={() => onChangeIndex((index - 1 + items.length) % items.length)}><ChevronLeft size={16} /></Button>}
        {item.isImage ? (
          src && failedSrc === src ? <p role="status" className="studio-media-preview-error">无法显示这张图片，可下载后查看。</p>
            : src ? <img key={src} src={src} alt={item.name}
              onLoad={event => setImageInfo({ src, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
              onError={() => setFailedSrc(src)} /> : <FileImage size={32} />
        ) : item.isAudio || item.type.startsWith('video/') ? (
          <div className="studio-audio-preview-card">
            <span className="studio-audio-preview-icon"><AudioLines size={28} /></span>
            <strong title={item.name}>{item.name}</strong>
            {src && <StudioMediaPlayer key={src} src={src} name={item.name} video={item.type.startsWith('video/')} />}
          </div>
        ) : (
          <div className="studio-audio-preview-card">
            <span className="studio-audio-preview-icon"><FileImage size={28} /></span>
            <strong>暂不支持内嵌预览此格式</strong>
          </div>
        )}
        {items.length > 1 && <Button variant="outline" size="icon-sm" className="studio-preview-nav is-next" aria-label="下一个素材" title="下一个（→）"
          onClick={() => onChangeIndex((index + 1) % items.length)}><ChevronRight size={16} /></Button>}
      </div>

      <DialogFooter className="studio-asset-preview-footer">
        {onOpenLibrary && <Button size="sm" variant="ghost" onClick={() => { onClose(); onOpenLibrary(); }}><FolderOpen size={14} /> 在资源库查看</Button>}
        {notice && <span className="studio-media-preview-notice" role="status">{notice}</span>}
        {item.kind === 'local' && onDelete && <Button variant="ghost" size="sm" className="studio-delete-skill studio-danger-ghost"
          onClick={() => onDelete(item.asset)}><Trash2 size={14} /> 删除素材</Button>}
        {item.kind === 'local' && item.asset.source?.kind === 'web' && <Button variant="ghost" size="sm" asChild>
          <a href={item.asset.source.url} target="_blank" rel="noreferrer"><Globe size={14} /> 原始来源</a>
        </Button>}
        {item.kind === 'local' && <Button variant="outline" size="sm" onClick={() => void copyRef()}><Link2 size={14} /> 复制引用</Button>}
        {src && <Button variant="outline" size="sm" onClick={() => triggerDownload(src, item.name)}><Download size={14} /> 下载</Button>}
        {src && <Button variant="outline" size="sm" asChild><a href={src} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 新标签打开</a></Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

