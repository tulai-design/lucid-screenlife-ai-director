import { isContextWindow } from '../src/director/contextProtocol.ts';
import { modelProviderForUrl } from '../src/director/modelProviders.ts';
import { readProviderBytes } from './localHttp.ts';

const CATALOG_URL = 'https://models.dev/api.json';
const CACHE_MS = 6 * 60 * 60_000;
const RETRY_MS = 5 * 60_000;

type Lookup = (baseUrl: string, model: string) => number | undefined;
type ModelEntry = { limit?: { context?: number }; canonical_model_id?: string; modalities?: { input?: string[] } };
type CatalogProvider = {
  api?: string;
  models?: Record<string, ModelEntry>;
};

// Gateways can offer smaller windows than the model's original provider.
// Only use an unqualified third-party ID if all its entries agree.
export function indexContextWindows(catalog: Record<string, CatalogProvider>): Lookup {
  return indexField(catalog, entry => isContextWindow(entry?.limit?.context) ? entry.limit.context : undefined, true);
}

export function indexImageInput(catalog: Record<string, CatalogProvider>) {
  return indexField(catalog, entry => {
    const modalities = entry?.modalities?.input;
    if (Array.isArray(modalities) && modalities.length) return modalities.some(type => typeof type === 'string' && (type === 'image' || type.startsWith('image/')));
  }, false);
}

function indexField<T>(catalog: Record<string, CatalogProvider>, read: (entry: ModelEntry) => T | undefined, allowShared: boolean) {
  const providers = new Map<string, string>();
  const qualified = new Map<string, T>();
  const originals = new Map<string, T>();
  const shared = new Map<string, T | null>();
  for (const [provider, record] of Object.entries(catalog)) {
    if (typeof record?.api === 'string') providers.set(record.api.replace(/\/+$/, ''), provider);
    for (const [id, entry] of Object.entries(record?.models ?? {})) {
      const value = read(entry);
      if (value === undefined) continue;
      const key = `${provider}/${id}`;
      qualified.set(key, value);
      if (!allowShared) continue;
      if (entry.canonical_model_id === key) originals.set(id, value);
      shared.set(id, shared.has(id) && shared.get(id) !== value ? null : value);
    }
  }
  if (allowShared && !qualified.size) throw new Error('models.dev returned no valid context windows');
  return (baseUrl: string, model: string) => {
    const mapped = modelProviderForUrl(baseUrl);
    const provider = mapped === 'gemini' ? 'google' : mapped ?? providers.get(baseUrl.replace(/\/+$/, ''));
    const id = model.trim().replace(/^models\//, '');
    const direct = provider ? qualified.get(`${provider}/${id}`) : undefined;
    return direct ?? qualified.get(id) ?? originals.get(id) ?? shared.get(id) ?? undefined;
  };
}

// Download public metadata once for all profiles. No credentials, model IDs
// or chat data are sent to the directory.
let imageInput: ReturnType<typeof indexImageInput> | undefined;
let cached: Lookup | undefined;
let refreshAt = 0;
let pending: Promise<Lookup | undefined> | undefined;

// Resolving a gateway's reported model must never delay a streaming reply.
export function cachedContextWindow(baseUrl: string, model: string) {
  return cached?.(baseUrl, model);
}

export async function supportsImageInput(baseUrl: string, model: string) {
  await getContextWindows();
  return imageInput?.(baseUrl, model);
}

export async function getContextWindows(): Promise<Lookup | undefined> {
  if (Date.now() < refreshAt) return cached;
  if (!pending) pending = refresh().finally(() => { pending = undefined; });
  return cached ?? pending;
}

async function refresh() {
  try {
    const response = await fetch(CATALOG_URL, {
      signal: AbortSignal.timeout(6000), redirect: 'error', headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`models.dev returned HTTP ${response.status}`);
    }
    const bytes = await readProviderBytes(response, 16 * 1024 * 1024);
    const catalog = JSON.parse(bytes.toString('utf8'));
    cached = indexContextWindows(catalog);
    imageInput = indexImageInput(catalog);
    refreshAt = Date.now() + CACHE_MS;
  } catch {
    // Keep the last usable directory and allow chat even on a cold cache miss.
    refreshAt = Date.now() + RETRY_MS;
  }
  return cached;
}
