import { useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import AIToolApproval from '@/components/kokonutui/ai-tool-approval';
import MediaPreviewDialog, { useObjectUrl } from './MediaPreviewDialog';
import type { ChatMessageQueue } from './messageQueue';
import type { ProjectAsset } from './projectStore';
import type { VisualAction, VisualApproval } from '../director/visualApproval';

export default function VisualApprovalCard({ approval, asset, busy, waiting, queue, submitted, onDecision }: {
  approval: VisualApproval; asset?: ProjectAsset; busy: boolean;
  waiting: boolean; queue?: ChatMessageQueue; submitted: boolean;
  onDecision(action: VisualAction, reason: string): Promise<void>;
}) {
  const src = useObjectUrl(asset?.file);
  const [preview, setPreview] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  async function decide(action: VisualAction) {
    setPending(true); setError('');
    try { await onDecision(action, reason); }
    catch (error) { setError(error instanceof Error ? error.message : '审批保存失败'); }
    finally { setPending(false); }
  }
  const queued = queue?.items.some(item => item.id === approval.continuationId);
  const progress = queued ? queue?.paused ? '已暂停，待发消息已保留' : '等待发送'
    : approval.continuationId && queue?.activeId === approval.continuationId ? '进行中' : submitted ? '已发送' : '未发送';
  const labels = { approved: '图片已确认', rejected: '已退回美术', superseded: '已由新版替换', pending: '关键图片待确认' };
  return <section className="studio-visual-approval" aria-label="关键图片审批" data-approval-id={approval.id}>
    <div className="studio-visual-approval-heading"><strong>{approval.purpose}</strong><span>v{approval.target.revision} · {labels[approval.status]}</span></div>
    {src && <Button ref={opener} variant="ghost" className="studio-visual-approval-image" aria-label="预览送审图片" onClick={() => setPreview(true)}><img src={src} alt={approval.purpose} /></Button>}
    {!asset && <p role="status">图片文件已删除，无法确认</p>}
    <p>{approval.composition}</p>
    {approval.beats.length > 0 && <small>{approval.beats.map(beat => `${beat.sceneId} / ${beat.beatId}`).join(' · ')}</small>}
    {approval.status === 'pending' ? <>
      <Textarea aria-label="图片修改意见" placeholder="需要重做时，填写希望修改的内容" maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} disabled={busy || pending} />
      <AIToolApproval className="studio-export-approval" allowAlways={false} labels={{ allow: '仅选定此图', deny: '退回美术' }}
        calls={[{ id: approval.id, tool: 'request_visual_approval', title: '确认关键图片', icon: <ImageIcon size={16} />,
          input: { 用途: approval.purpose }, state: 'approval-requested', disabled: busy || pending || !asset }]}
        onRespond={(_id, approved) => void decide(approved ? 'select' : 'reject')} />
    </> : approval.status !== 'superseded' && <>
      {approval.reason && <p>修改意见 · {approval.reason}</p>}
    </>}
    {waiting && approval.status === 'pending' && <p role="status">选定后继续原待发消息，更新粗剪也只发送一次。</p>}
    {approval.status !== 'superseded' && (approval.continuationId
      ? <p role="status">{approval.status === 'rejected' ? '重做' : '更新粗剪'} · {progress}</p>
      : <Button variant="outline" size="sm" disabled={busy || pending || !asset}
          onClick={() => void decide(approval.status === 'rejected' ? 'redo' : 'cut')}>
          {approval.status === 'rejected' ? '让美术重做' : '采用此图并更新粗剪'}
        </Button>)}
    {error && <p role="alert" className="studio-member-error">{error}</p>}
    {preview && asset && <MediaPreviewDialog items={[{ key: asset.id, kind: 'local', asset, name: asset.name, type: asset.type, isImage: true, isAudio: false }]}
      index={0} onChangeIndex={() => {}} onClose={() => setPreview(false)} restoreFocus={() => opener.current?.focus()} />}
  </section>;
}
