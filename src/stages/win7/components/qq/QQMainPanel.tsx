import React, { useRef, useState } from 'react';
import { QQ2010SkinId, QQFriend, QQGroup, QQStatus, QQUserProfile } from '../../types/qq';
import { QQ2010_SKINS } from '../../data/qqData';
import {
  QQAvatar,
  QQLevelIcons,
  QQShowCharacter,
  QQStatusBadge,
  QQVipIcon,
} from '../icons/QQIcons';
import { AppId } from '../../types/os';

interface QQMainPanelProps {
  profile: QQUserProfile;
  skinId: QQ2010SkinId;
  friends: QQFriend[];
  groups: QQGroup[];
  recentIds: string[];
  onChangeSkin: (skinId: QQ2010SkinId) => void;
  onChangeStatus: (status: QQStatus) => void;
  onUpdateSignature: (sig: string) => void;
  onOpenFriendChat: (friendId: string) => void;
  onOpenGroupChat: (groupId: string) => void;
  onOpenFindDialog: () => void;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onLogout: () => void;
}

const GROUPS_ORDER: Array<QQFriend['group']> = ['我的好友', '同学录', '陌生人', '黑名单'];

const STATUS_OPTIONS: Array<{ status: QQStatus; label: string }> = [
  { status: 'online', label: '我在线上' },
  { status: 'qme', label: 'Q我吧' },
  { status: 'away', label: '离开' },
  { status: 'busy', label: '忙碌' },
  { status: 'dnd', label: '请勿打扰' },
  { status: 'invisible', label: '隐身' },
];

export const QQMainPanel: React.FC<QQMainPanelProps> = ({
  profile,
  skinId,
  friends,
  groups,
  recentIds,
  onChangeSkin,
  onChangeStatus,
  onUpdateSignature,
  onOpenFriendChat,
  onOpenGroupChat,
  onOpenFindDialog,
  onOpenApp,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'friends' | 'groups' | 'recent'>('friends');
  const [showLeftSidebar, setShowLeftSidebar] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    我的好友: true,
    同学录: true,
    陌生人: false,
    黑名单: false,
  });
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingSig, setEditingSig] = useState(false);
  const [sigDraft, setSigDraft] = useState(profile.signature);
  const [statusMenuPos, setStatusMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [sysMenuOpen, setSysMenuOpen] = useState(false);
  const [skinPickerOpen, setSkinPickerOpen] = useState(false);
  const [skinPortalTab, setSkinPortalTab] = useState<'color' | 'skin'>('color');
  const [hoverFriend, setHoverFriend] = useState<{ friend: QQFriend; x: number; y: number } | null>(null);
  const [hoverSelfPos, setHoverSelfPos] = useState<{ x: number; y: number } | null>(null);
  const selfCardTimer = useRef<number | null>(null);
  const [friendCtxMenu, setFriendCtxMenu] = useState<{ friend: QQFriend; x: number; y: number } | null>(null);

  const openSelfCard = (el: HTMLElement) => {
    if (selfCardTimer.current) {
      window.clearTimeout(selfCardTimer.current);
      selfCardTimer.current = null;
    }
    const rect = el.getBoundingClientRect();
    const x = rect.left > 292 ? rect.left - 288 : rect.right + 10;
    const y = Math.max(8, Math.min(rect.top - 6, window.innerHeight - 215));
    setHoverSelfPos({ x, y });
  };

  const keepSelfCardOpen = () => {
    if (selfCardTimer.current) {
      window.clearTimeout(selfCardTimer.current);
      selfCardTimer.current = null;
    }
  };

  const scheduleCloseSelfCard = () => {
    if (selfCardTimer.current) window.clearTimeout(selfCardTimer.current);
    selfCardTimer.current = window.setTimeout(() => {
      setHoverSelfPos(null);
    }, 220);
  };

  const skinInfo = QQ2010_SKINS.find((s) => s.id === skinId) || QQ2010_SKINS[0];
  const headerTextColor = skinInfo.darkText ? '#0B2F58' : '#FFFFFF';
  const headerSubColor = skinInfo.darkText ? '#2D547C' : '#E2F2FF';
  const headerShadow = skinInfo.darkText ? '0 1px 0 rgba(255,255,255,0.75)' : '0 1px 3px rgba(0,0,0,0.75)';

  const unreadTotal = friends.reduce((s, f) => s + f.unreadCount, 0) + groups.reduce((s, g) => s + g.unreadCount, 0);

  const toggleGroup = (g: string) => {
    setExpandedGroups((prev) => ({ ...prev, [g]: !prev[g] }));
  };

  const commitSig = () => {
    setEditingSig(false);
    onUpdateSignature(sigDraft.trim() || '编辑个性签名');
  };

  const filteredFriends = friends.filter((f) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return f.nickname.toLowerCase().includes(q) || f.qqNumber.includes(q) || f.signature.toLowerCase().includes(q);
  });

  const sortedForGroup = (list: QQFriend[]) =>
    [...list].sort((a, b) => {
      const aOff = a.status === 'offline' ? 1 : 0;
      const bOff = b.status === 'offline' ? 1 : 0;
      if (aOff !== bOff) return aOff - bOff;
      if (a.isVip && !b.isVip) return -1;
      if (!a.isVip && b.isVip) return 1;
      return 0;
    });

  return (
    <div
      style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative' }}
      onClick={() => {
        setStatusMenuPos(null);
        setSysMenuOpen(false);
        setSkinPickerOpen(false);
        setFriendCtxMenu(null);
      }}
    >
      {/* ==================== HeadPanel (Exact height=78px from MainPanel.json, transparent over skin!) ==================== */}
      <div
        className="qq-main-header"
        style={{
          height: 78,
          padding: '4px 6px 2px 8px',
          background: 'transparent',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        {/* Top Row: HeadImage (48x48) + Status/Nick/LongNick + Weather (60x50 at TOPRIGHT) */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, paddingRight: 52 }}>
          {/* HeadImage: 48x48 (hover shows authentic 278x167 ContactTips_Wnd mini card; click opens profile!) */}
          <div
            data-director-id="qq.main.avatar"
            className="qq-avatar-box"
            style={{ width: 46, height: 46 }}
            onMouseEnter={(e) => openSelfCard(e.currentTarget)}
            onMouseLeave={scheduleCloseSelfCard}
            onClick={(e) => {
              e.stopPropagation();
              setHoverSelfPos(null);
              onOpenApp('qq-profile', { mode: 'self' });
            }}
          >
            <QQAvatar avatarId={profile.avatarId} avatarUrl={profile.avatarUrl} size={42} />
          </div>

          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 2 }}>
            {/* LabelButton (Status) + nickLable */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="qq-head-status-btn"
                title="切换在线状态"
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  setStatusMenuPos({ x: rect.left, y: rect.bottom + 2 });
                }}
              >
                <QQStatusBadge status={profile.status} size={11} />
                <span style={{ fontSize: 8, color: headerTextColor }}>▾</span>
              </button>

              <span
                style={{
                  fontWeight: 700,
                  fontSize: 12,
                  color: profile.isVip && skinInfo.darkText ? '#D90000' : headerTextColor,
                  textShadow: headerShadow,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={`${profile.nickname} (${profile.qqNumber})`}
              >
                {profile.nickname}
              </span>
            </div>

            {/* LongNick (Editable Signature) */}
            {editingSig ? (
              <input
                className="qq-input"
                style={{ height: 19, fontSize: 11, padding: '0 4px' }}
                value={sigDraft}
                onChange={(e) => setSigDraft(e.target.value)}
                onBlur={commitSig}
                onKeyDown={(e) => e.key === 'Enter' && commitSig()}
                autoFocus
              />
            ) : (
              <div
                className="qq-signature"
                style={{ color: headerSubColor, textShadow: headerShadow }}
                title="点击编辑个性签名"
                onClick={() => {
                  setSigDraft(profile.signature);
                  setEditingSig(true);
                }}
              >
                {profile.signature}
              </div>
            )}
          </div>
        </div>

        {/* Weather Widget: Exact size=[60, 50], anchor=TOPRIGHT from MainPanel.json! */}
        <div
          title="北京 今日晴 28℃ (点击查看腾讯天气)"
          onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
          style={{
            position: 'absolute',
            top: 2,
            right: 4,
            width: 54,
            height: 48,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'var(--w7-cur-pointer)',
            borderRadius: 3,
          }}
        >
          <img src="/qq2010/ui/weather/Mid_1.png" alt="晴" style={{ width: 30, height: 30, objectFit: 'contain' }} />
          <span style={{ fontSize: 10, color: headerTextColor, textShadow: headerShadow, marginTop: -2 }}>
            28℃ 晴
          </span>
        </div>

        {/* Bottom Strip of HeadPanel: ServiceBar (Left) + OpenMsgBox + AdjustColor (Right) */}
        <div style={{ display: 'flex', alignItems: 'center', height: 22, gap: 2 }}>
          {/* Real QQ 2010 ServiceBar Plugin PNGs */}
          <button className="qq-service-btn" title="QQ空间 (黄钻Lv3)" onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}>
            <img src="/qq2010/ui/plugins/qzone.png" alt="空间" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq-service-btn" title="QQ邮箱" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/plugins/mail.png" alt="邮箱" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq-service-btn" title={`QQ会员 VIP${profile.vipLevel}`} onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/vip/vip_head16.png" alt="会员" style={{ width: 16, height: 16, objectFit: 'contain' }} />
          </button>
          <button className="qq-service-btn" title="QQ音乐" onClick={() => onOpenApp('ie6', { url: 'http://www.baidu.com' })}>
            <img src="/qq2010/ui/plugins/music.png" alt="音乐" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq-service-btn" title="QQ宠物" onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}>
            <img src="/qq2010/ui/plugins/pet.png" alt="宠物" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq-service-btn" title="财付通" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/plugins/tenpay.png" alt="财付通" style={{ width: 15, height: 15 }} />
          </button>

          {/* Right: OpenMsgBox (Messagebox18.png) + AdjustColor (colour.png, 20x20) */}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              className="qq-service-btn"
              title={unreadTotal > 0 ? `消息盒子 (${unreadTotal}条未读)` : '打开消息盒子'}
              onClick={() => onOpenApp('qq-msgbox')}
              style={{ position: 'relative' }}
            >
              <img src="/qq2010/ui/main/Messagebox18.png" alt="消息盒子" style={{ width: 16, height: 16 }} />
              {unreadTotal > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -2,
                    background: '#FF4500',
                    color: '#FFF',
                    fontSize: 9,
                    borderRadius: 6,
                    padding: '0 3px',
                    lineHeight: '11px',
                  }}
                >
                  {unreadTotal}
                </span>
              )}
            </button>

            <button
              type="button"
              className="qq-service-btn"
              title="更改外观"
              onClick={(e) => {
                e.stopPropagation();
                setSkinPickerOpen((v) => !v);
              }}
            >
              <img src="/qq2010/ui/main/colour.png" alt="换肤" style={{ width: 16, height: 16 }} />
            </button>
          </div>
        </div>
      </div>

      {/* ==================== SearchInfo (Exact height=24px, official main_search_bkg.png!) ==================== */}
      <div className="qq-search-bar">
        <input
          className="qq-search-input"
          placeholder="搜索好友及关联信息"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search ? (
          <button
            type="button"
            className="qq-search-clear-btn"
            title="清除搜索"
            onClick={() => setSearch('')}
          />
        ) : (
          <img src="/qq2010/ui/main/find.png" alt="" style={{ width: 13, height: 13, opacity: 0.72, marginRight: 2 }} />
        )}
      </div>

      {/* ==================== Middle Split: 31px MainPanelSidebarFrame + Content ==================== */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        {/* Left Vertical MainPanelSideBar (Exact width=31px from MainPanel.json!) */}
        {showLeftSidebar && (
          <div className="qq2010-left-sidebar">
            <button
              className="qq2010-sidebar-btn active"
              title="腾讯QQ"
              onClick={() => setActiveTab('friends')}
            >
              <img src="/qq2010/ui/main/QQBtn.png" alt="QQ" style={{ width: 20, height: 20 }} />
            </button>
            <button
              className="qq2010-sidebar-btn"
              title="QQ空间"
              onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}
            >
              <img src="/qq2010/ui/plugins/qzone.png" alt="空间" style={{ width: 18, height: 18 }} />
            </button>
            <button
              className="qq2010-sidebar-btn"
              title="QQ游戏 (扫雷)"
              onClick={() => onOpenApp('minesweeper')}
            >
              <img src="/qq2010/ui/plugins/game24.png" alt="游戏" style={{ width: 20, height: 20 }} />
            </button>
            <button
              className="qq2010-sidebar-btn"
              title="我的服务"
              onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
            >
              <img src="/qq2010/ui/main/MyServiceBtn.png" alt="服务" style={{ width: 19, height: 19 }} />
            </button>
            <button
              className="qq2010-sidebar-btn"
              title="腾讯迷你首页"
              onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
            >
              <img src="/qq2010/ui/main/info.png" alt="资讯" style={{ width: 19, height: 19 }} />
            </button>
            <button
              className="qq2010-sidebar-btn"
              title="面板管理"
              onClick={() => setSkinPickerOpen(true)}
              style={{ marginTop: 2 }}
            >
              <img src="/qq2010/ui/main/panelcenterbtn.png" alt="面板管理" style={{ width: 18, height: 18 }} />
            </button>
          </div>
        )}

        {/* Right Content: BussinessToolBar (27px) + PanelContainer */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'transparent' }}>
          {/* BussinessToolBar: height=27px, official selected(texture) vs unselected(texture2) icons! */}
          <div className="qq2010-tabs-bar" style={{ height: 27 }}>
            <button
              className={`qq2010-tab-btn ${activeTab === 'friends' ? 'active' : ''}`}
              onClick={() => setActiveTab('friends')}
              title="联系人"
            >
              <img
                src={
                  activeTab === 'friends'
                    ? '/qq2010/ui/main/MainPanel_ContactMainTabButton_texture.png'
                    : '/qq2010/ui/main/MainPanel_ContactMainTabButton_texture2.png'
                }
                alt="联系人"
                style={{ width: 16, height: 16 }}
              />
            </button>
            <button
              className={`qq2010-tab-btn ${activeTab === 'groups' ? 'active' : ''}`}
              onClick={() => setActiveTab('groups')}
              title="群/讨论组"
            >
              <img
                src={
                  activeTab === 'groups'
                    ? '/qq2010/ui/main/MainPanel_GroupMainTabButton_texture.png'
                    : '/qq2010/ui/main/MainPanel_GroupMainTabButton_texture2.png'
                }
                alt="群"
                style={{ width: 16, height: 16 }}
              />
            </button>
            <button
              className={`qq2010-tab-btn ${activeTab === 'recent' ? 'active' : ''}`}
              onClick={() => setActiveTab('recent')}
              title="最近联系人"
            >
              <img
                src={
                  activeTab === 'recent'
                    ? '/qq2010/ui/main/MainPanel_RecentMainTabButton_texture.png'
                    : '/qq2010/ui/main/MainPanel_RecentMainTabButton_texture2.png'
                }
                alt="最近"
                style={{ width: 16, height: 16 }}
              />
            </button>
          </div>

          {/* PanelContainer */}
          <div className="qq-contact-pane" onMouseLeave={() => setHoverFriend(null)}>
            {activeTab === 'friends' && (
              <>
                {Array.from(
                  new Set([
                    ...friends.map((f) => f.group),
                    ...GROUPS_ORDER,
                  ])
                ).map((groupName) => {
                  const inGroup = sortedForGroup(filteredFriends.filter((f) => f.group === groupName));
                  const onlineCount = inGroup.filter((f) => f.status !== 'offline').length;
                  const isOpen = search.trim() ? true : (expandedGroups[groupName] ?? true);

                  return (
                    <div key={groupName}>
                      <div className="qq-group-header" onClick={() => toggleGroup(groupName)}>
                        <img
                          className="qq-group-arrow"
                          src={
                            isOpen
                              ? '/qq2010/ui/main/MainPanel_FolderNode_expandTexture.png'
                              : '/qq2010/ui/main/MainPanel_FolderNode_collapseTexture.png'
                          }
                          alt=""
                        />
                        <span>{groupName}</span>
                        <span style={{ fontSize: 11, color: '#6E7F91', marginLeft: 2 }}>
                          [{onlineCount}/{inGroup.length}]
                        </span>
                      </div>

                      {isOpen &&
                        inGroup.map((friend) => {
                          const isOffline = friend.status === 'offline';
                          return (
                            <div
                              key={friend.id}
                              data-director-id={`qq.friend:${friend.id}`}
                              className={`qq-friend-row ${isOffline ? 'offline' : ''} ${friend.isVip ? 'vip' : ''} ${
                                selectedId === friend.id ? 'selected' : ''
                              } ${friend.unreadCount > 0 ? 'unread' : ''}`}
                              onClick={() => setSelectedId(friend.id)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedId(friend.id);
                                setHoverFriend(null);
                                setFriendCtxMenu({
                                  friend,
                                  x: Math.min(e.clientX, window.innerWidth - 165),
                                  y: Math.min(e.clientY, window.innerHeight - 170),
                                });
                              }}
                              onDoubleClick={() => {
                                setHoverFriend(null);
                                onOpenFriendChat(friend.id);
                              }}
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const x = rect.left > 292 ? rect.left - 288 : rect.right + 8;
                                const y = Math.max(8, Math.min(rect.top - 10, window.innerHeight - 215));
                                setHoverFriend({ friend, x, y });
                              }}
                              onMouseLeave={() => setHoverFriend(null)}
                            >
                              <div className="qq-friend-avatar-wrap">
                                <QQAvatar avatarId={friend.avatarId} avatarUrl={friend.avatarUrl} size={34} />
                                {!isOffline && friend.status !== 'online' && (
                                  <span style={{ position: 'absolute', right: 0, bottom: 0 }}>
                                    <QQStatusBadge status={friend.status} size={11} />
                                  </span>
                                )}
                              </div>

                              <div className="qq-friend-meta">
                                <div className="qq-friend-name">
                                  <span>{friend.nickname}</span>
                                  {friend.isVip && !isOffline && (
                                    <QQVipIcon active level={friend.vipLevel || 3} size={11} />
                                  )}
                                  {friend.hasQZoneUpdate && !isOffline && (
                                    <img src="/qq2010/ui/plugins/qzone.png" alt="空间" style={{ width: 11, height: 11 }} />
                                  )}
                                </div>
                                <div className="qq-friend-sig">{friend.signature}</div>
                              </div>

                              {friend.unreadCount > 0 && <span className="qq-unread-badge">{friend.unreadCount}</span>}
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
              </>
            )}

            {activeTab === 'groups' && (
              <div style={{ padding: '4px 0' }}>
                <div className="qq-group-header">
                  <span style={{ fontSize: 10, color: '#2A75C2' }}>▾</span>
                  <span style={{ fontWeight: 700 }}>我的QQ群</span>
                  <span style={{ fontSize: 11, color: '#6E8CA8' }}>[{groups.length}]</span>
                </div>
                {groups.map((g) => (
                  <div
                    key={g.id}
                    className={`qq-friend-row ${selectedId === g.id ? 'selected' : ''} ${g.unreadCount > 0 ? 'unread' : ''}`}
                    style={{ padding: '4px 6px 4px 10px' }}
                    onClick={() => setSelectedId(g.id)}
                    onDoubleClick={() => onOpenGroupChat(g.id)}
                  >
                    <div className="qq-friend-avatar-wrap" style={{ width: 28, height: 28 }}>
                      <img src={g.groupIcon} alt={g.name} style={{ width: 26, height: 26, objectFit: 'cover', display: 'block' }} />
                    </div>
                    <div className="qq-friend-meta">
                      <div className="qq-friend-name" style={{ fontWeight: 700 }}>
                        {g.name}
                      </div>
                      <div className="qq-friend-sig">
                        ({g.onlineCount}/{g.totalCount}人在线)
                      </div>
                    </div>
                    {g.unreadCount > 0 && <span className="qq-unread-badge">{g.unreadCount}</span>}
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'recent' && (
              <div style={{ padding: '4px 0' }}>
                {recentIds.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#7A8B99' }}>暂无最近联系人</div>
                ) : (
                  recentIds.map((rid) => {
                    const friend = friends.find((f) => f.id === rid);
                    const group = groups.find((g) => g.id === rid);
                    if (friend) {
                      return (
                        <div
                          key={rid}
                          className={`qq-friend-row ${friend.unreadCount > 0 ? 'unread' : ''}`}
                          style={{ padding: '4px 6px 4px 10px' }}
                          onDoubleClick={() => onOpenFriendChat(friend.id)}
                        >
                          <div className="qq-friend-avatar-wrap" style={{ width: 28, height: 28 }}>
                            <QQAvatar avatarId={friend.avatarId} avatarUrl={friend.avatarUrl} size={26} />
                          </div>
                          <div className="qq-friend-meta">
                            <div className="qq-friend-name">{friend.nickname}</div>
                            <div className="qq-friend-sig">{friend.signature}</div>
                          </div>
                        </div>
                      );
                    }
                    if (group) {
                      return (
                        <div
                          key={rid}
                          className="qq-friend-row"
                          style={{ padding: '4px 6px 4px 10px' }}
                          onDoubleClick={() => onOpenGroupChat(group.id)}
                        >
                          <div className="qq-friend-avatar-wrap" style={{ width: 28, height: 28 }}>
                            <img src={group.groupIcon} alt={group.name} style={{ width: 26, height: 26, display: 'block' }} />
                          </div>
                          <div className="qq-friend-meta">
                            <div className="qq-friend-name">{group.name}</div>
                            <div className="qq-friend-sig">QQ群</div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== Bottom Area (Exact height=55px, transparent over skin + official glass Menu Orb!) ==================== */}
      <div className="qq-main-footer" style={{ height: 55, position: 'relative', padding: '2px 6px 3px 46px', justifyContent: 'space-between' }}>
        {/* SideBarHideBtn: official main_tabbtn_left/right PNG sprite! */}
        <button
          type="button"
          className={`qq2010-sidebar-toggle-btn ${showLeftSidebar ? 'open' : 'closed'}`}
          title={showLeftSidebar ? '收起侧边栏' : '展开侧边栏'}
          onClick={() => setShowLeftSidebar((v) => !v)}
        />

        {/* MainMenu: Exact 40x40 Official Glowing Glass Penguin Orb (menu_btn_normal -> menu_btn_highlight on hover!) */}
        <button
          type="button"
          className="qq2010-orb-menu-btn"
          style={{ position: 'absolute', left: 3, bottom: 2 }}
          title="主菜单"
          onClick={(e) => {
            e.stopPropagation();
            setSysMenuOpen((v) => !v);
          }}
        />

        {/* Row 1 (y:3, height:22): QuickRunBar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: 22 }}>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="QQ游戏" onClick={() => onOpenApp('minesweeper')}>
            <img src="/qq2010/ui/plugins/game.png" alt="游戏" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="QQ音乐" onClick={() => onOpenApp('ie6', { url: 'http://www.baidu.com' })}>
            <img src="/qq2010/ui/plugins/music.png" alt="音乐" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="QQ宠物" onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}>
            <img src="/qq2010/ui/plugins/pet.png" alt="宠物" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="拍拍网" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/plugins/paipai.png" alt="拍拍" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="QQ钱包" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/plugins/purse.png" alt="钱包" style={{ width: 15, height: 15 }} />
          </button>
          <button className="qq2010-footer-icon-btn" style={{ padding: '0 3px', height: 20 }} title="手机QQ" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
            <img src="/qq2010/ui/main/Wireless.png" alt="无线" style={{ width: 15, height: 15 }} />
          </button>
        </div>

        {/* Row 2 (y:32, height:22): SettingButton(22x20) + MsgManager(22x20) + Finger_Btn(57x20) + FeedbackButton(22x20) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 22 }}>
          <button
            className="qq2010-footer-icon-btn"
            style={{ width: 22, height: 20, padding: 0, justifyContent: 'center' }}
            title="系统设置"
            onClick={() => onOpenApp('qq-settings')}
          >
            <img src="/qq2010/ui/main/Tools.png" alt="设置" style={{ width: 15, height: 15 }} />
          </button>

          <button
            className="qq2010-footer-icon-btn"
            style={{ width: 22, height: 20, padding: 0, justifyContent: 'center' }}
            title="消息管理器"
            onClick={() => onOpenApp('qq-msgmgr')}
          >
            <img src="/qq2010/ui/main/message.png" alt="消息" style={{ width: 15, height: 15 }} />
          </button>

          <button
            className="qq2010-footer-icon-btn"
            style={{ height: 20, padding: '0 5px', marginLeft: 'auto' }}
            title="查找联系人/群"
            onClick={onOpenFindDialog}
          >
            <img src="/qq2010/ui/main/find.png" alt="查找" style={{ width: 14, height: 14 }} />
            <span>查找</span>
          </button>

          <button
            className="qq2010-footer-icon-btn"
            style={{ width: 22, height: 20, padding: 0, justifyContent: 'center' }}
            title="关于腾讯QQ2010 / 反馈"
            onClick={() => onOpenApp('qq-about')}
          >
            <img src="/qq2010/ui/main/Feedback.png" alt="反馈" style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>

      {/* Official 1:1 SkinMiniPortalFrame (layout/SkinMgr/SkinMiniPortal.json: 236x168) */}
      {skinPickerOpen && (
        <div className="qq2010-skinportal" style={{ top: 76, right: 6 }} onClick={(e) => e.stopPropagation()}>
          {/* Top Tab Strip (TbAdjustColor | TbShading | TransSetOpen) */}
          <div className="qq2010-skinportal-tabs">
            <button
              type="button"
              className={`qq2010-skinportal-tab ${skinPortalTab === 'color' ? 'active' : ''}`}
              title="调色"
              onClick={() => setSkinPortalTab('color')}
            >
              <img
                src={
                  skinPortalTab === 'color'
                    ? '/qq2010/ui/skinportal/TbAdjustColorPushed.png'
                    : '/qq2010/ui/skinportal/TbAdjustColorNormal.png'
                }
                alt="调色"
              />
            </button>
            <button
              type="button"
              className={`qq2010-skinportal-tab ${skinPortalTab === 'skin' ? 'active' : ''}`}
              title="皮肤"
              onClick={() => setSkinPortalTab('skin')}
            >
              <img
                src={
                  skinPortalTab === 'skin'
                    ? '/qq2010/ui/skinportal/TbShadingPushed.png'
                    : '/qq2010/ui/skinportal/TbShadingNormal.png'
                }
                alt="皮肤"
              />
            </button>
            <span style={{ fontSize: 11, color: '#2B5680', marginLeft: 4 }}>
              {skinPortalTab === 'color' ? '色彩' : '皮肤'}
            </span>
            <button
              type="button"
              className="qq-show-mini-btn"
              style={{ marginLeft: 'auto' }}
              title="关闭"
              onClick={() => setSkinPickerOpen(false)}
            >
              <span style={{ fontSize: 13, color: '#5A7896', lineHeight: 1 }}>×</span>
            </button>
          </div>

          {/* Container Body */}
          <div style={{ padding: 8 }}>
            {skinPortalTab === 'color' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, justifyItems: 'center' }}>
                {QQ2010_SKINS.filter((s) => s.kind === 'color').map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    title={sk.name}
                    className={`qq-color-tile ${sk.id === skinId ? 'active' : ''}`}
                    onClick={() => onChangeSkin(sk.id)}
                  >
                    <img src={sk.swatch} alt={sk.name} style={{ width: 34, height: 34, display: 'block' }} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="qq2010-skin-grid" style={{ marginTop: 0 }}>
                {QQ2010_SKINS.filter((s) => s.kind === 'image').map((sk) => (
                  <div
                    key={sk.id}
                    className={`qq2010-skin-swatch ${sk.id === skinId ? 'active' : ''}`}
                    onClick={() => onChangeSkin(sk.id)}
                  >
                    <img
                      src={`/qq2010/skins/${sk.id}/preview.png`}
                      alt={sk.name}
                      style={{ width: 42, height: 40, objectFit: 'cover', borderRadius: 2, border: '1px solid #9EC5E6' }}
                    />
                    <span>{sk.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Status Dropdown */}
      {statusMenuPos && (
        <div
          className="qq-status-menu"
          style={{ left: statusMenuPos.x, top: statusMenuPos.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {STATUS_OPTIONS.map((opt) => (
            <div
              key={opt.status}
              className="qq-status-menu-item"
              onClick={() => {
                onChangeStatus(opt.status);
                setStatusMenuPos(null);
              }}
            >
              <QQStatusBadge status={opt.status} size={12} />
              <span>{opt.label}</span>
              {profile.status === opt.status && <span style={{ marginLeft: 'auto' }}>✓</span>}
            </div>
          ))}
        </div>
      )}

      {/* Official Main Orb System Menu (Res/MainPanel/MainMenuFrame/*.png!) */}
      {sysMenuOpen && (
        <div
          className="qq-status-menu"
          style={{ position: 'absolute', left: 6, bottom: 48, width: 172 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('qq-profile', { mode: 'self' }); }}>
            <img src="/qq2010/ui/menu/mainmenu_QQbtn20_QQ.png" alt="" style={{ width: 15, height: 15 }} />
            <span>个人资料 / 换头像</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('qq-msgbox'); }}>
            <img src="/qq2010/ui/main/Messagebox18.png" alt="" style={{ width: 15, height: 15 }} />
            <span>消息盒子 {unreadTotal > 0 ? `(${unreadTotal})` : ''}</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('qq-msgmgr'); }}>
            <img src="/qq2010/ui/main/message.png" alt="" style={{ width: 15, height: 15 }} />
            <span>消息管理器</span>
          </div>
          <div style={{ height: 1, background: '#C6DEF5', margin: '3px 0' }} />
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); setSkinPickerOpen(true); }}>
            <img src="/qq2010/ui/main/colour.png" alt="" style={{ width: 15, height: 15 }} />
            <span>更改外观 / 皮肤</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenFindDialog(); }}>
            <img src="/qq2010/ui/menu/find.png" alt="" style={{ width: 15, height: 15 }} />
            <span>查找 / 添加好友</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('qq-settings'); }}>
            <img src="/qq2010/ui/menu/Setting.png" alt="" style={{ width: 15, height: 15 }} />
            <span>系统设置</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('ie6', { url: 'http://qzone.qq.com' }); }}>
            <img src="/qq2010/ui/menu/QQZone.png" alt="" style={{ width: 15, height: 15 }} />
            <span>进入我的 QQ空间</span>
          </div>
          <div style={{ height: 1, background: '#C6DEF5', margin: '3px 0' }} />
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onOpenApp('qq-about'); }}>
            <img src="/qq2010/ui/menu/QA.png" alt="" style={{ width: 15, height: 15 }} />
            <span>关于腾讯 QQ2010</span>
          </div>
          <div className="qq-status-menu-item" onClick={() => { setSysMenuOpen(false); onLogout(); }}>
            <img src="/qq2010/ui/menu/menu_switch.png" alt="" style={{ width: 15, height: 15 }} />
            <span>切换帐号 / 退出</span>
          </div>
        </div>
      )}

      {/* Friend Right-Click Context Menu */}
      {friendCtxMenu && (
        <div
          className="qq-status-menu"
          style={{ position: 'fixed', left: friendCtxMenu.x, top: friendCtxMenu.y, width: 156, zIndex: 90000 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="qq-status-menu-item"
            style={{ fontWeight: 700 }}
            onClick={() => {
              onOpenFriendChat(friendCtxMenu.friend.id);
              setFriendCtxMenu(null);
            }}
          >
            <img src="/qq2010/ui/main/QQBtn.png" alt="" style={{ width: 14, height: 14 }} />
            <span>发送即时消息</span>
          </div>
          <div
            className="qq-status-menu-item"
            onClick={() => {
              onOpenApp('qq-profile', { mode: 'friend', friendId: friendCtxMenu.friend.id });
              setFriendCtxMenu(null);
            }}
          >
            <img src="/qq2010/ui/menu/mainmenu_QQbtn20_QQ.png" alt="" style={{ width: 14, height: 14 }} />
            <span>查看好友资料</span>
          </div>
          <div
            className="qq-status-menu-item"
            onClick={() => {
              onOpenApp('qq-msgmgr', { initialTargetId: friendCtxMenu.friend.id });
              setFriendCtxMenu(null);
            }}
          >
            <img src="/qq2010/ui/main/message.png" alt="" style={{ width: 14, height: 14 }} />
            <span>查看消息记录</span>
          </div>
          <div style={{ height: 1, background: '#C6DEF5', margin: '3px 0' }} />
          <div
            className="qq-status-menu-item"
            onClick={() => {
              onOpenApp('ie6', { url: 'http://qzone.qq.com' });
              setFriendCtxMenu(null);
            }}
          >
            <img src="/qq2010/ui/menu/QQZone.png" alt="" style={{ width: 14, height: 14 }} />
            <span>进入TA的QQ空间</span>
          </div>
        </div>
      )}

      {/* Official 1:1 ContactTips_Wnd (278x167, layout/ContactTips/ContactTips2.json) on Self Avatar Hover */}
      {hoverSelfPos && (
        <div
          className="qq-contact-tips-card"
          style={{ left: hoverSelfPos.x, top: hoverSelfPos.y, pointerEvents: 'auto' }}
          onMouseEnter={keepSelfCardOpen}
          onMouseLeave={scheduleCloseSelfCard}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="qq-contact-tips-top">
            {/* Individual_Figure: exact 82x132 scaled live QQ Show */}
            <div className="qq-contact-tips-show">
              <div style={{ width: 140, height: 226, transform: 'scale(0.5857)', transformOrigin: 'top left' }}>
                <QQShowCharacter outfit={profile.qqShowOutfit} name={profile.nickname} />
              </div>
            </div>
            {/* Right Info Column (190px) */}
            <div className="qq-contact-tips-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <span
                  className="qq-link"
                  style={{ fontWeight: 700, fontSize: 12, color: profile.isVip ? '#D90000' : '#0B3E75', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    setHoverSelfPos(null);
                    onOpenApp('qq-profile', { mode: 'self' });
                  }}
                >
                  {profile.nickname}
                </span>
                <span style={{ fontSize: 11, color: '#5A738C', flexShrink: 0 }}>({profile.qqNumber})</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                <QQLevelIcons level={profile.level} />
                {profile.isVip && <QQVipIcon active level={profile.vipLevel} size={13} />}
              </div>

              <div className="qq-contact-tips-sig">{profile.signature}</div>

              <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: '#5A7692' }}>
                <span>活跃 {profile.activeDays} 天</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <span
                    className="qq-link"
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      setHoverSelfPos(null);
                      onOpenApp('qq-profile', { mode: 'self' });
                    }}
                  >
                    编辑资料
                  </span>
                  <span
                    className="qq-link"
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      setHoverSelfPos(null);
                      onOpenApp('ie6', { url: 'http://qzone.qq.com' });
                    }}
                  >
                    空间
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* TipsVASFlag: 274x24 bottom business icons strip */}
          <div className="qq-contact-tips-vas">
            <img src="/qq2010/ui/plugins/qzone.png" alt="空间" title="QQ空间" onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://qzone.qq.com' }); }} />
            <img src="/qq2010/ui/plugins/mail.png" alt="邮箱" title="QQ邮箱" onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://www.qq.com' }); }} />
            <img src="/qq2010/ui/vip/vip_head16.png" alt="会员" title={`QQ会员 VIP${profile.vipLevel}`} onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://www.qq.com' }); }} />
            <img src="/qq2010/ui/plugins/music.png" alt="音乐" title="QQ音乐" onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://www.baidu.com' }); }} />
            <img src="/qq2010/ui/plugins/pet.png" alt="宠物" title="QQ宠物" onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://qzone.qq.com' }); }} />
            <img src="/qq2010/ui/plugins/tenpay.png" alt="财付通" title="财付通" onClick={() => { setHoverSelfPos(null); onOpenApp('ie6', { url: 'http://www.qq.com' }); }} />
            <img src="/qq2010/ui/plugins/game.png" alt="游戏" title="QQ游戏" onClick={() => { setHoverSelfPos(null); onOpenApp('minesweeper'); }} />
          </div>
        </div>
      )}

      {/* Official 1:1 ContactTips_Wnd (278x167) on Friend Row Hover */}
      {hoverFriend && (
        <div className="qq-contact-tips-card" style={{ left: hoverFriend.x, top: hoverFriend.y }}>
          <div className="qq-contact-tips-top">
            <div className="qq-contact-tips-show">
              <div style={{ width: 140, height: 226, transform: 'scale(0.5857)', transformOrigin: 'top left' }}>
                <QQShowCharacter outfit={hoverFriend.friend.qqShowOutfit} name={hoverFriend.friend.nickname} />
              </div>
            </div>
            <div className="qq-contact-tips-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: 12, color: hoverFriend.friend.isVip ? '#D90000' : '#0B3E75', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {hoverFriend.friend.nickname}
                </span>
                <span style={{ fontSize: 11, color: '#5A738C', flexShrink: 0 }}>({hoverFriend.friend.qqNumber})</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                <QQLevelIcons level={hoverFriend.friend.level} />
                {hoverFriend.friend.isVip && <QQVipIcon active level={hoverFriend.friend.vipLevel || 3} size={13} />}
              </div>

              <div className="qq-contact-tips-sig">{hoverFriend.friend.signature}</div>

              <div style={{ marginTop: 'auto', fontSize: 11, color: '#5A7692' }}>
                {hoverFriend.friend.group} · 等级 {hoverFriend.friend.level} 级
              </div>
            </div>
          </div>

          <div className="qq-contact-tips-vas">
            <img src="/qq2010/ui/plugins/qzone.png" alt="" style={{ opacity: hoverFriend.friend.hasQZoneUpdate ? 1 : 0.45 }} />
            <img src="/qq2010/ui/plugins/mail.png" alt="" style={{ opacity: 0.85 }} />
            <img src="/qq2010/ui/vip/vip_head16.png" alt="" style={{ opacity: hoverFriend.friend.isVip ? 1 : 0.35 }} />
            <img src="/qq2010/ui/plugins/music.png" alt="" style={{ opacity: 0.7 }} />
            <img src="/qq2010/ui/plugins/pet.png" alt="" style={{ opacity: 0.7 }} />
          </div>
        </div>
      )}
    </div>
  );
};
