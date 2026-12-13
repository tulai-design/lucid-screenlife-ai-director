import { z } from 'zod';
import { beatIdSchema, msSchema, rectSchema, sceneIdSchema, textSchema } from '../director/productionContract.ts';

export function createManuscriptSchema<Delivery extends z.ZodType<string>, Requires extends z.ZodType<string[] | undefined>>(
  fields: { delivery: Delivery; requires: Requires },
) {
  const dialogueSchema = z.strictObject({ characterId: textSchema(80), text: z.string().min(1).max(6000).refine(value => Boolean(value.trim()), '对白不能为空'), delivery: fields.delivery });
  return z.strictObject({
    title: textSchema(120), scenes: z.array(z.strictObject({
      id: sceneIdSchema, title: textSchema(120), timeAnchor: textSchema(120), objective: textSchema(1000), hook: textSchema(1000),
      beats: z.array(z.strictObject({ id: beatIdSchema, visualIntent: textSchema(200), emotion: textSchema(200),
        screenAction: textSchema(6000),
        requires: fields.requires,
        dialogue: z.array(dialogueSchema).max(100), subtext: textSchema(2000),
        triggers: z.array(textSchema(500)).max(20), pacing: textSchema(2000),
      })).min(1).max(200),
    })).max(200),
    markdown: z.string().max(60_000).optional(),
  }).superRefine((body, ctx) => {
    if (body.markdown === undefined ? !body.scenes.length : !body.markdown.trim() || body.scenes.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['scenes'], message: '请提供原文和空场次列表，或只提供结构化分场' });
    }
    const ids = body.scenes.map(scene => scene.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['scenes'], message: '场次 ID 重复' });
    body.scenes.forEach((scene, i) => {
      if (new Set(scene.beats.map(beat => beat.id)).size !== scene.beats.length) ctx.addIssue({ code: 'custom', path: ['scenes', i, 'beats'], message: 'Beat ID 重复' });
    });
  });
}

export function createStoryboardSchema<Layout extends z.ZodRawShape, Blocking extends z.ZodRawShape,
  Reference extends z.ZodType, Execution extends z.ZodType>(
  fields: { layout: Layout; blocking: Blocking },
  refs: { manuscript: Reference; check: Reference; asset: Reference; execution: Execution },
) {
  return z.strictObject({
    manuscript: refs.manuscript, execution: refs.execution,
    scenes: z.array(z.strictObject({
      sceneId: sceneIdSchema,
      initialLayout: z.strictObject({
        ...fields.layout,
        reservedAreas: z.array(z.strictObject({ bounds: rectSchema, purpose: textSchema(300) })).max(20),
        previousState: refs.check.optional(),
      }),
      beats: z.array(z.strictObject({
        beatId: beatIdSchema, anchors: z.array(textSchema(250)).min(1).max(20),
        camera: z.strictObject({ focus: textSchema(250), scale: z.number().min(.1).max(20), durationMs: msSchema, resetAt: textSchema(300) }),
        ...fields.blocking, subtitlePolicy: z.enum(['none', 'safe_region']), subtitleRegions: z.array(rectSchema).max(10),
        assets: z.array(refs.asset).max(30),
      })).min(1).max(200),
    })).min(1).max(200),
  });
}
