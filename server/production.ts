import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import { APP_NAME } from '../src/branding';
import { AGENT_PATH } from '../src/director/agentProtocol';
import { EXPORT_PATH, STUDIO_PATH } from '../src/director/stageApi';
import { createDirectorAgentHandler } from './directorAgent';
import { json } from './localHttp';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8080);
const configuredOrigin = process.env.DIRECTOR_PUBLIC_ORIGIN?.trim();
const publicOrigin = configuredOrigin ? new URL(configuredOrigin) : undefined;
if (publicOrigin && (!['https:', 'http:'].includes(publicOrigin.protocol) || publicOrigin.href !== `${publicOrigin.origin}/`)) {
  throw new Error('DIRECTOR_PUBLIC_ORIGIN must be an HTTP(S) origin without a path, credentials, query, or fragment');
}
const hash = (value: Buffer | string) => createHash('sha256').update(value).digest();
const password = process.env.DIRECTOR_STUDIO_PASSWORD;
const credential = password ? hash(`studio:${password}`) : undefined;
const session = password ? randomBytes(32).toString('base64url') : '';
const sessionDigest = session ? hash(session) : undefined;
const sessionCookie = 'screenlife_studio';
const handleAgent = createDirectorAgentHandler();
const clientDir = fileURLToPath(new URL('../dist/', import.meta.url));
const serve = sirv(clientDir, { single: true, etag: true, gzip: true, setHeaders(response, pathname) {
  if (response.hasHeader('Cache-Control')) return;
  const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable'
    : pathname === '/index.html' || !/\.[^/]+$/.test(pathname) ? 'no-cache' : 'public, max-age=3600';
  response.setHeader('Cache-Control', cache);
} });

function inRoute(path: string, route: string) {
  return path === route || path.startsWith(`${route}/`);
}

function authenticate(request: IncomingMessage, response: ServerResponse) {
  const cookie = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(`${sessionCookie}=`));
  if (sessionDigest && cookie && timingSafeEqual(hash(cookie.slice(sessionCookie.length + 1)), sessionDigest)) return true;
  const encoded = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(request.headers.authorization || '')?.[1];
  if (credential && encoded && timingSafeEqual(hash(Buffer.from(encoded, 'base64')), credential)) {
    const secure = publicOrigin?.protocol === 'https:' || request.headers['x-forwarded-proto'] === 'https';
    response.setHeader('Set-Cookie', `${sessionCookie}=${session}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
    response.setHeader('Cache-Control', 'no-store');
    return true;
  }
  response.setHeader('WWW-Authenticate', 'Basic realm="Screenlife Director Studio", charset="UTF-8"');
  json(response, 401, { message: '请登录导演台后再使用此服务' });
  return false;
}

function sameOrigin(request: IncomingMessage) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const origin = request.headers.origin;
  if (!origin || (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')) return false;
  if (publicOrigin) return origin === publicOrigin.origin;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin && url.host === request.headers.host;
  } catch { return false; }
}

const publicEnvironment = Object.fromEntries(
  ['UMAMI_SCRIPT_URL', 'UMAMI_WEBSITE_ID', 'UMAMI_DOMAINS', 'UMAMI_HOST_URL', 'METING_API_URL'].map(key => [key, process.env[key] ?? '']),
);
const envScript = `window.__ENV__ = ${JSON.stringify(publicEnvironment)};\n`;

const server = createServer((request, response) => {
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

  if (inRoute(path, '/api/director')) {
    if (path === EXPORT_PATH && request.method === 'GET') {
      json(response, 200, { available: false, message: '当前部署未提供 MP4 渲染服务' });
      return;
    }
    if (!inRoute(path, AGENT_PATH)) {
      json(response, 404, { message: '找不到导演服务接口' });
      return;
    }
    if (!credential) {
      json(response, 503, { message: '此部署尚未启用导演服务。请在服务器设置 DIRECTOR_STUDIO_PASSWORD 后重启。' });
      return;
    }
    if (!sameOrigin(request)) {
      json(response, 403, { message: '请求来源与导演台地址不一致，请检查反向代理的 Host 或 DIRECTOR_PUBLIC_ORIGIN。' });
      return;
    }
    if (!authenticate(request, response)) return;
    const subpath = path.slice(AGENT_PATH.length) || '/';
    handleAgent(request, response, subpath + search);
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
  if (credential && inRoute(path, STUDIO_PATH)) {
    response.setHeader('Cache-Control', 'no-store');
    if (!authenticate(request, response)) return;
  }
  serve(request, response);
});

server.listen(port, host, () => {
  console.info(`${APP_NAME} listening on ${host}:${port}`);
  if (!credential) console.info('Set DIRECTOR_STUDIO_PASSWORD to enable hosted Studio model and tool APIs.');
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => {
  const timeout = setTimeout(() => server.closeAllConnections(), 5000);
  timeout.unref();
  server.close(() => clearTimeout(timeout));
});
