export const TULAI_AUTH = '/api/studio-auth';
export const TULAI_CALLBACK = TULAI_AUTH + '/callback';
export const TULAI_VIEW = 'x-lucid-view';
export const TULAI_PORTRAITS = '/api/director/portraits';

// These are public, product-scoped fields. No login credential is sent to JS.
export interface StudioIdentity {
  account: string;
  uid: string;
  nickname: string;
  workspace: string;
  view: string;
  tasks: boolean;
  available: number;
  expiresAt: number;
  notice?: string;
}

export type TulaiRate = { mode: 'fixed'; units: number }
  | { mode: 'meter'; unit: '千 Token'; units: number; minimum?: number; expected: number; cap: number };
export interface TulaiTier {
  id: string;
  tier: string;
  deliveryVersion: number;
  rate: TulaiRate;
  chat: { stream: boolean; tools: boolean; maxOutput: number; context?: number };
}
export const creditText = (units: number) => (units / 10).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' 积分';
export const maximumCharge = (rate: TulaiRate) => rate.mode === 'fixed' ? rate.units : rate.cap;
export const rateText = (rate: TulaiRate) => creditText(rate.units) + (rate.mode === 'fixed' ? ' / 次' : ' / 千 Token');

export interface TurnReview {
  type: 'tulai-review';
  id: string;
  kind: 'chat' | 'summary';
  tiers: TulaiTier[];
  available: number;
  expiresAt: number;
}
export interface TurnReceipt {
  type: 'tulai-receipt';
  order: string;
  turn: string;
  tier: string;
  status: 'pending' | 'delivered' | 'closed' | 'refunded';
  charged: number;
  total: number;
}
export type TulaiEvent = TurnReview | TurnReceipt;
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
