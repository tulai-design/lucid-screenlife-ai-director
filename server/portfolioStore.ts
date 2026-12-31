import { supportsPublication, productionManifest, type StageBinding } from '../src/stages/registry.ts';
import { stageBindingSchema } from '../src/director/productionContract.ts';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isStageFraming, sameStageFraming } from '../src/director/stageApi.ts';
import { ASSET_ID, MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES } from '../src/director/projectAssets.ts';
import { prepareReplayScript } from '../src/portfolio/replayScript.ts';
import { EXAMPLES_HEADER, REVISION_HEADER, PORTFOLIO_API, PUBLICATION_ID, PUBLISH_LIMITS, REPLAY_ID, REPLAY_MEDIA_TYPES, REPLAY_PATH, type PublicationImage, type PublishedEpisode, type PublishedReplay, type PublishedWork, type PublishEpisodeInput } from '../src/portfolio/publication.ts';
import { isPublicationTitleFont } from '../src/portfolio/publicationArtwork.ts';
import { BodyError, json, parseJson, readBody, readJson } from './localHttp.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';

const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
const MAX_MANIFEST_BYTES = MAX_SCRIPT_BYTES + Math.ceil(PUBLISH_LIMITS.coverBytes / 3) * 8 + 24_000;
const COVER_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const MEDIA_TYPES = { ...REPLAY_MEDIA_TYPES, json: 'application/json; charset=utf-8' } as const;
type MediaExtension = keyof typeof MEDIA_TYPES;
const assetTypes = new Map(Object.entries(REPLAY_MEDIA_TYPES).map(([extension, type]) => [type as string, extension]));

type StoredEpisode = PublishedEpisode & { stageBinding: StageBinding; replayAssets?: string[] };
type StoredWork = Omit<PublishedWork, 'episodes'> & { episodes: StoredEpisode[] };

function publicWork(work: StoredWork): PublishedWork {
  return { ...work, episodes: work.episodes.map(({ replayAssets: _assets, ...episode }) => episode) };
}

function missing(error: unknown) { return (error as NodeJS.ErrnoException)?.code === 'ENOENT'; }

function text(value: unknown, limit: number, required = false) {
  if (typeof value !== 'string' || value.length > limit || required && !value.trim()) throw new BodyError('发布标题、简介或类型无效');
  return value.trim();
}

function readSubmission(body: unknown): PublishEpisodeInput {
  const input = body as Partial<PublishEpisodeInput> | null;
  if (!input || typeof input.projectId !== 'string' || !PUBLICATION_ID.test(input.projectId) ||
      typeof input.episodeId !== 'string' || !PUBLICATION_ID.test(input.episodeId) ||
      typeof input.script !== 'string' || Buffer.byteLength(input.script) > MAX_SCRIPT_BYTES ||
      (input.baseUrl !== null && typeof input.baseUrl !== 'string') || !isStageFraming(input.framing) ||
      typeof input.episodeNumber !== 'number' || !Number.isSafeInteger(input.episodeNumber) || input.episodeNumber < 1 || input.episodeNumber > 10_000) {
    throw new BodyError('请选择有效的项目、剧集、画幅和 2 MiB 以内的剧本');
  }
  if (input.titleFont !== undefined && !isPublicationTitleFont(input.titleFont)) throw new BodyError('请选择支持的标题字体');
  const binding = stageBindingSchema.safeParse(input.stageBinding);
  if (!binding.success) throw new BodyError('发布舞台缺失、不支持或版本不一致', 409);
  return { stageBinding: binding.data, projectId: input.projectId, episodeId: input.episodeId, script: input.script, baseUrl: input.baseUrl, framing: { preset: input.framing.preset, stageScale: input.framing.stageScale }, episodeNumber: input.episodeNumber,
    projectTitle: text(input.projectTitle, PUBLISH_LIMITS.title, true), projectDescription: text(input.projectDescription, PUBLISH_LIMITS.description),
    episodeTitle: text(input.episodeTitle, PUBLISH_LIMITS.title, true), episodeDescription: text(input.episodeDescription, PUBLISH_LIMITS.description),
    genre: input.genre === undefined ? undefined : text(input.genre, PUBLISH_LIMITS.genre), cover: input.cover, titleImage: input.titleImage, titleFont: input.titleFont };
}

async function readPackage(request: IncomingMessage) {
  const contentType = request.headers['content-type'] ?? '';
  const files = new Map<string, Blob>();
  if (!contentType.startsWith('multipart/form-data;')) {
    return { input: readSubmission(await readJson(request, MAX_MANIFEST_BYTES)), files };
  }
  const bytes = await readBody(request, MAX_MANIFEST_BYTES + MAX_RENDER_ASSET_BYTES + 128 * 1024);
  let form: FormData;
  try { form = await new Response(new Uint8Array(bytes), { headers: { 'Content-Type': contentType } }).formData(); }
  catch { throw new BodyError('无法读取发布素材'); }
  const manifest = form.get('request');
  if (typeof manifest !== 'string' || form.getAll('request').length !== 1) throw new BodyError('发布请求缺少有效剧本');
  const input = readSubmission(parseJson(manifest));
  let total = 0;
  for (const [key, file] of form.entries()) {
    if (key === 'request') continue;
    const id = key.slice(6);
    if (!key.startsWith('asset:') || !ASSET_ID.test(id) || typeof file === 'string' || files.has(id) ||
        !assetTypes.has(file.type) || !file.size || file.size > (file.type.startsWith('video/') ? MAX_RENDER_ASSET_BYTES : MAX_PROJECT_ASSET_BYTES)) throw new BodyError('发布素材的类型或大小无效');
    total += file.size;
    if (total > MAX_RENDER_ASSET_BYTES) throw new BodyError('单集引用的素材不能超过 96 MiB', 413);
    files.set(id, file);
  }
  return { input, files };
}

function artworkFile(cover?: PublicationImage | null) {
  if (cover == null) return;
  if (!cover || !Object.prototype.hasOwnProperty.call(COVER_TYPES, cover.type) || typeof cover.base64 !== 'string' ||
      cover.base64.length > Math.ceil(PUBLISH_LIMITS.coverBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cover.base64)) throw new BodyError('请选择 4 MiB 以内的 JPEG、PNG 或 WebP 发布图片');
  const bytes = Buffer.from(cover.base64, 'base64');
  const ext = COVER_TYPES[cover.type];
  const valid = ext === 'jpg' ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : ext === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  if (!valid || bytes.length > PUBLISH_LIMITS.coverBytes) throw new BodyError('发布图片内容与类型不符或过大');
  return { bytes, ext };
}

export function mediaRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || !match[1] && !match[2] || size < 1) return;
  const tail = Number(match[2]);
  const start = match[1] ? Number(match[1]) : Math.max(0, size - tail);
  const end = match[1] && match[2] ? Math.min(tail, size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return;
  return { start, end };
}

export function createPortfolioStore(directory = resolve(process.env.DIRECTOR_PUBLISH_DIR?.trim() || join(directorConfigDirectory(), 'published'))) {
  const media = join(directory, 'media');
  const manifests = join(directory, 'works');
  const hiddenExamples = join(directory, 'hide-examples');
  let writes: Promise<unknown> = Promise.resolve();

  function manifest(id: string) { return join(manifests, `${id.replaceAll(':', '_')}.json`); }

  function mediaName(url?: string) {
    if (!url?.startsWith(`${PORTFOLIO_API}/media/`)) return;
    const value = url.slice(`${PORTFOLIO_API}/media/`.length);
    const [id, ext, suffix] = value.split('.');
    return suffix === undefined && REPLAY_ID.test(id) && Object.prototype.hasOwnProperty.call(MEDIA_TYPES, ext) ? value : undefined;
  }

  async function get(id: string) {
    if (!PUBLICATION_ID.test(id)) return;
    try { return JSON.parse(await readFile(manifest(id), 'utf8')) as StoredWork; }
    catch (error) { if (!missing(error)) throw error; }
  }

  async function list() {
    const names = await readdir(manifests).catch(error => { if (!missing(error)) throw error; return []; });
    const works = await Promise.all(names.filter(name => name.endsWith('.json')).map(async name => {
      try { return JSON.parse(await readFile(join(manifests, name), 'utf8')) as StoredWork; }
      catch (error) { if (!missing(error)) throw error; }
    }));
    return works.filter((work): work is StoredWork => Boolean(work)).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function write<T>(run: () => Promise<T>) {
    const operation = writes.then(run);
    writes = operation.catch(() => {});
    return operation;
  }

  const mediaUrl = (name: string) => `${PORTFOLIO_API}/media/${name}`;
  function episodeMedia(episode?: StoredEpisode) {
    if (!episode) return [];
    return [episode.coverUrl, episode.titleImageUrl, episode.videoUrl, episode.replayId && mediaUrl(`${episode.replayId}.json`), ...(episode.replayAssets ?? [])];
  }

  function publish(input: PublishEpisodeInput, files: Map<string, Blob>) {
    return write(async () => {
      if (!supportsPublication(input.stageBinding.stageId)) throw new BodyError('当前舞台尚未开放发布');
      const custom = artworkFile(input.cover);
      const titleImage = artworkFile(input.titleImage);
      const previous = await get(input.projectId);
      const stage = productionManifest(input.stageBinding.stageId);
      const { defaultPublicationCover } = stage;
      if ('fixedFraming' in stage && !sameStageFraming(input.framing, stage.fixedFraming)) {
        throw new BodyError(`本集必须使用 ${stage.name} 的固定画幅 ${stage.fixedFraming.preset}`);
      }
      if (previous?.episodes.some(item => item.stageBinding?.stageId !== input.stageBinding.stageId)) throw new BodyError('已发布项目与本集舞台不一致', 409);
      if (previous?.episodes.some(episode => episode.id !== input.episodeId && episode.number === input.episodeNumber)) {
        throw new BodyError('已有同集号的作品，请先修正剧集编号', 409);
      }
      const oldEpisode = previous?.episodes.find(episode => episode.id === input.episodeId);
      const replayId = randomUUID();
      const assets = new Map<string, { name: string; file: Blob }>();
      let script;
      try {
        script = prepareReplayScript(input.stageBinding.stageId, input.script, input.baseUrl, (id, kind) => {
          const file = files.get(id);
          if (!file) throw new Error(`找不到剧本引用的本地素材 ${id}`);
          if (!file.type.startsWith(`${kind}/`)) throw new Error(`素材 ${id} 与剧本声明的类型 ${kind} 不符`);
          const asset = assets.get(id) ?? { name: `${randomUUID()}.${assetTypes.get(file.type)}`, file };
          assets.set(id, asset);
          return mediaUrl(asset.name);
        });
      } catch (error) { throw new BodyError(error instanceof Error ? error.message : '无法发布剧本'); }

      await Promise.all([mkdir(media, { recursive: true, mode: 0o700 }), mkdir(manifests, { recursive: true, mode: 0o700 })]);
      const written: string[] = [];
      async function saveMedia(name: string, data: Buffer | string) {
        const handle = await open(join(media, name), 'wx', 0o600);
        written.push(name);
        try { await handle.writeFile(data); await handle.sync(); }
        finally { await handle.close(); }
      }

      const coverName = custom && `${replayId}.${custom.ext}`;
      const titleName = titleImage && `${randomUUID()}.${titleImage.ext}`;
      const coverUrl = coverName ? mediaUrl(coverName) : input.cover === null
        ? defaultPublicationCover : oldEpisode?.coverUrl ?? previous?.coverUrl ?? defaultPublicationCover;
      const titleImageUrl = titleName ? mediaUrl(titleName) : input.titleImage === null ? undefined : oldEpisode?.titleImageUrl;
      const time = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
      const episode: StoredEpisode = {
        stageBinding: input.stageBinding,
        id: input.episodeId, number: input.episodeNumber, title: input.episodeTitle, description: input.episodeDescription,
        coverUrl, titleImageUrl, titleFont: input.titleFont ?? oldEpisode?.titleFont, updatedAt: time, replayId, replayUrl: `${REPLAY_PATH}/${replayId}`,
        replayAssets: [...assets.values()].map(asset => mediaUrl(asset.name)),
      };
      const keepWorkCover = previous && !custom && previous.coverUrl !== oldEpisode?.coverUrl;
      const work: StoredWork = {
        id: input.projectId, title: input.projectTitle, description: input.projectDescription, genre: input.genre,
        coverUrl: keepWorkCover ? previous.coverUrl : coverUrl, updatedAt: time,
        episodes: [...(previous?.episodes.filter(episode => episode.id !== input.episodeId) ?? []), episode].sort((a, b) => a.number - b.number),
      };
      try {
        for (const { name, file } of assets.values()) {
          await saveMedia(name, Buffer.from(await file.arrayBuffer()));
        }
        if (custom && coverName) {
          await saveMedia(coverName, custom.bytes);
        }
        if (titleImage && titleName) await saveMedia(titleName, titleImage.bytes);
        const replay: PublishedReplay = { stageBinding: input.stageBinding, script, framing: input.framing };
        const replayName = `${replayId}.json`;
        await saveMedia(replayName, JSON.stringify(replay));
        await saveWork(work);
      } catch (error) {
        await Promise.allSettled(written.map(name => rm(join(media, name), { force: true })));
        throw error;
      }
      await removeMedia([previous?.coverUrl, ...episodeMedia(oldEpisode)], work);
      return publicWork(work);
    });
  }

  async function saveWork(work: StoredWork) {
    const temporary = join(manifests, `${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(work), { flag: 'wx', mode: 0o600, flush: true });
      await rename(temporary, manifest(work.id));
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }

  async function removeMedia(urls: Array<string | undefined>, retained?: StoredWork) {
    const keep = new Set([retained?.coverUrl, ...(retained?.episodes.flatMap(episodeMedia) ?? [])]);
    await Promise.all([...new Set(urls)].map(url => {
      const name = !keep.has(url) && mediaName(url);
      if (name) return rm(join(media, name), { force: true }).catch(error => console.error('Could not remove retired public media:', error));
    }));
  }

  async function examplesVisible() {
    try { await readFile(hiddenExamples); return false; }
    catch (error) { if (!missing(error)) throw error; return true; }
  }

  async function catalog() {
    const [works, showExamples] = await Promise.all([list(), examplesVisible()]);
    return { published: works.map(publicWork), showExamples };
  }

  function revision(works: PublishedWork[]) {
    const versions = works.map(work => [work.id, work.updatedAt]).sort();
    return createHash('sha256').update(JSON.stringify(versions)).digest('hex');
  }

  async function removeWork(work: StoredWork) {
    await rm(manifest(work.id));
    await removeMedia([work.coverUrl, ...work.episodes.flatMap(episodeMedia)]);
  }

  function unpublish(projectId: string, target: { episodeId: string; updatedAt?: number } | { updatedAt: number }) {
    return write(async () => {
      const previous = await get(projectId);
      if (!previous) throw new BodyError('作品尚未发布', 404);
      if (target.updatedAt !== undefined && previous.updatedAt !== target.updatedAt) throw new BodyError('作品已更新，请刷新后重新确认', 409);
      if (!('episodeId' in target)) {
        await removeWork(previous);
        return null;
      }
      const { episodeId } = target;
      const removed = previous.episodes.find(episode => episode.id === episodeId);
      if (!removed) throw new BodyError('本集尚未发布', 404);
      const episodes = previous.episodes.filter(episode => episode.id !== episodeId);
      const coverUrl = previous.coverUrl === removed.coverUrl ? episodes[0]?.coverUrl : previous.coverUrl;
      const updated = coverUrl && episodes.length ? { ...previous, coverUrl, episodes, updatedAt: Math.max(Date.now(), previous.updatedAt + 1) } : undefined;
      if (updated) await saveWork(updated);
      else await rm(manifest(projectId), { force: true });
      await removeMedia([...episodeMedia(removed), previous.coverUrl], updated);
      return updated ? publicWork(updated) : null;
    });
  }

  async function serveMedia(request: IncomingMessage, response: ServerResponse, name: string) {
    const [id, fileExt, suffix] = name.split('.');
    if (suffix !== undefined || !REPLAY_ID.test(id) || !Object.prototype.hasOwnProperty.call(MEDIA_TYPES, fileExt)) return false;
    const path = join(media, `${id}.${fileExt}`);
    const source = await open(path, 'r').catch(error => { if (!missing(error)) throw error; });
    if (!source) return false;
    try {
      const file = await source.stat();
      if (!file.isFile()) return false;
      const range = request.headers.range && mediaRange(request.headers.range, file.size);
      const headers = { 'Content-Type': MEDIA_TYPES[fileExt as MediaExtension], 'Accept-Ranges': 'bytes', 'Cache-Control': fileExt === 'json' ? 'no-store' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' };
      if (request.headers.range && !range) { response.writeHead(416, { ...headers, 'Content-Range': `bytes */${file.size}` }).end(); return true; }
      response.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': range ? range.end - range.start + 1 : file.size,
        ...(range && { 'Content-Range': `bytes ${range.start}-${range.end}/${file.size}` }),
      });
      if (request.method === 'HEAD') response.end();
      else await pipeline(source.createReadStream({ ...(range || {}), autoClose: false }), response);
      return true;
    } finally { await source.close(); }
  }

  async function read(request: IncomingMessage, response: ServerResponse, subpath: string) {
    if (request.method !== 'GET' && request.method !== 'HEAD') { response.setHeader('Allow', 'GET, HEAD'); json(response, 405, { message: '作品集只提供读取' }); return; }
    if (subpath.startsWith('/media/') && await serveMedia(request, response, subpath.slice(7))) return;
    if (subpath === '' || subpath === '/') {
      const { published, showExamples } = await catalog();
      response.setHeader(EXAMPLES_HEADER, showExamples ? 'visible' : 'hidden');
      response.setHeader(REVISION_HEADER, revision(published));
      json(response, 200, published);
      return;
    }
    let id = '';
    try { id = decodeURIComponent(subpath.slice(1)); } catch { /* A malformed work path has no matching record. */ }
    const work = await get(id);
    if (work) { json(response, 200, publicWork(work)); return; }
    json(response, 404, { message: '作品或素材不存在' });
  }

  async function submit(request: IncomingMessage, response: ServerResponse) {
    if (request.method === 'PATCH') {
      const input = await readJson(request, 2000) as { showExamples?: boolean } | null;
      const visible = input?.showExamples;
      if (typeof visible !== 'boolean') throw new BodyError('请选择是否展示示例');
      await write(async () => {
        if (visible) await rm(hiddenExamples, { force: true });
        else {
          await mkdir(directory, { recursive: true, mode: 0o700 });
          await writeFile(hiddenExamples, '', { mode: 0o600 });
        }
      });
      return json(response, 200, { showExamples: visible });
    }
    if (request.method === 'DELETE') {
      const value = await readJson(request, 2000) as { projectId?: string; episodeId?: string; scope?: string; revision?: string; updatedAt?: number } | null;
      if (value?.scope === 'all' && !('projectId' in value) && !('episodeId' in value) && typeof value.revision === 'string') {
        await write(async () => {
          const works = await list();
          if (value.revision !== revision(works)) throw new BodyError('发布列表已变化，请刷新后重新确认', 409);
          for (const work of works) await removeWork(work);
        });
        return json(response, 200, null);
      }
      if (typeof value?.projectId !== 'string' || !PUBLICATION_ID.test(value.projectId)) throw new BodyError('请选择要下架的作品');
      if (value.scope === 'work' && value.episodeId === undefined && typeof value.updatedAt === 'number') {
        return json(response, 200, await unpublish(value.projectId, { updatedAt: value.updatedAt }));
      }
      if (value.scope !== undefined || typeof value.episodeId !== 'string' || !PUBLICATION_ID.test(value.episodeId)) throw new BodyError('请选择要下架的剧集');
      return json(response, 200, await unpublish(value.projectId, { episodeId: value.episodeId, updatedAt: value.updatedAt }));
    }
    if (request.method !== 'POST') { response.setHeader('Allow', 'POST, PATCH, DELETE'); json(response, 405, { message: '不支持此发布操作' }); return; }
    const { input, files } = await readPackage(request);
    return json(response, 201, await publish(input, files));
  }

  return { read, submit, catalog };
}
