import { studioPreferences } from './demoConfig';
import { useEffect, useMemo, useRef, useState } from 'react';
import StudioLibraryMenu from './StudioLibraryMenu';
import { ArrowRight, ArrowUpRight, Check, FolderOpen, Layers, LayoutGrid, List, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PRODUCTION_MANIFESTS, DEFAULT_STAGE, productionManifest, supportsPublication, type ProductionStageId } from '../stages/registry';
import { isLocalProject } from '../director/workspaceTools';
import type { StoryProjectManifest } from '../director/storyLoader';
import type { ProjectAsset, ProjectSummary, StudioChatSummary, StudioEpisode, StudioProject } from './projectStore';
import { DetailsDialog, episodeLabel } from './EpisodeLibrary';
import StudioPageFrame from './StudioPageFrame';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { ProjectArtwork, ProjectCoverDialog } from './ProjectArtwork';
import { formatUpdated, galleryEntry, latestProjectChats, projectEpisode, readGalleryEpisodes, type GalleryEntry } from './projectGallery';

interface Props {
  project: StudioProject;
  library: ProjectSummary[];
  builtIns: StoryProjectManifest[];
  episode?: StudioEpisode;
  episodes: StudioEpisode[];
  chats: StudioChatSummary[];
  assets: ProjectAsset[];
  manuscriptCount: number;
  loading: boolean;
  onOpen(id: string, chatId?: string): void;
  onCreate(): void;
  onOpenChat(): void;
  onOpenEpisodes(): void;
  onOpenResources(): void;
  onDelete(id: string): Promise<unknown>;
  onUpdate(id: string, title: string, description: string): Promise<unknown>;
  onCover(id: string, choice: string | null, upload?: File): Promise<unknown>;
}

type ProjectAction = 'edit' | 'cover' | 'delete';

function ProjectMenu({ entry, onChoose }: { entry: GalleryEntry; onChoose(action: ProjectAction): void }) {
  return <StudioLibraryMenu kind="项目" title={entry.title} onEdit={() => onChoose('edit')} onCover={() => onChoose('cover')}
    onDelete={isLocalProject(entry.id) ? () => onChoose('delete') : undefined} />;
}

function ProjectCard({ entry, current, assets, onOpen, onChoose }: {
  entry: GalleryEntry; current: boolean; assets?: ProjectAsset[]; onOpen(): void; onChoose(action: ProjectAction): void;
}) {
  const stage = productionManifest(entry.stageId);
  const info = entry.episode;
  return <article className="studio-project-tile-wrap">
    <Button variant="ghost" className="studio-project-tile" aria-current={current || undefined}
      onClick={onOpen} title={[entry.title, entry.description].filter(Boolean).join('\n')}>
      <span className="studio-project-poster">
        <ProjectArtwork entry={entry} assets={assets} />
        <span className="studio-project-stage">{stage.name}</span>
        <span className="studio-project-enter"><ArrowUpRight size={17} /></span>
      </span>
      <span className="studio-project-caption">
        <strong>{entry.title}</strong>
        {entry.description && <span className="studio-project-blurb">{entry.description}</span>}
        <span className="studio-project-meta">
          {entry.sample ? entry.genre || '示例剧本' : <>
            {info && <span>第 {info.number} 集 · {info.status}</span>}
            <span>{formatUpdated(entry.updatedAt)}</span>
          </>}
        </span>
      </span>
    </Button>
    {(!entry.sample || current) && <ProjectMenu entry={entry} onChoose={onChoose} />}
  </article>;
}

export default function ProjectLibrary({
  project, library, builtIns, episodes, episode, assets, chats, manuscriptCount, loading,
  onOpen, onCreate, onOpenChat, onOpenEpisodes, onOpenResources, onUpdate, onDelete, onCover,
}: Props) {
  const [dialog, setDialog] = useState<{ action: ProjectAction; entry: GalleryEntry }>();
  const [query, setQuery] = useState('');
  const [compact, setCompact] = useState(() => {
    try { return studioPreferences.getItem('studio.projectView') === 'list'; } catch { return false; }
  });
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof readGalleryEpisodes>>>();
  const search = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const term = query.trim().toLocaleLowerCase();
  useEffect(() => {
    let live = true;
    void readGalleryEpisodes().then(result => { if (live) setGroups(result); }, () => { if (live) setGroups(new Map()); });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [term]);

  const { current, local, samples } = useMemo(() => {
    const catalog = new Map(library.map(item => [item.id, item]));
    const recent = latestProjectChats(chats);
    const build = (item: ProjectSummary, sample?: StoryProjectManifest) => {
      const active = item.id === project.id;
      const entry = galleryEntry(active ? project : item, active ? episodes.map(projectEpisode) : groups?.get(item.id) ?? [], recent, sample);
      if (active && episode) entry.episode = projectEpisode(episode);
      return entry;
    };
    const local = library.filter(item => isLocalProject(item.id)).map(item => build(item))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const samples = builtIns.map(sample => build(catalog.get(sample.id) ?? {
      id: sample.id, title: sample.title, description: '', stageId: sample.stageId, updatedAt: 0,
    }, sample));
    const current = [...local, ...samples].find(item => item.id === project.id);
    return { current, local, samples };
  }, [library, builtIns, project, episodes, episode, groups, chats]);

  function matches(item: GalleryEntry) {
    if (!term) return item.id !== project.id;
    return [item.title, item.description, item.sample?.title, item.genre, productionManifest(item.stageId).name]
      .some(value => value?.toLocaleLowerCase().includes(term));
  }
  const projects = local.filter(matches);
  const examples = samples.filter(matches);
  const selected = dialog?.entry;
  const ready = !loading && !!groups;
  const viewSwitch = <Button variant="ghost" size="icon" className="studio-project-view" onClick={() => {
    setCompact(!compact);
    try { studioPreferences.setItem('studio.projectView', compact ? 'covers' : 'list'); } catch { /* Keep the in-memory preference. */ }
  }}
    aria-label={compact ? '切换到封面视图' : '切换到列表视图'} title={compact ? '封面视图' : '列表视图'}>
    {compact ? <LayoutGrid /> : <List />}
  </Button>;

  function shelf(label: string, entries: GalleryEntry[], first: boolean) {
    if (!entries.length) return null;
    return <section className="studio-project-shelf">
      <header><h2 className="studio-page-subheading">{label}</h2><span>{entries.length}</span>{first && viewSwitch}</header>
      <nav className="studio-project-cards" aria-label={label} data-view={compact ? 'list' : 'covers'}>
        {entries.map(entry => <ProjectCard key={entry.id} entry={entry} current={entry.id === project.id}
          assets={entry.id === project.id ? assets : undefined}
          onOpen={() => entry.id === project.id ? onOpenChat() : onOpen(entry.id, entry.chatId)}
          onChoose={action => setDialog({ action, entry })} />)}
      </nav>
    </section>;
  }

  return <>
    <StudioPageFrame className="studio-projects-page" title="项目" label="项目管理" scrollRef={scroll}
      tools={<div className="studio-project-search">
        <Search size={17} />
        <Input ref={search} value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索项目" aria-label="搜索项目"
          onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }} />
        {query && <Button variant="ghost" size="icon" aria-label="清空搜索" onClick={() => { setQuery(''); search.current?.focus(); }}><X /></Button>}
      </div>}
      action={<Button className="studio-page-action" disabled={loading} onClick={onCreate}><Plus />新建项目</Button>}>
      {!ready ? <p role="status" className="studio-index-empty">正在读取项目…</p> : <>
        {current && !term && <section className="studio-project-hero" aria-label="当前工作区">
          <ProjectArtwork entry={current} assets={assets} />
          <div className="studio-project-intro">
            <div className="studio-project-kicker">
              <span>{current.sample ? '当前示例' : '当前项目'}</span>
              <span>{productionManifest(current.stageId).name}</span>
              {episode && <span title={episodeLabel(episode)}>{episodeLabel(episode)}</span>}
            </div>
            <h2 title={current.title}>{current.title}</h2>
            {current.description && <p title={current.description}>{current.description}</p>}
            <div className="studio-project-stats">
              <span>{episodes.length} 集</span><span>{manuscriptCount} 份原稿</span>
              <span>{assets.length + project.bundledAssets.length} 项素材</span>
              {episode && <span>{projectEpisode(episode).status}</span>}
            </div>
            <div className="studio-project-actions">
              <Button onClick={onOpenChat} className="studio-project-continue">{current.sample ? '打开示例' : '继续创作'}<ArrowRight /></Button>
              <Button variant="ghost" onClick={onOpenEpisodes}><Layers />管理剧集</Button>
              <Button variant="ghost" onClick={onOpenResources}><FolderOpen />资源库</Button>
            </div>
          </div>
          <ProjectMenu entry={current} onChoose={action => setDialog({ action, entry: current })} />
        </section>}
        {!local.length && !term && <div className="studio-project-empty">
          <strong>创建你的第一个项目</strong>
          <p>新建时会准备好第 1 集和创作群聊，内容保存在当前浏览器。</p>
          <Button variant="ghost" onClick={onCreate}><Plus />新建项目</Button>
        </div>}
        {shelf(!term && current && !current.sample ? '其他项目' : '我的项目', projects, true)}
        {shelf('示例剧本', examples, !projects.length)}
        {term && !projects.length && !examples.length && <div className="studio-project-empty" role="status">
          <strong>没有匹配的项目</strong><p>可以搜索项目名称、简介或舞台。</p>
          <Button variant="ghost" onClick={() => { setQuery(''); search.current?.focus(); }}>清空搜索</Button>
        </div>}
      </>}
    </StudioPageFrame>
    {dialog?.action === 'delete' && <WorkspaceDeleteDialog label={dialog.entry.title} kind="project" onDelete={() => onDelete(dialog.entry.id)} onClose={() => setDialog(undefined)} />}
    {selected && dialog?.action === 'edit' && <DetailsDialog title="编辑项目信息" description="项目信息会保存在当前浏览器。" nameLabel="项目名称"
      initialName={selected.sample ? project.title : selected.title} summaryLabel="项目简介" initialSummary={selected.sample ? project.description : selected.description}
      submitLabel="保存" onSave={(name, description) => onUpdate(selected.id, name, description)} onClose={() => setDialog(undefined)} />}
    {selected && dialog?.action === 'cover' && <ProjectCoverDialog entry={selected} assets={selected.id === project.id ? assets : undefined}
      onSave={(choice, file) => onCover(selected.id, choice, file)} onClose={() => setDialog(undefined)} />}
  </>;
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
