import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import AIToolApproval from '@/components/kokonutui/ai-tool-approval';
import type { WorkspaceDeletion } from '../director/workspaceTools';
import { deletionImpact } from './WorkspaceDeleteDialog';

export default function WorkspaceDeletionCard({ proposal, exists, busy, onDecision }: {
  proposal: WorkspaceDeletion;
  exists: boolean;
  busy: boolean;
  onDecision(approved: boolean): Promise<unknown>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function decide(approved: boolean) {
    setPending(true);
    setError('');
    try { await onDecision(approved); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法处理删除提案'); }
    finally { setPending(false); }
  }

  if (proposal.status === 'declined' || !exists) return <p className="studio-review-state" role="status">
    {proposal.status === 'declined' ? '已拒绝删除' : '删除对象已不存在'} · {proposal.label}
  </p>;

  return <div className="studio-chat-export">
    <AIToolApproval className="studio-export-approval" allowAlways={false} labels={{ allow: '确认删除', hold: '按住确认删除', deny: '保留', destructiveHint: '每次删除都需要确认' }}
      calls={[{ id: proposal.id, tool: 'delete_workspace_item', title: proposal.episodeId ? '删除剧集' : '删除项目',
        input: { 对象: proposal.label }, reason: deletionImpact(Boolean(proposal.episodeId)),
        icon: <Trash2 size={16} />, destructive: true, state: 'approval-requested', disabled: busy || pending }]}
      onRespond={(_id, approved) => void decide(approved)} />
    {error && <p role="alert" className="studio-member-error">{error}</p>}
  </div>;
}
