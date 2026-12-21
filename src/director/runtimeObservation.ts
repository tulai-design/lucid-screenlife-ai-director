import { z } from 'zod';
import { msSchema, rectSchema, textSchema } from './productionContract.ts';

export const observedTextSchema = z.strictObject({
  anchor: textSchema(250), text: textSchema(2000), bounds: rectSchema, obscured: z.boolean(),
  continuedFrom: textSchema(250).optional(),
  // A persistent message in one thread, or a document in one editor instance.
  instanceId: textSchema(250).optional(),
});
const location = { line: z.number().int().positive(), sceneId: textSchema(160), beatId: textSchema(160) };
export const runtimeObservationSchema = z.strictObject({
  clock: z.literal('performance'), durationMs: msSchema, maxSampleGapMs: msSchema,
  complete: z.boolean(), unobservedMedia: z.boolean(), viewport: z.strictObject({ width: z.number().positive(), height: z.number().positive() }),
  events: z.array(z.strictObject({ ...location, id: textSchema(200), atMs: msSchema })).max(4000),
  samples: z.array(z.strictObject({ ...location, atMs: msSchema, texts: z.array(observedTextSchema).max(40),
    subtitle: observedTextSchema.nullable(), camera: z.strictObject({ scale: z.number().positive(), x: z.number(), y: z.number() }),
  })).max(6000),
  motions: z.array(z.strictObject({ ...location, atMs: msSchema, from: z.strictObject({ scale: z.number().positive(), x: z.number(), y: z.number() }), to: z.strictObject({ scale: z.number().positive(), x: z.number(), y: z.number() }) })).max(2000),
  sounds: z.array(z.strictObject({ ...location, source: textSchema(1000), triggerId: z.string().max(200).nullable(), triggerMs: msSchema.nullable(), startMs: msSchema.nullable(), running: z.boolean(), sceneMuted: z.literal(true).optional() })).max(3000),
}).superRefine((value, ctx) => {
  if (value.samples.some((sample, i) => sample.atMs > value.durationMs || i > 0 && sample.atMs < value.samples[i-1].atMs)) ctx.addIssue({ code: 'custom', path: ['samples'], message: '实际采样时间必须连续且处于播放范围' });
});
export type RuntimeObservation = z.infer<typeof runtimeObservationSchema>;
