import { z } from 'zod';
import { uuidSchema, workspaceIdSchema } from './productionContract.ts';
import { quoteSeedAudio, quoteSuno, quoteVideo } from './mediaPricing.ts';

const url = z.url().refine(value => {
  const parsed = new URL(value);
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
}, '参考素材需要公开 HTTPS URL');
const prompt = (max: number) => z.string().trim().min(1).refine(value => [...value].length <= max, '提示词过长');
export const musicGenerationSchema = z.strictObject({
  model: z.literal('suno'), version: z.enum(['v6', 'v6-wild', 'v6-mini']),
  custom: z.boolean(), instrumental: z.boolean(), prompt: prompt(5000),
  title: prompt(80).optional(), style: prompt(1000).optional(),
  negative_tags: prompt(1000).optional(), audio_format: z.enum(['mp3', 'm4a', 'wav']).optional(),
  variety: z.enum(['off', 'normal', 'high', 'extra', 'max']).optional(), max_mode: z.boolean().optional(),
  style_weight: z.number().min(0).max(1).optional(), weirdness_constraint: z.number().min(0).max(1).optional(),
}).superRefine((value, ctx) => {
  if (!value.custom && [...value.prompt].length > 3000) ctx.addIssue({ code: 'custom', path: ['prompt'], message: '灵感描述最多 3000 字符' });
  if (!value.custom && [value.title, value.style, value.negative_tags].some(item => item !== undefined)) ctx.addIssue({ code: 'custom', message: '标题和风格字段仅用于自定义模式' });
});
export const soundGenerationSchema = z.strictObject({
  model: z.literal('seed-audio-1.5'), task_type: z.literal('generate'),
  prompt: prompt(10000), audio_urls: z.array(url).max(6).optional(), image_urls: z.array(url).max(1).optional(),
  video_urls: z.array(url).max(1).optional(), output_format: z.enum(['mp3', 'wav', 'ogg_opus']).optional(),
}).superRefine((value, ctx) => {
  if (value.image_urls?.length && (value.audio_urls?.length || value.video_urls?.length)) ctx.addIssue({ code: 'custom', message: '图片参考不能与音频或视频参考混用' });
});
export const videoGenerationSchema = z.strictObject({
  model: z.enum(['happywan', 'MiniMax-H3', 'seedance-2.5']), prompt: prompt(4000),
  duration: z.number().int().positive(), resolution: z.string(), aspect_ratio: z.enum(['16:9', '4:3', '1:1', '9:16']),
}).superRefine((value, ctx) => {
  const limits = { happywan: { min: 2, max: 45, resolutions: ['480P', '720P', '1080P'] },
    'MiniMax-H3': { min: 4, max: 15, resolutions: ['768P', '2K'] },
    'seedance-2.5': { min: 4, max: 30, resolutions: ['480P', '720P', '1080P', '4K'] } }[value.model];
  if (value.duration < limits.min || value.duration > limits.max) ctx.addIssue({ code: 'custom', path: ['duration'], message: '时长不在模型支持范围内' });
  if (!limits.resolutions.includes(value.resolution.toUpperCase())) ctx.addIssue({ code: 'custom', path: ['resolution'], message: '分辨率不适用于该模型' });
});
export const mediaGenerationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('music'), request: musicGenerationSchema }),
  z.strictObject({ kind: z.literal('sound'), request: soundGenerationSchema, plannedSeconds: z.number().positive().optional() }),
  z.strictObject({ kind: z.literal('video'), request: videoGenerationSchema }),
]);
export type MediaGeneration = z.infer<typeof mediaGenerationSchema>;
export function generationRequest(value: MediaGeneration) {
  const input = mediaGenerationSchema.parse(value);
  if (input.kind === 'music') return { endpoint: '/music/generations', body: input.request, quote: quoteSuno({ maxMode: input.request.max_mode }) };
  if (input.kind === 'sound') return { endpoint: '/audios/generations', body: input.request, quote: quoteSeedAudio({
    mode: input.request.video_urls?.length ? 'reference-video' : input.request.audio_urls?.length || input.request.image_urls?.length ? 'reference' : 'text', plannedSeconds: input.plannedSeconds,
  }) };
  const { aspect_ratio, resolution, ...body } = input.request;
  return { endpoint: '/videos/generations', body: input.request.model === 'MiniMax-H3'
    ? { ...body, aspect_ratio, resolution: resolution.toUpperCase() }
    : { ...body, size: aspect_ratio, resolution: input.request.model === 'happywan' ? resolution.toUpperCase() : resolution.toLowerCase() },
    quote: quoteVideo(input.request) };
}
export const mediaOperationSchema = z.strictObject({
  id: uuidSchema, projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema, taskId: uuidSchema,
  actor: z.enum(['director', 'art_director', 'sound_designer']), input: mediaGenerationSchema,
  baseUrl: z.string(), providerTaskId: z.string().max(160).nullable(),
  state: z.enum(['submitting', 'submitted', 'completed', 'unknown', 'failed']),
  updatedAt: z.number(), reason: z.string().max(500),
});
export type MediaOperation = z.infer<typeof mediaOperationSchema>;
export interface GeneratedMedia {
  id: string; name: string; type: string; base64: string; providerTaskId: string; model: string;
  resultIndex: number; durationSeconds?: number; credits?: number; cost?: number; lyrics?: string;
}
export const MEDIA_GENERATION_TOOLS = [{
  type: 'function', function: { name: 'generate_media',
    description: '按群主明确要求生成音乐、声音设计或视频素材并保存到项目。先估算费用。音乐支持灵感/歌词和纯音乐，Seed Audio 支持文本及参考音频场景，视频当前支持明确时长的文生视频。API Key 复用 APIMart 配置。工具会等待任务完成；超时后保留原任务号，使用恢复继续查询。',
    parameters: z.toJSONSchema(z.strictObject({ generation: mediaGenerationSchema }), { target: 'draft-07' }),
  },
}];
