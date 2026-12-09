import type { IncomingMessage, ServerResponse } from 'node:http';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function localOrigin(request: IncomingMessage): string | undefined {
  if (!LOOPBACK.has(request.socket.remoteAddress ?? '') || !request.headers.host) return;
  try {
    const url = new URL(`http://${request.headers.host}`);
    if (!LOCAL_HOSTS.has(url.hostname)) return;
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.headers.origin !== url.origin) return;
    return url.origin;
  } catch {
    return;
  }
}

export function json(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

export class BodyError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  if (Number(request.headers['content-length']) > limit) throw new BodyError('请求超过大小上限', 413);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new BodyError('请求超过大小上限', 413);
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

export function parseJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch { throw new BodyError('请求中的 JSON 无效'); }
}

export async function readJson(request: IncomingMessage, limit: number): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new BodyError('请求须使用 JSON');
  return parseJson((await readBody(request, limit)).toString('utf8'));
}

export async function readProviderBytes(response: Response, limit: number) {
  if (!response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('服务响应超过大小限制或为空');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.length;
      if (length > limit) throw new Error('服务响应超过大小限制');
      chunks.push(next.value);
    }
    return Buffer.concat(chunks, length);
  } finally { await reader.cancel().catch(() => {}); }
}

export async function readProviderJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const data: unknown = JSON.parse((await readProviderBytes(response, 2 * 1024 * 1024)).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch { throw new Error('服务未返回有效的 JSON'); }
}
