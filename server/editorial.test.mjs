import assert from 'node:assert/strict';
import test from 'node:test';
import { stageBinding } from '../src/stages/registry.ts';
import { capabilitiesFor } from '../src/director/agentPrompts.ts';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { continuationEpisodes, creativeMode, requestedEditorialNotes } from '../src/director/creationIntent.ts';
import { selectedMaterials } from '../src/director/productionContext.ts';
import { editorialDrafts, reviewTarget, selectedEditorialNotes } from '../src/studio/manuscriptReview.ts';
import { id, makeArtifact, manuscriptBody, scope } from './fixtures/productionContracts.mjs';
import { editorialMessages, editorialSources, renderEditorial, validEditorialDrafts, editorialReport } from './editorial.ts';
import { proseMessages, standaloneProse } from './proseWriting.ts';
import { continuityText, ensureContinuityFits, validEpisodeSources } from './continuity.ts';
import { editManuscript } from '../src/director/manuscriptEditing.ts';

const episode = { id: scope.episodeId, number: 3, projectId: scope.projectId };
const first = await makeArtifact('manuscript', { title: '来信', scenes: [], markdown: '信封没有拆开。\n\n我认出了字迹。' });
const second = await makeArtifact('manuscript', { title: '回信', scenes: [], markdown: '我没读过信。\n我照着信上的地址去了。' });
const previous = await makeArtifact('manuscript', manuscriptBody, { episodeId: id(9) });
const resources = [first, second].map((draft, createdAt) => ({ kind: 'manuscript', id: draft.id, title: draft.body.title,
  projectId: draft.projectId, artifact: artifactRef(draft), createdAt }));
const cards = resources.map(item => ({ manuscriptProposal: item }));
const select = (text, messages = cards, drafts = resources) => editorialDrafts(reviewTarget(messages, drafts, episode, text), text);
const context = text => ({
  stageBinding: stageBinding('win7'), artifactScope: scope, episode, messages: [{ role: 'user', text }], script: '',
  artifacts: resources.map(item => ({ ref: item.artifact })), editorialDrafts: select(text),
  team: { members: [], roles: {}, mentions: [] }, workspaceTools: true, manuscriptStorage: true, assets: [],
});

test('editorial reading has only read permissions and does not take over writing or viewing', () => {
  for (const request of ['请编辑看看这篇小说', '帮我审稿，别改原文，只提修改建议', '你最喜欢哪一版？',
    '检查这版小说和上一集定稿有没有穿帮', '比较第一版和第二版', '这版有逻辑问题吗？', '帮我审稿，不要修改原文',
    '审稿，别帮我润色', '核对这版和上一集定稿', '“信封没有拆开”这句哪里不对？']) {
    const input = context(request);
    assert.equal(creativeMode(input), 'editorial', request);
    assert.deepEqual(capabilitiesFor('director', input).names, new Set(['read_artifact', 'read_episode']));
    assert.equal(capabilitiesFor('writer', input).names.size, 0);
  }
  for (const text of ['让我看看原稿', '请编辑重写这篇小说', '帮我写一篇关于穿帮的小说', '检查剧本的时间线',
    '审片看看画面有没有穿帮', '不用审稿，直接重写', '打开上一版', '如何审稿？', '换个故事，主角经常穿帮']) {
    assert.notEqual(creativeMode({ ...context(text), editorialDrafts: undefined, reviewDraft: artifactRef(second) }), 'editorial', text);
  }
});

test('comparison locks requested card versions in order and cannot silently drop missing drafts', () => {
  const all = select('这几版你最喜欢哪一版？');
  assert.deepEqual(all.map(item => item.version), [1, 2]);
  assert.deepEqual(select('对比第二版和第一版'), all.toReversed());
  assert.deepEqual(select('对比这版和上一版'), all.toReversed());
  assert.deepEqual(select('帮我审稿《来信》'), [all[0]]);
  assert.deepEqual(select('帮我审稿'), [all[1]]);
  assert.deepEqual(select('帮我审稿', []), []);
  assert.deepEqual(select('审稿，读这版', []), []);
  assert.deepEqual(select('对比第二版和这版'), []);
  assert.deepEqual(select('比较第一版和第三版'), []);
  assert.deepEqual(select('比较第一版和第二版', cards, [resources[1]]), []);
  const input = context('比较第一版和第二版');
  assert.deepEqual(new Set(selectedMaterials(input)), new Set(resources.map(item => item.artifact)));
  assert.ok(validEditorialDrafts(all, scope, input.artifacts));
  for (const drafts of [[], [all[0], all[0]], [all[0], { ...all[1], version: 1 }], [{ version: 3, artifact: artifactRef(previous) }],
    [{ version: 1, artifact: { ...all[0].artifact, revision: 2 } }]]) {
    assert.equal(validEditorialDrafts(drafts, scope, [...input.artifacts, { ref: artifactRef(previous) }]), false);
  }
});

const permissions = new Set(['read_artifact', 'read_episode']);
const signal = new AbortController().signal;
const workspace = (calls, receipt = {}) => async (_, command) => {
  calls.push(command);
  if (command.name === 'read_episode') return { output: { episodeId: previous.episodeId, number: 2,
    artifact: artifactRef(previous), status: 'approved', text: '仅第一页', ...receipt } };
  assert.equal(command.name, 'read_artifact');
  return { output: { artifact: [first, second, previous].find(item => item.id === command.data.ref.id) } };
};

test('a continuation names its sources without treating a reference to a final draft as approval', () => {
  for (const [command, expected] of [
    ['参考第一集定稿，写一篇小说。', [1]], ['请按上一集定稿，写第三集小说。', [2]],
    ['接着上一集写这一集小说', [2]], ['继续写第三集小说', [2]], ['续写本集小说', [2]],
    ['参考第一集和第二集定稿，写本集小说。', [1, 2]], ['承接前一集，写一篇悬疑小说。', [2]],
    ['参考第一集定稿，别参考第二集，写第三集小说。', [1]],
    ['承接第二集，写下一集小说。', [2]],
  ]) {
    assert.equal(creativeMode(context(command)), 'write', command);
    assert.deepEqual(continuationEpisodes(command, 3), expected, command);
  }
  for (const text of ['不要参考上一集，写一篇小说', '第一集里有人看海，写一篇小说', '写一篇小说',
    '续写本集小说吗？', '先不写，参考第一集定稿，写一篇小说', '参考第一集定稿，写个剧本']) {
    assert.deepEqual(continuationEpisodes(text, 3), [], text);
  }
  for (const text of ['参考第一集到第二集，写一篇小说', '参考第四集，写一篇小说', '参考第二集草稿，写一篇小说',
    '参考上一集定稿，写第二集小说。']) assert.throws(() => continuationEpisodes(text, 3), undefined, text);
  assert.throws(() => continuationEpisodes('按上集写本集小说', 1), /集号/);
});

test('the destination must be open even if the writer only needs a fresh manuscript', () => {
  for (const command of ['写第二集小说', '请写第 4 集的小说，开头下雨。', '帮我写下一集小说', '续写下一集小说']) {
    assert.equal(creativeMode(context(command)), 'write', command);
    assert.throws(() => continuationEpisodes(command, 3), /当前打开/, command);
    assert.equal(validEpisodeSources(context(command)), false, command);
  }
  assert.deepEqual(continuationEpisodes('续写第一集小说', 1), []);
  assert.deepEqual(continuationEpisodes('请写第三集小说，开头下雨。', 3), []);
  assert.equal(validEpisodeSources(context('写第三集小说')), true);
  assert.equal(validEpisodeSources(context('参考第二集定稿，写第三集小说')), false);
});

test('the writer receives the full approved text, no preview, competing draft or internal reference', async () => {
  const input = { ...context('参考上一集定稿，写第三集小说。'), editorialDrafts: undefined,
    episodeSources: [{ episodeNumber: 2, artifact: artifactRef(previous) }] };
  assert.ok(validEpisodeSources(input));
  assert.ok(standaloneProse(input));
  const calls = [];
  const earlier = await continuityText(input, workspace(calls), 'run', signal, permissions);
  const messages = proseMessages(input, undefined, [], earlier);
  assert.deepEqual(calls.map(call => call.name), ['read_episode', 'read_artifact']);
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /第2集定稿.*旧号上线.*本次写第3集。.*参考上一集定稿/s);
  assert.doesNotMatch(messages[0].content, /仅第一页|信封没有拆开|我没读过信|contentHash/);
  assert.throws(() => ensureContinuityFits(messages, 10), /完整定稿/);
  for (const sources of [[], [{ episodeNumber: 1, artifact: artifactRef(previous) }],
    [{ episodeNumber: 2, artifact: artifactRef(first) }], [...input.episodeSources, ...input.episodeSources]]) {
    assert.equal(validEpisodeSources({ ...input, episodeSources: sources }), false);
  }
  const unused = [];
  await assert.rejects(continuityText(input, workspace(unused), 'run', signal, new Set(['read_episode'])), /权限/);
  assert.deepEqual(unused, []);
  const swapped = [];
  await assert.rejects(continuityText(input, workspace(swapped, { artifact: { ...artifactRef(previous), revision: 7 } }),
    'run', signal, permissions), /定稿已变化/);
  assert.deepEqual(swapped.map(call => call.name), ['read_episode']);
});

test('only requested texts and approved prior episodes enter the independent read', async () => {
  const input = context('核对这版和上一集定稿，有没有前后矛盾？');
  const calls = [];
  const sources = await editorialSources(input, workspace(calls), 'run', signal, permissions);
  assert.deepEqual(sources.map(item => item.label), ['第2版', '第2集定稿']);
  assert.equal(sources[0].text, second.body.markdown);
  assert.match(sources[1].text, /旧号上线/);
  assert.deepEqual(calls.map(item => item.name), ['read_artifact', 'read_episode', 'read_artifact']);
  assert.equal(calls[1].data.episodeNumber, 2);
  const messages = editorialMessages(input.messages[0].text, 3, sources);
  assert.equal(messages.length, 2);
  assert.doesNotMatch(JSON.stringify(messages), /仅第一页|我认出了字迹/);
  for (const receipt of [{ status: 'pending' }, { number: 1 }, { episodeId: id(99) }, { artifact: artifactRef(first) },
    { artifact: { ...artifactRef(previous), projectId: id(99) } }]) {
    await assert.rejects(editorialSources(input, workspace([], receipt), 'run', signal, permissions), /定稿/);
  }
  const denied = [];
  await assert.rejects(editorialSources(input, workspace(denied), 'run', signal, new Set(['read_artifact'])), /权限/);
  assert.equal(denied.length, 0);
  await assert.rejects(editorialSources(context('对照第四集，检查逻辑'), workspace([]), 'run', signal, permissions), /集号/);
  await assert.rejects(editorialSources(context('帮我审稿，对照前几集'), workspace([]), 'run', signal, permissions), /集号/);
  await assert.rejects(editorialSources(context('帮我审稿'), async () => ({ output: { artifact: first } }), 'run', signal, permissions), /不一致/);
});

test('a report must ground every source and cannot treat alternative drafts as continuity mistakes', async () => {
  const sources = await editorialSources(context('比较第一版和第二版'), workspace([]), 'run', signal, permissions);
  const a = { source: '第1版', quote: '我认出了字迹' };
  const b = { source: '第2版', quote: '我没读过信' };
  const c = { source: '第2版', quote: '信上的地址' };
  const report = (kind, ...evidence) => JSON.stringify({ reading: '更喜欢第一版。', notes: [{ kind, evidence, reason: '信封也有地址。' }] });
  assert.match(renderEditorial(report('取舍', a, b), sources), /第1版 · 第3行 「我认出了字迹」/);
  assert.match(renderEditorial(report('疑问', b, c), sources.slice(1)), /第2版 · 第2行/);
  assert.throws(() => renderEditorial(report('矛盾', a, b), sources), /同一条故事线/);
  assert.throws(() => renderEditorial(report('矛盾', b, b), sources.slice(1)), /两处/);
  assert.throws(() => renderEditorial(report('矛盾', b, { ...b, quote: '没读过' }), sources.slice(1)), /两处/);
  assert.throws(() => renderEditorial(report('保留', b), sources), /缺少/);
  assert.throws(() => renderEditorial(report('疑问', { ...b, quote: '信是我写的' }), sources), /引文/);
  assert.throws(() => renderEditorial('没有问题', sources), /原文依据/);
});

test('only opted-in notes from the latest review of the same draft reach the writer', async () => {
  const job = context('请编辑读稿');
  const draft = artifactRef(second);
  const sources = await editorialSources(job, workspace([]), 'run', signal, permissions);
  const review = editorialReport(JSON.stringify({ reading: '另一段感想。', notes: [
    { kind: '保留', reason: '作者知道秘密。', evidence: [{ source: '第2版', quote: '没读过信' }] },
    { kind: '疑问', reason: '地址如何得知？', suggestion: '交代信封的落款。', evidence: [{ source: '第2版', quote: '信上的地址' }] },
  ] }), sources, job.editorialDrafts);
  assert.match(review.text, /第2条 · 疑问/);
  const messages = [{ role: 'assistant', member: 'director', ...review }];
  const command = '只按编辑第二条修改，其他不要改。';
  assert.equal(creativeMode({ ...context(command), reviewDraft: draft }), 'revise');
  const selectedNotes = selectedEditorialNotes(messages, draft, command);
  assert.equal(selectedNotes.length, 1);
  const prompt = JSON.stringify(proseMessages({ ...context(command), revisingProse: true, selectedNotes }, second.body.markdown));
  assert.match(prompt, /交代信封的落款/);
  assert.match(prompt, /只改所选意见引文所在的句子/);
  assert.doesNotMatch(JSON.stringify(proseMessages({ ...context('按编辑第二条重写小说'), selectedNotes })), /只改所选意见/);
  assert.doesNotMatch(prompt, /作者知道秘密|另一段感想|contentHash|projectId/);
  assert.deepEqual(requestedEditorialNotes('按编辑第1、2条修改这篇小说'), [1, 2]);
  assert.deepEqual(requestedEditorialNotes('请按编辑第二条和第一条建议调整。'), [2, 1]);
  for (const text of ['按编辑第二条改吗？', '我没想按编辑第二条改', '不要照编辑的第二条改', '不是要按编辑第二条改', '把第二条街改成第一条街']) {
    assert.equal(selectedEditorialNotes(messages, draft, text), undefined);
  }
  assert.throws(() => selectedEditorialNotes(messages, artifactRef(first), command), /另一版/);
  assert.throws(() => selectedEditorialNotes(messages, { ...draft, revision: draft.revision+1 }, command), /另一版/);
  assert.throws(() => selectedEditorialNotes(messages, draft, '按编辑第九条改'), /找不到/);
  assert.throws(() => selectedEditorialNotes([...messages, { ...messages[0], editorialNotes: [] }], draft, command), /找不到/);
  assert.throws(() => selectedEditorialNotes([{ ...messages[0], editorialNotes: [{ number: 2 }] }], draft, command), /唯一/);
});

test('only selected note sentences may change when the author restricts a prose revision', () => {
  const source = { title: '回信', markdown: '我认出了字迹。我没读过信。\n我照着信上的地址去了。', scenes: [] };
  const notes = [{ number: 2, quotes: ['信上的地址'] }];
  const request = '只按编辑第二条修改，其他不要改。';
  const apply = (edits, selected = notes, text = request) => editManuscript(source,
    { edits: edits.map(([before, after]) => ({ field: 'markdown', before, after })) }, text, undefined, selected);
  const right = ['信上的地址', '信封背面的地址'];
  const wrong = ['我没读过信。', '我读过信。'];
  assert.match(apply([right]).markdown, /信封背面/);
  assert.match(apply([['我照着', '我依着']]).markdown, /我依着/);
  assert.match(apply([wrong], notes, '按编辑意见调整，允许顺便改别处').markdown, /我读过信/);
  assert.throws(() => apply([wrong]), /超出/);
  assert.throws(() => apply([right, wrong]), /超出/);
  assert.throws(() => apply([[source.markdown, source.markdown.replace(...wrong)]]), /超出/);
  const more = [...notes, { number: 4, quotes: ['我没读过信'] }];
  assert.throws(() => apply([right], more), /第4条/);
  assert.match(apply([wrong, right], more).markdown, /读过信。\n我照着信封/);
  assert.throws(() => apply([right], [{ number: 2, quotes: ['我'] }]), /定位/);
  assert.equal(source.markdown, '我认出了字迹。我没读过信。\n我照着信上的地址去了。');
});
