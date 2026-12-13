import { z } from 'zod';

export const FISH_MODEL = 's3-pro-free';
export const FISH_ORIGIN = 'https://api.fish.audio';
export const voiceId = z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const speechSchema = z.strictObject({
  text: z.string().trim().min(1).max(2000),
  referenceId: voiceId.optional(), speed: z.number().min(0.5).max(2).default(1),
  direction: z.string().trim().max(120).regex(/^[^\[\]\r\n]*$/).default(''),
});
export const profileSchema = speechSchema.omit({ text: true }).extend({
  actor: z.string().regex(/^(?:@narrator|[a-zA-Z][a-zA-Z0-9_.-]{0,79})$/), speaker: z.string().trim().min(1).max(600), referenceId: voiceId,
});
const count = z.number().int().nonnegative();
export const voiceReviewSchema = z.strictObject({
  total: count, bound: count, confirmed: count, missing: count, pending: count, candidates: count,
  needsReview: z.array(z.strictObject({ line: count, node: z.string().max(80), status: z.string().max(10) })).max(20),
}).refine(r => r.total === r.bound + r.missing && r.bound === r.confirmed + r.pending && r.candidates <= r.total);
export type VoiceReviewSummary = z.infer<typeof voiceReviewSchema>;
export function voiceReceipt(review: VoiceReviewSummary) {
  return `本集共 ${review.total} 句（含旁白），已绑定 ${review.bound} 句，已确认 ${review.confirmed} 句，待核对 ${review.pending} 句，缺配 ${review.missing} 句。`;
}

export type Speech = z.infer<typeof speechSchema>;
export type VoiceProfile = z.infer<typeof profileSchema>;
export type VoiceLine = { node: string; line: number; actor: string; speaker: string; text: string; voice?: string; assetId?: string; url?: string };
export type VoiceTake = Speech & { episodeId?: string; node?: string; actor?: string; speaker?: string; durationMs?: number };
export type VoiceApproval = Pick<VoiceLine, 'actor' | 'speaker' | 'text' | 'node'> & { assetId: string; profile?: VoiceProfile };
export type VoiceSheet = { lines: VoiceLine[]; visualNote?: string; usage: { id: string; assetId?: string; lines: number[]; type: 'image' | 'audio' }[]; error?: string };
export interface DubbingAdapter {
  read(script: string): VoiceSheet;
  bind(script: string, node: string, take?: { assetId: string; durationMs: number }): string;
}
export function profileFor(profiles: VoiceProfile[] | undefined, line: Pick<VoiceLine, 'actor' | 'speaker'>) {
  return profiles?.find(item => item.actor === line.actor && item.speaker === line.speaker);
}
export function lineSpeech(line: VoiceLine, profile: VoiceProfile): Speech {
  return speechSchema.parse({ text: line.text, referenceId: profile.referenceId, speed: profile.speed, direction: profile.direction });
}
export function speechFilename(take: VoiceTake, id: string) {
  const title = [Array.from(take.speaker || '自由合成').slice(0, 16).join(''), take.node?.slice(0, 36), Array.from(take.text).slice(0, 18).join('')].filter(Boolean).join(' · ');
  return `${title.replace(/[\\/:*?"<>|\s]+/g, ' ')} · ${id.slice(0, 8)}.mp3`;
}
export const SPEECH_TOOL = { type: 'function', function: {
  name: 'generate_speech', description: '用 Fish Audio 合成一条短语音并保存候选录音。每次均需群主确认。给已写好的台词配音只传 node，系统读取对应原句和项目声音档案。自由合成传 text，可指定 Fish 音色 referenceId、speed 和表演指示 direction（不带方括号）。不要混用其他服务音色 ID。返回素材后请群主在群聊配音卡试听并确认使用。项目笔记、全剧设定和剧本提案都不能代替配音审批。',
  parameters: { type: 'object', properties: { node: { type: 'string' }, text: { type: 'string', maxLength: 2000 }, referenceId: { type: 'string' }, speed: { type: 'number', minimum: 0.5, maximum: 2 }, direction: { type: 'string', maxLength: 120 } }, additionalProperties: false },
} } as const;
