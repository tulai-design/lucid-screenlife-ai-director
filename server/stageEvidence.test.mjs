import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixtureReport, fixtureReview } from './fixtures/stageEvidence.mjs';
import { stageEvidenceSchema, declaredStepDuration, evidenceLayout } from '../src/director/stageEvidence.ts';
import { isolatedMemberRequest } from '../src/director/memberContext.ts';
import { validateCandidateReview, reviewMatchesEvidence } from '../src/director/candidateReview.ts';
import { completeStageCheck, proposalFromCandidate } from '../src/director/scriptDelivery.ts';
import { stageChecks } from './stageChecks.ts';

const manuscript = { title: '锁定原稿', text: '在屏幕上等待，保持静默。' };
const script = '// Scene 01 / Beat 01\n{"op":"wait","ms":3600}';
const checkId = '10000000-0000-4000-8000-000000000001';
const report = await fixtureReport(script);
const candidate = { checkId, script, report, framing: report.evidence.framing };
const qc = await fixtureReview(checkId, script, manuscript);

test('logical evidence labels timing uncertainty and captures stable scene/beat IDs', () => {
  assert.deepEqual(declaredStepDuration({ op: 'wait', ms: 3600 }), { ms: 3600, timing: 'exact' });
  assert.equal(declaredStepDuration({ op: 'type', draft: '秘密', text: '你好', cps: 5 }).timing, 'estimated');
  assert.equal(declaredStepDuration({ op: 'audio.play', wait: true }).timing, 'unavailable');
  assert.equal(declaredStepDuration({ op: 'parallel', steps: [{ op: 'wait', ms: 100 }, { op: 'wait', ms: 500 }] }).ms, 500);
  const layout = evidenceLayout(script + '\n// Scene 02 / Beat 03\n{"op":"wait","ms":200}', [{ line: 2 }, { line: 4 }]);
  assert.equal(layout.markers[1].sceneId, 'Scene 02'); assert.equal(layout.beatByLine[4], 'Beat 03');
  const falseAudio = structuredClone(report.evidence); falseAudio.limitations = [];
  assert.equal(stageEvidenceSchema.safeParse(falseAudio).success, false);
});

test('blind QC and script input whitelist excludes compiler rationale, previous chat and summary', async () => {
  const input = { title: '片名', episode: { number: 1, title: '第一集', manuscript }, stageFraming: candidate.framing,
    script: 'OLD_SCRIPT_SECRET', assets: [], assetCatalog: [], contextSummary: 'SUMMARY_SECRET', messages: [{ role: 'assistant', member: 'script_engineer', text: 'RATIONALE_SECRET' }] };
  const qcRequest = await isolatedMemberRequest('qc_reviewer', input, [candidate], 'TASK_WITH_COMPILER_SECRET');
  assert.doesNotMatch(qcRequest.content, /SECRET/);
  assert.match(qcRequest.content, /锁定原稿/);
  assert.doesNotMatch(qcRequest.content, /3600/);
  assert.match(qcRequest.content, /checkId/);
  const scriptRequest = await isolatedMemberRequest('script_engineer', input, [candidate], '编译本场');
  assert.doesNotMatch(scriptRequest.content, /SECRET/); assert.match(scriptRequest.content, /previousStates/);
});

test('final proposals require same-script complete trial and a valid QC pass', async () => {
  assert.throws(() => proposalFromCandidate('', candidate), /盲审/);
  assert.equal(completeStageCheck(script, { ...report, evidence: { ...report.evidence, coverage: 'partial', limitations: [...report.evidence.limitations, 'partial_coverage'] } }), false);
  const valid = await validateCandidateReview(qc, { script, checkId, evidence: report.evidence, manuscript });
  assert.equal(proposalFromCandidate('', { ...candidate, qcReview: valid }).qcReview.verdict, 'PASS');
  for (const change of [{ script: script + '\n' }, { checkId: '10000000-0000-4000-8000-000000000002' }, { manuscript: { ...manuscript, text: '修改后的原稿' } }]) {
    await assert.rejects(validateCandidateReview(qc, { script, checkId, evidence: report.evidence, manuscript, ...change }));
  }
  const noEvidence = { status: 'passed', checkedSteps: 1, issues: [] };
  assert.equal(completeStageCheck(script, noEvidence), false);
  const wrongLines = structuredClone(report); wrongLines.evidence.steps[0].line = 3;
  assert.equal(completeStageCheck(script, wrongLines), false);
});

test('accelerated silent trials cannot certify unmeasured dialogue or audio', () => {
  const evidence = structuredClone(report.evidence); evidence.steps[0].audioEvents = [{ action: 'play', sourceRef: 'rain', mode: 'validation_silent' }];
  assert.equal(reviewMatchesEvidence(qc, evidence), false);
  const revise = { ...qc, verdict: 'REVISE', rules: { ...qc.rules, audio_sync: 'unavailable' } };
  assert.equal(reviewMatchesEvidence(revise, evidence), true);
  evidence.steps[0].op = 'type'; evidence.steps[0].timing = 'estimated';
  assert.equal(reviewMatchesEvidence({ ...revise, rules: { ...revise.rules, reading: 'pass' } }, evidence), false);
});

test('browser trial receipts reject another candidate hash and viewport before resolving', async () => {
  const checks = stageChecks(); const started = Promise.withResolvers();
  const pending = checks.runner(event => started.resolve(event.check.checkId))('message', { script, framing: candidate.framing }, AbortSignal.timeout(3000));
  const id = await started.promise;
  const wrong = structuredClone(report); wrong.evidence.sourceHash = 'sha256:' + 'f'.repeat(64); wrong.evidence.sceneStates[0].candidateHash = wrong.evidence.sourceHash;
  assert.equal(checks.accept(id, wrong), 'invalid');
  const differentFrame = structuredClone(report); differentFrame.evidence.framing.preset = '4:3';
  assert.equal(checks.accept(id, differentFrame), 'invalid');
  assert.equal(checks.accept(id, report), 'ok');
  await pending;
  assert.equal(checks.accept(id, report), 'missing');
});
