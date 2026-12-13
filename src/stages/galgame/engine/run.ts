import { z } from 'zod';
import { canonicalJson } from '../../../utils/contractHash.ts';
import { ENGINE, id, StoryError, type Direction, type Condition, type Story, type Variables } from './protocol.ts';
import { interpolation } from './compile.ts';

type Slot = 'left' | 'center' | 'right';
export type Loop = 'bgm' | 'bgs';
export interface World {
  background?: string;
  actors: Partial<Record<Slot, { actor: string; image: string }>>;
  loops: Partial<Record<Loop, { asset: string; since: number }>>;
  variables: Variables;
}
type Option = { id: string; text: string; locked?: string };
export type Prompt =
  | { kind: 'say'; text: string; speaker?: string; voice?: string; direction?: Direction }
  | { kind: 'choice'; text: string; options: Option[]; timer?: { ms: number; fallback: string } }
  | { kind: 'wait'; ms: number }
  | { kind: 'end'; text: string };
const inputSchema = z.strictObject({ node: id, option: id.optional(), elapsed: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) });
export type Input = z.infer<typeof inputSchema>;
export interface Frame {
  node: string;
  prompt: Prompt;
  world: World;
  time: number;
  sounds: string[];
  visited: string[];
}
export interface Run { digest: string; frame: Frame; inputs: Input[]; count: number }
const MAX_STEPS = 30000;
const MAX_INPUTS = 3000;
function matches(variables: Variables, { variable, test, value }: Condition) {
  const current = variables[variable];
  switch (test) {
    case 'eq': return current === value;
    case 'ne': return current !== value;
    case 'gt': return current > value;
    case 'lt': return current < value;
    case 'gte': return current >= value;
    case 'lte': return current <= value;
  }
}
function fail(story: Story, i: number, code: string, message: string): never {
  throw new StoryError([{ ...story.locations[i], code, message, severity: 'error' }]);
}
function execute(story: Story, start: number, world: World, time: number, count: number): Frame {
  const visited: string[] = [], sounds: string[] = [];
  const format = (text: string) => text.replace(interpolation, (_, key) => String(world.variables[key]));
  for (let i = start; ; ) {
    const step = story.steps[i];
    if (visited.length >= 2048 || count + visited.length >= MAX_STEPS) fail(story, i, 'BUDGET', '执行步数超出预算，请检查循环');
    visited.push(step.id);
    const frame = (prompt: Prompt): Frame => ({ node: step.id, prompt, world, time, sounds, visited });
    switch (step.op) {
      case 'label': break;
      case 'set': world.variables[step.variable] = step.value; break;
      case 'add': {
        const result = Number(world.variables[step.variable]) + step.value;
        if (!Number.isFinite(result)) fail(story, i, 'OVERFLOW', '数值越界');
        world.variables[step.variable] = result;
        break;
      }
      case 'jump':
        if (!step.when || matches(world.variables, step.when)) { i = story.index.get(step.target)!; continue; }
        break;
      case 'bg.show': world.background = step.asset; break;
      case 'actor.show': case 'actor.hide': {
        for (const slot of Object.keys(world.actors) as Slot[]) {
          if (world.actors[slot]?.actor === step.actor) delete world.actors[slot];
        }
        if (step.op === 'actor.show') {
          const actor = story.manifest.actors[step.actor];
          const image = actor.expressions[step.expression ?? actor.default];
          world.actors[step.slot] = { actor: step.actor, image: typeof image === 'string' ? image : actor.expressions[actor.default] };
        }
        break;
      }
      case 'audio.play':
        if (step.track === 'se') sounds.push(step.asset);
        else world.loops[step.track] = { asset: step.asset, since: time };
        break;
      case 'audio.stop': delete world.loops[step.track]; break;
      case 'say': return frame({ kind: 'say', text: format(step.text), speaker: step.actor, voice: step.voice, direction: step.direction });
      case 'wait': return frame({ kind: 'wait', ms: step.ms });
      case 'choice': {
        const options: Option[] = [];
        for (const item of step.options) {
          const enabled = !item.when || matches(world.variables, item.when);
          if (enabled || item.locked) options.push({ id: item.id, text: format(item.text), locked: enabled ? undefined : item.locked });
        }
        if (!options.some(option => !option.locked)) fail(story, i, 'NO_CHOICE', '当前状态下没有可用的选项');
        return frame({ kind: 'choice', text: format(step.text), options, timer: step.timer });
      }
      case 'end': return frame({ kind: 'end', text: format(step.text) });
    }
    i++;
  }
}
export function startRun(story: Story): Run {
  const { entry, variables } = story.manifest;
  const frame = execute(story, story.index.get(entry)!, { variables: { ...variables }, actors: {}, loops: {} }, 0, 0);
  return { digest: story.digest, frame, inputs: [], count: frame.visited.length };
}

/** No wall clock, DOM, audio handles or external state. The input carries logical time. */
export function advance(story: Story, run: Run, input: Input): Run {
  if (story.digest !== run.digest) throw new Error('执行记录与作品版本不一致');
  const { node, prompt, world, time } = run.frame;
  const i = story.index.get(node)!;
  if (run.inputs.length >= MAX_INPUTS) fail(story, i, 'BUDGET', '交互次数超出预算');
  if (input.node !== node || !inputSchema.safeParse(input).success || !Number.isSafeInteger(time + input.elapsed)) fail(story, i, 'INPUT', '输入与当前节点或时间不符');
  if (prompt.kind === 'end') fail(story, i, 'ENDED', '已经到达结局');
  let next = i + 1;
  if (prompt.kind === 'choice') {
    if (prompt.timer && input.elapsed >= prompt.timer.ms) {
      if (input.option && input.option !== prompt.timer.fallback) fail(story, i, 'TIMER', '超过时限只能执行默认选项');
      input = { ...input, option: prompt.timer.fallback };
    }
    const step = story.steps[i];
    const option = step.op === 'choice' && step.options.find(item => item.id === input.option);
    if (!option || !prompt.options.some(item => item.id === input.option && !item.locked)) fail(story, i, 'OPTION', '选项不存在、隐藏或未解锁');
    next = story.index.get(option.target)!;
  } else if (input.option !== undefined || (prompt.kind === 'wait' && input.elapsed < prompt.ms)) {
    fail(story, i, 'INPUT', '当前节点不接受该操作');
  }
  const frame = execute(story, next, structuredClone(world), time + input.elapsed, run.count);
  return { digest: story.digest, frame, inputs: [...run.inputs, input], count: run.count + frame.visited.length };
}

export function replay(story: Story, inputs: Input[]) {
  return inputs.reduce((run, input) => advance(story, run, input), startRun(story));
}
export function rollback(story: Story, run: Run) {
  if (story.digest !== run.digest) throw new Error('执行记录与作品版本不一致');
  let length = run.inputs.length - 1;
  while (length >= 0 && story.steps[story.index.get(run.inputs[length].node)!].op === 'wait') length--;
  return length < 0 ? run : replay(story, run.inputs.slice(0, length));
}
const saveSchema = z.strictObject({ engine: z.literal(ENGINE), work: id, digest: z.string(),
  node: id, inputs: z.array(inputSchema).max(MAX_INPUTS), time: z.number().int().nonnegative(), world: z.json() });
export function snapshot(story: Story, run: Run, elapsed = 0) {
  const { node, world, time, prompt } = run.frame;
  if (story.digest !== run.digest) throw new Error('执行记录与作品版本不一致');
  if (elapsed < 0 || !Number.isSafeInteger(time + elapsed)) throw new Error('存档时间无效');
  if (prompt.kind === 'wait') throw new Error('请在对白、选项或结局处保存');
  return { engine: ENGINE, work: story.manifest.id, digest: story.digest, node, world: structuredClone(world),
    inputs: structuredClone(run.inputs), time: time + elapsed };
}
export function restore(story: Story, raw: unknown): { run: Run; elapsed: number } {
  const parsed = saveSchema.safeParse(raw);
  if (!parsed.success) throw new Error('存档格式或引擎版本不匹配');
  const save = parsed.data;
  if (save.digest !== story.digest || save.work !== story.manifest.id) throw new Error('存档与当前作品版本不匹配');
  // Reconstruct through legal transitions. Never install a modified save as live VM state.
  const run = replay(story, save.inputs);
  if (run.frame.prompt.kind === 'wait' || run.frame.node !== save.node || save.time < run.frame.time ||
      canonicalJson(run.frame.world) !== canonicalJson(save.world)) throw new Error('存档与路线不一致');
  return { run, elapsed: save.time - run.frame.time };
}
