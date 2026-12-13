import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { synthesizeSpeech } from './fishAudio.ts';
import { example } from '../src/stages/galgame/agent.ts';
import { productionStageFor } from '../src/stages/production.ts';
import { profileFor, lineSpeech, speechFilename } from '../src/director/speech.ts';
import { reviewDubbing, voiceReviewSummary, canConfirmTake } from '../src/studio/dubbingReview.ts';

const { dubbing } = productionStageFor('galgame');
const assetId = randomUUID(), durationMs = 3400;
const profile = { actor: 'lu', speaker: '陆遥', referenceId: 'lu_1', speed: 0.9, direction: '耳语' };
const voice = { assetId, durationMs };

test('the stage binds only one spoken node, preserves cue direction, explicit holds, CRLF and existing media', () => {
  assert.ok(!('dubbing' in productionStageFor('win7')));
  const script = example.replace('"id":"promise"', '"id":"promise","durationMs":500,"holdMs":250').replaceAll('\n', '\r\n');
  const rows = dubbing.read(script).lines;
  assert.deepEqual(rows.map(row => [row.node, row.actor, row.speaker, row.line]), [['intro', '@narrator', '旁白', 6], ['promise', 'lu', '陆遥', 9]]);
  const bound = dubbing.bind(script, 'promise', voice);
  const applied = bound.split('\r\n');
  assert.equal(applied.length, 10);
  script.split('\r\n').forEach((line, i) => { if (i !== 2 && i !== 8) assert.equal(line, applied[i]); });
  const say = JSON.parse(applied[8]);
  assert.equal(say.durationMs, durationMs);
  assert.equal(say.holdMs, 250);
  assert.equal(say.direction.cues[0].sound, 'bell');
  assert.equal(JSON.parse(applied[2]).assets[say.voice].src, `asset:${assetId}`);
  assert.equal(dubbing.bind(bound, 'promise', voice), bound);
  const both = dubbing.bind(bound, 'intro', voice);
  const replaced = dubbing.bind(both, 'promise', { assetId: randomUUID(), durationMs: 300 });
  assert.equal(dubbing.read(replaced).lines[0].assetId, assetId);
  const released = dubbing.bind(replaced, 'intro');
  assert.ok(!released.includes(assetId));
  assert.equal(dubbing.read(released).usage.filter(item => item.assetId).length, 1);
  assert.throws(() => dubbing.bind(script, 'hall', voice));
  assert.throws(() => dubbing.bind(script, 'promise', { ...voice, durationMs: NaN }));
  assert.ok(dubbing.read('bad script').error);
});

test('registered files, including dormant props, stay separate from actual stage appearances', () => {
  const alias = { type: 'audio', src: 'asset:' + assetId };
  const header = { sound: alias, prop: { type: 'image', src: 'asset:' + randomUUID() } };
  const script = example.replace('"actors":', `"assets":${JSON.stringify(header)},"actors":`);
  const bound = dubbing.bind(script, 'promise', voice);
  const usage = Object.fromEntries(dubbing.read(bound).usage.map(item => [item.id, item.lines]));
  assert.deepEqual(usage.sound, [9]); assert.deepEqual(usage.prop, []);
  assert.deepEqual(usage['xia.quiet'], [8]); assert.deepEqual(usage['xia.smile'], [9]);
  assert.deepEqual(usage.bell, [9]); assert.deepEqual(usage.piano, [5]);
  const cleared = dubbing.bind(bound, 'promise');
  assert.deepEqual(dubbing.read(cleared).usage.find(item => item.id === 'sound').lines, []);
});

test('voice profiles span episodes but takes and approvals follow the exact episode, actor, node, settings and text', () => {
  const sheet = dubbing.read(example), line = sheet.lines[1];
  const { actor, speaker, text, node } = line;
  const id = randomUUID();
  const take = { ...lineSpeech(line, profile), actor, speaker, node, episodeId: id };
  const files = [{ id: assetId, voiceTake: take }];
  const episode = { id, voiceApprovals: [{ assetId, actor, speaker, text, node, profile }] };
  assert.equal(profileFor([profile], line), profile);
  assert.equal(profileFor([profile], { actor: 'lu', speaker: '同学' }), undefined);
  assert.notEqual(speechFilename(take, assetId), speechFilename(take, randomUUID()));
  const next = reviewDubbing(sheet, { id: randomUUID() }, [profile], files);
  assert.equal(next.rows[1].status, '未配音'); assert.equal(next.batch.length, 1);
  const candidates = reviewDubbing(sheet, { id }, [profile], files);
  assert.equal(candidates.rows[1].status, '待试听'); assert.equal(candidates.batch.length, 0);
  const bound = dubbing.bind(example, 'promise', voice);
  const review = (script, profiles = [profile]) => reviewDubbing(dubbing.read(script), episode, profiles, files);
  assert.equal(review(bound).confirmed, 1); assert.equal(review(bound).blocker, undefined);
  assert.equal(review(bound.replace('那就明天见', '明天见')).rows[1].status, '台词已改');
  assert.match(review(bound, [{ ...profile, speed: 1 }]).blocker, /音色已改/);
  assert.equal(review(bound, []).batch.length, 0);
  assert.match(reviewDubbing(dubbing.read(bound), { id }, [profile], files).blocker, /待核对/);
  assert.match(reviewDubbing(dubbing.read(bound), episode, [profile], []).blocker, /文件缺失/);
  assert.equal(reviewDubbing(dubbing.read(bound), { id }, [profile], [{ id: assetId }]).unverified, 1);
});

test('Fish requests pin the free model, reject malformed inputs, hide upstream details and never retry on failure', async t => {
  const input = { text: '明天见。', referenceId: 'lu-id', speed: 1.1, direction: '轻声' };
  const config = { disabled: [], fishKey: 'fixture-key' };
  const controller = new AbortController();
  const send = (body = input, settings = config) => synthesizeSpeech(settings, body, controller.signal);
  let response = new Response('ID3fixture');
  const stub = t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.equal(url, 'https://api.fish.audio/v1/tts');
    assert.equal(init.headers.model, 's3-pro-free');
    assert.equal(init.headers.Authorization, 'Bearer fixture-key');
    assert.deepEqual(JSON.parse(init.body), { text: '[轻声] 明天见。', reference_id: 'lu-id', prosody: { speed: 1.1 }, format: 'mp3', sample_rate: 44100, mp3_bitrate: 128 });
    return response;
  });
  for (const invalid of [{ speed: 4 }, { direction: '[x]' }, { text: ' ' }, { referenceId: 'file://voice-abc' }, { model: 's3-pro' }]) {
    await assert.rejects(send({ ...input, ...invalid }), /请检查/);
  }
  await assert.rejects(send(input, { ...config, disabled: ['generate_speech'] }), /已停用/);
  assert.equal(stub.mock.callCount(), 0);
  assert.equal((await send()).toString(), 'ID3fixture');
  response = new Response('error'); await assert.rejects(send(), /有效的 MP3/);
  for (const status of [401, 402, 403, 429, 500]) {
    response = new Response('private detail fixture-key', { status });
    await assert.rejects(send(), error => error.status === 502 && !/private|fixture-key/.test(error.message));
  }
  assert.equal(stub.mock.callCount(), 7);
});


test('free auditions require human confirmation, exact text and a unique speaker line in this episode', () => {
  const sheet = dubbing.read(example), line = sheet.lines[1], id = randomUUID();
  const take = { episodeId: id, text: line.text, speed: 1, direction: '轻声' };
  const files = [{ id: assetId, voiceTake: take, addedAt: 100 }];
  const read = (sheet, approvals) => reviewDubbing(sheet, { id, voiceApprovals: approvals }, [], files);
  assert.equal(read(sheet).rows[1].candidate.id, assetId);
  assert.equal(read({ ...sheet, lines: [line, { ...line, node: 'duplicate' }] }).rows[0].candidate, undefined);
  assert.equal(canConfirmTake(take, id, line), true);
  assert.equal(canConfirmTake(take, randomUUID(), line), false);
  assert.equal(canConfirmTake(take, id, line, profile), false);
  assert.equal(canConfirmTake({ ...take, text: '不同的原句' }, id, line), false);
  const bound = dubbing.read(dubbing.bind(example, 'promise', voice));
  const awaiting = read(bound);
  assert.match(awaiting.blocker, /待核对/);
  assert.deepEqual(voiceReviewSummary(awaiting), { total: 2, bound: 1, confirmed: 0, missing: 1, pending: 1, candidates: 0,
    needsReview: [{ node: 'promise', line: 9, status: '待核对' }] });
  const approved = read(bound, [{ ...line, assetId }]);
  assert.equal(approved.blocker, undefined);
  assert.equal(voiceReviewSummary(approved).confirmed, 1);
});
