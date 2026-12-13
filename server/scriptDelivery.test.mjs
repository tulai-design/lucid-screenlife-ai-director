import { stageBinding } from '../src/stages/registry.ts';
import { fixtureReport, fixtureReview } from './fixtures/stageEvidence.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { requestedExport } from './exportIntent.ts';
import { wantsDirectScript, wantsExistingScript, wantsLatestCandidate, wantsManuscriptFinalization, wantsScriptDelivery } from '../src/director/creationIntent.ts';
import { capabilitiesFor } from '../src/director/agentPrompts.ts';
import { completeStageCheck, proposalFromCandidate } from '../src/director/scriptDelivery.ts';
import { contextHistory, prepareContextInput } from '../src/studio/chatContext.ts';
import { isProposalStale, passedCandidates, reviewedCandidate } from '../src/studio/projectStore.ts';

const script = '// ===== 开场 =====\r\n{"op":"wait","ms":0}\r\n{"op":"wait","ms":200}\r\n';
const report = await fixtureReport(script);
const candidate = { checkId: randomUUID(), script, report };
const review = await fixtureReview(candidate.checkId, script);

test('approval and short acknowledgements preserve the confirmed manuscript, explicit revisions stay available', () => {
  const approved = { stageBinding: stageBinding('win7'), episode: { manuscript: { artifact: { revision: 5 } } }, manuscriptStorage: true, manuscriptCatalog: [], stageCheck: true };
  for (const text of ['可以的。', '定稿了', '确认定稿', '继续', '已确认第 5 版原稿，继续编排本集剧本。']) {
    const input = { ...approved, messages: [{ role: 'user', text }], manuscriptDecision: text.startsWith('已确认') ? { action: 'cut', artifact: approved.episode.manuscript.artifact } : undefined };
    const director = capabilitiesFor('director', input);
    assert.equal(director.names.has('save_manuscript'), false);
    assert.equal(director.names.has('propose_manuscript'), false);
    assert.equal(capabilitiesFor('writer', input).names.has('save_manuscript'), false);
    assert.equal(director.names.has('propose_script_edits'), true);
  }
  const revise = { ...approved, messages: [{ role: 'user', text: '可以的。请编剧重新扩写原稿。' }] };
  assert.ok(capabilitiesFor('writer', revise).names.has('save_manuscript'));
  assert.ok(capabilitiesFor('director', revise).names.has('propose_manuscript'));
});

test('an episode without a manuscript can deliver a playable script while respecting tool permissions', () => {
  const direct = '确认第 1 集无需原稿，直接制作 QQ 运镜测试剧本。';
  const messages = [{ role: 'user', text: direct }];
  const input = { stageBinding: stageBinding('win7'), script: '', title: '项目', profileId: 'model', messages, assets: [], manuscriptCatalog: [],
    episode: { title: '第 1 集', number: 1, summary: '' }, stageCheck: true };
  assert.equal(wantsDirectScript(messages), true);
  assert.equal(wantsScriptDelivery(direct), true);
  assert.equal(wantsManuscriptFinalization(direct), false);
  assert.equal(wantsDirectScript([...messages, { role: 'assistant', text: '请先写原稿。' }]), true);
  assert.equal(wantsDirectScript([...messages, { role: 'user', text: '还是先写一份故事大纲。' }]), false);
  assert.equal(wantsDirectScript([...messages, { role: 'user', text: '请确认这份故事大纲作为本集定稿。' }]), false);
  assert.equal(wantsDirectScript([{ role: 'user', text: '不用重写原稿，确认这份故事原稿为定稿。' }]), false);
  assert.equal(capabilitiesFor('director', input).names.has('propose_script_edits'), true);
  assert.equal(capabilitiesFor('script_engineer', input).names.has('propose_script_edits'), false);
  const restricted = { ...input, team: { roles: { director: { toolIds: ['test_scene'] } }, mentions: [], members: [] } };
  assert.equal(capabilitiesFor('director', restricted).names.has('propose_script_edits'), false);
});

test('reuse of a tested version distinguishes finalization, revisions, and export intent', () => {
  assert.equal(wantsManuscriptFinalization('确认定稿'), true);
  assert.equal(wantsManuscriptFinalization('已确认本集故事定稿。请继续编排本集 JSONL。'), false);
  assert.equal(wantsExistingScript('我们来确定下来这个脚本吧'), true);
  assert.equal(wantsExistingScript('保存为正式的剧本'), true);
  const exportThis = '就用这个了，不用变了，我们就把它导出 mp4';
  const defaults = { preset: '16:9', resolution: '1080p' };
  assert.equal(wantsLatestCandidate(exportThis), true);
  assert.deepEqual(requestedExport(exportThis, defaults), defaults);
  assert.equal(requestedExport('这版先不要导出，等我再看一下。', defaults), undefined);
  assert.equal(wantsLatestCandidate('就用这个，先修改第二场，再导出 MP4。'), false);
  assert.equal(wantsExistingScript('请把第 2 版保存为正式剧本'), false);
  assert.equal(wantsScriptDelivery('先讨论一下，不用保存剧本。'), false);
});

test('reading previous episodes does not require a new script deliverable', () => {
  assert.equal(wantsScriptDelivery('读第一集定稿和剧本，按第一集模板新建第二集。'), false);
  assert.equal(wantsScriptDelivery('请查看第 2 集已定稿的剧本及发布准备情况。'), false);
  assert.equal(wantsScriptDelivery('读第 1 集剧本后修改本集剧本。'), true);
  assert.equal(wantsScriptDelivery('读第 1 集定稿，然后编排本集 JSONL。'), true);
});

test('review recovers exact JSONL from an old complete trial and retains version checks', () => {
  const newerPartial = { ...report, throughLine: 2, checkedSteps: 1 };
  assert.equal(completeStageCheck(script, report), true);
  assert.equal(completeStageCheck(script, newerPartial), false);
  assert.equal(completeStageCheck(script, { ...report, throughLine: 2 }), false);
  assert.equal(completeStageCheck(script + 'invalid json', report), false);

  const entry = (checkId, stageCheck, state = 'done') => ({ tools: [
    { name: 'test_scene', state, stageCheckId: checkId, stageCheck, stageCheckSnapshot: { script } },
  ] });
  const messages = [entry(candidate.checkId, report), entry(randomUUID(), newerPartial)];
  assert.deepEqual(passedCandidates({ messages }), [candidate]);
  messages.push(entry(randomUUID(), { status: 'unavailable', checkedSteps: 0, issues: [] }, 'error'));
  assert.deepEqual(passedCandidates({ messages }), [candidate]);
  messages.push(entry(randomUUID(), { status: 'failed', checkedSteps: 1, issues: [{ code: 'anchor', line: 3, message: '目标不存在' }] }, 'error'));
  assert.deepEqual(passedCandidates({ messages }), []);
  assert.throws(() => proposalFromCandidate('', { ...candidate, report: newerPartial }), /尚未完成全稿试跑/);

  const episode = { stageId: 'win7', id: 'episode-1', revision: 0, script: '' };
  assert.equal(reviewedCandidate(episode, candidate).status, 'pending');
  const proposal = reviewedCandidate(episode, { ...candidate, qcReview: { ...review, rules: { ...review.rules, audio_sync: 'not_applicable' } } });
  assert.equal(proposal.script, script);
  assert.equal(proposal.edits[0].replacement, script);
  assert.equal(proposal.checkId, candidate.checkId);
  assert.equal(proposal.status, 'pending');
  assert.equal(isProposalStale(episode, proposal), false);
  assert.equal(isProposalStale({ ...episode, framing: { preset: '9:16' } }, { ...proposal, checkFraming: { preset: '16:9' } }), true);
  assert.equal(isProposalStale({ ...episode, id: 'episode-2' }, proposal), true);
  assert.equal(isProposalStale({ ...episode, revision: 1 }, proposal), true);
  assert.equal(isProposalStale({ ...episode, selectedManuscriptId: 'manuscript:new' }, proposal), true);
});

test('chat prose is never inferred as a persisted manuscript', () => {
  const text = '# 本集故事大纲\n\n' + '编剧交付的正文。\n'.repeat(60);
  const chat = { members: ['writer'], messages: [
    { id: 'draft', role: 'assistant', member: 'writer', text, tools: [{ name: 'inspect_stage', state: 'done', detail: '工具回执' }] },
    { id: 'review', role: 'user', text: '确认定稿' },
  ], contextSummary: { text: '编剧交付了故事大纲', throughMessageId: 'draft' } };
  const context = { project: { stageId: 'win7', id: 'p', title: '项目' }, episode: { stageId: 'win7', projectId: 'p', title: '第 1 集', number: 1, summary: '', script: '' },
    assets: [], bundled: new Map(), resources: [], manuscriptEpisodes: new Map(), roles: {}, skills: [], disabledSkills: [] };
  const input = prepareContextInput(context, chat, 'model', contextHistory(chat), [], [], []);
  assert.equal('manuscriptCandidate' in input, false);
  assert.deepEqual(input.messages, [{ role: 'user', member: undefined, text: '确认定稿' }]);
});
