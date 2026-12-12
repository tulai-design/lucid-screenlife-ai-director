import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BibleProposal } from '../director/seriesWorkspace';
import MessageMarkdown from './MessageMarkdown';

export default function ProjectBibleCard({ proposal, revision, busy, onDecision }: {
  proposal: BibleProposal;
  revision: number;
  busy: boolean;
  onDecision(approved: boolean): Promise<unknown>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const changed = proposal.baseRevision !== revision;

  async function decide(approved: boolean) {
    setPending(true);
    setError('');
    try { await onDecision(approved); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法处理设定提案'); }
    finally { setPending(false); }
  }

  if (proposal.status !== 'pending') return <p className="studio-review-state" role="status">
    {proposal.status === 'applied' ? '全剧设定已更新' : '已拒绝全剧设定提案'}
  </p>;

  return <section className="studio-chat-export" aria-label="全剧设定提案">
    <div className="studio-chat-export-heading"><BookOpen size={16} /><strong>全剧设定提案</strong></div>
    {proposal.text ? <MessageMarkdown text={proposal.text} /> : <p>清空当前已确认的全剧设定。</p>}
    {changed && <p className="studio-review-state">设定已有更新。请基于当前版本重新提议。</p>}
    <div className="studio-chat-export-actions">
      <Button size="sm" disabled={busy || pending || changed} onClick={() => void decide(true)}>确认设定</Button>
      <Button size="sm" variant="ghost" disabled={busy || pending} onClick={() => void decide(false)}>拒绝</Button>
    </div>
    {error && <p role="alert" className="studio-member-error">{error}</p>}
  </section>;
}
