import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  AudioLines, Check, ChevronLeft, ChevronRight, Download, Eye, ExternalLink, FileImage, FileText, FolderOpen, Globe, Image as ImageIcon, Link2, Plus, Trash2, Upload, X,
} from 'lucide-react';
import FileUpload from '@/components/kokonutui/file-upload';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { RESEARCH_TEXT_LIMIT, RESOURCE_URL_LIMIT, type SearchSource } from '../director/agentProtocol';
import { ASSET_TYPES, MAX_PROJECT_ASSET_BYTES, bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import MessageMarkdown from './MessageMarkdown';
import WorkspaceDeleteDialog, { type DeleteTargetKind } from './WorkspaceDeleteDialog';
import { sourceUrl, type ManuscriptResource, type ProjectAsset, type ProjectResource, type StudioProject } from './projectStore';

type ResourceTab = 'manuscripts' | 'research' | 'media';

type MediaEntry =
  | { key: string; kind: 'local'; asset: ProjectAsset; name: string; type: string; isImage: boolean; isAudio: boolean }
  | { key: string; kind: 'bundled'; path: string; url: string; name: string; type: string; isImage: boolean; isAudio: boolean };

interface Props {
  project: StudioProject;
  resources: ProjectResource[];
  assets: ProjectAsset[];
  projectPicker: ReactNode;
  loading: boolean;
  tab: ResourceTab;
  imageLink?: string;
  onImageLinkHandled(): void;
  onTabChange(tab: ResourceTab): void;
  onUpload(files: File[], source?: ProjectAsset['source']): Promise<ProjectAsset[]>;
  onSaveResearch(source: SearchSource): Promise<unknown>;
  onDeleteResource(id: string): Promise<unknown>;
  onDeleteAsset(id: string): Promise<unknown>;
  onNotice(message: string): void;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMimeLabel(type: string) {
  const sub = type.split('/')[1];
  return sub ? sub.replace(/^x-/, '').toUpperCase() : 'FILE';
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

function AssetRow({ asset, onPreview, onDelete, onNotice }: {
  asset: ProjectAsset;
  onPreview(): void;
  onDelete(): void;
  onNotice(message: string): void;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const objectUrl = URL.createObjectURL(asset.file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [asset.file]);
  async function copy() {
    try { await navigator.clipboard.writeText(`asset:${asset.id}`); onNotice(`已复制 ${asset.name} 的引用`); }
    catch { onNotice('当前浏览器无法写入剪贴板'); }
  }
  const image = asset.type.startsWith('image/');
  const source = asset.source;
  return <li className="studio-library-file">
    <button type="button" className="studio-library-file-preview" aria-label={`预览 ${asset.name}`} onClick={onPreview}>
      {image && url ? <img src={url} alt="" loading="lazy" /> : <AudioLines size={24} />}
      <span className="studio-library-file-zoom" aria-hidden="true"><Eye size={14} /> 预览</span>
    </button>
    <div className="studio-library-file-info">
      <div><span title={asset.name}>{asset.name}</span>
        {source?.kind === 'web' ? <a href={source.url} target="_blank" rel="noreferrer">图片来源 <ExternalLink size={11} /></a>
          : <small>{source?.kind === 'generated' ? '生成图片' : image ? '项目图片' : '项目音频'} · {formatBytes(asset.file.size)}</small>}</div>
      <div className="studio-library-file-actions">
        <Button variant="ghost" size="icon-xs" aria-label={`复制 ${asset.name} 的引用`} title="复制素材引用" onClick={() => void copy()}><Link2 size={14} /></Button>
        <Button variant="ghost" size="icon-xs" className="studio-danger-ghost" aria-label={`删除素材 ${asset.name}`} title="删除素材" onClick={onDelete}><Trash2 size={14} /></Button>
      </div>
    </div>
  </li>;
}

function AssetPreviewDialog({ items, index, onChangeIndex, onDelete, onNotice, onClose }: {
  items: MediaEntry[];
  index: number;
  onChangeIndex(next: number): void;
  onDelete(asset: ProjectAsset): void;
  onNotice(message: string): void;
  onClose(): void;
}) {
  const item = items[index];
  const [blobUrl, setBlobUrl] = useState('');
  const localFile = item?.kind === 'local' ? item.asset.file : undefined;

  useEffect(() => {
    if (!localFile) { setBlobUrl(''); return; }
    const nextUrl = URL.createObjectURL(localFile);
    setBlobUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [localFile]);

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

function downloadManuscript(resource: ManuscriptResource) {
  const url = URL.createObjectURL(new Blob([resource.text], { type: 'text/markdown;charset=utf-8' }));
  triggerDownload(url, `${resource.title.replace(/[\\/:*?"<>|]/g, '-')}.md`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  project, resources, assets, projectPicker, loading, tab, imageLink, onImageLinkHandled, onTabChange,
  onUpload, onSaveResearch, onDeleteResource, onDeleteAsset, onNotice,
}: Props) {
  const [mediaDialog, setMediaDialog] = useState<'upload' | 'image' | 'research'>();
  const [activeId, setActiveId] = useState('');
  const [dragging, setDragging] = useState(false);
  const [previewKey, setPreviewKey] = useState<string>();
  const [deleting, setDeleting] = useState<{ id: string; label: string; kind: Extract<DeleteTargetKind, 'asset' | 'manuscript' | 'research'> }>();

  const manuscripts = resources.filter(resource => resource.kind === 'manuscript');
  const research = resources.filter(resource => resource.kind === 'research');
  const manuscript = manuscripts.find(item => item.id === activeId) ?? manuscripts[0];
  const locked = loading || !project.id;
  const inputMode = imageLink ? 'image' : mediaDialog;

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

  const previewIndex = previewKey ? mediaEntries.findIndex(item => item.key === previewKey) : -1;

  return <section className="studio-index studio-media-page" data-dragging={dragging} aria-label="项目资源库"
    onDragOver={event => {
      if (!locked && tab === 'media' && event.dataTransfer.types.includes('Files')) {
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
      if (locked || tab !== 'media') return;
      const files = Array.from(event.dataTransfer.files);
      if (files.length) void onUpload(files).catch(failure => onNotice(failure instanceof Error ? failure.message : '素材导入失败'));
    }}>
    <header className="studio-index-heading">
      <div><FolderOpen size={22} /><h1>资源库</h1>{projectPicker}</div>
      {tab === 'research' && <Button disabled={locked} onClick={() => setMediaDialog('research')}><Plus size={16} /> 添加资料</Button>}
      {tab === 'media' && <div className="studio-detail-actions">
        <Button variant="outline" size="sm" disabled={locked} onClick={() => setMediaDialog('image')}><Link2 size={15} /> 图片链接</Button>
        <Button size="sm" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={15} /> 上传素材</Button>
      </div>}
    </header>
    {loading ? <p className="studio-index-empty">正在读取项目资源…</p> : <Tabs value={tab} onValueChange={value => onTabChange(value as ResourceTab)} className="studio-resource-tabs">
      <div className="studio-resource-bar">
        <TabsList className="studio-tabs" aria-label="资源类型">
          <TabsTrigger value="manuscripts"><FileText size={14} /> 原稿 <span>{manuscripts.length}</span></TabsTrigger>
          <TabsTrigger value="research"><Globe size={14} /> 参考资料 <span>{research.length}</span></TabsTrigger>
          <TabsTrigger value="media"><ImageIcon size={14} /> 媒体素材 <span>{mediaEntries.length}</span></TabsTrigger>
        </TabsList>
        {tab === 'media' && mediaEntries.length > 0 && <span className="studio-resource-hint">点击预览，支持直接拖入图片或音频上传</span>}
      </div>
      <TabsContent value="manuscripts">
        {manuscript ? <div className="studio-collection-layout">
          <nav className="studio-index-section studio-collection-list" aria-label="原稿列表">
            <h2>原稿目录 <small>{manuscripts.length}</small></h2>
            <ul>{manuscripts.map(item => <li key={item.id} className="studio-collection-row">
              <Button variant="ghost" className="studio-collection-item" title={item.title} aria-current={item.id === manuscript.id ? 'true' : undefined}
                onClick={() => setActiveId(item.id)}><FileText size={15} /><span className="studio-collection-title">{item.title}</span></Button>
              <Button variant="ghost" size="icon-xs" className="studio-collection-delete studio-danger-ghost"
                title={`删除原稿 ${item.title}`} aria-label={`删除原稿 ${item.title}`}
                onClick={() => setDeleting({ id: item.id, label: item.title, kind: 'manuscript' })}><Trash2 size={13} /></Button>
            </li>)}</ul>
          </nav>
          <section className="studio-index-section studio-resource-body">
            <header className="studio-detail-heading studio-resource-doc-head">
              <div><h2>{manuscript.title}</h2><p className="studio-episode-kicker">保存于 {new Date(manuscript.createdAt).toLocaleDateString('zh-CN')}</p></div>
              <div className="studio-detail-actions">
                <Button variant="outline" size="sm" aria-label="下载原稿 Markdown" title="下载原稿 Markdown" onClick={() => downloadManuscript(manuscript)}><Download size={14} /> 导出 MD</Button>
                <Button variant="ghost" size="icon-sm" className="studio-danger-ghost" aria-label={`删除原稿 ${manuscript.title}`} title="删除原稿"
                  onClick={() => setDeleting({ id: manuscript.id, label: manuscript.title, kind: 'manuscript' })}><Trash2 size={15} /></Button>
              </div>
            </header>
            <div className="studio-resource-doc-body"><MessageMarkdown text={manuscript.text} /></div>
          </section>
        </div> : <div className="studio-empty-card">
          <span className="studio-empty-icon"><FileText size={20} /></span>
          <div><strong>暂无项目原稿</strong><p>在创作群聊中请导演或编剧撰写并保存原稿，即可在此集中审阅或设为剧集定稿。</p></div>
        </div>}
      </TabsContent>
      <TabsContent value="research">
        {research.length ? <section className="studio-index-section studio-research-card" aria-label="参考资料列表">
          <h2>已保存资料 <small>{research.length}</small></h2>
          <ul className="studio-resource-research">{research.map(item => <li key={item.id} className="studio-research-row">
            <div className="studio-resource-icon"><Globe size={16} /></div>
            <div>
              <h3>{item.title}</h3>
              <p className="studio-research-origin" title={item.url}>{new URL(item.url).hostname}{item.provider && ` · ${item.provider}`}
                {item.searchedAt && <> · <time dateTime={new Date(item.searchedAt).toISOString()}>{new Date(item.searchedAt).toLocaleDateString('zh-CN')}</time></>}
              </p>
              {item.snippet && <p className="studio-research-snippet">{item.snippet}</p>}
            </div>
            <div className="studio-detail-actions">
              <Button variant="ghost" size="icon-sm" asChild><a href={item.url} target="_blank" rel="noreferrer" title="打开来源" aria-label={`打开来源 ${item.title}`}><ExternalLink size={15} /></a></Button>
              <Button variant="ghost" size="icon-sm" className="studio-danger-ghost" title={`删除资料 ${item.title}`} aria-label={`删除资料 ${item.title}`}
                onClick={() => setDeleting({ id: item.id, label: item.title, kind: 'research' })}><Trash2 size={15} /></Button>
            </div>
          </li>)}</ul>
        </section> : <div className="studio-empty-card">
          <span className="studio-empty-icon"><Globe size={20} /></span>
          <div><strong>暂无参考资料</strong><p>可以保存群聊里的联网搜索结果，也可以手动收录外部网页资料。</p></div>
          <Button size="sm" disabled={locked} onClick={() => setMediaDialog('research')}><Plus size={15} /> 添加资料</Button>
        </div>}
      </TabsContent>
      <TabsContent value="media">
        {mediaEntries.length ? <ul className="studio-library-media">
          {mediaEntries.map(entry => entry.kind === 'local' ? (
            <AssetRow key={entry.key} asset={entry.asset}
              onPreview={() => setPreviewKey(entry.key)}
              onDelete={() => setDeleting({ id: entry.asset.id, label: entry.asset.name, kind: 'asset' })}
              onNotice={onNotice} />
          ) : (
            <li key={entry.key} className="studio-library-file">
              <button type="button" className="studio-library-file-preview" aria-label={`预览 ${entry.name}`} onClick={() => setPreviewKey(entry.key)}>
                {entry.isImage ? <img src={entry.url} alt="" loading="lazy" /> : entry.isAudio ? <AudioLines size={24} /> : <FileImage size={23} />}
                <span className="studio-library-file-zoom" aria-hidden="true"><Eye size={14} /> 预览</span>
              </button>
              <div className="studio-library-file-info">
                <div><span title={entry.path}>{entry.name}</span><small>剧本内置素材</small></div>
              </div>
            </li>
          ))}
        </ul> : <Button variant="outline" className="studio-library-drop" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={16} /> 拖入图片或音频，也可点击选择</Button>}
      </TabsContent>
    </Tabs>}
    {previewIndex >= 0 && <AssetPreviewDialog items={mediaEntries} index={previewIndex}
      onChangeIndex={next => setPreviewKey(mediaEntries[next]?.key)}
      onDelete={asset => setDeleting({ id: asset.id, label: asset.name, kind: 'asset' })}
      onNotice={onNotice}
      onClose={() => setPreviewKey(undefined)} />}
    {deleting && <WorkspaceDeleteDialog label={deleting.label} kind={deleting.kind}
      onDelete={async () => {
        if (deleting.kind === 'asset') {
          await onDeleteAsset(deleting.id);
          if (previewKey === `asset:${deleting.id}`) setPreviewKey(undefined);
        } else {
          await onDeleteResource(deleting.id);
          if (activeId === deleting.id) setActiveId('');
        }
      }}
      onClose={() => setDeleting(undefined)} />}
    {mediaDialog === 'upload' && <Dialog open onOpenChange={open => { if (!open) setMediaDialog(undefined); }}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>上传项目素材</DialogTitle>
          <DialogDescription>图片和音频会保存到当前项目。任意一集的对话都能用 @ 引用。</DialogDescription>
        </DialogHeader>
        <FileUpload className="studio-upload-dialog" dropLabel="拖入文件或点击选择" dropHint="支持常见图片和音频格式，单个文件最多 25 MB" acceptedFileTypes={[...ASSET_TYPES]}
          maxFiles={12} maxFileSize={MAX_PROJECT_ASSET_BYTES} onUpload={async (file, { onProgress }) => { await onUpload([file]); onProgress(100); }} />
      </DialogContent>
    </Dialog>}
    {(inputMode === 'image' || inputMode === 'research') && <ResourceDialog mode={inputMode} initialUrl={imageLink} onUpload={onUpload} onSaveResearch={onSaveResearch}
      onNotice={onNotice} onClose={() => { setMediaDialog(undefined); onImageLinkHandled(); }} />}
  </section>;
}
