import { ManuscriptSources } from './ManuscriptSources';
import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { ArrowRight, BookOpen, ChevronRight, Columns2, Ellipsis, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DiffHunk } from '@/components/kokonutui/ai-diff-review';
import { sameArtifact, type ArtifactRef } from '../director/artifactProtocol';
import type { DraftAction, ManuscriptResource, ProjectMessage, ProjectResource, StudioEpisode } from './projectStore';
import { draftReviewStatus } from './manuscriptReview';
import MessageMarkdown from './MessageMarkdown';

function manuscriptDiff(before: string, after: string): DiffHunk[] {
  const old = before.split('\n'), current = after.split('\n');
  const hunks: DiffHunk[] = [];
  let first = 0;
  while (first < old.length && old[first] === current[first]) first++;
  if (old.length === current.length) {
    for (let i = first; i < old.length; i++) if (old[i] !== current[i]) {
      hunks.push({ start: i + 1, lines: [{ type: 'remove', text: old[i] }, { type: 'add', text: current[i] }] });
    }
  } else {
    let end = 0;
    while (end < Math.min(old.length, current.length) - first && old.at(-1 - end) === current.at(-1 - end)) end++;
    hunks.push({ start: first + 1, lines: [
      ...old.slice(first, old.length - end).map(text => ({ type: 'remove' as const, text })),
      ...current.slice(first, current.length - end).map(text => ({ type: 'add' as const, text })),
    ] });
  }
  return hunks;
}

function DraftChanges({ before, after }: { before: string; after: string }) {
  const hunks = manuscriptDiff(before, after);
  return <div className="studio-draft-reader creation-changes" aria-label="原稿修改对照">
    {!hunks.length && <p>两个版本正文相同</p>}
    {hunks.map(hunk => <div key={hunk.start}>
      <small>第 {hunk.start} 行</small>
      {hunk.lines.map((line, index) => line.type === 'remove'
        ? <del key={index}><span>原文</span>{line.text || '（空行）'}</del>
        : <ins key={index}><span>改为</span>{line.text || '（空行）'}</ins>)}
    </div>)}
  </div>;
}

export default function ManuscriptReviewCard({ card, episode, episodes, resources, versions, busy, onDecide, onModify }: {
  card: NonNullable<ProjectMessage['manuscriptProposal']>;
  episode: StudioEpisode;
  episodes: StudioEpisode[];
  resources: ProjectResource[];
  versions: ArtifactRef[];
  busy: boolean;
  onDecide(action: DraftAction): void;
  onModify(version: number): void;
}) {
  const [view, setView] = useState<'read' | 'compare' | 'closed'>(card.expanded ? 'read' : 'closed');
  const toggle = (part: 'read' | 'compare') => setView(view === part ? 'closed' : part);
  const draft = resources.find((resource): resource is ManuscriptResource => resource.kind === 'manuscript' && sameArtifact(resource.artifact, card.artifact));
  const parent = draft?.parent && resources.find((resource): resource is ManuscriptResource => resource.kind === 'manuscript' && sameArtifact(resource.artifact, draft.parent!));
  const version = versions.findIndex(ref => sameArtifact(ref, card.artifact)) + 1;
  const parentVersion = parent && versions.findIndex(ref => sameArtifact(ref, parent.artifact)) + 1;
  const compareLabel = parentVersion ? `对比底稿 V${parentVersion}` : '对比底稿';
  const status = card.status;
  const { label, canReview } = draftReviewStatus(card, episode);
  const showDocumentTitle = view === 'read' && draft && /^#[ \t]+([^\r\n]+)/.exec(draft.text.trimStart())?.[1].trim() === draft.title.trim();
  const excerpt = draft?.text.split(/\r?\n/).map(line => line.trim().replace(/^(?:#{1,6}\s+|>\s*)/, '').replace(/\*\*(.+?)\*\*/g, '$1'))
    .filter(line => line && line !== draft.title).slice(0, 4).join('\n');
  return <section className="studio-finalization-card creation-paper" aria-label="定稿建议">
    <div className="creation-paper-line"><BookOpen size={16} />第 {episode.number} 集　·　原稿 V{version}
      <span data-review={canReview}>{label}</span></div>
    {!showDocumentTitle && <h3>{draft?.title ?? '原稿已变更或移除'}</h3>}
    {draft && <>
      <ManuscriptSources draft={draft} episodes={episodes} resources={resources} />
      {view === 'closed' && <p className="creation-excerpt">{excerpt || card.reason}</p>}
      {view === 'read' && <div className="studio-draft-reader studio-resource-text"><MessageMarkdown manuscript text={draft.text} /></div>}
      {view === 'compare' && parent && <DraftChanges before={parent.text} after={draft.text} />}
      <div className="studio-draft-links" role="group" aria-label={`原稿 V${version} 操作`}>
        <Button variant="ghost" size="sm" aria-expanded={view === 'read'} onClick={() => toggle('read')}>
          {view === 'read' ? '收起全文' : '阅读全文'}<ChevronRight /></Button>
        {parent && <Button variant="ghost" size="sm" aria-expanded={view === 'compare'} title={compareLabel} onClick={() => toggle('compare')}>
          <Columns2 />{view === 'compare' ? '收起对比' : parentVersion ? `对比 V${parentVersion}` : '对比底稿'}</Button>}
      </div>
    </>}
    <div className={canReview ? 'creation-actions studio-proposal-actions' : 'creation-actions'}>
      {canReview && <Button disabled={busy || !draft} aria-label="确认定稿并继续制作" onClick={() => onDecide('cut')}>定稿并继续<ArrowRight /></Button>}
      {draft && <Button variant="secondary" disabled={busy} aria-label="提修改意见" onClick={() => onModify(version)}><PenLine /><span>提修改意见</span></Button>}
      {canReview && <Menu.Root>
        <Menu.Trigger disabled={busy} className="creation-more" aria-label="更多原稿操作"><Ellipsis size={18} /></Menu.Trigger>
        <Menu.Portal><Menu.Positioner align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="studio-project-menu">
            <Menu.Item disabled={!draft} onClick={() => onDecide('plan')}>采用并先出拍摄方案</Menu.Item>
            {status === 'pending' && <Menu.Item disabled={!draft} onClick={() => onDecide('saved')}>仅保存这版</Menu.Item>}
            <Menu.Item onClick={() => onDecide('rejected')}>暂不采用</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner></Menu.Portal>
      </Menu.Root>}
    </div>
  </section>;
}
