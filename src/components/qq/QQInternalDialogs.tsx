import React, { useMemo, useState } from 'react';
import { QQ2010SkinId, QQFriend, QQGroup, QQMessage, QQStatus, QQUserProfile } from '../../types/qq';
import { EMOTICON_BY_CODE, QQ2010_SKINS } from '../../data/qqData';
import {
  QQ_SHOW_PRESETS,
  QQAvatar,
  QQEmoticonGif,
  QQLevelIcons,
  QQShowCharacter,
  QQStatusBadge,
  QQVipIcon,
} from '../icons/QQIcons';
import { soundEngine } from '../../utils/sound';

const AVAILABLE_AVATAR_IDS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
  35, 40, 50, 60, 70, 80, 90, 100,
];

const renderMsgRichText = (text: string) => {
  const parts = text.split(/(\[[^\]]+\])/g);
  return parts.map((part, idx) => {
    const emo = EMOTICON_BY_CODE.get(part);
    if (emo) return <QQEmoticonGif key={idx} faceId={emo.id} label={emo.label} size={22} />;
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

// ==================== 1. QQ 2010 消息盒子 (layout/Misc/MsgBox.json: MsgBoxWnd) ====================
interface QQMsgBoxDialogProps {
  friends: QQFriend[];
  groups: QQGroup[];
  messagesMap: Record<string, QQMessage[]>;
  onOpenFriendChat: (friendId: string) => void;
  onOpenGroupChat: (groupId: string) => void;
  onIgnoreItem: (type: 'friend' | 'group', id: string) => void;
  onIgnoreAll: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export const QQMsgBoxDialog: React.FC<QQMsgBoxDialogProps> = ({
  friends,
  groups,
  messagesMap,
  onOpenFriendChat,
  onOpenGroupChat,
  onIgnoreItem,
  onIgnoreAll,
  onOpenSettings,
  onClose,
}) => {
  const [tab, setTab] = useState<'session' | 'verify' | 'system'>('session');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [intellisenseFetch, setIntellisenseFetch] = useState(true);

  const items = useMemo(() => {
    const list: Array<{
      key: string;
      type: 'friend' | 'group';
      id: string;
      name: string;
      avatarId?: number;
      avatarUrl?: string;
      groupIcon?: string;
      unread: number;
      lastMsg: string;
      lastTime: string;
    }> = [];

    for (const f of friends) {
      const msgs = messagesMap[f.id] || [];
      if (f.unreadCount <= 0 && msgs.length === 0) continue;
      const last = msgs[msgs.length - 1];
      list.push({
        key: `friend-${f.id}`,
        type: 'friend',
        id: f.id,
        name: f.nickname,
        avatarId: f.avatarId,
        avatarUrl: f.avatarUrl,
        unread: f.unreadCount,
        lastMsg: last ? last.content : '',
        lastTime: last ? last.timestamp : '',
      });
    }
    for (const g of groups) {
      const msgs = messagesMap[g.id] || [];
      if (g.unreadCount <= 0 && msgs.length === 0) continue;
      const last = msgs[msgs.length - 1];
      list.push({
        key: `group-${g.id}`,
        type: 'group',
        id: g.id,
        name: g.name,
        groupIcon: g.groupIcon,
        unread: g.unreadCount,
        lastMsg: last ? `${last.senderName}: ${last.content}` : '',
        lastTime: last ? last.timestamp : '',
      });
    }
    return list.sort((a, b) => b.unread - a.unread);
  }, [friends, groups, messagesMap]);

  const selected = items.find((i) => i.key === selectedKey) || items[0] || null;

  const openItem = (item: (typeof items)[number]) => {
    if (item.type === 'friend') onOpenFriendChat(item.id);
    else onOpenGroupChat(item.id);
  };

  const openAllUnread = () => {
    const unreads = items.filter((i) => i.unread > 0);
    if (unreads.length === 0 && selected) {
      openItem(selected);
      return;
    }
    unreads.slice(0, 4).forEach(openItem);
  };

  return (
    <div className="qq-dialog-shell">
      {/* PageTabCtrl (layout/Misc/MsgBox.json: MsgBoxWnd top tabs) */}
      <div className="qq-subtabs" style={{ paddingTop: 4 }}>
        <button className={`qq-subtab ${tab === 'session' ? 'active' : ''}`} onClick={() => setTab('session')}>
          会话消息
        </button>
        <button className={`qq-subtab ${tab === 'verify' ? 'active' : ''}`} onClick={() => setTab('verify')}>
          验证消息
        </button>
        <button className={`qq-subtab ${tab === 'system' ? 'active' : ''}`} onClick={() => setTab('system')}>
          系统消息
        </button>
      </div>

      {/* RecentMsgQuickBar */}
      <div className="qq-msgbox-topbar">
        <button
          type="button"
          className="qq-tool-icon-btn"
          disabled={!selected || tab !== 'session'}
          onClick={() => selected && openItem(selected)}
        >
          <img src="/qq2010/ui/msgbox/msgbox_open.png" alt="" style={{ width: 16, height: 16 }} />
          <span>查看</span>
        </button>
        <button type="button" className="qq-tool-icon-btn" disabled={tab !== 'session'} onClick={openAllUnread}>
          <img src="/qq2010/ui/msgbox/msgbox_openall.png" alt="" style={{ width: 16, height: 16 }} />
          <span>全部查看</span>
        </button>
        <div className="qq-vsep" />
        <button
          type="button"
          className="qq-tool-icon-btn"
          disabled={!selected || selected.unread === 0 || tab !== 'session'}
          onClick={() => selected && onIgnoreItem(selected.type, selected.id)}
        >
          <img src="/qq2010/ui/msgbox/msgbox_ignor.png" alt="" style={{ width: 16, height: 16 }} />
          <span>忽略</span>
        </button>
        <button type="button" className="qq-tool-icon-btn" onClick={onIgnoreAll}>
          <img src="/qq2010/ui/msgbox/msgbox_ignorall.png" alt="" style={{ width: 16, height: 16 }} />
          <span>全部忽略</span>
        </button>
      </div>

      {/* TabPageContainer */}
      <div className="qq-dialog-body" style={{ padding: 0, background: '#FFFFFF' }}>
        {tab === 'verify' ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7A8E9E', fontSize: 12 }}>
            暂无好友验证消息
          </div>
        ) : tab === 'system' ? (
          <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="qq-sysnotice-row">
              <img src="/qq2010/ui/main/QQBtn.png" alt="" style={{ width: 20, height: 20 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, color: '#0B3E75' }}>腾讯系统消息</div>
                <div style={{ fontSize: 11, color: '#556B82', marginTop: 2 }}>
                  欢迎使用腾讯 QQ2010 正式版！祝您聊天愉快。
                </div>
              </div>
              <span style={{ fontSize: 11, color: '#8899AA' }}>今天</span>
            </div>
            <div className="qq-sysnotice-row">
              <img src="/qq2010/ui/plugins/qzone.png" alt="" style={{ width: 20, height: 20 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, color: '#0B3E75' }}>QQ空间动态提醒</div>
                <div style={{ fontSize: 11, color: '#556B82', marginTop: 2 }}>
                  ︶ㄣ柠檬草的味道 留言了您的QQ空间并给您的QQ农场浇了水。
                </div>
              </div>
              <span style={{ fontSize: 11, color: '#8899AA' }}>19:42</span>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7A8E9E', fontSize: 12 }}>
            暂无会话消息
          </div>
        ) : (
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {items.map((item) => {
              const isSel = selected?.key === item.key;
              return (
                <div
                  key={item.key}
                  className={`qq-msgbox-row ${isSel ? 'selected' : ''}`}
                  onClick={() => setSelectedKey(item.key)}
                  onDoubleClick={() => openItem(item)}
                >
                  <div className="qq-msgbox-avatar">
                    {item.type === 'friend' ? (
                      <QQAvatar avatarId={item.avatarId || 1} avatarUrl={item.avatarUrl} size={30} />
                    ) : (
                      <img src={item.groupIcon || '/qq2010/group/normal_group_40.png'} alt="" style={{ width: 30, height: 30 }} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 700, color: '#111' }}>{item.name}</span>
                      {item.unread > 0 && <span className="qq-unread-badge">{item.unread}</span>}
                      <span style={{ marginLeft: 'auto', fontSize: 11, color: '#8899AA' }}>{item.lastTime}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#66788A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                      {item.lastMsg}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom strip from MsgBoxWnd: CheckBtnIntellisenseFetch + BtnSetInfo */}
      <div className="qq-dialog-footer" style={{ height: 30, justifyContent: 'space-between' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#1B3E64', cursor: 'var(--w7-cur-pointer)' }}>
          <input
            type="checkbox"
            checked={intellisenseFetch}
            onChange={(e) => setIntellisenseFetch(e.target.checked)}
          />
          <span>智能提取消息</span>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="qq-tool-icon-btn" title="消息盒子设置" onClick={onOpenSettings}>
            <img src="/qq2010/ui/msgbox/msgboxsetinfo.png" alt="" style={{ width: 15, height: 15 }} />
            <span>设置</span>
          </button>
          <button type="button" className="qq2010-aio-btn" onClick={onClose}>
            关 闭
          </button>
        </div>
      </div>
    </div>
  );
};

// ==================== 2. QQ 2010 消息管理器 (layout/MsgMgr/MsgMgr.json: MsgMgrFrame) ====================
interface QQMsgMgrDialogProps {
  friends: QQFriend[];
  groups: QQGroup[];
  messagesMap: Record<string, QQMessage[]>;
  initialTargetId?: string;
  onClearHistory: (targetId: string) => void;
  onOpenFriendChat: (friendId: string) => void;
  onOpenGroupChat: (groupId: string) => void;
  onClose: () => void;
}

export const QQMsgMgrDialog: React.FC<QQMsgMgrDialogProps> = ({
  friends,
  groups,
  messagesMap,
  initialTargetId,
  onClearHistory,
  onOpenFriendChat,
  onOpenGroupChat,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(initialTargetId || friends[0]?.id || 'f-1');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const PAGE_SIZE = 12;

  const isGroup = groups.some((g) => g.id === selectedId);
  const activeFriend = friends.find((f) => f.id === selectedId);
  const activeGroup = groups.find((g) => g.id === selectedId);
  const allMsgs = messagesMap[selectedId] || [];

  const filteredMsgs = useMemo(() => {
    if (!keyword.trim()) return allMsgs;
    const q = keyword.trim().toLowerCase();
    return allMsgs.filter(
      (m) => m.content.toLowerCase().includes(q) || m.senderName.toLowerCase().includes(q)
    );
  }, [allMsgs, keyword]);

  const totalPages = Math.max(1, Math.ceil(filteredMsgs.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const pageMsgs = filteredMsgs.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  const handleExport = () => {
    const title = activeFriend ? `${activeFriend.nickname}(${activeFriend.qqNumber})` : activeGroup?.name || '消息记录';
    const lines = allMsgs.map((m) => `${m.senderName} ${m.timestamp}\n  ${m.content}`);
    const blob = new Blob([`消息对象: ${title}\n\n` + lines.join('\n\n')], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`已导出 ${allMsgs.length} 条消息记录`);
    soundEngine.playXpDing();
  };

  return (
    <div className="qq-dialog-shell">
      {/* ToolbarH (layout/MsgMgr/MsgMgr.json: expimp, delete, msgRom, FindText) */}
      <div className="qq-msgbox-topbar" style={{ height: 35, gap: 4 }}>
        <button type="button" className="qq-tool-icon-btn" onClick={handleExport}>
          <img src="/qq2010/ui/msgmgr/message_impexp.png" alt="" style={{ width: 16, height: 16 }} />
          <span>导入/导出</span>
        </button>
        <button
          type="button"
          className="qq-tool-icon-btn"
          onClick={() => {
            onClearHistory(selectedId);
            setNotice('已删除当前消息记录');
          }}
        >
          <img src="/qq2010/ui/msgmgr/delete.png" alt="" style={{ width: 16, height: 16 }} />
          <span>删除</span>
        </button>
        <button
          type="button"
          className="qq-tool-icon-btn"
          onClick={() => {
            setNotice('漫游消息已是最新');
            soundEngine.playXpDing();
          }}
        >
          <img src="/qq2010/ui/msgmgr/msg_upload.png" alt="" style={{ width: 16, height: 16 }} />
          <span>漫游消息</span>
        </button>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 11, color: '#244A72' }}>查找内容:</span>
          <input
            className="qq-input"
            style={{ width: 136, height: 21, fontSize: 11 }}
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Split Pane */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, background: '#FFFFFF' }}>
        <div
          style={{
            width: 185,
            borderRight: '1px solid #B5D2EA',
            overflowY: 'auto',
            background: '#F8FBFF',
            padding: '4px 0',
          }}
        >
          <div style={{ padding: '4px 8px', fontWeight: 700, fontSize: 11, color: '#145291', display: 'flex', alignItems: 'center', gap: 4 }}>
            <img src="/qq2010/ui/msgmgr/message_localmes.png" alt="" style={{ width: 14, height: 14 }} />
            <span>我的好友 ({friends.length})</span>
          </div>
          {friends.map((f) => {
            const cnt = (messagesMap[f.id] || []).length;
            return (
              <div
                key={f.id}
                className={`qq-msgmgr-node ${selectedId === f.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedId(f.id);
                  setPage(1);
                  setNotice('');
                }}
              >
                <QQAvatar avatarId={f.avatarId} avatarUrl={f.avatarUrl} size={18} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.nickname}
                </span>
                <span style={{ fontSize: 10, color: '#7A8E9E' }}>({cnt})</span>
              </div>
            );
          })}

          <div style={{ padding: '8px 8px 4px', fontWeight: 700, fontSize: 11, color: '#145291', display: 'flex', alignItems: 'center', gap: 4 }}>
            <img src="/qq2010/ui/msgmgr/G40.png" alt="" style={{ width: 14, height: 14 }} />
            <span>我的QQ群 ({groups.length})</span>
          </div>
          {groups.map((g) => {
            const cnt = (messagesMap[g.id] || []).length;
            return (
              <div
                key={g.id}
                className={`qq-msgmgr-node ${selectedId === g.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedId(g.id);
                  setPage(1);
                  setNotice('');
                }}
              >
                <img src={g.groupIcon} alt="" style={{ width: 18, height: 18 }} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {g.name}
                </span>
                <span style={{ fontSize: 10, color: '#7A8E9E' }}>({cnt})</span>
              </div>
            );
          })}
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div
            style={{
              height: 28,
              padding: '0 10px',
              background: '#EDF6FE',
              borderBottom: '1px solid #C6DEF2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
            }}
          >
            <span style={{ fontWeight: 700, color: '#0B3E75' }}>
              消息对象: {activeFriend ? `${activeFriend.nickname} (${activeFriend.qqNumber})` : activeGroup?.name}
            </span>
            <span
              className="qq-link"
              style={{ fontSize: 11 }}
              onClick={() => (isGroup ? onOpenGroupChat(selectedId) : onOpenFriendChat(selectedId))}
            >
              发送即时消息
            </span>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px' }}>
            {pageMsgs.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#7A8E9E', marginTop: 40 }}>
                {keyword ? '未找到匹配的消息记录' : '暂无消息记录'}
              </div>
            ) : (
              pageMsgs.map((m) => (
                <div key={m.id} className="qq-msg-block">
                  <div className={`qq-msg-header ${m.senderId === 'me' ? 'me' : 'friend'}`}>
                    {m.senderName} &nbsp;{m.timestamp}
                  </div>
                  <div className="qq-msg-content">{renderMsgRichText(m.content)}</div>
                </div>
              ))
            )}
          </div>

          <div
            style={{
              height: 28,
              padding: '0 10px',
              background: '#F1F8FE',
              borderTop: '1px solid #C6DEF2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11,
              color: '#345B82',
            }}
          >
            <span>{notice || `共 ${filteredMsgs.length} 条记录`}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button type="button" className="qq-page-btn" disabled={curPage <= 1} onClick={() => setPage(1)}>
                <img src="/qq2010/ui/msgmgr/MsgMgrFrame_FirstPage_texture.png" alt="首页" />
              </button>
              <button type="button" className="qq-page-btn" disabled={curPage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <img src="/qq2010/ui/msgmgr/MsgMgrFrame_PrevPage_texture.png" alt="上一页" />
              </button>
              <span>
                {curPage}/{totalPages}
              </span>
              <button type="button" className="qq-page-btn" disabled={curPage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                <img src="/qq2010/ui/msgmgr/MsgMgrFrame_NextPage_texture.png" alt="下一页" />
              </button>
              <button type="button" className="qq-page-btn" disabled={curPage >= totalPages} onClick={() => setPage(totalPages)}>
                <img src="/qq2010/ui/msgmgr/MsgMgrFrame_LastPage_texture.png" alt="末页" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="qq-dialog-footer">
        <button type="button" className="qq2010-aio-btn" onClick={onClose}>
          关 闭
        </button>
      </div>
    </div>
  );
};

// ==================== 3. QQ 2010 个人资料 / 好友资料 (1:1 layout/ContactInfoFrame/ContactInfoFrame.json) ====================
interface QQProfileDialogProps {
  mode: 'self' | 'friend';
  profile: QQUserProfile;
  friend?: QQFriend;
  onUpdateProfile: (patch: Partial<QQUserProfile>) => void;
  onOpenSettings: () => void;
  onStartChat?: (friendId: string) => void;
  onClose: () => void;
}

export const QQProfileDialog: React.FC<QQProfileDialogProps> = ({
  mode,
  profile,
  friend,
  onUpdateProfile,
  onOpenSettings,
  onStartChat,
  onClose,
}) => {
  const [tab, setTab] = useState<'basic' | 'more' | 'avatar'>('basic');
  const [showRightShow, setShowRightShow] = useState(true);

  const [nickname, setNickname] = useState(profile.nickname);
  const [signature, setSignature] = useState(profile.signature);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [outfit, setOutfit] = useState(profile.qqShowOutfit);
  const [gender, setGender] = useState('男');
  const [age, setAge] = useState('19');
  const [birthMonth, setBirthMonth] = useState('8月');
  const [birthDay, setBirthDay] = useState('8日');
  const [animal, setAnimal] = useState('羊');
  const [blood, setBlood] = useState('O型');
  const [constellation, setConstellation] = useState('狮子座');
  const [country, setCountry] = useState('中国');
  const [province, setProvince] = useState('北京');
  const [city, setCity] = useState('海淀');
  const [occupation, setOccupation] = useState('学生');
  const [college, setCollege] = useState('');
  const [email, setEmail] = useState(`${profile.qqNumber}@qq.com`);
  const [homepage, setHomepage] = useState(`http://${profile.qqNumber}.qzone.qq.com`);
  const [bio, setBio] = useState('在线精彩，生活更精彩。');

  const isSelf = mode === 'self' || !friend;
  const displayAvatar = isSelf ? avatarId : friend.avatarId;
  const displayNick = isSelf ? nickname : friend.nickname;
  const displayQQ = isSelf ? profile.qqNumber : friend.qqNumber;
  const displayLevel = isSelf ? profile.level : friend.level;
  const displayVip = isSelf ? profile.isVip : Boolean(friend.isVip);
  const displayVipLv = isSelf ? profile.vipLevel : friend.vipLevel || 3;
  const displayOutfit = isSelf ? outfit : friend.qqShowOutfit;

  const commitSelf = () => {
    if (!isSelf) return;
    onUpdateProfile({
      nickname: nickname.trim() || profile.nickname,
      signature: signature.trim() || profile.signature,
      avatarId,
      qqShowOutfit: outfit,
    });
    soundEngine.playXpDing();
  };

  return (
    <div className="qq-dialog-shell">
      {/* 3-Column ContactInfo_OutFrame from ContactInfoFrame.json */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, background: '#FFFFFF' }}>
        {/* Left Column (124px): HeadImage [41,44] + Btn_ChangeHeadImage + TabCtrl_BasicInfo */}
        <div className="qq-settings-nav" style={{ width: 124, alignItems: 'center', padding: '12px 6px' }}>
          <div
            style={{
              width: 54,
              height: 54,
              padding: 3,
              backgroundImage: 'url(/qq2010/ui/chat/aio_head_normal.png)',
              backgroundSize: '100% 100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <QQAvatar avatarId={displayAvatar} avatarUrl={isSelf ? profile.avatarUrl : friend?.avatarUrl} size={46} />
          </div>
          {isSelf ? (
            <span
              className="qq-link"
              style={{ fontSize: 11, marginTop: 4, marginBottom: 10 }}
              onClick={() => setTab('avatar')}
            >
              更换头像
            </span>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#4A6885', marginTop: 4, marginBottom: 10 }}>
              <QQStatusBadge status={friend.status} size={11} />
              <span>{friend.status === 'offline' ? '离线' : '在线'}</span>
            </div>
          )}

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div className="qq-settings-group-title">{isSelf ? '个人资料' : '好友资料'}</div>
            <button className={`qq-settings-nav-item ${tab === 'basic' ? 'active' : ''}`} onClick={() => setTab('basic')}>
              基本资料
            </button>
            <button className={`qq-settings-nav-item ${tab === 'more' ? 'active' : ''}`} onClick={() => setTab('more')}>
              更多资料
            </button>
            {isSelf && (
              <button className={`qq-settings-nav-item ${tab === 'avatar' ? 'active' : ''}`} onClick={() => setTab('avatar')}>
                系统头像
              </button>
            )}
          </div>
        </div>

        {/* Middle PageContainer (361px): Exact 2-column grid from ContactBasicInfo / ContactMoreInfo */}
        <div style={{ flex: 1, minWidth: 0, padding: '10px 14px', overflowY: 'auto', fontSize: 12, color: '#1F3A56' }}>
          {tab === 'basic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {/* Row 1: 昵称 + 帐号 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="qq-ci-field">
                  <label>昵称</label>
                  <input
                    className="qq-input"
                    readOnly={!isSelf}
                    value={isSelf ? nickname : friend.nickname}
                    onChange={(e) => setNickname(e.target.value)}
                  />
                </div>
                <div className="qq-ci-field">
                  <label>帐号</label>
                  <input className="qq-input" readOnly value={displayQQ} style={{ background: '#F6FAFD' }} />
                </div>
              </div>

              {/* Row 2: 等级 + VIP */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: '#456585' }}>等级:</span>
                  <QQLevelIcons level={displayLevel} />
                  <span style={{ fontSize: 11, color: '#6E859B' }}>{displayLevel}级</span>
                </div>
                {displayVip && <QQVipIcon active level={displayVipLv} size={13} />}
              </div>

              {/* Row 3: 个性签名 (328x48) */}
              <div className="qq-ci-field">
                <label>个性签名</label>
                <textarea
                  className="qq-input"
                  readOnly={!isSelf}
                  style={{ height: 46, padding: '4px 6px', resize: 'none' }}
                  value={isSelf ? signature : friend.signature}
                  onChange={(e) => setSignature(e.target.value)}
                />
              </div>

              <div className="qq-ci-sepline" />

              {/* Row 4: 性别 | 年龄 | 生日(月/日) */}
              <div style={{ display: 'grid', gridTemplateColumns: '70px 70px 1fr', gap: 8 }}>
                <div className="qq-ci-field">
                  <label>性别</label>
                  {isSelf ? (
                    <select className="qq-input" value={gender} onChange={(e) => setGender(e.target.value)}>
                      <option value="男">男</option>
                      <option value="女">女</option>
                    </select>
                  ) : (
                    <input className="qq-input" readOnly value={friend.qqShowOutfit.includes('pink') || friend.qqShowOutfit.includes('rose') || friend.qqShowOutfit.includes('crown') || friend.qqShowOutfit.includes('olympic') ? '女' : '男'} />
                  )}
                </div>
                <div className="qq-ci-field">
                  <label>年龄</label>
                  <input className="qq-input" readOnly={!isSelf} value={isSelf ? age : '19'} onChange={(e) => setAge(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>生日</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <input className="qq-input" readOnly={!isSelf} value={birthMonth} onChange={(e) => setBirthMonth(e.target.value)} />
                    <input className="qq-input" readOnly={!isSelf} value={birthDay} onChange={(e) => setBirthDay(e.target.value)} />
                  </div>
                </div>
              </div>

              {/* Row 5: 生肖 | 血型 | 星座 */}
              <div style={{ display: 'grid', gridTemplateColumns: '70px 70px 1fr', gap: 8 }}>
                <div className="qq-ci-field">
                  <label>生肖</label>
                  <input className="qq-input" readOnly={!isSelf} value={animal} onChange={(e) => setAnimal(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>血型</label>
                  <input className="qq-input" readOnly={!isSelf} value={blood} onChange={(e) => setBlood(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>星座</label>
                  <input className="qq-input" readOnly={!isSelf} value={constellation} onChange={(e) => setConstellation(e.target.value)} />
                </div>
              </div>

              <div className="qq-ci-sepline" />

              {/* Row 6: 国家/地区 | 省份 | 城市 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div className="qq-ci-field">
                  <label>国家/地区</label>
                  <input className="qq-input" readOnly={!isSelf} value={country} onChange={(e) => setCountry(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>省份</label>
                  <input className="qq-input" readOnly={!isSelf} value={province} onChange={(e) => setProvince(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>城市</label>
                  <input className="qq-input" readOnly={!isSelf} value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
              </div>
            </div>
          )}

          {tab === 'more' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="qq-ci-field">
                  <label>电子邮箱</label>
                  <input className="qq-input" readOnly={!isSelf} value={isSelf ? email : `${displayQQ}@qq.com`} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="qq-ci-field">
                  <label>职业</label>
                  <input className="qq-input" readOnly={!isSelf} value={occupation} onChange={(e) => setOccupation(e.target.value)} />
                </div>
              </div>
              <div className="qq-ci-field">
                <label>毕业院校</label>
                <input className="qq-input" readOnly={!isSelf} value={college} onChange={(e) => setCollege(e.target.value)} />
              </div>
              <div className="qq-ci-sepline" />
              <div className="qq-ci-field">
                <label>个人主页</label>
                <input className="qq-input" readOnly={!isSelf} value={isSelf ? homepage : `http://${displayQQ}.qzone.qq.com`} onChange={(e) => setHomepage(e.target.value)} />
              </div>
              <div className="qq-ci-field">
                <label>个人说明</label>
                <textarea
                  className="qq-input"
                  readOnly={!isSelf}
                  style={{ height: 64, padding: '4px 6px', resize: 'none' }}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>
            </div>
          )}

          {tab === 'avatar' && isSelf && (
            <div>
              <div style={{ fontSize: 11, color: '#456585', marginBottom: 8 }}>系统头像</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                {AVAILABLE_AVATAR_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setAvatarId(id);
                      onUpdateProfile({ avatarId: id });
                      soundEngine.playXpDing();
                    }}
                    style={{
                      padding: 2,
                      border: avatarId === id ? '2px solid #0099EE' : '1px solid #C6DEF2',
                      borderRadius: 2,
                      background: avatarId === id ? '#E1F3FF' : '#FFF',
                      cursor: 'var(--w7-cur-pointer)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <QQAvatar avatarId={id} size={36} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Btn_Shrink (7px) */}
        <div
          className="qq-chat-splitter"
          title={showRightShow ? '隐藏QQ秀' : '显示QQ秀'}
          onClick={() => setShowRightShow((v) => !v)}
        >
          <img
            src={showRightShow ? '/qq2010/ui/chat/aio_flexright_normal.png' : '/qq2010/ui/chat/aio_flexleft_normal.png'}
            alt=""
            style={{ width: 6, height: 40, objectFit: 'contain' }}
          />
        </div>

        {/* Right ContainerFrame (148px): Live QQ Show + VAS icons */}
        {showRightShow && (
          <div style={{ width: 148, padding: '8px 4px', background: '#F4FAFF', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <div style={{ border: '1px solid #A4C6E0', background: '#FFF', overflow: 'hidden', width: 142 }}>
              <QQShowCharacter outfit={displayOutfit} name={displayNick} />
            </div>
            {isSelf && (
              <button
                type="button"
                className="qq2010-aio-btn"
                style={{ width: 112 }}
                onClick={() => {
                  const keys = Object.keys(QQ_SHOW_PRESETS);
                  const next = keys[(keys.indexOf(outfit) + 1) % keys.length];
                  setOutfit(next);
                  onUpdateProfile({ qqShowOutfit: next });
                }}
              >
                换装
              </button>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 'auto', paddingBottom: 4 }}>
              <img src="/qq2010/ui/plugins/qzone.png" alt="空间" style={{ width: 15, height: 15 }} />
              <img src="/qq2010/ui/plugins/mail.png" alt="邮箱" style={{ width: 15, height: 15 }} />
              <img src="/qq2010/ui/plugins/music.png" alt="音乐" style={{ width: 15, height: 15 }} />
              <img src="/qq2010/ui/plugins/pet.png" alt="宠物" style={{ width: 15, height: 15 }} />
            </div>
          </div>
        )}
      </div>

      {/* Footer: left ConfigCenterBtn ("系统设置"), right Btn_OK / Btn_Cancel / Btn_Apply */}
      <div className="qq-dialog-footer" style={{ justifyContent: 'space-between' }}>
        <span className="qq-link" style={{ fontSize: 11 }} onClick={onOpenSettings}>
          系统设置
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {!isSelf && onStartChat && (
            <button
              type="button"
              className="qq2010-aio-btn is-default-focus"
              onClick={() => {
                onStartChat(friend.id);
                onClose();
              }}
            >
              发送消息
            </button>
          )}
          {isSelf && (
            <>
              <button
                type="button"
                className="qq2010-aio-btn is-default-focus"
                onClick={() => {
                  commitSelf();
                  onClose();
                }}
              >
                确 定
              </button>
              <button type="button" className="qq2010-aio-btn" onClick={onClose}>
                取 消
              </button>
              <button type="button" className="qq2010-aio-btn" onClick={commitSelf}>
                应 用
              </button>
            </>
          )}
          {!isSelf && (
            <button type="button" className="qq2010-aio-btn" onClick={onClose}>
              关 闭
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== 4. QQ 2010 系统设置 (1:1 ConfigCenterFrame.json + PageBasicGeneral + PageBasicPrompt) ====================
interface QQSettingsDialogProps {
  skinId: QQ2010SkinId;
  status: QQStatus;
  autoStart: boolean;
  autoLogin: boolean;
  onChangeSkin: (skinId: QQ2010SkinId) => void;
  onChangeStatus: (status: QQStatus) => void;
  onChangeAutoStart: (val: boolean) => void;
  onChangeAutoLogin: (val: boolean) => void;
  onClose: () => void;
}

export const QQSettingsDialog: React.FC<QQSettingsDialogProps> = ({
  skinId,
  status,
  autoStart: initialAutoStart,
  autoLogin: initialAutoLogin,
  onChangeSkin,
  onChangeStatus,
  onChangeAutoStart,
  onChangeAutoLogin,
  onClose,
}) => {
  const [section, setSection] = useState<'general' | 'sound' | 'chat' | 'skin' | 'security'>('general');
  const [autoStart, setAutoStart] = useState(initialAutoStart);
  const [autoLogin, setAutoLogin] = useState(initialAutoLogin);
  const [soundEnabled, setSoundEnabled] = useState(!soundEngine.muted);
  const [autoPopup, setAutoPopup] = useState(true);
  const [allowNudge, setAllowNudge] = useState(true);
  const [loginProtect, setLoginProtect] = useState(true);

  const colorSkins = QQ2010_SKINS.filter((s) => s.kind === 'color');
  const imageSkins = QQ2010_SKINS.filter((s) => s.kind === 'image');

  const applySettings = () => {
    soundEngine.muted = !soundEnabled;
    onChangeAutoStart(autoStart);
    onChangeAutoLogin(autoLogin);
    if (soundEnabled) soundEngine.playXpDing();
  };

  return (
    <div className="qq-dialog-shell">
      <div style={{ flex: 1, display: 'flex', minHeight: 0, background: '#FFFFFF' }}>
        {/* TabContainer (ConfigCenterFrame_LeftBar: 146px) */}
        <div className="qq-settings-nav" style={{ width: 146 }}>
          <div className="qq-settings-group-title">基本设置</div>
          <button className={`qq-settings-nav-item ${section === 'general' ? 'active' : ''}`} onClick={() => setSection('general')}>
            常规
          </button>
          <button className={`qq-settings-nav-item ${section === 'sound' ? 'active' : ''}`} onClick={() => setSection('sound')}>
            声音
          </button>
          <button className={`qq-settings-nav-item ${section === 'chat' ? 'active' : ''}`} onClick={() => setSection('chat')}>
            会话窗口
          </button>
          <button className={`qq-settings-nav-item ${section === 'skin' ? 'active' : ''}`} onClick={() => setSection('skin')}>
            外观设置
          </button>
          <div className="qq-settings-group-title" style={{ marginTop: 8 }}>安全设置</div>
          <button className={`qq-settings-nav-item ${section === 'security' ? 'active' : ''}`} onClick={() => setSection('security')}>
            密码安全
          </button>
        </div>

        {/* PageContainer */}
        <div style={{ flex: 1, padding: '14px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 11, fontSize: 12 }}>
          {section === 'general' && (
            <>
              <div className="qq-settings-heading">启动</div>
              <div style={{ paddingLeft: 12, display: 'flex', flexDirection: 'column', gap: 7 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                  <input type="checkbox" checked={autoStart} onChange={(e) => setAutoStart(e.target.checked)} />
                  <span>开机时自动启动 QQ</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                  <input type="checkbox" checked={autoLogin} onChange={(e) => setAutoLogin(e.target.checked)} />
                  <span>启动 QQ 时自动登录</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                  <span>登录后状态:</span>
                  <select
                    className="qq-input"
                    style={{ width: 132, flex: 'none' }}
                    value={status}
                    onChange={(e) => onChangeStatus(e.target.value as QQStatus)}
                  >
                    <option value="online">我在线上</option>
                    <option value="qme">Q我吧</option>
                    <option value="away">离开</option>
                    <option value="busy">忙碌</option>
                    <option value="dnd">请勿打扰</option>
                    <option value="invisible">隐身</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {section === 'sound' && (
            <>
              <div className="qq-settings-heading">声音提示</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => {
                    setSoundEnabled(e.target.checked);
                    soundEngine.muted = !e.target.checked;
                  }}
                />
                <span>开启所有声音</span>
              </label>

              <div style={{ border: '1px solid #D0E4F5', borderRadius: 2, padding: 8, background: '#F8FBFF', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  { label: '好友消息', play: () => soundEngine.playQQMessage() },
                  { label: '好友上线', play: () => soundEngine.playQQOnlineKnock() },
                  { label: '系统消息', play: () => soundEngine.playQQLogin() },
                  { label: '窗口抖动', play: () => soundEngine.playQQNudge() },
                ].map((s) => (
                  <div key={s.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ color: '#244A72' }}>{s.label}</span>
                    <button type="button" className="qq-playsound-btn" title="试听" onClick={s.play} />
                  </div>
                ))}
              </div>
            </>
          )}

          {section === 'chat' && (
            <>
              <div className="qq-settings-heading">会话窗口</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                <input type="checkbox" checked={autoPopup} onChange={(e) => setAutoPopup(e.target.checked)} />
                <span>允许来消息时任务栏图标闪烁提示</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                <input type="checkbox" checked={allowNudge} onChange={(e) => setAllowNudge(e.target.checked)} />
                <span>允许接收窗口抖动</span>
              </label>
            </>
          )}

          {section === 'skin' && (
            <>
              <div className="qq-settings-heading">色彩主题</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
                {colorSkins.map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    title={sk.name}
                    className={`qq-color-tile ${sk.id === skinId ? 'active' : ''}`}
                    onClick={() => onChangeSkin(sk.id)}
                  >
                    <img src={sk.swatch} alt={sk.name} style={{ width: 28, height: 28, display: 'block' }} />
                  </button>
                ))}
              </div>

              <div className="qq-settings-heading" style={{ marginTop: 6 }}>个性皮肤</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {imageSkins.map((sk) => (
                  <div
                    key={sk.id}
                    className={`qq2010-skin-swatch ${sk.id === skinId ? 'active' : ''}`}
                    onClick={() => onChangeSkin(sk.id)}
                  >
                    <img
                      src={`/qq2010/skins/${sk.id}/preview.png`}
                      alt={sk.name}
                      style={{ width: 58, height: 48, objectFit: 'cover', borderRadius: 2, border: '1px solid #9EC5E6' }}
                    />
                    <span>{sk.name}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {section === 'security' && (
            <>
              <div className="qq-settings-heading">安全中心</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, background: '#F2FAFF', border: '1px solid #B7D9F2', borderRadius: 2 }}>
                <img src="/qq2010/ui/login/QQDr.png" alt="" style={{ width: 28, height: 28 }} />
                <div>
                  <div style={{ fontWeight: 700, color: '#007A33' }}>帐号安全保护已开启</div>
                  <div style={{ fontSize: 11, color: '#557390', marginTop: 2 }}>已启用二代密码保护与安全登录校验</div>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-pointer)' }}>
                <input type="checkbox" checked={loginProtect} onChange={(e) => setLoginProtect(e.target.checked)} />
                <span>异地登录时进行安全提醒</span>
              </label>
            </>
          )}
        </div>
      </div>

      <div className="qq-dialog-footer">
        <button
          type="button"
          className="qq2010-aio-btn is-default-focus"
          onClick={() => {
            applySettings();
            onClose();
          }}
        >
          确 定
        </button>
        <button type="button" className="qq2010-aio-btn" onClick={onClose}>
          取 消
        </button>
        <button type="button" className="qq2010-aio-btn" onClick={applySettings}>
          应 用
        </button>
      </div>
    </div>
  );
};

// ==================== 5. 关于腾讯 QQ2010 (1:1 layout/AppFramework/About.json: AboutDlg) ====================
export const QQAboutDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="qq-dialog-shell" style={{ background: '#F2F9FE' }}>
    <div style={{ width: '100%', height: 65, overflow: 'hidden', borderBottom: '1px solid #B7D5EE', background: '#0A67A3' }}>
      <img
        src="/qq2010/ui/about/about_logo.png"
        alt="QQ2010"
        draggable={false}
        style={{ width: '100%', height: 65, objectFit: 'cover', display: 'block' }}
      />
    </div>

    <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#1E3A58' }}>
      <div style={{ fontWeight: 700, color: '#0A3B70' }}>腾讯 QQ2010 (1.45.2707.0)</div>
      <div style={{ fontSize: 11, color: '#456484', lineHeight: 1.5 }}>
        版权所有 © 1998-2010 腾讯科技（深圳）有限公司。保留所有权利。
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
        <span className="qq-link">http://im.qq.com</span>
        <span className="qq-link">查看用户协议</span>
      </div>
      <div
        style={{
          flex: 1,
          background: '#FFFFFF',
          border: '1px solid #9BC2E3',
          padding: '6px 8px',
          overflowY: 'auto',
          fontSize: 11,
          color: '#4F667C',
          lineHeight: 1.5,
        }}
      >
        <div>GIPS VoiceEngine™ &amp; DirectUI Engine</div>
        <div style={{ marginTop: 3 }}>
          Copyright © 1998-2010 Tencent Inc. All Rights Reserved.
        </div>
        <div style={{ marginTop: 3 }}>
          2010上海世博会互联网内容服务赞助商
        </div>
      </div>
    </div>

    <div className="qq-dialog-footer">
      <button type="button" className="qq2010-aio-btn is-default-focus" onClick={onClose}>
        确 定
      </button>
    </div>
  </div>
);
