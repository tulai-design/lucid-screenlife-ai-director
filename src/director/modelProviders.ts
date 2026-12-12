import type { ModelProtocol } from './modelReasoning.ts';
import type { ContextCapacity } from './contextProtocol.ts';

export const MODEL_PROVIDERS = {
  apimart: {
    name: 'APIMart',
    urls: ['https://api.apimart.ai/v1', 'https://api.apib.ai/v1', 'https://api.aiuxu.com/v1', 'https://api.aishuch.com/v1'],
  },
  aihubmix: {
    name: 'AIHubMix',
    urls: ['https://aihubmix.com/v1', 'https://api.inferera.com/v1'],
  },
  openai: { name: 'OpenAI', urls: ['https://api.openai.com/v1'] },
  anthropic: { name: 'Anthropic', urls: ['https://api.anthropic.com/v1'] },
  gemini: { name: 'Google Gemini', urls: ['https://generativelanguage.googleapis.com/v1beta'] },
  deepseek: { name: 'DeepSeek', urls: ['https://api.deepseek.com'] },
} as const;

export type ModelProviderId = keyof typeof MODEL_PROVIDERS;
export const MODEL_PROVIDER_IDS = Object.keys(MODEL_PROVIDERS) as ModelProviderId[];

export function modelProviderForUrl(baseUrl: string) {
  const candidate = baseUrl.trim().replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|messages|models)$/, '');
  return MODEL_PROVIDER_IDS.find(id => MODEL_PROVIDERS[id].urls.some(url => url === candidate || url.replace(/\/v1(?:beta)?$/, '') === candidate));
}

export function sameCredentialScope(first: string, second: string) {
  if (first === second) return true;
  const provider = modelProviderForUrl(first);
  return Boolean(provider && provider === modelProviderForUrl(second));
}

export interface ListedModel extends ContextCapacity {
  id: string;
  owner?: string;
  tags?: string[];
}

export interface ModelCatalogRequest {
  baseUrl: string;
  apiKey: string;
  credentialId?: string;
  protocol?: ModelProtocol;
}
