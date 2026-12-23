import { shotDraft } from '../src/studio/artifactGeneration.ts';
import { registeredAnchor } from '../src/stages/win7/director/contracts.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { parseArtifactCommand } from '../src/director/artifactTools.ts';
import { artifactIssues, validateArtifactCapabilities, validateArtifactDependencies } from '../src/director/artifactValidation.ts';
import { finalFixture, execution, id } from './fixtures/productionContracts.mjs';
import { workspaceRequests } from './workspaceRequests.ts';

const { manuscript } = await finalFixture();
const ref = artifactRef(manuscript);
const body = { manuscript: ref, execution, scenes: [{ sceneId: 'Scene 01', initialLayout: { windows: [], reservedAreas: [] },
  beats: [{ beatId: 'Beat 01', anchors: ['notepad.textarea'], camera: { focus: 'notepad.textarea', scale: 1, durationMs: 500, resetAt: '场末' }, cursor: '停留', subtitlePolicy: 'none', subtitleRegions: [], assets: [] }],
}] };
test('分镜只带入所选节拍与原稿版本，不上传对白、其他场次或工件标识', () => {
  const board = { stageId:'win7', projectId:manuscript.projectId, body };
  const scene = body.scenes[0], beat = scene.beats[0];
  const proposal = shotDraft(board, scene, beat, manuscript);
  assert.equal(proposal.kind, 'video');
  assert.match(proposal.prompt, /键入后犹豫/);
  assert.match(proposal.prompt, /停留/);
  assert.doesNotMatch(proposal.prompt, /在吗|旧号上线|观众看见|sha256|ms:/);
  for (const draft of [undefined, {...manuscript, revision:manuscript.revision+1}, {...manuscript,projectId:'other'}]) {
    assert.doesNotMatch(shotDraft(board, scene, beat, draft).prompt, /键入后犹豫/);
  }
  const oversized = { ...beat, cursor:'开始'+'推近镜头'.repeat(5000) };
  const { prompt } = shotDraft(board, scene, oversized, manuscript);
  assert.ok(prompt.length <= 3000 && prompt.includes('画面不加字幕'));
});
test('artifact save schemas reject extra fields and require a retry key', () => {
  const args = { idempotencyKey: id(99), summary: '分镜', body };
  assert.equal(parseArtifactCommand('save_storyboard', args).name, 'save_storyboard');
  assert.throws(() => parseArtifactCommand('save_storyboard', { ...args, idempotencyKey: undefined }));
  assert.throws(() => parseArtifactCommand('save_storyboard', { ...args, authorRole: 'director' }));
});
test('registered-but-invisible anchors differ from invented anchors and applications', () => {
  assert.equal(registeredAnchor('window:notepad'), true);
  assert.equal(registeredAnchor('qq.chat.input:lin'), true); // Visibility is checked by the real stage.
  assert.equal(registeredAnchor('window:imaginary'), false);
  assert.equal(registeredAnchor('qq.not-real:lin'), false);
  validateArtifactCapabilities('storyboard', body, [ref]);
  const invalid = structuredClone(body); invalid.scenes[0].beats[0].anchors = ['qq.not-real:lin'];
  assert.throws(() => validateArtifactCapabilities('storyboard', invalid, [ref]), error => {
    const [issue] = artifactIssues(error); return issue.code === 'CAPABILITY_MISSING' && issue.path.includes('beats');
  });
});
test('storyboards can target desktop shortcuts and individual files without accepting invented shortcuts', () => {
  const storyboard = structuredClone(body);
  const beat = storyboard.scenes[0].beats[0];
  beat.anchors = ['desktop.icon:qq-music', 'desktop.icon:qq', 'qq.login.submit', 'desktop.icon:notepad', 'desktop.file:diary'];
  beat.camera.focus = 'desktop.file:diary';
  validateArtifactCapabilities('storyboard', storyboard, [ref]);
  assert.equal(registeredAnchor('desktop.icon:diary'), false);
});
test('the server preflight binds Scene/Beat and exact dependency version', () => {
  validateArtifactDependencies('storyboard', body, [manuscript]);
  assert.throws(() => validateArtifactCapabilities('storyboard', body, [{ ...ref, revision: 2 }]), error => artifactIssues(error)[0].code === 'STALE_ARTIFACT');
  const invalid = structuredClone(body); invalid.scenes[0].beats[0].beatId = 'Beat 99';
  assert.throws(() => validateArtifactDependencies('storyboard', invalid, [manuscript]), error => artifactIssues(error)[0].scene.beatId === 'Beat 99');
});
test('machine readable browser failures survive the receipt and cannot resolve an unrelated request', async () => {
  const pending = workspaceRequests(); const events = [];
  const outcome = pending.runner(event => events.push(event))('message', { name: 'read_artifact', data: { ref } }, new AbortController().signal);
  const reply = { error: '上游已变化', issues: [{ code: 'STALE_ARTIFACT', path: ['body', 'manuscript'], message: '上游已变化' }] };
  assert.equal(pending.accept(id(99), reply), 'missing');
  assert.equal(pending.accept(events[0].requestId, { ...reply, issues: [{ code: 'INVENTED' }] }), 'invalid');
  assert.equal(pending.accept(events[0].requestId, reply), 'ok');
  assert.deepEqual(await outcome, reply);
  assert.equal(pending.accept(events[0].requestId, reply), 'missing');
});
