import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export type DeleteTargetKind = 'project' | 'episode' | 'chat' | 'asset' | 'manuscript' | 'research' | 'note';

export function deletionImpact(episode: boolean) {
  return episode
    ? '本集剧本、群聊和待发消息将永久删除。项目资源库和已发布成片会保留。'
    : '浏览器中的全部剧集、群聊和项目资源将永久删除。已发布成片会保留。';
}

const KIND_IMPACT: Record<DeleteTargetKind, string> = {
  project: deletionImpact(false),
  episode: deletionImpact(true),
  chat: '此对话的消息记录、待发队列和成员配置将永久删除。若它是本集最后一个对话，将自动创建一个新的空白对话。',
  asset: '此素材将从当前项目的浏览器素材库中永久删除。若已有剧本通过 asset: 引用了它，回放或导出将找不到该文件。',
  manuscript: '此原稿将从项目资源库中永久删除。若某集已将其设为定稿，会同时取消该集的定稿关联。',
  research: '此参考资料将从项目资源库中永久删除，不会影响原始网页。',
  note: '此创作笔记将从项目资源库中永久删除。',
};

export default function WorkspaceDeleteDialog({ label, episode = false, kind, description, onDelete, onClose }: {
  label: string;
  episode?: boolean;
  kind?: DeleteTargetKind;
  description?: string;
  onDelete(): Promise<unknown>;
  onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const impact = description ?? KIND_IMPACT[kind ?? (episode ? 'episode' : 'project')];

  async function confirm() {
    setBusy(true);
    setError('');
    try { await onDelete(); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '删除失败'); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="studio-dialog studio-capability-dialog" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>删除「{label}」</DialogTitle>
        <DialogDescription>{impact}</DialogDescription>
      </DialogHeader>
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}><X size={14} /> 取消</Button>
        <Button variant="destructive" disabled={busy} onClick={() => void confirm()}><Trash2 size={14} /> {busy ? '正在删除…' : '确认删除'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
