import { declaredStepDuration } from '../src/stages/win7/director/timing.ts';
import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixtureReport, fixtureReview } from './fixtures/stageEvidence.mjs';
import { stageEvidenceSchema, evidenceLayout } from '../src/director/stageEvidence.ts';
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

test('proposals require a complete trial and retain optional matching review evidence', async () => {
  assert.equal(proposalFromCandidate('', candidate).qcReview, undefined);
  assert.throws(() => proposalFromCandidate('', { ...candidate, report: { ...report, status: 'failed' } }), /全稿试跑/);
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
  const pending = checks.runner(event => started.resolve(event.check.checkId))('message', { stageBinding: stageBinding('win7'), script, framing: candidate.framing }, AbortSignal.timeout(3000));
  const id = await started.promise;
  for (const override of [{ stageId: 'test-text' }, { engineVersion: 'old' }, { capabilityVersion: 'old' }, { stageId: undefined }]) {
    assert.equal(checks.accept(id, { ...report, evidence: { ...report.evidence, ...override } }), 'invalid');
  }
  const wrong = structuredClone(report); wrong.evidence.sourceHash = 'sha256:' + 'f'.repeat(64); wrong.evidence.sceneStates[0].candidateHash = wrong.evidence.sourceHash;
  assert.equal(checks.accept(id, wrong), 'invalid');
  const differentFrame = structuredClone(report); differentFrame.evidence.framing.preset = '4:3';
  assert.equal(checks.accept(id, differentFrame), 'invalid');
  assert.equal(checks.accept(id, report), 'ok');
  await pending;
  assert.equal(checks.accept(id, report), 'missing');
});
