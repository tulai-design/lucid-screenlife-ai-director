import { declaredStepDuration } from '../src/stages/win7/director/timing.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { productionStageFor } from '../src/stages/production.ts';
const { parseDirectorScript } = productionStageFor('win7');
import { SOUND_URLS, BUILTIN_SOUND_IDS } from '../src/stages/win7/director/soundCatalog.ts';
import { STAGE_CAPABILITIES } from '../src/stages/win7/director/stageCapabilities.ts';
test('all catalogued sound IDs parse and samples exist', async () => {
  for (const id of BUILTIN_SOUND_IDS) assert.deepEqual(parseDirectorScript(JSON.stringify({ op: 'audio.sfx', sound: id })).errors, []);
  for (const url of Object.values(SOUND_URLS)) await access(new URL('../public' + url, import.meta.url));
  assert.equal(STAGE_CAPABILITIES.audio.sounds.length, BUILTIN_SOUND_IDS.length);
  assert.ok(parseDirectorScript('{"op":"audio.sfx","sound":"invented-rain"}').errors.length);
});
test('media commands reject infinite waits and invalid volume or geometry', () => {
  const invalid = [
    { op: 'audio.play', src: 'test.wav', volume: 2 },
    { op: 'audio.play', src: 'test.wav', loop: true, wait: true },
    { op: 'audio.volume', id: 'rain', volume: -.1 },
    { op: 'video.play', id: 'clip', src: 'test.mp4', loop: true, wait: true },
    { op: 'video.play', id: 'clip', src: 'test.mp4', width: 0 },
    { op: 'video.play', id: 'clip', src: '' },
  ];
  for (const step of invalid) assert.ok(parseDirectorScript(JSON.stringify(step)).errors.length, JSON.stringify(step));
  assert.deepEqual(parseDirectorScript('{"op":"audio.volume","id":"rain","volume":0,"duration":1000}\n{"op":"video.play","id":"clip","src":"./assets/clip.mp4","muted":true,"wait":true}\n{"op":"video.stop","id":"clip"}').errors, []);
  assert.deepEqual(declaredStepDuration({ op: 'audio.volume', duration: 1000 }), { ms: 1000, timing: 'exact' });
});
