import { z } from 'zod';
export const customVoiceSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('register'), asset: z.string().regex(/^asset:[a-f0-9-]{36}$/), description: z.string().trim().min(1).max(500) }),
  z.strictObject({ action: z.literal('get'), id: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/) }),
  z.strictObject({ action: z.literal('list'), page: z.number().int().positive().optional(), page_size: z.number().int().min(1).max(20).optional() }),
]);
export type CustomVoiceRequest = z.infer<typeof customVoiceSchema>;
export const customVoiceManagementSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), page: z.number().int().positive().optional(), page_size: z.number().int().min(1).max(20).optional() }),
  z.strictObject({ action: z.literal('get'), id: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/) }),
  z.strictObject({ action: z.literal('delete'), id: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/) }),
]);
export const CUSTOM_VOICE_TOOL = { type: 'function', function: {
  name: 'manage_custom_voice',
  description: '注册、查询 Seed Audio 自定义声音。register 使用项目中已授权的 2–30 秒 WAV/MP3 样本并提供描述。只有供应商状态 active 才能把返回的 file://voice- 引用交给 generate_media。声音有效期 3 天，注册有账户额度限制。get/list 查询真实状态，不重新注册 processing 或未过期声音。仅按群主明确要求注册，列表和查询不创建声音。',
  parameters: z.toJSONSchema(z.strictObject({ request: customVoiceSchema }), { target: 'draft-07' }),
} };
