import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from 'puppeteer-core';

// This isolated build replaces only the four registration lists. It has no Agent endpoint or credentials.
const fixture = resolve('server/fixtures/textStage');
const server = await createServer({
  configFile: false, appType: 'custom', publicDir: false, cacheDir: 'node_modules/.vite-stage-test',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  resolve: { alias: [{ find: /^\.\/installed\/(manifests|contracts|adapters|agents)\.ts$/, replacement: `${fixture}/$1.mjs` }] },
  optimizeDeps: { entries: [], include: ['zod'] },
  plugins: [{ name: 'isolated-stage', configureServer(vite) {
    vite.middlewares.use((req, res, next) => {
      const location = new URL(req.url, 'http://localhost');
      if (!['/', '/stage/test-text'].includes(location.pathname)) return next();
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><body>' + (location.pathname === '/' ? '' : '<script type="module" src="/server/fixtures/textStage/frame.mjs"></script>'));
    });
  } }],
});
let browser;
try {
  await server.listen();
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error));
  await page.goto(server.resolvedUrls.local[0]);
  const result = await page.evaluate(async () => {
    const { stageBinding, matchesStage, supportsExport, DEFAULT_STAGE } = await import('/src/stages/registry.ts');
    const { stageBindingSchema } = await import('/src/director/productionContract.ts');
    const { createProject, listEpisodes, listChats } = await import('/src/studio/projectStore.ts');
    const { artifactRef, artifactSchema } = await import('/src/director/artifactProtocol.ts');
    const { writingFor } = await import('/src/director/artifactValidation.ts');
    const { editManuscript } = await import('/src/director/manuscriptEditing.ts');
    const { parseArtifactCommand } = await import('/src/director/artifactTools.ts');
    const { capabilitiesFor } = await import('/src/director/agentPrompts.ts');
    const { CREW_ROLES } = await import('/src/director/crewProtocol.ts');
    const { saveArtifact, readArtifact } = await import('/src/studio/artifactStore.ts');
    const { persistTrial } = await import('/src/studio/productionArtifacts.ts');
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const { completeStageCheck } = await import('/src/director/scriptDelivery.ts');
    const { prepareReplayScript } = await import('/src/portfolio/replayScript.ts');
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    const id = () => crypto.randomUUID();
    const binding = stageBinding('test-text'), other = stageBinding('win7');
    assert(DEFAULT_STAGE.id === 'win7' && !matchesStage(other, binding), 'Stage identity lost');
    assert(!supportsExport('test-text', 'browser') && !supportsExport('test-text', 'server'), 'Unimplemented export advertised');
    assert(!stageBindingSchema.safeParse({ ...binding, stageId: 'play-only' }).success, 'Free-play stage accepted');
    const create = async stageId => {
      const project = await createProject({ id: `local-${id()}`, title: '初见', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now(), stageId });
      const [episode] = await listEpisodes(project.id), [chat] = await listChats(project.id);
      assert(episode.stageId === stageId, 'Episode inherited the wrong stage');
      const input = { stageBinding: stageBinding(stageId), title: '初见', messages: [{ role: 'user', text: '开拍' }], script: '', assets: [],
        workspaceTools: true, stageCheck: true, manuscriptStorage: true, artifactScope: { projectId: project.id, episodeId: episode.id, runId: id() } };
      for (const role of CREW_ROLES) {
        const access = capabilitiesFor(role, input);
        assert(access.stage.id === stageId, `Wrong stage for ${role}`);
        if (stageId === binding.stageId) assert(!/win7|deleted_draft|wallpaper|"windows"|"cursor"|qq\.login/i.test(JSON.stringify(access.tools)), 'Desktop tool leaked');
      }
      return { ...input.artifactScope, chatId: chat.id, taskId: id(), actor: 'writer' };
    };
    const [scope, desktop] = await Promise.all([create(binding.stageId), create(other.stageId)]);
    const save = (scope, kind, body) => saveArtifact(scope, { kind, summary: '初见', body, idempotencyKey: id() });
    const draft = { title: '初见', scenes: [{ id: 'Scene 01', title: '港口', timeAnchor: '黄昏', objective: '相遇', hook: '船来了',
      beats: [{ id: 'Beat 01', visualIntent: '留白', screenAction: '显示段落', emotion: '期待', subtext: '等了很久', pacing: '停一拍', triggers: [],
        requires: ['page'], dialogue: [{ characterId: 'a', delivery: 'paragraph', text: '你来了。' }] }] }] };
    writingFor(binding.stageId).saveManuscriptSchema.parse({ ...draft, idempotencyKey: id() });
    assert(!writingFor(other.stageId).saveManuscriptSchema.safeParse({ ...draft, idempotencyKey: id() }).success, 'Wrong stage accepted dialogue');
    const source = await save(scope, 'manuscript', draft);
    assert(!artifactSchema.safeParse({ ...source, stageId: other.stageId }).success, 'Cross-stage manuscript accepted');
    const next = editManuscript(source.body, { edits: [{ sceneId: 'Scene 01', beatId: 'Beat 01', field: 'dialogue', index: 0, before: '你来了', after: '好久不见' }] }, '第一场第一拍改成好久不见');
    const manuscript = artifactRef(await saveArtifact(scope, { kind: 'manuscript', body: next, manuscriptParent: artifactRef(source), summary: '修改问候', idempotencyKey: id() }));
    const framing = { preset: '16:9', stageScale: 'normal' };
    const board = { manuscript, execution: { ...binding, framing, seed: 0 }, scenes: [{ sceneId: 'Scene 01', initialLayout: { alignment: 'center', reservedAreas: [] },
      beats: [{ beatId: 'Beat 01', transition: 'cut', anchors: ['page'], camera: { focus: 'page', scale: 1, durationMs: 0, resetAt: '场末' }, subtitlePolicy: 'none', subtitleRegions: [], assets: [] }] }] };
    const camera = { ...scope, taskId: id(), actor: 'cinematographer' };
    const saveBoard = async args => {
      writingFor(binding.stageId).saveStoryboardSchema.parse(args);
      const command = parseArtifactCommand('save_storyboard', args);
      return artifactRef(await saveArtifact(camera, { kind: 'storyboard', ...command.data }));
    };
    const first = await saveBoard({ body: board, summary: '换段', idempotencyKey: id() });
    const stored = await readArtifact(scope, first);
    assert(stored.body.scenes[0].initialLayout.alignment === 'center', 'Layout lost');
    const revised = structuredClone(stored.body);
    revised.scenes[0].initialLayout.alignment = 'left';
    const ref = await saveBoard({ body: revised, previous: first, summary: '左对齐', idempotencyKey: id() });
    assert(ref.revision === first.revision + 1 && (await readArtifact(scope, ref)).body.scenes[0].initialLayout.alignment === 'left', 'Storyboard revision lost');
    const savedDraft = await readArtifact(camera, manuscript);
    const script = JSON.stringify({ op: 'page.show', text: savedDraft.body.scenes[0].beats[0].dialogue[0].text });
    const checkId = id();
    sessionStorage.setItem('wrong-stage', '1');
    const mismatch = await checkStagePlayback({ stageBinding: binding, checkId: id(), script }, { ...framing, baseUrl: null, library: new Map() }, AbortSignal.timeout(10000));
    assert(mismatch.status === 'unavailable' && !mismatch.evidence && mismatch.issues[0].code === 'stage', 'Accepted a substituted iframe');
    sessionStorage.removeItem('wrong-stage');
    const report = await checkStagePlayback({ stageBinding: binding, checkId, script }, { ...framing, baseUrl: null, library: new Map() }, AbortSignal.timeout(10000));
    assert(completeStageCheck(script, report), JSON.stringify(report));
    assert(report.audit.rules.reading.status === 'unavailable', 'Missing reading samples were treated as observed');
    const refs = await persistTrial({ ...scope, taskId: id(), actor: 'script_engineer' }, script, checkId, report, manuscript, [ref]);
    const check = await readArtifact(scope, refs.check);
    assert(!artifactSchema.safeParse({ ...check, stageId: other.stageId }).success, 'Cross-stage trial accepted');
    assert(await readArtifact(desktop, refs.candidate).then(() => false, () => true), 'Cross-project read accepted');
    return { text: check.body.sceneStates[0].world.paragraph, script: prepareReplayScript(binding.stageId, script, null, () => ''), stage: check.stageId };
  });
  assert.deepEqual(result, { text: '好久不见。', script: '{"op":"page.show","text":"好久不见。"}', stage: 'test-text' });
  console.log('PASS: two isolated project bindings, seven roles, manuscript and storyboard revisions, iframe playback, evidence and replay preparation.');
} finally { await browser?.close(); await server.close(); }
