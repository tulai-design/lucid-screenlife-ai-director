import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
import { manuscriptBody, execution } from '../../server/fixtures/productionContracts.mjs';

const temp = await mkdtemp(join(tmpdir(), 'lucid-artifacts-'));
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', value => { logs += value; }); vite.stderr.on('data', value => { logs += value; });
let browser;
try {
  for (let i = 0; !await fetch(origin).then(r => r.ok).catch(() => false); i++) { if (i > 100) throw new Error(logs); await new Promise(resolve => setTimeout(resolve, 100)); }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 960 }); await page.goto(`${origin}/studio`); await page.waitForSelector('.studio-chat-welcome');
  const saved = await page.evaluate(async ({ manuscriptBody, execution }) => {
    const db = await import('/src/studio/projectStore.ts');
    const store = await import('/src/studio/artifactStore.ts');
    const { artifactRef, sameArtifact } = await import('/src/director/artifactProtocol.ts');
    const { database, result, write } = await import('/src/studio/workspaceDatabase.ts');
    const { artifactIssues } = await import('/src/director/artifactValidation.ts');
    const assert = (value, message) => { if (!value) throw new Error(message); };
    const rejects = async (work, code) => {
      try { await work(); } catch (error) {
        const issues = artifactIssues(error);
        assert(issues.some(issue => issue.code === code), `${code}: ${JSON.stringify(issues)}`);
        return issues;
      }
      throw new Error(`Expected ${code}`);
    };
    const projectId = 'local-g03-artifacts';
    await db.createProject({ stageId: 'win7', id: projectId, title: '工件版本验收', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
    const [episode] = await db.listEpisodes(projectId), [chat] = await db.listChats(projectId);
    const scope = { projectId, episodeId: episode.id, chatId: chat.id, taskId: crypto.randomUUID(), runId: crypto.randomUUID(), actor: 'writer' };
    const manuscriptWrite = { kind: 'manuscript', body: manuscriptBody, summary: '深夜 · 原稿', idempotencyKey: crypto.randomUUID() };
    const manuscript = await store.saveArtifact(scope, manuscriptWrite);
    const ms = artifactRef(manuscript);
    assert(episode.stageId === 'win7' && ms.stageId === episode.stageId, 'Stage ownership missing');
    const stageProject = await db.getProject(projectId);
    for (const stageId of [undefined, 'test-text', '__proto__']) {
      const id = `local-invalid-${crypto.randomUUID()}`;
      const rejected = await db.createProject({ ...stageProject, id, stageId }).then(() => false, () => true);
      assert(rejected && !await db.getProject(id), 'A missing or unknown stage created a project');
    }
    const moved = await db.updateEpisode(projectId, episode.id, value => ({ ...value, stageId: 'test-text' })).then(() => true, () => false);
    assert(!moved && (await db.getEpisodeForExport(projectId, episode.id)).stageId === 'win7', 'Episode switched stages');
    await rejects(() => store.readArtifact(scope, { ...ms, stageId: 'test-text' }), 'STALE_ARTIFACT');
    const oversized = structuredClone(manuscriptWrite); oversized.idempotencyKey = crypto.randomUUID();
    oversized.body.scenes[0].beats = Array.from({ length: 100 }, (_, i) => ({ ...manuscriptBody.scenes[0].beats[0], id: `Beat ${String(i + 1).padStart(2, '0')}`, screenAction: '界'.repeat(6000) }));
    await rejects(() => store.saveArtifact(scope, oversized), 'INVALID_CONTRACT');
    const repeat = await store.saveArtifact(scope, manuscriptWrite);
    assert(repeat.id === ms.id && repeat.revision === ms.revision, 'Idempotent save made another version');
    await rejects(() => store.saveArtifact(scope, { ...manuscriptWrite, summary: 'different' }), 'INVALID_CONTRACT');
    const storyboard = { kind: 'storyboard', summary: '深夜 · 分镜', idempotencyKey: crypto.randomUUID(), body: {
      manuscript: ms, execution, scenes: [{ sceneId: 'Scene 01', initialLayout: { windows: [{ instanceId: 'note', appId: 'notepad', bounds: { x: 10, y: 10, width: 600, height: 400 }, zIndex: 1, focused: true }], reservedAreas: [] },
        beats: [{ beatId: 'Beat 01', anchors: ['notepad.textarea'], camera: { focus: 'notepad.textarea', scale: 1.2, durationMs: 500, resetAt: '本 Beat 末' }, cursor: '停在末尾', subtitlePolicy: 'none', subtitleRegions: [], assets: [] }] }],
    } };
    const cameraScope = { ...scope, actor: 'cinematographer', taskId: crypto.randomUUID() };
    const draftBoard = await store.saveArtifact(cameraScope, { ...storyboard, idempotencyKey: crypto.randomUUID() });
    assert(draftBoard.body.manuscript.id === ms.id, 'Unconfirmed draft was not pinned');
    await db.selectEpisodeManuscript(projectId, episode.id, manuscript.id);
    const badAnchor = structuredClone(storyboard); badAnchor.body.scenes[0].beats[0].anchors = ['window:imaginary'];
    const issues = await rejects(() => store.saveArtifact(cameraScope, badAnchor), 'CAPABILITY_MISSING');
    assert(issues[0].path.includes('beats'), 'No field location');
    const badBeat = structuredClone(storyboard); badBeat.body.scenes[0].beats[0].beatId = 'Beat 09';
    const beatIssues = await rejects(() => store.saveArtifact(cameraScope, badBeat), 'INVALID_CONTRACT');
    assert(beatIssues[0].scene.beatId === 'Beat 09', 'No Beat location');
    await rejects(() => store.saveArtifact({ ...scope, actor: 'writer' }, storyboard), 'INVALID_CONTRACT');
    const first = await store.saveArtifact(cameraScope, storyboard);
    const revised = { ...storyboard, previous: artifactRef(first), summary: '深夜 · 修订分镜', idempotencyKey: crypto.randomUUID() };
    const writes = await Promise.allSettled([store.saveArtifact(cameraScope, revised), store.saveArtifact(cameraScope, { ...revised, idempotencyKey: crypto.randomUUID() })]);
    assert(writes.filter(item => item.status === 'fulfilled').length === 1, 'Both optimistic writers succeeded');
    const latest = writes.find(item => item.status === 'fulfilled').value;
    await rejects(() => store.readArtifact(cameraScope, artifactRef(first)), 'STALE_ARTIFACT');
    await rejects(() => store.readArtifact({ ...cameraScope, projectId: 'local-another-project' }, artifactRef(latest)), 'SCOPE_MISMATCH');
    await rejects(() => store.saveArtifact({ ...cameraScope, projectId: 'local-another-project' }, { ...revised, previous: artifactRef(latest) }), 'SCOPE_MISMATCH');
    const readBack = await store.readArtifact({ ...cameraScope, actor: 'writer' }, artifactRef(latest));
    assert(readBack.contentHash === latest.contentHash, 'Writer cannot read the shared storyboard');
    assert((await store.inspectArtifact(projectId, artifactRef(first))).revision === first.revision, 'Cannot review an earlier revision');
    await rejects(() => store.inspectArtifact('local-another-project', artifactRef(first)), 'SCOPE_MISMATCH');
    await rejects(() => store.inspectArtifact(projectId, { ...artifactRef(first), contentHash: '0'.repeat(64) }), 'STALE_ARTIFACT');
    const image = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const [photo] = await db.addProjectFiles(projectId, [new File([image], '雨夜.jpg', { type: 'image/jpeg' })]);
    const media = (await store.listArtifacts(projectId)).find(item => item.ref.id === `asset:${photo.id}`).ref;
    const generated = { id: crypto.randomUUID(), name: '生成图片.jpg', type: 'image/jpeg', base64: btoa(Array.from(new Uint8Array(await image.arrayBuffer()), byte => String.fromCharCode(byte)).join('')) };
    const generation = { scope: { ...scope, actor: 'art_director', taskId: crypto.randomUUID() }, taskId: 'image-task-fixture' };
    await db.saveGeneratedImage(projectId, generated, generation);
    await db.saveGeneratedImage(projectId, generated, generation);
    const generatedRef = (await store.listArtifacts(projectId)).find(item => item.ref.id === `asset:${generated.id}`).ref;
    const generatedArtifact = await store.readArtifact({ ...scope, actor: 'art_director' }, generatedRef);
    assert(generatedArtifact.revision === 1 && generatedArtifact.authorRole === 'art_director' && generatedArtifact.body.origin.taskId === generation.taskId, 'Generated asset receipt lost source or duplicated');
    const audio = { kind: 'audio_cue', summary: '深夜 · 声音表', idempotencyKey: crypto.randomUUID(), body: { manuscript: ms, capabilityVersion: 'win7-capabilities/2', silence: [], cues: [{
      id: crypto.randomUUID(), beat: { sceneId: 'Scene 01', beatId: 'Beat 01' }, trackId: 'notice', source: { kind: 'asset', ref: media }, triggerEventId: 'open', offsetMs: 0, action: 'play', volume: .2, durationMs: 500, loop: false, intent: '提示',
    }] } };
    const soundScope = { ...scope, taskId: crypto.randomUUID(), actor: 'sound_designer' };
    await rejects(() => store.saveArtifact(soundScope, audio), 'ASSET_MISSING');
    audio.body.cues[0].source = { kind: 'builtin', soundId: 'imaginary' };
    await rejects(() => store.saveArtifact(soundScope, audio), 'CAPABILITY_MISSING');
    audio.body.cues[0].source.soundId = 'ding';
    await store.saveArtifact(soundScope, audio);
    const withImage = structuredClone(revised); withImage.previous = artifactRef(latest); withImage.idempotencyKey = crypto.randomUUID(); withImage.body.scenes[0].beats[0].assets = [media];
    const imageBoard = await store.saveArtifact(cameraScope, withImage);
    const visual = await import('/src/studio/visualApprovalStore.ts');
    const visualScope = { ...scope, actor: 'director' };
    const visualRequest = { idempotencyKey: crypto.randomUUID(), target: media, purpose: '关键道具', composition: '保留文字可读区域', beats: [{ sceneId: 'Scene 01', beatId: 'Beat 01' }] };
    const approval = await visual.requestVisualApproval(visualScope, visualRequest);
    assert((await visual.requestVisualApproval(visualScope, visualRequest)).id === approval.id, 'Approval retry created another card');
    await rejects(() => store.readArtifact(cameraScope, artifactRef(imageBoard)), 'APPROVAL_REQUIRED');
    assert((await store.readArtifact({ ...scope, actor: 'owner' }, ms)).id === ms.id, 'Visual review invalidated the manuscript');
    await visual.decideVisualApproval(approval, 'select');
    assert((await store.readArtifact(cameraScope, artifactRef(imageBoard))).id === imageBoard.id, 'Approved image remained blocked');
    await db.deleteProjectAsset(projectId, photo.id);
    await rejects(() => store.readArtifact(cameraScope, artifactRef(imageBoard)), 'ASSET_MISSING');
    // A late transaction error rolls back the head, journal and projection together.
    const checkpoint = await database();
    const before = await result(checkpoint.transaction('traceEvents').objectStore('traceEvents').count());
    const badWrite = { ...manuscriptWrite, idempotencyKey: crypto.randomUUID() };
    const abort = new AbortController(); abort.abort();
    try { await store.saveArtifact(scope, badWrite, abort.signal); throw Error('aborted write succeeded'); } catch (error) { assert(error.name === 'AbortError', error.message); }
    await write(['traceEvents'], async tx => { await result(tx.objectStore('traceEvents').add({ id: 'rollback-probe', projectId })); throw Error('forced failure'); }).catch(() => {});
    assert(await result(checkpoint.transaction('traceEvents').objectStore('traceEvents').count()) === before, 'Failed write advanced journal');
    const next = await store.saveArtifact(scope, { ...manuscriptWrite, previous: ms, body: { ...manuscriptBody, title: '修改后的深夜' }, idempotencyKey: crypto.randomUUID() });
    await rejects(() => store.readArtifact(cameraScope, artifactRef(latest)), 'STALE_ARTIFACT');
    const entries = await store.listArtifacts(projectId);
    assert(entries.some(item => item.ref.kind === 'audio_cue' && item.status === 'stale'), 'Transitive stale audio still current');
    assert((await store.inspectArtifact(projectId, ms)).revision === 1, 'Owner cannot inspect history');
    const unapproved = { ...storyboard, body: { ...storyboard.body, manuscript: artifactRef(next) }, idempotencyKey: crypto.randomUUID() };
    await rejects(() => store.saveArtifact(cameraScope, unapproved), 'APPROVAL_REQUIRED');
    await db.selectEpisodeManuscript(projectId, episode.id, next.id);
    const current = await store.saveArtifact(cameraScope, unapproved);
    const { prepareProjectBible } = await import('/src/studio/projectBible.ts');
    const { beginHandoff, checkpointHandoff } = await import('/src/studio/handoffStore.ts');
    const { hashContract, PRODUCTION_PROTOCOL, ARTIFACT_SCHEMA_VERSION } = await import('/src/director/productionContract.ts');
    const project = await db.getProject(projectId);
    const currentEpisode = await db.getEpisodeForExport(projectId, episode.id);
    const bible = await prepareProjectBible(project, currentEpisode, chat.id, crypto.randomUUID(), execution.framing);
    const sameBible = await prepareProjectBible(project, currentEpisode, chat.id, crypto.randomUUID(), execution.framing);
    assert(bible.bible.id === sameBible.bible.id && bible.bible.revision === sameBible.bible.revision, 'Unchanged facts created another Bible version');
    const revisionScope = { ...scope, runId: crypto.randomUUID(), taskId: crypto.randomUUID() };
    const envelope = { protocolVersion: PRODUCTION_PROTOCOL, chatId: chat.id, creativeIntent: '', doNotDo: [], projectId, episodeId: episode.id, runId: revisionScope.runId, taskId: revisionScope.taskId, attempt: 1, targetRole: 'writer',
      stage: 'INIT', sceneScope: ['Scene 01'], objective: '修订已保存原稿', inputArtifacts: [artifactRef(next), artifactRef(bible.bible)].map(ref => ({ ...ref, summary: ref.kind })), constraints: [], expectedOutput: 'artifact_ref', outputSchemaVersion: ARTIFACT_SCHEMA_VERSION, idempotencyKey: crypto.randomUUID(), permissionRevision: 1, execution };
    const record = { id: revisionScope.taskId, projectId, key: await hashContract({ task: 'revision' }), permissionHash: await hashContract({ writer: true }), bible: artifactRef(bible.bible), envelope, purpose: 'produce', template: 'dialogue', state: 'running', toolRounds: 0, softReminderIssued: false, outputArtifacts: [], updatedAt: Date.now() };
    // Intentionally reuse the raw key. The local store must compare the actual assignment too.
    const consultKey = await hashContract('creative-brief-test');
    const consult = async (doNotDo, chatId = chat.id, creativeIntent = '给观众看犹豫') => {
      const next = { ...revisionScope, chatId, taskId: crypto.randomUUID(), runId: crypto.randomUUID() };
      const input = { ...record, key: consultKey, id: next.taskId, purpose: 'consult', envelope: { ...envelope,
        taskId: next.taskId, runId: next.runId, chatId, creativeIntent, doNotDo, expectedOutput: 'plan_summary' } };
      const started = await beginHandoff(next, input);
      if (!started.reused) await checkpointHandoff(next, { toolRounds: 0, outcome: { protocolVersion: PRODUCTION_PROTOCOL,
        projectId, episodeId: episode.id, runId: next.runId, taskId: next.taskId, attempt: started.record.envelope.attempt,
        targetRole: 'writer', status: 'DONE', summary: '已记录', outputArtifacts: [], issues: [] } });
      return started;
    };
    const firstBrief = await consult(['不要配乐']);
    assert(!firstBrief.reused && !(await consult(['不要提示音'])).reused, 'Changing exclusions reused old delivery');
    const replayBrief = await consult([' 不要配乐 ', '不要配乐']);
    assert(replayBrief.reused && replayBrief.record.id === firstBrief.record.id, 'Normalized brief missed matching result');
    assert(!(await consult(['不要配乐'], chat.id, '保持轻松')).reused, 'Different creative intent reused delivery');
    const separateChat = await db.createChat(projectId, episode.id);
    assert(!(await consult(['不要配乐'], separateChat.id)).reused, 'Other chat inherited delivery');
    await beginHandoff(revisionScope, record);
    await checkpointHandoff(revisionScope, { toolRounds: 1, softReminderIssued: false });
    const revisedManuscript = await store.saveArtifact(revisionScope, { ...manuscriptWrite, previous: artifactRef(next), body: { ...manuscriptBody, title: '继续修订' }, idempotencyKey: crypto.randomUUID() });
    const outcome = { protocolVersion: PRODUCTION_PROTOCOL, projectId, episodeId: episode.id, runId: revisionScope.runId, taskId: revisionScope.taskId, attempt: 1, targetRole: 'writer', status: 'DONE', summary: '已保存修订', outputArtifacts: [artifactRef(revisedManuscript)], issues: [] };
    const completed = await checkpointHandoff(revisionScope, { toolRounds: 1, softReminderIssued: false, outcome });
    assert(completed.state === 'completed', 'An intentional revision invalidated its own task receipt');
    const pendingBible = await prepareProjectBible(project, currentEpisode, chat.id, crypto.randomUUID(), execution.framing);
    const { searchProjectResources } = await import('/src/studio/seriesActions.ts');
    const pending = await searchProjectResources(projectId, { query: '继续修订', history: true }, await db.listEpisodes(projectId));
    assert(pending.total === 1 && pending.results[0].approved === false, 'An earlier approval or a later text leaked across revisions');
    assert(!pendingBible.approved && !pendingBible.bible.body.facts.some(fact => fact.source.episodeId === episode.id), 'Unconfirmed or outdated revision entered L1');
    await db.selectEpisodeManuscript(projectId, episode.id, revisedManuscript.id);
    const refreshed = await prepareProjectBible(project, await db.getEpisodeForExport(projectId, episode.id), chat.id, crypto.randomUUID(), execution.framing);
    // Removing obsolete facts while approval is pending is itself a revision.
    assert(refreshed.approved && refreshed.bible.revision === pendingBible.bible.revision + 1 &&
      refreshed.bible.body.facts.some(fact => sameArtifact(fact.source, revisedManuscript)), 'Confirmed revision did not update Bible');
    const confirmed = await searchProjectResources(projectId, { query: '继续修订' }, await db.listEpisodes(projectId));
    assert(confirmed.results[0].approved === true, 'The confirmed revision was not labeled');
    const alternative = await store.saveArtifact(scope, { ...manuscriptWrite, manuscriptParent: artifactRef(revisedManuscript),
      body: { ...manuscriptBody, title: '未确认的另稿' }, idempotencyKey: crypto.randomUUID() });
    assert(alternative.id !== revisedManuscript.id && alternative.revision === revisedManuscript.revision + 1, 'Revision overwrote the approved manuscript');
    const retained = await db.getEpisodeForExport(projectId, episode.id);
    assert(retained.selectedManuscriptId === revisedManuscript.id && (await prepareProjectBible(project, retained, chat.id, crypto.randomUUID(), execution.framing, true)).approved, 'Trial edit invalidated approval');
    const second = await db.createEpisode(projectId, '第二集', '');
    const secondScope = { ...scope, episodeId: second.episode.id, chatId: second.chat.id, runId: crypto.randomUUID(), taskId: crypto.randomUUID() };
    const listing = await searchProjectResources(projectId, { query: '未确认的另稿', episodeNumber: 1 }, await db.listEpisodes(projectId));
    assert(listing.total === 1 && listing.results[0].ref.id === alternative.id && listing.results[0].approved === false, 'Unapproved draft not discoverable');
    const crossRead = await store.readArtifact({ ...secondScope, actor: 'sound_designer' }, listing.results[0].ref);
    assert(crossRead.body.title === '未确认的另稿', 'Shared cross-episode read failed');
    const archive = await searchProjectResources(projectId, { history: true, query: '分镜' }, await db.listEpisodes(projectId));
    assert(archive.results.some(row => row.status === 'historical' && sameArtifact(row.ref, first)), 'Historical ref absent from catalog');
    await rejects(() => store.saveArtifact(secondScope, { ...manuscriptWrite, manuscriptParent: artifactRef(alternative), idempotencyKey: crypto.randomUUID() }), 'SCOPE_MISMATCH');
    const secondMs = await store.saveArtifact(secondScope, { ...manuscriptWrite, idempotencyKey: crypto.randomUUID() });
    const propose = async () => {
      const id = crypto.randomUUID();
      const manuscriptProposal = { resourceId: secondMs.id, artifact: artifactRef(secondMs), reason: '确认后继续',
        episodeId: second.episode.id, status: 'pending', previousId: null, model: 'environment', reasoningEffort: 'default' };
      await db.updateChat(projectId, second.chat.id, chat => ({ ...chat, messages: [...chat.messages,
        { id, member: 'director', role: 'assistant', text: '', manuscriptProposal }] }));
      return action => db.decideManuscriptProposal(projectId, second.chat.id, id, action, manuscriptProposal);
    };
    const rejected = await (await propose())('rejected');
    assert(!rejected.episode.manuscriptApprovalId && !rejected.chat.messageQueue?.items.length, 'Rejected proposal started production');
    const saved = await (await propose())('saved');
    assert(!saved.episode.manuscriptApprovalId && !saved.chat.messageQueue?.items.length, 'Saving a draft started production');
    const card = saved.chat.messages.at(-1);
    const decide = action => db.decideManuscriptProposal(projectId, second.chat.id, card.id, action, card.manuscriptProposal);
    const [approved, duplicate] = await Promise.all([decide('plan'), decide('plan')]);
    const queue = (await db.getChat(projectId, second.chat.id)).messageQueue;
    const answer = queue.items[0];
    assert(queue.items.length === 1 && approved.episode.manuscriptApprovalId === duplicate.episode.manuscriptApprovalId &&
      answer.manuscriptDecision.action === 'plan' && answer.manuscriptDecision.approvalId === approved.episode.manuscriptApprovalId && sameArtifact(answer.manuscriptDecision.artifact, secondMs) &&
      answer.model === 'environment' && answer.reasoningEffort === 'default', 'Concurrent approvals lost or duplicated the answer');
    const reapproved = await db.selectEpisodeManuscript(projectId, second.episode.id, secondMs.id);
    const stale = await rejects(() => db.sendQueuedMessage(projectId, second.chat.id, answer, reapproved,
      () => { throw Error('Stale decision reached the model'); }, new AbortController().signal), 'INVALID_CONTRACT');
    assert(stale[0].message.includes('定稿已变更'), 'An outdated answer must not run under a different approval');
    await db.updateChat(projectId, second.chat.id, chat => ({ ...chat, messageQueue: undefined }));
    const sharedBible = await prepareProjectBible(project, await db.getEpisodeForExport(projectId, second.episode.id), second.chat.id, crypto.randomUUID(), execution.framing);
    assert(new Set(sharedBible.bible.body.facts.map(fact => fact.source.episodeId)).size === 2, 'Confirmed cross-episode facts were lost');
    return { projectId, episodeId: episode.id, chatId: chat.id, current: artifactRef(current), count: entries.length };
  }, { manuscriptBody, execution });
  assert.ok(saved.count >= 4);
  await page.goto(`${origin}/studio/resources?story=${saved.projectId}&episode=${encodeURIComponent(saved.episodeId)}&chat=${saved.chatId}`);
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('制作工件')));
  await page.click('button[aria-label="打开制作工件"]');
  await page.waitForSelector('.studio-artifact-dialog');
  await page.waitForSelector('.studio-artifact-row'); await page.click('.studio-artifact-row');
  await page.waitForSelector('.studio-artifact-document');
  assert.ok(await page.$('.studio-artifact-dependencies button'));
  if (process.env.CREW_SCREENSHOT_DIR) {
    await mkdir(process.env.CREW_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.CREW_SCREENSHOT_DIR, 'g03-artifact-library.png') });
  }
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.evaluate(async id => { const db = await import('/src/studio/projectStore.ts'); await db.deleteLocalProject(id); const store = await import('/src/studio/artifactStore.ts'); if ((await store.listArtifacts(id)).length) throw Error('Project deletion left artifact heads'); }, saved.projectId);
  assert.deepEqual(errors, []);
  console.log('PASS: durable/idempotent artifacts, approval, concurrent revision lock, role/scope/Scene/Beat/media preflight, recursive invalidation, rollback, history and desktop/mobile artifact UI.');
} catch (error) { console.error(logs.slice(-3000)); for (const page of await browser?.pages() ?? []) { console.error((await page.content()).slice(-12000)); await page.screenshot({ path: '/tmp/lucid-artifact-failure.png' }); } throw error; }
finally { await browser?.close(); vite.kill('SIGTERM'); await once(vite, 'exit').catch(() => {}); await rm(temp, { force: true, recursive: true }); }
