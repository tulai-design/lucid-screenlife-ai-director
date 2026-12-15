const stageBinding = { stageId: 'win7', engineVersion: 'win7-stage/4', capabilityVersion: 'win7-capabilities/2' };
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';

const temp = await mkdtemp(join(tmpdir(), 'lucid-published-media-'));
const portServer = createServer().listen(0, '127.0.0.1');
await once(portServer, 'listening');
const port = portServer.address().port;
await new Promise(resolve => portServer.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const browserPath = process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const server = spawn(process.execPath, ['dist-ssr/production.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port),
  TMPDIR: temp, DIRECTOR_PUBLISH_DIR: join(temp, 'published'), DIRECTOR_AI_CONFIG_DIR: join(temp, 'config'), DIRECTOR_STUDIO_PASSWORD: 'fixture-password', CHROME_BIN: browserPath },
  stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stdout.on('data', chunk => logs += chunk); server.stderr.on('data', chunk => logs += chunk);
let browser;
try {
  for (let i = 0; !await fetch(origin + '/healthz').then(r => r.ok).catch(() => false); i++) {
    if (i > 100 || server.exitCode !== null) throw Error(logs);
    await delay(100);
  }
  const login = await fetch(origin + '/api/auth/sign-in/username', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'studio', password: 'fixture-password' }) });
  assert.equal(login.status, 200, await login.text());
  const headers = { Origin: origin, Cookie: login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') };
  const clip = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=30:d=4',
    '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']);
  const assetId = '10000000-0000-4000-8000-000000000001';
  const script = [
    { op: 'scene', phase: 'desktop' }, { op: 'video.play', id: 'clip', src: 'asset:' + assetId },
    { op: 'wait', ms: 700 }, { op: 'audio.silence', muted: true }, { op: 'wait', ms: 1000 },
    { op: 'audio.silence', muted: false }, { op: 'wait', ms: 1000 }, { op: 'video.stop' },
  ].map(step => JSON.stringify(step)).join('\n');
  function form(value) {
    const form = new FormData(); form.set('request', JSON.stringify(value));
    form.set('asset:' + assetId, new Blob([clip], { type: 'video/mp4' }), 'clip.mp4');
    return form;
  }
  const published = await fetch(origin + '/api/director/publish', { method: 'POST', headers, body: form({
    stageBinding, projectId: 'media-verification', episodeId: 'episode:media-verification:1', episodeNumber: 1, projectTitle: '媒体验收', episodeTitle: '视频与静默',
    projectDescription: '', episodeDescription: '', baseUrl: null, framing: { preset: '16:9', stageScale: 'normal' }, script,
  }) });
  const work = await published.json();
  assert.equal(published.status, 201, JSON.stringify(work));
  browser = await launch({ executablePath: browserPath, headless: true, pipe: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(new URL(work.episodes[0].replayUrl, origin).href);
  await page.waitForSelector('[aria-label="播放"]:not(:disabled)');
  await page.click('[aria-label="播放"]');
  const stage = page.frames().find(frame => frame.url() === `${origin}/stage/win7?mode=replay`);
  await stage.waitForSelector('[data-director-video="clip"]');
  await stage.waitForFunction(() => document.querySelector('[data-director-video]').currentTime > .1);
  await page.click('[aria-label="暂停"]');
  const paused = await stage.$eval('[data-director-video]', video => video.currentTime);
  await delay(200);
  assert.ok(Math.abs(await stage.$eval('[data-director-video]', video => video.currentTime) - paused) < .1);
  await page.click('[aria-label="继续播放"]');
  await page.waitForSelector('[aria-label="重播"]');
  const galgame = await fetch(origin + '/api/director/publish', { method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({
      stageBinding: { stageId: 'galgame', engineVersion: 'galgame-stage/1', capabilityVersion: 'galgame-capabilities/1' },
      projectId: 'galgame-verification', episodeId: 'pilot', episodeNumber: 1, projectTitle: '放学以后', episodeTitle: '站台',
      projectDescription: '', episodeDescription: '', baseUrl: null, framing: { preset: '16:9', stageScale: 'large' },
      script: [{ op: 'work', title: '放学以后' }, { op: 'bg.show', id: 'bg', asset: 'station.night' },
        { op: 'say', id: 'line', text: '末班车到了。' }, { op: 'end', id: 'done', text: '完' }].map(item => JSON.stringify(item)).join('\n'),
    }) });
  const novel = await galgame.json();
  assert.equal(galgame.status, 201, JSON.stringify(novel));
  await page.goto(origin);
  const card = '[aria-label="查看《放学以后》详情与选集"]';
  await page.waitForSelector(card);
  await page.goto(origin + novel.episodes[0].replayUrl);
  await page.waitForSelector('[aria-label="播放"]:not(:disabled)');
  await page.click('[aria-label="播放"]');
  await page.waitForSelector('[aria-label="重播"]');
  const withdrawal = await fetch(origin + '/api/director/publish', { method: 'DELETE',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: novel.id, scope: 'work', updatedAt: novel.updatedAt }) });
  assert.equal(withdrawal.status, 200);
  await page.goto(origin);
  await page.waitForSelector('[aria-label="查看《媒体验收》详情与选集"]');
  assert.equal(await page.$(card), null);
  await browser.close(); browser = undefined;
  const exportUrl = origin + '/api/director/export';
  const retryHeaders = { ...headers, 'x-lucid-export-request': crypto.randomUUID() };
  const payload = { stageBinding, title: '媒体导出验收', preset: '16:9', baseUrl: null, script };
  const submit = request => fetch(exportUrl, { method: 'POST', headers: retryHeaders, body: form(request) });
  assert.equal((await submit({ ...payload, stageBinding: undefined })).status, 409);
  const posted = await submit(payload);
  assert.equal((await submit({ ...payload, stageBinding: { ...stageBinding, engineVersion: 'old' } })).status, 409);
  assert.equal((await submit({ ...payload, preset: '4:3' })).status, 409);
  assert.equal((await submit(payload)).status, 202);
  const initial = await posted.json(); assert.equal(posted.status, 202, JSON.stringify(initial));
  let job;
  for (let i = 0; i < 300; i++) {
    job = await (await fetch(origin + '/api/director/export/' + initial.id, { headers })).json();
    if (['failed', 'completed'].includes(job.status)) break;
    await delay(400);
  }
  assert.equal(job.status, 'completed', JSON.stringify(job));
  const path = join(temp, 'export.mp4');
  await writeFile(path, new Uint8Array(await (await fetch(origin + '/api/director/export/' + initial.id + '/file', { headers })).arrayBuffer()));
  const picture = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', path, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  let blue = 0;
  for (let i = 0; i < picture.length; i += 3) if (picture[i + 2] > 150 && picture[i] < 70) blue++;
  assert.ok(blue > 450, 'Server export lost video picture');
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-ar', '48000', '-ac', '1', '-f', 'f32le', '-']);
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  const rms = (start, end) => {
    const values = samples.slice(start * 48000, end * 48000);
    return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
  };
  assert.ok(rms(.3, .6) > .01, 'Video audio absent before silence');
  assert.ok(rms(1.05, 1.45) < .001, 'Master silence absent from exported AAC');
  assert.ok(rms(2.1, 2.5) > .01, 'Video audio did not return after silence');
  console.log('PASS: published video playback/pause/resume and server H.264/AAC export with all-channel silence');

  browser = await launch({ executablePath: browserPath, headless: true, pipe: true });
  const studio = await browser.newPage();
  await studio.setViewport({ width: 1280, height: 800 });
  await studio.goto(origin);
  await studio.evaluate(async () => {
    const auth = await fetch('/api/auth/sign-in/username', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'studio', password: 'fixture-password' }) });
    if (!auth.ok) throw Error('Studio sign-in failed');
  });
  await studio.goto(origin + '/studio/publications');
  await studio.waitForSelector('.pub-work');
  assert.equal(await studio.$eval('.pub-episode-link', link => new URL(link.href).searchParams.get('episode')), work.episodes[0].id);
  await studio.click('.pub-episodes .studio-danger-ghost');
  await studio.waitForSelector('.studio-delete-dialog');
  await studio.keyboard.press('Escape');
  await studio.waitForSelector('.studio-delete-dialog', { hidden: true });
  assert.doesNotMatch(await studio.$eval('.studio-sidebar', node => node.innerText), /自由体验导演台|体验模拟器/);
  await studio.click('.pub-summary [aria-label="发布选项"]');
  await studio.waitForSelector('.studio-project-menu .studio-project-remove', { visible: true });
  await studio.click('.studio-project-menu .studio-project-remove');
  await studio.waitForSelector('[role="dialog"]');
  await studio.keyboard.press('Escape');
  await studio.waitForSelector('[role="dialog"]', { hidden: true });
  assert.ok(await studio.$('.pub-work'));
  await studio.setViewport({ width: 375, height: 800 });
  assert.ok(await studio.$eval('.studio-page-scroll', node => node.scrollWidth <= node.clientWidth));
  await studio.click('.pub-setting [role="switch"]');
  await studio.waitForSelector('.pub-setting [data-state="unchecked"]');
  await studio.click('.pub-summary [aria-label="发布选项"]');
  await studio.waitForSelector('.studio-project-menu .studio-project-remove', { visible: true });
  await studio.click('.studio-project-menu .studio-project-remove');
  await studio.waitForSelector('[role="dialog"] [data-variant="destructive"]');
  await studio.click('[role="dialog"] [data-variant="destructive"]');
  await studio.waitForSelector('.pub-empty');
  await studio.click('.pub-empty .studio-project-continue');
  await studio.waitForSelector('.studio-episode-page:not(.studio-publications-page)');
  await studio.goto(origin);
  await studio.waitForFunction(() => document.body.innerText.includes('放映厅暂时没有作品'));
  await studio.goto(origin + '/simulator');
  await studio.waitForSelector('.simulator-play');
  await studio.click('.simulator-play[aria-label*="夏末晴空"]');
  await studio.waitForSelector('.published-replay [aria-label="播放"]:not(:disabled)');
  console.log('PASS: publication management, cancel, mobile withdrawal, hidden examples and simulator access');
} catch (error) { console.error(logs.slice(-3000)); throw error; }
finally {
  await browser?.close();
  server.kill(); await once(server, 'exit').catch(() => {});
  await rm(temp, { recursive: true, force: true });
}
