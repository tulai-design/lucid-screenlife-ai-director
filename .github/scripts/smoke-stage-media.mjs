import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const temp = await mkdtemp(join(tmpdir(), 'lucid-artifacts-'));
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', value => { logs += value; }); vite.stderr.on('data', value => { logs += value; });
let browser;
try {
  for (let i = 0; !await fetch(origin).then(r => r.ok).catch(() => false); i++) { if (i > 100) throw new Error(logs); await new Promise(resolve => setTimeout(resolve, 100)); }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 960 }); await page.goto(`${origin}/stage/win7`); await page.waitForFunction(() => Boolean(window.__SIM_DIRECTOR__));
  const opening = await page.evaluate(async () => {
    const director = window.__SIM_DIRECTOR__;
    const curtain = document.querySelector('[data-director-curtain]');
    const fade = duration => JSON.stringify({ op: 'camera.fade', duration, opacity: 1, text: '第一幕', subtext: '门外' });
    const prepare = async script => {
      await director.prepareRecording(script);
      return [getComputedStyle(curtain).opacity, curtain.textContent, director.getStatus()];
    };
    const timed = await prepare(fade(200));
    const later = await prepare('{"op":"wait","ms":50}\n' + fade(0));
    const instant = await prepare('// ===== Scene 01 =====\n' + fade(0));
    await director.run('{"op":"camera.fade","duration":0,"opacity":0}');
    return { timed, later, instant };
  });
  assert.deepEqual(opening, {
    timed: ['0', '', 'idle'], later: ['0', '', 'idle'], instant: ['1', '第一幕门外', 'idle'],
  });
  const clip = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=30:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']);
  const wave = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=220:d=2', '-f', 'wav', '-']);
  await writeFile('public/stage-media-smoke.mp4', clip);
  await writeFile('public/stage-media-smoke.wav', wave);
  await page.goto(origin + '/stage/win7');
  await page.waitForFunction(() => Boolean(window.__SIM_DIRECTOR__));
  await page.evaluate(() => {
    window.mediaResult = undefined;
    void window.__SIM_DIRECTOR__.run([
      { op: 'scene', phase: 'desktop' },
      { op: 'audio.play', id: 'rain', src: '/stage-media-smoke.wav', loop: true, volume: .5 },
      { op: 'video.play', id: 'clip', src: '/stage-media-smoke.mp4', x: 80, y: 90, width: 320, height: 180, muted: true, loop: true },
      { op: 'audio.volume', id: 'rain', volume: 0, duration: 600 },
      { op: 'wait', ms: 4000 },
      { op: 'video.stop', id: 'clip' }, { op: 'audio.stop', id: 'rain' },
    ].map(step => JSON.stringify(step)).join('\n')).then(result => window.mediaResult = result);
  });
  await page.waitForSelector('[data-director-video="clip"]');
  await page.waitForFunction(() => document.querySelector('[data-director-video]').currentTime > .2);
  await page.evaluate(() => window.__SIM_DIRECTOR__.pause());
  const paused = await page.$eval('[data-director-video]', video => video.currentTime);
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.ok(Math.abs(await page.$eval('[data-director-video]', video => video.currentTime) - paused) < .06);
  await page.evaluate(() => window.__SIM_DIRECTOR__.resume());
  await page.waitForFunction(() => window.mediaResult);
  assert.equal(await page.evaluate(() => window.mediaResult.status), 'completed');
  assert.equal(await page.$('[data-director-video]'), null);
  const swap = await page.evaluate(async () => {
    const { StageVideo } = await import('/src/stages/win7/director/StageVideo.ts');
    const plane = document.querySelector('.director-camera-plane');
    const videos = new StageVideo(() => plane);
    const step = { op: 'video.play', id: 'full', src: '/stage-media-smoke.mp4', muted: true };
    const signal = new AbortController().signal;
    const play = () => videos.play(step, step.src, true, signal);
    const visible = () => [...plane.querySelectorAll('[data-director-video]')].filter(el => getComputedStyle(el).visibility === 'visible');
    try {
      await play();
      const current = visible()[0];
      const coversTaskbar = Number(getComputedStyle(current).zIndex) > Number(getComputedStyle(plane.querySelector('.w7-taskbar')).zIndex);
      const replacement = videos.play(step, step.src, false, signal);
      const keptFrame = visible().length === 1 && visible()[0] === current;
      videos.pause();
      const next = [...plane.querySelectorAll('[data-director-video]')].at(-1);
      if (next.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise(resolve => next.addEventListener('loadeddata', resolve, { once: true }));
      }
      await new Promise(resolve => requestAnimationFrame(resolve));
      const heldWhilePaused = next.paused && visible().length === 1 && visible()[0] === current;
      videos.resume();
      await replacement;
      const replaced = !current.isConnected && visible().length === 1 && visible()[0].readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      const cancelled = play();
      videos.stop('full');
      await cancelled;
      return { coversTaskbar, keptFrame, heldWhilePaused, replaced, pending: plane.querySelectorAll('[data-director-video]').length };
    } finally { videos.stop(); }
  });
  assert.deepEqual(swap, { coversTaskbar: true, keptFrame: true, heldWhilePaused: true, replaced: true, pending: 0 });
  const waiting = await page.evaluate(async () => window.__SIM_DIRECTOR__.run([
    { op: 'video.play', id: 'wait', src: '/stage-media-smoke.mp4', muted: true, wait: true },
    { op: 'video.stop' },
  ].map(step => JSON.stringify(step)).join('\n')));
  assert.equal(waiting.status, 'completed');
  const bad = await page.evaluate(async () => window.__SIM_DIRECTOR__.run('{"op":"video.play","id":"missing","src":"/missing-video.mp4"}'));
  assert.equal(bad.status, 'failed');
  await page.evaluate(() => {
    window.mediaResult = undefined;
    void window.__SIM_DIRECTOR__.run('{"op":"video.play","id":"stopped","src":"/stage-media-smoke.mp4","muted":true,"wait":true}').then(result => window.mediaResult = result);
  });
  await page.waitForSelector('[data-director-video="stopped"]');
  await page.evaluate(() => window.__SIM_DIRECTOR__.stop());
  await page.waitForFunction(() => window.mediaResult);
  assert.equal(await page.evaluate(() => window.mediaResult.status), 'stopped');
  assert.equal(await page.$('[data-director-video]'), null);
  await page.goto(origin + '/studio');
  await page.waitForSelector('.studio-chat-welcome');
  const encoded = await page.evaluate(async () => {
    const { renderBrowserMp4 } = await import('/src/studio/browserMp4.ts');
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('stage-media.mp4', { create: true });
    await renderBrowserMp4({ stageBinding: (await import('/src/stages/registry.ts')).stageBinding('win7'), title: '视频声音验收', preset: '16:9', resolution: '1080p', stageScale: 'normal', baseUrl: null,
      script: [
        { op: 'scene', phase: 'desktop' },
        { op: 'video.play', id: 'export', src: '/stage-media-smoke.mp4', wait: true },
        { op: 'wait', ms: 200 },
        { op: 'video.stop' },
      ].map(step => JSON.stringify(step)).join('\n'),
    }, [], handle, AbortSignal.timeout(60000), () => {});
    const file = await handle.getFile();
    return await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file); });
  });
  const output = join(temp, 'stage-video.mp4');
  await writeFile(output, Buffer.from(encoded.split(',')[1], 'base64'));
  const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', output], { encoding: 'utf8' }));
  assert.deepEqual(metadata.streams.map(stream => stream.codec_name), ['h264', 'aac']);
  const picture = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.8', '-i', output, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  let blue = 0;
  for (let i = 0; i < picture.length; i += 3) if (picture[i + 2] > 170 && picture[i] < 50) blue++;
  assert.ok(blue > 450, 'Offline export lost the video image');
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', output, '-vn', '-f', 's16le', '-ac', '1', '-']);
  assert.ok(pcm.some(byte => byte !== 0), 'Offline export lost video audio');
  await page.goto(origin + '/stage/win7');
  await page.waitForFunction(() => Boolean(window.__SIM_DIRECTOR__));
  const recall = await page.evaluate(async () => window.__SIM_DIRECTOR__.run([
    { op: 'os.config', autoStartQQ: false, autoLoginQQ: false, clockTime: '21:35' },
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'qq.friends', mode: 'replace', friends: [{ id: 'friend', nickname: '测试好友' }] },
    { op: 'qq.login' },
    { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'friend' } },
    { op: 'qq.history', targetId: 'friend', messages: [
      { id: 'earlier', sender: 'friend', text: '上一条', time: '21:34:58' },
      { id: 'keep', sender: 'friend', text: '保留消息' }, { id: 'remove', sender: 'friend', text: '即将撤回' },
    ] },
    { op: 'wait', ms: 100 },
    { op: 'qq.recall', friendId: 'friend', messageId: 'remove' },
    { op: 'qq.incoming', from: 'friend', text: '在吗', instant: true },
    { op: 'type', target: 'qq.chat.input:friend', text: '在', ime: false, submit: true },
    { op: 'os.config', clockTime: '21:36' },
    { op: 'qq.incoming', from: 'friend', text: '好', instant: true },
    { op: 'os.config', clockTime: null },
    { op: 'qq.incoming', from: 'friend', text: '再见', instant: true },
    { op: 'os.balloon', title: '通知', message: '真实锚点' },
    { op: 'wait', ms: 100 },
  ].map(step => JSON.stringify(step)).join('\n')));
  assert.equal(recall.status, 'completed');
  assert.match(await page.$eval('.qq-chat-messages', element => element.innerText), /保留消息/);
  assert.match(await page.$eval('.qq-chat-messages', element => element.innerText), /撤回了一条消息/);
  assert.doesNotMatch(await page.$eval('.qq-chat-messages', element => element.innerText), /即将撤回/);
  const times = await page.$$eval('.qq-chat-messages .qq-msg-header', nodes => nodes.map(node => node.innerText.trim().split(/\s+/).at(-1)));
  assert.deepEqual(times.slice(0, -1), ['21:34:58', '21:35', '21:35', '21:35', '21:36']);
  assert.match(times.at(-1), /^\d\d:\d\d:\d\d$/);
  await page.waitForSelector('[data-director-id="desktop.notification"]');
  const invalidRecall = await page.evaluate(() => window.__SIM_DIRECTOR__.run('{"op":"qq.recall","friendId":"friend","messageId":"missing"}'));
  assert.equal(invalidRecall.status, 'failed');
  const instanceId = await page.$eval('[data-director-id="window:qq-chat"]', element => element.dataset.windowId);
  const positioned = await page.evaluate(id => window.__SIM_DIRECTOR__.run(JSON.stringify({ op: 'os.layout', instanceId: id, x: 50, y: 70, width: 640, height: 540 })), instanceId);
  assert.equal(positioned.status, 'completed');
  const box = await page.$eval('[data-director-id="window:qq-chat"]', element => ({ left: element.style.left, top: element.style.top, width: element.style.width, height: element.style.height }));
  assert.deepEqual(box, { left: '50px', top: '70px', width: '640px', height: '540px' });
  const gain = await page.evaluate(async () => {
    const { OfflineStageAudio } = await import('/src/director/offlineStageAudio.ts');
    let now = 0;
    const mixer = new OfflineStageAudio(() => now, new AbortController().signal);
    await mixer.play('tone', '/stage-media-smoke.wav', 1, true, false);
    now = .5; mixer.volume('tone', 0, .5);
    const output = await mixer.mix(0, 72000);
    const data = output.getChannelData(0);
    const rms = (start, end) => Math.sqrt(data.slice(start, end).reduce((sum, value) => sum + value * value, 0) / (end - start));
    return { before: rms(12000, 20000), fade: rms(36000, 42000), after: rms(50000, 65000) };
  });
  assert.ok(gain.before > .02);
  assert.ok(gain.fade < gain.before / 2);
  assert.ok(gain.after < .00001);
  const silence = await page.evaluate(async () => {
    const { OfflineStageAudio } = await import('/src/director/offlineStageAudio.ts');
    const { soundEngine } = await import('/src/stages/win7/utils/sound.ts');
    let now = 0;
    const mixer = new OfflineStageAudio(() => now, new AbortController().signal);
    await mixer.play('tone', '/stage-media-smoke.wav', 1, true, false);
    now = .5; mixer.silence(true); now = 1; mixer.silence(false);
    const output = await mixer.mix(0, 72000), data = output.getChannelData(0);
    const rms = (start, end) => Math.sqrt(data.slice(start, end).reduce((sum, value) => sum + value * value, 0) / (end - start));
    await window.__SIM_DIRECTOR__.run('{"op":"audio.silence","muted":true}');
    const muted = soundEngine.sceneMuted;
    window.__SIM_DIRECTOR__.stop();
    return { before: rms(12000, 20000), silent: rms(27000, 45000), after: rms(51000, 68000), muted, reset: soundEngine.sceneMuted };
  });
  assert.ok(silence.before > .02 && silence.after > .02);
  assert.equal(silence.silent, 0);
  assert.equal(silence.muted, true);
  assert.equal(silence.reset, false);
  assert.deepEqual(errors, []);
  console.log('PASS: video pause/resume, loop, wait, stop, broken media failure and audio fade in the real stage');
} finally {
  await browser?.close();
  vite.kill('SIGTERM');
  await once(vite, 'exit').catch(() => {});
  await rm('public/stage-media-smoke.mp4', { force: true });
  await rm('public/stage-media-smoke.wav', { force: true });
  await rm(temp, { recursive: true, force: true });
}
