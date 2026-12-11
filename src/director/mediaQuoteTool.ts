import { z } from 'zod';
import { quoteSeedAudio, quoteSuno, quoteVideo } from './mediaPricing.ts';

export const mediaQuoteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('video'), model: z.enum(['happywan', 'MiniMax-H3', 'seedance-2.5']),
    resolution: z.string().max(12).optional(), duration: z.number().int().optional(),
    referenceVideos: z.array(z.strictObject({ durationSeconds: z.number().positive().optional() })).max(10).optional(),
    referenceImageCount: z.number().int().nonnegative().max(30).optional() }),
  z.strictObject({ kind: z.literal('sound'), mode: z.enum(['separate', 'reference', 'text', 'dubbing', 'reference-video']),
    plannedSeconds: z.number().nonnegative().optional(), separatedTrackSeconds: z.array(z.number().nonnegative()).max(6).optional() }),
  z.strictObject({ kind: z.literal('music'), customModelId: z.string().min(1).max(200).optional(), maxMode: z.boolean().optional() }),
]);
export type MediaQuoteRequest = z.infer<typeof mediaQuoteSchema>;
export const mediaQuoteToolSchema = z.strictObject({ request: mediaQuoteSchema });
export function estimateMediaQuote(value: MediaQuoteRequest) {
  const input = mediaQuoteSchema.parse(value);
  if (input.kind === 'video') return quoteVideo(input);
  if (input.kind === 'sound') return quoteSeedAudio(input);
  return quoteSuno(input);
}
