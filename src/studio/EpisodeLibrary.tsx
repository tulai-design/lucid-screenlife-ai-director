import { ManuscriptSources } from './ManuscriptSources';
import StudioModal from './StudioModal';
import StudioPageFrame from './StudioPageFrame';
import StudioLibraryMenu from './StudioLibraryMenu';
import { GalleryImage } from './ProjectArtwork';
import { defaultLandscape, formatUpdated, projectEpisode, type GalleryPicture } from './projectGallery';
import { publicationImages, type ArtworkSource } from './publicationImages';
import { FEATURED_EXAMPLES } from '../portfolio/works';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, Clapperboard, CodeXml, FileText, Globe, MessageCircle, Pencil, Play, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT } from '../director/agentProtocol';
import { productionStageFor } from '../stages/production.ts';
import { sceneMarkers } from '../director/scriptScenes';
import MessageMarkdown from './MessageMarkdown';
import type { ManuscriptResource, ProjectAsset, StudioEpisode, StudioProject } from './projectStore';

export function episodeLabel({ number, title }: StudioEpisode) {
  const sequence = `第 ${number} 集`;
  return title === sequence ? sequence : `${sequence} · ${title}`;
}

export function DetailsDialog({ children, title, description, nameLabel, initialName, initialSummary, summaryLabel, submitLabel, onSave, onClose }: {
  title: string;
  description: string;
  children?: React.ReactNode;
  nameLabel: string;
  initialName: string;
  initialSummary: string;
  summaryLabel: string;
  submitLabel: string;
  onSave(name: string, summary: string): Promise<unknown>;
  onClose(): void;
}) {
  const [name, setName] = useState(initialName);
  const [summary, setSummary] = useState(initialSummary);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    setError('');
    try { await onSave(name.trim(), summary.trim()); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '浏览器保存失败'); }
    finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <StudioModal className="studio-details-dialog" focusInput showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <form className="studio-details-form" onSubmit={event => void save(event)}>
        <div className="studio-modal-body">
          <Label htmlFor="studio-details-name">{nameLabel}</Label>
          <Input id="studio-details-name" value={name} onChange={event => setName(event.target.value)} maxLength={EPISODE_TITLE_LIMIT} disabled={saving} required />
          {children}
          <Label htmlFor="studio-details-summary">{summaryLabel}<span>选填</span></Label>
          <Textarea id="studio-details-summary" value={summary} onChange={event => setSummary(event.target.value)} rows={3} maxLength={EPISODE_SUMMARY_LIMIT} disabled={saving} />
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" type="button" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || !name.trim()}>{saving ? '正在保存…' : submitLabel}</Button>
        </DialogFooter>
      </form>
    </StudioModal>
  </Dialog>;
}

interface EpisodeLibraryProps {
  project: StudioProject;
  episode?: StudioEpisode;
  episodes: StudioEpisode[];
  manuscripts: ManuscriptResource[];
  assets: ProjectAsset[];
  parsed: ReturnType<ReturnType<typeof productionStageFor>['parseDirectorScript']>;
  projectPicker: ReactNode;
  loading: boolean;
  onSelect(id: string): void;
  onOpenChat(): void;
  onWriteScript(): void;
  onOpenStage(): void;
  onOpenScript(line?: number): void;
  onPublish?(id: string): void;
  onDelete(id: string): Promise<unknown>;
  onCreate(title: string, summary: string): Promise<unknown>;
  onUpdate(id: string, title: string, summary: string): Promise<unknown>;
  onChooseManuscript(id: string, resourceId?: string): Promise<unknown>;
  onNotice(message: string, status?: 'done' | 'error'): void;
}

type Images = Map<string, ArtworkSource>;

function episodePicture(episode: StudioEpisode, images: Images): GalleryPicture | undefined {
  const cover = episode.publicationArtwork?.cover;
  if (cover && images.has(cover.ref)) return { ...images.get(cover.ref), crop: cover.crop };
  const stage = productionStageFor(episode.stageId);
  if ('episodeStill' in stage) {
    const still = stage.episodeStill(episode.script);
    if (still?.url) return still;
    if (still?.ref && images.has(still.ref)) return images.get(still.ref);
  } else {
    const image = stage.referencedAssets(episode.script).map(id => images.get(`asset:${id}`))
      .find(asset => asset && !/头像|表情|avatar|icon/i.test(asset.name));
    if (image) return image;
  }
  const example = FEATURED_EXAMPLES.find(work => work.id === episode.projectId)?.episodes.find(item => item.number === episode.number);
  return example?.coverUrl ? { url: example.coverUrl } : undefined;
}

function EpisodeArt({ episode, images, thumbnail }: { episode: StudioEpisode; images: Images; thumbnail?: boolean }) {
  const picture = useMemo(() => episodePicture(episode, images), [episode, images]);
  const fallback = defaultLandscape(episode.projectId, episode.number - 1);
  return <GalleryImage picture={picture ?? fallback} fallback={fallback.url} thumbnail={thumbnail} />;
}

function EpisodeList({ episodes, episode, images, onSelect }: Pick<EpisodeLibraryProps, 'episodes' | 'episode' | 'onSelect'> & { images: Images }) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const results = episodes.filter(item => `${episodeLabel(item)} ${item.summary}`.toLocaleLowerCase().includes(term));

  useEffect(() => {
    const rail = list.current;
    if (!rail) return;
    const active = rail.querySelector<HTMLElement>('[aria-current]');
    if (!active) { rail.scrollTo(0, 0); return; }
    // Reveal the active episode inside the list without scrolling the whole Studio page.
    const reveal = () => {
      const box = active.getBoundingClientRect();
      const pane = rail.getBoundingClientRect();
      rail.scrollBy({ left: Math.min(0, box.left - pane.left) + Math.max(0, box.right - pane.right),
        top: Math.min(0, box.top - pane.top) + Math.max(0, box.bottom - pane.bottom) });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [episode?.id, term]);

  return <nav className="studio-episode-navigator" aria-label="选集">
    <div className="studio-episode-nav-tools">
      <h2 className="studio-page-subheading">选集 <span>{term ? `${results.length} / ` : ''}{episodes.length}</span></h2>
      <div className="studio-episode-search">
        <Search size={15} aria-hidden="true" />
        <Input ref={search} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索剧集" aria-label="搜索剧集"
          onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }} />
        {query && <Button variant="ghost" size="icon" aria-label="清空搜索" onClick={() => { setQuery(''); search.current?.focus(); }}><X /></Button>}
      </div>
    </div>
    <ul className="studio-episode-nav-list" ref={list}>
      {results.map(item => {
        const status = projectEpisode(item).status;
        const label = episodeLabel(item);
        return <li key={item.id}>
          <Button variant="ghost" className="studio-episode-nav-item" title={label} aria-current={item.id === episode?.id || undefined}
            aria-label={`${label}，${status}`} onClick={() => onSelect(item.id)}>
            <span className="studio-episode-thumb">
              <EpisodeArt episode={item} images={images} thumbnail />
              <span>{String(item.number).padStart(2, '0')}</span>
            </span>
            <span className="studio-episode-caption"><strong>{item.title}</strong>
              <span>{status}<time title={new Date(item.updatedAt).toLocaleString('zh-CN')}>{formatUpdated(item.updatedAt)}</time></span>
            </span>
          </Button>
        </li>;
      })}
    </ul>
    {!results.length && <p className="studio-episode-nav-empty" role="status">没有匹配的剧集</p>}
  </nav>;
}

function EpisodeScenes({ episode, parsed, scenes, onOpenScript, onWriteScript }: Pick<EpisodeLibraryProps, 'parsed' | 'onOpenScript' | 'onWriteScript'> & {
  episode: StudioEpisode; scenes: ReturnType<typeof sceneMarkers>;
}) {
  const [expanded, setExpanded] = useState<number>();
  const [source, setSource] = useState(false);
  const active = scenes.find(scene => scene.line === expanded);
  const steps = active ? parsed.steps.filter(row => row.line >= active.line && row.line <= active.throughLine) : [];
  return <section className="studio-episode-script" aria-label="本集剧本">
    {parsed.errors.length > 0 && <Button variant="ghost" className="studio-episode-errors" onClick={() => onOpenScript(parsed.errors[0].line)}>
      <CodeXml />{parsed.errors.length} 处语法问题 · 查看剧本</Button>}
    {scenes.length > 0 ? <ol className="studio-episode-scenes">{scenes.map((scene, index) => {
      const open = active === scene;
      return <li key={scene.line}>
        <Button variant="ghost" className="studio-episode-scene-row" aria-expanded={open}
          onClick={() => { setExpanded(open ? undefined : scene.line); setSource(false); }}>
          <span className="studio-episode-index">{String(index + 1).padStart(2, '0')}</span>
          <strong>{scene.label}</strong><span>{scene.count} 步</span><span>L{scene.line}–{scene.throughLine}</span><ChevronDown />
        </Button>
        {open && <div className="studio-episode-breakdown">
          <ol className="studio-episode-step-list">{steps.map(({ line, step }) => <li key={line}>
            <span>L{line}</span><code>{step.op}</code>{'text' in step && <p>{String(step.text)}</p>}
          </li>)}</ol>
          <div className="studio-episode-source-actions">
            <Button variant="ghost" onClick={() => setSource(!source)} aria-expanded={source}><CodeXml />{source ? '收起 JSONL' : '查看 JSONL'}</Button>
            <Button variant="ghost" onClick={() => onOpenScript(scene.line)}>在剧本中定位<ArrowRight /></Button>
          </div>
          {source && <pre>{episode.script.split('\n').slice(scene.line - 1, scene.throughLine).join('\n')}</pre>}
        </div>}
      </li>;
    })}</ol> : !parsed.errors.length && <div className="studio-episode-empty">
      <Clapperboard /><strong>还没有场次</strong>
      <Button variant="ghost" onClick={onWriteScript}>编排第一场<ArrowRight /></Button>
    </div>}
    <footer className="studio-episode-script-file">
      <span title={episode.scriptFile}>{episode.scriptFile}</span>
      <Button variant="ghost" onClick={() => onOpenScript()}><CodeXml />打开剧本</Button>
    </footer>
  </section>;
}

function EpisodeDrafts({ manuscripts, episodes, episode, onChooseManuscript, onNotice, onOpenChat }: Pick<EpisodeLibraryProps,
  'manuscripts' | 'episodes' | 'onChooseManuscript' | 'onNotice' | 'onOpenChat'> & { episode: StudioEpisode }) {
  const [candidateId, setCandidateId] = useState('');
  const [choosing, setChoosing] = useState(false);
  const selected = manuscripts.find(item => item.id === episode.selectedManuscriptId);
  const belongs = (item: ManuscriptResource) => item.artifact.episodeId === episode.id;
  const local = manuscripts.filter(belongs);
  const others = manuscripts.filter(item => !belongs(item));
  const preview = manuscripts.find(item => item.id === candidateId) ?? selected ?? local[0];
  const origin = (item: ManuscriptResource) => episodes.find(row => row.id === item.artifact.episodeId)?.number;
  async function select(resourceId?: string) {
    setChoosing(true);
    try {
      await onChooseManuscript(episode.id, resourceId);
      if (resourceId) setCandidateId('');
      onNotice(resourceId ? '已设为本集定稿' : '已取消本集定稿');
    } catch (error) { onNotice(error instanceof Error ? error.message : '无法保存定稿', 'error'); }
    finally { setChoosing(false); }
  }
  return <section className="studio-episode-drafts" aria-label="故事原稿">
    {episode.selectedManuscriptId && !selected && <p role="alert">定稿无法读取，请重新选择。</p>}
    {manuscripts.length > 0 && <div className="studio-episode-draft-tools">
      <Select value={preview?.id ?? ''} onValueChange={setCandidateId} disabled={choosing}>
        <SelectTrigger aria-label="选择预览原稿"><FileText /><SelectValue placeholder="查看其他集原稿">{preview?.title}</SelectValue></SelectTrigger>
        <SelectContent className="studio-project-options" position="popper" align="start" sideOffset={4} collisionPadding={10}>
          {[...local, ...others].map(item => <SelectItem key={item.id} value={item.id} textValue={item.title}>
            <span className="studio-menu-copy"><span className="studio-menu-text">{item.title}</span>
              <small>{belongs(item) ? item.id === selected?.id ? '本集定稿' : '本集原稿' : `第 ${origin(item) ?? '–'} 集 · 只读`}</small>
            </span></SelectItem>)}
        </SelectContent>
      </Select>
      {preview && (!belongs(preview) ? <span>其他集原稿 · 只读</span> : preview.id === selected?.id
        ? <Button variant="ghost" disabled={choosing} onClick={() => void select()}>取消定稿</Button>
        : <Button variant="ghost" disabled={choosing} onClick={() => void select(preview.id)}><Check />设为本集定稿</Button>)}
    </div>}
    {preview && <ManuscriptSources draft={preview} episodes={episodes} resources={manuscripts} />}
    {preview ? <article className="studio-episode-prose" aria-label={preview.title}><MessageMarkdown manuscript text={preview.text} /></article>
      : <div className="studio-episode-empty"><FileText /><strong>本集还没有原稿</strong>
        <Button variant="ghost" onClick={onOpenChat}><MessageCircle />在群聊中创作</Button>
      </div>}
  </section>;
}

export default function EpisodeLibrary({
  project, episode, episodes, manuscripts, assets, parsed, projectPicker, loading, onSelect, onOpenChat, onWriteScript, onOpenScript,
  onOpenStage, onCreate, onUpdate, onChooseManuscript, onNotice, onPublish, onDelete,
}: EpisodeLibraryProps) {
  const [editor, setEditor] = useState<'new' | 'edit'>();
  const [deleting, setDeleting] = useState<StudioEpisode>();
  const scroll = useRef<HTMLDivElement>(null);
  const images = useMemo(() => new Map(publicationImages(project, assets).map(item => [item.ref, item])), [project, assets]);
  const script = episode?.script ?? '';
  const scenes = useMemo(() => sceneMarkers(script, parsed.steps), [script, parsed.steps]);
  const drafts = manuscripts.filter(item => item.artifact.episodeId === episode?.id);
  const nextNumber = Math.max(project.lastEpisodeNumber ?? 0, episodes.at(-1)?.number ?? 0) + 1;
  const canPreview = parsed.steps.length > 0 && !parsed.errors.length;
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [episode?.id]);

  async function saveInfo(title: string, summary: string) {
    if (editor === 'new') await onCreate(title, summary);
    else if (episode) await onUpdate(episode.id, title, summary);
  }

  return <>
    <StudioPageFrame diffuse className="studio-episode-page" title="剧集" label="剧集管理" scrollRef={scroll}
      tools={<div className="studio-page-project">{projectPicker}</div>}
      action={<Button className="studio-page-action" disabled={loading || !project.id} onClick={() => setEditor('new')}><Plus />新建剧集</Button>}>
      {loading ? <p className="studio-index-empty" role="status">正在读取剧集…</p> : !episode ? <div className="studio-episode-empty">
        <Clapperboard /><h2 className="studio-page-subheading">还没有剧集</h2>
        <Button variant="ghost" disabled={!project.id} onClick={() => setEditor('new')}><Plus />新建第一集</Button>
      </div> : <div className="studio-episode-layout" data-single={episodes.length === 1 || undefined}>
        <section className="studio-episode-hero" aria-label="本集概览">
          <div className="studio-episode-still" key={episode.id}><EpisodeArt episode={episode} images={images} /></div>
          <StudioLibraryMenu kind="剧集" title={episodeLabel(episode)} onEdit={() => setEditor('edit')} onDelete={() => setDeleting(episode)} />
          <div className="studio-episode-heading" aria-live="polite" aria-atomic="true">
            <div className="studio-episode-facts">
              {episode.title !== `第 ${episode.number} 集` && <span>第 {episode.number} 集</span>}
              <span>{productionStageFor(episode.stageId).name}</span>
              <span>{parsed.errors.length ? '剧本待修正' : scenes.length ? `${scenes.length} 场 · ${parsed.steps.length} 步` : projectEpisode(episode).status}</span>
              {episodes.length === 1 && <span title={new Date(episode.updatedAt).toLocaleString('zh-CN')}>{formatUpdated(episode.updatedAt)}</span>}
            </div>
            <h2 title={episode.title}>{episode.title}</h2>
            {episode.summary && <p title={episode.summary}>{episode.summary}</p>}
          </div>
          <div className="studio-episode-actions">
            <Button variant="ghost" className="studio-episode-continue" onClick={onOpenChat}>继续创作<ArrowRight /></Button>
            {canPreview && <Button variant="ghost" onClick={onOpenStage}><Play />舞台预览</Button>}
            {onPublish && <Button variant="ghost" onClick={() => onPublish(episode.id)}><Globe />发布</Button>}
          </div>
        </section>
        {episodes.length > 1 && <EpisodeList key={episodes.length} episodes={episodes} episode={episode} images={images} onSelect={onSelect} />}
        <Tabs className="studio-episode-preview" key={episode.id} defaultValue={script.trim() || !drafts.length ? 'scenes' : 'drafts'}>
          <div className="studio-episode-sectionbar">
            <TabsList aria-label="本集内容">
              <TabsTrigger value="scenes">场次<span>{scenes.length}</span></TabsTrigger>
              <TabsTrigger value="drafts">原稿<span>{drafts.length}</span></TabsTrigger>
            </TabsList>
            {(script.trim() || drafts.length > 0) && <Button variant="ghost" onClick={onWriteScript}><Pencil />{script.trim() ? '继续编排' : '编排剧本'}</Button>}
          </div>
          <TabsContent value="scenes"><EpisodeScenes episode={episode} parsed={parsed} scenes={scenes} onOpenScript={onOpenScript} onWriteScript={onWriteScript} /></TabsContent>
          <TabsContent value="drafts"><EpisodeDrafts episode={episode} episodes={episodes} manuscripts={manuscripts} onOpenChat={onOpenChat}
            onChooseManuscript={onChooseManuscript} onNotice={onNotice} /></TabsContent>
        </Tabs>
      </div>}
    </StudioPageFrame>
    {deleting && <WorkspaceDeleteDialog label={`${project.title} · ${episodeLabel(deleting)}`} episode
      onDelete={() => onDelete(deleting.id)} onClose={() => setDeleting(undefined)} />}
    {(editor === 'new' || editor === 'edit' && episode) && <DetailsDialog
      title={editor === 'new' ? '新建剧集' : '编辑剧集信息'}
      description={editor === 'new' ? '新一集会创建一个创作群聊。整个项目共用一个资源库。' : '剧集名称和简介会用于本集创作。'}
      nameLabel="剧集名称" initialName={editor === 'new' ? `第 ${nextNumber} 集` : episode?.title ?? ''}
      summaryLabel="本集简介" initialSummary={editor === 'new' ? '' : episode?.summary ?? ''}
      submitLabel={editor === 'new' ? '创建剧集' : '保存'}
      onSave={saveInfo} onClose={() => setEditor(undefined)} />}
  </>;
}
