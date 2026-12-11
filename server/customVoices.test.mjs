import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { customVoices, manageVoiceAccount } from './customVoices.ts';
const ref = { kind: 'asset', id: 'asset:10000000-0000-4000-8000-000000000001', revision: 1, contentHash: 'sha256:' + 'a'.repeat(64), projectId: 'local-voice', episodeId: null };
const scope = { projectId: ref.projectId, runId: '10000000-0000-4000-8000-000000000002' };
const connection = { baseUrl: 'https://api.apimart.ai/v1', apiKey: 'fixture' };
const bytes = Buffer.from('voice sample');
const read = async () => ({ name: 'voice.wav', type: 'audio/wav', byteLength: bytes.length, offset: 0,
  base64: bytes.toString('base64'), fileHash: 'sha256:' + createHash('sha256').update(bytes).digest('hex'), durationSeconds: 5 });
test('custom voices register once and query active status without consuming another registration', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'lucid-voice-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let uploads = 0, registrations = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('/uploads/')) {
      uploads++;
      return Response.json({ url: 'https://cdn.example/voice.wav', file_type: 'audio', bytes: bytes.length, expires_at: Math.floor(Date.now() / 1000) + 86400 });
    }
    if (options.method === 'POST') {
      registrations++;
      assert.equal(JSON.parse(options.body).url, 'https://cdn.example/voice.wav');
      return Response.json({ id: 'voice-abc', reference: 'file://voice-abc', status: 'processing' });
    }
    return Response.json({ id: 'voice-abc', reference: 'file://voice-abc', status: 'active' });
  });
  const request = { action: 'register', asset: ref.id, description: '旁白' };
  const signal = new AbortController().signal;
  assert.equal((await customVoices(directory)(connection, request, scope, [ref], read, signal)).status, 'processing');
  await customVoices(directory)(connection, request, scope, [ref], read, signal);
  assert.equal((await customVoices(directory)(connection, { action: 'get', id: 'voice-abc' }, scope, [], read, signal)).status, 'active');
  assert.equal(registrations, 1); assert.equal(uploads, 1);
});
test('voice samples outside the documented duration fail before external requests', async t => {
  const call = t.mock.method(globalThis, 'fetch', async () => { throw Error('no request expected'); });
  await assert.rejects(customVoices('/tmp/unused-voice-test')(connection, { action: 'register', asset: ref.id, description: '旁白' },
    scope, [ref], async () => ({ ...await read(), durationSeconds: 31 }), new AbortController().signal), /2–30/);
  assert.equal(call.mock.callCount(), 0);
});

test('voice management deletes only the explicitly selected ID and accepts an empty 204 response', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), 'https://api.apimart.ai/v1/audios/voices/voice-abc');
    assert.equal(options.method, 'DELETE');
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(await manageVoiceAccount(connection, { action: 'delete', id: 'voice-abc' }, new AbortController().signal), { deleted: true });
  await assert.rejects(manageVoiceAccount(connection, { action: 'delete', id: '../other' }, new AbortController().signal));
  assert.equal(fetch.mock.callCount(), 1);
});
