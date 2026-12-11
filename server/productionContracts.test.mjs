import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { crewRoleSchema, CREW_ROLES, CREW_SKILLS, CREW_SKILL_SPECS, CREW_TEMPLATES, CREW_TOOL_MATRIX, ROLE_PRESETS, crewRoleConfigSchema } from '../src/director/crewProtocol.ts';
import { artifactRef, artifactRefSchema, artifactSchema, manuscriptBodySchema, storyboardBodySchema, audioCueBodySchema } from '../src/director/artifactProtocol.ts';
import { handoffEnvelopeSchema, handoffOutcomeSchema, handoffReuseKey, productionRunSchema, finalEvidenceSchema, validateFinalEvidence, approvalSchema, taskAttemptSchema } from '../src/director/productionProtocol.ts';
import { PRODUCTION_PROTOCOL, canonicalJson, hashContract } from '../src/director/productionContract.ts';
import { minimumReadingMs, audioSyncPass, isLargeCameraMove, exceedsMotionWindow, hasGeometricOcclusion, qcAssessmentSchema, sceneStateSchema } from '../src/director/qcProtocol.ts';
import { finalFixture, makeArtifact, envelope, id, scope, execution, beat, manuscriptBody, qcAssessment } from './fixtures/productionContracts.mjs';

// Wire payloads have no shared object aliases.
const clone = value => JSON.parse(JSON.stringify(value));

test('seven-role contracts reject old identifiers and forbid privilege escalation', async () => {
  for (const role of ['visual', 'script', 'admin', 'owner']) assert.equal(crewRoleSchema.safeParse(role).success, false);
  assert.equal(CREW_ROLES.length, 7);
  assert.equal(CREW_SKILLS.length, 10);
  const rules = await readFile(new URL('../docs/plans/professional-crew-development-plan.md', import.meta.url), 'utf8');
  for (const [tool, values] of Object.entries(CREW_TOOL_MATRIX)) {
    const line = rules.split('\n').find(row => row.startsWith(`| \`${tool}\` |`));
    assert.ok(line, tool);
    const expected = line.split('|').slice(2, 9).map(value => ({ '●': 'enabled', '○': 'optional', '—': 'denied' })[value.trim()]);
    assert.deepEqual([...values], expected, tool);
  }
  for (const role of CREW_ROLES) {
    const preset = ROLE_PRESETS[role];
    assert.ok(preset.defaultTools.every(tool => preset.allowedTools.includes(tool)));
    assert.ok(preset.defaultSkills.every(skill => CREW_SKILLS.includes(skill)));
    assert.ok(preset.defaultSkills.every(skill => CREW_SKILL_SPECS[skill].requiredTopics.length > 0));
    const config = crewRoleConfigSchema(role);
    assert.ok(config.safeParse({ toolIds: [...preset.defaultTools], skillIds: [...preset.defaultSkills] }).success);
    if (role !== 'director') assert.equal(config.safeParse({ toolIds: ['propose_script_edits'], skillIds: [] }).success, false);
  }
  assert.equal(crewRoleConfigSchema('writer').safeParse({ toolIds: ['generate_image'], skillIds: [] }).success, false);
  assert.ok(crewRoleConfigSchema('art_director').safeParse({ toolIds: ['set_publication_artwork'], skillIds: [] }).success);
  assert.equal(ROLE_PRESETS.art_director.defaultTools.includes('set_publication_artwork'), false);
  assert.equal(CREW_TEMPLATES.dialogue.members.includes('art_director'), false);
  assert.equal(CREW_TEMPLATES.multimedia.members.length, 6);
});

test('canonical hashes bind exact script contents and preserve source line numbering', async () => {
  assert.equal(await hashContract({ b: 2, a: [1, 'text'] }), await hashContract({ a: [1, 'text'], b: 2 }));
  assert.notEqual(await hashContract({ script: 'line\n' }), await hashContract({ script: 'line' }));
  assert.throws(() => canonicalJson({ a: undefined }));
  assert.throws(() => canonicalJson({ a: Infinity }));
  const fixture = await finalFixture();
  assert.equal(artifactSchema.parse(fixture.candidate).body.script, fixture.candidate.body.script);
});

test('artifacts enforce identity, authorship, dual-track structure and cross-project references', async () => {
  const { manuscript, candidate } = await finalFixture();
  assert.ok(artifactSchema.safeParse(manuscript).success);
  for (const patch of [{ authorRole: 'visual' }, { authorRole: 'qc_reviewer' }, { schemaVersion: 0 }, { id: `sb:${id(90)}` }, { taskId: null }, { episodeId: null }]) {
    assert.equal(artifactSchema.safeParse({ ...manuscript, ...patch }).success, false, JSON.stringify(patch));
  }
  assert.equal(artifactRefSchema.safeParse({ ...artifactRef(manuscript), id: 'ms:ep01_0207_v1' }).success, false);
  const wrong = clone(candidate); wrong.body.manuscript.projectId = id(99);
  assert.equal(artifactSchema.safeParse(wrong).success, false);
  const incomplete = clone(manuscriptBody); delete incomplete.scenes[0].beats[0].screenAction;
  assert.equal(manuscriptBodySchema.safeParse(incomplete).success, false);
  const duplicate = clone(manuscriptBody); duplicate.scenes[0].beats.push(clone(duplicate.scenes[0].beats[0]));
  assert.equal(manuscriptBodySchema.safeParse(duplicate).success, false);
  assert.equal(manuscriptBodySchema.safeParse({ title: '旧格式', text: '纯聊天记录' }).success, false);
  assert.equal(storyboardBodySchema.safeParse({ manuscript: artifactRef(manuscript), execution, scenes: [{ sceneId: 'Scene 01', beats: [] }] }).success, false);
  assert.equal(audioCueBodySchema.safeParse({ manuscript: artifactRef(manuscript), capabilityVersion: '1', cues: [], silence: [] }).success, false);
});

test('typed handoffs keep traces out and invalidate cache reuse on changed inputs, permissions or framing', async () => {
  const { manuscript } = await finalFixture();
  const input = envelope([artifactRef(manuscript)]);
  assert.ok(handoffEnvelopeSchema.safeParse(input).success);
  for (const patch of [{ targetRole: 'director' }, { protocolVersion: 'v0' }, { reasoning: '隐藏过程' }, { sceneScope: ['Scene 00'] }]) {
    assert.equal(handoffEnvelopeSchema.safeParse({ ...input, ...patch }).success, false);
  }
  const key = await handoffReuseKey(input);
  assert.equal(key, await handoffReuseKey({ ...input, taskId: id(60), attempt: 2, idempotencyKey: id(61) }));
  assert.notEqual(key, await handoffReuseKey({ ...input, permissionRevision: 2 }));
  const changed = clone(input); changed.inputArtifacts[0].revision++;
  assert.notEqual(key, await handoffReuseKey(changed));
  const otherFrame = clone(input); otherFrame.execution.framing.preset = '4:3';
  assert.notEqual(key, await handoffReuseKey(otherFrame));
  const outcome = { protocolVersion: PRODUCTION_PROTOCOL, ...scope, taskId: input.taskId, attempt: 1, targetRole: input.targetRole,
    status: 'DONE', summary: '未完成', outputArtifacts: [], issues: [{ code: 'BUDGET_EXCEEDED', path: [], message: '达到上限' }] };
  assert.equal(handoffOutcomeSchema.safeParse(outcome).success, false);
});

test('preparation artifacts have typed content and declare every body dependency for invalidation', async () => {
  const { manuscript } = await finalFixture();
  const ms = artifactRef(manuscript);
  const asset = await makeArtifact('asset', { name: 'rain.wav', mediaType: 'audio', mime: 'audio/wav', byteLength: 100,
    fileHash: `sha256:${'a'.repeat(64)}`, purpose: '雨声环境音', origin: { kind: 'upload' } }, { episodeId: null, authorRole: 'owner', runId: null, taskId: null });
  const media = artifactRef(asset);
  const storyboard = await makeArtifact('storyboard', { manuscript: ms, execution, scenes: [{ sceneId: 'Scene 01',
    initialLayout: { windows: [{ instanceId: 'note', appId: 'notepad', bounds: { x: 0, y: 0, width: 600, height: 400 }, zIndex: 1, focused: true }], reservedAreas: [] },
    beats: [{ beatId: 'Beat 01', anchors: ['notepad.textarea'], camera: { focus: 'notepad.textarea', scale: 1.35, durationMs: 500, resetAt: '本 Beat 结束后' }, cursor: '停在文本末尾', subtitlePolicy: 'none', subtitleRegions: [], assets: [] }],
  }] }, { upstreamRefs: [ms] });
  const audio = await makeArtifact('audio_cue', { manuscript: ms, capabilityVersion: execution.capabilityVersion, cues: [{
    id: id(85), beat, trackId: 'rain', source: { kind: 'asset', ref: media }, triggerEventId: 'scene-start', offsetMs: 0,
    action: 'play', volume: .25, durationMs: 1000, loop: true, intent: '深夜氛围',
  }], silence: [] }, { upstreamRefs: [ms, media] });
  const bible = await makeArtifact('project_bible', { framing: execution.framing, characters: [], facts: [{ id: id(86), text: '室友出差', source: ms }], timeline: [], constraints: [], assetIndex: [media] }, { episodeId: null, upstreamRefs: [ms, media] });
  for (const artifact of [asset, storyboard, audio, bible]) assert.ok(artifactSchema.safeParse(artifact).success, artifact.kind);
  assert.equal(artifactSchema.safeParse({ ...audio, upstreamRefs: [ms] }).success, false);
  const badAsset = clone(asset); badAsset.body.mime = 'image/png';
  assert.equal(artifactSchema.safeParse(badAsset).success, false);
});

test('saved manuscript is not human approval; approvals and run checkpoints are scoped', async () => {
  const fixture = await finalFixture();
  const { manuscriptApproval: approval, currentInputs } = fixture;
  const run = { protocolVersion: PRODUCTION_PROTOCOL, ...scope, revision: 1, template: 'dialogue', stage: 'MANUSCRIPT_SAVED', status: 'waiting_approval',
    lastCompletedStage: 'INIT', lockedInputs: currentInputs, approvals: [], repairCounts: [], blockedIssues: [], updatedAt: 1000 };
  assert.ok(productionRunSchema.safeParse(run).success);
  assert.equal(productionRunSchema.safeParse({ ...run, stage: 'ASSETS_READY', status: 'running' }).success, false);
  assert.ok(productionRunSchema.safeParse({ ...run, stage: 'ASSETS_READY', status: 'running', approvals: [approval] }).success);
  assert.equal(approvalSchema.safeParse({ ...approval, decidedBy: 'director' }).success, false);
  assert.equal(approvalSchema.safeParse({ ...approval, decidedAt: null }).success, false);
  assert.equal(productionRunSchema.safeParse({ ...run, approvals: [{ ...approval, runId: id(99) }] }).success, false);
  assert.equal(productionRunSchema.safeParse({ ...run, repairCounts: [{ sceneId: 'Scene 01', completedRepairs: 3 }] }).success, false);
  assert.equal(productionRunSchema.safeParse({ ...run, repairCounts: [{ sceneId: 'Scene 01', completedRepairs: 1 }, { sceneId: 'Scene 01', completedRepairs: 0 }] }).success, false);
});

test('requested visual approvals lock the exact asset revision before assets are ready', async () => {
  const fixture = await finalFixture();
  const target = { ...artifactRef(fixture.manuscript), kind: 'asset', id: 'asset:' + id(91), episodeId: null };
  const approval = { ...fixture.manuscriptApproval, id: id(92), action: 'visual_asset', target };
  const run = { protocolVersion: PRODUCTION_PROTOCOL, ...scope, revision: 1, template: 'multimedia',
    stage: 'ASSETS_READY', status: 'running', lastCompletedStage: 'MANUSCRIPT_SAVED',
    lockedInputs: [...fixture.currentInputs, target], approvals: [fixture.manuscriptApproval],
    repairCounts: [], blockedIssues: [], updatedAt: 1000 };
  assert.ok(productionRunSchema.safeParse(run).success);
  assert.ok(productionRunSchema.safeParse({ ...run, approvals: [...run.approvals, approval] }).success);
  for (const status of ['pending', 'rejected']) {
    const decision = { ...approval, status, ...(status === 'pending' && { decidedBy: null, decidedAt: null }) };
    assert.equal(productionRunSchema.safeParse({ ...run, approvals: [...run.approvals, decision] }).success, false);
  }
  const replaced = { ...target, revision: target.revision + 1 };
  assert.equal(productionRunSchema.safeParse({ ...run, lockedInputs: [...fixture.currentInputs, replaced],
    approvals: [...run.approvals, approval] }).success, false);
});

test('8/12 round budget cannot be represented as an unbounded running attempt', async () => {
  const { manuscript } = await finalFixture();
  const task = envelope([artifactRef(manuscript)]);
  const attempt = { protocolVersion: PRODUCTION_PROTOCOL, ...scope, taskId: task.taskId, attempt: 1, targetRole: task.targetRole,
    status: 'running', envelope: task, toolRounds: 7, softReminderIssued: false, outputArtifacts: [], issues: [] };
  assert.ok(taskAttemptSchema.safeParse(attempt).success);
  assert.equal(taskAttemptSchema.safeParse({ ...attempt, toolRounds: 8 }).success, false);
  assert.ok(taskAttemptSchema.safeParse({ ...attempt, toolRounds: 8, softReminderIssued: true }).success);
  assert.equal(taskAttemptSchema.safeParse({ ...attempt, toolRounds: 12, softReminderIssued: true }).success, false);
  assert.ok(taskAttemptSchema.safeParse({ ...attempt, toolRounds: 12, softReminderIssued: true, status: 'blocked', issues: [{ code: 'BUDGET_EXCEEDED', path: [], message: '达到硬预算' }] }).success);
  assert.equal(taskAttemptSchema.safeParse({ ...attempt, toolRounds: 13, status: 'blocked', softReminderIssued: true }).success, false);
});

test('QC boundaries are explicit and unavailable evidence cannot pass', async () => {
  assert.equal(minimumReadingMs('一二三四五六七八九十一二三四五'), 3600);
  assert.equal(minimumReadingMs('你是谁'), 1200);
  assert.equal(minimumReadingMs('A e\u0301 🐱'), 1200);
  assert.equal(audioSyncPass(1000, 999), false);
  assert.equal(audioSyncPass(1000, 1300), true);
  assert.equal(audioSyncPass(1000, 1301), false);
  assert.equal(isLargeCameraMove(1, 1.25, 0, 1000), true);
  assert.equal(isLargeCameraMove(1, 1.249, 499, 1000), false);
  assert.equal(isLargeCameraMove(1, 1, 500, 1000), true);
  assert.equal(exceedsMotionWindow([0, 2000, 5999]), true);
  assert.equal(exceedsMotionWindow([6000, 0, 2000]), false);
  assert.equal(exceedsMotionWindow([1000, 1000]), false);
  assert.equal(hasGeometricOcclusion({ x: 0, y: 0, width: 100, height: 100 }, { x: 90, y: 0, width: 100, height: 100 }), true);
  assert.equal(hasGeometricOcclusion({ x: 0, y: 0, width: 100, height: 100 }, { x: 91, y: 0, width: 100, height: 100 }), false);
  const { qc, check } = await finalFixture();
  const unknown = clone(qcAssessment); unknown.rules.audio_sync = { status: 'unavailable', reason: '未取得真实播放证据' };
  assert.equal(qcAssessmentSchema.safeParse(unknown).success, false);
  unknown.verdict = 'REVISE'; assert.ok(qcAssessmentSchema.safeParse(unknown).success);
  const phantom = clone(qcAssessment); phantom.rules.reading = { status: 'pass', evidenceIds: [id(99)] };
  assert.equal(qcAssessmentSchema.safeParse(phantom).success, false);
  const unmeasured = clone(qcAssessment);
  unmeasured.evidence.push({ id: id(98), beat, lines: { start: 1, end: 1 }, interval: { startMs: 0, endMs: 1000 }, basis: 'logical_timeline', description: '只有脚本时长' });
  unmeasured.rules.audio_sync = { status: 'pass', evidenceIds: [id(98)] };
  assert.equal(qcAssessmentSchema.safeParse(unmeasured).success, false);
  const snapshot = clone(check.body.sceneStates[0]); snapshot.focusedWindowId = 'nonexistent';
  assert.equal(sceneStateSchema.safeParse(snapshot).success, false);
});

test('final evidence binds exact manuscript approval, candidate, complete check, QC and engine version', async () => {
  const valid = await finalFixture();
  await validateFinalEvidence(valid);
  const edits = [
    value => { value.check.body.coverage = 'partial'; },
    value => { value.check.body.checkedSteps = 0; },
    value => { value.qc.body.candidate.contentHash = `sha256:${'f'.repeat(64)}`; },
    value => { value.execution.framing.stageScale = 'normal'; },
    value => { value.execution.engineVersion = 'future/2'; },
    value => { value.currentInputs[0].revision++; },
    value => { value.manuscriptApproval.target.revision++; },
    value => { value.qc.runId = id(99); },
  ];
  for (const edit of edits) { const input = clone(valid); edit(input); assert.equal(finalEvidenceSchema.safeParse(input).success, false); }
  const tampered = clone(valid); tampered.candidate.body.script += '\n{"op":"wait","ms":1}';
  await assert.rejects(validateFinalEvidence(tampered), /hash/);
});
