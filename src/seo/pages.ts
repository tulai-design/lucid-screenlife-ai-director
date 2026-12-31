import { PRODUCT_NAME, PUBLISHER_NAME, PUBLISHER_URL, REPOSITORY_URL, STUDIO_NAME, SUPPORT_PATH } from '../branding.ts';
import { STUDIO_DEMO_PATH, STUDIO_PATH } from '../director/stageApi.ts';
import { STUDIO_LOGIN_PATH } from '../director/studioAuth.ts';
import { REPLAY_ID, REPLAY_PATH, workHref, type PublishedWork } from '../portfolio/publication.ts';
import type { RouteState } from '../portfolio/routes.ts';
import { BUNDLED_REPLAYS, workKind } from '../portfolio/works.ts';
import { BUNDLED_STORY_STAGE, SIMULATOR_PATH, STAGES, isStoryPlayback, resolveStage, simulatorPath } from '../stages/registry.ts';

export const DEMO_WORKSPACE = STUDIO_DEMO_PATH + STUDIO_PATH;
export const PRODUCT_INTRO = '入戏 · Lucid 是一款开源的屏幕电影与视觉小说创作工具。你可以和 AI 剧组一起写剧本，也可以直接编写 JSONL，在浏览器里剪辑并导出 MP4。';
const BRAND_IMAGE = '/brand/lucid-share.jpg';
const BRAND_ALT = '入戏 · Lucid，写下故事，让屏幕入戏。';
const siteName = (name: string) => `${name} · ${PRODUCT_NAME}`;

type Entity = Record<string, unknown>;

export interface PageInfo {
  title: string;
  // Only a public, canonical page can supply a URL and structured data.
  url?: string;
  description?: string;
  image?: string;
  imageAlt?: string;
  schema?: Entity;
  status?: 404 | 503;
}

function page(origin: string, path: string, title: string, description: string, options: {
  image?: string;
  imageAlt?: string;
  mainEntity?: Entity;
  collection?: boolean;
} = {}): PageInfo {
  const url = origin + path;
  const image = origin + (options.image || BRAND_IMAGE);
  const site = { '@id': origin + '/#website' };
  const graph: Entity[] = [{
    '@type': options.collection ? 'CollectionPage' : 'WebPage', '@id': url + '#page',
    url, name: title, inLanguage: 'zh-CN', description, image, isPartOf: site, mainEntity: options.mainEntity,
  }];
  if (path === '/') {
    const software = { '@id': origin + '/#lucid' };
    graph.push(
      { '@type': 'WebSite', ...site, name: PRODUCT_NAME, alternateName: STUDIO_NAME, url, inLanguage: 'zh-CN', about: software },
      { '@type': 'WebApplication', ...software, name: PRODUCT_NAME, description: PRODUCT_INTRO,
        applicationCategory: 'MultimediaApplication', operatingSystem: 'Web', sameAs: REPOSITORY_URL,
        image, publisher: { '@type': 'Organization', name: PUBLISHER_NAME, url: PUBLISHER_URL } },
    );
  }
  return { title, url, description, image, imageAlt: options.imageAlt ?? BRAND_ALT,
    schema: { '@context': 'https://schema.org', '@graph': graph } };
}

function itemList(items: { name: string; url: string }[]) {
  if (!items.length) return undefined;
  return { '@type': 'ItemList', itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, ...item })) };
}

export function modifiedDate(timestamp: number) {
  const date = new Date(timestamp);
  return timestamp > 0 && Number.isFinite(date.valueOf()) ? date.toISOString() : undefined;
}

function excerpt(text: string) {
  const chars = Array.from(text.trim().replace(/\s+/g, ' '));
  return chars.length > 140 ? chars.slice(0, 139).join('') + '…' : chars.join('');
}

function workPage(origin: string, work: PublishedWork, episodeId?: string) {
  const series = work.episodes.length > 1;
  const episode = series ? work.episodes.find(item => item.id === episodeId) : undefined;
  const name = episode ? `${work.title} 第 ${episode.number} 集 · ${episode.title}` : work.title;
  const kind = workKind(work, true);
  const description = work.description || work.episodes[0]?.description || `在入戏放映厅观看${work.genre ?? ''}${kind}《${work.title}》，共 ${work.episodes.length} 集。`;
  const path = workHref(work.id);
  return page(origin, path, siteName(`${name}｜${work.genre ?? ''}${kind}`), excerpt(episode?.description || description), {
    image: episode?.coverUrl || work.coverUrl, imageAlt: `《${name}》封面`,
    mainEntity: {
      '@type': series ? 'CreativeWorkSeries' : 'CreativeWork',
      '@id': origin + path + '#work', url: origin + path, name: work.title, description,
      genre: work.genre, image: origin + work.coverUrl, dateModified: modifiedDate(work.updatedAt),
      hasPart: series ? work.episodes.map(ep => ({
        '@type': 'Episode', name: ep.title, episodeNumber: ep.number, description: ep.description || undefined,
        url: origin + workHref(work.id, ep.id), image: origin + ep.coverUrl,
      })) : undefined,
    },
  });
}

export function portfolioPage(origin: string, route: RouteState, visible: PublishedWork[], work?: PublishedWork): PageInfo {
  if (route.unavailable) return { title: siteName('页面未找到'), status: 404 };
  if (route.workId) {
    if (!work) return { title: siteName('未找到这部作品'), status: 404 };
    if (!visible.some(item => item.id === work.id)) return { title: siteName(work.title) };
    return workPage(origin, work, route.episodeId);
  }
  switch (route.tab) {
    case 'history': return { title: siteName('继续观看') };
    case 'watchlist': return { title: siteName('我的片单') };
    case 'simulator':
      return page(origin, SIMULATOR_PATH, siteName('在线模拟器｜Windows 7、Galgame、iPhone 与 macOS'),
        '在浏览器里体验 Windows 7 桌面、互动视觉小说《夏末晴空》、iPhone 16 和 macOS Tahoe 26。导演台支持用 Windows 7 和 Galgame 制作剧集。', {
          collection: true,
          mainEntity: itemList(STAGES.map(stage => ({ name: stage.name, url: origin + simulatorPath(stage.id) }))),
        });
    default:
      return page(origin, '/', `${PRODUCT_NAME}｜开源 AI 导演台与屏幕电影、视觉小说放映厅`, PRODUCT_INTRO, {
        collection: true,
        mainEntity: itemList(visible.map(item => ({ name: item.title, url: origin + workHref(item.id) }))),
      });
  }
}

// Routes outside the client-side cinema navigation. Never include request
// parameters, workspace identifiers or playback URLs in a public document.
export function standalonePage(origin: string, path: string, params: URLSearchParams, demoEnabled: boolean): PageInfo | undefined {
  if (path === STUDIO_PATH || path.startsWith(STUDIO_PATH + '/')) {
    return { title: path === STUDIO_LOGIN_PATH ? siteName('登录') : `${PRODUCT_NAME} · 导演台` };
  }
  if (path === '/stage' || path.startsWith('/stage/')) {
    return resolveStage(path, params) ? { title: siteName('舞台') } : { title: siteName('未找到舞台'), status: 404 };
  }
  if (path.startsWith(REPLAY_PATH + '/')) {
    const id = path.slice(REPLAY_PATH.length + 1);
    return REPLAY_ID.test(id) || BUNDLED_REPLAYS.has(id)
      ? { title: siteName('作品回放') } : { title: siteName('未找到回放'), status: 404 };
  }
  if ((path === SIMULATOR_PATH && isStoryPlayback(params)) ||
      (path === simulatorPath(BUNDLED_STORY_STAGE.id) && params.get('story') && params.get('autoplay') === '1')) {
    return { title: siteName('作品回放') };
  }
  if (path === SUPPORT_PATH) {
    return page(origin, path, siteName('支持与交流'), '查看入戏的 GitHub 开源仓库、反馈问题、赞助开发，或加入图来设计工作室的飞书群交流创作。');
  }
  if (path === STUDIO_DEMO_PATH || path.startsWith(STUDIO_DEMO_PATH + '/')) {
    if (!demoEnabled) return { title: PRODUCT_NAME };
    if (path === STUDIO_DEMO_PATH) return page(origin, path, siteName('AI 导演台体验｜15 秒视觉小说'),
      '免登录体验《循环第 17 次的告白》。发送预设灵感，选一个结局，观看 15 秒的视觉小说。体验版不调用真实 AI，刷新后重置。');
    if (path === DEMO_WORKSPACE) return page(origin, path, siteName('免登录体验 AI 导演台'),
      '跟着示例剧组拍《循环第 17 次的告白》，从确认原稿、美术和声音到对比两版粗剪。使用预设素材和回复，不调用真实 AI，刷新后重置。');
    if (path.startsWith(DEMO_WORKSPACE + '/')) return { title: siteName('导演台体验') };
    return { title: siteName('页面未找到'), status: 404 };
  }
  const stage = STAGES.find(item => simulatorPath(item.id) === path);
  if (!stage) return;
  const novel = stage.id === 'galgame';
  const name = novel ? '《夏末晴空》互动视觉小说｜Galgame' : `${stage.name} 在线${stage.category}`;
  const description = novel
    ? '在浏览器里游玩《夏末晴空》互动版。分班前一天，你要把信递给夏澄吗？可以选择剧情分支、回退和本地存档。放映厅提供剪辑好的线性版本。'
    : `${stage.description}在浏览器中体验 ${stage.name} ${stage.category}。`;
  return page(origin, path, siteName(name), description, {
    image: stage.cover, imageAlt: `${stage.name} ${stage.category}预览`,
    mainEntity: { '@type': 'WebApplication', name, description, url: origin + path, image: origin + stage.cover },
  });
}
