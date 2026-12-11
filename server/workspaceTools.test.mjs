import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capabilitiesFor } from '../src/director/agentPrompts.ts';
import { parseWorkspaceCommand } from '../src/director/workspaceTools.ts';
import { workspaceRequests } from './workspaceRequests.ts';

test('workspace tools require browser support and director permissions', () => {
  const input = { messages: [{ role: 'user', text: '请更新项目简介' }] };
  assert.equal(capabilitiesFor('director', input).names.has('update_workspace_info'), false);
  const supported = { ...input, workspaceTools: true, team: { roles: {
    art_director: { toolIds: ['inspect_workspace', 'configure_member', 'delete_workspace_item'] },
  } } };
  const director = capabilitiesFor('director', supported, { disabled: ['delete_workspace_item'] });
  assert.equal(director.names.has('update_workspace_info'), true);
  assert.equal(director.names.has('delete_workspace_item'), false);
  assert.equal(director.names.has('set_publication_artwork'), true);
  assert.deepEqual([...capabilitiesFor('art_director', supported).names].filter(name => name !== 'read_skill'), []);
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
