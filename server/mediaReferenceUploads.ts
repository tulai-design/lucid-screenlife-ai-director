import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { ArtifactRef } from '../src/director/artifactProtocol.ts';
import { MEDIA_REFERENCE_CHUNK_BYTES, MEDIA_UPLOAD_FORMATS, MEDIA_UPLOAD_LIMITS, mediaReferenceChunkSchema } from '../src/director/mediaReferences.ts';
import { mediaGenerationSchema, type MediaGeneration } from '../src/director/mediaGeneration.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';
import { providerRequest } from './directorToolServices.ts';
import { readProviderJson } from './localHttp.ts';

export type ReadReference = (ref: ArtifactRef, offset: number) => Promise<unknown>;
type Connection = { baseUrl: string; apiKey: string };
interface UploadRecord { state: 'submitting' | 'ready' | 'unknown'; url?: string; expiresAt?: number; cost?: number; reason?: string }
export interface UploadedReference { url: string; durationSeconds?: number; name: string; bytes: number; cost?: number; expiresAt: number; reused: boolean }
const flights = new Map<string, Promise<UploadedReference>>();
export function referenceUploads(directory = join(directorConfigDirectory(), 'media-reference-uploads')) {
  async function save(path: string, record: UploadRecord, exclusive = false) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = exclusive ? path : path + '.' + randomUUID() + '.tmp';
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(JSON.stringify(record)); await file.sync(); } finally { await file.close(); }
    if (!exclusive) await rename(temporary, path);
    const folder = await open(directory, 'r'); try { await folder.sync(); } finally { await folder.close(); }
  }
  async function upload(connection: Connection, ref: ArtifactRef, kind: 'image' | 'audio' | 'video', read: ReadReference, signal: AbortSignal): Promise<UploadedReference> {
    const first = mediaReferenceChunkSchema.parse(await read(ref, 0));
    if (MEDIA_UPLOAD_FORMATS[first.type] !== kind) throw new Error('参考素材格式不适用于该输入字段');
    if (first.byteLength > MEDIA_UPLOAD_LIMITS[kind]) throw new Error(`参考${kind}文件超过上传上限 ${MEDIA_UPLOAD_LIMITS[kind] / 1024 / 1024} MiB`);
    const chunks = [Buffer.from(first.base64, 'base64')];
    if (chunks[0].length !== Math.min(first.byteLength, MEDIA_REFERENCE_CHUNK_BYTES)) throw new Error('参考素材首块不完整');
    for (let offset = chunks[0].length; offset < first.byteLength;) {
      signal.throwIfAborted();
      const next = mediaReferenceChunkSchema.parse(await read(ref, offset));
      const bytes = Buffer.from(next.base64, 'base64');
      if (next.offset !== offset || next.fileHash !== first.fileHash || next.type !== first.type || next.byteLength !== first.byteLength || bytes.length !== Math.min(first.byteLength - offset, MEDIA_REFERENCE_CHUNK_BYTES)) throw new Error('参考素材分块不一致');
      chunks.push(bytes); offset += bytes.length;
    }
    const bytes = Buffer.concat(chunks);
    const fileHash = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
    if (first.fileHash !== fileHash) throw new Error('参考素材文件与锁定工件 hash 不一致');
    const key = createHash('sha256').update(JSON.stringify({ project: ref.projectId, id: ref.id, revision: ref.revision, hash: fileHash, baseUrl: connection.baseUrl,
      credential: createHash('sha256').update(connection.apiKey).digest('hex') })).digest('hex');
    const path = join(directory, key + '.json');
    const previous = await readFile(path, 'utf8').then(text => JSON.parse(text) as UploadRecord).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
    const metadataResult = { name: first.name, bytes: bytes.length, ...(first.durationSeconds !== undefined && { durationSeconds: first.durationSeconds }) };
    if (previous?.state === 'ready' && previous.url && previous.expiresAt! > Date.now() + 120_000) return { ...metadataResult, url: previous.url, cost: previous.cost, expiresAt: previous.expiresAt!, reused: true };
    if (previous && previous.state !== 'ready') throw new Error('原参考素材上传结果待核对，请勿自动重复上传');
    await save(path, { state: 'submitting' }, !previous);
    try {
      signal.throwIfAborted();
      const form = new FormData();
      form.set('file', new Blob([bytes], { type: first.type === 'audio/x-wav' ? 'audio/wav' : first.type }), first.name);
      const result = await providerRequest(connection.baseUrl + '/uploads/' + kind + 's?retention_days=3', {
        method: 'POST', headers: { Authorization: 'Bearer ' + connection.apiKey }, body: form,
        redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
      }, connection.apiKey, () => '参考素材上传结果未知，请核对供应商文件记录', async response => {
        const body = await readProviderJson(response);
        if (!response.ok) throw new Error(`参考素材上传失败（HTTP ${response.status}）：${String((body.error as { message?: unknown })?.message ?? '供应商拒绝上传')}`);
        return body;
      });
      const url = new URL(String(result.url));
      const expiresAt = Number(result.expires_at) * 1000;
      if (url.protocol !== 'https:' || url.username || url.password || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || result.bytes !== bytes.length || result.file_type !== kind) throw new Error('上传回执缺少有效 URL、过期时间或匹配文件元数据');
      const cost = (result.overage as { cost_usd?: unknown })?.cost_usd;
      const charged = typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : undefined;
      await save(path, { state: 'ready', url: url.href, expiresAt, ...(charged !== undefined && { cost: charged }) });
      return { ...metadataResult, url: url.href, expiresAt, reused: false, ...(charged !== undefined && { cost: charged }) };
    } catch (error) {
      await save(path, { state: 'unknown', reason: error instanceof Error ? error.message.slice(0, 500) : '上传结果未知' });
      throw error;
    }
  }
  async function resolve(connection: Connection, input: MediaGeneration, refs: ArtifactRef[], read: ReadReference, signal: AbortSignal) {
    if (input.kind === 'music') return { input, uploads: [] as UploadedReference[] };
    const resolved = structuredClone(input);
    const uploads: UploadedReference[] = [];
    const measured: { video?: (number | undefined)[]; audio?: (number | undefined)[] } = {};
    const firstChunks = new Map<string, unknown>();
    const readCached: ReadReference = async (ref, offset) => {
      if (offset !== 0) return read(ref, offset);
      if (!firstChunks.has(ref.id)) firstChunks.set(ref.id, await read(ref, 0));
      return firstChunks.get(ref.id);
    };
    // Validate measured local reference durations before any potentially billed upload.
    if (resolved.kind === 'video') {
      for (const [urlsField, durationField] of [['video_urls', 'referenceVideoSeconds'], ['audio_urls', 'referenceAudioSeconds']] as const) {
        const durations = [];
        for (const [index, value] of (resolved.request[urlsField] ?? []).entries()) {
          if (!value.startsWith('asset:')) { durations.push(resolved[durationField]?.[index]); continue; }
          const ref = refs.find(ref => ref.id === value && ref.kind === 'asset');
          if (!ref) throw new Error('参考素材不在本次任务工件目录：' + value);
          durations.push(mediaReferenceChunkSchema.parse(await readCached(ref, 0)).durationSeconds);
        }
        if (durations.length && durations.every((value): value is number => value !== undefined)) resolved[durationField] = durations;
        else delete resolved[durationField];
      }
      mediaGenerationSchema.parse(resolved);
    }
    async function replace(value: string, kind: 'image' | 'audio' | 'video'): Promise<{ url: string; durationSeconds?: number }> {
      if (!value.startsWith('asset:')) return { url: value };
      const ref = refs.find(ref => ref.id === value && ref.kind === 'asset');
      if (!ref) throw new Error('参考素材不在本次任务工件目录：' + value);
      const flightKey = directory + ':' + kind + ':' + connection.baseUrl + ':' + createHash('sha256').update(connection.apiKey).digest('hex') + ':' + JSON.stringify(ref);
      let flight = flights.get(flightKey);
      if (!flight) { flight = upload(connection, ref, kind, readCached, signal); flights.set(flightKey, flight); }
      let result: UploadedReference;
      try { result = await flight; } finally { if (flights.get(flightKey) === flight) flights.delete(flightKey); }
      uploads.push(result);
      return result;
    }
    for (const [field, kind] of [['image_urls', 'image'], ['audio_urls', 'audio'], ['video_urls', 'video']] as const) {
      const values = resolved.request[field];
      if (!values) continue;
      const results = [];
      for (const value of values) results.push(await replace(value, kind));
      resolved.request[field] = results.map(item => item.url);
      if (kind !== 'image') measured[kind] = results.map(item => item.durationSeconds);
    }
    if (resolved.kind === 'video') {
      for (const image of resolved.request.image_with_roles ?? []) image.url = (await replace(image.url, 'image')).url;
      for (const [kind, field] of [['video', 'referenceVideoSeconds'], ['audio', 'referenceAudioSeconds']] as const) {
        const original = resolved[field];
        const durations = measured[kind]?.map((seconds, index) => seconds ?? original?.[index]);
        if (durations?.every((value): value is number => value !== undefined)) resolved[field] = durations;
      }
    } else if (resolved.request.task_type === 'dubbing' && measured.video?.[0] !== undefined) resolved.plannedSeconds = measured.video[0];
    return { input: mediaGenerationSchema.parse(resolved), uploads };
  }
  return { resolve };
}
