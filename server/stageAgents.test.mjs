import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capabilitiesFor, directorMessages, memberSystemPrompt, cutReviewMessages } from '../src/director/agentPrompts.ts';
import { CREW_ROLES } from '../src/director/crewProtocol.ts';
import { skillsForStage } from '../src/director/crewSkills.ts';
import { memberContext } from '../src/director/productionContext.ts';
import { agentStageFor } from '../src/stages/agents.ts';
import { STAGES } from '../src/stages/registry.ts';
import { inspectStage } from './stageCatalog.ts';

const studioAgentStage = agentStageFor('win7');

// An intentionally small model-facing fixture, never a runnable or publishable stage.
const field = key => ({ type: 'object', additionalProperties: false, required: [key], properties: { [key]: { type: 'string' } } });
const textStage = {
  id: 'test-text', name: '文字舞台', engineVersion: 'text-engine/1', capabilityVersion: 'text-catalog/1',
  roles: Object.fromEntries(CREW_ROLES.map(role => [role, `排字指导-${role}。`])),
  skills: { 'screenlife-beats': '根据段落长短决定留白。', 'jsonl-review': '检查换段时机。' },
  scriptGuidance: '使用 page.show 呈现文字。', manuscriptGuidance: '用 paragraph 描述段落。', scriptFormat: '一行一条排字指令。',
  groups: { page: { name: '段落', detail: { example: '{"op":"page.show","text":"序章"}' } } },
  operations: ['page.show'], describeOperation: op => ({ op, parameters: field('text') }),
  parameters: { save_manuscript: field('paragraph'), prose_manuscript: field('prose'), revise_manuscript: field('revision'), save_storyboard: field('alignment') },
};
const base = { title: '序章', artifactScope: { projectId: 'p', episodeId: 'e' }, episode: { number: 1, title: '初见', summary: '' },
  messages: [{ role: 'user', text: '按职责处理' }], assets: [], script: '', workspaceTools: true, stageCheck: true, manuscriptStorage: true,
  stageFraming: { preset: '16:9', stageScale: 'normal' }, videoExport: { preset: '16:9' } };
const bind = (role, input = base, stage = textStage, settings) => capabilitiesFor(role, input, settings, undefined, stage);
const params = (access, name) => access.tools.find(tool => tool.function.name === name)?.function.parameters;
const desktop = /win(?:dows\s*)?7|\bQQ|ie6|桌面|记事本|光标|开窗|退格|双击|切窗|聊天窗口|窗口锚点|窗口意图|窗口布局|\bcursor\b|\bwindows\b|windowIntent|wallpaper|deleted_draft|camera\.fit|os\.open|audio\.play/i;
function isolated(value) {
  const found = JSON.stringify(value).match(desktop);
  assert.equal(found?.[0], undefined, `Unexpected desktop assumption: ${found?.[0]}`);
}

test('the same seven roles can use a text-only profile without Win7 prompts, skills, tools or examples', () => {
  assert.equal(STAGES.some(item => item.id === textStage.id), false);
  for (const id of [textStage.id, 'unknown', '__proto__']) assert.throws(() => agentStageFor(id), /不支持创作/);
  assert.deepEqual(skillsForStage(studioAgentStage).map(item => item.id), skillsForStage(textStage).map(item => item.id));
  for (const role of CREW_ROLES) {
    const access = bind(role);
    const win7 = bind(role, base, studioAgentStage);
    const messages = role === 'director' ? directorMessages(base, access) : [memberSystemPrompt(role, base, access)];
    assert.match(messages[0].content, new RegExp(`文字舞台.*排字指导-${role}`));
    isolated({ messages, tools: access.tools, skills: access.skills });
    assert.ok(access.skills.length > 0);
    assert.ok(access.tools.every(tool => win7.names.has(tool.function.name)));
    assert.doesNotMatch(JSON.stringify(win7.skills), /排字指导|换段时机|段落长短/);
    assert.ok(!access.names.has('save_audio_cue'));
    if (role === 'writer') {
      assert.match(JSON.stringify(access.skills), /段落长短/);
      assert.match(messages[0].content, /用 paragraph/);
      assert.doesNotMatch(messages[0].content, /page\.show/);
      assert.deepEqual(params(access, 'save_manuscript'), field('paragraph'));
    }
    if (role === 'cinematographer') assert.deepEqual(params(access, 'save_storyboard'), field('alignment'));
    if (role === 'script_engineer') {
      assert.match(messages[0].content, /page\.show/);
      assert.match(JSON.stringify(access.skills), /换段时机/);
      assert.match(JSON.stringify(win7.skills), /type\.draft/);
    }
  }
});

test('stage direction applies to production but stays out of literary prose', () => {
  for (const text of ['聊聊开场', '先给我看一下方案。', '写一个故事', '写一篇小说', '只修改第二场的对白', '直接开拍']) {
    const input = { ...base, messages: [{ role: 'user', text }], ...(text.startsWith('只修改') && { reviewDraft: { title: '序章' } }) };
    const director = bind('director', input);
    const messages = directorMessages(input, director);
    const checkStage = text.includes('小说') ? assert.doesNotMatch : assert.match;
    checkStage(messages[0].content, /排字指导-director/);
    isolated([messages, director.tools]);
    const writer = bind('writer', input);
    const prompt = memberSystemPrompt('writer', input, writer);
    checkStage(prompt.content, /排字指导-writer/);
    isolated([prompt, writer.tools]);
    if (text.includes('方案')) assert.ok(writer.names.has('propose_design'));
    if (text.includes('小说')) assert.deepEqual(params(writer, 'save_manuscript'), field('prose'));
    if (text.includes('修改')) assert.deepEqual(params(writer, 'save_manuscript'), field('revision'));
  }
  const review = cutReviewMessages(base, { obstacle: '未选定段落', issues: [] }, textStage);
  assert.match(review[0].content, /排字指导-director/);
  isolated(review);
});

test('inspect_stage uses exactly the advertised groups and operations, isolated even for identical versions', () => {
  const access = bind('script_engineer');
  const schema = params(access, 'inspect_stage').properties;
  const queries = new Set();
  const inspect = (args, stage = access.stage) => inspectStage(args, queries, false, stage).output;
  const index = inspect({});
  assert.deepEqual(index.apps, [{ id: 'page', name: '段落' }]);
  assert.deepEqual(index.ops, ['page.show']);
  assert.deepEqual(schema.app.enum, index.apps.map(group => group.id));
  assert.deepEqual(schema.op.enum, index.ops);
  assert.deepEqual(schema.apps.items.enum, schema.app.enum);
  assert.deepEqual(schema.ops.items.enum, schema.op.enum);
  const query = { apps: ['page'], ops: ['page.show'] };
  const result = inspect(query);
  isolated([index, result]);
  assert.equal(JSON.parse(result.apps[0].example).op, result.operations[0].op);
  assert.ok(inspect(query).note);
  assert.ok(inspect(query, { ...textStage, id: 'other' }).operations);
  assert.ok(inspect(query, { ...textStage, engineVersion: 'text-engine/2' }).operations);
  assert.ok(inspect({}, studioAgentStage).ops.includes('qq.login'));
  for (const invalid of [{ app: 'qq' }, { op: 'qq.login' }, { app: '__proto__' }, { apps: [] }]) assert.throws(() => inspect(invalid));
});

test('stage-specific instructions do not override disabled tools, skill assignments or the author’s wording', () => {
  const input = { ...base, team: { roles: { script_engineer: { skillIds: [] } } }, messages: [{ role: 'user', text: '保留台词“我喜欢 Windows 7”' }] };
  const access = bind('script_engineer', input, textStage, { disabled: ['inspect_stage', 'test_scene'] });
  assert.deepEqual(access.skills, []);
  for (const tool of ['inspect_stage', 'test_scene', 'read_skill', 'save_storyboard']) assert.equal(access.names.has(tool), false);
  const messages = directorMessages(input, bind('director', input));
  assert.match(JSON.stringify(messages), /我喜欢 Windows 7/);
  isolated(messages[0]);
});

test('member prefix cache is stage-specific even for identical engine and capability versions', async () => {
  const handoff = { targetRole: 'writer', sceneScope: [], inputArtifacts: [], constraints: [] };
  const context = stage => memberContext(base, handoff, { purpose: 'consult' }, 'model', stage);
  const [first, other, repeat] = await Promise.all([context(textStage), context({ ...textStage, id: 'other' }), context(textStage)]);
  assert.equal(first.prefixKey, repeat.prefixKey);
  assert.notEqual(first.prefixKey, other.prefixKey);
  assert.match(first.stable.content, /test-text/);
  isolated(first);
});

test('optional media tools and user-provided skills respect the selected profile and role grants', () => {
  const custom = { id: 'local:10000000-0000-4000-8000-000000000001', name: '留白', description: '控制留白', instructions: '保留段间距。' };
  const settings = { disabled: [], image: { configured: true }, searchService: 'tavily', search: { tavily: { configured: true } } };
  const input = { ...base, skills: [custom], team: { roles: { sound_designer: { skillIds: [custom.id], toolIds: ['generate_media', 'inspect_media_generation', 'save_audio_cue'] } } } };
  const access = bind('sound_designer', input, textStage, settings);
  assert.deepEqual(access.skills, [custom]);
  assert.deepEqual(params(access, 'read_skill').properties.id.enum, [custom.id]);
  assert.ok(access.names.has('generate_media'));
  assert.ok(!access.names.has('save_audio_cue'));
  isolated([memberSystemPrompt('sound_designer', input, access), access.tools]);
  const prose = { ...base, messages: [{ role: 'user', text: '写一篇小说' }] };
  assert.doesNotMatch(memberSystemPrompt('writer', prose, bind('writer', prose)).content, /用 paragraph/);
});
