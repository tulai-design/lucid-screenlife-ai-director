import { useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { ArrowUpRight, Check, ChevronUp, CircleGauge, LogOut, PauseCircle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { StudioTierIcon } from './StudioTierIcon';
import { Popover } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { creditText, rateText, tokenPriceRows, type StudioIdentity, type TulaiTier, type TurnReceipt } from '../director/tulai';
import { studioIdentity } from './demoConfig';
import { beginTulai } from './tulaiSession';
import { currentWallet, latestOrders, observeOrders, refreshOrders, refreshWallet } from './tulaiOrderStore';
import type { useDirectorModels } from './useDirectorModels';
import './TulaiOrders.css';

const outside = { target: '_blank', rel: 'noopener noreferrer' };
const stamp = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export function useStudioWallet() {
  return useSyncExternalStore(observeOrders, currentWallet);
}

function RecentOrder({ row }: { row: TurnReceipt }) {
  const when = Date.parse(row.createdAt ?? '');
  const value = row.status === 'pending' ? '处理中' : row.status === 'refunded' ? '已退款' :
    row.status === 'closed' && !row.charged ? '未扣分' : creditText(row.charged);
  return <a className="studio-tulai-order" {...outside} title={'订单 ' + row.order}
    href={studioIdentity()!.account + '/tasks?product=lucid&id=' + encodeURIComponent(row.order)}>
    <span>{row.tier}</span>
    {Number.isFinite(when) && <time dateTime={row.createdAt}>{stamp.format(when)}</time>}
    <span>{value}</span>
  </a>;
}

function AccountUsage({ settings, onSettings, onSignOut, signingOut }: AccountProps) {
  const identity = studioIdentity()!;
  const { available, sharedUnits, exclusiveUnits, held } = useStudioWallet()!;
  const recent = useSyncExternalStore(observeOrders, latestOrders);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState<'pending' | 'ready' | 'error'>('pending');
  useEffect(() => {
    const controller = new AbortController();
    setStatus('pending');
    void refreshOrders(controller.signal).then(() => {
      if (!controller.signal.aborted) setStatus('ready');
    }, () => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [revision]);
  return <>
    <div className="studio-wallet-head">
      <h2>可用积分</h2>
      <a {...outside} href={identity.account + '/wallet'}>全部明细 <ArrowUpRight size={14} /></a>
    </div>
    <div className="studio-wallet-total">
      <strong>{(available / 10).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}</strong>
      <Button asChild size="sm" variant="secondary">
        <a {...outside} href={identity.account + '/wallet?redeem=1'}>兑换积分</a>
      </Button>
    </div>
    <div className="studio-wallet-share" aria-hidden="true">
      {exclusiveUnits > 0 && <i style={{ flex: exclusiveUnits }} />}
      {sharedUnits > 0 && <i className="shared" style={{ flex: sharedUnits }} />}
    </div>
    <div className="studio-wallet-split">
      <span>入戏专属 <b>{(exclusiveUnits / 10).toLocaleString('zh-CN')}</b></span>
      <span>通用 <b>{(sharedUnits / 10).toLocaleString('zh-CN')}</b></span>
    </div>
    {!!held && <div className="studio-wallet-pending" role="status"><span>处理中</span><b>{creditText(held)}</b></div>}
    {identity.tasks && <section aria-label="最近对话用分">
      <div className="studio-wallet-head">
        <h3>最近对话</h3>
        <a {...outside} href={identity.account + '/tasks?product=lucid'}>全部订单 <ArrowUpRight size={14} /></a>
      </div>
      {recent.slice(0, 3).map(row => <RecentOrder key={row.order} row={row} />)}
      {!recent.length && status !== 'error' && <p role="status">{status === 'pending' ? '正在读取…' : '暂无使用记录'}</p>}
    </section>}
    {status === 'error' && <p role="status">暂时无法更新 <Button size="xs" variant="ghost" onClick={() => setRevision(n => n + 1)}>重试</Button></p>}
    <div className="studio-wallet-actions">
      <a className="studio-wallet-settings" href={settings} onClick={onSettings}><SlidersHorizontal size={15} />角色与模型</a>
      <a className="studio-wallet-settings" {...outside} href={identity.account + '/profile'}>个人资料 <ArrowUpRight size={14} /></a>
      {onSignOut && <Button variant="ghost" size="icon-sm" className="studio-sign-out" title="退出登录" aria-label="退出登录"
        disabled={signingOut} onClick={onSignOut}><LogOut size={15} aria-hidden="true" /></Button>}
    </div>
  </>;
}

type AccountProps = {
  settings: string;
  onSettings(event: MouseEvent<HTMLAnchorElement>): void;
  onSignOut?: () => void;
  signingOut: boolean;
};

export function AccountAvatar({ user }: { user: Readonly<StudioIdentity> }) {
  const { nickname, account, avatar, picture, pictureKey } = user;
  const source = avatar === 'custom' ? picture
    : avatar === 'bloom' ? account + '/bloom.svg'
    : avatar && ['cat', 'lamb', 'fox', 'rabbit', 'penguin', 'bear'].includes(avatar)
      ? account + '/portraits/' + avatar + '.webp' : undefined;
  const key = pictureKey ?? avatar;
  const [failed, setFailed] = useState<string>();
  return <span className="studio-account-avatar" data-avatar={avatar} aria-hidden="true">
    {source && key !== failed
      ? <img key={key} src={source} alt="" referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(key)} />
      : Array.from(nickname.trim())[0]?.toUpperCase()}
  </span>;
}

export function TulaiAccount(props: AccountProps) {
  const [open, setOpen] = useState(false);
  const user = useStudioWallet()!;
  const { nickname, uid, available, held } = user;
  const amount = !available && held ? '积分结算中' : creditText(available);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild>
      <Button variant="ghost" className="studio-linked-user" title={nickname + ' · UID ' + uid + ' · ' + amount}
        aria-label={'积分使用情况，' + nickname + '，' + (!available && held ? amount : '可用 ' + amount)}>
        <AccountAvatar user={user} />
        <span className="studio-account-copy"><strong>{nickname}</strong><small>{amount}</small></span>
        <ChevronUp size={15} aria-hidden="true" />
      </Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="studio-wallet" aria-label="积分使用情况" align="start" side="top" sideOffset={8} collisionPadding={12}>
        <AccountUsage {...props} onSettings={event => { setOpen(false); props.onSettings(event); }} />
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export function CreditNotice({ low, onResume }: { low: boolean; onResume?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const wallet = useStudioWallet();
  const settling = low && Boolean(wallet?.held);
  // A session refresh omits holds if there are still spendable credits.
  // Only a tier whose minimum exceeds that remainder needs a second read.
  const verifyRemainder = low && !!wallet?.available && wallet.held === undefined;
  useEffect(() => {
    if (!verifyRemainder) return;
    const controller = new AbortController();
    void refreshOrders(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [verifyRemainder]);
  useEffect(() => {
    if (!settling) return;
    let stopped = false;
    let timer: number;
    let wait = 1800;
    const update = async () => {
      if (!document.hidden) await refreshWallet().catch(() => {});
      wait = Math.min(15_000, Math.round(wait * 1.5));
      if (!stopped) timer = window.setTimeout(update, wait);
    };
    timer = window.setTimeout(update, wait);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [settling]);
  async function check() {
    setBusy(true);
    setFailed(false);
    try { await refreshWallet(); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  }
  const Icon = low ? CircleGauge : PauseCircle;
  return <div className="studio-credit-notice">
    <Icon size={18} aria-hidden="true" />
    <span role="status">{failed ? '暂时无法刷新积分' : settling ? '正在等待积分结算' :
      low ? wallet?.available ? '可用积分不足' : onResume ? '积分已用完，进度已保留' : '积分已用完' : '创作已暂停'}</span>
    {low ? <>
      <Button variant="ghost" size="icon-sm" aria-label="刷新积分" title="刷新积分" disabled={busy} onClick={check}><RefreshCw size={14} /></Button>
      {!settling && <Button asChild size="sm" variant="secondary"><a {...outside} href={studioIdentity()!.account + '/wallet?redeem=1'}>兑换积分</a></Button>}
    </> : onResume && <Button size="sm" variant="secondary" onClick={onResume}>继续任务</Button>}
  </div>;
}

function tariff(tier: TulaiTier) {
  const rate = tier.rate;
  const parts = [
    rate.mode !== 'tokens' && rateText(rate),
    rate.mode !== 'fixed' && rate.minimum && creditText(rate.minimum) + ' 起扣',
    rate.mode !== 'fixed' && '单次最高 ' + creditText(rate.cap),
  ];
  return <span className="studio-tulai-tariff">
    {rate.mode === 'tokens' && tokenPriceRows(rate).map(({ label, prices }) =>
      <span className="studio-token-band" key={label}>
        {label && <span>{label}</span>}
        {prices.map(price => <span key={price}>{price}</span>)}
      </span>)}
    {parts.map(part => part && <span key={part}>{part}</span>)}
  </span>;
}

export function TulaiModels({ models }: { models: ReturnType<typeof useDirectorModels> }) {
  const identity = studioIdentity()!;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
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
        {identity.tasks && <Button variant="ghost" size="icon-sm" aria-label="刷新档位" title="刷新档位"
          disabled={!models.available && !models.connectionError} onClick={() => models.refresh()}><RefreshCw size={14} /></Button>}
      </h2>
      {!identity.tasks ? <>
        <p className="studio-model-note">授权后可选创作档位。发送对话按所选档位自动扣分，生成立绘前另行确认。</p>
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
          <StudioTierIcon tier={tier.tier} size={21} />
          <span><strong>{tier.tier}{tier.rate.mode === 'tokens' && <span className="studio-token-unit">积分 / 千 Token</span>}</strong>
            <small>{tariff(tier)}</small>
            <small>{tier.chat.context && '上下文 ' + tier.chat.context.toLocaleString() + ' · '}最多输出 {tier.chat.maxOutput.toLocaleString()} Token</small></span>
          {models.roles.director?.profileId === tier.id && <Check aria-hidden="true" size={18} />}
        </Button>)}
      </>}
    </section>
  </div>;
}
