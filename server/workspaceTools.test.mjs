import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capabilitiesFor } from '../src/director/agentPrompts.ts';
import { artifactIssues } from '../src/director/artifactValidation.ts';
import { parseWorkspaceCommand } from '../src/director/workspaceTools.ts';
import { workspaceRequests } from './workspaceRequests.ts';

test('workspace tools require browser support and director permissions', () => {
  const input = { stageBinding: stageBinding('win7'), messages: [{ role: 'user', text: '请更新项目简介' }] };
  assert.equal(capabilitiesFor('director', input).names.has('update_workspace_info'), false);
  const supported = { ...input, workspaceTools: true, team: { roles: {
    art_director: { toolIds: ['inspect_workspace', 'configure_member', 'delete_workspace_item'] },
  } } };
  const director = capabilitiesFor('director', supported, { disabled: ['delete_workspace_item'] });
  assert.equal(director.names.has('update_workspace_info'), true);
  assert.equal(director.names.has('delete_workspace_item'), false);
  assert.equal(director.names.has('set_publication_artwork'), true);
  assert.deepEqual([...capabilitiesFor('art_director', supported).names].filter(name => name !== 'read_skill').sort(),
    ['list_assets', 'read_artifact', 'read_episode', 'read_script', 'search_project_resources']);
});

test('workspace updates can clear a summary and reject ambiguous targets or model changes', () => {
  assert.deepEqual(parseWorkspaceCommand('update_workspace_info', { scope: 'episode', summary: '' }), {
    name: 'update_workspace_info', target: { scope: 'episode', episodeNumber: undefined }, title: undefined, summary: '',
  });
  assert.throws(() => parseWorkspaceCommand('update_workspace_info', { scope: 'project', title: '  ' }));
  assert.throws(() => parseWorkspaceCommand('delete_workspace_item', { scope: 'project', episodeNumber: 2 }));
  assert.throws(() => parseWorkspaceCommand('delete_workspace_item', { scope: 'episode', episodeNumber: 1.5 }));
  assert.throws(() => parseWorkspaceCommand('configure_member', { member: 'director', addTools: ['create_skill'] }));
  assert.throws(() => parseWorkspaceCommand('configure_member', { member: 'writer', addTools: ['delete_workspace_item'] }));
  assert.throws(() => parseWorkspaceCommand('configure_member', { member: 'writer', profileId: 'other' }));
});

test('member configuration distinguishes role restrictions, unknown IDs and global disables', () => {
  const request = { member: 'writer', addTools: ['propose_manuscript', 'web_search'],
    duties: '设计场次、人物、信息差和戏剧目标；交付双轨原稿（Scene/Beat），并在群主确认后提议定稿。' };
  assert.throws(() => parseWorkspaceCommand('configure_member', request), error => {
    const [issue] = artifactIssues(error);
    assert.equal(issue.code, 'PERMISSION_DENIED');
    assert.deepEqual(issue.path, ['addTools', 0]);
    assert.match(issue.message, /编剧无权使用 propose_manuscript.*导演提交定稿建议/);
    return true;
  });

  const allowed = { ...request, addTools: ['web_search'], duties: '交付双轨原稿并交给导演评估。' };
  assert.deepEqual(parseWorkspaceCommand('configure_member', allowed).addTools, ['web_search']);
  assert.equal(parseWorkspaceCommand('configure_member', allowed).duties, allowed.duties);
  assert.throws(() => parseWorkspaceCommand('configure_member', allowed, ['web_search']), error => {
    const [issue] = artifactIssues(error);
    assert.equal(issue.code, 'PERMISSION_DENIED');
    assert.deepEqual(issue.path, ['addTools', 0]);
    assert.match(issue.message, /web_search 已全局停用/);
    return true;
  });
  assert.throws(() => parseWorkspaceCommand('configure_member', { ...allowed, addTools: ['web_search', 'unknown_tool'] }), error => {
    assert.equal(artifactIssues(error)[0].code, 'INVALID_CONTRACT');
    assert.deepEqual(artifactIssues(error)[0].path, ['addTools', 1]);
    return true;
  });
});

test('the director receives role-specific tool guidance without director-only IDs in the member fields', () => {
  const { tools } = capabilitiesFor('director', { stageBinding: stageBinding('win7'), messages: [{ role: 'user', text: '给编剧加搜索工具' }], workspaceTools: true });
  const { addTools, removeTools } = tools.find(tool => tool.function.name === 'configure_member').function.parameters.properties;
  assert.match(addTools.description, /availableToolIds/);
  assert.match(addTools.description, /^writer: .*\bweb_search\b/m);
  for (const field of [addTools, removeTools]) {
    assert.ok(field.items.enum.includes('web_search'));
    assert.ok(!field.items.enum.includes('propose_manuscript'));
  }
});

test('the publication draft tool accepts project images and bounded cover crops', () => {
  const ref = 'asset:7ab3fad3-f39d-4246-881b-04f1cd257c2d';
  const crop = { x: 0.3, y: 0.8, zoom: 1.4 };
  assert.deepEqual(parseWorkspaceCommand('set_publication_artwork', { episodeNumber: 2, cover: ref, titleImage: null, crop }),
    { name: 'set_publication_artwork', target: { scope: 'episode', episodeNumber: 2 }, artwork: { cover: { ref, crop }, titleImage: null } });
  for (const args of [{}, { cover: 'https://example.com/img.jpg' }, { cover: '../assets/private.png' },
    { titleImage: './assets/audio.wav' }, { cover: ref, crop: { ...crop, zoom: 4 } }, { titleImage: ref, crop }, { episodeNumber: 0, cover: ref }]) {
    assert.throws(() => parseWorkspaceCommand('set_publication_artwork', args));
  }
});

test('a browser workspace receipt is validated, scoped to one request and released on cancellation', async () => {
  const bridge = workspaceRequests();
  let request;
  const run = bridge.runner(event => { request = event; });
  const controller = new AbortController();
  const waiting = run('director', { name: 'inspect_workspace' }, controller.signal);
  assert.equal(request.type, 'workspace-request');
  assert.equal(bridge.accept('other-request', { detail: '已读取', output: {} }), 'missing');
  assert.equal(bridge.accept(request.requestId, { detail: '已读取' }), 'invalid');
  const receipt = { detail: '已读取', output: {} };
  assert.equal(bridge.accept(request.requestId, receipt), 'ok');
  assert.deepEqual(await waiting, receipt);
  assert.equal(bridge.accept(request.requestId, receipt), 'missing');
  const cancelled = run('director', { name: 'inspect_workspace' }, controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(bridge.accept(request.requestId, receipt), 'missing');
});
