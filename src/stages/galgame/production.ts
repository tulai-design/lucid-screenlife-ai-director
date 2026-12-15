import type { DubbingAdapter, VoiceLine } from '../../director/speech.ts';
import { z } from 'zod';
import type { ProductionArtifact } from '../../director/artifactProtocol.ts';
import type { ContractIssue } from '../../director/productionContract.ts';
import { ASSET_ID } from '../../director/projectAssets.ts';
import { candidateBeat, evidenceLayout, stageStepLocation, type StageStepEvidence } from '../../director/stageEvidence.ts';
import { builtins, bundledUrl, SOUND_URLS } from './catalog.ts';
import { parseStory } from './engine/compile.ts';
import { id, instruction, manifestSchema, StoryError, type Manifest } from './engine/protocol.ts';
import { revealTimes, typeset, typingCues } from './engine/typeset.ts';
import { timingFields } from './engine/timeline.ts';
import { isReplayMedia } from '../../portfolio/publication.ts';
import { galgame } from './manifest.ts';

const projectSource = z.string().regex(new RegExp('^asset:' + ASSET_ID.source.slice(1)), '请使用项目素材 asset:UUID');
const header = (src: z.ZodString) => z.strictObject({
  op: z.literal('work'), title: manifestSchema.shape.title, actors: manifestSchema.shape.actors.default({}), theme: manifestSchema.shape.theme,
  weather: manifestSchema.shape.weather, typingSound: manifestSchema.shape.typingSound,
  assets: z.record(id, z.strictObject({ type: z.enum(['image', 'audio']), src })).default({}),
});
const work = header(projectSource);
const playbackWork = header(z.string().startsWith('blob:'));
const publishedWork = header(z.string()).refine(info =>
  Object.values(info.assets).every(asset => isReplayMedia(asset.src, asset.type)), '回放素材地址或类型无效');
const linear = ['bg.show', 'actor.show', 'actor.hide', 'audio.play', 'audio.stop', 'say', 'wait', 'end'] as const;
const commands = instruction.options.filter(option => linear.some(op => op === option.shape.op.value));
const say = instruction.options.find(option => option.shape.op.value === 'say')!.extend(timingFields);
export const operations = { ...Object.fromEntries(commands.map(option => [option.shape.op.value, option])), work, say };
const timing = z.strictObject(timingFields);
type Header = z.infer<typeof work>;
type Command = Extract<z.infer<typeof instruction>, { op: typeof linear[number] }> & z.infer<typeof timing>;
type Row = { line: number; raw: string; step: Header | Command };

/** Preserve physical line numbers across editing, validation and the VM. */
export function readProduction(script: string, source: 'draft' | 'local' | 'replay' = 'draft', partial = false) {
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
      const parsed = ({ draft: work, local: playbackWork, replay: publishedWork }[source]).safeParse(value);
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
    if (typeof value.voice === 'string' && Object.prototype.hasOwnProperty.call(SOUND_URLS, value.voice)) return fail(line, `内置音效 ${value.voice} 不能用作对白配音，请用项目录音或省略 voice`);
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
        entry: entry.id, variables: {}, ...(info.typingSound !== undefined && { typingSound: info.typingSound }), ...(info.weather && { weather: info.weather }), ...(info.theme && { theme: info.theme }), actors: info.actors, assets }, lines.join('\n'));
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

function mediaUsage(info: Header, steps: Row[]) {
  const usage = new Map<string, { id: string; assetId?: string; type: 'image' | 'audio'; lines: number[] }>();
  for (const [id, asset] of Object.entries(info.assets)) usage.set(id, { id, assetId: asset.src.slice(6), type: asset.type, lines: [] });
  for (const { step, line } of steps) {
    function use(id?: string) {
      if (!id) return;
      if (!usage.has(id)) usage.set(id, { id, type: builtins[id as keyof typeof builtins].type, lines: [] });
      const lines = usage.get(id)!.lines;
      if (lines.at(-1) !== line) lines.push(line);
    }
    if ('asset' in step) use(step.asset);
    if (step.op === 'actor.show') {
      const actor = info.actors[step.actor];
      use(actor.expressions[step.expression ?? actor.default]);
    }
    if (step.op !== 'say') continue;
    use(step.voice);
    use(step.direction?.mask);
    const actor = step.direction?.target ?? step.actor;
    for (const cue of step.direction?.cues ?? []) {
      use(cue.sound);
      if (actor && cue.expression) use(info.actors[actor].expressions[cue.expression]);
    }
  }
  return [...usage.values()];
}

// Count rendered portraits, including aliases for the same project image. Shared art can be intentional.
function portraitNote(info: Header, steps: Row[]) {
  const used = new Map<string, Set<string>>();
  function show(actor: string, expression?: string) {
    const profile = info.actors[actor];
    const image = profile.expressions[expression ?? profile.default];
    const key = info.assets[image]?.src ?? image;
    const actors = used.get(key) ?? new Set<string>();
    actors.add(actor);
    used.set(key, actors);
  }
  for (const { step } of steps) {
    if (step.op === 'actor.show') show(step.actor, step.expression);
    if (step.op !== 'say') continue;
    const actor = step.direction?.target ?? step.actor;
    if (actor) for (const cue of step.direction?.cues ?? []) if (cue.expression) show(actor, cue.expression);
  }
  const shared = [...used.values()].find(group => group.size > 1);
  if (shared) return `${[...shared].map(actor => info.actors[actor].name).join('、')}使用了同一张立绘，请核对`;
}

function assetNote(info: Header, steps: Row[]) {
  const pending = mediaUsage(info, steps).filter(item => !item.lines.length).map(item => item.id);
  const unused = pending.length && `${pending.length} 项素材已登记但未调用（${pending.slice(0, 6).join('、')}${pending.length > 6 ? '等' : ''}）`;
  return [unused, portraitNote(info, steps)].filter(Boolean).join(' · ') || undefined;
}

const dubbing: DubbingAdapter = {
  read(script) {
    const { info, errors, steps } = readProduction(script);
    if (!info || errors.length) return { lines: [], usage: [], error: errors.length && script.trim() ? `第 ${errors[0].line} 行 · ${errors[0].message}` : '本集还没有剧本，可先自由合成。' };
    const lines: VoiceLine[] = [];
    for (const { step, line } of steps) if (step.op === 'say') {
      const { id: node, text, voice } = step;
      lines.push({ node, line, text, actor: step.actor ?? '@narrator', speaker: step.actor ? info.actors[step.actor].name : '旁白', voice,
        assetId: voice && info.assets[voice]?.src.slice(6) });
    }
    return { lines, usage: mediaUsage(info, steps), visualNote: portraitNote(info, steps) };
  },
  bind(script, node, take) {
    const { steps, info, errors } = readProduction(script);
    const row = steps.find(({ step }) => step.op === 'say' && step.id === node);
    if (!row || !info || errors.length) throw new Error('台词已变动，请重新检查本集');
    const lines = script.split('\n');
    const work = JSON.parse(steps[0].raw);
    const say = JSON.parse(row.raw);
    const old = say.voice;
    if (take) {
      if (!ASSET_ID.test(take.assetId) || !Number.isSafeInteger(take.durationMs) || take.durationMs <= 0) throw new Error('录音或时长无效');
      const src = 'asset:' + take.assetId;
      const existing = Object.keys(info.assets).find(id => info.assets[id].type === 'audio' && info.assets[id].src === src);
      const key = existing ?? `dub.${take.assetId}`;
      if (!existing && info.assets[key]) throw new Error('配音素材标识已被占用');
      (work.assets ??= {})[key] = { type: 'audio', src };
      say.voice = key;
      if (say.durationMs !== undefined && say.durationMs < take.durationMs) say.durationMs = take.durationMs;
    } else delete say.voice;
    if (old && old !== say.voice && old === 'dub.' + info.assets[old]?.src.slice(6) &&
        !mediaUsage(info, steps).find(item => item.id === old)?.lines.some(line => line !== row.line) &&
        !say.direction?.cues?.some((cue: { sound?: string }) => cue.sound === old)) delete work.assets[old];
    function replace(line: number, value: unknown) {
      lines[line - 1] = lines[line - 1].replace(lines[line - 1].trim(), () => JSON.stringify(value));
    }
    if (JSON.stringify(work.assets) !== JSON.stringify(JSON.parse(steps[0].raw).assets)) replace(steps[0].line, work);
    if (old !== say.voice || say.durationMs !== JSON.parse(row.raw).durationMs) replace(row.line, say);
    const next = lines.join('\n');
    const error = readProduction(next).errors[0];
    if (error) throw new Error(error.message);
    return next;
  },
};

function parseDirectorScript(script: string) {
  if (!script.trim()) return { steps: [], errors: [] };
  const { steps, errors, info } = readProduction(script);
  const note = info && !errors.length && assetNote(info, steps);
  return { steps, errors, ...(note && { productionNote: note }) };
}
// Keep the public package independent of unused takes, alternative art and off-screen cast.
function parsePublicationScript(script: string) {
  const { info, steps, errors } = readProduction(script);
  if (!info || errors.length) return { steps, errors };
  const used = new Set(mediaUsage(info, steps).filter(item => item.lines.length).map(item => item.id));
  const cast = new Set<string>();
  for (const { step } of steps) {
    if ('actor' in step && step.actor) cast.add(step.actor);
    if (step.op === 'say' && step.direction?.target) cast.add(step.direction.target);
  }
  for (const [id, actor] of Object.entries(info.actors)) {
    if (!cast.has(id)) { delete info.actors[id]; continue; }
    const rendered = Object.entries(actor.expressions).filter(([, image]) => used.has(image));
    // A speaker without an on-screen portrait still requires a valid default in the VM.
    if (!rendered.length) rendered.push([actor.default, actor.expressions[actor.default]]);
    actor.expressions = Object.fromEntries(rendered);
    if (!Object.prototype.hasOwnProperty.call(actor.expressions, actor.default)) actor.default = rendered[0][0];
    used.add(actor.expressions[actor.default]);
  }
  for (const id of Object.keys(info.assets)) if (!used.has(id)) delete info.assets[id];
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
  // Walk physical script order, not manuscript order. Beat markers never reset the VM.
  const groups = new Map<string, Row[]>();
  const visible = new Map<string, Set<string>>();
  const cast = new Map<string, string>();
  const loops = new Set<string>();
  let background = false;
  for (const row of steps) {
    const { sceneId, beatId } = candidateBeat(stageStepLocation(layout, row.line));
    const key = `${sceneId}/${beatId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
    const { step } = row;
    if (step.op === 'bg.show') background = true;
    if (step.op === 'actor.show' || step.op === 'actor.hide') {
      for (const [slot, actor] of cast) if (actor === step.actor) cast.delete(slot);
      if (step.op === 'actor.show') cast.set(step.slot, step.actor);
    }
    if (step.op === 'audio.play' && step.track !== 'se') loops.add(step.track);
    if (step.op === 'audio.stop') loops.delete(step.track);
    // Only blocking frames expose the resulting state, after any hides/stops in the batch.
    if (step.op === 'say' || step.op === 'wait') {
      const actions = visible.get(key) ?? new Set<string>();
      if (background || cast.size) actions.add('image');
      if (loops.size) actions.add('audio');
      visible.set(key, actions);
    }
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
    const actions = visible.get(key) ?? new Set<string>();
    const displays: { delivery: string; text: string; actor?: string }[] = [];
    for (const { step } of rows) {
      if (step.op === 'audio.play' && step.track === 'se') actions.add('sound_effect');
      if (step.op !== 'say') continue;
      if (!step.actor && /^(?:制作(?:说明|备注)|素材(?:缺失|占位)|待补(?:背景|立绘|配音)|(?:日景|夜景)?(?:背景图?|立绘|配音|素材)缺失)(?:[。！!：:].*)?$/.test(step.text.trim()) &&
          !beat.dialogue.some(item => item.text.trim() === step.text)) report('请把缺失素材和制作说明写入交付备注，不能作为旁白播放');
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
  const { steps, errors, info } = readProduction(script);
  if (errors.length || !info) return;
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
    if (info.typingSound && !step.direction?.muteTyping && !tracks.has('打字音')) {
      const line = typeset(step.text, step.direction);
      if (typingCues(line, revealTimes(line)).length) tracks.add('打字音');
    }
    if (inline.some(c => c.sound) || audio === 'heartbeat' || audio === 'ringing') tracks.add('音效');
    const screen = [
      prop && `屏幕「${prop.title}」${prop.body}`, draft && `删去「${draft}」后显示「${step.text}」`,
      framing === 'camera' && `监控画面「${step.text}」`,
      ...inline.filter(c => c.ruby).map(c => `「${c.phrase}」的旁注「${c.ruby}」`),
    ].filter(Boolean);
    if (screen.length) cues.push(`${location} · ${screen.join(' · ')}`);
  }
  const coverage = voiced ? `${lines} 句中 ${voiced} 句有配音` : tracks.size ? `无配音，仅含${[...tracks].join('、')}` : '未编排声音';
  return { lines, voiced, typingSound: !!info.typingSound, hasSound: tracks.size > 0 || voiced > 0, coverage, cues, unvoiced };
}

export const galgameProduction = {
  dubbing,
  audioSummary,
  setTypingSound(script: string, enabled: boolean) {
    const { steps, errors } = readProduction(script);
    if (errors.length || !steps.length) return script;
    const lines = script.split('\n');
    const i = steps[0].line - 1;
    const header = JSON.parse(lines[i]);
    if (!!header.typingSound === enabled) return script;
    if (enabled) header.typingSound = true;
    else delete header.typingSound;
    lines[i] = lines[i].replace(lines[i].trim(), () => JSON.stringify(header));
    return lines.join('\n');
  },
  ...galgame, parseDirectorScript, parsePublicationScript, visitMedia, resolveProjectAssets, candidateIssues, SOUND_URLS,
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
  // A work can register many portraits before its first background. Use the actual opening shot.
  episodeStill(script: string) {
    const { info, steps } = readProduction(script);
    for (const { step } of steps) {
      if (step.op !== 'bg.show' || typeof step.asset !== 'string') continue;
      const image = info?.assets[step.asset];
      if (image?.type === 'image') return { ref: image.src };
      const builtin = builtins[step.asset as keyof typeof builtins];
      if (builtin?.type === 'image') return { url: bundledUrl(builtin.file) };
    }
  },
  referencedAssets(script: string) { return [...new Set(Object.values(readProduction(script).info?.assets ?? {}).map(a => a.src.slice(6)))]; },
  isBundledMedia(path: string) { return Object.values(SOUND_URLS).includes(path); },
  serializeJsonl(steps: readonly unknown[]) { return steps.map(step => JSON.stringify(step)).join('\n'); },
  editorFields(step: { op: string }) {
    return { selectableTarget: false, target: '', durationKey: step.op === 'say' ? 'durationMs' : step.op === 'wait' ? 'ms' : null, editableZoom: false } as const;
  },
  review: { hasReading: (step: StageStepEvidence) => step.op === 'say', hasCameraMotion: () => false, hasInterfaceSound: () => false, continuesReading: () => false },
};
