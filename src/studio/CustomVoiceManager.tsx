import { useEffect, useState } from 'react';
import { AudioLines, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { manageCustomVoice } from './agentClient';

type Voice = { id: string; reference?: string; status?: string; description?: string; expires_at?: number };
function voices(value: unknown): Voice[] {
  const raw = value as { data?: unknown; voices?: unknown; items?: unknown };
  const data = raw?.data ?? raw;
  const list = Array.isArray(data) ? data : (data as { voices?: unknown; items?: unknown })?.voices ?? (data as { items?: unknown })?.items;
  if (!Array.isArray(list)) throw new Error('声音列表结构无法识别，请检查供应商响应');
  return list.map(item => {
    if (!item || typeof item.id !== 'string') throw new Error('声音记录缺少 ID');
    return { id: item.id, reference: typeof item.reference === 'string' ? item.reference : undefined,
      status: typeof item.status === 'string' ? item.status : undefined, description: typeof item.description === 'string' ? item.description : undefined,
      expires_at: typeof item.expires_at === 'number' ? item.expires_at : undefined };
  });
}
export default function CustomVoiceManager({ onClose }: { onClose(): void }) {
  const [items, setItems] = useState<Voice[]>([]);
  const [page, setPage] = useState(1), [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Voice>();
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError(''); setItems([]);
    void manageCustomVoice({ action: 'list', page, page_size: 20 }, abort.signal).then(result => {
      if (!abort.signal.aborted) setItems(voices(result));
    }).catch(error => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : '无法读取声音列表'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [page, version]);
  async function remove() {
    if (!selected) return;
    setBusy(true); setError('');
    try { await manageCustomVoice({ action: 'delete', id: selected.id }); setSelected(undefined); setNotice('声音已删除'); setVersion(value => value + 1); }
    catch (error) { setError(error instanceof Error ? error.message : '删除失败'); }
    finally { setBusy(false); }
  }
  const status: Record<string, string> = { processing: '处理中', active: '可用', expired: '已过期', failed: '失败' };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="studio-dialog studio-voice-manager">
      <DialogHeader><DialogTitle>自定义声音</DialogTitle><DialogDescription>当前 APIMart 账户的声音。可让音效成员用项目中的 2–30 秒 WAV/MP3 样本注册。</DialogDescription></DialogHeader>
      {selected ? <>
        <p>删除「{selected.description || selected.id}」？后续生成将无法再使用此声音引用。</p>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setSelected(undefined)}>返回列表</Button><Button variant="destructive" disabled={busy} onClick={() => void remove()}><Trash2 size={14} />确认删除</Button></DialogFooter>
      </> : <>
        <Button variant="ghost" size="sm" disabled={loading} onClick={() => { setNotice(''); setVersion(value => value + 1); }}><RefreshCw size={14} />刷新状态</Button>
        {loading ? <p role="status">正在读取声音…</p> : items.length ? <ul className="studio-voice-list">{items.map(item => <li key={item.id}>
          <AudioLines size={17} /><div><strong>{item.description || item.id}</strong><small>{status[item.status ?? ''] ?? '状态未知'}{item.expires_at ? ' · ' + new Date(item.expires_at * 1000).toLocaleString() + ' 到期' : ''}</small><small>{item.reference || item.id}</small></div>
          <Button variant="ghost" size="icon-sm" disabled={item.status !== 'active' || !item.reference} aria-label="复制声音引用" onClick={() => { void navigator.clipboard.writeText(item.reference!).then(() => setNotice('已复制声音引用'), () => setError('复制失败')); }}><Copy size={14} /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={'删除声音 ' + item.id} onClick={() => setSelected(item)}><Trash2 size={14} /></Button>
        </li>)}</ul> : !error && <p>暂无自定义声音</p>}
        <DialogFooter><Button variant="outline" size="sm" disabled={loading || page === 1} onClick={() => setPage(value => value - 1)}>上一页</Button><span>第 {page} 页</span><Button variant="outline" size="sm" disabled={loading || items.length < 20} onClick={() => setPage(value => value + 1)}>下一页</Button></DialogFooter>
      </>}
      {error && <p role="alert" className="studio-dialog-error">{error}</p>}
      {notice && <small role="status">{notice}</small>}
    </DialogContent>
  </Dialog>;
}
