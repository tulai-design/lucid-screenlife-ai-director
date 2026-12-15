import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { compileStory } from '../src/stages/galgame/engine/compile.ts';
import { advance, replay, rollback, snapshot, restore, startRun } from '../src/stages/galgame/engine/run.ts';
import { compileTimeline, sampleTimeline } from '../src/stages/galgame/engine/timeline.ts';
import { checkRoute, coverage } from '../src/stages/galgame/engine/routes.ts';

const root = new URL('../public/galgame/last-train/', import.meta.url);
const other = new URL('./fixtures/galgame/', import.meta.url);
const json = async url => JSON.parse(await readFile(url, 'utf8'));
const manifest = await json(new URL('manifest.json', root));
const source = await readFile(new URL(manifest.script, root), 'utf8');
const train = await compileStory(manifest, source);
const routes = await json(new URL('routes.json', other));
const postcard = await compileStory(await json(new URL('manifest.json', other)), await readFile(new URL('postcard.jsonl', other), 'utf8'));
const next = (story, run, option, elapsed = 10) => advance(story, run, { node: run.frame.node, elapsed, ...(option ? { option } : {}) });
const at = (node, route = routes[0]) => {
  const run = checkRoute(train, route);
  const pos = run.inputs.findIndex(input => input.node === node);
  assert.ok(pos >= 0);
  return replay(train, run.inputs.slice(0, pos));
};
const tinyManifest = { ...manifest, variables: { hasTicket: true } };
delete tinyManifest.afterEnding;
const tiny = (...steps) => compileStory({ ...tinyManifest, entry: steps[0].id }, steps.map(step => JSON.stringify(step)).join('\n'));
const end = { op: 'end', id: 'end', text: '完' };
const code = name => error => error.issues?.some(issue => issue.code === name && issue.line >= 1 && issue.file);

test('routes are explicit and independent of edge and ending coverage', () => {
  assert.deepEqual(train.warnings, []);
  const part = coverage(train, routes, ['A', 'B']);
  assert.deepEqual(part.missingEdges, []);
  assert.deepEqual(part.missingEndings, []);
  assert.deepEqual(part.missingRoutes, ['C']);
  const all = coverage(train, routes);
  assert.deepEqual(all.passed, ['A', 'B', 'C']);
  assert.deepEqual(all.runs.map(run => run.variables.gaveLetter), [false, true, true]);
  assert.deepEqual(all.runs.map(run => run.ending), ['sweet_end', 'true_end', 'sweet_end']);
  assert.equal(checkRoute(train, routes[0], 3).status, 'unverified');
  assert.equal(checkRoute(train, { ...routes[0], choices: [] }).status, 'failed');
  assert.equal(checkRoute(train, { ...routes[0], ending: 'true_end' }).status, 'failed');
  assert.equal(checkRoute(train, { ...routes[0], choices: [routes[0].choices[0], routes[1].choices[1]] }).at.node, 'final_choice');
});

test('a route-local dialogue revision changes only the pencil reply on C and preserves its inline cues', async () => {
  const invitation = train.steps.find(step => step.id === 'pencil_reply');
  const revise = text => compileStory(manifest, source.replace(JSON.stringify(invitation.text), JSON.stringify(text)));
  await assert.rejects(revise('明天要不要去挑个风铃？'), error =>
    error.issues.some(issue => issue.code === 'CUE' && issue.node === 'pencil_reply' && issue.file === manifest.script));

  const text = '五点见。明天我还要找你借橡皮。';
  const revised = await revise(text);
  assert.notEqual(revised.digest, train.digest);
  const changes = [];
  for (const route of routes) {
    const before = checkRoute(train, route), after = checkRoute(revised, route);
    assert.equal(after.status, 'passed');
    assert.deepEqual(after, { ...before, digest: revised.digest });
    let original = startRun(train), current = startRun(revised);
    for (const input of after.inputs) {
      const expected = structuredClone(original.frame);
      if (expected.node === 'pencil_reply') {
        changes.push(route.name);
        assert.notEqual(expected.prompt.text, text);
        expected.prompt.text = text;
      }
      assert.deepEqual(current.frame, expected, `${route.name} / ${input.node}`);
      original = advance(train, original, input);
      current = advance(revised, current, input);
    }
    assert.deepEqual(current.frame, original.frame);
  }
  assert.deepEqual(changes, ['C']);
});

test('merging routes preserve letter state, locks, loop tracks and a single bell event', () => {
  const a = at('final_choice'), b = at('final_choice', routes[1]);
  assert.ok(a.frame.prompt.options[0].locked);
  assert.throws(() => next(train, a, 'promise_forever'), code('OPTION'));
  assert.equal(next(train, b, 'promise_forever').frame.node, 'reply');
  assert.equal(a.frame.world.background, 'station.night');
  assert.deepEqual(Object.keys(a.frame.world.loops), ['bgs', 'bgm']);
  assert.deepEqual(a.frame.sounds, []);
  assert.deepEqual(rollback(train, a).frame.sounds, ['bell']);
  assert.throws(() => advance(train, a, { node: 'choice_room', elapsed: 1, option: 'go_together' }), code('INPUT'));
});

test('rollback truncates the old route and loading verifies both the package and the legal state', async () => {
  let run = at('final_choice');
  for (let i = 0; i < 4; i++) run = rollback(train, run);
  assert.equal(run.frame.node, 'choice_room');
  assert.equal(run.frame.world.variables.gaveLetter, false);
  assert.equal(next(train, run, 'hand_letter').frame.node, 'letter_react');
  const raw = JSON.parse(JSON.stringify(snapshot(train, run, 507)));
  assert.deepEqual(restore(train, raw), { run, elapsed: 507 });
  assert.throws(() => restore(postcard, raw), /版本/);
  assert.throws(() => snapshot(postcard, run), /版本/);
  assert.throws(() => rollback(postcard, run), /版本/);
  assert.throws(() => next(postcard, run), /版本/);
  assert.throws(() => snapshot(train, run, -1), /时间/);
  const changed = await compileStory(manifest, source.replace('借我一下橡皮', '借我用下橡皮'));
  assert.throws(() => restore(changed, raw), /版本/);
  const changedAssets = structuredClone(manifest);
  changedAssets.assets.piano.sha256 = 'f'.repeat(64);
  const revised = await compileStory(changedAssets, source);
  assert.throws(() => restore(revised, raw), /版本/);
  raw.world.variables.gaveLetter = true;
  assert.throws(() => restore(train, raw), /路线/);
});

test('a second work uses the same VM with repeated nodes, text interpolation, time waits and numeric conditions', () => {
  const initial = startRun(postcard);
  assert.match(initial.frame.prompt.text, /北海.*2/);
  const waiting = next(postcard, initial);
  assert.throws(() => next(postcard, waiting), code('INPUT'));
  const again = next(postcard, waiting, undefined, 500);
  assert.equal(again.frame.time, 510);
  assert.match(again.frame.prompt.text, /北海.*1/);
  assert.deepEqual(rollback(postcard, again), initial);
  const run = checkRoute(postcard, { name: 'post', choices: [], ending: 'delivered' });
  assert.equal(run.status, 'passed');
  assert.equal(run.trace.filter(node => node === 'read').length, 2);
  assert.equal(replay(postcard, run.inputs).frame.time, 1000);
});

test('invalid control flow, assets and variables have structured diagnostics with source lines', async () => {
  await assert.rejects(compileStory(manifest, '\n// comment\n{'), e => e.issues[0].line === 3 && e.issues[0].file === manifest.script);
  await assert.rejects(tiny(end, end), code('DUPLICATE'));
  await assert.rejects(tiny({ id: 'a', op: 'jump', target: 'missing' }), code('TARGET'));
  await assert.rejects(tiny({ id: 'a', op: 'jump', target: 'a' }), code('NO_EXIT'));
  await assert.rejects(tiny({ id: 'a', op: 'bg.show', asset: 'piano' }, end), code('ASSET'));
  await assert.rejects(tiny({ id: 'a', op: 'add', variable: 'hasTicket', value: 1 }, end), code('TYPE'));
  await assert.rejects(tiny({ id: 'a', op: 'say', text: '{{name}}' }, end), code('VARIABLE'));
  await assert.rejects(tiny({ id: 'a', op: 'say', text: '完' }), code('FALLTHROUGH'));
  await assert.rejects(tiny({ ...end, script: 'extra' }), code('INSTRUCTION'));
  assert.equal((await tiny(end, { ...end, id: 'lost' })).warnings[0].code, 'UNREACHABLE');
});

test('runtime bounds conditional loops and refuses choices with no possible input', async () => {
  const when = { variable: 'hasTicket', test: 'eq', value: true };
  const loop = await tiny({ id: 'a', op: 'jump', target: 'a', when }, end);
  assert.equal(checkRoute(loop, { name: 'loop', choices: [], ending: 'end' }).status, 'unverified');
  const dead = await tiny({ id: 'a', op: 'choice', text: '走吗', options: [{ id: 'go', target: 'end', text: '走', when: { ...when, value: false } }] }, end);
  assert.throws(() => startRun(dead), code('NO_CHOICE'));
});

test('actor fallback and audio events preserve instruction order without retaining one-shots', async () => {
  const story = await tiny({ id: 'a', op: 'actor.show', actor: 'xia', expression: 'absent', slot: 'left' },
    { id: 'b', op: 'audio.play', asset: 'rain', track: 'se' }, { id: 'c', op: 'audio.play', asset: 'bell', track: 'se' },
    { id: 'd', op: 'say', text: '风停了。', voice: 'bell' }, end);
  assert.equal(story.warnings[0].code, 'EXPRESSION');
  const first = startRun(story);
  assert.deepEqual(first.frame.sounds, ['rain', 'bell']);
  assert.equal(first.frame.prompt.voice, 'bell');
  assert.equal(first.frame.world.actors.left.image, 'xia.quiet');
  assert.deepEqual(next(story, first).frame.sounds, []);
});

test('every published sample asset matches its declared digest', async () => {
  for (const { file, sha256 } of Object.values(manifest.assets)) {
    const content = await readFile(new URL(file, root));
    assert.equal(createHash('sha256').update(content).digest('hex'), sha256, file);
  }
});

test('all demo dialogue is available for isolated playback with validated effects', async () => {
  const { showcase } = await import('../src/stages/galgame/progress.ts');
  const clips = showcase(train);
  assert.deepEqual(clips.map(run => run.frame.node), train.steps.filter(step => step.op === 'say').map(step => step.id));
  assert.deepEqual(showcase(postcard), []);
  assert.equal(clips.find(run => run.frame.node === 'breeze').frame.prompt.direction.layout, 'novel');
  const say = { op: 'say', id: 'a', text: '风停了。' };
  await assert.rejects(tiny({ ...say, direction: { cues: [{ phrase: '雨', style: 'gold' }] } }, end), code('CUE'));
  await assert.rejects(tiny({ ...say, direction: { camera: 'other' } }, end), code('INSTRUCTION'));
  await assert.rejects(compileStory({ ...manifest, theme: { ...manifest.theme, accent: 'url(file)' } }, source), code('MANIFEST'));
});

test('history preserves exact inputs and the route map distinguishes branches with the same ending', async () => {
  const { history, milestone, pathLabels } = await import('../src/stages/galgame/progress.ts');
  const [a, b, c] = routes.map(route => replay(train, checkRoute(train, route).inputs));
  assert.equal(new Set([a,b,c].map(milestone)).size, 3);
  assert.deepEqual(pathLabels(train, c.inputs), ['把信推过那条线', '问她明天几点放学']);
  const lines = history(train, a);
  assert.equal(lines.find(line => line.frame.node === 'choice_room').selected, '把信塞进书包，替她撑伞');
  for (const { frame, index } of lines) assert.deepEqual(replay(train, a.inputs.slice(0, index)).frame, frame);
});

test('the nine audition groups cover every preset once and keep story frames isolated', async () => {
  const { presets, slots } = await import('../src/stages/galgame/engine/effects.ts');
  const { samples, groups, effectsOf } = await import('../src/stages/galgame/effects/catalog.ts');
  const { showcase } = await import('../src/stages/galgame/progress.ts');
  const { directionSchema } = await import('../src/stages/galgame/engine/protocol.ts');
  assert.equal(groups.length, 9);
  assert.equal(Object.keys(slots).length, 8);
  assert.deepEqual(Object.values(slots).flat().sort(), Object.keys(presets).sort());
  const clips = showcase(train), copy = structuredClone(clips);
  const examples = groups.flatMap(group => samples(train, clips, group));
  const codes = new Set(examples.map(example => example.code));
  assert.equal(codes.size, examples.length);
  for (const [field, entries] of Object.entries(presets)) {
    for (const id of Object.keys(entries)) assert.ok(codes.has(`${field}.${id}`), `${field}.${id}`);
  }
  for (const { code, name, run } of examples) {
    const { prompt, node } = run.frame;
    assert.equal(node, `preview.${code}`);
    assert.equal(train.index.has(node), false);
    if (code === 'choice.timer') { assert.equal(prompt.kind, 'choice'); continue; }
    const d = directionSchema.parse(prompt.direction);
    assert.ok(effectsOf(d).length);
    if (!code.startsWith('cue.') && code !== 'draft') assert.ok(effectsOf(d).includes(name), code);
    await tiny({ id: 'line', op: 'say', actor: prompt.speaker, text: prompt.text, direction: d }, end);
  }
  assert.deepEqual(clips, copy);
});

test('effect references, masks, ending variants and ordered cues fail at their source', async () => {
  const line = { id: 'line', op: 'say', actor: 'xia', text: '海风停了。' };
  for (const [direction, issue] of [
    [{ target: 'absent', movement: 'nod' }, 'ACTOR'],
    [{ cues: [{ phrase: '风', sound: 'xia.quiet' }] }, 'ASSET'],
    [{ cues: [{ phrase: '风', expression: 'absent' }] }, 'CUE'],
    [{ cues: [{ phrase: '风' }, { phrase: '海' }] }, 'CUE'],
    [{ transition: 'rule' }, 'MASK'], [{ mask: 'mask.ripple' }, 'MASK'],
    [{ transition: 'rule', mask: 'rain' }, 'ASSET'], [{ particle: 'absent' }, 'INSTRUCTION'],
  ]) await assert.rejects(tiny({ ...line, direction }, end), e => e.issues.some(item => item.line === 1 && item.code === issue));
  await assert.rejects(compileStory({ ...manifest, afterEnding: { ...manifest.afterEnding, ending: 'breeze' } }, source), code('ENDING'));
});

test('timed choices enforce a legal fallback on the logical clock and retain saved time', async () => {
  const choice = { op: 'choice', id: 'pick', text: '走吗？', timer: { ms: 4000, fallback: 'stay' },
    options: [{ id: 'go', text: '走', target: 'go' }, { id: 'stay', text: '留', target: 'end' }] };
  const go = { ...end, id: 'go' };
  const story = await tiny(choice, go, end);
  const initial = startRun(story);
  assert.deepEqual(initial.frame.prompt.timer, choice.timer);
  assert.equal(next(story, initial, 'go', 3999).frame.node, 'go');
  const timeout = next(story, initial, undefined, 4000);
  assert.equal(timeout.frame.node, 'end');
  assert.equal(timeout.inputs[0].option, 'stay');
  assert.deepEqual(replay(story, timeout.inputs), timeout);
  assert.deepEqual(restore(story, snapshot(story, initial, 1234)), { run: initial, elapsed: 1234 });
  assert.throws(() => next(story, initial, 'go', 4000), code('TIMER'));
  const when = { variable: 'hasTicket', test: 'eq', value: true };
  await assert.rejects(tiny({ ...choice, options: [choice.options[0], { ...choice.options[1], when }] }, go, end), code('TIMER'));
  await assert.rejects(tiny({ ...choice, timer: { ms: 1100, fallback: 'missing' } }, go, end), code('TIMER'));
});

async function compileReel() {
  const { afterEnding, reel, ...shared } = manifest;
  return compileStory({ ...shared, ...reel }, await readFile(new URL(reel.script, root), 'utf8'));
}

test('the bonus short uses the same compiler, nine reachable scenes and its own ending', async () => {
  const { showcase } = await import('../src/stages/galgame/progress.ts');
  const bonus = await compileReel();
  assert.deepEqual(bonus.warnings, []);
  assert.equal(showcase(bonus).length, 9);
  assert.equal(checkRoute(bonus, { name: 'reel', choices: [], ending: 'reel.end' }).status, 'passed');
  assert.equal(train.index.has(manifest.reel.entry), false);
});

test('the linear cut extends one beat without shifting earlier cues or restarting the music', async () => {
  const story = await compileReel();
  const timing = await json(new URL('reel.timing.json', root));
  const v1 = await compileTimeline(story, timing);
  const v2 = await compileTimeline(story, { ...timing, 'reel.ask': { ...timing['reel.ask'], holdMs: 500 } });
  assert.equal(v1.storyDigest, v2.storyDigest);
  assert.notEqual(v1.digest, v2.digest);
  assert.equal((await compileTimeline(story, timing)).digest, v1.digest);
  assert.equal(v1.durationMs, 34000);
  assert.equal(v2.durationMs, 34500);
  for (const cut of [v1, v2]) {
    const { frame } = replay(story, cut.inputs);
    assert.equal(frame.node, 'reel.end');
    assert.equal(frame.time, cut.durationMs);
    assert.deepEqual(frame.world.loops, { bgm: { asset: 'piano', since: 0 }, bgs: { asset: 'rain', since: 0 } });
  }
  assert.deepEqual(v1.sounds, [
    { node: 'reel.message', atMs: 3290, asset: 'bell' },
    { node: 'reel.minute', atMs: 16400, asset: 'bell' },
  ]);
  assert.deepEqual(v2.sounds, [v1.sounds[0], { ...v1.sounds[1], atMs: 16900 }]);
  assert.deepEqual(v2.beats.map(b => b.frame), v1.beats.map(({ frame }) =>
    frame.time < 11800 ? frame : { ...frame, time: frame.time + 500 }));
  assert.equal(sampleTimeline(v1, 11800).frame.node, 'reel.static');
  assert.equal(sampleTimeline(v2, 11800).frame.node, 'reel.ask');
  assert.equal(sampleTimeline(v2, 12300).frame.node, 'reel.static');
});

test('sampling time restores the visible line, including edits and inline expressions, without firing sounds', async () => {
  const cut = await compileTimeline(await compileReel(), await json(new URL('reel.timing.json', root)));
  const smile = sampleTimeline(cut, 9089);
  assert.equal(sampleTimeline(cut, 9088).expression, undefined);
  assert.equal(smile.expression, 'smile');
  assert.equal(sampleTimeline(cut, 12720).shake, 1);
  for (const ms of [11800, 15200, 16400]) assert.deepEqual(sampleTimeline(cut, ms).frame.world.actors, {});
  assert.equal(sampleTimeline(cut, 21400).frame.world.actors.right.image, 'xia.smile');
  assert.deepEqual(sampleTimeline(cut, 16400).frame.sounds, []);
  const reply = sampleTimeline(cut, 27365);
  assert.equal(reply.shown, 2 * reply.line.draft.length + 1);
  assert.deepEqual(sampleTimeline(cut, 9089), smile);
  assert.equal(sampleTimeline(cut, 33999).frame.node, 'reel.letter');
  for (const outside of [-1, 34000, NaN]) assert.equal(sampleTimeline(cut, outside), undefined);
});

test('speech, on-screen action and text run concurrently, with exactly one additional hold', async () => {
  // Use a registered audio asset as a stand-in for measured voice metadata.
  const story = await tiny({ id: 'ask', op: 'say', text: '好吗？', voice: 'bell' },
    { id: 'pause', op: 'wait', ms: 300 }, end);
  const measured = new Map([[manifest.assets.bell.sha256, 2600]]);
  const short = { ask: { actionMs: 2000, holdMs: 500 } };
  const cut = await compileTimeline(story, short, measured);
  assert.deepEqual(cut.inputs, [{ node: 'ask', elapsed: 3100 }, { node: 'pause', elapsed: 300 }]);
  assert.equal(sampleTimeline(cut, 2599).voiceOffsetMs, 2599);
  assert.equal(sampleTimeline(cut, 2600).voiceOffsetMs, undefined);
  assert.equal(sampleTimeline(cut, 3100).frame.node, 'pause');
  assert.equal((await compileTimeline(story, { ask: { actionMs: 3000 } }, measured)).durationMs, 3300);
  await assert.rejects(compileTimeline(story, short), code('VOICE_DURATION'));
  await assert.rejects(compileTimeline(story, { ask: { durationMs: 2200 } }, measured), code('BEAT_TOO_SHORT'));
});

test('linear timing reports invalid edits and cannot silently choose or reuse an ambiguous beat', async () => {
  const story = await tiny({ id: 'hello', op: 'say', text: '你好', direction: { cues: [{ phrase: '好', pause: 800 }] } }, end);
  await assert.rejects(compileTimeline(story, { hello: { durationMs: 200 } }), code('BEAT_TOO_SHORT'));
  await assert.rejects(compileTimeline(story, { hello: { holdMs: -10 } }), code('TIMING'));
  await assert.rejects(compileTimeline(story, { missing: { holdMs: 100 } }), code('TIMING_TARGET'));
  await assert.rejects(compileTimeline(train), e => e.issues[0].node === 'choice_room' && code('CHOICE')(e));
  await assert.rejects(compileTimeline(postcard), code('REPEATED_BEAT'));
  await assert.rejects(compileTimeline(await tiny(end)), code('EMPTY_CUT'));
});

test('typing follows visible glyphs, ignores erasure, punctuation and instant spans, and preserves timing', async () => {
  const script = [
    { op: 'say', id: 'ticket', text: '车票， 明天见！', direction: { cues: [
      { phrase: '明天', pause: 500, speed: 'instant' }, { phrase: '见', speed: 'slow' },
    ] } },
    { op: 'say', id: 'draft', text: '走。', direction: { draft: '留' } },
    { op: 'say', id: 'quiet', text: '嘘。', direction: { muteTyping: true } }, end,
  ].map(s => JSON.stringify(s)).join('\n');
  const make = async typingSound => compileTimeline(await compileStory({ ...tinyManifest, entry: 'ticket', typingSound }, script));
  const on = await make(true), off = await make(false);
  assert.equal(off.durationMs, on.durationMs);
  assert.notEqual(off.digest, on.digest);
  assert.ok(off.beats.every(beat => !beat.keys.length));
  assert.deepEqual(on.beats[0].keys, [{ index: 0, atMs: 47 }, { index: 6, atMs: 810 }]);
  assert.deepEqual(on.beats[1].keys.map(c => c.index), [0, 2]);
  assert.deepEqual(on.beats[2].keys, []);
  for (const { frame, keys } of on.beats) for (const key of keys) {
    assert.equal(sampleTimeline(on, frame.time + key.atMs - 1).shown, key.index);
    assert.equal(sampleTimeline(on, frame.time + key.atMs).shown, key.index + 1);
  }
});
