import { stageBinding } from '../src/stages/registry.ts';
import { roleCapabilities } from '../src/director/agentPrompts.ts';
import { artifactSlice } from '../src/director/artifactSlices.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { TaskScheduler } from './taskScheduler.ts';
import { executeToolBatch } from './toolExecution.ts';
import { assignedQcCandidates, memberContext, roleReferences, projectBibleContext } from '../src/director/productionContext.ts';
import { contextHistory, compactionPlan } from '../src/studio/chatContext.ts';
import { delegationSchema, delegationSceneScope, missingPrerequisite, routeHandoff } from '../src/director/handoffProtocol.ts';
import { resolveSceneTitle } from '../src/director/scriptScenes.ts';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { finalFixture, envelope, makeArtifact, id } from './fixtures/productionContracts.mjs';
import { readChatCompletion } from './chatCompletion.ts';
import { readNativeCompletion } from './nativeModelStream.ts';
import { buildModelRequest } from './modelRequest.ts';

const fixture = await finalFixture();
const refs = [fixture.manuscript, fixture.candidate, fixture.check, fixture.qc].map(artifactRef);
const input = { stageBinding: stageBinding('win7'), title: '已确认项目', artifactScope: { projectId: fixture.projectId, episodeId: fixture.episodeId, runId: fixture.runId },
  artifacts: refs.map(ref => ({ ref, summary: ref.kind })), stageFraming: fixture.execution.framing,
  episode: { manuscript: { title: '原稿', text: '已确认正文', artifact: refs[0] } },
  scriptCandidates: [{ checkId: fixture.check.body.checkId, artifacts: { candidate: refs[1], check: refs[2], qc: refs[3] } }],
  messages: [{ role: 'assistant', member: 'script_engineer', text: 'COMPILER_SECRET' }], contextSummary: 'SUMMARY_SECRET', script: 'SCRIPT_SECRET' };

test('L1 is bounded and never silently truncates confirmed facts', async () => {
  const small = await makeArtifact('project_bible', { framing: fixture.execution.framing, characters: [], facts: [], timeline: [], constraints: ['只使用桌面'], assetIndex: [] }, { episodeId: null });
  assert.match(projectBibleContext(small, input), /只使用桌面/);
  const large = structuredClone(small); large.body.constraints = ['已确认关键事实'.repeat(2000)];
  assert.throws(() => projectBibleContext(large, input), /1500/);
});
test('every member receives stable L1 then scoped L2, never old chat, compaction, scripts or other members output', async () => {
  for (const role of ['writer','art_director','cinematographer','sound_designer','script_engineer','qc_reviewer']) {
    const allowed = roleReferences(role, input);
    const task = { ...envelope(allowed), targetRole: role, expectedOutput: role === 'qc_reviewer' ? 'qc_report' : 'artifact_ref' };
    const ctx = await memberContext(input, task, { purpose: 'produce' }, 'model/version');
    assert.doesNotMatch(JSON.stringify(ctx), /SECRET/);
    assert.ok(ctx.l1Tokens <= 1500);
    const next = await memberContext(input, { ...task, objective: '另一个目标', taskId: id(91) }, { purpose: 'produce' }, 'model/version');
    assert.equal(ctx.prefixKey, next.prefixKey);
    assert.notEqual(ctx.prefixKey, (await memberContext(input, task, { purpose: 'produce' }, 'other-model')).prefixKey);
  }
});
test('QC excludes director instructions but can reference its own previous QC report', async () => {
  const task = { ...envelope(refs), targetRole: 'qc_reviewer', objective: 'COMPILER_DEFENSE_SECRET', constraints: ['DIRECTOR_SECRET'], expectedOutput: 'qc_report' };
  const ctx = await memberContext(input, task, { purpose: 'produce' }, 'model');
  assert.doesNotMatch(ctx.dynamic.content, /SECRET/);
  assert.match(ctx.dynamic.content, /qc:/);
  assert.ok(roleReferences('writer', input, [refs[1].id]).some(ref => ref.id === refs[1].id));
});
test('a full silent playback stays readable for QC without offering an identical replay', async () => {
  const evidence = { mode: 'playback', coverage: 'full', limitations: ['sampling_not_continuous', 'audio_not_observed'] };
  const candidate = { ...input.scriptCandidates[0], script: input.script, report: { evidence } };
  const assigned = { ...input, stageCheck: true, episode: { ...input.episode, baseRevision: 7 }, scriptCandidates: [candidate] };
  const task = { ...envelope(refs), targetRole: 'qc_reviewer', expectedOutput: 'qc_report' };
  const ctx = await memberContext(assigned, task, { purpose: 'produce' }, 'model');
  assert.match(ctx.dynamic.content, /"manualReview":true/);
  assert.match(ctx.dynamic.content, /"episodeRevision":7/);
  assert.doesNotMatch(ctx.dynamic.content, /SCRIPT_SECRET/);
  const access = () => new Set(roleCapabilities('qc_reviewer', assigned, undefined, task).tools.map(tool => tool.function.name));
  assert.ok(access().has('read_script'));
  assert.ok(!access().has('test_scene'));
  evidence.mode = 'validation';
  assert.ok(access().has('test_scene'));
});
test('QC pins one complete candidate/check pair even when several receipts share a candidate', () => {
  const latest = { ...refs[2], id: `chk:${id(80)}` };
  const assigned = { ...input, artifacts: [...input.artifacts, { ref: latest, summary: '真实播放' }],
    scriptCandidates: [{ checkId: id(81), artifacts: { candidate: refs[1], check: latest } }, ...input.scriptCandidates] };
  const byCandidate = roleReferences('qc_reviewer', assigned, [refs[1].id]);
  assert.deepEqual(assignedQcCandidates(assigned, byCandidate).map(item => item.checkId), [id(81)]);
  const byOlderCheck = roleReferences('qc_reviewer', assigned, [refs[2].id]);
  assert.deepEqual(assignedQcCandidates(assigned, byOlderCheck).map(item => item.checkId), [fixture.check.body.checkId]);
  assert.ok(byOlderCheck.some(ref => ref.id === refs[1].id));
  assert.throws(() => roleReferences('qc_reviewer', assigned, [latest.id, refs[2].id]), /同一候选对应的试跑凭证/);
});
test('history and compaction retain member artifact references but never L3 bodies or tool traces', () => {
  const chat = { messages: [{ id: 'u', role: 'user', text: '请制作' }, { id: 'm', role: 'assistant', member: 'writer', text: 'BODY_SECRET', internalText: 'TRACE_SECRET', thoughts: [{ text: 'THOUGHT_SECRET' }], tools: [{ name: 'save_manuscript', state: 'done', trace: { output: 'TOOL_SECRET' } }], artifactDeliveries: [{ ref: refs[0], summary: '原稿' }] }, { id: 'u2', role: 'user', text: '继续' }] };
  assert.doesNotMatch(JSON.stringify(contextHistory(chat)), /SECRET/);
  assert.match(JSON.stringify(contextHistory(chat)), /ms:/);
  assert.doesNotMatch(JSON.stringify(compactionPlan(chat)), /SECRET/);
  assert.equal(chat.messages[1].internalText, 'TRACE_SECRET');
});
test('same-role tasks serialize and coalesce while different preparation roles run concurrently', async () => {
  const scheduler = new TaskScheduler(); const signal = new AbortController().signal; const events = []; let release;
  const gate = new Promise(resolve => { release = resolve; });
  const first = scheduler.schedule('art_director', 'a', signal, async () => { events.push('art:start'); await gate; events.push('art:end'); return 1; });
  const duplicate = scheduler.schedule('art_director', 'a', signal, async () => { throw Error('duplicate'); });
  const second = scheduler.schedule('art_director', 'b', signal, async () => { events.push('art:second'); return 2; });
  await scheduler.schedule('sound_designer', 's', signal, async () => { events.push('sound'); return 3; });
  assert.deepEqual(events, ['art:start', 'sound']); release();
  assert.deepEqual(await Promise.all([first, duplicate, second]), [1,1,2]);
  assert.deepEqual(events, ['art:start','sound','art:end','art:second']);
});
test('queued role work is discarded after a manual stop', async () => {
  const scheduler = new TaskScheduler(); const abort = new AbortController(); let release;
  const running = scheduler.schedule('writer', 'a', abort.signal, () => new Promise(resolve => { release = resolve; }));
  await Promise.resolve(); await Promise.resolve();
  let invoked = false;
  const queued = scheduler.schedule('writer', 'b', abort.signal, async () => { invoked = true; });
  abort.abort(); release(); await running;
  await assert.rejects(queued, { name: 'AbortError' }); assert.equal(invoked, false);
});
test('stage dependencies and tool batches order preparation before camera, compilation and QC', async () => {
  assert.deepEqual(missingPrerequisite('writer', [], 'dialogue'), []);
  assert.deepEqual(missingPrerequisite('script_engineer', [refs[0]], 'dialogue'), []);
  assert.deepEqual(missingPrerequisite('script_engineer', [refs[0]], 'multimedia'), []);
  const calls = ['qc_reviewer','script_engineer','cinematographer','sound_designer','art_director'].map(member => ({ id: member, function: { name: 'delegate_to_member', arguments: JSON.stringify({ member }) } }));
  const events = [];
  await executeToolBatch(calls, async call => { events.push(call.id); });
  assert.deepEqual(events, ['sound_designer','art_director','cinematographer','script_engineer','qc_reviewer']);
});
test('missing capabilities and upstream problems route to responsible roles', () => {
  assert.equal(routeHandoff({ status: 'BLOCKED_MISSING_CAPABILITY', targetRole: 'script_engineer', issues: [] }).role, 'director');
  assert.equal(routeHandoff({ status: 'NEED_UPSTREAM_FIX', issues: [{ path: ['audio_cue'], message: '缺音源' }] }).role, 'sound_designer');
  assert.equal(routeHandoff({ status: 'REVISE', targetRole: 'qc_reviewer', issues: [] }).role, 'director');
  const sampling = [{ code: 'EVIDENCE_MISSING', path: ['playback', 'sampling'], message: '采样间隔超限' }];
  assert.equal(routeHandoff({ status: 'REVISE', targetRole: 'qc_reviewer', issues: sampling }).action, 'review_notes');
  assert.equal(routeHandoff({status:'REVISE',targetRole:'qc_reviewer',issues:[{code:'BUDGET_EXCEEDED',path:['repairRounds'],message:'两轮耗尽'}]}).action,'owner_decision');
});

test('official script reads can only be attached to whole-episode writing or script assignments', () => {
  const draft = { objective: '核对现有剧本', includeEpisodeScript: true };
  assert.equal(delegationSchema.safeParse({ ...draft, member: 'writer' }).success, true);
  assert.equal(delegationSchema.safeParse({ ...draft, member: 'script_engineer' }).success, true);
  assert.equal(delegationSchema.safeParse({ ...draft, member: 'qc_reviewer' }).success, true);
  const all = Array.from({ length: 6 }, (_, index) => `Scene 00${index + 1}`);
  for (const member of ['writer', 'script_engineer']) {
    const scope = (sceneScope, scenes = all) => delegationSceneScope(delegationSchema.parse({ ...draft, member, sceneScope }), scenes);
    assert.deepEqual(scope(undefined), all);
    assert.deepEqual(scope([...all].reverse()), all);
    assert.deepEqual(scope(['Scene 001'], ['Scene 001']), ['Scene 001']);
    for (const partial of [all.slice(1), [...all, all[0]], [...all.slice(1), 'Scene 099']]) {
      assert.throws(() => scope(partial), error => error.issues[0].path[0] === 'sceneScope' && error.message.includes('省略 sceneScope'));
    }
    assert.throws(() => scope(all, []), /移除 includeEpisodeScript/);
    assert.deepEqual(delegationSceneScope({ member, sceneScope: all.slice(1) }, all), all.slice(1));
  }
});

test('scene lookup accepts a unique heading prefix without guessing ambiguous scenes', () => {
  const markers = [
    { label: '序幕：黑幕片头 & 场景初始化', line: 9, count: 3, throughLine: 28 },
    { label: '第一幕：登录', line: 30, count: 3, throughLine: 57 },
    { label: '第一幕：对话', line: 60, count: 3, throughLine: 98 },
    { label: 'Scene 10', line: 100, count: 3, throughLine: 125 },
  ];
  assert.equal(resolveSceneTitle('序幕：黑幕片头', markers).match?.throughLine, 28);
  assert.equal(resolveSceneTitle('第一幕：对话', markers).match?.throughLine, 98);
  assert.equal(resolveSceneTitle('第一幕', markers).match, undefined);
  assert.equal(resolveSceneTitle('第一幕', markers).choices.length, 2);
  assert.equal(resolveSceneTitle('Scene 1', markers).match, undefined);
});
test('cache accounting uses reported values, including zero; unknown providers are not labelled cache hits', async () => {
  const sse = data => new Response('data: '+JSON.stringify(data)+'\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  const reply = await readChatCompletion(sse({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 0 } } }), () => {});
  assert.equal(reply.usage.cachedInputTokens, 0);
  const anthropic = { protocol: 'anthropic-messages', baseUrl: 'https://api.anthropic.com', model: 'claude', apiKey: 'fixture' };
  const messages = [{ role: 'system', content: '稳定 L1', cacheable: true }, { role: 'user', content: '动态 L2' }];
  assert.equal(buildModelRequest(anthropic, messages).body.system[0].cache_control.type, 'ephemeral');
  const compatible = buildModelRequest({ ...anthropic, baseUrl: 'https://gateway.test/v1' }, messages);
  assert.equal(typeof compatible.body.system, 'string');
  const openai = buildModelRequest({ protocol: 'chat-completions', baseUrl: 'https://gateway.test/v1', model: 'model', apiKey: '' }, messages);
  assert.equal('cacheable' in openai.body.messages[0], false);
});

test('scene views preserve canonical identity and original lines while excluding other scenes', () => {
  const source = structuredClone(fixture.candidate);
  source.sceneIds = ['Scene 01', 'Scene 02'];
  source.body.script = '// first\n{"op":"wait","ms":10}\n// second\n{"op":"wait","ms":20}';
  source.body.lineMap = [{ beat: { sceneId: 'Scene 01', beatId: 'Beat 01' }, lines: { start: 2, end: 2 } }, { beat: { sceneId: 'Scene 02', beatId: 'Beat 01' }, lines: { start: 4, end: 4 } }];
  const view = artifactSlice(source, ['Scene 02']);
  assert.equal(view.ref.contentHash, source.contentHash); assert.equal(view.partial, true);
  assert.deepEqual(view.body.lines, [{ line: 4, text: '{"op":"wait","ms":20}' }]);
  assert.equal('script' in view.body, false);
});

test('native usage reports retain cache reads and writes without inventing hits', async () => {
  const response = new Response('data: ' + JSON.stringify({ type: 'message', model: 'claude', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 30, cache_creation_input_tokens: 0 } }) + '\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  const reply = await readNativeCompletion(response, 'anthropic-messages', () => {});
  assert.equal(reply.usage.inputTokens, 40); assert.equal(reply.usage.cachedInputTokens, 30); assert.equal(reply.usage.cacheWriteTokens, 0);
  const gemini = new Response('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 2, cachedContentTokenCount: 80 } }) + '\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  assert.equal((await readNativeCompletion(gemini, 'gemini-native', () => {})).usage.cachedInputTokens, 80);
});

test('art receives the selected image on the first turn across all provider protocols, never by file name', async () => {
  const selected = { ...refs[0], kind: 'asset', id: `asset:${id(71)}` };
  const other = { ...selected, id: `asset:${id(72)}` };
  const image = (ref, data) => ({ ref, name: '同名照片.png', type: 'image/png', image: `data:image/png;base64,${data}` });
  const photo = { ...input, assets: [image(selected.id, 'c2VsZWN0ZWQ='), image(other.id, 'aGlkZGVu')],
    artifacts: [...input.artifacts, ...[selected, other].map(ref => ({ ref, authorRole: 'art_director', summary: '照片' }))] };
  const task = { ...envelope(roleReferences('art_director', photo, [selected.id])), targetRole: 'art_director' };
  const context = await memberContext(photo, task, { purpose: 'consult' }, 'art');
  for (const protocol of ['chat-completions', 'openai-responses', 'anthropic-messages', 'gemini-native']) {
    const { body } = buildModelRequest({ protocol, model: 'test', baseUrl: 'https://gateway.test/v1', apiKey: 'fixture' }, [context.stable, context.dynamic]);
    assert.match(JSON.stringify(body), /c2VsZWN0ZWQ=/, protocol);
    assert.doesNotMatch(JSON.stringify(body), /aGlkZGVu/, protocol);
  }
  for (const assets of [[], [image(other.id, 'aGlkZGVu')], [{ ...photo.assets[0], image: undefined }]]) {
    const missing = await memberContext({ ...photo, assets }, task, { purpose: 'consult' }, 'art');
    assert.match(missing.dynamic.content, /没有可读取的附图/);
  }
  const foreign = { ...selected, projectId: 'other-project' };
  assert.throws(() => roleReferences('art_director', { ...photo, artifacts: [{ ref: foreign }] }, [foreign.id]), /未找到指定的本集材料/);
  const script = await memberContext(photo, { ...task, targetRole: 'script_engineer' }, { purpose: 'produce' }, 'script');
  assert.equal(typeof script.dynamic.content, 'string');
});

test('script task pins one selected design and keeps its cut baseline unless the formal script is requested', () => {
  const designs = [76, 77].map(n => ({ ref: { ...refs[0], kind: 'storyboard', id: `sb:${id(n)}` } }));
  const data = { ...input, artifacts: [...input.artifacts, ...designs] };
  const select = selection => roleReferences('script_engineer', data, selection);
  assert.equal(select([]).some(ref => ref.kind === 'script_candidate'), true);
  assert.equal(roleReferences('script_engineer', data, [], true).some(ref => ref.kind === 'script_candidate'), false);
  assert.deepEqual(select([designs[1].ref.id]).filter(ref => ref.kind === 'storyboard'), [designs[1].ref]);
  assert.throws(() => select(designs.map(({ ref }) => ref.id)), /指定一份/);
});
