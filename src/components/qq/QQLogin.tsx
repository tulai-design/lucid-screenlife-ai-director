import React, { useEffect, useRef, useState } from 'react';
import { QQStatus } from '../../types/qq';
import { QQPenguinIcon, QQStatusBadge } from '../icons/QQIcons';
import { soundEngine } from '../../utils/sound';

interface QQLoginProps {
  defaultQQ: string;
  mode: 'mini' | 'std';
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

const SAVED_ACCOUNTS = ['88482010', '520131488', '314237862'];

// Authentic QQ 2010 Crystal-Blue Glowing Penguin + Twin Luminous Orbital Silk Ribbons (Image 2)
const QQ2010LoginingArtwork: React.FC = () => (
  <svg width="204" height="122" viewBox="0 0 204 122" style={{ display: 'block', overflow: 'visible' }}>
    <defs>
      <radialGradient id="qq2010-orb-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(165, 224, 255, 0.58)" />
        <stop offset="65%" stopColor="rgba(135, 206, 252, 0.16)" />
        <stop offset="100%" stopColor="rgba(135, 206, 252, 0)" />
      </radialGradient>
      <linearGradient id="qq2010-rib-back" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="rgba(76, 162, 232, 0)" />
        <stop offset="22%" stopColor="rgba(96, 178, 240, 0.62)" />
        <stop offset="52%" stopColor="rgba(176, 228, 255, 0.85)" />
        <stop offset="82%" stopColor="rgba(105, 165, 238, 0.68)" />
        <stop offset="100%" stopColor="rgba(95, 145, 228, 0)" />
      </linearGradient>
      <linearGradient id="qq2010-rib-front" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="rgba(85, 178, 238, 0)" />
        <stop offset="18%" stopColor="rgba(74, 176, 232, 0.72)" />
        <stop offset="48%" stopColor="rgba(182, 234, 255, 0.92)" />
        <stop offset="78%" stopColor="rgba(122, 164, 238, 0.75)" />
        <stop offset="100%" stopColor="rgba(122, 164, 238, 0)" />
      </linearGradient>
      <linearGradient id="qq2010-peng-body" x1="25%" y1="5%" x2="72%" y2="95%">
        <stop offset="0%" stopColor="#F5FCFF" />
        <stop offset="26%" stopColor="#B8E7FC" />
        <stop offset="64%" stopColor="#66C5F2" />
        <stop offset="100%" stopColor="#D7F2FF" />
      </linearGradient>
      <radialGradient id="qq2010-peng-shine" cx="38%" cy="22%" r="52%">
        <stop offset="0%" stopColor="rgba(255, 255, 255, 0.95)" />
        <stop offset="55%" stopColor="rgba(225, 248, 255, 0.42)" />
        <stop offset="100%" stopColor="rgba(130, 212, 248, 0)" />
      </radialGradient>
      <linearGradient id="qq2010-peng-feet" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#DFF4FF" />
        <stop offset="100%" stopColor="#F8FDFF" />
      </linearGradient>
      <filter id="qq2010-soft-blur" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="1.4" />
      </filter>
    </defs>

    {/* Ambient soft ice-blue aura behind penguin */}
    <ellipse cx="102" cy="64" rx="76" ry="38" fill="url(#qq2010-orb-glow)" />

    {/* Back Orbital Silk Ribbon (sweeps behind penguin shoulders) */}
    <g className="qq2010-orbital-ribbon-b" filter="url(#qq2010-soft-blur)">
      <path
        d="M 16 74 C 44 38, 152 30, 190 54 C 154 44, 52 54, 16 74 Z"
        fill="url(#qq2010-rib-back)"
      />
      <path
        d="M 24 66 C 58 46, 142 38, 184 58"
        fill="none"
        stroke="rgba(155, 216, 255, 0.72)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>

    {/* Translucent Crystal-Blue QQ Penguin Silhouette */}
    <g className="qq2010-crystal-penguin">
      {/* Subtle drop shadow under feet */}
      <ellipse cx="102" cy="100" rx="26" ry="4.5" fill="rgba(76, 148, 204, 0.22)" />

      {/* Penguin body + flippers silhouette matching Image 2 */}
      <path
        d="M 102 22
           C 85 22, 77 35, 76 50
           C 72 56, 67 65, 69 73
           C 70 78, 75 79, 78 76
           C 80 84, 86 90, 94 92
           L 110 92
           C 118 90, 124 84, 126 76
           C 129 79, 134 78, 135 73
           C 137 65, 132 56, 128 50
           C 127 35, 119 22, 102 22 Z"
        fill="url(#qq2010-peng-body)"
        stroke="#88C8EC"
        strokeWidth="1.2"
      />

      {/* Inner glossy highlight dome */}
      <ellipse cx="97" cy="44" rx="19" ry="22" fill="url(#qq2010-peng-shine)" />

      {/* Left & Right translucent webbed feet */}
      <ellipse cx="90" cy="94" rx="11.5" ry="6.2" fill="url(#qq2010-peng-feet)" stroke="#8EC9EC" strokeWidth="1.1" />
      <ellipse cx="114" cy="94" rx="11.5" ry="6.2" fill="url(#qq2010-peng-feet)" stroke="#8EC9EC" strokeWidth="1.1" />
    </g>

    {/* Front Flowing Orbital Silk Ribbon (sweeps diagonally across lower waist) */}
    <g className="qq2010-orbital-ribbon-a">
      <path
        d="M 12 52 C 56 88, 148 86, 192 52 C 154 96, 54 100, 12 52 Z"
        fill="url(#qq2010-rib-front)"
        filter="url(#qq2010-soft-blur)"
      />
      <path
        d="M 18 58 C 60 88, 146 86, 186 58"
        fill="none"
        stroke="rgba(255, 255, 255, 0.85)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M 14 55 C 52 94, 150 94, 190 55"
        fill="none"
        stroke="rgba(82, 168, 232, 0.68)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

export const QQLogin: React.FC<QQLoginProps> = ({
  defaultQQ,
  onLoggingInChange,
  onLoginSuccess,
}) => {
  const [qqNum, setQqNum] = useState(defaultQQ);
  const [password, setPassword] = useState('20100808');
  const [rememberPwd, setRememberPwd] = useState(true);
  const [autoLogin, setAutoLogin] = useState(false);
  const [loginStatus, setLoginStatus] = useState<QQStatus>('online');
  const [showStatusDrop, setShowStatusDrop] = useState(false);
  const [showAcctDrop, setShowAcctDrop] = useState(false);
  const [showVkb, setShowVkb] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [tip, setTip] = useState('');

  const loginTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (loginTimerRef.current) window.clearTimeout(loginTimerRef.current);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qqNum.trim()) {
      setTip('请输入QQ帐号');
      soundEngine.playXpError();
      return;
    }
    setTip('');
    setShowVkb(false);
    setShowStatusDrop(false);
    setShowAcctDrop(false);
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

  // ==================== IMAGE 2: Authentic QQ 2010 Vertical "正在登录" Panel (250x561, NO banner!) ====================
  if (loggingIn) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 72,
          position: 'relative',
          userSelect: 'none',
        }}
      >
        <QQ2010LoginingArtwork />

        <div
          style={{
            marginTop: 14,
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

  // ==================== IMAGE 3: Authentic QQ 2010 Login Window (354x314, sysCaption=1) ====================
  return (
    <form
      onSubmit={handleSubmit}
      onClick={() => {
        setShowStatusDrop(false);
        setShowAcctDrop(false);
      }}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        border: '1px solid #96C1E3',
        borderRadius: 2,
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #EAF5FE 0%, #E3F2FD 78%, #DCEFFB 100%)',
        position: 'relative',
      }}
    >
      {/* Complete Uncropped Official 2010 Expo Banner (334x64) */}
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

      {/* Form Area matching Image 3 spacing & proportions */}
      <div
        style={{
          padding: '14px 12px 10px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* Row 1: 帐号: [Penguin + Input + Dropdown] 注册新帐号 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, position: 'relative' }}>
          <label style={{ width: 34, textAlign: 'right', color: '#111111', fontSize: 12 }}>帐号:</label>
          <div className="qq-login-input-wrap">
            <div style={{ paddingLeft: 3, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <QQPenguinIcon size={17} />
            </div>
            <input
              data-director-id="qq.login.account"
              className="qq-login-input-field"
              value={qqNum}
              onChange={(e) => setQqNum(e.target.value)}
              placeholder="<请输入帐号>"
            />
            <button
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
          </div>

          {showAcctDrop && (
            <div
              className="qq-status-menu"
              style={{ position: 'absolute', left: 41, top: 24, width: 184, zIndex: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              {SAVED_ACCOUNTS.map((acct) => (
                <div
                  key={acct}
                  className="qq-status-menu-item"
                  onClick={() => {
                    setQqNum(acct);
                    setShowAcctDrop(false);
                  }}
                >
                  <QQPenguinIcon size={14} />
                  <span>{acct}</span>
                </div>
              ))}
            </div>
          )}

          <span className="qq-link" style={{ fontSize: 12, color: '#0066CC' }} onClick={handleApplyNumber}>
            注册新帐号
          </span>
        </div>

        {/* Row 2: 密码: [SoftKeyboard + Password Input] 找回密码 */}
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
            <input
              data-director-id="qq.login.password"
              type="password"
              className="qq-login-input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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

        {/* Row 3: 状态: [绿勾 ▾]  [ ] 记住密码  [ ] 自动登录 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 1, position: 'relative' }}>
          <span style={{ width: 34, textAlign: 'right', color: '#111111', fontSize: 12 }}>状态:</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowStatusDrop((v) => !v);
              setShowAcctDrop(false);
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
            <input type="checkbox" checked={autoLogin} onChange={(e) => setAutoLogin(e.target.checked)} />
            <span>自动登录</span>
          </label>
        </div>

        {/* Row 4: Left [设置]   Right [登录] (Image 3 exact alignment!) */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <button
            type="button"
            className="qq2010-aio-btn"
            style={{ width: 68, height: 23, minWidth: 68, padding: 0 }}
            onClick={() => setTip('当前已使用默认 TCP/UDP 网络配置')}
          >
            设置
          </button>

          <button
            data-director-id="qq.login.submit"
            type="submit"
            className="qq2010-aio-btn is-default-focus"
            style={{ width: 68, height: 23, minWidth: 68, padding: 0 }}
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
            top: 138,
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

      {/* Bottom Security Tip Bar (Image 3 exact official shield_info36.png + copy!) */}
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
    </form>
  );
};
