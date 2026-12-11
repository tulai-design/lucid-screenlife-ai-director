import { uuidSchema } from '../src/director/productionContract.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { recoverGeneratedImage } from './directorToolServices.ts';

const taskId = 'task_download_fixture';
const settings = { image: { baseUrl: 'https://api.apimart.ai/v1', apiKey: 'fixture-key' } };
const bytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3);

test('APIMart recovery uses the original task and accepts both verified delivery hosts', async t => {
  let host = 'getapib.org';
  const fetch = t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    assert.equal(init.method ?? 'GET', 'GET');
    assert.equal(init.redirect, 'error');
    if (url.hostname === 'api.apimart.ai') {
      assert.equal(url.pathname, '/v1/tasks/' + taskId);
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fixture-key');
      return Response.json({ data: { status: 'completed', result: { images: [{ url: [`https://${host}/f/image/demo.png`] }] } } });
    }
    assert.equal(url.hostname, host);
    assert.equal(new Headers(init.headers).has('authorization'), false);
    return new Response(bytes);
  });
  const image = await recoverGeneratedImage(settings, taskId, new AbortController().signal);
  host = 'upload.apimart.ai';
  const second = await recoverGeneratedImage(settings, taskId, new AbortController().signal);
  assert.equal(image.id, second.id);
  assert.equal(uuidSchema.safeParse(image.id).success, true);
  assert.equal(image.type, 'image/png');
  assert.equal(image.base64, Buffer.from(bytes).toString('base64'));
  assert.equal(fetch.mock.callCount(), 4);
});

test('APIMart image recovery rejects unknown origins and non-images', async t => {
  let url = 'https://getapib.org.example.test/image.png';
  const fetch = t.mock.method(globalThis, 'fetch', async input => String(input).startsWith(settings.image.baseUrl)
    ? Response.json({ data: { status: 'completed', result: { images: [{ url }] } } })
    : new Response('<html>not an image</html>'));
  const signal = new AbortController().signal;
  await assert.rejects(recoverGeneratedImage(settings, taskId, signal), /下载域名未获支持/);
  assert.equal(fetch.mock.callCount(), 1);
  url = 'https://getapib.org/image.png';
  await assert.rejects(recoverGeneratedImage(settings, taskId, signal), /不是受支持的/);
  assert.equal(fetch.mock.callCount(), 3);
});
