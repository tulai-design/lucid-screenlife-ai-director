import { creativeBrief, creativeBriefSchema, QC_OBJECTIVE } from './creativeBrief.ts';
import { ARTIFACT_SCHEMA_VERSION } from './productionContract.ts';
import { z } from 'zod';
import { artifactRef, artifactRefSchema, artifactSchema, sameArtifact, type ArtifactRef } from './artifactProtocol.ts';
import { CREW_TEMPLATES, specialistCrewRoleSchema } from './crewProtocol.ts';
import { executionStampSchema } from './qcProtocol.ts';
import { PRODUCTION_BUDGET, PRODUCTION_PROTOCOL, canonicalJson, contentHashSchema, contractIssueSchema, hashContract, revisionSchema, sceneIdSchema, textSchema, timestampSchema, uuidSchema, workspaceIdSchema } from './productionContract.ts';

export const PRODUCTION_STAGES = ['INIT', 'MANUSCRIPT_SAVED', 'ASSETS_READY', 'STORYBOARD_READY', 'SCRIPT_CHECKED', 'QC_PASSED', 'PROPOSED'] as const;
export const productionStageSchema = z.enum(PRODUCTION_STAGES);
export const executionStatusSchema = z.enum(['pending', 'running', 'waiting_approval', 'blocked', 'completed', 'failed', 'cancelled']);
export const runScopeSchema = z.strictObject({ projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema });
export const taskScopeSchema = z.strictObject({ ...runScopeSchema.shape, taskId: uuidSchema, attempt: revisionSchema });
export const handoffEnvelopeSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), ...taskScopeSchema.shape,
  ...creativeBriefSchema.shape, chatId: uuidSchema, targetRole: specialistCrewRoleSchema, stage: productionStageSchema,
  sceneScope: z.array(sceneIdSchema).max(200), objective: textSchema(2000),
  inputArtifacts: z.array(artifactRefSchema.extend({ summary: textSchema(150) })).max(200),
  episodeScriptHash: contentHashSchema.optional(),
  constraints: z.array(textSchema(1000)).max(50), expectedOutput: z.enum(['artifact_ref', 'qc_report', 'plan_summary']),
  outputSchemaVersion: z.literal(ARTIFACT_SCHEMA_VERSION), idempotencyKey: uuidSchema,
  permissionRevision: revisionSchema, execution: executionStampSchema,
}).superRefine((input, ctx) => {
  if (input.targetRole === 'qc_reviewer' && (input.objective !== QC_OBJECTIVE || input.creativeIntent || input.doNotDo.length || input.constraints.length)) {
    ctx.addIssue({ code: 'custom', path: ['objective'], message: '审片只能使用中性审阅要求' });
  }
  if (!input.sceneScope.length && input.targetRole !== 'writer') ctx.addIssue({ code: 'custom', path: ['sceneScope'], message: '只有新原稿创作可以尚未分场' });
  if (new Set(input.sceneScope).size !== input.sceneScope.length) ctx.addIssue({ code: 'custom', path: ['sceneScope'], message: '重复场次' });
  if (new Set(input.inputArtifacts.map(ref => ref.id)).size !== input.inputArtifacts.length) ctx.addIssue({ code: 'custom', path: ['inputArtifacts'], message: '派工必须锁定唯一上游版本' });
  if (input.episodeScriptHash && !['writer', 'script_engineer'].includes(input.targetRole)) ctx.addIssue({ code: 'custom', path: ['episodeScriptHash'], message: '仅全稿改编任务需锁定正式剧本的版本，查阅请用 read_episode' });
  for (const reference of input.inputArtifacts) {
    if (reference.stageId !== input.execution.stageId || reference.projectId !== input.projectId || reference.episodeId && reference.episodeId !== input.episodeId) {
      ctx.addIssue({ code: 'custom', path: ['inputArtifacts'], message: '派工输入越出当前项目或剧集' });
    }
  }
  if (input.targetRole === 'qc_reviewer' && input.expectedOutput !== 'qc_report') ctx.addIssue({ code: 'custom', path: ['expectedOutput'], message: '审片必须交付 QC 报告' });
});
export const handoffOutcomeSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), ...taskScopeSchema.shape,
  targetRole: specialistCrewRoleSchema,
  status: z.enum(['DONE', 'REVISE', 'BLOCKED_MISSING_CAPABILITY', 'NEED_UPSTREAM_FIX']),
  summary: textSchema(500), outputArtifacts: z.array(artifactRefSchema).max(30),
  issues: z.array(contractIssueSchema).max(30),
}).superRefine((outcome, ctx) => {
  if (outcome.status === 'DONE' && outcome.issues.length || outcome.status !== 'DONE' && !outcome.issues.length) ctx.addIssue({ code: 'custom', path: ['status'], message: '交付状态与阻塞问题不一致' });
  if (outcome.outputArtifacts.some(ref => ref.projectId !== outcome.projectId || ref.episodeId && ref.episodeId !== outcome.episodeId)) ctx.addIssue({ code: 'custom', path: ['outputArtifacts'], message: '交付物越出当前任务作用域' });
});

export const approvalSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), ...runScopeSchema.shape,
  id: uuidSchema, action: z.enum(['manuscript', 'visual_asset', 'script_application', 'publish', 'delete']),
  target: artifactRefSchema, status: z.enum(['pending', 'approved', 'rejected']),
  requestedBy: z.literal('director'), decidedBy: z.literal('owner').nullable(), decidedAt: timestampSchema.nullable(),
}).superRefine((approval, ctx) => {
  if (approval.target.projectId !== approval.projectId || approval.target.episodeId && approval.target.episodeId !== approval.episodeId) ctx.addIssue({ code: 'custom', path: ['target'], message: '审批目标作用域错误' });
  if (approval.status === 'pending' ? approval.decidedBy !== null || approval.decidedAt !== null : approval.decidedBy !== 'owner' || approval.decidedAt === null) ctx.addIssue({ code: 'custom', path: ['status'], message: '审批必须明确记录人工决定及时间' });
  const expected = { manuscript: 'manuscript', visual_asset: 'asset', script_application: 'script_candidate', publish: 'script_candidate' } as const;
  if (approval.action !== 'delete' && approval.target.kind !== expected[approval.action]) ctx.addIssue({ code: 'custom', path: ['target'], message: '审批动作与工件类型不匹配' });
});

export const productionRunSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), ...runScopeSchema.shape,
  revision: revisionSchema, template: z.enum(['dialogue', 'suspense', 'multimedia']),
  stage: productionStageSchema, status: executionStatusSchema,
  lastCompletedStage: productionStageSchema.nullable(),
  lockedInputs: z.array(artifactRefSchema).max(200), approvals: z.array(approvalSchema).max(200),
  repairCounts: z.array(z.strictObject({ sceneId: sceneIdSchema, completedRepairs: z.number().int().min(0).max(PRODUCTION_BUDGET.maxSceneRepairs) })).max(200),
  blockedIssues: z.array(contractIssueSchema).max(100), updatedAt: timestampSchema,
}).superRefine((run, ctx) => {
  if (run.lastCompletedStage && PRODUCTION_STAGES.indexOf(run.lastCompletedStage) > PRODUCTION_STAGES.indexOf(run.stage)) ctx.addIssue({ code: 'custom', path: ['lastCompletedStage'], message: '检查点不能先于当前阶段完成' });
  if (new Set(run.repairCounts.map(item => item.sceneId)).size !== run.repairCounts.length) ctx.addIssue({ code: 'custom', path: ['repairCounts'], message: '同场次只有一个返工计数' });
  if (new Set(run.lockedInputs.map(ref => ref.id)).size !== run.lockedInputs.length) ctx.addIssue({ code: 'custom', path: ['lockedInputs'], message: '同一上游必须锁定唯一版本' });
  if (run.lockedInputs.some(ref => ref.projectId !== run.projectId || ref.episodeId && ref.episodeId !== run.episodeId)) ctx.addIssue({ code: 'custom', path: ['lockedInputs'], message: '运行引用越出作用域' });
  if (run.approvals.some(approval => approval.runId !== run.runId || approval.projectId !== run.projectId || approval.episodeId !== run.episodeId)) ctx.addIssue({ code: 'custom', path: ['approvals'], message: '审批属于其他运行' });
  if (PRODUCTION_STAGES.indexOf(run.stage) >= PRODUCTION_STAGES.indexOf('ASSETS_READY')) {
    const manuscript = run.lockedInputs.find(ref => ref.kind === 'manuscript');
    if (!manuscript) ctx.addIssue({ code: 'custom', path: ['lockedInputs'], message: '缺少本次制作依据' });
    for (const approval of run.approvals.filter(item => item.action === 'visual_asset')) {
      const current = run.lockedInputs.find(ref => ref.id === approval.target.id);
      if (!current || !sameArtifact(current, approval.target)) {
        ctx.addIssue({ code: 'custom', path: ['approvals'], message: '视觉审批未绑定当前锁定素材版本' });
      } else if (approval.status !== 'approved') {
        ctx.addIssue({ code: 'custom', path: ['approvals'], message: '关键视觉素材尚未通过群主审批' });
      }
    }
  }
});
export const taskAttemptSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), ...taskScopeSchema.shape, targetRole: specialistCrewRoleSchema,
  status: executionStatusSchema, envelope: handoffEnvelopeSchema,
  toolRounds: z.number().int().nonnegative(), softReminderIssued: z.boolean(),
  outputArtifacts: z.array(artifactRefSchema).max(30), issues: z.array(contractIssueSchema).max(30),
}).superRefine((task, ctx) => {
  for (const key of ['projectId', 'episodeId', 'runId', 'taskId', 'attempt', 'targetRole'] as const) {
    if (task[key] !== task.envelope[key]) ctx.addIssue({ code: 'custom', path: ['envelope', key], message: '派工与执行记录不一致' });
  }
  if (task.status === 'blocked' && !task.issues.length || task.status === 'completed' && task.issues.length) ctx.addIssue({ code: 'custom', path: ['issues'], message: '执行状态必须与阻塞原因一致' });
  if (task.outputArtifacts.some(ref => ref.projectId !== task.projectId || ref.episodeId && ref.episodeId !== task.episodeId)) ctx.addIssue({ code: 'custom', path: ['outputArtifacts'], message: '任务输出越出作用域' });
});
export type HandoffEnvelope = z.infer<typeof handoffEnvelopeSchema>;
export type ProductionRun = z.infer<typeof productionRunSchema>;

export async function handoffReuseKey(raw: unknown) {
  const input = handoffEnvelopeSchema.parse(raw);
  const refs = input.inputArtifacts.map(({ summary: _summary, ...ref }) => ref).sort((a, b) => a.id.localeCompare(b.id));
  return hashContract({ projectId: input.projectId, episodeId: input.episodeId, runId: input.runId, role: input.targetRole, stage: input.stage,
    chatId: input.chatId, ...creativeBrief(input), episodeScriptHash: input.episodeScriptHash ?? null,
    sceneScope: [...input.sceneScope].sort(), objective: input.objective, constraints: input.constraints,
    inputArtifacts: refs, expectedOutput: input.expectedOutput, outputSchemaVersion: input.outputSchemaVersion,
    permissionRevision: input.permissionRevision, execution: input.execution,
  });
}

/** A contract check, not an authentication or database-transaction boundary. */
export const finalEvidenceSchema = z.strictObject({
  ...runScopeSchema.shape,
  manuscript: artifactSchema, candidate: artifactSchema, check: artifactSchema, qc: artifactSchema.optional(),
  manuscriptApproval: approvalSchema.optional(), currentInputs: z.array(artifactRefSchema).min(1).max(200), execution: executionStampSchema,
}).superRefine((input, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  const { manuscript, candidate, check, qc, manuscriptApproval: approval } = input;
  if (new Set(input.currentInputs.map(ref => ref.id)).size !== input.currentInputs.length) issue('currentInputs', '当前工件存在多份版本');
  if (manuscript.kind !== 'manuscript' || candidate.kind !== 'script_candidate' || check.kind !== 'script_check' || qc && qc.kind !== 'qc_report') { issue('candidate', '交付证据类型不正确'); return; }
  for (const [key, artifact] of Object.entries({ manuscript, candidate, check, qc })) {
    if (!artifact) continue;
    if (artifact.projectId !== input.projectId || artifact.episodeId !== input.episodeId || key !== 'manuscript' && artifact.runId !== input.runId) issue(key, '证据作用域或运行不一致');
  }
  if (!['script_engineer', 'director'].includes(candidate.authorRole)) issue('candidate', '候选须由脚本或导演交付');
  if (!sameArtifact(candidate.body.manuscript, artifactRef(manuscript))) issue('manuscript', '候选使用的原稿版本已变化');
  if (!sameArtifact(check.body.candidate, artifactRef(candidate)) || qc && !sameArtifact(qc.body.candidate, artifactRef(candidate))) issue('candidate', '试跑和审片必须对应同一候选');
  if (qc && !sameArtifact(qc.body.check, artifactRef(check))) issue('check', '审片引用了不同试跑凭证');
  if (check.body.coverage !== 'full' || check.body.status !== 'passed') issue('check', '必须完整试跑通过');
  if (canonicalJson(candidate.body.execution) !== canonicalJson(input.execution) || canonicalJson(check.body.execution) !== canonicalJson(input.execution)) issue('execution', '引擎、画幅或能力版本不同，必须重新试跑');
  if (approval && (approval.action !== 'manuscript' || approval.status !== 'approved' || !sameArtifact(approval.target, artifactRef(manuscript)))) issue('manuscriptApproval', '缺少本运行当前原稿的人工确认');
  const dependencies = [candidate.body.manuscript, candidate.body.storyboard, candidate.body.audioCue, ...candidate.upstreamRefs].filter((ref): ref is ArtifactRef => Boolean(ref));
  if (dependencies.some(ref => !input.currentInputs.some(current => sameArtifact(ref, current)))) issue('currentInputs', '上游工件变化，凭证已过期');
});
export async function validateFinalEvidence(raw: unknown) {
  const input = finalEvidenceSchema.parse(raw);
  for (const artifact of [input.manuscript, input.candidate, input.check, input.qc]) {
    if (!artifact) continue;
    if (await hashContract(artifact.body) !== artifact.contentHash) throw new Error(`工件正文与 hash 不一致：${artifact.id}`);
  }
  return input;
}

export const productionSpecification = {
  protocol: PRODUCTION_PROTOCOL, stages: PRODUCTION_STAGES, templates: CREW_TEMPLATES, budget: PRODUCTION_BUDGET,
};
