import React, { useEffect, useRef, useState } from 'react';
import { AppId, BalloonNotification, WindowInstance } from '../../types/os';
import { QQStatus, QQUserProfile } from '../../types/qq';
import { FolderIcon, IE6Icon, NetworkTrayIcon, VolumeIcon } from '../icons/XpIcons';
import { QQAvatar, QQPenguinIcon, QQStatusBadge } from '../icons/QQIcons';
import { renderAppIcon } from './XpWindow';
import { soundEngine } from '../../utils/sound';

export interface QQTrayUnreadItem {
  type: 'friend' | 'group';
  id: string;
  name: string;
  avatarId?: number;
  avatarUrl?: string;
  groupIcon?: string;
  unreadCount: number;
  lastPreview: string;
}

interface TaskbarProps {
  windows: WindowInstance[];
  activeWindowId: string | null;
  startMenuOpen: boolean;
  recycleFull: boolean;
  qqLoggedIn: boolean;
  qqProfile: QQUserProfile;
  qqStatus: QQStatus;
  qqUnreadTotal: number;
  qqUnreadItems: QQTrayUnreadItem[];
  balloon: BalloonNotification | null;
  clockTimeOverride?: string | null;
  clockDateOverride?: string | null;
  hydrating?: boolean;
  trayHydrated?: boolean;
  networkConnected?: boolean;
  onAeroPeekChange?: (peeking: boolean) => void;
  onToggleStartMenu: () => void;
  onTaskbarWindowClick: (id: string) => void;
  onShowDesktop: () => void;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onQQTrayClick: () => void;
  onQQTrayOpenItem: (type: 'friend' | 'group', id: string) => void;
  onQQTrayIgnoreAll: () => void;
  onQQChangeStatus: (status: QQStatus) => void;
  onQQSwitchAccount: () => void;
  onQQExit: () => void;
  onDismissBalloon: () => void;
}

export const Taskbar: React.FC<TaskbarProps> = ({
  windows,
  activeWindowId,
  startMenuOpen,
  recycleFull,
  qqLoggedIn,
  qqProfile,
  qqStatus,
  qqUnreadTotal,
  qqUnreadItems,
  balloon,
  clockTimeOverride,
  clockDateOverride,
  hydrating = false,
  trayHydrated = true,
  networkConnected = true,
  onAeroPeekChange,
  onToggleStartMenu,
  onTaskbarWindowClick,
  onShowDesktop,
  onOpenApp,
  onQQTrayClick,
  onQQTrayOpenItem,
  onQQTrayIgnoreAll,
  onQQChangeStatus,
  onQQSwitchAccount,
  onQQExit,
  onDismissBalloon,
}) => {
  const [timeStr, setTimeStr] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [dateTooltip, setDateTooltip] = useState('');
  const [showVolume, setShowVolume] = useState(false);
  const [volume, setVolume] = useState(70);
  const [muted, setMuted] = useState(false);
  const [showQQTrayMenu, setShowQQTrayMenu] = useState<{ x: number; y: number } | null>(null);
  const [showTaskbarMenu, setShowTaskbarMenu] = useState<{ x: number; y: number } | null>(null);
  const [showMsgListPopup, setShowMsgListPopup] = useState(false);
  const hideMsgListTimer = useRef<number | null>(null);

  const qqRunning =
    qqLoggedIn || windows.some((w) => w.appId.startsWith('qq-') && w.appId !== 'qq-music');
  const qqMusicWin = windows.find((w) => w.appId === 'qq-music');
  const safe360Win = windows.find((w) => w.appId === '360-safe');

  const openMsgListPopup = () => {
    if (!qqLoggedIn) return;
    if (hideMsgListTimer.current) {
      window.clearTimeout(hideMsgListTimer.current);
      hideMsgListTimer.current = null;
    }
    setShowMsgListPopup(true);
  };

  const scheduleCloseMsgListPopup = () => {
    if (hideMsgListTimer.current) window.clearTimeout(hideMsgListTimer.current);
    hideMsgListTimer.current = window.setTimeout(() => {
      setShowMsgListPopup(false);
    }, 240);
  };

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      setTimeStr(clockTimeOverride || `${pad(now.getHours())}:${pad(now.getMinutes())}`);
      setDateStr(clockDateOverride || `2010/${pad(now.getMonth() + 1)}/${pad(now.getDate())}`);
      const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
      setDateTooltip(
        clockDateOverride
          ? `${clockDateOverride} (Windows 7 旗舰版)`
          : `2010年${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]} (Windows 7 旗舰版)`
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 5000);
    return () => clearInterval(timer);
  }, [clockTimeOverride, clockDateOverride]);

  useEffect(() => {
    soundEngine.volume = volume / 100;
    soundEngine.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const closePopups = () => {
      setShowQQTrayMenu(null);
      setShowTaskbarMenu(null);
      setShowVolume(false);
    };
    window.addEventListener('mousedown', closePopups);
    return () => window.removeEventListener('mousedown', closePopups);
  }, []);

  const statusLabels: Array<{ status: QQStatus; label: string }> = [
    { status: 'online', label: '我在线上' },
    { status: 'qme', label: 'Q我吧' },
    { status: 'away', label: '离开' },
    { status: 'busy', label: '忙碌' },
    { status: 'dnd', label: '请勿打扰' },
    { status: 'invisible', label: '隐身' },
  ];

  return (
    <>
      <div
        className={`w7-taskbar ${hydrating ? 'hydrating-taskbar' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setShowQQTrayMenu(null);
          setShowTaskbarMenu({
            x: Math.min(e.clientX, window.innerWidth - 172),
            y: window.innerHeight - 134,
          });
        }}
      >
        {/* Official Windows 7 Glowing Start Orb */}
        <button
          data-director-id="taskbar.start"
          className={`w7-start-orb ${startMenuOpen ? 'active' : ''}`}
          title="开始"
          onClick={onToggleStartMenu}
        >
          <img src="/win7/icons/start-button.webp" alt="开始" draggable={false} />
        </button>

        {/* Superbar Pinned Quick Icons + Running Window Tiles */}
        <div className="w7-superbar-apps">
          <button className="w7-superbar-pin" title="Internet Explorer" onClick={() => onOpenApp('ie6')}>
            <IE6Icon size={24} />
          </button>
          <button className="w7-superbar-pin" title="Windows 资源管理器" onClick={() => onOpenApp('my-computer')}>
            <FolderIcon size={24} />
          </button>
          <button data-director-id="taskbar.pin:qq" className="w7-superbar-pin" title="QQ2010" onClick={onQQTrayClick}>
            <QQPenguinIcon size={24} />
          </button>

          <div style={{ width: 1, height: 24, alignSelf: 'center', background: 'rgba(255,255,255,0.22)', margin: '0 3px' }} />

          {windows.map((w) => {
            const isActive = w.id === activeWindowId && !w.minimized;
            return (
              <button
                key={w.id}
                data-win-tile-id={w.id}
                data-director-id={`taskbar.win:${w.appId}`}
                className={`w7-task-tile ${isActive ? 'active' : ''} ${w.flashing ? 'flashing' : ''}`}
                onClick={() => onTaskbarWindowClick(w.id)}
                title={w.title}
              >
                <span style={{ flexShrink: 0, display: 'inline-flex' }}>
                  {renderAppIcon(w.icon, 20, recycleFull)}
                </span>
                <span className="w7-task-tile-title">{w.title}</span>
              </button>
            );
          })}
        </div>

        {/* Windows 7 Notification Area + Aero Peek */}
        <div
          className="w7-tray"
          style={{ opacity: trayHydrated ? 1 : 0, transition: 'opacity 320ms ease' }}
        >
          <button className="w7-tray-icon-btn" title="显示隐藏的图标" style={{ width: 16, fontSize: 10, color: '#FFF' }}>
            ⌃
          </button>

          {/* 360安全卫士 7.3 Tray Shield (shown when 360安全卫士 is running) */}
          {safe360Win && (
            <button
              data-director-id="taskbar.tray.360safe"
              className="w7-tray-icon-btn"
              title="360安全卫士 7.3 - 实时保护中"
              onClick={() => onTaskbarWindowClick(safe360Win.id)}
            >
              <img
                src="/360safe/default/Common/360Safe-16new.png"
                alt="360安全卫士"
                draggable={false}
                style={{ width: 16, height: 16, objectFit: 'contain', display: 'block' }}
              />
            </button>
          )}

          {/* QQ音乐 Tray Icon (only shown while QQ音乐 is open/running) */}
          {qqMusicWin && (
            <button
              data-director-id="taskbar.tray.qqmusic"
              className="w7-tray-icon-btn"
              title="QQ音乐 2010"
              onClick={() => onTaskbarWindowClick(qqMusicWin.id)}
            >
              <img
                src="/qqmusic/skin2010/Common/QQmusic.png"
                alt="QQ音乐"
                draggable={false}
                style={{ width: 17, height: 17, objectFit: 'contain', display: 'block' }}
              />
            </button>
          )}

          {/* REAL Official QQ 2010 Tray Penguin (ONLY shown once QQ is launched/running!) */}
          {qqRunning && (
            <button
              data-director-id="taskbar.tray.qq"
              className={`w7-tray-icon-btn ${qqUnreadTotal > 0 ? 'xp-tray-qq-flash' : ''}`}
              title={!qqLoggedIn ? '点击登录 QQ2010' : undefined}
              onMouseEnter={openMsgListPopup}
              onMouseLeave={scheduleCloseMsgListPopup}
              onClick={() => {
                setShowMsgListPopup(false);
                onQQTrayClick();
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowMsgListPopup(false);
                setShowQQTrayMenu({ x: Math.max(12, window.innerWidth - 186), y: Math.max(20, window.innerHeight - 240) });
              }}
            >
              <QQPenguinIcon size={18} trayMode status={qqLoggedIn ? qqStatus : 'offline'} grayscale={!qqLoggedIn} />
            </button>
          )}

          {/* Network Bars / Red X Disconnected */}
          <button
            data-director-id="taskbar.tray.network"
            className="w7-tray-icon-btn"
            title={networkConnected ? '网络 - Internet 访问' : '未连接 - 宽带网络电缆已拔出'}
            onClick={() => soundEngine.playXpDing()}
          >
            <NetworkTrayIcon size={16} connected={networkConnected} />
          </button>

          {/* Volume Speaker */}
          <button
            className="w7-tray-icon-btn"
            title={`扬声器: ${muted ? '静音' : `${volume}%`}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowVolume((v) => !v);
            }}
          >
            <VolumeIcon muted={muted || volume === 0} size={16} />
          </button>

          {/* Two-Line Windows 7 Clock */}
          <div data-director-id="taskbar.clock" className="w7-clock" title={dateTooltip}>
            <span>{timeStr}</span>
            <span>{dateStr}</span>
          </div>

          {/* Iconic Windows 7 Show Desktop / Aero Peek Glass Bar */}
          <button
            className="w7-aero-peek"
            title="显示桌面 (Aero Peek)"
            onMouseEnter={() => onAeroPeekChange?.(true)}
            onMouseLeave={() => onAeroPeekChange?.(false)}
            onClick={() => {
              onAeroPeekChange?.(false);
              onShowDesktop();
            }}
          />
        </div>
      </div>

      {/* Volume Popup */}
      {showVolume && (
        <div className="xp-volume-popup" onMouseDown={(e) => e.stopPropagation()}>
          <div style={{ fontWeight: 700, color: '#0A246A' }}>扬声器</div>
          <input
            type="range"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setMuted(false);
              setVolume(Number(e.target.value));
            }}
            onMouseUp={() => soundEngine.playXpDing()}
            style={{
              writingMode: 'vertical-lr',
              direction: 'rtl',
              height: 86,
              cursor: 'var(--w7-cur-pointer)',
            }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 3, cursor: 'var(--w7-cur-pointer)' }}>
            <input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} />
            <span>静音</span>
          </label>
        </div>
      )}

      {/* QQ 2010 Tray Status Context Menu */}
      {showQQTrayMenu && (
        <div
          className="qq-status-menu"
          style={{ left: showQQTrayMenu.x, top: showQQTrayMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {statusLabels.map((s) => (
            <div
              key={s.status}
              className="qq-status-menu-item"
              onClick={() => {
                onQQChangeStatus(s.status);
                setShowQQTrayMenu(null);
              }}
            >
              <QQStatusBadge status={s.status} size={12} />
              <span>{s.label}</span>
              {qqLoggedIn && qqStatus === s.status && <span style={{ marginLeft: 'auto' }}>✓</span>}
            </div>
          ))}
          <div style={{ height: 1, background: '#C6DEF5', margin: '3px 0' }} />
          <div
            className="qq-status-menu-item"
            onClick={() => {
              onQQTrayClick();
              setShowQQTrayMenu(null);
            }}
          >
            <span>打开 QQ 2010 主面板</span>
          </div>
          {qqLoggedIn && (
            <div
              data-director-id="taskbar.tray.qq.logout"
              className="qq-status-menu-item"
              onClick={() => {
                onQQSwitchAccount();
                setShowQQTrayMenu(null);
              }}
            >
              <span>退出登录</span>
            </div>
          )}
        </div>
      )}

      {/* Official QQ 2010 Taskbar Tray Hover Message List Popup (layout/AppFramework/MsgListWnd.json!) */}
      {showMsgListPopup && qqLoggedIn && !showQQTrayMenu && (
        <div
          className="qq2010-tray-msglist"
          onMouseEnter={openMsgListPopup}
          onMouseLeave={scheduleCloseMsgListPopup}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="qq2010-tray-msglist-head">
            <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {qqProfile.nickname}({qqProfile.qqNumber})
            </span>
            <button
              type="button"
              className="qq-show-mini-btn"
              title="打开消息盒子"
              onClick={() => {
                setShowMsgListPopup(false);
                onOpenApp('qq-msgbox');
              }}
            >
              <img src="/qq2010/ui/main/Messagebox18.png" alt="消息盒子" />
            </button>
          </div>

          <div className="qq2010-tray-msglist-body">
            {qqUnreadItems.length > 0 ? (
              qqUnreadItems.map((item) => (
                <div
                  key={`${item.type}-${item.id}`}
                  className="qq2010-tray-msglist-item"
                  onClick={() => {
                    setShowMsgListPopup(false);
                    onQQTrayOpenItem(item.type, item.id);
                  }}
                >
                  <div className="qq2010-tray-msglist-avatar">
                    {item.type === 'friend' ? (
                      <QQAvatar avatarId={item.avatarId || 1} avatarUrl={item.avatarUrl} size={22} />
                    ) : (
                      <img src={item.groupIcon || '/qq2010/group/normal_group_40.png'} alt="" style={{ width: 22, height: 22 }} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: '#0B3560', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.name}
                    </div>
                    <div style={{ fontSize: 10, color: '#6E8296', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.lastPreview}
                    </div>
                  </div>
                  <span className="qq-unread-badge">{item.unreadCount}</span>
                </div>
              ))
            ) : (
              <>
                <div
                  className="qq2010-tray-msglist-item"
                  onClick={() => {
                    setShowMsgListPopup(false);
                    onOpenApp('qq-msgbox');
                  }}
                >
                  <img src="/qq2010/ui/main/Messagebox18.png" alt="" style={{ width: 18, height: 18 }} />
                  <span style={{ color: '#0F4D8C', fontSize: 12 }}>打开消息盒子</span>
                </div>
                <div
                  className="qq2010-tray-msglist-item"
                  onClick={() => {
                    setShowMsgListPopup(false);
                    onOpenApp('qq-msgmgr');
                  }}
                >
                  <img src="/qq2010/ui/main/message.png" alt="" style={{ width: 16, height: 16, marginLeft: 1 }} />
                  <span style={{ color: '#0F4D8C', fontSize: 12 }}>消息管理器</span>
                </div>
              </>
            )}
          </div>

          <div className="qq2010-tray-msglist-foot">
            {qqUnreadTotal > 0 ? (
              <>
                <span
                  className="qq-link"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    onQQTrayIgnoreAll();
                    setShowMsgListPopup(false);
                  }}
                >
                  取消闪烁
                </span>
                <span
                  className="qq-link"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    setShowMsgListPopup(false);
                    onOpenApp('qq-msgbox');
                  }}
                >
                  查看全部({qqUnreadTotal})
                </span>
              </>
            ) : (
              <>
                <span style={{ fontSize: 11, color: '#6A839C', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <QQStatusBadge status={qqStatus} size={11} />
                  <span>暂无未读消息</span>
                </span>
                <span
                  className="qq-link"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    setShowMsgListPopup(false);
                    onOpenApp('qq-settings');
                  }}
                >
                  设置
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Windows 7 Taskbar Context Menu (启动任务管理器 / 显示桌面 / 属性) */}
      {showTaskbarMenu && (
        <div
          className="xp-context-menu"
          style={{ left: showTaskbarMenu.x, top: showTaskbarMenu.y, minWidth: 162 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div
            className="xp-context-item"
            onClick={() => {
              onShowDesktop();
              setShowTaskbarMenu(null);
            }}
          >
            <span>显示桌面(S)</span>
          </div>
          <div className="xp-context-sep" />
          <div
            className="xp-context-item bold"
            onClick={() => {
              onOpenApp('task-manager');
              setShowTaskbarMenu(null);
            }}
          >
            <span>启动任务管理器(K)</span>
          </div>
          <div className="xp-context-sep" />
          <div
            className="xp-context-item"
            onClick={() => {
              onOpenApp('display-props');
              setShowTaskbarMenu(null);
            }}
          >
            <span>属性(R)</span>
          </div>
        </div>
      )}

      {/* Official Windows 7 Notification Area Balloon */}
      {balloon && (
        <div className="xp-balloon" data-director-id="desktop.notification" onMouseDown={(e) => e.stopPropagation()}>
          <div className="xp-balloon-row">
            <div className="xp-balloon-icon">
              {balloon.icon === 'qq' ? (
                <QQPenguinIcon size={18} />
              ) : balloon.icon === 'warning' ? (
                <img src="/win7/icons/msgbox/warning.png" alt="" draggable={false} style={{ width: 18, height: 18, display: 'block' }} />
              ) : (
                <img src="/win7/icons/msgbox/info.png" alt="" draggable={false} style={{ width: 18, height: 18, display: 'block' }} />
              )}
            </div>
            <div className="xp-balloon-body">
              <div className="xp-balloon-header">
                <span>{balloon.title}</span>
                <button className="xp-balloon-close" title="关闭" onClick={onDismissBalloon}>
                  ×
                </button>
              </div>
              <div className="xp-balloon-msg">{balloon.message}</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
