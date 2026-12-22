export const TULAI_AUTH = '/api/studio-auth';
export const TULAI_CALLBACK = TULAI_AUTH + '/callback';
export const TULAI_VIEW = 'x-lucid-view';

// These are public, product-scoped fields. No login credential is sent to JS.
export interface StudioIdentity {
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
