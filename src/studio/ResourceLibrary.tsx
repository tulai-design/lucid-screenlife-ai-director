import { demoWorkspace, tulaiWorkspace } from './demoConfig';
import { GenerationDialog, type Creation } from './TulaiGenerationDialog';
import { GenerationJobs } from './TulaiDeliveries';
import { generationOf, type GenerationScope } from './tulaiGenerationJobs';
import type { Submission } from './tulaiGenerationClient';
import { generationNames, mediaKinds as generationKinds } from '../director/tulaiMedia';
import StudioPageFrame from './StudioPageFrame';
import StudioModal from './StudioModal';
import { CatalogSearch } from './StudioCatalog';
import { Menu } from '@base-ui/react/menu';
import { ContextMenu } from '@base-ui/react/context-menu';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ChevronRight, Code2, Copy, Download, Ellipsis, ExternalLink, Eye, FileText,
  FolderOpen, Globe, Image, LayoutGrid, Link2, List, MonitorPlay, Plus, Upload, Trash2, WandSparkles, Mic2, Clapperboard, AudioLines, Music2, ImagePlus,
} from 'lucide-react';
import { episodeLabel } from './EpisodeLibrary';
import { formatUpdated } from './projectGallery';
import ArtifactLibrary from './ArtifactLibrary';
import MediaPreviewDialog, { formatBytes, formatMimeLabel, triggerDownload, MediaArt, type MediaEntry } from './MediaPreviewDialog';
import FileUpload from '@/components/kokonutui/file-upload';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
  type ManuscriptResource, type ProjectAsset, type ProjectResource, type ProjectNote, type ResearchResource,
  type StudioEpisode, type StudioProject,
} from './projectStore';

export type ResourceFolderKey = 'scripts' | 'manuscripts' | 'research' | 'media';
export type ResourceLocation = ResourceFolderKey | 'projects' | undefined;

type LibraryFile =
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
    resource: ResearchResource | ProjectNote;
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

interface Category {
  key: ResourceFolderKey;
  name: string;
  files: LibraryFile[];
}

type Deletion = { id: string; label: string; kind: Extract<DeleteTargetKind, 'asset' | 'manuscript' | 'research' | 'note'> };

interface Props {
  project: StudioProject;
  generationScope?: GenerationScope;
  onMediaSaved(asset: ProjectAsset): void;
  episodes: StudioEpisode[];
  resources: ProjectResource[];
  assets: ProjectAsset[];
  projectPicker: ReactNode;
  projectOptions: { id: string; title: string }[];
  onOpenProject(id: string): void;
  loading: boolean;
  folder?: ResourceLocation;
  initialManuscriptId?: string;
  imageLink?: string;
  onImageLinkHandled(): void;
  onFolderChange(folder: ResourceLocation): void;
  onOpenEpisode(episodeId: string, view?: 'script' | 'stage'): void;
  onUpload(files: File[], source?: ProjectAsset['source']): Promise<ProjectAsset[]>;
  onSaveResearch(source: SearchSource): Promise<unknown>;
  onDeleteResource(id: string): Promise<unknown>;
  onDeleteAsset(id: string): Promise<unknown>;
  onNotice(message: string, status?: 'done' | 'error'): void;
}

const textEncoder = new TextEncoder();

function byteLength(text: string) {
  return textEncoder.encode(text).length;
}

function formatDate(timestamp?: number) {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function safeHostname(url: string) {
  try { return new URL(url).hostname; }
  catch { return url; }
}

function researchText(resource: ResearchResource | ProjectNote) {
  return resource.kind === 'note' ? resource.text : resource.snippet;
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

function QuickLookDocumentDialog({ file, onOpenEpisode, onDelete, onClose }: {
  file: Extract<LibraryFile, { kind: 'script' | 'manuscript' | 'research' }>;
  onOpenEpisode(episodeId: string, view?: 'script' | 'stage'): void;
  onDelete(target: { id: string; label: string; kind: Extract<DeleteTargetKind, 'manuscript' | 'research' | 'note'> }): void;
  onClose(): void;
}) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <StudioModal className="studio-finder-look-dialog">
      <DialogHeader className="studio-asset-preview-header">
        <div className="studio-asset-preview-title">
          <DialogTitle title={file.name}>{file.name}</DialogTitle>
          <DialogDescription className="studio-asset-preview-meta">
            <span>{file.kindLabel}</span>
            <span>{file.ext}</span>
            <span>{file.meta}</span>
            {file.kind !== 'research' && <span>{file.sizeLabel}</span>}
            <span>{formatDate(file.updatedAt)}</span>
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="studio-modal-body studio-finder-look-scroll">
        {file.kind === 'manuscript' && <div className="studio-finder-look-md"><MessageMarkdown manuscript text={file.resource.text} /></div>}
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
          {file.resource.kind === 'research' && <a className="studio-finder-look-url" href={file.resource.url} target="_blank" rel="noreferrer">
            <Globe size={14} />
            <span>{file.resource.url}</span>
            <ExternalLink size={13} />
          </a>}
          {researchText(file.resource) ? (
            <p className="studio-finder-look-snippet">{researchText(file.resource)}</p>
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
            onClick={() => onDelete({ id: file.resource.id, label: file.resource.title, kind: file.resource.kind })}><Trash2 size={14} /> 删除资料</Button>
          {file.resource.kind === 'research' && <Button size="sm" asChild><a href={file.resource.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 打开来源网页</a></Button>}
        </>}
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}

const imageExtensions: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};

async function downloadImage(value: string) {
  const url = sourceUrl(value);
  if (demoWorkspace) throw new Error('体验版可添加本机图片，请在正式导演台导入网络图片');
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
  onNotice(message: string, status?: 'done' | 'error'): void;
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
    <StudioModal className="studio-library-editor" focusInput showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>{image ? '导入图片链接' : '添加参考资料'}</DialogTitle>
        <DialogDescription>{image ? '从允许浏览器读取的 HTTPS 图片直链导入，并保留来源。' : '保留来源链接和摘要，可以在任何一集的群聊中引用。'}</DialogDescription>
      </DialogHeader>
      <form className="studio-details-form" onSubmit={event => void save(event)}>
        <div className="studio-modal-body">
          <Label htmlFor="studio-resource-url">{image ? '图片直链' : '来源链接'}</Label>
          <Input id="studio-resource-url" type="url" value={url} onChange={event => setUrl(event.target.value)} required maxLength={RESOURCE_URL_LIMIT} disabled={saving} placeholder="https://" />
          {!image && <>
            <Label htmlFor="studio-research-title">标题</Label>
            <Input id="studio-research-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={255} disabled={saving} />
            <Label htmlFor="studio-research-summary">摘要或笔记</Label>
            <Textarea id="studio-research-summary" value={snippet} onChange={event => setSnippet(event.target.value)} rows={4} maxLength={RESEARCH_TEXT_LIMIT} disabled={saving} />
          </>}
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" type="button" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || !url.trim()}>{saving ? '正在保存…' : '保存到项目'}</Button>
        </DialogFooter>
      </form>
    </StudioModal>
  </Dialog>;
}


const mediaKinds = ['全部', '图片', '音频', '视频'] as const;
function mediaKind(entry: MediaEntry) {
  return entry.isImage ? '图片' : entry.isAudio ? '音频' : '视频';
}

function DocumentArt({ file }: { file: Exclude<LibraryFile, { kind: 'media' }> }) {
  const Icon = file.kind === 'script' ? Code2 : file.kind === 'manuscript' ? FileText : Globe;
  const excerpt = file.kind === 'script' ? file.episode.summary || file.episode.script.match(/^\s*\/\/\s*=*\s*([^=\n]+)/m)?.[1] || file.subtitle
    : file.kind === 'manuscript' ? file.resource.text.slice(0, 190).replace(/[#>*`_\-\n]+/g, ' ').trim()
    : researchText(file.resource) || file.hostname;
  return <><span><Icon />{file.ext}</span><span>{excerpt}</span></>;
}

interface FileProps {
  file: LibraryFile;
  open(): void;
  onOpenEpisode: Props['onOpenEpisode'];
  onDelete(target: Deletion): void;
  onCopy(asset: ProjectAsset): void;
  onDownload(entry: MediaEntry): void;
}

function FileActions({ file, open, onOpenEpisode, onDelete, onCopy, onDownload }: FileProps) {
  const asset = file.kind === 'media' && file.entry.kind === 'local' ? file.entry.asset : undefined;
  const removal: Deletion | undefined = asset ? { id: asset.id, label: file.name, kind: 'asset' }
    : file.kind === 'manuscript' || file.kind === 'research' ? { id: file.resource.id, label: file.name, kind: file.resource.kind } : undefined;
  return <>
    <Menu.Item onClick={() => requestAnimationFrame(open)}><Eye />预览</Menu.Item>
    {file.kind === 'script' && <>
      <Menu.Item onClick={() => onOpenEpisode(file.episode.id, 'script')}><Code2 />在剧本中打开</Menu.Item>
      <Menu.Item onClick={() => onOpenEpisode(file.episode.id, 'stage')}><MonitorPlay />舞台预览</Menu.Item>
      <Menu.Item onClick={() => downloadEpisodeScript(file.episode)}><Download />导出 JSONL</Menu.Item>
    </>}
    {file.kind === 'manuscript' && <Menu.Item onClick={() => downloadManuscript(file.resource)}><Download />导出 Markdown</Menu.Item>}
    {file.kind === 'research' && file.resource.kind === 'research' && <Menu.LinkItem href={file.resource.url} target="_blank" rel="noreferrer"><ExternalLink />打开来源网页</Menu.LinkItem>}
    {asset && <Menu.Item onClick={() => onCopy(asset)}><Copy />复制素材引用</Menu.Item>}
    {file.kind === 'media' && <Menu.Item onClick={() => onDownload(file.entry)}><Download />下载素材</Menu.Item>}
    {removal && <Menu.Item className="studio-project-remove" onClick={() => requestAnimationFrame(() => onDelete(removal))}><Trash2 />删除{file.kind === 'media' ? '素材' : file.kind === 'manuscript' ? '原稿' : '资料'}</Menu.Item>}
  </>;
}

function ResourceTile(props: FileProps) {
  const { file, open } = props;
  const kind = file.kind === 'media' ? mediaKind(file.entry) : file.kind;
  return <li className="studio-library-tile" data-kind={kind}>
    <ContextMenu.Root>
      <ContextMenu.Trigger render={<Button variant="ghost" className="studio-library-open" title={file.name} onClick={open} />}>
        <span className="studio-library-art" aria-hidden="true">
          {file.kind === 'media' ? <MediaArt entry={file.entry} /> : <DocumentArt file={file} />}
        </span>
        <span className="studio-library-caption"><strong>{file.name}</strong><small>{file.kind === 'media' ? `${file.ext} · ` : ''}{file.meta}</small></span>
        <span className="studio-library-size">{file.kind === 'research' ? file.ext : file.sizeLabel}</span>
        <time title={formatDate(file.updatedAt)}>{formatUpdated(file.updatedAt)}</time>
      </ContextMenu.Trigger>
      <ContextMenu.Portal><ContextMenu.Positioner className="z-50"><ContextMenu.Popup className="studio-project-menu">
        <FileActions {...props} />
      </ContextMenu.Popup></ContextMenu.Positioner></ContextMenu.Portal>
    </ContextMenu.Root>
    <Menu.Root>
      <Menu.Trigger className="studio-library-more" aria-label={`资源选项 ${file.name}`}><Ellipsis size={18} /></Menu.Trigger>
      <Menu.Portal><Menu.Positioner align="end" sideOffset={4} className="z-50"><Menu.Popup className="studio-project-menu">
        <FileActions {...props} />
      </Menu.Popup></Menu.Positioner></Menu.Portal>
    </Menu.Root>
  </li>;
}

export default function ResourceLibrary({
  generationScope, onMediaSaved,
  project, episodes, resources, assets, projectPicker, projectOptions, onOpenProject, loading, folder, initialManuscriptId, imageLink, onImageLinkHandled,
  onFolderChange, onOpenEpisode, onUpload, onSaveResearch, onDeleteResource, onDeleteAsset, onNotice,
}: Props) {
  const [compact, setCompact] = useState(false);
  const [query, setQuery] = useState('');
  const [mediaType, setMediaType] = useState('全部');
  const scroll = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [mediaDialog, setMediaDialog] = useState<'upload' | 'image' | 'research'>();
  const [creation, create] = useState<Creation | undefined>(() => {
    if (!tulaiWorkspace) return;
    const params = new URLSearchParams(location.search);
    const kind = (['portrait', 'edit', ...generationKinds] as const).find(item => item === params.get('generate'));
    if (kind) return { kind };
    if (params.get('portrait') === 'new') return { kind: 'portrait' };
  });
  const [submitted, setSubmitted] = useState<Submission>();
  const [quickLookFileId, setQuickLookFileId] = useState(initialManuscriptId ? `manuscript:${initialManuscriptId}` : undefined);
  const [deleting, setDeleting] = useState<Deletion>();
  const atProjects = folder === 'projects';
  const locked = loading || !project.id || atProjects;
  const inputMode = imageLink ? 'image' : mediaDialog;
  const term = query.trim().toLocaleLowerCase();
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [folder, term, mediaType]);
  useEffect(() => { setMediaType('全部'); }, [folder]);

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

  const folders = useMemo<Category[]>(() => {
    const scriptFiles: LibraryFile[] = [...episodes]
      .sort((a, b) => a.number - b.number)
      .map(episode => {
        const lineCount = episode.script.trim() ? episode.script.trim().split('\n').length : 0;
        const size = byteLength(episode.script);
        return {
          id: `script:${episode.id}`,
          folder: 'scripts',
          kind: 'script',
          name: episodeLabel(episode),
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

    const manuscriptFiles: LibraryFile[] = resources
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

    const researchFiles: LibraryFile[] = resources
      .filter((item): item is ResearchResource | ProjectNote => item.kind === 'research' || item.kind === 'note')
      .map(resource => {
        const web = resource.kind === 'research' ? resource : undefined;
        const host = web ? safeHostname(web.url) : '项目笔记';
        const time = web?.searchedAt ?? resource.createdAt;
        return {
          id: `research:${resource.id}`,
          folder: 'research',
          kind: 'research',
          name: resource.title,
          subtitle: host,
          ext: web ? 'WEB' : 'TXT',
          kindLabel: web ? '参考资料' : '创作笔记',
          meta: web?.provider ? `${host} · ${web.provider}` : host,
          sizeLabel: formatDate(time),
          updatedAt: time,
          resource,
          hostname: host,
        };
      });

    const mediaFiles: LibraryFile[] = mediaEntries.map(entry => {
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
        kindLabel: entry.isImage ? '图片素材' : entry.isAudio ? '音频素材' : '视频素材',
        meta: sourceLabel,
        sizeLabel: entry.kind === 'local' ? formatBytes(entry.asset.file.size) : '内置',
        updatedAt: entry.kind === 'local' ? entry.asset.addedAt : project.updatedAt,
        entry,
        sourceLabel,
      };
    });

    return [
      { key: 'media', name: '媒体素材', files: mediaFiles },
      { key: 'manuscripts', name: '原稿', files: manuscriptFiles },
      { key: 'scripts', name: '剧本', files: scriptFiles },
      { key: 'research', name: '参考资料', files: researchFiles },
    ];
  }, [episodes, mediaEntries, project.updatedAt, resources]);

  async function copyAssetRef(asset: ProjectAsset) {
    try {
      await navigator.clipboard.writeText(`asset:${asset.id}`);
      onNotice(`已复制 ${asset.name} 的引用`);
    } catch {
      onNotice('当前浏览器无法写入剪贴板', 'error');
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
    if (!files.length || locked || uploading) return;
    setUploading(true);
    try {
      await onUpload(files);
      showMedia();
      onNotice(`已上传 ${files.length} 个素材到「媒体素材」`);
    } catch (failure) {
      onNotice(failure instanceof Error ? failure.message : '素材导入失败', 'error');
    } finally {
      setUploading(false);
    }
  }


  function showMedia() {
    setQuery(''); setMediaType('全部');
    if (folder && folder !== 'media') onFolderChange('media');
  }

  const collections = useMemo(() => {
    if (atProjects) return [];
    return folders.filter(group => !folder || group.key === folder).map(group => ({ ...group,
      files: group.files.filter(file => {
        if (folder === 'media' && file.kind === 'media' && mediaType !== '全部' && mediaType !== mediaKind(file.entry)) return false;
        if (!term) return true;
        const text = file.kind === 'script' ? `${file.episode.summary}\n${file.episode.script}`
          : file.kind === 'manuscript' ? file.resource.text : file.kind === 'research' ? researchText(file.resource) : mediaKind(file.entry);
        return [file.name, file.subtitle, file.kindLabel, file.meta, file.ext, text].some(value => value?.toLocaleLowerCase().includes(term));
      }),
    })).filter(group => group.files.length);
  }, [atProjects, folders, folder, term, mediaType]);
  const quickLookFile = quickLookFileId ? folders.flatMap(group => group.files).find(file => file.id === quickLookFileId) : undefined;
  const previewItems = collections.flatMap(group => group.files.flatMap(file => file.kind === 'media' ? [file.entry] : []));
  const quickLookMediaIndex = previewItems.findIndex(entry => entry.key === quickLookFileId);
  const visibleProjects = projectOptions.filter(item => item.title.toLocaleLowerCase().includes(term));
  const count = collections.reduce((sum, group) => sum + group.files.length, 0);
  const totalBytes = folders.reduce((sum, group) => sum + group.files.reduce((size, file) => size + ('byteSize' in file ? file.byteSize
    : file.kind === 'media' && file.entry.kind === 'local' ? file.entry.asset.file.size : 0), 0), 0);
  const overview = !folder && !term;
  const title = folders.find(item => item.key === folder)?.name;
  const generate = (kind: Creation['kind']) => () => requestAnimationFrame(() => create({ kind }));
  const addMenu = <Menu.Root>
    <Menu.Trigger render={<Button className="studio-page-action" />} disabled={locked || uploading}>
      <Plus />{uploading ? '上传中…' : '添加资源'}
    </Menu.Trigger>
    <Menu.Portal><Menu.Positioner align="end" sideOffset={6} className="z-50"><Menu.Popup className="studio-project-menu">
      <Menu.Item onClick={() => requestAnimationFrame(() => setMediaDialog('upload'))}><Upload />上传素材</Menu.Item>
      <Menu.Item onClick={() => requestAnimationFrame(() => setMediaDialog('image'))}><Link2 />导入图片链接</Menu.Item>
      <Menu.Item onClick={() => requestAnimationFrame(() => setMediaDialog('research'))}><Globe />添加参考资料</Menu.Item>
      {generationScope && <>
        <Menu.Separator />
        <Menu.Item onClick={generate('portrait')}><WandSparkles />生成立绘</Menu.Item>
        <Menu.Item onClick={generate('edit')}><ImagePlus />参考图改图</Menu.Item>
        <Menu.Item onClick={generate('video')}><Clapperboard />生成视频</Menu.Item>
        <Menu.Item onClick={generate('speech')}><Mic2 />合成配音</Menu.Item>
        <Menu.Item onClick={generate('music')}><Music2 />生成音乐</Menu.Item>
        <Menu.Item onClick={generate('sound')}><AudioLines />生成音效</Menu.Item>
      </>}
    </Menu.Popup></Menu.Positioner></Menu.Portal>
  </Menu.Root>;

  return <>
    <StudioPageFrame diffuse className="studio-resources-page" title="资源库" label="项目资源库" scrollRef={scroll}
      tools={<div className="studio-page-project">{projectPicker}</div>}
      overlay={dragging && <div className="studio-library-dropzone" role="status"><Upload />松开以上传到「{project.title}」</div>}
      action={atProjects ? <Button className="studio-page-action" onClick={() => { setQuery(''); onFolderChange(undefined); }}>返回当前项目</Button> : addMenu}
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
    }}
    >
      <div className="studio-library" data-mode={compact ? 'list' : 'gallery'}
        onKeyDown={event => {
          if (event.target instanceof HTMLInputElement || event.defaultPrevented) return;
          if (event.key === 'Backspace' && folder) { event.preventDefault(); onFolderChange(undefined); }
        }}>
        <div className="studio-library-bar">
          <CatalogSearch label={atProjects ? '搜索项目' : '搜索资源、正文或文件名'} query={query} onChange={setQuery} />
          {!atProjects && <>
            <ArtifactLibrary projectId={project.id} actions={generationScope && { episodeId: generationScope.episodeId, create }} />
            <Button variant="ghost" size="icon" className="studio-library-view" title={compact ? '切换到画廊' : '切换到列表'}
              aria-label={compact ? '切换到画廊' : '切换到列表'} onClick={() => setCompact(!compact)}>{compact ? <LayoutGrid /> : <List />}</Button>
          </>}
        </div>
        {!atProjects && <nav className="studio-catalog-filters" aria-label="资源分类">
          <Button variant="ghost" aria-pressed={!folder} onClick={() => onFolderChange(undefined)}>全部</Button>
          {folders.map(group => <Button variant="ghost" key={group.key} aria-pressed={folder === group.key} onClick={() => onFolderChange(group.key)}>{group.name}</Button>)}
        </nav>}
        {tulaiWorkspace && !atProjects && !loading && <GenerationJobs projectId={project.id} submitted={submitted} onSaved={(saved, job) => {
          saved.forEach(onMediaSaved);
          setQuery('');
          setMediaType('全部');
          onFolderChange('media');
          onNotice(generationNames[generationOf(job)] + '已存入「媒体素材」');
        }} />}
        {loading ? <p role="status" className="studio-index-empty">正在读取资源…</p> : atProjects ? <>
          <h2 className="studio-page-subheading">全部项目</h2>
          <div className="studio-library-projects">{visibleProjects.map(item => <Button variant="ghost" key={item.id} onClick={() => { setQuery(''); onOpenProject(item.id); }}>
            <FolderOpen /><span>{item.title}</span><ChevronRight /></Button>)}</div>
          {!visibleProjects.length && <p role="status" className="studio-index-empty">没有匹配的项目</p>}
        </> : <>
          {folder === 'media' && <div className="studio-library-types" role="group" aria-label="媒体类型">
            {mediaKinds.map(value => <Button key={value} variant="ghost" aria-pressed={value === mediaType} onClick={() => setMediaType(value)}>{value}</Button>)}
          </div>}
          {overview && !mediaEntries.length && count > 0 && <Button variant="ghost" className="studio-library-start" disabled={locked || uploading} onClick={() => setMediaDialog('upload')}>
            <Image /><span><strong>添加第一份素材</strong>上传图片、音频或视频，也可以直接拖到这里。</span><Upload />
          </Button>}
          <span className="sr-only" role="status">找到 {count} 项资源</span>
          {collections.map(group => {
            const limit = compact ? 5 : 8;
            const truncated = overview && group.files.length > limit;
            return <section className="studio-library-section" key={group.key} aria-label={group.name}>
              <header><h2 className="studio-page-subheading">{group.name}</h2><span>{group.files.length}</span>
                {truncated && <Button variant="ghost" onClick={() => onFolderChange(group.key)}>查看全部<ChevronRight /></Button>}
              </header>
              <ul>{(truncated ? group.files.slice(0, limit) : group.files).map(file => <ResourceTile key={file.id} file={file}
                open={() => setQuickLookFileId(file.id)} onCopy={copyAssetRef} onDownload={downloadMediaEntry} onDelete={setDeleting} onOpenEpisode={onOpenEpisode} />)}</ul>
            </section>;
          })}
          {!count && <div className="studio-library-empty" role="status">
            {term ? <><strong>没有匹配的资源</strong><Button variant="ghost" onClick={() => setQuery('')}>清空搜索</Button></> : <>
              {folder === 'media' ? <Image /> : <FileText />}<strong>还没有{folder === 'media' && mediaType !== '全部' ? mediaType : title ?? '资源'}</strong>
              {folder === 'manuscripts' ? <p>在群聊里保存的故事原稿会出现在这里。</p> : folder === 'scripts' ? <p>新建剧集后，剧本会出现在这里。</p>
                : folder === 'research' ? <Button variant="ghost" disabled={locked} onClick={() => setMediaDialog('research')}><Plus />添加参考资料</Button>
                : <Button variant="ghost" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload />上传素材</Button>}
            </>}
          </div>}
          <footer><Button variant="ghost" onClick={() => { setQuery(''); onFolderChange('projects'); }}><FolderOpen />全部项目</Button>
            <span>{folders.reduce((sum, item) => sum + item.files.length, 0)} 项资源 · 本地 {formatBytes(totalBytes)}</span></footer>
        </>}
      </div>
    </StudioPageFrame>
    {/* Quick Look Modals */}
    {quickLookFile?.kind === 'media' && quickLookMediaIndex >= 0 && (
      <MediaPreviewDialog items={previewItems} index={quickLookMediaIndex}
        onChangeIndex={next => setQuickLookFileId(previewItems[next]?.key)}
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
          if (quickLookFileId === `asset:${deleting.id}`) setQuickLookFileId(undefined);
        } else {
          await onDeleteResource(deleting.id);
          const prefix = deleting.kind === 'manuscript' ? 'manuscript' : 'research';
          if (quickLookFileId === `${prefix}:${deleting.id}`) setQuickLookFileId(undefined);
        }
      }}
      onClose={() => setDeleting(undefined)} />}

    {/* Upload & Link/Research Dialogs */}
    {creation && generationScope && !locked && <GenerationDialog assets={assets} creation={creation} target={{ ...generationScope, title: project.title }}
      close={() => {
        create(undefined);
        const url = new URL(location.href);
        if (url.searchParams.has('portrait') || url.searchParams.has('generate')) {
          url.searchParams.delete('generate');
          url.searchParams.delete('portrait');
          history.replaceState(history.state, '', url);
        }
      }}
      onQueued={submitted => { setSubmitted(submitted); setQuery(''); }} />}
    {mediaDialog === 'upload' && <Dialog open onOpenChange={open => { if (!open) setMediaDialog(undefined); }}>
      <StudioModal className="studio-library-upload">
        <DialogHeader>
          <DialogTitle>上传项目素材</DialogTitle>
          <DialogDescription>图片、音频和视频保存在当前项目，任意一集都能用 @ 引用。</DialogDescription>
        </DialogHeader>
        <div className="studio-modal-body"><FileUpload className="studio-upload-dialog" dropLabel="拖入文件或点击选择" dropHint="支持图片、音频、MP4 和 WebM，每个文件最多 25 MB" acceptedFileTypes={[...ASSET_TYPES]}
          maxFiles={12} maxFileSize={MAX_PROJECT_ASSET_BYTES} onUpload={async (file, { onProgress }) => { await onUpload([file]); onProgress(100); showMedia(); }} /></div>
      </StudioModal>
    </Dialog>}

    {(inputMode === 'image' || inputMode === 'research') && <ResourceDialog mode={inputMode} initialUrl={imageLink} onUpload={async (...args) => { const items = await onUpload(...args); showMedia(); return items; }}
      onSaveResearch={async source => { await onSaveResearch(source); setQuery(''); onFolderChange('research'); }}
      onNotice={onNotice} onClose={() => { setMediaDialog(undefined); onImageLinkHandled(); }} />}
  </>;
}
