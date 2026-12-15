import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCut, endings, lines } from '../src/studio/demoStory.ts';
import { readProduction } from '../src/stages/galgame/production.ts';
import { compileStory } from '../src/stages/galgame/engine/compile.ts';
import { compileTimeline } from '../src/stages/galgame/engine/timeline.ts';

for (const [key, ending] of Object.entries(endings)) {
  test(`studio demo uses bundled assets and plays the selected script through ${key}`, async () => {
    const demo = demoCut(key);
    const { errors, manifest, info, script, edits, steps } = readProduction(demo.script, true);
    assert.deepEqual(steps.filter(({ step }) => step.op === 'say').map(({ line }) => demo.captions.get(line).text),
      [...lines.map(line => line.text), ending.text]);
    assert.deepEqual(errors, []);
    assert.deepEqual(info.assets, {});
    const story = await compileStory(manifest, script);
    const cut = await compileTimeline(story, edits);
    assert.equal(cut.ending, 'end');
    assert.equal(cut.durationMs, 15000);
    assert.deepEqual(cut.beats.map(beat => beat.frame.prompt.text), [...lines.map(line => line.text), ending.text]);
    assert.equal(cut.beats.at(-1).frame.prompt.direction.cues[0].expression, ending.expression);
  });
}
