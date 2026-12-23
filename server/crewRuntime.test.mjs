import { agentStageFor } from '../src/stages/agents.ts';
import { skillsForStage } from '../src/director/crewSkills.ts';
import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { CREW_ROLES, ROLE_PRESETS, CREW_TOOL_MATRIX, CREW_SKILLS } from '../src/director/crewProtocol.ts';
import { STUDIO_ROLES, isSpecialistRole } from '../src/director/agentProtocol.ts';
import { capabilitiesFor, directorMessages, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import { TOOL_IDS, selectedRoleTools, selectedRoleSkills } from '../src/director/capabilities.ts';
import { productionStageFor } from '../src/stages/production.ts';
const { parseDirectorScript } = productionStageFor('win7');
import { QQ_DRAFT_EXAMPLE, STAGE_CAPABILITIES } from '../src/stages/win7/director/stageCapabilities.ts';
import { describeScriptOperation, renderScriptReferenceMarkdown, SCRIPT_OPERATIONS } from '../src/stages/win7/director/scriptReference.ts';
import { parseRoleSettings } from '../src/studio/roleSettings.ts';
import { parseWorkspaceCommand } from '../src/director/workspaceTools.ts';
import { mediaGenerationSchema, SEED_AUDIO_EXAMPLE } from '../src/director/mediaGeneration.ts';
import { wantsStandaloneAudio } from '../src/director/creationIntent.ts';

const candidate = { checkId: '10000000-0000-4000-8000-000000000001', script: '{"op":"wait","ms":500}', report: { status: 'passed', checkedSteps: 1, issues: [] }, framing: { preset: '16:9' } };
const base = { stageBinding: stageBinding('win7'), messages: [{ role: 'user', text: '按职责处理' }], script: '', assets: [], stageCheck: true, workspaceTools: true, manuscriptStorage: true,
  episode: { number: 1, title: '第一集', summary: '' }, manuscriptCatalog: [], scriptCandidates: [candidate], videoExport: { preset: '16:9', resolution: '1080p' } };
const ready = { fish: { configured: true }, disabled: [], searchService: 'tavily', search: { tavily: { configured: true } }, image: { configured: true } };

test('production role catalog and ten skill defaults come from G00 presets', () => {
  assert.deepEqual(Object.keys(STUDIO_ROLES), CREW_ROLES);
  assert.equal(isSpecialistRole('visual'), false);
  assert.equal(isSpecialistRole('script'), false);
  assert.equal(isSpecialistRole('director'), false);
  assert.deepEqual(skillsForStage(agentStageFor('win7')).map(skill => skill.id), [...CREW_SKILLS]);
  for (const role of CREW_ROLES) {
    assert.equal(STUDIO_ROLES[role].title, ROLE_PRESETS[role].displayName);
    assert.deepEqual(selectedRoleSkills(role), [...ROLE_PRESETS[role].defaultSkills]);
    assert.deepEqual(selectedRoleTools(role), TOOL_IDS.filter(id => ROLE_PRESETS[role].defaultTools.includes(id)));
    const access = capabilitiesFor(role, base, ready);
    assert.equal(access.names.has('read_skill'), true);
    assert.deepEqual(access.skills.map(skill => skill.id).sort(), [...ROLE_PRESETS[role].defaultSkills].sort());
    for (const skill of access.skills) assert.ok(skill.instructions.length > 100, skill.id);
  }
});

test('active business tools honor default, allowed, global disable and browser availability', () => {
  for (const role of CREW_ROLES) for (const tool of TOOL_IDS) {
    const mode = CREW_TOOL_MATRIX[tool][CREW_ROLES.indexOf(role)];
    const available = tool === 'export_wav' ? { ...base, stageBinding: stageBinding('galgame') } : base;
    if (tool === 'export_wav') assert.equal(capabilitiesFor(role, base, ready).names.has(tool), false);
    assert.equal(capabilitiesFor(role, available, ready).names.has(tool), mode === 'enabled', `${role}/${tool}: default`);
    const selected = { ...available, team: { roles: { [role]: { toolIds: [tool], skillIds: [] } } } };
    assert.equal(capabilitiesFor(role, selected, ready).names.has(tool), mode !== 'denied', `${role}/${tool}: selected`);
    assert.equal(capabilitiesFor(role, selected, { ...ready, disabled: [tool] }).names.has(tool), false, `${role}/${tool}: globally disabled`);
  }
  for (const role of CREW_ROLES) for (const tool of ['web_search', 'generate_image', 'generate_media', 'generate_speech']) {
    const input = { ...base, team: { roles: { [role]: { toolIds: [tool] } } } };
    assert.equal(capabilitiesFor(role, input, { ...ready, fish: { configured: false }, search: { tavily: { configured: false } }, image: { configured: false } }).names.has(tool), false);
  }
  assert.equal(capabilitiesFor('director', { ...base, workspaceTools: false }, ready).names.has('update_workspace_info'), false);
  assert.equal(capabilitiesFor('script_engineer', { ...base, stageCheck: false }, ready).names.has('test_scene'), false);
  for (const role of CREW_ROLES) for (const tool of ['generate_speech', 'read_artifact', 'save_asset', 'save_storyboard', 'save_audio_cue', 'submit_qc_report']) {
    assert.equal(capabilitiesFor(role, { ...base, workspaceTools: false }, ready).names.has(tool), false, 'artifact tools require a browser persistence channel');
  }
});

test('sound designers can inspect configuration even when Seed Audio cannot run', () => {
  const input = { ...base, team: { roles: { sound_designer: { toolIds: ['inspect_media_generation', 'generate_media'] } } } };
  const connected = capabilitiesFor('sound_designer', input, ready);
  assert.ok(connected.names.has('generate_media'));
  assert.match(memberSystemPrompt('sound_designer', input, connected).content, /seed-audio-1\.5/);
  assert.doesNotThrow(() => mediaGenerationSchema.parse(SEED_AUDIO_EXAMPLE.generation));
  for (const disabled of [capabilitiesFor('sound_designer', { ...input, workspaceTools: false }, ready),
    capabilitiesFor('sound_designer', input, { ...ready, image: { configured: false } })]) {
    assert.ok(disabled.names.has('inspect_media_generation'));
    assert.equal(disabled.names.has('generate_media'), false);
    assert.doesNotMatch(memberSystemPrompt('sound_designer', input, disabled).content, /可用 generate_media/);
  }
});

test('automatic audio delegation requires an explicit standalone generation request', () => {
  for (const text of ['请生成一段三秒的雨声音频', '请让音效成员用 Seed Audio 生成一段环境声', '让音效成员用 Fish Audio 合成一条语音']) assert.ok(wantsStandaloneAudio(text), text);
  for (const text of ['能不能生成音频？', '生成音频支持哪些参数', '给音效成员分配生成音频的权限', '先估算生成一段音频的费用',
    '请不要生成音效', '制作一段音效并改写剧本', '请生成音效，用于新视频']) assert.equal(wantsStandaloneAudio(text), false, text);
});

test('art director receives optional artwork draft capability without management or publishing privilege', () => {
  assert.equal(capabilitiesFor('art_director', base, ready).names.has('set_publication_artwork'), false);
  const input = { ...base, team: { roles: { art_director: { toolIds: ['set_publication_artwork', 'propose_script_edits', 'delete_workspace_item'] } } } };
  const access = capabilitiesFor('art_director', input, ready);
  assert.equal(access.names.has('set_publication_artwork'), true);
  assert.equal(access.names.has('propose_script_edits'), false);
  assert.equal(access.names.has('delete_workspace_item'), false);
  assert.doesNotThrow(() => parseWorkspaceCommand('configure_member', { member: 'art_director', addTools: ['set_publication_artwork'] }));
  assert.throws(() => parseWorkspaceCommand('configure_member', { member: 'sound_designer', addTools: ['generate_image'] }));
});

test('QC tool schema only accepts assigned candidates and never edit payloads', () => {
  const access = capabilitiesFor('qc_reviewer', base, ready);
  assert.equal(access.names.has('propose_script_edits'), false);
  const testTool = access.tools.find(tool => tool.function.name === 'test_scene').function.parameters;
  assert.deepEqual(Object.keys(testTool.properties), ['checkId', 'mode']);
  assert.deepEqual(testTool.properties.checkId.enum, [candidate.checkId]);
  assert.deepEqual(testTool.required, ['checkId']);
  assert.equal(testTool.additionalProperties, false);
  assert.equal(capabilitiesFor('qc_reviewer', { ...base, scriptCandidates: [] }, ready).names.has('test_scene'), false);
  assert.match(memberSystemPrompt('qc_reviewer', base, access).content, /只读检查/);
  assert.doesNotMatch(memberSystemPrompt('writer', base, capabilitiesFor('writer', base, ready)).content, /常用指令示例/);
});

test('director and script engineer receive executable QQ draft and backspace guidance', () => {
  const director = capabilitiesFor('director', base, ready);
  const scriptEngineer = capabilitiesFor('script_engineer', base, ready);
  const prompts = [
    directorMessages(base, director)[0].content,
    memberSystemPrompt('script_engineer', base, scriptEngineer).content,
  ];
  for (const prompt of prompts) {
    assert.ok(prompt.includes(QQ_DRAFT_EXAMPLE));
    assert.match(prompt, /deleted_draft/);
    assert.match(prompt, /playback 验证过程/);
  }
  const parsed = parseDirectorScript(STAGE_CAPABILITIES.qq.example);
  assert.deepEqual(parsed.errors, []);
  const draft = parsed.steps.find(({ step }) => step.op === 'type')?.step;
  assert.deepEqual(draft, JSON.parse(QQ_DRAFT_EXAMPLE));
  assert.ok(draft.draft && draft.text && draft.submit);
  assert.match(scriptEngineer.skills.find(skill => skill.id === 'jsonl-review').instructions, /type\.draft/);
  const inspect = scriptEngineer.tools.find(tool => tool.function.name === 'inspect_stage').function.parameters;
  assert.deepEqual(inspect.properties.op.enum, Object.keys(SCRIPT_OPERATIONS));
});

test('every field used by bundled JSONL scripts is in the published reference', () => {
  const root = new URL('../public/stories/', import.meta.url);
  for (const name of readdirSync(root)) {
    let script;
    try { script = readFileSync(new URL(`${name}/story.jsonl`, root), 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue;
      throw error;
    }
    const stageId = JSON.parse(readFileSync(new URL(`${name}/story.json`, root), 'utf8')).stageId ?? 'win7';
    const parsed = productionStageFor(stageId).parseDirectorScript(script);
    assert.deepEqual(parsed.errors, [], name);
    if (stageId !== 'win7') continue; // The field-by-field reference below belongs to the desktop adapter.
    function check(step) {
      const entry = describeScriptOperation(step.op);
      assert.ok(entry, `${name}: ${step.op}`);
      for (const field of Object.keys(step)) {
        if (field !== 'op') assert.ok(entry.parameters[field], `${name}: ${step.op}.${field}`);
      }
      if (step.op === 'os.open' && step.payload) for (const field of Object.keys(step.payload)) {
        const payload = entry.nestedParameters.payload;
        assert.ok(payload.common[field] || payload[step.appId]?.[field], `${name}: ${step.appId}.payload.${field}`);
      }
      if (step.op === 'parallel') step.steps.forEach(check);
    }
    parsed.steps.forEach(({ step }) => check(step));
  }
  assert.equal(readFileSync(new URL('jsonl-reference.md', root), 'utf8'), renderScriptReferenceMarkdown());
});

test('new role settings reject old IDs, old fields and overprivileged browser cache entries', () => {
  for (const config of [{ visual: {} }, { script: {} }, { writer: { skills: '旧职责字段' } }, { writer: { toolIds: ['generate_image'] } }, { qc_reviewer: { toolIds: ['propose_script_edits'] } }]) {
    assert.throws(() => parseRoleSettings(config));
  }
  assert.deepEqual(parseRoleSettings({ sound_designer: { responsibilities: '保留雨声', toolIds: ['list_assets', 'web_search'], skillIds: ['sound-design-beats'] } }).sound_designer.toolIds, ['list_assets', 'web_search']);
  const access = capabilitiesFor('writer', { ...base, team: { roles: { writer: { skillIds: [] } } } }, ready);
  assert.equal(access.names.has('read_skill'), false);
});

test('图来草稿需有本轮请求、对应角色和素材权限，禁用的能力不交给模型', () => {
  const available = { ...ready, disabled: ['generate_speech','generate_media','generate_image'], tulaiMedia: ['portrait','edit','speech','video','music','sound'] };
  function access(role, text, settings = available, values = {}) {
    const result = capabilitiesFor(role,{...base, messages:[{role:'user', text}], ...values},settings);
    const tool = result.tools.find(t => t.function.name === 'prepare_media');
    assert.equal(Boolean(tool), result.names.has('prepare_media'));
    assert.deepEqual(tool?.function.parameters.properties.kind.enum ?? [], result.proposals);
    return result.proposals;
  }
  const request = '请生成一段海边的视频，制作安静的配乐，再合成一句旁白';
  assert.deepEqual(access('director', request), ['speech', 'video', 'music']);
  assert.deepEqual(access('art_director', request), ['video']);
  assert.deepEqual(access('sound_designer', request), ['speech', 'music']);
  for (const role of ['writer', 'script_engineer', 'qc_reviewer', 'cinematographer']) assert.deepEqual(access(role, request), []);
  assert.deepEqual(access('director', request, ready), []);
  assert.deepEqual(access('director', request, {...available,tulaiMedia: ['music']}), ['music']);
  assert.deepEqual(access('director', request, {...available,disabled: [...available.disabled, 'save_asset']}), []);
  assert.deepEqual(access('art_director', request, available, {team:{roles:{art_director:{toolIds:[]}}}}), []);
  assert.deepEqual(access('director', request, available, {workspaceTools:false}), []);
  assert.deepEqual(access('director', '请重绘这张图'), ['edit']);
  assert.deepEqual(access('director', '请画一张立绘'), ['portrait']);
  const recovery = { toolReturn: { calls: [{ name:'prepare_media' }] } };
  assert.deepEqual(access('director','请画一张立绘',available,{recovery}),['portrait']);
  assert.deepEqual(access('director','请画一张立绘',{...available,tulaiMedia:['video']},{recovery}),[]);
  assert.deepEqual(access('director','请画一张立绘',available,{recovery,team:{roles:{director:{toolIds:[]}}}}),[]);
  assert.deepEqual(access('director','请画一张立绘',available,{recovery:{}}),[]);
  assert.deepEqual(access('director', '不要生成视频，只制作脚步声音效'), ['sound']);
  for(const text of ['你好', '先聊聊', '能不能生成视频？','请只用现有素材，制作一段视频', '不要生成配音', '请先估价这段视频']) {
    assert.deepEqual(access('director', text), [], text);
  }
});
