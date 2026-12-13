import { fixtureReport } from './fixtures/stageEvidence.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { agentVideoExports } from './agentVideoExports.ts';
import { directReplayPublication, requestedExport, requestsScriptRevision, requiresPassedStageCheck } from './exportIntent.ts';
import { exportFrame, exportGeometry, FRAME_RATIOS, isVideoExportOptions, stageViewport } from '../src/director/stageApi.ts';
import { passedCandidates } from '../src/studio/projectStore.ts';

const defaults = { preset: '16:9', resolution: '1080p' };

test('direct publication uses the saved episode and does not request a video export', () => {
  for (const text of ['发布', '把这一集的剧本直接发布到服务器上', '请用现有 JSONL 直接发布本集，不用导出 MP4。']) {
    assert.deepEqual(directReplayPublication(text), {}, text);
    assert.equal(requestedExport(text, defaults), undefined);
  }
  assert.deepEqual(directReplayPublication('请帮我发布第 2 集到作品集。'), { episodeNumber: 2 });
  for (const text of ['能否发布本集？', '不要发布', '发布会导出视频吗？', '先换封面再发布', '请导出 MP4']) assert.equal(directReplayPublication(text), undefined, text);
});

test('an explicit export uses the owner’s requested format and asks about ambiguous choices', () => {
  assert.deepEqual(requestedExport('试跑通过后把这一集导出成 1440p 竖屏 MP4。', defaults), { preset: '9:16', resolution: '1440p' });
  assert.deepEqual(requestedExport('请导出这一集。', defaults), defaults);
  assert.deepEqual(requestedExport('请导出带 AAC 音频的 MP4。', defaults), defaults);
  for (const text of ['怎么导出？', '先讨论 MP4 导出方案', '导出 MP4 的流程有些复杂', '我对 MP4 导出还有点担心', '不要导出 MP4', '请导出本集，不做视频', '不要生成任何视频，直接导出', '先试跑，暂不导出', '导出 4K', '请导出音频', '请导出本集的声音', '只导出一份 WAV', '横屏和竖屏怎么选再导出']) {
    assert.equal(requestedExport(text, defaults), undefined, text);
  }
  assert.equal(requiresPassedStageCheck('请让脚本成员试跑，通过后把这一集导出成 1440p 横屏 MP4。'), true);
  assert.equal(requiresPassedStageCheck('请直接导出本集。'), false);
  assert.equal(requestsScriptRevision('请修改本集剧本，再导出 1440p 竖屏 MP4。'), true);
  assert.equal(requestsScriptRevision('请先调整到 1440p，再导出本集。'), false);
  assert.equal(requestsScriptRevision('先不修改剧本，直接导出 MP4。'), false);
});

test('a chat export uses the selected canvas and preserves framing defaults for unspecified choices', () => {
  const desktop = { ...defaults, stageScale: 'large', quality: 'high' };
  assert.deepEqual(requestedExport('请导出横屏 4：3 的 1440p MP4，使用原比例和标准画质。', desktop), {
    preset: '4:3', resolution: '1440p', stageScale: 'normal', quality: 'standard',
  });
  assert.deepEqual(requestedExport('把这个剧本导出成方形 MP4。', desktop), { ...desktop, preset: '1:1' });
  assert.deepEqual(requestedExport('请导出成 16:10，内容放大 1.5 倍，用高清文字。', defaults), {
    ...defaults, preset: '16:10', stageScale: 'large', quality: 'high',
  });
  for (const text of ['请导出 4:3 或 16:10 的 MP4', '请导出 4:3 竖屏 MP4', '请导出标准画质或高码率 MP4']) {
    assert.equal(requestedExport(text, defaults), undefined, text);
  }
});

test('stage magnification keeps output pixels and high quality oversamples at the same composition', () => {
  assert.deepEqual(stageViewport('16:9'), { width: 1920, height: 1080 });
  assert.deepEqual(stageViewport('16:9', 'large'), { width: 1280, height: 720 });
  assert.deepEqual(stageViewport('4:3', 'large'), { width: 960, height: 720 });
  assert.deepEqual(exportGeometry({ ...defaults, stageScale: 'large', quality: 'high' }), {
    viewport: { width: 1280, height: 720, deviceScaleFactor: 2 }, capture: { width: 2560, height: 1440 }, output: { width: 1920, height: 1080 }, captureFrameRate: 30,
  });
  assert.deepEqual(exportFrame('4:3', '1440p'), { width: 1920, height: 1440 });
  for (const preset of FRAME_RATIOS) for (const resolution of ['1080p', '1440p']) for (const quality of ['standard', 'high']) {
    const { viewport, capture, output } = exportGeometry({ preset, resolution, quality, stageScale: 'large' });
    assert.equal(capture.width % 2 + capture.height % 2, 0);
    assert.equal(Math.round(viewport.width * viewport.deviceScaleFactor), capture.width);
    assert.equal(Math.round(viewport.height * viewport.deviceScaleFactor), capture.height);
    assert.equal(capture.width * output.height, capture.height * output.width);
  }
  assert.equal(isVideoExportOptions(defaults), true);
  for (const invalid of [{ preset: 'constructor' }, { stageScale: 'huge' }, { quality: 'unbounded' }]) {
    assert.equal(isVideoExportOptions({ ...defaults, ...invalid }), false);
  }
});

test('4:3 1440p high reserves sampling for motion and keeps the full output resolution', () => {
  const { viewport, capture, output, captureFrameRate } = exportGeometry({ preset: '4:3', resolution: '1440p', quality: 'high', stageScale: 'large' });
  assert.deepEqual(viewport, { width: 960, height: 720, deviceScaleFactor: 1952 / 960 });
  assert.deepEqual(capture, { width: 1952, height: 1464 });
  assert.deepEqual(output, { width: 1920, height: 1440 });
  assert.equal(captureFrameRate, 45);
  assert.ok(capture.width * capture.height * captureFrameRate <= 2400 * 1800 * 30);
});

test('a failing run on one framing does not invalidate an already verified candidate on another', async () => {
  const script = '{"op":"scene","phase":"desktop"}';
  const passed = await fixtureReport(script, { preset: '4:3', stageScale: 'large' });
  const failed = { status: 'failed', checkedSteps: 0, throughLine: 1, issues: [{ line: 1, code: 'anchor', message: '目标在画面外' }] };
  const tool = (stageCheck, framing, stageCheckId) => ({ name: 'test_scene', state: stageCheck.status === 'passed' ? 'done' : 'error',
    stageCheckId, stageCheck, stageCheckSnapshot: { script, framing } });
  const classic = { preset: '4:3', stageScale: 'large' };
  const checked = tool(passed, classic, 'a275b192-caf5-4d53-9c2e-e56a98cfb654');
  const movies = { messages: [{ tools: [checked, tool(failed, { preset: '9:16', stageScale: 'large' })] }] };
  assert.deepEqual(passedCandidates(movies)[0]?.framing, classic);
  movies.messages[0].tools.push(tool(failed, classic));
  assert.equal(passedCandidates(movies).length, 0);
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

test('audio delivery keeps original mix, standalone adaptation, questions and other formats separate', async () => {
  const { audioDelivery } = await import('../src/director/audioDelivery.ts');
  for (const [intent, examples] of [
    ['mix', ['请导出本集粗剪 V2 的 WAV 原声混音。', '只导出声音', '不要视频，只导出音频', '把这集视频的原声导出来', 'export audio', '确认导出本集原声 WAV', '请直接导出 WAV，不做视频。', '不要导出 MP4，只导出 WAV', '不要补录，请导出 WAV，不要生成视频。', '我已在群里应用了这版，想听一下效果。请按刚保存的本集内容直接导出 WAV 原声混音给我试听，告诉我实际有几句配音。不要补录，不要生成视频。']],
    ['adapt', ['把本集改成广播剧', '让观众闭眼也能听懂剧情', '加上旁白再导出音频']],
    ['discuss', ['导出 WAV 和 MP4', '暂不导出原声', '怎么导出音频？', '先讨论导出音轨的方案', '请先修改剧本，再导出 WAV', '这句话多停半秒后导出音频']],
    ['unsupported', ['请导出本集 MP3', '请分轨导出音频', '只导出配音', '导出 24 位 WAV']],
  ]) for (const text of examples) {
    assert.equal(audioDelivery(text), intent, text);
    assert.equal(requestedExport(text, { preset: '16:9', resolution: '1080p' }), undefined, text);
  }
  for (const text of ['请导出带声音的 MP4', '请导出有音频的视频', '请生成雨声音效']) assert.equal(audioDelivery(text), undefined, text);
});
