/** User-provided APIMart Golden-tier screenshots, recorded on 2026-12-12. */
export const MEDIA_PRICE_SOURCE = { source: 'user-apimart-golden-screenshots', date: '2026-12-12', usdPerCredit: 0.1 } as const;
export const VIDEO_CREDIT_RATES = {
  happywan: { '480P': .4286, '720P': .8571, '1080P': 1.7143 },
  'MiniMax-H3': { '768P': .5712, '2K': .9144 },
  'seedance-2.5': { '480P': .9608, '720P': 2.16, '1080P': 5.346, '4K': 8.6088 },
} as const;
export const SEEDANCE_REFERENCE_RATES = { '480P': .576, '720P': 1.296, '1080P': 3.192, '4K': 5.2768 } as const;
export const SEED_AUDIO_CREDIT_RATES = { separate: .5, reference: 1.5, text: 1.5, dubbing: 6, 'reference-video': 9 } as const;
export type VideoModel = keyof typeof VIDEO_CREDIT_RATES;
export interface MediaQuote {
  status: 'estimated' | 'unknown';
  credits?: number;
  approximateUsd?: number;
  basis: 'requested-duration' | 'maximum-duration' | 'planned-audio-duration' | 'per-request';
  lines: { label: string; quantity: number; unit: 'second' | 'minute' | 'image' | 'request'; rateCredits: number; credits: number }[];
  notes: string[];
  source: typeof MEDIA_PRICE_SOURCE;
}
const round = (value: number) => Math.round(value * 1e8) / 1e8;
function quote(basis: MediaQuote['basis']): MediaQuote {
  return { status: 'estimated', basis, lines: [], notes: [], source: MEDIA_PRICE_SOURCE };
}
function unknown(value: MediaQuote, reason: string): MediaQuote {
  return { ...value, status: 'unknown', notes: [...value.notes, reason] };
}
function line(value: MediaQuote, label: string, quantity: number, unit: MediaQuote['lines'][number]['unit'], rateCredits: number) {
  value.lines.push({ label, quantity, unit, rateCredits, credits: round(quantity * rateCredits) });
}
function total(value: MediaQuote): MediaQuote {
  const credits = round(value.lines.reduce((sum, item) => sum + item.credits, 0));
  return { ...value, credits, approximateUsd: round(credits * MEDIA_PRICE_SOURCE.usdPerCredit) };
}
const nonnegative = (value: number) => Number.isFinite(value) && value >= 0;

export function quoteVideo(input: {
  model: VideoModel; resolution?: string; duration?: number;
  referenceVideos?: { durationSeconds?: number }[];
  referenceImageCount?: number;
}): MediaQuote {
  const automatic = input.duration === -1;
  const estimate = quote(automatic ? 'maximum-duration' : 'requested-duration');
  const defaults = { happywan: '1080P', 'MiniMax-H3': '2K', 'seedance-2.5': '720P' };
  const resolution = (input.resolution ?? defaults[input.model])?.toUpperCase();
  const rates = VIDEO_CREDIT_RATES[input.model] as Record<string, number> | undefined;
  if (!rates || rates[resolution] === undefined) return unknown(estimate, '该模型或分辨率没有截图计价项');
  const maximum = { happywan: 45, 'MiniMax-H3': 15, 'seedance-2.5': 30 }[input.model];
  const minimum = input.model === 'happywan' ? 2 : 4;
  if (automatic && input.model === 'MiniMax-H3') return unknown(estimate, 'MiniMax-H3 不支持自动时长');
  const duration = automatic ? maximum : input.duration ?? 5;
  if (!Number.isInteger(duration) || duration < minimum || duration > maximum) return unknown(estimate, '请求时长不在模型支持范围内');
  const references = input.referenceVideos ?? [];
  if (references.some(item => item.durationSeconds === undefined || !Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0)) {
    return unknown(estimate, '参考视频时长尚未测得，不能可靠估算总费用');
  }
  const inputSeconds = references.reduce((sum, item) => sum + item.durationSeconds!, 0);
  const withVideo = references.length > 0;
  const rate = input.model === 'seedance-2.5' && withVideo
    ? SEEDANCE_REFERENCE_RATES[resolution as keyof typeof SEEDANCE_REFERENCE_RATES] : rates[resolution];
  line(estimate, automatic ? '输出时长预占上限' : '预计输出视频', duration, 'second', rate);
  if (withVideo) line(estimate, '参考视频', inputSeconds, 'second', rate);
  if (input.model === 'MiniMax-H3') {
    const count = input.referenceImageCount ?? 0;
    if (!nonnegative(count) || !Number.isInteger(count)) return unknown(estimate, '参考图片数量无效');
    if (count > 5) line(estimate, '参考图片（前 5 张免费）', count - 5, 'image', .2288);
  }
  estimate.notes.push('按用户提供的黄金价估算，最终费用以任务返回为准');
  if (automatic) estimate.notes.push('自动时长按模型上限计算，实际输出可能更短');
  return total(estimate);
}

export function quoteSeedAudio(input: {
  mode: keyof typeof SEED_AUDIO_CREDIT_RATES;
  plannedSeconds?: number;
  separatedTrackSeconds?: number[];
}): MediaQuote {
  const estimate = quote('planned-audio-duration');
  const rate = SEED_AUDIO_CREDIT_RATES[input.mode];
  if (rate === undefined) return unknown(estimate, '该声音设计模式没有截图计价项');
  const durations = input.mode === 'separate' ? input.separatedTrackSeconds : input.plannedSeconds === undefined ? undefined : [input.plannedSeconds];
  if (!durations?.length || durations.some(value => !nonnegative(value))) {
    return unknown(estimate, input.mode === 'separate' ? '分轨需按各计费轨道时长之和估算' : '生成音频实际时长未知，仅可按计划时长估算');
  }
  const seconds = durations.reduce((sum, value) => sum + value, 0);
  line(estimate, input.mode === 'separate' ? '分轨音频总时长' : '计划音频时长', seconds / 60, 'minute', rate);
  estimate.notes.push('计划时长仅用于估算，不是供应商时长上限；实际按返回的计费时长结算');
  return total(estimate);
}

export function quoteSuno(input: { customModelId?: string; maxMode?: boolean } = {}): MediaQuote {
  const estimate = quote('per-request');
  if (input.customModelId) return unknown(estimate, '截图没有自定义模型价格');
  line(estimate, '音乐生成', 1, 'request', input.maxMode ? 1.36 : .68);
  estimate.notes.push('使用截图的默认生成价，每次请求计费；具体版本和账户折扣仍以最终任务费用为准');
  if (input.maxMode) estimate.notes.push('Max 模式按主生成文档的普通售价两倍估算');
  return total(estimate);
}

