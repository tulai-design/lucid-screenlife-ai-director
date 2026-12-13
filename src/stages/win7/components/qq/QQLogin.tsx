import React, { useEffect, useRef, useState } from 'react';
import { QQStatus } from '../../types/qq';
import { QQPenguinIcon, QQStatusBadge } from '../icons/QQIcons';
import { soundEngine } from '../../utils/sound';

export interface SavedQQAccount {
  qqNumber: string;
  password?: string;
  nickname?: string;
}

interface QQLoginProps {
  defaultQQ: string;
  defaultPassword?: string;
  savedAccounts?: SavedQQAccount[];
  mode: 'mini' | 'std';
  autoLoginEnabled?: boolean;
  onAutoLoginChange?: (v: boolean) => void;
  onRememberAccount?: (acct: SavedQQAccount) => void;
  onToggleMode: (nextMode: 'mini' | 'std') => void;
  onLoggingInChange?: (loggingIn: boolean) => void;
  onLoginSuccess: (qqNumber: string, status: QQStatus) => void;
  onCancel: () => void;
}

const STATUS_ITEMS: Array<{ status: QQStatus; label: string }> = [
  { status: 'online', label: '我在线上' },
  { status: 'qme', label: 'Q我吧' },
  { status: 'away', label: '离开' },
  { status: 'busy', label: '忙碌' },
  { status: 'dnd', label: '请勿打扰' },
  { status: 'invisible', label: '隐身' },
];

const DEFAULT_SAVED_ACCOUNTS: SavedQQAccount[] = [
  { qqNumber: '88482010', password: '20100808' },
  { qqNumber: '520131488', password: '20100808' },
  { qqNumber: '314237862', password: '20100808' },
];

export const QQLogin: React.FC<QQLoginProps> = ({
  defaultQQ,
  defaultPassword = '20100808',
  savedAccounts = DEFAULT_SAVED_ACCOUNTS,
  mode,
  autoLoginEnabled = false,
  onAutoLoginChange,
  onRememberAccount,
  onToggleMode,
  onLoggingInChange,
  onLoginSuccess,
}) => {
  const [qqNum, setQqNum] = useState(defaultQQ);
  const [password, setPassword] = useState(defaultPassword);
  const [rememberPwd, setRememberPwd] = useState(Boolean(defaultPassword));
  const [autoLogin, setAutoLogin] = useState(autoLoginEnabled);
  const [loginStatus, setLoginStatus] = useState<QQStatus>('online');
  const [showStatusDrop, setShowStatusDrop] = useState(false);
  const [showAcctDrop, setShowAcctDrop] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showVkb, setShowVkb] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [tip, setTip] = useState('');

  const loginTimerRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    setQqNum(defaultQQ);
  }, [defaultQQ]);

  useEffect(() => {
    setPassword(defaultPassword);
    setRememberPwd(Boolean(defaultPassword));
  }, [defaultPassword]);

  const handleSelectSavedAccount = (acct: SavedQQAccount) => {
    setQqNum(acct.qqNumber);
    if (acct.password) {
      setPassword(acct.password);
      setRememberPwd(true);
    } else {
      setPassword('');
      setRememberPwd(false);
    }
    setShowAcctDrop(false);
  };

  useEffect(() => {
    setAutoLogin(autoLoginEnabled);
  }, [autoLoginEnabled]);

  useEffect(() => {
    if (autoLoginEnabled && !autoSubmittedRef.current && qqNum.trim()) {
      autoSubmittedRef.current = true;
      const t = window.setTimeout(() => {
        if (rememberPwd && qqNum.trim()) {
      onRememberAccount?.({ qqNumber: qqNum.trim(), password });
    }
    setLoggingIn(true);
        onLoggingInChange?.(true);
        loginTimerRef.current = window.setTimeout(() => {
          soundEngine.playQQLogin();
          onLoginSuccess(qqNum.trim(), loginStatus);
        }, 1500);
      }, 450);
      return () => window.clearTimeout(t);
    }
  }, [autoLoginEnabled, qqNum, loginStatus, onLoggingInChange, onLoginSuccess]);

  useEffect(() => {
    return () => {
      if (loginTimerRef.current) window.clearTimeout(loginTimerRef.current);
    };
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!qqNum.trim()) {
      setTip('请输入QQ帐号');
      soundEngine.playXpError();
      return;
    }
    setTip('');
    setShowVkb(false);
    setShowStatusDrop(false);
    setShowAcctDrop(false);
    setShowSettingsMenu(false);
    if (rememberPwd && qqNum.trim()) {
      onRememberAccount?.({ qqNumber: qqNum.trim(), password });
    }
    setLoggingIn(true);
    onLoggingInChange?.(true);

    loginTimerRef.current = window.setTimeout(() => {
      soundEngine.playQQLogin();
      onLoginSuccess(qqNum.trim(), loginStatus);
    }, 1500);
  };

  const handleCancelLogin = () => {
    if (loginTimerRef.current) {
      window.clearTimeout(loginTimerRef.current);
      loginTimerRef.current = null;
    }
    setLoggingIn(false);
    onLoggingInChange?.(false);
  };

  const handleApplyNumber = () => {
    const rand = String(Math.floor(10000000 + Math.random() * 89999999));
    setQqNum(rand);
    setTip(`已为您生成新帐号：${rand}`);
    soundEngine.playXpDing();
  };

  // ==================== OFFICIAL LOGINING PANEL (Logining_Control + unpacked Logining.gif over LoginPanel_window_windowBkg.png) ====================
  if (loggingIn) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 68,
          position: 'relative',
          userSelect: 'none',
        }}
      >
        {/* Official unpacked Res/LoginPanel/Logining.gif (102x102, outer pixel #D6EEFF matches LoginPanel_window_windowBkg.png 100%) */}
        <img
          src="/qq2010/ui/login/Logining.gif"
          alt="正在登录"
          draggable={false}
          style={{ width: 102, height: 102, display: 'block' }}
        />

        <div
          style={{
            marginTop: 18,
            fontSize: 12,
            color: '#222222',
            fontFamily: "'Segoe UI', Tahoma, sans-serif",
            letterSpacing: 0.2,
          }}
        >
          {qqNum}
        </div>
        <div
          style={{
            marginTop: 3,
            fontSize: 13,
            color: '#111111',
            fontFamily: "'Microsoft YaHei', 'SimSun', sans-serif",
          }}
        >
          正在登录
        </div>

        <button
          type="button"
          className="qq2010-aio-btn is-default-focus"
          style={{
            marginTop: 42,
            width: 74,
            height: 24,
            minWidth: 74,
          }}
          onClick={handleCancelLogin}
        >
          取消
        </button>
      </div>
    );
  }

  // ==================== OFFICIAL StdLoginPanel (250x561 vertical login using unpacked assets) ====================
  if (mode === 'std') {
    return (
      <div
        onClick={() => {
          setShowStatusDrop(false);
          setShowAcctDrop(false);
        }}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
        }}
      >
        {/* Official unpacked Res/LoginPanel/holiday_normal.bmp -> holiday_normal.png (256x89) */}
        <img
          src="/qq2010/ui/login/holiday_normal.png"
          alt="QQ2010"
          draggable={false}
          style={{
            width: 'calc(100% - 4px)',
            height: 89,
            margin: '0 2px',
            objectFit: 'cover',
            display: 'block',
            borderBottom: '1px solid #FFFFFF',
          }}
        />
        <div style={{ height: 10, background: 'linear-gradient(180deg, rgba(180,229,249,0.55) 0%, transparent 100%)' }} />

        {/* Centered 206px AccountInfo_Gp from LoginPanel.json */}
        <div style={{ width: 206, margin: '22px auto 0', display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ fontSize: 12, color: '#0A3B70' }}>帐号:</div>
          <div className="qq-login-input-wrap" style={{ width: 206, height: 26, position: 'relative' }}>
            <div style={{ paddingLeft: 4, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <QQPenguinIcon size={17} />
            </div>
            <textarea
              data-director-id="qq.login.account"
              rows={1}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              className="qq-login-input-field"
              value={qqNum}
              onChange={(e) => setQqNum(e.target.value.replace(/[\r\n]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="<请输入帐号>"
              style={{ resize: 'none', overflow: 'hidden', whiteSpace: 'nowrap', lineHeight: '22px' }}
            />
            <button
              data-director-id="qq.login.acct-drop"
              type="button"
              title="选择历史帐号"
              onClick={(e) => {
                e.stopPropagation();
                setShowAcctDrop((v) => !v);
                setShowStatusDrop(false);
              }}
              style={{
                width: 18,
                height: '100%',
                border: 'none',
                background: 'transparent',
                color: '#1969B0',
                fontSize: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                cursor: 'var(--w7-cur-default)',
              }}
            >
              ▾
            </button>
            {showAcctDrop && (
              <div
                className="qq-status-menu"
                style={{ position: 'absolute', left: 0, top: 25, width: 206, zIndex: 40 }}
                onClick={(e) => e.stopPropagation()}
              >
                {savedAccounts.map((acct) => (
                  <div
                    key={acct.qqNumber}
                    data-director-id={`qq.login.acct:${acct.qqNumber}`}
                    className="qq-status-menu-item"
                    onClick={() => handleSelectSavedAccount(acct)}
                  >
                    <QQPenguinIcon size={14} />
                    <span>{acct.qqNumber}</span>
                    {acct.nickname && (
                      <span style={{ marginLeft: 'auto', fontSize: 11, color: '#6E859C' }}>
                        {acct.nickname}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ fontSize: 12, color: '#0A3B70', marginTop: 6 }}>密码:</div>
          <div className="qq-login-input-wrap" style={{ width: 206, height: 26 }}>
            <button
              type="button"
              title="打开软键盘"
              onClick={() => setShowVkb((v) => !v)}
              style={{
                width: 24,
                height: '100%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                cursor: 'var(--w7-cur-pointer)',
                flexShrink: 0,
              }}
            >
              <img src="/qq2010/ui/login/keyboard.png" alt="软键盘" style={{ width: 17, height: 17 }} />
            </button>
            <textarea
              data-director-id="qq.login.password"
              rows={1}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              className="qq-login-input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value.replace(/[\r\n]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              style={
                {
                  resize: 'none',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  lineHeight: '22px',
                  WebkitTextSecurity: 'disc',
                } as React.CSSProperties
              }
            />
          </div>

          {/* Status & Checkboxes */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, position: 'relative' }}>
            <span style={{ color: '#0A3B70' }}>状态:</span>
            <button
              type="button"
              className="qq2010-status-picker-btn"
              onClick={(e) => {
                e.stopPropagation();
                setShowStatusDrop((v) => !v);
                setShowAcctDrop(false);
              }}
            >
              <QQStatusBadge status={loginStatus} size={13} />
              <span style={{ fontSize: 9, color: '#2B6299' }}>▾</span>
            </button>
            {showStatusDrop && (
              <div className="qq-status-menu" style={{ position: 'absolute', left: 36, top: 24, zIndex: 40 }}>
                {STATUS_ITEMS.map((item) => (
                  <div
                    key={item.status}
                    className="qq-status-menu-item"
                    onClick={() => {
                      setLoginStatus(item.status);
                      setShowStatusDrop(false);
                    }}
                  >
                    <QQStatusBadge status={item.status} size={12} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, color: '#0A3B70', cursor: 'var(--w7-cur-default)' }}>
            <input type="checkbox" checked={rememberPwd} onChange={(e) => setRememberPwd(e.target.checked)} />
            <span>记住密码</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#0A3B70', cursor: 'var(--w7-cur-default)' }}>
            <input
              type="checkbox"
              checked={autoLogin}
              onChange={(e) => {
                setAutoLogin(e.target.checked);
                onAutoLoginChange?.(e.target.checked);
              }}
            />
            <span>自动登录</span>
          </label>

          {/* Official login_btn_normal/focus + LoginBtn_Sip.png */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 22 }}>
            <button
              data-director-id="qq.login.submit"
              type="button"
              className="qq2010-login-big-btn"
              onClick={() => handleSubmit()}
            >
              登 录
            </button>
            <img src="/qq2010/ui/login/LoginBtn_Sip.png" alt="" draggable={false} style={{ width: 94, height: 12, marginTop: -2 }} />
          </div>

          {tip && <div style={{ fontSize: 11, color: '#0E5BB0', textAlign: 'center', marginTop: 4 }}>{tip}</div>}
        </div>

        {/* Bottom Assistant_Frame: official 4 icon-links from LoginPanel.json */}
        <div
          style={{
            marginTop: 'auto',
            height: 104,
            padding: '8px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            borderTop: '1px solid #B7D9F2',
          }}
        >
          <div className="qq2010-assist-link" onClick={handleApplyNumber}>
            <img src="/qq2010/ui/login/newid.png" alt="" style={{ width: 15, height: 15 }} />
            <span>注册新帐号</span>
          </div>
          <div className="qq2010-assist-link" onClick={() => { if (!password) setPassword('20100808'); setTip('请前往安全中心找回密码'); }}>
            <img src="/qq2010/ui/login/password.png" alt="" style={{ width: 15, height: 15 }} />
            <span>取回密码</span>
          </div>
          <div className="qq2010-assist-link" onClick={() => setTip('QQ安全保护组件已开启，当前环境安全')}>
            <img src="/qq2010/ui/login/QQDr.png" alt="" style={{ width: 15, height: 15 }} />
            <span>安全检查</span>
          </div>
          <div className="qq2010-assist-link" onClick={() => onToggleMode('mini')}>
            <img src="/qq2010/ui/login/netsetting.png" alt="" style={{ width: 15, height: 15 }} />
            <span>切换迷你登录框</span>
          </div>
        </div>
      </div>
    );
  }

  // ==================== OFFICIAL MiniLoginPanel (Image 3 inside REAL Windows 7 Aero Glass window!) ====================
  return (
    <div
      onClick={() => {
        setShowStatusDrop(false);
        setShowAcctDrop(false);
        setShowSettingsMenu(false);
      }}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundImage: 'url(/qq2010/ui/login/MiniLoginPanel_WinBkg.png)',
        backgroundSize: '100% 100%',
        backgroundColor: '#E8F4FD',
        position: 'relative',
      }}
    >
      {/* Official unpacked MiniLoginPanel_DefaultBanner.bmp -> png (334x64) */}
      <img
        src="/qq2010/ui/login/MiniLoginPanel_DefaultBanner.png"
        alt="QQ2010 在线精彩 生活更精彩"
        draggable={false}
        style={{
          width: '100%',
          height: 66,
          objectFit: 'fill',
          display: 'block',
          flexShrink: 0,
        }}
      />

      {/* Form Area matching Image 3 */}
      <div
        style={{
          padding: '13px 12px 9px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* Row 1: 帐号 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, position: 'relative' }}>
          <label style={{ width: 34, textAlign: 'right', color: '#111111', fontSize: 12 }}>帐号:</label>
          <div className="qq-login-input-wrap">
            <div style={{ paddingLeft: 3, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <QQPenguinIcon size={17} />
            </div>
            <textarea
              data-director-id="qq.login.account"
              rows={1}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              className="qq-login-input-field"
              value={qqNum}
              onChange={(e) => setQqNum(e.target.value.replace(/[\r\n]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="<请输入帐号>"
              style={{ resize: 'none', overflow: 'hidden', whiteSpace: 'nowrap', lineHeight: '22px' }}
            />
            <button
              data-director-id="qq.login.acct-drop"
              type="button"
              title="选择历史帐号"
              onClick={(e) => {
                e.stopPropagation();
                setShowAcctDrop((v) => !v);
                setShowStatusDrop(false);
                setShowSettingsMenu(false);
              }}
              style={{
                width: 18,
                height: '100%',
                border: 'none',
                background: 'transparent',
                color: '#1969B0',
                fontSize: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                cursor: 'var(--w7-cur-default)',
              }}
            >
              ▾
            </button>
          </div>

          {showAcctDrop && (
            <div
              className="qq-status-menu"
              style={{ position: 'absolute', left: 41, top: 24, width: 184, zIndex: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              {savedAccounts.map((acct) => (
                <div
                  key={acct.qqNumber}
                  data-director-id={`qq.login.acct:${acct.qqNumber}`}
                  className="qq-status-menu-item"
                  onClick={() => handleSelectSavedAccount(acct)}
                >
                  <QQPenguinIcon size={14} />
                  <span>{acct.qqNumber}</span>
                  {acct.nickname && (
                    <span style={{ marginLeft: 'auto', fontSize: 11, color: '#6E859C' }}>
                      {acct.nickname}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <span className="qq-link" style={{ fontSize: 12, color: '#0066CC' }} onClick={handleApplyNumber}>
            注册新帐号
          </span>
        </div>

        {/* Row 2: 密码 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <label style={{ width: 34, textAlign: 'right', color: '#111111', fontSize: 12 }}>密码:</label>
          <div className="qq-login-input-wrap">
            <button
              type="button"
              title="打开软键盘"
              onClick={() => setShowVkb((v) => !v)}
              style={{
                width: 22,
                height: '100%',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                cursor: 'var(--w7-cur-pointer)',
                flexShrink: 0,
              }}
            >
              <img src="/qq2010/ui/login/keyboard.png" alt="软键盘" style={{ width: 16, height: 16 }} />
            </button>
            <textarea
              data-director-id="qq.login.password"
              rows={1}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              className="qq-login-input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value.replace(/[\r\n]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              style={
                {
                  resize: 'none',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  lineHeight: '22px',
                  WebkitTextSecurity: 'disc',
                } as React.CSSProperties
              }
            />
          </div>
          <span
            className="qq-link"
            style={{ fontSize: 12, color: '#0066CC' }}
            onClick={() => {
              if (!password) setPassword('20100808');
              setTip('请前往安全中心找回密码');
            }}
          >
            找回密码
          </span>
        </div>

        {/* Row 3: 状态 / 记住密码 / 自动登录 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 1, position: 'relative' }}>
          <span style={{ width: 34, textAlign: 'right', color: '#111111', fontSize: 12 }}>状态:</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowStatusDrop((v) => !v);
              setShowAcctDrop(false);
              setShowSettingsMenu(false);
            }}
            style={{
              height: 20,
              padding: '0 4px',
              border: '1px solid transparent',
              borderRadius: 2,
              background: 'transparent',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              cursor: 'var(--w7-cur-default)',
            }}
          >
            <QQStatusBadge status={loginStatus} size={13} />
            <span style={{ fontSize: 9, color: '#1E5B94' }}>▾</span>
          </button>

          {showStatusDrop && (
            <div className="qq-status-menu" style={{ position: 'absolute', left: 40, top: 22, zIndex: 40 }}>
              {STATUS_ITEMS.map((item) => (
                <div
                  key={item.status}
                  className="qq-status-menu-item"
                  onClick={() => {
                    setLoginStatus(item.status);
                    setShowStatusDrop(false);
                  }}
                >
                  <QQStatusBadge status={item.status} size={12} />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          )}

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, color: '#111111', fontSize: 12, cursor: 'var(--w7-cur-default)' }}>
            <input type="checkbox" checked={rememberPwd} onChange={(e) => setRememberPwd(e.target.checked)} />
            <span>记住密码</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 10, color: '#111111', fontSize: 12, cursor: 'var(--w7-cur-default)' }}>
            <input
              type="checkbox"
              checked={autoLogin}
              onChange={(e) => {
                setAutoLogin(e.target.checked);
                onAutoLoginChange?.(e.target.checked);
              }}
            />
            <span>自动登录</span>
          </label>
        </div>

        {/* Row 4: Left [设置] (with switch to StdLoginPanel!)   Right [登录] */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, position: 'relative' }}>
          <button
            type="button"
            className="qq2010-aio-btn"
            style={{ width: 68, height: 23, minWidth: 68, padding: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              setShowSettingsMenu((v) => !v);
            }}
          >
            设置
          </button>

          {showSettingsMenu && (
            <div
              className="qq-status-menu"
              style={{ position: 'absolute', left: 0, bottom: 26, width: 146, zIndex: 45 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="qq-status-menu-item"
                onClick={() => {
                  setShowSettingsMenu(false);
                  onToggleMode('std');
                }}
              >
                <img src="/qq2010/ui/login/netsetting.png" alt="" style={{ width: 14, height: 14 }} />
                <span>切换竖版登录界面</span>
              </div>
              <div
                className="qq-status-menu-item"
                onClick={() => {
                  setShowSettingsMenu(false);
                  setTip('当前使用默认 TCP/UDP 网络配置');
                }}
              >
                <span>网络代理设置...</span>
              </div>
            </div>
          )}

          <button
            data-director-id="qq.login.submit"
            type="button"
            className="qq2010-aio-btn is-default-focus"
            style={{ width: 68, height: 23, minWidth: 68, padding: 0 }}
            onClick={() => handleSubmit()}
          >
            登录
          </button>
        </div>
      </div>

      {/* Soft Keyboard Popover */}
      {showVkb && (
        <div
          style={{
            position: 'absolute',
            left: 54,
            top: 136,
            background: '#F5FAFF',
            border: '1px solid #6BA6D9',
            boxShadow: '0 3px 10px rgba(0,30,70,0.28)',
            padding: 5,
            borderRadius: 3,
            display: 'flex',
            flexWrap: 'wrap',
            width: 210,
            gap: 3,
            zIndex: 30,
          }}
        >
          {'1234567890'.split('').map((d) => (
            <button
              key={d}
              type="button"
              className="qq-btn"
              style={{ minWidth: 24, height: 20, padding: 0 }}
              onClick={() => setPassword((p) => p + d)}
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            className="qq-btn"
            style={{ minWidth: 42, height: 20, padding: '0 4px' }}
            onClick={() => setPassword((p) => p.slice(0, -1))}
          >
            退格
          </button>
          <button
            type="button"
            className="qq-btn"
            style={{ minWidth: 42, height: 20, padding: '0 4px' }}
            onClick={() => setShowVkb(false)}
          >
            关闭
          </button>
        </div>
      )}

      {/* Bottom Security Tip Bar (official shield_info36.png) */}
      <div
        style={{
          marginTop: 'auto',
          borderTop: '1px solid #C6DDF0',
          padding: '8px 14px 9px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: 'linear-gradient(180deg, #E5F3FC 0%, #D9EEFB 100%)',
        }}
      >
        <img
          src="/qq2010/ui/login/shield_info36.png"
          alt="安全保护"
          draggable={false}
          style={{ width: 32, height: 32, flexShrink: 0 }}
        />
        <div style={{ fontSize: 11.5, lineHeight: 1.5, color: '#222222' }}>
          {tip ? (
            <span style={{ color: '#0A56A8' }}>{tip}</span>
          ) : (
            <>
              您知道吗？QQ特有安全组件可防止木马窃取密码，有效保护QQ帐号安全。
              <span
                className="qq-link"
                style={{ color: '#0066CC', textDecoration: 'underline', marginLeft: 3 }}
                onClick={() => setTip('QQ安全保护组件已开启，当前登录环境安全。')}
              >
                查看详情
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
