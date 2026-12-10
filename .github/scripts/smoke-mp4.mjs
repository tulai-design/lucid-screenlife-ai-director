import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = process.env.SCREENLIFE_SMOKE_ORIGIN ?? 'http://127.0.0.1';
const exportPath = `${origin}/api/director/export`;
const password = process.env.DIRECTOR_STUDIO_PASSWORD;
const smokeDir = process.env.SCREENLIFE_SMOKE_OUTPUT ?? '/tmp';
const assetId = '46745ace-9f37-4adc-9376-79556003deb0';
const fixture = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=320x180', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-']);
await mkdir(smokeDir, { recursive: true });

for (let attempt = 0; attempt < 40; attempt++) {
  const health = await fetch(`${origin}/healthz`).catch(() => undefined);
  if (health?.ok) break;
  if (attempt === 39) throw new Error('Production service did not start');
  await delay(250);
}

assert.equal((await fetch(exportPath)).status, 401);
const login = await fetch(`${origin}/api/auth/sign-in/username`, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'studio', password }),
});
assert.equal(login.status, 200, await login.text());
const cookie = login.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');
const auth = { Origin: origin, Cookie: cookie };
const availability = await fetch(exportPath, { headers: auth });
assert.deepEqual(await availability.json(), { available: true });

async function waitForExport(jobUrl) {
  let job;
  for (let attempt = 0; attempt < 180; attempt++) {
    await delay(400);
    const result = await fetch(jobUrl, { headers: auth });
    assert.equal(result.status, 200);
    job = await result.json();
    if (['completed', 'failed', 'cancelled'].includes(job.status)) break;
  }
  assert.equal(job?.status, 'completed', JSON.stringify(job));
  return job;
}

async function downloadFile(jobUrl, path, job, width, height) {
  const download = await fetch(`${jobUrl}/file`, { headers: auth });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'video/mp4');
  const video = new Uint8Array(await download.arrayBuffer());
  assert.equal(video.byteLength, job.sizeBytes);
  await writeFile(path, video);
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path], { encoding: 'utf8' }));
  assert.deepEqual(streams.filter(stream => stream.codec_type === 'video').map(({ codec_name, width, height }) => ({ codec_name, width, height })), [
    { codec_name: 'h264', width, height },
  ]);
  assert.ok(streams.some(stream => stream.codec_type === 'audio' && stream.codec_name === 'aac'));
}

const form = new FormData();
form.set('request', JSON.stringify({
  title: 'GHCR 导出验证',
  preset: '16:9',
  baseUrl: null,
  script: [
    { op: 'scene', phase: 'desktop', wallpaperUrl: `asset:${assetId}` },
    { op: 'subtitle', text: '屏叙 MP4 导出验证', duration: 1000 },
    { op: 'audio.sfx', sound: 'qq-msg' },
    { op: 'wait', ms: 2000 },
  ].map(step => JSON.stringify(step)).join('\n'),
}));
form.set(`asset:${assetId}`, new Blob([fixture], { type: 'image/png' }), 'fixture.png');
const submissionHeaders = { ...auth, 'x-screenlife-export-request': 'a275b192-caf5-4d53-9c2e-e56a98cfb654' };
const submitted = await fetch(exportPath, { method: 'POST', headers: submissionHeaders, body: form });
const submission = await submitted.json();
assert.equal(submitted.status, 202, JSON.stringify(submission));
const { id } = submission;
const duplicate = await fetch(exportPath, { method: 'POST', headers: submissionHeaders, body: form });
assert.equal(duplicate.status, 202);
assert.equal((await duplicate.json()).id, id, 'A retry must return the original render job');
const jobUrl = `${exportPath}/${id}`;
assert.equal((await fetch(`${jobUrl}/asset/${assetId}`)).status, 401);
assert.equal((await fetch(`${jobUrl}/file`)).status, 401);
const job = await waitForExport(jobUrl);
const exportRoot = process.env.TMPDIR ? join(process.env.TMPDIR, 'screenlife-mp4') : '/tmp/screenlife-mp4';
const completedDirectories = await readdir(exportRoot);
assert.equal(completedDirectories.length, 1);
assert.deepEqual(await readdir(`${exportRoot}/${completedDirectories[0]}`), ['video.mp4'], 'Intermediate files must be removed after rendering');
const path = join(smokeDir, 'screenlife-export-ci.mp4');
assert.ok(job.logs?.some(log => log.message.includes('编码 MP4')), 'The export job must expose real rendering and encoding logs');
await downloadFile(jobUrl, path, job, 1920, 1080);
const downloaded = await (await fetch(jobUrl, { headers: auth })).json();
assert.ok(downloaded.expiresAt < job.expiresAt);
assert.ok(downloaded.expiresAt <= Date.now() + 5 * 60 * 1000);
const videoCheck = execFileSync('ffmpeg', [
  '-v', 'error', '-ss', '1.6', '-i', path, '-frames:v', '1', '-vf', 'scale=320:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
]);
let red = 0;
for (let i = 0; i < videoCheck.length; i += 3) {
  if (videoCheck[i] > 225 && videoCheck[i + 1] < 30 && videoCheck[i + 2] < 30) red++;
}
assert.ok(red > 20_000, 'The exported frame did not contain the uploaded red wallpaper');

const highResolution = await fetch(exportPath, {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title: '高清舞台字体验证',
    preset: '9:16',
    resolution: '1440p',
    baseUrl: null,
    script: [
      { op: 'os.config', autoStartQQ: false, autoLoginQQ: false },
      { op: 'scene', phase: 'desktop', clearWindows: true },
      { op: 'wait', ms: 850 },
      { op: 'qq.friends', mode: 'replace', friends: [{ id: 'font-test', nickname: '字体测试', qqNumber: '123456', status: 'online' }] },
      { op: 'qq.login' },
      { op: 'qq.history', targetId: 'font-test', messages: [{ sender: 'friend', text: '桌面和聊天窗口的中文排版。一二三四五，秋天的照片很好看。' }] },
      { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'font-test' } },
      { op: 'wait', ms: 1500 },
      { op: 'audio.sfx', sound: 'qq-msg' },
      { op: 'wait', ms: 500 },
    ].map(step => JSON.stringify(step)).join('\n'),
  }),
});
const highSubmission = await highResolution.json();
assert.equal(highResolution.status, 202, JSON.stringify(highSubmission));
const highUrl = `${exportPath}/${highSubmission.id}`;
const highJob = await waitForExport(highUrl);
await downloadFile(highUrl, join(smokeDir, 'screenlife-export-hd-ci.mp4'), highJob, 1440, 2560);

const classicSubmission = await fetch(exportPath, {
  method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title: '经典 4:3 高清文字', preset: '4:3', resolution: '1080p', stageScale: 'large', quality: 'high', baseUrl: null,
    script: [
      { op: 'scene', phase: 'desktop', clearWindows: true },
      { op: 'subtitle', text: '经典比例与清晰文字', duration: 1600 },
      { op: 'audio.sfx', sound: 'qq-msg' },
      { op: 'wait', ms: 1700 },
    ].map(step => JSON.stringify(step)).join('\n'),
  }),
});
const classic = await classicSubmission.json();
assert.equal(classicSubmission.status, 202, JSON.stringify(classic));
const classicUrl = `${exportPath}/${classic.id}`;
const classicJob = await waitForExport(classicUrl);
assert.ok(classicJob.logs?.some(log => log.message.includes('视口 960×720') && log.message.includes('采样 1920×1440')));
await downloadFile(classicUrl, join(smokeDir, 'screenlife-export-4-3-ci.mp4'), classicJob, 1440, 1080);

for (const url of [jobUrl, highUrl, classicUrl]) {
  assert.equal((await fetch(url, { headers: auth, method: 'DELETE' })).status, 200);
  assert.equal((await fetch(`${url}/file`, { headers: auth })).status, 404);
}
assert.deepEqual(await readdir(exportRoot), [], 'Completed exports must release disk space immediately when removed');

let externalRequests = 0;
const outside = createServer((_request, response) => { externalRequests++; response.end(); });
await new Promise(resolve => outside.listen(0, '127.0.0.1', resolve));
try {
  const verification = await fetch(exportPath, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'network isolation', preset: '9:16', baseUrl: null, script: [
      { op: 'scene', phase: 'desktop', wallpaperUrl: `http://127.0.0.1:${outside.address().port}/outside.png` },
      { op: 'wait', ms: 1000 },
    ].map(step => JSON.stringify(step)).join('\n') }),
  });
  assert.equal(verification.status, 400);
  assert.match((await verification.json()).message, /外部媒体/);
  assert.equal(externalRequests, 0, 'The renderer reached an address outside its own stage origin');
} finally { outside.close(); }
console.log('Production image verified: H.264/AAC MP4, 1080p landscape, 1440p portrait and oversampled 4:3, uploaded image, expiry and cleanup.');
