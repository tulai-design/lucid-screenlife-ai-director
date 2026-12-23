import { creativeBriefSchema } from './creativeBrief.ts';
import { z } from 'zod';
import { artifactRefSchema } from './artifactProtocol.ts';
import { stageBindingSchema, PRODUCTION_PROTOCOL, contentHashSchema, revisionSchema, timestampSchema, uuidSchema, workspaceIdSchema, framingSchema } from './productionContract.ts';
import type { AgentInput } from './agentProtocol.ts';

export const runFenceSchema = z.strictObject({ projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema, attempt: revisionSchema, token: uuidSchema });
export type RunFence = z.infer<typeof runFenceSchema>;
export const receiptBindingSchema = runFenceSchema.extend({ taskId: uuidSchema, taskAttempt: revisionSchema, idempotencyKey: z.string().min(1).max(200) });
export type ReceiptBinding = z.infer<typeof receiptBindingSchema>;
export const RUN_STAGES = ['INIT','MANUSCRIPT_SAVED','PREPARATION_SAVED','STORYBOARD_READY','CANDIDATE_SAVED','SCRIPT_CHECKED','QC_PASSED','PROPOSED'] as const;
export const RUN_STAGE_LABELS = { INIT:'准备制作', MANUSCRIPT_SAVED:'原稿已保存', PREPARATION_SAVED:'已保存筹备资料', CANDIDATE_SAVED:'已保存候选剧本', STORYBOARD_READY:'分镜已准备', SCRIPT_CHECKED:'全稿试跑完成', QC_PASSED:'审片通过', PROPOSED:'提案待确认' } as const;
// A paid response with tool calls is complete even when there is not
// enough balance for the model to read the results yet. Keep only that
// public exchange in the owning run, never credentials or native state.
export const toolReturnSchema = z.strictObject({
  target: z.union([z.literal('director'), uuidSchema]), tierId: z.string().max(128),
  order: uuidSchema, text: z.string().max(1_100_000).nullable(),
  calls: z.array(z.strictObject({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/),
    args: z.string().min(2).max(262_144), result: z.string().min(1).max(1_100_000),
  })).min(1).max(32),
}).refine(row => new Set(row.calls.map(c => c.id)).size === row.calls.length &&
  JSON.stringify(row).length <= 1_600_000);
export type ToolReturn = z.infer<typeof toolReturnSchema>;
export const recoveryRunSchema = z.strictObject({
  toolReturn: toolReturnSchema.optional(),
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), id: uuidSchema, projectId: workspaceIdSchema, episodeId: workspaceIdSchema, chatId: uuidSchema,
  attempt: revisionSchema, revision: revisionSchema, token: uuidSchema.nullable(), updatedAt: timestampSchema,
  status: z.enum(['pending','running','background','paused','failed','waiting_approval','completed','superseded']), reason: z.string().max(500),
  pausedTier: z.string().min(1).optional(),
  stage: z.enum(RUN_STAGES), lastCompletedStage: z.enum(RUN_STAGES), template: z.enum(['dialogue','suspense','multimedia']),
  outputs: z.array(artifactRefSchema).max(500), lockedInputs: z.array(artifactRefSchema).max(500),
  manuscript: artifactRefSchema.nullable(), manuscriptApprovalId: uuidSchema.nullable(), episodeRevision: z.number().int().nonnegative(), scriptHash: contentHashSchema,
  framing: framingSchema, snapshot: z.custom<AgentInput>(value => Boolean(value && typeof value === 'object' &&
    'stageBinding' in value && stageBindingSchema.safeParse(value.stageBinding).success &&
    'creativeBrief' in value && creativeBriefSchema.safeParse(value.creativeBrief).success)).optional(),
});
export type RecoveryRun = z.infer<typeof recoveryRunSchema>;
export const providerOperationSchema = z.strictObject({
  id: uuidSchema, projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema, taskId: uuidSchema,
  actor: z.enum(['director','art_director']), requestHash: contentHashSchema, args: z.strictObject({prompt:z.string().min(1).max(4000),size:z.string().max(20)}),
  state: z.enum(['submitting','submitted','completed','unknown','failed']), providerTaskId: z.string().max(160).nullable(),
  baseUrl: z.string(), model: z.string(), version: z.string(), resolution: z.string(), updatedAt: timestampSchema, reason: z.string().max(500),
});
export type ProviderOperation = z.infer<typeof providerOperationSchema>;
