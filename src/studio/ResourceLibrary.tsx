import {
  useCallback, useEffect, useId, useMemo, useRef, useState,
  type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react';
import {
  AudioLines, Check, ChevronLeft, ChevronRight, Code2, Copy, Download, ExternalLink, Eye, FileImage, FileText,
  FolderOpen, Globe, Info, LayoutGrid, Link2, List, MonitorPlay, Plus, Search, Trash2, Upload, X,
} from 'lucide-react';
import FileUpload from '@/components/kokonutui/file-upload';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RESEARCH_TEXT_LIMIT, RESOURCE_URL_LIMIT, type SearchSource } from '../director/agentProtocol';
import { ASSET_TYPES, MAX_PROJECT_ASSET_BYTES, bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import MessageMarkdown from './MessageMarkdown';
import WorkspaceDeleteDialog, { type DeleteTargetKind } from './WorkspaceDeleteDialog';
import {
  sourceUrl,
  type ManuscriptResource, type ProjectAsset, type ProjectResource, type ResearchResource,
  type StudioEpisode, type StudioProject,
} from './projectStore';

export type ResourceFolderKey = 'scripts' | 'manuscripts' | 'research' | 'media';
export type ResourceLocation = ResourceFolderKey | 'projects' | undefined;

type ViewMode = 'icons' | 'list';

type MediaEntry =
  | { key: string; kind: 'local'; asset: ProjectAsset; name: string; type: string; isImage: boolean; isAudio: boolean }
  | { key: string; kind: 'bundled'; path: string; url: string; name: string; type: string; isImage: boolean; isAudio: boolean };

type FinderFile =
  | {
    id: string;
    folder: 'scripts';
    kind: 'script';
    name: string;
    subtitle: string;
    ext: string;
    kindLabel: string;
    meta: string;
    sizeLabel: string;
    updatedAt: number;
    episode: StudioEpisode;
    lineCount: number;
    byteSize: number;
  }
  | {
    id: string;
    folder: 'manuscripts';
    kind: 'manuscript';
    name: string;
    subtitle: string;
    ext: string;
    kindLabel: string;
    meta: string;
    sizeLabel: string;
    updatedAt: number;
    resource: ManuscriptResource;
    charCount: number;
    byteSize: number;
  }
  | {
    id: string;
    folder: 'research';
    kind: 'research';
    name: string;
    subtitle: string;
    ext: string;
    kindLabel: string;
    meta: string;
    sizeLabel: string;
    updatedAt: number;
    resource: ResearchResource;
    hostname: string;
  }
  | {
    id: string;
    folder: 'media';
    kind: 'media';
    name: string;
    subtitle: string;
    ext: string;
    kindLabel: string;
    meta: string;
    sizeLabel: string;
    updatedAt: number;
    entry: MediaEntry;
    sourceLabel: string;
  };

interface FolderSpec {
  key: ResourceFolderKey;
  id: string;
  name: string;
  description: string;
  kindLabel: string;
  count: number;
  totalBytes: number;
  updatedAt: number;
  files: FinderFile[];
}

interface ContextMenuState {
  x: number;
  y: number;
  target: { type: 'folder'; folder: FolderSpec } | { type: 'file'; file: FinderFile };
}

interface Props {
  project: StudioProject;
  episodes: StudioEpisode[];
  resources: ProjectResource[];
  assets: ProjectAsset[];
  projectOptions: { id: string; title: string }[];
  onOpenProject(id: string): void;
  loading: boolean;
  folder?: ResourceLocation;
  imageLink?: string;
  onImageLinkHandled(): void;
  onFolderChange(folder: ResourceLocation): void;
  onOpenEpisode(episodeId: string, view?: 'script' | 'stage'): void;
  onUpload(files: File[], source?: ProjectAsset['source']): Promise<ProjectAsset[]>;
  onSaveResearch(source: SearchSource): Promise<unknown>;
  onDeleteResource(id: string): Promise<unknown>;
  onDeleteAsset(id: string): Promise<unknown>;
  onNotice(message: string): void;
}

const textEncoder = new TextEncoder();

function byteLength(text: string) {
  return textEncoder.encode(text).length;
}

function formatBytes(bytes: number) {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp?: number) {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function formatDateTime(timestamp?: number) {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function formatMimeLabel(type: string) {
  const sub = type.split('/')[1];
  return sub ? sub.replace(/^x-/, '').replace(/mpeg/i, 'MP3').toUpperCase() : 'FILE';
}

function safeHostname(url: string) {
  try { return new URL(url).hostname; }
  catch { return url; }
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

function downloadTextFile(text: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  triggerDownload(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadManuscript(resource: ManuscriptResource) {
  downloadTextFile(resource.text, `${resource.title.replace(/[\\/:*?"<>|]/g, '-')}.md`, 'text/markdown');
}

function downloadEpisodeScript(episode: StudioEpisode) {
  const filename = episode.scriptFile || `episode-${String(episode.number).padStart(2, '0')}.jsonl`;
  downloadTextFile(episode.script, filename, 'application/x-ndjson');
}

function useObjectUrl(file?: Blob) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url;
}

const FOLDER_STAMPS: Record<'root' | ResourceFolderKey, ReadonlyArray<readonly [number, number, number]>> = {
  root: [
    [0, 0, 0], [1, 0, 120], [2, 0, 240],
    [0, 1, 120], [1, 1, 240], [2, 1, 360],
    [0, 2, 240], [1, 2, 360], [2, 2, 480],
  ],
  scripts: [
    [0, 0, 0], [2, 0, 240],
    [0, 1, 120], [1, 1, 240], [2, 1, 360],
    [0, 2, 240], [2, 2, 480],
  ],
  manuscripts: [
    [0, 0, 0], [1, 0, 120], [2, 0, 240],
    [0, 1, 120], [1, 1, 240],
    [0, 2, 240], [1, 2, 360], [2, 2, 480],
  ],
  research: [
    [1, 0, 0],
    [0, 1, 120], [1, 1, 240], [2, 1, 360],
    [1, 2, 480],
  ],
  media: [
    [0, 0, 0], [1, 0, 120], [2, 0, 240],
    [0, 1, 120], [2, 1, 360],
    [0, 2, 240], [1, 2, 360], [2, 2, 480],
  ],
};

function FinderFolderIcon({ variant = 'root', size = 64, busy = false }: {
  variant?: 'root' | ResourceFolderKey;
  size?: number;
  busy?: boolean;
}) {
  const gradientId = useId();
  const small = size <= 20;
  const stamp = FOLDER_STAMPS[variant];
  return <span className="studio-finder-folder" data-small={small ? '' : undefined} aria-hidden="true" style={{ width: size, height: size }}>
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="18" x2="0" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--finder-folder-top)" />
          <stop offset="1" stopColor="var(--finder-folder-bottom)" />
        </linearGradient>
      </defs>
      <path d="M6 13.5C6 11.6 7.6 10 9.5 10h14.2c1 0 1.9.4 2.6 1.1l2.6 2.7c.7.7 1.6 1.1 2.6 1.1H54.5c1.9 0 3.5 1.6 3.5 3.5V50c0 1.9-1.6 3.5-3.5 3.5h-45C7.6 53.5 6 51.9 6 50V13.5Z" fill="var(--finder-folder-back)" />
      <path d="M5 21.8c0-1.9 1.6-3.5 3.5-3.5h47c1.9 0 3.5 1.6 3.5 3.5v28.7c0 1.9-1.6 3.5-3.5 3.5h-47C6.6 54 5 52.4 5 50.5V21.8Z" fill={`url(#${gradientId})`} />
      <path d="M8.5 18.8h47" stroke="var(--finder-folder-edge)" strokeWidth="1" opacity="0.7" />
      {!small && <g className="studio-finder-stamp" data-busy={busy ? '' : undefined}>
        {stamp.map(([col, row, delay]) => {
          const x = 24.5 + col * 5.5;
          const y = 27.5 + row * 5.5;
          return <g key={`${col}-${row}`} style={{ animationDelay: `${delay}ms` }}>
            <rect x={x} y={y + 0.6} width="4" height="4" rx="1" fill="var(--finder-stamp-light)" />
            <rect x={x} y={y} width="4" height="4" rx="1" fill="var(--finder-stamp)" />
          </g>;
        })}
      </g>}
    </svg>
  </span>;
}

function FinderDocIcon({ ext, kind, size = 64 }: {
  ext: string;
  kind: 'script' | 'manuscript' | 'research' | 'audio' | 'generic';
  size?: number;
}) {
  const small = size <= 20;
  const glyphSize = Math.max(10, Math.round(size * 0.28));
  const glyph = kind === 'script'
    ? <Code2 size={glyphSize} strokeWidth={1.85} />
    : kind === 'manuscript'
      ? <FileText size={glyphSize} strokeWidth={1.85} />
      : kind === 'research'
        ? <Globe size={glyphSize} strokeWidth={1.85} />
        : kind === 'audio'
          ? <AudioLines size={glyphSize} strokeWidth={1.85} />
          : <FileImage size={glyphSize} strokeWidth={1.85} />;

  return <span className="studio-finder-doc" data-kind={kind} data-small={small ? '' : undefined} aria-hidden="true"
    style={{ width: size, height: size, '--finder-s': size } as React.CSSProperties}>
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <path d="M13 6.5A3.5 3.5 0 0 1 16.5 3H39l12 12v42.5a3.5 3.5 0 0 1-3.5 3.5h-31A3.5 3.5 0 0 1 13 57.5v-51Z"
        fill="var(--finder-page)" stroke="var(--finder-page-stroke)" strokeWidth={small ? 2.6 : 1.2} />
      <path d="M39 3v9.5a2.5 2.5 0 0 0 2.5 2.5H51L39 3Z" fill="var(--finder-page-fold)" />
    </svg>
    {!small && <>
      <span className="studio-finder-doc-logo">{glyph}</span>
      <span className="studio-finder-doc-type">{ext.slice(0, 5)}</span>
    </>}
  </span>;
}

function FinderMediaArt({ entry, variant }: { entry: MediaEntry; variant: 'icon' | 'list' | 'inspector' }) {
  const localFile = entry.kind === 'local' ? entry.asset.file : undefined;
  const blobUrl = useObjectUrl(localFile);
  const src = entry.kind === 'local' ? blobUrl : entry.url;
  const size = variant === 'inspector' ? 88 : variant === 'icon' ? 64 : 16;

  if (entry.isImage && src) {
    return <span className={`studio-finder-thumb is-${variant}`} aria-hidden="true">
      <img src={src} alt="" loading="lazy" />
    </span>;
  }
  return <FinderDocIcon ext={formatMimeLabel(entry.type)} kind={entry.isAudio ? 'audio' : 'generic'} size={size} />;
}

function FinderFileArt({ file, variant }: { file: FinderFile; variant: 'icon' | 'list' | 'inspector' }) {
  const size = variant === 'inspector' ? 88 : variant === 'icon' ? 64 : 16;
  if (file.kind === 'media') return <FinderMediaArt entry={file.entry} variant={variant} />;
  return <FinderDocIcon ext={file.ext} kind={file.kind} size={size} />;
}

function InspectorAudioPlayer({ entry }: { entry: MediaEntry }) {
  const blobUrl = useObjectUrl(entry.kind === 'local' ? entry.asset.file : undefined);
  const src = entry.kind === 'local' ? blobUrl : entry.url;
  if (!entry.isAudio || !src) return null;
  return <audio key={src} className="studio-finder-inline-audio" controls src={src} preload="metadata" />;
}

function QuickLookMediaDialog({ items, index, onChangeIndex, onDelete, onNotice, onClose }: {
  items: MediaEntry[];
  index: number;
  onChangeIndex(next: number): void;
  onDelete(asset: ProjectAsset): void;
  onNotice(message: string): void;
  onClose(): void;
}) {
  const item = items[index];
  const blobUrl = useObjectUrl(item?.kind === 'local' ? item.asset.file : undefined);

  useEffect(() => {
    if (items.length <= 1) return;
    function onKeyDown(event: KeyboardEvent) {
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
    try { await navigator.clipboard.writeText(`asset:${item.asset.id}`); onNotice(`已复制 ${item.name} 的引用`); }
    catch { onNotice('当前浏览器无法写入剪贴板'); }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-asset-preview-dialog">
      <DialogHeader className="studio-asset-preview-header">
        <div className="studio-asset-preview-title">
          <DialogTitle title={item.name}>{item.name}</DialogTitle>
          <DialogDescription className="studio-asset-preview-meta">
            <span>{formatMimeLabel(item.type)}</span>
            {item.kind === 'local' && <span>{formatBytes(item.asset.file.size)}</span>}
            <span>{sourceLabel}</span>
            {item.kind === 'local' && <code>asset:{item.asset.id}</code>}
            {items.length > 1 && <span className="studio-asset-preview-count">{index + 1} / {items.length}</span>}
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="studio-asset-preview-stage" data-kind={item.isImage ? 'image' : 'audio'}>
        {items.length > 1 && <Button variant="outline" size="icon-sm" className="studio-preview-nav is-prev" aria-label="上一个素材" title="上一个（←）"
          onClick={() => onChangeIndex((index - 1 + items.length) % items.length)}><ChevronLeft size={16} /></Button>}
        {item.isImage ? (
          src ? <img src={src} alt={item.name} /> : <FileImage size={32} />
        ) : item.isAudio ? (
          <div className="studio-audio-preview-card">
            <span className="studio-audio-preview-icon"><AudioLines size={28} /></span>
            <strong title={item.name}>{item.name}</strong>
            {src && <audio key={src} controls src={src} preload="metadata" />}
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
        {item.kind === 'local' && <Button variant="ghost" size="sm" className="studio-delete-skill studio-danger-ghost"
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

function QuickLookDocumentDialog({ file, onOpenEpisode, onDelete, onClose }: {
  file: Extract<FinderFile, { kind: 'script' | 'manuscript' | 'research' }>;
  onOpenEpisode(episodeId: string, view?: 'script' | 'stage'): void;
  onDelete(target: { id: string; label: string; kind: Extract<DeleteTargetKind, 'manuscript' | 'research'> }): void;
  onClose(): void;
}) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-finder-look-dialog">
      <DialogHeader className="studio-asset-preview-header">
        <div className="studio-asset-preview-title">
          <DialogTitle title={file.name}>{file.name}</DialogTitle>
          <DialogDescription className="studio-asset-preview-meta">
            <span>{file.kindLabel}</span>
            <span>{file.ext}</span>
            <span>{file.meta}</span>
            <span>{formatDate(file.updatedAt)}</span>
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="studio-finder-look-scroll">
        {file.kind === 'manuscript' && <div className="studio-finder-look-md"><MessageMarkdown text={file.resource.text} /></div>}
        {file.kind === 'script' && (
          file.episode.script.trim() ? (
            <pre className="studio-finder-look-code"><code>{file.episode.script}</code></pre>
          ) : (
            <div className="studio-finder-look-empty">
              <Code2 size={24} />
              <strong>本集剧本暂为空</strong>
              <p>可在对话中让团队撰写脚本，或直接进入剧本编辑器编写 JSONL 步骤。</p>
            </div>
          )
        )}
        {file.kind === 'research' && <div className="studio-finder-look-research">
          <a className="studio-finder-look-url" href={file.resource.url} target="_blank" rel="noreferrer">
            <Globe size={14} />
            <span>{file.resource.url}</span>
            <ExternalLink size={13} />
          </a>
          {file.resource.snippet ? (
            <p className="studio-finder-look-snippet">{file.resource.snippet}</p>
          ) : (
            <p className="studio-finder-look-muted">该条资料暂无摘要笔记。</p>
          )}
        </div>}
      </div>

      <DialogFooter className="studio-asset-preview-footer">
        {file.kind === 'script' && <>
          <Button variant="outline" size="sm" onClick={() => downloadEpisodeScript(file.episode)}><Download size={14} /> 导出 JSONL</Button>
          <Button variant="outline" size="sm" onClick={() => { onClose(); onOpenEpisode(file.episode.id, 'stage'); }}><MonitorPlay size={14} /> 舞台播放</Button>
          <Button size="sm" onClick={() => { onClose(); onOpenEpisode(file.episode.id, 'script'); }}><Code2 size={14} /> 打开剧本编辑器</Button>
        </>}
        {file.kind === 'manuscript' && <>
          <Button variant="ghost" size="sm" className="studio-delete-skill studio-danger-ghost"
            onClick={() => onDelete({ id: file.resource.id, label: file.resource.title, kind: 'manuscript' })}><Trash2 size={14} /> 删除原稿</Button>
          <Button variant="outline" size="sm" onClick={() => downloadManuscript(file.resource)}><Download size={14} /> 导出 MD</Button>
        </>}
        {file.kind === 'research' && <>
          <Button variant="ghost" size="sm" className="studio-delete-skill studio-danger-ghost"
            onClick={() => onDelete({ id: file.resource.id, label: file.resource.title, kind: 'research' })}><Trash2 size={14} /> 删除资料</Button>
          <Button size="sm" asChild><a href={file.resource.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 打开来源网页</a></Button>
        </>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

const imageExtensions: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};

async function downloadImage(value: string) {
  const url = sourceUrl(value);
  if (new URL(url).protocol !== 'https:') throw new Error('请输入 HTTPS 图片直链');
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000) });
  } catch { throw new Error('浏览器无法读取此链接。可以先下载图片，再从本地上传。'); }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const extension = imageExtensions[type];
  if (!response.ok || !extension || !response.body) {
    await response.body?.cancel();
    throw new Error('此链接未返回可导入的图片。可以先下载图片，再从本地上传。');
  }
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PROJECT_ASSET_BYTES) {
        await reader.cancel();
        throw new Error('单张图片最多 25 MB');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const tail = new URL(url).pathname.split('/').pop() ?? '';
  let basename: string;
  try { basename = decodeURIComponent(tail); }
  catch { basename = ''; }
  const name = basename.replace(/\.[a-z\d]{1,8}$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 100);
  const filename = `${name || '网页图片'}.${extension}`;
  return { file: new File(chunks, filename, { type }), url };
}

function ResourceDialog({ mode, initialUrl, onSaveResearch, onUpload, onClose, onNotice }: {
  mode: 'research' | 'image';
  initialUrl?: string;
  onSaveResearch: Props['onSaveResearch'];
  onUpload: Props['onUpload'];
  onClose(): void;
  onNotice(message: string): void;
}) {
  const [url, setUrl] = useState(initialUrl ?? '');
  const [title, setTitle] = useState('');
  const [snippet, setSnippet] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const image = mode === 'image';
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      if (image) {
        const imported = await downloadImage(url);
        await onUpload([imported.file], { kind: 'web', url: imported.url });
      } else await onSaveResearch({ url, title, snippet });
      onClose();
      onNotice(image ? '图片已存入项目资源库' : '资料已存入项目资源库');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '资源保存失败'); }
    finally { setSaving(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="studio-dialog studio-capability-dialog">
      <DialogHeader>
        <DialogTitle>{image ? '导入图片链接' : '添加参考资料'}</DialogTitle>
        <DialogDescription>{image ? '从允许浏览器读取的 HTTPS 图片直链导入，并保留来源。' : '保留来源链接和摘要，可以在任何一集的群聊中引用。'}</DialogDescription>
      </DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => void save(event)}>
        <Label htmlFor="studio-resource-url">{image ? '图片直链' : '来源链接'}</Label>
        <Input id="studio-resource-url" type="url" value={url} onChange={event => setUrl(event.target.value)} required maxLength={RESOURCE_URL_LIMIT} disabled={saving} placeholder="https://" autoFocus />
        {!image && <>
          <Label htmlFor="studio-research-title">标题</Label>
          <Input id="studio-research-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={255} disabled={saving} />
          <Label htmlFor="studio-research-summary">摘要或笔记</Label>
          <Textarea id="studio-research-summary" value={snippet} onChange={event => setSnippet(event.target.value)} rows={4} maxLength={RESEARCH_TEXT_LIMIT} disabled={saving} />
        </>}
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" type="button" disabled={saving} onClick={onClose}><X size={14} /> 取消</Button>
          <Button type="submit" disabled={saving || !url.trim()}><Check size={14} /> {saving ? '正在保存…' : '保存到项目'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function ResourceLibrary({
  project, episodes, resources, assets, projectOptions, onOpenProject, loading, folder, imageLink, onImageLinkHandled,
  onFolderChange, onOpenEpisode, onUpload, onSaveResearch, onDeleteResource, onDeleteAsset, onNotice,
}: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>('icons');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const [expanded, setExpanded] = useState<Record<ResourceFolderKey, boolean>>({
    scripts: false, manuscripts: false, research: false, media: false,
  });
  const [history, setHistory] = useState<ResourceLocation[]>(() =>
    folder === 'projects' ? ['projects'] : folder ? ['projects', undefined, folder] : ['projects', undefined]);
  const [historyIndex, setHistoryIndex] = useState(folder === 'projects' ? 0 : folder ? 2 : 1);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [inspectorSheetOpen, setInspectorSheetOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>();
  const [mediaDialog, setMediaDialog] = useState<'upload' | 'image' | 'research'>();
  const [quickLookFileId, setQuickLookFileId] = useState<string>();
  const [deleting, setDeleting] = useState<{ id: string; label: string; kind: Extract<DeleteTargetKind, 'asset' | 'manuscript' | 'research'> }>();
  const contentRef = useRef<HTMLDivElement>(null);

  const atProjects = folder === 'projects';
  const locked = loading || !project.id || atProjects;
  const inputMode = imageLink ? 'image' : mediaDialog;

  // Keep local history synced when route `folder` changes externally
  useEffect(() => {
    setHistory(prev => {
      if (prev[historyIndex] === folder) return prev;
      const next = [...prev.slice(0, historyIndex + 1), folder];
      setHistoryIndex(next.length - 1);
      return next;
    });
    setSelectedId(undefined);
    setContextMenu(undefined);
  }, [folder]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigateFolder = useCallback((next?: ResourceLocation) => {
    if (next === folder) return;
    setHistory(prev => {
      const sliced = prev.slice(0, historyIndex + 1);
      sliced.push(next);
      return sliced;
    });
    setHistoryIndex(i => i + 1);
    setSelectedId(undefined);
    setContextMenu(undefined);
    onFolderChange(next);
  }, [folder, historyIndex, onFolderChange]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  function goBack() {
    if (!canGoBack) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setSelectedId(undefined);
    setContextMenu(undefined);
    onFolderChange(history[nextIndex]);
  }

  function goForward() {
    if (!canGoForward) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setSelectedId(undefined);
    setContextMenu(undefined);
    onFolderChange(history[nextIndex]);
  }

  const mediaEntries = useMemo<MediaEntry[]>(() => {
    const localEntries: MediaEntry[] = [...assets]
      .sort((a, b) => b.addedAt - a.addedAt)
      .map(asset => ({
        key: `asset:${asset.id}`,
        kind: 'local',
        asset,
        name: asset.name,
        type: asset.type,
        isImage: asset.type.startsWith('image/'),
        isAudio: asset.type.startsWith('audio/'),
      }));
    const bundledEntries: MediaEntry[] = project.bundledAssets.map(path => {
      const url = resolveStoryAssetUrl(path, project.baseUrl) ?? path;
      const type = bundledAssetType(path) ?? '';
      return {
        key: `bundled:${path}`,
        kind: 'bundled',
        path,
        url,
        name: path.split('/').pop() ?? path,
        type,
        isImage: type.startsWith('image/'),
        isAudio: type.startsWith('audio/'),
      };
    });
    return [...localEntries, ...bundledEntries];
  }, [assets, project.bundledAssets, project.baseUrl]);

  const folders = useMemo<FolderSpec[]>(() => {
    const scriptFiles: FinderFile[] = [...episodes]
      .sort((a, b) => a.number - b.number)
      .map(episode => {
        const lineCount = episode.script.trim() ? episode.script.trim().split('\n').length : 0;
        const size = byteLength(episode.script);
        return {
          id: `script:${episode.id}`,
          folder: 'scripts',
          kind: 'script',
          name: `第 ${episode.number} 集 · ${episode.title}`,
          subtitle: episode.scriptFile || `episode-${String(episode.number).padStart(2, '0')}.jsonl`,
          ext: 'JSONL',
          kindLabel: '剧集脚本',
          meta: lineCount ? `v${episode.revision} · ${lineCount} 行` : '空白脚本',
          sizeLabel: formatBytes(size),
          updatedAt: episode.updatedAt,
          episode,
          lineCount,
          byteSize: size,
        };
      });

    const manuscriptFiles: FinderFile[] = resources
      .filter((item): item is ManuscriptResource => item.kind === 'manuscript')
      .map(resource => {
        const size = byteLength(resource.text);
        const charCount = resource.text.replace(/\s+/g, '').length;
        return {
          id: `manuscript:${resource.id}`,
          folder: 'manuscripts',
          kind: 'manuscript',
          name: resource.title,
          subtitle: `${charCount.toLocaleString()} 字`,
          ext: 'MD',
          kindLabel: '项目原稿',
          meta: `${charCount.toLocaleString()} 字`,
          sizeLabel: formatBytes(size),
          updatedAt: resource.createdAt,
          resource,
          charCount,
          byteSize: size,
        };
      });

    const researchFiles: FinderFile[] = resources
      .filter((item): item is ResearchResource => item.kind === 'research')
      .map(resource => {
        const host = safeHostname(resource.url);
        return {
          id: `research:${resource.id}`,
          folder: 'research',
          kind: 'research',
          name: resource.title,
          subtitle: host,
          ext: 'WEB',
          kindLabel: '参考资料',
          meta: resource.provider ? `${host} · ${resource.provider}` : host,
          sizeLabel: formatDate(resource.searchedAt ?? resource.createdAt),
          updatedAt: resource.searchedAt ?? resource.createdAt,
          resource,
          hostname: host,
        };
      });

    const mediaFiles: FinderFile[] = mediaEntries.map(entry => {
      const sourceLabel = entry.kind === 'bundled'
        ? '剧本内置'
        : entry.asset.source?.kind === 'generated'
          ? 'AI 生成'
          : entry.asset.source?.kind === 'web'
            ? '网页导入'
            : '本地上传';
      return {
        id: entry.key,
        folder: 'media',
        kind: 'media',
        name: entry.name,
        subtitle: sourceLabel,
        ext: formatMimeLabel(entry.type),
        kindLabel: entry.isImage ? '图片素材' : entry.isAudio ? '音频素材' : '媒体文件',
        meta: sourceLabel,
        sizeLabel: entry.kind === 'local' ? formatBytes(entry.asset.file.size) : '内置',
        updatedAt: entry.kind === 'local' ? entry.asset.addedAt : project.updatedAt,
        entry,
        sourceLabel,
      };
    });

    const latest = (items: FinderFile[]) => items.reduce((max, item) => Math.max(max, item.updatedAt || 0), 0);

    return [
      {
        key: 'scripts',
        id: 'folder:scripts',
        name: '剧本',
        description: '项目各集可回放的 JSONL 导演脚本，支持预览、导出或直达剧本编辑器。',
        kindLabel: '文件夹 · 剧集脚本',
        count: scriptFiles.length,
        totalBytes: scriptFiles.reduce((sum, item) => sum + (item.kind === 'script' ? item.byteSize : 0), 0),
        updatedAt: latest(scriptFiles),
        files: scriptFiles,
      },
      {
        key: 'manuscripts',
        id: 'folder:manuscripts',
        name: '原稿',
        description: '导演与编剧在创作群聊中沉淀的 Markdown 故事大纲与分集原稿。',
        kindLabel: '文件夹 · Markdown 原稿',
        count: manuscriptFiles.length,
        totalBytes: manuscriptFiles.reduce((sum, item) => sum + (item.kind === 'manuscript' ? item.byteSize : 0), 0),
        updatedAt: latest(manuscriptFiles),
        files: manuscriptFiles,
      },
      {
        key: 'research',
        id: 'folder:research',
        name: '参考资料',
        description: '联网检索保存的事实来源与手动收录的外部参考网页。',
        kindLabel: '文件夹 · 参考来源',
        count: researchFiles.length,
        totalBytes: 0,
        updatedAt: latest(researchFiles),
        files: researchFiles,
      },
      {
        key: 'media',
        id: 'folder:media',
        name: '媒体素材',
        description: '本地上传、AI 生成、网页导入与剧本内置的图片和音频素材，支持拖拽上传。',
        kindLabel: '文件夹 · 图片与音频',
        count: mediaFiles.length,
        totalBytes: mediaFiles.reduce((sum, item) => sum + (item.kind === 'media' && item.entry.kind === 'local' ? item.entry.asset.file.size : 0), 0),
        updatedAt: latest(mediaFiles),
        files: mediaFiles,
      },
    ];
  }, [episodes, mediaEntries, project.updatedAt, resources]);

  const allFiles = useMemo(() => folders.flatMap(item => item.files), [folders]);
  const currentFolderSpec = folder ? folders.find(item => item.key === folder) : undefined;
  const trimmedQuery = query.trim().toLowerCase();

  const visibleFolders = useMemo(() => {
    if (folder || trimmedQuery) return [];
    return folders;
  }, [folder, folders, trimmedQuery]);

  const visibleFiles = useMemo(() => {
    if (atProjects) return [];
    const pool = currentFolderSpec ? currentFolderSpec.files : trimmedQuery ? allFiles : [];
    if (!trimmedQuery) return pool;
    return pool.filter(file =>
      file.name.toLowerCase().includes(trimmedQuery)
      || file.subtitle.toLowerCase().includes(trimmedQuery)
      || file.meta.toLowerCase().includes(trimmedQuery)
      || file.ext.toLowerCase().includes(trimmedQuery)
      || (file.kind === 'research' && file.resource.snippet?.toLowerCase().includes(trimmedQuery))
      || (file.kind === 'script' && file.episode.summary.toLowerCase().includes(trimmedQuery))
    );
  }, [allFiles, atProjects, currentFolderSpec, trimmedQuery]);

  const selectedFolder = selectedId?.startsWith('folder:')
    ? folders.find(item => item.id === selectedId)
    : undefined;
  const selectedFile = selectedId && !selectedId.startsWith('folder:')
    ? allFiles.find(item => item.id === selectedId)
    : undefined;

  const quickLookFile = quickLookFileId ? allFiles.find(item => item.id === quickLookFileId) : undefined;
  const quickLookMediaIndex = quickLookFile?.kind === 'media'
    ? mediaEntries.findIndex(item => item.key === quickLookFile.entry.key)
    : -1;

  // Close context menu on outside click / scroll / Escape
  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(undefined);
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  async function copyAssetRef(asset: ProjectAsset) {
    try {
      await navigator.clipboard.writeText(`asset:${asset.id}`);
      onNotice(`已复制 ${asset.name} 的引用`);
    } catch {
      onNotice('当前浏览器无法写入剪贴板');
    }
  }

  function downloadMediaEntry(entry: MediaEntry) {
    if (entry.kind === 'local') {
      const url = URL.createObjectURL(entry.asset.file);
      triggerDownload(url, entry.name);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      triggerDownload(entry.url, entry.name);
    }
  }

  async function handleFileDrop(files: File[]) {
    if (!files.length || locked) return;
    setUploading(true);
    try {
      await onUpload(files);
      onNotice(`已上传 ${files.length} 个素材到「媒体素材」`);
    } catch (failure) {
      onNotice(failure instanceof Error ? failure.message : '素材导入失败');
    } finally {
      setUploading(false);
    }
  }

  function openItem(target: { type: 'folder'; folder: FolderSpec } | { type: 'file'; file: FinderFile }) {
    setContextMenu(undefined);
    if (target.type === 'folder') {
      navigateFolder(target.folder.key);
    } else {
      setQuickLookFileId(target.file.id);
    }
  }

  function openContextMenu(event: ReactMouseEvent, target: ContextMenuState['target']) {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(target.type === 'folder' ? target.folder.id : target.file.id);
    const menuWidth = 212;
    const menuHeight = 200;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 10);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 10);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), target });
  }

  function handleCanvasKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key === ' ' && (selectedFile || selectedFolder)) {
      event.preventDefault();
      if (selectedFile) setQuickLookFileId(selectedFile.id);
      else if (selectedFolder) navigateFolder(selectedFolder.key);
    } else if (event.key === 'Enter' && (selectedFile || selectedFolder)) {
      event.preventDefault();
      if (selectedFile) setQuickLookFileId(selectedFile.id);
      else if (selectedFolder) navigateFolder(selectedFolder.key);
    } else if (event.key === 'Backspace' && folder && !trimmedQuery) {
      event.preventDefault();
      navigateFolder(undefined);
    } else if (event.key === 'Escape') {
      if (contextMenu) setContextMenu(undefined);
      else if (selectedId) setSelectedId(undefined);
    }
  }

  const totalResourceCount = allFiles.length;
  const totalBytesAll = folders.reduce((sum, item) => sum + item.totalBytes, 0);
  const visibleProjects = projectOptions.filter(item => item.title.toLowerCase().includes(trimmedQuery));
  const headingTitle = atProjects ? '全部项目' : trimmedQuery
    ? `搜索 “${query.trim()}”`
    : currentFolderSpec ? currentFolderSpec.name : (project.title || '项目资源库');
  const headingSub = atProjects ? `${visibleProjects.length} 个项目` : trimmedQuery
    ? `找到 ${visibleFiles.length} 项匹配资源`
    : currentFolderSpec
      ? `${currentFolderSpec.count} 项${currentFolderSpec.totalBytes > 0 ? ` · ${formatBytes(currentFolderSpec.totalBytes)}` : ''}${currentFolderSpec.updatedAt ? ` · 更新于 ${formatDateTime(currentFolderSpec.updatedAt)}` : ''}`
      : `4 个分类 · 共 ${totalResourceCount} 项资源${totalBytesAll > 0 ? ` · ${formatBytes(totalBytesAll)}` : ''}`;

  const renderInspectorContent = () => {
    if (selectedFile) {
      return <>
        <div className="studio-finder-preview-art">
          <FinderFileArt file={selectedFile} variant="inspector" />
        </div>
        <strong className="studio-finder-preview-name" title={selectedFile.name}>{selectedFile.name}</strong>
        <span className="studio-finder-preview-kind">{selectedFile.kindLabel} · {selectedFile.ext}</span>
        {selectedFile.kind === 'media' && <InspectorAudioPlayer entry={selectedFile.entry} />}
        {selectedFile.kind === 'script' && selectedFile.episode.summary && (
          <p className="studio-finder-preview-desc">{selectedFile.episode.summary}</p>
        )}
        {selectedFile.kind === 'research' && selectedFile.resource.snippet && (
          <p className="studio-finder-preview-desc">{selectedFile.resource.snippet}</p>
        )}
        {selectedFile.kind === 'manuscript' && (
          <p className="studio-finder-preview-desc">{selectedFile.resource.text.replace(/[#>*`_\-\n]+/g, ' ').trim().slice(0, 110) || 'Markdown 原稿'}</p>
        )}

        <div className="studio-finder-preview-actions">
          <Button size="sm" onClick={() => setQuickLookFileId(selectedFile.id)}><Eye size={14} /> 快速查看</Button>
          {selectedFile.kind === 'script' && (
            <Button variant="outline" size="sm" onClick={() => onOpenEpisode(selectedFile.episode.id, 'script')}><Code2 size={14} /> 编辑脚本</Button>
          )}
          {selectedFile.kind === 'manuscript' && (
            <Button variant="outline" size="sm" onClick={() => downloadManuscript(selectedFile.resource)}><Download size={14} /> 导出 MD</Button>
          )}
          {selectedFile.kind === 'research' && (
            <Button variant="outline" size="sm" asChild><a href={selectedFile.resource.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 打开网页</a></Button>
          )}
          {selectedFile.kind === 'media' && selectedFile.entry.kind === 'local' && (
            <Button variant="outline" size="sm" onClick={() => void copyAssetRef(selectedFile.entry.kind === 'local' ? selectedFile.entry.asset : undefined!)}><Copy size={14} /> 复制引用</Button>
          )}
          {selectedFile.kind === 'media' && (
            <Button variant="outline" size="sm" onClick={() => downloadMediaEntry(selectedFile.entry)}><Download size={14} /> 下载</Button>
          )}
          {selectedFile.kind === 'manuscript' && (
            <Button variant="ghost" size="sm" className="studio-danger-ghost"
              onClick={() => setDeleting({ id: selectedFile.resource.id, label: selectedFile.resource.title, kind: 'manuscript' })}><Trash2 size={14} /> 删除</Button>
          )}
          {selectedFile.kind === 'research' && (
            <Button variant="ghost" size="sm" className="studio-danger-ghost"
              onClick={() => setDeleting({ id: selectedFile.resource.id, label: selectedFile.resource.title, kind: 'research' })}><Trash2 size={14} /> 删除</Button>
          )}
          {selectedFile.kind === 'media' && selectedFile.entry.kind === 'local' && (
            <Button variant="ghost" size="sm" className="studio-danger-ghost"
              onClick={() => setDeleting({ id: selectedFile.entry.kind === 'local' ? selectedFile.entry.asset.id : '', label: selectedFile.name, kind: 'asset' })}><Trash2 size={14} /> 删除</Button>
          )}
        </div>

        <h3 className="studio-finder-preview-head">信息</h3>
        <dl className="studio-finder-info">
          <div><dt>种类</dt><dd>{selectedFile.kindLabel}</dd></div>
          <div><dt>格式</dt><dd>{selectedFile.ext}</dd></div>
          {selectedFile.kind === 'script' && <>
            <div><dt>文件</dt><dd>{selectedFile.subtitle}</dd></div>
            <div><dt>修订版</dt><dd>v{selectedFile.episode.revision}</dd></div>
            <div><dt>步骤行</dt><dd>{selectedFile.lineCount} 行</dd></div>
            <div><dt>大小</dt><dd>{selectedFile.sizeLabel}</dd></div>
          </>}
          {selectedFile.kind === 'manuscript' && <>
            <div><dt>字数</dt><dd>{selectedFile.charCount.toLocaleString()} 字</dd></div>
            <div><dt>大小</dt><dd>{selectedFile.sizeLabel}</dd></div>
          </>}
          {selectedFile.kind === 'research' && <>
            <div><dt>站点</dt><dd>{selectedFile.hostname}</dd></div>
            {selectedFile.resource.provider && <div><dt>检索源</dt><dd>{selectedFile.resource.provider}</dd></div>}
          </>}
          {selectedFile.kind === 'media' && <>
            <div><dt>来源</dt><dd>{selectedFile.sourceLabel}</dd></div>
            <div><dt>大小</dt><dd>{selectedFile.sizeLabel}</dd></div>
            {selectedFile.entry.kind === 'local' && <div><dt>引用</dt><dd><code>asset:{selectedFile.entry.asset.id}</code></dd></div>}
          </>}
          <div><dt>更新</dt><dd>{formatDate(selectedFile.updatedAt)}</dd></div>
        </dl>
      </>;
    }

    const inspectFolder = selectedFolder ?? currentFolderSpec;
    if (inspectFolder) {
      return <>
        <div className="studio-finder-preview-art">
          <FinderFolderIcon variant={inspectFolder.key} size={88} busy={inspectFolder.key === 'media' && uploading} />
          {inspectFolder.key === 'media' && uploading && <span className="studio-finder-progress" data-spin=""><i /></span>}
        </div>
        <strong className="studio-finder-preview-name">{inspectFolder.name}</strong>
        <span className="studio-finder-preview-kind">{inspectFolder.kindLabel} · {inspectFolder.count} 项</span>
        <p className="studio-finder-preview-desc">{inspectFolder.description}</p>
        <div className="studio-finder-preview-actions">
          {selectedFolder && selectedFolder.key !== folder && (
            <Button size="sm" onClick={() => navigateFolder(selectedFolder.key)}><FolderOpen size={14} /> 打开文件夹</Button>
          )}
          {inspectFolder.key === 'media' && <>
            <Button size="sm" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={14} /> 上传素材</Button>
            <Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('image')}><Link2 size={14} /> 图片链接</Button>
          </>}
          {inspectFolder.key === 'research' && (
            <Button size="sm" disabled={locked} onClick={() => setMediaDialog('research')}><Plus size={14} /> 添加资料</Button>
          )}
        </div>
        <h3 className="studio-finder-preview-head">文件夹信息</h3>
        <dl className="studio-finder-info">
          <div><dt>项目</dt><dd>{project.title || '未命名项目'}</dd></div>
          <div><dt>包含</dt><dd>{inspectFolder.count} 项</dd></div>
          {inspectFolder.totalBytes > 0 && <div><dt>总大小</dt><dd>{formatBytes(inspectFolder.totalBytes)}</dd></div>}
          <div><dt>最近更新</dt><dd>{formatDate(inspectFolder.updatedAt)}</dd></div>
        </dl>
      </>;
    }

    if (atProjects) return null;
    return <>
      <div className="studio-finder-preview-art">
        <FinderFolderIcon variant="root" size={88} busy={uploading} />
      </div>
      <strong className="studio-finder-preview-name">{project.title || '项目资源库'}</strong>
      <span className="studio-finder-preview-kind">4 个分类 · {totalResourceCount} 项资源</span>
      {project.description && <p className="studio-finder-preview-desc">{project.description}</p>}
      <h3 className="studio-finder-preview-head">资源总览</h3>
      <dl className="studio-finder-info">
        {folders.map(item => (
          <div key={item.key}>
            <dt>{item.name}</dt>
            <dd>{item.count} 项</dd>
          </div>
        ))}
        <div><dt>本地占用</dt><dd>{formatBytes(totalBytesAll)}</dd></div>
      </dl>
    </>;
  };

  return <section className="studio-index studio-media-page studio-finder-page" data-dragging={dragging} aria-label="项目资源库"
    onDragOver={event => {
      if (!locked && event.dataTransfer.types.includes('Files')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }
    }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setDragging(false);
      if (locked) return;
      const dropped = Array.from(event.dataTransfer.files);
      void handleFileDrop(dropped);
    }}>

    <header className="studio-index-heading studio-finder-page-head">
      <div><FolderOpen size={22} /><h1>资源库</h1></div>
      <div className="studio-detail-actions">
        {!atProjects && <><Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('research')}><Plus size={14} /> 添加资料</Button>
        <Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('image')}><Link2 size={14} /> 图片链接</Button>
        <Button size="sm" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={14} /> 上传素材</Button></>}
      </div>
    </header>

    {loading ? <div className="studio-finder-loading">正在读取项目资源…</div> : (
      <div className="studio-finder" role="region" aria-label={`${project.title || '项目'} – 资源管理器`}>
        <div className="studio-finder-window">
          <div className="studio-finder-main">
            {/* Top Toolbar */}
            <div className="studio-finder-bar">
              <span className="studio-finder-nav">
                <button type="button" className="studio-finder-tool" aria-label="返回上一级" title="后退" disabled={!canGoBack} onClick={goBack}>
                  <ChevronLeft size={16} />
                </button>
                <button type="button" className="studio-finder-tool" aria-label="前进" title="前进" disabled={!canGoForward} onClick={goForward}>
                  <ChevronRight size={16} />
                </button>
              </span>

              <span className="studio-finder-heading">
                <b className="studio-finder-title" title={headingTitle}>{headingTitle}</b>
                <span className="studio-finder-sub">{headingSub}</span>
              </span>

              <span className="studio-finder-views" role="radiogroup" aria-label="视图方式">
                <button type="button" role="radio" aria-checked={viewMode === 'icons'} aria-label="图标视图" title="图标视图"
                  className="studio-finder-view" onClick={() => setViewMode('icons')}><LayoutGrid size={15} /></button>
                <button type="button" role="radio" aria-checked={viewMode === 'list'} aria-label="列表视图" title="列表视图"
                  className="studio-finder-view" onClick={() => setViewMode('list')}><List size={15} /></button>
              </span>

              <label className="studio-finder-search" aria-label="搜索项目资源">
                <Search size={14} aria-hidden="true" />
                <input type="search" value={query} onChange={event => setQuery(event.target.value)}
                  placeholder={atProjects ? '搜索项目…' : currentFolderSpec ? `搜索${currentFolderSpec.name}…` : '搜索全部资源…'} />
                {query && <button type="button" className="studio-finder-search-clear" aria-label="清空搜索" onClick={() => setQuery('')}><X size={12} /></button>}
              </label>

              <button type="button" className="studio-finder-tool studio-finder-info-btn" aria-label="查看详情" title="查看信息面板"
                onClick={() => setInspectorSheetOpen(true)}><Info size={16} /></button>
            </div>

            {/* Body: Content Canvas + Right Inspector */}
            <div className="studio-finder-body">
              <div ref={contentRef} className="studio-finder-content" data-view={viewMode} role="listbox" tabIndex={0}
                aria-label={headingTitle}
                onKeyDown={atProjects ? undefined : handleCanvasKeyDown}
                onClick={event => { if (event.target === event.currentTarget) setSelectedId(undefined); }}>

                {atProjects ? <div className={viewMode === 'icons' ? 'studio-finder-grid' : 'studio-finder-project-list'} role="list">
                  {visibleProjects.map(item => <div key={item.id} role="listitem">
                    <button type="button" onClick={() => { setQuery(''); onOpenProject(item.id); }}
                      className={viewMode === 'icons' ? 'studio-finder-icon' : 'studio-finder-project-row'}>
                      <FinderFolderIcon variant="root" size={viewMode === 'icons' ? 64 : 23} />
                      <span title={item.title}>{item.title}</span>
                    </button>
                  </div>)}
                  {!visibleProjects.length && <p className="studio-live-empty">{trimmedQuery ? '没有匹配的项目' : '暂无项目'}</p>}
                </div> : viewMode === 'icons' ? (
                  <div className="studio-finder-grid" onClick={event => { if (event.target === event.currentTarget) setSelectedId(undefined); }}>
                    {visibleFolders.map((item, idx) => {
                      const selected = selectedId === item.id;
                      const isBusy = item.key === 'media' && uploading;
                      return <div key={item.id} role="option" aria-selected={selected} tabIndex={0}
                        data-on={selected ? '' : undefined}
                        className="studio-finder-icon"
                        style={{ '--finder-i': idx } as React.CSSProperties}
                        onClick={event => { event.stopPropagation(); setSelectedId(item.id); }}
                        onDoubleClick={event => { event.stopPropagation(); navigateFolder(item.key); }}
                        onContextMenu={event => openContextMenu(event, { type: 'folder', folder: item })}>
                        <span className="studio-finder-icon-art">
                          <FinderFolderIcon variant={item.key} size={64} busy={isBusy} />
                          {isBusy && <span className="studio-finder-progress" data-spin=""><i /></span>}
                        </span>
                        <span className="studio-finder-icon-name"><span>{item.name}</span></span>
                        <span className="studio-finder-icon-meta">{item.count} 项</span>
                      </div>;
                    })}

                    {visibleFiles.map((file, idx) => {
                      const selected = selectedId === file.id;
                      return <div key={file.id} role="option" aria-selected={selected} tabIndex={0}
                        data-on={selected ? '' : undefined}
                        className="studio-finder-icon"
                        style={{ '--finder-i': idx } as React.CSSProperties}
                        onClick={event => { event.stopPropagation(); setSelectedId(file.id); }}
                        onDoubleClick={event => { event.stopPropagation(); setQuickLookFileId(file.id); }}
                        onContextMenu={event => openContextMenu(event, { type: 'file', file })}>
                        <span className="studio-finder-icon-art">
                          <FinderFileArt file={file} variant="icon" />
                        </span>
                        <span className="studio-finder-icon-name"><span title={file.name}>{file.name}</span></span>
                        <span className="studio-finder-icon-meta">{file.meta}</span>
                      </div>;
                    })}

                    {!visibleFolders.length && !visibleFiles.length && (
                      <div className="studio-finder-empty">
                        <FolderOpen size={28} />
                        <strong>{trimmedQuery ? '没有匹配的资源' : `「${currentFolderSpec?.name ?? '资源库'}」为空`}</strong>
                        <p>
                          {trimmedQuery
                            ? '试试更换关键词，或清空搜索查看全部文件。'
                            : folder === 'media'
                              ? '可直接将图片或音频拖入窗口，或点击右上角上传。'
                              : folder === 'research'
                                ? '可点击右上角添加外部网页，或在群聊中保存搜索结果。'
                                : folder === 'manuscripts'
                                  ? '在创作群聊中让导演或编剧保存原稿后会自动收录于此。'
                                  : '在「剧集」页面新建分集后，剧本文件将显示于此。'}
                        </p>
                        {folder === 'media' && !trimmedQuery && (
                          <Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={14} /> 上传素材</Button>
                        )}
                        {folder === 'research' && !trimmedQuery && (
                          <Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('research')}><Plus size={14} /> 添加资料</Button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="studio-finder-list">
                    <div className="studio-finder-head">
                      <span>名称</span>
                      <span data-col="kind">类型</span>
                      <span data-col="meta">来源 / 信息</span>
                      <span data-col="num">大小 / 数量</span>
                    </div>

                    {(() => {
                      let rowIndex = 0;
                      const rows: ReactNode[] = [];

                      for (const item of visibleFolders) {
                        const isOdd = rowIndex++ % 2 === 1;
                        const selected = selectedId === item.id;
                        const isOpen = expanded[item.key];
                        rows.push(
                          <div key={item.id} role="option" aria-selected={selected} tabIndex={0}
                            className="studio-finder-row"
                            data-odd={isOdd ? '' : undefined}
                            data-on={selected ? '' : undefined}
                            onClick={event => { event.stopPropagation(); setSelectedId(item.id); }}
                            onDoubleClick={event => { event.stopPropagation(); navigateFolder(item.key); }}
                            onContextMenu={event => openContextMenu(event, { type: 'folder', folder: item })}>
                            <span className="studio-finder-cell studio-finder-cell--name">
                              <button type="button" className="studio-finder-disclose"
                                aria-label={isOpen ? `收起 ${item.name}` : `展开 ${item.name}`}
                                disabled={item.count === 0}
                                onClick={event => {
                                  event.stopPropagation();
                                  setExpanded(prev => ({ ...prev, [item.key]: !prev[item.key] }));
                                }}>
                                {item.count > 0 && <ChevronRight size={12} className="studio-finder-tri" data-open={isOpen ? '' : undefined} />}
                              </button>
                              <FinderFolderIcon variant={item.key} size={16} />
                              <span className="studio-finder-row-name">{item.name}</span>
                            </span>
                            <span className="studio-finder-cell" data-col="kind"><span className="studio-finder-ellipsis">文件夹</span></span>
                            <span className="studio-finder-cell" data-col="meta"><span className="studio-finder-ellipsis">{item.updatedAt ? `更新于 ${formatDate(item.updatedAt)}` : '—'}</span></span>
                            <span className="studio-finder-cell" data-col="num">{item.count} 项</span>
                          </div>
                        );

                        if (isOpen) {
                          for (const child of item.files) {
                            const childOdd = rowIndex++ % 2 === 1;
                            const childSelected = selectedId === child.id;
                            rows.push(
                              <div key={child.id} role="option" aria-selected={childSelected} tabIndex={0}
                                className="studio-finder-row is-child"
                                data-odd={childOdd ? '' : undefined}
                                data-on={childSelected ? '' : undefined}
                                onClick={event => { event.stopPropagation(); setSelectedId(child.id); }}
                                onDoubleClick={event => { event.stopPropagation(); setQuickLookFileId(child.id); }}
                                onContextMenu={event => openContextMenu(event, { type: 'file', file: child })}>
                                <span className="studio-finder-cell studio-finder-cell--name">
                                  <span className="studio-finder-indent" aria-hidden="true" />
                                  <FinderFileArt file={child} variant="list" />
                                  <span className="studio-finder-row-name" title={child.name}>{child.name}</span>
                                </span>
                                <span className="studio-finder-cell" data-col="kind"><span className="studio-finder-ellipsis">{child.kindLabel}</span></span>
                                <span className="studio-finder-cell" data-col="meta"><span className="studio-finder-ellipsis">{child.meta}</span></span>
                                <span className="studio-finder-cell" data-col="num">{child.sizeLabel}</span>
                              </div>
                            );
                          }
                        }
                      }

                      for (const file of visibleFiles) {
                        const isOdd = rowIndex++ % 2 === 1;
                        const selected = selectedId === file.id;
                        rows.push(
                          <div key={file.id} role="option" aria-selected={selected} tabIndex={0}
                            className="studio-finder-row"
                            data-odd={isOdd ? '' : undefined}
                            data-on={selected ? '' : undefined}
                            onClick={event => { event.stopPropagation(); setSelectedId(file.id); }}
                            onDoubleClick={event => { event.stopPropagation(); setQuickLookFileId(file.id); }}
                            onContextMenu={event => openContextMenu(event, { type: 'file', file })}>
                            <span className="studio-finder-cell studio-finder-cell--name">
                              <span className="studio-finder-disclose" aria-hidden="true" />
                              <FinderFileArt file={file} variant="list" />
                              <span className="studio-finder-row-name" title={file.name}>{file.name}</span>
                            </span>
                            <span className="studio-finder-cell" data-col="kind"><span className="studio-finder-ellipsis">{file.kindLabel}</span></span>
                            <span className="studio-finder-cell" data-col="meta"><span className="studio-finder-ellipsis">{file.meta}</span></span>
                            <span className="studio-finder-cell" data-col="num">{file.sizeLabel}</span>
                          </div>
                        );
                      }

                      if (!rows.length) {
                        return <div className="studio-finder-empty">
                          <FolderOpen size={26} />
                          <strong>{trimmedQuery ? '没有匹配的资源' : `「${currentFolderSpec?.name ?? '资源库'}」为空`}</strong>
                        </div>;
                      }

                      return rows;
                    })()}
                  </div>
                )}

                {dragging && <div className="studio-finder-drop-overlay" aria-hidden="true">
                  <Upload size={22} />
                  <span>松开鼠标上传至「媒体素材」</span>
                </div>}
              </div>

              {/* Right Inspector Sidebar */}
              <aside className="studio-finder-preview" aria-label="资源详情">
                {renderInspectorContent()}
              </aside>
            </div>

            {/* Bottom Path Bar */}
            <div className="studio-finder-pathbar">
              <span className="studio-finder-crumbs">
                <span className="studio-finder-crumb-wrap">
                  <button type="button" className="studio-finder-crumb" aria-current={atProjects ? 'location' : undefined}
                    onClick={() => { setQuery(''); navigateFolder('projects'); }}>
                    <FolderOpen size={14} /><span>全部项目</span>
                  </button>
                </span>
                {!atProjects && <>
                <span className="studio-finder-crumb-wrap">
                  <ChevronRight size={11} aria-hidden="true" />
                  <button type="button" className="studio-finder-crumb" aria-current={!folder && !selectedFile ? 'location' : undefined}
                    onClick={() => { setQuery(''); navigateFolder(undefined); }}>
                    <FinderFolderIcon variant="root" size={14} />
                    <span>{project.title || '项目资源库'}</span>
                  </button>
                </span>
                {currentFolderSpec && <span className="studio-finder-crumb-wrap">
                  <ChevronRight size={11} aria-hidden="true" />
                  <button type="button" className="studio-finder-crumb" aria-current={!selectedFile ? 'location' : undefined}
                    onClick={() => setSelectedId(undefined)}>
                    <FinderFolderIcon variant={currentFolderSpec.key} size={14} />
                    <span>{currentFolderSpec.name}</span>
                  </button>
                </span>}
                {selectedFile && <span className="studio-finder-crumb-wrap">
                  <ChevronRight size={11} aria-hidden="true" />
                  <button type="button" className="studio-finder-crumb" aria-current="location"
                    onClick={() => setQuickLookFileId(selectedFile.id)}>
                    <FinderFileArt file={selectedFile} variant="list" />
                    <span>{selectedFile.name}</span>
                  </button>
                </span>}
                </>}
              </span>
              <span className="studio-finder-count" aria-live="polite">
                {atProjects ? `${visibleProjects.length} 个项目` : trimmedQuery
                  ? `${visibleFiles.length} 个搜索结果`
                  : currentFolderSpec
                    ? `${currentFolderSpec.count} 项${selectedFile ? ' · 已选 1 项' : ''}`
                    : `4 个文件夹 · 共 ${totalResourceCount} 项`}
              </span>
            </div>
          </div>

          {/* Mobile / Compact Inspector Sheet */}
          {inspectorSheetOpen && <div className="studio-finder-sheet-wrap" onClick={() => setInspectorSheetOpen(false)}>
            <div className="studio-finder-sheet" role="dialog" aria-label="资源信息" onClick={event => event.stopPropagation()}>
              <div className="studio-finder-sheet-bar">
                <b>资源信息</b>
                <button type="button" className="studio-finder-tool" aria-label="关闭" onClick={() => setInspectorSheetOpen(false)}><X size={15} /></button>
              </div>
              <div className="studio-finder-preview is-sheet">{renderInspectorContent()}</div>
            </div>
          </div>}
        </div>
      </div>
    )}

    {/* Right-Click Context Menu */}
    {contextMenu && <div className="studio-finder-menu" role="menu" style={{ left: contextMenu.x, top: contextMenu.y }}
      onPointerDown={event => event.stopPropagation()}>
      {contextMenu.target.type === 'folder' ? (() => {
        const targetFolder = contextMenu.target.folder;
        return <>
          <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => openItem(contextMenu.target)}>
            <span className="studio-finder-menu-icon"><FolderOpen size={14} /></span>
            <span className="studio-finder-menu-label">打开文件夹</span>
            <kbd>↵</kbd>
          </button>
          {targetFolder.key === 'media' && <>
            <hr className="studio-finder-menu-sep" />
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); setMediaDialog('upload'); }}>
              <span className="studio-finder-menu-icon"><Upload size={14} /></span>
              <span className="studio-finder-menu-label">上传素材…</span>
            </button>
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); setMediaDialog('image'); }}>
              <span className="studio-finder-menu-icon"><Link2 size={14} /></span>
              <span className="studio-finder-menu-label">导入图片链接…</span>
            </button>
          </>}
          {targetFolder.key === 'research' && <>
            <hr className="studio-finder-menu-sep" />
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); setMediaDialog('research'); }}>
              <span className="studio-finder-menu-icon"><Plus size={14} /></span>
              <span className="studio-finder-menu-label">添加参考资料…</span>
            </button>
          </>}
        </>;
      })() : (() => {
        const targetFile = contextMenu.target.file;
        return <>
          <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => openItem(contextMenu.target)}>
            <span className="studio-finder-menu-icon"><Eye size={14} /></span>
            <span className="studio-finder-menu-label">快速查看</span>
            <kbd>Space</kbd>
          </button>
          {targetFile.kind === 'script' && <>
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); onOpenEpisode(targetFile.episode.id, 'script'); }}>
              <span className="studio-finder-menu-icon"><Code2 size={14} /></span>
              <span className="studio-finder-menu-label">在剧本编辑器打开</span>
            </button>
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); onOpenEpisode(targetFile.episode.id, 'stage'); }}>
              <span className="studio-finder-menu-icon"><MonitorPlay size={14} /></span>
              <span className="studio-finder-menu-label">在舞台播放</span>
            </button>
            <hr className="studio-finder-menu-sep" />
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); downloadEpisodeScript(targetFile.episode); }}>
              <span className="studio-finder-menu-icon"><Download size={14} /></span>
              <span className="studio-finder-menu-label">导出 JSONL</span>
            </button>
          </>}
          {targetFile.kind === 'manuscript' && <>
            <button type="button" role="menuitem" className="studio-finder-menu-item" onClick={() => { setContextMenu(undefined); downloadManuscript(targetFile.resource); }}>
              <span className="studio-finder-menu-icon"><Download size={14} /></span>
              <span className="studio-finder-menu-label">导出 Markdown</span>
            </button>
            <hr className="studio-finder-menu-sep" />
            <button type="button" role="menuitem" className="studio-finder-menu-item" data-danger=""
              onClick={() => { setContextMenu(undefined); setDeleting({ id: targetFile.resource.id, label: targetFile.resource.title, kind: 'manuscript' }); }}>
              <span className="studio-finder-menu-icon"><Trash2 size={14} /></span>
              <span className="studio-finder-menu-label">删除原稿</span>
            </button>
          </>}
          {targetFile.kind === 'research' && <>
            <a role="menuitem" className="studio-finder-menu-item" href={targetFile.resource.url} target="_blank" rel="noreferrer"
              onClick={() => setContextMenu(undefined)}>
              <span className="studio-finder-menu-icon"><ExternalLink size={14} /></span>
              <span className="studio-finder-menu-label">打开来源网页</span>
            </a>
            <hr className="studio-finder-menu-sep" />
            <button type="button" role="menuitem" className="studio-finder-menu-item" data-danger=""
              onClick={() => { setContextMenu(undefined); setDeleting({ id: targetFile.resource.id, label: targetFile.resource.title, kind: 'research' }); }}>
              <span className="studio-finder-menu-icon"><Trash2 size={14} /></span>
              <span className="studio-finder-menu-label">删除资料</span>
            </button>
          </>}
          {targetFile.kind === 'media' && <>
            {targetFile.entry.kind === 'local' && (
              <button type="button" role="menuitem" className="studio-finder-menu-item"
                onClick={() => { setContextMenu(undefined); void copyAssetRef(targetFile.entry.kind === 'local' ? targetFile.entry.asset : undefined!); }}>
                <span className="studio-finder-menu-icon"><Link2 size={14} /></span>
                <span className="studio-finder-menu-label">复制素材引用</span>
              </button>
            )}
            <button type="button" role="menuitem" className="studio-finder-menu-item"
              onClick={() => { setContextMenu(undefined); downloadMediaEntry(targetFile.entry); }}>
              <span className="studio-finder-menu-icon"><Download size={14} /></span>
              <span className="studio-finder-menu-label">下载素材</span>
            </button>
            {targetFile.entry.kind === 'local' && <>
              <hr className="studio-finder-menu-sep" />
              <button type="button" role="menuitem" className="studio-finder-menu-item" data-danger=""
                onClick={() => { setContextMenu(undefined); setDeleting({ id: targetFile.entry.kind === 'local' ? targetFile.entry.asset.id : '', label: targetFile.name, kind: 'asset' }); }}>
                <span className="studio-finder-menu-icon"><Trash2 size={14} /></span>
                <span className="studio-finder-menu-label">删除素材</span>
              </button>
            </>}
          </>}
        </>;
      })()}
    </div>}

    {/* Quick Look Modals */}
    {quickLookFile?.kind === 'media' && quickLookMediaIndex >= 0 && (
      <QuickLookMediaDialog items={mediaEntries} index={quickLookMediaIndex}
        onChangeIndex={next => setQuickLookFileId(mediaEntries[next]?.key)}
        onDelete={asset => setDeleting({ id: asset.id, label: asset.name, kind: 'asset' })}
        onNotice={onNotice}
        onClose={() => setQuickLookFileId(undefined)} />
    )}
    {quickLookFile && quickLookFile.kind !== 'media' && (
      <QuickLookDocumentDialog file={quickLookFile}
        onOpenEpisode={onOpenEpisode}
        onDelete={target => setDeleting(target)}
        onClose={() => setQuickLookFileId(undefined)} />
    )}

    {/* Delete Confirmation */}
    {deleting && <WorkspaceDeleteDialog label={deleting.label} kind={deleting.kind}
      onDelete={async () => {
        if (deleting.kind === 'asset') {
          await onDeleteAsset(deleting.id);
          if (selectedId === `asset:${deleting.id}`) setSelectedId(undefined);
          if (quickLookFileId === `asset:${deleting.id}`) setQuickLookFileId(undefined);
        } else {
          await onDeleteResource(deleting.id);
          const prefix = deleting.kind === 'manuscript' ? 'manuscript' : 'research';
          if (selectedId === `${prefix}:${deleting.id}`) setSelectedId(undefined);
          if (quickLookFileId === `${prefix}:${deleting.id}`) setQuickLookFileId(undefined);
        }
      }}
      onClose={() => setDeleting(undefined)} />}

    {/* Upload & Link/Research Dialogs */}
    {mediaDialog === 'upload' && <Dialog open onOpenChange={open => { if (!open) setMediaDialog(undefined); }}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>上传项目素材</DialogTitle>
          <DialogDescription>图片和音频会保存到当前项目「媒体素材」中。任意一集的对话都能用 @ 引用。</DialogDescription>
        </DialogHeader>
        <FileUpload className="studio-upload-dialog" dropLabel="拖入文件或点击选择" dropHint="支持常见图片和音频格式，单个文件最多 25 MB" acceptedFileTypes={[...ASSET_TYPES]}
          maxFiles={12} maxFileSize={MAX_PROJECT_ASSET_BYTES} onUpload={async (file, { onProgress }) => { await onUpload([file]); onProgress(100); }} />
      </DialogContent>
    </Dialog>}

    {(inputMode === 'image' || inputMode === 'research') && <ResourceDialog mode={inputMode} initialUrl={imageLink} onUpload={onUpload} onSaveResearch={onSaveResearch}
      onNotice={onNotice} onClose={() => { setMediaDialog(undefined); onImageLinkHandled(); }} />}
  </section>;
}
