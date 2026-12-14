import { PRODUCTION_MANIFESTS, DEFAULT_STAGE, productionManifest, supportsPublication, type ProductionStageId } from '../stages/registry';
import { isLocalProject } from '../director/workspaceTools';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useState } from 'react';
import {
  ArrowUpRight, BookOpen, Check, Clock3, FileText, FolderKanban, FolderOpen, Image, Layers, MessageCircle, Pencil, Plus, Sparkles, Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { StoryProjectManifest } from '../director/storyLoader';
import { DetailsDialog } from './EpisodeLibrary';
import type { ProjectSummary, StudioProject } from './projectStore';

interface Props {
  project: StudioProject;
  library: ProjectSummary[];
  builtIns: StoryProjectManifest[];
  episodeCount: number;
  manuscriptCount: number;
  assetCount: number;
  loading: boolean;
  onOpen(id: string): void;
  onCreate(): void;
  onOpenChat(): void;
  onOpenEpisodes(): void;
  onOpenResources(): void;
  onDelete(id: string): Promise<unknown>;
  onUpdate(title: string, description: string): Promise<unknown>;
}

function formatUpdated(timestamp?: number) {
  if (!timestamp) return '';
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚更新';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export default function ProjectLibrary({
  project, library, builtIns, episodeCount, manuscriptCount, assetCount, loading,
  onOpen, onCreate, onOpenChat, onOpenEpisodes, onOpenResources, onUpdate, onDelete,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<{ id: string; title: string }>();
  const local = library.filter(item => isLocalProject(item.id));
  const currentIsLocal = isLocalProject(project.id);
  const currentBuiltIn = builtIns.find(item => item.id === project.id);
  const currentDescription = project.description || currentBuiltIn?.description || '';

  return <section className="studio-index studio-projects-page" aria-label="项目管理">
    <header className="studio-index-heading">
      <div>
        <FolderKanban size={22} />
        <h1>项目</h1>
      </div>
      <Button size="sm" disabled={loading} onClick={onCreate}><Plus size={16} /> 新建项目</Button>
    </header>

    <div className="studio-index-body">
    {project.id && !loading && <section className="studio-index-section studio-project-hero" aria-label="当前工作区">
      <div className="studio-project-hero-top">
        <div className="studio-project-hero-identity">
          <span className="studio-capability-icon" data-kind={currentIsLocal ? 'local' : 'sample'}>
            {currentIsLocal ? <FolderOpen size={19} /> : <BookOpen size={19} />}
          </span>
          <div className="studio-project-hero-copy">
            <div className="studio-project-hero-kicker">
              <span className="studio-profile-state" data-connected="true">当前工作区 · {productionManifest(project.stageId).name}</span>
              <span className="studio-project-kind">{currentIsLocal ? '本地项目' : '示例剧本'}</span>
              {project.updatedAt > 0 && <span className="studio-project-time"><Clock3 size={12} /> {formatUpdated(project.updatedAt)}</span>}
            </div>
            <h2>{project.title}</h2>
            {currentDescription && <p className="studio-project-hero-desc">{currentDescription}</p>}
          </div>
        </div>
        <div className="studio-detail-actions">
          <Button variant="ghost" size="icon-sm" title="编辑项目信息" aria-label="编辑项目信息" onClick={() => setEditing(true)}><Pencil size={15} /></Button>
          {currentIsLocal && <Button variant="ghost" size="icon-sm" className="studio-danger-ghost" title="删除项目" aria-label="删除项目" onClick={() => setDeleting({ id: project.id, title: project.title })}><Trash2 size={15} /></Button>}
        </div>
      </div>

      <div className="studio-project-hero-bar">
        <div className="studio-project-stats" aria-label="项目概览">
          <span><Layers size={13} /> {episodeCount} 集剧集</span>
          <span><FileText size={13} /> {manuscriptCount} 份原稿</span>
          <span><Image size={13} /> {assetCount} 项素材</span>
        </div>
        <div className="studio-detail-actions">
          <Button size="sm" onClick={onOpenChat}><MessageCircle size={15} /> 进入创作群聊</Button>
          <Button size="sm" variant="outline" onClick={onOpenEpisodes}><Layers size={15} /> 管理剧集</Button>
          <Button size="sm" variant="outline" onClick={onOpenResources}><FolderOpen size={15} /> 资源库</Button>
        </div>
      </div>
    </section>}

    <section className="studio-project-group" aria-labelledby="studio-local-projects">
      <div className="studio-group-header">
        <h2 id="studio-local-projects">我的项目</h2>
        <span className="studio-count-pill">{local.length}</span>
      </div>
      {loading ? <p className="studio-index-empty">正在读取项目…</p> : local.length ? (
        <nav className="studio-project-cards" aria-label="我的项目">
          {local.map(item => {
            const active = project.id === item.id;
            return <div key={item.id} className="studio-project-tile-wrap">
              <Button variant="outline" className="studio-project-tile" aria-current={active ? 'true' : undefined}
                onClick={() => onOpen(item.id)} disabled={loading} title={item.title}>
                <div className="studio-project-tile-top">
                  <span className="studio-project-tile-icon"><FolderOpen size={16} /></span>
                  <strong className="studio-project-tile-title">{item.title}</strong>
                  {active ? <span className="studio-tile-active"><Check size={12} /> 当前</span> : <ArrowUpRight size={15} className="studio-tile-arrow" />}
                </div>
                {item.description && <p className="studio-project-tile-desc">{item.description}</p>}
                <div className="studio-project-tile-meta">
                  <span><Clock3 size={12} /> {formatUpdated(item.updatedAt) || '已保存'}</span>

                </div>
              </Button>
              <Button variant="ghost" size="icon-xs" className="studio-tile-delete studio-danger-ghost" disabled={loading}
                title={`删除项目 ${item.title}`} aria-label={`删除项目 ${item.title}`}
                onClick={() => setDeleting({ id: item.id, title: item.title })}><Trash2 size={14} /></Button>
            </div>;
          })}
        </nav>
      ) : <div className="studio-empty-card">
        <span className="studio-empty-icon"><FolderOpen size={20} /></span>
        <div>
          <strong>还没有本地项目</strong>
          <p>新建项目后，会自动准备第 1 集与创作群聊，并保存在当前浏览器。</p>
        </div>
        <Button size="sm" onClick={onCreate}><Plus size={15} /> 新建项目</Button>
      </div>}
    </section>

    {builtIns.length > 0 && <section className="studio-project-group" aria-labelledby="studio-sample-projects">
      <div className="studio-group-header">
        <h2 id="studio-sample-projects">示例剧本</h2>
        <span className="studio-count-pill">{builtIns.length}</span>
      </div>
      <nav className="studio-project-cards" aria-label="示例剧本">
        {builtIns.map(item => {
          const saved = library.find(entry => entry.id === item.id);
          const title = (saved?.title ?? item.title).split('（')[0];
          const description = saved?.description || item.description;
          const active = project.id === item.id;
          return <Button key={item.id} variant="outline" className="studio-project-tile studio-project-tile-sample"
            aria-current={active ? 'true' : undefined} onClick={() => onOpen(item.id)} disabled={loading} title={item.title}>
            <div className="studio-project-tile-top">
              <span className="studio-project-tile-icon is-sample"><BookOpen size={16} /></span>
              <strong className="studio-project-tile-title">{title}</strong>
              {active ? <span className="studio-tile-active"><Check size={12} /> 当前</span> : <ArrowUpRight size={15} className="studio-tile-arrow" />}
            </div>
            {description && <p className="studio-project-tile-desc">{description}</p>}
            <div className="studio-project-tile-meta">
              <span className="studio-tile-tags">
                {item.tags?.slice(0, 2).map(tag => <em key={tag}>{tag}</em>) ?? <><Sparkles size={12} /> 内置示范</>}
              </span>

            </div>
          </Button>;
        })}
      </nav>
    </section>}

    </div>
    {deleting && <WorkspaceDeleteDialog label={deleting.title} kind="project" onDelete={() => onDelete(deleting.id)} onClose={() => setDeleting(undefined)} />}
    {editing && <DetailsDialog title="编辑项目信息" description="项目信息会保存在当前浏览器。" nameLabel="项目名称" initialName={project.title}
      summaryLabel="项目简介" initialSummary={project.description} submitLabel="保存" onSave={onUpdate} onClose={() => setEditing(false)} />}
  </section>;
}

export function NewProjectDialog({ onCreate, onClose }: { onCreate(title: string, description: string, stageId: ProductionStageId): Promise<void>; onClose(): void }) {
  const [stageId, select] = useState<ProductionStageId>(DEFAULT_STAGE.id);
  const stage = productionManifest(stageId);
  const format = 'fixedFraming' in stage ? `${stage.fixedFraming.preset} MP4` : 'MP4';
  const features = [stage.exports.length ? `可导出 ${format}${'audioExport' in stage ? ' 和 WAV 原声' : ''}` : '暂不支持导出', supportsPublication(stageId) ? '可公开发布' : '暂不支持公开发布'];
  return <DetailsDialog title="新建项目" description="含第 1 集和创作群聊，保存在当前浏览器。"
    nameLabel="项目名称" initialName="" summaryLabel="项目简介" initialSummary="" submitLabel="创建项目" onSave={(title, summary) => onCreate(title, summary, stageId)} onClose={onClose}>
    <fieldset className="studio-stage-choice"><legend>制作舞台<span>全剧共用</span></legend>
      <div>{PRODUCTION_MANIFESTS.map(stage => <Button type="button" variant="ghost" key={stage.id} aria-pressed={stageId === stage.id} onClick={() => select(stage.id)}>
        <img alt="" src={stage.cover} /><span><strong>{stage.name}</strong><small>{'productionCategory' in stage ? stage.productionCategory : stage.category}</small></span>
        {stageId === stage.id && <Check size={16} />}
      </Button>)}</div>
      <small aria-live="polite">{features.join(' · ')}</small>
    </fieldset>
  </DetailsDialog>;
}
