import { z } from 'zod';
import { artifactRefSchema, sameArtifact, type ArtifactRef } from './artifactProtocol.ts';
import { beatRefSchema, textSchema, uuidSchema } from './productionContract.ts';

export const visualRequestSchema = z.strictObject({
  idempotencyKey: uuidSchema,
  target: artifactRefSchema.refine(ref => ref.kind === 'asset', '需要图片素材工件'),
  purpose: textSchema(1000),
  composition: textSchema(1000),
  beats: z.array(beatRefSchema).max(100),
  replaces: uuidSchema.optional(),
});
export type VisualRequest = z.infer<typeof visualRequestSchema>;
export const visualDecisionSchema = z.strictObject({
  approvalId: uuidSchema, action: z.enum(['cut', 'redo']), target: visualRequestSchema.shape.target,
});
export type VisualDecision = z.infer<typeof visualDecisionSchema>;
export type VisualAction = VisualDecision['action'] | 'select' | 'reject';
export interface VisualApproval {
  continuationId?: string;
  id: string;
  projectId: string;
  episodeId: string;
  chatId: string;
  runId: string;
  taskId: string;
  target: ArtifactRef;
  purpose: string;
  composition: string;
  beats: VisualRequest['beats'];
  status: 'pending' | 'approved' | 'rejected' | 'superseded';
  action: 'visual_asset';
  requestedBy: 'director';
  decidedBy: 'owner' | null;
  reason: string;
  createdAt: number;
  decidedAt?: number;
  replaces?: string;
}
export function blockingVisualApproval(approvals: VisualApproval[], refs: ArtifactRef[]) {
  return approvals.find(item => item.status !== 'approved' && refs.some(ref => sameArtifact(item.target, ref)));
}
export function visualBlocked(approvals: VisualApproval[], ref: ArtifactRef) {
  return Boolean(blockingVisualApproval(approvals, [ref]));
}
export function visualDecisionText(item: VisualApproval) {
  const target = JSON.stringify(item.target);
  const scope = item.beats.map(beat => `${beat.sceneId}/${beat.beatId}`).join('、') || '剧集封面';
  return item.status === 'approved'
    ? `群主已确认关键图片审批 ${item.id}，用途：${item.purpose}，范围：${scope}，素材版本：${target}。采用此图并更新粗剪，沿用原稿和无关场次。`
    : `群主拒绝关键图片审批 ${item.id}，用途：${item.purpose}，范围：${scope}，构图：${item.composition}，原因：${item.reason}，素材版本：${target}。请导演派美术仅重做相关图片。新图保存后调用 request_visual_approval，replaces 设为 ${item.id}，重新送审。保留无关场次和原稿。`;
}
