import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function deletionImpact(episode: boolean) {
  return episode
    ? '本集剧本、群聊和待发消息将永久删除。项目资源库和已发布成片会保留。'
    : '浏览器中的全部剧集、群聊和项目资源将永久删除。已发布成片会保留。';
}

export default function WorkspaceDeleteDialog({ label, episode = false, onDelete, onClose }: {
  label: string; episode?: boolean; onDelete(): Promise<unknown>; onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
        <DialogDescription>{deletionImpact(episode)}</DialogDescription>
      </DialogHeader>
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>{busy ? '正在删除…' : '确认删除'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
