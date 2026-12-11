import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { needsPlaybackEvidence, type CandidateReview } from '../director/candidateReview.ts';
import type { StageEvidence } from '../director/stageEvidence.ts';
import { artifactFailure } from '../director/artifactValidation.ts';
import { repairAssignmentSchema, type RepairAssignment } from '../director/repairProtocol.ts';
import { database, result } from './workspaceDatabase.ts';

type Attempt = { taskId: string; state: 'reserved' | 'submitted' | 'reviewed' | 'cancelled'; candidate?: ArtifactRef };
interface RepairCycle {
  id: string; projectId: string; episodeId: string; productionRunId: string; manuscript: ArtifactRef;
  candidate: ArtifactRef; review: ArtifactRef; verdict: CandidateReview['verdict']; findings: CandidateReview['findings']; preserve: CandidateReview['preserve'];
  pendingCandidate?: ArtifactRef; failedScenes: string[]; attempts: Record<string, Attempt[]>; needsPlayback?: boolean;
}
const key = (manuscript: ArtifactRef) => `repair:${manuscript.projectId}:${manuscript.episodeId}:${manuscript.id}:${manuscript.revision}:${manuscript.contentHash}`;
export async function reserveRepair(tx: IDBTransaction, manuscript: ArtifactRef, taskId: string, scenes: string[]): Promise<RepairAssignment | undefined> {
  const store = tx.objectStore('repairCycles');
  const cycle = await result<RepairCycle | undefined>(store.get(key(manuscript)));
  if (!cycle || cycle.verdict === 'PASS') return;
  const selected = cycle.failedScenes.filter(scene => scenes.includes(scene));
  if (!selected.length) artifactFailure('EVIDENCE_MISSING', '当前候选仍有未处理问题，请派工报告定位的场次');
  if (cycle.needsPlayback || !cycle.findings.length) artifactFailure('EVIDENCE_MISSING', '当前阻塞是证据不足，请审片复验原候选，不能通过改稿消耗修复次数', ['playback', 'sampling']);
  for (const scene of selected) {
    const attempts = cycle.attempts[scene] ?? [];
    if (attempts.some(attempt => attempt.state === 'reserved' || attempt.state === 'submitted')) artifactFailure('INVALID_CONTRACT', `${scene} 的返工尚未完成或待复审`);
    if (attempts.length >= 2) artifactFailure('BUDGET_EXCEEDED', `${scene} 已完成两轮定点返工仍未通过，请导演列出分歧并等待群主决定`);
    cycle.attempts[scene] = [...attempts, { taskId, state: 'reserved' }];
  }
  await result(store.put(cycle));
  return repairAssignmentSchema.parse({ candidate: cycle.candidate, review: cycle.review, sceneScope: selected,
    findings: cycle.findings.filter(issue => selected.includes(issue.beat.sceneId)), preserve: cycle.preserve });
}
export async function enforceCandidateRepair(tx: IDBTransaction, candidate: Extract<ProductionArtifact, { kind: 'script_candidate' }>) {
  const store = tx.objectStore('repairCycles'), cycle = await result<RepairCycle | undefined>(store.get(key(candidate.body.manuscript)));
  if (!cycle) return;
  if (cycle.verdict === 'PASS') { cycle.pendingCandidate = artifactRef(candidate); await result(store.put(cycle)); return; }
  if (!candidate.body.repairOf || !sameArtifact(candidate.body.repairOf, cycle.review)) artifactFailure('EVIDENCE_MISSING', '有待修复的审片报告，必须通过定点返工派工交付新候选');
  let reserved = false;
  for (const attempts of Object.values(cycle.attempts)) for (const attempt of attempts) if (attempt.taskId === candidate.taskId && (attempt.state === 'reserved' || attempt.state === 'submitted')) {
    attempt.candidate = artifactRef(candidate); attempt.state = 'submitted'; reserved = true;
  }
  if (!reserved) artifactFailure('BUDGET_EXCEEDED', '缺少当前任务的有效返工额度，不能换 taskId 绕过次数');
  cycle.pendingCandidate = artifactRef(candidate);
  await result(store.put(cycle));
}
export async function recordReview(tx: IDBTransaction, qc: Extract<ProductionArtifact, { kind: 'qc_report' }>, candidate: Extract<ProductionArtifact, { kind: 'script_candidate' }>, evidence?: StageEvidence) {
  const store = tx.objectStore('repairCycles');
  const previous = await result<RepairCycle | undefined>(store.get(key(candidate.body.manuscript)));
  if (previous && !sameArtifact(previous.candidate, artifactRef(candidate)) && previous.verdict === 'REVISE' && !Object.values(previous.attempts).flat().some(attempt => attempt.candidate && sameArtifact(attempt.candidate, artifactRef(candidate)))) artifactFailure('STALE_ARTIFACT', '审片不能换未授权候选绕过当前返工');
  const attempts = previous?.attempts ?? {};
  for (const list of Object.values(attempts)) for (const attempt of list) if (attempt.candidate && sameArtifact(attempt.candidate, artifactRef(candidate))) attempt.state = 'reviewed';
  const review = qc.body.review;
  const unavailable = Object.values(review.rules).some(status => status === 'unavailable');
  const failedScenes = review.verdict === 'PASS' ? [] : [...new Set([...review.findings.map(issue => issue.beat.sceneId), ...(unavailable ? candidate.sceneIds : [])])];
  const next: RepairCycle = { id: key(candidate.body.manuscript), projectId: candidate.projectId, episodeId: candidate.episodeId!, productionRunId: previous?.productionRunId ?? candidate.runId!,
    manuscript: candidate.body.manuscript, candidate: artifactRef(candidate), review: artifactRef(qc), verdict: review.verdict, findings: review.findings, preserve: review.preserve,
    needsPlayback: needsPlaybackEvidence(review, evidence), failedScenes, attempts };
  await result(store.put(next));
}
export async function requireCurrentReview(tx: IDBTransaction, manuscript: ArtifactRef, candidate: ArtifactRef, review: ArtifactRef) {
  const cycle = await result<RepairCycle | undefined>(tx.objectStore('repairCycles').get(key(manuscript)));
  if (!cycle || cycle.verdict !== 'PASS' || cycle.pendingCandidate || !sameArtifact(cycle.candidate, candidate) || !sameArtifact(cycle.review, review)) artifactFailure('STALE_ARTIFACT', '必须应用当前制作分支最后通过审片的版本');
}
export async function cancelRepairs(tx: IDBTransaction, projectId: string, taskIds: string[]) {
  const store = tx.objectStore('repairCycles'), rows = await result<RepairCycle[]>(store.index('projectId').getAll(projectId));
  for (const row of rows) { let changed = false; for (const attempts of Object.values(row.attempts)) for (const attempt of attempts) if (taskIds.includes(attempt.taskId) && (attempt.state === 'reserved' || attempt.state === 'submitted')) { attempt.state = 'cancelled'; changed = true; } if (changed) await result(store.put(row)); }
}
export async function repairStatus(manuscript: ArtifactRef) {
  const db = await database();
  const cycle = await result<RepairCycle | undefined>(db.transaction('repairCycles').objectStore('repairCycles').get(key(manuscript)));
  const scenes = cycle?.failedScenes.map(sceneId => ({ sceneId, attempts: cycle.attempts[sceneId]?.length ?? 0 })) ?? [];
  return { exhausted: scenes.some(scene => scene.attempts >= 2), scenes };
}
