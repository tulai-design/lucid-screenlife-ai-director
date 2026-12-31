import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRouteUrl, parseRoute } from '../src/portfolio/routes.ts';
import { catalogWorks, FEATURED_EXAMPLES } from '../src/portfolio/works.ts';
import { renderHead, scriptJson } from '../src/seo/head.ts';
import { modifiedDate, portfolioPage, standalonePage } from '../src/seo/pages.ts';
import { readingGuide, robots, searchFile, sitemap } from './searchFiles.ts';

const origin = 'https://cinema.example:8443';
const catalog = { published: [], showExamples: true };
const work = FEATURED_EXAMPLES[0];
const hidden = { ...catalog, showExamples: false };
const route = path => parseRoute(new URL(path, origin));
function standalone(path, demo = true) {
  const url = new URL(path, origin);
  return standalonePage(origin, url.pathname, url.searchParams, demo);
}

test('search files follow public listings and runtime settings, with no invented modification dates', () => {
  const map = sitemap(origin, catalog, true);
  const guide = readingGuide(origin, catalog, true);
  assert.ok(robots(origin).includes('Sitemap: ' + origin + '/sitemap.xml'));
  assert.match(guide, /^# 入戏 · Lucid\n\n> /);
  for (const { id, title } of FEATURED_EXAMPLES) {
    const url = origin + '/works/' + id;
    assert.ok(map.includes('<loc>' + url + '</loc>'));
    assert.ok(guide.includes('[' + title + '](' + url + ')'));
  }
  for (const text of [map, guide]) {
    assert.ok(text.includes(origin + '/demo/studio'));
    assert.doesNotMatch(text, /\/api\/|\/replay\/|[?&](play|tab|episode)=|\/studio\/login/);
  }
  for (const text of [sitemap(origin, hidden, false), readingGuide(origin, hidden, false)]) {
    assert.doesNotMatch(text, /\/works\/|\/demo|## 放映厅示例作品/);
    assert.ok(text.includes(origin + '/simulator/galgame'));
  }
  assert.equal(modifiedDate(0), undefined);
  assert.equal(modifiedDate(Infinity), undefined);
  assert.equal(modifiedDate(NaN), undefined);
  assert.equal(modifiedDate(1), '1970-01-01T00:00:00.001Z');
});

test('a published title takes precedence over an example without becoming curated Markdown', () => {
  const replacement = { ...work, title: '自建影片 [跳转](https://example.org)', updatedAt: 10000 };
  const current = { published: [replacement], showExamples: true };
  const { works, visible } = catalogWorks(current);
  assert.equal(works.filter(item => item.id === work.id).length, 1);
  assert.equal(visible[0], replacement);
  const map = sitemap(origin, current, false);
  assert.equal(map.split('/works/' + work.id).length, 2);
  assert.ok(map.includes('<lastmod>1970-01-01T00:00:10.000Z</lastmod>'));
  const guide = readingGuide(origin, current, false);
  assert.ok(!guide.includes('/works/' + work.id) && !guide.includes('自建影片'));
  assert.equal(catalogWorks(hidden).works[0], work);
  assert.equal(catalogWorks(hidden).visible.length, 0);
});

test('personal, workspace and replay views do not publish a canonical or a graph', () => {
  const privatePages = [
    ...['/?tab=watchlist', '/?tab=history'].map(path => portfolioPage(origin, route(path), [work])),
    portfolioPage(origin, route('/works/' + work.id), [], work),
    ...['/studio', '/studio/login?next=/studio/projects', '/demo/studio/projects', '/stage/win7?mode=check',
      '/replay/summer-sky', '/simulator?story=test&autoplay=1&hud=0',
      '/simulator/win7?story=test&autoplay=1&hud=0', '/simulator/win7?story=test&autoplay=1'].map(path => standalone(path)),
    standalone('/demo', false),
  ];
  for (const page of privatePages) {
    assert.equal(page.status, undefined);
    const head = renderHead(page);
    assert.match(head, /name="robots" content="noindex"/);
    assert.doesNotMatch(head, /canonical|og:|application\/ld\+json/);
  }
  for (const path of ['/missing', '/simulator/unknown', '/works/missing', '/stage/unknown', '/replay/unknown', '/demo/unknown']) {
    const info = standalone(path) ?? portfolioPage(origin, route(path), []);
    assert.equal(info.status, 404, path);
    assert.match(renderHead(info), /noindex/);
  }
});

test('episode shares keep their preview and resolve to a stable, encoded public work URL', () => {
  const series = { ...work, id: 'project:42', episodes: [
    ...work.episodes, { ...work.episodes[0], id: 'episode:2', number: 2, title: '雨夜', description: '站台。', coverUrl: '/second.webp' },
  ] };
  const path = buildRouteUrl(series.id, 'episode:2', true);
  const parsed = route(path + '&utm_campaign=private');
  assert.equal(parsed.workId, series.id);
  assert.equal(parsed.autoPlay, true);
  const page = portfolioPage(origin, parsed, [series], series);
  assert.equal(page.url, origin + '/works/project%3A42');
  assert.ok(page.title.includes('第 2 集 · 雨夜'));
  assert.equal(page.description, '站台。');
  assert.equal(page.image, origin + '/second.webp');
  const entity = page.schema['@graph'][0].mainEntity;
  assert.equal(entity['@type'], 'CreativeWorkSeries');
  assert.equal(entity.hasPart[1].url, page.url + '?episode=episode%3A2');
  assert.doesNotMatch(renderHead(page), /utm_campaign|play=1|replayUrl|replayAssets/);
  assert.equal(portfolioPage(origin, route('/?tab=catalog'), [series]).url, origin + '/');
});

test('Unicode, quotes and literal markup round-trip in public data and are escaped in HTML', () => {
  const title = '“夏天” & "风" </title></script> 🪁';
  const story = { ...work, title, description: '一行\n另一行 ' + '🌿'.repeat(200) };
  const page = portfolioPage(origin, route('/works/' + story.id), [story], story);
  const html = renderHead(page);
  assert.equal(Array.from(page.description).length, 140);
  assert.ok(page.description.endsWith('…'));
  assert.match(html, /&amp; &quot;风&quot; &lt;\/title&gt;&lt;\/script&gt;/);
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.equal(JSON.parse(html.match(/<script [^>]*>(.*)<\/script>/s)[1])['@graph'][0].mainEntity.name, title);
  assert.ok(!scriptJson(story).includes('<'));
  assert.deepEqual(JSON.parse(scriptJson(story)), story);
});

test('a temporary catalog failure does not serve an empty sitemap or take robots offline', async () => {
  const failed = async () => { throw Error('unavailable'); };
  for (const path of ['/llms.txt', '/sitemap.xml']) assert.equal((await searchFile(path, origin, true, failed)).status, 503);
  assert.equal((await searchFile('/robots.txt', origin, true, failed)).status, 200);
});
