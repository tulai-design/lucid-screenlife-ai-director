import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';

const temp = await mkdtemp(join(tmpdir(), 'lucid-visual-approval-'));
let proposal, updates = 0;
const provider = createServer(async (request, response) => {
  let raw = '';
  for await (const part of request) raw += part;
  const body = JSON.parse(raw);
  if (!proposal) {
    updates++;
    assert.ok(!body.tools.some(tool => ['generate_media', 'request_visual_approval', 'export_mp4'].includes(tool.function.name)));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '收到选图。' }, finish_reason: 'stop' }] }));
    return;
  }
  assert.ok(body.tools.some(tool => tool.function.name === 'request_visual_approval'));
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null,
    tool_calls: [{ id: 'visual_call', type: 'function', function: { name: 'request_visual_approval', arguments: JSON.stringify(proposal) } }] }, finish_reason: 'tool_calls' }] }));
});
provider.listen(0, '127.0.0.1');
await once(provider, 'listening');
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_AI_MODEL: 'claude-haiku-4-5',
    DIRECTOR_AI_PROTOCOL: 'chat-completions', DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
vite.stdout.on('data', data => { logs += data; });
vite.stderr.on('data', data => { logs += data; });
let browser;
try {
  const deadline = Date.now() + 20_000;
  while (!await fetch(`${origin}/api/director/agent/config`).then(response => response.ok).catch(() => false)) {
    if (Date.now() > deadline || vite.exitCode !== null) throw new Error(logs);
    await delay(100);
  }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const fixture = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const store = await import('/src/studio/artifactStore.ts');
    const projectId = 'local-visual-approval';
    await db.createProject({ stageId: 'win7', id: projectId, title: '关键图片审批', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '{"wait":1000}' });
    const [chat] = await db.listChats(projectId);
    const image = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const assets = await db.addProjectFiles(projectId, ['封面初稿.jpg', '封面修订.jpg', '主图.jpg'].map(name => new File([image], name, { type: 'image/jpeg' })));
    const refs = await store.listArtifacts(projectId);
    return { projectId, chatId: chat.id, refs: assets.map(asset => refs.find(item => item.ref.id === 'asset:' + asset.id).ref) };
  });
  const { projectId, chatId, refs } = fixture;
  proposal = { idempotencyKey: crypto.randomUUID(), target: refs[0], purpose: '悬疑剧封面', composition: '标题留白，人物放在右侧', beats: [] };
  const url = `${origin}/studio?story=${projectId}&chat=${chatId}`;
  await page.goto(url);
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', '请送审封面');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForSelector('.studio-visual-approval');
  await page.waitForFunction(() => {
    const card = document.querySelector('.studio-visual-approval');
    return [...card.querySelectorAll('button')].some(button => button.textContent.includes('仅选定此图') && !button.disabled);
  });
  const firstId = proposal.idempotencyKey;
  await page.reload();
  await page.waitForSelector('.studio-visual-approval');
  if (process.env.VISUAL_APPROVAL_SCREENSHOT) {
    await page.$eval('.studio-visual-approval', element => element.scrollIntoView({ block: 'end' }));
    await page.screenshot({ path: process.env.VISUAL_APPROVAL_SCREENSHOT });
  }
  await page.click('[aria-label="预览送审图片"]');
  await page.waitForSelector('.studio-media-preview-dialog .studio-preview-canvas img');
  await page.click('button[aria-label="放大图片"]');
  await page.waitForSelector('.studio-preview-canvas[data-zoomed="true"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('button[aria-label="预览送审图片"]:focus');
  await page.evaluate(() => [...document.querySelectorAll('.studio-visual-approval button')].find(button => button.textContent.includes('修改')).click());
  await page.type('textarea[aria-label="图片修改意见"]', '保留留白，降低背景亮度');
  await page.type('.studio-composer textarea', '请采用此图并更新粗剪');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(() => document.body.innerText.includes('等待确认关键图片'));
  assert.ok(await page.evaluate(() => document.querySelector('.studio-visual-approval').textContent.includes('选定后继续待发消息')));
  assert.equal(updates, 0);
  await page.click('button[aria-label="移除待发消息"]');
  await page.waitForFunction(() => !document.querySelector('button[aria-label="移除待发消息"]'));
  await page.evaluate(() => [...document.querySelectorAll('.studio-visual-approval button')].find(button => button.textContent.includes('退回美术')).click());
  await page.waitForFunction(() => document.querySelector('.studio-visual-approval').textContent.includes('已退回美术'));
  const rejected = await page.evaluate(async ({ projectId, chatId, firstId, refs }) => {
    const db = await import('/src/studio/projectStore.ts');
    const visual = await import('/src/studio/visualApprovalStore.ts');
    const queue = await import('/src/studio/messageQueue.ts');
    const chat = await db.getChat(projectId, chatId);
    const [episode] = await db.listEpisodes(projectId);
    const scope = { projectId, chatId, episodeId: episode.id, runId: crypto.randomUUID(), taskId: crypto.randomUUID(), actor: 'writer' };
    let denied = false;
    try { await visual.requestVisualApproval(scope, { idempotencyKey: crypto.randomUUID(), target: refs[1], purpose: '越权', composition: '检查', beats: [] }); } catch { denied = true; }
    let staleDenied = false;
    try { await visual.requestVisualApproval({ ...scope, actor: 'director' }, { idempotencyKey: crypto.randomUUID(), target: { ...refs[1], revision: refs[1].revision + 1 }, purpose: '过期引用', composition: '检查', beats: [] }); } catch { staleDenied = true; }
    return { denied, staleDenied, blocked: queue.hasQueueApproval(chat, episode), status: chat.visualApprovals[0].status };
  }, { projectId, chatId, firstId, refs });
  assert.deepEqual(rejected, { denied: true, staleDenied: true, blocked: false, status: 'rejected' });
  proposal = { ...proposal, idempotencyKey: crypto.randomUUID(), target: refs[1], replaces: firstId };
  await page.evaluate(() => [...document.querySelectorAll('.studio-visual-approval button')].find(button => button.textContent.includes('让美术重做')).click());
  await page.waitForFunction(() => document.querySelectorAll('.studio-visual-approval').length === 2);
  const nextCard = `[data-approval-id="${proposal.idempotencyKey}"]`;
  await page.waitForFunction(selector => [...document.querySelector(selector).querySelectorAll('button')].some(button => button.textContent.includes('仅选定此图') && !button.disabled), {}, nextCard);
  await page.evaluate(selector => [...document.querySelector(selector).querySelectorAll('button')].find(button => button.textContent.includes('仅选定此图')).click(), nextCard);
  await page.waitForFunction(selector => document.querySelector(selector).textContent.includes('图片已确认'), {}, nextCard);
  await page.reload();
  await page.waitForSelector(nextCard);
  const final = await page.evaluate(async ({ projectId, chatId, firstId }) => {
    const db = await import('/src/studio/projectStore.ts');
    const visual = await import('/src/studio/visualApprovalStore.ts');
    const { visualBlocked } = await import('/src/director/visualApproval.ts');
    const chat = await db.getChat(projectId, chatId);
    let denied = false;
    try { await visual.decideVisualApproval({ ...chat.visualApprovals[0], status: 'pending' }, 'select'); } catch { denied = true; }
    return { denied, statuses: chat.visualApprovals.map(item => item.status),
      oldBlocked: visualBlocked(chat.visualApprovals, chat.visualApprovals[0].target),
      newBlocked: visualBlocked(chat.visualApprovals, chat.visualApprovals[1].target) };
  }, { projectId, chatId, firstId });
  assert.deepEqual(final, { denied: true, statuses: ['superseded', 'approved'], oldBlocked: true, newBlocked: false });
  proposal = undefined;
  const card = await page.evaluate(async ({ projectId, chatId, refs }) => {
    const db = await import('/src/studio/projectStore.ts');
    const { requestVisualApproval } = await import('/src/studio/visualApprovalStore.ts');
    const chat = await db.getChat(projectId, chatId);
    if (chat.messageQueue?.items.length || chat.visualApprovals[1].continuationId) throw Error('Selection started a job');
    const { taskId, runId, episodeId } = chat.visualApprovals[1];
    return requestVisualApproval({ projectId, chatId, episodeId, taskId, runId, actor: 'director' }, {
      idempotencyKey: crypto.randomUUID(), target: refs[2], purpose: '主图', composition: '双人全景', beats: [],
    });
  }, fixture);
  await page.reload();
  await page.waitForSelector(`[data-approval-id="${card.id}"]`);
  const instruction = '采用新图继续，保留原文，别再生图。';
  await page.type('.studio-composer textarea', instruction);
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(() => document.body.innerText.includes('等待确认关键图片'));
  const pending = await page.evaluate(async card => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    return (await getChat(card.projectId, card.chatId)).messageQueue.items[0];
  }, card);
  assert.equal(pending.text, instruction);
  assert.equal(updates, 0);
  // Leave the studio so neither tab can consume the queue before reload.
  const other = await browser.newPage();
  await Promise.all([page, other].map(tab => tab.goto(origin + '/robots.txt')));
  // Simulate a later failed cut that tried to persist this image before approval.
  const failedId = await page.evaluate(async card => {
    const { write, result } = await import('/src/studio/workspaceDatabase.ts');
    return write(['productionRuns', 'chats'], async tx => {
      const runs = tx.objectStore('productionRuns');
      const source = await result(runs.get(card.runId));
      const id = crypto.randomUUID();
      const snapshot = { ...source.snapshot, artifactScope: { ...source.snapshot.artifactScope, runId: id }, visualDecision: undefined };
      await result(runs.add({ ...source, id, snapshot, status: 'failed', token: null, updatedAt: Date.now() }));
      const chats = tx.objectStore('chats');
      const chat = await result(chats.get(card.chatId));
      chat.messageQueue.paused = 'interrupted';
      chat.messages.push({ id: crypto.randomUUID(), roundId: id, role: 'assistant', member: 'script_engineer', text: '等候审批',
        tools: [{ id: 'trial', name: 'test_scene', state: 'error', stageCheck: { status: 'unavailable', checkedSteps: 0,
          issues: [{ code: 'stage', line: 0, target: `visualApprovals.${card.id}`, message: '请先确认关键视觉素材' }] } }] });
      await result(chats.put(chat));
      return id;
    });
  }, card);
  const ids = await Promise.all([page, other].map(tab => tab.evaluate(async card => {
    const { decideVisualApproval } = await import('/src/studio/visualApprovalStore.ts');
    const { getChat } = await import('/src/studio/projectStore.ts');
    const chat = await getChat(card.projectId, card.chatId);
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    const model = (await listRecoveryRuns(chat.projectId, chat.id))[0].snapshot.profileId;
    return (await decideVisualApproval(card, 'cut', '', model)).continuationId;
  }, card)));
  assert.deepEqual(ids, [pending.id, pending.id]);
  const entries = await page.evaluate(async card => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    return (await getChat(card.projectId, card.chatId)).messageQueue.items;
  }, card);
  assert.deepEqual(entries.map(item => item.visualDecision), [{ approvalId: card.id, action: 'cut', target: card.target }]);
  assert.equal(entries[0].text, instruction);
  assert.equal(entries[0].version, pending.version + 1);
  await other.close();
  await page.goto(url);
  await page.waitForFunction(() => document.body.innerText.includes('更新粗剪 · 已发送'));
  await page.waitForFunction(() => document.body.innerText.includes('收到选图')).catch(async err => { console.log(await page.evaluate(() => document.body.innerText.slice(-800))); throw err; });
  // One run may ask the model again for the missing script tool call.
  assert.ok(updates > 0);
  assert.equal(await page.evaluate(async ({ card, failedId }) => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    return (await listRecoveryRuns(card.projectId, card.chatId)).find(run => run.id === failedId)?.status;
  }, { card, failedId }), 'superseded');
  assert.deepEqual(await page.evaluate(async card => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    const runs = await listRecoveryRuns(card.projectId, card.chatId);
    return runs.filter(run => run.snapshot.visualDecision?.action === 'cut').map(run => [run.id, run.attempt]);
  }, card), [[ids[0], 1]]);
  assert.deepEqual(errors, []);
  console.log('Verified model-triggered visual approval, image preview, persisted rejection, replacement, stale decision and permission checks');

} finally {
  await browser?.close();
  vite.kill();
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
