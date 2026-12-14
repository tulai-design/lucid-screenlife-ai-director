import StudioModal from './StudioModal';
import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronRight, Clapperboard, CodeXml, FileText, Globe, List, MessageCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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
import type { ManuscriptResource, StudioEpisode, StudioProject } from './projectStore';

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
  projectPicker: ReactNode;
  loading: boolean;
  onSelect(id: string): void;
  onOpenChat(): void;
  onWriteScript(): void;
  onOpenScript(): void;
  onPublish?(id: string): void;
  onDelete(id: string): Promise<unknown>;
  onCreate(title: string, summary: string): Promise<unknown>;
  onUpdate(id: string, title: string, summary: string): Promise<unknown>;
  onChooseManuscript(id: string, resourceId?: string): Promise<unknown>;
  onNotice(message: string, status?: 'done' | 'error'): void;
}

export default function EpisodeLibrary({
  project, episode, episodes, manuscripts, projectPicker, loading, onSelect, onOpenChat, onWriteScript, onOpenScript,
  onCreate, onUpdate, onChooseManuscript, onNotice, onPublish, onDelete,
}: EpisodeLibraryProps) {
  const [editor, setEditor] = useState<'new' | 'edit'>();
  const [deleting, setDeleting] = useState<StudioEpisode>();
  const [candidateId, setCandidateId] = useState('');
  const [query, setQuery] = useState('');
  const [previewTab, setPreviewTab] = useState<'manuscript' | 'scene'>('manuscript');
  const [sceneLine, setSceneLine] = useState<number>();
  const scenePreview = useRef<HTMLElement>(null);
  const sceneScroll = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(false);
  const selected = manuscripts.find(item => item.id === episode?.selectedManuscriptId);
  const candidate = manuscripts.find(item => item.id === candidateId);
  const nextNumber = Math.max(project.lastEpisodeNumber ?? 0, episodes.at(-1)?.number ?? 0) + 1;

  async function saveInfo(title: string, summary: string) {
    if (editor === 'new') {
      await onCreate(title, summary);
      setCandidateId('');
    } else if (episode) await onUpdate(episode.id, title, summary);
  }

  async function select(id: string, resourceId?: string) {
    setChoosing(true);
    try {
      await onChooseManuscript(id, resourceId);
      setCandidateId('');
      onNotice(resourceId ? '已设为本集定稿' : '已取消本集定稿');
    } catch (error) { onNotice(error instanceof Error ? error.message : '无法保存定稿', 'error'); }
    finally { setChoosing(false); }
  }

  const script = episode?.script ?? '';
  const { steps: scriptSteps, errors: scriptErrors } = useMemo(() => productionStageFor(project.stageId).parseDirectorScript(script), [script, project.stageId]);
  const scenes = useMemo(() => sceneMarkers(script, scriptSteps), [script, scriptSteps]);
  const preview = candidate ?? selected;
  const visibleEpisodes = episodes.filter(item => `${item.number} ${item.title}`.toLowerCase().includes(query.trim().toLowerCase()));
  const currentScene = scenes.find(scene => scene.line === sceneLine);
  const currentSteps = currentScene ? scriptSteps.filter(step => step.line >= currentScene.line && step.line <= currentScene.throughLine) : [];
  const sceneSource = currentScene ? script.split('\n').slice(currentScene.line - 1, currentScene.throughLine).join('\n') : '';
  const draftState = episode?.selectedManuscriptId && !selected ? '定稿无法读取' : selected ? '已选定稿' : '未选定稿';

  useEffect(() => {
    setCandidateId('');
    setSceneLine(undefined);
    setPreviewTab('manuscript');
  }, [episode?.id]);

  useEffect(() => { if (sceneScroll.current) sceneScroll.current.scrollTop = 0; }, [episode?.id]);

  function inspectScene(line: number) {
    setSceneLine(line);
    setPreviewTab('scene');
    if (matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() => {
        scenePreview.current?.focus({ preventScroll: true });
        scenePreview.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      });
    }
  }

  return <section className="studio-index studio-episode-page" aria-label="剧集管理">
    <header className="studio-index-heading">
      <div><Clapperboard size={22} /><h1>剧集</h1></div>
      <Button size="sm" disabled={loading || !project.id} onClick={() => setEditor('new')}><Plus size={15} /> 新建剧集</Button>
    </header>
    <div className="studio-episode-window">
      <nav className="studio-episode-navigator" aria-label="项目与剧集">
        <div className="studio-episode-project">{projectPicker}</div>
        <div className="studio-episode-nav-tools">
          <label className="studio-episode-search"><Search size={14} aria-hidden="true" />
            <input type="search" aria-label="搜索剧集" placeholder="搜索剧集" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <h2>剧集 <span>{episodes.length}</span></h2>
        </div>
        <ul className="studio-episode-nav-list">{visibleEpisodes.map(item => {
          const hasScript = Boolean(item.script.trim());
          return <li key={item.id}>
            <Button variant="ghost" className="studio-episode-nav-item" title={episodeLabel(item)}
              aria-current={item.id === episode?.id ? 'true' : undefined}
              aria-label={`${episodeLabel(item)}，${hasScript ? '已有剧本' : '待编排'}`}
              onClick={() => onSelect(item.id)}>
              <span className="studio-episode-index">{String(item.number).padStart(2, '0')}</span>
              <span>{item.title}</span>
              {hasScript && <CodeXml size={13} aria-hidden="true" />}
            </Button>
          </li>;
        })}</ul>
        {!visibleEpisodes.length && <p className="studio-episode-nav-empty">{loading ? '正在读取…' : query ? '没有匹配的剧集' : '暂无剧集'}</p>}
      </nav>

      <div className="studio-episode-main">
        <header className="studio-episode-bar">
          <div className="studio-episode-location"><Clapperboard size={15} /><span>{episode ? `第 ${episode.number} 集` : '剧集'}</span></div>
          {episode && <div className="studio-episode-bar-actions">
            <Button size="sm" variant="ghost" disabled={loading} onClick={onOpenChat}><MessageCircle size={14} /> 群聊</Button>
            {onPublish && <Button size="sm" variant="outline" disabled={loading} onClick={() => onPublish(episode.id)}><Globe size={14} /> 发布</Button>}
          </div>}
        </header>
        {loading ? <div className="studio-episode-empty" role="status">正在读取剧集…</div> : !episode ? <div className="studio-episode-empty">
          <Clapperboard size={25} strokeWidth={1.4} /><h2>还没有剧集</h2>
          <Button size="sm" variant="outline" disabled={!project.id} onClick={() => setEditor('new')}><Plus size={14} /> 新建第一集</Button>
        </div> : <>
          <div className="studio-episode-body">
            <section className="studio-episode-canvas" aria-label="本集剧本" ref={sceneScroll}>
              <header className="studio-episode-heading">
                <div><h2>{episode.title}</h2>{episode.summary && <p>{episode.summary}</p>}</div>
                <div className="studio-episode-edit-actions">
                  <Button variant="ghost" size="icon-sm" title="编辑剧集信息" aria-label="编辑剧集信息" onClick={() => setEditor('edit')}><Pencil size={14} /></Button>
                  <Button variant="ghost" size="icon-sm" className="studio-danger-ghost" title="删除剧集" aria-label="删除剧集" onClick={() => setDeleting(episode)}><Trash2 size={14} /></Button>
                </div>
              </header>
              <section className="studio-episode-script" aria-labelledby="studio-episode-scenes-heading">
                <div className="studio-episode-sectionbar">
                  <h3 id="studio-episode-scenes-heading"><List size={15} /> 场次 <span>{scenes.length}</span></h3>
                  <Button size="sm" variant="ghost" disabled={choosing} onClick={onWriteScript}><Pencil size={14} /> {script.trim() ? '继续编排' : '编排剧本'}</Button>
                </div>
                {scriptErrors.length > 0 && <Button variant="ghost" size="sm" className="studio-episode-errors" onClick={onOpenScript}><CodeXml size={14} /> {scriptErrors.length} 处语法问题 · 查看剧本</Button>}
                {scenes.length ? <div className="studio-episode-scenes">
                  <div className="studio-episode-scene-columns" aria-hidden="true"><span>名称</span><span>步骤</span><span>行号</span></div>
                  <ol>{scenes.map((scene, index) => <li key={scene.line}>
                    <Button variant="ghost" className="studio-episode-scene-row" aria-pressed={previewTab === 'scene' && currentScene?.line === scene.line}
                      onClick={() => inspectScene(scene.line)}>
                      <span className="studio-episode-scene-name"><span className="studio-episode-index">{String(index + 1).padStart(2, '0')}</span><Clapperboard size={14} /><span title={scene.label}>{scene.label}</span></span>
                      <span>{scene.count}</span><span>{scene.line}–{scene.throughLine}</span>
                    </Button>
                  </li>)}</ol>
                </div> : !script.trim() && <div className="studio-episode-empty studio-episode-empty-scene">
                  <Clapperboard size={25} strokeWidth={1.4} /><h4>还没有场次</h4>
                  <Button size="sm" variant="outline" disabled={choosing} onClick={onWriteScript}><ArrowRight size={14} /> 编排第一场</Button>
                </div>}
              </section>
              <div className="studio-episode-script-file">
                <CodeXml size={16} /><span title={episode.scriptFile}>{episode.scriptFile}</span>
                <Button size="sm" variant="ghost" onClick={onOpenScript}><CodeXml size={14} /> 查看 JSONL</Button>
              </div>
            </section>

            <aside className="studio-episode-preview" aria-label="剧集内容预览" tabIndex={-1} ref={scenePreview}>
              <Tabs value={previewTab} onValueChange={value => setPreviewTab(value as 'manuscript' | 'scene')}>
                <TabsList aria-label="预览内容">
                  <TabsTrigger value="manuscript"><FileText size={14} /> 故事定稿</TabsTrigger>
                  <TabsTrigger value="scene"><Clapperboard size={14} /> 场次详情</TabsTrigger>
                </TabsList>
                <TabsContent value="manuscript" className="studio-episode-preview-content">
                  {manuscripts.length > 0 && <Select value={preview?.id ?? ''} onValueChange={setCandidateId}>
                    <SelectTrigger aria-label="选择预览原稿"><SelectValue placeholder="选择项目原稿" /></SelectTrigger>
                    <SelectContent className="studio-model-options">{manuscripts.map(item => <SelectItem key={item.id} value={item.id}>
                      {item.title}{item.id === selected?.id ? ' · 定稿' : ''}
                    </SelectItem>)}</SelectContent>
                  </Select>}
                  {preview ? <article className="studio-episode-document" aria-label={preview.title}>
                    <div className="studio-episode-prose"><MessageMarkdown text={preview.text} /></div>
                    <footer>{preview.id === selected?.id
                      ? <Button size="sm" variant="ghost" disabled={choosing} onClick={() => void select(episode.id)}>取消定稿</Button>
                      : <Button size="sm" variant="outline" disabled={choosing} onClick={() => void select(episode.id, preview.id)}>设为本集定稿</Button>}
                    </footer>
                  </article> : <div className="studio-episode-empty">
                    <FileText size={25} strokeWidth={1.4} /><h4>{draftState}</h4>
                    {!manuscripts.length && <Button size="sm" variant="outline" onClick={onOpenChat}><MessageCircle size={14} /> 在群聊中创作</Button>}
                  </div>}
                </TabsContent>
                <TabsContent value="scene" className="studio-episode-preview-content">
                  {currentScene ? <article className="studio-episode-document">
                    <header><span className="studio-episode-document-status">{currentScene.count} 步 · L{currentScene.line}–L{currentScene.throughLine}</span>
                      <h3>{currentScene.label}</h3></header>
                    <ol className="studio-episode-step-list">{currentSteps.map(({ line, step }) => <li key={line}>
                      <span>L{line}</span><code>{step.op}</code>{'text' in step && <p>{String(step.text)}</p>}
                    </li>)}</ol>
                    <details className="studio-episode-scene-source"><summary>JSONL</summary><pre>{sceneSource}</pre></details>
                    <footer><Button size="sm" variant="outline" onClick={onOpenScript}><CodeXml size={14} /> 打开剧本</Button></footer>
                  </article> : <div className="studio-episode-empty"><Clapperboard size={25} strokeWidth={1.4} /><h4>选择一个场次</h4></div>}
                </TabsContent>
              </Tabs>
            </aside>
          </div>
          <footer className="studio-episode-pathbar">
            <span><Clapperboard size={13} /><span>{episodeLabel(episode)}</span><ChevronRight size={11} /><CodeXml size={13} /><span>{episode.scriptFile}</span></span>
            <span>{scenes.length} 场 · {scriptSteps.length} 步</span>
          </footer>
        </>}
      </div>
    </div>
    {deleting && <WorkspaceDeleteDialog label={`${project.title} · ${episodeLabel(deleting)}`} episode
      onDelete={() => onDelete(deleting.id)} onClose={() => setDeleting(undefined)} />}
    {(editor === 'new' || editor === 'edit' && episode) && <DetailsDialog
      title={editor === 'new' ? '新建剧集' : '编辑剧集信息'}
      description={editor === 'new' ? '新一集会创建一个创作群聊。整个项目共用一个资源库。' : '剧集名称和简介会用于本集创作。'}
      nameLabel="剧集名称" initialName={editor === 'new' ? `第 ${nextNumber} 集` : episode?.title ?? ''}
      summaryLabel="本集简介" initialSummary={editor === 'new' ? '' : episode?.summary ?? ''}
      submitLabel={editor === 'new' ? '创建剧集' : '保存'}
      onSave={saveInfo} onClose={() => setEditor(undefined)} />}
  </section>;
}
