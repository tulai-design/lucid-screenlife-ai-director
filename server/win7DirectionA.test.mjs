import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDirectorScript } from '../src/stages/win7/director/parser.ts';
import { declaredStepDuration } from '../src/stages/win7/director/timing.ts';
import { referencedAssets, resolveProjectAssets } from '../src/stages/win7/director/media.ts';
import { visitMedia } from '../src/stages/win7/director/checks.ts';
import { STAGE_CAPABILITIES } from '../src/stages/win7/director/stageCapabilities.ts';
import { createInitialVfs } from '../src/stages/win7/data/vfs.ts';

const ASSET_UUID = '11111111-2222-3333-4444-555555555555';

test('Win7 Direction A operations parse cleanly and reject malformed inputs', () => {
  const validScript = [
    JSON.stringify({ op: 'qq.scrollLock', targetId: 'aze', locked: true }),
    JSON.stringify({ op: 'scroll', target: 'qq.chat.messages:aze', intoView: 'qq.msg:m-old-1', align: 'center', duration: 600, easing: 'smooth' }),
    JSON.stringify({ op: 'scroll', target: 'ie.viewport', by: 240 }),
    JSON.stringify({ op: 'scroll', target: 'notepad.textarea', to: 'top', duration: 0 }),
    JSON.stringify({
      op: 'ie.page',
      page: {
        id: 'tieba-1',
        title: '【求助】二手相机卡里的照片 - 百度贴吧',
        address: 'http://tieba.baidu.com/p/8910421',
        theme: 'forum',
        siteName: '百度贴吧',
        blocks: [
          { id: 'floor-1', kind: 'post', author: '陈默', time: '2010-10-12 22:14', text: '卡里最后一张打不开', imageUrl: `asset:${ASSET_UUID}` },
        ],
      },
    }),
    JSON.stringify({ op: 'ie.tab', action: 'open', tabId: 'tab-tieba', pageId: 'tieba-1' }),
    JSON.stringify({ op: 'ie.tab', action: 'switch', tabId: 'tab-tieba' }),
    JSON.stringify({ op: 'ie.tab', action: 'navigate', pageId: 'qzone' }),
    JSON.stringify({ op: 'ie.tab', action: 'close', tabId: 'tab-tieba' }),
    JSON.stringify({ op: 'os.fs.mount', id: 'sd-canon', name: 'CANON_DC (F:)', desc: '3.2 GB 可用，共 4.0 GB', usedPercent: 20, notify: true, openExplorer: true }),
    JSON.stringify({
      op: 'os.fs.add',
      parentPath: 'CANON_DC (F:)',
      node: { id: 'photo-last', name: 'IMG_0814.JPG', type: 'file', mediaKind: 'image', imageUrl: `asset:${ASSET_UUID}`, date: '2010-09-12 18:42' },
    }),
    JSON.stringify({ op: 'os.fs.unmount', id: 'sd-canon', notify: true }),
    JSON.stringify({ op: 'os.fs.reset' }),
  ].join('\n');

  const parsed = parseDirectorScript(validScript);
  assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
  assert.equal(parsed.steps.length, 13);

  const invalidCases = [
    { op: 'scroll', target: 'ie.viewport' },
    { op: 'scroll', target: 'ie.viewport', to: -10 },
    { op: 'scroll', target: 'ie.viewport', intoView: 'ie.block:a', align: 'invalid' },
    { op: 'qq.scrollLock', targetId: 'aze', locked: 'yes' },
    { op: 'ie.page', page: { id: '', title: 'x', blocks: [] } },
    { op: 'ie.tab', action: 'switch' },
    { op: 'ie.tab', action: 'navigate' },
    { op: 'os.fs.mount', id: 'u1', name: 'USB (F:)', usedPercent: 120 },
    { op: 'os.fs.add', parentPath: '文档', node: { id: 'n1', name: 'a.txt', type: 'drive' } },
  ];
  for (const item of invalidCases) {
    const res = parseDirectorScript(JSON.stringify(item));
    assert.equal(res.errors.length, 1, `expected error for ${JSON.stringify(item)}`);
  }
});

test('scroll reports exact declared duration and resolves media assets in ie.page and os.fs.add', () => {
  assert.deepEqual(declaredStepDuration({ op: 'scroll', target: 'ie.viewport', to: 'bottom' }), { ms: 480, timing: 'exact' });
  assert.deepEqual(declaredStepDuration({ op: 'scroll', target: 'ie.viewport', by: 200, duration: 750 }), { ms: 750, timing: 'exact' });

  const script = [
    JSON.stringify({
      op: 'ie.page',
      page: { id: 'p1', title: 'T', blocks: [{ id: 'b1', imageUrl: `asset:${ASSET_UUID}` }] },
    }),
    JSON.stringify({
      op: 'os.fs.add',
      parentPath: '图片',
      node: { id: 'f1', name: 'pic.jpg', type: 'file', mediaKind: 'image', imageUrl: `asset:${ASSET_UUID}` },
    }),
  ].join('\n');

  assert.deepEqual(referencedAssets(script), [ASSET_UUID]);
  const resolved = resolveProjectAssets(script, (id) => (id === ASSET_UUID ? '/resolved/pic.jpg' : undefined));
  assert.match(resolved, /"imageUrl":"\/resolved\/pic\.jpg"/);

  const visited = [];
  const rejected = [];
  for (const line of script.split('\n')) {
    visitMedia(JSON.parse(line), (p) => rejected.push(p), (_rec, key, ref, kind) => visited.push({ key, ref, kind }));
  }
  assert.equal(rejected.length, 0);
  assert.equal(visited.length, 2);
  assert.ok(visited.every((v) => v.kind === 'image' && v.ref === `asset:${ASSET_UUID}`));

  // os.open ie6 with pageId is allowed, external url is still rejected
  const ieRejected = [];
  visitMedia({ op: 'os.open', appId: 'ie6', payload: { pageId: 'p1', tabId: 'tab-1' } }, (p) => ieRejected.push(p), () => {});
  assert.equal(ieRejected.length, 0);
  visitMedia({ op: 'os.open', appId: 'ie6', payload: { url: 'https://example.com' } }, (p) => ieRejected.push(p), () => {});
  assert.equal(ieRejected.length, 1);
});

test('stageCapabilities and VFS factory expose Direction A anchors and isolated state', () => {
  assert.ok(STAGE_CAPABILITIES.qq.anchors.includes('qq.msg:<消息ID>'));
  assert.ok(STAGE_CAPABILITIES.ie6.anchors.includes('ie.viewport'));
  assert.ok(STAGE_CAPABILITIES.ie6.anchors.includes('ie.tab:<标签ID>'));
  assert.ok(STAGE_CAPABILITIES.ie6.anchors.includes('ie.block:<块ID>'));
  assert.ok(STAGE_CAPABILITIES.desktop.anchors.includes('explorer.content'));
  assert.ok(STAGE_CAPABILITIES.desktop.anchors.includes('explorer.item:<节点ID>'));

  const a = createInitialVfs();
  const b = createInitialVfs();
  a.vfs['计算机'].push({ id: 'usb-test', name: 'USB (F:)', type: 'drive', icon: 'drive-usb' });
  assert.equal(b.vfs['计算机'].some((n) => n.id === 'usb-test'), false);
});
