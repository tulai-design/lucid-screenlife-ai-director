// Exercise the built Node service and the same HTML that a link preview reads.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from 'puppeteer-core';
import { stageBinding } from '../../src/stages/registry.ts';

async function withServer(settings, check) {
  const temp = await mkdtemp(join(tmpdir(), 'lucid-search-'));
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const { port } = reservation.address();
  await new Promise(resolve => reservation.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['dist-ssr/production.js'], {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
      TMPDIR: temp, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_STUDIO_PASSWORD: 'seo-test-password', ...settings },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });
  try {
    for (let i = 0; !await fetch(origin + '/healthz').then(r => r.ok).catch(() => false); i++) {
      if (i > 120 || server.exitCode !== null) throw Error(logs);
      await delay(100);
    }
    await check(origin);
  } finally {
    if (server.exitCode === null) {
      const exit = once(server, 'exit');
      server.kill();
      await exit;
    }
    await rm(temp, { recursive: true, force: true });
  }
}

async function read(url, type, status = 200) {
  const response = await fetch(url, { redirect: 'manual' });
  assert.equal(response.status, status, url);
  assert.ok(response.headers.get('content-type')?.startsWith(type), url);
  return response.text();
}

async function documents(origin) {
  const robots = await read(origin + '/robots.txt', 'text/plain');
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
  const xml = await read(origin + '/sitemap.xml', 'application/xml');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(new Set(urls).size, 13);
  const guide = await read(origin + '/llms.txt', 'text/plain');
  assert.ok(guide.includes('选择《夏末晴空》的剧情分支'));
  assert.ok(guide.includes(origin + '/stories/jsonl-reference.md'));
  await read(origin + '/stories/jsonl-reference.md', 'text/');
  const titles = new Set();
  for (const url of urls) {
    assert.equal(new URL(url).origin, origin);
    assert.ok(guide.includes('](' + url + ')'), url);
    const response = await fetch(url, { redirect: 'manual' });
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('x-robots-tag'), null);
    assert.equal(response.headers.get('link'), '</llms.txt>; rel="describedby"');
    const html = await response.text();
    for (const marker of ['<title>', 'rel="canonical"', 'name="description"', 'property="og:image"', 'name="twitter:card"', 'type="application/ld+json"', '<h1']) {
      assert.equal(html.split(marker).length, 2, url + ' ' + marker);
    }
    titles.add(html.match(/<title>([^<]+)<\/title>/)[1]);
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    assert.ok(html.includes('property="og:url" content="' + url + '"'));
    const graph = JSON.parse(html.match(/<script [^>]*type="application\/ld\+json">(.+?)<\/script>/s)[1]);
    assert.equal(graph['@graph'][0].url, url);
    const image = html.match(/property="og:image" content="([^"]+)"/)[1];
    assert.equal(new URL(image).origin, origin);
    const cover = await fetch(image, { method: 'HEAD' });
    assert.equal(cover.status, 200, image);
    assert.match(cover.headers.get('content-type'), /^image\//);
    if (url === origin + '/') {
      assert.match(html, /入戏放映厅/);
      assert.match(html, /<a [^>]*href="\/works\/summer-sky"/);
      assert.equal(response.headers.get('content-encoding'), 'gzip');
    }
  }
  assert.equal(titles.size, urls.length);
  for (const path of ['/', '/llms.txt', '/robots.txt', '/sitemap.xml']) {
    const head = await fetch(origin + path, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
  }
  const legacy = await fetch(origin + '/index.html?tab=catalog', { redirect: 'manual' });
  assert.equal(legacy.status, 308);
  assert.equal(legacy.headers.get('location'), '/?tab=catalog');
  const studio = await fetch(origin + '/studio', { redirect: 'manual' });
  assert.equal(studio.status, 302);
  assert.equal(studio.headers.get('x-robots-tag'), 'noindex');
  for (const path of ['/studio/login', '/?tab=history', '/?tab=watchlist', '/stage/win7', '/replay/summer-sky',
    '/simulator/win7?story=autumn-camera-2010&autoplay=1&hud=0', '/api/works', '/stories/summer-sky/story.jsonl']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex', path);
    if (response.headers.get('content-type').includes('text/html')) assert.doesNotMatch(await response.text(), /rel="canonical"/);
  }
  for (const path of ['/unknown', '/works/withdrawn', '/simulator/unknown']) {
    assert.match(await read(origin + path, 'text/html', 404), /name="robots" content="noindex"/);
  }
  const https = await fetch(origin + '/', { headers: { 'X-Forwarded-Proto': 'https' } });
  assert.ok((await https.text()).includes('rel="canonical" href="' + origin.replace('http:', 'https:') + '/"'));
  console.log('PASS', urls.length, 'public pages, share images, structured data, index controls and discovery files');
}

async function publications(origin) {
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const login = await fetch(origin + '/api/auth/sign-in/username', { method: 'POST', headers,
    body: JSON.stringify({ username: 'studio', password: 'seo-test-password' }) });
  assert.equal(login.status, 200);
  headers.Cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  async function change(method, body) {
    const response = await fetch(origin + '/api/director/publish', { method, headers, body: JSON.stringify(body) });
    const result = await response.json();
    assert.equal(response.status, method === 'POST' ? 201 : 200, JSON.stringify(result));
    return result;
  }
  const entry = { stageBinding: stageBinding('win7'), projectId: 'project:1', episodeId: 'pilot', episodeNumber: 1,
    projectTitle: '海盐 & 夏天', projectDescription: '信封上写着 “风” 和 </script>。', episodeTitle: '风', episodeDescription: '海边',
    baseUrl: null, framing: { preset: '16:9', stageScale: 'normal' }, script: '{"op":"wait","ms":1}' };
  const work = await change('POST', entry);
  const url = origin + '/works/project%3A1';
  const page = await read(url, 'text/html');
  assert.ok(page.includes('海盐 &amp; 夏天'));
  assert.doesNotMatch(page, /和 <\/script>|replayAssets|seo-test-password/);
  const snapshot = JSON.parse(page.match(/<script id="lucid-catalog"[^>]*>(.+?)<\/script>/s)[1]);
  assert.deepEqual(snapshot.published, [work]);
  const titleImage = { type: 'image/png', base64: await readFile('public/favicon.png', 'base64') };
  const revised = await change('POST', { ...entry, projectTitle: '第二次潮汐', episodeId: 'ep:2',
    episodeNumber: 2, episodeTitle: '回声', episodeDescription: '潮汐入夜。', titleImage });
  const map = await read(origin + '/sitemap.xml', 'application/xml');
  assert.ok(map.includes('<loc>' + url + '</loc><lastmod>' + new Date(revised.updatedAt).toISOString() + '</lastmod>'));
  assert.match(await read(url, 'text/html'), /<title>第二次潮汐/);
  const share = await read(url + '?episode=ep%3A2&play=1', 'text/html');
  assert.match(share, /<title>第二次潮汐 第 2 集 · 回声/);
  assert.match(share, /<h1 id="cinema-detail-title"><span [^>]*>第二次潮汐 · 回声<\/span>/);
  assert.ok(share.includes('rel="canonical" href="' + url + '"'));
  await change('PATCH', { showExamples: false });
  const hidden = origin + '/works/summer-sky';
  assert.doesNotMatch(await read(origin + '/', 'text/html'), /href="\/works\/summer-sky"/);
  assert.match(await read(hidden, 'text/html'), /name="robots" content="noindex"/);
  assert.ok(!(await read(origin + '/llms.txt', 'text/plain')).includes(hidden));
  const reduced = await read(origin + '/sitemap.xml', 'application/xml');
  assert.ok(reduced.includes(url) && !reduced.includes(hidden));
  await change('DELETE', { scope: 'work', projectId: work.id, updatedAt: revised.updatedAt });
  await read(url, 'text/html', 404);
  assert.ok(!(await read(origin + '/sitemap.xml', 'application/xml')).includes(url));
  assert.match(await read(origin + '/', 'text/html'), /放映厅暂时没有作品/);
  console.log('PASS published preview, revision, hidden examples, withdrawal and empty catalog');
}

async function navigation(origin) {
  const browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    headless: true, pipe: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960 });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('request', req => requests.push(new URL(req.url()).pathname));
    const href = '/works/summer-sky';
    const card = '.cinema-poster-trigger[href="' + href + '"]';
    await page.setJavaScriptEnabled(false);
    await page.goto(origin);
    await page.waitForSelector(card);
    await Promise.all([page.waitForNavigation(), page.click(card)]);
    assert.equal(await page.$eval('h1', node => node.textContent), '夏末晴空');
    await page.setJavaScriptEnabled(true);
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async text => { window.copied = text; } });
    });
    await page.goto(origin, { waitUntil: 'networkidle0' });
    const canonical = path => page.waitForFunction(expected => {
      const links = document.querySelectorAll('link[rel="canonical"]');
      return links.length === 1 && links[0].href === expected &&
        document.querySelector('meta[property="og:url"]').content === expected &&
        document.querySelectorAll('script[type="application/ld+json"]').length === 1;
    }, {}, origin + path);
    await page.focus(card);
    await page.keyboard.press('Tab');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    assert.ok(await page.$(card + ':focus-visible'));
    await page.keyboard.press('Enter');
    await canonical(href);
    await page.click('[aria-label="复制作品链接"]');
    await page.waitForFunction(expected => window.copied === expected, {}, origin + href + '?episode=1');
    await page.click('[aria-label="加入我的片单"]');
    await page.goBack();
    await canonical('/');
    await page.waitForSelector('#home-watchlist');
    await page.goForward();
    await canonical(href);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('[aria-label="移出我的片单"]');
    await page.click('.cinema-sidebar a[href="/simulator"]');
    await canonical('/simulator');
    assert.equal(await page.$$eval('.simulator-enter', nodes => nodes.length), 4);
    assert.ok(!requests.some(path => /\/(Win7Stage|IPhoneStage|MacStage|GalgameStage)-/.test(path)));
    await page.goto(origin + href + '?episode=1&play=1', { waitUntil: 'networkidle0' });
    await page.waitForSelector('.cinema-player');
    await canonical(href);
    await page.click('[aria-label="退出影院播放"]');
    await page.waitForSelector('.cinema-player', { hidden: true });
    for (const path of ['/support', '/demo']) {
      await page.goto(origin + path, { waitUntil: 'networkidle0' });
      await canonical(path);
    }
    assert.ok(!requests.includes('/api/works'), 'A pre-rendered catalog was fetched twice');
    assert.deepEqual(errors, []);
    console.log('PASS with and without JavaScript, keyboard, sharing, watchlist, history, playback and hydration');
  } finally { await browser.close(); }
}

await withServer({ DIRECTOR_STUDIO_DEMO_ENABLED: 'true' }, async origin => {
  await documents(origin);
  await navigation(origin);
  await publications(origin);
});

const configured = 'https://cinema.example:8443';
await withServer({ DIRECTOR_PUBLIC_ORIGIN: configured }, async origin => {
  for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/']) {
    const text = await (await fetch(origin + path)).text();
    assert.ok(text.includes(configured + '/'));
    assert.ok(!text.includes(origin));
    assert.ok(!text.includes(configured + '/demo') && !text.includes('href="/demo'));
  }
  assert.equal((await fetch(origin + '/demo', { redirect: 'manual' })).status, 302);
  console.log('PASS configured public origin and disabled demo');
});
