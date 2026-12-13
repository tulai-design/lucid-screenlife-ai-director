import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inspectStage } from './stageCatalog.ts';
import { stageBinding, supportsPublication } from '../src/stages/registry.ts';
import { productionStageFor } from '../src/stages/production.ts';
import { example, galgameAgent } from '../src/stages/galgame/agent.ts';
import { readProduction } from '../src/stages/galgame/production.ts';
import { builtins } from '../src/stages/galgame/catalog.ts';
import { capabilitiesFor, directorMessages, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import { CREW_ROLES } from '../src/director/crewProtocol.ts';
import { writingFor } from '../src/director/artifactValidation.ts';
import { validateDeliveredScript } from '../src/director/scriptDelivery.ts';
import { locateBeat, checkBeatResult } from '../src/director/beatRevision.ts';
import { creativeMode } from '../src/director/creationIntent.ts';
import { evidenceLayout, candidateBeat, stageStepLocation } from '../src/director/stageEvidence.ts';

const stage = productionStageFor('galgame');
const input = { stageBinding: stageBinding(stage.id), title: '寄存的明天', episode: { number: 1, title: '归还', summary: '' },
  messages: [{ role: 'user', text: '直接开拍' }], assets: [], script: '', workspaceTools: true, stageCheck: true, manuscriptStorage: true,
  artifactScope: { projectId: 'test', episodeId: 'e', runId: randomUUID() }, stageFraming: stage.fixedFraming, videoExport: { preset: '16:9' } };

test('Galgame crew gets only the selected stage tools, script, skills and schemas', () => {
  assert.equal(supportsPublication('galgame'), false);
  for (const role of CREW_ROLES) {
    const access = capabilitiesFor(role, input);
    const prompt = role === 'director' ? directorMessages(input, access)[0] : memberSystemPrompt(role, input, access);
    assert.match(prompt.content, /Galgame/);
    assert.doesNotMatch(JSON.stringify([access.tools, access.skills, prompt]), /Win7|Windows 7|qq\.login|os\.open|deleted_draft|wallpaperRef|"windows"|"cursor"/i);
    assert.equal(access.names.has('export_mp4'), role === 'director');
    if (role === 'director') {
      const tool = access.tools.find(t => t.function.name === 'export_mp4');
      assert.deepEqual(Object.keys(tool.function.parameters.properties).sort(), ['quality', 'resolution']);
      assert.equal(capabilitiesFor(role, { ...input, videoExport: undefined }).names.has('export_mp4'), false);
    }
    for (const name of ['prepare_episode_publication', 'set_publication_artwork']) assert.equal(access.names.has(name), false);
    assert.ok(galgameAgent.roles[role]);
  }
  const detail = inspectStage({ ops: galgameAgent.operations }, new Set(), false, galgameAgent).output.operations;
  const say = detail.find(schema => schema.properties.op.const === 'say');
  assert.ok(say.properties.holdMs && say.properties.direction.properties.cues);
  assert.ok(!galgameAgent.operations.includes('choice'));
  assert.deepEqual(stage.parseDirectorScript(example).errors, []);
  assert.equal(creativeMode({ ...input, scriptCandidates: [{}], messages: [{ role: 'user', text: `请修改粗剪 V1 的这一处，其他节拍保持不变。\n${stage.describeCue(example, 9)}\n多停半秒。` }] }), 'cut');
});

test('built-in temporary art and audio match the checked-in media by content', async () => {
  const root = new URL('../public/galgame/last-train/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
  assert.deepEqual(builtins, manifest.assets);
  for (const asset of Object.values(builtins)) assert.equal(createHash('sha256').update(await readFile(new URL(asset.file, root))).digest('hex'), asset.sha256);
});

test('project media refs round trip only through the work header', () => {
  const id = randomUUID();
  const source = example.replace('"op":"work"', `"op":"work","assets":{"local":{"type":"image","src":"asset:${id}"}}`).replace('station.night', 'local');
  assert.deepEqual(stage.referencedAssets(source), [id]);
  assert.throws(() => validateDeliveredScript(stage.id, source, []));
  validateDeliveredScript(stage.id, source, [{ ref: `asset:${id}` }]);
  const resolved = stage.resolveProjectAssets(source, key => key === id ? `blob:http://localhost/${id}` : undefined);
  assert.equal(readProduction(resolved, true).errors.length, 0);
  for (const unsafe of [resolved, source.replace(`asset:${id}`, 'https://example.org/image.png'), source.replace(`asset:${id}`, '/files/test.webp')]) {
    assert.equal(stage.parseDirectorScript(unsafe).errors[0].line, 3);
  }
  assert.throws(() => stage.resolveProjectAssets(source, () => undefined));
});

test('production validation keeps physical lines, rejects invalid anchors, missing media and ambiguous paths', () => {
  assert.deepEqual(stage.parseDirectorScript(''), { steps: [], errors: [] });
  const lines = example.split('\n');
  for (const [source, line] of [[example.replace('station.night', 'absent'), 4], [example.replace('"phrase":"明天"', '"phrase":"昨天"'), 9],
    [example.replace('"op":"say"', '"op":"choice"'), 6], [example.replace('"id":"promise"', '"id":"promise","holdMs":-1'), 9],
    [example.replace('"id":"promise"', '"id":"intro"'), 9], [example + '\n' + lines[4], 11], [lines.slice(0, 9).join('\n'), 9]]) {
    const parsed = stage.parseDirectorScript(source);
    assert.ok(parsed.errors.some(e => e.line === line), JSON.stringify(parsed.errors));
  }
  assert.equal(readProduction(lines.slice(0, 6).join('\n'), true, true).errors.length, 0);
});

test('a selected line may gain 500 ms, never change a neighbouring line or the confirmed speaker', () => {
  const script = example.replace('// Beat 02\n', '');
  const { steps } = stage.parseDirectorScript(script), layout = evidenceLayout(script, steps);
  const parent = { script, execution: input.stageBinding, lineMap: steps.map(({line}) => ({ beat: candidateBeat(stageStepLocation(layout, line)), lines: { start: line, end: line } })) };
  const request = 'Scene 01 / Beat 01 · 节点 promise，多停半秒';
  assert.throws(() => locateBeat(parent, request.replace('promise', 'missing')));
  assert.throws(() => locateBeat(parent, request.replace('节点 promise', '')));
  const range = locateBeat(parent, request);
  assert.deepEqual(locateBeat(parent, 'Scene 01 / Beat 01 · 节点 promise · 陆遥「第二场要大声一点。」 · 00:03.10\n多停半秒'), range);
  const changed = script.replace('"id":"promise"', '"id":"promise","holdMs":500');
  assert.match(checkBeatResult(script, changed, range).changes[0], /500/);
  for (const bad of [changed.replace('500', '400'), changed.replace('那就', '不如'), changed.replace('寄存柜', '储物柜')]) {
    assert.throws(() => checkBeatResult(script, bad, range));
  }
  const body = { title: '寄存的明天', scenes: [{ id: 'Scene 01', title: '归还', timeAnchor: '黄昏', objective: '相遇', hook: '归期', beats: [
    { id: 'Beat 01', screenAction: '看向站台', visualIntent: '留白', emotion: '期待', subtext: '守约', triggers: [], pacing: '停一拍', requires: ['image','audio','sound_effect'],
      dialogue: [{ characterId: 'lu', delivery: 'spoken', text: '那就明天见。' }] }] }] };
  const data = { ...body, idempotencyKey: randomUUID() };
  assert.ok(writingFor(stage.id).saveManuscriptSchema.safeParse(data).success);
  assert.ok(!writingFor('win7').saveManuscriptSchema.safeParse(data).success);
  assert.deepEqual(stage.candidateIssues(changed, { body }), []);
  assert.ok(stage.candidateIssues(changed.replace('"actor":"lu","text"', '"text"'), { body }).length);
});
