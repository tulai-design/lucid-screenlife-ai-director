import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

async function verifyLocalCut(page, folder) {
  const tone = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=740:duration=0.35:sample_rate=48000', '-f', 'wav', '-']);
  const { id, chatId } = await page.evaluate(async audio => {
    const db = await import('/src/studio/projectStore.ts');
    const id = 'local-cut-smoke';
    await db.createProject({ stageId: 'galgame', id, title: '雾港', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
    const solid = async color => {
      const canvas = document.createElement('canvas');
      canvas.width = 320; canvas.height = 180;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color; ctx.fillRect(0, 0, 320, 180);
      return new File([await new Promise(resolve => canvas.toBlob(resolve))], `${color}.png`, { type: 'image/png' });
    };
    const media = await db.addProjectFiles(id, [await solid('red'), await solid('blue'), new File([Uint8Array.from(atob(audio), c => c.charCodeAt(0))], 'tone.wav', { type: 'audio/wav' })]);
    const assets = Object.fromEntries(media.map((asset, i) => [['red', 'blue', 'tone'][i], { type: i === 2 ? 'audio' : 'image', src: `asset:${asset.id}` }]));
    const script = [
      { op: 'work', title: '雾港', assets },
      { op: 'bg.show', id: 'sky', asset: 'red' },
      { op: 'say', id: 'first', text: '到站了。', durationMs: 400, holdMs: 500 },
      { op: 'bg.show', id: 'change', asset: 'blue' },
      { op: 'say', id: 'second', text: '下一站。', voice: 'tone', durationMs: 573 },
      { op: 'end', id: 'end', text: '完' },
    ].map(step => JSON.stringify(step)).join('\n');
    const [episode] = await db.listEpisodes(id);
    await db.updateEpisode(id, episode.id, e => ({ ...e, script }));
    return { id, chatId: (await db.listChats(id))[0].id };
  }, tone.toString('base64'));
  await page.goto(`${origin}/studio?story=${id}&chat=${chatId}&view=stage`);
  await page.waitForSelector('.studio-render-button:not(:disabled)');
  assert.equal(await page.$eval('[aria-label="MP4 导出方式"]', el => el.textContent), '本机逐帧渲染');
  await page.click('.studio-render-button');
  await page.waitForFunction(() => window.exportFilename && !document.querySelector('.studio-render-button:disabled'), { timeout: 60_000 });
  await page.waitForFunction(() => document.body.innerText.includes('MP4 已保存到本机'), { timeout: 3000 }).catch(async () => {
    throw Error(await page.evaluate(() => document.querySelector('.studio-activity')?.innerText || document.body.innerText.slice(-320)));
  });
  const path = join(folder, 'cut.mp4');
  await readExport(page, path);
  const [v, a] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path])).streams;
  assert.deepEqual([v.codec_name, v.width, v.height, v.avg_frame_rate, +v.nb_frames, a.codec_name, +a.sample_rate, a.channels],
    ['h264', 1920, 1080, '30/1', 45, 'aac', 48000, 2]);
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'crop=80:80,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  for (const i of [0, 26, 27, 44]) assert.ok(rgb[i * 3 + (i < 27 ? 0 : 2)] > 180, `Wrong picture at ${i}`);
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-ac', '1', '-f', 's16le', '-']);
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  const peak = (from, to) => samples.subarray(from * 48, to * 48).reduce((max, n) => Math.max(max, Math.abs(n)), 0);
  const onset = samples.findIndex(n => Math.abs(n) > 500) / 48;
  assert.ok(Math.abs(onset - 900) < 10, `Voice should start at 900 ms, got ${onset} ms`);
  assert.ok(peak(0, 860) < 10 && peak(950, 1200) > 500 && peak(1300, 1450) < 10, 'Voice must follow the held beat');
  assert.ok(Math.abs(+a.duration - +v.duration) < .05);
  console.log(`Verified local Galgame MP4 with project assets, ${v.nb_frames} frames, cut at 900 ms, voice at ${onset} ms.`);

  // This cut has no other sounds. The keyboard must remain audible without a voice or music track.
  await page.evaluate(async () => {
    const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
    const { stageBinding } = await import('/src/stages/registry.ts');
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('browser-smoke.mp4');
    const script = [
      { op: 'work', title: '站台', typingSound: true, actors: { lu: { name: '陆遥', default: 'quiet', expressions: { quiet: 'xia.quiet', smile: 'xia.smile' } } } },
      { op: 'bg.show', id: 'hall', asset: 'station.night' },
      { op: 'actor.show', id: 'enter', actor: 'lu', slot: 'right' },
      { op: 'say', id: 'promise', actor: 'lu', text: '那就明天见。', durationMs: 800, direction: { cues: [{ phrase: '明天', expression: 'smile' }] } },
      { op: 'end', id: 'finish', text: '完' },
    ].map(step => JSON.stringify(step)).join('\n');
    await renderBrowserMp4({ stageBinding: stageBinding('galgame'), title: '站台', script, baseUrl: null, preset: '16:9',
      resolution: '1440p', quality: 'standard' }, [], handle, AbortSignal.timeout(30_000), () => {});
  });
  const typing = join(folder, 'typing.mp4');
  await readExport(page, typing);
  const [picture] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', typing])).streams;
  assert.deepEqual([picture.width, picture.height, +picture.nb_frames], [2560, 1440, 24]);
  const keys = execFileSync('ffmpeg', ['-v', 'error', '-i', typing, '-vn', '-ac', '1', '-f', 's16le', '-']);
  assert.ok(new Int16Array(keys.buffer, keys.byteOffset, keys.length / 2).some(n => Math.abs(n) > 50), 'Missing typing sound');
  console.log('Verified 1440p local Galgame MP4 with typing sound.');
}

async function readExport(page, path) {
  const data = await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('browser-smoke.mp4');
    const reader = new FileReader();
    const read = new Promise((resolve, reject) => { reader.onload = () => resolve(reader.result); reader.onerror = reject; });
    reader.readAsDataURL(await handle.getFile());
    return read;
  });
  await writeFile(path, Buffer.from(data.split(',')[1], 'base64'));
}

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
  browser = await puppeteer.launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true, protocolTimeout: 720_000 });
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
  await verifyLocalCut(page, temp);
  const { projectId, chatId } = await page.evaluate(async script => {
    const db = await import('/src/studio/projectStore.ts');
    const projectId = 'local-browser-mp4-smoke';
    await db.createProject({ stageId: 'win7', id: projectId, title: '逐帧导出测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script });
    const [chat] = await db.listChats(projectId);
    return { projectId, chatId: chat.id };
  }, fixture.map(step => JSON.stringify(step)).join('\n'));
  await page.goto(`${origin}/studio?story=${projectId}&chat=${chatId}&view=stage`);
  await page.waitForSelector('.studio-render-button:not(:disabled)');
  assert.equal(await page.$eval('button[aria-label="MP4 导出方式"]', element => element.textContent.trim()), '本机逐帧渲染');
  await page.click('.studio-render-button');
  await page.waitForFunction(() => document.querySelector('.studio-activity')?.textContent.includes('MP4 已保存到本机'), { timeout: 90_000 });
  assert.match(await page.evaluate(() => window.exportFilename), /逐帧导出测试.*\.mp4$/);
  const mp4 = join(temp, 'browser.mp4');
  await readExport(page, mp4);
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

  const laptop = await readFile('public/stories/seven-day-warranty-2010/story.jsonl', 'utf8');
  // Reproduce the reported opening card with the same framing on a Retina display.
  const laptopOpening = laptop.split('\n').find(line => line.startsWith('{'));
  assert.equal(JSON.parse(laptopOpening).op, 'camera.fade');
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
  const openingData = await page.evaluate(async script => {
    const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('laptop-opening.mp4', { create: true });
    const wallpaper = document.createElement('canvas');
    wallpaper.width = 1280;
    wallpaper.height = 720;
    const ctx = wallpaper.getContext('2d');
    ['#e52424', '#1bca32', '#2435e5', '#e3d918'].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect((i % 2) * 640, Math.floor(i / 2) * 360, 640, 360);
    });
    const assetId = crypto.randomUUID();
    const file = await new Promise(resolve => wallpaper.toBlob(resolve));
    const rows = [
      { op: 'wait', ms: 1400 },
      { op: 'scene', phase: 'desktop', wallpaperUrl: `asset:${assetId}` },
      { op: 'camera.fade', opacity: 0, duration: 0 },
      { op: 'wait', ms: 1000 },
    ];
    await renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding('win7'),
      title: '七天包换', script: [script, ...rows.map(row => JSON.stringify(row))].join('\n'), baseUrl: '/stories/seven-day-warranty-2010/',
      preset: '16:9', stageScale: 'large', resolution: '1080p', quality: 'high',
    }, [{ id: assetId, file }], handle, AbortSignal.timeout(60000), () => {});
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      handle.getFile().then(blob => reader.readAsDataURL(blob), reject);
    });
  }, laptopOpening);
  const openingMp4 = join(temp, 'laptop-opening.mp4');
  await writeFile(openingMp4, Buffer.from(openingData.split(',')[1], 'base64'));
  if (process.env.BROWSER_MP4_OPENING_SAMPLE) {
    execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', openingMp4, '-frames:v', '1', '-y', process.env.BROWSER_MP4_OPENING_SAMPLE]);
  }
  const { streams: [openingVideo] } = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'json', openingMp4,
  ], { encoding: 'utf8' }));
  assert.deepEqual(openingVideo, { width: 1920, height: 1080 });
  const titlePixels = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', openingMp4, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 3 * 1024 * 1024 });
  const titleBounds = { left: 1920, right: 0, top: 1080, bottom: 0 };
  for (const [index, gray] of titlePixels.entries()) {
    if (gray < 145) continue;
    const x = index % 1920, y = Math.floor(index / 1920);
    titleBounds.left = Math.min(titleBounds.left, x);
    titleBounds.right = Math.max(titleBounds.right, x);
    titleBounds.top = Math.min(titleBounds.top, y);
    titleBounds.bottom = Math.max(titleBounds.bottom, y);
  }
  assert.ok(titleBounds.right > titleBounds.left && titleBounds.bottom > titleBounds.top, 'The title should be visible in the MP4');
  assert.ok(Math.abs((titleBounds.left + titleBounds.right) / 2 - 960) < 30 &&
    Math.abs((titleBounds.top + titleBounds.bottom) / 2 - 540) < 45, `The opening title must stay centered: ${JSON.stringify(titleBounds)}`);
  const desktopPixels = execFileSync('ffmpeg', ['-v', 'error', '-ss', '2', '-i', openingMp4, '-frames:v', '1',
    '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const colorAt = (x, y) => [...desktopPixels.subarray((y * 160 + x) * 3, (y * 160 + x) * 3 + 3)].map(channel => channel > 120);
  assert.deepEqual([colorAt(40, 21), colorAt(120, 21), colorAt(40, 67), colorAt(120, 67)], [
    [true, false, false], [false, true, false], [false, false, true], [true, true, false],
  ], 'All four stage quadrants must appear in the final MP4');
  console.log('Verified centered opening title and all four desktop quadrants at 16:9, 1.5×, 1080p, high quality and DPR 2.');
  await page.setViewport({ width: 1440, height: 1000 });

  const cancelled = await page.evaluate(async () => {
    const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
    const parent = await navigator.storage.getDirectory();
    const handle = await parent.getFileHandle('cancel.mp4', { create: true });
    const writer = await handle.createWritable();
    await writer.write('existing contents');
    await writer.close();
    const failures = [];
    for (const [stage, preset, script] of [
      ['win7', '4:3', '{"op":"wait","ms":5000}'],
      ['galgame', '16:9', '{"op":"work","title":"取消"}\n{"op":"wait","id":"hold","ms":5000}\n{"op":"end","id":"end","text":"完"}'],
    ]) {
      const controller = new AbortController();
      const trial = renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding(stage), title: 'cancel', preset, baseUrl: null, script }, [], handle, controller.signal, () => controller.abort());
      let timeout;
      try {
        await Promise.race([trial, new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Browser cancellation did not settle')), 15_000); })]);
      } catch (failure) { failures.push(failure.name); }
      finally { clearTimeout(timeout); }
    }
    let missingAnchor;
    try {
      await renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding('win7'), title: 'invalid', preset: '4:3', baseUrl: null, script: '// comment\n{"op":"camera.fit","target":"window:missing"}' }, [], handle, AbortSignal.timeout(20_000), () => {});
    } catch (failure) { missingAnchor = failure.message; }
    return { failures, missingAnchor, previous: await (await handle.getFile()).text(), frames: document.querySelectorAll('iframe[title="浏览器 MP4 导出舞台"]').length };
  });
  assert.deepEqual(cancelled, { failures: ['AbortError', 'AbortError'], missingAnchor: '第 2 行：未找到可见锚点：window:missing', previous: 'existing contents', frames: 0 });

  // Use the real story anchors and an identifiable online audio fixture, with no dependency on a music provider.
  const original = await readFile('public/stories/autumn-camera-2010/story.jsonl', 'utf8');
  const musicExcerpt = original.split('\n').slice(0, 39).join('\n') + '\n{"op":"wait","ms":1800}';
  const tone = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=659:r=48000:d=8', '-f', 'wav', '-']);
  let musicReads = 0;
  const musicFixture = request => {
    const url = new URL(request.url());
    if (url.searchParams.get('id') === '5257138' && url.searchParams.get('type') === 'url') {
      musicReads++;
      return request.respond({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' }, body: tone });
    }
    return request.continue();
  };
  await page.setRequestInterception(true);
  page.on('request', musicFixture);
  const mediaSample = await page.evaluate(async script => {
    const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('music.mp4', { create: true });
    const options = { title: '音乐、开机与系统场次', preset: '4:3', baseUrl: '/stories/autumn-camera-2010/' };
    const intro = [
      { op: 'scene', phase: 'welcome' }, { op: 'wait', ms: 400 },
      { op: 'os.boot', from: 'video', waitFor: 'video' }, { op: 'wait', ms: 3200 },
      { op: 'scene', phase: 'desktop' }, { op: 'os.bsod' }, { op: 'wait', ms: 150 },
      { op: 'os.bsod.clear' }, { op: 'os.screensaver', mode: 'bubbles' },
      { op: 'os.shutdown', to: 'shutdown' }, { op: 'wait', ms: 400 },
      { op: 'scene', phase: 'off' }, { op: 'wait', ms: 200 },
      { op: 'scene', phase: 'desktop' }, { op: 'audio.sfx', sound: 'qq-nudge' }, { op: 'wait', ms: 500 },
    ].map(row => JSON.stringify(row)).join('\n');
    const outcome = await renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding('win7'), ...options, script: intro + '\n' + script }, [], handle, AbortSignal.timeout(120_000), () => {});
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      handle.getFile().then(file => reader.readAsDataURL(file), reject);
    });
    return { ...outcome, data };
  }, musicExcerpt);
  assert.equal(musicReads, 1, 'Only the selected track should be fetched once');
  const musicMp4 = join(temp, 'music.mp4');
  await writeFile(musicMp4, Buffer.from(mediaSample.data.split(',')[1], 'base64'));
  const filtered = execFileSync('ffmpeg', ['-v', 'error', '-sseof', '-1', '-i', musicMp4, '-vn', '-af', 'bandpass=f=659:t=h:w=12', '-f', 'f32le', '-ac', '1', '-']);
  const samples = new Float32Array(filtered.buffer, filtered.byteOffset, filtered.byteLength / 4);
  assert.ok(samples.reduce((energy, value) => energy + value ** 2, 0) / samples.length > 0.0003, 'Expected the online soundtrack in the final AAC samples');
  const bootFrames = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', musicMp4, '-an', '-t', '2', '-vf', 'crop=420:300,scale=64:48', '-f', 'framemd5', '-'], { encoding: 'utf8' });
  const bootHashes = bootFrames.split('\n').filter(line => /^\d+,/.test(line)).map(line => line.split(',').at(-1).trim());
  assert.ok(new Set(bootHashes).size > 10, 'The boot video must advance within the exported frames');
  console.log(`Verified simulated system phases, virtual boot video, and the selected QQ Music soundtrack in ${mediaSample.frames} frames.`);
  if (process.env.BROWSER_MP4_FULL_STORIES) {
    for (const story of process.env.BROWSER_MP4_FULL_STORIES.split(',')) {
      const full = await browser.newPage();
      await full.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
      full.on('pageerror', error => errors.push(error.message));
      await full.goto(`${origin}/studio`);
      await full.waitForSelector('.studio-chat-welcome');
      await full.exposeFunction('reportBrowserExportProgress', frames => console.log(`${story}: ${frames} frames`));
      const outcome = await full.evaluate(async story => {
        const baseUrl = `/stories/${story}/`;
        const script = await (await fetch(`${baseUrl}story.jsonl`)).text();
        const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
        const handle = await (await navigator.storage.getDirectory()).getFileHandle(`${story}.mp4`, { create: true });
        const outcome = await renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding('win7'), title: story, preset: '16:9', stageScale: 'large', resolution: '1080p', quality: 'high', baseUrl, script }, [], handle,
          AbortSignal.timeout(660_000), frames => { if (frames % 1500 === 0) void window.reportBrowserExportProgress(frames); });
        const { size } = await handle.getFile();
        return { ...outcome, size };
      }, story);
      assert.ok(outcome.frames > 1500 && outcome.size > 100_000, JSON.stringify(outcome));
      console.log(`Verified full story ${story}: ${outcome.frames} frames, ${outcome.seconds}s, ${outcome.size} bytes.`);
      await full.close();
    }
  }
  assert.deepEqual(serverExports, []);
  assert.deepEqual(errors, []);
  if (process.env.BROWSER_MP4_SAMPLE) await copyFile(mp4, process.env.BROWSER_MP4_SAMPLE);
  console.log(`Verified ${frames.length} consecutive 30 fps frames, fade, AAC and cancel without a server export.`);
} catch (error) {
  console.error(logs.slice(-4000));
  throw error;
} finally {
  await browser?.close();
  if (vite.exitCode === null && vite.signalCode === null) {
    const exited = once(vite, 'exit');
    vite.kill('SIGTERM');
    await exited;
  }
  await rm(temp, { recursive: true, force: true });
}
