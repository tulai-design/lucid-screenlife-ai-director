import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, Check, CircleDashed, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { creditText, maximumCharge, maxTurnUnits, rateText, type TulaiTier } from '../director/tulai';
import { studioIdentity } from './demoConfig';
import type { ContextUsage } from '../director/contextProtocol';
import { beginTulai } from './tulaiSession';
import StudioModal from './StudioModal';
import { currentReview, latestOrders, observeOrders, refreshOrders, type Decision } from './tulaiOrderStore';
import type { useDirectorModels } from './useDirectorModels';
import './TulaiOrders.css';

function tariff(tier: TulaiTier) {
  const rate = tier.rate;
  const parts = rate.mode === 'fixed' ? [rateText(rate)] : [rateText(rate), rate.minimum && creditText(rate.minimum) + ' 起扣',
    '单次最高 ' + creditText(rate.cap)];
  return <span className="studio-tulai-tariff">{parts.map(part => part && <span key={part}>{part}</span>)}</span>;
}

function Charge({ request }: { request: Decision }) {
  const { review, decide } = request;
  const first = maximumCharge(review.tiers[0].rate);
  const maximum = Math.min(maxTurnUnits, review.available);
  const summary = review.kind === 'summary';
  const [text, setText] = useState(() => String(Math.max(first, Math.min(maximum, first * (summary ? 1 : 3))) / 10));
  const units = /^\d{1,7}(?:\.\d)?$/.test(text.trim()) ? Math.round(Number(text) * 10) : 0;
  const warning = maximum < first ? '可用积分不足以发起一次调用。' : units < first ? '本轮上限至少需要 ' + creditText(first) :
    units > maximum ? '本轮上限不能超过 ' + creditText(maximum) : '';
  return <Dialog open onOpenChange={open => { if (!open) decide(0); }}>
    <StudioModal className="studio-tulai-dialog">
      <DialogHeader>
        <DialogTitle>{summary ? '整理对话' : '本轮创作'}</DialogTitle>
        <DialogDescription className="studio-tulai-subject">{request.subject}</DialogDescription>
      </DialogHeader>
      <div className="studio-tulai-body">
        <div className="studio-tulai-rates">
          {review.tiers.map(tier => <div key={tier.id}><strong>{tier.tier}</strong>{tariff(tier)}</div>)}
        </div>
        <div className="studio-tulai-balance"><span>{studioIdentity()!.nickname} · UID {studioIdentity()!.uid}</span>
          <span>可用 {creditText(review.available)}</span></div>
        {summary ? <p>本次最多使用 {creditText(first)}。</p> : <>
          <div className="studio-tulai-limit">
            <Label htmlFor="studio-tulai-limit">本轮积分上限</Label>
            <Input id="studio-tulai-limit" inputMode="decimal" value={text} maxLength={9} autoComplete="off"
              aria-invalid={!!warning} aria-describedby="studio-tulai-note" onChange={event => setText(event.target.value)} />
          </div>
          <p id="studio-tulai-note">导演和成员共用上限。工具回传可能触发多次调用，按每次实际交付结算。</p>
        </>}
        {warning && <p role="alert" className="studio-dialog-error">{warning}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={() => decide(0)}>取消</Button>
        <Button disabled={!!warning} onClick={() => decide(units)}>{summary ? '确认整理' : '确认创作'}{!warning && ' · 最多 ' + creditText(units)}</Button>
      </DialogFooter>
    </StudioModal>
  </Dialog>;
}

export function TulaiConfirmation() {
  const request = useSyncExternalStore(observeOrders, currentReview);
  return request ? <Charge key={request.review.id} request={request} /> : null;
}

const orderLink = (order: string) => studioIdentity()!.account + '/tasks?product=lucid&id=' + encodeURIComponent(order);

export function ReplyCredits({ usage }: { usage: ContextUsage[] }) {
  // A tool round may involve multiple paid model deliveries. Count each
  // original order once. The account center owns subsequent refunds.
  const settled = new Map(usage.flatMap(row => row.tulai ? [[row.tulai.order, row.tulai.units] as const] : []));
  if (!settled.size) return null;
  const total = creditText([...settled.values()].reduce((sum, units) => sum + units, 0));
  return <Dialog>
    <DialogTrigger asChild>
      <Button className="studio-reply-credits" size="xs" variant="ghost" title="查看交付时的用分"
        aria-label={'查看回复用分，' + total}>{total}</Button>
    </DialogTrigger>
    <StudioModal className="studio-tulai-dialog">
      <DialogHeader>
        <DialogTitle>回复用分</DialogTitle>
        <DialogDescription>{settled.size} 次交付 · 共 {total}</DialogDescription>
      </DialogHeader>
      <div className="studio-tulai-body studio-reply-orders">
        {[...settled].map(([id, units], index) => <Button variant="ghost" asChild key={id} className="studio-tulai-order">
          <a href={orderLink(id)} target="_blank" rel="noopener noreferrer" title={id}>
            <span>第 {index + 1} 次<small>#{id.slice(0, 8)}</small></span>
            <span>{creditText(units)} <ArrowUpRight size={14} /></span>
          </a>
        </Button>)}
      </div>
    </StudioModal>
  </Dialog>;
}

export function TulaiModels({ models }: { models: ReturnType<typeof useDirectorModels> }) {
  const identity = studioIdentity()!;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const recent = useSyncExternalStore(observeOrders, latestOrders);
  const [balance, setBalance] = useState<number>();
  const [unavailable, setUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);
  const lastOrder = recent[0]?.order;
  const lastStatus = recent[0]?.status;
  useEffect(() => {
    if (!identity.tasks) return;
    const controller = new AbortController();
    setUnavailable(false);
    void refreshOrders(controller.signal).then(value => {
      if (!controller.signal.aborted) setBalance(value);
    }).catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [identity, revision, lastOrder, lastStatus]);
  async function authorize() {
    setPending(true);
    setError('');
    try { await beginTulai(undefined, 'tasks'); }
    catch (e) {
      setError(e instanceof Error ? e.message : '暂时无法连接图来账号。');
      setPending(false);
    }
  }
  return <div className="studio-model-services studio-tulai-models">
    <section aria-label="图来 AI">
      <h2 className="studio-page-subheading">图来 AI
        {identity.tasks && <Button variant="ghost" size="icon-sm" aria-label="刷新档位" title="刷新档位与用分"
          disabled={!models.available && !models.connectionError} onClick={() => { models.refresh(); setRevision(n => n + 1); }}><RefreshCw size={14} /></Button>}
      </h2>
      {!identity.tasks ? <>
        <p className="studio-model-note">授权后可选创作档位，每轮开始前确认积分上限。</p>
        <Button variant="secondary" disabled={pending} onClick={() => void authorize()}>
          {pending ? '正在连接…' : '授权使用图来 AI'}<ArrowUpRight size={15} aria-hidden="true" />
        </Button>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      </> : <>
        {!models.available && <p className="studio-model-note" role={models.connectionError ? 'alert' : 'status'}>{models.connectionError || '正在读取档位…'}</p>}
        {models.available && !models.profiles.length && <p className="studio-model-note">暂无支持工具调用的对话档位。</p>}
        {models.profiles.map(({ tulai: tier }) => tier && <Button key={tier.id} variant="ghost" className="studio-tulai-tier"
          aria-label={'导演使用' + tier.tier} title={'为导演选择' + tier.tier} aria-pressed={models.roles.director?.profileId === tier.id}
          onClick={() => models.configureRole('director', { profileId: tier.id })}>
          <Sparkles size={18} aria-hidden="true" />
          <span><strong>{tier.tier}</strong><small>{tariff(tier)}</small>
            <small>{tier.chat.context && '上下文 ' + tier.chat.context.toLocaleString() + ' · '}最多输出 {tier.chat.maxOutput.toLocaleString()} Token</small></span>
          {models.roles.director?.profileId === tier.id && <Check aria-hidden="true" size={18} />}
        </Button>)}
      </>}
    </section>
    {identity.tasks && <section aria-label="近期用分">
      <h2 className="studio-page-subheading">近期用分
        <Button asChild size="sm" variant="ghost"><a href={identity.account + '/tasks?product=lucid'} rel="noopener noreferrer" target="_blank">全部订单 <ArrowUpRight /></a></Button>
      </h2>
      {unavailable ? <p className="studio-model-note" role="status">暂时无法核对用分。</p> :
        <p className="studio-model-note">{identity.nickname} · {balance === undefined ? '正在核对余额…' : '可用 ' + creditText(balance)}</p>}
      {recent.slice(0, 6).map(row => <Button variant="ghost" asChild key={row.order} className="studio-tulai-order">
        <a href={orderLink(row.order)} target="_blank" rel="noopener noreferrer" title={row.order}>
          <span>{row.tier}<small>#{row.order.slice(0, 8)}</small></span>
          {row.status === 'pending' ? <span><CircleDashed size={14} /> 待核对</span> :
            <span>{row.status === 'refunded' ? '已退款' : (row.status === 'closed' ? '已结束 · ' : '') + creditText(row.charged)}</span>}
        </a>
      </Button>)}
    </section>}
  </div>;
}
