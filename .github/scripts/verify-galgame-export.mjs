import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const ffmpeg = (...args) => execFileSync(process.env.FFMPEG_BIN || 'ffmpeg', ['-v', 'error', ...args]);
const videoPost = res => res.request().method() === 'POST' && res.url().endsWith('/api/director/export');
export async function verify(response, folder, name, ms, width, projectId) {
  let job = await response.json();
  assert.equal(response instanceof Response ? response.status : response.status(), 202, JSON.stringify(job));
  if (projectId) assert.equal(job.episode.projectId, projectId);
  const url = (response instanceof Response ? response.url : response.url()) + '/' + job.id;
  const deadline = Date.now() + 160000;
  while (['preparing', 'rendering', 'encoding'].includes(job.status) && Date.now() < deadline) {
    await delay(300);
    job = await (await fetch(url)).json();
  }
  assert.equal(job.status, 'completed', JSON.stringify(job));
  const wav = width === 0;
  const file = join(folder, name + (wav ? '.wav' : '.mp4'));
  const download = await fetch(url + '/file');
  assert.equal(download.headers.get('content-type'), wav ? 'audio/wav' : 'video/mp4');
  assert.ok(download.headers.get('content-disposition').endsWith(wav ? '.wav' : '.mp4'));
  const data = await download.arrayBuffer();
  assert.equal(data.byteLength, job.sizeBytes);
  await writeFile(file, new Uint8Array(data));
  const preview = await fetch(url + '/preview', { headers: { range: 'bytes=0-127' } });
  assert.equal(preview.status, 206);
  assert.equal(preview.headers.get('content-type'), download.headers.get('content-type'));
  assert.deepEqual(await preview.arrayBuffer(), data.slice(0, 128));
  const { streams } = JSON.parse(execFileSync(process.env.FFPROBE_BIN || 'ffprobe', ['-v','error','-show_streams','-of','json',file]));
  const audio = ffmpeg('-i',file,'-vn','-ac','1','-ar','48000','-f','s16le','-');
  const rms = (start, end) => {
    const values = new Int16Array(audio.buffer, audio.byteOffset, audio.length / 2).subarray(start * 48, end * 48);
    return Math.sqrt(values.reduce((sum, n) => sum + n * n, 0) / values.length);
  };
  assert.ok(rms(0, 10000) > 5, `${name} silent`);
  if (wav) {
    assert.equal(job.format, 'wav');
    assert.equal(job.frames, undefined);
    assert.equal(job.mix.durationMs, ms);
    assert.equal(job.mix.completedMs, ms);
    assert.ok(!job.logs.some(log => /逐帧|MP4/.test(log.message)));
    assert.equal(streams.length, 1);
    const [a] = streams;
    assert.equal(a.codec_name, 'pcm_s16le'); assert.equal(+a.sample_rate, 48000); assert.equal(a.channels, 2);
    assert.equal(a.duration_ts, ms * 48); assert.equal(audio.length, ms * 96);
    console.log(`${name} WAV ${a.duration_ts} samples · ${job.mix.coverage}`);
    return { file, rms, audio };
  }
  const v = streams.find(s => s.codec_name === 'h264'), a = streams.find(s => s.codec_name === 'aac');
  assert.equal(v.width, width); assert.equal(v.height, width * 9 / 16);
  assert.equal(v.avg_frame_rate, '30/1'); assert.equal(a.channels, 2);
  if (ms) {
    assert.equal(+v.nb_frames, Math.ceil(ms * .03));
    assert.deepEqual(job.frames, { durationMs: ms, completed: +v.nb_frames, total: +v.nb_frames });
    assert.equal(+v.start_time, 0); assert.equal(+a.start_time, 0);
    assert.ok(Math.abs(+a.duration * 1000 - ms) < 2, a.duration);
    assert.ok(Math.abs(+v.duration - +a.duration) < .034);
  }
  console.log(`${name} ${v.width}×${v.height} ${v.nb_frames} frames, audio ${a.duration}s`);
  return { file, rms, audio };
}

export async function selectServerRender(page) {
  const trigger = '[aria-label="MP4 导出方式"]';
  await page.click(trigger);
  const option = await page.waitForFunction(() => [...document.querySelectorAll('[role="option"]')].find(el => el.textContent === '服务器逐帧渲染'));
  await option.asElement().click();
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === '服务器逐帧渲染', {}, trigger);
  await page.waitForFunction(() => !document.querySelector('[role="listbox"]') && getComputedStyle(document.body).pointerEvents !== 'none');
}

export async function manualExport(page, folder, result) {
  await page.click('button[aria-label="舞台"]');
  await page.waitForSelector('button.studio-render-button:not(:disabled)');
  await selectServerRender(page);
  const typingSwitch = '.studio-typing-sound [role="switch"]';
  assert.equal(await page.$eval(typingSwitch, el => el.getAttribute('aria-checked')), 'false');
  await page.click(typingSwitch);
  await page.waitForSelector(`${typingSwitch}[aria-checked="true"]`);
  await page.waitForFunction(() => document.querySelector('#studio-mix-coverage')?.innerText.includes('打字音'));
  await page.waitForFunction(async (id, manuscriptId) => {
    const episode = (await (await import('/src/studio/projectStore.ts')).listEpisodes(id))[0];
    return episode.revision === 2 && episode.script.includes('"typingSound":true') && (episode.scriptManuscriptId ?? null) === manuscriptId;
  }, {}, result.projectId, result.manuscriptId ?? null);
  assert.equal(await page.evaluate(() => document.body.innerText.includes('发布本集')), false);
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(() => [...document.querySelectorAll('.studio-render-resolution button,.studio-render-button,.studio-typing-sound [role="switch"]')].every(el => {
    const r = el.getBoundingClientRect(); return r.width && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }));
  await page.waitForFunction(() => Boolean(document.querySelector('iframe[title="Galgame 舞台预览"]')?.contentWindow.__SIM_DIRECTOR__));
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'export-mobile.png') });
  await page.click('.studio-transport .studio-primary');
  await page.waitForFunction(() => document.querySelector('iframe[title="Galgame 舞台预览"]')?.contentWindow.keysPlayed > 0);
  await page.click('.studio-transport .studio-primary');
  const paused = await page.evaluate(() => {
    const player = document.querySelector('iframe[title="Galgame 舞台预览"]').contentWindow;
    const count = player.keysPlayed;
    player.__SIM_DIRECTOR__.seek(2100);
    player.__SIM_DIRECTOR__.seek(500);
    return player.keysPlayed === count && player.__SIM_DIRECTOR__.getStatus() === 'paused';
  });
  assert.ok(paused, 'paused seeks must be silent');
  await page.click('[aria-label="停止回放"]');
  await page.waitForSelector(`${typingSwitch}:not(:disabled)`);
  const submitted = page.waitForResponse(videoPost);
  await page.click('button.studio-render-button');
  await verify(await submitted, folder, 'manual', result.durations[1], 1920, result.projectId);
  const mix = await page.waitForSelector('.studio-mix-export > button:not(:disabled)');
  assert.ok(await mix.evaluate(el => el.parentElement.innerText.includes('无配音') && el.getBoundingClientRect().right <= innerWidth));
  const submittedAudio = page.waitForResponse(videoPost);
  await mix.click();
  await verify(await submittedAudio, folder, 'manual', result.durations[1], 0, result.projectId);
  await playMix(page, '.studio-mix-result', result.durations[1]);
  if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'wav-mobile.png') });
  const ids = await page.evaluate(() => Object.fromEntries(['wav', 'mp4'].map(format => [format,
    sessionStorage.getItem(Object.keys(sessionStorage).find(key => key.endsWith(`export:${format}`)))])));
  assert.ok(ids.wav && ids.mp4 && ids.wav !== ids.mp4);
  const restored = Object.values(ids).map(id => page.waitForResponse(res => res.url().endsWith(`/api/director/export/${id}`) && res.status() === 200));
  await page.reload();
  await Promise.all(restored);
  if (!await page.$(typingSwitch)) await page.click('button[aria-label="舞台"]');
  await page.waitForSelector(`${typingSwitch}[aria-checked="true"]`);
  await page.click(typingSwitch);
  await page.waitForSelector(`${typingSwitch}[aria-checked="false"]`);
  await page.setViewport({ width: 1440, height: 900 });
}

async function playMix(page, container, ms) {
  const node = await page.waitForSelector(`${container} audio`);
  await page.click(`${container} [aria-label="播放媒体"]`);
  await page.waitForFunction(el => el.currentTime > 0, {}, node);
  assert.equal(await node.evaluate(el => Math.round(el.duration * 1000)), ms);
  await page.click(`${container} [aria-label="暂停媒体"]`);
  const link = await page.waitForSelector(`${container} a[href$="/file"]`);
  assert.match(await link.evaluate(el => el.innerText), /下载 WAV/);
}

export async function chatExport(page, folder, send, projectId, duration) {
  await send('请导出本集竖屏 MP4。');
  await page.waitForFunction(() => document.body.innerText.includes('固定构图') && !document.querySelector('button[aria-label="停止回复"]'));
  const submitted = page.waitForResponse(videoPost);
  await send('请导出本集粗剪 V2 的 1080p 标准画质 MP4。');
  await verify(await submitted, folder, 'chat', duration, 1920, projectId);
  const video = await page.waitForSelector('.studio-chat-video');
  const actual = await video.evaluate(async el => {
    el.muted = true;
    await el.play(); el.pause();
    return [el.videoWidth, el.duration];
  });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  await send('请导出本集音频。');
  await page.waitForFunction(() => document.querySelector('.studio-export-approval')?.textContent.includes('无配音') && !document.querySelector('button[aria-label="停止回复"]'));
  await page.evaluate(() => [...document.querySelectorAll('.studio-export-approval button')].find(el => el.innerText.includes('暂不导出')).click());
  await page.waitForFunction(() => document.body.innerText.includes('已跳过导出'));
  const submittedAudio = page.waitForResponse(videoPost);
  await send('请导出本集粗剪 V2 的 WAV 原声混音。');
  await verify(await submittedAudio, folder, 'chat', duration, 0, projectId);
  await playMix(page, '[aria-label="WAV 导出"]', duration);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  await send('把这版改成闭眼也能听懂的音频故事，先给我方案。');
  await page.waitForFunction(() => document.body.innerText.includes('建议为寄存柜画面补旁白'));
  assert.equal(actual[0], 1920); assert.ok(Math.abs(actual[1] * 1000 - duration) < 34);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
}

export async function checkSignals(page, folder) {
  const { galgame, win7 } = await page.evaluate(async () => {
    const { stageBinding } = await import('/src/stages/registry.ts');
    return { galgame: stageBinding('galgame'), win7: stageBinding('win7') };
  });
  // Compare a single pass with a chunk boundary inside a line, including reverb and a continuing loop.
  const drift = await page.evaluate(async () => {
    const { loadProductionCut } = await import('/src/stages/galgame/cut/productionCut.ts');
    const { mixCut, encodePcm } = await import('/src/stages/galgame/cut/mix.ts');
    const { signal } = new AbortController();
    const script = [
      { op: 'work', title: '混音' },
      { op: 'audio.play', id: 'music', track: 'bgm', asset: 'piano' },
      { op: 'audio.play', id: 'rain', track: 'bgs', asset: 'rain' },
      { op: 'wait', id: 'open', ms: 7250 },
      { op: 'audio.play', id: 'ding', track: 'se', asset: 'bell' },
      { op: 'say', id: 'last', text: '站台', durationMs: 1800, direction: { audio: 'hall' } },
      { op: 'end', id: 'end', text: '完' },
    ].map(s => JSON.stringify(s)).join('\n');
    const mix = mixCut(await loadProductionCut(script, signal), signal);
    const samples = async from => new Int16Array(Uint8Array.from(atob(encodePcm(await mix(from, 9050))), c => c.charCodeAt(0)).buffer);
    const full = (await samples(0)).subarray(8000 * 96), chunk = await samples(8000);
    let sum = 0;
    for (let i = 0; i < full.length; i++) sum += Math.abs(chunk[i] - full[i]);
    return sum / full.length;
  });
  assert.ok(drift < 2, `Unexpected sound at chunk boundary: ${drift}`);
  const url = new URL('/api/director/export', page.url());
  const request = { stageBinding: galgame, baseUrl: null, preset: '16:9', resolution: '1440p', quality: 'standard', title: '声音和切点' };
  const files = new Map();
  const asset = (type, bytes) => {
    const id = `asset:${crypto.randomUUID()}`;
    files.set(id, new Blob([bytes], { type }));
    return { type: type.split('/')[0], src: id };
  };
  const solid = color => asset('image/png', ffmpeg('-f','lavfi','-i',`color=${color}:s=320x180`,'-frames:v','1','-f','image2pipe','-c:v','png','-'));
  const tone = asset('audio/wav', ffmpeg('-f','lavfi','-i','sine=frequency=740:duration=0.35:sample_rate=48000','-f','wav','-'));
  const script = [
    { op:'work', title:request.title, assets:{ red:solid('red'), blue:solid('blue'), tone } },
    { op:'bg.show', id:'open', asset:'red' }, { op:'say', id:'first', text:'一', durationMs:400, holdMs:500 },
    { op:'bg.show', id:'change', asset:'blue' }, { op:'say', id:'speech', text:'二', voice:'tone', durationMs:500 },
    { op:'say', id:'sound', text:'三', direction:{ cues:[{ phrase:'三', sound:'tone', pause:153 }] }, durationMs:670 },
    { op:'end', id:'end', text:'完' },
  ].map(s => JSON.stringify(s)).join('\n');
  const post = (payload, assets = []) => {
    const body = new FormData(); body.set('request', JSON.stringify(payload));
    for (const [id, blob] of assets) body.set(id, blob);
    return fetch(url, { method:'POST', headers:{ origin:url.origin }, body });
  };
  const keyScript = [
    { op: 'work', title: '打字音', typingSound: true },
    { op: 'say', id: 'type', text: '票，明天。', durationMs: 700,
      direction: { cues: [{ phrase: '明', pause: 200 }, { phrase: '天', speed: 'instant' }] } },
    { op: 'say', id: 'quiet', text: '那就明天见。', durationMs: 500, direction: { muteTyping: true } },
    { op: 'end', id: 'done', text: '完' },
  ].map(s => JSON.stringify(s)).join('\n');
  const keys = { ...request, script: keyScript, resolution: '1080p' };
  assert.equal((await post({ ...keys, format: 'wav', script: keyScript.replace('true', 'false') })).status, 400);
  const keyWav = await verify(await post({ ...keys, format: 'wav' }), folder, 'typing', 1200, 0);
  const keyVideo = await verify(await post(keys), folder, 'typing', 1200, 1920);
  for (const at of [47, 341]) {
    assert.ok(keyWav.rms(at, at + 12) > 100 && keyVideo.rms(at, at + 12) > 100, `Missing strike at ${at}`);
  }
  for (const [from, to] of [[0, 47], [83, 341], [377, 1200]]) {
    assert.equal(keyWav.rms(from, to), 0, `Unexpected strike at ${from}`);
    assert.ok(keyVideo.rms(from + 12, to - 12) < 10);
  }
  assert.equal((await post({ ...request, script })).status, 400);
  assert.equal((await post({ ...request, script, preset:'9:16' }, files)).status, 400);
  for (const format of ['mp3', 'flac']) assert.equal((await post({ ...request, format, script }, files)).status, 400);
  const { file, rms, audio } = await verify(await post({ ...request, script }, files), folder, 'timing', 2070, 2560);
  const wav = await verify(await post({ ...request, script, format:'wav' }, files), folder, 'timing', 2070, 0);
  for (const [a, b] of [[0,900],[1250,1600],[1950,2070]]) assert.equal(wav.rms(a,b), 0, `Expected digital silence at ${a}`);
  for (const [a, b] of [[900,910],[1240,1250],[1600,1610],[1940,1950]]) assert.ok(wav.rms(a,b) > 900, `Signal truncated at ${a}`);
  const mono = data => new Int16Array(data.buffer, data.byteOffset, data.length / 2);
  const aac = mono(audio), pcm = mono(wav.audio);
  const error = Math.sqrt(pcm.reduce((sum, n, i) => sum + (n - aac[i]) ** 2, 0) / pcm.length);
  assert.ok(error < 100, `WAV and AAC do not align, RMS difference ${error}`);
  const rgb = ffmpeg('-i',file,'-vf','crop=80:80,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-');
  for (const frame of [0, 26, 27, 62]) assert.ok(rgb[frame * 3 + (frame < 27 ? 0 : 2)] > 180, `Wrong picture at ${frame}`);
  for (const [a, b] of [[0,890],[1260,1590],[1960,2060]]) assert.ok(rms(a,b) < 10, `Expected silence at ${a}`);
  assert.ok(rms(910,1240) > 2000 && rms(1610,1940) > 900 && rms(1610,1940) < 1700, 'Voice or inline SE out of sync');
  const pending = await (await post({ ...request, script }, files)).json();
  assert.ok(pending.id, JSON.stringify(pending));
  const jobUrl = `${url}/${pending.id}`;
  for (let i = 0; i < 300; i++) {
    const job = await (await fetch(jobUrl)).json();
    if (job.frames?.completed) break;
    await delay(100);
  }
  assert.equal((await fetch(jobUrl, { method:'DELETE', headers:{ origin:url.origin } })).status, 200);
  let cancelled;
  for (let i = 0; i < 100; i++) {
    cancelled = await (await fetch(jobUrl)).json();
    if (cancelled.status === 'cancelled') break;
    await delay(100);
  }
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((await fetch(jobUrl + '/file')).status, 404);
  const desktop = [{ op:'scene', phase:'desktop' }, { op:'audio.sfx', sound:'qq-msg' }, { op:'wait', ms:1200 }];
  assert.equal((await post({ ...request, stageBinding:win7, format:'wav', script:desktop.map(s => JSON.stringify(s)).join('\n') })).status, 400);
  await verify(await post({ ...request, stageBinding:win7, resolution:'1080p', stageScale:'large', script:desktop.map(s => JSON.stringify(s)).join('\n') }), folder, 'win7', null, 1920);
}
