import { encodeStageFrames, videoEncoder } from './frameExport';
import { stageBindingSchema } from '../src/director/productionContract.ts';
import { studioStagePath, supportsExport } from '../src/stages/registry.ts';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, stat, statfs, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import puppeteer from 'puppeteer-core';
import type { HTTPRequest } from 'puppeteer-core';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { EXPORT_FRAME_RATE, EXPORT_PATH, EXPORT_QUALITY_LABELS, EXPORT_REQUEST_HEADER, exportMedia, exportGeometry, isExportQuality, isExportResolution, isFramePreset, isStageScale,
  type DirectorRunResult, type ExportJobState, type ExportRequest } from '../src/director/stageApi';
import { ASSET_ID, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES } from '../src/director/projectAssets';
import { BodyError, json, localOrigin, parseJson, readBody, readJson } from './localHttp';
import { APP_NAME } from '../src/branding';
import { productionStageFor } from '../src/stages/production.ts';
import { resolveStoryAssetUrl } from '../src/director/storyLoader';
import { createPortfolioStore, mediaRange } from './portfolioStore';
import { isSearchFile, searchFile } from './searchFiles';
import { PORTFOLIO_API, PUBLICATION_ID, PUBLISH_API } from '../src/portfolio/publication';

const runFile = promisify(execFile);
const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
const RESULT_TTL_MS = 30 * 60 * 1000;
const DOWNLOADED_TTL_MS = 5 * 60 * 1000;
const DISK_RESERVE_BYTES = 256 * 1024 * 1024;
const DISK_CHECK_MS = 2000;
const WORKSPACE = join(tmpdir(), 'lucid-mp4');
const RENDER_KEY_HEADER = 'x-lucid-render-key';
const LEGACY_EXPORT_REQUEST_HEADER = 'x-screenlife-export-request';
const JOB_DIRECTORY = /^job-[A-Za-z0-9]{6}$/;
const PLAYBACK_POLL_MS = 500;
type ExportGeometry = ReturnType<typeof exportGeometry>;

type RenderWindow = Window & {
  renderPlaybackResult?: DirectorRunResult;
  reportDirectorProgress?(progress: Pick<ExportJobState, 'stepIndex' | 'totalSteps' | 'line'>, log?: { line: number; message: string }): Promise<void>;
};

interface Job {
  state: ExportJobState;
  request: ExportRequest;
  submissionHash?: string;
  controller: AbortController;
  assets: Map<string, { type: string; size: number }>;
  renderKey: string;
  directory?: string;
  expiry?: ReturnType<typeof setTimeout>;
  completion?: Promise<void>;
  downloads: number;
  submissionId?: string;
}

function reportExport(job: Job, message: string, line?: number) {
  job.state.logs = [...(job.state.logs ?? []).slice(-39), { message: message.slice(0, 500), line }];
}

function findOnPath(...names: string[]) {
  for (const directory of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const candidate = join(directory, process.platform === 'win32' ? `${name}.exe` : name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((dir): dir is string => !!dir).flatMap((dir) => [
      join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]),
  ];
  return candidates.find((path): path is string => !!path && existsSync(path))
    ?? findOnPath('google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge', 'chrome', 'msedge');
}

function getTools() {
  const browser = findBrowser();
  const configuredFfmpeg = process.env.FFMPEG_BIN;
  const ffmpeg = configuredFfmpeg && existsSync(configuredFfmpeg) ? configuredFfmpeg : findOnPath('ffmpeg');
  const probeName = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  const ffprobe = [process.env.FFPROBE_BIN, ffmpeg && join(dirname(ffmpeg), probeName)]
    .find((candidate): candidate is string => Boolean(candidate && existsSync(candidate))) ?? findOnPath('ffprobe');
  return { browser, ffmpeg, ffprobe };
}

function parseExport(body: unknown): ExportRequest {
  const value = body as Partial<ExportRequest> | null;
  if (!value || typeof value.script !== 'string' || !value.script.trim() || Buffer.byteLength(value.script) > MAX_SCRIPT_BYTES ||
      (value.format !== undefined && value.format !== 'mp4' && value.format !== 'wav') ||
      !isFramePreset(value.preset) || (value.stageScale !== undefined && !isStageScale(value.stageScale)) ||
      (value.resolution !== undefined && !isExportResolution(value.resolution)) ||
      (value.quality !== undefined && !isExportQuality(value.quality)) ||
      (value.baseUrl !== null && (typeof value.baseUrl !== 'string' || !/^\/stories\/[\w-]+\/$/.test(value.baseUrl)))) {
    throw new BodyError('导出参数无效，JSONL 上限为 2 MB');
  }
  const binding = stageBindingSchema.safeParse(value.stageBinding);
  if (!binding.success) throw new BodyError('导出舞台缺失、不支持或版本不一致', 409);
  if (!supportsExport(binding.data.stageId, 'server')) throw new BodyError('当前舞台不支持服务端导出');
  const stage = productionStageFor(binding.data.stageId);
  if (value.format === 'wav' && (!('audioExport' in stage) || stage.audioExport !== 'wav')) throw new BodyError('当前舞台不支持 WAV 导出');
  let stageScale = value.stageScale;
  if ('fixedFraming' in stage) {
    const fixed = stage.fixedFraming;
    if (value.preset !== fixed.preset || stageScale && stageScale !== fixed.stageScale) throw new BodyError(`当前舞台仅支持 ${fixed.preset} 固定构图`);
    stageScale = fixed.stageScale;
  }
  const parsed = stage.parseDirectorScript(value.script);
  if (parsed.errors.length || !parsed.steps.length) throw new BodyError('有错误或没有可播放的 JSONL 步骤');
  if (value.format === 'wav' && 'audioSummary' in stage && !stage.audioSummary(value.script)?.hasSound) {
    throw new BodyError('本集未编排声音，请先添加配音、配乐、环境声或音效');
  }
  const episode = value.episode;
  if (episode !== undefined && (!episode || typeof episode.projectId !== 'string' || !PUBLICATION_ID.test(episode.projectId) ||
      typeof episode.episodeId !== 'string' || !PUBLICATION_ID.test(episode.episodeId) || !Number.isSafeInteger(episode.revision) || episode.revision < 0)) {
    throw new BodyError('导出成片的剧集信息无效');
  }
  return {
    format: value.format, stageBinding: binding.data, script: value.script, baseUrl: value.baseUrl, preset: value.preset, resolution: value.resolution, stageScale, quality: value.quality,
    title: typeof value.title === 'string' ? value.title.slice(0, 100) : APP_NAME,
    episode: episode && { projectId: episode.projectId, episodeId: episode.episodeId, revision: episode.revision },
  };
}

async function readRequest(request: IncomingMessage) {
  const contentType = request.headers['content-type'] ?? '';
  const files = new Map<string, Blob>();
  let data: ExportRequest;
  if (contentType.startsWith('multipart/form-data;')) {
    const bytes = await readBody(request, MAX_RENDER_ASSET_BYTES + MAX_SCRIPT_BYTES + 128 * 1024);
    let form: FormData;
    try { form = await new Response(new Uint8Array(bytes), { headers: { 'Content-Type': contentType } }).formData(); }
    catch { throw new BodyError('无法读取导出素材'); }
    const manifest = form.get('request');
    if (typeof manifest !== 'string') throw new BodyError('导出请求缺少剧本');
    data = parseExport(parseJson(manifest));
    let total = 0;
    for (const [key, file] of form.entries()) {
      if (key === 'request') continue;
      const id = key.slice(6);
      if (!key.startsWith('asset:') || !ASSET_ID.test(id) || typeof file === 'string' || files.has(id) ||
          !isSupportedAsset(file.type) || !file.size || file.size > (file.type.startsWith('video/') ? MAX_RENDER_ASSET_BYTES : MAX_PROJECT_ASSET_BYTES)) {
        throw new BodyError('导出素材的类型或大小无效');
      }
      total += file.size;
      if (total > MAX_RENDER_ASSET_BYTES) throw new BodyError('一次导出的素材上限为 96 MB', 413);
      files.set(id, file);
    }
  } else {
    data = parseExport(await readJson(request, MAX_SCRIPT_BYTES + 10000));
  }
  const referenced = productionStageFor(data.stageBinding.stageId).referencedAssets(data.script);
  if (referenced.some(id => !files.has(id))) throw new BodyError('导出请求缺少剧本引用的本地素材');
  for (const id of files.keys()) if (!referenced.includes(id)) files.delete(id);
  return { data, files };
}

function restrictPageRequest(request: HTTPRequest, origin: string, job: Job) {
  const url = new URL(request.url());
  const assetPrefix = `${EXPORT_PATH}/${job.state.id}/asset/`;
  if (url.protocol === 'data:' || (url.protocol === 'blob:' && url.origin === origin)) return request.continue();
  if (url.origin === origin && ['GET', 'HEAD'].includes(request.method())) {
    if (url.pathname.startsWith(assetPrefix) && job.assets.has(url.pathname.slice(assetPrefix.length))) {
      return request.continue({ headers: { ...request.headers(), [RENDER_KEY_HEADER]: job.renderKey } });
    }
    if (!/^\/api(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return request.continue();
  }
  return request.abort('blockedbyclient');
}

function validateHostedMedia({ script, baseUrl, stageBinding }: ExportRequest, origin: string) {
  const fields = new Set<string>(productionStageFor(stageBinding.stageId).SCRIPT_MEDIA_FIELDS);
  const pending: unknown[] = productionStageFor(stageBinding.stageId).parseDirectorScript(script).steps.map(({ step }) => step);
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') continue;
    for (const [field, child] of Object.entries(value)) {
      if (fields.has(field) && typeof child === 'string') {
        const resolved = resolveStoryAssetUrl(child, baseUrl);
        if (!resolved || resolved.startsWith('asset:') || resolved.startsWith('data:')) continue;
        let local = false;
        try {
          const url = new URL(resolved, origin);
          local = url.origin === origin && !/^\/api(?:\/|$)/i.test(decodeURIComponent(url.pathname));
        } catch { /* Treat malformed paths as unavailable. */ }
        if (!local) throw new BodyError('导出使用的外部媒体需要先保存到项目资源库，再用 asset: 引用');
      } else if (child && typeof child === 'object') pending.push(child);
    }
  }
}

async function prepareWorkspace(inContainer: boolean) {
  await mkdir(WORKSPACE, { recursive: true, mode: 0o700 });
  if (!inContainer) return;
  // A container starts one export service and cannot resume jobs from a previous process.
  const entries = await readdir(WORKSPACE, { withFileTypes: true });
  await Promise.all(entries.filter(entry => entry.isDirectory() && JOB_DIRECTORY.test(entry.name)).map(entry =>
    rm(join(WORKSPACE, entry.name), { recursive: true, force: true, maxRetries: 3 }),
  ));
}

async function checkDiskSpace(extraBytes = 0) {
  const { bavail, bsize } = await statfs(WORKSPACE);
  if (bavail * bsize < DISK_RESERVE_BYTES + extraBytes) {
    throw new BodyError('导出磁盘空间不足，需要额外保留至少 256 MiB。请清理磁盘后重试。', 507);
  }
}

class CaptureSessionClosed extends Error {
  constructor(stage: string, cause?: unknown) {
    super(`服务端浏览器在${stage}时断开。`, { cause });
  }
}

async function recordVideo(job: Job, origin: string, executablePath: string, ffmpeg: string, ffprobe: string, directory: string, browserDirectory: string,
  { viewport, capture, captureFrameRate }: ExportGeometry,
  { restricted, inContainer, signal }: { restricted: boolean; inContainer: boolean; signal: AbortSignal },
) {
  signal.throwIfAborted();
  // Chromium's Unix socket paths are length-limited, including its own subdirectories.
  const browserTemp = join(browserDirectory, 'tmp');
  if (inContainer) await mkdir(browserTemp, { recursive: true, mode: 0o700 });
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: true,
    defaultViewport: null,
    userDataDir: join(browserDirectory, 'profile'),
    env: inContainer ? { ...process.env, TMPDIR: browserTemp } : process.env,
    ignoreDefaultArgs: ['--mute-audio'],
    dumpio: process.env.DIRECTOR_RENDER_BROWSER_LOG === '1',
    args: [
      '--autoplay-policy=no-user-gesture-required',
      // The recorder uses the compositor's native pixel scale, not just the emulated viewport.
      `--force-device-scale-factor=${viewport.deviceScaleFactor}`,
      ...(inContainer ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] : []),
    ],
  });
  let closing: Promise<void> | undefined;
  const closeBrowser = () => closing ??= browser.close().catch(() => {});
  const abort = () => { void closeBrowser(); };
  signal.addEventListener('abort', abort, { once: true });
  const captureLifetime = new AbortController();
  const captureSignal = AbortSignal.any([signal, captureLifetime.signal]);
  let captured: Promise<void> | undefined;
  let stage = '加载舞台';
  try {
    signal.throwIfAborted();
    const page = await browser.newPage();
    if (restricted) {
      // Hosted jobs may load the local stage and their own assets.
      await page.setRequestInterception(true);
      page.on('request', request => {
        void Promise.resolve().then(() => restrictPageRequest(request, origin, job)).catch(() => request.abort().catch(() => {}));
      });
    }
    await page.setViewport(viewport);
    const binding = job.request.stageBinding;
    await page.goto(`${origin}${studioStagePath('preview', binding.stageId)}`, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.__SIM_DIRECTOR__));
    const compatible = await page.evaluate(expected => {
      const api = window.__SIM_DIRECTOR__;
      return api?.stageId === expected.stageId && api.engineVersion === expected.engineVersion && api.capabilityVersion === expected.capabilityVersion;
    }, binding);
    if (!compatible) throw new Error('导出舞台或版本与请求不一致');
    const adapter = productionStageFor(binding.stageId);
    if ('serverRender' in adapter && adapter.serverRender === 'frames') {
      stage = job.request.format === 'wav' ? '混音' : '逐帧采样';
      await encodeStageFrames(page, job.request, job.state, directory, ffmpeg, ffprobe, signal, message => reportExport(job, message));
      return;
    }
    const script = adapter.resolveProjectAssets(job.request.script, id => `${EXPORT_PATH}/${job.state.id}/asset/${id}`);
    stage = '加载舞台字体';
    await page.evaluate(async () => {
      // Fonts in a later QQ or desktop scene may not be requested by the opening layout.
      const faces = Array.from(document.fonts);
      if (!faces.length) throw new Error('舞台字体样式尚未加载');
      await Promise.all(faces.map(async face => {
        try { await face.load(); }
        catch { throw new Error(`无法加载舞台字体 ${face.family}（${face.weight}）`); }
      }));
      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });

    await page.exposeFunction('reportDirectorProgress', (
      progress: Pick<ExportJobState, 'stepIndex' | 'totalSteps' | 'line'>, log?: { line: number; message: string },
    ) => {
      Object.assign(job.state, progress);
      if (log) reportExport(job, log.message, log.line);
    });
    stage = '启动录制';
    await page.evaluate(source => window.__SIM_DIRECTOR__!.prepareRecording?.(source), script);
    const recorder = await page.record({ audio: true, frameRate: captureFrameRate, maxWidth: capture.width, maxHeight: capture.height });
    // Puppeteer uses the DOM typings for the same Web Streams used by Node.
    const captureStream = Writable.toWeb(createWriteStream(join(directory, 'capture.mp4'))) as unknown as WritableStream<Uint8Array>;
    captured = recorder.pipeTo(captureStream, { signal: captureSignal });
    void captured.catch(error => captureLifetime.abort(error));
    job.state.status = 'rendering';
    reportExport(job, `正在回放剧本并录制画面 · 视口 ${viewport.width}×${viewport.height} · 采样 ${capture.width}×${capture.height} · 最高 ${captureFrameRate} 帧/秒`);
    stage = '回放剧本';
    // A CDP call starts playback; the render job deadline governs how long the whole episode can run.
    await page.evaluate(({ script, baseUrl }) => {
      const director = window.__SIM_DIRECTOR__!;
      const target = window as RenderWindow;
      const report = target.reportDirectorProgress;
      let lastIndex = -2;
      let lastLine = 0;
      let lastLog: object | undefined;
      const unsubscribe = director.subscribe(({ stepIndex, totalSteps, line, logs }) => {
        const log = logs.at(-1);
        if (lastIndex === stepIndex && lastLog === log) return;
        const newLog = log === lastLog ? undefined : log;
        lastIndex = stepIndex;
        lastLine = line;
        lastLog = log;
        void report?.({ stepIndex, totalSteps, line }, newLog).catch(() => {});
      });
      void director.run(script, { baseUrl }).then(result => {
        target.renderPlaybackResult = result;
      }, (error: unknown) => {
        target.renderPlaybackResult = { status: 'failed', line: lastLine, message: error instanceof Error ? error.message : String(error) };
      }).finally(unsubscribe);
    }, { script, baseUrl: job.request.baseUrl });

    let result: DirectorRunResult | undefined;
    do {
      await delay(PLAYBACK_POLL_MS, undefined, { signal: captureSignal });
      result = await page.evaluate(() => (window as RenderWindow).renderPlaybackResult);
    } while (!result);
    if (result.status === 'failed') throw new Error(result.line > 0 ? `第 ${result.line} 行：${result.message}` : result.message);
    if (result.status === 'stopped') throw new Error('舞台回放中途停止');
    stage = '保存浏览器录制';
    reportExport(job, '剧本回放完成，正在保存录制文件');
    await delay(350, undefined, { signal: captureSignal });
    await Promise.all([recorder.stop(), captured]);
    // Puppeteer also stops the recorder on disconnect. That stop can close the
    // stream before a second stop call, which then resolves without any video.
    if (!browser.connected || page.isClosed()) throw new CaptureSessionClosed(stage);
  } catch (error) {
    signal.throwIfAborted();
    const failure = captureLifetime.signal.aborted ? captureLifetime.signal.reason : error;
    if (failure instanceof Error && (
      failure.name === 'TargetCloseError' || failure.name === 'ConnectionClosedError' ||
      /^Protocol error \([^)]+\): (?:Session|Target|Connection) closed\b/i.test(failure.message)
    )) {
      throw new CaptureSessionClosed(stage, failure);
    }
    if (captureLifetime.signal.aborted) throw new Error('写入浏览器录制文件失败，请检查服务端磁盘。', { cause: captureLifetime.signal.reason });
    if (error instanceof Error && (error.name === 'TimeoutError' || /timed out/i.test(error.message))) {
      const line = job.state.line > 0 ? `（第 ${job.state.line} 行）` : '';
      throw new Error(`服务端浏览器在${stage}时未响应${line}。`, { cause: error });
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    captureLifetime.abort();
    await closeBrowser();
    await captured?.catch(() => {});
  }
}

async function renderVideo(
  job: Job, origin: string, executablePath: string, ffmpeg: string, ffprobe: string, files: Map<string, Blob>,
  options: { restricted: boolean; inContainer: boolean; signal: AbortSignal },
) {
  const { signal } = options;
  const geometry = exportGeometry(job.request);
  const { capture, output } = geometry;
  const directory = await mkdtemp(join(WORKSPACE, 'job-'));
  job.directory = directory;
  const capturePath = join(directory, 'capture.mp4');
  const browserDirectory = join(directory, 'chrome');
  const outputPath = join(directory, exportMedia(job.request).file);
  for (const [id, file] of files) {
    signal.throwIfAborted();
    await writeFile(join(directory, id), new Uint8Array(await file.arrayBuffer()), { signal });
    job.assets.set(id, { type: file.type, size: file.size });
  }
  files.clear();
  reportExport(job, '素材准备完成，正在加载舞台');

  const render = (settings: ExportGeometry) => recordVideo(job, origin, executablePath, ffmpeg, ffprobe, directory, browserDirectory, settings, options);
  try {
    await render(geometry);
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof CaptureSessionClosed)) throw error;
    // Any bytes already received belong to an incomplete recording. Keep the
    // same viewport and capture resolution when replaying in a fresh browser.
    await rm(capturePath, { force: true });
    await rm(browserDirectory, { recursive: true, force: true, maxRetries: 3 });
    signal.throwIfAborted();
    const retry = { ...geometry, captureFrameRate: Math.min(geometry.captureFrameRate, EXPORT_FRAME_RATE) };
    Object.assign(job.state, { status: 'preparing', stepIndex: -1, line: 0, frames: undefined });
    reportExport(job, `${error.message}正在从头重新录制一次 · 最高 ${retry.captureFrameRate} 帧/秒`);
    console.warn('MP4 capture session closed, retrying once:', error.cause ?? error);
    await render(retry);
  }

  signal.throwIfAborted();
  await rm(browserDirectory, { recursive: true, force: true, maxRetries: 3 });
  for (const id of job.assets.keys()) await rm(join(directory, id), { force: true });
  job.assets.clear();
  const adapter = productionStageFor(job.request.stageBinding.stageId);
  if ('serverRender' in adapter && adapter.serverRender === 'frames') {
    job.state.sizeBytes = (await stat(outputPath)).size;
    return;
  }
  job.state.status = 'encoding';
  reportExport(job, `录制完成，正在编码 MP4 · ${output.width}×${output.height} · ${EXPORT_QUALITY_LABELS[job.request.quality ?? 'standard']}`);
  const { stdout } = await runFile(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', capturePath,
  ], { signal }).catch((error: unknown) => {
    signal.throwIfAborted();
    console.error('MP4 capture probe failed:', error);
    throw new Error('无法读取浏览器录制时长，详情见服务日志。');
  });
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('浏览器返回了无效的录制时长。');
  // Crop requires a source at least as large as the requested capture, before any downsampling.
  const filters = [`crop=${capture.width}:${capture.height}:0:0`];
  filters.push(`fps=${EXPORT_FRAME_RATE}:start_time=0`);
  if (capture.width !== output.width || capture.height !== output.height) filters.push(`scale=${output.width}:${output.height}:flags=lanczos`);
  // Chromium's tracks can end at different times. Hold the last frame or pad silence out to the recording's end.
  filters.push('setsar=1', 'tpad=stop_mode=clone:stop=-1');
  await runFile(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', '-i', capturePath,
    '-filter_threads', '2', '-vf', filters.join(','),
    ...videoEncoder(job.request),
    '-af', 'aresample=first_pts=0,apad', '-c:a', 'aac', '-b:a', '192k', '-t', String(duration),
    '-movflags', '+faststart', '-y', outputPath,
  ], { signal }).catch((error: unknown) => {
    signal.throwIfAborted();
    console.error('MP4 encoding failed:', error);
    throw new Error('FFmpeg 编码失败，或浏览器录制尺寸低于所需采样尺寸。可用标准画质重试，详情见服务日志。');
  });
  await rm(capturePath, { force: true });
  job.state.sizeBytes = (await stat(outputPath)).size;
}

export function createDirectorExportService({ restricted = false, inContainer = false }: { restricted?: boolean; inContainer?: boolean } = {}) {
  const jobs = new Map<string, Job>();
  const submitted = new Map<string, Job>();
  const workspaceReady = prepareWorkspace(inContainer);
  void workspaceReady.catch(error => console.error('Could not prepare the MP4 export directory:', error));
  let active: Job | null = null;
  let closing = false;

  async function clearJobDirectory(job: Job) {
    if (!job.directory) return;
    await rm(job.directory, { recursive: true, force: true, maxRetries: 3 });
    job.directory = undefined;
  }

  async function removeJob(job: Job) {
    clearTimeout(job.expiry);
    jobs.delete(job.state.id);
    if (job.submissionId) submitted.delete(job.submissionId);
    await clearJobDirectory(job);
  }

  function scheduleExpiry(job: Job) {
    clearTimeout(job.expiry);
    if (job.downloads || job.state.expiresAt === undefined) return;
    job.expiry = setTimeout(() => {
      void removeJob(job).catch(error => console.error('Could not remove an expired MP4 export:', error));
    }, Math.max(0, job.state.expiresAt - Date.now())).unref();
  }

  function canReadRenderAsset(request: IncomingMessage, subpath: string) {
    if (!['GET', 'HEAD'].includes(request.method ?? '') || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) return false;
    const [id, action, assetId] = subpath.split('?')[0].split('/').filter(Boolean);
    return Boolean(action === 'asset' && active && id === active.state.id && active.assets.has(assetId) &&
      request.headers[RENDER_KEY_HEADER] === active.renderKey);
  }

  function handle(request: IncomingMessage, response: ServerResponse, subpath: string, origin: string) {
    void (async () => {
      const parts = subpath.split('?')[0].split('/').filter(Boolean);
      const [id, action, assetId] = parts;
      if (parts.length > 3 || (assetId && action !== 'asset')) { json(response, 404, { message: '找不到导出接口' }); return; }
      if (!id && request.method === 'GET') {
        const { browser, ffmpeg, ffprobe } = getTools();
        json(response, 200, {
          available: Boolean(browser && ffmpeg && ffprobe),
          message: !browser ? '需要 Chromium 浏览器，或通过 CHROME_BIN 指定路径' :
            !ffmpeg ? '需要 FFmpeg，或通过 FFMPEG_BIN 指定路径' :
            !ffprobe ? '需要 FFmpeg 套件中的 ffprobe，或通过 FFPROBE_BIN 指定路径' : undefined,
        });
        return;
      }

      if (!id && request.method === 'POST') {
        const submissionId = request.headers[EXPORT_REQUEST_HEADER] ?? request.headers[LEGACY_EXPORT_REQUEST_HEADER];
        if (submissionId !== undefined && (typeof submissionId !== 'string' || !/^[a-f0-9-]{36}$/.test(submissionId))) {
          throw new BodyError('无效的导出请求编号');
        }
        const { data, files } = await readRequest(request);
        // A retry may reuse an ID only for the same script, stage, options and files.
        let submissionHash: string | undefined;
        if (submissionId) {
          const hash = createHash('sha256').update(JSON.stringify(data));
          for (const id of [...files.keys()].sort()) {
            const file = files.get(id)!;
            hash.update(JSON.stringify([id, file.type, file.size])).update(new Uint8Array(await file.arrayBuffer()));
          }
          submissionHash = hash.digest('hex');
        }
        const respondToRetry = () => {
          const job = submissionId && submitted.get(submissionId);
          if (!job) return false;
          if (job.submissionHash !== submissionHash) throw new BodyError('导出请求编号已用于其他内容或舞台', 409);
          json(response, 202, job.state);
          return true;
        };
        if (respondToRetry()) return;
        if (closing) { json(response, 503, { message: '导出服务正在关闭' }); return; }
        const { browser, ffmpeg, ffprobe } = getTools();
        if (!browser || !ffmpeg || !ffprobe) {
          json(response, 503, { message: '未找到 Chromium 浏览器、FFmpeg 或 ffprobe' });
          return;
        }
        if (active) {
          json(response, 409, { message: '已有导出任务在运行' });
          return;
        }
        if (restricted) validateHostedMedia(data, origin);
        await workspaceReady;
        await checkDiskSpace([...files.values()].reduce((bytes, file) => bytes + file.size, 0));
        if (respondToRetry()) return;
        if (closing) { json(response, 503, { message: '导出服务正在关闭' }); return; }
        if (active) {
          json(response, 409, { message: '已有导出任务在运行' });
          return;
        }
        const job: Job = {
          state: { id: randomUUID(), format: data.format, title: data.title, episode: data.episode, status: 'preparing', stepIndex: -1, totalSteps: 0, line: 0,
            logs: [{ message: data.format === 'wav' ? '已收到 WAV 原声混音任务' : `已收到导出任务 · ${data.preset} · ${data.resolution ?? '1080p'} · ${EXPORT_QUALITY_LABELS[data.quality ?? 'standard']}` }] },
          request: data,
          controller: new AbortController(),
          assets: new Map(),
          renderKey: randomUUID(),
          downloads: 0,
          submissionId, submissionHash,
        };
        jobs.set(job.state.id, job);
        if (submissionId) submitted.set(submissionId, job);
        active = job;
        json(response, 202, job.state);
        const disk = new AbortController();
        const jobTimeout = AbortSignal.timeout(20 * 60 * 1000);
        const signal = AbortSignal.any([job.controller.signal, disk.signal, jobTimeout]);
        const diskCheck = setInterval(() => {
          void checkDiskSpace().catch(error => disk.abort(error));
        }, DISK_CHECK_MS).unref();
        job.completion = renderVideo(job, origin, browser, ffmpeg, ffprobe, files, { restricted, inContainer, signal }).then(() => {
          signal.throwIfAborted();
          job.state.status = 'completed';
          reportExport(job, `${exportMedia(data).label} 已就绪，可以下载`);
        }).catch(async (error: unknown) => {
          const failure: unknown = signal.aborted ? signal.reason : error;
          job.assets.clear();
          await clearJobDirectory(job).catch(failure => console.error('Could not remove an interrupted MP4 export:', failure));
          job.state.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
          if (job.state.status === 'failed') {
            job.state.message = jobTimeout.aborted ? '导出超过 20 分钟，已停止。' :
              (failure instanceof Error ? failure.message : String(failure)).slice(0, 500);
          }
          reportExport(job, job.state.message ?? '已取消导出', job.state.line || undefined);
        }).finally(() => {
          clearInterval(diskCheck);
          files.clear();
          active = null;
          if (closing) return removeJob(job).catch(error => console.error('Could not remove an MP4 export during shutdown:', error));
          job.state.expiresAt = Date.now() + RESULT_TTL_MS;
          scheduleExpiry(job);
        });
        return;
      }

      const job = id ? jobs.get(id) : undefined;
      if (!job || (job.state.expiresAt !== undefined && job.state.expiresAt <= Date.now())) {
        json(response, 404, { message: '导出任务不存在或已过期' });
      } else if (!action && request.method === 'GET') {
        json(response, 200, job.state);
      } else if (!action && request.method === 'DELETE') {
        if (job === active) {
          job.controller.abort();
        } else {
          if (job.downloads) { json(response, 409, { message: '文件正在下载，请在传输完成后再清理' }); return; }
          await removeJob(job);
        }
        json(response, 200, job.state);
      } else if (action === 'asset' && assetId && ['GET', 'HEAD'].includes(request.method ?? '') && job === active && job.directory) {
        const asset = job.assets.get(assetId);
        if (!asset) { json(response, 404, { message: '找不到导出素材' }); return; }
        response.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        if (request.method === 'HEAD') { response.end(); return; }
        await pipeline(createReadStream(join(job.directory, assetId)), response);
      } else if ((action === 'file' && request.method === 'GET' || action === 'preview' && ['GET', 'HEAD'].includes(request.method ?? '')) &&
                 job.state.status === 'completed' && job.directory && job.state.sizeBytes !== undefined && job.state.expiresAt !== undefined) {
        const media = exportMedia(job.request);
        const file = join(job.directory, media.file);
        const title = job.request.title.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || APP_NAME;
        const preview = action === 'preview';
        const size = job.state.sizeBytes;
        const range = preview && request.headers.range ? mediaRange(request.headers.range, size) : undefined;
        const headers = { 'Content-Type': media.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
        if (preview && request.headers.range && !range) {
          response.writeHead(416, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}` }).end();
          return;
        }
        clearTimeout(job.expiry);
        job.downloads++;
        try {
          response.setTimeout(120_000, () => response.destroy());
          response.writeHead(range ? 206 : 200, {
            ...headers, 'Content-Length': range ? range.end - range.start + 1 : size,
            ...(preview ? { 'Accept-Ranges': 'bytes' }
              : { 'Content-Disposition': `attachment; filename="${APP_NAME}.${media.extension}"; filename*=UTF-8''${encodeURIComponent(title)}.${media.extension}` }),
            ...(range && { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` }),
          });
          if (request.method === 'HEAD') response.end();
          else await pipeline(createReadStream(file, range), response);
          if (!preview) job.state.expiresAt = Math.min(job.state.expiresAt, Date.now() + DOWNLOADED_TTL_MS);
        } finally {
          job.downloads--;
          scheduleExpiry(job);
        }
      } else {
        json(response, 404, { message: '成片尚未就绪' });
      }
    })().catch((error: unknown) => {
      if (response.headersSent) response.destroy();
      else json(response, error instanceof BodyError ? error.status : 500, { message: error instanceof Error ? error.message : '导出服务出错' });
    });
  }

  function close() {
    closing = true;
    return Promise.allSettled([...jobs.values()].map(job => {
      if (job === active) {
        job.controller.abort();
        return job.completion;
      }
      return removeJob(job);
    }));
  }

  return { handle, canReadRenderAsset, close };
}

export function directorExport(): Plugin {
  function install(server: ViteDevServer | PreviewServer) {
    const service = createDirectorExportService();
    const portfolio = createPortfolioStore();
    server.httpServer?.once('close', () => void service.close());
    server.middlewares.use((request, response, next) => {
      const path = request.url?.split('?', 1)[0];
      if (!path || !isSearchFile(path) || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
      const origin = localOrigin(request);
      if (!origin) return next();
      void searchFile(path, origin, server.config.env.VITE_STUDIO_DEMO_ENABLED === 'true', portfolio.catalog).then(file => {
        response.writeHead(file.status, { 'Content-Type': file.type + '; charset=utf-8', 'Cache-Control': 'no-cache' });
        response.end(request.method === 'HEAD' ? undefined : file.content);
      }).catch(next);
    });
    server.middlewares.use(EXPORT_PATH, (request, response) => {
      const origin = localOrigin(request);
      if (!origin) { json(response, 403, { message: '开发预览的媒体导出只接受本机请求' }); return; }
      service.handle(request, response, request.url ?? '/', origin);
    });
    function publicationFailure(response: ServerResponse, error: unknown) {
      if (response.headersSent) response.destroy();
      else json(response, error instanceof BodyError ? error.status : 500,
        { message: error instanceof BodyError ? error.message : '作品服务暂不可用' });
    }
    server.middlewares.use(PORTFOLIO_API, (request, response) => {
      void portfolio.read(request, response, new URL(request.url ?? '/', 'http://localhost').pathname).catch(error => publicationFailure(response, error));
    });
    server.middlewares.use(PUBLISH_API, (request, response) => {
      if (!localOrigin(request)) { json(response, 403, { message: '开发预览的发布只接受本机请求' }); return; }
      void portfolio.submit(request, response).catch(error => publicationFailure(response, error));
    });
  }
  return { name: `${APP_NAME}:export`, configureServer: install, configurePreviewServer: install };
}
