import React, { useEffect, useRef, useState } from 'react';
import { SystemPhase } from '../../types/os';
import { MyComputerIcon, WindowsFlagIcon, XpUserAvatar } from '../icons/XpIcons';
import { soundEngine } from '../../utils/sound';

interface BootScreenProps {
  phase: SystemPhase;
  username?: string;
  userAvatarUrl?: string;
  initialBootSubPhase?: 'bios' | 'video';
  bootNonce?: number;
  onEnterWelcome: () => void;
  onLoginDesktop: () => void;
  onPowerOn: () => void;
}

const BIOS_LINES = [
  'Award Modular BIOS v6.00PG, An Energy Star Ally',
  'Copyright (C) 1984-2010, Award Software, Inc.',
  '',
  'CPU : Intel(R) Core(TM)2 Duo CPU E7500 @ 2.93GHz',
  'Speed : 2.93 GHz',
  '',
  'Memory Testing : 2097152K OK',
  '',
  'Detecting IDE Primary Master   ... WDC WD3200AAKS-00VSA0',
  'Detecting IDE Primary Slave    ... None',
  'Detecting IDE Secondary Master ... HL-DT-ST DVD-RAM GH22NS',
  'Detecting IDE Secondary Slave  ... None',
  '',
  'Verifying DMI Pool Data ........',
  'Boot from Hard Disk ...',
];

export const BootScreen: React.FC<BootScreenProps> = ({
  phase,
  username = 'Administrator',
  userAvatarUrl,
  initialBootSubPhase = 'bios',
  bootNonce = 0,
  onEnterWelcome,
  onLoginDesktop,
  onPowerOn,
}) => {
  const [bootSubPhase, setBootSubPhase] = useState<'bios' | 'video'>(initialBootSubPhase);
  const [biosLineCount, setBiosLineCount] = useState(1);
  const [loggingIn, setLoggingIn] = useState(false);
  const [welcomeFadingOut, setWelcomeFadingOut] = useState(false);
  const [password, setPassword] = useState('');
  const [switchMode, setSwitchMode] = useState(false);
  const [showPowerMenu, setShowPowerMenu] = useState(false);
  const onEnterWelcomeRef = useRef(onEnterWelcome);
  onEnterWelcomeRef.current = onEnterWelcome;
  const onLoginDesktopRef = useRef(onLoginDesktop);
  onLoginDesktopRef.current = onLoginDesktop;
  const loginTimersRef = useRef<number[]>([]);

  const clearLoginTimers = () => {
    loginTimersRef.current.forEach((t) => window.clearTimeout(t));
    loginTimersRef.current = [];
  };

  useEffect(() => {
    clearLoginTimers();
    if (phase === 'boot') {
      setBootSubPhase(initialBootSubPhase);
      setBiosLineCount(1);
      if (initialBootSubPhase === 'video') {
        const fallbackTimer = window.setTimeout(() => {
          onEnterWelcomeRef.current();
        }, 7200);
        return () => window.clearTimeout(fallbackTimer);
      }
      const lineInterval = window.setInterval(() => {
        setBiosLineCount((prev) => {
          if (prev >= BIOS_LINES.length) {
            window.clearInterval(lineInterval);
            return prev;
          }
          return prev + 1;
        });
      }, 110);
      const toVideoTimer = window.setTimeout(() => {
        setBootSubPhase('video');
      }, 2400);
      const fallbackTimer = window.setTimeout(() => {
        onEnterWelcomeRef.current();
      }, 9500);
      return () => {
        window.clearInterval(lineInterval);
        window.clearTimeout(toVideoTimer);
        window.clearTimeout(fallbackTimer);
      };
    }
    if (phase === 'welcome') {
      setLoggingIn(false);
      setWelcomeFadingOut(false);
      setPassword('');
      setSwitchMode(false);
      setShowPowerMenu(false);
    }
    return () => {
      clearLoginTimers();
    };
  }, [phase, initialBootSubPhase, bootNonce]);

  const handleLoginSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    // Authentic 2010 Windows 7 login pacing: spinner rotates ~2.3s, startup chord swells near handoff, brief DWM fade
    const t1 = window.setTimeout(() => {
      soundEngine.playXpStartup();
    }, 1250);
    const t2 = window.setTimeout(() => {
      setWelcomeFadingOut(true);
    }, 2250);
    const t3 = window.setTimeout(() => {
      onLoginDesktopRef.current();
    }, 2520);
    loginTimersRef.current = [t1, t2, t3];
  };

  // Stage 1: BIOS POST Loading -> Stage 2: Exact 640x480 Centered Windows 7 Boot Video
  if (phase === 'boot') {
    if (bootSubPhase === 'bios') {
      return (
        <div data-director-id="boot.bios" className="w7-bios-screen" onClick={() => setBootSubPhase('video')}>
          <div className="w7-bios-lines">
            {BIOS_LINES.slice(0, biosLineCount).map((line, idx) => (
              <div key={idx}>{line || '\u00A0'}</div>
            ))}
            <span className="w7-bios-cursor">_</span>
          </div>
          <div className="w7-bios-footer">
            Press DEL to enter SETUP, F8 for Boot Menu
          </div>
          <button
            className="w7-boot-skip-hint"
            onClick={(e) => {
              e.stopPropagation();
              onEnterWelcome();
            }}
          >
            跳过 &gt;
          </button>
        </div>
      );
    }

    return (
      <div data-director-id="boot.video" className="w7-boot-screen" onClick={onEnterWelcome}>
        <video
          className="w7-boot-video"
          src="/win7/boot.mp4"
          autoPlay={!window.__LUCID_OFFLINE_STAGE__}
          muted
          playsInline
          onEnded={onEnterWelcome}
        />
        <button
          className="w7-boot-skip-hint"
          onClick={(e) => {
            e.stopPropagation();
            onEnterWelcome();
          }}
        >
          跳过 &gt;
        </button>
      </div>
    );
  }

  // 1:1 Official Windows 7 Ultimate Logon Screen (matching uploaded screenshot!)
  if (phase === 'welcome') {
    return (
      <div
        className="w7-logon-screen"
        style={{
          opacity: welcomeFadingOut ? 0 : 1,
          transition: 'opacity 260ms ease',
        }}
        onClick={() => setShowPowerMenu(false)}
      >
        {/* Authentic Sweeping Light Ribbons & Right-Side Botanical Sprig */}
        <svg className="w7-logon-bg-decor" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="w7-arc-white" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
              <stop offset="55%" stopColor="rgba(210,244,255,0.22)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <linearGradient id="w7-vine" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(116, 224, 130, 0.1)" />
              <stop offset="50%" stopColor="rgba(130, 232, 118, 0.55)" />
              <stop offset="100%" stopColor="rgba(180, 250, 170, 0.35)" />
            </linearGradient>
          </defs>
          {/* Sweeping white glass arcs from top-left and top-center */}
          <path d="M-40 120 Q320 260 660 360 T1320 680" fill="none" stroke="url(#w7-arc-white)" strokeWidth="2.5" />
          <path d="M620 -20 Q740 240 960 440 T1310 740" fill="none" stroke="url(#w7-arc-white)" strokeWidth="2" opacity="0.65" />
          <path d="M120 480 Q540 420 980 540 T1320 650" fill="none" stroke="rgba(155, 240, 255, 0.25)" strokeWidth="1.8" />
          {/* Delicate green vine & leaves on right-center (signature Win7 Logon artwork!) */}
          <path d="M740 385 Q960 420 1120 530 Q1200 585 1295 660" fill="none" stroke="url(#w7-vine)" strokeWidth="2.2" />
          <g transform="translate(1078 446) rotate(-18)" opacity="0.72">
            <path d="M0 0 Q12 -14 26 -10 Q14 4 0 0 Z" fill="#9EE85A" />
            <path d="M4 4 Q20 -4 30 6 Q16 14 4 4 Z" fill="#80DC48" />
            <path d="M-2 6 Q-14 -8 -4 -22 Q6 -8 -2 6 Z" fill="#A9ED68" />
            {/* Tiny glowing white bird/sparkle accent */}
            <path d="M42 -8 Q50 -16 58 -10 Q51 -4 42 -8 Z" fill="rgba(255,255,255,0.88)" />
          </g>
        </svg>

        {/* Center User Avatar + Password Input + Round Aero Arrow + Switch User */}
        <div className="w7-logon-center">
          {switchMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <div
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'var(--w7-cur-pointer)' }}
                onClick={() => setSwitchMode(false)}
              >
                <div className="w7-logon-avatar-frame">
                  <div className="w7-logon-avatar-inner">
                    <XpUserAvatar size={110} src={userAvatarUrl} />
                  </div>
                </div>
                <div className="w7-logon-username">{username}</div>
                <div style={{ fontSize: 11, color: '#D4EEFF', marginTop: 2 }}>已锁定 · 点击输入密码登录</div>
              </div>
            </div>
          ) : (
            <>
              <div
                data-director-id="win7.welcome.avatar"
                className="w7-logon-avatar-frame"
                onClick={() => handleLoginSubmit()}
                title="点击直接登录"
              >
                <div className="w7-logon-avatar-inner">
                  <XpUserAvatar size={110} src={userAvatarUrl} />
                </div>
              </div>

              <div className="w7-logon-username">{username}</div>

              {loggingIn ? (
                <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 10, fontSize: 16 }}>
                  <div className="w7-logon-spinner" />
                  <span style={{ textShadow: '0 1px 4px rgba(0,24,64,0.75)' }}>欢迎</span>
                </div>
              ) : (
                <>
                  <div className="w7-logon-pwd-row">
                    <textarea
                      data-director-id="win7.welcome.password"
                      rows={1}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      className="w7-logon-pwd-input"
                      placeholder="密码"
                      value={password}
                      onChange={(e) => setPassword(e.target.value.replace(/[\r\n]/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleLoginSubmit();
                        }
                      }}
                      style={
                        {
                          resize: 'none',
                          overflow: 'hidden',
                          whiteSpace: 'nowrap',
                          lineHeight: '22px',
                          paddingTop: 1,
                          paddingBottom: 1,
                          WebkitTextSecurity: 'disc',
                        } as React.CSSProperties
                      }
                      autoFocus
                    />
                    <button
                      data-director-id="win7.welcome.submit"
                      type="button"
                      className="w7-logon-go-btn"
                      title="登录 Windows 7"
                      onClick={() => handleLoginSubmit()}
                    >
                      <svg width="14" height="14" viewBox="0 0 14 14" style={{ display: 'block' }}>
                        <path
                          d="M2.5 7 H10.5 M7.2 3.5 L10.8 7 L7.2 10.5"
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="w7-logon-switch-btn"
                    onClick={() => setSwitchMode(true)}
                  >
                    切换用户
                  </button>
                </>
              )}
            </>
          )}
        </div>

        {/* Bottom-Left Ease of Access Glass Button */}
        <button
          type="button"
          className="w7-logon-ease-btn"
          title="轻松访问"
          onClick={() => soundEngine.playXpDing()}
        >
          <svg width="18" height="18" viewBox="0 0 20 20">
            <circle cx="10" cy="10" r="7.5" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="3.2 2" />
            <circle cx="10" cy="10" r="3.5" fill="none" stroke="#BFE8FF" strokeWidth="1.3" />
            <circle cx="10" cy="10" r="1.4" fill="#FFFFFF" />
          </svg>
        </button>

        {/* Bottom-Center Official Windows 7 Ultimate Brand */}
        <div className="w7-logon-brand">
          <WindowsFlagIcon size={32} />
          <div style={{ display: 'flex', alignItems: 'baseline', color: '#FFFFFF' }}>
            <span style={{ fontSize: 27, fontWeight: 600, letterSpacing: -0.5 }}>Windows</span>
            <span style={{ fontSize: 9, verticalAlign: 'super', marginRight: 2 }}>®</span>
            <span style={{ fontSize: 28, fontWeight: 300, marginRight: 7 }}>7</span>
            <span style={{ fontSize: 19, fontWeight: 300, color: '#E2F2FF' }}>旗舰版</span>
          </div>
        </div>

        {/* Bottom-Right Split Glossy Red Power Button + Menu */}
        <div className="w7-logon-power" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="w7-logon-power-btn"
            title="关机"
            onClick={onPowerOn}
          >
            <svg width="14" height="14" viewBox="0 0 16 16">
              <path d="M5 3.6 A5.5 5.5 0 1 0 11 3.6" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="8" y1="1.8" x2="8" y2="7.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            className="w7-logon-power-arrow"
            title="更多关机选项"
            onClick={() => setShowPowerMenu((v) => !v)}
          >
            ▾
          </button>
        </div>

        {showPowerMenu && (
          <div
            className="xp-context-menu"
            style={{ right: 26, bottom: 52, minWidth: 120 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="xp-context-item" onClick={() => { setShowPowerMenu(false); setSwitchMode(true); }}>
              切换用户
            </div>
            <div className="xp-context-item" onClick={() => { setShowPowerMenu(false); onPowerOn(); }}>
              重新启动
            </div>
            <div className="xp-context-sep" />
            <div className="xp-context-item" onClick={() => { setShowPowerMenu(false); onPowerOn(); }}>
              关机
            </div>
          </div>
        )}
      </div>
    );
  }

  if (phase === 'shutdown') {
    return (
      <div className="w7-logon-screen" style={{ gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 20 }}>
          <div className="w7-logon-spinner" />
          <span>正在关机...</span>
        </div>
        <div className="w7-logon-brand">
          <WindowsFlagIcon size={28} />
          <span>Windows <b>7</b></span>
        </div>
      </div>
    );
  }

  if (phase === 'off') {
    return (
      <div
        className="w7-boot-screen"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, cursor: 'var(--w7-cur-default)' }}
      >
        <div style={{ color: '#A8C8EC', fontSize: 16 }}>计算机已关闭</div>
        <button
          className="w7-glass-btn"
          style={{ height: 34, padding: '0 24px', fontSize: 13 }}
          onClick={onPowerOn}
        >
          ⏻ 按下电源键开机 (Windows 7)
        </button>
      </div>
    );
  }

  return null;
};

type ShutdownAction = 'shutdown' | 'restart' | 'sleep' | 'hibernate' | 'logoff';

const SHUTDOWN_OPTIONS: Array<{ value: ShutdownAction; label: string; desc: string }> = [
  {
    value: 'shutdown',
    label: '关机',
    desc: '关闭所有应用程序并关闭计算机。',
  },
  {
    value: 'restart',
    label: '重新启动',
    desc: '关闭所有应用程序，关闭计算机，然后重新启动计算机。',
  },
  {
    value: 'sleep',
    label: '睡眠',
    desc: '使计算机保持开启状态但降低耗电量，并将会话保存在内存中以便快速恢复工作。',
  },
  {
    value: 'hibernate',
    label: '休眠',
    desc: '保存会话并关闭计算机。当您再次打开计算机时，Windows 会恢复您的会话。',
  },
  {
    value: 'logoff',
    label: '注销',
    desc: '关闭所有程序并注销当前用户。',
  },
];

interface TurnOffDialogProps {
  onCancel: () => void;
  onStandby: () => void;
  onTurnOff: () => void;
  onRestart: () => void;
}

// 1:1 Official Windows 7 "Shut Down Windows" Dialog (matching uploaded reference screenshot!)
export const TurnOffDialog: React.FC<TurnOffDialogProps> = ({
  onCancel,
  onStandby,
  onTurnOff,
  onRestart,
}) => {
  const [action, setAction] = useState<ShutdownAction>('shutdown');
  const [showHelpTip, setShowHelpTip] = useState(false);

  const selected = SHUTDOWN_OPTIONS.find((o) => o.value === action) || SHUTDOWN_OPTIONS[0];

  const handleConfirm = () => {
    if (action === 'shutdown' || action === 'hibernate') {
      onTurnOff();
    } else if (action === 'restart') {
      onRestart();
    } else {
      onStandby();
    }
  };

  return (
    <div className="xp-shutdown-overlay" onClick={onCancel}>
      <div className="w7-shutdown-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Aero Title Bar: Clean "关闭 Windows" title */}
        <div className="w7-titlebar" style={{ height: 28, paddingLeft: 4 }}>
          <div className="w7-titlebar-left">
            <span className="w7-titlebar-text">关闭 Windows</span>
          </div>
        </div>

        {/* Classic #F0F0F0 Windows 7 Dialog Body */}
        <div
          style={{
            background: '#F0F0F0',
            border: '1px solid rgba(20, 48, 82, 0.65)',
            boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.55)',
            padding: '18px 22px 14px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* Official Centered Windows 7 Flag + Wordmark Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, paddingTop: 2 }}>
            <WindowsFlagIcon size={40} />
            <div style={{ display: 'flex', alignItems: 'baseline', fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif", color: '#000' }}>
              <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.6 }}>Windows</span>
              <span style={{ fontSize: 10, verticalAlign: 'super', marginRight: 3 }}>®</span>
              <span style={{ fontSize: 32, fontWeight: 300, marginRight: 8 }}>7</span>
              <span style={{ fontSize: 22, fontWeight: 300, color: '#222' }}>旗舰版</span>
            </div>
          </div>

          {/* Middle Row: Computer Icon + Dropdown + Dynamic Description */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, paddingLeft: 4 }}>
            <div style={{ paddingTop: 6, flexShrink: 0 }}>
              <MyComputerIcon size={38} />
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ fontSize: 12, color: '#000' }}>
                您希望计算机做什么(<u>W</u>)?
              </label>

              <select
                className="w7-select"
                value={action}
                onChange={(e) => setAction(e.target.value as ShutdownAction)}
              >
                {SHUTDOWN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div style={{ fontSize: 12, color: '#111', lineHeight: 1.45, minHeight: 34 }}>
                {selected.desc}
              </div>

              {showHelpTip && (
                <div style={{ fontSize: 11, color: '#1B5390', background: '#E6F2FD', border: '1px solid #A8CEF2', padding: '5px 8px', borderRadius: 2 }}>
                  提示：您可以选择“关机”、“重新启动”、“睡眠”、“休眠”或“注销”，然后单击“确定”执行对应操作。
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Right Official 3-Button Row: 确定 / 取消 / 帮助(H) */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
            <button data-director-id="turnoff.confirm" className="xp-btn primary" style={{ minWidth: 76 }} onClick={handleConfirm}>
              确定
            </button>
            <button className="xp-btn" style={{ minWidth: 76 }} onClick={onCancel}>
              取消
            </button>
            <button className="xp-btn" style={{ minWidth: 76 }} onClick={() => setShowHelpTip((v) => !v)}>
              帮助(<u>H</u>)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
