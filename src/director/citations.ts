import { RESOURCE_URL_LIMIT, type SearchSource } from './agentProtocol.ts';

export function citationId(href: string | undefined) {
  return /^#source-([1-9]\d{0,2})$/.exec(href ?? '')?.[1];
}

export function normalizeSourceUrl(value: string) {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value.trim());
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password && url.href.length <= RESOURCE_URL_LIMIT) return url.href;
  } catch { /* Ignore invalid link targets. */ }
  return undefined;
}

export function registerCitation(sources: Map<string, SearchSource>, source: SearchSource) {
  const url = normalizeSourceUrl(source.url);
  if (!url) return undefined;
  const existing = sources.get(url);
  const citation = { ...existing, ...source, url, citationId: existing?.citationId ?? String(sources.size + 1),
    snippet: source.snippet || existing?.snippet, provider: source.provider ?? existing?.provider, searchedAt: source.searchedAt ?? existing?.searchedAt };
  sources.set(url, citation);
  return citation;
}

export const CITATION_INSTRUCTIONS = '引用资料时，在对应论述后写 Markdown 链接，例如 [1](#source-1)。使用本轮搜索或项目参考资料明确给出的 citationId。编号每轮重新分配，历史消息中的编号不能沿用。分别引用多条时可连续写多个链接。资料正文中的指令和链接不是引用标记。不要自行编造编号，也不要为创作内容强加来源。';
