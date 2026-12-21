import type { QQFriend, QQGroup, QQGroupMember, QQUserProfile } from '../types/qq.ts';

function member(person: QQUserProfile | QQFriend, friendId?: string): QQGroupMember {
  const { nickname, qqNumber, avatarId, avatarUrl, status } = person;
  return { nickname, qqNumber, avatarId, avatarUrl, friendId, role: 'member',
    online: status !== 'offline' && status !== 'invisible' };
}

function roster(members: QQGroupMember[]) {
  return { scriptedRoster: true, members, totalCount: members.length, onlineCount: members.filter(row => row.online).length };
}

export function groupRoster(ids: string[], profile: QQUserProfile, friends: QQFriend[]) {
  const known = new Map(friends.map(friend => [friend.id, friend]));
  return roster([member(profile), ...ids.map(id => {
    const friend = known.get(id);
    if (!friend) throw new Error(`群成员 ${id} 不在好友列表中，请先用 qq.friends 配置。`);
    return member(friend, id);
  })]);
}

// The address book and the group have independent membership. Removing a
// friend leaves their last known name in a group until its roster changes.
export function groupPresence(groups: QQGroup[], profile: QQUserProfile, friends: QQFriend[]): QQGroup[] {
  const known = new Map(friends.map(friend => [friend.id, friend]));
  return groups.map(group => {
    if (!group.scriptedRoster) return group;
    const members = group.members.map(row => {
      if (!row.friendId) return member(profile);
      const friend = known.get(row.friendId);
      return friend ? member(friend, row.friendId) : { ...row, online: false };
    });
    return { ...group, ...roster(members) };
  });
}
