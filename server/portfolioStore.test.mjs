import { readProduction } from '../src/stages/galgame/production.ts';
import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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

test('publish snapshots the script and referenced assets, replaces a legacy MP4, and removes retired files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'screenlife-publication-'));
  const workId = 'series-a';
  const oldVideo = 'c3117233-403a-44ad-9410-b573f812c40a.mp4';
  const legacy = { stageBinding: stageBinding('win7'), id: 'first', number: 1, title: '旧第一集', description: '', coverUrl: '/wallpapers/win7-default.webp',
    videoUrl: `/api/works/media/${oldVideo}`, updatedAt: 1 };
  await mkdir(join(root, 'media'));
  await mkdir(join(root, 'works'));
  await writeFile(join(root, 'media', oldVideo), 'local video fixture');
  await writeFile(join(root, 'works', workId + '.json'), JSON.stringify({
    id: workId, title: '剧集测试', description: '', coverUrl: legacy.coverUrl, updatedAt: 1, episodes: [legacy],
  }));

  let store = createPortfolioStore(root);
  const server = createServer((request, response) => {
    const operation = request.url === '/publish' ? store.submit(request, response) : store.read(request, response, request.url.slice('/api/works'.length));
    void operation.catch(error => {
      if (response.headersSent) response.destroy();
      else json(response, error instanceof BodyError ? error.status : 500, { message: error.message });
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2xoAAAAASUVORK5CYII=';
  const bytes = Buffer.from(png, 'base64');
  const assetId = '7ab3fad3-f39d-4246-881b-04f1cd257c2d';
  const unusedId = 'f974702c-3630-4ff6-9c16-e798236ee922';
  const script = '[{"op":"qq.profile","avatar\\u0055rl":"asset:' + assetId + '"},{"op":"audio.play","src":"./assets/test.mp3"}]';
  const request = (id, number, body) => ({
    stageBinding: stageBinding('win7'), projectId: workId, episodeId: id, episodeNumber: number, projectTitle: '剧集测试', projectDescription: '',
    episodeTitle: id, episodeDescription: '', framing: { preset: '4:3', stageScale: 'large' },
    baseUrl: '/stories/demo-2010-summer/', script: '{"op":"wait","ms":1}', ...body,
  });
  async function submit(input, files = []) {
    if (!files.length) return fetch(origin + '/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    const form = new FormData();
    form.set('request', JSON.stringify(input));
    for (const id of files) form.set(`asset:${id}`, new Blob([bytes], { type: 'image/png' }), 'asset.png');
    return fetch(origin + '/publish', { method: 'POST', body: form });
  }
  const legacyRange = await fetch(origin + legacy.videoUrl, { headers: { Range: 'bytes=0-4' } });
  assert.equal(legacyRange.status, 206);
  assert.equal(await legacyRange.text(), 'local');
  assert.equal((await submit(request('first', 1, { script }))).status, 400, 'a missing asset cannot replace the legacy publication');
  assert.equal((await fetch(origin + legacy.videoUrl)).status, 200);
  for (const path of ['https://third-party.example/image.png', '//third-party.example/image.png', '/api/director/config', './assets/../private.png']) {
    const response = await submit(request('first', 1, { script: JSON.stringify({ op: 'os.wallpaper', url: path }) }));
    assert.equal(response.status, 400, path);
    assert.match((await response.json()).message, /^第 1 行/);
  }
  for (const bad of [undefined, { ...stageBinding('win7'), stageId: 'unregistered' }, { ...stageBinding('win7'), engineVersion: 'old' }]) {
    assert.equal((await submit(request('second', 2, { stageBinding: bad }))).status, 409);
  }
  assert.equal((await submit(request('another', 1))).status, 409);
  assert.equal((await submit(request('second', 2))).status, 201);
  const replaced = await submit(request('first', 1, { script, cover: { type: 'image/png', base64: png }, titleImage: { type: 'image/png', base64: png } }), [assetId, unusedId]);
  assert.equal(replaced.status, 201);
  const work = await replaced.json();
  assert.deepEqual(work.episodes.map(episode => episode.id), ['first', 'second']);
  const first = work.episodes[0];
  assert.equal(first.videoUrl, undefined);
  assert.equal(first.replayAssets, undefined);
  assert.equal(first.replayUrl, `/replay/${first.replayId}`);
  assert.equal((await fetch(origin + legacy.videoUrl)).status, 404);
  assert.equal((await readdir(join(root, 'media'))).length, 5, 'two replay files, cover, image title and one referenced asset');

  store = createPortfolioStore(root);
  const persisted = await (await fetch(`${origin}/api/works/${workId}`)).json();
  assert.deepEqual(persisted, work);
  const replayUrl = `/api/works/media/${first.replayId}.json`;
  const replay = await (await fetch(origin + replayUrl)).json();
  assert.deepEqual(replay.stageBinding, stageBinding('win7'));
  assert.deepEqual(replay.framing, { preset: '4:3', stageScale: 'large' });
  const [profile, audio] = replay.script.split('\n').map(line => JSON.parse(line));
  assert.equal(audio.src, '/stories/demo-2010-summer/assets/test.mp3');
  assert.match(profile.avatarUrl, /^\/api\/works\/media\/.+\.png$/);
  const image = await fetch(origin + profile.avatarUrl);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);

  const titleImageUrl = first.titleImageUrl;
  assert.equal((await fetch(origin + titleImageUrl, { method: 'HEAD' })).headers.get('content-type'), 'image/png');
  const update = await (await submit(request('first', 1, { titleImage: null }))).json();
  assert.equal(update.episodes[0].coverUrl, first.coverUrl);
  assert.equal(update.episodes[0].titleImageUrl, undefined);
  assert.equal((await fetch(origin + titleImageUrl)).status, 404);
  assert.notEqual(update.episodes[0].replayId, first.replayId);
  assert.equal((await fetch(origin + replayUrl)).status, 404);
  assert.equal((await fetch(origin + profile.avatarUrl)).status, 404);
  async function unpublish(id) {
    return fetch(origin + '/publish', { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: workId, episodeId: id }) });
  }
  assert.deepEqual((await (await unpublish('first')).json()).episodes.map(episode => episode.id), ['second']);
  assert.equal(await (await unpublish('second')).json(), null);
  assert.deepEqual(await readdir(join(root, 'media')), []);
  assert.deepEqual(await (await fetch(origin + '/api/works')).json(), []);

  await t.test('Galgame publishes only performed media and the anonymous player reads it', async () => {
    const input = request('pilot', 1, {
      stageBinding: stageBinding('galgame'), baseUrl: null, framing: { preset: '16:9', stageScale: 'large' },
      script: '# 私人笔记\n' + [
        { op: 'work', title: '放学后', actors: { xia: { name: '夏澄', default: 'spare', expressions: { spare: 'extra', smile: 'pic' } } },
          assets: { pic: { type: 'image', src: `asset:${assetId}` }, extra: { type: 'image', src: `asset:${unusedId}` } } },
        { op: 'bg.show', id: 'bg', asset: 'station.night' },
        { op: 'actor.show', id: 'entry', actor: 'xia', expression: 'smile', slot: 'right' },
        { op: 'say', id: 'line', actor: 'xia', text: '好久不见。' },
        { op: 'end', id: 'done', text: '完' },
      ].map(item => JSON.stringify(item)).join('\n'),
    });
    assert.equal((await submit({ ...input, framing: { preset: '4:3', stageScale: 'large' } }, [assetId])).status, 400);
    assert.equal((await submit(input)).status, 400);
    assert.equal((await submit({ ...input, script: input.script.replace('"say"', '"choice"') }, [assetId])).status, 400);
    const response = await submit(input, [assetId]);
    const result = await response.json();
    assert.equal(response.status, 201, result.message);
    const reel = await (await fetch(`${origin}/api/works/media/${result.episodes[0].replayId}.json`)).json();
    assert.deepEqual(reel.stageBinding, input.stageBinding);
    assert.deepEqual(reel.framing, input.framing);
    assert.doesNotMatch(reel.script, /私人笔记|extra|spare|asset:/);
    const { info, errors } = readProduction(reel.script, 'replay');
    assert.deepEqual(errors, []);
    assert.equal(info.actors.xia.default, 'smile');
    assert.deepEqual(Buffer.from(await (await fetch(origin + info.assets.pic.src)).arrayBuffer()), bytes);
    assert.ok(readProduction(reel.script, 'local').errors.length);
    assert.ok(readProduction(reel.script.replace('.png', '.mp3'), 'replay').errors.length);
    const second = await (await submit({ ...input, episodeId: 'next', episodeNumber: 2 }, [assetId])).json();
    const withdraw = body => fetch(origin + '/publish', { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: workId, ...body }) });
    assert.equal((await withdraw({})).status, 400);
    assert.equal((await withdraw({ scope: 'work', updatedAt: result.updatedAt })).status, 409);
    assert.deepEqual(await (await fetch(origin + '/api/works')).json(), [second]);
    const remaining = await (await unpublish('pilot')).json();
    assert.deepEqual(remaining.episodes.map(item => item.id), ['next']);
    assert.equal((await fetch(origin + info.assets.pic.src)).status, 404);
    const restored = await (await submit(input, [assetId])).json();
    assert.equal(restored.episodes.length, 2);
    assert.equal((await withdraw({ scope: 'work', updatedAt: restored.updatedAt })).status, 200);
    assert.equal((await fetch(origin + '/api/works/' + workId)).status, 404);
    assert.deepEqual(await (await fetch(origin + '/api/works')).json(), []);
    assert.deepEqual(await readdir(join(root, 'media')), []);
  });

  await t.test('mass withdrawal uses the confirmed catalog and keeps the simulator setting independent', async () => {
    const change = (method, body) => fetch(origin + '/publish', { method,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const catalog = () => fetch(origin + '/api/works');
    const removeAll = revision => change('DELETE', { scope: 'all', revision });
    assert.equal((await catalog()).headers.get('X-Lucid-Examples'), 'visible');
    assert.equal((await change('PATCH', { showExamples: false })).status, 200);
    store = createPortfolioStore(root);
    assert.equal((await catalog()).headers.get('X-Lucid-Examples'), 'hidden');

    const first = await (await submit(request('one', 1))).json();
    const stale = (await catalog()).headers.get('X-Lucid-Revision');
    await submit(request('two', 2));
    assert.equal((await change('DELETE', { projectId: workId, episodeId: 'one', updatedAt: first.updatedAt })).status, 409);
    assert.equal((await removeAll(stale)).status, 409);
    await submit(request('other', 1, { projectId: 'series-b' }));
    assert.equal((await removeAll()).status, 400);
    const current = await catalog();
    assert.deepEqual((await current.json()).map(w => w.episodes.length).sort(), [1, 2]);
    assert.equal((await removeAll(current.headers.get('X-Lucid-Revision'))).status, 200);
    assert.deepEqual(await (await catalog()).json(), []);
    assert.deepEqual(await readdir(join(root, 'media')), []);
    assert.equal((await catalog()).headers.get('X-Lucid-Examples'), 'hidden');
    assert.equal((await change('PATCH', { showExamples: true })).status, 200);
    assert.equal((await catalog()).headers.get('X-Lucid-Examples'), 'visible');
  });
});
