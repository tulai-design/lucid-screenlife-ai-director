import type { IncomingMessage, ServerResponse } from 'node:http';
import { acceptsMedia, editLimit, mediaKinds, mediaUnits, type MediaCommand, type MediaQuote,
  type MediaStatus, type MediaTier } from '../src/director/tulaiMedia.ts';
import { BodyError, json, readJson } from './localHttp.ts';
import type { Delivery, MediaDelivery, ProductSession, Service } from './tulaiClient.ts';
import type { StudioSession } from './tulaiStudio.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tierId = /^tier-[1-9][0-9]{0,9}$/;
const changed = () => new BodyError('档位或报价已变化，请重新查看报价。', 409);
const missing = () => new BodyError('无法核对素材，请查看图来原单。', 404);

function validateReference(value: unknown) {
  if (typeof value !== 'string' || value.length > Math.ceil(editLimit / 3) * 4 + 24 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return;
  const encoded = value.slice(value.indexOf(',') + 1);
  const binary = Buffer.from(encoded, 'base64');
  if (binary.length > 0 && binary.length <= editLimit && binary.toString('base64') === encoded) return value;
}

export function mediaCommand(body: unknown): MediaCommand {
  const bad = new BodyError('请核对素材类型、档位和订单。');
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad;
  const { action, id, kind, requestKey, serviceId, prompt, reference, component } = body as Record<string, unknown>;
  const type = kind === 'edit' ? kind : mediaKinds.find(item => item === kind);
  if (!type || (action !== 'quote' && (typeof id !== 'string' || !uuid.test(id)))) throw bad;
  const exact = (command: MediaCommand) => {
    if (Object.keys(body).some(key => !Object.hasOwn(command, key))) throw bad;
    return command;
  };
  if (action === 'quote' || action === 'confirm') {
    if (typeof requestKey !== 'string' || !uuid.test(requestKey) || typeof serviceId !== 'string' ||
        !tierId.test(serviceId) || typeof prompt !== 'string' || !prompt.trim() || prompt.trim().length > 3000 ||
        prompt.includes('\0')) throw bad;
    const source = validateReference(reference);
    if (type === 'edit' && !source) throw new BodyError('请使用不超过 4 MB 的 PNG、JPEG 或 WebP 图片。');
    const base = { requestKey, serviceId, prompt: prompt.trim() };
    const input = type === 'edit' ? { ...base, kind: type, reference: source! } as const : { ...base, kind: type };
    return exact(action === 'quote' ? { action, ...input } : { action, id: id as string, ...input });
  }
  if (action === 'file' && (component === 1 || (type === 'music' && component === 2))) {
    return exact({ action, id: id as string, kind: type, component });
  }
  if (action !== 'details' && action !== 'cancel' && action !== 'save') throw bad;
  return exact({ action, id: id as string, kind: type });
}

async function directory(client: ProductSession) {
  const { productId, items } = await client.tasks({ action: 'services' });
  if (productId !== 'lucid') throw missing();
  return mediaTiers(items);
}

export function mediaTiers(items: Service[]) {
  const list: MediaTier[] = [];
  for (const row of items) {
    if (!row.available || row.kind === 'chat' || row.kind === 'rewrite' || !tierId.test(row.id)) continue;
    const { id, tier, spec, deliveryVersion, rate } = row;
    if (row.kind === 'portrait' && (!row.editing || row.panels || row.batch)) continue;
    if (row.kind !== 'portrait' && !mediaKinds.includes(row.kind)) continue;
    if (!Number.isSafeInteger(rate.units) || rate.units <= 0 || !Number.isSafeInteger(deliveryVersion) || deliveryVersion < 1) continue;
    const kind = row.kind === 'portrait' ? 'edit' : row.kind;
    const base = { id, kind, tier, spec, deliveryVersion } as const;
    if (rate.mode === 'fixed' || (rate.mode === 'piece' && kind === 'edit')) {
      list.push({ ...base, rate: { mode: 'fixed', units: rate.units } });
    } else if (rate.mode === 'meter' && kind === 'speech' && rate.unit === '百字') {
      const { mode, unit, units, cap, minimum } = rate;
      list.push({ ...base, rate: { mode, unit, units, cap, minimum } });
    }
  }
  return list;
}

function status(row: Delivery, id: string, kind: MediaTier['kind']): MediaStatus {
  if (row.id !== id || row.kind === 'chat' || row.kind === 'rewrite' || row.productId !== 'lucid' ||
      !row.serviceId || !tierId.test(row.serviceId)) throw missing();
  const files = row.kind === 'portrait' ? [] : row.files ?? [];
  if (row.kind === 'portrait') {
    if (kind !== 'edit' || !row.editing || row.panels || row.batch) throw missing();
  } else if (row.kind !== kind || files.length > (kind === 'music' ? 2 : 1) ||
      files.some(file => !acceptsMedia(row.kind, file)) || row.status === 'delivered' && row.available && !files.length) {
    throw missing();
  }
  const { serviceId, held, charged, released, available, canCancel, expiresAt, savedAt } = row;
  return { id, kind, serviceId, status: row.status, held, charged, released, available, canCancel, expiresAt,
    saved: !!savedAt, files: files.map(({ mime, bytes }) => ({ mime, bytes })) };
}

// Cache only the delivered manifest, never prompts, bytes, authorizations or
// pending orders. Every file and save still goes through the scoped SDK.
const manifests = new WeakMap<StudioSession, Map<string, { until: number; item: MediaDelivery }>>();
function rememberManifest(session: StudioSession, row: MediaStatus) {
  if (row.kind === 'edit' || row.status !== 'delivered' || !row.available || !row.files.length) return;
  const list = manifests.get(session) ?? new Map<string, { until: number; item: MediaDelivery }>();
  if (list.size >= 12) list.delete(list.keys().next().value!);
  const item: MediaDelivery = { ...row, kind: row.kind, productId: 'lucid', savedAt: null };
  list.set(row.id, { item, until: Date.now() + 60_000 });
  manifests.set(session, list);
}

class RejectedQuote extends Error {}
export async function mediaOperation(session: StudioSession, command?: MediaCommand) {
  const { client, identity, lifetime: { signal } } = session;
  signal.throwIfAborted();
  if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError('请先授权使用图来 AI。', 403);
  if (!command) return directory(client);
  const { action, kind } = command;
  if (action === 'quote') {
    const { prompt, requestKey, serviceId } = command;
    const choice = (await directory(client)).find(t => t.id === serviceId && t.kind === kind);
    if (!choice) throw changed();
    signal.throwIfAborted();
    const base = { prompt, requestKey, serviceId };
    const q = kind === 'edit' ? await client.quoteEdit({ ...base, reference: command.reference })
      : await client.quoteMedia({ ...base, kind });
    if (q.productId !== 'lucid' || q.uid !== identity.uid || q.serviceId !== serviceId || q.requestKey !== requestKey ||
        !uuid.test(q.id) || q.tier !== choice.tier || q.deliveryVersion !== choice.deliveryVersion ||
        (q.kind === 'portrait' ? kind !== 'edit' || !q.editing || q.panels || q.batch : q.kind !== kind) ||
        q.units !== mediaUnits(choice.rate, prompt) || !(Date.parse(q.expiresAt) > Date.now())) throw changed();
    const { id, tier, spec, units, available, expiresAt, retentionDays, deliveryVersion } = q;
    return { id, kind, requestKey, serviceId, tier, spec, units, available, expiresAt, retentionDays, deliveryVersion } satisfies MediaQuote;
  }
  const { id } = command;
  if (action === 'confirm') {
    const { prompt, requestKey, serviceId } = command;
    const base = { quoteId: id, requestKey, serviceId };
    const submitted = kind === 'edit' ? client.confirmEdit({ ...base, prompt, reference: command.reference })
      : client.tasks({ action, ...base, input: { kind, prompt } });
    const row = await submitted.catch((failure: unknown) => {
      // Only definite pre-order rejections can safely discard the local recovery record.
      const error = failure as { status?: number; message?: string };
      if (error?.status === 400 && error.message === 'INVALID_REFERENCE') throw new RejectedQuote('无法读取参考图，请更换图片。');
      if (error?.status === 429 && error.message === 'RATE_LIMITED') throw new RejectedQuote('请求较多，暂未下单。请稍后重新报价。');
      if (error?.status === 409 && ['QUOTE_EXPIRED', 'GENERATION_UNAVAILABLE', 'CREDITS_LOW'].includes(error.message ?? '')) {
        throw new RejectedQuote(error.message === 'CREDITS_LOW' ? '可用积分不足。' : '报价已过期或档位暂停，请重新查看报价。');
      }
      throw failure;
    });
    const checked = status(row, id, kind);
    if (checked.serviceId !== serviceId) throw changed();
    return checked;
  }
  // Read the original scoped delivery, even when its tier is no longer on sale.
  const cached = action === 'file' || action === 'save' ? manifests.get(session)?.get(id) : undefined;
  const original = cached && cached.until > Date.now() ? cached.item : await client.tasks({ action: 'details', id });
  const row = status(original, id, kind);
  signal.throwIfAborted();
  if (action === 'details') {
    if (!row.saved) rememberManifest(session, row);
    return row;
  }
  if (action === 'cancel') return row.canCancel ? status(await client.tasks({ action, id }), id, kind) : row;
  if (row.status !== 'delivered' || !row.available) throw missing();
  if (action === 'save') {
    const result = row.saved ? row : status(await client.tasks({ action, id }), id, kind);
    manifests.get(session)?.delete(id);
    return result;
  }
  if (action !== 'file') throw missing();
  if (kind === 'edit') {
    const { data, mime } = await client.downloadFile({ action: 'download', id });
    if (mime !== 'image/webp' || !data.length || data.length > 8 * 1024 * 1024) throw missing();
    return { data, mime };
  }
  const file = row.files[command.component - 1];
  if (!file || original.kind !== kind) throw missing();
  const { data, mime } = await client.downloadMedia(original, command.component);
  if (mime !== file.mime || data.length !== file.bytes) throw missing();
  return { data, mime };
}

export async function serveMedia(session: StudioSession, request: IncomingMessage, response: ServerResponse) {
  if (request.method !== 'GET' && request.method !== 'POST') { json(response, 405, { message: '请核对操作。' }); return; }
  try {
    const command = request.method === 'POST' ? mediaCommand(await readJson(request, 6 * 1024 * 1024)) : undefined;
    const reply = await mediaOperation(session, command);
    session.lifetime.signal.throwIfAborted();
    if ('data' in reply && reply.data) {
      response.writeHead(200, { 'Content-Type': reply.mime, 'Content-Length': reply.data.length,
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      response.end(reply.data);
    } else json(response, 200, reply);
  } catch (error) {
    if (error instanceof RejectedQuote) { json(response, 409, { rejected: true, message: error.message }); return; }
    if (error instanceof BodyError) { json(response, error.status, { message: error.message }); return; }
    const problem = error as { status?: number; message?: string; retryAfter?: number };
    if (problem?.status === 429) response.setHeader('Retry-After', String(problem.retryAfter ?? 15));
    if (session.lifetime.signal.aborted || problem?.status === 401 || problem?.status === 403) {
      json(response, 401, { message: '创作授权已失效，请重新登录。' }); return;
    }
    const reason = new Map([
      ['TASK_CHANGED', '设置已变化，请重新报价。'], ['QUOTE_EXPIRED', '报价已过期，请重新报价。'],
      ['GENERATION_UNAVAILABLE', '档位暂不可用，请重新选择。'], ['CREDITS_LOW', '可用积分不足。'],
      ['TASK_MISSING', '暂未查到订单。'], ['RATE_LIMITED', '请求较多，请稍后再试。'],
      ['FILE_UNAVAILABLE', '素材已无法取回，请查看原订单。'], ['INVALID_REFERENCE', '请重新选择参考图。'],
    ]).get(problem?.message ?? '');
    json(response, reason ? problem.status ?? 409 : 503, { message: reason ?? '暂时无法核对订单，请稍后再试。' });
  }
}
