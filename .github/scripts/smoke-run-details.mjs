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
  response.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'claude_fixture_1' });
  const send = event => response.write(`data: ${JSON.stringify(event)}\n\n`);
  if (input.includes('PROBE_WITHOUT_MANUSCRIPT')) {
    const { messages } = JSON.parse(input);
    const answered = messages.at(-1)?.content?.some?.(part => part.type === 'tool_result');
    send({ type: 'message_start', message: { model: 'claude-haiku-4-5', usage: { input_tokens: 120 } } });
    if (answered) {
      send({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '临时试跑结果已返回。' } });
    } else {
      send({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'test_scene', id: 'standalone-probe', input: {} } });
      send({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({
        purpose: 'probe', mode: 'playback',
        candidate: '{"op":"scene","phase":"desktop"}\n{"op":"subtitle","text":"临时舞台验证","duration":2500,"blocking":true}',
      }) } });
    }
    send({ type: 'content_block_stop', index: 0 });
    send({ type: 'message_delta', delta: { stop_reason: answered ? 'end_turn' : 'tool_use' } });
    send({ type: 'message_stop' });
    response.end();
    return;
  }
  assert.match(input, /RUN_DIAGNOSTICS/);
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
    await db.createProject({ stageId: 'win7', id: projectId, title: '诊断测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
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
  await page.waitForSelector('.studio-working-chip');
  await page.waitForSelector('.studio-run-checkpoint');
  await page.waitForSelector('.lucid-composer-overlay[data-phase="waiting"] .lucid-agent-trail');
  await page.waitForSelector('.studio-working-chip[aria-current="true"] [data-member="director"]');
  await page.waitForFunction(() => document.querySelector('[data-composer-context]').textContent.includes('等待回复'));
  const trailState = () => page.$eval('.lucid-trail-head', node => getComputedStyle(node).animationName);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  assert.equal(await trailState(), 'none');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  assert.equal(await trailState(), 'lucid-trail-orbit');
  const compact = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const row = ['.studio-working-chip', '.studio-run-checkpoint', '[data-composer-context]'].map(box);
    const field = box('[data-composer-field]');
    const trail = box('.lucid-agent-trail');
    return {
      oneLine: Math.max(...row.map(r => r.top)) < Math.min(...row.map(r => r.bottom)),
      readingSpace: box('[data-chat-viewport]').height > box('.studio-conversation-footer').height * 3,
      fitsField: Math.abs(field.width - trail.width) < 1 && Math.abs(field.height - trail.height) < 1,
    };
  });
  assert.deepEqual(compact, { oneLine: true, readingSpace: true, fitsField: true });
  await page.focus('.studio-composer textarea');
  await page.keyboard.sendCharacter('长稿粘贴后，光标所在行应该可见。\n'.repeat(20) + '结尾');
  await page.waitForFunction(() => {
    const viewport = document.querySelector('[data-composer-input]');
    const overflow = viewport.scrollHeight - viewport.clientHeight;
    return overflow > 0 && Math.abs(overflow - viewport.scrollTop) < 2;
  });
  await page.$eval('.studio-composer textarea', el => el.select());
  await page.keyboard.press('Backspace');
  await page.click('.studio-main-nav a[href*="/resources"]');
  const island = await page.waitForSelector('.studio-activity[data-visible="true"]');
  await page.waitForFunction(() => document.querySelector('.studio-activity').textContent.includes('创作群聊进行中'));
  const layout = await island.evaluate(element => ({
    parent: element.parentElement.tagName, position: getComputedStyle(element).position,
    right: innerWidth - element.getBoundingClientRect().right, bottom: innerHeight - element.getBoundingClientRect().bottom,
    height: document.querySelector('.studio-main').clientHeight,
  }));
  assert.deepEqual([layout.parent, layout.position, layout.right, layout.bottom], ['BODY', 'fixed', 16, 16]);
  async function captureActivity(name) {
    if (!process.env.RUN_DETAIL_SCREENSHOTS) return;
    await delay(300);
    await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, `status-island${name}.png`) });
  }
  await page.click('[aria-label="收起通知与任务"]');
  await page.waitForSelector('.studio-activity-compact');
  assert.equal(await page.$eval('.studio-main', element => element.clientHeight), layout.height);
  await captureActivity('-collapsed');
  await page.click('.studio-activity-compact');
  await page.waitForSelector('.studio-activity-collapse', { visible: true });
  await captureActivity('');
  await page.click('.studio-activity-summary');
  const list = await page.waitForSelector('.studio-activity-task-list');
  assert.deepEqual(await list.$$eval('[data-action]', buttons => buttons.map(button => button.textContent)), ['打开对话', '停止']);
  await captureActivity('-open');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-activity-task-list', { hidden: true });
  assert.ok(await page.$('.studio-activity-summary:focus'));
  await page.keyboard.press('Enter');
  await page.waitForSelector('.studio-activity-task-list');
  await page.click('.studio-main');
  await page.waitForSelector('.studio-activity-task-list', { hidden: true });

  await page.setViewport({ width: 320, height: 568 });
  await page.waitForSelector('.studio-activity-mobile-trigger', { visible: true });
  assert.equal(await page.$('.studio-activity-island'), null);
  await page.click('.studio-activity-mobile-trigger');
  const mobileList = await page.waitForSelector('.studio-activity-dialog .studio-activity-task-list');
  assert.ok(await mobileList.evaluate(element => element.clientWidth === element.scrollWidth && element.textContent.includes('创作群聊进行中')));
  await captureActivity('-mobile');
  await page.click('[aria-label="关闭通知与任务"]');
  await page.waitForSelector('.studio-activity-dialog', { hidden: true });

  await page.setViewport({ width: 1440, height: 900 });
  await page.waitForSelector('.studio-activity-summary', { visible: true });
  await page.click('.studio-activity-summary');
  await page.waitForSelector('.studio-activity-task-list [data-action="primary"]');
  await page.click('.studio-activity-task-list [data-action="primary"]');
  await page.waitForSelector('.studio-composer');
  assert.equal(new URL(page.url()).searchParams.get('chat'), chatId);
  console.log('Verified desktop and mobile task lists, keyboard dismissal, and returning to the active chat');
  finishRequest();
  await page.waitForSelector('.lucid-composer-overlay[data-phase="idle"]');
  assert.equal(await page.$eval('.lucid-trail-head', node => getComputedStyle(node).animationPlayState), 'paused');

  async function inspect() {
    await page.waitForSelector('button[aria-label="成员工作"]');
    const expanded = await page.$eval('button[aria-label="成员工作"]', element => element.getAttribute('aria-expanded'));
    if (expanded !== 'true') await page.click('button[aria-label="成员工作"]');
    await page.click('.studio-run-switch button:last-child');
    await page.waitForFunction(() => document.querySelector('.ui-ard-row__main[data-kind="model"][data-state="failed"]'), { timeout: 10_000 })
      .catch(async error => { throw new Error(`${error.message}\n${await page.$eval('.studio-main', element => element.innerText)}`); });
    const selected = await page.$eval('.ui-ard-row__main[data-kind="model"][data-state="failed"]', element => element.getAttribute('aria-pressed'));
    assert.equal(selected, 'true', 'The failed request should be the default selection');
    const inactiveRow = '.ui-ard-row__main[aria-pressed="false"]';
    // Resolve both theme tokens to the browser's serialized color format.
    const [hover, selectedRow] = await page.$eval(inactiveRow, button => {
      const probe = document.createElement('span');
      button.parentElement.append(probe);
      const colors = ['--studio-row-hover', '--studio-blue-wash'].map(token => {
        probe.style.backgroundColor = `var(${token})`;
        return getComputedStyle(probe).backgroundColor;
      });
      probe.remove();
      return colors;
    });
    assert.notEqual(hover, selectedRow);
    assert.ok(![hover, selectedRow].includes('rgba(0, 0, 0, 0)'));
    await page.hover(inactiveRow);
    await page.waitForFunction((selector, expected) => {
      const button = document.querySelector(selector);
      return button.matches(':hover') && getComputedStyle(button.parentElement).backgroundColor === expected
        && getComputedStyle(button).backgroundColor === 'rgba(0, 0, 0, 0)';
    }, {}, inactiveRow, hover);
    assert.equal(await page.$eval('.ui-ard-row[data-open]', element => getComputedStyle(element).backgroundColor), selectedRow);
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

  const legacyReason = JSON.stringify([{ code: 'invalid_value', values: Array(30).fill('INVALID_CONTRACT'), path: ['issues', 0, 'code'] }]).slice(0, 500);
  const mappings = Array.from({ length: 24 }, (_, index) => `lineMap.${index}: Scene/Beat 不存在于锁定原稿`).join('；').slice(0, 500);
  const longToolOutput = '候选试跑明细\n' + 'Scene 001 / Beat 001\n'.repeat(200) + 'LAST_TOOL_DIAGNOSTIC';
  await page.evaluate(async ({ projectId, chatId, legacyReason, mappings, longToolOutput }) => {
    const db = await import('/src/studio/projectStore.ts');
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    const { write, result } = await import('/src/studio/workspaceDatabase.ts');
    const [run] = await listRecoveryRuns(projectId, chatId);
    await write('productionRuns', async tx => {
      await result(tx.objectStore('productionRuns').put({ ...run, reason: legacyReason }));
    });
    await db.updateChat(projectId, chatId, chat => ({ ...chat, messages: [...chat.messages, {
      id: crypto.randomUUID(), role: 'assistant', member: 'director', roundId: run.id, text: '试跑检查已返回。', tools: [{
        id: 'mapping-test', name: 'test_scene', state: 'error', detail: mappings,
        trace: { input: '{"mode":"validation"}', output: longToolOutput },
        stageCheck: { status: 'unavailable', checkedSteps: 0, issues: [{ code: 'stage', line: 0, message: mappings }, { code: 'line_map', line: 222, message: '原稿缺少对应的 Beat' }] },
      }],
    }] }));
  }, { projectId, chatId, legacyReason, mappings, longToolOutput });
  await page.reload();
  const card = '.studio-check-failure';
  const recovery = '.studio-run-recovery[data-run-status="failed"]';
  await page.waitForSelector(card);
  await page.waitForSelector(recovery);
  const read = selector => page.$eval(selector, element => element.innerText);
  assert.match(await read(card), /Scene\/Beat 与已确认原稿不匹配 · 至少 \d+ 处/);
  assert.match(await read(card), /2 条诊断/);
  assert.match(await read(recovery), /运行回执的字段格式有误/);
  assert.doesNotMatch(await read(recovery), /invalid_value|INVALID_CONTRACT/);
  const toolTrace = '.studio-tool-trace';
  if (await page.$eval(`${toolTrace} button[aria-expanded]`, element => element.getAttribute('aria-expanded')) === 'false') {
    await page.click(`${toolTrace} button[aria-expanded]`);
  }
  await page.waitForSelector(`${toolTrace} [data-tool-result]`);
  assert.doesNotMatch(await read(`${toolTrace} ol`), /lineMap\.|LAST_TOOL_DIAGNOSTIC/);
  assert.ok(await page.$eval(`${toolTrace} li[data-state="output-error"]`, element => element.getBoundingClientRect().height < 72));
  if (process.env.RUN_DETAIL_SCREENSHOTS) {
    await page.$eval(card, element => element.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, 'compact-trial-errors.png') });
  }

  async function copyFromDiagnostic(trigger, expectText, overflow = false) {
    await page.click(trigger);
    const dialog = '.studio-error-dialog';
    await page.waitForSelector(dialog, { visible: true });
    if (overflow) assert.ok(await page.$eval(`${dialog} .studio-error-dialog-body`, element => element.scrollHeight > element.clientHeight));
    await page.click(`${dialog} .studio-error-dialog-footer button`);
    assert.match(await page.evaluate(() => window.copiedDiagnostic), expectText);
    if (overflow && process.env.RUN_DETAIL_SCREENSHOTS) await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, 'full-diagnostics.png') });
    await page.click(`${dialog} button[aria-label="关闭诊断"]`);
    await page.waitForSelector(dialog, { hidden: true });
  }

  await copyFromDiagnostic(`${card} .studio-diagnostic-trigger`, /lineMap\.0[\s\S]*"line": 222/);
  await copyFromDiagnostic(`${toolTrace} .studio-diagnostic-trigger`, /LAST_TOOL_DIAGNOSTIC/, true);
  await copyFromDiagnostic(`${recovery} .studio-diagnostic-trigger`, /invalid_value[\s\S]*LAST_TOOL_DIAGNOSTIC/, true);
  await page.setViewport({ width: 390, height: 844 });
  assert.ok(await page.$eval(recovery, element => element.getBoundingClientRect().height < 90));
  assert.ok(await page.$eval(card, element => element.getBoundingClientRect().height < 152));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log('Verified run diagnostics, compact errors on desktop and mobile, and copyable original diagnostics');

  await page.evaluate(async ({ projectId, chatId }) => {
    const { updateChat } = await import('/src/studio/projectStore.ts');
    await updateChat(projectId, chatId, chat => {
      const round = chat.messages.findLast(message => message.role === 'user' && message.roundId);
      const roundId = round.roundId;
      const task = (member, title, index) => ({
        id: crypto.randomUUID(), role: 'assistant', member, roundId, task: title, text: title,
        startedAt: round.startedAt + index, endedAt: round.startedAt + index + 500,
      });
      const tasks = Array.from({ length: 24 }, (_, index) => task(
        index < 16 ? 'art_director' : index < 20 ? 'cinematographer' : 'sound_designer', `协作任务 ${index + 1}`, index * 100,
      ));
      tasks[0].failure = '检查未完成的配图';
      const taskId = crypto.randomUUID();
      const attempts = [1, 2].map(attempt => ({ ...task('art_director', '重试配图', 2500 + attempt),
        handoff: { envelope: { taskId, attempt, objective: '重试配图' } },
        text: `配图尝试记录 ${attempt}`,
      }));
      attempts[0].tools = Array.from({ length: 60 }, (_, index) => ({
        id: `member-call-${index}`, name: ['search_project_resources', 'read_artifact', 'inspect_stage'][index % 3],
        state: index === 5 ? 'error' : 'done', detail: `第 ${index + 1} 次调用`,
      }));
      return { ...chat, messages: [...chat.messages, ...tasks, ...attempts, {
        id: crypto.randomUUID(), role: 'assistant', member: 'director', roundId, text: '步骤记录',
        tools: Array.from({ length: 80 }, (_, index) => ({
          id: `scroll-test-${index}`, name: 'inspect_stage', state: 'done', trace: { output: `验收步骤 ${index + 1}` },
        })),
      }] };
    });
  }, { projectId, chatId });

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewport(viewport);
    await page.reload();
    await page.waitForSelector('button[aria-label="成员工作"]');
    await page.click('button[aria-label="成员工作"]');
    await page.waitForSelector('.studio-live-lanes [data-agent-lane="art_director"]');
    assert.equal(await page.$$eval('.studio-live-lanes [data-agent-lane]', elements => elements.length), 4);
    await page.click('[data-agent-lane="art_director"]');
    const taskList = await page.waitForSelector('.studio-lane-tasks', { visible: true });
    assert.equal(await taskList.$$eval(':scope > ul > li', elements => elements.length), 17);
    assert.match(await read('.studio-lane-tasks > ul > li:first-child'), /协作任务 1.*需要处理/s);
    assert.ok(await taskList.evaluate(element => element.scrollHeight > element.clientHeight && element.clientHeight <= 250));
    await page.click('.studio-lane-attempt-toggle');
    await page.waitForSelector('.studio-lane-attempts button', { visible: true });
    if (process.env.RUN_DETAIL_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, `role-lanes-${viewport.width}.png`) });
    }
    await page.click('.studio-lane-attempts > li:last-child button');
    await page.waitForSelector('.studio-work-details', { visible: true });
    assert.match(await read('.studio-work-details'), /配图尝试记录 1/);
    const trace = '.studio-work-details .studio-tool-trace';
    const toggle = `${trace} button[aria-expanded]`;
    assert.match(await read(toggle), /60 次工具调用，1 次失败/);
    assert.ok(await page.$eval(toggle, button => {
      const panel = button.closest('.studio-work-details');
      return button.scrollWidth <= button.clientWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1 &&
        button.getBoundingClientRect().right <= panel.getBoundingClientRect().right + 1;
    }), `Tool summary overflowed at ${viewport.width}px`);
    if (process.env.RUN_DETAIL_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, `tool-summary-${viewport.width}.png`) });
    }
    await page.click(toggle);
    await page.waitForSelector(`${trace} ol`, { visible: true });
    assert.equal(await page.$$eval(`${trace} li`, rows => rows.length), 60);
    assert.match(await read(`${trace} li:last-child`), /第 60 次调用/);
    assert.ok(await page.$eval(`${trace} ol`, list => list.scrollHeight > list.clientHeight && list.scrollWidth <= list.clientWidth + 1));
    await page.click(toggle);
    await page.click('.studio-work-back');
    await page.waitForSelector('.studio-lane-tasks', { visible: true });
    assert.equal(await page.$eval('[data-agent-lane="art_director"]', element => element.getAttribute('aria-pressed')), 'true');
    await page.click('.studio-run-switch button:last-child');
    const timeline = await page.waitForSelector('[aria-label="运行步骤"]', { visible: true });
    const axisTop = await timeline.evaluate(element => element.querySelector('.ui-ard-axis').getBoundingClientRect().top);
    assert.ok(await timeline.evaluate(element => element.clientHeight > 100 && element.scrollHeight > element.clientHeight * 2));
    await timeline.focus();
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.querySelector('.ui-ard-grid').scrollTop > 1000);
    const scrolledAxisTop = await timeline.evaluate(element => element.querySelector('.ui-ard-axis').getBoundingClientRect().top);
    assert.ok(Math.abs(scrolledAxisTop - axisTop) < 1, 'The time scale should stay visible while the steps scroll');
    assert.equal(await page.$eval('.studio-live-scroll', element => element.scrollTop), 0);
    await page.click('.ui-ard-row--step:last-child button');
    assert.match(await read('.ui-ard-panel'), /验收步骤 80/);
    assert.ok(await page.$eval('.ui-ard-panel', element => element.getBoundingClientRect().bottom <= innerHeight));
    if (process.env.RUN_DETAIL_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.RUN_DETAIL_SCREENSHOTS, `scrolling-run-${viewport.width}.png`) });
    }
  }
  console.log('Verified one-screen run details with independent timeline scrolling and a sticky axis on desktop and mobile');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const probeUrl = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const id = 'local-standalone-probe-test';
    await db.createProject({ stageId: 'win7', id, title: '临时试跑测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await db.listChats(id);
    return { projectId: id, chatId: chat.id };
  });
  await page.goto(`${origin}/studio?story=${probeUrl.projectId}&chat=${probeUrl.chatId}`);
  await page.waitForSelector('.studio-composer textarea');
  assert.ok(await page.$eval('.studio-composer-scope .studio-project-picker:not(.studio-episode-picker)', element => !element.getClientRects().length));
  const footerHeights = await page.$eval('.studio-composer-footer-actions', element => [element.clientHeight, element.querySelector('.studio-episode-picker').clientHeight]);
  assert.ok(footerHeights[0] <= footerHeights[1] + 2, 'Episode and utilities should share one mobile row');
  await page.type('.studio-composer textarea', 'PROBE_WITHOUT_MANUSCRIPT 试一下临时的字幕片段');
  await page.tap('button[aria-label="发送消息"]');
  await page.waitForSelector('.studio-stage-check-dock[data-preview]');
  assert.match(await page.$eval('.studio-stage-check-dock', element => element.textContent), /临时试跑/);
  await page.waitForFunction(async ({ projectId, chatId }) => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    const chat = await getChat(projectId, chatId);
    return chat.messages.some(message => message.tools?.some(tool => tool.stageCheckSnapshot?.purpose === 'probe' && tool.state === 'done'));
  }, {}, probeUrl);
  const probe = await page.evaluate(async ({ projectId, chatId }) => {
    const { getChat, listEpisodes, passedCandidates } = await import('/src/studio/projectStore.ts');
    const { listArtifacts } = await import('/src/studio/artifactStore.ts');
    const chat = await getChat(projectId, chatId);
    const tool = chat.messages.flatMap(message => message.tools ?? []).find(tool => tool.stageCheckSnapshot?.purpose === 'probe');
    const [episode] = await listEpisodes(projectId);
    return { report: tool.stageCheck, artifacts: await listArtifacts(projectId), candidates: passedCandidates(chat), script: episode.script };
  }, probeUrl);
  assert.equal(probe.report.status, 'passed');
  assert.equal(probe.report.checkedSteps, 2);
  assert.equal(probe.report.evidence.mode, 'playback');
  assert.equal(probe.report.artifacts, undefined);
  assert.equal(probe.report.audit, undefined);
  assert.deepEqual(probe.artifacts, []);
  assert.deepEqual(probe.candidates, []);
  assert.equal(probe.script, '');
  assert.deepEqual(errors, []);
  console.log('Verified the director can play a temporary script in an empty project without creating a candidate or changing the episode.');
} finally {
  finishRequest?.();
  await browser?.close();
  vite.kill();
  await new Promise(resolve => {
    provider.close(resolve);
    provider.closeAllConnections();
  });
  await rm(temp, { recursive: true, force: true });
}
