import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';
import { execFileSync } from 'node:child_process';

const temp = await mkdtemp(join(tmpdir(), 'lucid-media-generation-'));
const wave = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-f', 'wav', '-']);
const video = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=128x72:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']);
let mediaPosts = 0;
const provider = createServer(async (request, response) => {
  if (request.url === '/fixture.mp4') { response.writeHead(200, { 'Content-Type': 'video/mp4' }); response.end(video); return; }
  if (request.url === '/fixture.wav') { response.writeHead(200, { 'Content-Type': 'audio/wav' }); response.end(wave); return; }
  let raw = '';
  for await (const part of request) raw += part;
  if (request.url === '/v1/music/generations') {
    mediaPosts++;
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
    response.end(JSON.stringify({ code: 200, data: [{ task_id: 'task_' + requestBody.model.replace(/[^a-zA-Z0-9_-]/g, '_') }] })); return;
  }
  if (request.url.startsWith('/v1/tasks/')) {
    const sound = request.url.includes('seed-audio');
    response.end(JSON.stringify({ data: { status: 'completed', cost: .1, credits_cost: 1, result: {
      [sound ? 'audios' : 'videos']: [{ url: ['https://cdn1.suno.ai/fixture.' + (sound ? 'wav' : 'mp4')] }],
    } } })); return;
  }
  const body = JSON.parse(raw);
  if (!body.tools.some(tool => tool.function.name === 'generate_media')) {
    console.error('Missing media permission', request.url, body.tools.map(tool => tool.function.name));
    response.writeHead(400); response.end('{}'); return;
  }
  const done = body.messages.at(-1).role === 'tool';
  const prompt = JSON.stringify(body.messages.findLast(message => message.role === 'user'));
  const model = ['happywan', 'MiniMax-H3', 'seedance-2.5'].find(value => prompt.includes('VIDEO_' + value));
  const generation = model ? { kind: 'video', request: { model, prompt: '蓝色场景', duration: 5, resolution: model === 'MiniMax-H3' ? '768P' : '720P', aspect_ratio: '16:9' } }
    : prompt.includes('SEED_SOUND') ? { kind: 'sound', plannedSeconds: 5, request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: '雨声和问候', output_format: 'wav' } }
    : { kind: 'music', request: { model: 'suno', version: 'v6', custom: false, instrumental: true, prompt: '安静的配乐', audio_format: 'wav' } };
  const message = done ? { role: 'assistant', content: '配乐已保存到素材库。' } : { role: 'assistant', content: null,
    tool_calls: [{ id: 'media_call', type: 'function', function: { name: 'generate_media', arguments: JSON.stringify({
      generation,
    }) } }] };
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
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const response = await fetch(origin + '/api/director/agent/tools', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ type: 'image-config', apiKey: 'fake', baseUrl: 'https://api.apimart.ai/v1', options: { model: 'gpt-image-2.6-ext', version: 'flare', resolution: '1K' } }) });
  assert.equal(response.status, 200, await response.text());
  const fixture = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { ROLE_PRESETS } = await import('/src/director/crewProtocol.ts');
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ director: { toolIds: [...ROLE_PRESETS.director.defaultTools.filter(id => id !== 'read_skill'), 'generate_media'] } }));
    const projectId = 'local-media-generation';
    await db.createProject({ id: projectId, title: '媒体生成测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await db.listChats(projectId);
    return { projectId, chatId: chat.id };
  });
  const url = `${origin}/studio?story=${fixture.projectId}&chat=${fixture.chatId}`;
  await page.goto(url);
  await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea', '生成纯音乐配乐');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForSelector('.studio-media-generating');
  await page.waitForFunction(() => document.querySelectorAll('.studio-chat-media audio').length === 3);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(mediaPosts, 1);
  await page.click('.studio-chat-media [aria-label="播放媒体"]');
  await page.waitForSelector('.studio-chat-media [aria-label="暂停媒体"]');
  let expected = 3;
  for (const text of ['SEED_SOUND 生成声音', 'VIDEO_happywan 生成视频', 'VIDEO_MiniMax-H3 生成视频', 'VIDEO_seedance-2.5 生成视频']) {
    await page.type('.studio-composer textarea', text);
    await page.click('button[aria-label="发送消息"]');
    expected++;
    await page.waitForFunction(count => document.querySelectorAll('.studio-chat-media').length === count, {}, expected);
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  }
  assert.equal(mediaPosts, 5);
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.studio-chat-media').length === 7);
  const saved = await page.evaluate(async data => {
    const { listAssets } = await import('/src/studio/projectStore.ts');
    const { listArtifacts, readArtifact } = await import('/src/studio/artifactStore.ts');
    const refs = (await listArtifacts(data.projectId)).filter(item => item.ref.kind === 'asset');
    const artifacts = await Promise.all(refs.map(item => readArtifact({ projectId: data.projectId, actor: 'owner' }, item.ref)));
    return { count: (await listAssets(data.projectId)).length, origins: artifacts.map(item => item.body.origin) };
  }, fixture);
  assert.equal(saved.count, 7);
  assert.deepEqual(saved.origins.filter(item => item.model === 'suno').map(item => item.resultIndex).sort(), [1, 2, 3]);
  assert.equal(saved.origins.find(item => item.model === 'suno').credits, .68);
  assert.equal(mediaPosts, 5);
  assert.deepEqual(errors, []);
  console.log('Verified model generation, durable provider receipt, all tracks saved, inline playback and reload persistence');

} finally {
  await browser?.close();
  vite.kill();
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
