import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';

const temp = await mkdtemp(join(tmpdir(), 'lucid-run-details-'));
const apiKey = 'fixture-credential-do-not-copy';
let finishRequest;
let requestStarted;
const started = new Promise(resolve => { requestStarted = resolve; });
const provider = createServer(async (request, response) => {
  let input = '';
  for await (const part of request) input += part;
  assert.match(input, /RUN_DIAGNOSTICS/);
  response.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'claude_fixture_1' });
  const send = event => response.write(`data: ${JSON.stringify(event)}\n\n`);
  send({ type: 'message_start', message: { model: 'claude-haiku-4-5', usage: { input_tokens: 240 } } });
  await new Promise(resolve => { finishRequest = resolve; requestStarted(); });
  send({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'inspect_stage', id: 'test_tool', input: {} } });
  send({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"app":"qq"' } });
  send({ type: 'content_block_stop', index: 0 });
  response.end();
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
    DIRECTOR_AI_PROTOCOL: 'anthropic-messages', DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: apiKey },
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
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', { value: async text => { window.copiedDiagnostic = text; } });
  });
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const { projectId, chatId } = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const projectId = 'local-run-diagnostics-test';
    await db.createProject({ id: projectId, title: '诊断测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await db.listChats(projectId);
    return { projectId, chatId: chat.id };
  });
  const url = `${origin}/studio?story=${projectId}&chat=${chatId}`;
  await page.goto(url);
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', 'RUN_DIAGNOSTICS 检查运行详情');
  await page.click('button[aria-label="发送消息"]');
  await Promise.race([started, delay(10_000, undefined, { ref: false }).then(() => { throw new Error('Model fixture did not receive a request'); })]);
  assert.equal(await page.$('.studio-activity[data-visible="true"]'), null, 'Current chat should use its inline running indicator');
  await page.click('.studio-main-nav a[href*="/resources"]');
  const island = await page.waitForSelector('.studio-activity[data-visible="true"]');
  await page.waitForFunction(() => document.querySelector('.studio-activity').textContent.includes('创作群聊进行中'));
  const layout = await island.evaluate(element => ({
    parent: element.parentElement.tagName, position: getComputedStyle(element).position,
    right: innerWidth - element.getBoundingClientRect().right, bottom: innerHeight - element.getBoundingClientRect().bottom,
    height: document.querySelector('.studio-main').clientHeight,
  }));
  assert.deepEqual([layout.parent, layout.position, layout.right, layout.bottom], ['BODY', 'fixed', 16, 16]);
  await page.click('[aria-label="收起通知与任务"]');
  await page.waitForSelector('.studio-activity-compact');
  assert.equal(await page.$eval('.studio-main', element => element.clientHeight), layout.height);
  if (process.env.RUN_DETAIL_SCREENSHOTS) await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, 'status-island-collapsed.png') });
  await page.click('.studio-activity-compact');
  await page.waitForSelector('.studio-activity-collapse', { visible: true });
  if (process.env.RUN_DETAIL_SCREENSHOTS) await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, 'status-island.png') });
  await page.click('.studio-main-nav a[href^="/studio?"]');
  await page.waitForSelector('.studio-composer');
  assert.equal(new URL(page.url()).searchParams.get('chat'), chatId);
  finishRequest();

  async function inspect() {
    await page.waitForSelector('button[aria-label="成员工作"]');
    const expanded = await page.$eval('button[aria-label="成员工作"]', element => element.getAttribute('aria-expanded'));
    if (expanded !== 'true') await page.click('button[aria-label="成员工作"]');
    await page.click('.studio-run-switch button:nth-child(2)');
    await page.waitForFunction(() => document.querySelector('.ui-ard-row__main[data-kind="model"][data-state="failed"]'), { timeout: 10_000 })
      .catch(async error => { throw new Error(`${error.message}\n${await page.$eval('.studio-main', element => element.innerText)}`); });
    const selected = await page.$eval('.ui-ard-row__main[data-kind="model"][data-state="failed"]', element => element.getAttribute('aria-pressed'));
    assert.equal(selected, 'true', 'The failed request should be the default selection');
    assert.match(await page.$eval('.ui-ard-stats', element => element.textContent), /估算费用≈ \$.*Token≈ .*240 入/);
    assert.match(await page.$eval('[aria-label="上游响应（已脱敏）"] pre', element => element.textContent), /partial_json/);
    await page.click('.studio-copy-diagnostic');
    const diagnostic = await page.evaluate(() => JSON.parse(window.copiedDiagnostic));
    assert.equal(diagnostic.httpStatus, 200);
    assert.equal(diagnostic.usage.reportedInputTokens, 240);
    assert.equal(diagnostic.usage.cost.match, 'reference');
    assert.match(diagnostic.error.cause, /inspect_stage/);
    assert.doesNotMatch(JSON.stringify(diagnostic), new RegExp(apiKey));
  }

  await inspect();
  if (process.env.RUN_DETAIL_SCREENSHOTS) {
    await page.$eval('.studio-live-scroll', element => { element.scrollTop = 0; });
    await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, 'run-diagnostics.png') });
  }
  await page.reload();
  await inspect();
  assert.deepEqual(errors, []);
  console.log('Verified floating status island, failed model diagnostics, clipboard and reload persistence');
} finally {
  finishRequest?.();
  await browser?.close();
  vite.kill();
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
