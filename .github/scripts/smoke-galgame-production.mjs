import { once } from 'node:events';
import { createServer as createProvider } from 'node:http';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

async function verifyCutFonts(browser, origin) {
  const page = await browser.newPage();
  const session = await page.createCDPSession();
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  // Match the Linux renderer even when the developer's machine has Arial installed.
  await session.send('CSS.setLocalFontsEnabled', { enabled: false });
  await page.goto(origin + 'stage/galgame');
  await page.waitForFunction(() => window.__SIM_DIRECTOR__?.prepareFrames);
  const faces = await page.evaluate(async () => {
    const script = [
      { op: 'work', title: '雾港', theme: { font: 'sans', accent: '#ffc589', paper: '#fff8e9', ink: '#091830', corners: 'soft', dialogue: 'full' } },
      { op: 'bg.show', id: 'station', asset: 'station.night' },
      { op: 'say', id: 'arrive', text: '到站了。Station A' },
      { op: 'end', id: 'end', text: '完' },
    ].map(step => JSON.stringify(step)).join('\n');
    const frames = await window.__SIM_DIRECTOR__.prepareFrames(script);
    await frames.draw(0);
    const doc = document.querySelector('.cut-picture iframe').contentDocument;
    return [...doc.fonts].filter(face => face.status === 'loaded').map(face => face.family);
  });
  assert.ok(faces.includes('Geist') && faces.includes('frexSansGB'), `Missing cut fonts: ${faces}`);
  await page.close();
}

const video = process.argv.includes('--export') && await import('./verify-galgame-export.mjs');
const temp = await mkdtemp(join(tmpdir(), 'lucid-galgame-production-'));
process.env.DIRECTOR_AI_CONFIG_DIR = temp;
// Drive the regular chat, tool and delegation endpoints without calling a paid model.
const calls = [];
let scriptSource = '', releaseReview, reviewWaiting = false;
const pending = new Promise(resolve => { releaseReview = resolve; });
const provider = createProvider(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const { messages, tools = [] } = JSON.parse(raw);
  const system = messages.find(m => m.role === 'system')?.content ?? '';
  const last = messages.at(-1);
  const names = tools.map(t => t.function.name);
  const call = (name, args) => ({ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } });
  const revision = last.content.includes('多停半秒');
  const appliedRevision = last.content.includes('再多停半秒');
  let message = { content: '这版保留了相约明天的停顿。' };
  if (system.includes('粗剪创作复核')) {
    if (last.content.includes('团队试片') && !last.content.includes('多停半秒')) await pending;
  } else if (system.includes('的审片子 Agent')) {
    reviewWaiting = true;
    await pending;
    reviewWaiting = false;
    message = { content: '当前没有真实音频采样，听感待核对。' };
  } else if (last.role === 'user') {
    const specialist = system.includes('的脚本子 Agent');
    if (system.includes('仅用 export_wav') && names.includes('export_wav')) {
      calls.push('export_wav');
      message = { tool_calls: [call('export_wav', {})] };
    } else if (system.includes('独立收听的改编评估') && last.content.includes('那就明天见。') && names.includes('read_script') &&
      names.every(name => /^(read_|inspect_stage|list_assets|search_project_resources)/.test(name))) {
      calls.push('adaptation');
      message = { content: '建议为寄存柜画面补旁白。请选版后再制作。' };
    } else if (last.content.includes('请导出本集') && names.includes('export_mp4')) {
      calls.push('export_mp4');
      message = { tool_calls: [call('export_mp4', {})] };
    } else if (names.includes('delegate_to_member') && !specialist) {
      calls.push('delegate');
      message = { tool_calls: [call('delegate_to_member', { member: 'script_engineer', objective: appliedRevision ? '第二拍台词句尾再多停半秒' : revision ? '第二拍台词句尾多停半秒' : '按故事编排粗剪', purpose: 'produce', ...(revision && { sceneScope: ['Scene 01'] }) })] };
      if (!revision) message.tool_calls.push(call('delegate_to_member', { member: 'qc_reviewer', objective: '审片并核对声音', purpose: 'produce' }));
    } else if (names.includes('test_scene')) {
      calls.push(specialist ? 'team' : 'solo');
      const revised = scriptSource.replace('"id":"promise"', `"id":"promise","holdMs":${appliedRevision ? 1000 : 500}`);
      message = { tool_calls: [call('test_scene', revision ? { edits: [{ startLine: 9, deleteCount: 1, replacement: revised.split('\n')[8] }] } : { candidate: scriptSource })] };
    }
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
Object.assign(process.env, { DIRECTOR_AI_MODEL: 'galgame-stub', DIRECTOR_AI_PROTOCOL: 'chat-completions',
  DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' });
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: join(temp, 'vite') });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  await verifyCutFonts(browser, origin);
  const page = await browser.newPage();

  const errors = [];
  page.setDefaultTimeout(18000);
  page.on('response', async response => { if (response.status() >= 400 && response.url().includes('/agent')) console.log('Agent failure', response.status(), (await response.text()).slice(0,300)); });
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  page.on('console', event => { if (event.type() === 'error') console.error(event.text().slice(0, 250)); });
  const click = async (text, selector = 'button') => {
    const handle = await page.waitForFunction((query, selector) => [...document.querySelectorAll(selector)].find(b => b.getBoundingClientRect().width && b.textContent.includes(query) && !b.disabled), {}, text, selector);
    await handle.asElement().click();
    await handle.dispose();
  };
  await page.setViewport({ width: 1440, height: 900 });
  await page.evaluateOnNewDocument(() => {
    window.playingTracks = [];
    window.keysPlayed = 0;
    const startBuffer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext && this.context.state === 'running') window.keysPlayed++;
      return startBuffer.apply(this, args);
    };
    const start = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const task = start.call(this);
      task.then(() => { if (!this.muted && this.volume > 0) window.playingTracks.push(this.src); }, () => {});
      return task;
    };
  });
  await page.goto(origin + 'studio/projects');
  await click('新建项目');
  await page.type('#studio-details-name', '寄存的明天');
  await click('Galgame', '.studio-details-form .studio-stage-choice button');
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'studio-stage.png') });
  await click('创建项目', '.studio-details-form button[type=submit]');
  await page.waitForFunction(() => location.pathname === '/studio' && new URLSearchParams(location.search).get('story')?.startsWith('local-'));
  const result = await page.evaluate(async () => {
    const { example } = await import('/src/stages/galgame/agent.ts');
    const { stageBinding } = await import('/src/stages/registry.ts');
    const { artifactRef } = await import('/src/director/artifactProtocol.ts');
    const { getProject, listEpisodes, listChats, reviewedCandidate, updateChat, addProjectFiles } = await import('/src/studio/projectStore.ts');
    const { saveArtifact, readArtifact, listArtifacts } = await import('/src/studio/artifactStore.ts');
    const { persistCandidate, persistTrial } = await import('/src/studio/productionArtifacts.ts');
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const { completeStageCheck } = await import('/src/director/scriptDelivery.ts');
    const { locateBeat, checkBeatResult } = await import('/src/director/beatRevision.ts');
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    const id = () => crypto.randomUUID();
    const projectId = new URLSearchParams(location.search).get('story');
    const project = await getProject(projectId), [episode] = await listEpisodes(projectId), [chat] = await listChats(projectId);
    assert(project.stageId === 'galgame' && episode.stageId === project.stageId, 'Project did not inherit the selection');
    const binding = stageBinding(project.stageId), framing = { preset: '16:9', stageScale: 'large' };
    const scope = { projectId, episodeId: episode.id, chatId: chat.id, runId: id(), taskId: id(), actor: 'writer' };
    const save = async (actor, kind, body) => artifactRef(await saveArtifact({ ...scope, actor, taskId: id() }, { kind, summary: '寄存的明天', body, idempotencyKey: id() }));
    const beat = { visualIntent: '留白', screenAction: '看向站台', emotion: '期待', subtext: '等了很久', pacing: '停一拍', triggers: [] };
    const draft = { title: '寄存的明天', scenes: [{ id: 'Scene 01', title: '归还', timeAnchor: '黄昏', objective: '相遇', hook: '归期', beats: [
      { ...beat, id: 'Beat 01', requires: ['image', 'audio'], dialogue: [{ characterId: 'narrator', delivery: 'narration', text: '寄存柜里，只剩一张明天的票。' }] },
      { ...beat, id: 'Beat 02', requires: ['image', 'sound_effect'], dialogue: [{ characterId: 'lu', delivery: 'spoken', text: '那就明天见。' }] },
    ] }] };
    const manuscript = await save('writer', 'manuscript', draft);
    const board = await save('cinematographer', 'storyboard', { manuscript, execution: { ...binding, framing, seed: 0 }, scenes: [{ sceneId: 'Scene 01',
      initialLayout: { background: 'station.night', cast: [], reservedAreas: [] }, beats: draft.scenes[0].beats.map(b => ({ beatId: b.id, movement: '缓慢推近', anchors: ['dialogue'],
        camera: { focus: 'dialogue', scale: 1, durationMs: 0, resetAt: '场末' }, subtitlePolicy: 'none', subtitleRegions: [], assets: [] })) }] });
    const audio = await save('sound_designer', 'audio_cue', { manuscript, capabilityVersion: binding.capabilityVersion, silence: [], cues: [{
      id: id(), beat: { sceneId: 'Scene 01', beatId: 'Beat 01' }, trackId: 'bgm', source: { kind: 'builtin', soundId: 'piano' }, triggerEventId: 'music', offsetMs: 0,
      action: 'play', volume: .5, durationMs: 0, loop: true, intent: '音乐延续到场末' }] });
    const file = new File([await (await fetch('/galgame/last-train/station.webp')).blob()], 'station.webp', { type: 'image/webp' });
    const [media] = await addProjectFiles(projectId, [file]);
    const script = example.replace('"op":"work"', `"op":"work","assets":{"hall":{"type":"image","src":"asset:${media.id}"}}`).replace('"asset":"station.night"', '"asset":"hall"');
    const context = { ...framing, library: new Map([[media.id, media]]), baseUrl: null, manuscript: draft };
    const run = (script, extras = {}, ctx = context) => checkStagePlayback({ stageBinding: binding, checkId: id(), script, ...extras }, ctx, AbortSignal.timeout(18000));
    const missing = await run(script, {}, { ...context, library: new Map() });
    const [recording] = await addProjectFiles(projectId, [new File([await (await fetch('/galgame/last-train/piano.mp3')).blob()], 'fixture.mp3', { type: 'audio/mpeg' })]);
    const voiced = script.replace('"assets":{', `"assets":{"recording":{"type":"audio","src":"asset:${recording.id}"},`)
      .replace('"id":"intro"', '"id":"intro","voice":"recording","durationMs":2000');
    const tooShort = await run(voiced, {}, { ...context, library: new Map([...context.library, [recording.id, recording]]) });
    assert(tooShort.status === 'failed' && tooShort.failedAtLine === 6 && tooShort.issues[0].message.includes('至少需要'), JSON.stringify(tooShort).slice(0, 400));
    const overflow = await run(script.replace('寄存柜里，只剩一张明天的票。', '太长'.repeat(299)));
    assert(overflow.status === 'failed' && overflow.failedAtLine === 6, JSON.stringify(overflow).slice(0, 400));
    assert(missing.status === 'failed' && missing.issues[0].code === 'asset', 'Missing asset accepted');
    const check = async (script, actor, parent) => {
      const checkId = id(), ctx = { ...scope, taskId: id(), actor };
      const deps = [board, audio, (await listArtifacts(projectId)).find(a => a.ref.id === `asset:${media.id}`).ref, ...parent ? [parent] : []];
      const candidate = await persistCandidate(ctx, script, checkId, framing, manuscript, deps, episode.revision);
      const report = await run(script, { checkId, mode: parent ? 'playback' : 'validation' });
      assert(completeStageCheck(script, report), JSON.stringify(report).slice(0, 1300));
      assert(!JSON.stringify(report).includes('blob:'), 'Leaked object URL');
      assert(report.evidence.steps.filter(s => s.op === 'say' && s.visibleText.length).length === 2, 'Missing measured dialogue');
      const artifacts = await persistTrial(ctx, script, checkId, report, manuscript, deps, candidate);
      const proposal = { ...reviewedCandidate(episode, { checkId, script, framing, report, artifacts }), roughCut: true };
      const message = { id: id(), role: 'assistant', member: 'director', text: '请审阅粗剪', createdAt: Date.now(), proposal };
      await updateChat(projectId, chat.id, stored => ({ ...stored, messages: [...stored.messages, message] }));
      return { proposal, messageId: message.id, world: report.evidence.sceneStates.at(-1).world, candidate, report };
    };
    const first = await check(script, 'director');
    const parent = await readArtifact(scope, first.candidate);
    const range = locateBeat(parent.body, '请修改粗剪 V1 的 Scene 01 / Beat 02 · 节点 promise，句尾多停半秒');
    const next = script.replace('"id":"promise"', '"id":"promise","holdMs":500');
    assert(checkBeatResult(script, next, range).changes.length === 1, 'Wrong local change');
    const rejected = await persistTrial({ ...scope, actor: 'script_engineer' }, next, id(), first.report, manuscript).then(() => false, () => true);
    assert(rejected, 'Accepted stale evidence');
    const partial = await run(next, { throughLine: 6 });
    assert(partial.status === 'passed' && !completeStageCheck(next, partial), JSON.stringify(partial).slice(0, 400));
    const second = await check(next, 'script_engineer', first.candidate);
    assert(first.world.durationMs + 500 === second.world.durationMs && first.world.cutDigest !== second.world.cutDigest, 'Timing edit did not invalidate the timeline');
    assert((await listEpisodes(projectId))[0].script === '', 'Preview applied without confirmation');
    return { projectId, chatId: chat.id, episodeId: episode.id, messageId: second.messageId, durations: [first.world.durationMs, second.world.durationMs], script: next };
  });
  console.log('Trial versions', result.durations);
  const empty = await page.evaluate(async ({ projectId, episodeId }) => {
    const store = await import('/src/studio/projectStore.ts');
    return (await store.createChat(projectId, episodeId)).id;
  }, result);
  await page.goto(`${origin}studio?story=${result.projectId}&chat=${empty}`);
  await page.waitForSelector('[aria-label="本集作品"]', { visible: true });
  assert.equal(await page.$('.creation-film'), null);
  await page.click('[aria-label="本集作品"]');
  await click('粗剪 V2');
  await page.waitForSelector(`[data-message-id="${result.messageId}"]:focus`);
  assert.equal(new URL(page.url()).searchParams.get('chat'), result.chatId);
  await page.waitForSelector('[aria-label="在对话中播放粗剪 V2"]');
  assert.equal(await page.$('.creation-frame iframe'), null);
  await page.click('[aria-label="在对话中播放粗剪 V2"]');
  await page.waitForSelector('[aria-label="暂停粗剪"]');
  await page.click('[aria-label="暂停粗剪"]');
  await page.$eval('.creation-frame iframe', frame => frame.contentWindow.__SIM_DIRECTOR__.seek(3000));
  await page.waitForFunction(() => document.querySelector('.creation-actions [title*="promise"]'));
  await click('对比 V1');
  await page.waitForFunction(() => document.querySelector('[data-version="1"] [aria-label="对话粗剪时间"]')?.getAttribute('aria-valuenow') === '3000');
  assert.equal(await page.$$eval('.creation-frame iframe', rows => rows.length), 1);
  await page.type('.studio-composer textarea', '保留我的草稿');
  await click('改这里');
  await page.waitForSelector('.creation-quote');
  assert.match(await page.$eval('.creation-quote', el => el.textContent), /粗剪 V1/);
  assert.equal(await page.$eval('.studio-composer textarea', el => el.value), '保留我的草稿');
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'inline-cut.png') });
  await page.click('[aria-label="移除修改位置"]');
  await click('回到 V2');
  await page.waitForSelector('[data-version="2"] [aria-label="对话粗剪时间"]');
  await click('播放粗剪 v2');
  await page.waitForFunction(() => !document.querySelector('.creation-frame iframe'));
  await page.waitForSelector('[aria-label="粗剪时间"]');
  await page.waitForFunction(() => document.querySelector('.studio-step-counter')?.textContent.includes('00:03.00'));
  await page.click('.studio-transport .studio-primary');
  await page.waitForFunction(() => document.querySelector('iframe[title="Galgame 舞台预览"]')?.contentWindow.playingTracks.some(src => src.endsWith('piano.mp3')));
  const bar = await page.$('.studio-cut-slider');
  const rect = await bar.boundingBox();
  await page.mouse.click(rect.x + rect.width * .6, rect.y + rect.height / 2);
  await page.waitForFunction(() => document.querySelector('.studio-step-counter')?.textContent.includes('00:02.') || document.querySelector('.studio-step-counter')?.textContent.includes('00:03.'));
  await click('暂停');
  const getApi = () => page.frames().find(frame => frame.url().endsWith('/stage/galgame'));
  await getApi().evaluate(() => window.__SIM_DIRECTOR__.seek(3000));
  await page.waitForFunction(() => document.querySelector('.studio-cut-actions')?.textContent.includes('promise'));
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'studio-cut.png') });
  await page.click('[aria-label="同一时间比较版本"]');
  await page.waitForSelector('[role=option]');
  const option = await page.waitForFunction(() => [...document.querySelectorAll('[role=option]')].find(el => el.textContent.includes('V1')));
  await option.asElement().click();
  await page.waitForFunction(() => document.querySelector('.studio-cut-actions button')?.textContent.includes('V1') && document.querySelector('.studio-step-counter')?.textContent.includes('00:03.00'));
  const monitor = await page.$('#studio-viewer iframe');
  await page.click('.creation-focus');
  await page.waitForSelector('.studio[data-focus-stage]');
  assert.equal(await page.$eval('.studio-outline', el => el.getClientRects().length), 0);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-outline', { visible: true });
  assert.ok(await monitor.evaluate(frame => frame === document.querySelector('#studio-viewer iframe')));
  assert.match(await page.$eval('.studio-step-counter', el => el.textContent), /00:03\.00/);
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const width = document.querySelector('.studio-cut-actions')?.getBoundingClientRect().width;
    return width > 0 && width < 400 && document.querySelector('.studio-cut-actions button')?.getBoundingClientRect().width > 0;
  });
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'studio-vertical.png') });
  const clipped = await page.evaluate(() => [...document.querySelectorAll('.studio-cut-actions button,.studio-transport button')].flatMap(el => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0 ? [] : [[el.getAttribute('aria-label') || el.innerText, r.toJSON()]];
  }));
  assert.deepEqual(clipped, [], 'Mobile controls outside viewport ' + JSON.stringify(clipped));
  await click('让导演改这里');
  await page.waitForFunction(() => document.querySelector('.creation-quote')?.title.includes('节点 promise'));
  await page.evaluate(async ({ projectId, chatId }) => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    const chat = await getChat(projectId, chatId);
    if (chat.messages.length !== 2) throw Error('Auto-sent edit');
  }, result);
  await page.setViewport({ width: 1440, height: 900 });
  const apply = async () => {
    const button = await page.waitForFunction(() => [...document.querySelectorAll('.studio-proposal button')].filter(b => !b.disabled && b.textContent.includes('应用到本集剧本')).at(-1));
    // Verify the button is exposed, then activate by keyboard so a late chat scroll cannot redirect the click.
    await page.waitForFunction(async el => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const before = el.getBoundingClientRect();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return r.top === before.top && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }, {}, button);
    await button.asElement().press('Enter');
    await page.waitForFunction(() => document.body.innerText.includes('已应用到本集剧本'));
  };
  await apply();
  await page.reload();
  await page.waitForFunction(() => document.body.innerText.includes('已应用到本集剧本'));
  const restored = await page.evaluate(async projectId => (await (await import('/src/studio/projectStore.ts')).listEpisodes(projectId))[0], result.projectId);
  assert.equal(restored.script, result.script);
  assert.equal(restored.stageId, 'galgame');
  assert.equal(restored.revision, 1);
  if (video) await video.manualExport(page, temp, { ...result, manuscriptId: restored.scriptManuscriptId });
  scriptSource = await page.evaluate(async () => (await import('/src/stages/galgame/agent.ts')).example);
  for (const solo of [true, false]) {
    const project = await page.evaluate(async solo => {
      const store = await import('/src/studio/projectStore.ts');
      const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
      const { selectedRoleTools } = await import('/src/director/capabilities.ts');
      const id = `local-${crypto.randomUUID()}`;
      await store.createProject({ stageId: 'galgame', id, title: '寄存的明天', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
      const [chat] = await store.listChats(id);
      if (solo) localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ director: { toolIds: selectedRoleTools('director').filter(id => id !== 'delegate_to_member') } }));
      else localStorage.removeItem(ROLE_SETTINGS_KEY);
      return { id, chat: chat.id };
    }, solo);
    await page.goto(`${origin}studio?story=${project.id}&chat=${project.chat}`);
    const send = async text => {
      await page.waitForSelector('.studio-composer textarea');
      await page.type('.studio-composer textarea', text);
      await page.click('button[aria-label="发送消息"]');
    };
    await send(`${solo ? '独立试片' : '团队试片'}。寄存柜里，只剩一张明天的票。陆遥轻声说，那就明天见。请照这个拍出来。`);
    await page.waitForSelector('.studio-proposal');
    assert.ok(calls.includes(solo ? 'solo' : 'team'), calls.join());
    if (!solo) {
      await click('播放粗剪 v1');
      await page.waitForSelector('[aria-label="粗剪时间"]');
      assert.equal(reviewWaiting, true, 'Expected a playable cut before reviewer response');
      releaseReview();
      await click('暂停');
      await getApi().evaluate(() => window.__SIM_DIRECTOR__.seek(3100));
      await page.waitForFunction(() => document.querySelector('.studio-cut-actions')?.textContent.includes('promise'));
      await click('让导演改这里');
      await page.waitForFunction(() => document.querySelector('.creation-quote')?.title.includes('节点 promise'));
      await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
      await send('这句说完多停半秒。');
      await page.waitForFunction(() => document.body.innerText.includes('播放粗剪 v2'));
      const sent = await page.$$eval('.studio-thread [data-chat-message="user"]', rows => rows.at(-1).textContent);
      assert.match(sent, /粗剪 V1[\s\S]*节点 promise[\s\S]*这句说完多停半秒/);
      assert.equal(await page.$('.creation-quote'), null);
      const versions = await page.evaluate(async ({ id, chat }) => {
        const store = await import('/src/studio/projectStore.ts');
        return (await store.getChat(id, chat)).messages.filter(m => m.proposal?.roughCut).map(m => m.proposal.script);
      }, project);
      assert.deepEqual(versions, [scriptSource, scriptSource.replace('"id":"promise"', '"id":"promise","holdMs":500')]);
      await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
      await apply();
      await page.reload();
      await page.waitForFunction(() => document.body.innerText.includes('已应用到本集剧本'));
      if (video) await video.chatExport(page, temp, send, project.id, result.durations[1]);
      await send('请修改粗剪 V2 的 Scene 01 / Beat 02 · 节点 promise，这句说完再多停半秒。');
      await page.waitForFunction(() => document.body.innerText.includes('播放粗剪 v3'));
      if (video) {
        await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
        await send('请导出本集粗剪 V3 的 MP4。');
        await page.waitForFunction(() => document.body.innerText.includes('请先应用目标版本') && !document.querySelector('button[aria-label="停止回复"]'));
        await send('请导出本集粗剪 V3 的 WAV。');
        await page.waitForFunction(() => document.querySelector('[aria-label="WAV 导出"] [role=alert]')?.textContent.includes('请先应用目标版本'));
      }
      await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
      await apply();
      await page.waitForFunction(() => document.body.innerText.includes('应用时快照'));
      await page.reload();
      await page.waitForFunction(() => document.body.innerText.includes('已应用到本集剧本'));
      const titles = await page.$$eval('.studio-proposal-head strong', rows => rows.map(row => row.textContent));
      assert.equal(titles.filter(title => title.startsWith('应用时快照')).length, 1);
      assert.equal(titles.filter(title => title.startsWith('本集剧本')).length, 1);
    }
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  }
  if (video) {
    assert.equal(calls.filter(name => name === 'export_mp4').length, 2);
    assert.equal(calls.filter(name => name === 'export_wav').length, 3);
    assert.ok(calls.includes('adaptation'));
    await video.checkSignals(page, temp);
  }
  console.log('Local model tool calls', calls);
  assert.deepEqual(errors, []);
  console.log('Galgame production, two trials, scoped revision, comparison, composer and application passed');
} catch (error) {
  console.log('Tool calls', calls);
  const failed = (await browser?.pages())?.at(-1);
  if (failed) console.log(await failed.evaluate(() => ({ text: document.body.innerText.slice(-620), diagnostics: [...document.querySelectorAll('[role=alert],[role=status]')].map(el=>el.innerText).slice(-6) })));
  throw error;
} finally {
  releaseReview(); provider.close();
  await browser?.close(); await server.close(); await rm(temp, { recursive: true, force: true });
}
