import { SCREEN_ACTIONS } from './screenDirections.ts';
import { creativeBriefSchema } from './creativeBrief.ts';
import { isStageCheckReport, type StageCheckReport } from './stageCheckProtocol.ts';
import { candidateReviewSchema } from './candidateReview.ts';
import { z } from 'zod';
import { crewRoleSchema } from './crewProtocol.ts';
import { ARTIFACT_SCHEMA_VERSION, beatIdSchema, beatRefSchema, contentHashSchema, framingSchema, lineRangeSchema, msSchema, rectSchema,
  revisionSchema, sceneIdSchema, scopeSchema, textSchema, timestampSchema, uuidSchema } from './productionContract.ts';
import { executionStampSchema, sceneStateSchema } from './qcProtocol.ts';

export const ARTIFACT_PREFIX = { project_bible: 'bible', manuscript: 'ms', design_sheet: 'ds', storyboard: 'sb', audio_cue: 'ac', asset: 'asset', script_candidate: 'sc', script_check: 'chk', qc_report: 'qc' } as const;
export const artifactKindSchema = z.enum(['project_bible', 'manuscript', 'design_sheet', 'storyboard', 'audio_cue', 'asset', 'script_candidate', 'script_check', 'qc_report']);
export const artifactIdSchema = z.string().refine(value => {
  const [prefix, id, extra] = value.split(':');
  return extra === undefined && (Object.values(ARTIFACT_PREFIX) as string[]).includes(prefix) && uuidSchema.safeParse(id).success;
}, '工件 ID 必须使用类型前缀和 UUID');
export const artifactRefSchema = z.strictObject({
  ...scopeSchema.shape, kind: artifactKindSchema, id: artifactIdSchema, revision: revisionSchema, contentHash: contentHashSchema,
}).refine(ref => ref.id.startsWith(`${ARTIFACT_PREFIX[ref.kind]}:`), '工件种类与 ID 前缀不一致');
export type ArtifactRef = z.infer<typeof artifactRefSchema>;
const typedRef = (kind: ArtifactRef['kind']) => artifactRefSchema.refine(ref => ref.kind === kind, `需要 ${kind} 工件引用`);
const refs = z.array(artifactRefSchema).max(200);
export const designSectionSchema = z.enum(['events', 'camera', 'visual', 'sound']);
export const DESIGN_AUTHOR = { events: 'writer', camera: 'cinematographer', visual: 'art_director', sound: 'sound_designer' } as const;
export function designAssetIds(markdown: string) {
  return [...new Set(markdown.match(/asset:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/g))];
}
export const designSheetBodySchema = z.strictObject({
  planId: uuidSchema, originChatId: uuidSchema, manuscript: typedRef('manuscript'), section: designSectionSchema,
  blocks: z.array(z.strictObject({
    id: uuidSchema, sceneId: sceneIdSchema.optional(), beatId: beatIdSchema.optional(), pending: z.literal(true).optional(),
    markdown: textSchema(12000), assets: z.array(typedRef('asset')).max(100),
  }).refine(block => {
    const ids = designAssetIds(block.markdown);
    return ids.length === block.assets.length && ids.every(id => block.assets.some(asset => asset.id === id));
  }, '请锁定段落实际引用的素材')).min(1).max(200),
}).refine(({ blocks }) => new Set(blocks.map(block => block.id)).size === blocks.length && blocks.every(block => !block.beatId || block.sceneId), '段落标识必须唯一，节拍必须属于场次');
const dialogueSchema = z.strictObject({ characterId: textSchema(80), text: z.string().min(1).max(6000).refine(value => Boolean(value.trim()), '对白不能为空'), delivery: z.enum(['sent', 'draft', 'deleted_draft', 'onscreen']).describe('仅逐字呈现的正文。sent 发出的聊天，draft 保留的草稿，deleted_draft 逐字删除的草稿，onscreen 屏幕上可读的原文。动作、媒体和括号说明写入 screenAction。') });
export const manuscriptBodySchema = z.strictObject({
  title: textSchema(120), scenes: z.array(z.strictObject({
    id: sceneIdSchema, title: textSchema(120), timeAnchor: textSchema(120), objective: textSchema(1000), hook: textSchema(1000),
    beats: z.array(z.strictObject({ id: beatIdSchema, windowIntent: textSchema(200), emotion: textSchema(200),
      screenAction: textSchema(6000),
      requires: z.array(z.enum(SCREEN_ACTIONS)).max(SCREEN_ACTIONS.length).optional().describe('本拍必须实际执行的动作。audio 为真实录音或音乐，sound_effect 可用内置音效。可选设想留在画面说明中。'),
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
export const projectBibleBodySchema = z.strictObject({
  framing: framingSchema,
  ownerNotes: z.string().max(2400).optional(),
  sceneSummariesLimited: z.literal(true).optional(),
  characters: z.array(z.strictObject({ id: textSchema(80), name: textSchema(80), aliases: z.array(textSchema(80)).max(10), description: textSchema(1500) })).max(100),
  facts: z.array(z.strictObject({ id: uuidSchema, text: textSchema(1500), source: typedRef('manuscript') })).max(200),
  timeline: z.array(textSchema(500)).max(100), constraints: z.array(textSchema(500)).max(50), assetIndex: z.array(typedRef('asset')).max(200),
});
export const storyboardBodySchema = z.strictObject({
  manuscript: typedRef('manuscript'), execution: executionStampSchema,
  scenes: z.array(z.strictObject({
    sceneId: sceneIdSchema,
    initialLayout: z.strictObject({
      windows: z.array(z.strictObject({ instanceId: textSchema(120), appId: textSchema(60), bounds: rectSchema, zIndex: z.number().int(), focused: z.boolean() })).max(20),
      reservedAreas: z.array(z.strictObject({ bounds: rectSchema, purpose: textSchema(300) })).max(20),
      previousState: typedRef('script_check').optional(),
    }),
    beats: z.array(z.strictObject({
      beatId: beatIdSchema, anchors: z.array(textSchema(250)).min(1).max(20),
      camera: z.strictObject({ focus: textSchema(250), scale: z.number().min(.1).max(20), durationMs: msSchema, resetAt: textSchema(300) }),
      cursor: textSchema(1500), subtitlePolicy: z.enum(['none', 'safe_region']), subtitleRegions: z.array(rectSchema).max(10),
      assets: z.array(typedRef('asset')).max(30),
    })).min(1).max(200),
  })).min(1).max(200),
});
export const audioSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('builtin'), soundId: textSchema(100) }),
  z.strictObject({ kind: z.literal('asset'), ref: typedRef('asset') }),
]);
export const audioCueBodySchema = z.strictObject({
  manuscript: typedRef('manuscript'), capabilityVersion: textSchema(80),
  cues: z.array(z.strictObject({
    id: uuidSchema, beat: beatRefSchema, trackId: textSchema(100), source: audioSourceSchema,
    triggerEventId: textSchema(120), offsetMs: msSchema, action: z.enum(['play', 'fade', 'stop']),
    volume: z.number().min(0).max(1), durationMs: msSchema, loop: z.boolean(), intent: textSchema(500),
  })).max(1000),
  silence: z.array(z.strictObject({ beat: beatRefSchema, triggerEventId: textSchema(120), durationMs: msSchema, intent: textSchema(500) })).max(200),
}).refine(body => body.cues.length + body.silence.length > 0, '必须有声音安排或明确静默');
export const candidateBodySchema = z.strictObject({
  originChatId: uuidSchema.optional(), creativeBrief: creativeBriefSchema.optional(),
  parentCandidate: typedRef('script_candidate').optional(),
  baseRevision: z.number().int().nonnegative().optional(),
  repairOf: typedRef('qc_report').optional(), repairScenes: z.array(sceneIdSchema).max(200).optional(),
  assets: z.array(typedRef('asset')).max(200),
  designSheets: z.array(typedRef('design_sheet')).min(1).max(4).optional(),
  manuscript: typedRef('manuscript'), storyboard: typedRef('storyboard').optional(), audioCue: typedRef('audio_cue').optional(),
  script: z.string().min(1).max(140000).refine(value => Boolean(value.trim()), '候选正文不能为空'), execution: executionStampSchema,
  lineMap: z.array(z.strictObject({ beat: beatRefSchema, lines: lineRangeSchema })).min(1).max(2000),
});
export const scriptCheckBodySchema = z.strictObject({
  checkId: uuidSchema, candidate: typedRef('script_candidate'), execution: executionStampSchema,
  runtimeReport: z.custom<StageCheckReport>(isStageCheckReport),
  status: z.enum(['passed', 'failed', 'unavailable']), coverage: z.enum(['full', 'partial']),
  checkedSteps: z.number().int().nonnegative(), totalSteps: z.number().int().positive(),
  issues: z.array(z.strictObject({ code: textSchema(80), lines: lineRangeSchema.optional(), message: textSchema(500) })).max(100),
  sceneStates: z.array(sceneStateSchema).max(200),
  timingBasis: z.literal('logical_timeline'),
}).superRefine((body, ctx) => {
  if (body.checkedSteps > body.totalSteps || body.status === 'passed' && (body.issues.length > 0 || body.checkedSteps === 0 || body.coverage === 'full' && body.checkedSteps !== body.totalSteps)) {
    ctx.addIssue({ code: 'custom', path: ['status'], message: '试跑结论与覆盖步数或问题不一致' });
  }
  if (body.sceneStates.some(state => state.candidateHash !== body.candidate.contentHash) || new Set(body.sceneStates.map(state => state.sceneId)).size !== body.sceneStates.length) {
    ctx.addIssue({ code: 'custom', path: ['sceneStates'], message: '快照必须来自同一候选且场次唯一' });
  }
  if (body.status === 'passed' && body.coverage === 'full' && !body.sceneStates.length) ctx.addIssue({ code: 'custom', path: ['sceneStates'], message: '完整通过须附场末状态' });
});
export const qcReportBodySchema = z.strictObject({ candidate: typedRef('script_candidate'), check: typedRef('script_check'), review: candidateReviewSchema });
export const assetBodySchema = z.strictObject({
  name: textSchema(255), mediaType: z.enum(['image', 'audio', 'video']), mime: textSchema(80), byteLength: z.number().int().positive().max(96 * 1024 * 1024),
  fileHash: contentHashSchema, purpose: textSchema(1000),
  origin: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('upload') }),
    z.strictObject({ kind: z.literal('builtin'), path: textSchema(300) }),
    z.strictObject({ kind: z.literal('reference'), ref: typedRef('asset') }),
    z.strictObject({ kind: z.literal('generated'), provider: textSchema(80), taskId: textSchema(160), model: textSchema(160).optional(), taskType: z.enum(['generate', 'separate', 'dubbing']).optional(), trackType: textSchema(80).optional(), billableDurationMs: z.number().nonnegative().optional(), resultIndex: z.number().int().positive().optional(), durationSeconds: z.number().nonnegative().optional(), cost: z.number().nonnegative().optional(), credits: z.number().nonnegative().optional(), lyrics: z.string().max(20000).optional() }),
    z.strictObject({ kind: z.literal('web'), url: z.url() }),
  ]),
});
const metadata = {
  schemaVersion: z.literal(ARTIFACT_SCHEMA_VERSION), ...scopeSchema.shape,
  id: artifactIdSchema, revision: revisionSchema, contentHash: contentHashSchema,
  runId: uuidSchema.nullable(), taskId: uuidSchema.nullable(),
  authorRole: z.enum([...crewRoleSchema.options, 'owner', 'stage']),
  createdAt: timestampSchema, sceneIds: z.array(sceneIdSchema).max(200), upstreamRefs: refs,
  summary: textSchema(500),
};
const variants = [
  z.strictObject({ ...metadata, kind: z.literal('project_bible'), body: projectBibleBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('manuscript'), body: manuscriptBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('design_sheet'), body: designSheetBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('storyboard'), body: storyboardBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('audio_cue'), body: audioCueBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('asset'), body: assetBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('script_candidate'), body: candidateBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('script_check'), body: scriptCheckBodySchema }),
  z.strictObject({ ...metadata, kind: z.literal('qc_report'), body: qcReportBodySchema }),
] as const;
export const artifactSchema = z.discriminatedUnion('kind', variants).superRefine((artifact, ctx) => {
  if (!artifact.id.startsWith(`${ARTIFACT_PREFIX[artifact.kind]}:`)) ctx.addIssue({ code: 'custom', path: ['id'], message: '工件种类与 ID 前缀不一致' });
  const writers: Record<typeof artifact.kind, readonly string[]> = {
    design_sheet: ['owner', 'director', ...(artifact.kind === 'design_sheet' ? [DESIGN_AUTHOR[artifact.body.section]] : [])],
    project_bible: ['director', 'owner'], manuscript: ['director', 'writer', 'owner'], storyboard: ['cinematographer'],
    audio_cue: ['sound_designer'], asset: ['director', 'art_director', 'sound_designer', 'owner'], script_candidate: ['director', 'script_engineer', 'owner'],
    script_check: ['stage'], qc_report: ['qc_reviewer'],
  };
  if (!writers[artifact.kind].includes(artifact.authorRole)) ctx.addIssue({ code: 'custom', path: ['authorRole'], message: '该角色不能生产此类工件' });
  if (artifact.kind === 'asset' && artifact.authorRole === 'sound_designer' && artifact.body.mediaType !== 'audio' && !(artifact.body.mediaType === 'video' && artifact.body.origin.kind === 'generated' && artifact.body.origin.model === 'seed-audio-1.5' && ['generate', 'dubbing'].includes(artifact.body.origin.taskType ?? ''))) ctx.addIssue({ code: 'custom', path: ['body', 'mediaType'], message: '音效角色只能交付音频或 Seed Audio 配音视频' });
  if (artifact.authorRole !== 'owner' && (!artifact.runId || !artifact.taskId)) ctx.addIssue({ code: 'custom', path: ['taskId'], message: 'Agent 或舞台工件必须归属运行和任务' });
  if (!['project_bible', 'asset'].includes(artifact.kind) && !artifact.episodeId) ctx.addIssue({ code: 'custom', path: ['episodeId'], message: '制作工件必须属于具体剧集' });
  if (new Set(artifact.sceneIds).size !== artifact.sceneIds.length) ctx.addIssue({ code: 'custom', path: ['sceneIds'], message: '场次范围重复' });
  if (new Set(artifact.upstreamRefs.map(ref => ref.id)).size !== artifact.upstreamRefs.length) ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '同一上游工件必须锁定唯一版本' });
  if (artifact.kind === 'asset' && !artifact.body.mime.startsWith(`${artifact.body.mediaType}/`)) ctx.addIssue({ code: 'custom', path: ['body', 'mime'], message: '媒体分类与 MIME 不一致' });
  const allRefs: ArtifactRef[] = [...artifact.upstreamRefs];
  function visit(value: unknown): void {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const reference = artifactRefSchema.safeParse(value);
    if (reference.success) {
      allRefs.push(reference.data);
      if (!artifact.upstreamRefs.some(ref => sameArtifact(ref, reference.data))) {
        ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '正文引用必须在依赖表锁定相同版本' });
      }
    }
    else Object.values(value).forEach(visit);
  }
  visit(artifact.body);
  for (const ref of allRefs) {
    if (ref.projectId !== artifact.projectId || ref.episodeId && artifact.episodeId && ref.episodeId !== artifact.episodeId && artifact.kind !== 'project_bible') {
      ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '工件引用越出项目或剧集作用域' });
    }
    if (ref.id === artifact.id) ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '工件不能引用自己' });
  }
});
export type ProductionArtifact = z.infer<typeof artifactSchema>;
export function artifactRef(artifact: ProductionArtifact): ArtifactRef {
  return { id: artifact.id, kind: artifact.kind, revision: artifact.revision, contentHash: artifact.contentHash, projectId: artifact.projectId, episodeId: artifact.episodeId };
}
export function sameArtifact(first: ArtifactRef, second: ArtifactRef) {
  return first.id === second.id && first.kind === second.kind && first.revision === second.revision && first.contentHash === second.contentHash && first.projectId === second.projectId && first.episodeId === second.episodeId;
}
