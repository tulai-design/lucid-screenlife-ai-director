import { runtimeObservationSchema } from './runtimeObservation.ts';
import { z } from 'zod';
import { sceneMarkers } from './scriptScenes.ts';
import { contentHashSchema, framingSchema, msSchema, rectSchema, textSchema } from './productionContract.ts';

export const STAGE_EVIDENCE_VERSION = 'lucid-stage-evidence/2' as const;
export const STAGE_ENGINE_VERSION = 'win7-stage/4' as const;
const cameraSchema = z.strictObject({ scale: z.number().positive(), x: z.number().finite(), y: z.number().finite() });
export const worldStateSchema = z.strictObject({
  clock: z.strictObject({ time: z.string().nullable(), date: z.string().nullable() }),
  wallpaperRef: z.string().max(1000), phase: textSchema(80),
  windows: z.array(z.strictObject({ instanceId: textSchema(120), appId: textSchema(80), title: z.string().max(300), bounds: rectSchema,
    zIndex: z.number().int(), minimized: z.boolean(), maximized: z.boolean() })).max(100),
  focusedWindowId: z.string().nullable(),
});
export type StageWorldState = z.infer<typeof worldStateSchema>;
const audioStateSchema = z.strictObject({ trackId: textSchema(1000), sourceRef: textSchema(1000), volume: z.number().min(0).max(1),
  loop: z.boolean(), startedAtMs: msSchema, mode: z.enum(['audible', 'validation_silent']) });
const visualSampleSchema = z.strictObject({
  anchor: z.string().max(250), text: z.string().max(2000), bounds: rectSchema,
});
export const stageStepEvidenceSchema = z.strictObject({
  line: z.number().int().positive(), op: textSchema(80), sceneId: textSchema(160), beatId: z.string().max(160).nullable(),
  startMs: msSchema, endMs: msSchema, timing: z.enum(['exact', 'estimated', 'unavailable']),
  elapsedWallMs: msSchema, beforeCamera: cameraSchema, afterCamera: cameraSchema,
  beforeText: z.array(visualSampleSchema).max(30),
  subtitleBounds: rectSchema.nullable(), declaredSubtitle: z.strictObject({ text: z.string().max(2000), durationMs: msSchema, position: z.enum(['bottom', 'top', 'center']), blocking: z.boolean() }).nullable(),
  visibleText: z.array(visualSampleSchema).max(30), subtitle: z.strictObject({ text: z.string().max(2000), position: z.enum(['bottom', 'top', 'center']), visible: z.boolean() }),
  audioEvents: z.array(z.strictObject({ action: z.enum(['play', 'stop', 'builtin']), sourceRef: textSchema(1000), mode: z.enum(['audible', 'validation_silent']) })).max(20),
}).refine(step => step.endMs >= step.startMs, '时间范围无效');
export const stageEvidenceSchema = z.strictObject({
  version: z.literal(STAGE_EVIDENCE_VERSION), engineVersion: z.literal(STAGE_ENGINE_VERSION), sourceHash: contentHashSchema,
  framing: framingSchema, mode: z.enum(['validation', 'playback']),
  coverage: z.enum(['full', 'partial']), totalSteps: z.number().int().positive(),
  steps: z.array(stageStepEvidenceSchema).max(5000),
  sceneStates: z.array(z.strictObject({ sceneId: textSchema(160), beatId: z.string().max(160).nullable(), line: z.number().int().positive(),
    logicalTimeMs: msSchema, candidateHash: contentHashSchema, world: worldStateSchema, camera: cameraSchema, audioTracks: z.array(audioStateSchema).max(100),
    videoTracks: z.array(z.strictObject({ id: textSchema(80), sourceRef: textSchema(1000), currentTime: z.number().nonnegative(), paused: z.boolean(), loop: z.boolean(), muted: z.boolean() })).max(100).optional(), sceneMuted: z.boolean().optional() })).max(300),
  observation: runtimeObservationSchema.optional(),
  limitations: z.array(z.enum(['accelerated_timing', 'audio_not_observed', 'partial_coverage', 'timing_estimated', 'sampling_not_continuous', 'speaker_output_not_measured'])).max(6),
}).superRefine((evidence, ctx) => {
  if (new Set(evidence.steps.map(step => step.line)).size !== evidence.steps.length || evidence.steps.some((step, index) => index > 0 && (step.line <= evidence.steps[index - 1].line || step.startMs !== evidence.steps[index - 1].endMs))) ctx.addIssue({ code: 'custom', message: '步骤证据必须按原始行和逻辑时间连续排列' });
  if (evidence.sceneStates.some(scene => !evidence.steps.some(step => step.line === scene.line && step.sceneId === scene.sceneId))) ctx.addIssue({ code: 'custom', message: '场末快照未对应已执行步骤' });
  if (evidence.steps.length > evidence.totalSteps || evidence.sceneStates.some(state => state.candidateHash !== evidence.sourceHash)) ctx.addIssue({ code: 'custom', message: '证据与候选不一致' });
  if (evidence.mode === 'validation' && (!evidence.limitations.includes('accelerated_timing') || !evidence.limitations.includes('audio_not_observed'))) ctx.addIssue({ code: 'custom', message: '验证模式必须说明加速和静音限制' });
  if (evidence.coverage === 'partial' && !evidence.limitations.includes('partial_coverage')) ctx.addIssue({ code: 'custom', message: '缺少局部覆盖限制说明' });
});
export type StageEvidence = z.infer<typeof stageEvidenceSchema>;
export type StageStepEvidence = z.infer<typeof stageStepEvidenceSchema>;
export type StageAudioState = z.infer<typeof audioStateSchema>;
export interface EvidenceRunInput {
  sourceHash: string; framing: z.infer<typeof framingSchema>; totalSteps: number; coverage: 'full' | 'partial';
  beatByLine?: Record<number, string>; eventByLine?: Record<number, string>;
  markers: { sceneId: string; beatId: string | null; line: number; throughLine: number }[];
}

export function stageStepLocation(capture: Pick<EvidenceRunInput, 'markers' | 'beatByLine'>, line: number) {
  const marker = capture.markers.find(item => line >= item.line && line <= item.throughLine);
  return { marker, sceneId: marker?.sceneId ?? 'Scene 01', beatId: capture.beatByLine?.[line] ?? null };
}

export function candidateBeat({ sceneId, beatId }: Pick<StageStepEvidence, 'sceneId' | 'beatId'>) {
  return { sceneId: /^Scene [0-9]+$/.test(sceneId) ? sceneId : 'Scene 01', beatId: beatId ?? 'Beat 01' };
}

/** Timeline durations are declared or estimated, never accelerated wall time. */
export function declaredStepDuration(step: Record<string, unknown>): { ms: number; timing: StageStepEvidence['timing'] } {
  const op = step.op;
  if (op === 'wait') return { ms: Number(step.ms), timing: 'exact' };
  if (op === 'subtitle') return { ms: step.blocking ? Number(step.duration ?? 2600) : 0, timing: 'exact' };
  if (op === 'parallel' && Array.isArray(step.steps)) {
    const children = step.steps.map(child => declaredStepDuration(child));
    return { ms: Math.max(0, ...children.map(child => child.ms)), timing: children.every(child => child.timing === 'exact') ? 'exact' : 'estimated' };
  }
  if (op === 'type') {
    const count = Array.from(String(step.text ?? '')).length;
    const draft = Array.from(String(step.draft ?? '')).length;
    return { ms: Math.ceil((count + draft) * 1000 / Number(step.cps ?? 5.8) + (draft ? Number(step.hesitateMs ?? 1200) + draft * 1000 / Number(step.eraseCps ?? 13) + Number(step.afterErasePauseMs ?? 420) : 0)), timing: 'estimated' };
  }
  if (typeof op === 'string' && (op.startsWith('camera.') || op.startsWith('cursor.'))) return { ms: Number(step.duration ?? 800), timing: 'estimated' };
  if (op === 'audio.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  if (op === 'audio.volume') return { ms: Number(step.duration ?? 0), timing: 'exact' };
  if (op === 'audio.silence') return { ms: 0, timing: 'exact' };
  if (op === 'video.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  return { ms: 0, timing: 'unavailable' };
}

export function evidenceLayout(script: string, steps: readonly { line: number }[]) {
  const lines = script.split(/\r?\n/);
  const explicit = lines.flatMap((line, i) => {
    const match = /^\s*\/\/\s*(?:=+\s*)?(Scene \d+)(?:\s|$|[/:])/i.exec(line);
    return match ? [{ sceneId: `Scene ${match[1].split(' ')[1]}`, line: i + 1 }] : [];
  });
  if (explicit.length && steps[0]?.line < explicit[0].line) explicit.unshift({ sceneId: '初始化', line: 1 });
  const markers = (explicit.length ? explicit : sceneMarkers(script, steps).map((marker, i) => ({ sceneId: `Scene ${String(i + 1).padStart(2, '0')}`, line: marker.line })))
    .map((marker, i, all) => ({ ...marker, beatId: null, throughLine: steps.filter(step => step.line >= marker.line && step.line < (all[i + 1]?.line ?? Infinity)).at(-1)?.line ?? marker.line }));
  const beatByLine: Record<number, string> = {};
  let beat: string | undefined;
  lines.forEach((line, i) => {
    if (markers.some(marker => marker.line === i + 1)) beat = undefined;
    const match = /^\s*\/\/.*?\bBeat (\d+)/i.exec(line);
    if (match) beat = `Beat ${match[1]}`;
    if (beat) beatByLine[i + 1] = beat;
  });
  const eventByLine: Record<number, string> = {};
  lines.forEach((line, i) => { const match = /^\s*\/\/\s*Event\s+([A-Za-z0-9_:-]{1,100})\s*$/.exec(line); if (match) { const next = steps.find(step => step.line > i + 1); if (next) eventByLine[next.line] = match[1]; } });
  return { markers, beatByLine, eventByLine };
}
