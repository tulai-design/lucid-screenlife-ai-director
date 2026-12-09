import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AudioLines, Download, ExternalLink, FileImage, FileText, FolderOpen, Globe, Link2, Plus, Upload } from 'lucide-react';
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
import { sourceUrl, type ManuscriptResource, type ProjectAsset, type ProjectResource, type StudioProject } from './projectStore';

type ResourceTab = 'manuscripts' | 'research' | 'media';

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
  onNotice(message: string): void;
}

function AssetRow({ asset, onNotice }: { asset: ProjectAsset; onNotice(message: string): void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(asset.file);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [asset.file]);
  async function copy() {
    try { await navigator.clipboard.writeText(`asset:${asset.id}`); onNotice(`已复制 ${asset.name} 的引用`); }
    catch { onNotice('当前浏览器无法写入剪贴板'); }
  }
  const image = asset.type.startsWith('image/');
  const source = asset.source;
  return <li className="studio-library-file">
    <a className="studio-library-file-preview" href={url || undefined} target="_blank" rel="noreferrer" aria-label={`打开 ${asset.name}`}>
      {image && url ? <img src={url} alt="" loading="lazy" /> : <AudioLines size={23} />}
    </a>
    <div className="studio-library-file-info">
      <div><span title={asset.name}>{asset.name}</span>
        {source?.kind === 'web' ? <a href={source.url} target="_blank" rel="noreferrer">图片来源 <ExternalLink size={11} /></a>
          : <small>{source?.kind === 'generated' ? '生成图片' : image ? '项目图片' : '项目音频'}</small>}</div>
      <Button variant="ghost" size="icon-xs" aria-label={`复制 ${asset.name} 的引用`} title="复制素材引用" onClick={() => void copy()}><Link2 size={14} /></Button>
    </div>
  </li>;
}

function downloadManuscript(resource: ManuscriptResource) {
  const url = URL.createObjectURL(new Blob([resource.text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${resource.title.replace(/[\\/:*?"<>|]/g, '-')}.md`;
  link.click();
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
          <Button variant="outline" type="button" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || !url.trim()}>{saving ? '正在保存…' : '保存到项目'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function ResourceLibrary({ project, resources, assets, projectPicker, loading, tab, imageLink, onImageLinkHandled, onTabChange, onUpload, onSaveResearch, onNotice }: Props) {
  const [mediaDialog, setMediaDialog] = useState<'upload' | 'image' | 'research'>();
  const [activeId, setActiveId] = useState('');
  const [dragging, setDragging] = useState(false);
  const manuscripts = resources.filter(resource => resource.kind === 'manuscript');
  const research = resources.filter(resource => resource.kind === 'research');
  const manuscript = manuscripts.find(item => item.id === activeId) ?? manuscripts[0];
  const locked = loading || !project.id;
  const inputMode = imageLink ? 'image' : mediaDialog;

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
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => setMediaDialog('image')}><Link2 size={16} /> 图片链接</Button>
        <Button size="sm" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={16} /> 上传素材</Button>
      </div>}
    </header>
    {loading ? <p className="studio-index-empty">正在读取项目资源…</p> : <Tabs value={tab} onValueChange={value => onTabChange(value as ResourceTab)} className="studio-resource-tabs">
      <TabsList className="studio-tabs" aria-label="资源类型">
        <TabsTrigger value="manuscripts">原稿 <span>{manuscripts.length}</span></TabsTrigger>
        <TabsTrigger value="research">参考资料 <span>{research.length}</span></TabsTrigger>
        <TabsTrigger value="media">媒体素材 <span>{assets.length + project.bundledAssets.length}</span></TabsTrigger>
      </TabsList>
      <TabsContent value="manuscripts">
        {manuscript ? <div className="studio-collection-layout">
          <nav className="studio-index-section studio-collection-list" aria-label="原稿列表">
            <ul>{manuscripts.map(item => <li key={item.id}><Button variant="ghost" className="studio-collection-item" title={item.title} aria-current={item.id === manuscript.id ? 'true' : undefined}
              onClick={() => setActiveId(item.id)}><FileText size={16} /><span className="studio-collection-title">{item.title}</span></Button></li>)}</ul>
          </nav>
          <section className="studio-index-section studio-resource-body">
            <header className="studio-detail-heading">
              <div><h2>{manuscript.title}</h2><p className="studio-episode-kicker">{new Date(manuscript.createdAt).toLocaleDateString('zh-CN')}</p></div>
              <Button variant="ghost" size="icon-sm" aria-label="下载原稿 Markdown" title="下载原稿 Markdown" onClick={() => downloadManuscript(manuscript)}><Download size={17} /></Button>
            </header>
            <MessageMarkdown text={manuscript.text} />
          </section>
        </div> : <section className="studio-index-section"><p className="studio-index-empty">在创作群聊中请导演或编剧写原稿。保存后的稿件会出现在这里。</p></section>}
      </TabsContent>
      <TabsContent value="research">
        {research.length ? <ul className="studio-resource-research">{research.map(item => <li key={item.id} className="studio-index-section">
          <div className="studio-resource-icon"><Globe size={17} /></div>
          <div>
            <h2>{item.title}</h2>
            <p className="studio-research-origin" title={item.url}>{new URL(item.url).hostname}{item.provider && ` · ${item.provider}`}
              {item.searchedAt && <> · <time dateTime={new Date(item.searchedAt).toISOString()}>{new Date(item.searchedAt).toLocaleDateString('zh-CN')}</time></>}
            </p>
            {item.snippet && <p className="studio-research-snippet">{item.snippet}</p>}
          </div>
          <Button variant="ghost" size="icon-sm" asChild><a href={item.url} target="_blank" rel="noreferrer" title="打开来源" aria-label={`打开来源 ${item.title}`}><ExternalLink size={16} /></a></Button>
        </li>)}</ul> : <section className="studio-index-section"><p className="studio-index-empty">可以保存群聊里的搜索结果，也可以手动添加链接。</p></section>}
      </TabsContent>
      <TabsContent value="media">
        {assets.length + project.bundledAssets.length ? <ul className="studio-library-media">
          {[...assets].sort((a, b) => b.addedAt - a.addedAt).map(asset => <AssetRow key={asset.id} asset={asset} onNotice={onNotice} />)}
          {project.bundledAssets.map(path => {
            const url = resolveStoryAssetUrl(path, project.baseUrl);
            const name = path.split('/').pop();
            return <li key={path} className="studio-library-file">
              <a className="studio-library-file-preview" href={url} target="_blank" rel="noreferrer" aria-label={`打开 ${name}`}>
                {bundledAssetType(path)?.startsWith('image/') ? <img src={url} alt="" loading="lazy" /> : <FileImage size={23} />}
              </a>
              <div className="studio-library-file-info"><div><span title={path}>{name}</span><small>剧本内置素材</small></div></div>
            </li>;
          })}
        </ul> : <Button variant="outline" className="studio-library-drop" disabled={locked} onClick={() => setMediaDialog('upload')}><Upload size={16} /> 拖入图片或音频，也可点击选择</Button>}
      </TabsContent>
    </Tabs>}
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
