import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { artifactRef, artifactSchema, designSheetBodySchema } from '../src/director/artifactProtocol.ts';
import { validateArtifactDependencies } from '../src/director/artifactValidation.ts';
import { artifactSlice } from '../src/director/artifactSlices.ts';
import { capabilitiesFor, directorMessages, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import { designRequest, assignDesignAnchor, locateDesign, designBlocks, designContribution, designDecisionSchema } from '../src/director/designPlan.ts';
import { memberContext, roleReferences } from '../src/director/productionContext.ts';
import { hashContract } from '../src/director/productionContract.ts';
import { id, scope, makeArtifact, manuscriptBody, finalFixture } from './fixtures/productionContracts.mjs';
import { firstPlanTrial } from './planTrial.ts';
import { agentStageFor } from '../src/stages/agents.ts';

const planId = id(23), chatId = id(24);
const manuscript = await makeArtifact('manuscript', { title: '站台', scenes: [], markdown: '她想回消息又忍住了。' });
const source = artifactRef(manuscript);
const body = { planId, originChatId: chatId, section: 'camera', manuscript: source,
  blocks: designBlocks('全片自然光。\n## Scene 01 / Beat 01 开场\n慢推。\n## Scene 02 / Beat 01\n停顿 1400 毫秒。') };
const camera = await makeArtifact('design_sheet', body, { authorRole: 'cinematographer', upstreamRefs: [source], sceneIds: ['Scene 01', 'Scene 02'] });
const cameraRef = artifactRef(camera);
const decision = { attachments: [], creativeBrief: { creativeIntent: '', doNotDo: ['别拍成惊悚片'] }, planId, chatId, revision: 1, request: '别拍成惊悚片。', manuscript: source, sheets: [{ ref: cameraRef, body }] };
const input = { stageBinding: stageBinding('win7'), artifactScope: scope, episode: { title: '第一集', number: 1, source: { artifact: source, text: manuscript.body.markdown } },
  title: '站台', messages: [{ role: 'user', text: '先给我看一下方案。' }], assets: [], script: '', workspaceTools: true, stageCheck: true,
  artifacts: [camera, manuscript].map(item => ({ ref: artifactRef(item), summary: item.summary })) };

test('a complete first shoot can submit one whole script without rediscovering the source, stage or plan', async () => {
  const events = await makeArtifact('design_sheet', { ...body, section: 'events', blocks: designBlocks('## Scene 01 / Beat 01\n等车。') },
    { authorRole: 'writer', upstreamRefs: [source], sceneIds: ['Scene 01'] });
  const sheets = [...decision.sheets, { ref: artifactRef(events), body: events.body }];
  const shoot = { ...input, designDecision: designDecisionSchema.parse({ ...decision, sheets }), assetCatalog: [],
    stageFraming: { preset: '9:16', stageScale: 'normal' }, messages: [{ role: 'user', text: '按这版开拍' }],
    artifacts: [...input.artifacts, { ref: artifactRef(events), summary: events.summary }] };
  const refs = roleReferences('script_engineer', shoot);
  const envelope = { targetRole: 'script_engineer', sceneScope: ['Scene 01', 'Scene 02'], inputArtifacts: refs };
  const access = capabilitiesFor('script_engineer', shoot);
  const open = (overrides, assignment = {}, tools = access, size = 128000) =>
    firstPlanTrial({ ...shoot, ...overrides }, { ...envelope, ...assignment }, tools, size);
  const trial = open({});
  for (const id of ['win7', 'galgame']) {
    const action = { ...shoot, stageBinding: stageBinding(id) };
    const stage = agentStageFor(id);
    const followup = memberSystemPrompt('script_engineer', action, capabilitiesFor('script_engineer', action)).content;
    assert.ok(followup.includes(stage.scriptGuidance));
    assert.ok(stage.scriptExamples && !followup.includes(stage.scriptExamples));
    assert.doesNotMatch(followup, /我有点怕|你还在吗|陆遥|那就明天见/);
  }
  assert.deepEqual(trial.tools.map(tool => tool.function.name), ['test_scene']);
  assert.deepEqual(trial.tools[0].function.parameters.required, ['candidate']);
  assert.deepEqual(Object.keys(trial.tools[0].function.parameters.properties).sort(), ['candidate', 'mode']);
  const text = trial.messages.at(-1).content;
  for (const value of ['1080×1920', '等车。', '1400 毫秒', '别拍成惊悚片', manuscript.body.markdown, '尚未定稿']) assert.ok(text.includes(value), value);
  assert.ok(trial.messages[0].content.includes('qq.history'));
  for (const overrides of [{ script: '正在修改' }, { designDecision: decision }, { assetCatalog: undefined }, { recovery: {} },
    { scriptCandidates: [{}] }, { research: [{}] }, { episode: { ...shoot.episode, sceneIds: ['Scene 03'] } },
    { team: { roles: { script_engineer: { constraints: '项目约定' } } } }]) assert.equal(open(overrides), undefined);
  for (const missing of refs) assert.equal(open({}, { inputArtifacts: refs.filter(ref => ref !== missing) }), undefined);
  assert.equal(open({}, { sceneScope: ['Scene 01'] }), undefined);
  assert.equal(open({}, {}, access, 2048), undefined);
  assert.equal(firstPlanTrial(shoot, envelope, access), undefined);
  for (const missing of ['test_scene', 'list_assets', 'inspect_stage', 'read_artifact']) {
    const names = new Set(access.names);
    names.delete(missing);
    assert.equal(open({}, {}, { ...access, names }), undefined);
  }
});

test('first-trial references cover the stage without sample dialogue or unavailable lookup tools', () => {
  const stage = agentStageFor('win7');
  const guide = stage.trialGuide();
  assert.deepEqual(Object.keys(guide.groups), Object.keys(stage.groups));
  assert.deepEqual(Object.keys(guide.operations), stage.operations);
  for (const op of stage.operations) {
    const data = stage.describeOperation(op);
    const { summary, includes, nested, ...specific } = guide.operations[op];
    assert.equal(data.summary, summary);
    const fields = { ...(includes && guide.common[includes]), ...specific };
    assert.deepEqual(Object.keys(fields).sort(), Object.keys(data.parameters).sort(), op);
    assert.deepEqual(nested, data.nestedParameters, op);
  }
  assert.deepEqual(guide.groups.audio.sounds, stage.groups.audio.detail.sounds.map(item => item.id));
  assert.doesNotMatch(JSON.stringify(guide), /inspect_stage|我有点怕|你还在吗|沿海公路 日落/);
  const visual = agentStageFor('galgame');
  const other = visual.trialGuide();
  assert.deepEqual(other.operations, visual.operations.map(op => visual.describeOperation(op)));
  assert.match(other.guidance, /work.assets/);
  assert.doesNotMatch(JSON.stringify(other), /inspect_stage|寄存的明天|陆遥|那就明天见/);
});

test('planning exposes a structured reply only to design roles and leaves production and publication tools out', () => {
  for (const [member, key] of [['writer', 'events'], ['art_director', 'visual'], ['cinematographer', 'camera'], ['sound_designer', 'sound']]) {
    const { names } = capabilitiesFor(member, input);
    assert.ok(names.has('propose_design'));
    assert.deepEqual(designContribution(member, { [key]: '  建议  ' }), { [key]: '建议' });
    assert.throws(() => designContribution(member, { [key]: '建议', [key === 'events' ? 'visual' : 'events']: '越权' }));
  }
  for (const member of ['director', 'writer', 'art_director', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer']) {
    const { names } = capabilitiesFor(member, input);
    assert.equal(names.has('propose_design'), !['script_engineer', 'qc_reviewer'].includes(member));
    assert.ok([...names].every(name => ['propose_design', 'read_skill', 'read_artifact', 'read_episode', 'read_script', 'search_project_resources', 'list_assets', 'inspect_stage'].includes(name)));
  }
  for (const bad of [{}, { events: ' ' }, { sound: '配乐', generate_media: true }]) assert.throws(() => designContribution('director', bad));
  assert.ok(!capabilitiesFor('director', { ...input, messages: [{ role: 'user', text: '照这个拍。' }] }).names.has('propose_design'));
});

test('a plan requested after pasting a story keeps the original directions without borrowing unrelated history', () => {
  const history = [{ role: 'user', text: '她收到了消息。别拍成惊悚片。' }, { role: 'assistant', text: '要不要先看方案？' }];
  assert.equal(designRequest([...history, { role: 'user', text: '先给我看方案，别开拍。' }]), history[0].text);
  assert.equal(designRequest([...history, { role: 'user', text: '新故事。先看方案。' }]), '新故事。先看方案。');
  assert.equal(designRequest([{ role: 'user', text: '参考下面的文风，写一篇小说。\n=====\n没要求再次提交的范文' },
    { role: 'user', text: '先出拍摄方案。' }]), '参考下面的文风，写一篇小说。');
});

test('stable paragraphs survive title changes and reorder, ambiguous splits retain both texts, and slices hide other scenes', async () => {
  const changed = designBlocks('## Scene 02 / Beat 01 停顿\n1500 毫秒。\n## Scene 01 / Beat 01 改名\n慢推。', body.blocks);
  assert.deepEqual(changed.map(block => block.id), [body.blocks[2].id, body.blocks[1].id]);
  const split = designBlocks('## Scene 01 / Beat 01\n慢推。\n## Scene 01 / Beat 01\n停下。', body.blocks);
  assert.ok(split.every(block => block.pending));
  assert.match(split[1].markdown, /停下/);
  const fixed = assignDesignAnchor(split.map(item => item.markdown).join('\n'), 1, 'Scene 02 / Beat 02');
  assert.ok(locateDesign(fixed).every(part => !part.pending));
  assert.ok(locateDesign(fixed, ['Scene 01 / Beat 01'])[1].pending);
  assert.match(fixed, /Scene 02 \/ Beat 02\n停下/);
  assert.equal(new Set(split.map(block => block.id)).size, 2);
  assert.doesNotThrow(() => designSheetBodySchema.parse({ ...body, blocks: split }));
  assert.ok(!designDecisionSchema.safeParse({ ...decision, sheets: [{ ref: cameraRef, body: { ...body, blocks: split } }] }).success);
  assert.equal(await hashContract(body), camera.contentHash);
  const slice = artifactSlice(camera, ['Scene 02']);
  assert.equal(slice.partial, true);
  assert.deepEqual(slice.body.blocks, [body.blocks[0], body.blocks[2]]);
});

test('sheets enforce role, manuscript, episode, chat and exact material references', async () => {
  for (const authorRole of ['owner', 'director', 'cinematographer']) artifactSchema.parse({ ...camera, authorRole });
  assert.throws(() => artifactSchema.parse({ ...camera, authorRole: 'writer' }));
  assert.throws(() => artifactSchema.parse({ ...camera, episodeId: id(33) }));
  assert.throws(() => designDecisionSchema.parse({ ...decision, chatId: id(30) }));
  assert.throws(() => designDecisionSchema.parse({ ...decision, sheets: [...decision.sheets, ...decision.sheets] }));
  const original = await makeArtifact('manuscript', manuscriptBody);
  assert.throws(() => validateArtifactDependencies('design_sheet', { ...body, manuscript: artifactRef(original) }, [original]), /Scene\/Beat/);
  validateArtifactDependencies('design_sheet', body, [manuscript]);
  const asset = { ...source, id: `asset:${id(40)}`, episodeId: null, kind: 'asset' };
  const text = `## Scene 01\n只用 ${asset.id}，重复提及 ${asset.id}。`;
  assert.throws(() => designBlocks(text), /素材/);
  const blocks = designBlocks(text, [], [asset]);
  assert.deepEqual(blocks[0].assets, [asset]);
  assert.throws(() => designSheetBodySchema.parse({ ...body, blocks: [{ ...blocks[0], assets: [] }] }));
  const { candidate } = await finalFixture();
  const cut = { ...candidate.body, originChatId: chatId, manuscript: source, designSheets: [cameraRef] };
  validateArtifactDependencies('script_candidate', cut, [manuscript, camera]);
  assert.throws(() => validateArtifactDependencies('script_candidate', { ...cut, originChatId: id(30) }, [manuscript, camera]));
});

test('only selected sheets reach the director and assigned script engineer, even with explicit input IDs', async () => {
  const shoot = { ...input, designDecision: designDecisionSchema.parse(decision), messages: [{ role: 'user', text: '按这版开拍' }] };
  assert.deepEqual(roleReferences('script_engineer', input), [source]);
  const refs = roleReferences('script_engineer', shoot, [source.id]);
  assert.deepEqual(refs, [cameraRef, source]);
  const asset = { ...source, kind: 'asset', episodeId: null, id: `asset:${id(41)}` };
  const withPhoto = { ...shoot, designDecision: designDecisionSchema.parse({ ...decision, attachments: [asset] }) };
  assert.throws(() => roleReferences('script_engineer', withPhoto), /材料/);
  assert.deepEqual(roleReferences('script_engineer', { ...withPhoto, artifacts: [...shoot.artifacts, { ref: asset }] }, [source.id]), [asset, cameraRef, source]);
  assert.ok(!roleReferences('writer', shoot).some(ref => ref.kind === 'design_sheet'));
  const director = capabilitiesFor('director', shoot);
  const prompt = JSON.stringify(directorMessages(shoot, director));
  assert.match(prompt, /1400 毫秒/);
  assert.match(prompt, /别拍成惊悚片/);
  assert.ok(!director.names.has('prepare_episode_publication') && !director.names.has('generate_media'));
  const envelope = { targetRole: 'script_engineer', sceneScope: ['Scene 02'], inputArtifacts: refs };
  const script = await memberContext(shoot, envelope, { purpose: 'produce' }, 'mock');
  assert.match(script.dynamic.content, /1400 毫秒/);
  assert.doesNotMatch(script.dynamic.content, /慢推/);
  const qc = await memberContext(shoot, { ...envelope, targetRole: 'qc_reviewer', inputArtifacts: [source] }, { purpose: 'produce' }, 'mock');
  assert.doesNotMatch(qc.dynamic.content, /惊悚片|1400 毫秒/);
});
