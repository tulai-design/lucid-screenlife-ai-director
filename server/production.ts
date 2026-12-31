import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import sirv from 'sirv';
import { APP_NAME } from '../src/branding';
import { AGENT_PATH } from '../src/director/agentProtocol';
import { EXPORT_PATH, STUDIO_DEMO_PATH, STUDIO_PATH } from '../src/director/stageApi';
import { STUDIO_AUTH_PATH, STUDIO_LOGIN_PATH, STUDIO_SESSION_PATH, STUDIO_SESSION_REQUIRED, studioLoginUrl, studioReturnPath } from '../src/director/studioAuth';
import { createDirectorAgentHandler } from './directorAgent';
import { createDirectorExportService } from './directorExport';
import { BodyError, json } from './localHttp';
import { createStudioAuth, writeAuthError } from './studioAuth';
import { TULAI_AUTH, TULAI_PORTRAITS } from '../src/director/tulai';
import { TULAI_MEDIA } from '../src/director/tulaiMedia';
import { serveMedia } from './tulaiMedia';
import { servePortraits } from './tulaiPortraits';
import { tulaiConfig } from './tulaiClient';
import { createTulaiStudio } from './tulaiStudio';
import { tulaiRoute } from './tulaiChat';
import { createPortfolioStore } from './portfolioStore';
import { PORTFOLIO_API, PUBLISH_API } from '../src/portfolio/publication';
import { publicPages } from './publicPages';
import { isSearchFile, searchFile } from './searchFiles';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8080);
const configuredOrigin = process.env.DIRECTOR_PUBLIC_ORIGIN?.trim();
const publicOrigin = configuredOrigin ? new URL(configuredOrigin) : undefined;
if (publicOrigin && (!['https:', 'http:'].includes(publicOrigin.protocol) || publicOrigin.href !== `${publicOrigin.origin}/`)) {
  throw new Error('DIRECTOR_PUBLIC_ORIGIN must be an HTTP(S) origin without a path, credentials, query, or fragment');
}
const password = process.env.DIRECTOR_STUDIO_PASSWORD;
const product = await tulaiConfig(process.env, publicOrigin);
const tulai = product && createTulaiStudio(product);
const studioAuth = password ? await createStudioAuth(password, publicOrigin) : undefined;
const handleAgent = tulai ? undefined : createDirectorAgentHandler();
const sessions = new WeakMap<import('./tulaiStudio').StudioSession, ReturnType<typeof createDirectorAgentHandler>>();
const exportService = createDirectorExportService({ restricted: true, inContainer: process.env.DIRECTOR_CONTAINER_RENDER === '1' });
const portfolio = createPortfolioStore();
const renderOrigin = new URL(`http://${host === '::' || host === '::1' ? '[::1]' : '127.0.0.1'}:${port}`).origin;
const clientDir = fileURLToPath(new URL('../dist/', import.meta.url));
const renderPage = publicPages(
  await readFile(join(clientDir, 'index.html'), 'utf8'),
  JSON.parse(await readFile(join(clientDir, '.vite/manifest.json'), 'utf8')),
);
const serve = sirv(clientDir, { etag: true, gzip: true, setHeaders(response, pathname) {
  if (response.hasHeader('Cache-Control')) return;
  const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable'
    : pathname === '/index.html' || !/\.[^/]+$/.test(pathname) ? 'no-cache' : 'public, max-age=3600';
  response.setHeader('Cache-Control', cache);
} });

const compress = promisify(gzip);
async function sendDocument(request: IncomingMessage, response: ServerResponse, status: number, type: string, content: string) {
  const gzipAccepted = request.headers['accept-encoding']?.split(',').some(value => value.trim() === 'gzip');
  const compressed = gzipAccepted && content.length > 4096;
  const body = compressed ? await compress(content, { level: 4 }) : Buffer.from(content);
  if (!response.hasHeader('Cache-Control')) response.setHeader('Cache-Control', status === 200 ? 'no-cache' : 'no-store');
  response.writeHead(status, {
    'Content-Type': type + '; charset=utf-8', 'Content-Length': body.length, Vary: 'Accept-Encoding',
    ...(compressed && { 'Content-Encoding': 'gzip' }),
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

function inRoute(path: string, route: string) {
  return path === route || path.startsWith(`${route}/`);
}

function requestOrigin(request: IncomingMessage) {
  if (publicOrigin) return publicOrigin;
  const protocol = request.headers['x-forwarded-proto'] === 'https' ? 'https:' : 'http:';
  try {
    const origin = new URL(`${protocol}//${request.headers.host || ''}`);
    if (origin.username || origin.password || origin.href !== `${origin.origin}/`) return;
    return origin;
  } catch { return undefined; }
}

function sameOrigin(request: IncomingMessage, expected: URL) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const site = request.headers['sec-fetch-site'];
  return request.headers.origin === expected.origin && (!site || site === 'same-origin');
}

function redirect(response: ServerResponse, location: string) {
  response.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  response.end();
}

const publicEnvironment = Object.fromEntries(
  ['UMAMI_SCRIPT_URL', 'UMAMI_WEBSITE_ID', 'UMAMI_DOMAINS', 'UMAMI_HOST_URL', 'METING_API_URL'].map(key => [key, process.env[key] ?? '']),
);
const demoEnabled = process.env.DIRECTOR_STUDIO_DEMO_ENABLED === 'true';
const envScript = `window.__ENV__ = ${JSON.stringify({ ...publicEnvironment, STUDIO_AUTH_REQUIRED: Boolean(studioAuth || tulai), STUDIO_TULAI: Boolean(tulai), STUDIO_DEMO_ENABLED: demoEnabled })};\n`;

async function handle(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  let path: string;
  let search: string;
  try {
    if (!request.url?.startsWith('/') || request.url.startsWith('//')) throw new Error();
    const url = new URL(request.url, 'http://localhost');
    path = decodeURIComponent(url.pathname);
    search = url.search;
  } catch {
    json(response, 400, { message: '请求地址无效' });
    return;
  }

  if ((inRoute(path, '/api') && !path.startsWith(`${PORTFOLIO_API}/media/`)) ||
      path.endsWith('.json') || path.endsWith('.jsonl') || path === '/healthz' || path === '/env-config.js' ||
      inRoute(path, STUDIO_PATH)) response.setHeader('X-Robots-Tag', 'noindex');

  if (tulai && (inRoute(path, TULAI_AUTH) || inRoute(path, STUDIO_AUTH_PATH))) {
    if (!sameOrigin(request, publicOrigin!)) { json(response, 403, { message: '请从当前站点登录。' }); return; }
    await tulai.handle(request, response, path, search);
    return;
  }
  if (inRoute(path, STUDIO_AUTH_PATH)) {
    if (!studioAuth) { json(response, 404, { message: '此站点未启用导演台登录。' }); return; }
    const sessionCheck = path === STUDIO_SESSION_PATH && request.method === 'GET';
    const authentication = path === `${STUDIO_AUTH_PATH}/sign-in/username` || path === `${STUDIO_AUTH_PATH}/sign-out`;
    if (!sessionCheck && !(authentication && request.method === 'POST')) {
      json(response, 404, { message: '找不到导演台登录接口。' });
      return;
    }
    const origin = requestOrigin(request);
    if (!origin || !sameOrigin(request, origin)) {
      json(response, 403, { message: '登录请求来源与站点地址不一致。请核对 DIRECTOR_PUBLIC_ORIGIN 或 HTTPS 反向代理。' });
      return;
    }
    await studioAuth.handle(request, response, origin, path);
    return;
  }

  if (inRoute(path, PORTFOLIO_API)) {
    try { await portfolio.read(request, response, path.slice(PORTFOLIO_API.length)); }
    catch (error) { if (response.headersSent) response.destroy(); else json(response, 500, { message: '无法读取作品集' }); }
    return;
  }

  if (inRoute(path, '/api/director')) {
    if (tulai) {
      if (!sameOrigin(request, publicOrigin!)) { json(response, 403, { message: '请从当前导演台操作。' }); return; }
      const current = tulai.view(request, response);
      if (!current) return;
      if (path === TULAI_MEDIA) {
        await serveMedia(current, request, response);
        return;
      }
      if (path === TULAI_PORTRAITS) {
        // The scoped SDK checks the active grant on every operation.
        await servePortraits(current, request, response);
        return;
      }
      const subpath = path.slice(AGENT_PATH.length) || '/';
      // Static capabilities have no account data. Model cards come directly
      // from the scoped services endpoint. All other private reads, runs and
      // receipts require a current identity before they can start.
      const route = inRoute(path, AGENT_PATH) && tulaiRoute(request.method, subpath);
      if (!route) { json(response, 404, { message: '当前工作区不支持此操作。' }); return; }
      const session = route === 'catalog' ? current : await tulai.verify(request, response);
      if (!session) return;
      let handler = sessions.get(session);
      if (!handler) {
        handler = createDirectorAgentHandler(session);
        sessions.set(session, handler);
      }
      handler(request, response, subpath + search);
      return;
    }
    const exporting = inRoute(path, EXPORT_PATH);
    const publishing = path === PUBLISH_API;
    if (!exporting && !publishing && !inRoute(path, AGENT_PATH)) {
      json(response, 404, { message: '找不到导演服务接口' });
      return;
    }
    const subpath = path.slice(exporting ? EXPORT_PATH.length : AGENT_PATH.length) || '/';
    if (exporting && exportService.canReadRenderAsset(request, subpath)) {
      exportService.handle(request, response, subpath, renderOrigin);
      return;
    }
    if (!studioAuth) {
      json(response, 503, { message: '此部署尚未启用导演服务。请在服务器设置 DIRECTOR_STUDIO_PASSWORD 后重启。' });
      return;
    }
    const origin = requestOrigin(request);
    if (!origin || !sameOrigin(request, origin)) {
      json(response, 403, { message: '请求来源与导演台地址不一致，请检查反向代理的 Host 或 DIRECTOR_PUBLIC_ORIGIN。' });
      return;
    }
    if (!await studioAuth.hasSession(request, origin)) {
      json(response, 401, { code: STUDIO_SESSION_REQUIRED, message: '请登录导演台后再使用此服务。' });
      return;
    }
    if (publishing) {
      try { await portfolio.submit(request, response); }
      catch (error) {
        if (!(error instanceof BodyError)) console.error('Could not publish the episode:', error);
        json(response, error instanceof BodyError ? error.status : 500,
          { message: error instanceof BodyError ? error.message : '保存作品失败，请检查服务器空间和发布目录' });
      }
    } else if (exporting) exportService.handle(request, response, subpath + search, renderOrigin);
    else handleAgent!(request, response, subpath + search);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    json(response, 405, { message: '此页面仅支持读取' });
    return;
  }
  if (path === '/healthz' || path === '/env-config.js') {
    response.writeHead(200, { 'Content-Type': path === '/healthz' ? 'text/plain; charset=utf-8' : 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : path === '/healthz' ? 'ok\n' : envScript);
    return;
  }
  if (!demoEnabled && inRoute(path, STUDIO_DEMO_PATH)) { redirect(response, '/'); return; }
  if ((studioAuth || tulai) && inRoute(path, STUDIO_PATH)) {
    response.setHeader('Cache-Control', 'no-store');
    const origin = requestOrigin(request);
    if (!origin) { json(response, 400, { message: '无法识别导演台的访问地址。' }); return; }
    const active = tulai ? tulai.active(request) : await studioAuth!.hasSession(request, origin);
    const login = path.replace(/\/+$/, '') === STUDIO_LOGIN_PATH;
    if (login && active) { redirect(response, studioReturnPath(new URLSearchParams(search).get('next'))); return; }
    if (!login && !active) { redirect(response, studioLoginUrl(request.url!)); return; }
  }
  if (path === '/index.html') {
    response.writeHead(308, { Location: '/' + search, 'Cache-Control': 'no-cache' }).end();
    return;
  }
  if (/\.[^/]+$/.test(path) && !isSearchFile(path)) {
    serve(request, response);
    return;
  }

  const origin = requestOrigin(request)?.origin;
  if (!origin) { json(response, 400, { message: '无法识别站点的访问地址。' }); return; }
  if (isSearchFile(path)) {
    const file = await searchFile(path, origin, demoEnabled, portfolio.catalog);
    return sendDocument(request, response, file.status, file.type, file.content);
  }
  const page = await renderPage(new URL(origin + request.url!), demoEnabled, portfolio.catalog);
  if (page.indexable) response.setHeader('Link', '</llms.txt>; rel="describedby"');
  else response.setHeader('X-Robots-Tag', 'noindex');
  await sendDocument(request, response, page.status, 'text/html', page.html);
}

const server = createServer((request, response) => {
  void handle(request, response).catch(failure => writeAuthError(response, failure));
});

server.listen(port, host, () => {
  console.info(`${APP_NAME} listening on ${host}:${port}`);
  if (!studioAuth && !tulai) console.info('Set DIRECTOR_STUDIO_PASSWORD to enable hosted Studio model and tool APIs.');
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => {
  tulai?.close();
  void exportService.close();
  const timeout = setTimeout(() => server.closeAllConnections(), 5000);
  timeout.unref();
  server.close(() => { clearTimeout(timeout); studioAuth?.close(); });
});
