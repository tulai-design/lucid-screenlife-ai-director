import { z } from 'zod';
import { artifactRefSchema } from './artifactProtocol.ts';
import { contentHashSchema } from './productionContract.ts';

export const MEDIA_REFERENCE_CHUNK_BYTES = 512 * 1024;
export const mediaReferenceReadSchema = z.strictObject({
  ref: artifactRefSchema.refine(ref => ref.kind === 'asset', '需要媒体工件引用'),
  offset: z.number().int().nonnegative(),
});
export type MediaReferenceRead = z.infer<typeof mediaReferenceReadSchema>;
export const mediaReferenceChunkSchema = z.strictObject({
  name: z.string().min(1).max(255), type: z.string().min(1).max(100),
  fileHash: contentHashSchema,
  byteLength: z.number().int().positive().max(96 * 1024 * 1024),
  offset: z.number().int().nonnegative(), base64: z.string().max(Math.ceil(MEDIA_REFERENCE_CHUNK_BYTES / 3) * 4),
  durationSeconds: z.number().positive().optional(),
});
export type MediaReferenceChunk = z.infer<typeof mediaReferenceChunkSchema>;
export const MEDIA_UPLOAD_LIMITS = { image: 30 * 1024 * 1024, audio: 15 * 1024 * 1024, video: 50 * 1024 * 1024 };
export const MEDIA_UPLOAD_FORMATS: Record<string, 'image' | 'audio' | 'video'> = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/gif': 'image', 'image/webp': 'image',
  'audio/mpeg': 'audio', 'audio/wav': 'audio', 'audio/x-wav': 'audio', 'audio/mp4': 'audio',
  'video/mp4': 'video',
};
