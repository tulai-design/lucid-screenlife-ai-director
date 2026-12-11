import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mediaTasks, parseMediaResults } from './mediaGeneration.ts';
import { generationRequest, mediaGenerationSchema } from '../src/director/mediaGeneration.ts';

const input = { kind: 'music', request: { model: 'suno', version: 'v6', custom: false, instrumental: true, prompt: '夜晚的钢琴配乐', audio_format: 'wav' } };
const identity = { projectId: 'local-test', episodeId: 'episode:local-test:1', runId: '10000000-0000-4000-8000-000000000001', taskId: '10000000-0000-4000-8000-000000000002', actor: 'sound_designer' };
const connection = { baseUrl: 'https://api.apimart.ai/v1', apiKey: 'fixture-key' };
const wave = Buffer.from('524946462400000057415645666d7420100000000100010080bb000000770100020010006461746100000000', 'hex');

test('media adapters send per-model parameters and never send quote-only audio duration', () => {
  assert.equal(generationRequest(input).endpoint, '/music/generations');
  const sound = generationRequest({ kind: 'sound', plannedSeconds: 20, request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '雨声与两个人交谈' } });
  assert.equal(sound.body.plannedSeconds, undefined);
  assert.equal(sound.body.duration, undefined);
  for (const [model, resolution] of [['happywan', '720P'], ['MiniMax-H3', '2K'], ['seedance-2.5', '720p']]) {
    const request = generationRequest({ kind: 'video', request: { model, resolution, duration: 5, aspect_ratio: '16:9', prompt: '城市街景' } });
    assert.equal(request.body[model === 'MiniMax-H3' ? 'aspect_ratio' : 'size'], '16:9');
    assert.equal(request.body.resolution, resolution);
  }
  assert.equal(mediaGenerationSchema.safeParse({ kind: 'video', request: { model: 'MiniMax-H3', resolution: '4K', duration: 30, aspect_ratio: '16:9', prompt: '城市' } }).success, false);
});

test('music retains all original track indices and actual zero charges', () => {
  const files = parseMediaResults(input, { result: { music: [1, 2, 3].map(i => ({ title: String(i), audio_url: 'https://cdn1.suno.ai/' + i, duration: 12.5 })) }, cost: 0, credits_cost: 0 });
  assert.deepEqual(files.map(file => file.index), [1, 2, 3]);
  assert.equal(files[0].cost, 0);
  assert.equal(files[0].durationSeconds, 12.5);
  const sound = { kind: 'sound', request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '环境声' } };
  assert.deepEqual(parseMediaResults(sound, { result: { audios: [{ url: ['https://cdn1.suno.ai/a', 'https://cdn1.suno.ai/b'] }, { url: ['https://cdn1.suno.ai/c'] }] } }).map(item => item.index), [1, 2, 3]);
});

test('aborting polling and restarting the service reuses the submitted task without another POST', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'lucid-media-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let posts = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') { posts++; return Response.json({ code: 200, data: [{ task_id: 'task_music_1' }] }); }
    if (String(url).includes('/music/tasks/')) return Response.json({ data: { status: 'completed', cost: 0, credits_cost: 0,
      result: { music: [1, 2, 3].map(index => ({ audio_url: 'https://cdn1.suno.ai/' + index, duration: 5 })) } } });
    return new Response(wave, { headers: { 'content-type': 'audio/wav' } });
  });
  const controller = new AbortController();
  await assert.rejects(mediaTasks(directory, 1).generate(connection, input, identity, controller.signal, () => {}, async operation => {
    if (operation.state === 'submitted') controller.abort();
  }), { name: 'AbortError' });
  const saved = await mediaTasks(directory, 1).list(identity);
  assert.equal(saved[0].providerTaskId, 'task_music_1');
  const files = await mediaTasks(directory, 1).generate(connection, input, identity, new AbortController().signal, () => {}, async () => {}, true);
  assert.equal(posts, 1);
  assert.equal(files.length, 3);
  assert.equal(new Set(files.map(file => file.id)).size, 3);
  assert.equal(files[0].type, 'audio/wav');
});

test('an ambiguous charged POST never retries, even after process restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'lucid-media-unknown-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('connection reset'); });
  const generate = () => mediaTasks(directory, 1).generate(connection, input, identity, new AbortController().signal, () => {}, async () => {});
  await assert.rejects(generate());
  await assert.rejects(generate(), /提交结果未知/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('download failure preserves the paid task for a later retry', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'lucid-media-download-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let posts = 0, downloads = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') { posts++; return Response.json({ code: 200, data: [{ task_id: 'task_download' }] }); }
    if (String(url).includes('/music/tasks/')) return Response.json({ data: { status: 'completed', result: { music: [{ audio_url: 'https://cdn1.suno.ai/track' }] } } });
    if (++downloads === 1) throw new Error('download interrupted');
    return new Response(wave);
  });
  const generate = () => mediaTasks(directory, 1).generate(connection, input, identity, new AbortController().signal, () => {}, async () => {});
  await assert.rejects(generate(), /下载失败/);
  const files = await generate();
  assert.equal(files.length, 1);
  assert.equal(files[0].providerTaskId, 'task_download');
  assert.equal(posts, 1);
});
