import { declaredStepDuration } from '../../src/stages/win7/director/timing.ts';
import { stageBinding } from '../../src/stages/registry.ts';
import { quantitativeQc } from '../../src/director/quantitativeQc.ts';
import { hashContract } from '../../src/director/productionContract.ts';
import { STAGE_EVIDENCE_VERSION } from '../../src/director/stageEvidence.ts';
import { productionStageFor } from '../../src/stages/production.ts';
const { parseDirectorScript } = productionStageFor('win7');
export async function fixtureReport(script, framing = { preset: '16:9', stageScale: 'normal' }) {
  const { steps } = parseDirectorScript(script);
  const sourceHash = await hashContract(script);
  const camera = { scale: 1, x: 0, y: 0 };
  let elapsed = 0;
  const samples = steps.map(({ line, step }) => {
    const duration = declaredStepDuration(step); const startMs = elapsed; elapsed += duration.ms;
    return { line, op: step.op, sceneId: 'Scene 01', beatId: null, startMs, endMs: elapsed, timing: duration.timing,
      elapsedWallMs: 1, beforeCamera: camera, afterCamera: camera, subtitleBounds: null, declaredSubtitle: null, beforeText: [], visibleText: [], subtitle: { visible: false, text: '', position: 'bottom' }, audioEvents: [] };
  });
  return { status: 'passed', checkedSteps: steps.length, throughLine: steps.at(-1).line, issues: [], evidence: {
    version: STAGE_EVIDENCE_VERSION, ...stageBinding('win7'), sourceHash, framing, mode: 'validation', coverage: 'full', totalSteps: steps.length,
    steps: samples, sceneStates: [{ sceneId: 'Scene 01', beatId: null, line: steps.at(-1).line, logicalTimeMs: elapsed, candidateHash: sourceHash,
      world: { phase: 'desktop', clock: { time: '02:07', date: null }, wallpaperRef: 'win7-default', windows: [], focusedWindowId: null }, camera, audioTracks: [] }],
    limitations: ['accelerated_timing', 'audio_not_observed', 'sampling_not_continuous'],
  } };
}
export async function fixtureReview(checkId, script, manuscript = { title: '定稿', text: '已确认正文' }) {
  const audit = quantitativeQc((await fixtureReport(script)).evidence);
  return { ruleVersion: audit.ruleVersion, auditHash: await hashContract(audit), checkId, candidateHash: await hashContract(script), manuscriptHash: await hashContract(manuscript), verdict: audit.verdict, findings: audit.issues,
    rules: Object.fromEntries(Object.entries(audit.rules).map(([key, result]) => [key, result.status])), explanation: '固定测试证据', preserve: [] };
}
