import { readFile } from 'node:fs/promises';
import { BUNDLED_REPLAYS } from '../src/portfolio/works.ts';
import { prepareReplayScript } from '../src/portfolio/replayScript.ts';
import { guide, guideScene, guideStep, sampleProject } from '../src/studio/demoFlow.ts';
import { respond } from '../src/studio/demoServices.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCut, endings, lines } from '../src/studio/demoStory.ts';
import { readProduction } from '../src/stages/galgame/production.ts';
import { compileStory } from '../src/stages/galgame/engine/compile.ts';
import { compileTimeline } from '../src/stages/galgame/engine/timeline.ts';

for (const [key, ending] of Object.entries(endings)) {
  test(`studio demo uses bundled assets and plays the selected script through ${key}`, async () => {
    const demo = demoCut(key);
    const { errors, manifest, info, script, edits, steps } = readProduction(demo.script, 'local');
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


test('featured visual novel is a self-contained linear replay with the selected ending', async () => {
  const reel = BUNDLED_REPLAYS.get('summer-sky');
  const source = await readFile(new URL(`../public${reel.src}`, import.meta.url), 'utf8');
  const script = prepareReplayScript(reel.stageBinding.stageId, source, null, () => assert.fail('unexpected local asset'));
  const parsed = readProduction(script, 'replay');
  assert.deepEqual(parsed.errors, []);
  const cut = await compileTimeline(await compileStory(parsed.manifest, parsed.script), parsed.edits);
  assert.equal(cut.ending, 'true_end');
});

test('guided studio matches each preset with or without a composer mention and leaves edits to free chat', () => {
  for (const { id, prompt } of guide) {
    assert.equal(guideStep(prompt), id);
    assert.equal(guideStep(prompt.replace(/^@\S+ /, '')), id);
    assert.equal(guideStep(`${prompt} 我想自己写。`), undefined);
    assert.ok(guideScene(id).length >= 2);
    assert.ok(guideScene(id).some(line => line.member === 'director' && line.text.length > 65));
  }
  assert.ok(guideScene('story').some(line => line.manuscript?.includes(endings.promise.text)));
  assert.equal(guideScene('cut').at(-1).ending, 'promise');
  assert.equal(guideScene('revise').at(-1).ending, 'surprise');
});

test('free studio streams a scripted response as the mentioned member and respects stop', async () => {
  const input = { messages: [{ text: '换个悬疑结尾' }], script: demoCut('promise').script,
    stageBinding: { stageId: 'galgame' }, team: { mentions: ['writer'], members: [] } };
  const events = [];
  const controller = new AbortController();
  await respond(input, controller.signal, event => events.push(event));
  assert.equal(events[0].type, 'member-joined');
  assert.equal(events[1].member, 'writer');
  assert.equal(events.at(-1).type, 'message-end');
  assert.ok(events.at(-1).text.includes(endings.surprise.text));
  assert.equal(events.map(e => e.delta).join(''), events.at(-1).text);
  await assert.rejects(respond(input, controller.signal, event => {
    if (event.type === 'text-delta') controller.abort();
  }), { name: 'AbortError' });
});

test('a free image request can be stopped during mock generation without a late image or guide advancement', async () => {
  const controller = new AbortController();
  const events = [];
  const input = { messages: [{ text: '帮我生图' }], stageBinding: { stageId: 'galgame' }, artifactScope: { projectId: sampleProject } };
  await assert.rejects(respond(input, controller.signal, event => {
    events.push(event);
    if (event.type === 'tool') controller.abort();
  }), { name: 'AbortError' });
  assert.equal(events.at(-1).tool.name, 'generate_image');
  assert.equal(events.at(-1).tool.state, 'running');
  assert.ok(events.every(event => !event.demo && !event.media));
});
