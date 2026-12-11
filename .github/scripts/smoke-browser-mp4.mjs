import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const fixture = [
  { op: 'os.config', autoStartQQ: false, autoLoginQQ: false, clockTime: '21:08', clockDate: '2010/11/19' },
  { op: 'scene', phase: 'desktop' },
  { op: 'qq.friends', mode: 'replace', friends: [{ id: 'test', nickname: '逐帧测试' }] },
  { op: 'qq.login' },
  { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'test' } },
  { op: 'camera.fit', target: 'window:qq-chat', duration: 600, fill: 0.82 },
  { op: 'type', target: 'qq.chat.input:test', text: '一二三四五六，逐帧渲染。', cps: 10, ime: false },
  { op: 'qq.incoming', from: 'test', text: '你好', instant: true },
  { op: 'wait', ms: 300 }, { op: 'camera.fade', opacity: 0.75, duration: 600 },
  { op: 'wait', ms: 100 }, { op: 'camera.fade', opacity: 0, duration: 450 }, { op: 'wait', ms: 450 },
];
const temp = await mkdtemp(join(tmpdir(), 'lucid-browser-mp4-'));
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const { port } = reservation.address();
await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
for (const stream of [vite.stdout, vite.stderr]) stream.on('data', chunk => { logs += chunk; });
let browser;
try {
  const deadline = Date.now() + 20_000;
  while (!await fetch(`${origin}/stage`).then(response => response.ok, () => false)) {
    if (Date.now() > deadline || vite.exitCode !== null) throw new Error(logs);
    await delay(100);
  }
  browser = await puppeteer.launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  const serverExports = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/director/export') serverExports.push(request.url());
  });
  await page.evaluateOnNewDocument(() => {
    window.showSaveFilePicker = async ({ suggestedName }) => {
      window.exportFilename = suggestedName;
      return (await navigator.storage.getDirectory()).getFileHandle('browser-smoke.mp4', { create: true });
    };
  });
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const { projectId, chatId } = await page.evaluate(async script => {
    const db = await import('/src/studio/projectStore.ts');
    const projectId = 'local-browser-mp4-smoke';
    await db.createProject({ id: projectId, title: '逐帧导出测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script });
    const [chat] = await db.listChats(projectId);
    return { projectId, chatId: chat.id };
  }, fixture.map(step => JSON.stringify(step)).join('\n'));
  await page.goto(`${origin}/studio?story=${projectId}&chat=${chatId}&view=stage`);
  await page.waitForSelector('.studio-render-button:not(:disabled)');
  assert.equal(await page.$eval('button[aria-label="MP4 导出方式"]', element => element.textContent.trim()), '本机逐帧渲染');
  await page.click('.studio-render-button');
  await page.waitForFunction(() => document.querySelector('.studio-activity')?.textContent.includes('MP4 已保存到本机'), { timeout: 90_000 });
  assert.match(await page.evaluate(() => window.exportFilename), /逐帧导出测试.*\.mp4$/);
  const file = await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('browser-smoke.mp4');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      handle.getFile().then(blob => reader.readAsDataURL(blob), reject);
    });
  });
  const mp4 = join(temp, 'browser.mp4');
  await writeFile(mp4, Buffer.from(file.split(',')[1], 'base64'));
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', mp4], { encoding: 'utf8' }));
  assert.deepEqual(streams.map(stream => stream.codec_name), ['h264', 'aac']);
  const [video, audio] = streams;
  assert.equal(video.avg_frame_rate, '30/1');
  assert.ok(Number(video.nb_frames) > 120);
  assert.ok(Math.abs(Number(video.duration) - Number(audio.duration)) < 0.07);
  const { frames } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'json', mp4], { encoding: 'utf8' }));
  assert.equal(frames.length, Number(video.nb_frames));
  assert.ok(frames.every((frame, index) => Math.abs(Number(frame.best_effort_timestamp_time) - index / 30) < 0.00001));
  const levels = execFileSync('ffmpeg', ['-v', 'error', '-i', mp4, '-an', '-vf', 'scale=32:24,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { encoding: 'utf8' });
  const luma = [...levels.matchAll(/YAVG=([\d.]+)/g)].map(match => Number(match[1]));
  assert.ok(luma.filter((value, index) => index > luma.length / 2 && luma[index - 1] - value > 0.7).length >= 8, 'Fade must contain changing intermediate frames');
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', mp4, '-vn', '-f', 's16le', '-ac', '1', '-']);
  assert.ok(pcm.some(byte => byte !== 0), 'QQ and keyboard audio must be encoded');
  console.log(`Verified ${frames.length} consecutive 30 fps frames, a smooth fade and audible AAC.`);

  const cancelled = await page.evaluate(async () => {
    const { renderBrowserMp4, browserScriptBlocker } = await import('/src/studio/browserMp4.ts');
    const parent = await navigator.storage.getDirectory();
    const handle = await parent.getFileHandle('cancel.mp4', { create: true });
    const writer = await handle.createWritable();
    await writer.write('existing contents');
    await writer.close();
    const controller = new AbortController();
    let error;
    try {
      const trial = renderBrowserMp4({ title: 'cancel', preset: '4:3', baseUrl: null, script: '{"op":"wait","ms":5000}' }, [], handle, controller.signal, () => controller.abort());
      let timeout;
      try {
        await Promise.race([trial, new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Browser cancellation did not settle')), 15_000); })]);
      } finally { clearTimeout(timeout); }
    } catch (failure) { error = failure.name; }
    let missingAnchor;
    try {
      await renderBrowserMp4({ title: 'invalid', preset: '4:3', baseUrl: null, script: '// comment\n{"op":"camera.fit","target":"window:missing"}' }, [], handle, AbortSignal.timeout(20_000), () => {});
    } catch (failure) { missingAnchor = failure.message; }
    return { error, missingAnchor, previous: await (await handle.getFile()).text(), frames: document.querySelectorAll('iframe[title="浏览器 MP4 导出舞台"]').length,
      blocker: browserScriptBlocker([{ line: 37, step: { op: 'cursor.dblclick', target: 'qqmusic.track:tr-wuding' } }]) };
  });
  assert.deepEqual(cancelled, { error: 'AbortError', missingAnchor: '第 2 行：未找到可见锚点：window:missing', previous: 'existing contents', frames: 0,
    blocker: '第 37 行使用了浏览器逐帧导出尚未支持的功能（QQ 音乐在线播放）' });
  assert.deepEqual(serverExports, []);
  assert.deepEqual(errors, []);
  if (process.env.BROWSER_MP4_SAMPLE) await copyFile(mp4, process.env.BROWSER_MP4_SAMPLE);
  console.log(`Verified ${frames.length} consecutive 30 fps frames, fade, AAC and cancel without a server export.`);
} finally {
  await browser?.close();
  if (vite.exitCode === null && vite.signalCode === null) {
    const exited = once(vite, 'exit');
    vite.kill('SIGTERM');
    await exited;
  }
  await rm(temp, { recursive: true, force: true });
}
