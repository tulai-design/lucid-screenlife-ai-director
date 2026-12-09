import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import puppeteer from 'puppeteer-core';
import type { HTTPRequest } from 'puppeteer-core';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { EXPORT_PATH, FRAME_PRESETS, STAGE_PATH, type ExportJobState, type ExportRequest } from '../src/director/stageApi';
import { ASSET_ID, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES, referencedAssets, resolveProjectAssets, SCRIPT_MEDIA_FIELDS } from '../src/director/projectAssets';
import { BodyError, json, localOrigin, parseJson, readBody, readJson } from './localHttp';
import { APP_NAME } from '../src/branding';
import { parseDirectorScript } from '../src/director/parser';
import { resolveStoryAssetUrl } from '../src/director/storyLoader';

const runFile = promisify(execFile);
const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
const FRAME_RATE = 30;

interface Job {
  state: ExportJobState;
  request: ExportRequest;
  controller: AbortController;
  assets: Map<string, { type: string; size: number }>;
  renderKey: string;
  directory?: string;
  expiry?: ReturnType<typeof setTimeout>;
  completion?: Promise<void>;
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
  return { browser, ffmpeg };
}

function parseExport(body: unknown): ExportRequest {
  const value = body as Partial<ExportRequest> | null;
  if (!value || typeof value.script !== 'string' || !value.script.trim() || Buffer.byteLength(value.script) > MAX_SCRIPT_BYTES ||
      (value.preset !== '16:9' && value.preset !== '9:16') ||
      (value.baseUrl !== null && (typeof value.baseUrl !== 'string' || !/^\/stories\/[\w-]+\/$/.test(value.baseUrl)))) {
    throw new BodyError('导出参数无效，JSONL 上限为 2 MB');
  }
  const parsed = parseDirectorScript(value.script);
  if (parsed.errors.length || !parsed.steps.length) throw new BodyError('有错误或没有可播放的 JSONL 步骤');
  return {
    script: value.script, baseUrl: value.baseUrl, preset: value.preset,
    title: typeof value.title === 'string' ? value.title.slice(0, 100) : APP_NAME,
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
          !isSupportedAsset(file.type) || !file.size || file.size > MAX_PROJECT_ASSET_BYTES) {
        throw new BodyError('导出素材的类型或大小无效');
      }
      total += file.size;
      if (total > MAX_RENDER_ASSET_BYTES) throw new BodyError('一次导出的素材上限为 96 MB', 413);
      files.set(id, file);
    }
  } else {
    data = parseExport(await readJson(request, MAX_SCRIPT_BYTES + 10000));
  }
  const referenced = referencedAssets(data.script);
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
      return request.continue({ headers: { ...request.headers(), 'x-screenlife-render-key': job.renderKey } });
    }
    if (!/^\/api(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return request.continue();
  }
  return request.abort('blockedbyclient');
}

function validateHostedMedia(script: string, baseUrl: string | null, origin: string) {
  const fields = new Set<string>(SCRIPT_MEDIA_FIELDS);
  const pending: unknown[] = parseDirectorScript(script).steps.map(({ step }) => step);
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

async function renderVideo(
  job: Job, origin: string, executablePath: string, ffmpeg: string, files: Map<string, Blob>,
  { restricted, inContainer }: { restricted: boolean; inContainer: boolean },
) {
  const signal = AbortSignal.any([job.controller.signal, AbortSignal.timeout(20 * 60 * 1000)]);
  const { width, height } = FRAME_PRESETS[job.request.preset];
  const directory = await mkdtemp(join(tmpdir(), `${APP_NAME}-`));
  job.directory = directory;
  const capturePath = join(directory, 'capture.mp4');
  const outputPath = join(directory, 'video.mp4');
  const script = resolveProjectAssets(job.request.script, id => `${EXPORT_PATH}/${job.state.id}/asset/${id}`);
  for (const [id, file] of files) {
    signal.throwIfAborted();
    await writeFile(join(directory, id), new Uint8Array(await file.arrayBuffer()), { signal });
    job.assets.set(id, { type: file.type, size: file.size });
  }
  files.clear();

  signal.throwIfAborted();
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: true,
    ignoreDefaultArgs: ['--mute-audio'],
    dumpio: process.env.DIRECTOR_RENDER_BROWSER_LOG === '1',
    args: ['--autoplay-policy=no-user-gesture-required', ...(inContainer ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] : [])],
  });
  let closing: Promise<void> | undefined;
  const closeBrowser = () => closing ??= browser.close().catch(() => {});
  const abort = () => { void closeBrowser(); };
  signal.addEventListener('abort', abort, { once: true });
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
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.goto(`${origin}${STAGE_PATH}`, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.__SIM_DIRECTOR__));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });

    await page.exposeFunction('reportDirectorProgress', (progress: Pick<ExportJobState, 'stepIndex' | 'totalSteps' | 'line'>) => {
      Object.assign(job.state, progress);
    });
    const recorder = await page.record({ path: capturePath, audio: true, fps: FRAME_RATE, maxWidth: width, maxHeight: height });
    job.state.status = 'rendering';
    const result = await page.evaluate(async ({ script, baseUrl }) => {
      const director = window.__SIM_DIRECTOR__!;
      const report = (window as Window & {
        reportDirectorProgress?(progress: Pick<ExportJobState, 'stepIndex' | 'totalSteps' | 'line'>): Promise<void>;
      }).reportDirectorProgress;
      let lastIndex = -2;
      const unsubscribe = director.subscribe(({ stepIndex, totalSteps, line }) => {
        if (lastIndex === stepIndex) return;
        lastIndex = stepIndex;
        void report?.({ stepIndex, totalSteps, line }).catch(() => {});
      });
      try {
        return await director.run(script, { baseUrl });
      } finally {
        unsubscribe();
      }
    }, { script, baseUrl: job.request.baseUrl });

    if (result.status === 'failed') throw new Error(`第 ${result.line} 行：${result.message}`);
    if (result.status === 'stopped') throw new Error('舞台回放中途停止');
    await delay(350, undefined, { signal });
    await recorder.stop();
  } finally {
    signal.removeEventListener('abort', abort);
    await closeBrowser();
  }

  signal.throwIfAborted();
  job.state.status = 'encoding';
  for (const id of job.assets.keys()) await rm(join(directory, id), { force: true });
  job.assets.clear();
  await runFile(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', capturePath,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FRAME_RATE),
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', outputPath,
  ], { signal }).catch((error: unknown) => {
    signal.throwIfAborted();
    console.error('MP4 encoding failed:', error);
    throw new Error('FFmpeg 编码失败，请检查导出服务日志');
  });
  await rm(capturePath, { force: true });
}

export function createDirectorExportService({ restricted = false, inContainer = false }: { restricted?: boolean; inContainer?: boolean } = {}) {
  const jobs = new Map<string, Job>();
  let active: Job | null = null;
  let closing = false;

  async function removeJob(job: Job) {
    clearTimeout(job.expiry);
    jobs.delete(job.state.id);
    if (job.directory) await rm(job.directory, { recursive: true, force: true }).catch(() => {});
  }

  function canReadRenderAsset(request: IncomingMessage, subpath: string) {
    if (!['GET', 'HEAD'].includes(request.method ?? '') || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) return false;
    const [id, action, assetId] = subpath.split('?')[0].split('/').filter(Boolean);
    return Boolean(action === 'asset' && active && id === active.state.id && active.assets.has(assetId) &&
      request.headers['x-screenlife-render-key'] === active.renderKey);
  }

  function handle(request: IncomingMessage, response: ServerResponse, subpath: string, origin: string) {
    void (async () => {
      const parts = subpath.split('?')[0].split('/').filter(Boolean);
      const [id, action, assetId] = parts;
      if (parts.length > 3 || (assetId && action !== 'asset')) { json(response, 404, { message: '找不到导出接口' }); return; }
      if (!id && request.method === 'GET') {
        const { browser, ffmpeg } = getTools();
        json(response, 200, {
          available: Boolean(browser && ffmpeg),
          message: !browser ? '需要 Chromium 浏览器，或通过 CHROME_BIN 指定路径' :
            !ffmpeg ? '需要 FFmpeg，或通过 FFMPEG_BIN 指定路径' : undefined,
        });
        return;
      }

      if (!id && request.method === 'POST') {
        if (closing) { json(response, 503, { message: '导出服务正在关闭' }); return; }
        const { browser, ffmpeg } = getTools();
        if (!browser || !ffmpeg) {
          json(response, 503, { message: '未找到 Chromium 浏览器或 FFmpeg' });
          return;
        }
        if (active) {
          json(response, 409, { message: '已有导出任务在运行' });
          return;
        }
        const { data, files } = await readRequest(request);
        if (restricted) validateHostedMedia(data.script, data.baseUrl, origin);
        if (closing) { json(response, 503, { message: '导出服务正在关闭' }); return; }
        if (active) {
          json(response, 409, { message: '已有导出任务在运行' });
          return;
        }
        const job: Job = {
          state: { id: randomUUID(), title: data.title, status: 'preparing', stepIndex: -1, totalSteps: 0, line: 0 },
          request: data,
          controller: new AbortController(),
          assets: new Map(),
          renderKey: randomUUID(),
        };
        jobs.set(job.state.id, job);
        active = job;
        json(response, 202, job.state);
        job.completion = renderVideo(job, origin, browser, ffmpeg, files, { restricted, inContainer }).then(() => {
          job.state.status = 'completed';
        }).catch(async (error: unknown) => {
          job.state.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
          if (job.state.status === 'failed') job.state.message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
          if (job.directory) await rm(job.directory, { recursive: true, force: true }).catch(() => {});
        }).finally(() => {
          files.clear();
          active = null;
          if (closing) return removeJob(job);
          job.expiry = setTimeout(() => { void removeJob(job); }, 30 * 60 * 1000).unref();
        });
        return;
      }

      const job = id ? jobs.get(id) : undefined;
      if (!job) {
        json(response, 404, { message: '导出任务不存在或已过期' });
      } else if (!action && request.method === 'GET') {
        json(response, 200, job.state);
      } else if (!action && request.method === 'DELETE') {
        if (job === active) job.controller.abort();
        json(response, 200, job.state);
      } else if (action === 'asset' && assetId && ['GET', 'HEAD'].includes(request.method ?? '') && job === active && job.directory) {
        const asset = job.assets.get(assetId);
        if (!asset) { json(response, 404, { message: '找不到导出素材' }); return; }
        response.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        if (request.method === 'HEAD') { response.end(); return; }
        await pipeline(createReadStream(join(job.directory, assetId)), response);
      } else if (action === 'file' && request.method === 'GET' && job.state.status === 'completed' && job.directory) {
        const file = join(job.directory, 'video.mp4');
        const size = (await stat(file)).size;
        const title = job.request.title.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || APP_NAME;
        response.writeHead(200, {
          'Content-Type': 'video/mp4', 'Content-Length': size, 'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="${APP_NAME}.mp4"; filename*=UTF-8''${encodeURIComponent(title)}.mp4`,
        });
        await pipeline(createReadStream(file), response);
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
    server.httpServer?.once('close', () => void service.close());
    server.middlewares.use(EXPORT_PATH, (request, response) => {
      const origin = localOrigin(request);
      if (!origin) { json(response, 403, { message: '开发预览的 MP4 导出只接受本机请求' }); return; }
      service.handle(request, response, request.url ?? '/', origin);
    });
  }
  return { name: `${APP_NAME}:export`, configureServer: install, configurePreviewServer: install };
}
