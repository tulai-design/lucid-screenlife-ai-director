import { useEffect, useState, type FormEvent } from 'react';
import { AudioLines, BookOpen, FileImage, FolderOpen, Link2, Plus, Upload } from 'lucide-react';
import FileUpload from '@/components/kokonutui/file-upload';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ASSET_TYPES, MAX_PROJECT_ASSET_BYTES } from '../director/projectAssets';
import { resolveStoryAssetUrl, type StoryProjectManifest } from '../director/storyLoader';
import type { ProjectAsset, ProjectSummary, StudioProject } from './projectStore';

interface Props {
  section: 'projects' | 'assets';
  project: StudioProject;
  library: ProjectSummary[];
  builtIns: StoryProjectManifest[];
  assets: ProjectAsset[];
  loading: boolean;
  onOpen(id: string): void;
  onCreate(): void;
  onUpload(files: File[]): Promise<ProjectAsset[]>;
  onNotice(message: string): void;
}

function AssetRow({ asset, onNotice }: { asset: ProjectAsset; onNotice(message: string): void }) {
  const [thumbnail, setThumbnail] = useState('');
  useEffect(() => {
    if (!asset.type.startsWith('image/')) return;
    const url = URL.createObjectURL(asset.file);
    setThumbnail(url);
    return () => URL.revokeObjectURL(url);
  }, [asset.file, asset.type]);
  async function copy() {
    try { await navigator.clipboard.writeText(`asset:${asset.id}`); onNotice(`已复制 ${asset.name} 的引用`); }
    catch { onNotice('当前浏览器无法写入剪贴板'); }
  }
  return <li className="studio-local-asset">
    {thumbnail ? <img src={thumbnail} alt="" loading="lazy" /> : <AudioLines size={17} />}
    <span title={asset.name}>{asset.name}</span>
    <Button variant="ghost" size="icon-xs" aria-label={`复制 ${asset.name} 的引用`} title="复制素材引用" onClick={() => void copy()}><Link2 size={14} /></Button>
  </li>;
}

export default function ProjectLibrary({ section, project, library, builtIns, assets, loading, onOpen, onCreate, onUpload, onNotice }: Props) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const local = library.filter(item => item.id.startsWith('local-') || item.id === 'draft');

  const projectButton = ({ id, title }: { id: string; title: string }) => (
    <Button variant="outline" key={id} className="studio-project-card" aria-current={project.id === id ? 'true' : undefined} onClick={() => onOpen(id)} disabled={loading} title={title}>
      {id.startsWith('local-') || id === 'draft' ? <FolderOpen size={21} /> : <BookOpen size={21} />}<span>{title.split('（')[0]}</span>
    </Button>
  );

  return <>
    {section === 'projects' ? <section className="studio-index" aria-label="项目管理">
      <header className="studio-index-heading"><div><FolderOpen size={22} /><h1>项目</h1><p>打开本地作品，或从示例剧本开始。</p></div>
        <Button disabled={loading} onClick={onCreate}><Plus size={18} /> 新建项目</Button>
      </header>
      <section className="studio-index-section"><h2>本地项目</h2>
        {loading ? <p className="studio-index-empty">正在读取项目…</p> : local.length ? <nav className="studio-project-grid" aria-label="本地项目">{local.map(projectButton)}</nav> : <p className="studio-index-empty">新建项目后，可以在创作页和导演对话。</p>}
      </section>
      {builtIns.length > 0 && <section className="studio-index-section"><h2>示例剧本</h2><nav className="studio-project-grid" aria-label="示例剧本">{builtIns.map(projectButton)}</nav></section>}
    </section> : <section className="studio-index studio-media-page" data-dragging={dragging} aria-label="项目素材"
        onDragOver={event => { if (project.id && event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragging(true); } }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={event => {
          event.preventDefault(); setDragging(false);
          if (!project.id || loading) return;
          const files = Array.from(event.dataTransfer.files);
          if (files.length) void onUpload(files).catch(failure => onNotice(failure instanceof Error ? failure.message : '素材导入失败'));
        }}>
        <header className="studio-index-heading"><div><FileImage size={22} /><h1>素材库</h1><p>{project.id ? project.title : '打开一个项目后即可添加素材。'}</p></div>
          <Button disabled={!project.id || loading} onClick={() => setUploadOpen(true)}><Upload size={16} /> 导入素材</Button>
        </header>
        <section className="studio-index-section"><h2>项目素材 <small>{assets.length + project.bundledAssets.length}</small></h2>
        <ul className="studio-assets studio-library-assets">
          {assets.map(asset => <AssetRow key={asset.id} asset={asset} onNotice={onNotice} />)}
          {project.bundledAssets.map(asset => <li key={asset}>
            <a href={resolveStoryAssetUrl(asset, project.baseUrl)} target="_blank" rel="noreferrer" title={asset}>
              {/\.(?:jpe?g|png|gif|webp|svg|bmp|avif)$/i.test(asset) ? <img src={resolveStoryAssetUrl(asset, project.baseUrl)} alt="" loading="lazy" /> : <FileImage size={17} />}
              <span>{asset.split('/').pop()}</span>
            </a>
          </li>)}
        </ul>
          <Button variant="outline" className="studio-library-drop" disabled={!project.id || loading} onClick={() => setUploadOpen(true)}><Upload size={16} /> 拖入图片或音频，也可点击选择</Button>
        </section>
    </section>}
    <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>导入项目素材</DialogTitle>
          <DialogDescription>图片和音频会保存到当前项目。对话中可输入 @ 引用素材。</DialogDescription>
        </DialogHeader>
        <FileUpload className="studio-upload-dialog" dropLabel="拖入文件或点击选择" dropHint="支持常见图片和音频格式，单个文件最多 25 MB" acceptedFileTypes={[...ASSET_TYPES]}
          maxFiles={12} maxFileSize={MAX_PROJECT_ASSET_BYTES} onUpload={async (file, { onProgress }) => { await onUpload([file]); onProgress(100); }} />
      </DialogContent>
    </Dialog>
  </>;
}

export function NewProjectDialog({ onCreate, onClose }: { onCreate(title: string): Promise<void>; onClose(): void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try { await onCreate(name.trim()); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法创建本地项目'); }
    finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>新建项目</DialogTitle>
          <DialogDescription>剧本、对话和素材将保存在当前浏览器。</DialogDescription>
        </DialogHeader>
        <form className="studio-dialog-form" onSubmit={event => void create(event)}>
          <Label htmlFor="studio-project-name">项目名称</Label>
          <Input id="studio-project-name" value={name} onChange={event => setName(event.target.value)} autoFocus placeholder="例如：相机卡里的最后一张" required maxLength={70} disabled={saving} />
          {error && <p role="alert" className="studio-dialog-error">{error}</p>}
          <DialogFooter>
            <Button variant="outline" type="button" disabled={saving} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={!name.trim() || saving}>{saving ? '正在创建' : '创建项目'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
