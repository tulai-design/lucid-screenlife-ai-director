import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PortraitCommand, PortraitQuote, PortraitStatus, PortraitTier } from '../src/director/tulai.ts';
import { BodyError, json, readJson } from './localHttp.ts';
import type { Delivery, ProductSession, Service } from './tulaiClient.ts';
import type { StudioSession } from './tulaiStudio.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const unavailable = () => new BodyError('无法读取这笔立绘订单，请在图来账号中心核对。', 404);
const changed = () => new BodyError('立绘档位或报价已变化，请重新查看报价。', 409);

export function portraitCommand(body: unknown): PortraitCommand {
  const bad = new BodyError('请核对立绘档位、描述和订单。');
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad;
  const { action, id, requestKey, serviceId, prompt } = body as Record<string, unknown>;
  if (action !== 'quote' && (typeof id !== 'string' || !uuid.test(id))) throw bad;
  if (action === 'quote' || action === 'confirm') {
    if (typeof requestKey !== 'string' || !uuid.test(requestKey) || typeof serviceId !== 'string' ||
        !/^tier-[1-9][0-9]{0,9}$/.test(serviceId) || typeof prompt !== 'string' || !prompt.trim() ||
        prompt.trim().length > 3000 || prompt.includes('\0')) throw bad;
    const values = { requestKey, serviceId, prompt: prompt.trim() };
    return action === 'quote' ? { action, ...values } : { action, id: id as string, ...values };
  }
  if (action !== 'details' && action !== 'cancel' && action !== 'file' && action !== 'save') throw bad;
  return { action, id: id as string };
}

function single(row: { kind: string; editing?: true; panels?: unknown; batch?: unknown }) {
  return row.kind === 'portrait' && !row.editing && !row.panels && !row.batch;
}

async function tiers(client: ProductSession): Promise<PortraitTier[]> {
  const { productId, items } = await client.tasks({ action: 'services' });
  if (productId !== 'lucid') throw unavailable();
  return portraitTiers(items);
}

export function portraitTiers(items: Service[]): PortraitTier[] {
  return items.flatMap(row => row.kind === 'portrait' && row.available && single(row) &&
      (row.rate.mode === 'fixed' || row.rate.mode === 'piece')
    ? [{ id: row.id, tier: row.tier, spec: row.spec, units: row.rate.units }] : []);
}

function status(row: Delivery, id: string): PortraitStatus {
  if (row.kind !== 'portrait' || row.id !== id || row.productId !== 'lucid' || !single(row) || !row.serviceId) throw unavailable();
  const { serviceId, status, held, charged, released, available, canCancel, expiresAt, savedAt } = row;
  return { id, serviceId, status, held, charged, released, available, canCancel, expiresAt, saved: !!savedAt };
}

// The Studio browser supplies no account, price, URL or upstream credentials.
// Only the explicit confirmation branch may submit an order.
export async function portraitOperation(session: StudioSession, command?: PortraitCommand) {
  const { identity, client, lifetime: { signal } } = session;
  signal.throwIfAborted();
  if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError('请先授权使用图来 AI。', 403);
  if (!command) return tiers(client);
  if (command.action === 'quote') {
    const { serviceId, requestKey, prompt } = command;
    const choice = (await tiers(client)).find(row => row.id === serviceId);
    if (!choice) throw changed();
    signal.throwIfAborted();
    const q = await client.quoteImage({ serviceId, requestKey, prompt });
    if (q.productId !== 'lucid' || q.uid !== identity.uid || q.serviceId !== serviceId || q.requestKey !== requestKey ||
        !single(q) || !uuid.test(q.id) || q.units !== choice.units || q.tier !== choice.tier ||
        !(Date.parse(q.expiresAt) > Date.now())) throw changed();
    const { id, tier, spec, units, available, expiresAt, retentionDays } = q;
    return { id, requestKey, serviceId, tier, spec, units, available, expiresAt, retentionDays } satisfies PortraitQuote;
  }
  const { action, id } = command;
  if (action === 'confirm') {
    const { serviceId, requestKey, prompt } = command;
    const row = await client.tasks({ action, quoteId: id, serviceId, requestKey, input: { kind: 'portrait', prompt } })
      .catch((failure: unknown) => {
        // The platform returns these codes before creating an order. A lost
        // response or an unrecognized error must retain the recovery address.
        const problem = failure as { status?: number; message?: string };
        if (problem?.status === 409 && ['QUOTE_EXPIRED', 'GENERATION_UNAVAILABLE', 'CREDITS_LOW'].includes(problem.message ?? '')) {
          throw new RejectedQuote(problem.message === 'CREDITS_LOW' ? '可用积分不足。' : '档位暂停或报价已过期，请重新查看报价。');
        }
        throw failure;
      });
    if (row.kind !== 'portrait' || row.serviceId !== serviceId) throw changed();
    return status(row, id);
  }
  // Validate ownership and media type before a side effect or download.
  const row = status(await client.tasks({ action: 'details', id }), id);
  signal.throwIfAborted();
  if (action === 'details') return row;
  if (action === 'cancel') return row.canCancel ? status(await client.tasks({ action, id }), id) : row;
  if (row.status !== 'delivered' || !row.available) throw unavailable();
  if (action === 'save') return row.saved ? row : status(await client.tasks({ action, id }), id);
  const { mime, data } = await client.downloadFile({ action: 'download', id });
  if (mime !== 'image/webp' || !data.length || data.length > 8 * 1024 * 1024) throw unavailable();
  return data;
}

class RejectedQuote extends Error {}

export async function servePortraits(session: StudioSession, request: IncomingMessage, response: ServerResponse) {
  if (request.method !== 'GET' && request.method !== 'POST') { json(response, 405, { message: '请核对操作。' }); return; }
  try {
    const command = request.method === 'POST' ? portraitCommand(await readJson(request, 24_576)) : undefined;
    const result = await portraitOperation(session, command);
    session.lifetime.signal.throwIfAborted();
    if (result instanceof Uint8Array) {
      response.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': result.length,
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      response.end(result);
      return;
    }
    json(response, 200, result);
  } catch (error) {
    if (error instanceof RejectedQuote) { json(response, 409, { rejected: true, message: error.message }); return; }
    if (error instanceof BodyError) { json(response, error.status, { message: error.message }); return; }
    const problem = error as { status?: number; message?: string; retryAfter?: number };
    if (problem?.status === 429) response.setHeader('Retry-After', String(problem.retryAfter ?? 15));
    if (session.lifetime.signal.aborted || problem?.status === 401 || problem?.status === 403) {
      json(response, 401, { message: '创作授权已失效，请重新登录。' }); return;
    }
    const reason = new Map([
      ['TASK_CHANGED', '立绘设置已变更，请重新查看报价。'], ['QUOTE_EXPIRED', '报价已过期，请重新查看报价。'],
      ['GENERATION_UNAVAILABLE', '档位暂不可用，请重新选择。'], ['CREDITS_LOW', '可用积分不足。'],
      ['TASK_MISSING', '暂未查到订单。'], ['RATE_LIMITED', '请求较多，请稍后再试。'],
      ['FILE_UNAVAILABLE', '这张图已无法取回，请查看原订单。'],
    ]).get(problem?.message ?? '');
    json(response, reason ? problem.status ?? 409 : 503, { message: reason ?? '暂时无法核对订单，请稍后再试。' });
  }
}
