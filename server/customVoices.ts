import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { customVoiceSchema, customVoiceManagementSchema, type CustomVoiceRequest } from '../src/director/customVoices.ts';
import { mediaReferenceChunkSchema } from '../src/director/mediaReferences.ts';
import type { ArtifactRef } from '../src/director/artifactProtocol.ts';
import { referenceUploads, type ReadReference } from './mediaReferenceUploads.ts';
import { providerRequest } from './directorToolServices.ts';
import { readProviderJson } from './localHttp.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';

export async function manageVoiceAccount(connection: { baseUrl: string; apiKey: string }, raw: unknown, signal: AbortSignal) {
  const input = customVoiceManagementSchema.parse(raw);
  if (!connection.apiKey) throw new Error('请先配置 APIMart API Key');
  const path = input.action === 'list' ? '/audios/voices?' + new URLSearchParams({ page: String(input.page ?? 1), page_size: String(input.page_size ?? 20) })
    : '/audios/voices/' + encodeURIComponent(input.id);
  return providerRequest(connection.baseUrl + path, { method: input.action === 'delete' ? 'DELETE' : 'GET', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), headers: { Authorization: 'Bearer ' + connection.apiKey },
  }, connection.apiKey, () => '声音管理请求未完成，请刷新核对结果', async response => {
    if (response.status === 204 && input.action === 'delete') return { deleted: true };
    const data = await readProviderJson(response);
    if (!response.ok || data.error) throw new Error(`声音管理失败（HTTP ${response.status}）：${String((data.error as { message?: string })?.message ?? '服务响应异常')}`);
    return data;
  });
}

export function customVoices(directory = join(directorConfigDirectory(), 'custom-voices')) {
  const uploads = referenceUploads(join(directory, 'uploads'));
  async function save(path: string, value: unknown, exclusive = false) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = exclusive ? path : path + '.' + randomUUID() + '.tmp';
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(JSON.stringify(value)); await file.sync(); } finally { await file.close(); }
    if (!exclusive) await rename(temporary, path);
    const folder = await open(directory, 'r'); try { await folder.sync(); } finally { await folder.close(); }
  }
  return async (connection: { baseUrl: string; apiKey: string }, raw: CustomVoiceRequest, scope: { projectId: string; runId: string },
    refs: ArtifactRef[], read: ReadReference, signal: AbortSignal) => {
    const input = customVoiceSchema.parse(raw);
    async function request(path: string, body?: object) {
      if (!connection.apiKey) throw new Error('请先配置 APIMart API Key');
      return providerRequest(connection.baseUrl + path, { method: body ? 'POST' : 'GET', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
        headers: { Authorization: 'Bearer ' + connection.apiKey, 'Content-Type': 'application/json' },
        ...(body && { body: JSON.stringify(body) }),
      }, connection.apiKey, () => '自定义声音请求未完成，请通过列表核对状态', async response => {
        const data = await readProviderJson(response);
        if (!response.ok || data.error) throw new Error('自定义声音请求失败（HTTP ' + response.status + '）：' + String((data.error as { message?: string })?.message ?? '服务响应异常'));
        return data;
      });
    }
    if (input.action === 'list') return request('/audios/voices?' + new URLSearchParams({ page: String(input.page ?? 1), page_size: String(input.page_size ?? 20) }));
    if (input.action === 'get') return request('/audios/voices/' + encodeURIComponent(input.id));
    const ref = refs.find(item => item.id === input.asset && item.projectId === scope.projectId && item.kind === 'asset');
    if (!ref) throw new Error('声音样本不在当前项目任务目录');
    const first = mediaReferenceChunkSchema.parse(await read(ref, 0));
    if (!['audio/wav', 'audio/x-wav', 'audio/mpeg'].includes(first.type) || first.byteLength > 15 * 1024 * 1024 || first.durationSeconds === undefined || first.durationSeconds < 2 || first.durationSeconds > 30) throw new Error('声音注册需要已测得 2–30 秒且不超过 15 MiB 的 WAV/MP3 样本');
    const key = createHash('sha256').update(JSON.stringify({ ...scope, ref, description: input.description, baseUrl: connection.baseUrl,
      credential: createHash('sha256').update(connection.apiKey).digest('hex') })).digest('hex');
    const path = join(directory, key + '.json');
    const previous = await readFile(path, 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
    if (previous?.state === 'saved') return previous.result;
    if (previous) throw new Error('原声音注册结果待核对，请查询声音列表，禁止自动重复注册');
    await save(path, { state: 'started', createdAt: Date.now(), asset: input.asset }, true);
    try {
      const resolved = await uploads.resolve(connection, { kind: 'sound', request: { model: 'seed-audio-1.5', task_type: 'generate', prompt: 'voice registration reference', audio_urls: [input.asset] } }, [ref], read, signal);
      if (resolved.input.kind !== 'sound') throw new Error('声音样本解析异常');
      const result = await request('/audios/voices', { url: resolved.input.request.audio_urls![0], description: input.description });
      await save(path, { state: 'saved', createdAt: Date.now(), asset: input.asset, result });
      return result;
    } catch (error) {
      await save(path, { state: 'unknown', asset: input.asset, reason: error instanceof Error ? error.message.slice(0, 500) : '声音注册结果未知' });
      throw error;
    }
  };
}
