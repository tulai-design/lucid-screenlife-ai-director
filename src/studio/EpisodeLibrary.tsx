import WorkspaceDeleteDialog from './WorkspaceDeleteDialog';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, Clapperboard, CodeXml, FileText, Globe, MessageCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT } from '../director/agentProtocol';
import MessageMarkdown from './MessageMarkdown';
import type { ManuscriptResource, StudioEpisode, StudioProject } from './projectStore';

export function episodeLabel({ number, title }: StudioEpisode) {
  const sequence = `第 ${number} 集`;
  return title === sequence ? sequence : `${sequence} · ${title}`;
}

export function DetailsDialog({ title, description, nameLabel, initialName, initialSummary, summaryLabel, submitLabel, onSave, onClose }: {
  title: string;
  description: string;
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
    <DialogContent className="studio-dialog studio-capability-dialog">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => void save(event)}>
        <Label htmlFor="studio-details-name">{nameLabel}</Label>
        <Input id="studio-details-name" value={name} onChange={event => setName(event.target.value)} maxLength={EPISODE_TITLE_LIMIT} disabled={saving} autoFocus required />
        <Label htmlFor="studio-details-summary">{summaryLabel}</Label>
        <Textarea id="studio-details-summary" value={summary} onChange={event => setSummary(event.target.value)} rows={4} maxLength={EPISODE_SUMMARY_LIMIT} disabled={saving} />
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" type="button" disabled={saving} onClick={onClose}><X size={14} /> 取消</Button>
          <Button type="submit" disabled={saving || !name.trim()}><Check size={14} /> {saving ? '正在保存…' : submitLabel}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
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
  onPublish(id: string): void;
  onDelete(id: string): Promise<unknown>;
  onCreate(title: string, summary: string): Promise<unknown>;
  onUpdate(id: string, title: string, summary: string): Promise<unknown>;
  onChooseManuscript(id: string, resourceId?: string): Promise<unknown>;
  onNotice(message: string): void;
}

export default function EpisodeLibrary({
  project, episode, episodes, manuscripts, projectPicker, loading, onSelect, onOpenChat, onWriteScript, onOpenScript,
  onCreate, onUpdate, onChooseManuscript, onNotice, onPublish, onDelete,
}: EpisodeLibraryProps) {
  const [editor, setEditor] = useState<'new' | 'edit'>();
  const [deleting, setDeleting] = useState<StudioEpisode>();
  const [candidateId, setCandidateId] = useState('');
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
    } catch (error) { onNotice(error instanceof Error ? error.message : '无法保存定稿'); }
    finally { setChoosing(false); }
  }

  return <section className="studio-index studio-episode-page" aria-label="剧集管理">
    <header className="studio-index-heading">
      <div><Clapperboard size={22} /><h1>剧集</h1>{projectPicker}</div>
      <Button disabled={loading || !project.id} onClick={() => setEditor('new')}><Plus size={17} /> 新建剧集</Button>
    </header>
    {loading ? <p className="studio-index-empty">正在读取剧集…</p> : !episode ? <div className="studio-empty-card">
      <span className="studio-empty-icon"><Clapperboard size={20} /></span>
      <div><strong>本项目暂无剧集</strong><p>新建第一集后即可开启创作群聊并编排 JSONL 剧本。</p></div>
      <Button size="sm" disabled={!project.id} onClick={() => setEditor('new')}><Plus size={15} /> 新建剧集</Button>
    </div> : <div className="studio-collection-layout">
      <nav className="studio-index-section studio-collection-list" aria-label="剧集列表">
        <h2>剧集目录 <small>{episodes.length}</small></h2>
        <ul>{episodes.map(item => {
          const hasScript = Boolean(item.script.trim());
          return <li key={item.id} className="studio-collection-row">
            <Button variant="ghost" className="studio-collection-item" title={episodeLabel(item)} aria-current={item.id === episode.id ? 'true' : undefined} onClick={() => {
              setCandidateId('');
              onSelect(item.id);
            }}>
              <span className="studio-episode-number">{String(item.number).padStart(2, '0')}</span>
              <span className="studio-collection-title">{item.title}</span>
              {hasScript && <span className="studio-item-dot" title="已有 JSONL 剧本" aria-hidden="true" />}
            </Button>
            <Button variant="ghost" size="icon-xs" className="studio-collection-delete studio-danger-ghost"
              title={`删除 ${episodeLabel(item)}`} aria-label={`删除 ${episodeLabel(item)}`}
              onClick={() => setDeleting(item)}><Trash2 size={13} /></Button>
          </li>;
        })}</ul>
      </nav>
      <div className="studio-collection-detail">
        <section className="studio-index-section studio-episode-main">
          <header className="studio-detail-heading">
            <div>
              <div className="studio-episode-badges">
                <span className="studio-episode-kicker-pill">第 {episode.number} 集</span>
                <span className="studio-profile-state" data-connected={Boolean(episode.script.trim())}>{episode.script.trim() ? '已有 JSONL' : '待编排 JSONL'}</span>
                {selected && <span className="studio-profile-state" data-connected="true">已选定稿</span>}
              </div>
              <h2>{episode.title}</h2>
            </div>
            <div className="studio-detail-actions"><Button variant="ghost" size="icon-sm" title="编辑剧集信息" aria-label="编辑剧集信息" onClick={() => setEditor('edit')}><Pencil size={15} /></Button>
              <Button variant="ghost" size="icon-sm" className="studio-danger-ghost" title="删除剧集" aria-label="删除剧集" onClick={() => setDeleting(episode)}><Trash2 size={15} /></Button>
            </div>
          </header>
          <p className={episode.summary ? 'studio-episode-summary' : 'studio-episode-summary is-empty'}>
            {episode.summary || '暂无本集简介，可点击右上角补充剧情梗概与出场人物。'}
          </p>
          <div className="studio-episode-actions-bar">
            <Button size="sm" onClick={onOpenChat}><MessageCircle size={15} /> 打开本集群聊</Button>
            <Button size="sm" variant="outline" onClick={onOpenScript}><CodeXml size={15} /> 查看 JSONL</Button>
            <Button size="sm" variant="outline" onClick={() => onPublish(episode.id)}><Globe size={15} /> 发布本集</Button>
          </div>
        </section>

        <section className="studio-index-section studio-episode-manuscript">
          <div className="studio-section-head-row">
            <h2><FileText size={15} /> 本集故事定稿</h2>
            <Button size="sm" variant={selected ? 'default' : 'outline'} disabled={choosing} onClick={onWriteScript}>
              <CodeXml size={15} /> {selected ? '编排本集 JSONL' : '直接编排 JSONL'} <ArrowRight size={14} />
            </Button>
          </div>
          {selected ? <div className="studio-episode-selection">
            <div className="studio-resource-icon"><FileText size={17} /></div>
            <div><strong title={selected.title}>{selected.title}</strong>
              <p>{!episode.script.trim() ? '等待编排 JSONL' : episode.scriptManuscriptId === selected.id ? '现有 JSONL 已基于这份定稿' : '现有 JSONL 可以依据这份定稿更新'}</p></div>
            <Button size="xs" variant="ghost" disabled={choosing} onClick={() => void select(episode.id)}><X size={13} /> 取消定稿</Button>
          </div> : <p className="studio-index-empty">{manuscripts.length ? '可以从下方项目原稿中选择一份作为定稿，也可以直接编排本集 JSONL。' : '可以在群聊请编剧写原稿，或直接编排本集 JSONL。'}</p>}
          {manuscripts.length > 0 && <div className="studio-manuscript-choices">
            <h3>项目原稿 · {manuscripts.length}</h3>
            <ul>{manuscripts.map(item => <li key={item.id}>
              <Button size="sm" variant="ghost" className="studio-collection-item" title={item.title} aria-expanded={candidate?.id === item.id} onClick={() => setCandidateId(candidate?.id === item.id ? '' : item.id)}>
                <FileText size={15} /><span className="studio-collection-title">{item.title}</span>
                {selected?.id === item.id && <span className="studio-tile-active"><Check size={12} /> 定稿</span>}
              </Button>
            </li>)}</ul>
            {candidate && <div className="studio-manuscript-preview">
              <div className="studio-resource-text"><MessageMarkdown text={candidate.text} /></div>
              {candidate.id !== selected?.id && <Button size="sm" disabled={choosing} onClick={() => void select(episode.id, candidate.id)}><Check size={15} /> 设为本集定稿</Button>}
            </div>}
          </div>}
        </section>
      </div>
    </div>}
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
