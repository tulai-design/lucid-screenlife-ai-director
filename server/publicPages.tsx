import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import type { Manifest } from 'vite';
import { PRODUCT_NAME, SUPPORT_PATH } from '../src/branding';
import { STUDIO_DEMO_PATH } from '../src/director/stageApi';
import Portfolio from '../src/portfolio/Portfolio';
import { parseRoute, type PortfolioSnapshot } from '../src/portfolio/routes';
import { catalogWorks, type PublicCatalog } from '../src/portfolio/works';
import { escapeMarkup, renderHead, scriptJson } from '../src/seo/head';
import { DEMO_WORKSPACE, portfolioPage, standalonePage, type PageInfo } from '../src/seo/pages';
import StudioDemo from '../src/studio/StudioDemo';
import SupportPage from '../src/support/SupportPage';

const entries = {
  cinema: 'src/portfolio/Portfolio.tsx',
  support: 'src/support/SupportPage.tsx',
  demo: 'src/studio/StudioDemo.tsx',
};

// Load the exact same CSS as the lazy client entry, before the first paint.
// Traverse static imports only. A preview must never pull in the Studio shell.
function assets(manifest: Manifest, entry: string) {
  const seen = new Set<string>();
  const styles = new Set<string>();
  function collect(key: string) {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    for (const dependency of chunk.imports ?? []) collect(dependency);
    for (const file of chunk.css ?? []) styles.add(file);
  }
  collect(entry);
  return [
    ...Array.from(styles, file => `<link rel="stylesheet" crossorigin href="/${escapeMarkup(file)}">`),
    `<link rel="modulepreload" crossorigin href="/${escapeMarkup(manifest[entry].file)}">`,
  ].join('\n    ');
}

export function publicPages(template: string, manifest: Manifest) {
  const resources = Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, assets(manifest, entry)]));
  const head = /<!--page-head-->[\s\S]*?<!--\/page-head-->/;
  const root = '<div id="root"></div>';
  if (!head.test(template) || !template.includes(root)) throw new Error('Missing public page template markers');

  function document(info: PageInfo, view?: keyof typeof entries, body = '', snapshot?: PortfolioSnapshot) {
    const tags = renderHead(info) + (view ? '\n    ' + resources[view] : '');
    const content = view ? `<div id="root" data-rendered="${view}">${body}</div>` : root + body;
    const data = snapshot ? `<script id="lucid-catalog" type="application/json">${scriptJson(snapshot)}</script>` : '';
    // A single replacement pass prevents titles or descriptions from acting
    // as template markers or string replacement patterns.
    const html = template.replace(/<!--page-head-->[\s\S]*?<!--\/page-head-->|<div id="root"><\/div>/g,
      marker => marker === root ? content + data : tags);
    return { html, status: info.status ?? 200, indexable: Boolean(info.url) };
  }

  return async (url: URL, demoEnabled: boolean, catalog: () => Promise<PublicCatalog>) => {
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const info = standalonePage(url.origin, path, url.searchParams, demoEnabled);
    if (info) {
      if (path === SUPPORT_PATH) return document(info, 'support', renderToString(<StrictMode><SupportPage /></StrictMode>));
      if (demoEnabled && path === STUDIO_DEMO_PATH) return document(info, 'demo', renderToString(<StrictMode><StudioDemo /></StrictMode>));
      // Simulators and the free workspace require browser APIs. Leave their
      // rendering and timing untouched, with a readable non-script alternative.
      if (info.url && info.description) {
        const label = path === DEMO_WORKSPACE ? '导演台自由体验' : '模拟器';
        const fallback = `<noscript><main><h1>${escapeMarkup(info.title)}</h1><p>${escapeMarkup(info.description)}</p><p>请启用 JavaScript 后进入${label}。</p></main></noscript>`;
        return document(info, undefined, fallback);
      }
      return document(info);
    }
    const route = parseRoute(url);
    let entries: PublicCatalog;
    try { entries = await catalog(); }
    catch {
      // A temporary storage failure must not retire a published work as a 404.
      return document({ title: `作品集暂不可用 · ${PRODUCT_NAME}`, status: 503 });
    }
    const { works, visible } = catalogWorks(entries);
    const work = works.find(item => item.id === route.workId);
    const page = portfolioPage(url.origin, route, visible, work);
    if (!work?.episodes.some(item => item.id === route.episodeId)) delete route.episodeId;
    const initial = { ...entries, origin: url.origin, route, demoEnabled };
    return document(page, 'cinema', renderToString(<StrictMode><Portfolio initial={initial} /></StrictMode>), initial);
  };
}
