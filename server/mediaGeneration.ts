import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { generationRequest, mediaOperationSchema, type MediaGeneration, type MediaOperation, type GeneratedMedia } from '../src/director/mediaGeneration.ts';
import { hashContract } from '../src/director/productionContract.ts';
import { MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES } from '../src/director/projectAssets.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';
import { providerRequest, retryableTaskQuery, ToolUpstreamError } from './directorToolServices.ts';
import { diagnosticError, diagnosticSnapshot } from './diagnostics.ts';
import { readProviderBytes, readProviderJson } from './localHttp.ts';
import { referenceUploads, type ReadReference } from './mediaReferenceUploads.ts';
import type { ArtifactRef } from '../src/director/artifactProtocol.ts';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const nonnegative = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
type Connection = { baseUrl: string; apiKey: string };
type Identity = Pick<MediaOperation, 'projectId' | 'episodeId' | 'runId' | 'taskId' | 'actor'>;
export function parseMediaResults(input: MediaGeneration, task: Record<string, unknown>) {
  const result = record(task.result);
  const raw: Record<string, unknown>[] = input.kind === 'music'
    ? array(result.music).map(item => ({ ...record(item), url: record(item).audio_url, mediaType: 'audio' }))
    : array(input.kind === 'sound' ? result.audios : result.videos).flatMap((group, groupIndex) => {
      const row = record(group);
      const urls = Array.isArray(row.url) ? row.url : [row.url];
      return urls.map((url, index) => ({ ...record(array(row.items)[index]), url, groupIndex, mediaType: input.kind === 'video' ? 'video' : 'audio' }));
    });
  if (input.kind === 'sound' && input.request.include?.includes('video_url')) {
    const videoUrl = record(result.dubbed_video).url;
    if (typeof videoUrl !== 'string') throw new Error('供应商未返回请求的配音视频，保留任务号继续查询');
    raw.push({ url: videoUrl, mediaType: 'video', title: '配音视频' });
  }
  if (!raw.length || raw.some(item => typeof item.url !== 'string')) throw new Error('供应商完成任务但未返回可下载的媒体文件');
  return raw.map((item, position) => ({
    url: String(item.url), index: position + 1, mediaType: item.mediaType as 'audio' | 'video',
    name: typeof item.title === 'string' ? item.title : typeof item.description === 'string' ? item.description : undefined,
    trackType: typeof item.type === 'string' ? item.type : undefined,
    lyrics: typeof item.lyrics === 'string' ? item.lyrics : undefined,
    coverUrl: typeof item.image_url === 'string' ? item.image_url : typeof item.image_large_url === 'string' ? item.image_large_url : undefined,
    durationSeconds: nonnegative(item.duration), billableDurationMs: nonnegative(result.duration_ms),
    cost: nonnegative(task.cost), credits: nonnegative(task.credits_cost),
  }));
}
export function mediaTasks(directory = join(directorConfigDirectory(), 'media-operations'), pollMs = 5000) {
  const uploads = referenceUploads(join(directory, 'uploads'));
  async function save(key: string, value: MediaOperation, exclusive = false) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const target = join(directory, key + '.json');
    const path = exclusive ? target : target + '.' + randomUUID() + '.tmp';
    const handle = await open(path, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(mediaOperationSchema.parse(value))); await handle.sync(); } finally { await handle.close(); }
    if (!exclusive) await rename(path, target);
    const folder = await open(directory, 'r');
    try { await folder.sync(); } finally { await folder.close(); }
  }
  async function list(identity: Pick<Identity, 'projectId' | 'episodeId' | 'runId'>) {
    const files = await readdir(directory).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
    const rows = await Promise.all(files.filter(file => /^[a-f0-9]{64}\.json$/.test(file)).map(async file => mediaOperationSchema.parse(JSON.parse(await readFile(join(directory, file), 'utf8')))));
    return rows.filter(row => row.projectId === identity.projectId && row.episodeId === identity.episodeId && row.runId === identity.runId);
  }
  async function json(connection: Connection, path: string, signal: AbortSignal, body?: object) {
    return providerRequest(connection.baseUrl + path, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]), redirect: 'error',
      headers: { Authorization: 'Bearer ' + connection.apiKey, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    }, connection.apiKey, () => body ? '媒体提交结果未知，请先核对服务商记录，避免重复计费' : '媒体任务进度查询中断', async response => {
      const data = await readProviderJson(response);
      if (!response.ok || typeof data.code === 'number' && data.code !== 200) throw new Error(`媒体请求失败（HTTP ${response.status}）：${String(record(data.error).message ?? '供应商拒绝请求')}`);
      return data;
    });
  }
  async function generate(connection: Connection, input: MediaGeneration, identity: Identity, signal: AbortSignal,
    progress: (message: string) => void, onRecord: (row: MediaOperation) => Promise<void>, recovering = false,
    references?: { refs: ArtifactRef[]; read: ReadReference }): Promise<GeneratedMedia[]> {
    let prepared = generationRequest(input);
    if (!connection.apiKey) throw new Error('请先配置 APIMart API Key');
    if (identity.actor === 'art_director' ? input.kind !== 'video' : identity.actor === 'sound_designer' ? input.kind === 'video' : false) throw new Error('该角色不能生成此类媒体');
    const { taskId: _taskId, ...requestScope } = identity;
    const referenceIds = new Set(JSON.stringify(input).match(/asset:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/g) ?? []);
    const lockedReferences = (references?.refs ?? []).filter(ref => referenceIds.has(ref.id)).sort((a, b) => a.id.localeCompare(b.id));
    const key = (await hashContract({ ...requestScope, input, baseUrl: connection.baseUrl,
      ...(referenceIds.size && { lockedReferences }) })).slice(7);
    let operation: MediaOperation = { ...identity, id: randomUUID(), input, baseUrl: connection.baseUrl, providerTaskId: null, state: 'submitting', updatedAt: Date.now(), reason: '' };
    let created = false;
    if (recovering) {
      operation = mediaOperationSchema.parse(JSON.parse(await readFile(join(directory, key + '.json'), 'utf8')));
    } else {
      try { await save(key, operation, true); created = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; operation = mediaOperationSchema.parse(JSON.parse(await readFile(join(directory, key + '.json'), 'utf8'))); }
    }
    if (created) {
      try {
        await onRecord(operation);
        signal.throwIfAborted();
        if (references) {
          progress('正在准备项目参考素材');
          const resolved = await uploads.resolve(connection, input, references.refs, references.read, signal);
          prepared = generationRequest(resolved.input);
          operation = { ...operation, uploads: resolved.uploads, updatedAt: Date.now() };
          await save(key, operation); await onRecord(operation);
          progress(prepared.quote.status === 'estimated' ? `参考素材已准备 · 预计 ${prepared.quote.credits} Credits` : '参考素材已准备 · 费用未知');
        } else if (JSON.stringify(input).includes('asset:')) throw new Error('缺少项目素材读取通道');
        const submitted = await json(connection, prepared.endpoint, signal, prepared.body);
        const id = record(array(submitted.data)[0]).task_id;
        if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(id)) throw new Error('供应商没有返回有效任务号，提交结果待核对');
        operation = { ...operation, providerTaskId: id, state: 'submitted', updatedAt: Date.now() };
        await save(key, operation);
      } catch (error) {
        operation = { ...operation, state: 'unknown', reason: error instanceof Error ? error.message.slice(0, 500) : '提交结果未知', updatedAt: Date.now() };
        await save(key, operation);
        await onRecord(operation).catch(() => {});
        throw error;
      }
    }
    await onRecord(operation);
    if (!operation.providerTaskId) throw new Error('原媒体提交结果未知，已保留记录，请核对供应商任务后处理');
    const taskId = operation.providerTaskId;
    const query = input.kind === 'music' ? '/music/tasks/' : '/tasks/';
    const path = query + encodeURIComponent(taskId) + '?language=zh';
    const queryUrl = connection.baseUrl + path;
    function taskError(message: string, task: Record<string, unknown>) {
      const failure = new Error(message);
      return new ToolUpstreamError(message, { endpoint: queryUrl, httpStatus: 200,
        request: diagnosticSnapshot({ method: 'GET', url: queryUrl }), response: diagnosticSnapshot(task, [connection.apiKey]),
        error: diagnosticError(failure) }, failure);
    }
    // Preserve the original time budget across retries, including result download.
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(20 * 60_000)]);
    let task: Record<string, unknown>;
    let retries = 0;
    for (;;) {
      try {
        await delay(pollMs, undefined, { signal: deadline });
        task = record((await json(connection, path, deadline)).data);
        retries = 0;
      } catch (error) {
        signal.throwIfAborted();
        if (!deadline.aborted && retryableTaskQuery(error) && ++retries <= 3) {
          progress(`正在重查进度（${retries}/3） · ${taskId}`);
          continue;
        }
        const reason = deadline.aborted ? '等待媒体生成超时' : error instanceof Error ? error.message : '暂时无法查询生成进度';
        throw new Error(`${reason.slice(0, 280)}，请按原任务号查询，避免重复提交 · ${taskId}`, { cause: error });
      }
      if (task.status === 'completed') break;
      if (task.status === 'failed' || task.status === 'cancelled' || task.status === 'canceled') {
        operation = { ...operation, state: 'failed', reason: String(record(task.error).message ?? '媒体生成失败').slice(0, 500), updatedAt: Date.now() };
        await save(key, operation); await onRecord(operation);
        throw taskError(operation.reason + ' · ' + taskId, task);
      }
      if (!['pending', 'processing', 'submitted', 'queued'].includes(String(task.status))) {
        operation = { ...operation, state: 'unknown', reason: '供应商任务状态未知，保留任务号继续查询', updatedAt: Date.now() };
        await save(key, operation); await onRecord(operation);
        throw taskError(operation.reason + ' · ' + taskId, task);
      }
      progress(`${task.status === 'processing' ? '正在生成媒体' : '媒体任务排队中'} · ${taskId}`);
    }
    let outputs: ReturnType<typeof parseMediaResults>;
    try { outputs = parseMediaResults(input, task); }
    catch (error) { throw taskError(error instanceof Error ? error.message : '媒体结果无效', task); }
    progress(`正在下载生成结果 · ${taskId}`);
    const files: GeneratedMedia[] = [];
    for (const [index, item] of outputs.entries()) {
      const url = new URL(item.url);
      const allowed = ['upload.apimart.ai', 'getapib.org', 'cdn1.suno.ai', 'cdn2.suno.ai'];
      if (url.protocol !== 'https:' || url.username || url.password || !allowed.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) throw new Error('媒体下载域名尚未支持，原任务已保留 · ' + url.hostname);
      const bytes = await providerRequest(url, { redirect: 'error', signal: deadline }, '', () => '媒体下载失败，原任务可继续查询', async response => {
        if (!response.ok) throw new Error('媒体下载失败（HTTP ' + response.status + '）');
        return readProviderBytes(response, item.mediaType === 'video' ? MAX_RENDER_ASSET_BYTES : MAX_PROJECT_ASSET_BYTES);
      });
      const mp4 = bytes.toString('ascii', 4, 8) === 'ftyp';
      const wav = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE';
      const ogg = bytes.toString('ascii', 0, 4) === 'OggS';
      const mp3 = bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224;
      const type = item.mediaType === 'video' ? mp4 ? 'video/mp4' : undefined : wav ? 'audio/wav' : ogg ? 'audio/ogg' : mp4 ? 'audio/mp4' : mp3 ? 'audio/mpeg' : undefined;
      if (!type) throw new Error('供应商媒体文件格式无效或不受支持');
      const hash = createHash('sha256').update(`apimart:${taskId}:${index}`).digest('hex');
      const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
      const ext = type === 'audio/mpeg' ? 'mp3' : type === 'audio/mp4' ? 'm4a' : type.split('/')[1];
      let cover: { base64: string; type: string } | undefined;
      if (item.coverUrl && input.kind === 'music') {
        // 封面只是展示用的附属信息，下载失败不影响音乐本身入库。
        try {
          const coverUrl = new URL(item.coverUrl);
          if (coverUrl.protocol === 'https:' && !coverUrl.username && !coverUrl.password && allowed.some(host => coverUrl.hostname === host || coverUrl.hostname.endsWith('.' + host))) {
            const image = await providerRequest(coverUrl, { redirect: 'error', signal: deadline }, '', () => '封面下载失败', async response => {
              if (!response.ok) throw new Error('封面下载失败（HTTP ' + response.status + '）');
              return readProviderBytes(response, 5 * 1024 * 1024);
            });
            const imageType = image[0] === 0xff && image[1] === 0xd8 ? 'image/jpeg' : image.toString('ascii', 1, 4) === 'PNG' ? 'image/png'
              : image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : undefined;
            if (imageType) cover = { base64: image.toString('base64'), type: imageType };
          }
        } catch { /* 无封面时界面使用默认封面 */ }
      }
      files.push({ id, name: (item.name ?? `${input.request.model}-${index + 1}`).slice(0, 180) + '.' + ext,
        type, base64: bytes.toString('base64'), providerTaskId: taskId, model: input.request.model,
        resultIndex: item.index, durationSeconds: item.durationSeconds, lyrics: item.lyrics, cost: item.cost, credits: item.credits,
        taskType: input.kind === 'sound' ? input.request.task_type : undefined, trackType: item.trackType, billableDurationMs: item.billableDurationMs,
        coverBase64: cover?.base64, coverType: cover?.type });
    }
    operation = { ...operation, state: 'completed', updatedAt: Date.now() };
    await save(key, operation); await onRecord(operation);
    return files;
  }
  return { generate, list };
}
