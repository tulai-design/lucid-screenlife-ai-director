import { fishKey } from './fishAudio.ts';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MODEL_PROVIDERS } from '../src/director/modelProviders';
import {
  DEFAULT_AGENT_TIMING, DEFAULT_IMAGE_OPTIONS, SEARCH_SERVICES, isAgentTiming, isDirectorTool, isImageOptions, isSearchService,
  type AgentTiming, type DirectorToolId, type ImageOptions, type SearchService, type ToolSettings,
} from '../src/director/capabilities';
import { BodyError } from './localHttp';
import { directorConfigDirectory } from './directorConfigDirectory';

const SEARCH_URLS: Record<SearchService, string> = {
  tavily: 'https://api.tavily.com',
  firecrawl: 'https://api.firecrawl.dev',
  searxng: '',
  brave: 'https://api.search.brave.com',
};

export interface SearchConnection { baseUrl: string; apiKey: string }
export interface ToolConfig {
  localOnly?: boolean;
  tulaiMedia?: ToolSettings['tulaiMedia'];
  fishKey?: string;
  disabled: DirectorToolId[];
  searchService: SearchService;
  search: Record<SearchService, SearchConnection>;
  image: ImageOptions & { apiKey: string; baseUrl: string };
  agentTiming: AgentTiming;
}

function defaults(): ToolConfig {
  return {
    disabled: [], searchService: 'tavily',
    search: Object.fromEntries(SEARCH_SERVICES.map(service => [service, { baseUrl: SEARCH_URLS[service], apiKey: '' }])) as ToolConfig['search'],
    image: { ...DEFAULT_IMAGE_OPTIONS, apiKey: '', baseUrl: MODEL_PROVIDERS.apimart.urls[0] },
    agentTiming: { ...DEFAULT_AGENT_TIMING },
  };
}

export function localTools(): ToolConfig {
  const config = defaults();
  config.localOnly = true;
  config.disabled = ['web_search', 'generate_image', 'generate_speech', 'generate_media', 'manage_custom_voice',
    'estimate_media_cost', 'inspect_media_generation', 'set_publication_artwork',
    'export_mp4', 'export_wav', 'prepare_episode_publication'];
  for (const service of SEARCH_SERVICES) config.search[service].baseUrl = '';
  config.image.baseUrl = '';
  return config;
}

export function loopbackUrl(url: URL) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

function searchUrl(service: SearchService, value: string) {
  if (!value.trim()) return SEARCH_URLS[service];
  try {
    const url = new URL(value.trim());
    if (url.username || url.password || url.hash || url.search || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopbackUrl(url)))) throw new Error();
    const suffix = service === 'firecrawl' ? /\/v2$/ : service === 'brave' ? /\/res\/v1(?:\/web)?$/ : /\/$/;
    return url.href.replace(/\/+$/, '').replace(/\/search$/, '').replace(suffix, '');
  } catch { throw new BodyError('请填写 HTTPS 或本机 HTTP 服务地址'); }
}

export function publicTools(settings: ToolConfig): ToolSettings {
  const search = Object.fromEntries(SEARCH_SERVICES.map(service => {
    const { baseUrl, apiKey } = settings.search[service];
    return [service, { baseUrl, hasKey: Boolean(apiKey), configured: Boolean(baseUrl && (service === 'searxng' || apiKey || loopbackUrl(new URL(baseUrl)))) }];
  })) as ToolSettings['search'];
  const { apiKey, ...options } = settings.image;
  return {
    fish: { configured: !!fishKey(settings), hasKey: !!settings.fishKey, environment: !settings.localOnly && !!process.env.FISH_API_KEY?.trim() },
    ...(settings.localOnly && settings.tulaiMedia ? { tulaiMedia: settings.tulaiMedia } : {}),
    disabled: settings.disabled, searchService: settings.searchService, search,
    image: { ...options, hasKey: Boolean(apiKey), configured: Boolean(apiKey) }, agentTiming: settings.agentTiming,
  };
}

function changeKey(value: unknown, clear: unknown, previous: string) {
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n]/.test(value) || (clear !== undefined && typeof clear !== 'boolean')) {
    throw new BodyError('API Key 无效');
  }
  return clear ? '' : value.trim() || previous;
}

export function openToolStore() {
  const directory = directorConfigDirectory();
  const path = join(directory, 'tool-settings.json');
  let writes = Promise.resolve();

  async function load(): Promise<ToolConfig> {
    try {
      const data = JSON.parse(await readFile(path, 'utf8')) as Omit<ToolConfig, 'agentTiming'> & { agentTiming?: unknown };
      if (!data || (data.fishKey !== undefined && typeof data.fishKey !== 'string') || !Array.isArray(data.disabled) || !data.disabled.every(isDirectorTool) || !isSearchService(data.searchService) ||
          !isImageOptions(data.image) || typeof data.image.apiKey !== 'string' || !MODEL_PROVIDERS.apimart.urls.some(url => url === data.image.baseUrl) ||
          !SEARCH_SERVICES.every(id => typeof data.search?.[id]?.baseUrl === 'string' && typeof data.search[id].apiKey === 'string')) {
        throw new Error('Invalid tool settings');
      }
      for (const id of SEARCH_SERVICES) data.search[id].baseUrl = searchUrl(id, data.search[id].baseUrl);
      const agentTiming = data.agentTiming === undefined ? { ...DEFAULT_AGENT_TIMING } : data.agentTiming;
      if (!isAgentTiming(agentTiming)) throw new Error('Invalid agent timing settings');
      return { ...data, agentTiming };
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return defaults();
      throw new BodyError('无法读取本机工具配置，请检查文件格式和权限', 500);
    }
  }

  async function write(settings: ToolConfig) {
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(temporary, JSON.stringify(settings), { encoding: 'utf8', flag: 'wx', mode: 0o600, flush: true });
      await rename(temporary, path);
    } catch {
      await rm(temporary, { force: true }).catch(() => {});
      throw new BodyError('无法保存本机工具配置，请检查写入权限', 500);
    }
  }

  function save(value: unknown) {
    const operation = writes.then(async () => {
      const settings = await load();
      const change = value as Record<string, unknown> | null;
      if (change?.type === 'toggle' && isDirectorTool(change.tool) && typeof change.enabled === 'boolean') {
        settings.disabled = settings.disabled.filter(id => id !== change.tool);
        if (!change.enabled) settings.disabled.push(change.tool);
      } else if (change?.type === 'search-service' && isSearchService(change.service)) {
        settings.searchService = change.service;
      } else if (change?.type === 'search-config' && isSearchService(change.service) &&
          (change.baseUrl === undefined || (typeof change.baseUrl === 'string' && change.baseUrl.length <= 2048))) {
        const previous = settings.search[change.service];
        const baseUrl = searchUrl(change.service, change.baseUrl ?? previous.baseUrl);
        const apiKey = changeKey(change.apiKey, change.clearKey, baseUrl === previous.baseUrl ? previous.apiKey : '');
        settings.search[change.service] = { baseUrl, apiKey };
      } else if (change?.type === 'image-config' && isImageOptions(change.options) && typeof change.baseUrl === 'string' &&
          MODEL_PROVIDERS.apimart.urls.some(url => url === change.baseUrl)) {
        const { model, version, resolution } = change.options;
        settings.image = { model, version, resolution, baseUrl: change.baseUrl, apiKey: changeKey(change.apiKey, change.clearKey, settings.image.apiKey) };
      } else if (change?.type === 'fish-config') {
        settings.fishKey = changeKey(change.apiKey, change.clearKey, settings.fishKey ?? '');
      } else if (change?.type === 'agent-timing') {
        if (!isAgentTiming(change.timing)) throw new BodyError('请按允许范围填写运行时限，时长须为整数');
        const { modelIdleSeconds, memberMaxMinutes, roundMaxMinutes } = change.timing;
        settings.agentTiming = { modelIdleSeconds, memberMaxMinutes, roundMaxMinutes };
      } else {
        throw new BodyError('工具配置无效');
      }
      await write(settings);
      return publicTools(settings);
    });
    writes = operation.then(() => {}, () => {});
    return operation;
  }

  return { load, save };
}
