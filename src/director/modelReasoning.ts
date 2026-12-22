import { modelProviderForUrl } from './modelProviders.ts';

export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type ReasoningEffort = typeof REASONING_EFFORTS[number];
export const MODEL_PROTOCOLS = ['chat-completions', 'openai-responses', 'anthropic-messages', 'gemini-native'] as const;
export type ModelProtocol = typeof MODEL_PROTOCOLS[number];

export const MODEL_PROTOCOL_LABELS: Record<ModelProtocol, string> = {
  'chat-completions': 'Chat Completions',
  'openai-responses': 'OpenAI Responses',
  'anthropic-messages': 'Claude Messages',
  'gemini-native': 'Gemini 原生',
};

export const MODEL_PROTOCOL_HINTS: Record<ModelProtocol, string> = {
  'chat-completions': 'OpenAI 兼容地址一般以 /v1 结尾。',
  'openai-responses': '填写支持 /responses 的 API 基础地址。',
  'anthropic-messages': '填写支持 /messages 的 API 基础地址，例如 https://api.anthropic.com/v1。',
  'gemini-native': 'Google 直连可填写 https://generativelanguage.googleapis.com/v1beta。',
};

export const REASONING_LABELS: Record<ReasoningEffort, string> = {
  none: '关闭', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高',
};

export const isReasoningEffort = (value: unknown): value is ReasoningEffort => REASONING_EFFORTS.some(effort => effort === value);
export const isModelProtocol = (value: unknown): value is ModelProtocol => MODEL_PROTOCOLS.some(protocol => protocol === value);

type ModelConnection = { model: string; baseUrl: string; protocol?: ModelProtocol };
type ModelReasoning = {
  efforts: readonly ReasoningEffort[];
  format: 'effort' | 'responses' | 'claude-adaptive' | 'claude-budget' | 'claude-effort-budget' | 'gemini-level' | 'gemini-budget' | 'deepseek' | 'deepseek-mode';
  responsesForTools?: 'always' | 'when-thinking';
};

const LEVELS = ['low', 'medium', 'high'] as const;
const EXTENDED = [...LEVELS, 'xhigh', 'max'] as const;
const NONE_EXTENDED = ['none', ...EXTENDED] as const;

function reasoningModelId(model: string) {
  return (model.trim().toLowerCase().split('/').at(-1) ?? '')
    .replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, '')
    .replace(/^(deepseek-v4(?:\.1)?-(?:pro|flash))-(?:0423|0731|0813|1017)$/, '$1')
    .replace(/^(claude-(?:opus|sonnet|haiku|fable|mythos)-\d)\.(\d)/, '$1-$2');
}

export function modelProtocolFor(connection: ModelConnection): ModelProtocol {
  if (connection.protocol) return connection.protocol;
  const { baseUrl, model } = connection;
  const gateway = modelProviderForUrl(baseUrl);
  let host: string;
  let path: string;
  try { ({ hostname: host, pathname: path } = new URL(baseUrl)); } catch { return 'chat-completions'; }
  if (host === 'api.anthropic.com') return 'anthropic-messages';
  if (host === 'generativelanguage.googleapis.com' && !/\/openai\/?$/.test(path)) return 'gemini-native';
  if (gateway === 'aihubmix' || gateway === 'apimart') {
    const id = reasoningModelId(model);
    if (id.startsWith('claude-')) return 'anthropic-messages';
    if (id.startsWith('gemini-')) return 'gemini-native';
  }
  return 'chat-completions';
}

function openAI(model: string): Omit<ModelReasoning, 'format'> | undefined {
  if (/^gpt-6\.(?:1-sol|2-(?:astra|sol))$|^gpt-6-astra$/.test(model)) return { efforts: EXTENDED, responsesForTools: 'always' };
  if (model === 'gpt-6.1-terra') return { efforts: NONE_EXTENDED, responsesForTools: 'always' };
  if (/^gpt-(?:6-(?:luna|sol)|5\.6(?:-sol|-terra|-luna)?)$/.test(model)) return { efforts: NONE_EXTENDED, responsesForTools: 'when-thinking' };
  if (/^gpt-5\.(?:4|5)-pro$/.test(model)) return { efforts: ['medium', 'high', 'xhigh'], responsesForTools: 'always' };
  if (/^gpt-5\.(?:4(?:-mini|-nano)?|5)$/.test(model)) return { efforts: ['none', ...LEVELS, 'xhigh'], responsesForTools: 'when-thinking' };
  if (/^gpt-5\.(?:2|3)-codex$/.test(model)) return { efforts: [...LEVELS, 'xhigh'] };
  if (model === 'gpt-5.2-pro') return { efforts: ['medium', 'high', 'xhigh'], responsesForTools: 'always' };
  if (model === 'gpt-5.2') return { efforts: ['none', ...LEVELS, 'xhigh'] };
  if (model === 'gpt-5.1') return { efforts: ['none', ...LEVELS] };
  if (/^gpt-5(?:-mini|-nano)?$/.test(model)) return { efforts: ['minimal', ...LEVELS] };
  if (/^o(?:1|3|3-mini|4-mini)$/.test(model)) return { efforts: LEVELS };
  return undefined;
}

function claude(model: string): ModelReasoning | undefined {
  if (/^claude-(?:opus-5(?:-5)?|sonnet-5-5|haiku-5-5|(?:fable|mythos)-5(?:-[12])?)$/.test(model)) return { efforts: EXTENDED, format: 'claude-adaptive' };
  if (/^claude-(?:sonnet-5|opus-4-[78])$/.test(model)) return { efforts: NONE_EXTENDED, format: 'claude-adaptive' };
  if (/^claude-(?:opus|sonnet)-4-6$/.test(model)) return { efforts: ['none', ...LEVELS, 'max'], format: 'claude-adaptive' };
  if (model === 'claude-opus-4-5') return { efforts: ['none', ...LEVELS], format: 'claude-effort-budget' };
  if (/^claude-(?:sonnet-4-5|haiku-4-5|opus-4(?:-1)?|sonnet-4|3-7-sonnet)$/.test(model)) {
    return { efforts: ['none', ...LEVELS], format: 'claude-budget' };
  }
  return undefined;
}

function gemini(model: string, official = false): ModelReasoning | undefined {
  // Google's December 2026 redirects apply to these exact model IDs on its own API.
  if (official && /^gemini-2\.5-(?:pro|flash)$/.test(model)) return { efforts: LEVELS, format: 'gemini-level' };
  if (/^gemini-2\.5-(?:pro|flash(?:-lite)?)(?:-preview-\d{2}-\d{2})?$/.test(model)) {
    return { efforts: model.includes('-pro') ? LEVELS : ['none', ...LEVELS], format: 'gemini-budget' };
  }
  let efforts: readonly ReasoningEffort[];
  if (/^gemini-4-(?:neon|hydrogen)$/.test(model)) efforts = [...LEVELS, 'xhigh'];
  else if (/^gemini-(?:4-(?:carbon|argon)|3\.8-flash|3\.1-pro-preview(?:-customtools)?)$/.test(model)) efforts = LEVELS;
  else if (model === 'gemini-3-pro-preview') efforts = ['low', 'high'];
  else if (/^gemini-(?:3-flash-preview|3\.6-flash|3\.[15]-flash-lite(?:-preview)?)$/.test(model)) efforts = ['minimal', ...LEVELS];
  else return undefined;
  return { efforts, format: 'gemini-level' };
}

export function modelReasoning(connection: ModelConnection): ModelReasoning | undefined {
  const model = reasoningModelId(connection.model);
  const protocol = modelProtocolFor(connection);
  if (protocol === 'anthropic-messages') return claude(model);
  if (protocol === 'gemini-native') return gemini(model, /^https:\/\/generativelanguage\.googleapis\.com(?:\/|$)/.test(connection.baseUrl.trim()));
  const gateway = modelProviderForUrl(connection.baseUrl);
  let host: string;
  try { host = new URL(connection.baseUrl).hostname; } catch { return undefined; }
  const gpt = openAI(model);
  if (protocol === 'openai-responses') return gpt && { ...gpt, format: 'responses' };
  if (gpt && (gateway === 'aihubmix' || gateway === 'apimart' || host === 'api.openai.com' || connection.protocol === 'chat-completions')) return { ...gpt, format: 'effort' };
  if (gateway === 'aihubmix' && /^claude-/.test(model)) {
    const support = claude(model);
    if (support) return { efforts: support.efforts.filter(effort => effort !== 'max' && effort !== 'xhigh'), format: 'effort' };
  }
  if (gateway === 'aihubmix' || host === 'generativelanguage.googleapis.com') {
    const support = gemini(model, host === 'generativelanguage.googleapis.com');
    if (support) return { ...support, efforts: support.efforts.filter(effort => effort !== 'none'), format: 'effort' };
  }
  if (/^deepseek-(?:v4(?:\.1)?-(?:pro|flash)|flash)$/.test(model) &&
      (host === 'api.deepseek.com' || gateway === 'aihubmix' || gateway === 'apimart' || connection.protocol === 'chat-completions')) {
    return { efforts: ['none', 'low', 'high', 'max'], format: 'deepseek' };
  }
  if (/^deepseek-v3[.-]2(?:-exp)?$/.test(model) && (gateway || connection.protocol === 'chat-completions')) {
    return { efforts: ['none', 'high'], format: 'deepseek-mode' };
  }
  return undefined;
}

type SelectableModel = ModelConnection & { tulai?: import('./tulai.ts').TulaiTier };

// Hosted labels are public display names. Only the tier can advertise levels,
// even when its name happens to match a standalone model ID.
export function effortLevels(connection: SelectableModel): readonly ReasoningEffort[] {
  if (connection.tulai) return REASONING_EFFORTS.filter(level => connection.tulai!.chat.efforts?.includes(level));
  return modelReasoning(connection)?.efforts ?? [];
}

export function supportedEffort(connection: SelectableModel | undefined, effort: unknown) {
  return isReasoningEffort(effort) && connection && effortLevels(connection).includes(effort) ? effort : undefined;
}

export function reasoningParameters(connection: ModelConnection, effort: ReasoningEffort | undefined, hasTools: boolean) {
  let protocol = modelProtocolFor(connection);
  const support = modelReasoning(connection);
  let selected = effort && support?.efforts.includes(effort) ? effort : undefined;
  if (protocol === 'chat-completions' && support?.responsesForTools === 'always') protocol = 'openai-responses';
  if (protocol === 'chat-completions' && hasTools && support?.responsesForTools === 'when-thinking') {
    if (selected && selected !== 'none') protocol = 'openai-responses';
    else selected = 'none';
  }
  if (protocol === 'openai-responses') {
    const reasoning = { ...(selected && { effort: selected }), ...(selected !== 'none' && { summary: 'auto' }) };
    return { protocol, effort: selected, parameters: support ? { reasoning } : {} };
  }
  if (protocol === 'anthropic-messages') {
    if (selected === 'none') return { protocol, effort: selected, parameters: { max_tokens: 16000, thinking: { type: 'disabled' } } };
    if (support?.format === 'claude-adaptive') return { protocol, effort: selected, parameters: {
      max_tokens: 32000, thinking: { type: 'adaptive', display: 'summarized' }, ...(selected && { output_config: { effort: selected } }),
    } };
    const budgets: Partial<Record<ReasoningEffort, number>> = { low: 2048, medium: 8192, high: 16384 };
    const budget = selected ? budgets[selected] : undefined;
    return { protocol, effort: selected, parameters: { max_tokens: budget ? budget + 16000 : 16000,
      ...(budget && { thinking: { type: 'enabled', budget_tokens: budget }, ...(support?.format === 'claude-effort-budget' && { output_config: { effort: selected } }) }),
    } };
  }
  if (protocol === 'gemini-native') {
    const budgets: Partial<Record<ReasoningEffort, number>> = { none: 0, low: 1024, medium: 8192, high: 24576 };
    const thinkingConfig = support?.format === 'gemini-budget'
      ? { includeThoughts: selected !== 'none', ...(selected && { thinkingBudget: budgets[selected] }) }
      : { includeThoughts: true, ...(selected && { thinkingLevel: selected.toUpperCase() }) };
    return { protocol, effort: selected, parameters: support ? { generationConfig: { thinkingConfig } } : {} };
  }
  if (selected && (support?.format === 'deepseek' || support?.format === 'deepseek-mode')) {
    const thinking = { type: selected === 'none' ? 'disabled' : 'enabled' };
    return { protocol, effort: selected, parameters: { thinking, ...(support.format === 'deepseek' && selected !== 'none' && { reasoning_effort: selected }) } };
  }
  return { protocol, effort: selected, parameters: selected ? { reasoning_effort: selected } : {} };
}
