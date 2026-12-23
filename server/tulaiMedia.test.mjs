import { readProposal } from '../src/director/mediaProposal.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { mediaCommand, mediaOperation } from './tulaiMedia.ts';
import { acceptsMedia, mediaLimit, mediaUnits } from '../src/director/tulaiMedia.ts';
import { generationJobs, readGeneration, rememberGeneration, storeGeneration } from '../src/studio/tulaiGenerationJobs.ts';
import { createProject, deleteLocalProject, listAssets, listChats, listEpisodes } from '../src/studio/projectStore.ts';
import { listArtifacts, readArtifact } from '../src/studio/artifactStore.ts';

globalThis.window = new EventTarget();
const signal = new AbortController().signal;
const rate = { mode: 'meter', unit: '百字', units: 80, minimum: 1, cap: 2400 };
const file = (mime, bytes = 4) => ({ mime, bytes });
const song = file('audio/mpeg'), other = file('audio/wav');
const blob = (type, bytes = 'abcdef') => new Blob([bytes], { type });

function fixture() {
  const calls = [];
  const input = { kind: 'music', serviceId: 'tier-6', requestKey: randomUUID(), prompt: '清晨的钟声' };
  const item = { id: input.serviceId, tier: '双曲', spec: '音频', kind: input.kind, deliveryVersion: 4,
    available: true, rate: { mode: 'fixed', units: 200 }, provider: 'private', key: 'private' };
  const quote = { ...input, productId: 'lucid', uid: '100001', id: randomUUID(), deliveryVersion: 4, tier: item.tier,
    spec: item.spec, units: 200, available: 4000, retentionDays: 7, expiresAt: new Date(Date.now() + 50000).toISOString() };
  const row = { ...quote, status: 'delivered', available: true, savedAt: null,
    held: 0, charged: 200, released: 0, canCancel: false, files: [song, other], input: { confidential: true } };
  const session = {
    identity: { tasks: true, uid: quote.uid, expiresAt: Date.now() + 120000 },
    lifetime: new AbortController(),
    client: {
      async tasks(command) {
        calls.push(command.action);
        if (command.action === 'services') return { productId: 'lucid', items: [
          { ...item, kind: 'speech', id: 'tier-9', rate }, item,
          { ...item, id: 'tier-7', available: false }, { ...item, id: 'tier-8', rate },
          { ...item, kind: 'portrait', editing: true, id: 'tier-10' }, { ...item, kind: 'chat' },
        ] };
        if (command.action === 'confirm') {
          assert.deepEqual(command.input, { kind: input.kind, prompt: input.prompt });
          assert.equal(command.quoteId, quote.id);
        }
        return command.action === 'save' ? { ...row, savedAt: new Date().toISOString() } : row;
      },
      async quoteMedia(cmd) { assert.deepEqual(cmd, input); calls.push('quote'); return quote; },
      async downloadMedia(item, component) {
        calls.push('file-' + component);
        assert.equal(item.id, quote.id);
        return { data: new Uint8Array(4), mime: row.files[component - 1].mime };
      },
    },
  };
  const send = command => mediaOperation(session, command && mediaCommand(command));
  const read = action => ({ action, id: row.id, kind: 'music' });
  return { input, quote, row, session, item, calls, send, read };
}

test('配音按非空白 Unicode 字符，最小预占、舍入及封顶和图来一致', () => {
  assert.equal(mediaUnits(rate, '一 𠮷\n好'), 2);
  assert.equal(mediaUnits(rate, '   '), 0);
  assert.equal(mediaUnits({ ...rate, minimum: undefined, units: 1 }, '短'), 1);
  assert.equal(mediaUnits({ ...rate, cap: 9 }, '长'.repeat(100)), 9);
  assert.equal(mediaUnits({ mode: 'fixed', units: 450 }, '夜航'), 450);
  assert.ok(acceptsMedia('speech', file('audio/mpeg', mediaLimit)));
  assert.ok(!acceptsMedia('speech', file('audio/mpeg', mediaLimit + 1)));
  assert.ok(acceptsMedia('video', file('video/webm')));
  assert.ok(!acceptsMedia('sound', file('video/mp4')));
});

test('浏览器不能传自定价格、上游地址、无效参考图或越界的文件序号', () => {
  const { input, read } = fixture();
  const value = { action: 'quote', ...input };
  assert.deepEqual(mediaCommand({ ...value, prompt: '  清晨的钟声  ' }), value);
  for (const extra of [{ kind: 'chat' }, { requestKey: 'x' }, { prompt: 'a\0b' }, { prompt: ' '.repeat(300) },
    { serviceId: 'next' }, { units: 1 }, { url: 'https://example.test' }, { reference: 'ignored' },
    { kind: 'edit', reference: 'file' }, { kind: 'edit', reference: 'data:image/svg+xml;base64,QUJD' }]) {
    assert.throws(() => mediaCommand({ ...value, ...extra }));
  }
  assert.doesNotThrow(() => mediaCommand({ ...value, kind: 'edit', reference: 'data:image/jpeg;base64,QUJD' }));
  assert.throws(() => mediaCommand({ ...read('file'), component: 2, kind: 'speech' }));
  assert.throws(() => mediaCommand({ ...read('file'), component: 0 }));
});

test('只展示已开放的规格，报价核对身份、费用和版本，一次确认对应一个订单', async () => {
  const { input, quote, send, calls, item, session } = fixture();
  const choices = await send();
  assert.deepEqual(choices.map(t => t.kind), ['speech', 'music', 'edit']);
  assert.doesNotMatch(JSON.stringify(choices), /private/);
  const q = await send({ action: 'quote', ...input });
  assert.equal(q.id, quote.id);
  assert.equal(q.prompt, undefined);
  assert.deepEqual(calls, ['services', 'services', 'quote']);
  item.deliveryVersion = 5;
  await assert.rejects(send({ action: 'quote', ...input }), /变化/);
  item.deliveryVersion = 4;
  for (const [key, value] of [['uid', '100002'], ['units', 1], ['productId', 'other'], ['requestKey', randomUUID()]]) {
    const old = quote[key]; quote[key] = value;
    await assert.rejects(send({ action: 'quote', ...input }), /变化/);
    quote[key] = old;
  }
  const row = await send({ action: 'confirm', ...input, id: q.id });
  assert.equal(row.files.length, 2);
  assert.equal(row.input, undefined);
  assert.equal(calls.filter(c => c === 'confirm').length, 1);
  session.identity.tasks = false;
  await assert.rejects(send(), /授权/);
  session.lifetime.abort();
  await assert.rejects(send(), { name: 'AbortError' });
});

test('两首共用同一份文件清单，下载仍复查授权，换登录和换类型不会沿用原清单', async () => {
  const { send, read, calls, session, row } = fixture();
  await send(read('details'));
  for (const component of [1, 2]) {
    const response = await send({ ...read('file'), component });
    assert.equal(response.mime, row.files[component - 1].mime);
  }
  assert.deepEqual(calls, ['details', 'file-1', 'file-2']);
  await assert.rejects(send({ ...read('file'), kind: 'video', component: 1 }));
  const next = { ...session, client: { ...session.client, tasks: async () => ({ ...row, productId: 'other' }) } };
  await assert.rejects(mediaOperation(next, { ...read('file'), component: 1 }));
  session.client.downloadMedia = async () => { throw Error('Login required'); };
  await assert.rejects(send({ ...read('file'), component: 1 }), /Login required/);
  session.client.downloadMedia = async () => ({ mime: song.mime, data: new Uint8Array(3) });
  await assert.rejects(send({ ...read('file'), component: 1 }));
  assert.equal((await send(read('save'))).saved, true);
  assert.equal(calls.at(-1), 'save');
});

test('待处理可取消，已交付不可取消，其他类型的任务没有副作用', async () => {
  const { send, read, calls, row } = fixture();
  await send(read('cancel'));
  row.status = 'queued'; row.canCancel = true; row.available = false;
  await send(read('cancel'));
  assert.deepEqual(calls, ['details', 'details', 'cancel']);
  await assert.rejects(send(read('save')));
  row.kind = 'speech';
  await assert.rejects(send(read('cancel')));
  assert.equal(calls.filter(c => c === 'cancel').length, 1);
});

async function project() {
  const projectId = 'local-' + randomUUID();
  await createProject({ id: projectId, stageId: 'galgame', title: '码头', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
  const [episode] = await listEpisodes(projectId);
  const [chat] = await listChats(projectId);
  return { projectId, episodeId: episode.id, chatId: chat.id };
}

test('两首候选原子入库，第二份写入失败不留残片，重试与并发保存仍只有两份', async t => {
  const { quote, input } = fixture(), scope = await project();
  const job = await rememberGeneration(scope, quote, input.prompt);
  const files = [blob(song.mime), blob(other.mime, 'sound')];
  const put = IDBObjectStore.prototype.put;
  const fail = t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    if (this.name === 'assets' && args[0].id === job.secondId) throw new DOMException('quota', 'QuotaExceededError');
    return put.apply(this, args);
  });
  await assert.rejects(storeGeneration(job, files, signal), { name: 'QuotaExceededError' });
  fail.mock.restore();
  assert.deepEqual(await listAssets(scope.projectId), []);
  assert.deepEqual(await listArtifacts(scope.projectId), []);
  const [a, b] = await Promise.all([storeGeneration(job, files, signal), storeGeneration(job, files, signal)]);
  assert.deepEqual(a.map(asset => asset.id), b.map(asset => asset.id));
  const [saved] = await generationJobs(scope.projectId);
  assert.equal((await readGeneration(saved)).length, 2);
  assert.equal((await listAssets(scope.projectId)).length, 2);
  await assert.rejects(storeGeneration(job, [files[0]], signal), /变化/);
  const records = await Promise.all((await listArtifacts(scope.projectId)).map(a => readArtifact({ ...scope, actor: 'owner' }, a.ref)));
  assert.deepEqual(records.map(a => a.body.origin.resultIndex).sort(), [1, 2]);
  assert.ok(records.every(a => a.body.origin.taskId === quote.id && a.body.origin.provider === '图来'));
});

test('配音绑定原台词与档位版本，停用后仍能保存，删项目后不会写到别处', async () => {
  const { quote } = fixture(), scope = await project();
  const line = { node: 'hi', speaker: '林', actor: 'lin', text: '清晨好。' };
  const q = { ...quote, kind: 'speech' };
  await assert.rejects(rememberGeneration(scope, q, '另一句', line));
  const job = await rememberGeneration(scope, q, line.text, line);
  await assert.rejects(rememberGeneration(scope, { ...q, id: randomUUID() }, line.text, line), /已有一笔订单/);
  const [asset] = await storeGeneration(job, [blob('audio/mpeg')], signal);
  await rememberGeneration(scope, { ...q, id: randomUUID() }, line.text, line);
  assert.equal(asset.voiceTake.node, line.node);
  assert.equal(asset.voiceTake.referenceId, 'tulai_tier-6_v4');
  assert.equal(asset.voiceTake.episodeId, scope.episodeId);
  await deleteLocalProject(scope.projectId);
  await assert.rejects(storeGeneration(job, [blob('audio/mpeg')], signal));
});

test('素材草稿不能指定渠道、原图、音色、价格或触发生成', () => {
  assert.deepEqual(readProposal({kind:'sound',prompt:'  短促敲门声  '}, ['sound']),{kind:'sound',prompt:'短促敲门声'});
  for(const value of [null,{}, {kind:'speech',prompt:'读'}, ...['','   ','a'.repeat(3001),'x\0'].map(prompt=>({kind:'sound',prompt})),
    ...['action','sourceId','reference','serviceId','price','speaker','voice','endpoint','kindId'].map(key=>({kind:'sound',prompt:'abc',[key]:true}))]){
    assert.throws(()=>readProposal(value,['sound']));
  }
});

test('同一草稿两个标签并发确认只占用一个本地任务，入库后原消息可以回放两份文件', async () => {
  const {quote,input}=fixture(), scope=await project(), key=scope.chatId+'/message/video';
  const start=()=>rememberGeneration(scope,{...quote,id:randomUUID()},input.prompt,undefined,key);
  const result=await Promise.allSettled([start(),start()]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.match(result.find(r=>r.status==='rejected').reason.message,/草稿已有订单/);
  const [job]=await generationJobs(scope.projectId);
  const files=await storeGeneration(job,[blob(song.mime),blob(other.mime,'sound')],signal);
  assert.equal(files.length,2);
  for(const file of files)assert.equal(file.source.proposalId,key);
  await deleteLocalProject(scope.projectId);
});
