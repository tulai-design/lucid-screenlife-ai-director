import type { ArtifactRef } from './artifactProtocol';
import { candidateReviewSchema, reviewMatchesEvidence, type CandidateReview } from './candidateReview.ts';
import { productionStageFor } from '../stages/production.ts';
import { isStageCheckReport, STAGE_CHECK_MAX_SCRIPT, type StageCheckReport } from './stageCheckProtocol.ts';
import type { ProductionStageId } from '../stages/registry.ts';
import type { AgentAsset, ScriptProposal } from './agentProtocol.ts';
import { sameStageFraming, type StageFraming } from './stageApi.ts';

export interface ScriptCandidate {
  checkId: string;
  script: string;
  report: StageCheckReport;
  framing?: StageFraming;
  qcReview?: CandidateReview;
  artifacts?: { candidate: ArtifactRef; check: ArtifactRef; qc?: ArtifactRef };
}

export function completeStageCheck(script: string, report: StageCheckReport) {
  if (!script.trim() || script.length > STAGE_CHECK_MAX_SCRIPT || !isStageCheckReport(report) ||
    report.status !== 'passed' || !report.evidence || report.evidence.coverage !== 'full' || report.evidence.steps.length !== report.checkedSteps || report.evidence.totalSteps !== report.checkedSteps || !report.evidence.sceneStates.length || report.failedAtLine !== undefined || report.issues.length) return false;
  const parsed = productionStageFor(report.evidence.stageId).parseDirectorScript(script);
  return !parsed.errors.length && parsed.steps.length > 0 && report.checkedSteps === parsed.steps.length &&
    report.evidence.steps.every((step, index) => step.line === parsed.steps[index].line && step.op === parsed.steps[index].step.op) &&
    (report.throughLine === undefined || report.throughLine >= parsed.steps.at(-1)!.line);
}

export function validateDeliveredScript(stageId: ProductionStageId, script: string, assets: readonly Pick<AgentAsset, 'ref'>[], baseScript = '') {
  if (!script.trim() || script.length > STAGE_CHECK_MAX_SCRIPT) throw new Error('候选剧本为空或超过大小上限');
  const stage = productionStageFor(stageId);
  const { steps, errors } = stage.parseDirectorScript(script);
  if (errors.length) throw new Error(errors.slice(0, 4).map(({ line, message }) => `第 ${line} 行：${message}`).join('；'));
  if (!steps.length) throw new Error('剧本缺少可执行指令');
  const known = new Set([...assets.filter(({ ref }) => ref.startsWith('asset:')).map(({ ref }) => ref.slice(6)), ...stage.referencedAssets(baseScript)]);
  for (const id of stage.referencedAssets(script)) if (!known.has(id)) throw new Error(`素材 ${id} 不在项目库或本轮引用里`);
  for (const { step } of steps) {
    stage.visitMedia(step, problem => { throw new Error(problem.message); }, (_record, _key, ref) => {
      if (/^(?:https?:|\/\/|data:|blob:|\/api\/)/i.test(ref)) throw new Error('请使用项目本地素材或舞台内置文件路径');
    });
  }
  return steps;
}

export function hasPassedReview(candidate: ScriptCandidate) {
  const review = candidateReviewSchema.safeParse(candidate.qcReview);
  return Boolean(completeStageCheck(candidate.script, candidate.report) && (!candidate.framing || sameStageFraming(candidate.framing, candidate.report.evidence!.framing)) && review.success && review.data.verdict === 'PASS' &&
    review.data.checkId === candidate.checkId && reviewMatchesEvidence(review.data, candidate.report.evidence!));
}

export function proposalFromCandidate(base: string, candidate: ScriptCandidate, summary?: string): ScriptProposal {
  if (!completeStageCheck(candidate.script, candidate.report)) throw new Error('这份候选稿尚未完成全稿试跑');
  if (candidate.framing && !sameStageFraming(candidate.framing, candidate.report.evidence!.framing)) throw new Error('候选画幅与试跑不一致');
  if (candidate.script === base) throw new Error('这份候选稿已经是当前剧本');
  return {
    summary: summary?.trim().slice(0, 300) || `已试跑通过的 ${candidate.report.checkedSteps} 步 JSONL`,
    script: candidate.script,
    edits: [{ startLine: 1, deleteCount: base ? base.split(/\r?\n/).length : 0, replacement: candidate.script }],
    artifacts: candidate.artifacts, qcReview: candidate.qcReview?.checkId === candidate.checkId && reviewMatchesEvidence(candidate.qcReview, candidate.report.evidence!) ? candidate.qcReview : undefined, checkId: candidate.checkId,
    checkReport: candidate.report,
    ...(candidate.framing && { checkFraming: candidate.framing }),
  };
}
