import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createTulaiStudio } from './tulaiStudio.ts';
import { tulaiConfig } from './tulaiClient.ts';

test('standalone needs no account package and partial hosted configuration fails closed', async () => {
  assert.equal(await tulaiConfig({}), undefined);
  assert.equal(await tulaiConfig({ DIRECTOR_STUDIO_PASSWORD: 'local' }), undefined);
  const app = new URL('http://localhost:5010');
  const env = { DIRECTOR_STUDIO_MODE: 'tulai', DIRECTOR_TULAI_CLIENT_ID: 'dev_lucid', DIRECTOR_TULAI_ORIGIN: 'http://127.0.0.1:5020', DIRECTOR_TULAI_SDK: '/sdk.mjs' };
  for (const change of [{DIRECTOR_STUDIO_PASSWORD:'local'},{DIRECTOR_TULAI_CLIENT_ID:'prod_lucid'},{DIRECTOR_TULAI_SDK:'relative.mjs'},
    {DIRECTOR_STUDIO_MODE:undefined},{DIRECTOR_TULAI_ORIGIN:'https://accounts.example'},{DIRECTOR_TULAI_ORIGIN:undefined}]) {
    await assert.rejects(tulaiConfig({...env,...change}, app), /图来/);
  }
});

async function site(t) {
  const options = { clientId: 'dev_lucid', productId: 'lucid', origin: 'http://127.0.0.1:5020', redirectUri: 'http://localhost:5010/api/studio-auth/callback', development: true };
  const state = { user: 'one', count: 0, closed: 0, entries: 0, rejected: 0 };
  const auth = createTulaiStudio({
    options, async connect({tasks,renewable}) {
      assert.equal(renewable,true);
      return { async begin() {
        const id = randomUUID();
        return { state: id, url: new URL('/login?state=' + id, options.origin), expiresAt: Date.now() + 60_000,
          async complete(url) {
            assert.equal(url.searchParams.get('state'), id);
            const owner = state.user;
            state.count++;
            return { expiresAt: Date.now() + 60_000, async close(){ state.closed++; },
              async enterWorkspace(){ state.entries++; return true; },
              async info() {
                if (state.rejected) throw Object.assign(Error('sensitive detail'), {status:state.rejected});
                return { uid: owner, nickname: 'writer', avatar: state.avatar ?? 'fox', picture: state.picture, product_id: 'lucid', application_id: options.clientId, tasks,
                  benefits: { totalUnits: 300, exclusiveUnits: 275, sharedUnits: 25 }, product_user_id: 'subject-' + owner };
              },
            };
          },
        };
      }};
    },
  });
  const server = createServer((req,res) => {
    const url = new URL(req.url, options.redirectUri);
    auth.handle(req,res,url.pathname,url.search).catch(() => res.writeHead(500).end());
  });
  server.listen(0,'127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { auth.close(); server.close(); await once(server, 'close'); });
  const jar = new Map();
  const api = async (path, data, view, anonymous = false, headers = {}) => {
    const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, { redirect:'manual',
      method:data ? 'POST' : 'GET', headers:{'content-type':'application/json', ...headers, ...view && {'x-lucid-view':view},
        cookie:anonymous ? '' : [...jar.values()].join('; ')}, body:JSON.stringify(data) });
    if (!anonymous) for (const value of result.headers.getSetCookie()) {
      assert.match(value, /HttpOnly; SameSite=Lax/);
      jar.set(value.split('=')[0],value.split(';')[0]);
    }
    assert.equal(result.headers.get('cache-control'),'no-store');
    return { status: result.status, location:result.headers.get('location'), data:result.status === 303 ? null : await result.json() };
  };
  const start = async (view, next='/studio/settings') => {
    const result = await api('studio-auth/begin',{next,tasks:!!view},view);
    assert.equal(result.status,200);
    return 'studio-auth/callback' + new URL(result.data.url).search;
  };
  const current = async () => (await api('auth/get-session')).data;
  return {state,api,start,current};
}

test('one-time login, scoped workspace, consent cancellation and account changes', async t => {
  const {api,start,state,current} = await site(t);
  const url = await start(undefined,'//not-a-return.example');
  assert.match((await api(url,undefined,undefined,true)).location,/reason=expired/);
  assert.match((await api(url+'&state=other')).location,/reason=expired/);
  assert.equal(state.count,0);
  assert.equal((await api(url)).location,'/studio');
  assert.match((await api(url)).location,/reason=expired/);
  assert.equal(state.count,1);
  const first = await current();
  assert.equal(first.tasks,false);
  assert.equal(first.available,300);
  assert.equal(first.exclusiveUnits,275);
  assert.equal(first.sharedUnits,25);
  assert.doesNotMatch(JSON.stringify(first),/subject-|token|verifier/);
  assert.equal((await api('studio-auth/begin',{tasks:true})).status,401);
  assert.equal((await api('studio-auth/enter',{},first.view)).status,200);
  assert.equal(state.entries,1);
  await api(await start(first.view)+'&error=access_denied');
  assert.match((await current()).notice,/取消/);
  assert.deepEqual(await current(),first);
  state.user = 'two';
  await api(await start(first.view));
  assert.match((await current()).notice,/当前图来账号/);
  assert.deepEqual(await current(),first);
  state.user = 'one';
  assert.equal((await api(await start(first.view))).location,'/studio/settings');
  const second = await current();
  assert.equal(second.tasks,true);
  assert.equal(second.workspace,first.workspace);
  assert.notEqual(second.view,first.view);
  assert.equal((await api('studio-auth/enter',{},first.view)).status,401);
  assert.equal((await api('auth/sign-out',{},first.view)).status,401);
  assert.equal((await api('auth/sign-out',{},second.view)).status,200);
  assert.equal((await api('auth/get-session')).status,401);
  state.user = 'two';
  await api(await start());
  assert.notEqual((await current()).workspace,first.workspace);
  assert.equal(state.closed,3);
});

test('product pictures are private to a login and unchanged photos are omitted from balance checks', async t => {
  const { api, start, state, current } = await site(t);
  await api(await start());
  const preset = await current();
  assert.equal(preset.avatar, 'fox');
  assert.equal(preset.picture, undefined);
  state.avatar = 'custom';
  state.picture = 'data:image/webp;base64,UklGRg==';
  const first = await current();
  assert.equal(first.picture, state.picture);
  assert.ok(first.pictureKey);
  const check = () => api('auth/get-session', undefined, first.view, false, { 'x-lucid-picture': first.pictureKey });
  const reused = await check();
  assert.equal(reused.data.picture, undefined);
  assert.equal(reused.data.pictureKey, first.pictureKey);
  state.picture = 'data:image/webp;base64,V0VCUA==';
  const changed = await check();
  assert.notEqual(changed.data.pictureKey, first.pictureKey);
  assert.equal(changed.data.picture, state.picture);
  state.picture = 'https://example.invalid/avatar';
  assert.equal((await current()).picture, undefined);
  state.picture = first.picture;
  await api(await start(first.view));
  const next = await current();
  assert.notEqual(next.pictureKey, first.pictureKey);
  assert.notEqual(next.view, first.view);
  state.avatar = 'none';
  assert.equal((await current()).picture, undefined);
});

test('temporary outage preserves the workspace, revocation closes the application session',async t => {
  const {api,start,state,current}=await site(t);
  await api(await start());
  const owner = await current();
  state.rejected = 429;
  assert.equal((await api('auth/get-session')).status,429);
  state.rejected = 503;
  const unavailable = await api('auth/get-session');
  assert.equal(unavailable.status,503);
  assert.doesNotMatch(unavailable.data.message,/sensitive/);
  state.rejected = 0;
  assert.deepEqual(await current(),owner);
  state.rejected = 403;
  assert.equal((await api('auth/get-session')).status,401);
  state.rejected = 0;
  assert.equal((await api('auth/get-session')).status,401);
  assert.equal(state.closed,1);
});

test('renewal keeps the same project scope and never adds task access to a reader',async t=>{
  const {api,start,current,state}=await site(t);
  await api(await start());
  const renew=async view=>{
    const next=await api('studio-auth/begin',{renew:true,tasks:true,next:'/studio/resources'},view);
    if(next.status!==200)return next;
    return api('studio-auth/callback'+new URL(next.data.url).search);
  };
  const first=await current();
  assert.equal((await renew()).status,401);
  assert.equal((await renew(first.view)).location,'/studio/resources');
  const second=await current();
  assert.notEqual(first.view,second.view);
  assert.equal(second.tasks,false);
  assert.equal(first.workspace,second.workspace);
  await api(await start(second.view));
  const writer=await current();
  assert.equal(writer.tasks,true);
  await renew(writer.view);
  const renewed=await current();
  assert.equal(renewed.tasks,true);
  state.user='other';
  await renew(renewed.view);
  assert.equal((await current()).view,renewed.view);
});
