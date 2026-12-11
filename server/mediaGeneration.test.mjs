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

test('video modes preserve frame roles and reject costly invalid combinations before submission', () => {
  const base = { model: 'seedance-2.5', prompt: '参考视频的后续故事', duration: 5, resolution: '720p', aspect_ratio: 'adaptive' };
  const frames = [{ url: 'https://example.com/first.png', role: 'first_frame' }, { url: 'https://example.com/last.png', role: 'last_frame' }];
  const frameRequest = generationRequest({ kind: 'video', request: { ...base, image_with_roles: frames } });
  assert.deepEqual(frameRequest.body.image_with_roles, frames);
  assert.equal(frameRequest.body.omni_reference_task_type, undefined);
  assert.throws(() => generationRequest({ kind: 'video', request: { ...base, aspect_ratio: '16:9', image_with_roles: frames } }));
  assert.throws(() => generationRequest({ kind: 'video', request: { ...base, image_with_roles: frames, video_urls: ['https://example.com/video.mp4'] } }));
  const edit = generationRequest({ kind: 'video', request: { ...base, duration: -1, omni_reference_task_type: 'edit', video_urls: ['https://example.com/video.mp4'] }, referenceVideoSeconds: [6] });
  assert.equal(edit.body.duration, -1);
  assert.equal(edit.quote.basis, 'maximum-duration');
  assert.equal(edit.quote.credits, 46.656);
  assert.equal(edit.body.referenceVideoSeconds, undefined);
  assert.throws(() => generationRequest({ kind: 'video', request: { ...base, omni_reference_task_type: 'edit', video_urls: ['https://example.com/video.mp4'] } }));
  assert.throws(() => generationRequest({ kind: 'video', request: { ...base, model: 'MiniMax-H3', resolution: '768P', omni_reference_task_type: 'extend', video_urls: ['https://example.com/video.mp4'] } }));
  assert.throws(() => generationRequest({ kind: 'video', request: { ...base, model: 'happywan', omni_reference_task_type: 'extend', video_urls: ['https://example.com/video.mp4'], audio_urls: ['https://example.com/audio.wav'] } }));
});

test('HappyWan image references are explicit and MiniMax uses its own reference limits', () => {
  const base = { model: 'happywan', prompt: '参考图的场景', duration: 5, resolution: '720P', aspect_ratio: '16:9', image_urls: ['https://example.com/a.png'] };
  const result = generationRequest({ kind: 'video', request: base });
  assert.equal(result.body.generation_type, 'reference');
  assert.equal(result.body.omni_reference_task_type, 'reference');
  const mini = { ...base, model: 'MiniMax-H3', resolution: '768P', video_urls: ['https://example.com/a.mp4'] };
  assert.throws(() => generationRequest({ kind: 'video', request: mini, referenceVideoSeconds: [16] }));
  assert.throws(() => generationRequest({ kind: 'video', request: { ...mini, image_urls: Array(10).fill('https://example.com/a.png') } }));
  const quote = generationRequest({ kind: 'video', request: mini }).quote;
  assert.equal(quote.status, 'unknown', 'Unmeasured reference media must not be priced as zero');
});

test('Seed Audio validates separation and dubbing independently and retains all returned media', () => {
  const separate = { kind: 'sound', request: { model: 'seed-audio-1.5', task_type: 'separate', prompt: '提取对白和背景音乐', audio_urls: ['https://example.com/mix.wav'] }, separatedTrackSeconds: [60, 60] };
  const split = generationRequest(separate);
  assert.equal(split.quote.credits, 1);
  assert.equal(split.body.separatedTrackSeconds, undefined);
  assert.throws(() => generationRequest({ ...separate, request: { ...separate.request, audio_urls: ['speaker://voice'] } }));
  const dubbing = { kind: 'sound', request: { model: 'seed-audio-1.5', task_type: 'dubbing', video_urls: ['https://example.com/source.mp4'], dubbing_config: { target_language: 'zh' }, include: ['video_url'] }, plannedSeconds: 60 };
  assert.equal(generationRequest(dubbing).quote.credits, 6);
  assert.throws(() => generationRequest({ ...dubbing, request: { ...dubbing.request, prompt: '不要发送' } }));
  assert.throws(() => generationRequest({ ...dubbing, request: { ...dubbing.request, dubbing_config: undefined } }));
  const files = parseMediaResults(dubbing, { cost: .6, result: {
    audios: [{ url: ['https://example.com/result.mp3'], items: [{ type: 'speaker', description: '对白' }] }],
    dubbed_video: { url: 'https://example.com/result.mp4' }, duration_ms: 60000,
  } });
  assert.deepEqual(files.map(file => file.mediaType), ['audio', 'video']);
  assert.equal(files[0].trackType, 'speaker');
  assert.equal(files[0].billableDurationMs, 60000);
  assert.equal(files[0].name, '对白');
  assert.throws(() => parseMediaResults(dubbing, { result: { audios: [{ url: ['https://example.com/result.mp3'] }] } }), /配音视频/);
});
