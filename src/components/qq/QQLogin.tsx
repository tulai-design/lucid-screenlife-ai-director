import React, { useState } from 'react';
import { QQStatus } from '../../types/qq';
import { QQStatusBadge } from '../icons/QQIcons';
import { soundEngine } from '../../utils/sound';

interface QQLoginProps {
  defaultQQ: string;
  mode: 'mini' | 'std';
  onToggleMode: (nextMode: 'mini' | 'std') => void;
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

export const QQLogin: React.FC<QQLoginProps> = ({
  defaultQQ,
  mode,
  onToggleMode,
  onLoginSuccess,
  onCancel,
}) => {
  const [qqNum, setQqNum] = useState(defaultQQ);
  const [password, setPassword] = useState('20100808');
  const [rememberPwd, setRememberPwd] = useState(true);
  const [autoLogin, setAutoLogin] = useState(false);
  const [loginStatus, setLoginStatus] = useState<QQStatus>('online');
  const [showStatusDrop, setShowStatusDrop] = useState(false);
  const [showVkb, setShowVkb] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginStage, setLoginStage] = useState('');
  const [tip, setTip] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qqNum.trim()) {
      setTip('请输入帐号');
      soundEngine.playXpError();
      return;
    }
    setTip('');
    setLoggingIn(true);
    setLoginStage('正在连接腾讯服务器...');

    setTimeout(() => setLoginStage('正在验证帐号和密码...'), 420);
    setTimeout(() => setLoginStage('正在登录 QQ2010...'), 850);
    setTimeout(() => {
      soundEngine.playQQLogin();
      onLoginSuccess(qqNum.trim(), loginStatus);
    }, 1250);
  };

  const handleApplyNumber = () => {
    const rand = String(Math.floor(10000000 + Math.random() * 89999999));
    setQqNum(rand);
    setTip(`已为您申请新帐号: ${rand}`);
    soundEngine.playXpDing();
  };

  if (loggingIn) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          background: 'linear-gradient(180deg, #DCF0FF 0%, #EFF8FF 70%, #D5EBFC 100%)',
          borderRadius: '0 0 5px 5px',
        }}
      >
        <div
          style={{
            height: mode === 'std' ? 89 : 64,
            margin: mode === 'std' ? '0' : '0 4px',
            backgroundImage: `url(${mode === 'std' ? '/qq2010/ui/login/holiday_normal.png' : '/qq2010/ui/login/banner.png'})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <img src="/qq2010/ui/login/Logining.gif" alt="正在登录" style={{ width: 64, height: 64, objectFit: 'contain' }} />
          <div style={{ color: '#0B3E75', fontWeight: 700, fontSize: 12 }}>{qqNum}</div>
          <div style={{ color: '#396FA6', fontSize: 11 }}>{loginStage}</div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 4 }}>
            <button
              type="button"
              className="qq2010-login-big-btn"
              onClick={() => setLoggingIn(false)}
            >
              取 消
            </button>
            <img src="/qq2010/ui/login/LoginBtn_Sip.png" alt="" style={{ width: 94, height: 12, marginTop: -2 }} />
          </div>
        </div>
      </div>
    );
  }

  // ==================== StdLoginPanel (Exact 250x561 from LoginPanel.json) ====================
  if (mode === 'std') {
    return (
      <form
        onSubmit={handleSubmit}
        onClick={() => setShowStatusDrop(false)}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          background: 'linear-gradient(180deg, #DDF0FF 0%, #F1F8FF 55%, #D8EEFF 100%)',
          borderRadius: '0 0 5px 5px',
          position: 'relative',
        }}
      >
        {/* BannerImage: size=[258, 89] */}
        <div
          style={{
            width: '100%',
            height: 89,
            backgroundImage: 'url(/qq2010/ui/login/holiday_normal.png)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            borderBottom: '1px solid #FFFFFF',
          }}
        />
        {/* Holiday_backward_ImageStatic shadow */}
        <div style={{ height: 12, background: 'linear-gradient(180deg, #B4E5F9 0%, transparent 100%)' }} />

        {/* Centered 206px AccountInfo_Gp */}
        <div style={{ width: 206, margin: '26px auto 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 12, color: '#0A3B70' }}>帐号:</div>
          <input
            className="qq-input"
            style={{ width: 206, height: 26 }}
            value={qqNum}
            onChange={(e) => setQqNum(e.target.value)}
            placeholder="<请输入帐号>"
            list="qq-presets"
          />
          <div style={{ fontSize: 12, color: '#0A3B70', marginTop: 8 }}>密码:</div>
          {/* PwdBoder_Frame: size=[206, 26], SoftKeyboard_Btn at [5, 4] inside left */}
          <div className="qq2010-pwd-box" style={{ width: 206, height: 26 }}>
            <button
              type="button"
              className="qq2010-kb-btn"
              title="软键盘输入"
              onClick={() => setShowVkb((v) => !v)}
            >
              <img src="/qq2010/ui/login/keyboard.png" alt="软键盘" style={{ width: 17, height: 17 }} />
            </button>
            <input
              type="password"
              className="qq2010-pwd-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {/* Help_Ckeck_Gp */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, position: 'relative' }}>
            <span style={{ color: '#0A3B70' }}>状态:</span>
            <button
              type="button"
              className="qq2010-status-picker-btn"
              onClick={(e) => {
                e.stopPropagation();
                setShowStatusDrop((v) => !v);
              }}
            >
              <QQStatusBadge status={loginStatus} size={13} />
              <span style={{ fontSize: 9, color: '#2B6299' }}>▾</span>
            </button>
            {showStatusDrop && (
              <div className="qq-status-menu" style={{ position: 'absolute', left: 36, top: 24 }}>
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

          <label style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 6, color: '#0A3B70', cursor: 'var(--w7-cur-pointer)' }}>
            <input type="checkbox" checked={rememberPwd} onChange={(e) => setRememberPwd(e.target.checked)} />
            记住密码
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2, color: '#0A3B70', cursor: 'var(--w7-cur-pointer)' }}>
            <input type="checkbox" checked={autoLogin} onChange={(e) => setAutoLogin(e.target.checked)} />
            自动登录
          </label>

          {/* Login_In_Gp: 78x30 Login_Btn + 94x12 LoginBtn_Sip.png */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 26 }}>
            <button type="submit" className="qq2010-login-big-btn">
              登 录
            </button>
            <img src="/qq2010/ui/login/LoginBtn_Sip.png" alt="" style={{ width: 94, height: 12, marginTop: -2 }} />
          </div>

          {tip && <div style={{ fontSize: 11, color: '#0E5BB0', textAlign: 'center', marginTop: 4 }}>{tip}</div>}
        </div>

        {/* Bottom Assistant_Frame: height=100px, exact 4 icon-links from LoginPanel.json */}
        <div
          style={{
            marginTop: 'auto',
            height: 100,
            padding: '8px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            borderTop: '1px solid #C6E1F7',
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
          <div className="qq2010-assist-link" onClick={() => setTip('QQ医生体检: 您的账号环境安全')}>
            <img src="/qq2010/ui/login/QQDr.png" alt="" style={{ width: 15, height: 15 }} />
            <span>安全检查</span>
          </div>
          <div className="qq2010-assist-link" onClick={() => onToggleMode('mini')}>
            <img src="/qq2010/ui/login/netsetting.png" alt="" style={{ width: 15, height: 15 }} />
            <span>切换迷你登录框</span>
          </div>
        </div>
      </form>
    );
  }

  // ==================== MiniLoginPanel (Exact 344x219 from LoginPanel.json & LoginPanelPreview_Mini.bmp) ====================
  return (
    <form
      onSubmit={handleSubmit}
      onClick={() => setShowStatusDrop(false)}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        background: 'linear-gradient(180deg, #DCF0FF 0%, #EEF7FF 80%, #D9EEFF 100%)',
        borderRadius: '0 0 5px 5px',
        position: 'relative',
      }}
    >
      {/* BannerFrame: size=[334, 64] centered */}
      <div
        style={{
          height: 64,
          margin: '0 4px',
          backgroundImage: 'url(/qq2010/ui/login/banner.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderBottom: '1px solid #96C8EE',
        }}
      />

      {/* Exact MiniLoginPanel Input Grid: size=[324, 72], marginTop=9 */}
      <div style={{ padding: '11px 10px 0 10px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        {/* Row 1: 帐号: [188x26] 注册新帐号 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ width: 42, textAlign: 'right', color: '#0A3B70' }}>帐号:</label>
          <input
            className="qq-input"
            style={{ width: 188, flex: 'none', height: 25 }}
            value={qqNum}
            onChange={(e) => setQqNum(e.target.value)}
            placeholder="<请输入帐号>"
            list="qq-presets"
          />
          <datalist id="qq-presets">
            <option value="88482010" />
            <option value="520131488" />
            <option value="20100501" />
          </datalist>
          <span className="qq-link" onClick={handleApplyNumber}>
            注册新帐号
          </span>
        </div>

        {/* Row 2: 密码: [188x26 with SoftKeyboard_Btn at left:5, top:4] 取回密码 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ width: 42, textAlign: 'right', color: '#0A3B70' }}>密码:</label>
          <div className="qq2010-pwd-box" style={{ width: 188, height: 25 }}>
            <button
              type="button"
              className="qq2010-kb-btn"
              title="软键盘输入"
              onClick={() => setShowVkb((v) => !v)}
            >
              <img src="/qq2010/ui/login/keyboard.png" alt="软键盘" style={{ width: 16, height: 16 }} />
            </button>
            <input
              type="password"
              className="qq2010-pwd-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <span
            className="qq-link"
            onClick={() => {
              if (!password) setPassword('20100808');
              setTip('请前往安全中心找回密码');
            }}
          >
            取回密码
          </span>
        </div>

        {/* Row 3: 状态: [32x22] [x]记住密码 [ ]自动登录 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 24, position: 'relative' }}>
          <span style={{ width: 42, textAlign: 'right', color: '#0A3B70' }}>状态:</span>
          <button
            type="button"
            className="qq2010-status-picker-btn"
            onClick={(e) => {
              e.stopPropagation();
              setShowStatusDrop((v) => !v);
            }}
          >
            <QQStatusBadge status={loginStatus} size={13} />
            <span style={{ fontSize: 9, color: '#2B6299' }}>▾</span>
          </button>

          {showStatusDrop && (
            <div className="qq-status-menu" style={{ position: 'absolute', left: 48, top: 24 }}>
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

          <label style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 8, color: '#0A3B70', cursor: 'var(--w7-cur-pointer)' }}>
            <input type="checkbox" checked={rememberPwd} onChange={(e) => setRememberPwd(e.target.checked)} />
            记住密码
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 6, color: '#0A3B70', cursor: 'var(--w7-cur-pointer)' }}>
            <input type="checkbox" checked={autoLogin} onChange={(e) => setAutoLogin(e.target.checked)} />
            自动登录
          </label>
        </div>
      </div>

      {showVkb && (
        <div
          style={{
            position: 'absolute',
            left: 56,
            top: 132,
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
            style={{ minWidth: 38, height: 20, padding: '0 4px' }}
            onClick={() => setShowVkb(false)}
          >
            关闭
          </button>
        </div>
      )}

      {tip && <div style={{ fontSize: 11, color: '#0E5BB0', padding: '2px 14px 0' }}>{tip}</div>}

      {/* Bottom Bar: height=34px, left 设置(69x21) + 大登录框 toggle, right 登录(69x21) */}
      <div
        style={{
          marginTop: 'auto',
          height: 34,
          padding: '0 8px',
          background: 'linear-gradient(180deg, #D2E9FC 0%, #BEDEF8 100%)',
          borderTop: '1px solid #B0D2EF',
          borderRadius: '0 0 5px 5px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className="qq2010-aio-btn"
            style={{ width: 69, height: 22, minWidth: 69, padding: 0 }}
            onClick={() => onToggleMode('std')}
            title="切换 QQ 2010 标准大登录框"
          >
            设置
          </button>
          <span
            className="qq-link"
            style={{ fontSize: 11 }}
            onClick={() => onToggleMode('std')}
            title="切换为 250x561 标准竖版登录框"
          >
            竖版登录
          </span>
        </div>

        <button
          data-director-id="qq.login.submit"
          type="submit"
          className="qq2010-aio-btn is-default-focus"
          style={{ width: 69, height: 22, minWidth: 69, padding: 0 }}
        >
          登 录
        </button>
      </div>
    </form>
  );
};
