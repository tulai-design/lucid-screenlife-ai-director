import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { APIMART_TASK_ID, type GeneratedImage, type SearchSource } from '../src/director/agentProtocol.ts';
import { IMAGE_SIZES, SEARCH_NAMES } from '../src/director/capabilities.ts';
import { MAX_PROJECT_ASSET_BYTES } from '../src/director/projectAssets.ts';
import type { ToolConfig } from './directorToolSettings';
import { readProviderBytes, readProviderJson } from './localHttp.ts';
import { diagnosticError, diagnosticSnapshot, observeResponse, responseMetadata, sanitizeDiagnostic } from './diagnostics.ts';
import type { UpstreamDiagnostic } from '../src/director/modelDiagnostics.ts';

export class ToolUpstreamError extends Error {
  constructor(message: string, readonly diagnostic: UpstreamDiagnostic, cause: unknown) {
    super(message, { cause });
    this.name = 'ToolUpstreamError';
  }
}

export function toolUpstreamDiagnostic(error: unknown): UpstreamDiagnostic | undefined {
  if (error instanceof ToolUpstreamError) return error.diagnostic;
  return error instanceof Error && error.cause ? toolUpstreamDiagnostic(error.cause) : undefined;
}

/** Only retry read-only task status queries, never the billable submission. */
export function retryableTaskQuery(error: unknown) {
  const diagnostic = toolUpstreamDiagnostic(error);
  if (!diagnostic) return false;
  const status = diagnostic.httpStatus;
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

export async function providerRequest<T>(
  endpoint: string | URL, options: RequestInit, apiKey: string,
  connectionError: () => string, read: (response: Response) => Promise<T>,
) {
  const secrets = [apiKey];
  const address = String(endpoint);
  let response: Response | undefined;
  let capture: ReturnType<typeof observeResponse> | undefined;
  try {
    response = await fetch(endpoint, options).catch(cause => {
      throw new Error(connectionError(), { cause });
    });
    capture = observeResponse(response, secrets);
    return await read(capture.response);
  } catch (error) {
    await capture?.response.body?.cancel().catch(() => {});
    const safeError = sanitizeDiagnostic(diagnosticError(error), secrets) as UpstreamDiagnostic['error'];
    throw new ToolUpstreamError(safeError!.message, {
      endpoint: diagnosticSnapshot(address, secrets).text,
      request: diagnosticSnapshot({ method: options.method ?? 'GET', url: address, headers: options.headers, body: options.body }, secrets),
      ...(response && responseMetadata(response, secrets)),
      response: capture?.snapshot(),
      error: safeError,
    }, error);
  }
}

// APIMart task results can use either of these image delivery origins.
const APIMART_IMAGE_ORIGINS = new Set(['https://upload.apimart.ai', 'https://getapib.org']);
const IMAGE_POLL_TIMEOUT = 600_000;
const RESULT_LIMIT = 5;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function string(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function webUrl(value: unknown) {
  try {
    if (typeof value !== 'string' || value.length > 2048) return;
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url;
  } catch { /* Ignore unusable provider result URLs. */ }
}

function headers(apiKey: string) {
  return { Accept: 'application/json', ...(apiKey && { Authorization: `Bearer ${apiKey}` }) };
}

export async function searchWeb(settings: ToolConfig, args: unknown, signal: AbortSignal) {
  const query = string(record(args).query);
  if (!query || query.length > 400) throw new Error('搜索词须介于 1 到 400 字符');
  const service = settings.searchService;
  const name = SEARCH_NAMES[service];
  const { baseUrl, apiKey } = settings.search[service];
  const searchPath = { tavily: '/search', firecrawl: '/v2/search', searxng: '/search', brave: '/res/v1/web/search' }[service];
  const endpoint = new URL(baseUrl + searchPath);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  let options: RequestInit = { headers: headers(apiKey), redirect: 'error', signal: deadline };
  if (service === 'brave') {
    options.headers = { Accept: 'application/json', ...(apiKey && { 'X-Subscription-Token': apiKey }) };
    endpoint.search = new URLSearchParams({ q: query, count: String(RESULT_LIMIT), result_filter: 'web', extra_snippets: 'false', text_decorations: 'false' }).toString();
  } else if (service === 'searxng') {
    endpoint.searchParams.set('q', query);
    endpoint.searchParams.set('format', 'json');
  } else {
    options = {
      ...options, method: 'POST', headers: { ...headers(apiKey), 'Content-Type': 'application/json' },
      body: JSON.stringify(service === 'tavily'
        ? { query, max_results: RESULT_LIMIT, search_depth: 'basic', include_answer: false, include_raw_content: false }
        : { query, limit: RESULT_LIMIT, sources: ['web'] }),
    };
  }
  const raw = await providerRequest(endpoint, options, apiKey, () => deadline.aborted ? `${name} 搜索超时` : `无法连接 ${name}`, async response => {
    if (service === 'searxng' && response.status === 403) {
      await readProviderJson(response).catch(() => {});
      throw new Error('SearXNG 拒绝了请求。请确认实例允许 JSON 搜索（search.formats）及当前客户端的访问权限。');
    }
    if (!response.ok) {
      await readProviderJson(response).catch(() => {});
      throw new Error(`${name} 搜索失败（HTTP ${response.status}）`);
    }
    const data = await readProviderJson(response);
    const results = service === 'firecrawl' ? record(data.data).web : service === 'brave' ? record(data.web).results : data.results;
    if (data.success === false || (!Array.isArray(results) && !(service === 'brave' && data.type === 'search'))) throw new Error(`${name} 返回的搜索响应格式无效`);
    return results;
  });
  signal.throwIfAborted();
  const seen = new Set<string>();
  const results: Array<SearchSource & { snippet: string }> = [];
  for (const item of items(raw)) {
    const { title, url: address, content, description } = record(item);
    const url = webUrl(address);
    if (!url || seen.has(url.href)) continue;
    seen.add(url.href);
    results.push({ url: url.href, title: string(title).slice(0, 180) || url.hostname, snippet: string(content ?? description).slice(0, 700) });
    if (results.length === RESULT_LIMIT) break;
  }
  return { service: name, results };
}

function imageType(data: Buffer): GeneratedImage['type'] {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg';
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw new Error('APIMart 返回的文件不是受支持的 PNG、JPEG 或 WebP 图片');
}

async function downloadImage(taskId: string, task: Record<string, unknown>, signal: AbortSignal, apiKey: string): Promise<GeneratedImage> {
  const links = items(record(task.result).images).flatMap(item => {
    const { url } = record(item);
    return Array.isArray(url) ? url : [url];
  });
  const link = links.map(webUrl).find(url => url && APIMART_IMAGE_ORIGINS.has(url.origin));
  if (!link) {
    const hosts = [...new Set(links.map(webUrl).flatMap(url => url ? [url.hostname] : []))].slice(0, 3);
    throw new Error(hosts.length ? `APIMart 已生成图片，但下载域名未获支持（${hosts.join('、')}）` : 'APIMart 已完成任务，但未返回有效的图片下载地址');
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  const { data, type } = await providerRequest(link, { redirect: 'error', signal: deadline }, apiKey,
    () => deadline.aborted ? '下载 APIMart 原图超时' : '无法连接 APIMart 图片下载服务', async response => {
      if (!response.ok) {
        await readProviderJson(response).catch(() => {});
        throw new Error(`无法下载 APIMart 图片（HTTP ${response.status}）`);
      }
      const data = await readProviderBytes(response, MAX_PROJECT_ASSET_BYTES);
      return { data, type: imageType(data) };
    });
  const hash = createHash('sha256').update(`apimart-image:${taskId}`).digest('hex');
  // Stable custom UUIDv8, including RFC variant bits, for retries of the same provider task.
  const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-${((parseInt(hash[16], 16) & 3) | 8).toString(16)}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  return { id, type, name: `生图-${id.slice(0, 8)}.${type === 'image/jpeg' ? 'jpg' : type.split('/')[1]}`, base64: data.toString('base64') };
}

async function getImageTask(response: Response) {
  if (!response.ok) {
    await readProviderJson(response).catch(() => {});
    throw new Error(`APIMart 任务查询失败（HTTP ${response.status}）`);
  }
  const data = await readProviderJson(response);
  return record(data.data ?? data);
}

export async function recoverGeneratedImage({ image }: ToolConfig, taskId: string, signal: AbortSignal) {
  if (!APIMART_TASK_ID.test(taskId)) throw new Error('APIMart 任务号无效');
  const task = await providerRequest(`${image.baseUrl}/tasks/${encodeURIComponent(taskId)}`, {
    headers: headers(image.apiKey), redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  }, image.apiKey, () => '暂时无法查询该 APIMart 任务', async response => {
    const task = await getImageTask(response);
    if (task.status !== 'completed') throw new Error('该 APIMart 任务未生成可下载的图片，请在服务商后台查看状态');
    return task;
  });
  return downloadImage(taskId, task, signal, image.apiKey);
}

export async function pollImage(taskId: string, { baseUrl, apiKey }: ToolConfig['image'], signal: AbortSignal, onStatus: (detail: string) => void) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(IMAGE_POLL_TIMEOUT)]);
  const url = `${baseUrl}/tasks/${encodeURIComponent(taskId)}`;
  let retries = 0;
  try {
    for (;;) {
      await delay(retries ? 5000 : 3000, undefined, { signal: deadline });
      let task;
      try {
        task = await providerRequest(url, {
          headers: headers(apiKey), redirect: 'error', signal: AbortSignal.any([deadline, AbortSignal.timeout(20000)]),
        }, apiKey, () => '暂时无法查询 APIMart 任务状态', async response => {
          const task = await getImageTask(response);
          const status = string(task.status);
          if (status === 'failed' || status === 'cancelled' || status === 'canceled') throw new Error(status === 'failed' ? 'APIMart 生图失败' : 'APIMart 任务已取消');
          if (!['completed', 'pending', 'processing', 'submitted', 'queued'].includes(status)) throw new Error('APIMart 返回未知任务状态');
          return task;
        });
      } catch (error) {
        if (!deadline.aborted && retryableTaskQuery(error) && ++retries <= 3) continue;
        throw error;
      }
      retries = 0;
      const status = string(task.status);
      if (status === 'completed') {
        onStatus(`正在保存图片 · ${taskId}`);
        return await downloadImage(taskId, task, signal, apiKey);
      }
      const progress = typeof task.progress === 'number' && task.progress > 0 && task.progress <= 100 ? ` ${Math.trunc(task.progress)}%` : '';
      onStatus(`${status === 'processing' ? '正在生图' : '正在排队'}${progress} · ${taskId}`);
    }
  } catch (error) {
    signal.throwIfAborted();
    const reason = deadline.aborted ? '等待已超时，任务可能仍在运行' : error instanceof Error ? error.message : '图片任务未完成';
    throw new Error(`${reason} · ${taskId}`, { cause: error });
  }
}

export async function submitImageTask(settings: ToolConfig, args: unknown, signal: AbortSignal, idempotencyKey: string) {
  const { baseUrl, apiKey, model, version, resolution } = settings.image;
  const { prompt: value, size: ratio } = record(args);
  const prompt = string(value);
  const size = ratio === undefined ? 'auto' : ratio;
  if (!prompt || prompt.length > 4000 || !IMAGE_SIZES.some(ratio => ratio === size)) throw new Error('图片提示词或画幅无效');
  const legacy = model === 'gpt-image-2.5-ext';
  return providerRequest(`${baseUrl}/images/generations`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
    headers: { ...headers(apiKey), 'Content-Type': 'application/json', ...(legacy && { 'X-APIMart-Response-Version': '2026-07-27', 'Idempotency-Key': idempotencyKey }) },
    body: JSON.stringify({ prompt, model, size, version, resolution: legacy ? resolution : resolution.toLowerCase(), n: 1, ...(!legacy && { output_format: 'png' }) }),
  }, apiKey, () => 'APIMart 提交结果未知，请在服务商后台确认任务状态后再试', async response => {
    if (!response.ok) {
      await readProviderJson(response).catch(() => {});
      const reason = response.status >= 500 ? '，请先核对服务商后台的任务记录' : '';
      throw new Error(`APIMart 提交失败（HTTP ${response.status}）${reason}`);
    }
    const data = await readProviderJson(response);
    const taskId = string(record(data.data).id ?? record(items(data.data)[0]).task_id);
    if (!APIMART_TASK_ID.test(taskId)) throw new Error('APIMart 未返回有效任务号，请先核对服务商后台的任务记录');
    return taskId;
  });
}
