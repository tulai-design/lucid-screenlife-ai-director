import { parseDirectorScript } from './parser.ts';
import { isStageCheckReport, STAGE_CHECK_MAX_SCRIPT, type StageCheckReport } from './stageCheckProtocol.ts';
import { referencedAssets } from './projectAssets.ts';
import type { AgentAsset, ScriptProposal } from './agentProtocol.ts';
import type { StageFraming } from './stageApi.ts';

export interface ScriptCandidate {
  checkId: string;
  script: string;
  report: StageCheckReport;
  framing?: StageFraming;
}

export function completeStageCheck(script: string, report: StageCheckReport) {
  if (!script.trim() || script.length > STAGE_CHECK_MAX_SCRIPT || !isStageCheckReport(report) ||
    report.status !== 'passed' || report.failedAtLine !== undefined || report.issues.length) return false;
  const parsed = parseDirectorScript(script);
  return !parsed.errors.length && parsed.steps.length > 0 && report.checkedSteps === parsed.steps.length &&
    (report.throughLine === undefined || report.throughLine >= parsed.steps.at(-1)!.line);
}

export function validateDeliveredScript(script: string, assets: readonly Pick<AgentAsset, 'ref'>[], baseScript = '') {
  if (!script.trim() || script.length > STAGE_CHECK_MAX_SCRIPT) throw new Error('候选剧本为空或超过大小上限');
  const { steps, errors } = parseDirectorScript(script);
  if (errors.length) throw new Error(errors.slice(0, 4).map(({ line, message }) => `第 ${line} 行：${message}`).join('；'));
  if (!steps.length) throw new Error('剧本缺少可执行指令');
  const known = new Set([...assets.filter(({ ref }) => ref.startsWith('asset:')).map(({ ref }) => ref.slice(6)), ...referencedAssets(baseScript)]);
  for (const id of referencedAssets(script)) if (!known.has(id)) throw new Error(`素材 ${id} 不在项目库或本轮引用里`);
  if (/"(?:url|src|wallpaperUrl|avatarUrl|photoUrl|imageUrl|userAvatarUrl)"\s*:\s*"(?:https?:|\/\/|data:|blob:|\/api\/)/i.test(steps.map(({ step }) => JSON.stringify(step)).join('\n'))) {
    throw new Error('请使用项目本地素材或舞台内置文件路径');
  }
  return steps;
}

export function proposalFromCandidate(base: string, candidate: ScriptCandidate, summary?: string): ScriptProposal {
  if (!completeStageCheck(candidate.script, candidate.report)) throw new Error('这份候选稿尚未完成全稿试跑');
  if (candidate.script === base) throw new Error('这份候选稿已经是当前剧本');
  return {
    summary: summary?.trim().slice(0, 300) || `已试跑通过的 ${candidate.report.checkedSteps} 步 JSONL`,
    script: candidate.script,
    edits: [{ startLine: 1, deleteCount: base ? base.split(/\r?\n/).length : 0, replacement: candidate.script }],
    checkId: candidate.checkId,
    checkReport: candidate.report,
    ...(candidate.framing && { checkFraming: candidate.framing }),
  };
}
