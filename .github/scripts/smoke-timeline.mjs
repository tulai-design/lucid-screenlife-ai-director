import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

const temp = await mkdtemp(join(tmpdir(), 'studio-timeline-'));
process.env.DIRECTOR_AI_CONFIG_DIR = temp;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: join(temp, 'vite') });
let browser, page;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  page = await browser.newPage();
  const errors = [], calls = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() === 'POST' && r.url().includes('/api/director/')) calls.push(r.url()); });
  page.setDefaultTimeout(15000);
  const shot = async name => {
    if (process.env.CREW_SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, `${name}.png`) });
  };
  const click = async selector => {
    await page.waitForSelector(`${selector}:enabled`, { visible: true }); await page.click(selector);
  };
  const button = name => click(`button[aria-label="${name}"]`);
  const value = (name, expected) => page.waitForFunction((n, v) => document.querySelector(`.tl-number input[aria-label="${n}"]`)?.value === String(v), {}, name, expected);
  const save = async () => {
    await click('.tl-editor header button[data-variant="default"]');
    await page.waitForSelector('.tl-editor', { hidden: true });
  };
  const open = async () => { await button('剪辑轨道'); await page.waitForSelector('.tl-block:enabled', { visible: true }); };
  const picture = () => page.waitForFunction(() => document.querySelector('.tl-workspace iframe')?.contentDocument?.querySelector('.cut-picture iframe')?.contentDocument?.querySelector('.vn'));
  await page.setViewport({ width: 1360, height: 880 });
  await page.goto(origin + 'studio'); await page.waitForSelector('.studio-chat-welcome');
  for (const stageId of ['win7', 'galgame']) {
    const desktop = stageId === 'win7';
    const { id, chat } = await page.evaluate(async stageId => {
      const db = await import('/src/studio/projectStore.ts');
      const id = 'local-' + crypto.randomUUID();
      const script = stageId === 'galgame' ? (await import('/src/stages/galgame/agent.ts')).example : '// Scene 01 重逢\n' + [
        { op: 'scene', phase: 'desktop' }, { op: 'subtitle', text: '今天，你还会在线吗？', duration: 1600 },
        { op: 'wait', ms: 2200 }, { op: 'camera.fade', opacity: .5, duration: 500 },
        { op: 'qq.incoming', from: 'classmate', text: '好久不见。', readMs: 600, typingMs: 1400 }, { op: 'wait', ms: 1200 },
      ].map(s => JSON.stringify(s)).join('\n');
      await db.createProject({ stageId, id, title: '雾港来信', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script });
      return { id, chat: (await db.listChats(id))[0].id };
    }, stageId);
    const stored = () => page.evaluate(async id => (await (await import('/src/studio/projectStore.ts')).listEpisodes(id))[0], id);
    await page.goto(`${origin}studio?story=${id}&chat=${chat}&view=stage`);
    const before = await stored();
    await open(); await page.waitForSelector('.tl-bar button[aria-label="播放剪辑"]:enabled');
    if (!desktop) await picture();
    await shot(stageId);
    const field = desktop ? '字幕时长' : '句尾停顿';
    const old = desktop ? 1600 : 0;
    const handle = desktop ? '.tl-handle[aria-label="调整第 3 行字幕时长"]' : '.tl-item[data-selected=true] .tl-handle[data-tail=true]';
    const rect = await page.$eval(handle, el => el.getBoundingClientRect().toJSON());
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    const halfSecond = await page.$eval('.tl-grid', el => Number(el.dataset.scale) / 2);
    await page.mouse.down(); await page.mouse.move(rect.x + rect.width / 2 + halfSecond, rect.y + rect.height / 2, { steps: 8 }); await page.mouse.up();
    await value(field, old + 500);
    assert.equal((await stored()).script, before.script);
    await button('撤销剪辑'); await value(field, old);
    await button('重做剪辑'); await value(field, old + 500);
    await click('.tl-workspace aside > button');
    if (desktop) {
      await page.waitForFunction(() => {
        const subtitle = document.querySelector('.tl-workspace iframe').contentDocument?.querySelector('.director-subtitle-box');
        return subtitle?.textContent === '今天，你还会在线吗？' && Number(getComputedStyle(subtitle).opacity) > .95;
      });
      await shot('win7-preview');
    } else {
      await page.waitForSelector('[aria-label="暂停剪辑"]'); await button('暂停剪辑');
      await click('.tl-block[aria-label*="那就明天见"]');
      await page.waitForFunction(() => document.querySelector('.tl-workspace iframe').contentDocument.querySelector('.cut-picture iframe')?.contentDocument.querySelector('.vn')?.dataset.node === 'promise');
      const ruler = await page.$eval('.tl-scale', el => el.getBoundingClientRect().toJSON());
      await page.mouse.click(ruler.x + 3.6 * halfSecond * 2, ruler.y + 10);
      await page.waitForFunction(() => document.querySelector('.tl-workspace iframe').contentDocument.querySelector('.cut-picture iframe').contentDocument.querySelector('.vn-dialogue')?.innerText.includes('明天见'));
      await page.waitForSelector('.tl-block[aria-pressed=true][aria-label*="那就明天见"]');
      await button('适应窗口');
      await shot('galgame-preview');
    }
    await save();
    const after = await stored();
    assert.equal(after.revision, before.revision + 1);
    assert.ok(after.script.startsWith('// Scene 01'));
    assert.ok(after.script.includes(desktop ? '"duration":2100' : '"holdMs":500'));
    await page.reload(); await open(); await value(field, old + 500);
    await page.setViewport({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('.tl-editor').getBoundingClientRect().width <= 390);
    await page.waitForSelector('.tl-bar button[aria-label="播放剪辑"]:enabled');
    if (!desktop) await picture();
    await button('适应窗口');
    await shot(`${stageId}-mobile`);
    const input = `.tl-number input[aria-label="${field}"]`;
    await page.$eval(input, el => { el.focus(); el.select(); }); await page.keyboard.type('950'); await button('应用数值'); await value(field, 950);
    await page.evaluate(async id => {
      const db = await import('/src/studio/projectStore.ts');
      const [episode] = await db.listEpisodes(id);
      await db.updateEpisode(id, episode.id, row => ({ ...row, revision: row.revision + 1, script: row.script + '\n// 新稿' }));
    }, id);
    await click('.tl-editor header button[data-variant="default"]');
    await page.waitForFunction(() => document.querySelector('.tl-error')?.textContent.includes('已有新版本'));
    assert.ok((await stored()).script.endsWith('// 新稿'));
    await value(field, 950);
    await button('关闭剪辑'); await click('.tl-discard button[data-variant="destructive"]');
    await page.waitForSelector('.tl-editor', { hidden: true });
    await page.setViewport({ width: 1360, height: 880 });
    console.log(`Verified ${stageId} trim, undo/redo, preview, revision, mobile and stale save.`);
  }
  assert.deepEqual(errors, []); assert.deepEqual(calls, []);
} catch (error) {
  console.error(await page?.evaluate(() => [...document.querySelectorAll('.tl-editor input')].map(el => el.value)));
  console.error(await page?.evaluate(() => document.querySelector('.tl-editor')?.innerText ?? document.body.innerText.slice(-700)));
  throw error;
} finally {
  await browser?.close(); await server.close(); await rm(temp, { recursive: true, force: true });
}
