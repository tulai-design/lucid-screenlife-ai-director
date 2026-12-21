import assert from 'node:assert/strict';
import test from 'node:test';
import { groupPresence, groupRoster } from '../src/stages/win7/director/groupRoster.ts';
import { parseDirectorScript } from '../src/stages/win7/director/parser.ts';
import { win7Agent } from '../src/stages/win7/agent.ts';

const me = { nickname: '小孟', qqNumber: '19', avatarId: 1, status: 'online' };
const left = { ...me, nickname: '公路', id: 'left', qqNumber: '20', avatarId: 12 };
const right = { ...me, nickname: '桥', id: 'right', qqNumber: '21', avatarId: 21, avatarUrl: 'asset:bridge' };
const friends = [left, right];

test('scripted groups follow their own roster and live profiles, independently of contact order', () => {
  const roster = { id: 'band', ...groupRoster(['right', 'left'], me, friends) };
  assert.equal(roster.totalCount, 3);
  assert.equal(roster.onlineCount, 3);
  assert.deepEqual(roster.members.map(m => m.nickname), ['小孟', '桥', '公路']);
  const duo = { id: 'duo', ...groupRoster(['left'], me, friends) };
  const other = { id: 'public', members: [], totalCount: 81, onlineCount: 32 };
  for (const status of ['offline', 'invisible']) {
    const [first, second, third] = groupPresence([roster, duo, other], { ...me, nickname: '夏天' },
      [{ ...right, status }, { ...left, nickname: '花期', avatarId: 4, status: 'away' }]);
    assert.equal(first.onlineCount, 2);
    assert.equal(first.totalCount, 3);
    assert.equal(first.members[0].nickname, '夏天');
    assert.equal(first.members[1].avatarUrl, right.avatarUrl);
    assert.equal(first.members[1].online, false);
    assert.equal(first.members[2].avatarId, 4);
    assert.equal(second.onlineCount, 2);
    assert.equal(second.members[1].nickname, '花期');
    assert.strictEqual(third, other);
    assert.equal(groupPresence([first], me, friends)[0].onlineCount, 3);
  }
  assert.equal(roster.onlineCount, 3);
  const [missing] = groupPresence([roster], me, [left]);
  assert.equal(missing.members[1].nickname, '桥');
  assert.equal(missing.members[1].online, false);
  assert.throws(() => groupRoster(['gone'], me, friends), /gone.*qq.friends/);
});

test('invalid or repeated group references are rejected, and the stage lookup describes the supported anchors', () => {
  const parse = friendIds => parseDirectorScript(JSON.stringify({ op: 'qq.groups', groups: [{ id: 'band', name: '练团', friendIds }] }));
  for (const ids of [undefined, [], ['left', 'right']]) assert.equal(parse(ids).errors.length, 0);
  for (const ids of ['left', ['left', 'left'], [''], [false], [2]]) assert.match(parse(ids).errors[0].message, /friendIds/);
  assert.match(win7Agent.describeOperation('qq.groups').nestedParameters['groups[]'].friendIds, /好友 ID/);
  assert.ok(win7Agent.groups.qq.detail.anchors.includes('qq.group.member:<群ID>:<好友ID>'));
});
