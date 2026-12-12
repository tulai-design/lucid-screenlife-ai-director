import { assertRunFence, announceRun } from './runFence.ts';
import { visualBlocked, type VisualApproval } from '../director/visualApproval.ts';
import { checkpointArtifact } from './runCheckpoint.ts';
import type { RunFence } from '../director/recoveryProtocol.ts';
import { enforceCandidateRepair, recordReview, requireCurrentReview } from './repairStore.ts';
import { validateCoreDialogue, validateRepairSource } from '../director/repairProtocol.ts';
import { handoffRecordSchema } from '../director/handoffProtocol.ts';
import { artifactTaskCheckpointSchema, artifactTraceSchema } from '../director/artifactJournal.ts';
import { artifactRef, artifactSchema, ARTIFACT_PREFIX, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { ARTIFACT_SCHEMA_VERSION, PRODUCTION_PROTOCOL, hashContract } from '../director/productionContract.ts';
import { artifactFailure, bodyRefs, manuscriptMarkdown, validateArtifactCapabilities, validateArtifactDependencies } from '../director/artifactValidation.ts';
import { validateCandidateReview } from '../director/candidateReview.ts';
import { completeStageCheck } from '../director/scriptDelivery.ts';
import { MANUSCRIPT_TEXT_LIMIT, type StudioRole } from '../director/agentProtocol.ts';
import { database, result, write } from './workspaceDatabase.ts';

export const ARTIFACT_STORES = ['projects', 'episodes', 'chats', 'resources', 'assets', 'artifacts', 'artifactHeads', 'artifactWrites', 'productionRuns', 'taskAttempts', 'traceEvents', 'approvals', 'repairCycles','runLeases','workspaceReceipts','providerOperations'];
export interface ArtifactScope { fence?: RunFence; projectId: string; episodeId: string; runId: string; taskId: string; chatId: string; actor: StudioRole | 'owner' | 'stage' }
export interface ArtifactWrite { kind: ProductionArtifact['kind']; body: unknown; summary: string; idempotencyKey: string; previous?: ArtifactRef; media?: { id: string; file: Blob; name: string; type: string; addedAt: number; source?: unknown } }
export interface ArtifactListing { ref: ArtifactRef; summary: string; authorRole: ProductionArtifact['authorRole']; createdAt: number; status: 'current' | 'stale'; upstreamRefs: ArtifactRef[] }
export const ARTIFACTS_CHANGED = 'lucid:artifacts-changed';

async function scoped(tx: IDBTransaction, scope: ArtifactScope) {
  if(scope.fence)await assertRunFence(tx,scope.fence);
  const project = await result(tx.objectStore('projects').get(scope.projectId));
  const episode = await result(tx.objectStore('episodes').get(scope.episodeId));
  const chat = await result(tx.objectStore('chats').get(scope.chatId));
  if (!project || episode?.projectId !== scope.projectId || chat?.projectId !== scope.projectId || chat?.episodeId !== scope.episodeId) artifactFailure('SCOPE_MISMATCH', '制作任务不属于当前项目、剧集和会话');
  return { episode, chat };
}
export async function currentArtifact(tx: IDBTransaction, ref: ArtifactRef, visited = new Set<string>(), visualEpisodeId = ref.episodeId): Promise<ProductionArtifact> {
  if (visited.has(ref.id)) artifactFailure('STALE_ARTIFACT', '工件依赖出现循环');
  visited.add(ref.id);
  const head = await result<ArtifactRef | undefined>(tx.objectStore('artifactHeads').get(ref.id));
  if (!head || !sameArtifact(head, ref)) artifactFailure('STALE_ARTIFACT', `工件已更新或删除：${ref.id}`);
  const stored = await result(tx.objectStore('artifacts').get([ref.id, ref.revision]));
  const artifact = artifactSchema.parse(stored);
  if (visualEpisodeId && artifact.kind !== 'project_bible' && artifact.upstreamRefs.length) {
    const approvals = await result<VisualApproval[]>(tx.objectStore('approvals').index('projectId').getAll(ref.projectId));
    const visual = approvals.filter(item => item.action === 'visual_asset' && item.episodeId === visualEpisodeId);
    if (artifact.upstreamRefs.some(dependency => visualBlocked(visual, dependency))) artifactFailure('APPROVAL_REQUIRED', '引用的关键图片待审、被拒绝或已被替换');
  }
  if (!await result(tx.objectStore('projects').getKey(ref.projectId)) || ref.episodeId && !await result(tx.objectStore('episodes').getKey(ref.episodeId))) artifactFailure('SCOPE_MISMATCH', '工件所属项目或剧集已删除');
  if (artifact.kind === 'asset') {
    const asset = await result(tx.objectStore('assets').get(ref.id.slice(6)));
    if (!asset || asset.projectId !== ref.projectId || asset.file.size !== artifact.body.byteLength || asset.type !== artifact.body.mime) artifactFailure('ASSET_MISSING', '媒体文件已删除');
  }
  if (artifact.kind === 'manuscript') {
    const resource = await result(tx.objectStore('resources').get(ref.id));
    if (!resource || resource.projectId !== ref.projectId) artifactFailure('STALE_ARTIFACT', '原稿已删除');
  }
  if (artifact.kind === 'qc_report' && artifact.body.review.verdict === 'PASS') {
    const candidate = await result<ProductionArtifact>(tx.objectStore('artifacts').get([artifact.body.candidate.id, artifact.body.candidate.revision]));
    if (candidate.kind === 'script_candidate') await requireCurrentReview(tx, candidate.body.manuscript, artifact.body.candidate, artifactRef(artifact));
  }
  if ('manuscript' in artifact.body && artifact.episodeId) {
    const episode = await result(tx.objectStore('episodes').get(artifact.episodeId));
    if (episode.selectedManuscriptId) await requireManuscriptApproval(tx, episode, artifact.body.manuscript);
  }
  for (const dependency of artifact.upstreamRefs) await currentArtifact(tx, dependency, new Set(visited), visualEpisodeId);
  return artifact;
}
export async function readArtifact(scope: Pick<ArtifactScope, 'projectId' | 'episodeId' | 'actor'>, ref: ArtifactRef, allowed?: readonly ArtifactRef[]): Promise<ProductionArtifact> {
  if (ref.projectId !== scope.projectId || ref.episodeId && ref.episodeId !== scope.episodeId) artifactFailure('SCOPE_MISMATCH', '不能读取其他项目或剧集工件');
  if (allowed && !allowed.some(item => sameArtifact(item, ref))) artifactFailure('PERMISSION_DENIED', '工件不在本次任务白名单');
  const readable = { director: null, writer: ['project_bible', 'manuscript', 'asset'], art_director: ['project_bible', 'manuscript', 'storyboard', 'asset'],
    cinematographer: ['project_bible', 'manuscript', 'storyboard', 'audio_cue', 'asset', 'script_check'], sound_designer: ['project_bible', 'manuscript', 'audio_cue', 'asset'],
    script_engineer: ['project_bible', 'manuscript', 'storyboard', 'audio_cue', 'asset', 'script_candidate', 'script_check', 'qc_report'], qc_reviewer: ['manuscript', 'script_candidate', 'script_check', 'qc_report'], owner: null, stage: null };
  const kinds = readable[scope.actor];
  if (kinds && !kinds.includes(ref.kind)) artifactFailure('PERMISSION_DENIED', '角色不能读取此类工件');
  const db = await database();
  const tx = db.transaction(['projects', 'episodes', 'artifacts', 'artifactHeads', 'assets', 'resources', 'approvals', 'repairCycles']);
  const artifact = await currentArtifact(tx, ref);
  if (await hashContract(artifact.body) !== ref.contentHash) artifactFailure('INVALID_CONTRACT', '工件正文 hash 不一致');
  return artifact;
}
export async function listArtifacts(projectId: string): Promise<ArtifactListing[]> {
  const db = await database();
  const tx = db.transaction(['projects', 'episodes', 'artifactHeads', 'artifacts', 'assets', 'resources', 'approvals', 'repairCycles']);
  const heads = await result<ArtifactRef[]>(tx.objectStore('artifactHeads').index('projectId').getAll(projectId));
  return Promise.all(heads.map(async ref => {
    const artifact = await result<ProductionArtifact>(tx.objectStore('artifacts').get([ref.id, ref.revision]));
    let status: ArtifactListing['status'] = 'current';
    try { await currentArtifact(tx, ref); } catch { status = 'stale'; }
    return { ref, status, summary: artifact.summary, authorRole: artifact.authorRole, createdAt: artifact.createdAt, upstreamRefs: artifact.upstreamRefs };
  }));
}
export async function saveArtifact(scope: ArtifactScope, request: ArtifactWrite, signal?: AbortSignal): Promise<ProductionArtifact> {
  signal?.throwIfAborted();
  if (request.previous && (request.previous.projectId !== scope.projectId || request.previous.episodeId && request.previous.episodeId !== scope.episodeId || request.previous.kind !== request.kind)) artifactFailure('SCOPE_MISMATCH', '不能修订其他项目、剧集或类型的工件');
  const upstreamRefs = bodyRefs(request.body);
  const dependencies = await Promise.all(upstreamRefs.map(ref => readArtifact({ ...scope, episodeId: request.kind === 'project_bible' ? ref.episodeId ?? scope.episodeId : scope.episodeId, actor: 'owner' }, ref)));
  validateArtifactDependencies(request.kind, request.body, dependencies);
  const id = request.previous?.id ?? `${ARTIFACT_PREFIX[request.kind]}:${request.kind === 'asset' && request.media ? request.media.id : crypto.randomUUID()}`;
  const payload = artifactSchema.parse({
    schemaVersion: ARTIFACT_SCHEMA_VERSION, projectId: scope.projectId, episodeId: request.kind === 'asset' || request.kind === 'project_bible' ? null : scope.episodeId, runId: scope.runId, taskId: scope.taskId,
    id, kind: request.kind, revision: (request.previous?.revision ?? 0) + 1, contentHash: 'sha256:' + '0'.repeat(64),
    authorRole: scope.actor, createdAt: Date.now(), sceneIds: [], upstreamRefs, summary: request.summary, body: request.body,
  });
  if (payload.kind === 'manuscript') payload.sceneIds = payload.body.scenes.map(scene => scene.id);
  else if (payload.kind === 'storyboard') payload.sceneIds = payload.body.scenes.map(scene => scene.sceneId);
  else if (payload.kind === 'audio_cue') payload.sceneIds = [...new Set([...payload.body.cues, ...payload.body.silence].map(cue => cue.beat.sceneId))];
  else if (payload.kind === 'script_candidate') payload.sceneIds = [...new Set(payload.body.lineMap.map(row => row.beat.sceneId))];
  else if (payload.kind === 'script_check') payload.sceneIds = payload.body.sceneStates.map(scene => scene.sceneId);
  if (payload.kind === 'manuscript' && manuscriptMarkdown(payload.body).length > MANUSCRIPT_TEXT_LIMIT) artifactFailure('INVALID_CONTRACT', '原稿正文过长，请拆分剧集或精简内容', ['scenes']);
  if (new TextEncoder().encode(JSON.stringify(payload)).length > 1_500_000) artifactFailure('INVALID_CONTRACT', '工件超过读取通道容量，请缩小交付范围', ['body']);
  payload.contentHash = await hashContract(payload.body);
  if (payload.kind === 'asset') {
    if (!request.media || `asset:${request.media.id}` !== payload.id || request.media.file.size !== payload.body.byteLength || request.media.file.type !== payload.body.mime || request.media.type !== payload.body.mime || await hashMedia(request.media.file) !== payload.body.fileHash) artifactFailure('ASSET_MISSING', '媒体正文与实际文件不一致');
  }
  if (payload.kind === 'script_check') {
    const candidate = dependencies.find(item => item.kind === 'script_candidate');
    const evidence = payload.body.runtimeReport.evidence;
    if (candidate?.kind !== 'script_candidate' || !evidence || evidence.sourceHash !== await hashContract(candidate.body.script) || payload.body.status !== payload.body.runtimeReport.status || payload.body.coverage !== evidence.coverage || payload.body.checkedSteps !== payload.body.runtimeReport.checkedSteps || JSON.stringify(payload.body.execution) !== JSON.stringify(candidate.body.execution)) artifactFailure('EVIDENCE_MISSING', '试跑与候选工件不一致');
  }
  if (payload.kind === 'qc_report') {
    const candidate = dependencies.find(item => item.kind === 'script_candidate');
    const check = dependencies.find(item => item.kind === 'script_check');
    if (candidate?.kind !== 'script_candidate' || check?.kind !== 'script_check' || !sameArtifact(check.body.candidate, artifactRef(candidate))) artifactFailure('EVIDENCE_MISSING', '审片候选与凭证不一致');
    const manuscript = await readArtifact({ ...scope, actor: 'owner' }, candidate.body.manuscript);
    if (manuscript.kind !== 'manuscript') artifactFailure('EVIDENCE_MISSING', '缺少原稿');
    await validateCandidateReview(payload.body.review, { script: candidate.body.script, checkId: check.body.checkId, evidence: check.body.runtimeReport.evidence, manuscript: { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.body) } });
    if (payload.body.review.verdict === 'PASS' && !completeStageCheck(candidate.body.script, check.body.runtimeReport)) artifactFailure('EVIDENCE_MISSING', 'PASS 需要全稿通过');
  }
  if (payload.kind === 'script_candidate') { const manuscript = dependencies.find(item => item.kind === 'manuscript'); if (manuscript?.kind === 'manuscript') validateCoreDialogue(payload.body.script, manuscript); }
  if (payload.kind === 'script_candidate' && payload.body.repairOf) {
    const review = dependencies.find(item => item.kind === 'qc_report');
    const manuscript = dependencies.find(item => item.kind === 'manuscript');
    if (review?.kind !== 'qc_report' || manuscript?.kind !== 'manuscript') artifactFailure('EVIDENCE_MISSING', '缺少返工锁定输入');
    const source = await readArtifact({ ...scope, actor: 'owner' }, review.body.candidate);
    if (source.kind !== 'script_candidate') artifactFailure('EVIDENCE_MISSING', '缺少返工原候选');
    validateRepairSource(source.body.script, payload.body.script, { candidate: review.body.candidate, review: artifactRef(review), sceneScope: payload.body.repairScenes ?? [], findings: review.body.review.findings, preserve: review.body.review.preserve }, manuscript);
  }
  const requestHash = await hashContract({ projectId:scope.projectId,episodeId:scope.episodeId,chatId:scope.chatId,runId:scope.runId,taskId:scope.taskId,actor:scope.actor, kind: request.kind, body: payload.body, summary: request.summary, previous: request.previous ?? null });
  const writeKey = `${scope.projectId}:${scope.runId}:${scope.taskId}:${request.idempotencyKey}`;
  const saved = await write(ARTIFACT_STORES, async tx => {
    signal?.throwIfAborted();
    const { episode } = await scoped(tx, scope);
    if (request.kind !== 'project_bible' && upstreamRefs.length) {
      const approvals = await result<VisualApproval[]>(tx.objectStore('approvals').index('projectId').getAll(scope.projectId));
      const visual = approvals.filter(item => item.action === 'visual_asset' && item.episodeId === scope.episodeId);
      if (upstreamRefs.some(ref => visualBlocked(visual, ref))) artifactFailure('APPROVAL_REQUIRED', '请先确认关键视觉素材或替换被拒绝的图片');
    }
    const manuscriptRef = upstreamRefs.find(ref => ref.kind === 'manuscript') ?? dependencies.find(item => item.kind === 'script_candidate')?.body.manuscript;
    if (request.kind === 'project_bible') {
      const approvals = await result(tx.objectStore('approvals').index('projectId').getAll(scope.projectId));
      for (const ref of upstreamRefs.filter(ref => ref.kind === 'manuscript')) if (!approvals.some(approval => approval.status === 'approved' && sameArtifact(approval.target, ref))) artifactFailure('APPROVAL_REQUIRED', '项目设定只能引用已确认原稿');
    } else if (manuscriptRef && episode.selectedManuscriptId) await requireManuscriptApproval(tx, episode, manuscriptRef);
    const previousWrite = await result<{ requestHash: string; ref: ArtifactRef } | undefined>(tx.objectStore('artifactWrites').get(writeKey));
    if (previousWrite) {
      if (previousWrite.requestHash !== requestHash) artifactFailure('INVALID_CONTRACT', '相同幂等键的内容发生变化');
      return currentArtifact(tx, previousWrite.ref);
    }
    const head = await result<ArtifactRef | undefined>(tx.objectStore('artifactHeads').get(id));
    if (request.previous ? !head || !sameArtifact(head, request.previous) : Boolean(head)) artifactFailure('STALE_ARTIFACT', '保存前工件版本已变化');
    for (const ref of upstreamRefs) {
      const current = await currentArtifact(tx, ref, undefined, request.kind === 'project_bible' ? ref.episodeId : scope.episodeId);
      if (current.projectId !== scope.projectId || request.kind !== 'project_bible' && current.episodeId && current.episodeId !== scope.episodeId) artifactFailure('SCOPE_MISMATCH', '跨项目或剧集引用');
    }
    const heads = await result<ArtifactRef[]>(tx.objectStore('artifactHeads').index('projectId').getAll(scope.projectId));
    validateArtifactCapabilities(request.kind, payload.body, heads);
    if (request.media) await result(tx.objectStore('assets').put({ ...request.media, projectId: scope.projectId }));
    if (payload.kind === 'manuscript') await result(tx.objectStore('resources').put({ id: payload.id, projectId: scope.projectId, kind: 'manuscript',
      title: payload.body.title, text: manuscriptMarkdown(payload.body), chatId: scope.chatId, messageId: scope.taskId, createdAt: payload.createdAt, artifact: artifactRef(payload) }));
    if (payload.kind === 'script_candidate') await enforceCandidateRepair(tx, payload);
    if (payload.kind === 'qc_report') {
      const candidate = dependencies.find(item => item.kind === 'script_candidate');
      const check = dependencies.find(item => item.kind === 'script_check');
      if (candidate && check) await recordReview(tx, payload, candidate, check.body.runtimeReport.evidence);
    }
    const ref = artifactRef(payload);
    await result(tx.objectStore('artifacts').add(payload));
    await result(tx.objectStore('artifactHeads').put(ref));
    await result(tx.objectStore('artifactWrites').add({ id: writeKey, projectId: scope.projectId, requestHash, ref }));
    await checkpointArtifact(tx,payload);
    const task = await result(tx.objectStore('taskAttempts').get(scope.taskId));
    if (task?.envelope) {
      if (task.state !== 'running') artifactFailure('INVALID_CONTRACT', '任务已结束，不能写入迟到工件');
      await result(tx.objectStore('taskAttempts').put(handoffRecordSchema.parse({ ...task, outputArtifacts: [...task.outputArtifacts.filter((item: ArtifactRef) => item.id !== ref.id), ref], updatedAt: Date.now() })));
    } else await result(tx.objectStore('taskAttempts').put(artifactTaskCheckpointSchema.parse({ id: scope.taskId, projectId: scope.projectId, episodeId: scope.episodeId, runId: scope.runId, actor: scope.actor, lastArtifact: ref, status: 'persisted' })));
    await result(tx.objectStore('traceEvents').add(artifactTraceSchema.parse({ id: crypto.randomUUID(), projectId: scope.projectId, episodeId: scope.episodeId, runId: scope.runId, taskId: scope.taskId, type: 'artifact-saved', ref, at: Date.now() })));
    signal?.throwIfAborted();
    return payload;
  });
  announceRun();
  window.dispatchEvent(new CustomEvent(ARTIFACTS_CHANGED, { detail: scope.projectId }));
  return saved;
}

/** Explicit historical inspection for the owner; model reads always use readArtifact. */
export async function inspectArtifact(projectId: string, ref: ArtifactRef) {
  if (ref.projectId !== projectId) artifactFailure('SCOPE_MISMATCH', '不能打开其他项目工件');
  const db = await database();
  const value = await result(txStore(db, 'artifacts').get([ref.id, ref.revision]));
  return artifactSchema.parse(value);
}
function txStore(db: IDBDatabase, name: string) { return db.transaction(name).objectStore(name); }

export async function requireManuscriptApproval(tx: IDBTransaction, episode: { id: string; selectedManuscriptId?: string; manuscriptApprovalId?: string }, ref: ArtifactRef) {
  const approval = await result(tx.objectStore('approvals').get(episode.manuscriptApprovalId ?? ''));
  if (episode.selectedManuscriptId !== ref.id || approval?.status !== 'approved' || !sameArtifact(approval.target, ref)) artifactFailure('APPROVAL_REQUIRED', '请群主确认当前版本原稿');
}

export async function mediaArtifact(asset: { id: string; projectId: string; name: string; type: string; file: Blob; addedAt: number }): Promise<ProductionArtifact | undefined> {
  if (!/^(image|audio|video)\//.test(asset.type)) return;
  const fileHash = await hashMedia(asset.file);
  const body = { name: asset.name, mediaType: asset.type.split('/')[0], mime: asset.type, byteLength: asset.file.size,
    fileHash, purpose: asset.name, origin: { kind: 'upload' } };
  return artifactSchema.parse({ schemaVersion: ARTIFACT_SCHEMA_VERSION, projectId: asset.projectId, episodeId: null, runId: null, taskId: null,
    id: `asset:${asset.id}`, kind: 'asset', revision: 1, contentHash: await hashContract(body), authorRole: 'owner', createdAt: asset.addedAt, sceneIds: [], upstreamRefs: [], summary: asset.name, body });
}
export async function putMediaArtifact(tx: IDBTransaction, artifact: ProductionArtifact | undefined) {
  if (!artifact) return;
  await result(tx.objectStore('artifacts').add(artifact));
  await result(tx.objectStore('artifactHeads').add(artifactRef(artifact)));
}

async function hashMedia(file: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return `sha256:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
