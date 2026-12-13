import { stageIdSchema } from './productionContract.ts';
import { stageContracts } from '../stages/contracts.ts';
import { createManuscriptSchema, createStoryboardSchema } from '../stages/authoring.ts';
import { creativeBriefSchema } from './creativeBrief.ts';
import { isStageCheckReport, type StageCheckReport } from './stageCheckProtocol.ts';
import { candidateReviewSchema } from './candidateReview.ts';
import { z } from 'zod';
import { crewRoleSchema } from './crewProtocol.ts';
import { ARTIFACT_SCHEMA_VERSION, beatIdSchema, beatRefSchema, contentHashSchema, framingSchema, lineRangeSchema, msSchema,
  revisionSchema, sceneIdSchema, scopeSchema, textSchema, timestampSchema, uuidSchema } from './productionContract.ts';
import { executionStampSchema, sceneStateSchema } from './qcProtocol.ts';

export const ARTIFACT_PREFIX = { project_bible: 'bible', manuscript: 'ms', design_sheet: 'ds', storyboard: 'sb', audio_cue: 'ac', asset: 'asset', script_candidate: 'sc', script_check: 'chk', qc_report: 'qc' } as const;
export const artifactKindSchema = z.enum(['project_bible', 'manuscript', 'design_sheet', 'storyboard', 'audio_cue', 'asset', 'script_candidate', 'script_check', 'qc_report']);
export const artifactIdSchema = z.string().refine(value => {
  const [prefix, id, extra] = value.split(':');
  return extra === undefined && (Object.values(ARTIFACT_PREFIX) as string[]).includes(prefix) && uuidSchema.safeParse(id).success;
}, '工件 ID 必须使用类型前缀和 UUID');
export const artifactRefSchema = z.strictObject({
  ...scopeSchema.shape, stageId: stageIdSchema, kind: artifactKindSchema, id: artifactIdSchema, revision: revisionSchema, contentHash: contentHashSchema,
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
const authoringSchemas = stageContracts.map(stage => ({
  stage,
  manuscript: createManuscriptSchema({ delivery: stage.delivery, requires: stage.requires }),
  storyboard: createStoryboardSchema({ layout: stage.layout, blocking: stage.blocking }, {
    manuscript: typedRef('manuscript'), check: typedRef('script_check'), asset: typedRef('asset'), execution: executionStampSchema,
  }).refine(body => body.execution.stageId === stage.id && body.manuscript.stageId === stage.id, '分镜与原稿的舞台不一致'),
}));
export function authoringFor(id: unknown) {
  const schemas = authoringSchemas.find(entry => entry.stage.id === id);
  if (!schemas) throw new Error('未知的创作舞台');
  return schemas;
}
export const manuscriptBodySchema = z.union(authoringSchemas.map(entry => entry.manuscript));
export const projectBibleBodySchema = z.strictObject({
  framing: framingSchema,
  ownerNotes: z.string().max(2400).optional(),
  sceneSummariesLimited: z.literal(true).optional(),
  characters: z.array(z.strictObject({ id: textSchema(80), name: textSchema(80), aliases: z.array(textSchema(80)).max(10), description: textSchema(1500) })).max(100),
  facts: z.array(z.strictObject({ id: uuidSchema, text: textSchema(1500), source: typedRef('manuscript') })).max(200),
  timeline: z.array(textSchema(500)).max(100), constraints: z.array(textSchema(500)).max(50), assetIndex: z.array(typedRef('asset')).max(200),
});
export const storyboardBodySchema = z.union(authoringSchemas.map(entry => entry.storyboard));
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
  schemaVersion: z.literal(ARTIFACT_SCHEMA_VERSION), ...scopeSchema.shape, stageId: stageIdSchema,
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
  if (artifact.kind === 'manuscript' && !authoringFor(artifact.stageId).manuscript.safeParse(artifact.body).success) {
    ctx.addIssue({ code: 'custom', path: ['body'], message: '原稿的对白或动作与项目舞台不一致' });
  }
  if ('execution' in artifact.body && artifact.body.execution.stageId !== artifact.stageId) {
    ctx.addIssue({ code: 'custom', path: ['body', 'execution'], message: '执行环境与工件舞台不一致' });
  }
  if (artifact.kind === 'script_check' && (artifact.body.runtimeReport.evidence?.stageId !== artifact.stageId ||
      artifact.body.sceneStates.some(state => !authoringFor(artifact.stageId).stage.world.safeParse(state.world).success))) {
    ctx.addIssue({ code: 'custom', path: ['body', 'runtimeReport'], message: '试跑凭证与工件舞台不一致' });
  }
  for (const ref of allRefs) {
    if (ref.stageId !== artifact.stageId || ref.projectId !== artifact.projectId || ref.episodeId && artifact.episodeId && ref.episodeId !== artifact.episodeId && artifact.kind !== 'project_bible') {
      ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '工件引用越出项目或剧集作用域' });
    }
    if (ref.id === artifact.id) ctx.addIssue({ code: 'custom', path: ['upstreamRefs'], message: '工件不能引用自己' });
  }
});
export type ProductionArtifact = z.infer<typeof artifactSchema>;
export function artifactRef(artifact: ProductionArtifact): ArtifactRef {
  return { stageId: artifact.stageId, id: artifact.id, kind: artifact.kind, revision: artifact.revision, contentHash: artifact.contentHash, projectId: artifact.projectId, episodeId: artifact.episodeId };
}
export function sameArtifact(first: ArtifactRef, second: ArtifactRef) {
  return first.stageId === second.stageId && first.id === second.id && first.kind === second.kind && first.revision === second.revision && first.contentHash === second.contentHash && first.projectId === second.projectId && first.episodeId === second.episodeId;
}
