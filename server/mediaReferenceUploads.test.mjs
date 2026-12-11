import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { referenceUploads } from './mediaReferenceUploads.ts';
import { MEDIA_REFERENCE_CHUNK_BYTES } from '../src/director/mediaReferences.ts';
const ref = { kind: 'asset', id: 'asset:10000000-0000-4000-8000-000000000001', revision: 1, contentHash: 'sha256:' + 'a'.repeat(64), projectId: 'local-test', episodeId: null };
const connection = { baseUrl: 'https://api.apimart.ai/v1', apiKey: 'fake-secret' };
const input = { kind: 'sound', request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '沿用参考声音', audio_urls: [ref.id] } };
function reader(bytes, metadata = {}) {
  return async (_ref, offset) => ({ name: 'reference.wav', type: 'audio/wav', byteLength: bytes.length, offset,
    fileHash: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
    base64: bytes.subarray(offset, offset + MEDIA_REFERENCE_CHUNK_BYTES).toString('base64'), durationSeconds: 5, ...metadata });
}
test('project reference chunks upload as multipart with explicit retention and cache across process restart', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-reference-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = Buffer.alloc(MEDIA_REFERENCE_CHUNK_BYTES + 7, 7);
  let posts = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    posts++;
    assert.match(String(url), /uploads\/audios\?retention_days=3$/);
    assert.equal(options.headers['Content-Type'], undefined);
    assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()), bytes);
    return Response.json({ url: 'https://cdn.example/reference.wav', bytes: bytes.length, file_type: 'audio', expires_at: Math.floor(Date.now() / 1000) + 86400, overage: { cost_usd: .002 } });
  });
  const first = await referenceUploads(dir).resolve(connection, input, [ref], reader(bytes), new AbortController().signal);
  assert.equal(first.input.request.audio_urls[0], 'https://cdn.example/reference.wav');
  assert.equal(first.uploads[0].cost, .002);
  const again = await referenceUploads(dir).resolve(connection, input, [ref], reader(bytes), new AbortController().signal);
  assert.equal(again.uploads[0].reused, true);
  assert.equal(posts, 1);
});
test('bad references, invalid formats and file hash mismatch fail before upload', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-reference-invalid-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('must not upload'); });
  const bytes = Buffer.from('sample');
  const resolve = (refs, read) => referenceUploads(dir).resolve(connection, input, refs, read, new AbortController().signal);
  await assert.rejects(resolve([], reader(bytes)), /目录/);
  await assert.rejects(resolve([ref], reader(bytes, { type: 'audio/ogg' })), /格式/);
  await assert.rejects(resolve([ref], reader(bytes, { fileHash: 'sha256:' + '0'.repeat(64) })), /hash/);
  assert.equal(fetch.mock.callCount(), 0);
});
test('unknown upload result is never automatically submitted again', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-reference-unknown-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('lost response'); });
  const resolve = () => referenceUploads(dir).resolve(connection, input, [ref], reader(Buffer.from('audio')), new AbortController().signal);
  await assert.rejects(resolve(), /上传结果未知/);
  await assert.rejects(resolve(), /待核对/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('local video durations are measured before uploading and supersede model guesses', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-reference-duration-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('must not upload'); });
  const generation = { kind: 'video', request: { model: 'MiniMax-H3', prompt: '参考视频', duration: 5, resolution: '768P', aspect_ratio: '16:9', video_urls: [ref.id] }, referenceVideoSeconds: [5] };
  await assert.rejects(referenceUploads(dir).resolve(connection, generation, [ref], reader(Buffer.from('video'), { type: 'video/mp4', durationSeconds: 18 }), new AbortController().signal));
  assert.equal(fetch.mock.callCount(), 0);
});
