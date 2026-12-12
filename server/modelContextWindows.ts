import { isContextWindow } from '../src/director/contextProtocol.ts';
import { modelProviderForUrl } from '../src/director/modelProviders.ts';
import { readProviderBytes } from './localHttp.ts';

const CATALOG_URL = 'https://models.dev/api.json';
const CACHE_MS = 6 * 60 * 60_000;
const RETRY_MS = 5 * 60_000;

type Lookup = (baseUrl: string, model: string) => number | undefined;
type CatalogProvider = {
  api?: string;
  models?: Record<string, { limit?: { context?: number }; canonical_model_id?: string }>;
};

// Gateways can offer smaller windows than the model's original provider.
// Only use an unqualified third-party ID if all its entries agree.
export function indexContextWindows(catalog: Record<string, CatalogProvider>): Lookup {
  const providers = new Map<string, string>();
  const qualified = new Map<string, number>();
  const originals = new Map<string, number>();
  const shared = new Map<string, number | null>();
  for (const [provider, record] of Object.entries(catalog)) {
    if (typeof record?.api === 'string') providers.set(record.api.replace(/\/+$/, ''), provider);
    for (const [id, entry] of Object.entries(record?.models ?? {})) {
      const limit = entry?.limit?.context;
      if (!isContextWindow(limit)) continue;
      const key = `${provider}/${id}`;
      qualified.set(key, limit);
      if (entry.canonical_model_id === key) originals.set(id, limit);
      shared.set(id, shared.has(id) && shared.get(id) !== limit ? null : limit);
    }
  }
  if (!qualified.size) throw new Error('models.dev returned no valid context windows');
  return (baseUrl, model) => {
    const mapped = modelProviderForUrl(baseUrl);
    const provider = mapped === 'gemini' ? 'google' : mapped ?? providers.get(baseUrl.replace(/\/+$/, ''));
    const id = model.trim().replace(/^models\//, '');
    const direct = provider ? qualified.get(`${provider}/${id}`) : undefined;
    return direct ?? qualified.get(id) ?? originals.get(id) ?? shared.get(id) ?? undefined;
  };
}

// Download public metadata once for all profiles. No credentials, model IDs
// or chat data are sent to the directory.
let cached: Lookup | undefined;
let refreshAt = 0;
let pending: Promise<Lookup | undefined> | undefined;

// Resolving a gateway's reported model must never delay a streaming reply.
export function cachedContextWindow(baseUrl: string, model: string) {
  return cached?.(baseUrl, model);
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
    cached = indexContextWindows(JSON.parse(bytes.toString('utf8')));
    refreshAt = Date.now() + CACHE_MS;
  } catch {
    // Keep the last usable directory and allow chat even on a cold cache miss.
    refreshAt = Date.now() + RETRY_MS;
  }
  return cached;
}
