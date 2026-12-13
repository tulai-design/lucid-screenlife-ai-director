import { z } from 'zod';
import { ids } from './effects.ts';

export const ENGINE = 'galgame/1';
export const id = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/);
const text = z.string().trim().min(1).max(600);
const value = z.union([z.boolean(), z.number(), text]);
const condition = z.strictObject({ variable: id, test: z.enum(['eq', 'ne', 'lt', 'gt', 'lte', 'gte']), value });
const option = z.strictObject({
  id, text, target: id, when: condition.optional(), locked: text.optional(),
});
const asset = z.strictObject({
  type: z.enum(['image', 'audio']), file: z.string().regex(/^[a-zA-Z0-9_-]+\.(webp|png|jpg|mp3|wav|ogg)$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const theme = z.strictObject({
  accent: color, paper: color, ink: color, font: z.enum(['serif', 'sans']),
  corners: z.enum(['square', 'soft']), dialogue: z.enum(['floating', 'full']),
});
const cue = z.strictObject({
  phrase: text, style: z.enum(ids('style')).optional(),
  speed: z.enum(['slow', 'fast', 'instant']).optional(), sound: id.optional(), expression: id.optional(), shake: z.boolean().optional(),
  pause: z.number().int().min(0).max(3000).optional(), ruby: z.string().trim().min(1).max(32).optional(),
});
export const directionSchema = z.strictObject({
  camera: z.enum(ids('camera')).optional(), transition: z.enum(ids('transition')).optional(), mask: id.optional(),
  effect: z.enum(ids('effect')).optional(), atmosphere: z.enum(ids('atmosphere')).optional(),
  particle: z.enum(ids('particle')).optional(), framing: z.enum(ids('framing')).optional(),
  movement: z.enum(ids('movement')).optional(), material: z.enum(ids('material')).optional(),
  emote: z.enum(ids('emote')).optional(), target: id.optional(), impact: z.enum(ids('impact')).optional(),
  layout: z.enum(ids('layout')).optional(), lettering: z.enum(ids('lettering')).optional(), draft: text.optional(),
  muteTyping: z.boolean().optional(),
  box: z.enum(ids('box')).optional(), audio: z.enum(ids('audio')).optional(),
  prop: z.strictObject({ type: z.enum(ids('prop')), title: text.max(42), body: text.max(120) }).optional(),
  cues: z.array(cue).max(24).optional(),
});
export type Direction = z.infer<typeof directionSchema>;
const actor = z.strictObject({ name: text, default: id, expressions: z.record(id, id) });
const scriptFile = z.string().regex(/^[a-zA-Z0-9_-]+\.jsonl$/);
export const manifestSchema = z.strictObject({
  format: z.literal('galgame-package/1'), id, title: text, chapter: text,
  subtitle: text.optional(), caption: text.optional(), weather: z.literal('rain').optional(),
  typingSound: z.boolean().optional(), theme: theme.optional(), showcase: z.boolean().optional(),
  afterEnding: z.strictObject({ ending: id, background: id, hideActors: z.boolean().optional() }).optional(),
  reel: z.strictObject({ title: text, script: scriptFile, entry: id }).optional(),
  script: scriptFile, entry: id,
  variables: z.record(id, value), assets: z.record(id, asset), actors: z.record(id, actor),
});
export const instruction = z.discriminatedUnion('op', [
  z.strictObject({ id, op: z.literal('label') }),
  z.strictObject({ id, op: z.literal('jump'), target: id, when: condition.optional() }),
  z.strictObject({ id, op: z.literal('set'), variable: id, value }),
  z.strictObject({ id, op: z.literal('add'), variable: id, value: z.number() }),
  z.strictObject({ id, op: z.literal('bg.show'), asset: id }),
  z.strictObject({ id, op: z.literal('actor.show'), actor: id, expression: id.optional(), slot: z.enum(['left', 'center', 'right']) }),
  z.strictObject({ id, op: z.literal('actor.hide'), actor: id }),
  z.strictObject({ id, op: z.literal('audio.play'), track: z.enum(['bgm', 'bgs', 'se']), asset: id }),
  z.strictObject({ id, op: z.literal('audio.stop'), track: z.enum(['bgm', 'bgs']) }),
  z.strictObject({ id, op: z.literal('say'), actor: id.optional(), text, voice: id.optional(), direction: directionSchema.optional() }),
  z.strictObject({ id, op: z.literal('wait'), ms: z.number().int().min(1).max(60000) }),
  z.strictObject({ id, op: z.literal('choice'), text, timer: z.strictObject({ ms: z.number().int().min(1000).max(120000), fallback: id }).optional(), options: z.array(option).min(1).max(12) }),
  z.strictObject({ id, op: z.literal('end'), text }),
]);
export type Manifest = z.infer<typeof manifestSchema>;
export type Step = z.infer<typeof instruction>;
export type Condition = z.infer<typeof condition>;
export type Variables = Manifest['variables'];
export interface Source { file: string; line: number; node?: string }
export interface Diagnostic extends Source { severity: 'warning' | 'error'; code: string; message: string }
export interface Story {
  manifest: Manifest;
  digest: string;
  steps: Step[];
  locations: Source[];
  index: Map<string, number>;
  edges: number[][];
  warnings: Diagnostic[];
}
export class StoryError extends Error {
  constructor(readonly issues: Diagnostic[]) {
    super(issues.map(issue => `${issue.file}:${issue.line} ${issue.message}`).join('\n'));
  }
}
