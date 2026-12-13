import { matchesStage, stageBinding } from '../stages/registry.ts';
import type { CreativeBrief } from '../director/creativeBrief.ts';
import { database, result } from './workspaceDatabase.ts';
import { quantitativeQc } from '../director/quantitativeQc.ts';
import { productionStageFor } from '../stages/production.ts';
import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { hashContract } from '../director/productionContract.ts';
import { candidateBeat, stageEvidenceSchema, evidenceLayout, stageStepLocation } from '../director/stageEvidence.ts';
import type { StageCheckReport } from '../director/stageCheckProtocol.ts';
import type { CandidateReview } from '../director/candidateReview.ts';
import { validateCandidateReview } from '../director/candidateReview.ts';
import { artifactFailure, manuscriptMarkdown } from '../director/artifactValidation.ts';
import { sameStageFraming, type StageFraming } from '../director/stageApi.ts';
import { listArtifacts, saveArtifact, readArtifact, type ArtifactScope } from './artifactStore.ts';

export async function persistCandidate(scope: ArtifactScope, script: string, checkId: string, framing: StageFraming, manuscript: ArtifactRef, dependencies: ArtifactRef[], baseRevision?: number, creativeBrief?: CreativeBrief) {
  if (scope.actor === 'qc_reviewer') throw new Error('审片只能复验既有候选工件');
  for (const kind of ['storyboard', 'audio_cue']) {
    const refs = dependencies.filter(ref => ref.kind === kind);
    if (refs.length > 1) throw new Error('请为本次拍摄指定唯一一份分镜和声音表');
    if (!refs.length) continue;
    const design = await readArtifact(scope, refs[0]);
    if ((design.kind !== 'storyboard' && design.kind !== 'audio_cue') || !sameArtifact(design.body.manuscript, manuscript)) throw new Error('设计与本次拍摄原稿版本不同');
  }
  const source = await readArtifact(scope, manuscript);
  if (source.kind !== 'manuscript') throw new Error('试跑需锁定原稿');
  const available = await listArtifacts(scope.projectId);
  const assets = productionStageFor(manuscript.stageId).referencedAssets(script).map(id => {
    const item = available.find(item => item.status === 'current' && item.ref.id === `asset:${id}`);
    if (!item) artifactFailure('ASSET_MISSING', `候选引用的媒体不存在：${id}`, ['candidate', 'asset', id]);
    const locked = dependencies.find(ref => ref.id === item.ref.id);
    if (baseRevision !== undefined && !locked) artifactFailure('ASSET_MISSING', `本次拍摄未锁定素材：${id}`, ['candidate', 'asset', id]);
    if (locked && !sameArtifact(locked, item.ref)) throw new Error('候选素材版本已变化');
    return item.ref;
  });
  const execution = { framing: { preset: framing.preset, stageScale: framing.stageScale ?? 'normal' }, ...stageBinding(manuscript.stageId), seed: 0 };
  const { steps, errors } = productionStageFor(manuscript.stageId).parseDirectorScript(script);
  if (errors.length || !steps.length) throw new Error('候选无法在项目舞台执行');
  const layout = evidenceLayout(script, steps);
  const lineMap = steps.map(({ line }) => ({ beat: candidateBeat(stageStepLocation(layout, line)), lines: { start: line, end: line } }));
  const db = await database();
  const task = await result(db.transaction('taskAttempts').objectStore('taskAttempts').get(scope.taskId));
  const repair = task?.repair;
  const parentCandidate = dependencies.find(ref => ref.kind === 'script_candidate');
  const candidate = await saveArtifact(scope, { kind: 'script_candidate', summary: `候选稿 · ${steps.length} 步`, idempotencyKey: `${checkId}:candidate`, body: {
    ...(baseRevision !== undefined && { baseRevision, originChatId: scope.chatId }),
    ...(creativeBrief && { creativeBrief }), ...(parentCandidate && { parentCandidate }),
    ...(dependencies.some(ref => ref.kind === 'design_sheet') && { designSheets: dependencies.filter(ref => ref.kind === 'design_sheet') }),
    manuscript, assets, script, execution, lineMap, ...(repair && { repairOf: repair.review, repairScenes: repair.sceneScope }),
    ...(dependencies.find(ref => ref.kind === 'storyboard') && { storyboard: dependencies.find(ref => ref.kind === 'storyboard') }),
    ...(dependencies.find(ref => ref.kind === 'audio_cue') && { audioCue: dependencies.find(ref => ref.kind === 'audio_cue') }),
  } });
  return artifactRef(candidate);
}

export async function persistTrial(scope: ArtifactScope, script: string, checkId: string, report: StageCheckReport, manuscript: ArtifactRef, dependencies: ArtifactRef[] = [], existingCandidate?: ArtifactRef) {
  if (!report.evidence) throw new Error('试跑缺少可保存的证据');
  const evidence = stageEvidenceSchema.parse(report.evidence);
  if (!matchesStage(evidence, stageBinding(manuscript.stageId))) throw new Error('试跑与原稿舞台不一致');
  if (await hashContract(script) !== evidence.sourceHash) throw new Error('候选原文与试跑不一致');
  report.audit = quantitativeQc(evidence);
  report.auditHash = await hashContract(report.audit);
  const candidateRef = existingCandidate ?? await persistCandidate(scope, script, checkId, evidence.framing, manuscript, dependencies);
  const candidate = await readArtifact(scope, candidateRef);
  if (candidate.kind !== 'script_candidate' || candidate.body.script !== script || !sameArtifact(candidate.body.manuscript, manuscript) ||
      !sameStageFraming(candidate.body.execution.framing, evidence.framing) || !matchesStage(candidate.body.execution, evidence)) throw new Error('复验候选与原稿或执行环境不一致');
  const execution = candidate.body.execution;
  const check = await saveArtifact({ ...scope, actor: 'stage' }, { kind: 'script_check', summary: `试跑${report.status === 'passed' ? '通过' : '未通过'}`, idempotencyKey: `${checkId}:check`, body: {
    checkId, candidate: candidateRef, execution, runtimeReport: report, status: report.status, coverage: evidence.coverage,
    checkedSteps: report.checkedSteps, totalSteps: productionStageFor(manuscript.stageId).parseDirectorScript(script).steps.length,
    issues: report.issues.map(issue => ({ code: issue.code, message: issue.message, ...(issue.line > 0 && { lines: { start: issue.line, end: issue.line } }) })),
    sceneStates: evidence.sceneStates.map(state => ({ sceneId: /^Scene [0-9]+$/.test(state.sceneId) ? state.sceneId : 'Scene 01', candidateHash: candidateRef.contentHash,
      logicalTimeMs: state.logicalTimeMs, world: state.world,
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
  await validateCandidateReview(review, { script: candidate.body.script, checkId: check.body.checkId, evidence: check.body.runtimeReport.evidence, manuscript: { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.stageId, manuscript.body) } });
  return saveArtifact(scope, { kind: 'qc_report', summary: `${review.verdict} · ${review.explanation.slice(0, 100)}`, idempotencyKey: `qc:${review.checkId}`, body: { candidate: refs.candidate, check: refs.check, review } });
}

export async function artifactCandidates(projectId: string, episodeId: string, baseRevision?: number, chatId?: string, options?: { preferred?: string; rejected: Set<string | undefined>; outputs?: ArtifactRef[] }) {
  const entries = (await listArtifacts(projectId)).filter(item => item.status === 'current' && item.ref.episodeId === episodeId);
  const candidates: import('../director/scriptDelivery').ScriptCandidate[] = [];
  const reviews = entries.filter(item => item.ref.kind === 'qc_report').sort((a, b) => b.createdAt - a.createdAt);
  const created = new Map(entries.filter(item => item.ref.kind === 'script_candidate').map(item => [item.ref.id, item.createdAt]));
  const candidateTime = (item: typeof entries[number]) => {
    const id = item.upstreamRefs.find(ref => ref.kind === 'script_candidate')?.id;
    if (!id) return 0;
    return id === options?.preferred ? Number.MAX_SAFE_INTEGER : created.get(id) ?? 0;
  };
  for (const entry of entries.filter(item => item.ref.kind === 'script_check' &&
      (!options?.outputs || options.outputs.some(ref => sameArtifact(item.ref, ref)))).sort((a, b) => candidateTime(b) - candidateTime(a) || b.createdAt - a.createdAt)) {
    const check = await readArtifact({ projectId, episodeId, actor: 'owner' }, entry.ref);
    if (check.kind !== 'script_check' || check.body.status !== 'passed' || check.body.coverage !== 'full') continue;
    const candidate = await readArtifact({ projectId, episodeId, actor: 'owner' }, check.body.candidate);
    if (candidate.kind !== 'script_candidate' || options?.rejected.has(candidate.id) ||
        chatId && candidate.body.originChatId !== chatId || baseRevision !== undefined && baseRevision !== candidate.body.baseRevision ||
        candidates.some(item => item.artifacts?.candidate.id === candidate.id)) continue;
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
