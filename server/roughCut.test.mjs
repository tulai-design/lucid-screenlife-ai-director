import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { creativeMode, roughCutSource } from '../src/director/creationIntent.ts';
import { capabilitiesFor, directorMessages } from '../src/director/agentPrompts.ts';
import { measureContext, sumContext } from '../src/director/contextProtocol.ts';
import { selectedRoleTools } from '../src/director/capabilities.ts';

const user = text => ({ role: 'user', text });
const request = text => ({ stageBinding: stageBinding('win7'), title: '示例', script: '', messages: [user(text)], episode: { number: 1, title: '第 1 集', summary: '' },
  stageFraming: { preset: '16:9', stageScale: 'normal' }, artifacts: [], artifactScope: { projectId: 'demo', episodeId: 'episode:demo:1', runId: crypto.randomUUID() },
  assets: [], team: { members: [], mentions: [], roles: {} }, manuscriptCatalog: [], workspaceTools: true, stageCheck: true, manuscriptStorage: true, scriptCandidates: [], videoExport: { preset: '16:9', resolution: '1080p' } });

test('creative discussion has a small, read-only tool set and no JSONL manual', () => {
  const input = request('想三个开场，不要惊悚');
  const access = capabilitiesFor('director', input);
  assert.deepEqual([...access.names].sort(), ['read_artifact', 'read_episode', 'read_skill', 'search_project_resources']);
  const messages = directorMessages(input, access);
  assert.match(messages[0].content, /不同的人物行动.*明确推荐.*说明理由.*一屏/);
  assert.doesNotMatch(JSON.stringify(messages), /audio\.play/);
  assert.ok(sumContext(measureContext(messages, access.tools)) < 1800);
  input.messages.push({ role: 'assistant', member: 'director', text: '一、等车。二、修车。三、还车。' },
    user('保留第二个开场，但别变成惊悚片。请把它润色成一段能直接读的开头。'));
  assert.equal(creativeMode(input), 'explore');
  const followUp = directorMessages(input, capabilitiesFor('director', input));
  assert.match(followUp[0].content, /沿用该选项和禁区/);
  assert.match(JSON.stringify(followUp), /不要惊悚.*二、修车.*保留第二个开场/);
});

test('an explicit stop takes precedence, while a mixed discussion and shoot can start in one turn', () => {
  for (const text of ['先给我看方案，别开拍。', '先给我一份拍摄方案', '先讨论怎么拍']) {
    assert.equal(creativeMode(request(text)), 'plan', text);
    assert.equal(capabilitiesFor('director', request(text)).names.has('test_scene'), false);
  }
  for (const text of ['发布到服务器', '把正式剧本导出 MP4', '先确认原稿', '能不能拍成短片？', '帮我想两个结局并保存第二个']) assert.equal(creativeMode(request(text)), 'other', text);
  const input = request('先想两个结局，选第二个拍成短片。');
  assert.equal(creativeMode(input), 'cut');
  assert.equal(creativeMode(request('她终于上线了，屏幕上有一条游戏邀请。照这个拍。')), 'cut');
  assert.equal(creativeMode(request('不要生成新素材，帮我拍出来。')), 'cut');
  assert.equal(creativeMode(request('帮我拍出来，不要拍成惊悚片。')), 'cut');
  const crew = capabilitiesFor('director', input);
  assert.ok(crew.names.has('delegate_to_member') && !crew.names.has('test_scene'));
  input.team.roles.director = { toolIds: selectedRoleTools('director').filter(id => id !== 'delegate_to_member') };
  const solo = capabilitiesFor('director', input);
  assert.ok(!solo.names.has('delegate_to_member') && solo.names.has('test_scene'));
  for (const tool of ['generate_image', 'generate_media', 'save_manuscript', 'propose_manuscript']) assert.equal(solo.names.has(tool), false);
  assert.equal(creativeMode({ ...request('直接开拍'), manuscriptDecision: { action: 'plan' } }), 'plan');
  assert.equal(creativeMode({ ...request('只看方案'), visualDecision: { action: 'cut' } }), 'cut');
  assert.equal(creativeMode({ ...request('开拍'), visualDecision: { action: 'redo' } }), 'other');
  assert.equal(creativeMode({ ...request('继续。'), manuscriptDecision: { action: 'cut' } }), 'cut');
  assert.equal(creativeMode({ ...request('再慢半秒。'), scriptCandidates: [{}] }), 'cut');
});

test('a new short story supersedes old material, a timing edit stays on the previous cut', () => {
  const story = '她删掉一条消息，另一台电脑却响了。';
  const history = [user(story), { role: 'assistant', member: 'director', text: '收到，想怎么拍？' }];
  assert.equal(roughCutSource([...history, user('帮我拍出来。')], false).text, story);
  const fresh = '天台上又下雨了。照这个拍出来。';
  for (const known of [true, false]) assert.deepEqual(roughCutSource([...history, user(fresh)], known), { reuse: false, text: fresh });
  assert.equal(roughCutSource([...history, user('停顿再慢半秒。')], true).reuse, true);
  assert.equal(roughCutSource([...history, user('换个故事，重新开拍。')], true).reuse, false);
});
