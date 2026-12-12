import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openModelStore, publicProfile } from './directorModels.ts';
import { indexContextWindows } from './modelContextWindows.ts';

const entry = context => ({ limit: { context, input: 4096, output: 2048 } });
const catalog = {
  google: { models: { 'gemini-test': { ...entry(1_048_576), canonical_model_id: 'google/gemini-test' } } },
  relay: { api: 'https://relay.example/v1', models: {
    'gemini-test': entry(128_000), 'google/gemini-test': entry(64_000),
    shared: entry(32_768), ambiguous: entry(32_000), invalid: entry(0),
  } },
  other: { models: { shared: entry(32_768), ambiguous: entry(64_000), bad: entry('5000') } },
};
const gateway = 'https://gateway.example/v1';

test('capacity uses the exact host, qualified or original ID, then only unambiguous entries', () => {
  const lookup = indexContextWindows(catalog);
  assert.equal(lookup('https://generativelanguage.googleapis.com/v1beta', 'models/gemini-test'), 1_048_576);
  assert.equal(lookup('https://relay.example/v1/', 'gemini-test'), 128_000);
  assert.equal(lookup('https://relay.example/v1', 'google/gemini-test'), 64_000);
  assert.equal(lookup(gateway, 'google/gemini-test'), 1_048_576);
  assert.equal(lookup(gateway, 'gemini-test'), 1_048_576);
  assert.equal(lookup(gateway, 'shared'), 32_768);
  for (const id of ['ambiguous', 'bad', 'invalid', 'unknown', 'gemini-test-mini']) {
    assert.equal(lookup(gateway, id), undefined);
  }
});

test('the public directory deduplicates requests, backs off on failure and keeps a usable snapshot', async t => {
  const { getContextWindows } = await import('./modelContextWindows.ts?cache-test');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => ++requests === 2 ? Response.json(catalog) : new Response(null, { status: 503 }));
  assert.deepEqual(await Promise.all([getContextWindows(), getContextWindows()]), [undefined, undefined]);
  assert.equal(await getContextWindows(), undefined);
  assert.equal(requests, 1);
  t.mock.timers.tick(5 * 60_000);
  const lookup = await getContextWindows();
  assert.equal(lookup(gateway, 'gemini-test'), 1_048_576);
  t.mock.timers.tick(6 * 60 * 60_000);
  assert.equal(await getContextWindows(), lookup);
  assert.equal(requests, 3);
  assert.equal(await getContextWindows(), lookup);
});

test('manual limits win, empty profiles infer immediately and after reload without persisting a lookup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-context-test-'));
  const old = process.env.DIRECTOR_AI_CONFIG_DIR;
  process.env.DIRECTOR_AI_CONFIG_DIR = dir;
  t.after(async () => {
    if (old === undefined) delete process.env.DIRECTOR_AI_CONFIG_DIR;
    else process.env.DIRECTOR_AI_CONFIG_DIR = old;
    await rm(dir, { recursive: true, force: true });
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url) === gateway + '/models') return Response.json({ data: [
      { id: 'shared', context_length: 8192 }, { id: 'gemini-test' }, { id: 'unknown' },
    ] });
    calls.push({ url, headers: options.headers });
    return Response.json(catalog);
  });
  const store = openModelStore();
  const input = { id: crypto.randomUUID(), model: 'gemini-test', label: '测试', apiKey: 'test-secret', baseUrl: gateway };
  const manual = await store.save({ ...input, contextWindow: 131_072 });
  assert.equal(manual.contextWindow, 131_072);
  assert.equal(manual.contextWindowSource, undefined);
  assert.equal(calls.length, 0);
  const profile = publicProfile(await store.save(input));
  assert.equal(profile.contextWindow, 1_048_576);
  assert.equal(profile.contextWindowSource, 'models.dev');
  assert.ok(!('apiKey' in profile));
  const saved = JSON.parse(await readFile(join(dir, input.id + '.json'), 'utf8'));
  assert.ok(!('contextWindow' in saved) && !('contextWindowSource' in saved));
  assert.deepEqual(publicProfile((await store.load()).get(input.id)), profile);
  const listed = await store.catalog(input);
  assert.equal(listed.find(item => item.id === 'shared').contextWindow, 8192);
  assert.equal(listed.find(item => item.id === 'gemini-test').contextWindow, 1_048_576);
  assert.equal(listed.find(item => item.id === 'unknown').contextWindow, undefined);
  assert.deepEqual(calls, [{ url: 'https://models.dev/api.json', headers: { Accept: 'application/json' } }]);
});

test('image input support requires provider or qualified ID, missing metadata remains unknown', async () => {
  const { indexImageInput } = await import('./modelContextWindows.ts');
  const lookup = indexImageInput({ openai: { models: {
    chat: { modalities: { input: ['text'] } }, vision: { modalities: { input: ['text', 'image'] } },
    photo: { modalities: { input: ['image/jpeg'] } }, custom: {},
  } } });
  assert.equal(lookup('https://api.openai.com/v1', 'chat'), false);
  assert.equal(lookup('https://api.openai.com/v1', 'vision'), true);
  assert.equal(lookup('https://gateway.test', 'openai/photo'), true);
  assert.equal(lookup('https://gateway.test', 'chat'), undefined);
  assert.equal(lookup('https://api.openai.com/v1', 'custom'), undefined);
});
