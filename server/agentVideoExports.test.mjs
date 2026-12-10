import assert from 'node:assert/strict';
import test from 'node:test';
import { agentVideoExports } from './agentVideoExports.ts';
import { requestedExport, requestsScriptRevision, requiresPassedStageCheck } from './exportIntent.ts';

const defaults = { preset: '16:9', resolution: '1080p' };

test('an explicit export uses the owner’s requested format and asks about ambiguous choices', () => {
  assert.deepEqual(requestedExport('试跑通过后把这一集导出成 1440p 竖屏 MP4。', defaults), { preset: '9:16', resolution: '1440p' });
  assert.deepEqual(requestedExport('请导出这一集。', defaults), defaults);
  for (const text of ['怎么导出？', '先讨论 MP4 导出方案', '导出 MP4 的流程有些复杂', '我对 MP4 导出还有点担心', '不要导出 MP4', '先试跑，暂不导出', '导出 4K', '横屏和竖屏怎么选再导出']) {
    assert.equal(requestedExport(text, defaults), undefined, text);
  }
  assert.equal(requiresPassedStageCheck('请让脚本成员试跑，通过后把这一集导出成 1440p 横屏 MP4。'), true);
  assert.equal(requiresPassedStageCheck('请直接导出本集。'), false);
  assert.equal(requestsScriptRevision('请修改本集剧本，再导出 1440p 竖屏 MP4。'), true);
  assert.equal(requestsScriptRevision('请先调整到 1440p，再导出本集。'), false);
  assert.equal(requestsScriptRevision('先不修改剧本，直接导出 MP4。'), false);
});

test('a direct export returns only the browser receipt and accepts it once', async () => {
  const bridge = agentVideoExports();
  const events = [];
  const result = bridge.runner(event => events.push(event))('director-message', defaults, true, new AbortController().signal);
  const [request] = events;
  assert.equal(request.type, 'video-export');
  assert.equal(request.autoStart, true);
  assert.equal(bridge.accept(request.requestId, { status: 'queued', jobId: 'bad' }), 'invalid');
  const receipt = { status: 'queued', jobId: '91513b3c-a164-450d-9899-9b01189c1390' };
  assert.equal(bridge.accept(request.requestId, receipt), 'ok');
  assert.deepEqual(await result, receipt);
  assert.equal(bridge.accept(request.requestId, receipt), 'missing');
});

test('an approval card does not keep the round waiting and a cancelled upload releases its acknowledgement', async () => {
  const bridge = agentVideoExports();
  const events = [];
  const run = bridge.runner(event => events.push(event));
  const controller = new AbortController();
  const decision = await run('director-message', defaults, false, controller.signal);
  assert.equal(decision.status, 'approval-required');
  assert.equal(events[0].autoStart, false);
  const waiting = run('director-message', defaults, true, controller.signal);
  controller.abort(new Error('stopped'));
  await assert.rejects(waiting, /stopped/);
  assert.equal(bridge.accept(events[1].requestId, { status: 'failed', reason: 'cancelled' }), 'missing');
});
