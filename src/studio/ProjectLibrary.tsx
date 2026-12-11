import { isLocalProject } from '../director/workspaceTools';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useState } from 'react';
import { BookOpen, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { StoryProjectManifest } from '../director/storyLoader';
import { DetailsDialog } from './EpisodeLibrary';
import type { ProjectSummary, StudioProject } from './projectStore';

interface Props {
  project: StudioProject;
  library: ProjectSummary[];
  builtIns: StoryProjectManifest[];
  loading: boolean;
  onOpen(id: string): void;
  onCreate(): void;
  onDelete(id: string): Promise<unknown>;
  onUpdate(title: string, description: string): Promise<unknown>;
}

export default function ProjectLibrary({ project, library, builtIns, loading, onOpen, onCreate, onUpdate, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const local = library.filter(item => isLocalProject(item.id));

  const projectButton = ({ id, title }: { id: string; title: string }) => (
    <Button variant="outline" key={id} className="studio-project-card" aria-current={project.id === id ? 'true' : undefined} onClick={() => onOpen(id)} disabled={loading} title={title}>
      {id.startsWith('local-') || id === 'draft' ? <FolderOpen size={21} /> : <BookOpen size={21} />}<span>{isLocalProject(id) ? title : title.split('（')[0]}</span>
    </Button>
  );

  return <section className="studio-index" aria-label="项目管理">
    <header className="studio-index-heading">
      <div><FolderOpen size={22} /><h1>项目</h1></div>
      <Button disabled={loading} onClick={onCreate}><Plus size={18} /> 新建项目</Button>
    </header>
    {project.id && !loading && <section className="studio-index-section">
      <header className="studio-detail-heading">
        <div><p className="studio-episode-kicker">当前项目</p><h2>{project.title}</h2></div>
        <div className="studio-detail-actions"><Button variant="ghost" size="icon-sm" title="编辑项目信息" aria-label="编辑项目信息" onClick={() => setEditing(true)}><Pencil size={15} /></Button>
          {isLocalProject(project.id) && <Button variant="ghost" size="icon-sm" title="删除项目" aria-label="删除项目" onClick={() => setDeleting(true)}><Trash2 size={15} /></Button>}
        </div>
      </header>
      {project.description && <p className="studio-episode-summary">{project.description}</p>}
    </section>}
    <section className="studio-index-section"><h2>本地项目</h2>
      {loading ? <p className="studio-index-empty">正在读取项目…</p> : local.length ? <nav className="studio-project-grid" aria-label="本地项目">{local.map(projectButton)}</nav> : <p className="studio-index-empty">新建项目后，可以在创作页和导演对话。</p>}
    </section>
    {builtIns.length > 0 && <section className="studio-index-section"><h2>示例剧本</h2><nav className="studio-project-grid" aria-label="示例剧本">{builtIns.map(item => projectButton(library.find(project => project.id === item.id) ?? item))}</nav></section>}
    {deleting && <WorkspaceDeleteDialog label={project.title} onDelete={() => onDelete(project.id)} onClose={() => setDeleting(false)} />}
    {editing && <DetailsDialog title="编辑项目信息" description="项目信息会保存在当前浏览器。" nameLabel="项目名称" initialName={project.title}
      summaryLabel="项目简介" initialSummary={project.description} submitLabel="保存" onSave={onUpdate} onClose={() => setEditing(false)} />}
  </section>;
}

export function NewProjectDialog({ onCreate, onClose }: { onCreate(title: string, description: string): Promise<void>; onClose(): void }) {
  return <DetailsDialog title="新建项目" description="项目会包含默认第 1 集和一个创作群聊，保存在当前浏览器。"
    nameLabel="项目名称" initialName="" summaryLabel="项目简介" initialSummary="" submitLabel="创建项目" onSave={onCreate} onClose={onClose} />;
}
