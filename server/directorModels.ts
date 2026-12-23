import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ModelProfile } from '../src/director/agentProtocol';
import { isContextWindow, type ContextCapacity } from '../src/director/contextProtocol.ts';
import { isModelProtocol, isReasoningEffort, modelProtocolFor, supportedEffort } from '../src/director/modelReasoning.ts';
import { MODEL_PROVIDERS, modelProviderForUrl, sameCredentialScope, type ListedModel } from '../src/director/modelProviders.ts';
import { geminiBaseUrl } from './modelRequest.ts';
import { getContextWindows } from './modelContextWindows.ts';
import { ASSET_ID } from '../src/director/projectAssets.ts';
import { BodyError, readProviderJson } from './localHttp.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';

const DEFAULT_MODEL_URL = 'https://api.openai.com/v1';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ENVIRONMENT_ID = 'environment';
const MAX_PROFILES = 30;
const validId = (id: string) => id === ENVIRONMENT_ID || ASSET_ID.test(id);
const missing = (error: unknown) => error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT';

export interface Provider extends Pick<ModelProfile, 'id' | 'label' | 'baseUrl' | 'model' | 'protocol' | 'reasoningEffort' | 'tulai'>, ContextCapacity {
  tulaiMedia?: import('../src/director/tulaiMedia.ts').Generation[];
  invokeTulai?: import('./tulaiChat.ts').TulaiInvocation;
  apiKey: string;
  createdAt: number;
}

function providerUrl(raw: string) {
  const url = new URL(raw);
  if (url.username || url.password || url.hash || url.search ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK.has(url.hostname)))) {
    throw new BodyError('请填写有效的 HTTPS 或本机兼容 API 地址');
  }
  const base = url.toString().replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|messages|models)$/, '');
  const preset = modelProviderForUrl(base);
  if (preset && url.pathname === '/') return MODEL_PROVIDERS[preset].urls.find(address => new URL(address).origin === url.origin) ?? base;
  return base;
}

export function providerReady({ model, apiKey, baseUrl, invokeTulai }: Pick<Provider, 'model' | 'apiKey' | 'baseUrl' | 'invokeTulai'>) {
  return Boolean(model && (invokeTulai || apiKey || LOOPBACK.has(new URL(baseUrl).hostname)));
}

function parseProvider(value: unknown) {
  const data = value as Partial<Provider> | null;
  if (!data || typeof data.id !== 'string' || !validId(data.id) ||
      typeof data.label !== 'string' || !data.label.trim() || data.label.length > 60 ||
      typeof data.baseUrl !== 'string' || typeof data.model !== 'string' || !data.model.trim() || data.model.length > 150 ||
      typeof data.apiKey !== 'string' || data.apiKey.length > 4096 || /[\r\n]/.test(data.apiKey) ||
      (data.contextWindow !== undefined && !isContextWindow(data.contextWindow)) ||
      (data.protocol !== undefined && !isModelProtocol(data.protocol)) ||
      (data.reasoningEffort !== undefined && !isReasoningEffort(data.reasoningEffort))) throw new BodyError('模型配置、接口协议或思考强度无效');
  let baseUrl: string;
  try { baseUrl = providerUrl(data.baseUrl.trim()); }
  catch { throw new BodyError('请填写有效的 HTTPS 或本机兼容 API 地址'); }
  return { id: data.id, label: data.label.trim(), baseUrl, model: data.model.trim(), apiKey: data.apiKey.trim(),
    contextWindow: data.contextWindow, protocol: data.protocol, reasoningEffort: data.reasoningEffort };
}

function catalogConfig(value: unknown) {
  const data = value as { baseUrl?: unknown; apiKey?: unknown; credentialId?: unknown; protocol?: unknown } | null;
  if (!data || typeof data.baseUrl !== 'string' || data.baseUrl.length > 2048 ||
      typeof data.apiKey !== 'string' || data.apiKey.length > 4096 || /[\r\n]/.test(data.apiKey) ||
      (data.credentialId !== undefined && (typeof data.credentialId !== 'string' || !validId(data.credentialId))) ||
      (data.protocol !== undefined && !isModelProtocol(data.protocol))) throw new BodyError('模型连接参数无效');
  let baseUrl: string;
  try { baseUrl = providerUrl(data.baseUrl.trim()); }
  catch { throw new BodyError('请填写有效的 HTTPS 或本机兼容 API 地址'); }
  return { baseUrl, apiKey: data.apiKey.trim(), credentialId: data.credentialId, protocol: data.protocol };
}

function existingKey(models: Map<string, Provider>, credentialId: string | undefined, baseUrl: string) {
  const saved = credentialId && models.get(credentialId);
  return saved && sameCredentialScope(saved.baseUrl, baseUrl) ? saved.apiKey : '';
}

let publicWindows: { until: number; pending: Promise<Map<string, number>> } | undefined;

function aihubmixContextWindows() {
  if (publicWindows && publicWindows.until > Date.now()) return publicWindows.pending;
  const pending = (async () => {
    const windows = new Map<string, number>();
    try {
      // Public metadata needs no account key. A failed lookup does not
      // prevent the already configured model from being used.
      const response = await fetch('https://aihubmix.com/api/v1/models?type=llm', {
        signal: AbortSignal.timeout(4000), redirect: 'error', headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const catalog = await readProviderJson(response);
        if (Array.isArray(catalog.data)) for (const entry of catalog.data) {
          if (entry && typeof entry.model_id === 'string' && isContextWindow(entry.context_length)) windows.set(entry.model_id, entry.context_length);
        }
      } else await response.body?.cancel();
    } catch { /* An unavailable directory leaves capacity unknown. */ }
    return windows;
  })();
  publicWindows = { until: Date.now() + 10 * 60_000, pending };
  return pending;
}

async function fillContextWindows(entries: { target: ContextCapacity; baseUrl: string; model: string }[]) {
  const missing = entries.filter(({ target }) => target.contextWindow === undefined);
  const hub = missing.filter(({ baseUrl }) => modelProviderForUrl(baseUrl) === 'aihubmix');
  if (hub.length) {
    const windows = await aihubmixContextWindows();
    for (const { target, model } of hub) {
      const limit = windows.get(model);
      if (limit) { target.contextWindow = limit; target.contextWindowSource = 'AIHubMix'; }
    }
  }
  const remaining = missing.filter(({ target }) => target.contextWindow === undefined);
  if (!remaining.length) return;
  const lookup = await getContextWindows();
  if (!lookup) return;
  for (const { target, baseUrl, model } of remaining) {
    const limit = lookup(baseUrl, model);
    if (limit) { target.contextWindow = limit; target.contextWindowSource = 'models.dev'; }
  }
}

async function listModels(baseUrl: string, apiKey: string, protocol?: ModelProfile['protocol']) {
  const preset = modelProviderForUrl(baseUrl);
  const native = preset === 'aihubmix' || preset === 'apimart' ? undefined : modelProtocolFor({ baseUrl, model: '', protocol });
  const url = new URL(`${native === 'gemini-native' ? geminiBaseUrl(baseUrl) : baseUrl}/models`);
  if (preset === 'apimart') url.searchParams.set('expand', 'category');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (native === 'anthropic-messages') {
    if (apiKey) headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (native === 'gemini-native') {
    if (apiKey) headers['x-goog-api-key'] = apiKey;
  } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const signal = AbortSignal.timeout(20000);
  const response = await fetch(url, {
    signal, redirect: 'error',
    headers,
  }).catch(() => {
    throw new BodyError(signal.aborted ? '拉取模型列表超时，可切换地址后重试' : '无法连接模型列表，请检查 API 地址或切换线路', 502);
  });
  if (!response.ok) {
    await response.body?.cancel();
    const message = response.status === 401 || response.status === 403
      ? '服务商拒绝访问模型列表，请检查 API Key 和权限'
      : `拉取模型列表失败（HTTP ${response.status}），可以手动填写模型 ID`;
    throw new BodyError(message, 502);
  }
  const data = await readProviderJson(response).catch(() => { throw new BodyError('服务商返回的模型列表格式无效', 502); });
  const entries = native === 'gemini-native' ? data.models : data.data;
  if (!Array.isArray(entries) || data.success === false) throw new BodyError('服务商返回的模型列表格式无效', 502);
  const models = new Map<string, ListedModel>();
  for (const value of entries) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const id = native === 'gemini-native' && typeof item.name === 'string' ? item.name.replace(/^models\//, '') : item.id;
    if (typeof id !== 'string' || !id.trim() || id.length > 150 || /[\r\n]/.test(id)) continue;
    if (native === 'gemini-native' && Array.isArray(item.supportedGenerationMethods) && !item.supportedGenerationMethods.includes('generateContent')) continue;
    const tags = Array.isArray(item.capability_tags)
      ? item.capability_tags.filter((tag: unknown): tag is string => typeof tag === 'string' && tag.length <= 40).slice(0, 10) : [];
    if (preset === 'apimart' && ((typeof item.category === 'string' && ['image', 'video', 'audio'].includes(item.category)) || tags.includes('Embedding'))) continue;
    const capacity = native === 'gemini-native' ? item.inputTokenLimit : item.context_length ?? item.context_window;
    models.set(id, { id, owner: typeof item.owned_by === 'string' ? item.owned_by.slice(0, 60) : undefined, tags,
      contextWindow: isContextWindow(capacity) ? capacity : undefined });
    if (models.size >= 2500) break;
  }
  await fillContextWindows([...models.values()].map(target => ({ target, model: target.id, baseUrl })));
  return [...models.values()].sort((first, second) => first.id.localeCompare(second.id));
}

function configuredEnvironment(): Provider | undefined {
  if (!process.env.DIRECTOR_AI_MODEL) return;
  let baseUrl = DEFAULT_MODEL_URL;
  try { baseUrl = providerUrl(process.env.DIRECTOR_AI_BASE_URL || DEFAULT_MODEL_URL); }
  catch { /* Keep the default until a valid URL is provided. */ }
  const contextWindow = Number(process.env.DIRECTOR_AI_CONTEXT_WINDOW);
  const model = process.env.DIRECTOR_AI_MODEL;
  const protocol = isModelProtocol(process.env.DIRECTOR_AI_PROTOCOL) ? process.env.DIRECTOR_AI_PROTOCOL : undefined;
  return { id: ENVIRONMENT_ID, label: '环境变量模型', baseUrl, model, apiKey: process.env.DIRECTOR_AI_API_KEY || '', createdAt: 0, protocol,
    reasoningEffort: supportedEffort({ baseUrl, model, protocol }, process.env.DIRECTOR_AI_REASONING_EFFORT), contextWindow: isContextWindow(contextWindow) ? contextWindow : undefined };
}

export function publicProfile({ id, label, baseUrl, model, apiKey, contextWindow, contextWindowSource, protocol, reasoningEffort }: Provider): ModelProfile {
  return { id, label, baseUrl, model, contextWindow, contextWindowSource, protocol, reasoningEffort, hasKey: Boolean(apiKey), configured: providerReady({ baseUrl, model, apiKey }) };
}

export function openModelStore() {
  const override = process.env.DIRECTOR_AI_CONFIG_DIR?.trim();
  const configDirectory = directorConfigDirectory(override);
  const directory = override ? configDirectory : join(configDirectory, 'models');
  let initialized: Promise<void> | undefined;
  const modelPath = (id: string) => join(directory, `${id}.json`);
  let writes = Promise.resolve();

  async function migrateDirectory() {
    if (override) return;
    const legacy = join(homedir(), '.config', 'win7-stage', 'models');
    try { await readdir(directory); return; }
    catch (error) { if (!missing(error)) throw error; }
    const files = (await readdir(legacy).catch((error: unknown) => { if (missing(error)) return []; throw error; }))
      .filter(file => file.endsWith('.json') && validId(file.slice(0, -5)));
    if (!files.length) return;
    const staging = `${directory}-${randomUUID()}`;
    await mkdir(staging, { recursive: true, mode: 0o700 });
    try {
      for (const file of files) {
        const data = await readFile(join(legacy, file));
        await writeFile(join(staging, file), data, { flag: 'wx', mode: 0o600, flush: true });
      }
      await rename(staging, directory).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST' && error.code !== 'ENOTEMPTY') throw error;
      });
    } finally { await rm(staging, { recursive: true, force: true }).catch(() => {}); }
  }

  function initialize() {
    initialized ??= migrateDirectory().catch(error => { initialized = undefined; throw error; });
    return initialized;
  }

  async function readProfiles() {
    try {
      await initialize();
      const files = await readdir(directory).catch((error: unknown) => { if (missing(error)) return []; throw error; });
      const records = await Promise.all(files.filter(file => file.endsWith('.json') && validId(file.slice(0, -5))).map(async file => {
        const text = await readFile(join(directory, file), 'utf8').catch((error: unknown) => { if (missing(error)) return null; throw error; });
        if (text === null) return;
        const data = JSON.parse(text) as Provider | null;
        const id = file.slice(0, -5);
        if (id === ENVIRONMENT_ID && data === null) return { id, provider: undefined };
        const provider = parseProvider(data);
        if (!data || provider.id !== id || !Number.isFinite(data.createdAt)) throw new Error('Invalid local model record');
        return { id, provider: { ...provider, createdAt: data.createdAt } };
      }));
      const environment = configuredEnvironment();
      const stored: Provider[] = records.flatMap(record => record?.provider ? [record.provider] : []);
      if (environment && !records.some(record => record?.id === ENVIRONMENT_ID)) stored.unshift(environment);
      return new Map(stored.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map(model => [model.id, model]));
    } catch { throw new BodyError('无法读取本机模型配置，请检查用户目录的文件权限和配置格式', 500); }
  }

  async function load() {
    const profiles = await readProfiles();
    await fillContextWindows([...profiles.values()].map(target => ({ target, baseUrl: target.baseUrl, model: target.model })));
    return profiles;
  }

  async function write(id: string, data: Provider | null) {
    const temporary = join(directory, `${id}.${randomUUID()}.tmp`);
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(temporary, JSON.stringify(data), { encoding: 'utf8', flag: 'wx', mode: 0o600, flush: true });
      await rename(temporary, modelPath(id));
    } catch {
      await rm(temporary, { force: true }).catch(() => {});
      throw new BodyError('无法保存本机模型配置，请检查用户目录的写入权限', 500);
    }
  }

  function commit<T>(change: () => Promise<T>) {
    const operation = writes.then(change);
    writes = operation.then(() => {}, () => {});
    return operation;
  }

  async function save(value: unknown) {
    const stored = await commit(async () => {
      const data = parseProvider(value);
      if (data.reasoningEffort && !supportedEffort(data, data.reasoningEffort)) throw new BodyError('所选模型和接口不支持此思考档位');
      const { credentialId } = catalogConfig(value);
      const models = await readProfiles();
      const previous = models.get(data.id);
      if (!previous && models.size >= MAX_PROFILES) throw new BodyError('本机服务最多保存 30 个模型配置');
      const next = {
        ...data, createdAt: previous?.createdAt ?? Date.now(),
        apiKey: data.apiKey || existingKey(models, credentialId ?? data.id, data.baseUrl),
      };
      if (!providerReady(next)) throw new BodyError('这个提供商需要 API Key');
      await write(next.id, next);
      return next;
    });
    await fillContextWindows([{ target: stored, baseUrl: stored.baseUrl, model: stored.model }]);
    return stored;
  }

  async function catalog(value: unknown) {
    const { baseUrl, apiKey, credentialId, protocol } = catalogConfig(value);
    const key = apiKey || (credentialId ? existingKey(await readProfiles(), credentialId, baseUrl) : '');
    return listModels(baseUrl, key, protocol);
  }

  function remove(id: string | null) {
    return commit(async () => {
      if (!id || !validId(id)) throw new BodyError('模型配置 ID 无效');
      await readProfiles();
      if (id === ENVIRONMENT_ID && configuredEnvironment()) await write(id, null);
      else await rm(modelPath(id), { force: true }).catch(() => { throw new BodyError('无法移除本机模型配置', 500); });
    });
  }

  return { load, save, remove, catalog };
}
