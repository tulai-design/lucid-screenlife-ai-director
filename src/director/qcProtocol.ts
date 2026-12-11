import { z } from 'zod';
import { beatRefSchema, contentHashSchema, framingSchema, lineRangeSchema, msSchema, rectSchema, sceneIdSchema, textSchema, timeRangeSchema, uuidSchema } from './productionContract.ts';

export const QC_RULES = {
  version: 'screenlife-qc/1', readingCharactersPerSecond: 5, readingBufferMs: 600,
  motionWindowMs: 6000, maxLargeMoves: 2, largeZoomRatio: 1.25, largePanDiagonalShare: .5,
  occlusionAreaShare: .1, maxAudioDelayMs: 300, maxSampleGapMs: 160,
} as const;
export const QC_RULE_IDS = ['reading', 'motion', 'occlusion', 'audio_sync'] as const;
export const qcRuleIdSchema = z.enum(QC_RULE_IDS);

/** NFC code points, including punctuation, excluding whitespace. Not provider tokens. */
export function minimumReadingMs(text: string) {
  const count = Array.from(text.normalize('NFC').replace(/\s/gu, '')).length;
  return Math.ceil(count / QC_RULES.readingCharactersPerSecond * 1000 + QC_RULES.readingBufferMs);
}
export function isLargeCameraMove(fromScale: number, toScale: number, distance: number, viewportDiagonal: number) {
  if (![fromScale, toScale, viewportDiagonal].every(value => Number.isFinite(value) && value > 0) || !Number.isFinite(distance) || distance < 0) throw new RangeError('镜头参数无效');
  return Math.max(fromScale / toScale, toScale / fromScale) >= QC_RULES.largeZoomRatio || distance / viewportDiagonal >= QC_RULES.largePanDiagonalShare;
}
export function audioSyncPass(triggerMs: number, soundStartMs: number) {
  msSchema.parse(triggerMs); msSchema.parse(soundStartMs);
  return soundStartMs >= triggerMs && soundStartMs - triggerMs <= QC_RULES.maxAudioDelayMs;
}
export function exceedsMotionWindow(largeMoveStarts: readonly number[]) {
  const starts = largeMoveStarts.map(value => msSchema.parse(value)).sort((a, b) => a - b);
  return starts.some((start, i) => i + QC_RULES.maxLargeMoves < starts.length && starts[i + QC_RULES.maxLargeMoves] - start < QC_RULES.motionWindowMs);
}
/** Geometry only: G05 must establish overlapping visibility intervals and z-order. */
export function hasGeometricOcclusion(first: z.infer<typeof rectSchema>, second: z.infer<typeof rectSchema>) {
  rectSchema.parse(first); rectSchema.parse(second);
  const width = Math.max(0, Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x));
  const height = Math.max(0, Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y));
  return width * height / Math.min(first.width * first.height, second.width * second.height) >= QC_RULES.occlusionAreaShare;
}

export const sceneStateSchema = z.strictObject({
  sceneId: sceneIdSchema, candidateHash: contentHashSchema, logicalTimeMs: msSchema,
  clock: z.strictObject({ time: textSchema(10).nullable(), date: textSchema(20).nullable() }),
  wallpaperRef: textSchema(300),
  windows: z.array(z.strictObject({
    instanceId: textSchema(120), appId: textSchema(60), title: z.string().max(200),
    bounds: rectSchema, zIndex: z.number().int(), minimized: z.boolean(), maximized: z.boolean(),
  })).max(100),
  focusedWindowId: textSchema(120).nullable(),
  audioLoops: z.array(z.strictObject({ trackId: textSchema(120), sourceRef: textSchema(300), volume: z.number().min(0).max(1), positionMs: msSchema })).max(32),
  camera: z.strictObject({ scale: z.number().positive(), x: z.number().finite(), y: z.number().finite() }),
}).superRefine((state, ctx) => {
  const ids = state.windows.map(window => window.instanceId);
  if (new Set(ids).size !== ids.length || state.focusedWindowId && !ids.includes(state.focusedWindowId)) {
    ctx.addIssue({ code: 'custom', path: ['focusedWindowId'], message: '焦点必须指向唯一且存在的窗口' });
  }
  if (new Set(state.audioLoops.map(track => track.trackId)).size !== state.audioLoops.length) ctx.addIssue({ code: 'custom', path: ['audioLoops'], message: '循环音轨 ID 重复' });
});

export const executionStampSchema = z.strictObject({
  framing: framingSchema, engineVersion: textSchema(80), capabilityVersion: textSchema(80),
  seed: z.number().int().nonnegative().max(0xffffffff),
});
export const evidenceSchema = z.strictObject({
  id: uuidSchema, beat: beatRefSchema, lines: lineRangeSchema, interval: timeRangeSchema,
  basis: z.enum(['logical_timeline', 'playback_timeline', 'runtime_geometry', 'playback_audio']),
  description: textSchema(500),
});
export const qcIssueSchema = z.strictObject({
  severity: z.enum(['P0', 'P1']), rule: z.enum([...QC_RULE_IDS, 'runtime', 'capability']),
  beat: beatRefSchema, lines: lineRangeSchema, evidenceIds: z.array(uuidSchema).min(1).max(20),
  message: textSchema(500), recommendation: textSchema(1000), minimumMs: msSchema.optional(),
});
export const qcRuleResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pass'), evidenceIds: z.array(uuidSchema).min(1).max(100) }),
  z.strictObject({ status: z.literal('fail'), evidenceIds: z.array(uuidSchema).min(1).max(100) }),
  z.strictObject({ status: z.literal('unavailable'), reason: textSchema(500) }),
  z.strictObject({ status: z.literal('not_applicable'), reason: textSchema(500) }),
]);
export const qcAssessmentSchema = z.strictObject({
  ruleVersion: z.literal(QC_RULES.version), verdict: z.enum(['PASS', 'REVISE']),
  rules: z.strictObject({ reading: qcRuleResultSchema, motion: qcRuleResultSchema, occlusion: qcRuleResultSchema, audio_sync: qcRuleResultSchema }),
  evidence: z.array(evidenceSchema).max(400), issues: z.array(qcIssueSchema).max(100),
  preserve: z.array(z.strictObject({ beat: beatRefSchema, description: textSchema(500) })).max(2),
}).superRefine((report, ctx) => {
  const evidenceIds = new Set(report.evidence.map(item => item.id));
  if (evidenceIds.size !== report.evidence.length) ctx.addIssue({ code: 'custom', path: ['evidence'], message: '证据 ID 重复' });
  const blocked = report.issues.length > 0 || Object.values(report.rules).some(rule => rule.status === 'fail' || rule.status === 'unavailable');
  if ((report.verdict === 'PASS') === blocked) ctx.addIssue({ code: 'custom', path: ['verdict'], message: '结论与检查证据不一致' });
  const mentioned = [...report.issues.flatMap(issue => issue.evidenceIds), ...Object.values(report.rules).flatMap(rule => 'evidenceIds' in rule ? rule.evidenceIds : [])];
  if (mentioned.some(id => !evidenceIds.has(id))) ctx.addIssue({ code: 'custom', path: ['evidence'], message: '报告引用了不存在的证据' });
  for (const key of QC_RULE_IDS) {
    const result = report.rules[key];
    const basis = key === 'audio_sync' ? 'playback_audio' : key === 'occlusion' ? 'runtime_geometry' : 'playback_timeline';
    if ('evidenceIds' in result && !report.evidence.some(evidence => result.evidenceIds.includes(evidence.id) && evidence.basis === basis)) {
      ctx.addIssue({ code: 'custom', path: ['rules', key], message: `该规则需要 ${basis} 类型证据` });
    }
    if (result.status === 'fail' && !report.issues.some(issue => issue.rule === key)) ctx.addIssue({ code: 'custom', path: ['rules', key], message: '失败规则必须有定位问题' });
    if (report.issues.some(issue => issue.rule === key) && result.status !== 'fail') ctx.addIssue({ code: 'custom', path: ['rules', key], message: '已有规则问题不能标记通过或不适用' });
  }
});
export type EndOfSceneState = z.infer<typeof sceneStateSchema>;
export type QcAssessment = z.infer<typeof qcAssessmentSchema>;
