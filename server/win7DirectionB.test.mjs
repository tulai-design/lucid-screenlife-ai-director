import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDirectorScript } from '../src/stages/win7/director/parser.ts';
import { referencedAssets, resolveProjectAssets } from '../src/stages/win7/director/media.ts';
import { visitMedia } from '../src/stages/win7/director/checks.ts';
import { STAGE_CAPABILITIES } from '../src/stages/win7/director/stageCapabilities.ts';

const VIDEO_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

test('Win7 Direction B operations parse cleanly and reject malformed inputs', () => {
  const validScript = [
    JSON.stringify({ op: 'os.open', appId: 'qq-player', payload: { src: `asset:${VIDEO_UUID}`, title: '校门口监控.mp4' } }),
    JSON.stringify({ op: 'qqplayer.control', action: 'load', src: `asset:${VIDEO_UUID}`, title: 'DV_001.mp4', volume: 0.8 }),
    JSON.stringify({ op: 'qqplayer.control', action: 'seek', timeSec: 12.5 }),
    JSON.stringify({ op: 'qqplayer.control', action: 'pause' }),
    JSON.stringify({ op: 'qqplayer.control', action: 'mute', muted: true }),
    JSON.stringify({ op: 'os.open', appId: 'xunlei', payload: { initialTab: 'downloading' } }),
    JSON.stringify({ op: 'xunlei.task', action: 'upsert', id: 'dl-1', name: '402_backup.rar', size: '842 MB', progress: 99.8, speed: '0 KB/s', status: 'stalled', eta: '未知' }),
    JSON.stringify({ op: 'xunlei.task', action: 'remove', id: 'dl-1' }),
    JSON.stringify({ op: 'xunlei.task', action: 'clear' }),
    JSON.stringify({ op: 'qq.file', targetId: 'aze', id: 'file-1', sender: 'friend', fileName: '原图.zip', fileSize: '24.6 MB', progress: 65, status: 'transferring' }),
    JSON.stringify({ op: 'qq.call', targetId: 'aze', kind: 'video', state: 'connected', incoming: true, videoUrl: `asset:${VIDEO_UUID}`, durationText: '00:18' }),
    JSON.stringify({ op: 'cmd.run', command: 'netstat -ano', output: ['  TCP    192.168.1.4:49152   0.0.0.0:0   LISTENING   4402'], clear: false }),
    JSON.stringify({ op: 'taskmgr.process', action: 'upsert', id: 'proc-sus', pid: 4402, name: 'svchost_32.exe', cpu: 24, memKb: 64200, desc: '未知后台服务', switchTab: true }),
    JSON.stringify({ op: 'taskmgr.process', action: 'kill', id: 'proc-sus' }),
    JSON.stringify({ op: 'taskmgr.process', action: 'clear' }),
  ].join('\n');

  const parsed = parseDirectorScript(validScript);
  assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
  assert.equal(parsed.steps.length, 15);

  const invalidCases = [
    { op: 'qqplayer.control', action: 'load' },
    { op: 'qqplayer.control', action: 'seek', timeSec: -2 },
    { op: 'qqplayer.control', action: 'invalid' },
    { op: 'xunlei.task', action: 'upsert' },
    { op: 'xunlei.task', action: 'upsert', id: 't1', progress: 150 },
    { op: 'qq.file', targetId: 'aze', id: 'f1', fileName: 'a.zip', progress: -1 },
    { op: 'qq.call', targetId: 'aze', state: 'unknown' },
    { op: 'cmd.run', output: [123] },
    { op: 'taskmgr.process', action: 'upsert', id: 'p1' },
    { op: 'taskmgr.process', action: 'kill' },
  ];
  for (const item of invalidCases) {
    const res = parseDirectorScript(JSON.stringify(item));
    assert.equal(res.errors.length, 1, `expected error for ${JSON.stringify(item)}`);
  }
});

test('Direction B resolves video assets in qqplayer.control, qq.call and os.fs.add', () => {
  const script = [
    JSON.stringify({ op: 'qqplayer.control', action: 'load', src: `asset:${VIDEO_UUID}`, title: 'clip.mp4' }),
    JSON.stringify({ op: 'qq.call', targetId: 'aze', kind: 'video', state: 'connected', videoUrl: `asset:${VIDEO_UUID}` }),
    JSON.stringify({ op: 'os.fs.add', parentPath: '视频', node: { id: 'v1', name: 'dv.mp4', type: 'file', mediaKind: 'video', videoUrl: `asset:${VIDEO_UUID}` } }),
  ].join('\n');

  assert.deepEqual(referencedAssets(script), [VIDEO_UUID]);
  const resolved = resolveProjectAssets(script, (id) => (id === VIDEO_UUID ? '/resolved/dv.mp4' : undefined));
  assert.equal((resolved.match(/\/resolved\/dv\.mp4/g) || []).length, 3);

  const visited = [];
  for (const line of script.split('\n')) {
    visitMedia(JSON.parse(line), () => assert.fail('unexpected reject'), (_rec, key, ref, kind) => visited.push({ key, ref, kind }));
  }
  assert.equal(visited.length, 3);
  assert.ok(visited.every((v) => v.kind === 'video'));
});

test('stageCapabilities exposes Direction B apps and anchors', () => {
  assert.ok(STAGE_CAPABILITIES['qq-player'].anchors.includes('qqplayer.screen'));
  assert.ok(STAGE_CAPABILITIES.xunlei.anchors.includes('xunlei.task:<任务ID>'));
  assert.ok(STAGE_CAPABILITIES.cmd.anchors.includes('cmd.output'));
  assert.ok(STAGE_CAPABILITIES['task-manager'].anchors.includes('taskmgr.row:<进程ID>'));
  assert.ok(STAGE_CAPABILITIES['360-softmgr'].anchors.includes('softmgr.action:<软件ID>'));
  assert.ok(STAGE_CAPABILITIES['meitu-xiuxiu'].anchors.includes('xiuxiu.set-wallpaper'));
  assert.ok(STAGE_CAPABILITIES.qq.anchors.includes('qq.file:<文件ID>'));
  assert.ok(STAGE_CAPABILITIES.qq.anchors.includes('qq.call.panel:<好友ID>'));
});

test('Direction C camera multi-target fit and save/restore parse cleanly', () => {
  const valid = parseDirectorScript([
    JSON.stringify({ op: 'camera.fit', targets: ['qq.msg:m1', 'qq.chat.input:aze'], fill: 0.85, duration: 400 }),
    JSON.stringify({ op: 'camera.save', name: 'mid-chat' }),
    JSON.stringify({ op: 'camera.restore', name: 'mid-chat', duration: 500, easing: 'gentle' }),
    JSON.stringify({ op: 'camera.save' }),
    JSON.stringify({ op: 'camera.restore' }),
  ].join('\n'));
  assert.equal(valid.errors.length, 0, JSON.stringify(valid.errors));
  assert.equal(valid.steps.length, 5);

  assert.equal(parseDirectorScript(JSON.stringify({ op: 'camera.fit', targets: [] })).errors.length, 1);
  assert.equal(parseDirectorScript(JSON.stringify({ op: 'camera.save', name: '' })).errors.length, 1);
  assert.equal(parseDirectorScript(JSON.stringify({ op: 'camera.restore', name: '  ' })).errors.length, 1);
});

test('QQPlayer 1:1 op parses, resolves video asset, and registers capabilities', () => {
  const valid = parseDirectorScript([
    JSON.stringify({ op: 'os.open', appId: 'qq-player', payload: { title: '毕业典礼.mp4', playlistOpen: true } }),
    JSON.stringify({ op: 'qqplayer.control', action: 'load', src: `asset:${VIDEO_UUID}`, title: '毕业典礼.mp4' }),
    JSON.stringify({ op: 'qqplayer.control', action: 'rate', rate: 1.5 }),
    JSON.stringify({ op: 'qqplayer.control', action: 'playlist', open: true }),
    JSON.stringify({ op: 'qqplayer.control', action: 'toolbox', open: true }),
  ].join('\n'));
  assert.equal(valid.errors.length, 0, JSON.stringify(valid.errors));
  assert.equal(parseDirectorScript(JSON.stringify({ op: 'qqplayer.control', action: 'load' })).errors.length, 1);
  assert.equal(parseDirectorScript(JSON.stringify({ op: 'qqplayer.control', action: 'rate', rate: 4 })).errors.length, 1);
  assert.ok(STAGE_CAPABILITIES['qq-player'].anchors.includes('qqplayer.play'));
  assert.ok(STAGE_CAPABILITIES['qq-player'].anchors.includes('qqplayer.toolbox'));
});
