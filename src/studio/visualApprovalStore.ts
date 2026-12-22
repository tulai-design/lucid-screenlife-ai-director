import { sameArtifact } from '../director/artifactProtocol.ts';
import { EMPTY_QUEUE, putQueuedMessage, queueHead, removeQueuedMessage, waitingForVisual } from './messageQueue.ts';
import { visualDecisionText, type VisualAction, type VisualDecision, visualRequestSchema, type VisualApproval, type VisualRequest } from '../director/visualApproval.ts';
import { hashContract } from '../director/productionContract.ts';
import { ARTIFACTS_CHANGED, ARTIFACT_STORES, currentArtifact, type ArtifactScope } from './artifactStore.ts';
import { assertRunFence, announceRun } from './runFence.ts';
import { result, write } from './workspaceDatabase.ts';
import type { StudioChat } from './projectStore.ts';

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

async function approvalFor(tx: IDBTransaction, chat: StudioChat, id: string) {
  const row = await result<VisualApproval>(tx.objectStore('approvals').get(id));
  const card = chat.visualApprovals?.find(item => item.id === id);
  if (!row || !card || row.action !== 'visual_asset' || row.chatId !== chat.id || row.projectId !== chat.projectId ||
      row.episodeId !== chat.episodeId || row.taskId !== card.taskId || row.status !== card.status ||
      !sameArtifact(row.target, card.target)) throw Error('关键图审批已变化，请刷新查看');
  return row;
}

export async function requireVisualDecision(tx: IDBTransaction, chat: StudioChat, pick: VisualDecision, runId: string) {
  const row = await approvalFor(tx, chat, pick.approvalId);
  if (row.continuationId !== runId || row.status !== (pick.action === 'cut' ? 'approved' : 'rejected') ||
      row.decidedBy !== 'owner' || !sameArtifact(row.target, pick.target)) throw Error('关键图决定已变化，不能继续');
  await currentArtifact(tx, row.target);
}

export async function decideVisualApproval(card: VisualApproval, action: VisualAction, reason = '', model?: string, tulaiTerms?: import('../director/tulai.ts').ChatTerms[]) {
  const { projectId, chatId, id } = card;
  if (action === 'reject' && !reason.trim()) throw Error('请填写希望美术修改的内容');
  if (reason.length > 2000) throw Error('修改意见最多 2000 字');
  const saved = await write(ARTIFACT_STORES, async tx => {
    const chat = await result<StudioChat>(tx.objectStore('chats').get(chatId));
    const episode = await result(tx.objectStore('episodes').get(card.episodeId));
    if (chat?.projectId !== projectId || chat.episodeId !== card.episodeId || episode?.projectId !== projectId) throw Error('审批会话不存在');
    const previous = await approvalFor(tx, chat, id);
    if (previous.taskId !== card.taskId || !sameArtifact(previous.target, card.target)) throw Error('送审图片版本已变化');
    const status = action === 'reject' || action === 'redo' ? 'rejected' : 'approved';
    const continuing = action === 'cut' || action === 'redo';
    if (previous.status === status && (!continuing || previous.continuationId)) {
      if (action === 'reject' && previous.reason !== reason.trim()) throw Error('另一窗口已提交不同的修改意见');
      return previous;
    }
    if (previous.status !== card.status || (action === 'redo' ? previous.status !== 'rejected' :
        previous.status !== 'pending' && !(action === 'cut' && previous.status === 'approved'))) {
      throw Error('此审批已经处理，请刷新后查看结果');
    }
    if (action !== 'reject') await currentArtifact(tx, previous.target);
    const next: VisualApproval = previous.status === 'pending' ? {
      ...previous, status, reason: action === 'reject' ? reason.trim() : '', decidedBy: 'owner', decidedAt: Date.now(),
    } : { ...previous };
    if (continuing) {
      if (!model) throw Error('请选择导演模型');
      // Attach the decision to the original request atomically, preserving the author's words and attachments.
      const queue = chat.messageQueue ?? EMPTY_QUEUE;
      const queued = action === 'cut' && waitingForVisual(chat)?.id === id ? queueHead(queue) : undefined;
      next.continuationId = queued?.id ?? crypto.randomUUID();
      chat.messageQueue = putQueuedMessage(queued ? removeQueuedMessage(queue, queued.id) : queue, {
        ...(queued ? { ...queued, version: queued.version + 1 } : {
          id: next.continuationId, version: 0, model, files: [], sources: [], text: visualDecisionText(next), tulaiTerms,
        }),
        visualDecision: { approvalId: id, target: next.target, action },
      }, true);
    }
    await result(tx.objectStore('approvals').put(next));
    await result(tx.objectStore('chats').put({ ...chat, visualApprovals: chat.visualApprovals?.map(item => item.id === id ? next : item), updatedAt: Date.now() }));
    return next;
  });
  announceRun();
  window.dispatchEvent(new CustomEvent(ARTIFACTS_CHANGED));
  return saved;
}
