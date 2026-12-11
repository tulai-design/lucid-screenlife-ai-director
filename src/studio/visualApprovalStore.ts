import { sameArtifact } from '../director/artifactProtocol';
import { visualRequestSchema, type VisualApproval, type VisualRequest } from '../director/visualApproval';
import { hashContract } from '../director/productionContract';
import { ARTIFACTS_CHANGED, ARTIFACT_STORES, currentArtifact, type ArtifactScope } from './artifactStore';
import { assertRunFence, announceRun } from './runFence';
import { result, write } from './workspaceDatabase';
import type { StudioChat } from './projectStore';

export async function requestVisualApproval(scope: ArtifactScope, raw: VisualRequest) {
  if (scope.actor !== 'director') throw new Error('只有导演可以提交视觉审批');
  const data = visualRequestSchema.parse(raw);
  if (data.target.projectId !== scope.projectId || data.target.episodeId && data.target.episodeId !== scope.episodeId) throw new Error('不能送审其他项目或剧集的素材');
  const signature = await hashContract(data);
  const saved = await write(ARTIFACT_STORES, async tx => {
    if (scope.fence) await assertRunFence(tx, scope.fence);
    const chat = await result<StudioChat>(tx.objectStore('chats').get(scope.chatId));
    const episode = await result(tx.objectStore('episodes').get(scope.episodeId));
    if (chat?.projectId !== scope.projectId || chat.episodeId !== scope.episodeId || episode?.projectId !== scope.projectId) throw new Error('审批会话作用域错误');
    const store = tx.objectStore('approvals');
    const existing = await result(store.get(data.idempotencyKey));
    if (existing) {
      if (existing.signature !== signature || existing.chatId !== scope.chatId || existing.runId !== scope.runId) throw new Error('审批幂等键已被其他请求占用');
      return existing as VisualApproval;
    }
    const asset = await currentArtifact(tx, data.target);
    if (asset.kind !== 'asset' || asset.body.mediaType !== 'image') throw new Error('只能送审真实图片素材');
    if (data.beats.length) {
      const manuscript = await result(tx.objectStore('resources').get(episode?.selectedManuscriptId ?? ''));
      if (!manuscript?.artifact) throw new Error('Scene/Beat 送审需要本集已定稿的原稿');
      const original = await currentArtifact(tx, manuscript.artifact);
      if (original.kind !== 'manuscript' || data.beats.some(beat => !original.body.scenes.some(scene => scene.id === beat.sceneId && scene.beats.some(item => item.id === beat.beatId)))) throw new Error('送审的 Scene/Beat 不属于当前定稿');
    }
    let approvals = chat.visualApprovals ?? [];
    if (data.replaces) {
      const previous = approvals.find(item => item.id === data.replaces);
      if (!previous || previous.status !== 'rejected') throw new Error('只能替换本群已拒绝的视觉审批');
      if (sameArtifact(previous.target, data.target)) throw new Error('请提供重做后的新图片版本');
      const superseded = { ...previous, status: 'superseded' as const };
      const persisted = await result(store.get(previous.id));
      await result(store.put({ ...persisted, ...superseded }));
      approvals = approvals.map(item => item.id === previous.id ? superseded : item);
    } else {
      const duplicate = approvals.find(item => sameArtifact(item.target, data.target) && item.status !== 'superseded');
      if (duplicate) throw new Error('该图片已有审批，请使用现有审批或提供替换版本');
    }
    const approval: VisualApproval = {
      id: data.idempotencyKey, projectId: scope.projectId, episodeId: scope.episodeId, chatId: scope.chatId,
      runId: scope.runId, taskId: scope.taskId, target: data.target, purpose: data.purpose, composition: data.composition,
      beats: data.beats, status: 'pending', action: 'visual_asset', reason: '', createdAt: Date.now(),
      requestedBy: 'director', decidedBy: null,
      ...(data.replaces && { replaces: data.replaces }),
    };
    await result(store.add({ ...approval, signature }));
    await result(tx.objectStore('chats').put({ ...chat, visualApprovals: [...approvals, approval], updatedAt: Date.now() }));
    return approval;
  });
  announceRun();
  window.dispatchEvent(new CustomEvent(ARTIFACTS_CHANGED));
  return saved;
}

export async function decideVisualApproval(projectId: string, chatId: string, id: string, approved: boolean, reason: string) {
  if (!approved && !reason.trim()) throw new Error('请填写希望美术修改的内容');
  if (reason.length > 2000) throw new Error('修改意见最多 2000 字');
  const saved = await write(ARTIFACT_STORES, async tx => {
    const chat = await result<StudioChat>(tx.objectStore('chats').get(chatId));
    if (chat?.projectId !== projectId) throw new Error('审批会话不存在');
    const store = tx.objectStore('approvals');
    const previous = await result<VisualApproval>(store.get(id));
    if (!previous || previous.chatId !== chatId || previous.projectId !== projectId) throw new Error('审批不属于当前群聊');
    if (previous.status !== 'pending') throw new Error('此审批已经处理，请刷新后查看结果');
    if (approved) await currentArtifact(tx, previous.target);
    const next: VisualApproval = { ...previous, status: approved ? 'approved' : 'rejected', reason: reason.trim(), decidedBy: 'owner', decidedAt: Date.now() };
    await result(store.put(next));
    await result(tx.objectStore('chats').put({ ...chat, visualApprovals: chat.visualApprovals?.map(item => item.id === id ? next : item), updatedAt: Date.now() }));
    return next;
  });
  announceRun();
  window.dispatchEvent(new CustomEvent(ARTIFACTS_CHANGED));
  return saved;
}
