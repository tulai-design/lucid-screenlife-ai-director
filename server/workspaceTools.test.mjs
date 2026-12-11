import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capabilitiesFor } from '../src/director/agentPrompts.ts';
import { parseWorkspaceCommand } from '../src/director/workspaceTools.ts';
import { workspaceRequests } from './workspaceRequests.ts';

test('workspace tools require browser support and director permissions', () => {
  const input = { messages: [{ role: 'user', text: '请更新项目简介' }] };
  assert.equal(capabilitiesFor('director', input).names.has('update_workspace_info'), false);
  const supported = { ...input, workspaceTools: true, team: { roles: {
    visual: { toolIds: ['inspect_workspace', 'configure_member', 'delete_workspace_item'] },
  } } };
  const director = capabilitiesFor('director', supported, { disabled: ['delete_workspace_item'] });
  assert.equal(director.names.has('update_workspace_info'), true);
  assert.equal(director.names.has('delete_workspace_item'), false);
  assert.deepEqual([...capabilitiesFor('visual', supported).names], []);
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
