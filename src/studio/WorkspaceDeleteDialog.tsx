import StudioModal from './StudioModal';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export type DeleteTargetKind = 'project' | 'episode' | 'chat' | 'asset' | 'manuscript' | 'research' | 'note';

export function deletionImpact(episode: boolean) {
  return episode
    ? '本集剧本、群聊和待发消息将永久删除。项目资源库和已发布成片会保留。'
    : '浏览器中的全部剧集、群聊和项目资源将永久删除。已发布成片会保留。';
}

const KIND_NAME: Record<DeleteTargetKind, string> = {
  project: '项目', episode: '剧集', chat: '对话', asset: '素材', manuscript: '原稿', research: '参考资料', note: '创作笔记',
};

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
  const target = kind ?? (episode ? 'episode' : 'project');
  const impact = description ?? KIND_IMPACT[target];

  async function confirm() {
    setBusy(true);
    setError('');
    try { await onDelete(); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '删除失败'); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <StudioModal className="studio-delete-dialog" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>删除{KIND_NAME[target]}？</DialogTitle>
      </DialogHeader>
      <DialogDescription className="studio-modal-body">
        <strong>{label}</strong>
        {impact}
      </DialogDescription>
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="destructive" disabled={busy} onClick={() => void confirm()}><Trash2 size={14} /> {busy ? '正在删除…' : '确认删除'}</Button>
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}
