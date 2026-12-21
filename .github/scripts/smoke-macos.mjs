import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

const temp = await mkdtemp(join(tmpdir(), 'lucid-macos-'));
process.env.DIRECTOR_AI_CONFIG_DIR = temp;
const screenshots = process.env.CREW_SCREENSHOT_DIR;
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  cacheDir: join(temp, 'vite'),
});
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({
    executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    headless: true,
    pipe: true,
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/macos/')) errors.push(r.url());
  });
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const capture = async (name) => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.mouse.move(16, 350);
    await wait(330);
    await page.screenshot({ path: join(screenshots, name + '.png') });
  };
  const label = (name) => '[aria-label="' + name + '"]';
  const active = '.mac-window[data-active=true]';
  const click = async (selector) => {
    await page.click(selector);
    await wait(320);
  };
  const hit = (name) => click(active + ' ' + label(name));
  const dock = (id) => click('.mac-dock [data-app="' + id + '"]');
  const front = async (id) => page.waitForSelector(active + '[data-id="' + id + '"]');
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
    await wait(260);
  };
  const bounds = () => page.$eval(active, (el) => el.getBoundingClientRect().toJSON());
  await page.setViewport({ width: 1366, height: 850 });
  await page.goto(origin + 'simulator', { waitUntil: 'networkidle0' });
  const link = 'a[href="/simulator/macos"]';
  await page.waitForSelector(link);
  await page.$eval(link, (el) => el.scrollIntoView({ block: 'center' }));
  await capture('gallery');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click(link)]);
  await page.waitForSelector('.mac-wall');
  await capture('desktop');
  const contextMenu = async (selector) => {
    await page.click(selector, { button: 'right' });
    await page.waitForSelector('.lg-context-menu-card .lg-menu-item', { visible: true });
    await wait(350);
    return page.$eval('.lg-context-menu-card', (el) => el.textContent);
  };
  assert.match(await contextMenu('.mac-files [data-file*="栈桥"]'), /打开“栈桥/);
  await click('.lg-context-menu-card .lg-menu-item:first-of-type');
  await front('preview');
  await hit('关闭窗口');
  const finderIcon = '.mac-dock [data-app=finder]';
  const iconSize = () => page.$eval(finderIcon + ' img', (el) => el.getBoundingClientRect().width);
  const dockBox = await page.$eval('.mac-dock', (el) => el.getBoundingClientRect().toJSON());
  assert.equal(dockBox.height, 74);
  assert.equal(dockBox.bottom, 846);
  await page.hover(finderIcon);
  await page.waitForFunction(
    (s) => getComputedStyle(document.querySelector(s)).opacity === '1',
    {},
    finderIcon + ' em',
  );
  assert.equal(await iconSize(), 54);
  assert.match(await contextMenu(finderIcon), /程序坞设置/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.lg-context-menu-card', { hidden: true });
  await dock('downloads');
  const tip = await page.$eval(
    '.mac-downloads',
    (el) => el.getBoundingClientRect().x + parseFloat(getComputedStyle(el).getPropertyValue('--anchor')),
  );
  const center = await page.$eval('.mac-dock [data-app=downloads]', (el) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  assert.ok(Math.abs(tip - center) < 1);
  await page.keyboard.press('Escape');
  await dock('wechat');
  await front('wechat');
  const original = await bounds();
  await drag(original.x + 415, original.y + 18, -75, 40);
  const moved = await bounds();
  assert.ok(moved.x < original.x - 65 && moved.y > original.y + 30);
  await drag(moved.right - 10, moved.bottom - 10, 40, 20);
  assert.ok((await bounds()).width > moved.width + 31);
  await hit('缩放窗口');
  assert.equal((await bounds()).width, 1366);
  await hit('还原窗口');
  await hit('打开照片');
  await front('preview');
  assert.ok(await page.$('.mac-dock [data-app=preview][data-open=true]'));
  await capture('preview');
  await hit('放大');
  await hit('关闭窗口');
  await front('wechat');
  assert.equal(await page.$('.mac-dock [data-app=preview]'), null);
  await hit('演示打字');
  await hit('开始打字');
  await page.waitForFunction(() => document.querySelector('.ma-compose textarea').value.includes('老地方见。'));
  await capture('wechat');
  await hit('发送');
  await hit('最小化');
  await page.waitForSelector('.mac-alert');
  await capture('notification');
  await click('.mac-alert button');
  await front('wechat');
  assert.ok(await page.$eval('.ma-log', (el) => el.textContent.includes('五点半')));
  await hit('关闭窗口');
  await dock('feishu');
  await capture('feishu');
  await click('.ma-card');
  await front('notes');
  await page.type('.ma-notes textarea', '明天');
  await hit('关闭窗口');
  await front('feishu');
  await click('.ma-log article:nth-last-child(2) .ma-card');
  await front('calendar');
  await capture('calendar');
  await page.type(label('日程标题'), '日落取景');
  await page.keyboard.press('Enter');
  await hit('关闭窗口');
  await dock('calendar');
  assert.match(await page.$eval('.ma-agenda .ma-side', (el) => el.textContent), /日落取景/);
  await hit('关闭窗口');
  await hit('关闭窗口');
  await dock('music');
  await click('.ma-album');
  await page.waitForFunction(() => document.querySelector('.mac audio').currentTime > 0);
  assert.notEqual(await page.$eval('.ma-playing time:last-child', (el) => el.textContent), '00:00');
  await capture('music');
  await hit('最小化');
  await dock('facetime');
  await capture('facetime');
  await click('.ma-ft header button');
  await page.waitForSelector('.mac-ring');
  assert.ok(await page.$eval('.mac audio', (el) => el.paused));
  await click(label('接听'));
  await capture('call');
  await hit('切换对方画面');
  await page.waitForFunction(() => document.querySelector('.ma-call video')?.currentTime > 0);
  await hit('静音');
  await capture('sea');
  await hit('挂断');
  await page.waitForFunction(() => !document.querySelector('.mac audio').paused);
  await click('.ma-ft header button:nth-of-type(2)');
  await click(label('联系人'));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await click('.ma-newcall .lg-button');
  await page.waitForSelector('.ma-call');
  await hit('挂断');
  await hit('关闭窗口');
  await dock('safari');
  await capture('safari');
  await hit('新建标签页');
  await page.type(label('地址与搜索'), '栈桥');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ma-results button');
  await click('.ma-results button');
  await capture('website');
  const tab = '.ma-tabs .lg-tab';
  await click(tab);
  await page.waitForSelector('.ma-start');
  await click(tab + ':nth-child(2)');
  await page.waitForSelector('.ma-browser article');
  await page.waitForFunction(() => {
    const label = document.querySelector('.ma-tabs .lg-tab[data-selected]').getBoundingClientRect();
    const tint = document.querySelector('.ma-tabs .lg-tab-tint').getBoundingClientRect();
    return Math.abs(label.x - tint.x) < 1 && Math.abs(label.width - tint.width) < 1;
  });
  await hit('后退');
  await hit('前进');
  await hit('关闭标签页');
  assert.ok(await page.$('.ma-start'));
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  await page.waitForSelector(label('搜索应用和文件'));
  assert.ok(await page.$eval(label('搜索应用和文件'), (el) => el === document.activeElement));
  await page.type(label('搜索应用和文件'), '访达');
  await page.keyboard.press('Enter');
  await front('finder');
  await capture('finder');
  await hit('访达操作');
  await click('.ma-finder .lg-menu-item:nth-of-type(2)');
  await page.waitForSelector('.ma-files[data-layout=list]');
  assert.match(await contextMenu('.ma-files [data-file]'), /打开“/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.lg-context-menu-card', { hidden: true });
  await dock('settings');
  await hit('深色外观');
  await hit('深色墙纸');
  await capture('settings');
  await hit('程序坞放大');
  await page.hover(finderIcon);
  await page.waitForFunction(
    (s) => document.querySelector(s).getBoundingClientRect().width > 70,
    {},
    finderIcon + ' img',
  );
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForFunction(
    (s) => document.querySelector(s).getBoundingClientRect().width === 54,
    {},
    finderIcon + ' img',
  );
  await page.mouse.move(16, 350);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await click(label('控制中心'));
  await capture('control');
  await click(label('切换无线局域网'));
  assert.equal(await page.$eval(label('切换无线局域网'), (el) => el.getAttribute('aria-pressed')), 'false');
  await page.keyboard.press('Escape');
  await click(label('苹果菜单'));
  await click('.mac-drop ::-p-text(锁定屏幕)');
  assert.equal(await page.$eval('.mac-session', (el) => el.getClientRects().length), 0);
  await capture('lock');
  await click(label('解锁'));
  await front('settings');
  assert.ok(await page.$eval('.mac-session', (el) => el.getClientRects().length));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(origin + 'simulator/macos', { waitUntil: 'networkidle0' });
  await page.tap('.mac-dock [data-app=feishu]');
  await front('feishu');
  const mobile = await bounds();
  assert.ok(mobile.x >= -1 && mobile.right <= 391);
  await capture('mobile');
  await page.tap('.mac-dock [data-app=facetime]');
  await front('facetime');
  await page.tap('.ma-ft header ::-p-text(新建通话)');
  await page.waitForSelector('dialog[open] .ma-newcall', { visible: true });
  await page.waitForFunction(() => {
    const sheet = document.querySelector('dialog[open] .lg-sheet-panel')?.getBoundingClientRect();
    return sheet && sheet.left >= 0 && sheet.right <= innerWidth && sheet.bottom <= innerHeight && sheet.top > 0;
  });
  await capture('mobile-call');
  assert.deepEqual(errors, []);
  console.log('macOS desktop, windows, chat, rehearsal, media, FaceTime, Safari, dark appearance and touch passed');
} finally {
  const child = browser?.process();
  await browser?.close();
  child?.stdout?.destroy();
  child?.stderr?.destroy();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}
