import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CREW_ROLES, ROLE_PRESETS, CREW_TOOL_MATRIX, CREW_SKILLS } from '../src/director/crewProtocol.ts';
import { STUDIO_ROLES, isSpecialistRole } from '../src/director/agentProtocol.ts';
import { capabilitiesFor, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import { BUILTIN_SKILLS, TOOL_IDS, selectedRoleTools, selectedRoleSkills } from '../src/director/capabilities.ts';
import { parseRoleSettings } from '../src/studio/roleSettings.ts';
import { parseWorkspaceCommand } from '../src/director/workspaceTools.ts';

const candidate = { checkId: '10000000-0000-4000-8000-000000000001', script: '{"op":"wait","ms":500}', report: { status: 'passed', checkedSteps: 1, issues: [] }, framing: { preset: '16:9' } };
const base = { messages: [{ role: 'user', text: '按职责处理' }], script: '', assets: [], stageCheck: true, workspaceTools: true, manuscriptStorage: true,
  episode: { number: 1, title: '第一集', summary: '' }, manuscriptCatalog: [], scriptCandidates: [candidate], videoExport: { preset: '16:9', resolution: '1080p' } };
const ready = { disabled: [], searchService: 'tavily', search: { tavily: { configured: true } }, image: { configured: true } };

test('production role catalog and ten skill defaults come from G00 presets', () => {
  assert.deepEqual(Object.keys(STUDIO_ROLES), CREW_ROLES);
  assert.equal(isSpecialistRole('visual'), false);
  assert.equal(isSpecialistRole('script'), false);
  assert.equal(isSpecialistRole('director'), false);
  assert.deepEqual(BUILTIN_SKILLS.map(skill => skill.id), [...CREW_SKILLS]);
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

test('all 22 active business tools honor default, allowed, global disable and browser availability', () => {
  for (const role of CREW_ROLES) for (const tool of TOOL_IDS) {
    const mode = CREW_TOOL_MATRIX[tool][CREW_ROLES.indexOf(role)];
    assert.equal(capabilitiesFor(role, base, ready).names.has(tool), mode === 'enabled', `${role}/${tool}: default`);
    const selected = { ...base, team: { roles: { [role]: { toolIds: [tool], skillIds: [] } } } };
    assert.equal(capabilitiesFor(role, selected, ready).names.has(tool), mode !== 'denied', `${role}/${tool}: selected`);
    assert.equal(capabilitiesFor(role, selected, { ...ready, disabled: [tool] }).names.has(tool), false, `${role}/${tool}: globally disabled`);
  }
  for (const role of CREW_ROLES) for (const tool of ['web_search', 'generate_image']) {
    const input = { ...base, team: { roles: { [role]: { toolIds: [tool] } } } };
    assert.equal(capabilitiesFor(role, input, { ...ready, search: { tavily: { configured: false } }, image: { configured: false } }).names.has(tool), false);
  }
  assert.equal(capabilitiesFor('director', { ...base, workspaceTools: false }, ready).names.has('update_workspace_info'), false);
  assert.equal(capabilitiesFor('script_engineer', { ...base, stageCheck: false }, ready).names.has('test_scene'), false);
  for (const role of CREW_ROLES) for (const tool of ['read_artifact', 'save_storyboard', 'save_audio_cue', 'submit_qc_report']) {
    assert.equal(capabilitiesFor(role, { ...base, workspaceTools: false }, ready).names.has(tool), false, 'artifact tools require a browser persistence channel');
  }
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

test('new role settings reject old IDs, old fields and overprivileged browser cache entries', () => {
  for (const config of [{ visual: {} }, { script: {} }, { writer: { skills: '旧职责字段' } }, { writer: { toolIds: ['generate_image'] } }, { qc_reviewer: { toolIds: ['propose_script_edits'] } }]) {
    assert.throws(() => parseRoleSettings(config));
  }
  assert.deepEqual(parseRoleSettings({ sound_designer: { responsibilities: '保留雨声', toolIds: ['list_assets', 'web_search'], skillIds: ['sound-design-beats'] } }).sound_designer.toolIds, ['list_assets', 'web_search']);
  const access = capabilitiesFor('writer', { ...base, team: { roles: { writer: { skillIds: [] } } } }, ready);
  assert.equal(access.names.has('read_skill'), false);
});
