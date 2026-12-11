import { finalFixture, manuscriptBody } from './fixtures/productionContracts.mjs';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { manuscriptSaves } from './manuscriptSaves.ts';

const draft = { ...manuscriptBody, idempotencyKey: '10000000-0000-4000-8000-000000000081' };
const reference = artifactRef((await finalFixture()).manuscript);

test('the manuscript tool reports success only after browser acknowledgement', async () => {
  const saves = manuscriptSaves();
  const events = [];
  const run = saves.runner(event => events.push(event));
  let finished = false;
  const pending = run('message', draft, new AbortController().signal).then(result => { finished = true; return result; });
  const [{ type, id, saveId, draft: sent }] = events;
  assert.equal(type, 'save-manuscript');
  assert.equal(id, 'message');
  assert.deepEqual(sent, draft);
  await Promise.resolve();
  assert.equal(finished, false);
  assert.equal(saves.accept(saveId, { saved: true }), 'invalid');
  const saved = { saved: true, id: reference.id, artifact: reference, title: draft.title, excerpt: '场次正文', episodeNumber: 1 };
  assert.equal(saves.accept(saveId, saved), 'ok');
  assert.deepEqual(await pending, saved);
  assert.equal(saves.accept(saveId, saved), 'missing');
});

test('failed or cancelled manuscript saves cannot become successful tool results', async () => {
  const saves = manuscriptSaves();
  const events = [];
  const run = saves.runner(event => events.push(event));
  const failed = run('message', draft, new AbortController().signal);
  assert.equal(saves.accept(events[0].saveId, { saved: false, error: 'IndexedDB full' }), 'ok');
  assert.deepEqual(await failed, { saved: false, error: 'IndexedDB full' });
  const controller = new AbortController();
  const cancelled = run('message', draft, controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(saves.accept(events[1].saveId, { saved: true, title: draft.title }), 'missing');
});
