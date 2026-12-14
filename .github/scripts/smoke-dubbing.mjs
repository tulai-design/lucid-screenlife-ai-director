import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer as createProvider } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

const temp = await mkdtemp(join(tmpdir(), 'studio-dubbing-'));
const mp3 = await readFile('public/galgame/last-train/bell.mp3');
const originalFetch = globalThis.fetch;
const calls = [], tools = [];
let failure = false, imagePosts = 0;
globalThis.fetch = async (input, options) => {
  if (String(input).includes('api.apimart.ai')) { imagePosts++; throw Error('Unexpected image request'); }
  if (String(input) !== 'https://api.fish.audio/v1/tts') return originalFetch(input, options);
  assert.equal(options.headers.Authorization, 'Bearer test-dubbing');
  assert.equal(options.headers.model, 's3-pro-free');
  calls.push(JSON.parse(options.body));
  return failure ? new Response('private upstream error', { status: 429 }) : new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } });
};
const provider = createProvider(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const payload = JSON.parse(raw);
  const names = payload.tools?.map(item => item.function.name) ?? [];
  tools.push(names);
  const last = payload.messages.at(-1);
  const tool = (name, args) => ({ tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
  let message = { content: '已处理。' };
  if (last.role === 'user' && names.includes('export_wav') && last.content.includes('WAV')) {
    assert.ok(!names.includes('export_mp4') && !names.includes('prepare_episode_publication'));
    message = tool('export_wav', {});
  } else if (JSON.stringify(payload.messages).includes('无档案试音测试')) {
    if (last.role === 'user') {
      assert.match(payload.messages[0].content, /没有声音档案，不要传 node/);
      message = tool('generate_speech', { node: 'promise' });
    } else if (last.role === 'tool' && JSON.parse(last.content).error?.includes('没有声音档案')) {
      message = tool('generate_speech', { text: '那就明天见。' });
    }
  } else if (JSON.stringify(payload.messages).includes('雨天试片')) {
    const writer = payload.messages[0].content.includes('编剧子 Agent');
    if (last.role === 'user' && last.content.includes('群主刚在定稿卡上确认')) {
      assert.ok(!names.includes('export_mp4') && !names.includes('generate_media'));
      message = tool('delegate_to_member', { member: 'art_director', purpose: 'consult', objective: '雨天试片，用生图工具画一张双人主图' });
    } else if (last.role === 'user' && payload.messages[0].content.includes('美术子 Agent')) {
      assert.ok(names.includes('generate_image') && !names.includes('generate_media') && !names.includes('request_visual_approval'));
      message = tool('generate_image', { prompt: '校园雨后，一把雨伞', size: '16:9' });
    } else if (last.role === 'user' && writer) {
      message = tool('save_manuscript', { title: '雨天试片', markdown: '雨停了。她抖落伞上的水珠，朝男生轻声说，明天见。', scenes: [], idempotencyKey: crypto.randomUUID() });
    } else if (writer && last.role === 'tool') message = { content: 'status: BLOCKED_MISSING_CAPABILITY\n我不能负责制作图像。' };
    else if (last.role === 'user') message = tool('delegate_to_member', { member: 'writer', purpose: 'produce', objective: '写一篇雨天试片小说正文' });
  } else if (names.includes('generate_speech') && last.role === 'user') message = tool('generate_speech', { node: 'promise' });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
Object.assign(process.env, { DIRECTOR_AI_CONFIG_DIR: temp, FISH_API_KEY: '', DIRECTOR_AI_MODEL: 'dubbing-stub', DIRECTOR_AI_PROTOCOL: 'chat-completions',
  DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' });
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: join(temp, 'vite') });
let browser, page;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  page.setDefaultTimeout(12000);
  await page.setViewport({ width: 1360, height: 880 });
  const shot = async name => {
    if (!process.env.CREW_SCREENSHOT_DIR) return;
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
    await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, `${name}.png`) });
  };
  const click = async label => {
    const handle = await page.waitForFunction(query => [...document.querySelectorAll('button')].find(b => b.getClientRects().length && (b.textContent.includes(query) || b.ariaLabel === query) && !b.disabled), {}, label);
    await handle.asElement().press('Enter'); await handle.dispose();
  };
  const wait = text => page.waitForFunction(query => document.body.innerText.includes(query), {}, text);
  const waitForCounts = confirmed => page.waitForFunction(n => {
    const toggle = document.querySelector('.dub-chat-toggle');
    return toggle?.title === `共 2 句，已绑定 2 句，已确认 ${n} 句，缺配 0 句`
      && toggle.innerText.includes(n === 2 ? '2 句已确认' : `${2 - n} 句待核对`);
  }, {}, confirmed);
  await page.goto(origin + 'studio/tools');
  await page.waitForSelector('[aria-label="Fish Audio 语音合成"]');
  await page.waitForFunction(() => document.querySelector('[aria-label="Fish Audio 语音合成"] button:last-child:not(:disabled)'));
  await page.click('[aria-label="Fish Audio 语音合成"] .studio-capability-footer button:last-child');
  await page.type('#studio-service-key', 'test-dubbing'); await click('保存配置');
  await page.waitForSelector('#studio-service-key', { hidden: true });
  const config = await (await fetch(origin + 'api/director/agent/tools')).json();
  assert.ok(config.fish.configured && !config.image.configured);
  assert.ok(!JSON.stringify(config).includes('test-dubbing'));
  await click('自由合成'); await page.waitForSelector('#dub-text'); await shot('工具页自由合成');
  assert.equal(await page.$('.dub-desk [role=tab]'), null);
  await page.keyboard.press('Escape');
  const fixture = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const { example } = await import('/src/stages/galgame/agent.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { ROLE_PRESETS } = await import('/src/director/crewProtocol.ts');
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ director: { toolIds: [...ROLE_PRESETS.director.defaultTools.filter(id => id !== 'read_skill'), 'generate_speech'] } }));
    const id = 'local-' + crypto.randomUUID();
    await db.createProject({ stageId: 'galgame', id, title: '寄存的明天', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: example });
    const [episode] = await db.listEpisodes(id), [chat] = await db.listChats(id);
    const data = await (await fetch('/galgame/last-train/bell.mp3')).blob();
    await db.addProjectFiles(id, [1, 2].map(() => new File([data], '同名录音.mp3', { type: 'audio/mpeg' })));
    return { id, episode: episode.id, chat: chat.id };
  });
  const url = `${origin}studio?story=${fixture.id}&episode=${encodeURIComponent(fixture.episode)}&chat=${fixture.chat}`;
  const open = async (stageUrl = url + '&view=stage') => {
    await page.goto(stageUrl);
    const launcher = await page.waitForSelector('button[aria-label="配音工作台"]:enabled', { visible: true });
    await launcher.press('Enter'); await page.waitForSelector('.dub-desk', { visible: true });
  };
  const state = () => page.evaluate(async id => {
    const db = await import('/src/studio/projectStore.ts');
    const [episode] = await db.listEpisodes(id);
    return { script: episode.script, approvals: episode.voiceApprovals, profiles: (await db.getProject(id)).voiceProfiles, count: (await db.listAssets(id)).length };
  }, fixture.id);
  await open(); await click('声音档案');
  await page.type('#dub-ref', 'narrator-id'); await click('保存档案'); await wait('已保存旁白');
  await click('陆遥'); await page.type('#dub-ref', 'lu-id'); await page.type('#dub-direction', '轻声');
  await click('保存档案'); await wait('已保存陆遥'); await shot('声音档案');
  await click('逐句配音'); await click('批量补录 2 句'); assert.equal(calls.length, 0);
  await click('开始合成'); await wait('已保存 2 条候选');
  assert.deepEqual(calls.map(body => [body.text, body.reference_id]), [['寄存柜里，只剩一张明天的票。', 'narrator-id'], ['[轻声] 那就明天见。', 'lu-id']]);
  assert.ok(!(await state()).script.includes('"voice"'));
  await click('确认使用'); await wait('第 6 行已确认'); await click('陆遥');
  await click('播放媒体'); await page.waitForFunction(() => document.querySelector('.dub-recording audio')?.currentTime > 0);
  await click('暂停媒体');
  await page.waitForSelector('.dub-wave-track i');
  const wave = await (await page.$('.dub-wave-track')).boundingBox();
  await page.mouse.click(wave.x + wave.width * 0.4, wave.y + wave.height / 2);
  await page.waitForFunction(() => {
    const audio = document.querySelector('.dub-recording audio');
    return audio.paused && Math.abs(audio.currentTime / audio.duration - 0.4) < 0.04;
  });
  await shot('逐句配音');
  await click('再录一版'); await wait('已保存 1 条候选'); await click('确认使用'); await wait('第 9 行已确认');
  await open(); await wait('已确认 2 / 2');
  if (process.argv.includes('--export')) {
    const { verify, selectServerRender } = await import('./verify-galgame-export.mjs');
    const expectedMs = await page.evaluate(async id => {
      const { listAssets } = await import('/src/studio/projectStore.ts');
      const recordings = (await listAssets(id)).filter(asset => asset.voiceTake);
      return 2 * recordings[0].voiceTake.durationMs;
    }, fixture.id);
    await page.keyboard.press('Escape');
    await selectServerRender(page);
    for (const [button, width] of [['导出 WAV', 0], ['导出 MP4', 1920]]) {
      const submitted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/director/export'));
      await click(button);
      await verify(await submitted, temp, 'dubbing', expectedMs, width, fixture.id);
    }
    await open();
  }
  await page.setViewport({ width: 390, height: 844 }); await click('陆遥'); await shot('配音工作台-手机');
  assert.ok(await page.$eval('.dub-main', el => el.scrollWidth <= el.clientWidth + 1));
  await click('成片检查'); await wait('舞台内置'); await shot('成片检查');
  await page.setViewport({ width: 1360, height: 880 });
  await click('自由合成'); await page.type('#dub-text', '下一站，终点站。'); await click('合成并保存'); await wait('已保存到项目素材库');
  assert.equal((await state()).count, 6); assert.equal(calls.at(-1).reference_id, undefined);
  failure = true; await click('合成并保存'); await wait('已达到请求限额'); failure = false;
  assert.equal((await state()).count, 6);
  await page.evaluate(async id => {
    const db = await import('/src/studio/projectStore.ts');
    const [before] = await db.listEpisodes(id);
    await db.updateEpisode(id, before.id, episode => ({ ...episode, revision: episode.revision + 1, script: episode.script.replace('那就明天见。', '那就明天再见。') }));
    try { await db.approveVoice(before, 'intro'); throw Error('Stale write accepted'); } catch (error) { if (!error.message.includes('剧本已更新')) throw error; }
  }, fixture.id);
  await open(); await wait('台词已改');
  assert.ok(await page.$eval('button.studio-render-button', button => button.disabled));
  assert.match(await page.$eval('#studio-export-blocker', node => node.textContent), /台词已改/);
  await click('陆遥'); await click('重新确认'); await wait('第 9 行已确认');
  await click('解除配音'); await wait('已解除本句'); assert.equal((await state()).approvals.length, 1);
  await page.click('#dub-take'); await page.waitForSelector('[role=option]');
  const options = await page.$$eval('[role=option]', opts => opts.map(el => el.textContent).filter(name => name.includes('同名录音')));
  assert.equal(new Set(options).size, 2);
  await page.evaluate(() => [...document.querySelectorAll('[role=option]')].find(el => el.textContent.includes('同名录音')).click());
  await page.waitForSelector('[role=option]', { hidden: true }); await click('确认使用'); await wait('第 9 行已确认');
  assert.equal((await state()).approvals.length, 2);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  for (const allow of [false, true]) {
    const before = calls.length;
    await page.type('.studio-composer textarea', '用 Fish Audio 给本集 promise 节点配音'); await page.click('button[aria-label="发送消息"]');
    await page.waitForSelector('.studio-media-charge', { visible: true });
    assert.equal(calls.length, before); await click(allow ? '允许生成' : '跳过');
    await page.waitForSelector('.studio-media-charge', { hidden: true });
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
    assert.equal(calls.length, before + Number(allow));
  }
  await page.waitForSelector('.studio-chat-media-list audio');
  assert.equal(calls.at(-1).text, '[轻声] 那就明天再见。');
  assert.equal((await state()).count, 7);
  await page.waitForSelector('.dub-chat-toggle');
  assert.match(await page.$eval('.dub-chat-toggle', el => el.innerText), /1 句待核对/);
  await click('本集配音'); await wait('候选录音');
  await page.waitForSelector('.dub-chat article audio');
  assert.equal((await state()).approvals.length, 2);
  await page.setViewport({ width: 390, height: 844 });
  assert.ok(await page.$eval('.dub-chat', el => el.scrollWidth <= el.clientWidth + 1));
  await shot('群聊配音-手机');
  await page.setViewport({ width: 1360, height: 880 });
  await click('声音档案'); await page.waitForSelector('.dub-desk #dub-ref');
  assert.equal(await page.$eval('#dub-ref', field => field.value), 'lu-id');
  await page.keyboard.press('Escape');
  const previous = (await state()).approvals.find(row => row.node === 'promise');
  await click('确认替换'); await wait('第 9 行 · 陆遥的录音已确认');
  const saved = await state();
  assert.equal(saved.approvals.length, 2);
  const approved = saved.approvals.find(row => row.node === 'promise');
  assert.notEqual(approved.assetId, previous.assetId);
  assert.ok(saved.script.includes(approved.assetId));
  await page.reload(); await page.waitForSelector('.studio-composer textarea');
  await waitForCounts(2);
  await click('本集配音');
  await page.waitForSelector('.dub-chat-links');
  assert.equal(await page.$('.dub-chat-body'), null);
  await click('全部 2 句'); await page.waitForSelector('.dub-desk'); await page.keyboard.press('Escape');
  await click('本集配音');
  const beforeReceipt = calls.length;
  await page.type('.studio-composer textarea', '请回读正式剧本和录音审核状态，告诉我绑定、已确认和缺配的句数。不要重录，也不要改剧本。');
  await page.click('button[aria-label="发送消息"]');
  await wait('已绑定 2 句，已确认 2 句，待核对 0 句，缺配 0 句');
  assert.equal(calls.length, beforeReceipt);
  const mixRequests = [
    '我已经逐句在群聊点完确认使用了。请按已保存的本集正式剧本，直接导出一份含人声、配乐和音效的 WAV 原声混音给我试听，并告诉我实际时长、绑定、已确认和缺配句数。只交付 WAV，不改稿，不补录，不生成视频，不发布。',
    '请直接导出 WAV，暂不上线。', '导出 WAV，不要生成视频。', '请直接导出 WAV，不做视频。', '不要导出 MP4，只导出 WAV。', '确认导出本集原声 WAV。',
  ];
  if (process.argv.includes('--chat-wav')) {
    const { verify } = await import('./verify-galgame-export.mjs');
    const expectedMs = await page.evaluate(async id => {
      const db = await import('/src/studio/projectStore.ts');
      const [episode] = await db.listEpisodes(id);
      const assets = await db.listAssets(id);
      const { measure } = await import('/src/utils/measureAudio.ts');
      let ms = 0;
      for (const row of episode.voiceApprovals) {
        const url = URL.createObjectURL(assets.find(asset => asset.id === row.assetId).file);
        try { ms += await measure(url, AbortSignal.timeout(5000)); }
        finally { URL.revokeObjectURL(url); }
      }
      return ms;
    }, fixture.id);
    const submitted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/director/export'));
    await page.type('.studio-composer textarea', mixRequests[0]);
    await page.click('button[aria-label="发送消息"]');
    await verify(await submitted, temp, 'chat-mix', expectedMs, 0, fixture.id);
    await wait('下载 WAV');
    await page.waitForFunction(ms => document.querySelector('[aria-label="WAV 导出"]')?.innerText.includes(
      `${ms / 1000} 秒 · 绑定 2 · 已确认 2 · 缺配 0`), {}, expectedMs);
    assert.equal(await page.$('[aria-label="MP4 导出"]'), null);
    assert.deepEqual(await state(), saved);
  }
  // Intercept transport for the wording variations and missing-approval cases.
  let submissions = 0;
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (request.method() !== 'POST' || !request.url().endsWith('/api/director/export')) return request.continue();
    submissions++;
    return request.respond({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: '已拦截模拟混音请求' }) });
  });
  for (const text of mixRequests) {
    const expected = submissions + 1;
    await page.waitForSelector('button[aria-label="发送消息"]');
    await page.type('.studio-composer textarea', text); await page.click('button[aria-label="发送消息"]');
    await page.waitForFunction(n => document.querySelectorAll('[aria-label="WAV 导出"] [role=alert]').length === n &&
      !document.querySelector('button[aria-label="停止回复"]'), {}, expected);
    assert.equal(submissions, expected);
    assert.equal(await page.$('[aria-label="MP4 导出"]'), null);
  }
  assert.equal(calls.length, beforeReceipt);
  // Recreate an applied script carrying two generated files but no approval receipts in this temporary project.
  await page.evaluate(async ({ id, episode }) => {
    const db = await import('/src/studio/projectStore.ts');
    await db.updateEpisode(id, episode, row => ({ ...row, revision: row.revision + 1, voiceApprovals: [] }));
  }, fixture);
  await page.reload(); await page.waitForSelector('.studio-composer textarea');
  await waitForCounts(0);
  const beforeApproval = tools.length;
  await page.type('.studio-composer textarea', '我已在群里试听并应用这版，确认采用两条录音。请直接把它们在本集登记为已确认，保留角色声音档案，再回读正式剧本和审核状态，告诉我绑定、已确认和缺配的句数。不要重录，也不要改剧本。');
  await page.click('button[aria-label="发送消息"]');
  await wait('已绑定 2 句，已确认 0 句，待核对 2 句，缺配 0 句');
  assert.equal(tools.length, beforeApproval);
  assert.equal((await state()).approvals.length, 0);
  await page.waitForSelector('button[aria-label="发送消息"]');
  await page.type('.studio-composer textarea', '请导出本集原声 WAV。'); await page.click('button[aria-label="发送消息"]');
  await wait('群聊配音卡或配音工作台核对或移除录音（共 2 句）');
  assert.equal(submissions, mixRequests.length);
  assert.equal(await page.$('[aria-label="MP4 导出"]'), null);
  await click('本集配音'); await click('确认使用'); await waitForCounts(1);
  await click('确认使用'); await waitForCounts(2);
  assert.equal((await state()).approvals.length, 2);
  assert.equal(calls.length, beforeReceipt);
  const nextEpisodeUrl = await page.evaluate(async ({ id, episode }) => {
    const db = await import('/src/studio/projectStore.ts');
    const { example } = await import('/src/stages/galgame/agent.ts');
    const other = await db.createEpisode(id, '再见', '');
    await db.updateEpisode(id, other.episode.id, row => ({ ...row, script: example }));
    if (other.episode.id === episode) throw Error('Episode id collision');
    return new URL(`/studio?story=${id}&episode=${other.episode.id}&view=stage`, location.origin).href;
  }, fixture);
  await open(nextEpisodeUrl);
  await wait('已确认 0 / 2'); await wait('批量补录 2 句');
  await click('声音档案'); await click('陆遥');
  assert.equal(await page.$eval('#dub-ref', field => field.value), 'lu-id');
  await click('新建角色'); await page.type('#dub-name', '站务员'); await page.type('#dub-actor', 'stationStaff');
  await page.type('#dub-ref', 'voice-staff'); await click('保存档案'); await wait('已保存站务员');
  assert.ok((await state()).profiles.some(item => item.actor === 'stationStaff' && item.speaker === '站务员'));
  const audition = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const { example } = await import('/src/stages/galgame/agent.ts');
    const id = 'local-' + crypto.randomUUID();
    await db.createProject({ stageId: 'galgame', id, title: '无档案试音测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: example });
    const [chat] = await db.listChats(id);
    return { id, chat: chat.id };
  });
  await page.goto(`${origin}studio?story=${audition.id}&chat=${audition.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  const beforeAudition = calls.length;
  await page.type('.studio-composer textarea', '无档案试音测试，请用 Fish Audio 给 promise 节点按原句自由试音。');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForSelector('.studio-media-charge', { visible: true });
  assert.equal(calls.length, beforeAudition);
  await click('允许生成');
  await wait('同句已有自由试音，未使用声音档案');
  assert.equal(calls.length, beforeAudition + 1);
  assert.equal(calls.at(-1).reference_id, undefined);
  assert.equal(await page.evaluate(() => document.body.innerText.includes('媒体生成未完成')), false);
  // Test the whole approval continuation, including the server-side generation gate, without authorizing a request.
  const configured = await fetch(origin + 'api/director/agent/tools', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: new URL(origin).origin },
    body: JSON.stringify({ type: 'image-config', apiKey: 'fake', baseUrl: 'https://api.apimart.ai/v1', options: { model: 'gpt-image-2.6-ext', version: 'flare', resolution: '1K' } }) });
  assert.ok(configured.ok);
  const story = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { selectedRoleTools } = await import('/src/director/capabilities.ts');
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ art_director: { toolIds: [...selectedRoleTools('art_director'), 'generate_image'] } }));
    const id = 'local-' + crypto.randomUUID();
    await db.createProject({ stageId: 'galgame', id, title: '雨天试片', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await db.listChats(id);
    return { id, chat: chat.id };
  });
  await page.goto(`${origin}studio?story=${story.id}&chat=${story.chat}`); await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', '请写一篇小说正文《雨天试片》。定稿后请用生图工具画一张双人主图。男女主都要中文配音。不要生成视频。');
  await page.click('button[aria-label="发送消息"]');
  await wait('可先设置角色音色');
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  await click('声音档案'); await page.waitForSelector('.dub-desk #dub-ref'); await page.keyboard.press('Escape');
  // A failed final model response must not strand a manuscript that already has a durable receipt.
  await page.evaluate(async ({ id, chat }) => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    const { write, result } = await import('/src/studio/workspaceDatabase.ts');
    const [run] = await listRecoveryRuns(id, chat);
    if (!run || run.status === 'running') throw Error('Expected a settled draft');
    await write('productionRuns', tx => result(tx.objectStore('productionRuns').put({ ...run, status: 'failed', reason: '模拟交稿后回复中断' })));
  }, story);
  await click('确认定稿并继续制作');
  await page.waitForSelector('.studio-media-charge', { visible: true });
  await click('跳过'); await page.waitForSelector('.studio-media-charge', { hidden: true });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  const turns = await page.evaluate(async ({ id, chat }) => (await (await import('/src/studio/projectStore.ts')).getChat(id, chat)).messages, story);
  assert.equal(turns.find(row => row.member === 'writer' && row.handoff)?.handoff.outcome.status, 'DONE');
  assert.equal(turns.filter(row => row.manuscriptDecision?.image && row.manuscriptDecision.speech).length, 1);
  assert.equal(imagePosts, 0);
  assert.deepEqual(errors, []);
  console.log('Dubbing desk, role profiles, approval, batch, retakes, imported audio, mobile, stale edits, free synthesis and Fish Audio chat tool passed');
} catch (error) {
  console.error(await page?.evaluate(() => document.body.innerText.slice(-700)), calls.length, tools.map(names => names.includes('generate_speech')));
  await page?.screenshot({ path: join(tmpdir(), 'dubbing-failure.png') }); throw error;
} finally {
  await browser?.close(); await server.close(); provider.close(); globalThis.fetch = originalFetch; await rm(temp, { recursive: true, force: true });
}
