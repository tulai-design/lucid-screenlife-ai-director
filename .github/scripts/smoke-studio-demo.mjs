import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

const temp = await mkdtemp(join(tmpdir(), 'lucid-demo-'));
process.env.DIRECTOR_AI_CONFIG_DIR = temp;
process.env.VITE_STUDIO_DEMO_ENABLED = 'true';
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: join(temp, 'vite') });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 940 });
  page.setDefaultTimeout(12000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') || (url.protocol.startsWith('http') && url.origin !== new URL(origin).origin)) requests.push(url.pathname);
  });
  const visible = selector => page.waitForSelector(selector, { visible: true });
  const click = async selector => { await visible(selector); await page.click(selector); };
  const text = value => page.waitForFunction(t => document.body.innerText.includes(t), {}, value);
  const section = async name => {
    await click(`.studio-main-nav a[href^="/demo/studio${name}"]`);
    await page.waitForFunction(path => location.pathname === path, {}, `/demo/studio${name}`);
  };
  const editor = '.studio-script-panel textarea';
  try {
    await page.goto(origin + 'demo/studio');
    await text('循环第 17 次的告白');
    await text('示例导演');
    await click('textarea[aria-autocomplete]');
    await page.keyboard.type('换个悬疑结尾');
    await page.keyboard.press('Enter');
    await text('不过语速太快了，刚才那句我没听清');
    await click('button[aria-label=剧本]');
    await visible(editor);
    const original = await page.$eval(editor, el => el.value);
    assert.match(original, /暮色漫过/);
    await page.$eval(editor, el => {
      el.focus();
      const pos = el.value.indexOf('暮色漫过');
      el.setSelectionRange(pos, pos + 4);
    });
    await page.keyboard.type('晚霞染红');
    await text('校验通过');
    await click('.studio-workbench-segment button:last-child');
    await click('.studio-transport button:first-child:enabled');
    await visible('.studio-cut-slider');
    await text('暂停');
    await click('[aria-label=停止回放]');
    await click('[aria-label=剪辑轨道]:enabled');
    await visible('.tl-editor');
    await visible('.tl-number input');
    await click('[aria-label=关闭剪辑]');
    for (const name of ['/projects', '/episodes', '/resources', '/skills', '/tools']) await section(name);
    // Wait for the lazy page, not just the route. The demo has no real service endpoints.
    const imageTool = '.studio-service-card[data-tool="generate_image"]';
    const mediaTool = '.studio-service-card[data-tool="generate_media"]';
    const toolSearch = '.studio-tools-page input[aria-label="搜索工具或角色"]';
    await visible(`${imageTool} [role="switch"]:enabled`);
    await visible(mediaTool);
    assert.equal(await page.$eval(`${imageTool} .studio-service-fields small`, el => el.textContent), 'APIMart');
    assert.ok(await page.$(`${imageTool} [aria-label^="配置"]:disabled`));
    await click(toolSearch);
    assert.ok(await page.$eval(toolSearch, input => {
      const field = getComputedStyle(input);
      const surface = getComputedStyle(input.closest('.studio-page-search'));
      return field.outlineStyle === 'none' && field.boxShadow === 'none' && surface.backgroundImage.includes('radial-gradient');
    }), 'Search should light the whole field without a second focus ring');
    await page.keyboard.type('generate_image');
    await page.waitForSelector(mediaTool, { hidden: true });
    await visible(imageTool);
    await page.keyboard.press('Escape');
    await visible(mediaTool);
    await click(`${imageTool} [role="switch"]`);
    await visible(`${imageTool} [role="switch"][aria-checked="false"]`);
    await click(`${imageTool} [role="switch"]`);
    await visible(`${imageTool} [role="switch"][aria-checked="true"]`);
    await section('/settings');
    await section('');
    await click('[aria-label=剧本]');
    await visible(editor);
    assert.match(await page.$eval(editor, el => el.value), /晚霞染红/);
    await page.reload();
    await text('校验通过');
    await visible(editor);
    assert.equal(await page.$eval(editor, el => el.value), original);
    await page.goto(origin + 'demo/studio');
    await click('.demo-guide-start');
    for (const step of ['story', 'picture', 'sound', 'cut', 'revise']) {
      await visible(`.demo-guide[data-step=${step}]`);
      await text('点发送继续');
      await click('[data-composer-send]');
      if (step === 'picture') {
        await page.waitForSelector('[data-generation-kind="image"]', { visible: true, timeout: 20000 });
        await text('模拟生图');
        await text('暮色天台 · 上色');
        await visible('.studio-chat-image-open');
        await text('林晚立绘 · 构图');
      }
      await page.waitForSelector(`.demo-guide[data-step=${step}]`, { hidden: true, timeout: 30000 });
      if (step === 'story') {
        await visible('.creation-excerpt');
        assert.doesNotMatch(await page.$eval('.creation-excerpt', el => el.innerText), /\*\*|^>/m);
        await click('.studio-draft-links button:first-child');
        await visible('.studio-draft-reader');
        await text('终于一个结巴都没打');
        await click('[aria-label=确认定稿并继续制作]');
        await text('原稿已定');
      }
      if (step === 'picture') {
        await visible('.studio-chat-image-open');
        assert.equal(await page.$$eval('[data-generation-kind="image"]', els => els.length), 0);
        assert.equal(await page.$$eval('.studio-chat-image-open', els => els.length), 2);
        assert.ok(await page.$('table'));
      }
      if (step === 'sound') {
        await visible('.studio-media-card');
        assert.deepEqual(await page.$$eval('.studio-voice-name', els => els.map(el => el.textContent)), ['钢琴伴奏', '时钟铃声']);
        await visible('.studio-voice-player .dub-wave-track i');
        await click('[aria-label=播放音频]');
        await visible('[aria-label=暂停音频]');
        await click('.studio-voice-player .dub-wave-track');
        await page.waitForFunction(() => document.querySelector('.studio-voice-player audio').currentTime > 10);
        await click('[aria-label=暂停音频]');
      }
    }
    await visible('.demo-guide[data-step=done]');
    await click('[aria-label="在对话中播放粗剪 V2"]');
    await visible('[aria-label=暂停粗剪]');
    await click('[aria-label=暂停粗剪]');
    await text('对比 V1');
    await click('.creation-film[data-version="2"] .creation-actions button:first-child');
    await text('回到 V2');
    await click('.creation-film[data-comparing="true"] .creation-actions button:first-child');
    await text('应用到本集剧本');
    await click('.creation-film[data-version="2"] .creation-actions button:last-child');
    await text('已更新本集的示例剧本');
    await click('[aria-label=剧本]');
    await visible(editor);
    assert.match(await page.$eval(editor, el => el.value), /第十八次吧/);
    await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
    await page.goto(origin + 'demo/studio?ending=surprise');
    await text('示例导演');
    await click('[aria-label=打开工作区菜单]');
    await visible('.studio-visitor');
    await click('[aria-label=关闭工作区菜单]');
    await page.waitForSelector('.studio-navigation-drawer', { hidden: true });
    await click('.demo-guide-start');
    await text('点发送继续');
    const composer = 'textarea[aria-autocomplete]';
    await click(composer);
    await page.keyboard.press('End');
    await page.keyboard.type('自己写的部分');
    await text('自由输入中');
    const edited = await page.$eval(composer, el => el.value);
    assert.match(edited, /自己写的部分/);
    await click('[aria-label=退出操作引导]');
    await visible('.demo-guide-start');
    assert.equal(await page.$eval(composer, el => el.value), edited);
    await click('[aria-label=剧本]');
    await visible(editor);
    assert.match(await page.$eval(editor, el => el.value), /第十八次吧/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name)), []);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log('Studio demo passed: five guided turns, media, rough cut comparison, local chat, script, playback, timeline, navigation, reset, mobile, isolation.');
  } catch (error) {
    await page.screenshot({ path: join(tmpdir(), 'lucid-demo-failure.png') });
    console.error(page.url(), await page.evaluate(() => document.body.innerText.slice(-420)), { errors, requests });
    throw error;
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}
