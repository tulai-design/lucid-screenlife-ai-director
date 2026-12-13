import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneMarkers, resolveSceneTitle } from '../src/director/scriptScenes.ts';
import { evidenceLayout, stageStepLocation } from '../src/director/stageEvidence.ts';

const wait = '{"op":"wait","ms":900}';
test('scene list and execution evidence share boundaries for combined, split and renamed markers', () => {
  for (const heading of ['// Scene 02 / Beat 01', '// ===== Scene 02 =====\n// Beat 01', '// Scene 02：偷登 QQ\n// Beat 01']) {
    const script = [wait, heading, wait, '// Beat 02', wait, '// Scene 03', wait].join('\n');
    const steps = script.split('\n').flatMap((line, i) => line === wait ? [{ line: i+1 }] : []);
    const scenes = sceneMarkers(script, steps);
    const layout = evidenceLayout(script, steps);
    assert.deepEqual(scenes.map(s => s.sceneId), ['初始化', 'Scene 02', 'Scene 03']);
    assert.deepEqual(scenes.map(s => s.throughLine), layout.markers.map(s => s.throughLine));
    assert.equal(resolveSceneTitle('Scene 02', scenes).match.count, 2);
    assert.deepEqual(steps.map(step => stageStepLocation(layout, step.line).beatId), [null,'Beat 01','Beat 02',null]);
  }
});
test('duplicate titles require a choice and unmarked scripts have one fallback', () => {
  const scenes = sceneMarkers(['// 1. 日落',wait,'// 2. 日落',wait].join('\n'), [{line:2},{line:4}]);
  assert.equal(resolveSceneTitle('日落', scenes).match, undefined);
  assert.equal(sceneMarkers(wait,[{line:1}])[0].sceneId,'Scene 01');
});
