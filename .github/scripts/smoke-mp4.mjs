import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1';
const exportPath = `${origin}/api/director/export`;
const password = process.env.DIRECTOR_STUDIO_PASSWORD;
const assetId = '46745ace-9f37-4adc-9376-79556003deb0';
const fixture = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=320x180', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-']);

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
const submitted = await fetch(exportPath, { method: 'POST', headers: auth, body: form });
const submission = await submitted.json();
assert.equal(submitted.status, 202, JSON.stringify(submission));
const { id } = submission;
const jobUrl = `${exportPath}/${id}`;
assert.equal((await fetch(`${jobUrl}/asset/${assetId}`)).status, 401);
assert.equal((await fetch(`${jobUrl}/file`)).status, 401);
let job;
for (let attempt = 0; attempt < 100; attempt++) {
  await delay(400);
  const result = await fetch(jobUrl, { headers: auth });
  assert.equal(result.status, 200);
  job = await result.json();
  if (['completed', 'failed', 'cancelled'].includes(job.status)) break;
}
assert.equal(job?.status, 'completed', JSON.stringify(job));
const download = await fetch(`${jobUrl}/file`, { headers: auth });
assert.equal(download.status, 200);
assert.equal(download.headers.get('content-type'), 'video/mp4');
const path = '/tmp/screenlife-export-ci.mp4';
await writeFile(path, new Uint8Array(await download.arrayBuffer()));
const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path], { encoding: 'utf8' }));
assert.deepEqual(streams.filter(stream => stream.codec_type === 'video').map(({ codec_name, width, height }) => ({ codec_name, width, height })), [
  { codec_name: 'h264', width: 1920, height: 1080 },
]);
assert.ok(streams.some(stream => stream.codec_type === 'audio' && stream.codec_name === 'aac'));
const videoCheck = execFileSync('ffmpeg', [
  '-v', 'error', '-ss', '1.6', '-i', path, '-frames:v', '1', '-vf', 'scale=320:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
]);
let red = 0;
for (let i = 0; i < videoCheck.length; i += 3) {
  if (videoCheck[i] > 225 && videoCheck[i + 1] < 30 && videoCheck[i + 2] < 30) red++;
}
assert.ok(red > 20_000, 'The exported frame did not contain the uploaded red wallpaper');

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
console.log('Production image verified: authenticated H.264/AAC MP4 export, uploaded image visible, isolated renderer.');
