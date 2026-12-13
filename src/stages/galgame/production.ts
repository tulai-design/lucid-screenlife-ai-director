import { z } from 'zod';
import type { ProductionArtifact } from '../../director/artifactProtocol.ts';
import type { ContractIssue } from '../../director/productionContract.ts';
import { ASSET_ID } from '../../director/projectAssets.ts';
import { candidateBeat, evidenceLayout, stageStepLocation, type StageStepEvidence } from '../../director/stageEvidence.ts';
import { builtins, SOUND_URLS } from './catalog.ts';
import { parseStory } from './engine/compile.ts';
import { id, instruction, manifestSchema, StoryError, type Manifest } from './engine/protocol.ts';
import { timingFields } from './engine/timeline.ts';
import { galgame } from './manifest.ts';

const projectSource = z.string().regex(new RegExp('^asset:' + ASSET_ID.source.slice(1)), '请使用项目素材 asset:UUID');
const header = (src: z.ZodString) => z.strictObject({
  op: z.literal('work'), title: manifestSchema.shape.title, actors: manifestSchema.shape.actors.default({}), theme: manifestSchema.shape.theme,
  weather: manifestSchema.shape.weather,
  assets: z.record(id, z.strictObject({ type: z.enum(['image', 'audio']), src })).default({}),
});
const work = header(projectSource);
const playbackWork = header(z.string().startsWith('blob:'));
const linear = ['bg.show', 'actor.show', 'actor.hide', 'audio.play', 'audio.stop', 'say', 'wait', 'end'] as const;
const commands = instruction.options.filter(option => linear.some(op => op === option.shape.op.value));
const say = instruction.options.find(option => option.shape.op.value === 'say')!.extend(timingFields);
export const operations = { ...Object.fromEntries(commands.map(option => [option.shape.op.value, option])), work, say };
const timing = z.strictObject(timingFields);
type Header = z.infer<typeof work>;
type Command = Extract<z.infer<typeof instruction>, { op: typeof linear[number] }> & z.infer<typeof timing>;
type Row = { line: number; raw: string; step: Header | Command };

/** Preserve physical line numbers across editing, validation and the VM. */
export function readProduction(script: string, resolved = false, partial = false) {
  const steps: Row[] = [], errors: { line: number; message: string }[] = [];
  const edits: Record<string, z.infer<typeof timing>> = Object.create(null);
  let info: Header | undefined;
  const fail = (line: number, message: string) => { errors.push({ line, message }); return ''; };
  const lines = script.split(/\r?\n/).map((raw, i) => {
    const line = i + 1;
    if (!raw.trim() || /^\s*(?:\/\/|#)/.test(raw)) return '';
    let value;
    try { value = JSON.parse(raw); } catch { return fail(line, '这一行不是有效的 JSON'); }
    if (!info) {
      const parsed = (resolved ? playbackWork : work).safeParse(value);
      if (!parsed.success) return fail(line, `首条指令需要 work 清单，${parsed.error.issues.map(e => `${e.path.join('.')} ${e.message}`).join('，')}`);
      info = parsed.data;
      for (const key of Object.keys(info.assets)) if (Object.prototype.hasOwnProperty.call(builtins, key)) fail(line, `资源 ${key} 与内置素材重名`);
      steps.push({ line, raw, step: info });
      return '';
    }
    if (!linear.some(op => op === value?.op)) return fail(line, `线性粗剪不支持 ${value?.op}，请明确唯一剧情路径`);
    if (typeof value.id !== 'string') return fail(line, '演出指令需要稳定的节点 ID');
    if (steps.at(-1)?.step.op === 'end') return fail(line, '片尾之后不能再有指令');
    steps.push({ line, raw, step: value });
    if (value.op !== 'say') return raw;
    const { durationMs, actionMs, holdMs, ...vm } = value;
    const edit = timing.safeParse({ durationMs, actionMs, holdMs });
    if (!edit.success) return fail(line, `无效的台词时序 ${edit.error.issues[0].path.join('.')}`);
    edits[vm.id] = Object.fromEntries(Object.entries(edit.data).filter(([, v]) => v !== undefined));
    return JSON.stringify(vm);
  });
  const entry = steps[1]?.step;
  let manifest: Manifest | undefined;
  if (!info || !entry || !('id' in entry)) {
    if (!errors.length) fail(steps[0]?.line ?? 1, '缺少作品清单或演出内容');
  } else if (!errors.length) {
    if (partial && steps.at(-1)?.step.op !== 'end') {
      const ids = new Set(steps.map(row => 'id' in row.step && row.step.id));
      let i = 0;
      while (ids.has(`partial.end${i}`)) i++;
      lines.push(JSON.stringify({ op: 'end', id: `partial.end${i}`, text: '片段结束' }));
    }
    const assets: Manifest['assets'] = { ...builtins };
    Object.entries(info.assets).forEach(([key, { type }], i) => {
      // Runtime replaces the placeholder hash with a digest of the resolved local file.
      assets[key] = { type, file: `project_${i}.${type === 'image' ? 'webp' : 'mp3'}`, sha256: '0'.repeat(64) };
    });
    try {
      const parsed = parseStory({ format: 'galgame-package/1', id: 'production', title: info.title, chapter: info.title, script: 'cut.jsonl',
        entry: entry.id, variables: {}, ...(info.weather && { weather: info.weather }), ...(info.theme && { theme: info.theme }), actors: info.actors, assets }, lines.join('\n'));
      manifest = parsed.manifest;
      for (const warning of parsed.warnings) fail(warning.line, warning.message);
      // Use exactly the same normalized strings for the editor, evidence and renderer.
      parsed.steps.forEach((step, i) => {
        const row = steps[i + 1];
        if (row) row.step = { ...step, ...edits[step.id] } as Command;
      });
      if (!steps.some(({ step }) => step.op === 'say' || step.op === 'wait')) fail(steps[0].line, '至少需要一句对白或一次停留');
    } catch (error) {
      if (!(error instanceof StoryError)) throw error;
      for (const issue of error.issues) if (issue.severity === 'error') {
        const row = steps.find(item => item.line === issue.line);
        const detail = issue.code === 'CUE' && row?.step.op === 'say' ? `，原句「${row.step.text}」` : '';
        fail(issue.file === 'manifest.json' ? steps[0].line : issue.line, `${issue.node ? `${issue.file} · ${issue.node} · ` : ''}${issue.message}${detail}`);
      }
    }
  }
  return { steps, errors, manifest, info, edits, script: lines.join('\n') };
}

function parseDirectorScript(script: string) {
  if (!script.trim()) return { steps: [], errors: [] };
  const { steps, errors } = readProduction(script);
  return { steps, errors };
}
function visitMedia(step: unknown, _reject: (issue: { target: string; message: string }) => void,
  visit: (record: Record<string, unknown>, key: string, ref: string, kind: 'image' | 'audio' | 'video') => void) {
  if (step && typeof step === 'object' && 'op' in step && step.op === 'work') {
    for (const asset of Object.values((step as Header).assets)) visit(asset, 'src', asset.src, asset.type);
  }
}
function resolveProjectAssets(script: string, urlFor: (id: string) => string | undefined) {
  const lines = script.split(/\r?\n/);
  const { info, steps } = readProduction(script);
  if (info) {
    for (const asset of Object.values(info.assets)) {
      const url = urlFor(asset.src.slice(6));
      if (!url) throw new Error(`缺少项目素材 ${asset.src}`);
      asset.src = url;
    }
    lines[steps[0].line - 1] = JSON.stringify(info);
  }
  return lines.join('\n');
}
function candidateIssues(script: string, manuscript: Extract<ProductionArtifact, { kind: 'manuscript' }>) {
  const { steps, errors } = parseDirectorScript(script);
  if (errors.length) return errors.slice(0, 30).map(({ line, message }): ContractIssue => ({
    code: 'INVALID_CONTRACT', path: ['candidate'], lines: { start: line, end: line }, message: message.slice(0, 500),
  }));
  const layout = evidenceLayout(script, steps);
  const groups = new Map<string, Row[]>();
  for (const row of steps) {
    const { sceneId, beatId } = candidateBeat(stageStepLocation(layout, row.line));
    const key = `${sceneId}/${beatId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const issues: ContractIssue[] = [];
  for (const scene of manuscript.body.scenes) for (const beat of scene.beats) {
    const key = `${scene.id}/${beat.id}`;
    const rows = groups.get(key) ?? [];
    function report(message: string) {
      const line = rows[0]?.line;
      issues.push({ code: 'INVALID_CONTRACT', path: ['candidate', key], scene: { sceneId: scene.id, beatId: beat.id },
        ...(line && { lines: { start: line, end: line } }), message: `${key} ${message}`.slice(0, 500) });
    }
    const actions = new Set<string>();
    const displays: { delivery: string; text: string; actor?: string }[] = [];
    for (const { step } of rows) {
      if (step.op === 'actor.show' || step.op === 'bg.show') actions.add('image');
      if (step.op === 'audio.play') actions.add(step.track === 'se' ? 'sound_effect' : 'audio');
      if (step.op !== 'say') continue;
      if (step.voice) actions.add('audio');
      if (step.direction?.cues?.some(c => c.sound)) actions.add('sound_effect');
      displays.push({ delivery: step.actor ? 'spoken' : 'narration', text: step.text, actor: step.actor });
      if (step.direction?.prop) displays.push({ delivery: 'onscreen', text: step.direction.prop.body });
    }
    if (!rows.some(r => !['work', 'end'].includes(r.step.op))) report('缺少演出');
    for (const action of beat.requires ?? []) if (!actions.has(action)) report(`缺少 ${action}`);
    let next = 0;
    for (const d of beat.dialogue) {
      const index = displays.findIndex((item, i) => i >= next && item.delivery === d.delivery && item.text === d.text.trim() && (!item.actor || item.actor === d.characterId));
      if (index < 0) report(`请按原稿顺序还原 ${d.characterId} 的「${d.text}」`);
      else next = index + 1;
    }
  }
  return issues.slice(0, 30);
}
/** Only authored sounds count here. Device read-aloud belongs to rehearsal. */
function audioSummary(script: string) {
  const { steps, errors } = readProduction(script);
  if (errors.length) return;
  let lines = 0, voiced = 0;
  const tracks = new Set<string>();
  const cues: string[] = [], unvoiced: string[] = [];
  for (const { step, line } of steps) {
    if (step.op === 'audio.play') tracks.add({ bgm: '配乐', bgs: '环境声', se: '音效' }[step.track]);
    if (step.op !== 'say') continue;
    lines++;
    const location = `第 ${line} 行 ${step.id}`;
    if (step.voice) voiced++;
    else unvoiced.push(`${location} · ${step.actor ?? '旁白'}「${step.text}」`);
    const { prop, draft, audio, framing, cues: inline = [] } = step.direction ?? {};
    if (inline.some(c => c.sound) || audio === 'heartbeat' || audio === 'ringing') tracks.add('音效');
    const screen = [
      prop && `屏幕「${prop.title}」${prop.body}`, draft && `删去「${draft}」后显示「${step.text}」`,
      framing === 'camera' && `监控画面「${step.text}」`,
      ...inline.filter(c => c.ruby).map(c => `「${c.phrase}」的旁注「${c.ruby}」`),
    ].filter(Boolean);
    if (screen.length) cues.push(`${location} · ${screen.join(' · ')}`);
  }
  const coverage = voiced ? `${lines} 句中 ${voiced} 句有配音` : tracks.size ? `无配音，仅含${[...tracks].join('、')}` : '未编排声音';
  return { lines, voiced, hasSound: tracks.size > 0 || voiced > 0, coverage, cues, unvoiced };
}

export const galgameProduction = {
  audioSummary,
  ...galgame, parseDirectorScript, visitMedia, resolveProjectAssets, candidateIssues, SOUND_URLS,
  dialoguePause: { op: 'say', field: 'holdMs' } as const,
  describeCue(script: string, line: number) {
    const { info, steps } = readProduction(script);
    const step = steps.find(row => row.line === line)?.step;
    if (!info || !step || (step.op !== 'say' && step.op !== 'wait')) return;
    const loc = stageStepLocation(evidenceLayout(script, steps), line);
    if (!loc.beatId) return;
    const quote = step.op === 'wait' ? `停留 ${step.ms} 毫秒` : `${step.actor ? info.actors[step.actor]?.name : '旁白'}「${step.text}」`;
    return `${loc.sceneId} / ${loc.beatId} · 节点 ${step.id} · ${quote}`;
  },
  SCRIPT_MEDIA_FIELDS: ['src'], BUILTIN_SOUND_IDS: Object.keys(SOUND_URLS),
  referencedAssets(script: string) { return [...new Set(Object.values(readProduction(script).info?.assets ?? {}).map(a => a.src.slice(6)))]; },
  isBundledMedia(path: string) { return Object.values(SOUND_URLS).includes(path); },
  serializeJsonl(steps: readonly unknown[]) { return steps.map(step => JSON.stringify(step)).join('\n'); },
  editorFields(step: { op: string }) {
    return { selectableTarget: false, target: '', durationKey: step.op === 'say' ? 'durationMs' : step.op === 'wait' ? 'ms' : null, editableZoom: false } as const;
  },
  review: { hasReading: (step: StageStepEvidence) => step.op === 'say', hasCameraMotion: () => false, hasInterfaceSound: () => false, continuesReading: () => false },
};
