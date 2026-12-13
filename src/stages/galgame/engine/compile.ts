import { hashContract } from '../../../utils/contractHash.ts';
import { instruction, manifestSchema, StoryError, type Diagnostic, type Source, type Step, type Story } from './protocol.ts';

const header = { file: 'manifest.json', line: 1 };
const has = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
export const interpolation = /\{\{([a-zA-Z][\w.-]*)\}\}/g;

function visit(graph: number[][], starts: number[]) {
  const seen = new Set<number>();
  const stack = [...starts];
  while (stack.length) {
    const i = stack.pop()!;
    if (seen.has(i)) continue;
    seen.add(i);
    stack.push(...graph[i]);
  }
  return seen;
}

/** The index, flow graph and diagnostics are all derived from the same JSONL. */
export async function compileStory(input: unknown, script: string): Promise<Story> {
  const story = parseStory(input, script);
  return { ...story, digest: await hashContract({ manifest: story.manifest, script }) };
}

export function parseStory(input: unknown, script: string): Omit<Story, 'digest'> {
  const parsed = manifestSchema.safeParse(input);
  if (!parsed.success) throw new StoryError(parsed.error.issues.map(issue => ({ ...header, code: 'MANIFEST', severity: 'error',
    message: `${issue.path.join('.')} ${issue.message}` })));
  const manifest = parsed.data;
  const issues: Diagnostic[] = [];
  const report = (at: Source, code: string, message: string, severity: Diagnostic['severity'] = 'error') => {
    issues.push({ ...at, code, message, severity });
  };
  function checkErrors() { if (issues.some(issue => issue.severity === 'error')) throw new StoryError(issues); }
  function asset(at: Source, key: string, type: 'audio' | 'image') {
    if (manifest.assets[key]?.type !== type) report(at, 'ASSET', `缺少${type === 'audio' ? '音频' : '图片'}资源 ${key}`);
  }
  for (const [key, item] of Object.entries(manifest.assets)) {
    if ((item.type === 'image') !== /\.(webp|png|jpg)$/.test(item.file)) report(header, 'ASSET_TYPE', `资源 ${key} 文件类型不符`);
  }
  for (const [key, actor] of Object.entries(manifest.actors)) {
    if (!has(actor.expressions, actor.default)) report(header, 'EXPRESSION', `角色 ${key} 缺少默认表情`);
    for (const ref of Object.values(actor.expressions)) asset(header, ref, 'image');
  }
  const index = new Map<string, number>();
  const steps: Step[] = [], locations: Source[] = [];
  if (script.length > 2_000_000) throw new StoryError([{ file: manifest.script, line: 1, severity: 'error', code: 'SIZE', message: '剧本过长' }]);
  for (const [n, raw] of script.split(/\r?\n/).entries()) {
    if (!raw.trim() || raw.trimStart().startsWith('//')) continue;
    const at: Source = { file: manifest.script, line: n + 1 };
    let data: unknown;
    try { data = JSON.parse(raw); } catch { report(at, 'JSON', '这一行不是有效的 JSON'); continue; }
    const result = instruction.safeParse(data);
    if (!result.success) {
      for (const issue of result.error.issues) report(at, 'INSTRUCTION', `${issue.path.join('.')} ${issue.message}`);
      continue;
    }
    const step = result.data;
    at.node = step.id;
    if (index.has(step.id)) report(at, 'DUPLICATE', `节点 ${step.id} 重复`);
    index.set(step.id, steps.length);
    steps.push(step);
    locations.push(at);
  }
  if (manifest.afterEnding) {
    const { ending, background } = manifest.afterEnding;
    asset(header, background, 'image');
    if (steps[index.get(ending) ?? -1]?.op !== 'end') report(header, 'ENDING', `标题变体引用了无效结局 ${ending}`);
  }
  if (!index.has(manifest.entry)) report(header, 'ENTRY', `找不到入口 ${manifest.entry}`);
  checkErrors();
  const endings: number[] = [];
  const edges = steps.map((step, i) => {
    const at = locations[i];
    function variable(key: string, value?: unknown, numeric = false) {
      const declared = manifest.variables[key];
      if (!has(manifest.variables, key)) report(at, 'VARIABLE', `未声明变量 ${key}`);
      else if ((value !== undefined && typeof value !== typeof declared) || (numeric && typeof declared !== 'number')) {
        report(at, 'TYPE', `变量 ${key} 类型与操作不符`);
      }
    }
    function checkText(text: string) {
      for (const match of text.matchAll(interpolation)) variable(match[1]);
      if (/[{}]{2}/.test(text.replace(interpolation, ''))) report(at, 'INTERPOLATION', '变量插值格式应为 {{变量名}}');
    }
    const targets: number[] = [];
    if ('text' in step) checkText(step.text);
    if ('actor' in step && step.actor) {
      if (!has(manifest.actors, step.actor)) report(at, 'ACTOR', `未知角色 ${step.actor}`);
      else if (step.op === 'actor.show' && step.expression && !has(manifest.actors[step.actor].expressions, step.expression)) {
        report(at, 'EXPRESSION', `缺少表情 ${step.expression}，预览使用默认表情`, 'warning');
      }
    }
    if ('asset' in step) asset(at, step.asset, step.op === 'bg.show' ? 'image' : 'audio');
    if (step.op === 'say') {
      if ((step.direction?.transition === 'rule') !== !!step.direction?.mask) report(at, 'MASK', '灰度遮罩转场需要同时指定 rule 和 mask');
      if (step.direction?.mask) asset(at, step.direction.mask, 'image');
      if (step.voice) asset(at, step.voice, 'audio');
      const target = step.direction?.target ?? step.actor;
      if (target && !has(manifest.actors, target)) report(at, 'ACTOR', `未知演出对象 ${target}`);
      let from = 0;
      const literal = step.text.replace(interpolation, '\0');
      for (const cue of step.direction?.cues ?? []) {
        if (cue.sound) asset(at, cue.sound, 'audio');
        if (cue.expression && (!target || !manifest.actors[target] || !has(manifest.actors[target].expressions, cue.expression))) {
          report(at, 'CUE', `句中表情需要指定角色和有效差分 ${cue.expression}`);
        }
        const atPhrase = literal.indexOf(cue.phrase, from);
        if (atPhrase < 0) report(at, 'CUE', `找不到顺序匹配的台词片段「${cue.phrase}」`);
        else from = atPhrase + cue.phrase.length;
      }
    }
    if (step.op === 'set' || step.op === 'add') variable(step.variable, step.value, step.op === 'add');
    if (step.op === 'end') endings.push(i);
    if (step.op === 'choice' && step.timer && !step.options.some(option => option.id === step.timer?.fallback && !option.when)) {
      report(at, 'TIMER', '倒计时的默认选项必须存在且无条件可选');
    }
    if (step.op === 'choice' || step.op === 'jump') {
      const ids = new Set<string>();
      for (const branch of step.op === 'jump' ? [step] : step.options) {
        if (ids.has(branch.id)) report(at, 'DUPLICATE', `选项 ${branch.id} 重复`);
        ids.add(branch.id);
        if ('text' in branch) checkText(branch.text);
        if (branch.when) variable(branch.when.variable, branch.when.value, !['eq', 'ne'].includes(branch.when.test));
        const to = index.get(branch.target);
        if (to === undefined) report(at, 'TARGET', `找不到跳转目标 ${branch.target}`);
        else targets.push(to);
      }
    }
    if (step.op !== 'choice' && step.op !== 'end' && (step.op !== 'jump' || step.when)) {
      if (i + 1 === steps.length) report(at, 'FALLTHROUGH', '剧情末尾需要结局或明确跳转');
      else targets.push(i + 1);
    }
    return targets;
  });
  checkErrors();
  const reverse = steps.map((): number[] => []);
  edges.forEach((targets, i) => targets.forEach(target => reverse[target].push(i)));
  const reachable = visit(edges, [index.get(manifest.entry)!]);
  const canEnd = visit(reverse, endings);
  for (const [i, at] of locations.entries()) {
    if (!reachable.has(i)) report(at, 'UNREACHABLE', '从入口不可达', 'warning');
    else if (!canEnd.has(i) && edges[i].some(to => to <= i)) report(at, 'NO_EXIT', '此处存在没有结局出口的循环');
  }
  checkErrors();
  return { manifest, steps, locations, index, edges, warnings: issues };
}
