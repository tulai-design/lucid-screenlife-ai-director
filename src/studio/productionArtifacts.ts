import { database, result } from './workspaceDatabase.ts';
import { quantitativeQc } from '../director/quantitativeQc.ts';
import { STAGE_CAPABILITY_VERSION } from '../director/stageCapabilities.ts';
import { referencedAssets } from '../director/projectAssets.ts';
import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { hashContract } from '../director/productionContract.ts';
import { candidateBeat, stageEvidenceSchema } from '../director/stageEvidence.ts';
import type { StageCheckReport } from '../director/stageCheckProtocol.ts';
import { parseDirectorScript } from '../director/parser.ts';
import type { CandidateReview } from '../director/candidateReview.ts';
import { validateCandidateReview } from '../director/candidateReview.ts';
import { manuscriptMarkdown } from '../director/artifactValidation.ts';
import { saveArtifact, readArtifact, type ArtifactScope } from './artifactStore.ts';

export async function persistTrial(scope: ArtifactScope, script: string, checkId: string, report: StageCheckReport, manuscript: ArtifactRef, dependencies: ArtifactRef[] = [], existingCandidate?: ArtifactRef) {
  if (!report.evidence) throw new Error('试跑缺少可保存的证据');
  const evidence = stageEvidenceSchema.parse(report.evidence);
  report.audit = quantitativeQc(evidence); report.auditHash = await hashContract(report.audit);
  const source = await readArtifact(scope, manuscript);
  if (source.kind !== 'manuscript') throw new Error('试跑需锁定原稿');
  if (await hashContract(script) !== evidence.sourceHash) throw new Error('候选原文与试跑不一致');
  const available = await import('./artifactStore').then(module => module.listArtifacts(scope.projectId));
  const assets = referencedAssets(script).map(id => {
    const item = available.find(item => item.status === 'current' && item.ref.id === `asset:${id}`);
    if (!item) throw new Error(`候选引用的媒体不存在：${id}`);
    return item.ref;
  });
  const execution = { framing: evidence.framing, engineVersion: evidence.engineVersion, capabilityVersion: STAGE_CAPABILITY_VERSION, seed: 0 };
  const lineMap = evidence.steps.map(step => ({ beat: candidateBeat(step), lines: { start: step.line, end: step.line } }));
  if (scope.actor === 'qc_reviewer' && !existingCandidate) throw new Error('审片只能复验既有候选工件');
  const db = await database();
  const task = await result(db.transaction('taskAttempts').objectStore('taskAttempts').get(scope.taskId));
  const repair = task?.repair;
  if(!existingCandidate)for(const ref of task?.outputArtifacts??[])if(ref.kind==='script_candidate'){const stored=await readArtifact(scope,ref);if(stored.kind==='script_candidate'&&stored.body.script===script)existingCandidate=ref;}
  const candidate = existingCandidate ? await readArtifact(scope, existingCandidate) : await saveArtifact(scope, { kind: 'script_candidate', summary: `候选稿 · ${evidence.totalSteps} 步`, idempotencyKey: `${checkId}:candidate`, body: {
    manuscript, assets, script, execution, lineMap, ...(repair && { repairOf: repair.review, repairScenes: repair.sceneScope }),
    ...(dependencies.find(ref => ref.kind === 'storyboard') && { storyboard: dependencies.find(ref => ref.kind === 'storyboard') }),
    ...(dependencies.find(ref => ref.kind === 'audio_cue') && { audioCue: dependencies.find(ref => ref.kind === 'audio_cue') }),
  } });
  if (candidate.kind !== 'script_candidate' || candidate.body.script !== script || !sameArtifact(candidate.body.manuscript, manuscript)) throw new Error('复验候选与原稿不一致');
  const candidateRef = artifactRef(candidate);
  const check = await saveArtifact({ ...scope, actor: 'stage' }, { kind: 'script_check', summary: `试跑${report.status === 'passed' ? '通过' : '未通过'}`, idempotencyKey: `${checkId}:check`, body: {
    checkId, candidate: candidateRef, execution, runtimeReport: report, status: report.status, coverage: evidence.coverage,
    checkedSteps: report.checkedSteps, totalSteps: parseDirectorScript(script).steps.length,
    issues: report.issues.map(issue => ({ code: issue.code, message: issue.message, ...(issue.line > 0 && { lines: { start: issue.line, end: issue.line } }) })),
    sceneStates: evidence.sceneStates.map(state => ({ sceneId: /^Scene [0-9]+$/.test(state.sceneId) ? state.sceneId : 'Scene 01', candidateHash: candidateRef.contentHash,
      logicalTimeMs: state.logicalTimeMs, clock: state.world.clock, wallpaperRef: state.world.wallpaperRef, windows: state.world.windows, focusedWindowId: state.world.focusedWindowId,
      camera: state.camera, audioLoops: state.audioTracks.filter(track => track.loop).map(track => ({ trackId: track.trackId, sourceRef: track.sourceRef, volume: track.volume, positionMs: Math.max(0, state.logicalTimeMs - track.startedAtMs) })),
    })), timingBasis: 'logical_timeline',
  } });
  return { candidate: candidateRef, check: artifactRef(check) };
}
export async function persistReview(scope: ArtifactScope, review: CandidateReview, refs: { candidate: ArtifactRef; check: ArtifactRef }) {
  const candidate = await readArtifact(scope, refs.candidate), check = await readArtifact(scope, refs.check);
  if (candidate.kind !== 'script_candidate' || check.kind !== 'script_check') throw new Error('审片工件类型无效');
  const manuscript = await readArtifact(scope, candidate.body.manuscript);
  if (manuscript.kind !== 'manuscript') throw new Error('缺少锁定原稿');
  await validateCandidateReview(review, { script: candidate.body.script, checkId: check.body.checkId, evidence: check.body.runtimeReport.evidence, manuscript: { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.body) } });
  return saveArtifact(scope, { kind: 'qc_report', summary: `${review.verdict} · ${review.explanation.slice(0, 100)}`, idempotencyKey: `qc:${review.checkId}`, body: { candidate: refs.candidate, check: refs.check, review } });
}

export async function artifactCandidates(projectId: string, episodeId: string) {
  const { listArtifacts } = await import('./artifactStore');
  const entries = (await listArtifacts(projectId)).filter(item => item.status === 'current' && item.ref.episodeId === episodeId);
  const candidates: import('../director/scriptDelivery').ScriptCandidate[] = [];
  const reviews = entries.filter(item => item.ref.kind === 'qc_report').sort((a, b) => b.createdAt - a.createdAt);
  for (const entry of entries.filter(item => item.ref.kind === 'script_check').sort((a, b) => b.createdAt - a.createdAt)) {
    const check = await readArtifact({ projectId, episodeId, actor: 'owner' }, entry.ref);
    if (check.kind !== 'script_check' || check.body.status !== 'passed' || check.body.coverage !== 'full') continue;
    const candidate = await readArtifact({ projectId, episodeId, actor: 'owner' }, check.body.candidate);
    if (candidate.kind !== 'script_candidate') continue;
    let qc: Extract<ProductionArtifact, { kind: 'qc_report' }> | undefined;
    for (const item of reviews.filter(item => item.upstreamRefs.some(ref => ref.id === check.id))) {
      const report = await readArtifact({ projectId, episodeId, actor: 'owner' }, item.ref);
      if (report.kind === 'qc_report' && report.body.check.id === check.id && report.body.check.revision === check.revision) { qc = report; break; }
    }
    const checkId = check.body.checkId;
    candidates.push({ checkId, script: candidate.body.script, report: check.body.runtimeReport, framing: check.body.execution.framing,
      ...(qc && { qcReview: qc.body.review }), artifacts: { candidate: artifactRef(candidate), check: artifactRef(check), ...(qc && { qc: artifactRef(qc) }) } });
    if (candidates.length >= 4) break;
  }
  return candidates;
}
