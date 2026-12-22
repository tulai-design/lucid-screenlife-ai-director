import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestDirector } from '../src/studio/agentClient.ts';

function modelStream(events) {
  return new Response(events.map(event => JSON.stringify(event) + '\n').join(''), {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}

test('split UTF-8, CRLF and empty keepalives preserve each visible NDJSON prefix before completion', async t => {
  let controller;
  const response = new Response(new ReadableStream({ start(value) { controller = value; } }),
    { headers: { 'Content-Type': 'application/x-ndjson' } });
  t.mock.method(globalThis, 'fetch', async () => response);
  const updates = [];
  const visible = Promise.withResolvers();
  const running = requestDirector({}, AbortSignal.timeout(3000), event => {
    updates.push(event);
    if (event.type === 'reasoning-delta') visible.resolve();
  });
  const thought = { type: 'reasoning-delta', id: 'd', delta: '先看地图' };
  for (const byte of Buffer.from('\r\n\n' + JSON.stringify(thought) + '\r\n')) controller.enqueue(Uint8Array.of(byte));
  await Promise.race([visible.promise,running.then(()=>assert.fail('missing summary'))]);
  assert.deepEqual(updates,[thought]);
  const text = { type: 'text-delta', id: 'd', delta: '看见了码头。' };
  controller.enqueue(Buffer.from(JSON.stringify(text)+'\n\r\n{"type":"done"}\n'));
  controller.close();
  await running;
  assert.deepEqual(updates,[thought,text]);
});

test('member output keeps streaming while a browser tool is awaiting its reply', async t => {
  t.mock.method(globalThis, 'fetch', async () => modelStream([
    { type: 'stage-check', id: 'script' },
    { type: 'save-manuscript', id: 'writer' },
    { type: 'text-delta', id: 'director', delta: '正在整理资料' },
    { type: 'done' },
  ]));
  const stage = Promise.withResolvers();
  const manuscript = Promise.withResolvers();
  const text = Promise.withResolvers();
  const timeout = setTimeout(() => text.reject(new Error('A pending browser tool blocked the message stream')), 500);
  const signal = AbortSignal.timeout(1000);
  let ended = false;
  const running = requestDirector({}, signal, event => {
    if (event.type === 'stage-check') return stage.promise;
    if (event.type === 'save-manuscript') return manuscript.promise;
    text.resolve(event.delta);
  }).then(() => { ended = true; }, error => { text.reject(error); throw error; });
  try {
    assert.equal(await text.promise, '正在整理资料');
    assert.equal(ended, false);
    stage.resolve();
    await Promise.resolve();
    assert.equal(ended, false);
  } finally {
    clearTimeout(timeout);
    stage.resolve();
    manuscript.resolve();
    await running;
  }
  assert.equal(ended, true);
});

test('a failed browser callback surfaces its error and cancels the stream', async t => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"type":"stage-check","id":"script"}\n'));
    },
    cancel() { cancelled = true; },
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson' },
  }));
  await assert.rejects(requestDirector({}, AbortSignal.timeout(1000), async () => {
    throw new Error('无法提交试跑结果');
  }), { message: '无法提交试跑结果' });
  assert.equal(cancelled, true);
});

test('stopping a round waits for a browser tool to finish its local write', async t => {
  const controller = new AbortController();
  const writing = Promise.withResolvers();
  const written = Promise.withResolvers();
  const stream = new ReadableStream({
    start(stream) {
      stream.enqueue(new TextEncoder().encode('{"type":"video-export","id":"director"}\n'));
      controller.signal.addEventListener('abort', () => stream.error(controller.signal.reason), { once: true });
    },
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson' },
  }));
  let settled = false;
  const running = assert.rejects(requestDirector({}, controller.signal, () => {
    writing.resolve();
    return written.promise;
  }), { name: 'AbortError' }).finally(() => { settled = true; });
  try {
    await writing.promise;
    controller.abort();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(settled, false);
  } finally {
    written.resolve();
    await running;
  }
});
