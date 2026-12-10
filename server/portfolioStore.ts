import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, mkdir, open, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { APP_NAME } from '../src/branding.ts';
import type { ExportEpisode } from '../src/director/stageApi.ts';
import { PORTFOLIO_API, PUBLICATION_ID, PUBLISH_LIMITS, type PublishedWork, type PublishEpisodeInput } from '../src/portfolio/publication.ts';
import { BodyError, json, readJson } from './localHttp.ts';

const exec = promisify(execFile);
const MEDIA_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const COVER_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const MEDIA_TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type MediaExtension = keyof typeof MEDIA_TYPES;
type ExportFile = { path: string; ffmpeg: string; episode?: ExportEpisode };
type WithExport = (id: string, use: (file: ExportFile) => Promise<PublishedWork>) => Promise<PublishedWork>;

function missing(error: unknown) { return (error as NodeJS.ErrnoException)?.code === 'ENOENT'; }

function text(value: unknown, limit: number, required = false) {
  if (typeof value !== 'string' || value.length > limit || required && !value.trim()) throw new BodyError('发布标题、简介或类型无效');
  return value.trim();
}

function readSubmission(body: unknown): PublishEpisodeInput {
  const input = body as Partial<PublishEpisodeInput> | null;
  if (!input || typeof input.projectId !== 'string' || !PUBLICATION_ID.test(input.projectId) ||
      typeof input.episodeId !== 'string' || !PUBLICATION_ID.test(input.episodeId) ||
      typeof input.exportId !== 'string' || !MEDIA_ID.test(input.exportId) || typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
      typeof input.episodeNumber !== 'number' || !Number.isSafeInteger(input.episodeNumber) || input.episodeNumber < 1 || input.episodeNumber > 10_000) {
    throw new BodyError('请选择有效的项目、剧集和导出成片');
  }
  return { projectId: input.projectId, episodeId: input.episodeId, exportId: input.exportId, revision: input.revision, episodeNumber: input.episodeNumber,
    projectTitle: text(input.projectTitle, PUBLISH_LIMITS.title, true), projectDescription: text(input.projectDescription, PUBLISH_LIMITS.description),
    episodeTitle: text(input.episodeTitle, PUBLISH_LIMITS.title, true), episodeDescription: text(input.episodeDescription, PUBLISH_LIMITS.description),
    genre: input.genre === undefined ? undefined : text(input.genre, PUBLISH_LIMITS.genre), cover: input.cover };
}

function coverFile(cover: PublishEpisodeInput['cover']) {
  if (cover === undefined) return;
  if (!cover || !Object.prototype.hasOwnProperty.call(COVER_TYPES, cover.type) || typeof cover.base64 !== 'string' ||
      cover.base64.length > Math.ceil(PUBLISH_LIMITS.coverBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cover.base64)) throw new BodyError('请选择 4 MiB 以内的 JPEG、PNG 或 WebP 封面');
  const bytes = Buffer.from(cover.base64, 'base64');
  const ext = COVER_TYPES[cover.type];
  const valid = ext === 'jpg' ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : ext === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  if (!valid || bytes.length > PUBLISH_LIMITS.coverBytes) throw new BodyError('封面文件内容与类型不符或过大');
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

export function createPortfolioStore(directory = resolve(process.env.DIRECTOR_PUBLISH_DIR?.trim() ||
  join(process.env.DIRECTOR_AI_CONFIG_DIR?.trim() || join(homedir(), '.config', APP_NAME), 'published'))) {
  const media = join(directory, 'media');
  const manifests = join(directory, 'works');
  let writes: Promise<unknown> = Promise.resolve();

  function manifest(id: string) { return join(manifests, `${id.replaceAll(':', '_')}.json`); }

  function mediaName(url?: string) {
    if (!url?.startsWith(`${PORTFOLIO_API}/media/`)) return;
    const value = url.slice(`${PORTFOLIO_API}/media/`.length);
    const [id, ext, suffix] = value.split('.');
    return suffix === undefined && MEDIA_ID.test(id) && Object.prototype.hasOwnProperty.call(MEDIA_TYPES, ext) ? value : undefined;
  }

  async function get(id: string) {
    if (!PUBLICATION_ID.test(id)) return;
    try { return JSON.parse(await readFile(manifest(id), 'utf8')) as PublishedWork; }
    catch (error) { if (!missing(error)) throw error; }
  }

  async function list() {
    const names = await readdir(manifests).catch(error => { if (!missing(error)) throw error; return []; });
    const works = await Promise.all(names.filter(name => name.endsWith('.json')).map(async name => {
      try { return JSON.parse(await readFile(join(manifests, name), 'utf8')) as PublishedWork; }
      catch (error) { if (!missing(error)) throw error; }
    }));
    return works.filter((work): work is PublishedWork => Boolean(work)).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function write<T>(run: () => Promise<T>) {
    const operation = writes.then(run);
    writes = operation.catch(() => {});
    return operation;
  }

  function publish(input: PublishEpisodeInput, exported: ExportFile) {
    return write(async () => {
      const custom = coverFile(input.cover);
      await Promise.all([mkdir(media, { recursive: true, mode: 0o700 }), mkdir(manifests, { recursive: true, mode: 0o700 })]);
      const previous = await get(input.projectId);
      if (previous?.episodes.some(episode => episode.id !== input.episodeId && episode.number === input.episodeNumber)) {
        throw new BodyError('已有同集号的作品，请先修正剧集编号', 409);
      }
      const version = randomUUID();
      const videoName = `${version}.mp4`;
      const coverName = `${version}.${custom?.ext ?? 'jpg'}`;
      const videoUrl = `${PORTFOLIO_API}/media/${videoName}`;
      const coverUrl = `${PORTFOLIO_API}/media/${coverName}`;
      const videoPath = join(media, videoName);
      const coverPath = join(media, coverName);
      try {
        try { await link(exported.path, videoPath); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
          const [file, space] = await Promise.all([stat(exported.path), statfs(media)]);
          if (space.bavail * space.bsize < file.size + 256 * 1024 * 1024) throw new BodyError('服务器空间不足，无法保存发布成片', 507);
          await copyFile(exported.path, videoPath, constants.COPYFILE_EXCL);
        }
        if (custom) await writeFile(coverPath, custom.bytes, { flag: 'wx', mode: 0o600 });
        else await exec(exported.ffmpeg, [
          '-v', 'error', '-nostdin', '-i', videoPath, '-an', '-frames:v', '1', '-vf', 'fps=2,thumbnail=12,scale=960:-2', '-q:v', '3', coverPath,
        ], { timeout: 30_000 });
        if (!(await stat(coverPath)).size) throw new BodyError('无法从成片生成封面，请为本集上传一张封面');
        const time = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
        const oldEpisode = previous?.episodes.find(episode => episode.id === input.episodeId);
        const keepWorkCover = previous && !custom && previous.coverUrl !== oldEpisode?.coverUrl;
        const work: PublishedWork = {
          id: input.projectId, title: input.projectTitle, description: input.projectDescription, genre: input.genre,
          coverUrl: keepWorkCover ? previous.coverUrl : coverUrl, updatedAt: time,
          episodes: [...(previous?.episodes.filter(episode => episode.id !== input.episodeId) ?? []), {
            id: input.episodeId, number: input.episodeNumber, title: input.episodeTitle, description: input.episodeDescription,
            coverUrl, videoUrl, updatedAt: time,
          }].sort((a, b) => a.number - b.number),
        };
        await saveWork(work);
        await removeMedia([previous?.coverUrl, oldEpisode?.videoUrl, oldEpisode?.coverUrl], work);
        return work;
      } catch (error) {
        await Promise.allSettled([videoPath, coverPath].map(path => rm(path, { force: true })));
        throw error;
      }
    });
  }

  async function saveWork(work: PublishedWork) {
    const temporary = join(manifests, `${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(work), { flag: 'wx', mode: 0o600, flush: true });
      await rename(temporary, manifest(work.id));
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }

  async function removeMedia(urls: Array<string | undefined>, retained?: PublishedWork) {
    const keep = new Set([retained?.coverUrl, ...(retained?.episodes.flatMap(episode => [episode.coverUrl, episode.videoUrl]) ?? [])]);
    await Promise.all([...new Set(urls)].map(url => {
      const name = !keep.has(url) && mediaName(url);
      if (name) return rm(join(media, name), { force: true }).catch(error => console.error('Could not remove retired public media:', error));
    }));
  }

  function unpublish(projectId: string, episodeId: string) {
    return write(async () => {
      const previous = await get(projectId);
      const removed = previous?.episodes.find(episode => episode.id === episodeId);
      if (!previous || !removed) throw new BodyError('本集尚未发布', 404);
      const episodes = previous.episodes.filter(episode => episode.id !== episodeId);
      const coverUrl = previous.coverUrl === removed.coverUrl ? episodes[0]?.coverUrl : previous.coverUrl;
      const updated = coverUrl && episodes.length ? { ...previous, coverUrl, episodes, updatedAt: Math.max(Date.now(), previous.updatedAt + 1) } : undefined;
      if (updated) await saveWork(updated);
      else await rm(manifest(projectId), { force: true });
      await removeMedia([removed.videoUrl, removed.coverUrl, previous.coverUrl], updated);
      return updated ?? null;
    });
  }

  async function serveMedia(request: IncomingMessage, response: ServerResponse, name: string) {
    const [id, fileExt, suffix] = name.split('.');
    if (suffix !== undefined || !MEDIA_ID.test(id) || !Object.prototype.hasOwnProperty.call(MEDIA_TYPES, fileExt)) return false;
    const path = join(media, `${id}.${fileExt}`);
    const source = await open(path, 'r').catch(error => { if (!missing(error)) throw error; });
    if (!source) return false;
    try {
      const file = await source.stat();
      if (!file.isFile()) return false;
      const range = request.headers.range && mediaRange(request.headers.range, file.size);
      const headers = { 'Content-Type': MEDIA_TYPES[fileExt as MediaExtension], 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' };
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
    if (subpath === '' || subpath === '/') { json(response, 200, await list()); return; }
    let id = '';
    try { id = decodeURIComponent(subpath.slice(1)); } catch { /* A malformed work path has no matching record. */ }
    const work = await get(id);
    if (work) { json(response, 200, work); return; }
    json(response, 404, { message: '作品或视频不存在' });
  }

  async function submit(request: IncomingMessage, response: ServerResponse, source: WithExport) {
    if (request.method === 'DELETE') {
      const value = await readJson(request, 2000) as { projectId?: string; episodeId?: string } | null;
      if (typeof value?.projectId !== 'string' || !PUBLICATION_ID.test(value.projectId) ||
          typeof value.episodeId !== 'string' || !PUBLICATION_ID.test(value.episodeId)) throw new BodyError('请选择要下架的剧集');
      return json(response, 200, await unpublish(value.projectId, value.episodeId));
    }
    if (request.method !== 'POST') { response.setHeader('Allow', 'POST, DELETE'); json(response, 405, { message: '请选择导出成片后发布' }); return; }
    const input = readSubmission(await readJson(request, Math.ceil(PUBLISH_LIMITS.coverBytes / 3) * 4 + 24_000));
    return json(response, 201, await source(input.exportId, file => {
      if (file.episode?.projectId !== input.projectId || file.episode.episodeId !== input.episodeId) throw new BodyError('这部成片属于其他剧集，请重新导出本集', 409);
      if (file.episode.revision !== input.revision) throw new BodyError('剧本已更新，请重新导出当前版本', 409);
      return publish(input, file);
    }));
  }

  return { read, submit };
}
