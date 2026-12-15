import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';
import { manuscriptBody } from '../../server/fixtures/productionContracts.mjs';

const notes = '林在第 1 集使用旧号。第 2 集要回收旧号上线的伏笔。';
const episode = { title: '下一集', summary: '回收旧号伏笔', expectedNumber: 2, templateEpisodeNumber: 1 };
const steps = [
  ['inspect_workspace', {}, output => {
    assert.equal(output.nextEpisodeNumber, 2);
    assert.equal(output.projectBible.revision, 0);
  }],
  ['configure_member', { member: 'writer', addTools: ['propose_manuscript', 'web_search'] }, output => {
    assert.equal(output.issues[0].code, 'PERMISSION_DENIED');
    assert.deepEqual(output.issues[0].path, ['addTools', 0]);
  }],
  ['configure_member', { member: 'writer', addTools: ['web_search'] }, output => {
    assert.ok(output.toolIds.includes('web_search'));
    assert.ok(!output.toolIds.includes('propose_manuscript'));
  }],
  ['read_episode', { episodeNumber: 1, view: 'manuscript', scene: 'Scene 01' }, output => {
    assert.equal(output.status, 'approved');
    assert.match(output.text, /旧号上线/);
  }],
  ['read_episode', { episodeNumber: 1, view: 'script', scene: 'Scene 01 深夜' }, output => {
    assert.equal(output.status, 'saved');
    assert.match(output.text, /2: .*"wait"/);
  }],
  ['create_episode', episode, output => {
    assert.equal(output.number, 2);
    assert.equal(output.title, episode.title);
  }],
  ['create_episode', episode, output => assert.equal(output.number, 2)],
  ['create_episode', { title: '跳过集号', expectedNumber: 5 }, output => assert.match(output.error, /当前可新建的是第 3 集/)],
  ['read_episode', { episodeNumber: 5, view: 'script' }, output => assert.equal(output.issues[0].code, 'SCOPE_MISMATCH')],
  ['save_project_resource', { title: '旧号上线', text: '第二集从旧号的最后上线记录继续。' }, output => assert.equal(output.kind, 'note')],
  ['save_project_resource', { title: '参考页', url: 'https://example.com/research' }, output => assert.equal(output.kind, 'research')],
  ['propose_project_bible', { baseRevision: 0, text: notes }, output => assert.equal(output.status, 'approval-required')],
  ['propose_project_bible', { baseRevision: 0, text: '用过时提案替换全剧设定。' }, output => assert.equal(output.status, 'approval-required')],
];
const followup = [
  ['inspect_workspace', {}, output => {
    assert.equal(output.projectBible.revision, 1);
    assert.equal(output.currentEpisode, 2);
  }],
  ['search_project_resources', { query: '上线记录' }, output => assert.equal(output.results[0].type, 'note')],
  ['read_episode', { episodeNumber: 1, view: 'progress' }, output => {
    assert.ok(output.approvedManuscript);
    assert.equal(output.hasSavedScript, true);
    assert.ok(output.latestRun?.stage);
  }],
  ['read_episode', { episodeNumber: 2, view: 'publication' }, output => {
    assert.equal(output.replayReady, false);
    assert.match(output.replayError, /添加.*剧本/);
  }],
  ['read_episode', { episodeNumber: 1, view: 'publication' }, output => {
    assert.equal(output.replayReady, true);
    assert.equal(output.savedScriptChecked, false);
  }],
  ['read_episode', { episodeNumber: 2, view: 'manuscript' }, output => assert.equal(output.status, 'no_approved_manuscript')],
];
let providerError;
let modelRequests = 0;
const provider = createServer(async (request, response) => {
  try {
    modelRequests++;
    let raw = '';
    for await (const part of request) raw += part;
    const { messages, tools } = JSON.parse(raw);
    const plan = messages.some(message => message.role === 'user' && String(message.content).includes('SERIES_FOLLOWUP')) ? followup : steps;
    const index = messages.filter(message => message.role === 'tool').length;
    if (plan === followup) assert.match(messages.filter(message => message.role === 'system').map(message => message.content).join('\n'), /回收旧号上线的伏笔/);
    const last = messages.at(-1);
    if (index) {
      assert.equal(last.role, 'tool', '仅查询剧本时不应被要求另行制作提案');
      plan[index - 1][2](JSON.parse(last.content));
    }
    const [name, parameters] = plan[index] ?? [];
    if (name) assert.ok(tools.some(tool => tool.function.name === name), name);
    const delta = name
      ? { tool_calls: [{ index: 0, id: `call-${index}`, type: 'function', function: { name, arguments: JSON.stringify(parameters) } }] }
      : { content: '工作区检查完成。' };
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: name ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`);
  } catch (error) {
    providerError = error;
    response.writeHead(422).end(String(error));
  }
});
provider.listen(0, '127.0.0.1');
await once(provider, 'listening');
const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const directory = await mkdtemp(join(tmpdir(), 'lucid-series-smoke-'));
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: directory, DIRECTOR_AI_MODEL: 'series-fixture', DIRECTOR_AI_PROTOCOL: 'chat-completions',
    DIRECTOR_AI_CONTEXT_WINDOW: '128000', DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
vite.stdout.on('data', data => { logs += data; });
vite.stderr.on('data', data => { logs += data; });
let browser;
try {
  const readyUntil = Date.now() + 15_000;
  while (!await fetch(origin + '/api/director/agent/config').then(res => res.ok).catch(() => false)) {
    if (Date.now() > readyUntil || vite.exitCode !== null) throw new Error('导演服务未启动');
    await delay(100);
  }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    headless: true, pipe: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  async function measurePageFrames() {
    const frames = [];
    for (const width of [1920, 1080, 390]) {
      await page.setViewport({ width, height: 560 });
      await page.waitForSelector(width === 390 ? '.studio-mobile-title' : '.studio-sidebar', { visible: true });
      const frame = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const scroll = document.querySelector('.studio-page-scroll');
        const title = box('.studio-page-heading h1');
        const actionSelector = '.studio-page-heading .studio-page-action, .studio-page-heading .studio-page-search';
        const action = box(actionSelector);
        const content = box('.studio-project-hero, .studio-model-layout, .studio-episode-layout, .studio-skill-layout, .studio-tool-layout, .studio-library');
        if (document.querySelector('.studio-page-frame[data-diffuse]') && !getComputedStyle(scroll).maskImage.includes('radial-gradient')) {
          throw new Error('内容应在固定页头下方渐隐');
        }
        const mobile = document.querySelector('.studio-mobile-title');
        if (mobile) {
          if (title.width > 1 || mobile.textContent !== document.querySelector('.studio-page-heading h1').textContent) {
            throw new Error('移动端应仅在导航栏显示页面标题');
          }
          if (document.querySelector('.studio-model-layout[data-empty="true"]') && box('.studio-model-services').top >= box('.studio-model-crew').top) {
            throw new Error('未配置模型时应优先显示快捷添加');
          }
        } else if (Math.abs(title.left - content.left) > 1) throw new Error('标题与内容左边距不一致');
        scroll.scrollTop = scroll.scrollHeight;
        const fixed = box(actionSelector).top === action.top;
        scroll.scrollTop = 0;
        return { fixed, overflow: scroll.scrollWidth > scroll.clientWidth, aligned: Math.abs(action.right - content.right) <= 1,
          position: [title.x, title.y, action.right, action.top, action.height, content.top] };
      });
      assert.ok(frame.fixed && !frame.overflow && frame.aligned, JSON.stringify({ width, frame }));
      frames.push(frame.position);
    }
    await page.setViewport({ width: 1280, height: 950 });
    return frames;
  }

  await page.goto(origin + '/studio/settings');
  await page.waitForSelector('.studio-provider-presets button:not(:disabled)');
  const modelFrames = await measurePageFrames();
  await page.evaluate(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      if (url !== '/api/director/agent/models') return fetch(url, options);
      const { apiKey } = JSON.parse(options.body);
      const id = apiKey === 'fixture-a' ? 'demo-one' : apiKey === 'fixture-b' ? 'demo-two' : 'wrong-key';
      return Response.json({ models: [{ id }, { id: 'other' }] });
    };
    [...document.querySelectorAll('.studio-provider-presets button')].find(button => button.textContent.includes('APIMart')).click();
  });
  const keyField = '#director-model-key';
  const loadModels = '.studio-model-dialog .studio-key-field > button';
  const catalogState = () => page.evaluate(() => [
    document.querySelector('#director-model-key').value, document.querySelector('#director-model-id').value,
    document.querySelector('#director-context-window').value, document.querySelector('.studio-catalog-search input')?.value,
    document.querySelector('.studio-catalog-info')?.textContent,
  ]);
  await page.waitForSelector(keyField);
  await page.type(keyField, 'fixture-a');
  await page.click(loadModels);
  const firstModel = '.studio-catalog-results button[title="demo-one"]';
  await page.waitForSelector(firstModel);
  await page.click(firstModel);
  await page.type('#director-context-window', '8192');
  await page.type('.studio-catalog-search input', 'demo');
  const expected = ['fixture-a', 'demo-one', '8192', 'demo', '1 / 2 个模型'];
  assert.deepEqual(await catalogState(), expected);
  await page.focus(keyField);
  // Exercise the browser's autofill pseudo-class even for a trusted input event.
  const devtools = await page.createCDPSession();
  await devtools.send('DOM.enable');
  await devtools.send('CSS.enable');
  const { root } = await devtools.send('DOM.getDocument');
  const { nodeId } = await devtools.send('DOM.querySelector', { nodeId: root.nodeId, selector: keyField });
  await devtools.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['autofill'] });
  await page.keyboard.sendCharacter('unwanted-fill');
  await devtools.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  await devtools.detach();
  assert.deepEqual(await catalogState(), expected);
  await page.evaluate(() => {
    // Simulate an extension replacing the focused key and the adjacent model ID together.
    for (const id of ['director-model-key', 'director-model-id']) {
      const field = document.getElementById(id);
      field.value = 'unwanted-fill';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  assert.deepEqual(await catalogState(), expected);
  await page.$eval(keyField, input => input.select());
  await page.keyboard.sendCharacter('fixture-b');
  assert.deepEqual(await catalogState(), ['fixture-b', 'demo-one', '8192', 'demo', '1 / 2 个模型 · 密钥已更改，请重新拉取列表']);
  await page.click(loadModels);
  await page.waitForSelector('.studio-catalog-results button[title="demo-two"]');
  assert.deepEqual(await catalogState(), ['fixture-b', ...expected.slice(1)]);
  await page.click('#director-model-provider');
  await page.waitForSelector('[role="option"]');
  await page.$$eval('[role="option"]', options => options.find(item => item.textContent.includes('AIHubMix')).click());
  await page.waitForSelector('.studio-model-catalog', { hidden: true });
  assert.equal(await page.$eval(keyField, input => input.value), '');
  await page.goto(origin + '/studio/skills');
  await page.waitForSelector('.studio-skill-select');
  assert.deepEqual(await measurePageFrames(), modelFrames, '技能页的标题、操作和内容起点应对齐');
  await page.type('.studio-skill-list input', '人物对白');
  await page.click('.studio-skill-select::-p-text(人物对白)');
  await page.waitForSelector('.studio-skill-detail h2::-p-text(人物对白)');
  await page.goto(origin + '/studio/tools');
  await page.waitForSelector('.studio-service-card');
  assert.deepEqual(await measurePageFrames(), modelFrames, '工具页搜索框应与其他页的主操作对齐');
  await page.type('.studio-page-search input', 'generate_speech');
  await page.waitForFunction(() => document.querySelectorAll('.studio-service-card').length === 1);
  assert.match(await page.$eval('.studio-service-card', el => el.innerText), /Fish Audio/);
  await page.click('button[aria-label="清空搜索"]');
  const configureService = '.studio-service-card:first-child .studio-capability-footer button:not(:disabled)';
  await page.waitForSelector(configureService);
  await page.click(configureService);
  await page.waitForSelector('#studio-service-key');
  await page.$eval('#studio-service-key', input => { input.value = 'silent-fill'; });
  await page.type('#studio-service-key', 'manual');
  assert.equal(await page.$eval('#studio-service-key', input => input.value), 'manual');
  console.log('PASS: model settings ignore autofill and retain filtered results while changing a key.');

  await page.goto(origin + '/studio');
  await page.waitForSelector('.studio-composer textarea');
  const project = await page.evaluate(async body => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-series-workspace';
    const script = '// ===== Scene 01 深夜 =====\n{"op":"wait","ms":100}\n';
    await store.createProject({ stageId: 'win7', id, title: '系列测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script });
    const [episode] = await store.listEpisodes(id);
    const [chat] = await store.listChats(id);
    const author = crypto.randomUUID();
    await store.updateEpisode(id, episode.id, row => ({ ...row, framing: { preset: '9:16', stageScale: 'normal' } }));
    await store.updateChat(id, chat.id, row => ({ ...row, members: ['writer'],
      messages: [{ id: author, role: 'assistant', member: 'director', text: '第一集原稿' }] }));
    const resource = await store.saveAgentManuscript(id, chat.id, author, crypto.randomUUID(), { ...body, idempotencyKey: crypto.randomUUID() });
    await store.selectEpisodeManuscript(id, episode.id, resource.id);
    return { id, episodeId: episode.id, chatId: chat.id };
  }, manuscriptBody);
  await page.goto(`${origin}/studio?story=${project.id}&chat=${project.chatId}`);
  async function send(text) {
    await page.waitForSelector('.studio-composer textarea');
    await page.type('.studio-composer textarea', text);
    await page.click('button[aria-label="发送消息"]');
    await page.waitForFunction(() => document.body.innerText.includes('工作区检查完成。'));
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
    if (providerError) throw providerError;
  }
  await send('检查成员授权，读第一集定稿和剧本，按第一集模板新建第二集，保存参考资料并提议全剧设定。');
  const bible = 'section[aria-label="全剧设定提案"]';
  const link = 'button::-p-text(打开第 2 集)';
  await page.waitForSelector(bible);
  assert.equal(await page.$eval(bible, el => el.textContent.includes('回收旧号上线的伏笔')), true);
  assert.equal(await page.evaluate(async id => Boolean((await (await import('/src/studio/projectStore.ts')).getProject(id)).continuity), project.id), false);
  await page.reload();
  await page.waitForSelector(bible);
  assert.equal((await page.$$(link)).length, 1);
  if (process.env.SERIES_SCREENSHOT_DIR) {
    await mkdir(process.env.SERIES_SCREENSHOT_DIR, { recursive: true });
    const proposal = await page.$(bible);
    await proposal.screenshot({ path: join(process.env.SERIES_SCREENSHOT_DIR, 'series-approval.png') });
  }
  await page.click(`${bible} button`);
  await page.waitForFunction(() => document.body.innerText.includes('全剧设定已更新'));
  await page.waitForFunction(() => document.querySelector('section[aria-label="全剧设定提案"] button')?.disabled);
  await page.click(`${bible} button:nth-of-type(2)`);
  await page.waitForFunction(() => document.body.innerText.includes('已拒绝全剧设定提案'));
  await page.click(link);
  await page.waitForFunction(previous => new URL(location.href).searchParams.get('chat') !== previous, {}, project.chatId);

  const stored = await page.evaluate(async id => {
    const store = await import('/src/studio/projectStore.ts');
    const episodes = await store.listEpisodes(id);
    const episode = episodes.find(row => row.number === 2);
    const chat = (await store.listChats(id)).find(row => row.episodeId === episode.id);
    return { count: episodes.length, script: episode.script, framing: episode.framing, tools: chat.memberSettings.writer.toolIds,
      messages: chat.messages.length, notes: (await store.getProject(id)).continuity.text, kinds: (await store.listResources(id)).map(row => row.kind).sort() };
  }, project.id);
  assert.deepEqual(stored, { count: 2, script: '', framing: { preset: '9:16', stageScale: 'normal' },
    tools: ['read_artifact', 'read_script', 'list_assets', 'save_manuscript', 'read_episode', 'search_project_resources', 'web_search'], messages: 0, notes, kinds: ['manuscript', 'note', 'research'] });
  await send('SERIES_FOLLOWUP 请查看上集制作进度、这集的发布准备，以及项目资料里的旧号。');

  const manual = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-manual-publication';
    await store.createProject({ stageId: 'win7', id, title: '手工剧本发布', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
    const [episode] = await store.listEpisodes(id);
    const [chat] = await store.listChats(id);
    const cover = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    await store.addProjectFiles(id, [new File([cover], '夜景封面.jpg', { type: 'image/jpeg' })]);
    await store.updateEpisode(id, episode.id, stored => ({ ...stored, script: '{"op":"scene","phase":"desktop"}\n{"op":"wait","ms":100}',
      framing: { preset: '9:16', stageScale: 'normal' }, revision: 1 }));
    return { id, chatId: chat.id };
  });
  await page.goto(`${origin}/studio?story=${manual.id}&chat=${manual.chatId}`);
  const requests = [];
  page.on('request', request => { if (request.method() === 'POST') requests.push(new URL(request.url()).pathname); });
  const beforePublication = modelRequests;
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', '请用已保存的 JSONL 直接发布本集，不用导出 MP4。');
  await page.click('button[aria-label="发送消息"]');
  const publishLink = 'button::-p-text(打开第 1 集发布设置)';
  await page.waitForSelector(publishLink);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(modelRequests, beforePublication, 'A direct publication should not run the creation model');
  assert.equal((await fetch(`${origin}/api/works/${manual.id}`)).status, 404);
  await page.reload();
  await page.waitForSelector(publishLink);
  await page.click(publishLink);
  const dialog = '[role="dialog"].studio-publish-dialog';
  const publish = `${dialog} button::-p-text(确认公开发布)`;
  await page.waitForSelector(publish);
  await page.waitForFunction(() => !document.querySelector('#publish-title-font').disabled);
  await page.click('#publish-title-font');
  await page.waitForSelector('[role="option"]::-p-text(宋体)');
  await page.click('[role="option"]::-p-text(宋体)');
  await page.waitForSelector('[role="listbox"]', { hidden: true });
  assert.equal(await page.$eval('.studio-publication-title-preview', element => element.dataset.titleFont), 'serif');
  await page.click('button[aria-label="从素材库选择封面"]');
  await page.waitForSelector('.studio-publication-picker button[title="夜景封面.jpg"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('button[aria-label="从素材库选择封面"]:focus');
  const desktop = page.viewport();
  await page.setViewport({ width: 320, height: 690 });
  await page.click('button[aria-label="从素材库选择封面"]');
  await page.waitForFunction(() => {
    const panel = document.querySelector('.studio-publication-picker')?.getBoundingClientRect();
    const form = document.querySelector('.studio-publish-form').getBoundingClientRect();
    return panel && panel.top >= form.top && panel.bottom <= form.bottom;
  });
  await page.waitForFunction(() => document.querySelector('.studio-publish-form').clientWidth <= 320);
  assert.ok(await page.$eval('.studio-publish-form', form => form.scrollWidth <= form.clientWidth + 1), 'Cover picker overflows on mobile');
  await page.setViewport(desktop);
  await page.click('.studio-publication-picker button[title="夜景封面.jpg"]');
  await page.waitForSelector('.studio-publication-cover-crop');
  if (process.env.SERIES_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SERIES_SCREENSHOT_DIR, 'jsonl-publication.png') });
  await page.click(publish);
  await page.waitForSelector(`${dialog} a::-p-text(查看发布页面)`);
  const response = await fetch(`${origin}/api/works/${manual.id}`);
  assert.equal(response.status, 200);
  const [released] = (await response.json()).episodes;
  assert.equal(released.titleFont, 'serif');
  assert.match(released.coverUrl, /^\/api\/works\/media\//);
  assert.equal((await fetch(origin + released.coverUrl)).status, 200);
  assert.match(released.replayUrl, /^\/replay\//);
  assert.equal(released.videoUrl, undefined);
  assert.equal(requests.filter(path => path === '/api/director/publish').length, 1);
  assert.equal(requests.some(path => path.startsWith('/api/director/export')), false);
  await page.goto(`${origin}/works/${manual.id}`);
  await page.waitForSelector('#cinema-detail-title [data-title-font="serif"]');
  assert.match(await page.$eval('#cinema-detail-title', element => element.textContent), /手工剧本发布/);
  await page.goto(`${origin}/studio?story=${manual.id}&chat=${manual.chatId}`);
  await page.waitForSelector(publishLink);
  await page.click(publishLink);
  const update = `${dialog} button::-p-text(确认更新)`;
  await page.waitForSelector(update);
  await page.click('#publish-title-font');
  await page.click('[role="option"]::-p-text(等宽)');
  await page.waitForSelector('[role="listbox"]', { hidden: true });
  assert.equal(await page.$eval('.studio-publication-title-preview', element => element.dataset.titleFont), 'mono');
  await page.click(update);
  await page.waitForSelector(`${dialog} a::-p-text(查看发布页面)`);
  const [revised] = (await (await fetch(`${origin}/api/works/${manual.id}`)).json()).episodes;
  assert.equal(revised.titleFont, 'mono');
  assert.match(revised.coverUrl, /^\/api\/works\/media\//);
  assert.equal((await fetch(origin + revised.coverUrl)).status, 200);
  assert.equal(revised.videoUrl, undefined);
  assert.equal(requests.filter(path => path === '/api/director/publish').length, 2);
  assert.equal(requests.some(path => path.startsWith('/api/director/export')), false);
  console.log('PASS: manually saved JSONL published and updated with a cover and title font, without an MP4 export.');

  const latest = await page.evaluate(async (id, otherId) => {
    const store = await import('/src/studio/projectStore.ts');
    const [first] = await store.listEpisodes(id);
    const second = (await store.listEpisodes(otherId)).find(row => row.number === 2);
    const chat = (await store.listChats(otherId)).find(row => row.episodeId === second.id);
    return { artwork: first.publicationArtwork, episode: second.id, chat: chat.id };
  }, manual.id, project.id);
  assert.match(latest.artwork.cover.ref, /^asset:/);
  await page.goto(`${origin}/studio/episodes?story=${manual.id}&chat=${manual.chatId}`);
  await page.waitForSelector('.studio-episode-still img[src^="blob:"]');
  assert.deepEqual(await measurePageFrames(), modelFrames, '剧集页应与其他页对齐');
  assert.equal(await page.$('.studio-episode-navigator'), null);
  await page.goto(`${origin}/studio/resources?story=${manual.id}&chat=${manual.chatId}`);
  await page.waitForSelector('.studio-library-open img');
  assert.deepEqual(await measurePageFrames(), modelFrames, '资源库应与其他页对齐');
  await page.click('.studio-library-open[title="夜景封面.jpg"]');
  await page.waitForSelector('.studio-media-preview-dialog img[alt="夜景封面.jpg"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-media-preview-dialog', { hidden: true });
  await page.goto(`${origin}/studio/episodes?story=${project.id}&episode=${encodeURIComponent(project.episodeId)}`);
  await page.waitForSelector('.studio-episode-scene-row');
  await page.click('.studio-episode-scene-row');
  await page.click('.studio-episode-source-actions button:first-child');
  assert.match(await page.$eval('.studio-episode-breakdown pre', el => el.innerText), /"wait"/);
  const draftsTab = '.studio-episode-sectionbar [role="tab"]:last-child';
  await page.click(draftsTab);
  await page.waitForSelector('.studio-episode-prose');
  assert.match(await page.$eval('.studio-episode-draft-tools', el => el.innerText), /取消定稿/);
  await page.setViewport({ width: 390, height: 760 });
  await page.type('[aria-label="搜索剧集"]', episode.title);
  await page.click('.studio-episode-nav-item');
  await page.waitForFunction(id => new URL(location.href).searchParams.get('episode') === id, {}, latest.episode);
  await page.click(draftsTab);
  await page.click('[aria-label="选择预览原稿"]');
  await page.waitForSelector('.studio-project-options [role="option"]');
  await page.click('.studio-project-options [role="option"]');
  await page.waitForSelector('.studio-episode-prose');
  assert.match(await page.$eval('.studio-episode-draft-tools', el => el.innerText), /只读/);
  await page.goto(`${origin}/studio/resources?story=${project.id}`);
  await page.waitForSelector('.studio-library-tile[data-kind="manuscript"]');
  await page.type('.studio-library input', '在吗');
  await page.click('.studio-library-tile[data-kind="manuscript"] .studio-library-open');
  await page.waitForSelector('.studio-finder-look-dialog');
  assert.match(await page.$eval('.studio-finder-look-dialog', el => el.innerText), /在吗/);
  await page.setViewport({ width: 1280, height: 950 });
  console.log('PASS: Studio page frames, voice tool search, episode scenes, manuscript scope and library previews.');
  await page.goto(`${origin}/studio/projects?story=${manual.id}&chat=${manual.chatId}`);
  const currentImage = '.studio-project-hero .studio-project-frame img';
  await page.waitForSelector(`${currentImage}[src^="blob:"]`);
  assert.deepEqual(await measurePageFrames(), modelFrames, '项目与模型页头应在不同窗口宽度下保持对齐');
  await page.click('.studio-project-hero .studio-project-more');
  const coverMenu = '.studio-project-menu [role="menuitem"]::-p-text(更换封面)';
  await page.waitForSelector(coverMenu);
  await page.click(coverMenu);
  const landscape = '.studio-project-choices [aria-label="落日"]';
  await page.waitForSelector(landscape);
  await page.click(landscape);
  await page.click('.studio-project-cover-dialog button::-p-text(保存封面)');
  await page.waitForSelector(`${currentImage}[src$="/ember.webp"]`);
  await page.waitForSelector('.studio-project-hero .studio-project-more:focus');
  await page.reload();
  await page.waitForSelector(`${currentImage}[src$="/ember.webp"]`);
  assert.deepEqual(await page.evaluate(async id => {
    const store = await import('/src/studio/projectStore.ts');
    return (await store.listEpisodes(id))[0].publicationArtwork;
  }, manual.id), latest.artwork);
  await page.type('.studio-project-search input', '系列测试');
  await page.click('[aria-label="切换到列表视图"]');
  const resultCard = '.studio-project-cards[data-view="list"] .studio-project-tile';
  await page.waitForSelector(resultCard);
  assert.equal((await page.$$(resultCard)).length, 1);
  assert.match(await page.$eval(resultCard, el => el.innerText), /第 2 集/);
  await page.click(resultCard);
  await page.waitForSelector('.studio-composer textarea');
  await page.waitForFunction(last => {
    const params = new URL(location.href).searchParams;
    return params.get('episode') === last.episode && params.get('chat') === last.chat;
  }, {}, latest);
  await page.goto(`${origin}/studio/projects?story=${project.id}`);
  await page.waitForSelector('.studio-project-cards[data-view="list"]');
  assert.match(await page.$eval('.studio-project-kicker', el => el.innerText), /第 2 集/);
  await page.goto(`${origin}/studio/projects?story=${project.id}&episode=${encodeURIComponent(project.episodeId)}`);
  await page.waitForSelector('.studio-project-continue');
  assert.match(await page.$eval('.studio-project-kicker', el => el.innerText), /第 1 集/);
  await page.click('.studio-project-continue');
  await page.waitForSelector('.studio-composer textarea');
  assert.equal(new URL(page.url()).searchParams.get('episode'), project.episodeId);
  console.log('PASS: library cover survives refresh without changing publication artwork, search resumes the last edited episode and chat.');

  await page.goto(`${origin}/studio/resources?story=${project.id}&resource=research`);
  await page.waitForFunction(() => document.body.innerText.includes('旧号上线') && document.body.innerText.includes('参考页'));

  const phone = (width, height) => page.setViewport({ width, height, isMobile: true, hasTouch: true });
  await phone(490, 658);
  await page.goto(`${origin}/studio?story=${manual.id}&chat=${manual.chatId}`);
  await page.waitForSelector('[title="上下文详情"]');
  await page.click('.studio-episode-picker');
  await page.waitForSelector('.studio-episode-options [data-state=checked]');
  assert.equal(await page.$eval('.studio-episode-options [data-slot=select-label]', el => el.textContent), '手工剧本发布');
  assert.match(await page.$eval('.studio-episode-options [data-state=checked]', el => el.textContent), /已有剧本/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-episode-picker:focus');
  await page.click('[title="上下文详情"]');
  await page.waitForSelector('[data-context-composition] li');
  const percentages = await page.$$eval('[data-context-composition] li', rows =>
    rows.map(row => parseFloat(row.lastElementChild.textContent.replace('<', ''))));
  assert.ok(Math.abs(percentages.reduce((sum, pct) => sum + pct, 0) - 100) <= percentages.length * 0.1);
  for (const [width, height] of [[490, 658], [320, 568]]) {
    await phone(width, height);
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-context-panel]');
      if (!panel || getComputedStyle(panel).opacity !== '1') return false;
      const box = panel.getBoundingClientRect();
      const chat = document.querySelector('.studio-thread').getBoundingClientRect();
      return box.left >= chat.left && box.right <= chat.right && box.top >= chat.top && box.bottom <= chat.bottom
        && panel.scrollWidth <= panel.clientWidth;
    });
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-context-panel]', { hidden: true });

  // Both the native desktop size and its fitted bounds matter. A small iframe
  // can have the right aspect ratio while reflowing or cutting off the icons.
  async function checkFrame(selector, width, height, rotated = false) {
    await page.waitForFunction((selector, width, height, rotated) => {
      const frame = document.querySelector(selector);
      if (frame?.contentWindow?.innerWidth !== width || frame.contentWindow.innerHeight !== height) return false;
      const box = frame.getBoundingClientRect();
      const bounds = frame.parentElement.parentElement.getBoundingClientRect();
      const ratio = rotated ? height / width : width / height;
      return Math.abs(box.width / box.height - ratio) < 0.005 && box.height > 0
        && box.left >= Math.max(bounds.left, 0) - 1 && box.right <= Math.min(bounds.right, innerWidth) + 1
        && box.top >= Math.max(bounds.top, 0) - 1 && box.bottom <= Math.min(bounds.bottom, innerHeight) + 1;
    }, {}, selector, width, height, rotated);
  }
  await page.goto(`${origin}/studio?story=${manual.id}&view=stage`);
  for (const [width, height] of [[320, 568], [490, 658]]) {
    await phone(width, height);
    await checkFrame('.studio-screen iframe', 1080, 1920);
    assert.ok(await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return box('.studio-framing-controls').bottom <= box('.studio-monitor').top
        && box('.studio-monitor').bottom <= box('.studio-transport').top
        && box('.studio-render-actions').bottom <= box('.studio-outline').top;
    }), 'Mobile preview must not overlap its controls or scene list');
  }
  await page.goto(`${origin}/works/autumn-camera-2010?play=1`);
  await checkFrame('.cinema-simulator-iframe.is-ready', 1280, 720, true);
  await phone(844, 390);
  await checkFrame('.cinema-simulator-iframe.is-ready', 1280, 720);
  await page.goto(`${origin}/works/${manual.id}?play=1`);
  await checkFrame('.published-replay-frame iframe', 1080, 1920, true);
  await phone(390, 844);
  await checkFrame('.published-replay-frame iframe', 1080, 1920);
  console.log('PASS: mobile context popover, stage controls and both interactive players fit after rotation.');
  assert.deepEqual(pageErrors, []);
  console.log('PASS: member permissions, approved cross-episode reads, idempotent episode creation, template settings, approval continuity, resources and publication checks.');
} catch (error) {
  console.error(providerError ?? error, logs.slice(-2000));
  process.exitCode = 1;
} finally {
  await browser?.close();
  vite.kill('SIGTERM');
  provider.close();
  await rm(directory, { recursive: true, force: true });
}
