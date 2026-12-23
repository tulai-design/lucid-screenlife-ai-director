import { TULAI_PORTRAITS, type PortraitCommand, type PortraitQuote, type PortraitRequest, type PortraitStatus, type PortraitTier } from '../director/tulai';
import { TULAI_MEDIA, acceptsMedia, editLimit, type Generation, type MediaCommand, type MediaQuote, type MediaStatus, type MediaTier } from '../director/tulaiMedia';
import { directorFetch } from './demoConfig';
import { refreshWallet } from './tulaiOrderStore';
import { generationOf, type GenerationJob } from './tulaiGenerationJobs';

export type GenerationQuote = PortraitQuote | MediaQuote;
export type GenerationStatus = PortraitStatus | MediaStatus;
export type Submission = { job: GenerationJob; status?: GenerationStatus };
export class RejectedQuote extends Error {}
export class ReadLimited extends Error {
  readonly delay: number;
  constructor(seconds: number) {
    super('请求较多，稍后自动核对原单。');
    this.delay = 1000 * Math.max(1, Math.min(seconds || 15, 120));
  }
}
const busyText = '暂时无法联系图来，请稍后再试。';
export const message = (error: unknown) => error instanceof Error ? error.message : busyText;

async function request(kind: Generation, command?: PortraitCommand | MediaCommand, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(command?.action === 'file' ? 150_000 : 30_000);
  const response = await directorFetch(kind === 'portrait' ? TULAI_PORTRAITS : TULAI_MEDIA, {
    ...(command && { method: 'POST', body: JSON.stringify(command), headers: { 'Content-Type': 'application/json' } }),
    cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => { throw Error(busyText); });
  if (!response.ok) {
    if (response.status === 429 && command?.action === 'details') {
      throw new ReadLimited(Number(response.headers.get('Retry-After')));
    }
    const detail = await response.json().catch(() => null);
    if (response.status === 409 && detail?.rejected === true) throw new RejectedQuote(detail.message);
    throw Error(detail?.message || busyText);
  }
  return response;
}

export async function generationTiers(kind: Generation, signal: AbortSignal): Promise<(PortraitTier | MediaTier)[]> {
  const list: (PortraitTier | MediaTier)[] = await (await request(kind, undefined, signal)).json();
  return list.filter(item => 'kind' in item ? item.kind === kind : kind === 'portrait');
}

export async function referenceData(file: Blob) {
  if (!file.size || file.size > editLimit || !/^image\/(jpeg|webp|png)$/.test(file.type)) {
    throw Error('请选择不超过 4 MB 的 PNG、JPEG 或 WebP 图片。');
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error('无法读取参考图。'));
    reader.readAsDataURL(file);
  });
}

function input(kind: Generation, base: PortraitRequest, reference?: string) {
  if (kind === 'portrait') return base;
  if (kind === 'edit') {
    if (!reference) throw Error('请选择参考图。');
    return { ...base, kind, reference };
  }
  return { ...base, kind };
}

export async function generationQuote(kind: Generation, tier: PortraitTier | MediaTier, prompt: string,
  reference: string | undefined, signal: AbortSignal): Promise<GenerationQuote> {
  const requestKey = crypto.randomUUID();
  const base = { requestKey, serviceId: tier.id, prompt };
  const quote = await (await request(kind, { action: 'quote', ...input(kind, base, reference) }, signal)).json();
  if (quote.serviceId !== tier.id || quote.requestKey !== requestKey || quote.tier !== tier.tier ||
      ('kind' in tier && (quote.kind !== kind || quote.deliveryVersion !== tier.deliveryVersion))) {
    throw Error('档位已变化，请刷新后重新选择。');
  }
  return quote;
}

export async function checkGeneration(job: GenerationJob, action: 'confirm' | 'details' | 'cancel' | 'save',
  signal?: AbortSignal, reference?: string): Promise<GenerationStatus> {
  const kind = generationOf(job);
  const { requestKey, serviceId, prompt, order: id } = job;
  const command = action === 'confirm'
    ? { action, id, ...input(kind, { requestKey, serviceId, prompt }, reference) }
    : kind === 'portrait' ? { action, id } : { action, kind, id };
  const row = await (await request(kind, command, signal)).json();
  if (row.id !== id || row.serviceId !== serviceId || (kind !== 'portrait' && row.kind !== kind)) {
    throw Error('原单与当前素材不匹配。');
  }
  if (action === 'confirm' || action === 'cancel' ||
      action === 'details' && !['queued', 'running', 'submitting', 'receiving'].includes(row.status)) {
    void refreshWallet().catch(() => {});
  }
  return row;
}

export async function generationFiles(job: GenerationJob, status: GenerationStatus, signal: AbortSignal) {
  const kind = generationOf(job);
  const id = job.order;
  if (status.id !== id || status.serviceId !== job.serviceId || !status.available || status.status !== 'delivered') {
    throw Error('请核对原单。');
  }
  if (kind === 'portrait' || kind === 'edit') {
    const command = kind === 'portrait' ? { action: 'file', id } as const : { action: 'file', id, kind, component: 1 } as const;
    const file = await (await request(kind, command, signal)).blob();
    if (file.type !== 'image/webp' || !file.size || file.size > 8 * 1024 * 1024) throw Error('无法读取图片。');
    return [file];
  }
  if (!('files' in status) || !status.files.length || status.files.length > (kind === 'music' ? 2 : 1)) throw Error('请核对文件数量。');
  const files = [];
  for (const [index, spec] of status.files.entries()) {
    if (!acceptsMedia(kind, spec)) throw Error('暂不支持此文件。');
    const file = await (await request(kind, { action: 'file', id, kind, component: index ? 2 : 1 }, signal)).blob();
    if (file.type !== spec.mime || file.size !== spec.bytes) throw Error('文件不完整，请重新取回。');
    files.push(file);
  }
  return files;
}
