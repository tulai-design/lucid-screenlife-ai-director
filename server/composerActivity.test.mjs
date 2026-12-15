import assert from 'node:assert/strict';
import test from 'node:test';
import { composerActivity } from '../src/studio/components/composer/composerActivity.ts';

const message = (member, startedAt, extra = {}) => ({ id: member, member, role: 'assistant', replyStatus: 'streaming', startedAt, text: '', ...extra });
const running = (name, startedAt) => ({ name, startedAt, state: 'running' });
const progress = (...rows) => ({ liveMessages: new Map(rows.map(row => [row.id, row])) });

test('composer follows the current task across delegation, parallel tools and handback', () => {
  const director = message('director', 1, { tools: [running('delegate_to_member', 2)] });
  const writer = message('writer', 3, { assignedBy: 'director', text: '内部草稿' });
  const run = progress(writer, director);
  assert.equal(composerActivity(run, [], false).role, 'writer');
  assert.equal(composerActivity(run, [], false).phase, 'waiting');
  director.tools.push(running('read_script', 5), running('list_assets', 4));
  assert.deepEqual(composerActivity(run, [], false), { phase: 'tool', role: 'director', tool: 'read_script' });
  director.tools = [];
  writer.replyStatus = 'stopped';
  director.text = '原稿已经写好。';
  assert.deepEqual(composerActivity(run, [], false), { phase: 'replying', role: 'director', label: '正在回复' });
});

test('composer distinguishes pending approval, visible replies and quiet terminal states', () => {
  const artist = message('art_director', 10, { assignedBy: 'owner', tools: [running('generate_image', 11)] });
  const run = progress(artist);
  assert.equal(composerActivity({}, [], false).phase, 'waiting');
  assert.equal(composerActivity(run, ['another-task'], false).phase, 'tool');
  assert.equal(composerActivity(run, ['art_director'], false).phase, 'approval');
  assert.equal(composerActivity(run, [], true).phase, 'approval');
  artist.tools[0].state = 'done';
  artist.text = '配图完成';
  assert.equal(composerActivity(run, [], false).phase, 'replying');
  artist.replyStatus = undefined;
  assert.equal(composerActivity(run, [], false).phase, 'idle');
  assert.equal(composerActivity({ error: 'failed' }, [], false).phase, 'idle');
  assert.equal(composerActivity(undefined, [], false).phase, 'idle');
});
