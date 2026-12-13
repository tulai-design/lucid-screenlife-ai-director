import { z } from 'zod';
import { uuidSchema, workspaceIdSchema } from './productionContract.ts';
import { quoteSeedAudio, quoteSuno, quoteVideo } from './mediaPricing.ts';

const remoteUrl = z.url().refine(value => {
  const parsed = new URL(value);
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
}, '参考素材需要公开 HTTPS URL');
const url = z.union([remoteUrl, z.string().regex(/^asset:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)]);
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
  if (!value.custom) {
    for (const key of ['title', 'style', 'negative_tags'] as const) {
      if (value[key] !== undefined) ctx.addIssue({ code: 'custom', path: [key], message: `${key} 仅用于自定义模式（custom=true）；非自定义模式请删除该字段，并把需要排除的内容写进 prompt` });
    }
  }
});
const voiceReference = z.union([url, z.string().regex(/^(speaker:\/\/[-a-zA-Z0-9_]+|file:\/\/voice-[-a-zA-Z0-9_]+)$/)]);
const language = z.enum(['zh', 'en', 'ja', 'ko', 'th', 'vi', 'id', 'ms', 'fil', 'hi', 'ar', 'tr', 'ru', 'de', 'fr', 'it', 'es-ES', 'es-MX', 'pt-BR', 'pt-PT', 'nl', 'pl', 'sv', 'no', 'da', 'fi', 'cs', 'hu', 'ro', 'el']);
export const soundGenerationSchema = z.strictObject({
  model: z.literal('seed-audio-1.5'), task_type: z.enum(['generate', 'separate', 'dubbing']),
  prompt: prompt(10000).optional(), audio_urls: z.array(voiceReference).max(6).optional(), image_urls: z.array(url).max(1).optional(),
  video_urls: z.array(url).max(1).optional(), output_format: z.enum(['mp3', 'wav', 'ogg_opus']).optional(),
  audio_config: z.strictObject({ sample_rate: z.number().int().positive().optional(), speech_rate: z.number().min(-50).max(100).optional(),
    loudness_rate: z.number().min(-50).max(100).optional(), pitch_rate: z.number().min(-12).max(12).optional() }).optional(),
  dubbing_config: z.strictObject({ target_language: language, dialogue_enhancement: z.enum(['off', 'low', 'medium', 'high']).optional() }).optional(),
  include: z.array(z.literal('video_url')).max(1).optional(),
}).superRefine((value, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (value.image_urls?.length && (value.audio_urls?.length || value.video_urls?.length)) issue('图片参考不能与音频或视频参考混用');
  if (value.task_type === 'dubbing') {
    if (value.prompt !== undefined || value.audio_urls !== undefined || value.image_urls !== undefined || value.video_urls?.length !== 1 || !value.dubbing_config) issue('翻译配音需要一个视频和目标语言，并省略提示词、音频与图片参考');
  } else {
    if (!value.prompt) issue('生成或分轨需要提示词');
    if (value.dubbing_config !== undefined) issue('dubbing_config 仅用于翻译配音');
  }
  if (value.task_type === 'separate' && (value.audio_urls?.length !== 1 || !url.safeParse(value.audio_urls[0]).success || value.video_urls !== undefined || value.image_urls !== undefined || value.include !== undefined)) issue('分轨需要一个项目音频或 HTTPS 音频文件，不能使用预设声音、图片或视频');
  if (value.task_type !== 'generate' && value.audio_config && Object.keys(value.audio_config).some(key => key !== 'sample_rate')) issue('分轨和配音仅支持 sample_rate 音频配置');
  if (value.include?.length && !value.video_urls?.length) issue('返回配音视频需要视频输入');
});
const ratios = z.enum(['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16']);
const imageRole = z.strictObject({ url, role: z.enum(['first_frame', 'last_frame', 'reference_image']) });
/** 各视频模型的参数范围。校验、报错和工具说明都读这一份，避免模型凭印象填参数。 */
export const VIDEO_MODEL_LIMITS = {
  happywan: { min: 2, max: 45, images: 50, clips: 10, resolutions: ['480P', '720P', '1080P'], lowest: '480P', autoDuration: true },
  'MiniMax-H3': { min: 4, max: 15, images: 9, clips: 3, resolutions: ['768P', '2K'], lowest: '768P', autoDuration: false },
  'seedance-2.5': { min: 4, max: 30, images: 30, clips: 10, resolutions: ['480P', '720P', '1080P', '4K'], lowest: '480P', autoDuration: true },
} as const;
const videoModelGuide = () => Object.entries(VIDEO_MODEL_LIMITS).map(([model, item]) =>
  `${model}：resolution 只能是 ${item.resolutions.join('/')}（最低清是 ${item.lowest}），duration ${item.min}–${item.max} 秒${item.autoDuration ? '（可用 -1 由模型决定）' : ''}，参考图最多 ${item.images} 张、参考视频/音频各最多 ${item.clips} 个`).join('；');
export const videoGenerationSchema = z.strictObject({
  model: z.enum(['happywan', 'MiniMax-H3', 'seedance-2.5']), prompt: prompt(7000),
  duration: z.number().int(), resolution: z.string(), aspect_ratio: ratios,
  image_urls: z.array(url).max(50).optional(), image_with_roles: z.array(imageRole).max(50).optional(),
  video_urls: z.array(url).max(10).optional(), audio_urls: z.array(url).max(10).optional(),
  omni_reference_task_type: z.enum(['reference', 'edit', 'extend']).optional(),
}).superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  const limits = VIDEO_MODEL_LIMITS[value.model];
  if (!(value.duration === -1 && limits.autoDuration) && (value.duration < limits.min || value.duration > limits.max)) issue('duration', `${value.model} 的 duration 需为 ${limits.min}–${limits.max} 的整数秒${limits.autoDuration ? '，或 -1 由模型决定' : '，不支持 -1'}；收到 ${value.duration}`);
  if (!(limits.resolutions as readonly string[]).includes(value.resolution.toUpperCase())) issue('resolution', `${value.model} 不支持分辨率 ${value.resolution}；可选：${limits.resolutions.join('、')}（最低清为 ${limits.lowest}）。请改用其中一个值，不要换模型`);
  if (value.image_urls?.length && value.image_with_roles?.length) issue('image_urls', '使用一种图片输入形式，避免图片被覆盖或重复计费');
  const images = value.image_with_roles ?? (value.image_urls ?? []).map(url => ({ url, role: 'reference_image' }));
  const frames = images.filter(image => image.role !== 'reference_image');
  const references = images.filter(image => image.role === 'reference_image');
  const videos = value.video_urls?.length ?? 0, audios = value.audio_urls?.length ?? 0;
  if (frames.filter(image => image.role === 'first_frame').length > 1 || frames.filter(image => image.role === 'last_frame').length > 1) issue('image_with_roles', '首帧和尾帧各最多一张');
  if (frames.length && (references.length || videos || audios)) issue('image_with_roles', '首尾帧控制与多模态参考请分开提交');
  if (references.length > limits.images || videos > limits.clips || audios > limits.clips) issue('image_urls', '参考素材数量超过模型上限');
  if (frames.length && value.model === 'seedance-2.5' && value.aspect_ratio !== 'adaptive') issue('aspect_ratio', 'Seedance 首尾帧模式要求 adaptive');
  if (value.model === 'MiniMax-H3') {
    if (value.omni_reference_task_type !== undefined) issue('omni_reference_task_type', 'MiniMax-H3 不支持此编辑或延长字段');
    if (audios && !references.length && !videos) issue('audio_urls', 'MiniMax-H3 音频参考必须配合图片或视频');
  } else {
    const mode = value.omni_reference_task_type;
    if (mode && frames.length) issue('omni_reference_task_type', '首尾帧模式不使用参考任务类型');
    if (mode === 'reference' && !references.length && !videos && !audios) issue('omni_reference_task_type', '参考模式需要参考素材');
    if ((mode === 'edit' || mode === 'extend') && (!videos || value.aspect_ratio !== 'adaptive')) issue('video_urls', '编辑或延长需要视频输入和 adaptive 画幅');
    if (mode === 'edit' && value.duration !== -1) issue('duration', '编辑按原片时长生成，duration 必须为 -1');
    if (value.model === 'happywan' && mode === 'extend' && audios) issue('audio_urls', 'HappyWan 延长不能带参考音频');
  }
});
export const mediaGenerationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('music'), request: musicGenerationSchema }),
  z.strictObject({ kind: z.literal('sound'), request: soundGenerationSchema, plannedSeconds: z.number().positive().optional(),
    separatedTrackSeconds: z.array(z.number().positive()).min(1).max(6).optional() }),
  z.strictObject({ kind: z.literal('video'), request: videoGenerationSchema,
    referenceVideoSeconds: z.array(z.number().positive()).max(10).optional(),
    referenceAudioSeconds: z.array(z.number().positive()).max(10).optional() }),
]).superRefine((input, ctx) => {
  if (input.kind === 'sound' && input.request.task_type !== 'separate' && input.separatedTrackSeconds !== undefined) ctx.addIssue({ code: 'custom', path: ['separatedTrackSeconds'], message: '分轨时长列表仅用于 separate' });
  if (input.kind !== 'video') return;
  const maximum = input.request.model === 'MiniMax-H3' ? 15 : input.request.model === 'happywan' ? 45 : 30;
  for (const [field, urls] of [['referenceVideoSeconds', input.request.video_urls], ['referenceAudioSeconds', input.request.audio_urls]] as const) {
    const durations = input[field];
    const minimum = field === 'referenceVideoSeconds' && input.request.model === 'seedance-2.5' && input.request.omni_reference_task_type === 'edit' ? 4 : 2;
    if (durations && (durations.length !== (urls?.length ?? 0) || durations.some(value => value < minimum || value > maximum) || durations.reduce((sum, value) => sum + value, 0) > maximum)) ctx.addIssue({ code: 'custom', path: [field], message: '参考时长必须与原始 URL 顺序一致，且满足单条和总时长限制' });
  }
});
export type MediaGeneration = z.infer<typeof mediaGenerationSchema>;
export function generationRequest(value: MediaGeneration) {
  const input = mediaGenerationSchema.parse(value);
  if (input.kind === 'music') return { endpoint: '/music/generations', body: input.request, quote: quoteSuno({ maxMode: input.request.max_mode }) };
  if (input.kind === 'sound') return { endpoint: '/audios/generations', body: input.request, quote: quoteSeedAudio({
    mode: input.request.task_type === 'separate' ? 'separate' : input.request.task_type === 'dubbing' ? 'dubbing'
      : input.request.video_urls?.length ? 'reference-video' : input.request.audio_urls?.length || input.request.image_urls?.length ? 'reference' : 'text',
    plannedSeconds: input.plannedSeconds, separatedTrackSeconds: input.separatedTrackSeconds,
  }) };
  const { aspect_ratio, resolution, ...body } = input.request;
  const explicitReference = body.image_urls?.length || body.image_with_roles?.some(image => image.role === 'reference_image') || body.video_urls?.length || body.audio_urls?.length;
  return { endpoint: '/videos/generations', body: input.request.model === 'MiniMax-H3'
    ? { ...body, aspect_ratio, resolution: resolution.toUpperCase() }
    : { ...body, ...(explicitReference && { omni_reference_task_type: body.omni_reference_task_type ?? 'reference' }),
      ...(input.request.model === 'happywan' && body.image_urls?.length && { generation_type: 'reference' }),
      size: aspect_ratio, resolution: input.request.model === 'happywan' ? resolution.toUpperCase() : resolution.toLowerCase() },
    quote: quoteVideo({ ...input.request,
      referenceVideos: (input.request.video_urls ?? []).map((_url, index) => ({ durationSeconds: input.referenceVideoSeconds?.[index] })),
      referenceImageCount: (input.request.image_urls?.length ?? 0) + (input.request.image_with_roles?.filter(image => image.role === 'reference_image').length ?? 0),
    }) };
}
export const mediaOperationSchema = z.strictObject({
  id: uuidSchema, projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema, taskId: uuidSchema,
  actor: z.enum(['director', 'art_director', 'sound_designer']), input: mediaGenerationSchema,
  baseUrl: z.string(), providerTaskId: z.string().max(160).nullable(),
  state: z.enum(['submitting', 'submitted', 'completed', 'unknown', 'failed']),
  updatedAt: z.number(), reason: z.string().max(500),
  uploads: z.array(z.strictObject({ url: z.url(), durationSeconds: z.number().positive().optional(), name: z.string(), bytes: z.number().int().positive(),
    cost: z.number().nonnegative().optional(), expiresAt: z.number(), reused: z.boolean() })).optional(),
});
export type MediaOperation = z.infer<typeof mediaOperationSchema>;
export interface GeneratedMedia {
  voiceTake?: import('./speech').VoiceTake;
  id: string; name: string; type: string; base64: string; providerTaskId: string; model: string;
  resultIndex: number; durationSeconds?: number; credits?: number; cost?: number; lyrics?: string;
  taskType?: 'generate' | 'separate' | 'dubbing'; trackType?: string; billableDurationMs?: number;
  coverBase64?: string; coverType?: string;
}
export const SEED_AUDIO_EXAMPLE = { generation: {
  kind: 'sound', plannedSeconds: 3,
  request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '安静室内的三秒轻雨声，无对白、无音乐。', output_format: 'wav' },
} } as const;
export const MEDIA_INSPECTION_TOOL = { type: 'function', function: {
  name: 'inspect_media_generation', description: '分别读取生图 image、语音 speech 和媒体 media 的有效权限和阻断原因，不能用 media 的状态推断其他工具。此工具只读取配置，不调用付费供应商。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
} };
export const MEDIA_GENERATION_TOOLS = [{
  type: 'function', function: { name: 'generate_media',
    description: `按群主明确要求生成音乐、声音设计或视频素材并保存到项目。先估算费用。Seed Audio 原创音效和对白用 kind:"sound" 与 request.model:"seed-audio-1.5"，例如 ${JSON.stringify(SEED_AUDIO_EXAMPLE)}。plannedSeconds 仅用于估价，输出实际时长由模型决定。生成后返回本地素材引用。使用前核对当前舞台支持的播放方式。音乐支持灵感/歌词和纯音乐。Seed Audio separate 需要一个音频文件和分轨提示词；dubbing 需要一个视频和 dubbing_config.target_language，省略 prompt/audio_urls/image_urls，include:["video_url"] 可同时保存配音视频。首尾帧使用 image_with_roles，不与参考素材混用。HappyWan/Seedance 编辑用 edit、adaptive、duration:-1，延长用 extend 和 adaptive；HappyWan 延长不传参考音频。MiniMax-H3 支持参考但不发送编辑字段。各视频模型的参数范围（必须严格遵守，不同模型的取值不通用）：${videoModelGuide()}。用户说“最低清”时取该模型的最低清分辨率，不要套用其他模型的值。视频参考时长在 request 外按 URL 原始顺序填写，仅用于预检和估价，未知时省略。参考字段可使用本次目录的 asset:UUID，将读取项目素材、上传到 APIMart 并复用未过期 URL。上传保留 3 天，超免费额度可能按账户设置收费。工具会等待任务完成；超时后保留原任务号，使用恢复继续查询。`,
    parameters: z.toJSONSchema(z.strictObject({ generation: mediaGenerationSchema }), { target: 'draft-07' }),
  },
}];
