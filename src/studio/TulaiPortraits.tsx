import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, CircleDashed, Image as ImageIcon, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { creditText, TULAI_PORTRAITS, type PortraitCommand, type PortraitQuote, type PortraitStatus, type PortraitTier } from '../director/tulai';
import { directorFetch, studioIdentity, workspaceKey } from './demoConfig';
import { refreshWallet } from './tulaiOrderStore';
import { useStudioWallet } from './TulaiOrders';
import { beginTulai } from './tulaiSession';
import { forgetPortrait, portraitJobs, readPortrait, rememberPortrait, storePortrait,
  type PortraitJob, type PortraitScope } from './tulaiPortraitJobs';
import type { ProjectAsset } from './projectStore';
import StudioModal from './StudioModal';
import './TulaiPortraits.css';

type Target = PortraitScope & { title: string };
const busyText = '暂时无法联系图来，请稍后再试。';
class RejectedQuote extends Error {}
const message = (error: unknown) => error instanceof Error ? error.message : busyText;
const draftKey = (projectId: string) => workspaceKey('lucid:portrait-draft:' + projectId);
function draft(projectId: string) {
  try { return sessionStorage.getItem(draftKey(projectId)) || ''; } catch { return ''; }
}
function rememberText(projectId: string, text: string) {
  try {
    if (text) sessionStorage.setItem(draftKey(projectId), text);
    else sessionStorage.removeItem(draftKey(projectId));
  } catch { /* Session storage is optional. */ }
}

async function request(command?: PortraitCommand, signal?: AbortSignal) {
  const response = await directorFetch(TULAI_PORTRAITS, {
    ...(command && { method: 'POST', body: JSON.stringify(command), headers: { 'Content-Type': 'application/json' } }),
    cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
  }).catch(() => { throw Error(busyText); });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    if (response.status === 409 && detail?.rejected === true) throw new RejectedQuote(detail.message);
    throw Error(detail?.message || busyText);
  }
  return response;
}
async function check(job: PortraitJob, command: PortraitCommand, signal?: AbortSignal) {
  const row: PortraitStatus = await (await request(command, signal)).json();
  if (row.id !== job.order || row.serviceId !== job.serviceId) throw Error('原单与当前立绘不匹配。');
  if (command.action === 'confirm' || command.action === 'cancel' ||
      command.action === 'details' && !['queued', 'running', 'submitting', 'receiving'].includes(row.status)) {
    void refreshWallet().catch(() => {});
  }
  return row;
}

export function PortraitDialog({ target, close, onQueued }: {
  target: Target; close(): void; onQueued(job: PortraitJob, status?: PortraitStatus): void;
}) {
  const account = useStudioWallet()!;
  const [text, setText] = useState(() => draft(target.projectId));
  const [tiers, setTiers] = useState<PortraitTier[]>();
  const [tierId, setTier] = useState('');
  const [quote, setQuote] = useState<PortraitQuote>();
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const lock = useRef(false);
  const choice = tiers?.find(item => item.id === tierId);

  useEffect(() => {
    if (!account.tasks) return;
    const controller = new AbortController();
    void request(undefined, controller.signal).then(async response => {
      const items: PortraitTier[] = await response.json();
      if (controller.signal.aborted) return;
      setTiers(items);
      setTier(items.length === 1 ? items[0].id : '');
    }).catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [account.tasks, revision]);
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);
  function reset() {
    setError('');
    setExpired(false);
    setQuote(undefined);
  }
  async function proceed() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const prompt = text.trim();
    try {
      if (!account.tasks) {
        const next = new URL(location.href);
        next.searchParams.set('story', target.projectId);
        next.searchParams.set('portrait', 'new');
        await beginTulai(next.pathname + next.search, 'tasks');
        return;
      }
      if (!choice || !prompt) return;
      if (!quote || expired) {
        reset();
        const requestKey = crypto.randomUUID();
        const q: PortraitQuote = await (await request({ action: 'quote', requestKey, serviceId: choice.id, prompt })).json();
        if (q.serviceId !== choice.id || q.requestKey !== requestKey) throw Error('请重新选择档位。');
        setQuote(q);
        return;
      }
      if (Date.parse(quote.expiresAt) <= Date.now()) { setExpired(true); return; }
      if (quote.available < quote.units) return;
      let job: PortraitJob;
      try { job = await rememberPortrait(target, quote, prompt); }
      catch { throw Error('未能保存订单记录，尚未提交。请检查项目和浏览器存储空间。'); }
      // Only a definitive refusal permits a new quote. For all ambiguous
      // outcomes, including a timeout, look up the original order instead.
      const row = await check(job, { action: 'confirm', id: job.order, requestKey: job.requestKey,
        serviceId: job.serviceId, prompt }).catch(async failure => {
        if (!(failure instanceof RejectedQuote)) return undefined;
        await forgetPortrait(job);
        reset();
        setTiers(undefined);
        refresh(n => n + 1);
        throw failure;
      });
      rememberText(target.projectId, '');
      onQueued(job, row);
      close();
    } catch (failure) { setError(message(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  const low = !!quote && quote.available < quote.units;
  const action = !account.tasks ? '授权使用图来 AI' : expired ? '重新报价' : quote ? '生成 1 张 · ' + creditText(quote.units) : '查看报价';
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <StudioModal className="studio-portrait-dialog" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{quote ? '确认立绘' : '生成立绘'}</DialogTitle>
        <DialogDescription>{target.title}</DialogDescription>
      </DialogHeader>
      <div className="studio-modal-body">
        {quote ? <>
          <p className="studio-portrait-prompt">{text.trim()}</p>
          <div className="studio-portrait-quote">
            <div><strong>{quote.tier}</strong><span>{quote.spec}</span></div>
            <div><span>{account.nickname} · UID {account.uid}</span><span>可用 {creditText(quote.available)}</span></div>
            <div><span>生成后可用</span><strong>{low ? '积分不足' : creditText(quote.available - quote.units)}</strong></div>
          </div>
          <p className="studio-portrait-hint" role="status">{expired ? '报价已过期' :
            new Date(quote.expiresAt).toLocaleTimeString('zh-CN', { hour12: false }) + ' 前有效'} · 交付后保留 {quote.retentionDays} 天</p>
        </> : <>
          <Label htmlFor="portrait-description">画面描述</Label>
          <Textarea id="portrait-description" value={text} maxLength={3000} disabled={busy}
            placeholder="一位戴蓝围巾的灯塔守望者，半身立绘，柔和侧光"
            onChange={event => { setText(event.target.value); rememberText(target.projectId, event.target.value); }} />
          {account.tasks && (tiers?.length ? <>
            <Label htmlFor="portrait-tier">立绘档位</Label>
            <Select value={tierId} onValueChange={setTier} disabled={busy}>
              <SelectTrigger id="portrait-tier"><SelectValue placeholder="选择档位" /></SelectTrigger>
              <SelectContent className="studio-settings-options" position="popper">
                {tiers.map(t => <SelectItem key={t.id} value={t.id}>{t.tier} · {creditText(t.units)} / 张</SelectItem>)}
              </SelectContent>
            </Select>
            {choice && <p className="studio-portrait-hint">{choice.spec}</p>}
          </> : <div className="studio-portrait-empty">
            <span>{tiers ? '暂无可用的立绘档位' : !error ? '正在读取档位…' : '未能读取档位'}</span>
            {(tiers || error) && <Button variant="ghost" size="sm" onClick={() => { reset(); setTiers(undefined); refresh(n => n+1); }}><RefreshCw />刷新</Button>}
          </div>)}
        </>}
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={quote ? reset : close}>{quote ? '修改' : '取消'}</Button>
        <Button disabled={busy || account.tasks && (!choice || !text.trim() || low && !expired)} onClick={() => void proceed()}>
          {busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busy ? '处理中…' : action}
        </Button>
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}

const labels = { queued: '排队中', submitting: '正在提交', running: '生成中', receiving: '正在取回',
  delivered: '已交付', failed: '生成失败', cancelled: '已取消', stopped: '已停止' };

type JobProps = { job: PortraitJob; initial?: PortraitStatus; onSaved(asset: ProjectAsset): void; onRemove(id: string): void };

function PortraitRow({ job, initial, onSaved, onRemove }: JobProps) {
  const identity = studioIdentity()!;
  const [row, setRow] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(!!job.fileHash);
  const [preview, setPreview] = useState<{ file: Blob; url: string }>();
  const [revision, refresh] = useState(0);
  const end = row && ['cancelled', 'stopped', 'failed', 'delivered'].includes(row.status);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (!identity.tasks || end || busy || local) return;
    const poll = new AbortController();
    let timer: number;
    let interval = 3000;
    async function update() {
      if (document.visibilityState === 'visible') {
        try {
          const next = await check(job, { action: 'details', id: job.order }, poll.signal);
          if (poll.signal.aborted) return;
          setRow(next);
          setError('');
          if (['cancelled', 'stopped', 'failed', 'delivered'].includes(next.status)) return;
        } catch (failure) { if (!poll.signal.aborted) setError(message(failure)); return; }
      }
      if (!poll.signal.aborted) timer = window.setTimeout(update, interval);
      interval = Math.min(30_000, interval * 2);
    }
    void update();
    return () => { poll.abort(); window.clearTimeout(timer); };
  }, [identity.tasks, job, end, revision, busy, local]);
  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  async function act(action: 'cancel' | 'file' | 'save' | 'hide') {
    if (controller.current) return;
    const current = new AbortController();
    controller.current = current;
    const signal = current.signal;
    setBusy(true);
    setError('');
    try {
      if (action === 'cancel') {
        setRow(await check(job, { action: 'cancel', id: job.order }, signal));
      } else if (action === 'file') {
        const file = await (await request({ action: 'file', id: job.order }, signal)).blob();
        signal.throwIfAborted();
        if (file.type !== 'image/webp' || !file.size || file.size > 8 * 1024 * 1024) throw Error('无法读取立绘。');
        setPreview({ file, url: URL.createObjectURL(file) });
      } else {
        if (action === 'save') {
          const asset = preview ? await storePortrait(job, preview.file, signal) : await readPortrait(job);
          signal.throwIfAborted();
          setLocal(true);
          setPreview(undefined);
          onSaved(asset);
          const saved = await check(job, { action: 'save', id: job.order }, signal);
          if (!saved.saved) throw Error('本机已保存，云端标记待同步。');
        }
        await forgetPortrait(job);
        onRemove(job.id);
      }
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof DOMException && failure.name === 'QuotaExceededError'
        ? '本机空间不足。释放空间后可再次保存，无需重新生成。' : message(failure));
    } finally {
      controller.current = undefined;
      if (!signal.aborted) setBusy(false);
    }
  }
  const cost = row && (row.held ? '暂占 ' + creditText(row.held) :
    row.released ? '释放 ' + creditText(row.released) : creditText(row.charged));
  return <div className="studio-portrait-job">
    {local || row?.status === 'delivered' ? <Check size={17} aria-hidden="true" /> :
      end ? <X size={17} aria-hidden="true" /> : <CircleDashed size={17} aria-hidden="true" />}
    <div>
      <strong>{job.tier} · {job.prompt}</strong>
      <Button variant="link" size="xs" asChild>
        <a href={identity.account + '/tasks?product=lucid&id=' + encodeURIComponent(job.order)} target="_blank" rel="noopener noreferrer">
          {local ? '已存入本机' : row ? labels[row.status] + ' · ' + cost : '核对原单'} · #{job.order.slice(0, 8)}<ArrowUpRight size={12} />
        </a>
      </Button>
      {error && !preview && <p role="alert" className="studio-dialog-error">{error}</p>}
    </div>
    <div className="studio-portrait-actions">
      {!identity.tasks ? <Button size="sm" variant="outline" onClick={() => void beginTulai(undefined, 'tasks').catch(f => setError(message(f)))}>重新授权</Button> :
        local ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('save')}>同步状态</Button> :
        row?.available && row.status === 'delivered' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act('file')}>
          <ImageIcon />查看立绘</Button> :
        row?.canCancel ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act('cancel')}>取消生成</Button> : null}
      {error && !end && !local && <Button size="icon-sm" variant="ghost" aria-label="重新核对订单" onClick={() => refresh(n => n + 1)}><RefreshCw /></Button>}
      {(end || error || local) && <Button size="icon-sm" variant="ghost" aria-label="移除本地记录" title="仅移除本地记录，订单保留在账号中心"
        disabled={busy} onClick={() => void act('hide')}><X /></Button>}
    </div>
    {preview && <Dialog open onOpenChange={open => { if (!open && !busy) setPreview(undefined); }}>
      <StudioModal className="studio-portrait-dialog" showCloseButton={!busy}>
        <DialogHeader><DialogTitle>取回立绘</DialogTitle>
          <DialogDescription>{job.tier} · {cost}</DialogDescription></DialogHeader>
        <div className="studio-modal-body">
          <img className="studio-portrait-preview" src={preview.url} alt={job.prompt} />
          {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => setPreview(undefined)}>稍后</Button>
          <Button disabled={busy} onClick={() => void act('save')}>{busy ? '保存中…' : '存入项目'}</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
  </div>;
}

export function PortraitJobs({ projectId, submitted, onSaved }: {
  projectId: string; submitted?: { job: PortraitJob; status?: PortraitStatus }; onSaved(asset: ProjectAsset): void;
}) {
  const [jobs, setJobs] = useState<PortraitJob[]>([]);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => void portraitJobs(projectId).then(list => {
      if (active) { setJobs(list); setFailure(false); }
    }).catch(() => { if (active) setFailure(true); });
    load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [projectId, submitted]);
  if (failure) return <p className="studio-dialog-error" role="alert">无法读取本机立绘记录，请在图来账号中心查看原单。</p>;
  return jobs.length ? <section className="studio-portrait-jobs" aria-label="立绘订单">
    {jobs.map(job => <PortraitRow key={job.id} job={job} initial={submitted?.job.id === job.id ? submitted.status : undefined}
      onSaved={onSaved} onRemove={id => setJobs(rows => rows.filter(row => row.id !== id))} />)}
  </section> : null;
}
