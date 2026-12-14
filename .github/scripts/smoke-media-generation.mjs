import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';
import { execFileSync } from 'node:child_process';

const temp = await mkdtemp(join(tmpdir(), 'lucid-media-generation-'));
const wave = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=3', '-f', 'wav', '-']);
const video = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=128x72:r=25:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']);
const image = await readFile('public/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg');
const screenshots = process.env.MEDIA_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
let imagePosts = 0, mediaPosts = 0, uploadPosts = 0, voicePosts = 0;
let interruptedVideo, interruptedPolls = 0;
let sourceAssets;
let voiceDeleted = false;
let savedAssetRefs;
const bundledAssetPath = './assets/zhanqiao_dusk.jpg';

const submittedRequests = new Map();
const provider = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  if (request.url === '/fixture.mp4') { response.writeHead(200, { 'Content-Type': 'video/mp4' }); response.end(video); return; }
  if (request.url === '/fixture.wav') { response.writeHead(200, { 'Content-Type': 'audio/wav' }); response.end(wave); return; }
  if (request.url === '/fixture.jpg') { response.writeHead(200, { 'Content-Type': 'image/jpeg' }); response.end(image); return; }
  if (request.url === '/v1/images/generations') {
    imagePosts++;
    request.resume();
    if (imagePosts === 1) { response.destroy(); return; }
    response.end(JSON.stringify({ data: [{ task_id: 'task_fixture_image' }] })); return;
  }
  if (request.url === '/v1/tasks/task_fixture_image') {
    response.end(JSON.stringify({ data: { status: 'completed', result: { images: [{ url: 'https://upload.apimart.ai/fixture.jpg' }] } } })); return;
  }
  if (request.url.startsWith('/v1/uploads/')) {
    const chunks = [];
    for await (const part of request) chunks.push(part);
    const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': request.headers['content-type'] } }).formData();
    const file = form.get('file');
    const kind = request.url.includes('/images') ? 'image' : request.url.includes('/videos') ? 'video' : 'audio';
    assert.equal(new URL(request.url, 'https://example.com').searchParams.get('retention_days'), '3');
    uploadPosts++;
    response.end(JSON.stringify({ url: 'https://cdn.example/' + kind + '/reference', file_type: kind, content_type: file.type, bytes: file.size,
      expires_at: Math.floor(Date.now() / 1000) + 86400, retention_days: 3, overage: { cost_usd: .001 } }));
    return;
  }
  if (request.url.startsWith('/v1/audios/voices')) {
    if (request.method === 'POST') {
      let raw = ''; for await (const part of request) raw += part;
      assert.equal(JSON.parse(raw).url, 'https://cdn.example/audio/reference');
      voicePosts++;
    }
    if (request.method === 'DELETE') { voiceDeleted = true; response.writeHead(204); response.end(); return; }
    const voice = { id: 'voice-test', reference: 'file://voice-test', description: '测试旁白', status: request.method === 'POST' ? 'processing' : 'active' };
    response.end(JSON.stringify(request.url.includes('?') ? { data: voiceDeleted ? [] : [voice] } : voice));
    return;
  }
  let raw = '';
  for await (const part of request) raw += part;
  if (request.url === '/v1/music/generations') {
    mediaPosts++;
    await delay(600);
    assert.equal(JSON.parse(raw).model, 'suno');
    response.end(JSON.stringify({ code: 200, data: [{ task_id: 'task_fixture_music' }] })); return;
  }
  if (request.url.startsWith('/v1/music/tasks/')) {
    response.end(JSON.stringify({ data: { status: 'completed', cost: .068, credits_cost: .68, result: { music: [1, 2, 3].map(index => ({
      title: '配乐 ' + index, audio_url: 'https://cdn1.suno.ai/fixture.wav', duration: 1,
    })) } } })); return;
  }
  if (request.url === '/v1/audios/generations' || request.url === '/v1/videos/generations') {
    mediaPosts++;
    const requestBody = JSON.parse(raw);
    const taskId = 'task_' + mediaPosts;
    if (request.url === '/v1/videos/generations' && !interruptedVideo) interruptedVideo = taskId;
    submittedRequests.set(taskId, requestBody);
    response.end(JSON.stringify({ code: 200, data: [{ task_id: taskId }] })); return;
  }
  if (request.url.startsWith('/v1/tasks/')) {
    const taskId = request.url.split('/').at(-1).split('?')[0];
    const submitted = submittedRequests.get(taskId);
    if (taskId === interruptedVideo && ++interruptedPolls === 1) {
      response.writeHead(503); response.end('{}'); return;
    }
    const sound = submitted.model === 'seed-audio-1.5';
    const groups = submitted.task_type === 'separate' ? [{ url: ['https://cdn1.suno.ai/fixture.wav', 'https://cdn1.suno.ai/fixture.wav'],
      items: [{ type: 'speaker', description: '对白' }, { type: 'bgm', description: '背景音乐' }] }]
      : [{ url: ['https://cdn1.suno.ai/fixture.' + (sound ? 'wav' : 'mp4')] }];
    response.end(JSON.stringify({ data: { status: 'completed', cost: .1, credits_cost: 1, result: {
      [sound ? 'audios' : 'videos']: groups, duration_ms: 2000,
      ...(submitted.task_type === 'dubbing' && { dubbed_video: { url: 'https://cdn1.suno.ai/fixture.mp4' } }),
    } } })); return;
  }

  const body = JSON.parse(raw);
  const lastTool = body.messages.at(-1).role === 'tool' ? JSON.parse(body.messages.at(-1).content) : undefined;
  const prompt = JSON.stringify(body.messages.findLast(message => message.role === 'user'));
  const memberProbe = prompt.includes('MEMBER_INLINE') || prompt.includes('MEMBER_SAVE_ASSET');
  if (memberProbe && body.tools.some(tool => tool.function.name === 'delegate_to_member')) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '成员已汇报。' }, finish_reason: 'stop' }] }));
    return;
  }
  function replyWithTool(name, args) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null,
      tool_calls: [{ id: name + '_' + body.messages.length, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
    }, finish_reason: 'tool_calls' }] }));
  }
  if (prompt.includes('REMOVE_MEMBER_PROBE')) {
    const results = body.messages.filter(message => message.role === 'tool').map(message => JSON.parse(message.content));
    if (!results.length) return replyWithTool('invite_member', { member: 'sound_designer' });
    if (results.length === 1) return replyWithTool('delegate_to_member', { member: 'sound_designer', purpose: 'consult', objective: '检查音频' });
    assert.ok(results.every(result => result.issues[0].code === 'PERMISSION_DENIED' && result.error.includes('移出')));
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '音效已被移出，请由群主重新邀请。' }, finish_reason: 'stop' }] }));
    return;
  }
  if (prompt.includes('IMAGE_PREVIEW_PROBE')) {
    if (!lastTool) return replyWithTool('generate_image', { prompt: prompt.includes('UNKNOWN_POST') ? '第一版夜景' : '夜景照片', size: '16:9' });
    if (lastTool.error) {
      assert.match(lastTool.error, /提交结果未知/);
      response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '请先核对服务商记录。' }, finish_reason: 'stop' }] }));
      return;
    }
    const generated = JSON.parse(body.messages.find(message => message.role === 'tool').content).asset;
    if (lastTool.asset) return replyWithTool('save_asset', { source: generated.ref, purpose: '本集封面', idempotencyKey: '20000000-0000-4000-8000-000000000003' });
    assert.equal(lastTool.ref, generated.ref, 'Saving a just-generated image must return the original asset');
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '图片已保存。' }, finish_reason: 'stop' }] }));
    return;
  }
  if (!body.tools.some(tool => tool.function.name === 'generate_media')) {
    console.error('Missing media permission', request.url, body.tools.map(tool => tool.function.name));
    response.writeHead(400); response.end('{}'); return;
  }
  if (prompt.includes('MEMBER_SAVE_ASSET')) {
    const replies = body.messages.filter(message => message.role === 'tool').map(message => JSON.parse(message.content));
    const original = { source: bundledAssetPath, purpose: '秋夜海报', idempotencyKey: '10000000-0000-4000-8000-000000000001' };
    if (replies.length === 0) return replyWithTool('save_asset', original);
    assert.match(replies[0].ref, /^asset:/);
    if (replies.length === 1) return replyWithTool('save_asset', original);
    assert.equal(replies[1].ref, replies[0].ref);
    if (replies.length === 2) return replyWithTool('save_asset', { ...original, source: replies[0].ref, purpose: '场景底图', idempotencyKey: '10000000-0000-4000-8000-000000000002' });
    assert.match(replies[2].ref, /^asset:/);
    assert.notEqual(replies[2].ref, replies[0].ref);
    if (replies.length === 3) return replyWithTool('save_asset', { ...original, source: './assets/unknown.jpg' });
    assert.equal(replies[3].issues[0].code, 'ASSET_MISSING');
    savedAssetRefs = [replies[0].ref, replies[2].ref];
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '已登记实际素材。' }, finish_reason: 'stop' }] }));
    return;
  }
  if (prompt.includes('MEMBER_INLINE') && prompt.includes('SEED_SOUND') && !lastTool) return replyWithTool('inspect_media_generation', {});
  if (lastTool?.tool === 'generate_media') {
    assert.equal(lastTool.enabled, true);
    assert.equal(lastTool.sound.example.generation.request.model, 'seed-audio-1.5');
    assert.equal(lastTool.sound.example.generation.request.task_type, 'generate');
  }
  const done = lastTool && lastTool.tool !== 'generate_media';
  const model = ['happywan', 'MiniMax-H3', 'seedance-2.5'].find(value => prompt.includes('VIDEO_' + value));
  const generation = model ? { kind: 'video', request: { model, prompt: '蓝色场景', duration: 5, resolution: model === 'MiniMax-H3' ? '768P' : '720P', aspect_ratio: '16:9' } }
    : prompt.includes('SEED_SOUND') ? { kind: 'sound', plannedSeconds: 5, request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '雨声和问候', output_format: 'wav' } }
    : { kind: 'music', request: { model: 'suno', version: 'v6', custom: false, instrumental: true, prompt: '安静的配乐', audio_format: 'wav' } };
  if (prompt.includes('SEED_SPLIT')) Object.assign(generation, { kind: 'sound', separatedTrackSeconds: [1, 1], request: {
    model: 'seed-audio-1.5', task_type: 'separate', prompt: '分离人声和背景音乐', audio_urls: [sourceAssets.audio], output_format: 'wav',
  } });
  if (prompt.includes('SEED_DUBBING')) Object.assign(generation, { kind: 'sound', plannedSeconds: 1, request: {
    model: 'seed-audio-1.5', task_type: 'dubbing', video_urls: [sourceAssets.video], dubbing_config: { target_language: 'zh' }, include: ['video_url'], output_format: 'wav',
  } });
  if (model && prompt.includes('_FRAME')) Object.assign(generation.request, { aspect_ratio: 'adaptive', image_with_roles: [
    { url: sourceAssets.image, role: 'first_frame' }, { url: sourceAssets.image, role: 'last_frame' },
  ] });
  if (model && prompt.includes('_REFERENCE')) {
    Object.assign(generation.request, { image_urls: [sourceAssets.image], video_urls: [sourceAssets.video] });
    generation.referenceVideoSeconds = [4];
  }
  if (model && prompt.includes('_EDIT')) {
    Object.assign(generation.request, { aspect_ratio: 'adaptive', duration: -1, omni_reference_task_type: 'edit', video_urls: [sourceAssets.video] });
    generation.referenceVideoSeconds = [4];
  }
  if (model && prompt.includes('_EXTEND')) {
    Object.assign(generation.request, { aspect_ratio: 'adaptive', omni_reference_task_type: 'extend', video_urls: [sourceAssets.video] });
    generation.referenceVideoSeconds = [4];
  }
  const voiceRequest = prompt.includes('VOICE_REGISTER') ? { action: 'register', asset: sourceAssets.audio, description: '旁白' }
    : prompt.includes('VOICE_GET') ? { action: 'get', id: 'voice-test' } : undefined;
  const message = done ? { role: 'assistant', content: '配乐已保存到素材库。' } : { role: 'assistant', content: null,
    tool_calls: [{ id: 'media_call', type: 'function', function: { name: voiceRequest ? 'manage_custom_voice' : 'generate_media', arguments: JSON.stringify(voiceRequest ? { request: voiceRequest } : { generation }) } }] };
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ choices: [{ message, finish_reason: done ? 'stop' : 'tool_calls' }] }));
});
provider.listen(0, '127.0.0.1');
await once(provider, 'listening');
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const preload = join(temp, 'provider-fetch.mjs');
await writeFile(preload, `const original = globalThis.fetch; globalThis.fetch = (input, init) => {
  const url = String(input);
  if (url.startsWith('https://api.apimart.ai/')) return original(url.replace('https://api.apimart.ai', 'http://127.0.0.1:${provider.address().port}'), init);
  if (url.startsWith('https://cdn1.suno.ai/')) return original(url.replace('https://cdn1.suno.ai', 'http://127.0.0.1:${provider.address().port}'), init);
  if (url.startsWith('https://upload.apimart.ai/')) return original(url.replace('https://upload.apimart.ai', 'http://127.0.0.1:${provider.address().port}'), init);
  return original(input, init);
};`);
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, NODE_OPTIONS: '--import=' + preload, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_AI_MODEL: 'claude-haiku-4-5',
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
  page.setDefaultTimeout(25_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const response = await fetch(origin + '/api/director/agent/tools', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ type: 'image-config', apiKey: 'fake', baseUrl: 'https://api.apimart.ai/v1', options: { model: 'gpt-image-2.6-ext', version: 'flare', resolution: '1K' } }) });
  assert.equal(response.status, 200, await response.text());
  const fixture = await page.evaluate(async providerOrigin => {
    const db = await import('/src/studio/projectStore.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { ROLE_PRESETS } = await import('/src/director/crewProtocol.ts');
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({
      director: { toolIds: [...ROLE_PRESETS.director.defaultTools.filter(id => id !== 'read_skill'), 'generate_media', 'manage_custom_voice', 'generate_image'] },
      sound_designer: { toolIds: ['generate_media', 'inspect_media_generation'] }, art_director: { toolIds: ['generate_media', 'save_asset'] },
    }));
    const projectId = 'local-media-generation';
    await db.createProject({ stageId: 'win7', id: projectId, title: '媒体生成测试', description: '', baseUrl: '/stories/autumn-camera-2010/', bundledAssets: ['./assets/zhanqiao_dusk.jpg'], updatedAt: Date.now() }, { script: '' });
    const [chat] = await db.listChats(projectId);
    await db.updateChat(projectId, chat.id, row => ({ ...row, members: ['sound_designer', 'art_director'] }));
    const image = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const audio = await (await fetch(providerOrigin + '/fixture.wav')).blob();
    const video = await (await fetch(providerOrigin + '/fixture.mp4')).blob();
    const assets = await db.addProjectFiles(projectId, [
      new File([image], '首帧.jpg', { type: 'image/jpeg' }),
      new File([audio], '声音样本.wav', { type: 'audio/wav' }),
      new File([video], '视频参考.mp4', { type: 'video/mp4' }),
    ]);
    return { projectId, chatId: chat.id, sources: { image: 'asset:' + assets[0].id, audio: 'asset:' + assets[1].id, video: 'asset:' + assets[2].id } };
  }, 'http://127.0.0.1:' + provider.address().port);
  sourceAssets = fixture.sources;
  const url = `${origin}/studio?story=${fixture.projectId}&chat=${fixture.chatId}`;
  await page.goto(url);
  await page.waitForSelector('.studio-composer textarea');
  const confirmGeneration = async (allow = true, retry = false) => {
    const name = !allow ? '跳过' : retry ? '确认再次提交' : '允许生成';
    const selector = '.studio-thread [data-chat-message="assistant"] .studio-media-charge';
    await page.waitForSelector(selector, { visible: true });
    const cardText = await page.$eval(selector, node => node.innerText);
    assert.match(cardText, /2 分钟内确认，超时自动跳过/);
    assert.equal(await page.$eval(selector, card => card.dataset.chargeKind),
      ({ 音乐: 'music', 视频: 'video', 音频: 'sound', 图片: 'image' })[cardText.match(/确认生成(音乐|视频|音频|图片)/)?.[1]]);
    assert.equal(cardText.includes('重新提交可能重复计费'), retry);
    assert.equal(await page.$('[role="dialog"]'), null, 'Approvals must not take over the page');
    assert.equal(await page.$('[data-generation-kind]'), null, 'Do not show a generation animation before a decision');
    if (!allow) {
      await page.setViewport({ width: 360, height: 740 });
      await page.click(`${selector} [aria-expanded="false"]`);
      assert.match(await page.$eval(`${selector} pre`, node => node.innerText), /suno/);
      assert.ok(await page.$eval(selector, card => {
        const bounds = card.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth && card.scrollWidth <= card.clientWidth + 1 &&
          [...card.querySelectorAll('button')].every(button => button.getBoundingClientRect().right <= bounds.right + 1);
      }), 'Expanded generation details and actions must fit the mobile conversation');
      if (screenshots) await (await page.$(selector)).screenshot({ path: join(screenshots, 'media-approval-mobile.png') });
      await page.setViewport({ width: 1440, height: 900 });
      // The responsive composer remounts its toolbar when the breakpoint changes.
      await page.waitForFunction(() => {
        const stage = document.querySelector('.studio-main [aria-label="舞台"]');
        if (!stage?.getClientRects().length || stage.disabled) return false;
        stage.click();
        return true;
      });
      await page.waitForSelector(selector, { hidden: true });
      assert.equal(await page.$('[role="dialog"]'), null);
      await page.click('.studio-workbench-back');
      await page.waitForSelector(selector, { visible: true });
    }
    if (screenshots) {
      const file = retry ? 'media-approval-retry.png' : cardText.includes('确认生成视频') ? 'media-approval-video.png' : 'media-approval.png';
      await (await page.$(selector)).screenshot({ path: join(screenshots, file) });
    }
    await page.$eval(selector, (card, name) => [...card.querySelectorAll('button')].find(button => button.innerText === name).click(), name);
    await page.waitForSelector(selector, { hidden: true });
  };
  await page.type('.studio-composer textarea', '生成纯音乐配乐');
  await page.click('button[aria-label="发送消息"]');
  await confirmGeneration(false);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.ok(!await page.evaluate(() => document.body.innerText.includes('配乐已保存到素材库')));
  assert.equal(mediaPosts, 0, 'Declining a generation must not submit a provider operation');
  await page.type('.studio-composer textarea', '生成纯音乐配乐');
  await page.click('button[aria-label="发送消息"]');
  await confirmGeneration();
  await page.waitForSelector('[data-generation-kind="music"]').catch(async error => { throw Error(`${error.message} · ${mediaPosts} posts · ${await page.evaluate(() => document.body.innerText.slice(-800))}`); });
  await page.waitForFunction(() => document.querySelectorAll('.studio-music-player audio').length === 3);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(mediaPosts, 1);
  await page.click('.studio-music-player [aria-label="播放音乐"]');
  await page.waitForSelector('.studio-music-player [aria-label="暂停音乐"]');
  let expected = 3;
  for (const text of ['SEED_SOUND 生成声音', 'VIDEO_happywan 生成视频', 'VIDEO_MiniMax-H3 生成视频', 'VIDEO_seedance-2.5 生成视频', 'SEED_SPLIT 分轨', 'SEED_DUBBING 翻译配音', 'VIDEO_happywan_FRAME 首尾帧', 'VIDEO_MiniMax-H3_REFERENCE 参考视频', 'VIDEO_seedance-2.5_EDIT 编辑', 'VIDEO_happywan_EXTEND 延长']) {
    await page.type('.studio-composer textarea', text);
    await page.click('button[aria-label="发送消息"]');
    await confirmGeneration();
    if (text === 'VIDEO_happywan 生成视频') {
      await page.waitForFunction(() => /正在重查进度\s*已用 \d+:\d{2}/.test(document.querySelector('[data-generation-kind="video"]')?.textContent));
    }
    expected += text.startsWith('SEED_SPLIT') || text.startsWith('SEED_DUBBING') ? 2 : 1;
    await page.waitForFunction(count => document.querySelectorAll('.studio-chat-media-list figure').length === count, {}, expected).catch(async error => {
      throw new Error(`${text}, expected ${expected}: ${error.message}\n${await page.$eval('.studio-main', element => element.innerText)}`);
    });
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  }
  assert.equal(mediaPosts, 11);
  assert.equal(interruptedPolls, 2, 'A temporary status outage must query the same task again');
  assert.equal(uploadPosts, 3, 'Repeated local references should reuse three uploaded files');
  for (const text of ['VOICE_REGISTER 注册旁白声音', 'VOICE_GET 查询声音']) {
    await page.type('.studio-composer textarea', text);
    await page.click('button[aria-label="发送消息"]');
    await page.waitForSelector('button[aria-label="停止回复"]');
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  }
  assert.equal(voicePosts, 1);
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.studio-chat-media-list figure').length === 15);
  const saved = await page.evaluate(async data => {
    const { listAssets } = await import('/src/studio/projectStore.ts');
    const { listArtifacts, readArtifact } = await import('/src/studio/artifactStore.ts');
    const refs = (await listArtifacts(data.projectId)).filter(item => item.ref.kind === 'asset');
    const artifacts = await Promise.all(refs.map(item => readArtifact({ projectId: data.projectId, actor: 'owner' }, item.ref)));
    return { count: (await listAssets(data.projectId)).length, origins: artifacts.map(item => item.body.origin) };
  }, fixture);
  assert.equal(saved.count, 18);
  assert.deepEqual(saved.origins.filter(item => item.taskType === 'separate').map(item => item.trackType).sort(), ['bgm', 'speaker']);
  assert.equal(saved.origins.filter(item => item.taskType === 'dubbing').length, 2);
  assert.equal(saved.origins.find(item => item.taskType === 'separate').billableDurationMs, 2000);
  for (const body of submittedRequests.values()) {
    assert.equal(body.referenceVideoSeconds, undefined);
    assert.ok(!JSON.stringify(body).includes('asset:'), 'Local asset references must resolve before the charged request');
  }
  assert.equal([...submittedRequests.values()].find(body => body.omni_reference_task_type === 'edit').duration, -1);
  assert.deepEqual(saved.origins.filter(item => item.model === 'suno').map(item => item.resultIndex).sort(), [1, 2, 3]);
  assert.equal(saved.origins.find(item => item.model === 'suno').credits, .68);
  assert.equal(mediaPosts, 11);

  for (const [role, prompt, kind] of [
    ['音效', 'MEMBER_INLINE SEED_SOUND 生成音频', 'audio'], ['美术', 'MEMBER_INLINE VIDEO_happywan 生成视频', 'video'],
  ]) {
    await page.type('.studio-composer textarea', `@${role} ${prompt}`);
    await page.click('button[aria-label="发送消息"]');
    await confirmGeneration();
    const message = `.studio-thread [data-chat-message="assistant"]:has(button[aria-label="查看${role}的工作详情"])`;
    const loading = `${message} [data-generation-kind="${kind}"]`;
    await page.waitForSelector(loading, { visible: true });
    if (screenshots) await (await page.$(loading)).screenshot({ path: join(screenshots, `loading-${kind}.png`) });
    await page.waitForSelector(`${message} .studio-chat-media-list ${kind}`);
    await page.waitForSelector(loading, { hidden: true });
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
    assert.equal(await page.$('.studio-work-details'), null);
    await page.click(`${message} .studio-chat-media-list [aria-label="播放${kind === 'audio' ? '音频' : '媒体'}"]`);
    await page.waitForSelector(`${message} .studio-chat-media-list [aria-label="暂停${kind === 'audio' ? '音频' : '媒体'}"]`);
    await page.click(`${message} .studio-chat-media-list [aria-label="暂停${kind === 'audio' ? '音频' : '媒体'}"]`);
  }
  assert.equal(mediaPosts, 13);
  await page.reload();
  await page.waitForSelector('.studio-thread [data-chat-message="assistant"]:has(button[aria-label="查看音效的工作详情"]) audio');
  await page.waitForSelector('.studio-thread [data-chat-message="assistant"]:has(button[aria-label="查看美术的工作详情"]) video');

  await page.type('.studio-composer textarea', '@美术 MEMBER_SAVE_ASSET 登记照片素材');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(() => document.querySelectorAll('.studio-thread .studio-chat-image img').length === 2);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(savedAssetRefs?.length, 2);
  const registered = await page.evaluate(async ({ projectId, chatId, savedAssetRefs }) => {
    const { listArtifacts, readArtifact } = await import('/src/studio/artifactStore.ts');
    const { getChat, getProject, listAssets } = await import('/src/studio/projectStore.ts');
    const { productionStageFor } = await import('/src/stages/production.ts');
    const stage = productionStageFor((await getProject(projectId)).stageId);
    const entries = await listArtifacts(projectId);
    const materials = await Promise.all(savedAssetRefs.map(id => readArtifact({ projectId, actor: 'owner' }, entries.find(item => item.ref.id === id).ref)));
    const assets = await listAssets(projectId);
    for (const material of materials) {
      const asset = assets.find(item => material.id === 'asset:' + item.id);
      assertBrowser(asset?.file.size > 0, 'Registered media must have a real file');
      const resolved = stage.resolveProjectAssets(JSON.stringify({ op: 'scene', wallpaperUrl: material.id }), id => id === asset.id ? URL.createObjectURL(asset.file) : undefined);
      const url = JSON.parse(resolved).wallpaperUrl;
      try { await createImageBitmap(await (await fetch(url)).blob()); }
      finally { URL.revokeObjectURL(url); }
    }
    function assertBrowser(condition, message) { if (!condition) throw new Error(message); }
    const chat = await getChat(projectId, chatId);
    const deliveries = chat.messages.flatMap(message => message.artifactDeliveries ?? []).map(({ ref }) => ref.id).filter(id => savedAssetRefs.includes(id));
    return { materials: materials.map(item => ({ origin: item.body.origin, purpose: item.body.purpose, role: item.authorRole })), deliveries };
  }, { projectId: fixture.projectId, chatId: fixture.chatId, savedAssetRefs });
  assert.deepEqual(registered.materials[0], { origin: { kind: 'builtin', path: bundledAssetPath }, purpose: '秋夜海报', role: 'art_director' });
  assert.equal(registered.materials[1].origin.kind, 'reference');
  assert.equal(registered.materials[1].origin.ref.id, savedAssetRefs[0]);
  assert.deepEqual(registered.deliveries, savedAssetRefs, 'Retries should not duplicate delivery cards');
  assert.equal(mediaPosts, 13, 'Registering existing media must not generate paid assets');

  await page.evaluate(async () => {
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const settings = JSON.parse(localStorage.getItem(ROLE_SETTINGS_KEY));
    settings.director.toolIds = settings.director.toolIds.filter(id => id !== 'generate_media');
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify(settings));
  });
  await page.reload();
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', '请生成一段三秒的雨声音频 SEED_SOUND');
  await page.click('button[aria-label="发送消息"]');
  await confirmGeneration();
  await page.waitForFunction(() => document.querySelector('.studio-thread')?.textContent.includes('音效成员已保存 1 项音频'));
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  const dispatched = await page.evaluate(async ({ projectId, chatId }) => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    const chat = await getChat(projectId, chatId);
    const messages = chat.messages.filter(message => message.roundId === chat.messages.findLast(item => item.role === 'user').roundId);
    const sound = messages.find(message => message.member === 'sound_designer');
    return { by: sound?.assignedBy, status: sound?.handoff?.outcome?.status, audio: sound?.attachments?.filter(item => item.type.startsWith('audio/')).length,
      directorGenerated: messages.some(message => message.member === 'director' && message.tools?.some(tool => tool.name === 'generate_media')) };
  }, fixture);
  assert.deepEqual(dispatched, { by: 'director', status: 'DONE', audio: 1, directorGenerated: false });
  assert.equal(mediaPosts, 14);

  await page.type('.studio-composer textarea', 'IMAGE_PREVIEW_PROBE UNKNOWN_POST 生成一张夜景图片');
  await page.click('button[aria-label="发送消息"]');
  await confirmGeneration();
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(imagePosts, 1, 'An ambiguous image POST must not be automatically retried');
  await page.reload();
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', 'IMAGE_PREVIEW_PROBE 生成一张夜景图片');
  await page.click('button[aria-label="发送消息"]');
  await confirmGeneration(true, true);
  const imageLoading = '[data-generation-kind="image"]';
  await page.waitForSelector(imageLoading, { visible: true });
  const webgl = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
  if (webgl) await page.waitForSelector('.studio-chat-image-fx .image-gen-shader');
  if (screenshots) await (await page.$('.studio-chat-image-frame:has([data-generation-kind="image"])')).screenshot({ path: join(screenshots, 'loading-image.png') });
  await page.waitForSelector('.studio-chat-image-open[aria-label^="放大查看 生图-"] img');
  await page.waitForSelector('.studio-chat-image-fx', { hidden: true });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(imagePosts, 2, 'Only explicit reapproval may submit the second request');
  assert.equal(await page.$$eval('.studio-thread .studio-chat-image-open[aria-label^="放大查看 生图-"]', nodes => nodes.length), 1);
  assert.deepEqual(await page.evaluate(async ({ projectId, chatId }) => {
    const { getChat, listAssets } = await import('/src/studio/projectStore.ts');
    const reply = (await getChat(projectId, chatId)).messages.findLast(item => item.tools?.some(tool => tool.name === 'generate_image'));
    return [reply.attachments.length, reply.artifactDeliveries.length, (await listAssets(projectId)).filter(asset => asset.name.startsWith('生图-')).length,
      reply.tools.find(tool => tool.name === 'save_asset')?.state];
  }, fixture), [1, 1, 1, 'done']);

  await page.click('.studio-roster-trigger');
  await page.waitForSelector('[data-remove-member="sound_designer"]');
  assert.equal(await page.$('[data-remove-member="director"]'), null);
  await page.click('[data-remove-member="sound_designer"]');
  await page.waitForSelector('[data-invite-member="sound_designer"]');
  assert.equal(await page.$('[data-remove-member="sound_designer"]'), null);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'member-removed.png') });
  await page.reload();
  await page.waitForSelector('.studio-roster-trigger');
  assert.equal(await page.$('.studio-roster-list [data-member="sound_designer"]'), null);
  assert.ok(await page.$('.studio-thread [data-chat-message="assistant"]:has(button[aria-label="查看音效的工作详情"]) audio'));
  await page.type('.studio-composer textarea', 'REMOVE_MEMBER_PROBE 请核对音效成员');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(() => document.querySelector('.studio-thread')?.textContent.includes('音效已被移出，请由群主重新邀请。'));
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  await page.click('.studio-roster-trigger');
  await page.click('[data-invite-member="sound_designer"]');
  await page.waitForSelector('[data-remove-member="sound_designer"]');

  await page.goto(origin + '/studio/tools?story=' + fixture.projectId);
  await page.waitForSelector('[aria-label="生成音频与视频"]');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('声音管理')).click());
  await page.waitForSelector('.studio-voice-list li');
  assert.match(await page.$eval('.studio-voice-list', element => element.textContent), /测试旁白/);
  await page.click('[aria-label="删除声音 voice-test"]');
  assert.equal(voiceDeleted, false, 'Opening confirmation must not delete the voice');
  await page.evaluate(() => [...document.querySelectorAll('.studio-voice-manager button')].find(button => button.textContent.includes('确认删除')).click());
  await page.waitForFunction(() => document.querySelector('.studio-voice-manager')?.textContent.includes('暂无自定义声音'));
  assert.equal(voiceDeleted, true);
  assert.deepEqual(errors, []);
  console.log('Verified image, audio and video loading states, media playback, source-backed assets, member removal and re-invitation');

} catch (error) {
  console.error(logs.slice(-4000));
  throw error;
} finally {
  await browser?.close();
  vite.kill();
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
