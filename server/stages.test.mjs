import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { test } from 'node:test';
import { STAGES, DEFAULT_STAGE, simulatorPath, resolveStage, studioStagePath } from '../src/stages/registry.ts';
import { productionStageFor } from '../src/stages/production.ts';
import { agentStageFor } from '../src/stages/agents.ts';
import { BUNDLED_REPLAYS, FEATURED_EXAMPLES } from '../src/portfolio/works.ts';
import { inspectStage } from './stageCatalog.ts';

function route(href) {
  const { pathname, searchParams } = new URL(href, 'http://localhost');
  return resolveStage(pathname, searchParams);
}

test('simulator list and unknown paths never load a desktop implicitly', async () => {
  for (const path of ['/simulator', '/simulator?mode=check', '/simulator/unknown', '/simulator/win7/other', '/stage/missing', '/stage/win7?mode=unknown', '/other']) {
    assert.equal(route(path), undefined, path);
  }
  assert.equal(new Set(STAGES.map(item => item.id)).size, STAGES.length);
  for (const item of STAGES) {
    assert.match(item.id, /^[a-z0-9-]+$/);
    assert.deepEqual(route(simulatorPath(item.id)), { id: item.id, mode: 'simulator' });
    await access(new URL(`../public${item.cover}`, import.meta.url));
  }
  assert.deepEqual(route('/simulator/win7?mode=check'), { id: 'win7', mode: 'simulator' });
});

test('examples and studio modes open the intended stage without the chooser', () => {
  for (const { episodes } of FEATURED_EXAMPLES) {
    for (const episode of episodes) {
      if (episode.replayId) {
        assert.equal(episode.replayUrl, `/replay/${episode.replayId}`);
        assert.deepEqual(BUNDLED_REPLAYS.get(episode.replayId)?.stageBinding, episode.stageBinding);
      } else assert.deepEqual(route(episode.replayUrl), { id: 'win7', mode: 'simulator' });
    }
  }
  assert.deepEqual(route('/simulator?story=demo-test&autoplay=1&hud=0'), { id: 'win7', mode: 'simulator' });
  for (const mode of ['preview', 'check', 'replay', 'offline-export']) {
    const url = studioStagePath(mode, DEFAULT_STAGE.id);
    assert.deepEqual(route(url), { id: DEFAULT_STAGE.id, mode });
  }
});

test('the Agent catalog, script parser and browser stage use the same Win7 definition', () => {
  const { id, name, engineVersion, capabilityVersion } = DEFAULT_STAGE;
  const previous = new Set();
  for (const args of [{}, { app: 'qq' }, { op: 'qq.login' }, { op: 'qq.login' }]) {
    assert.deepEqual(inspectStage(args, previous, false, agentStageFor(id)).output.stage, { id, name, engineVersion, capabilityVersion });
  }
  const example = inspectStage({ app: 'qq' }, new Set(), false, agentStageFor(id)).output.example;
  assert.equal(productionStageFor(id).id, 'win7');
  assert.deepEqual(productionStageFor(id).parseDirectorScript(example).errors, []);
});

test('production stages have consistent authoring, renderer and Agent versions and fail closed', async () => {
  const { PRODUCTION_MANIFESTS, stageBinding, supportsExport } = await import('../src/stages/registry.ts');
  const { stageBindingSchema } = await import('../src/director/productionContract.ts');
  const { contractsFor } = await import('../src/stages/contracts.ts');
  const { agentStageForBinding } = await import('../src/stages/agents.ts');
  const { stageContracts } = await import('../src/stages/installed/contracts.ts');
  const { agentProfiles } = await import('../src/stages/installed/agents.ts');
  const { productionAdapters } = await import('../src/stages/installed/adapters.ts');
  const ids = entries => entries.map(item => item.id).sort();
  assert.deepEqual(ids(STAGES), ['galgame', 'iphone', 'macos', 'win7']);
  assert.deepEqual(route('/simulator/macos'), { id: 'macos', mode: 'simulator' });
  assert.equal(route('/stage/macos'), undefined);
  assert.throws(() => stageBinding('macos'));
  assert.deepEqual(route('/simulator/iphone'), { id: 'iphone', mode: 'simulator' });
  assert.equal(route('/stage/iphone'), undefined);
  assert.throws(() => stageBinding('iphone'));
  assert.deepEqual(ids(PRODUCTION_MANIFESTS), ['galgame', 'win7']);
  assert.deepEqual(route('/simulator/galgame'), { id: 'galgame', mode: 'simulator' });
  assert.deepEqual(route('/stage/galgame'), { id: 'galgame', mode: 'preview' });
  assert.deepEqual(route('/stage/galgame?mode=replay'), { id: 'galgame', mode: 'replay' });
  assert.deepEqual(route('/stage/galgame?mode=offline-export'), { id: 'galgame', mode: 'offline-export' });
  for (const entries of [stageContracts, agentProfiles, productionAdapters]) assert.deepEqual(ids(entries), ids(PRODUCTION_MANIFESTS));
  for (const stage of PRODUCTION_MANIFESTS) {
    const binding = stageBinding(stage.id);
    assert.ok(stageBindingSchema.safeParse(binding).success);
    for (const entry of [contractsFor(stage.id), agentStageForBinding(binding), productionStageFor(stage.id)]) {
      assert.equal(entry.id, stage.id);
      assert.equal(entry.engineVersion, binding.engineVersion);
      assert.equal(entry.capabilityVersion, binding.capabilityVersion);
    }
    for (const field of ['stageId', 'engineVersion', 'capabilityVersion']) {
      const bad = { ...binding, [field]: 'retired' };
      assert.equal(stageBindingSchema.safeParse(bad).success, false);
      assert.throws(() => agentStageForBinding(bad));
    }
    for (const mode of ['browser', 'server']) assert.equal(supportsExport(stage.id, mode), true);
  }
  for (const id of [undefined, '', 'test-text', '__proto__']) {
    for (const lookup of [stageBinding, productionStageFor, contractsFor, agentStageFor]) assert.throws(() => lookup(id));
    assert.throws(() => studioStagePath('check', id));
  }
});

test('shared production and playback modules do not import the desktop implementation', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  for (const folder of ['src/director', 'src/studio', 'src/portfolio', 'server']) {
    const root = new URL(`../${folder}/`, import.meta.url);
    const files = await readdir(root, { recursive: true });
    for (const file of files.filter(name => /\.tsx?$/.test(name) && !name.startsWith('fixtures/'))) {
      const code = await readFile(new URL(file, root), 'utf8');
      assert.doesNotMatch(code, /(?:from\s*|import\s*\()\s*['"][^'"]*stages\/win7\//, `${folder}/${file}`);
    }
  }
});
