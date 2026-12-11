import assert from 'node:assert/strict';
import test from 'node:test';
import { quoteVideo, quoteSeedAudio, quoteSuno } from '../src/director/mediaPricing.ts';
import { parseWorkspaceCommand, WORKSPACE_TOOLS } from '../src/director/workspaceTools.ts';
import { estimateMediaQuote } from '../src/director/mediaQuoteTool.ts';
import { ROLE_PRESETS } from '../src/director/crewProtocol.ts';

test('the workspace quote tool uses an object schema and is available to the media crew', () => {
  assert.equal(WORKSPACE_TOOLS.find(tool => tool.function.name === 'estimate_media_cost').function.parameters.type, 'object');
  for (const role of ['director', 'art_director', 'sound_designer']) assert.ok(ROLE_PRESETS[role].defaultTools.includes('estimate_media_cost'));
  assert.equal(ROLE_PRESETS.writer.allowedTools.includes('estimate_media_cost'), false);
  const command = parseWorkspaceCommand('estimate_media_cost', { request: { kind: 'video', model: 'happywan', duration: 10, resolution: '720P' } });
  assert.equal(estimateMediaQuote(command.data).credits, 8.571);
  assert.throws(() => parseWorkspaceCommand('estimate_media_cost', { request: { kind: 'sound', mode: 'text', plannedSeconds: -60 } }));
});

test('video estimates include reference duration and MiniMax paid image references', () => {
  assert.equal(quoteVideo({ model: 'happywan', resolution: '720p', duration: 10, referenceVideos: [{ durationSeconds: 8 }] }).credits, 15.4278);
  assert.equal(quoteVideo({ model: 'MiniMax-H3', resolution: '2k', duration: 10, referenceImageCount: 7, referenceVideos: [{ durationSeconds: 5 }] }).credits, 14.1736);
  assert.equal(quoteVideo({ model: 'MiniMax-H3', duration: 5, referenceImageCount: 5 }).credits, 4.572);
});
test('Seedance uses the reference-video price tier for both input and output', () => {
  assert.equal(quoteVideo({ model: 'seedance-2.5', resolution: '1080p', duration: 10 }).credits, 53.46);
  assert.equal(quoteVideo({ model: 'seedance-2.5', resolution: '1080p', duration: 10, referenceVideos: [{ durationSeconds: 5 }] }).credits, 47.88);
  assert.equal(quoteVideo({ model: 'seedance-2.5', resolution: '4k', duration: 30 }).approximateUsd, 25.8264);
});
test('automatic duration is labelled as an upper bound, missing media metadata stays unknown', () => {
  const auto = quoteVideo({ model: 'happywan', duration: -1 });
  assert.equal(auto.basis, 'maximum-duration');
  assert.equal(auto.credits, 77.1435);
  assert.equal(quoteVideo({ model: 'MiniMax-H3', duration: -1 }).status, 'unknown');
  assert.equal(quoteVideo({ model: 'happywan', referenceVideos: [{}] }).credits, undefined);
  assert.equal(quoteVideo({ model: 'seedance-2.5', resolution: '2k' }).status, 'unknown');
  assert.equal(quoteVideo({ model: 'happywan', duration: NaN }).status, 'unknown');
});
test('Seed Audio rates are per minute and separated tracks are billed cumulatively', () => {
  assert.equal(quoteSeedAudio({ mode: 'text', plannedSeconds: 30 }).credits, .75);
  assert.equal(quoteSeedAudio({ mode: 'reference-video', plannedSeconds: 60 }).approximateUsd, .9);
  assert.equal(quoteSeedAudio({ mode: 'separate', separatedTrackSeconds: [30, 30, 60] }).credits, 1);
  assert.equal(quoteSeedAudio({ mode: 'separate', plannedSeconds: 60 }).status, 'unknown');
  assert.equal(quoteSeedAudio({ mode: 'text' }).credits, undefined);
});
test('music is billed per request with unknown custom model prices', () => {
  assert.equal(quoteSuno().approximateUsd, .068);
  assert.equal(quoteSuno({ maxMode: true }).credits, 1.36);
  assert.equal(quoteSuno({ customModelId: 'private' }).status, 'unknown');
});
