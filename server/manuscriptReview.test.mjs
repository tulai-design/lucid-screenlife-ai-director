import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { capabilitiesFor, directorMessages } from '../src/director/agentPrompts.ts';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { artifactSlice } from '../src/director/artifactSlices.ts';
import { creativeMode, draftViewRequest } from '../src/director/creationIntent.ts';
import { attachEpisodeScript } from '../src/director/handoffProtocol.ts';
import { editManuscript } from '../src/director/manuscriptEditing.ts';
import { roleReferences } from '../src/director/productionContext.ts';
import { contextHistory, prepareContextInput } from '../src/studio/chatContext.ts';
import { continuationInfo, planDraft, planningConversation, reviewState, reviewTarget, reviewVersions } from '../src/studio/manuscriptReview.ts';
import { CREW_ROLES } from '../src/director/crewProtocol.ts';
import { id, makeArtifact, manuscriptBody, scope } from './fixtures/productionContracts.mjs';

const episode = { stageId: 'win7', id: scope.episodeId, projectId: scope.projectId, number: 1, script: '' };
const input = (text, extras = {}) => ({ stageBinding: stageBinding('win7'), messages: [{ role: 'user', text }], episode, title: '试写', script: '',
  team: { members: [], roles: {}, mentions: [] }, manuscriptStorage: true, manuscriptCatalog: [], artifacts: [],
  assets: [], artifactScope: scope, stageCheck: true, workspaceTools: true, ...extras });
const draft = artifactRef(await makeArtifact('manuscript', manuscriptBody));
const v2 = artifactRef(await makeArtifact('manuscript', { ...manuscriptBody, title: '新稿' }, { revision: 2 }));
const card = (artifact, status = 'pending') => ({ id: crypto.randomUUID(), role: 'assistant', member: 'writer', text: '',
  manuscriptProposal: { artifact, resourceId: artifact.id, status, automatic: true } });
const resources = [draft, v2].map((artifact, i) => ({ artifact, title: `稿子${i + 1}`, createdAt: i, kind: 'manuscript', id: artifact.id, projectId: scope.projectId, text: '正文' }));
const user = text => ({ id: crypto.randomUUID(), role: 'user', text });

test('a later draft remembers the actual source even after a change of selection or removal', () => {
  const next = { projectId: scope.projectId, episodeSources: [{ episodeNumber: 1, artifact: draft }] };
  const show = (selectedManuscriptId, all = resources) =>
    continuationInfo(next, [{ ...episode, selectedManuscriptId }], all);
  assert.deepEqual(continuationInfo(resources[0], [episode], resources), []);
  assert.deepEqual(show(draft.id), [{ label: '第 1 集 V1', change: '' }]);
  assert.deepEqual(show(v2.id), [{ label: '第 1 集 V1', change: '已换稿' }]);
  assert.deepEqual(show(undefined), [{ label: '第 1 集 V1', change: '已取消定稿' }]);
  assert.deepEqual(show(v2.id, [resources[1]]), [{ label: '第 1 集', change: '原稿已移除' }]);
  assert.deepEqual(continuationInfo(next, [], resources), [{ label: '第 1 集', change: '已移除' }]);
  assert.deepEqual(show(draft.id), [{ label: '第 1 集 V1', change: '' }]);
});

test('a shooting plan can point to a draft without confusing it with approval or an unrelated idea', () => {
  const pick = (text, approved, messages = [card(v2)]) => planDraft(reviewTarget(messages, resources, episode, text), text, approved);
  assert.deepEqual(pick('按第一版原稿给我一版分镜。'), draft);
  assert.deepEqual(pick('用这篇小说做拍摄方案'), v2);
  assert.deepEqual(pick('按《稿子1》出一版方案。'), draft);
  for (const text of ['按第一版原稿给我一版分镜。', '用这篇小说做拍摄方案', '按《稿子1》出一版方案。', '先出拍摄方案。']) {
    assert.equal(creativeMode(input(text, { reviewDraft: v2 })), 'plan', text);
  }
  const followup = '先出拍摄方案。';
  assert.deepEqual(pick(followup, undefined, [card(v2), user(followup)]), v2);
  assert.equal(pick(followup, undefined, [card(v2, 'rejected'), user(followup)]), undefined);
  assert.equal(pick(followup, undefined, [card(v2), user('新故事，主角捡到了一把钥匙。'), user(followup)]), undefined);
  assert.equal(pick(followup, draft), undefined);
  assert.throws(() => pick('按第九版出方案。'), /版本/);
  assert.throws(() => pick('按这版出分镜。', undefined, []), /版本/);
  assert.throws(() => pick('按第一版原稿出方案。', v2), /定稿/);
  assert.equal(pick('给我一个拍摄方案，主角在海边捡到一把钥匙。'), undefined);
});

test('an adaptation keeps the new direction, without the writing sample, other drafts or review round', () => {
  const read = user('请比较第一版和第二版');
  const latest = '用第二版原稿，先出拍摄方案。';
  const after = [user('不要配乐。'), { role: 'assistant', member: 'director', text: '只听见雨。' }];
  const turns = [user('参考范文，写一篇小说。\n======\n不能传给导演的范文'), card(draft),
    { role: 'assistant', member: 'writer', text: '未选用的另一篇' }, card(v2), read,
    { role: 'assistant', member: 'director', roundId: read.id, text: '上一轮编辑结论', editorialNotes: [{}] },
    ...after, user(latest)];
  assert.deepEqual(planningConversation(turns, latest),
    [{ role: 'user', text: '不要配乐。' }, after[1], { role: 'user', text: latest }]);
});

test('the director discusses a premise, remembers author choices and waits for an order to write', () => {
  const idea = '打磨一个青春小说的剧本，我有个大致的方向。男主一直在记录，可以是写日记。\n名字叫做：空信封';
  const messages = [user('你好'), user(idea), { role: 'assistant', text: '五集。不要对白。' }, user('三集吧，不要配乐。')];
  for (const history of [messages.slice(0, 1), messages.slice(0, 2), messages]) {
    const request = input('', { messages: history });
    assert.equal(creativeMode(request), 'explore');
    const access = capabilitiesFor('director', request);
    assert.ok(!['invite_member', 'delegate_to_member', 'save_manuscript', 'test_scene'].some(name => access.names.has(name)));
    assert.match(directorMessages(request, access)[0].content, /创作伙伴/);
  }
  const context = { project: { stageId: 'win7', id: scope.projectId, title: '试写' }, episode, resources: [], assets: [], bundled: new Map(),
    manuscriptEpisodes: new Map(), roles: {}, skills: [], disabledSkills: [] };
  const order = user('剩下的你来定，先写一版。');
  const prepared = prepareContextInput(context, { id: id(7), messages: [...messages, order], members: [] }, 'demo', [order], [], [], [], []);
  assert.equal(creativeMode(prepared), 'write');
  assert.match(prepared.creativeBrief.creativeIntent, /空信封/);
  assert.match(prepared.creativeBrief.creativeIntent, /写日记/);
  assert.match(prepared.creativeBrief.creativeIntent, /三集/);
  assert.doesNotMatch(prepared.creativeBrief.creativeIntent, /五集/);
  assert.deepEqual(prepared.creativeBrief.doNotDo, ['不要配乐']);
});

test('discussion, manuscript and production actions stay distinct', () => {
  for (const [text, mode] of [
    ['我想写一个青春故事', 'explore'], ['先讨论一下，别急着写', 'explore'], ['你觉得结尾要不要重写？', 'explore'],
    ['请写第一版原稿', 'write'], ['可以动笔了', 'write'], ['先来一版吧', 'write'], ['第二版发我', 'review'],
    ['请编剧直接写一版原稿', 'write'], ['让编辑重写一个吧', 'rewrite'], ['重写第一场的对白', 'revise'],
    ['把这里换成大型颜文字', 'revise'], ['不用重写，只改一句', 'revise'], ['让我看看呢', 'review'],
    ['你读取了制作工件，得发给我，我才能看啊', 'review'], ['让我看看第二版原稿', 'review'],
    ['直接开拍', 'cut'], ['编排本集剧本', 'cut'], ['把剧本发布到服务器', 'other'],
  ]) assert.equal(creativeMode(input(text, { reviewDraft: v2 })), mode, text);
  for (const text of ['让我看看剧本', '我想看看舞台', '给我看看音乐', '让我看看你怎么想的', '帮我分析一下第二版原稿']) {
    assert.equal(draftViewRequest(text), false, text);
  }
  const edit = input('请修改原稿，换个称呼', { reviewDraft: v2 });
  const director = capabilitiesFor('director', edit);
  const params = director.tools.find(tool => tool.function.name === 'delegate_to_member').function.parameters;
  assert.deepEqual(params.properties.member.enum, ['writer']);
  assert.ok(!params.properties.includeEpisodeScript);
  assert.ok(!params.properties.inputIds);
  const save = capabilitiesFor('writer', edit).tools.find(tool => tool.function.name === 'save_manuscript');
  assert.deepEqual(Object.keys(save.function.parameters.properties), ['edits']);
  assert.ok(!director.names.has('invite_member'));
});

test('the review cursor is separate from approval, including across rejection, compaction and reopening', () => {
  const first = card(draft, 'rejected'), second = card(v2), opened = card(draft);
  const approved = { ...episode, selectedManuscriptId: draft.id };
  const history = [first, second];
  assert.equal(reviewTarget(history, resources, approved, '让我看看呢').selected.id, v2.id);
  assert.equal(reviewTarget(history, resources, approved, '改第一版原稿').selected.id, draft.id);
  assert.equal(reviewTarget(history, resources, approved, '改第三版原稿').selected, undefined);
  assert.equal(reviewTarget(history, resources, approved, '看上一版').selected.id, draft.id);
  assert.equal(reviewTarget(history, resources, approved, '看原稿 V1').selected.id, draft.id);
  assert.equal(reviewTarget([], resources, episode, '打开《稿子2》').selected.id, v2.id);
  assert.equal(reviewTarget([], resources, episode, '看看').selected, undefined);
  assert.equal(reviewTarget([], resources, episode, '看第二版原稿').selected.id, v2.id);
  assert.equal(reviewTarget(history, [], episode, '看看').selected, undefined);
  const reviewed = reviewState([...history, opened]);
  assert.deepEqual(reviewVersions(reviewed), [draft, v2]);
  assert.deepEqual(reviewed.map(item => item.manuscriptProposal.status), ['rejected', 'superseded', 'pending']);
  assert.match(contextHistory({ messages: reviewed, contextSummary: { throughMessageId: first.id } })[0].text, /rejected/);
  const req = input('改原稿', { episode: { ...episode, manuscript: { artifact: draft } }, reviewDraft: v2, artifacts: [{ ref: draft }, { ref: v2 }] });
  assert.deepEqual(roleReferences('writer', req), [v2]);
  assert.deepEqual(roleReferences('script_engineer', req), [draft]);
});

test('shared project reads do not grant write tools and attaching a formal script is conditional', () => {
  for (const member of CREW_ROLES) {
    const req = input('查项目资料', { team: { roles: { [member]: { toolIds: [] } } } });
    const access = capabilitiesFor(member, req);
    for (const name of ['read_artifact', 'search_project_resources', 'read_episode', 'list_assets']) assert.ok(access.names.has(name), member);
    assert.ok(!['save_manuscript', 'save_storyboard', 'propose_script_edits'].some(name => access.names.has(name)));
    const job = { member, includeEpisodeScript: true };
    assert.equal(attachEpisodeScript(job, ' '), false);
    assert.equal(attachEpisodeScript(job, '{}'), member === 'writer' || member === 'script_engineer');
    assert.equal(attachEpisodeScript({ ...job, sceneScope: ['Scene 01'] }, '{}', ['Scene 01','Scene 02']), false);
  }
});

test('a single targeted edit preserves all other beats, dialogue metadata, scene hooks and source', async () => {
  const body = { title: '信封', scenes: [2, 2, 2, 3, 2].map((length, i) => ({ ...manuscriptBody.scenes[0], id: `Scene 0${i+1}`,
    beats: Array.from({ length }, (_, j) => ({ ...structuredClone(manuscriptBody.scenes[0].beats[0]), id: `Beat 0${j+1}` })) })) };
  body.scenes[0].beats[1].screenAction = '发出一张手绘贴纸。';
  const original = structuredClone(body), expected = structuredClone(body);
  const source = await makeArtifact('manuscript', body, { sceneIds: body.scenes.map(item => item.id) });
  assert.deepEqual(artifactSlice(source, []).body, body);
  assert.equal(artifactSlice(source, ['Scene 02']).body.scenes.length, 1);
  const edit = { sceneId: 'Scene 01', beatId: 'Beat 02', field: 'screenAction', before: '一张手绘贴纸', after: '一个颜文字' };
  const dialogue = { ...edit, field: 'dialogue', index: 0, before: '在吗？', after: '在嘛？' };
  expected.scenes[0].beats[1].screenAction = '发出一个颜文字。';
  expected.scenes[0].beats[1].dialogue[0].text = '在嘛？';
  const request = '第一场第二拍改成颜文字，顺便改一下这条消息。';
  assert.deepEqual(editManuscript(body, { edits: [edit, dialogue] }, request), expected);
  assert.deepEqual(body, original);
  for (const invalid of [{ ...dialogue, sceneId: 'Scene 02' }, { ...dialogue, beatId: 'Beat 01' }, { ...edit, before: '猜测原文' },
    { ...edit, field: 'hook', beatId: undefined, before: '上线' }, { ...dialogue, index: 8 }]) {
    assert.throws(() => editManuscript(body, { edits: [invalid] }, request));
  }
  assert.throws(() => editManuscript(body, { edits: [edit] }, request, ['Scene 05']));
  assert.throws(() => editManuscript(body, { edits: [edit, edit] }, request));
  assert.throws(() => editManuscript(body, expected, request));
  assert.throws(() => editManuscript(body, { edits: [edit, { ...dialogue, beatId: 'Beat 01' }] }, '换成颜文字，其他都不改'));
  assert.throws(() => editManuscript(body, { edits: [{ ...dialogue, beatId: 'Beat 01' }] }, '没有手绘贴纸这件事，改用颜文字。'), /修改位置/);
  const raw = { title: '手稿', scenes: [], markdown: '日落。\n\n下雨了。' };
  assert.equal(editManuscript(raw, { edits: [{ field: 'markdown', before: '日落', after: '日出' }] }, '把日落换成日出').markdown, '日出。\n\n下雨了。');
});

test('short prose edits all use the original text, even when one replacement matches another excerpt', async () => {
  const { proseEditCall, proseMessages, standaloneProse } = await import('./proseWriting.ts');
  const markdown = '在码头。\n\n手套在这里。\n\n在港口。';
  const source = { title: '周三', scenes: [], markdown };
  const request = '修改第一版小说里的两处地名，其他地方不要改。';
  const job = input(request, { reviewDraft: draft, revisingProse: true });
  assert.equal(creativeMode(job), 'revise');
  assert.ok(standaloneProse(job));
  assert.equal(standaloneProse({ ...job, revisingProse: false }), false);
  assert.equal(capabilitiesFor('writer', job).skills.length, 0);
  assert.ok(proseMessages(job, markdown).at(-1).content.includes(markdown));
  const edit = (before, after) => ({ before, after });
  const apply = (...edits) => editManuscript(source, JSON.parse(proseEditCall(JSON.stringify({ edits })).function.arguments), request);
  const a = edit('码头', '港口'), b = edit('港口', '第$&号站台');
  assert.equal(apply(a, b).markdown, '在港口。\n\n手套在这里。\n\n在第$&号站台。');
  assert.deepEqual(apply(a, b), apply(b, a));
  for (const edits of [[a, a], [a, edit('在码头', '渡轮上')], [a, edit('在', '是')],
    [edit('码头', '站台'), edit('站台', '饭店')], [a, edit('手套', '手套')], [edit('码头。\n\n手套', '一切')]]) {
    assert.throws(() => apply(...edits));
  }
  for (const invalid of ['只改一句就好', JSON.stringify(source), '{"edits":[]}', '{"edits":[{"before":"码头","after":"岛","field":"title"}]}']) {
    assert.throws(() => proseEditCall(invalid), /定位/);
  }
  assert.equal(source.markdown, markdown);
});
