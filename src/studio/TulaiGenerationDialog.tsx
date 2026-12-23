import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { creditText, type PortraitTier } from '../director/tulai';
import { editLimit, generationNames, mediaUnits, type Generation, type MediaTier } from '../director/tulaiMedia';
import type { VoiceLine } from '../director/speech';
import { workspaceKey } from './demoConfig';
import { useStudioWallet } from './TulaiOrders';
import { beginTulai } from './tulaiSession';
import { forgetGeneration, rememberGeneration, voiceReference, UnresolvedGeneration, type GenerationScope } from './tulaiGenerationJobs';
import { checkGeneration, generationQuote, generationTiers, message, referenceData, RejectedQuote,
  type GenerationQuote, type Submission } from './tulaiGenerationClient';
import type { ProjectAsset } from './projectStore';
import StudioModal from './StudioModal';
import './TulaiGeneration.css';

export type Creation = { kind: Generation; prompt?: string; proposalId?: string; sourceId?: string; line?: VoiceLine; voice?: string };
const words = {
  portrait: ['生成立绘', '画面描述', '一位戴蓝围巾的灯塔守望者，半身立绘，柔和侧光', '生成 1 张'],
  edit: ['参考图改图', '修改要求', '保留人物和构图，把背景换成雨后的海边', '生成 1 张'],
  speech: ['合成配音', '配音文本', '灯塔的光，又一次扫过海面。', '合成配音'],
  video: ['生成视频', '镜头描述', '镜头从窗边慢慢推近，海面映着清晨的光，远处一艘小船驶过', '生成视频'],
  music: ['生成音乐', '音乐描述', '海边的清晨，钢琴和弦乐，舒缓、留白，纯音乐', '生成音乐'],
  sound: ['生成音效', '声音描述', '木窗轻轻推开，几声海鸥从远处传来', '生成音效'],
};
function tierText(item: PortraitTier | MediaTier) {
  if (!('rate' in item)) return item.tier + ' · ' + creditText(item.units) + ' / 张';
  const suffix = item.rate.mode === 'meter' ? ' / 百字' : ' / 次';
  return item.tier + (item.kind === 'video' ? ' · ' + item.spec : '') + ' · ' + creditText(item.rate.units) + suffix;
}
function Source({ asset }: { asset: ProjectAsset }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(asset.file);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [asset]);
  return url ? <img className="studio-generation-source" src={url} alt={asset.name} /> : null;
}
function remember(key: string, text: string) {
  try { if (text) sessionStorage.setItem(key, text); else sessionStorage.removeItem(key); } catch { /* Optional draft. */ }
}

export function GenerationDialog({ target, creation, assets = [], close, onQueued }: {
  target: GenerationScope & { title: string }; creation: Creation; assets?: ProjectAsset[];
  close(): void; onQueued(submission: Submission): void;
}) {
  const { kind, line, voice } = creation;
  const [title, field, placeholder, verb] = words[kind];
  const key = workspaceKey('lucid:' + kind + '-draft:' + target.projectId);
  const account = useStudioWallet()!;
  const [text, setText] = useState(() => {
    if (line) return line.text;
    if (creation.prompt !== undefined) return creation.prompt;
    try { return sessionStorage.getItem(key) || ''; } catch { return ''; }
  });
  const [sourceId, selectSource] = useState(creation.sourceId ?? '');
  const sources = kind === 'edit' ? assets.filter(a => a.projectId === target.projectId &&
    /^image\/(png|jpeg|webp)$/.test(a.type) && a.file.size > 0 && a.file.size <= editLimit) : [];
  const source = sources.find(a => a.id === sourceId);
  const [tiers, setTiers] = useState<(PortraitTier | MediaTier)[]>();
  const [tierId, setTier] = useState('');
  const [quote, setQuote] = useState<GenerationQuote>();
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const lock = useRef<AbortController | undefined>(undefined);
  const reference = useRef<string | undefined>(undefined);
  const choice = tiers?.find(item => item.id === tierId);
  const prompt = text.trim();
  useEffect(() => () => { lock.current?.abort(); }, []);
  useEffect(() => {
    if (!account.tasks) return;
    const controller = new AbortController();
    void generationTiers(kind, controller.signal).then(list => {
      if (controller.signal.aborted) return;
      const items = voice ? list.filter(t => 'kind' in t && voiceReference(t.id, t.deliveryVersion) === voice) : list;
      setTiers(items);
      setTier(items.length === 1 ? items[0].id : '');
    }).catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [account.tasks, revision, kind, voice]);
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);
  function reset(reload = false) {
    setError('');
    setExpired(false);
    setQuote(undefined);
    reference.current = undefined;
    if (reload) { setTiers(undefined); refresh(n => n + 1); }
  }
  async function proceed() {
    if (lock.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    lock.current = controller;
    setBusy(true);
    setError('');
    try {
      if (!account.tasks) {
        const next = new URL(location.href);
        next.searchParams.set('story', target.projectId);
        if (!voice && !line) {
          next.searchParams.set('generate', kind);
          remember(key, text);
        }
        await beginTulai(next.pathname + next.search, 'tasks');
        return;
      }
      if (!choice || !prompt) return;
      if (!quote || expired) {
        reset();
        reference.current = source ? await referenceData(source.file) : undefined;
        signal.throwIfAborted();
        const q = await generationQuote(kind, choice, prompt, reference.current, signal);
        if (!signal.aborted) setQuote(q);
        return;
      }
      if (Date.parse(quote.expiresAt) <= Date.now()) { setExpired(true); return; }
      if (quote.available < quote.units) return;
      const job = await rememberGeneration(target, quote, prompt, line, creation.proposalId).catch((failure: unknown) => {
        if (failure instanceof UnresolvedGeneration) throw failure;
        throw Error('未能保存订单记录，尚未提交。请检查项目和浏览器存储空间。');
      });
      if (signal.aborted) { await forgetGeneration(job); return; }
      const status = await checkGeneration(job, 'confirm', signal, reference.current).catch(async failure => {
        if (!(failure instanceof RejectedQuote)) return undefined;
        await forgetGeneration(job);
        reset(true);
        throw failure;
      });
      if (signal.aborted) return;
      if (!line && !voice && creation.prompt === undefined) remember(key, '');
      onQueued({ job, status });
      close();
    } catch (failure) { if (!signal.aborted) setError(message(failure)); }
    finally { lock.current = undefined; if (!signal.aborted) setBusy(false); }
  }
  const low = !!quote && quote.available < quote.units;
  const action = !account.tasks ? '授权使用图来 AI' : expired ? '重新报价' : quote ? verb + ' · ' + creditText(quote.units) : '查看报价';
  const invalid = !choice || !prompt || prompt.length > 3000 || kind === 'edit' && !source || low && !expired;
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <StudioModal className="studio-portrait-dialog" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{quote ? '确认' + generationNames[kind] : title}</DialogTitle>
        <DialogDescription>{line ? line.speaker + ' · 第 ' + line.line + ' 行' : target.title}</DialogDescription>
      </DialogHeader>
      <div className="studio-modal-body">
        {source && <Source asset={source} />}
        {quote ? <>
          <p className="studio-portrait-prompt">{prompt}</p>
          <div className="studio-portrait-quote">
            <div><strong>{quote.tier}</strong><span>{quote.spec}</span></div>
            <div><span>{account.nickname} · UID {account.uid}</span><span>可用 {creditText(quote.available)}</span></div>
            <div><span>生成后可用</span><strong>{low ? '积分不足' : creditText(quote.available - quote.units)}</strong></div>
          </div>
          <p className="studio-portrait-hint" role="status">{expired ? '报价已过期' :
            new Date(quote.expiresAt).toLocaleTimeString('zh-CN', { hour12: false }) + ' 前有效'} · 交付后保留 {quote.retentionDays} 天</p>
        </> : <>
          {kind === 'edit' && (sources.length ? <>
            <Label htmlFor="generation-source">项目参考图</Label>
            <Select value={sourceId} onValueChange={selectSource} disabled={busy}>
              <SelectTrigger id="generation-source"><SelectValue placeholder="选择图片" /></SelectTrigger>
              <SelectContent className="studio-settings-options" position="popper">
                {sources.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </> : <p className="studio-portrait-hint">请先在资源库上传不超过 4 MB 的 PNG、JPEG 或 WebP 图片。</p>)}
          {line ? <p className="studio-portrait-prompt">{text}</p> : <>
            <Label htmlFor="portrait-description">{field}</Label>
            <Textarea id="portrait-description" value={text} maxLength={3000} disabled={busy} placeholder={placeholder}
              onChange={event => { setText(event.target.value); if (!voice && creation.prompt === undefined) remember(key, event.target.value); }} />
          </>}
          {prompt.length > 3000 && <p className="studio-dialog-error">请将内容缩短到 3,000 个字符以内。</p>}
          {account.tasks && (tiers?.length ? <>
            <Label htmlFor="portrait-tier">{generationNames[kind]}档位</Label>
            <Select value={tierId} onValueChange={setTier} disabled={busy || !!voice}>
              <SelectTrigger id="portrait-tier"><SelectValue placeholder="选择档位" /></SelectTrigger>
              <SelectContent className="studio-settings-options" position="popper">
                {tiers.map(t => <SelectItem key={t.id} value={t.id}>{tierText(t)}</SelectItem>)}
              </SelectContent>
            </Select>
            {choice && kind !== 'video' && <p className="studio-portrait-hint">{choice.spec}
              {'rate' in choice && choice.rate.mode === 'meter' && prompt && ' · 本次 ' + creditText(mediaUnits(choice.rate, prompt))}</p>}
          </> : <div className="studio-portrait-empty">
            <span>{tiers ? voice ? '声音档案已过期，请重新选音色' : '暂无可用的' + generationNames[kind] + '档位' : !error ? '正在读取档位…' : '未能读取档位'}</span>
            {(tiers || error) && <Button variant="ghost" size="sm" onClick={() => reset(true)}><RefreshCw />刷新</Button>}
          </div>)}
        </>}
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={quote ? () => reset() : close}>{quote ? '修改' : '取消'}</Button>
        {low && !expired ? <Button asChild>
          <a href={account.account + '/wallet?redeem=1'} target="_blank" rel="noopener noreferrer">兑换积分</a>
        </Button> :
          <Button disabled={busy || account.tasks && invalid} onClick={() => void proceed()}>
            {busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busy ? '处理中…' : action}
          </Button>}
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}
