const stageBinding = { stageId: 'win7', engineVersion: 'win7-stage/4', capabilityVersion: 'win7-capabilities/2' };
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = process.env.LUCID_SMOKE_ORIGIN ?? 'http://127.0.0.1';
const exportPath = `${origin}/api/director/export`;
const password = process.env.DIRECTOR_STUDIO_PASSWORD;
const smokeDir = process.env.LUCID_SMOKE_OUTPUT ?? '/tmp';
const assetId = '46745ace-9f37-4adc-9376-79556003deb0';
const exportRoot = join(process.env.TMPDIR || '/tmp', 'lucid-mp4');
const [mode, ...extra] = process.argv.slice(2);
assert.ok(!extra.length && [undefined, '--smoke', '--long'].includes(mode), 'Usage: node smoke-mp4.mjs [--smoke | --long]');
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

async function waitForExport(jobUrl, timeout = 72_000) {
  let job;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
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
  const picture = streams.find(stream => stream.codec_type === 'video');
  const audio = streams.find(stream => stream.codec_type === 'audio' && stream.codec_name === 'aac');
  assert.equal(picture.avg_frame_rate, '30/1');
  assert.ok(audio, 'The export must contain AAC audio');
  const timing = `video ${picture.start_time}s + ${picture.duration}s, audio ${audio.start_time}s + ${audio.duration}s`;
  assert.ok(Math.abs(Number(picture.duration) - Number(audio.duration)) < 0.35, `${width}×${height}: Audio and picture durations drifted apart (${timing})`);
  console.log(`Verified ${width}×${height} MP4 (${timing})`);
}

async function removeExport(url) {
  assert.equal((await fetch(url, { headers: auth, method: 'DELETE' })).status, 200);
  assert.equal((await fetch(`${url}/file`, { headers: auth })).status, 404);
}

async function verifySmokeExport() {
  const form = new FormData();
  form.set('request', JSON.stringify({
    stageBinding,
    title: 'GHCR 导出验证',
    preset: '16:9',
    baseUrl: null,
    script: [
      { op: 'camera.fade', opacity: 1, duration: 0 },
      { op: 'scene', phase: 'desktop', wallpaperUrl: `asset:${assetId}` },
      { op: 'wait', ms: 180 },
      { op: 'camera.fade', opacity: 0, duration: 150 },
      { op: 'subtitle', text: '入戏 · Lucid MP4 导出验证', duration: 1000 },
      { op: 'audio.sfx', sound: 'qq-msg' },
      { op: 'wait', ms: 2000 },
    ].map(step => JSON.stringify(step)).join('\n'),
  }));
  form.set(`asset:${assetId}`, new Blob([fixture], { type: 'image/png' }), 'fixture.png');
  const submissionHeaders = { ...auth, 'x-lucid-export-request': 'a275b192-caf5-4d53-9c2e-e56a98cfb654' };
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
  const completedDirectories = await readdir(exportRoot);
  assert.equal(completedDirectories.length, 1);
  assert.deepEqual(await readdir(`${exportRoot}/${completedDirectories[0]}`), ['video.mp4'], 'Intermediate files must be removed after rendering');
  const path = join(smokeDir, 'lucid-export-ci.mp4');
  assert.ok(job.logs?.some(log => log.message.includes('编码 MP4')), 'The export job must expose real rendering and encoding logs');
  await downloadFile(jobUrl, path, job, 1920, 1080);
  const downloaded = await (await fetch(jobUrl, { headers: auth })).json();
  assert.ok(downloaded.expiresAt < job.expiresAt);
  assert.ok(downloaded.expiresAt <= Date.now() + 5 * 60 * 1000);
  const opening = execFileSync('ffmpeg', [
    '-v', 'error', '-i', path, '-frames:v', '1', '-vf', 'scale=64:36', '-f', 'rawvideo', '-pix_fmt', 'gray', '-',
  ]);
  assert.equal(opening.length, 64 * 36);
  assert.ok(opening.every(value => value < 12), 'The recorder exposed the desktop before the opening curtain');
  const videoCheck = execFileSync('ffmpeg', [
    '-v', 'error', '-ss', '1.6', '-i', path, '-frames:v', '1', '-vf', 'scale=320:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ]);
  let red = 0;
  for (let i = 0; i < videoCheck.length; i += 3) {
    if (videoCheck[i] > 225 && videoCheck[i + 1] < 30 && videoCheck[i + 2] < 30) red++;
  }
  assert.ok(red > 20_000, 'The exported frame did not contain the uploaded red wallpaper');
  return jobUrl;
}

async function verifyGalgameExport() {
  const form = new FormData();
  const steps = [
    { op: 'work', title: '雾港', assets: { sky: { type: 'image', src: `asset:${assetId}` } } },
    { op: 'bg.show', id: 'sky', asset: 'sky' },
    { op: 'audio.play', id: 'bell', track: 'se', asset: 'bell' },
    { op: 'say', id: 'arrive', text: '到站了。', durationMs: 600, holdMs: 500 },
    { op: 'end', id: 'end', text: '完' },
  ];
  form.set('request', JSON.stringify({
    stageBinding: { stageId: 'galgame', engineVersion: 'galgame-stage/1', capabilityVersion: 'galgame-capabilities/1' },
    title: '雾港', preset: '16:9', baseUrl: null, script: steps.map(step => JSON.stringify(step)).join('\n'),
  }));
  form.set(`asset:${assetId}`, new Blob([fixture], { type: 'image/png' }), 'sky.png');
  const submitted = await fetch(exportPath, { method: 'POST', headers: auth, body: form });
  const initial = await submitted.json();
  assert.equal(submitted.status, 202, JSON.stringify(initial));
  const url = `${exportPath}/${initial.id}`;
  const job = await waitForExport(url);
  assert.deepEqual(job.frames, { completed: 33, total: 33, durationMs: 1100 });
  const file = join(smokeDir, 'lucid-galgame-ci.mp4');
  await downloadFile(url, file, job, 1920, 1080);
  const pcm = execFileSync('ffmpeg', ['-v','error','-i',file,'-vn','-ac','1','-ar','48000','-f','s16le','-']);
  assert.ok(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2).some(value => Math.abs(value) > 200));
  await removeExport(url);
  form.set('request', JSON.stringify({ ...JSON.parse(form.get('request')), format: 'wav' }));
  const mix = await fetch(exportPath, { method: 'POST', headers: auth, body: form });
  const accepted = await mix.json();
  assert.equal(mix.status, 202, JSON.stringify(accepted));
  const mixUrl = `${exportPath}/${accepted.id}`;
  const wav = await waitForExport(mixUrl);
  assert.equal(wav.mix.completedMs, 1100);
  assert.equal(wav.frames, undefined);
  const preview = await fetch(`${mixUrl}/preview`, { headers: { ...auth, Range: 'bytes=0-11' } });
  assert.equal(preview.status, 206);
  assert.equal(preview.headers.get('content-type'), 'audio/wav');
  assert.equal(Buffer.from(await preview.arrayBuffer()).toString('ascii', 8), 'WAVE');
  const audio = await fetch(`${mixUrl}/file`, { headers: auth });
  assert.equal(audio.status, 200);
  assert.match(audio.headers.get('content-disposition'), /\.wav$/);
  const bytes = await audio.arrayBuffer();
  assert.equal(bytes.byteLength, wav.sizeBytes);
  await writeFile(join(smokeDir, 'lucid-galgame-ci.wav'), new Uint8Array(bytes));
  await removeExport(mixUrl);
  console.log('Galgame production MP4 and WAV verified with project artwork and built-in sound.');
}

async function verifyLongExport() {
  const longWait = 185_000;
  const response = await fetch(exportPath, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ stageBinding, title: '长回放导出验证', preset: '16:9', baseUrl: null, script: [
      { op: 'scene', phase: 'desktop' }, { op: 'wait', ms: longWait },
      { op: 'audio.sfx', sound: 'qq-msg' }, { op: 'wait', ms: 800 },
    ].map(step => JSON.stringify(step)).join('\n') }),
  });
  const accepted = await response.json();
  assert.equal(response.status, 202, JSON.stringify(accepted));
  const url = `${exportPath}/${accepted.id}`;
  const completed = await waitForExport(url, 480_000);
  assert.equal(completed.line, 4);
  assert.ok(completed.logs.some(log => log.message === '剧本回放完成，正在保存录制文件'));
  const path = join(smokeDir, 'lucid-export-long-ci.mp4');
  await downloadFile(url, path, completed, 1920, 1080);
  const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], { encoding: 'utf8' }).trim());
  assert.ok(duration >= longWait / 1000, `Expected complete long recording, got ${duration}s`);
  await removeExport(url);
  assert.deepEqual(await readdir(exportRoot), [], 'Long export cleanup must release disk space');
  console.log(`Verified ${duration.toFixed(1)}s production MP4 past the former CDP timeout.`);
}

async function verifyExportRegression(jobUrl) {
  const highResolution = await fetch(exportPath, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stageBinding,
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
  await downloadFile(highUrl, join(smokeDir, 'lucid-export-hd-ci.mp4'), highJob, 1440, 2560);

  const classicForm = new FormData();
  classicForm.set('request', JSON.stringify({
    stageBinding,
    title: '4:3 高清打字与镜头节奏', preset: '4:3', resolution: '1440p', stageScale: 'large', quality: 'high', baseUrl: null,
    episode: { projectId: 'smoke-project', episodeId: 'episode:smoke-project:1', revision: 1 },
    script: [
      { op: 'os.config', autoStartQQ: false, autoLoginQQ: false },
      { op: 'scene', phase: 'desktop', clearWindows: true, wallpaperUrl: `asset:${assetId}` },
      { op: 'qq.friends', mode: 'replace', friends: [{ id: 'cadence', nickname: '打字测试', qqNumber: '123456', status: 'online' }] },
      { op: 'qq.login' },
      { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'cadence' } },
      { op: 'wait', ms: 650 },
      { op: 'camera.fade', opacity: 0.75, duration: 1400 },
      { op: 'wait', ms: 600 },
      { op: 'camera.fade', opacity: 0, duration: 400 },
      { op: 'wait', ms: 500 },
      { op: 'type', target: 'qq.chat.input:cadence', text: '一二三四五六七八九十，入戏中文打字验证。', cps: 15, sound: true },
      { op: 'wait', ms: 500 },
    ].map(step => JSON.stringify(step)).join('\n'),
  }));
  classicForm.set(`asset:${assetId}`, new Blob([fixture], { type: 'image/png' }), 'fade-backdrop.png');
  const classicSubmission = await fetch(exportPath, { method: 'POST', headers: auth, body: classicForm });
  const classic = await classicSubmission.json();
  assert.equal(classicSubmission.status, 202, JSON.stringify(classic));
  const classicUrl = `${exportPath}/${classic.id}`;
  const classicJob = await waitForExport(classicUrl);
  assert.ok(classicJob.logs?.some(log => log.message.includes('视口 960×720') && log.message.includes('采样 1952×1464') && log.message.includes('最高 45 帧/秒')));
  const classicPath = join(smokeDir, 'lucid-export-4-3-ci.mp4');
  await downloadFile(classicUrl, classicPath, classicJob, 1920, 1440);
  // Sample the red desktop above the chat window. The QQ contact list occupies the right edge.
  const samplePixels = 16 * 10;
  const fadeFrames = execFileSync('ffmpeg', [
    '-v', 'error', '-i', classicPath, '-an', '-vf', 'crop=160:96:880:40,scale=16:10', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ]);
  const redLevels = [];
  for (let offset = 0; offset < fadeFrames.length; offset += samplePixels * 3) {
    let red = 0, other = 0;
    for (let i = offset; i < offset + samplePixels * 3; i += 3) {
      red += fadeFrames[i];
      other += Math.max(fadeFrames[i + 1], fadeFrames[i + 2]);
    }
    redLevels.push(other / samplePixels < 25 ? red / samplePixels : 0);
  }
  const lit = redLevels.findIndex(value => value >= 220);
  const intermediate = redLevels.findIndex((value, index) => index > lit && value >= 96 && value <= 210);
  const dimmed = redLevels.findIndex((value, index) => index > intermediate && value >= 40 && value <= 88);
  const restored = redLevels.findIndex((value, index) => index > dimmed && value >= 220);
  const fadeEvidence = `${redLevels.length} frames, peak red ${Math.max(0, ...redLevels).toFixed(1)}, lit=${lit}, intermediate=${intermediate}, dimmed=${dimmed}, restored=${restored}`;
  assert.ok(lit >= 0 && intermediate >= 0 && dimmed >= 0 && restored >= 0, `The 4:3 export must show the fade and return to the original brightness (${fadeEvidence})`);
  console.log(`Verified 4:3 fade (${fadeEvidence})`);

  const publishPath = `${origin}/api/director/publish`;
  const publication = { stageBinding, projectId: 'smoke-project', episodeId: 'episode:smoke-project:1', episodeNumber: 1,
    projectTitle: '公开剧集验证', projectDescription: '浏览器回放验证', episodeTitle: '第 1 集', episodeDescription: '',
    baseUrl: null, framing: { preset: '4:3', stageScale: 'large' },
    script: [{ op: 'scene', phase: 'desktop', wallpaperUrl: `asset:${assetId}` }, { op: 'wait', ms: 1000 }].map(step => JSON.stringify(step)).join('\n'),
  };
  const blocked = await fetch(publishPath, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(publication) });
  assert.equal(blocked.status, 401);
  const replayForm = new FormData();
  replayForm.set('request', JSON.stringify(publication));
  replayForm.set(`asset:${assetId}`, new Blob([fixture], { type: 'image/png' }), 'wallpaper.png');
  const posted = await fetch(publishPath, { method: 'POST', headers: auth, body: replayForm });
  const work = await posted.json();
  assert.equal(posted.status, 201, JSON.stringify(work));
  const episode = work.episodes[0];
  assert.equal(episode.id, publication.episodeId);
  assert.equal(episode.videoUrl, undefined);
  assert.equal((await (await fetch(`${origin}/api/works`)).json()).find(item => item.id === work.id).title, publication.projectTitle);
  assert.equal((await fetch(new URL(episode.replayUrl, origin))).status, 200);
  const replayUrl = new URL(`/api/works/media/${episode.replayId}.json`, origin);
  const replay = await (await fetch(replayUrl)).json();
  assert.deepEqual(replay.framing, publication.framing);
  const wallpaper = new URL(JSON.parse(replay.script.split('\n')[0]).wallpaperUrl, origin);
  assert.deepEqual(Buffer.from(await (await fetch(wallpaper)).arrayBuffer()), fixture);
  assert.equal((await fetch(new URL(work.coverUrl, origin), { method: 'HEAD' })).headers.get('content-type'), 'image/webp');

  for (const url of [jobUrl, highUrl, classicUrl]) await removeExport(url);
  assert.deepEqual(await readdir(exportRoot), [], 'Completed exports must release disk space immediately when removed');

  if (process.env.LUCID_SMOKE_LONG_EXPORT === '1') await verifyLongExport();

  assert.equal((await fetch(replayUrl, { method: 'HEAD' })).status, 200, 'Replay is independent of temporary video exports');
  const removed = await fetch(publishPath, { method: 'DELETE', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: publication.projectId, episodeId: publication.episodeId }) });
  assert.equal(removed.status, 200);
  assert.equal((await fetch(replayUrl)).status, 404);
  assert.equal((await fetch(wallpaper)).status, 404);

  let externalRequests = 0;
  const outside = createServer((_request, response) => { externalRequests++; response.end(); });
  await new Promise(resolve => outside.listen(0, '127.0.0.1', resolve));
  try {
    const verification = await fetch(exportPath, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ stageBinding, title: 'network isolation', preset: '9:16', baseUrl: null, script: [
        { op: 'scene', phase: 'desktop', wallpaperUrl: `http://127.0.0.1:${outside.address().port}/outside.png` },
        { op: 'wait', ms: 1000 },
      ].map(step => JSON.stringify(step)).join('\n') }),
    });
    assert.equal(verification.status, 400);
    assert.match((await verification.json()).message, /外部媒体/);
    assert.equal(externalRequests, 0, 'The renderer reached an address outside its own stage origin');
  } finally { outside.close(); }
  console.log('Production image verified: H.264/AAC MP4, 1080p landscape, 1440p portrait, 4:3 typing, script publication without MP4, expiry and cleanup.');
}

if (mode === '--long') {
  await verifyLongExport();
} else {
  await verifyGalgameExport();
  const jobUrl = await verifySmokeExport();
  if (mode === '--smoke') {
    await removeExport(jobUrl);
    assert.deepEqual(await readdir(exportRoot), [], 'Completed smoke export must release disk space immediately');
    console.log('Production image verified: 1080p H.264/AAC export, download, and cleanup.');
  } else {
    await verifyExportRegression(jobUrl);
  }
}
