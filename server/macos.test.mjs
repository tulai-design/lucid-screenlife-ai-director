import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import {
  appIds,
  conversations,
  dockLayout,
  fit,
  icon,
  photos,
  songs,
  wallpapers,
  windows,
} from '../src/stages/macos/desktop.ts';

test('Dock keeps its group spacing and window targets aligned as Preview opens', () => {
  const { tiles } = dockLayout(1366, false);
  assert.equal(tiles[1].x - tiles[0].x, 58);
  assert.deepEqual(
    tiles.filter((tile) => tile.divider).map((tile) => tile.id),
    ['wechat', 'downloads'],
  );
  for (const screen of [970, 1024, 1366]) {
    for (const preview of [false, true]) {
      const dock = dockLayout(screen, preview);
      assert.ok(dock.width <= screen - 16);
      assert.equal(
        dock.tiles.some((tile) => tile.id === 'preview'),
        preview,
      );
      assert.equal(dock.tiles[0].x, -dock.tiles.at(-1).x);
      for (let i = 1; i < dock.tiles.length; i++) {
        const tile = dock.tiles[i];
        assert.equal(tile.x - dock.tiles[i - 1].x, dock.pitch + (tile.divider ? 26 : 0));
      }
    }
  }
});

test('Mac window focus and minimization preserve the restored frame and stacking order', () => {
  const area = { width: 1280, height: 800 };
  const initial = windows([], { type: 'open', id: 'safari', area });
  let stack = windows(initial, { type: 'open', id: 'wechat', area });
  stack = windows(stack, { type: 'zoom', id: 'safari' });
  assert.ok(stack.at(-1).zoom);
  stack = windows(stack, { type: 'minimize', id: 'safari' });
  assert.equal(stack.filter((w) => !w.mini).at(-1).id, 'wechat');
  stack = windows(stack, { type: 'open', id: 'safari', area });
  assert.equal(stack.length, 2);
  assert.ok(stack.at(-1).zoom && !stack.at(-1).mini);
  stack = windows(stack, { type: 'desktop' });
  assert.ok(stack.every((w) => w.mini));
  assert.equal(windows(stack, { type: 'close', id: 'wechat' }).length, 1);
  assert.equal(initial[0].mini, undefined);
});

test('Mac windows stay between the menu bar and Dock at the minimum desktop size', () => {
  const size = { width: 970, height: 650 };
  for (const id of appIds) {
    const win = windows([], { type: 'open', id, area: size })[0];
    const r = fit({ ...win, x: 1900, y: -50, w: 2300, h: 1300 }, size);
    assert.ok(r.y >= 27 && r.x >= 0 && r.x + r.w <= size.width && r.y + r.h <= size.height - 85);
  }
});

test('Mac assets are local and new sessions have independent conversations', async () => {
  const threads = conversations();
  threads.wechat[0].draft = 'test';
  assert.equal(conversations().wechat[0].draft, undefined);
  const files = [
    ...wallpapers,
    ...[...appIds, 'trash', 'downloads', 'apps', 'folder'].map(icon),
    ...photos.map((p) => p.src),
    ...songs.map((s) => s.src),
    ...Object.values(threads).flatMap((list) => list.map((c) => c.avatar)),
    '/iphone/clips/4119.mp4',
  ];
  for (const path of files) await access(new URL('../public' + path, import.meta.url));
});
