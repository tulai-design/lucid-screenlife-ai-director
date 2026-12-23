import type { PortraitQuote, PortraitRequest, PortraitStatus } from './tulai.ts';

export const TULAI_MEDIA = '/api/director/media-orders';
export const mediaKinds = ['speech', 'video', 'music', 'sound'] as const;
export type MediaKind = typeof mediaKinds[number];
export type Generation = 'portrait' | 'edit' | MediaKind;
export type MediaProposal = { kind: Generation; prompt: string };
export const generationNames = {
  portrait: '立绘', edit: '改图', speech: '配音', video: '视频', music: '音乐', sound: '音效',
};
export const mediaExtensions = {
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/flac': 'flac',
  'video/mp4': 'mp4', 'video/webm': 'webm',
} as const;
export const mediaLimit = 40 * 1024 * 1024;
export const editLimit = 4 * 1024 * 1024;
export type MediaFile = { mime: keyof typeof mediaExtensions; bytes: number };
export type MediaRate = { mode: 'fixed'; units: number } |
  { mode: 'meter'; unit: '百字'; units: number; minimum?: number; cap: number };
export type MediaTier = { id: string; kind: Exclude<Generation, 'portrait'>; tier: string; spec: string;
  rate: MediaRate; deliveryVersion: number };
export type MediaRequest = PortraitRequest & { kind: MediaKind };
export type MediaQuote = PortraitQuote & { kind: MediaTier['kind']; deliveryVersion: number };
export type MediaStatus = PortraitStatus & { kind: MediaTier['kind']; files: MediaFile[] };
type Submit = PortraitRequest & ({ kind: MediaKind } | { kind: 'edit'; reference: string });
export type MediaCommand =
  | { action: 'quote' } & Submit
  | { action: 'confirm'; id: string } & Submit
  | { action: 'details' | 'cancel' | 'save'; id: string; kind: MediaTier['kind'] }
  | { action: 'file'; id: string; kind: MediaTier['kind']; component: 1 | 2 };

export function mediaUnits(rate: MediaRate, prompt: string) {
  if (rate.mode === 'fixed') return rate.units;
  const count = Array.from(prompt).reduce((n, c) => /\s/u.test(c) ? n : n + 1, 0);
  return count ? Math.max(1, Math.min(rate.cap, Math.max(rate.minimum ?? 0, Math.floor((rate.units * count + 50) / 100)))) : 0;
}

export function acceptsMedia(kind: MediaKind, file: MediaFile) {
  return Object.prototype.hasOwnProperty.call(mediaExtensions, file.mime) && file.mime.startsWith(kind === 'video' ? 'video/' : 'audio/') &&
    Number.isInteger(file.bytes) && file.bytes > 0 && file.bytes <= mediaLimit;
}
