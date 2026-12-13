import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import type { Page } from 'puppeteer-core';
import { EXPORT_FRAME_RATE, EXPORT_PATH, MIX_RATE, exportMedia, exportGeometry, type ExportJobState, type ExportRequest } from '../src/director/stageApi.ts';
import { productionStageFor } from '../src/stages/production.ts';

export function videoEncoder(request: ExportRequest) {
  const high = request.quality === 'high', large = request.resolution === '1440p';
  const limit = high ? (large ? 28 : 18) : (large ? 16 : 10);
  return ['-c:v', 'libx264', '-preset', high ? 'faster' : 'veryfast', '-crf', high ? '13' : '16', '-pix_fmt', 'yuv420p',
    '-threads:v', large ? '3' : '2', '-maxrate', `${limit}M`, '-bufsize', `${limit * 2}M`];
}

/** The job page accepts the same local blob references as the preview. Never accept URLs from the author. */
export async function encodeStageFrames(page: Page, request: ExportRequest, state: ExportJobState, directory: string,
  ffmpeg: string, ffprobe: string, signal: AbortSignal, report: (message: string) => void) {
  const stage = productionStageFor(request.stageBinding.stageId);
  const ids = stage.referencedAssets(request.script);
  const urls = await page.evaluate(async paths => {
    const urls: string[] = [];
    for (const path of paths) {
      const res = await fetch(path, { mode: 'same-origin', redirect: 'error' });
      if (!res.ok) throw Error('无法读取本次导出的项目素材');
      urls.push(URL.createObjectURL(await res.blob()));
    }
    return urls;
  }, ids.map(id => `${EXPORT_PATH}/${state.id}/asset/${id}`));
  const sources = new Map(ids.map((id, i) => [id, urls[i]]));
  const script = stage.resolveProjectAssets(request.script, id => sources.get(id));
  const frames = await page.evaluateHandle(source => {
    const director = window.__SIM_DIRECTOR__;
    if (!director?.prepareFrames) throw Error('当前舞台尚未加载逐帧渲染接口，请检查舞台版本');
    return director.prepareFrames(source);
  }, script);
  const ms = await frames.evaluate(f => f.durationMs);
  if (!Number.isSafeInteger(ms) || ms < 1) throw Error('舞台没有可编码的时长');
  const pcm = join(directory, 'mix.pcm'), file = join(directory, exportMedia(request).file);
  if (request.format === 'wav') {
    const summary = 'audioSummary' in stage && stage.audioSummary(request.script);
    if (!summary || !summary.hasSound) throw Error('本集没有可导出的声音');
    state.mix = { completedMs: 0, durationMs: ms, coverage: summary.coverage };
    state.status = 'rendering';
    report(summary.coverage);
  }
  report(`正在混音 · ${ms} 毫秒 · ${MIX_RATE / 1000} kHz 立体声`);
  async function* mix() {
    for (let start = 0; start < ms; start += 8000) {
      signal.throwIfAborted();
      const end = Math.min(ms, start + 8000);
      const chunk = Buffer.from(await frames.evaluate((f, a, b) => f.audio(a, b), start, end), 'base64');
      if (chunk.length !== (end - start) * MIX_RATE / 1000 * 4) throw Error('混音长度与舞台时间轴不一致');
      yield chunk;
      if (state.mix) state.mix.completedMs = end;
    }
  }
  await pipeline(mix(), createWriteStream(pcm), { signal });
  if (request.format === 'wav') {
    state.status = 'encoding';
    report('正在封装 WAV 并核对声道与采样点数');
    await promisify(execFile)(ffmpeg, ['-v', 'error', '-nostdin', '-f', 's16le', '-ar', String(MIX_RATE), '-ac', '2',
      '-i', pcm, '-c:a', 'copy', '-rf64', 'auto', '-y', file], { signal });
    await rm(pcm, { force: true });
    const { stdout } = await promisify(execFile)(ffprobe, ['-v', 'error', '-show_entries',
      'stream=codec_name,channels,sample_rate,time_base,duration_ts', '-of', 'json', file], { signal });
    const { streams } = JSON.parse(stdout);
    const audio = streams[0];
    if (streams.length !== 1 || audio.codec_name !== 'pcm_s16le' || audio.channels !== 2 || Number(audio.sample_rate) !== MIX_RATE ||
        audio.time_base !== `1/${MIX_RATE}` || audio.duration_ts !== ms * MIX_RATE / 1000) throw Error('WAV 规格或采样点数与舞台时间轴不符');
    return;
  }
  const count = Math.ceil(ms * EXPORT_FRAME_RATE / 1000);
  const progress = state.frames = { completed: 0, total: count, durationMs: ms };
  const { capture, output } = exportGeometry(request);
  state.status = 'rendering';
  report(`正在逐帧渲染 · ${count} 帧 · ${output.width}×${output.height}`);
  async function* pictures() {
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const at = Math.floor(i * 1000 / EXPORT_FRAME_RATE);
      Object.assign(state, await frames.evaluate((f, t) => f.draw(t), at));
      const picture = await page.screenshot({ type: 'jpeg', quality: request.quality === 'high' ? 98 : 95 });
      progress.completed = i + 1;
      yield picture;
    }
    state.status = 'encoding';
    report('正在封装并核对 MP4 音画时长');
  }
  // Consume at encoder speed, with bounded memory even when the camera or effects change every frame.
  const encoder = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2',
    '-f', 'image2pipe', '-framerate', String(EXPORT_FRAME_RATE), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-f', 's16le', '-ar', String(MIX_RATE), '-ac', '2', '-i', pcm,
    '-filter_threads', '2', '-vf', `crop=${capture.width}:${capture.height}:0:0,scale=${output.width}:${output.height}:flags=lanczos,setsar=1`,
    ...videoEncoder(request), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', file],
  { stdio: ['pipe', 'ignore', 'pipe'], signal });
  let errors = '';
  encoder.stderr.on('data', data => { errors = (errors + data).slice(-2048); });
  const closed = new Promise<void>((resolve, reject) => {
    encoder.once('error', reject);
    encoder.once('close', code => code === 0 ? resolve() : reject(Error(`编码进程退出 ${code}`)));
  });
  try {
    await Promise.all([pipeline(pictures(), encoder.stdin, { signal }), closed]);
  } catch (error) {
    encoder.kill();
    await closed.catch(() => {});
    signal.throwIfAborted();
    if (errors) console.error('MP4 frame encoding failed:', errors);
    throw error;
  }
  await rm(pcm, { force: true });
  const { stdout } = await promisify(execFile)(ffprobe, ['-v', 'error', '-show_entries',
    'stream=codec_type,codec_name,start_time,duration,width,height,nb_frames,channels,sample_rate', '-of', 'json', file], { signal });
  const streams: Record<string, string | number>[] = JSON.parse(stdout).streams;
  const video = streams.find(s => s.codec_type === 'video'), audio = streams.find(s => s.codec_type === 'audio');
  const aligned = (s: Record<string, string | number>) => Math.abs(Number(s.start_time)) < .001 &&
    Math.abs(Number(s.duration) - ms / 1000) <= 1 / EXPORT_FRAME_RATE + .001;
  if (video?.codec_name !== 'h264' || video.width !== output.width || video.height !== output.height || Number(video.nb_frames) !== count ||
      audio?.codec_name !== 'aac' || audio.channels !== 2 || Number(audio.sample_rate) !== MIX_RATE || !aligned(video) || !aligned(audio)) {
    throw Error('成片画幅、帧数或音画时长与舞台时间轴不符');
  }
  state.stepIndex = state.totalSteps - 1;
}
