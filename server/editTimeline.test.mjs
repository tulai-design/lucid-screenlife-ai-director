import test from 'node:test';
import assert from 'node:assert/strict';
import { trimScript } from '../src/director/editTimeline.ts';
import { timelines } from '../src/stages/installed/timelines.ts';
import { cutTracks } from '../src/stages/galgame/cut/editing.ts';
import { readProduction } from '../src/stages/galgame/production.ts';
import { compileStory } from '../src/stages/galgame/engine/compile.ts';
import { compileTimeline } from '../src/stages/galgame/engine/timeline.ts';

const jsonl = steps => steps.map(step => JSON.stringify(step)).join('\n');
const desktop = await timelines.win7('', new AbortController().signal);

test('desktop trims ripple blocking actions only, and preserve lines, annotations and concurrent instructions', async () => {
  const source = '// Scene 01\r\n\r\n  ' + jsonl([
    { op: 'subtitle', text: '你好', duration: 900 }, { op: 'wait', ms: 600 },
    { op: 'camera.creep', duration: 5000 },
    { op: 'parallel', steps: [{ op: 'wait', ms: 100 }, { op: 'camera.fade', opacity: .1, duration: 700 }] },
    { op: 'qq.incoming', from: 'friend', text: '再见', readMs: 200, typingMs: 300 },
  ]).replaceAll('\n', '\r\n');
  const { clips, duration, positioning } = await desktop(source);
  assert.equal(positioning, 'replay'); assert.equal(duration, 1800);
  assert.deepEqual(clips.map(c => c.start), [0, 0, 600, 600, 600, 1300]);
  assert.ok(clips[3].trim === undefined && clips[4].trim === undefined);
  const longer = trimScript(source, clips[0].line, clips[0].trim, 1400);
  assert.equal(longer, source.replace('900', '1400'));
  assert.equal((await desktop(longer)).duration, 1800);
  const ripple = await desktop(trimScript(longer, clips[1].line, clips[1].trim, 1100));
  assert.equal(ripple.duration, 2300);
  assert.equal(ripple.clips.at(-1).start, 1800);
  const typing = clips.at(-1);
  assert.equal((await desktop(trimScript(source, typing.line, typing.tail, 600))).duration, 2100);
});

test('desktop array imports retain the array format and the selected instruction', async () => {
  const script = '[{"op":"wait","ms":10},{"op":"wait","ms":20}]';
  const { clips } = await desktop(script);
  assert.deepEqual(JSON.parse(trimScript(script, 2, clips[1].trim, -1)).map(s => s.ms), [10, 0]);
  assert.throws(() => trimScript(script, 1, clips[0].trim, NaN));
});

test('desktop click timing includes the actual press and release pauses once', async () => {
  const { clips, duration } = await desktop(jsonl([{ op: 'cursor.click', x: 0, y: 0 }, { op: 'cursor.dblclick', x: 0, y: 0 }]));
  assert.equal(clips[1].start, 540 + 75 + 80);
  assert.equal(duration, clips[1].start + 580 + 2 * 45 + 85 + 100);
});

async function project(source) {
  const parsed = readProduction(source);
  assert.deepEqual(parsed.errors, []);
  const story = await compileStory(parsed.manifest, parsed.script);
  const cut = await compileTimeline(story, parsed.edits, new Map([[story.manifest.assets.voice.sha256, 800]]));
  return cutTracks(cut, parsed);
}

test('dialogue tracks use the compiled cut, respect recorded voice minima and shift word cues without restarting BGM', async () => {
  const source = jsonl([
    { op: 'work', title: '雨后', assets: { voice: { type: 'audio', src: 'asset:12345678-1234-4123-8123-123456789abc' } } },
    { op: 'audio.play', id: 'music', track: 'bgm', asset: 'piano' },
    { op: 'say', id: 'a', text: '下雨了。', durationMs: 800, voice: 'voice' },
    { op: 'say', id: 'b', text: '明天见', durationMs: 500, direction: { cues: [{ phrase: '明天', sound: 'bell' }] } },
    { op: 'wait', id: 'c', ms: 100 }, { op: 'end', id: 'd', text: '完' },
  ]);
  const { clips } = await project(source);
  const first = clips[0];
  assert.equal(first.trim.min, 800);
  assert.equal(trimScript(source, first.line, first.trim, 10), source);
  const next = await project(trimScript(source, first.line, first.tail, 500));
  assert.equal(next.duration, 1900);
  assert.equal(next.clips.find(c => c.track === '配音').length, 800);
  assert.deepEqual(next.clips.filter(c => c.track === '配乐').map(c => c.length), [1900]);
  assert.equal(next.clips.find(c => c.track === '音效').start - clips.find(c => c.track === '音效').start, 500);
  assert.equal(next.clips.find(c => c.line === 5).start, 1800);
  assert.ok(!trimScript(source, first.line, first.trim, undefined).split('\n')[2].includes('durationMs'));
});
