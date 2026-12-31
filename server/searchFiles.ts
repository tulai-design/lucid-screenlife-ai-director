import { PRODUCT_NAME, PUBLISHER_NAME, PUBLISHER_URL, REPOSITORY_URL, SUPPORT_PATH } from '../src/branding.ts';
import { STUDIO_DEMO_PATH } from '../src/director/stageApi.ts';
import { workHref } from '../src/portfolio/publication.ts';
import { catalogWorks, workKind, type PublicCatalog } from '../src/portfolio/works.ts';
import { DEMO_WORKSPACE, PRODUCT_INTRO, modifiedDate } from '../src/seo/pages.ts';
import { escapeMarkup } from '../src/seo/head.ts';
import { SIMULATOR_PATH, STAGES, simulatorPath } from '../src/stages/registry.ts';

export function isSearchFile(path: string) {
  return path === '/robots.txt' || path === '/sitemap.xml' || path === '/llms.txt';
}

export async function searchFile(path: string, origin: string, demoEnabled: boolean, readCatalog: () => Promise<PublicCatalog>) {
  if (path === '/robots.txt') return { status: 200, type: 'text/plain', content: robots(origin) };
  const catalog = await readCatalog().catch(() => undefined);
  if (!catalog) return { status: 503, type: 'text/plain', content: '作品集暂不可用' };
  return path === '/llms.txt'
    ? { status: 200, type: 'text/plain', content: readingGuide(origin, catalog, demoEnabled) }
    : { status: 200, type: 'application/xml', content: sitemap(origin, catalog, demoEnabled) };
}

export function robots(origin: string) {
  // Keep noindex documents crawlable so a crawler can read the directive.
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function sitemap(origin: string, catalog: PublicCatalog, demoEnabled: boolean) {
  const pages = ['/', SIMULATOR_PATH, ...STAGES.map(stage => simulatorPath(stage.id)), SUPPORT_PATH];
  if (demoEnabled) pages.push(STUDIO_DEMO_PATH, DEMO_WORKSPACE);
  function entry(path: string, lastmod?: string) {
    return `  <url><loc>${escapeMarkup(origin + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.map(path => entry(path)),
    ...catalogWorks(catalog).visible.map(work => entry(workHref(work.id), modifiedDate(work.updatedAt))),
    '</urlset>', '',
  ].join('\n');
}

// A short, curated reading guide for tools that request Markdown. The live
// catalog and titles supplied by publishers stay in the public pages.
export function readingGuide(origin: string, catalog: PublicCatalog, demoEnabled: boolean) {
  const { examples } = catalogWorks(catalog);
  return [
    `# ${PRODUCT_NAME}`, '', `> ${PRODUCT_INTRO}`, '',
    'Windows 7 舞台用聊天、窗口和鼠标动作讲故事。Galgame 舞台用背景、立绘和对白制作线性视觉小说。iPhone 和 macOS 仅供模拟体验。', '',
    '放映厅播放作者剪好的版本。想自己选择《夏末晴空》的剧情分支，请打开 Galgame 模拟器。', '',
    '## 在线观看与体验', '',
    `- [放映厅](${origin}/): 查看本站公开作品、简介和剧集。`,
    `- [模拟器](${origin}${SIMULATOR_PATH}): 在浏览器里自由体验舞台。`,
    ...STAGES.map(stage => `- [${stage.name} ${stage.category}](${origin}${simulatorPath(stage.id)}): ${stage.description}`),
    ...(demoEnabled ? [
      `- [15 秒引导](${origin}${STUDIO_DEMO_PATH}): 选择一个结局，观看短片。`,
      `- [导演台自由体验](${origin}${DEMO_WORKSPACE}): 免登录，使用预设内容，不调用真实 AI，刷新后重置。`,
    ] : []), '',
    ...(examples.length ? [
      '## 放映厅示例作品', '',
      ...examples.map(work => `- [${work.title}](${origin}${workHref(work.id)}): ${workKind(work, true)}。${work.description}`), '',
    ] : []),
    '## 创作与自建', '',
    `- [源代码与入门示例](${REPOSITORY_URL}): 学习编写 JSONL、使用 AI 剧组和导出 MP4。`,
    `- [Windows 7 剧本指令](${origin}/stories/jsonl-reference.md): 查询 JSONL 动作、参数和默认值。`,
    `- [Galgame 创作指南](${REPOSITORY_URL}/blob/main/docs/galgame.md): 编排对白、剪辑节奏和制作配音。`,
    `- [部署说明](${REPOSITORY_URL}/blob/main/docs/deployment.md): 自建导演台、发布作品与配置服务器导出。`,
    `- [支持与交流](${origin}${SUPPORT_PATH}): 反馈问题或加入创作者交流群。`,
    `- [${PUBLISHER_NAME}](${PUBLISHER_URL}): 入戏的开发团队。`, '',
  ].join('\n');
}
