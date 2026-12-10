import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createPortfolioStore, mediaRange } from './portfolioStore.ts';
import { BodyError, json } from './localHttp.ts';

test('public video ranges support open-ended and suffix requests and reject invalid ranges', () => {
  assert.deepEqual(mediaRange('bytes=2-5', 8), { start: 2, end: 5 });
  assert.deepEqual(mediaRange('bytes=4-', 8), { start: 4, end: 7 });
  assert.deepEqual(mediaRange('bytes=-3', 8), { start: 5, end: 7 });
  assert.deepEqual(mediaRange('bytes=0-1000', 8), { start: 0, end: 7 });
  for (const range of ['bytes=-', 'bytes=-0', 'bytes=8-', 'bytes=5-2', 'bytes=1-2,4-6', 'items=1-2']) {
    assert.equal(mediaRange(range, 8), undefined);
  }
});

test('published episodes stay ordered and playable after removing their temporary sources and reopening the store', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'screenlife-publication-'));
  const sourcePath = join(directory, 'export.mp4');
  await writeFile(sourcePath, 'local video fixture');
  const exportId = 'c3117233-403a-44ad-9410-b573f812c40a';
  const workId = 'series-a';
  const root = join(directory, 'public');
  let store = createPortfolioStore(root);
  let episodeId = 'second';
  const server = createServer((request, response) => {
    const operation = request.url === '/publish'
      ? store.submit(request, response, async (id, use) => {
        assert.equal(id, exportId);
        return use({ path: sourcePath, ffmpeg: 'unused', episode: { projectId: workId, episodeId, revision: 1 } });
      }) : store.read(request, response, request.url.slice('/api/works'.length));
    void operation.catch(error => {
      if (response.headersSent) response.destroy();
      else json(response, error instanceof BodyError ? error.status : 500, { message: error.message });
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const cover = { type: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2xoAAAAASUVORK5CYII=' };
  async function submit(id, number) {
    return fetch(`${origin}/publish`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      exportId, projectId: workId, episodeId: id, episodeNumber: number, revision: 1, projectTitle: '剧集测试', projectDescription: '', episodeTitle: id,
      episodeDescription: '', cover,
    }) });
  }
  assert.equal((await submit('first', 1)).status, 409);
  assert.equal((await submit('second', 2)).status, 201);
  episodeId = 'first';
  const first = await submit('first', 1);
  assert.equal(first.status, 201);
  const before = await first.json();
  assert.deepEqual(before.episodes.map(item => item.id), ['first', 'second']);

  const updated = await (await submit('first', 1)).json();
  assert.notEqual(updated.episodes[0].videoUrl, before.episodes[0].videoUrl);
  assert.equal(updated.episodes[1].videoUrl, before.episodes[1].videoUrl);
  assert.equal((await fetch(origin + before.episodes[0].videoUrl)).status, 404);
  await rm(sourcePath);
  store = createPortfolioStore(root);
  const persisted = await (await fetch(`${origin}/api/works/${workId}`)).json();
  const media = await fetch(origin + persisted.episodes[0].videoUrl, { headers: { Range: 'bytes=0-4' } });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get('content-range'), 'bytes 0-4/19');
  assert.equal(await media.text(), 'local');
  assert.equal((await fetch(origin + persisted.coverUrl, { method: 'HEAD' })).headers.get('content-type'), 'image/png');
  const file = persisted.episodes[0].videoUrl.split('/').at(-1);
  assert.equal(await readFile(join(root, 'media', file), 'utf8'), 'local video fixture');
  async function unpublish(id) {
    return fetch(`${origin}/publish`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: workId, episodeId: id }) });
  }
  const remaining = await (await unpublish('first')).json();
  assert.deepEqual(remaining.episodes.map(item => item.id), ['second']);
  assert.equal((await fetch(origin + persisted.episodes[0].videoUrl)).status, 404);
  assert.equal(await (await unpublish('second')).json(), null);
  assert.deepEqual(await (await fetch(`${origin}/api/works`)).json(), []);
});
