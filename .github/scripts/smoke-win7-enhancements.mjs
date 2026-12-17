import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';

const shotDir = process.env.WIN7_SCREENSHOT_DIR || '';
if (shotDir) await mkdir(shotDir, { recursive: true });

const reserve = createServer();
reserve.listen(0, '127.0.0.1');
await once(reserve, 'listening');
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));

const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
vite.stdout.on('data', (v) => { logs += v; });
vite.stderr.on('data', (v) => { logs += v; });

let browser;
try {
  for (let i = 0; !(await fetch(origin).then((r) => r.ok).catch(() => false)); i++) {
    if (i > 120) throw new Error(`Vite failed to start:\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }

  browser = await launch({
    executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    headless: true,
    pipe: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.setViewport({ width: 1280, height: 720 });
  await page.goto(`${origin}/simulator/win7?hud=0`);
  await page.waitForFunction(() => window.__SIM_DIRECTOR__?.stageId === 'win7', { timeout: 15000 });

  const runSteps = async (steps) => {
    const jsonl = steps.map((s) => JSON.stringify(s)).join('\n');
    const res = await page.evaluate(async (script) => {
      return await window.__SIM_DIRECTOR__.run(script, { mode: 'playback' });
    }, jsonl);
    assert.equal(res.status, 'completed', `playScript failed: ${JSON.stringify(res)}`);
  };

  // === 1. QQ scrollLock + scroll.intoView + qq.file + qq.call ===
  const history = Array.from({ length: 22 }, (_, i) => ({
    id: i === 2 ? 'm-promise' : `m-${i + 1}`,
    sender: i % 2 === 0 ? 'friend' : 'me',
    text: i === 2 ? '答应我，毕业那天一定要把相机卡里最后一张发给我。' : `这是第 ${i + 1} 条旧聊天记录，用于测试滚动容器高度。`,
    time: `20:0${i % 10}`,
  }));

  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'os.config', clockTime: '22:15', clockDate: '2010/10/18' },
    { op: 'qq.friends', mode: 'replace', friends: [{ id: 'aze', nickname: '阿泽', status: 'online' }] },
    { op: 'qq.history', targetId: 'aze', clear: true, messages: history },
    { op: 'qq.login' },
    { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'aze', instant: true } },
    { op: 'wait', ms: 200 },
    { op: 'qq.scrollLock', targetId: 'aze', locked: true },
    { op: 'scroll', target: 'qq.chat.messages:aze', intoView: 'qq.msg:m-promise', align: 'center', duration: 250 },
    { op: 'wait', ms: 150 },
  ]);

  const lockedTopBefore = await page.$eval('[data-director-subid="qq.chat.messages:aze"]', (el) => el.scrollTop);
  assert.ok(lockedTopBefore < 500, `Expected scrolled up to old message, got scrollTop=${lockedTopBefore}`);

  await runSteps([
    { op: 'qq.typing', friendId: 'aze', active: true },
    { op: 'qq.incoming', from: 'aze', text: '你还在看吗？', instant: true },
    { op: 'qq.file', targetId: 'aze', id: 'file-1', sender: 'friend', fileName: '毕业合影_原图.zip', fileSize: '24.6 MB', progress: 68, status: 'transferring' },
    { op: 'qq.call', targetId: 'aze', kind: 'voice', state: 'ringing', incoming: true, note: '对方信号良好' },
    { op: 'wait', ms: 150 },
  ]);

  const lockedTopAfter = await page.$eval('[data-director-subid="qq.chat.messages:aze"]', (el) => el.scrollTop);
  assert.ok(Math.abs(lockedTopAfter - lockedTopBefore) <= 2, `Scroll lock broke! before=${lockedTopBefore}, after=${lockedTopAfter}`);
  const bannerText = await page.$eval('[data-director-subid="qq.chat.unreadBanner:aze"]', (el) => el.textContent?.trim());
  assert.ok(bannerText && bannerText.includes('新消息'), `Expected unread banner, got: ${bannerText}`);
  const callVisible = await page.$('[data-director-subid="qq.call.panel:aze"]');
  assert.ok(callVisible, 'Expected qq.call.panel:aze to be visible');

  await runSteps([
    { op: 'qq.scrollLock', targetId: 'aze', locked: false, scrollToBottom: true },
    { op: 'qq.file', targetId: 'aze', id: 'file-1', sender: 'friend', fileName: '毕业合影_原图.zip', fileSize: '24.6 MB', progress: 100, status: 'done' },
    { op: 'qq.call', targetId: 'aze', kind: 'voice', state: 'connected', incoming: true, durationText: '00:14' },
    { op: 'wait', ms: 200 },
  ]);
  const fileCard = await page.$('[data-director-subid="qq.file:file-1"]');
  assert.ok(fileCard, 'Expected qq.file:file-1 to be rendered');
  if (shotDir) await page.screenshot({ path: `${shotDir}/01-qq-scroll-file-call.png` });
  console.log('PASS [1/5]: QQ scrollLock + scroll.intoView + qq.file + qq.call');

  // === 2. IE custom page + tabs + independent scroll preservation ===
  const forumBlocks = [
    { id: 'floor-0', kind: 'heading', title: '【求助】2010年二手相机卡里最后一张打不开怎么办？' },
    ...Array.from({ length: 10 }, (_, i) => ({
      id: `floor-${i + 1}`,
      kind: 'post',
      author: i === 7 ? '402室友' : `贴吧网友_${i + 1}`,
      time: `2010-10-12 22:${10 + i}`,
      text: i === 7 ? '我记得那天晚上天台风很大，最后一张其实拍到了门牌号 402。' : `第 ${i + 1} 楼回帖内容，测试长页面滚动位置记忆与块定位。`,
      ...(i === 7 ? { imageUrl: '/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg' } : {}),
    })),
  ];

  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    {
      op: 'ie.page',
      page: {
        id: 'tieba-402',
        title: '【求助】相机卡里的照片 - 百度贴吧',
        address: 'http://tieba.baidu.com/p/8910421',
        theme: 'forum',
        siteName: '百度贴吧 · 摄影吧',
        subtitle: '共 11 贴 · 2010年10月',
        blocks: forumBlocks,
      },
    },
    { op: 'os.open', appId: 'ie6', payload: { pageId: 'tieba-402', tabId: 'tab-tieba', instant: true } },
    { op: 'wait', ms: 200 },
    { op: 'scroll', target: 'ie.viewport', intoView: 'ie.block:floor-8', align: 'center', duration: 250 },
    { op: 'wait', ms: 120 },
  ]);

  const ieScrollBefore = await page.$eval('[data-director-id="ie.viewport"]', (el) => el.scrollTop);
  assert.ok(ieScrollBefore > 120, `Expected IE scrolled down to floor-8, got ${ieScrollBefore}`);

  await runSteps([
    { op: 'ie.tab', action: 'open', tabId: 'tab-qzone', pageId: 'qzone' },
    { op: 'wait', ms: 120 },
    { op: 'ie.tab', action: 'switch', tabId: 'tab-tieba' },
    { op: 'wait', ms: 120 },
  ]);

  const ieScrollAfter = await page.$eval('[data-director-id="ie.viewport"]', (el) => el.scrollTop);
  assert.ok(Math.abs(ieScrollAfter - ieScrollBefore) <= 2, `IE tab scroll lost! before=${ieScrollBefore}, after=${ieScrollAfter}`);
  const ieWinTitle = await page.$eval('[data-director-id="window:ie6"] .w7-titlebar-text', (el) => el.textContent?.trim() || '');
  assert.ok(ieWinTitle.includes('相机卡里的照片'), `Expected IE window title synced with active tab, got: ${ieWinTitle}`);
  // Verify Direction C: camera.fit(targets) + camera.save + camera.restore
  await runSteps([
    { op: 'camera.fit', targets: ['ie.tab:tab-tieba', 'ie.block:floor-8'], fill: 0.85, duration: 200 },
    { op: 'camera.save', name: 'tieba-mid' },
    { op: 'camera.focus', target: 'ie.block:floor-8', zoom: 2.2, duration: 180 },
    { op: 'camera.restore', name: 'tieba-mid', duration: 180 },
  ]);
  if (shotDir) await page.screenshot({ path: `${shotDir}/02-ie-custom-tabs.png` });
  console.log('PASS [2/5]: IE custom page + tabs + scroll preservation + title sync + camera save/restore');

  // === 3. Dynamic VFS + USB mount + double-click photo -> MeituKanKan ===
  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'os.fs.mount', id: 'sd-canon', name: 'CANON_DC (F:)', desc: '3.2 GB 可用，共 4.0 GB', usedPercent: 20, notify: true, openExplorer: true },
    {
      op: 'os.fs.add',
      parentPath: 'CANON_DC (F:)',
      node: {
        id: 'photo-last',
        name: 'IMG_0814.JPG',
        type: 'file',
        mediaKind: 'image',
        imageUrl: '/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg',
        date: '2010-09-12 18:42',
        camera: 'Canon PowerShot G11',
      },
    },
    {
      op: 'os.fs.add',
      parentPath: 'CANON_DC (F:)',
      node: { id: 'note-clue', name: '备注.txt', type: 'file', mediaKind: 'text', content: '最后一张记得提亮看看。' },
    },
    { op: 'wait', ms: 200 },
    { op: 'cursor.dblclick', target: 'explorer.item:photo-last', duration: 200 },
    { op: 'wait', ms: 450 },
  ]);

  const kankanCanvas = await page.$('[data-director-id="kankan.canvas"]');
  assert.ok(kankanCanvas, 'Expected MeituKanKan to open after double-clicking VFS photo');
  if (shotDir) await page.screenshot({ path: `${shotDir}/03-vfs-explorer-kankan.png` });
  console.log('PASS [3/5]: Dynamic VFS + USB mount + photo -> MeituKanKan');

  // === 4. Thunder 5.9 + CMD + TaskManager ===
  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'os.open', appId: 'xunlei', payload: { initialTab: 'downloading', instant: true } },
    { op: 'xunlei.task', action: 'upsert', id: 'dl-402', name: '402_backup_2010.rar', size: '842 MB', progress: 99.8, speed: '0 KB/s', status: 'stalled', eta: '未知' },
    { op: 'wait', ms: 200 },
  ]);
  if (shotDir) {
    await page.screenshot({ path: `${shotDir}/07-thunder5.png` });
    // Open 文件(F) dropdown menu
    await page.click('[data-director-id="xunlei.menu.file"]');
    await new Promise((r) => setTimeout(r, 120));
    await page.screenshot({ path: `${shotDir}/07b-thunder5-menu.png` });
    // Open 配置面板 dialog
    await page.click('[data-director-id="xunlei.toolbar.config"]');
    await new Promise((r) => setTimeout(r, 120));
    await page.screenshot({ path: `${shotDir}/07c-thunder5-config.png` });
    // Close config dialog
    await page.click('.t5-dlg-close');
    await new Promise((r) => setTimeout(r, 80));
    // Click 狗狗搜索 button to open search results tab
    await page.click('.t5-gougou-btn');
    await new Promise((r) => setTimeout(r, 120));
    await page.screenshot({ path: `${shotDir}/07d-thunder5-search.png` });
    // Switch back to 我的下载 tab so task list assertions run
    await page.click('.t5-maintab:first-child');
    await new Promise((r) => setTimeout(r, 80));
  }

  await runSteps([
    { op: 'os.open', appId: 'cmd', payload: { instant: true } },
    { op: 'cmd.run', command: 'netstat -ano | findstr 4402', output: ['  TCP    192.168.1.4:49152   202.108.22.5:8080   ESTABLISHED   4402'] },
    { op: 'os.open', appId: 'task-manager', payload: { initialTab: 'procs', instant: true } },
    { op: 'taskmgr.process', action: 'upsert', id: 'proc-sus', pid: 4402, name: 'svchost_32.exe', cpu: 28, memKb: 64200, desc: '未知后台连接进程', switchTab: true },
    { op: 'wait', ms: 250 },
  ]);

  const xlText = await page.$eval('[data-director-subid="xunlei.task:dl-402"]', (el) => el.textContent);
  assert.ok(xlText?.includes('99.8%'), `Expected 99.8% in xunlei task, got ${xlText}`);
  const cmdText = await page.$eval('[data-director-id="cmd.output"]', (el) => el.textContent);
  assert.ok(cmdText?.includes('4402'), 'Expected 4402 in cmd.output');
  assert.ok(await page.$('[data-director-subid="taskmgr.row:proc-sus"]'), 'Expected taskmgr.row:proc-sus');

  if (shotDir) await page.screenshot({ path: `${shotDir}/04-apps-baofeng-xunlei-cmd-tm.png` });

  await runSteps([{ op: 'taskmgr.process', action: 'kill', id: 'proc-sus' }, { op: 'wait', ms: 120 }]);
  assert.equal(await page.$('[data-director-subid="taskmgr.row:proc-sus"]'), null, 'Expected proc-sus removed');
  console.log('PASS [4/5]: Thunder 5.9 + CMD + TaskManager');

  // === 5. 1:1 QQPlayer (炫黑时尚) ===
  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'os.open', appId: 'qq-player', payload: { instant: true } },
    { op: 'wait', ms: 200 },
  ]);
  assert.ok(await page.$('[data-director-id="qqplayer.screen"]'), 'Expected qqplayer.screen');
  assert.ok(await page.$('[data-director-id="qqplayer.open"]'), 'Expected qqplayer.open center button');
  assert.ok(await page.$('[data-director-id="qqplayer.play"]'), 'Expected qqplayer.play');
  if (shotDir) await page.screenshot({ path: `${shotDir}/05-qqplayer-idle.png` });

  await runSteps([
    { op: 'qqplayer.control', action: 'playlist', open: true },
    { op: 'qqplayer.control', action: 'toolbox', open: true },
    { op: 'wait', ms: 200 },
  ]);
  assert.ok(await page.$('[data-director-id="qqplayer.playlist"]'), 'Expected qqplayer.playlist open');
  assert.ok(await page.$('[data-director-id="qqplayer.toolbox"]'), 'Expected qqplayer.toolbox open');
  if (shotDir) await page.screenshot({ path: `${shotDir}/06-qqplayer-playlist-toolbox.png` });
  console.log('PASS [5/6]: 1:1 QQPlayer (炫黑时尚) idle + playlist + toolbox');

  // === 6. 2010 Classic Websites (hao123, Baidu, Tieba, Discuz! X1.5, A-Island) ===
  await runSteps([
    { op: 'scene', phase: 'desktop', clearWindows: true },
    { op: 'os.open', appId: 'ie6', payload: { pageId: 'hao123', tabId: 't-web', instant: true } },
    { op: 'wait', ms: 200 },
  ]);
  await page.$eval('[data-director-id="window:ie6"]', (el) => {
    const html = el;
    html.style.left = '80px';
    html.style.top = '20px';
    html.style.width = '1060px';
    html.style.height = '640px';
  });
  await new Promise((r) => setTimeout(r, 150));
  if (shotDir) await page.screenshot({ path: `${shotDir}/08a-web-hao123.png` });

  for (const [pageId, file] of [
    ['baidu', '08b-web-baidu.png'],
    ['tieba', '08c-web-tieba.png'],
    ['discuz', '08d-web-discuz.png'],
    ['aisland', '08e-web-aisland.png'],
    ['qzone', '08f-web-qzone.png'],
    ['qq', '08g-web-qq.png'],
    ['sohu', '08h-web-sohu.png'],
  ]) {
    await runSteps([
      { op: 'ie.tab', action: 'navigate', tabId: 't-web', pageId },
      { op: 'wait', ms: 180 },
    ]);
    if (shotDir) await page.screenshot({ path: `${shotDir}/${file}` });
  }
  const shText = await page.$eval('[data-director-id="ie.viewport"]', (el) => el.textContent);
  assert.ok(shText?.includes('嫦娥二号') && shText?.includes('搜狐'), 'Expected Sohu News content');
  console.log('PASS [6/6]: 2010 Websites (8 classic sites)');

  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  console.log('ALL BROWSER E2E VERIFICATIONS PASSED!');
} finally {
  await browser?.close().catch(() => {});
  vite.kill('SIGTERM');
}
