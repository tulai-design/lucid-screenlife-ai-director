import type { ToolReturn } from './recoveryProtocol.ts';
import type { ReasoningEffort } from './modelReasoning.ts';

export const TULAI_AUTH = '/api/studio-auth';
export const TULAI_CALLBACK = TULAI_AUTH + '/callback';
export const TULAI_VIEW = 'x-lucid-view';
export const TULAI_PICTURE = 'x-lucid-picture';
export const TULAI_PORTRAITS = '/api/director/portraits';
export const visionUnavailable = '当前档位不支持看图，请切换到支持视觉理解的档位。';

// These are public, product-scoped fields. No login credential is sent to JS.
export interface StudioIdentity {
  account: string;
  uid: string;
  nickname: string;
  avatar?: string;
  picture?: string;
  pictureKey?: string;
  workspace: string;
  view: string;
  tasks: boolean;
  available: number;
  held?: number;
  pendingChat?: boolean;
  sharedUnits: number;
  exclusiveUnits: number;
  expiresAt: number;
  notice?: string;
}

const tokenNames = {
  input: '输入', output: '输出', cached: '缓存读取', write5m: '写入 5 分钟', write30m: '写入 30 分钟',
  write1h: '写入 1 小时', write12h: '写入 12 小时', reasoning: '推理输出',
};
type TokenPrices = { input: string; output: string } & Partial<Record<keyof typeof tokenNames, string>>;
type SplitRate = { mode: 'tokens'; bands: { above: string; rates: TokenPrices }[]; expectedInput: number;
  expectedOutput: number; minimum?: number; cap: number };
export type TulaiRate = SplitRate
  | { mode: 'fixed'; units: number }
  | { mode: 'meter'; unit: '千 Token'; units: number; minimum?: number; expected: number; cap: number };
export interface TulaiTier {
  id: string;
  tier: string;
  deliveryVersion: number;
  rate: TulaiRate;
  chat: { stream: boolean; tools: boolean; vision?: true; maxOutput: number; context?: number; efforts?: ReasoningEffort[] };
}
export const creditText = (units: number) => (units / 10).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' 积分';
export const minimumCharge = (rate: TulaiRate) => rate.mode === 'fixed' ? rate.units : Math.max(1, rate.minimum ?? 0);
export const maximumCharge = (rate: TulaiRate) => rate.mode === 'fixed' ? rate.units : rate.cap;
// The platform quotes decimal credits per million. Move the decimal point
// for display without rounding small cache prices or changing the terms.
function perThousand(price: string) {
  const [whole, fraction = ''] = price.split('.');
  const digits = whole.padStart(4, '0');
  const rest = (digits.slice(-3) + fraction).replace(/0+$/, '');
  return digits.slice(0, -3) + (rest ? '.' + rest : '');
}
export function rateText(rate: TulaiRate) {
  if (rate.mode !== 'tokens') return creditText(rate.units) + (rate.mode === 'fixed' ? ' / 次' : ' / 千 Token');
  const { input, output } = rate.bands[0].rates;
  return '输入 ' + perThousand(input) + ' · 输出 ' + perThousand(output) + ' 积分 / 千 Token' +
    (rate.bands.length > 1 ? ' · 分档' : '');
}
export function tokenPriceRows(rate: SplitRate) {
  return rate.bands.map(({ above, rates }) => ({
    label: above === '0' ? (rate.bands.length === 1 ? '' : '基础价') : '输入超过 ' + Number(above).toLocaleString('zh-CN') + ' Token',
    prices: (Object.keys(tokenNames) as (keyof TokenPrices)[]).flatMap(key => {
      const price = rates[key];
      return price === undefined ? [] : [tokenNames[key] + ' ' + perThousand(price)];
    }),
  }));
}

// Only send the terms a user selected. The server loads the authoritative
// catalog again, including before starting a queued message.
export type ChatTerms = Pick<TulaiTier, 'id' | 'tier' | 'deliveryVersion' | 'rate'>;
export function tierTerms({ id, tier, deliveryVersion, rate }: TulaiTier): ChatTerms {
  return { id, tier, deliveryVersion, rate };
}
export function selectedTiers(primary: string, roles?: Partial<Record<string, { profileId?: string }>>) {
  const ids = new Set([primary]);
  for (const [role, config] of Object.entries(roles ?? {})) {
    if (role !== 'director' && config?.profileId) ids.add(config.profileId);
  }
  ids.delete(primary);
  return [primary, ...[...ids].sort()];
}
export function chatTerms(profiles: readonly { tulai?: TulaiTier }[], primary: string,
  roles?: Partial<Record<string, { profileId?: string }>>) {
  return selectedTiers(primary, roles).flatMap(id => {
    const tier = profiles.find(profile => profile.tulai?.id === id)?.tulai;
    return tier ? [tierTerms(tier)] : [];
  });
}

export class CreditPause extends Error {
  readonly tierId: string;
  readonly toolReturn?: ToolReturn;
  constructor(tierId: string, toolReturn?: ToolReturn) {
    super('可用积分不足');
    this.toolReturn = toolReturn;
    this.tierId = tierId;
  }
}
export interface TurnReceipt {
  type: 'tulai-receipt';
  order: string;
  createdAt?: string;
  turn: string;
  tier: string;
  status: 'pending' | 'delivered' | 'closed' | 'refunded';
  charged: number;
  total: number;
}
export type TulaiEvent = { type: 'tulai-paused'; reason: 'credits'; tierId: string; toolReturn?: ToolReturn } | TurnReceipt;
export type StudioWallet = Pick<StudioIdentity, 'available' | 'sharedUnits' | 'exclusiveUnits' | 'held' | 'pendingChat'>;
export type StudioOrders = StudioWallet & { items: TurnReceipt[] };
export const maxTurnUnits = 99_999_999;

export interface PortraitTier {
  id: string;
  tier: string;
  spec: string;
  units: number;
}
export interface PortraitQuote {
  id: string;
  requestKey: string;
  serviceId: string;
  tier: string;
  spec: string;
  units: number;
  available: number;
  expiresAt: string;
  retentionDays: number;
}
export interface PortraitStatus {
  id: string;
  serviceId: string;
  status: 'queued' | 'submitting' | 'running' | 'receiving' | 'delivered' | 'failed' | 'cancelled' | 'stopped';
  held: number;
  charged: number;
  released: number;
  available: boolean;
  canCancel: boolean;
  saved: boolean;
  expiresAt: string | null;
}
export type PortraitRequest = { requestKey: string; serviceId: string; prompt: string };
export type PortraitCommand =
  | { action: 'quote' } & PortraitRequest
  | { action: 'confirm'; id: string } & PortraitRequest
  | { action: 'details' | 'cancel' | 'file' | 'save'; id: string };
