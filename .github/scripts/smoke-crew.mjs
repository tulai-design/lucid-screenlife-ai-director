import { finalFixture, manuscriptBody } from '../../server/fixtures/productionContracts.mjs';
import { artifactRef } from '../../src/director/artifactProtocol.ts';
import { manuscriptMarkdown } from '../../src/director/artifactValidation.ts';
import { PRODUCTION_PROTOCOL } from '../../src/director/productionContract.ts';
import { fixtureReport, fixtureReview } from '../../server/fixtures/stageEvidence.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';

const protocol = PRODUCTION_PROTOCOL;
const fixture = await finalFixture();
const fixtures = [fixture.manuscript, fixture.candidate, fixture.check, fixture.qc];
const roles = ['writer', 'art_director', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer'];
const names = ['编剧', '美术', '摄影', '音效', '脚本', '审片'];
const completed = new Set();
let budgetCalls = 0, budgetReminders = 0;
const proofScript = fixture.candidate.body.script;
const proofId = fixture.check.body.checkId;
const lockedManuscript = { title: fixture.manuscript.body.title, text: manuscriptMarkdown(fixture.manuscript.body), artifact: artifactRef(fixture.manuscript) };
const proof = fixture.check.body.runtimeReport;
const proofReview = fixture.qc.body.review;
const proofCandidate = { checkId: proofId, script: proofScript, report: proof, framing: proof.evidence.framing, artifacts: { candidate: artifactRef(fixture.candidate), check: artifactRef(fixture.check) } };
const temp = await mkdtemp(join(tmpdir(), 'lucid-crew-smoke-'));
const screenshots = process.env.CREW_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const provider = createServer(async (req, res) => {
  let data = ''; for await (const part of req) data += part;
  const body = JSON.parse(data);
  const system = body.messages.find(message => message.role === 'system')?.content ?? '';
  const index = names.findIndex(name => system.includes(`的${name}子 Agent`));
  const role = roles[index] ?? 'director';
  const last = body.messages.at(-1);
  const tools = body.tools ?? [];
  let call;
  if (last.role !== 'tool' && role === 'director' && JSON.stringify(body.messages).includes('SUBMIT_GATED')) {
    call = { id: 'proposal', type: 'function', function: { name: 'propose_script_edits', arguments: JSON.stringify({ summary: '送审等待片段', checkId: proofId }) } };
  } else if (last.role !== 'tool' && role === 'qc_reviewer' && JSON.stringify(body.messages).includes('CHECK_READ_ONLY_BOUNDARY')) {
    call = { id: 'forbidden-qc', type: 'function', function: { name: 'test_scene', arguments: JSON.stringify({ checkId: proofId, candidate: '{"op":"wait","ms":1}' }) } };
  } else if (last.role !== 'tool') {
    const artwork = tools.find(tool => tool.function.name === 'set_publication_artwork');
    const content = typeof last.content === 'string' ? last.content : JSON.stringify(last.content);
    if (role === 'art_director' && artwork && content.includes('封面草稿')) {
      const ref = content.match(/asset:[a-f0-9-]{36}/)?.[0];
      call = { id: 'artwork', type: 'function', function: { name: 'set_publication_artwork', arguments: JSON.stringify({ cover: ref }) } };
    } else {
      const skill = tools.find(tool => tool.function.name === 'read_skill');
      if (skill) call = { id: 'skill', type: 'function', function: { name: 'read_skill', arguments: JSON.stringify({ id: skill.function.parameters.properties.id.enum[0] }) } };
    }
  }
  if (!call && role === 'qc_reviewer' && last.role === 'tool' && last.tool_call_id === 'skill') call = { id: 'submit-review', type: 'function', function: { name: 'submit_qc_report', arguments: JSON.stringify({ idempotencyKey: '10000000-0000-4000-8000-000000000091', summary: '静默片段通过', body: fixture.qc.body }) } };
  const serialized = JSON.stringify(body.messages);
  if (role === 'writer' && serialized.includes('WRITER_PROBE') && last.role !== 'tool') call = { id: 'save-story', type: 'function', function: { name: 'save_manuscript', arguments: JSON.stringify({ ...manuscriptBody, idempotencyKey: '10000000-0000-4000-8000-000000000090' }) } };
  if (role === 'writer' && serialized.includes('BUDGET_PROBE')) {
    budgetCalls++;
    if (last.role === 'user' && String(last.content).includes('8 轮')) budgetReminders++;
    const skill = tools.find(tool => tool.function.name === 'read_skill');
    call = { id: 'budget-' + budgetCalls, type: 'function', function: { name: 'read_skill', arguments: JSON.stringify({ id: skill.function.parameters.properties.id.enum[0] }) } };
  }
  if (role === 'writer' && serialized.includes('STOP_PROBE')) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    const skill = tools.find(tool => tool.function.name === 'read_skill');
    call = { id: 'stop-wait', type: 'function', function: { name: 'read_skill', arguments: JSON.stringify({ id: skill.function.parameters.properties.id.enum[0] }) } };
  }
  if(!call&&role==='writer'&&serialized.includes('SAVE_INTERRUPT'))await new Promise(resolve=>setTimeout(resolve,4000));
  if (!call) completed.add(role);
  const delta = call ? { tool_calls: role === 'writer' && serialized.includes('BUDGET_PROBE') ? [0,1,2].map(index => ({ ...call, index, id: call.id + '-' + index })) : [{ index: 0, ...call }] } : { content: role === 'qc_reviewer' ? JSON.stringify(proofReview) : `${role} 已完成本次职责核对。` };
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`);
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: process.cwd(), env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_AI_MODEL: 'crew-test', DIRECTOR_AI_PROTOCOL: 'chat-completions',
    DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', part => { logs += part; }); vite.stderr.on('data', part => { logs += part; });
let browser;
try {
  const deadline = Date.now() + 20000;
  while (true) {
    const ok = await fetch(`${origin}/api/director/agent/config`).then(response => response.ok).catch(() => false);
    if (ok) break;
    if (Date.now() > deadline || vite.exitCode !== null) throw new Error(`Vite did not start: ${logs}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const configuration = await (await fetch(`${origin}/api/director/agent/config`)).json();
  assert.equal(configuration.protocolVersion, protocol);
  const base = { protocolVersion: protocol, runFence:{projectId:fixture.projectId,episodeId:fixture.episodeId,runId:fixture.runId,attempt:1,token:'10000000-0000-4000-8000-000000000099'}, artifactScope: { projectId: fixture.projectId, episodeId: fixture.episodeId, runId: fixture.runId }, artifacts: fixtures.map(artifact => ({ ref: artifactRef(artifact), summary: artifact.summary })), profileId: 'environment', title: '制作组测试', script: '', assets: [], messages: [{ role: 'user', text: '请所有已点名成员按职责给出简短建议。' }],
    episode: { number: 1, title: '第一集', summary: '', manuscript: lockedManuscript }, scriptCandidates: [proofCandidate],
    team: { members: roles, mentions: roles, roles: {} }, workspaceTools: true, stageCheck: true, stageFraming: proof.evidence.framing };
  async function request(payload) {
    return fetch(`${origin}/api/director/agent/run`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
  }
  const handoffs = new Map();
  async function collect(response) {
    const events = []; let buffer = '';
    for await (const chunk of response.body) {
      buffer += new TextDecoder().decode(chunk);
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n'); const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line); events.push(event);
        if (event.type === 'workspace-request') {
          const command = event.command;
          let reply = command.name === 'read_artifact'
            ? { detail: '持久化夹具', output: { artifact: fixtures.find(item => item.id === command.data.ref.id) } }
            : command.name === 'submit_qc_report' ? { detail: '静默片段通过', output: { artifact: artifactRef(fixture.qc), summary: '静默片段通过' } } : { error: '不支持的夹具命令' };
          if (command.name === 'begin_handoff') { handoffs.set(event.id, command.record); reply = { detail: '派工已保存', output: { record: command.record, reused: false } }; }
          if (command.name === 'checkpoint_handoff') { const previous = handoffs.get(event.id); const record = { ...previous, toolRounds: command.toolRounds, softReminderIssued: command.softReminderIssued, ...(command.outcome && { outcome: command.outcome }), state: command.outcome ? command.outcome.status === 'DONE' ? 'completed' : 'blocked' : 'running' }; handoffs.set(event.id, record); reply = { detail: '检查点已保存', output: { record } }; }
          const receipt = await fetch(`${origin}/api/director/agent/workspace-receipt/${event.requestId}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({binding:event.binding,result:reply}) });
          assert.ok(receipt.ok, await receipt.text());
        }
      }
    }
    return events;
  }
  assert.equal((await request({ ...base, protocolVersion: 'old' })).status, 409);
  assert.equal((await request({ ...base, team: { ...base.team, roles: { visual: {} } } })).status, 400);
  assert.equal((await request({ ...base, team: { ...base.team, roles: { writer: { toolIds: ['generate_image'] } } } })).status, 400);
  const response = await request(base); assert.equal(response.status, 200);
  const events = await collect(response);
  assert.equal(events.some(event => event.type === 'error'), false, JSON.stringify(events));
  for (const role of ['director', ...roles]) {
    assert.ok(events.some(event => event.type === 'message-start' && event.member === role), `${role}: ${JSON.stringify(events)}`);
    assert.ok(completed.has(role), role);
  }
  assert.equal(events.filter(event => event.type === 'tool' && event.tool.name === 'read_skill' && event.tool.state === 'done').length, 7);

  const readonly = await request({ ...base, messages: [{ role: 'user', text: 'CHECK_READ_ONLY_BOUNDARY' }],
    team: { members: ['qc_reviewer'], mentions: ['qc_reviewer'], roles: { qc_reviewer: { responsibilities: 'CHECK_READ_ONLY_BOUNDARY' } } },
    scriptCandidates: [proofCandidate],
  });
  const qcEvents = await collect(readonly);
  assert.ok(qcEvents.some(event => event.type === 'tool' && event.tool.name === 'test_scene' && event.tool.state === 'error' && event.tool.detail.includes('不能修改')));
  assert.equal(qcEvents.some(event => event.type === 'stage-check'), false);

  for (const reviewed of [false, true]) {
    const proposalResponse = await request({ ...base, messages: [{ role: 'user', text: 'SUBMIT_GATED 请提交候选' }], team: { members: [], mentions: [], roles: {} },
      scriptCandidates: [{ ...proofCandidate, ...(reviewed ? { qcReview: proofReview, artifacts: { ...proofCandidate.artifacts, qc: artifactRef(fixture.qc) } } : {}) }] });
    const result = await collect(proposalResponse);
    assert.equal(result.some(event => event.type === 'message-end' && event.proposal), reviewed, JSON.stringify(result));
  }

  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 960 });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('win7-stage:studio:role-settings', JSON.stringify({ visual: { profileId: 'fake-old-model' } }));
    localStorage.setItem('lucid-screenlife-ai-director:studio:skills', JSON.stringify({ custom: [{ id: 'local:old', name: '旧技能', instructions: '旧记录', description: 'old' }] }));
  });
  await page.goto(`${origin}/studio`); await page.waitForSelector('.studio-chat-welcome');
  const created = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const id = 'local-seven-crew-test';
    await db.createProject({ id, title: '七人制作组', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [ep] = await db.listEpisodes(id); const [chat] = await db.listChats(id);
    const photo = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const [asset] = await db.addProjectFiles(id, [new File([photo], '封面照片.jpg', { type: 'image/jpeg' })]);
    await db.updateChat(id, chat.id, row => ({ ...row, memberSettings: { art_director: { toolIds: ['read_script', 'list_assets', 'set_publication_artwork'] } } }));
    return { id, episode: ep.id, chat: chat.id, asset: asset.id };
  });
  const url = `${origin}/studio?story=${created.id}&chat=${created.chat}`;
  await page.goto(url); await page.waitForSelector('.studio-chat-welcome');
  assert.equal(await page.$$eval('.studio-starter-card', els => els.length), 7);
  assert.equal(await page.$('.studio-team-actions'), null, 'Welcome state duplicates its member controls');
  await page.waitForSelector('.studio-welcome-stack .studio-member-icon[data-motion="active"]');
  assert.equal(await page.$('.studio-starter-card .studio-member-icon[data-motion]'), null);
  const faceSelector = '.studio-welcome-stack .studio-member-icon > svg > g > g';
  const portrait = await page.$eval('.studio-welcome-stack .studio-member-icon', element => { const rect = element.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; });
  await page.mouse.move(portrait.x + 150, portrait.y + 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) > 1, {}, faceSelector);
  await page.mouse.move(portrait.x - 150, portrait.y - 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) < -1, {}, faceSelector);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForFunction(() => !document.querySelector('.studio-member-icon[data-motion]'));
  assert.equal(await page.$eval(faceSelector, element => element.style.translate), '');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.waitForSelector('.studio-welcome-stack .studio-member-icon[data-motion="active"]');
  await page.click('button[aria-label="邀请剧组成员"]'); await page.waitForSelector('.studio-members-dialog');
  assert.equal(await page.$('.studio-members-dialog .studio-member-icon[data-motion]'), null);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.studio-members-dialog'));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-welcome.png') });

  for (const role of roles) {
    await page.click(`.studio-starter-card[data-role=${role}]`);
    await page.waitForFunction(count => document.querySelector('.studio-welcome-roster')?.textContent.includes(`${count} 位 AI`), {}, roles.indexOf(role) + 2);
    await page.$eval('.studio-composer textarea', el => { el.focus(); el.select(); }); await page.keyboard.press('Backspace');
  }
  assert.equal(await page.$('button[aria-label="邀请剧组成员"]'), null);
  assert.equal(await page.$eval('.studio-welcome-overflow', el => el.textContent), '+2');
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-seven-crew.png') });
  if (screenshots && process.env.AVATAR_MOTION_CAPTURE === '1') {
    const bounds = await page.$eval('.studio-chat-welcome', element => { const rect = element.getBoundingClientRect(); return { x: Math.round(rect.x + rect.width / 2 - 260), y: Math.round(rect.y - 16), width: 520, height: Math.round(rect.height + 32) }; });
    await mkdir(join(screenshots, 'frames'), { recursive: true });
    for (let index = 0; index < 60; index++) {
      const angle = index / 60 * Math.PI * 2;
      await page.mouse.move(bounds.x + 260 + Math.cos(angle) * 240, bounds.y + 35 + Math.sin(angle) * 140);
      await new Promise(resolve => setTimeout(resolve, 80));
      await page.screenshot({ path: join(screenshots, 'frames', `${String(index).padStart(3, '0')}.png`), clip: bounds });
    }
  }

  await page.click('.studio-welcome-overflow'); await page.waitForSelector('.studio-members-dialog');
  assert.equal(await page.$$eval('.studio-members-list li', els => els.length), 8);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.studio-members-dialog'));
  await page.type('.studio-composer textarea', `@美术 请使用 asset:${created.asset} 保存封面草稿。`);
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data => (await (await import('/src/studio/projectStore.ts')).getEpisodeForExport(data.id, data.episode)).publicationArtwork?.cover?.ref === `asset:${data.asset}`, {}, created);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.ok(await page.$('[data-chat-message=assistant]'));
  assert.ok(await page.$('.studio-team-actions'));
  assert.equal(await page.$('.studio-member-icon[data-motion]'), null, 'Completed replies kept animating');
  await page.goto(`${origin}/studio/settings?story=${created.id}`); await page.waitForSelector('.studio-role-row');
  assert.equal(await page.$$eval('.studio-role-row', els => els.length), 7);
  assert.ok(!await page.evaluate(() => document.body.innerText.includes('fake-old-model')));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-role-models.png') });
  await page.click('button[aria-label="配置美术角色"]'); await page.waitForSelector('.studio-role-dialog');
  await page.click('.studio-role-dialog [role=tab]:nth-child(2)');
  await page.waitForSelector('[aria-label="授权工具 设置发布封面和图片标题"]');
  assert.equal(await page.$('[aria-label="授权工具 提交剧本提案"]'), null);
  await page.keyboard.press('Escape');
  await page.goto(`${origin}/studio/skills?story=${created.id}`); await page.waitForSelector('.studio-skill-list');
  assert.equal(await page.$$eval('.studio-skill-list li', els => els.length), 10);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  const send = async text => {
    await page.type('.studio-composer textarea', text); await page.click('button[aria-label="发送消息"]');
    await page.waitForFunction(() => Boolean(document.querySelector('button[aria-label="停止回复"]')));
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'), { timeout: 25000 });
  };
  await page.type('.studio-composer textarea','@编剧 WRITER_PROBE SAVE_INTERRUPT 请保存原稿。');await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).some(item=>item.kind==='manuscript'),{},created);
  const beforeRecoveryCount=await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).filter(item=>item.kind==='manuscript').length,created);
  await page.reload();await page.waitForSelector('.studio-run-recovery button');await page.click('.studio-run-recovery button');
  await page.waitForFunction(async data=>{const run=(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0];return run.attempt===2&&run.status==='completed';},{timeout:20000},created);
  assert.equal(await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).filter(item=>item.kind==='manuscript').length,created),beforeRecoveryCount,'Saved writer output was regenerated after refresh');
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const manuscript = (await store.listResources(data.id)).find(item => item.kind === 'manuscript');
    if (!manuscript) throw Error('Writer did not save structured manuscript');
    await store.selectEpisodeManuscript(data.id, data.episode, manuscript.id);
  }, created);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  const beforeBudget = budgetCalls;
  await send('@编剧 BUDGET_PROBE 按职责继续检查');
  assert.equal(budgetCalls - beforeBudget, 12);
  assert.equal(budgetReminders, 1);
  const budgetRecord = await page.evaluate(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    const rows = await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id));
    return rows.find(item => item.envelope?.objective.includes('BUDGET_PROBE'));
  }, created);
  assert.equal(budgetRecord.toolRounds, 12); assert.equal(budgetRecord.state, 'blocked');
  assert.equal(budgetRecord.outcome.issues[0].code, 'BUDGET_EXCEEDED');
  const archived = await page.evaluate(async id => { const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database(); return result(db.transaction('traceEvents').objectStore('traceEvents').get(id)); }, budgetRecord.id);
  assert.equal(archived.type, 'task-trace'); assert.equal(archived.archive.tools.length, 36);
  assert.ok(budgetRecord.bible);
  const completedCalls = await page.evaluate(async data => { const db = await import('/src/studio/projectStore.ts'); const chat = await db.getChat(data.projectId, data.chatId); return chat.messages.find(message => message.id === data.taskId)?.tools?.filter(tool => tool.name === 'read_skill' && tool.state === 'done').length; }, { projectId: created.id, chatId: created.chat, taskId: budgetRecord.id });
  assert.equal(completedCalls, 36, 'Parallel tools were incorrectly counted as separate rounds');
  await send('@编剧 BUDGET_PROBE 按职责继续检查');
  assert.equal(budgetCalls - beforeBudget, 12, 'A new chat round reset an exhausted task');
  await page.type('.studio-composer textarea', '@编剧 STOP_PROBE 请检查'); await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    return (await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id))).some(item => item.envelope?.objective.includes('STOP_PROBE') && item.state === 'running');
  }, {}, created);
  await page.waitForSelector('.studio-message-model[data-author="writer"] .studio-member-icon[data-motion="active"]');
  assert.equal(await page.$('.studio-team-actions .studio-member-icon[data-motion]'), null);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-running.png') });
  await page.click('button[aria-label="停止回复"]');
  await page.waitForFunction(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    return (await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id))).some(item => item.envelope?.objective.includes('STOP_PROBE') && item.state === 'cancelled');
  }, {}, created);
  await page.waitForFunction(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0]?.status==='paused';},{},created);
  const stoppedRound = await page.evaluate(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0];},created);
  assert.equal(stoppedRound.status,'paused');
  if(screenshots)await page.screenshot({path:join(screenshots,'g06-paused-run.png')});
  await page.reload();await page.waitForSelector('.studio-run-recovery button');
  const beforeResumeUsers=await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).getChat(data.id,data.chat)).messages.filter(message=>message.role==='user').length,created);
  await page.click('.studio-run-recovery button');
  await page.waitForFunction(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');const run=(await listRecoveryRuns(data.id,data.chat))[0];return run.attempt===2&&run.status==='running';},{},created);
  const rival=await browser.newPage();await rival.goto(url);await rival.waitForSelector('.studio-run-recovery button');
  await rival.click('.studio-run-recovery button');
  await rival.waitForFunction(()=>document.body.innerText.includes('另一个标签页'));
  assert.equal(await rival.evaluate(async data=>(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0].attempt,created),2);
  await rival.close();
  await page.reload();await page.waitForSelector('.studio-run-recovery button');
  await page.click('.studio-run-recovery button');
  await page.waitForFunction(async data=>(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0].attempt===3,{timeout:10000},created);
  await page.click('button[aria-label="停止回复"]');
  await page.waitForFunction(()=>!document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).getChat(data.id,data.chat)).messages.filter(message=>message.role==='user').length,created),beforeResumeUsers,'Resume appended the user message twice');
  await page.waitForFunction(() => !document.querySelector('.studio-member-icon[data-motion]'));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(url); await page.waitForSelector('.studio-team-bar');
  await page.click('.studio-roster-trigger'); await page.waitForSelector('.studio-members-dialog');
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.equal(await page.$$eval('.studio-members-list li', els => els.length), 8);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-seven-crew-mobile.png') });
  assert.deepEqual(errors, []);
  console.log('PASS: seven real server role loops, read_skill, protocol/permission rejection, six UI invites, new storage, optional art workspace receipt, seven model roles, ten skills, structured manuscript delivery, confirmed Project Bible, durable 8/12 budgets, retry protection, manual cancellation and mobile roster.');
} catch (error) {
  console.error(logs.slice(-2000)); if(browser)for(const page of await browser.pages())console.error((await page.evaluate(()=>document.body.innerText)).slice(-9000)); throw error;
} finally {
  await browser?.close(); vite.kill('SIGTERM'); await once(vite, 'exit').catch(() => {});
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
