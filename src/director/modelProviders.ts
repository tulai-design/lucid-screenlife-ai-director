export const MODEL_PROVIDERS = {
  apimart: {
    name: 'APIMart',
    urls: ['https://api.apimart.ai/v1', 'https://api.apib.ai/v1', 'https://api.aiuxu.com/v1', 'https://api.aishuch.com/v1'],
  },
  aihubmix: {
    name: 'AIHubMix',
    urls: ['https://aihubmix.com/v1', 'https://api.inferera.com/v1'],
  },
} as const;

export type ModelProviderId = keyof typeof MODEL_PROVIDERS;
export const MODEL_PROVIDER_IDS = Object.keys(MODEL_PROVIDERS) as ModelProviderId[];

export function modelProviderForUrl(baseUrl: string) {
  const candidate = baseUrl.trim().replace(/\/+$/, '').replace(/\/(?:chat\/completions|models)$/, '');
  return MODEL_PROVIDER_IDS.find(id => MODEL_PROVIDERS[id].urls.some(url => url === candidate || url.slice(0, -3) === candidate));
}

export function sameCredentialScope(first: string, second: string) {
  if (first === second) return true;
  const provider = modelProviderForUrl(first);
  return Boolean(provider && provider === modelProviderForUrl(second));
}

export interface ListedModel {
  id: string;
  owner?: string;
  tags?: string[];
  contextWindow?: number;
}

export interface ModelCatalogRequest {
  baseUrl: string;
  apiKey: string;
  credentialId?: string;
}
