import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STUDIO_SESSION_EXPIRED } from '../src/director/studioAuth.ts';

test('late wallet reads cannot overwrite receipts, a newer account photo or another workspace', async t => {
  const location = new URL('https://studio.example.test/studio');
  globalThis.window = Object.assign(new EventTarget(), {
    location, __ENV__: { STUDIO_DEMO_ENABLED: false, STUDIO_TULAI: true },
  });
  globalThis.location = location;
  t.after(() => { delete globalThis.window; delete globalThis.location; });
  const { bindWorkspace } = await import('../src/studio/demoConfig.ts');
  const { currentWallet, latestOrders, recordReceipt, refreshOrders, refreshWallet } =
    await import('../src/studio/tulaiOrderStore.ts');
  const start = { uid: '100001', view: 'view1', workspace: 'a'.repeat(64), tasks: true, nickname: '小影',
    avatar: 'cat', available: 5000, sharedUnits: 0, exclusiveUnits: 5000 };
  bindWorkspace(start);
  const requests = [];
  t.mock.method(globalThis, 'fetch', (_url, { headers }) => new Promise(resolve => {
    requests.push({ headers, reply: data => resolve(Response.json(data)) });
  }));

  const older = refreshWallet();
  const popover = refreshOrders(new AbortController().signal);
  const delivered = { order: 'latest', status: 'delivered', charged: 15 };
  recordReceipt(delivered);
  const newer = refreshWallet();
  const avatar = { avatar: 'custom', picture: 'data:image/webp;base64,V0VCUA==', pictureKey: 'id' };
  requests[2].reply({ ...start, ...avatar, nickname: '入戏昵称', available: 4985, exclusiveUnits: 4985 });
  await newer;
  requests[0].reply(start);
  requests[1].reply({ ...start, items: [] });
  await Promise.all([older, popover]);
  assert.deepEqual(latestOrders(), [delivered]);
  assert.equal(currentWallet().available, 4985);
  assert.equal(currentWallet().nickname, '入戏昵称');
  assert.equal(currentWallet().picture, avatar.picture);

  const next = refreshWallet();
  assert.equal(requests[3].headers.get('x-lucid-picture'), avatar.pictureKey);
  requests[3].reply({ ...currentWallet(), picture: undefined, available: 6985, sharedUnits: 2000 });
  await next;
  assert.equal(currentWallet().available, 6985);
  assert.equal(currentWallet().picture, avatar.picture);
  const list = refreshOrders(new AbortController().signal);
  requests[4].reply({ available: 6985, sharedUnits: 2000, exclusiveUnits: 4985, items: [delivered] });
  await list;
  assert.equal(currentWallet().picture, avatar.picture);

  let switched = false;
  window.addEventListener(STUDIO_SESSION_EXPIRED, () => { switched = true; });
  const changed = refreshWallet();
  requests[5].reply({ ...start, uid: '100002', view: 'view2' });
  await assert.rejects(changed, /登录/);
  assert.ok(switched);
  assert.equal(currentWallet().uid, start.uid);
});
