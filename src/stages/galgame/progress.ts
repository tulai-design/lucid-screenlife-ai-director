import { z } from 'zod';
import type { Story } from './engine/protocol.ts';
import { advance, restore, startRun, type Frame, type Input, type Run } from './engine/run.ts';

export const UI_THEMES = [
  { id: 'default', name: '作品默认', swatches: ['#12223e', '#ffd69c', '#fff7e7'] },
  { id: 'sakura', name: '樱色昼梦', swatches: ['#fff5f8', '#e65382', '#2b1824'] },
  { id: 'sunset', name: '暮光校舍', swatches: ['#281612', '#ffb35c', '#fff4e6'] },
  { id: 'midnight', name: '星夜蓝调', swatches: ['#0b1528', '#8ec5ff', '#f4f8ff'] },
  { id: 'paper', name: '和纸极简', swatches: ['#fbf8f1', '#c83e32', '#1c2026'] },
] as const;
export type UiThemeId = (typeof UI_THEMES)[number]['id'];

const volume = z.number().min(0).max(1);
const preferenceSchema = z.strictObject({
  speed: z.enum(['slow', 'normal', 'fast', 'instant']), large: z.boolean(), motion: z.boolean(),
  typingSound: z.boolean().optional(), theme: z.enum(['default', 'sakura', 'sunset', 'midnight', 'paper']).optional(),
  mute: z.boolean(), narrate: z.boolean(), skipAll: z.boolean(), bgm: volume, bgs: volume, voice: volume, se: volume,
});
export type Preferences = z.infer<typeof preferenceSchema>;
export const defaults: Preferences = { speed: 'normal', large: false, motion: true, mute: false, narrate: false, skipAll: false,
  bgm: .5, bgs: .25, voice: 1, se: .5 };
export function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
export function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export function preferences(key: string) {
  return preferenceSchema.safeParse(read(key)).data ?? defaults;
}
export function remembered(key: string): string[] {
  const items = read(key);
  return Array.isArray(items) ? items.filter(item => typeof item === 'string') : [];
}
export function remember(key: string, value: string) {
  const items = remembered(key);
  if (!items.includes(value)) write(key, [...items, value]);
}
export const manual = ['01', '02', '03', '04', '05', '06'];
export const slots = [...manual, 'quick', 'auto'];
export const slotName = (slot: string) => slot === 'auto' ? '自动存档' : slot === 'quick' ? '快速存档' : `存档 ${slot}`;
export interface Entry { run: Run; elapsed: number }
export interface Saved { stamp: number; locked: boolean; entry?: Entry; error?: string }
export function saves(story: Story, prefix: string) {
  const result: Record<string, Saved> = {};
  for (const slot of slots) {
    const raw = read(`${prefix}:slot:${slot}`);
    if (!raw) continue;
    const parsed = z.object({ stamp: z.number().int().nonnegative().max(8.64e15), locked: z.boolean(), data: z.unknown() }).safeParse(raw);
    if (!parsed.success) { result[slot] = { stamp: 0, locked: false, error: '存档格式损坏' }; continue; }
    const { stamp, locked, data } = parsed.data;
    try { result[slot] = { stamp, locked, entry: restore(story, data) }; }
    catch (error) { result[slot] = { stamp, locked, error: (error as Error).message }; }
  }
  return result;
}
export function summary(story: Story, frame: Frame) {
  const { prompt } = frame;
  if (prompt.kind === 'say') return { name: prompt.speaker ? story.manifest.actors[prompt.speaker].name : '旁白', text: prompt.text };
  return { name: prompt.kind === 'choice' ? '选择' : '结局', text: prompt.kind === 'wait' ? '' : prompt.text };
}
export function pathOf(inputs: Input[]) {
  return inputs.filter(item => item.option).map(item => `${item.node}/${item.option}`);
}
export function pathLabels(story: Story, inputs: Input[]) {
  return inputs.flatMap(input => {
    if (!input.option) return [];
    const step = story.steps[story.index.get(input.node)!];
    return step.op === 'choice' ? step.options.find(option => option.id === input.option)!.text : [];
  });
}
/** Keep distinct paths even where a later question or ending has the same node ID. */
export function milestone(run: Run) {
  return [...pathOf(run.inputs), run.frame.node].join('|');
}
export function milestones(story: Story, key: string) {
  const saved = read(key);
  const map = new Map<string, Run>();
  if (Array.isArray(saved)) for (const data of saved.slice(-100)) {
    try {
      const { run } = restore(story, data);
      if (run.frame.prompt.kind === 'choice' || run.frame.prompt.kind === 'end') map.set(milestone(run), run);
    } catch { /* Isolate bad checkpoints from other paths. */ }
  }
  return map;
}
/** One forward pass. Store frame annotations, replay the chosen prefix only on confirmation. */
export function history(story: Story, current: Run) {
  let run = startRun(story);
  const lines: { index: number; frame: Frame; selected?: string }[] = [];
  for (const [index, input] of current.inputs.entries()) {
    const { frame } = run;
    if (frame.prompt.kind !== 'wait') lines.push({ index, frame, selected: frame.prompt.kind === 'choice'
      ? frame.prompt.options.find(item => item.id === input.option)?.text : undefined });
    run = advance(story, run, input);
  }
  if (current.frame.prompt.kind !== 'wait') lines.push({ index: current.inputs.length, frame: current.frame });
  return lines.reverse();
}
/** Opt-in gallery for short demos. No calls to player persistence, even for the alternate endings. */
export function showcase(story: Story) {
  if (!story.manifest.showcase) return [];
  const frames = new Map<string, Run>();
  const queue = [startRun(story)];
  for (let i = 0; i < queue.length && i < 500; i++) {
    const run = queue[i], { node, prompt } = run.frame;
    if (prompt.kind === 'say' && !frames.has(node)) frames.set(node, run);
    if (prompt.kind === 'end') continue;
    const elapsed = prompt.kind === 'wait' ? prompt.ms : 0;
    const options = prompt.kind === 'choice' ? prompt.options.filter(option => !option.locked).map(option => option.id) : [undefined];
    for (const option of options) {
      try { queue.push(advance(story, run, { node, elapsed, option })); } catch { /* Skip invalid preview paths. */ }
    }
  }
  return [...frames.values()].sort((a, b) => story.index.get(a.frame.node)! - story.index.get(b.frame.node)!);
}
