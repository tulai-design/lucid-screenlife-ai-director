import React, { useState } from 'react';
import { AeroColorId, ScreensaverId, WallpaperId } from '../../types/os';
import { soundEngine } from '../../utils/sound';

export const WALLPAPER_STYLES: Record<WallpaperId, { label: string; desc: string; css: React.CSSProperties }> = {
  'win7-default': {
    label: 'Windows 7',
    desc: 'Windows 7 默认 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-default.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-landscape': {
    label: '风景',
    desc: '自然风光 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-landscape.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-architecture': {
    label: '建筑',
    desc: '现代建筑 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-architecture.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-nature': {
    label: '自然',
    desc: '自然微距 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-nature.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  bliss: {
    label: '经典蓝天',
    desc: '经典蓝天草地壁纸',
    css: { backgroundImage: 'url(/wallpapers/bliss.jpg)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
};

export const AERO_COLORS: Record<AeroColorId, { label: string; swatch: string; tint: string; inactive: string }> = {
  sky: {
    label: '天空',
    swatch: '#74B2EE',
    tint: 'rgba(116, 178, 238, 0.48)',
    inactive: 'rgba(192, 218, 242, 0.52)',
  },
  twilight: {
    label: '暮光',
    swatch: '#3E6FC8',
    tint: 'rgba(54, 108, 206, 0.52)',
    inactive: 'rgba(160, 188, 232, 0.52)',
  },
  sea: {
    label: '海浪',
    swatch: '#38B8A6',
    tint: 'rgba(52, 184, 166, 0.48)',
    inactive: 'rgba(164, 220, 212, 0.52)',
  },
  leaf: {
    label: '树叶',
    swatch: '#6BB846',
    tint: 'rgba(104, 184, 68, 0.48)',
    inactive: 'rgba(182, 220, 164, 0.52)',
  },
  ruby: {
    label: '红宝石',
    swatch: '#D8526B',
    tint: 'rgba(216, 82, 108, 0.48)',
    inactive: 'rgba(236, 176, 188, 0.52)',
  },
  lavender: {
    label: '薰衣草',
    swatch: '#9B72D6',
    tint: 'rgba(155, 114, 214, 0.48)',
    inactive: 'rgba(206, 188, 236, 0.52)',
  },
  graphite: {
    label: '石墨',
    swatch: '#4C5664',
    tint: 'rgba(66, 76, 90, 0.56)',
    inactive: 'rgba(156, 164, 176, 0.52)',
  },
  frost: {
    label: '霜白',
    swatch: '#D8E6F2',
    tint: 'rgba(216, 230, 242, 0.55)',
    inactive: 'rgba(232, 238, 244, 0.55)',
  },
};

export const SCREENSAVER_OPTIONS: Array<{ id: ScreensaverId; label: string; desc: string }> = [
  { id: 'none', label: '(无)', desc: '不启用屏幕保护程序' },
  { id: 'mystify', label: '变幻线', desc: '彩色发光多边形在纯黑屏幕中流畅变换轨迹' },
  { id: 'ribbons', label: '彩带', desc: '丝滑流光彩带在深邃黑底上交织舞动' },
  { id: 'bubbles', label: '气泡', desc: '透明七彩立体肥皂泡直接漂浮在当前桌面之上' },
  { id: 'text3d', label: '三维文字', desc: '旋转金属质感三维 Windows 7 文字' },
];

interface DisplayPropsProps {
  currentWallpaper: WallpaperId;
  aeroColor: AeroColorId;
  aeroTransparent: boolean;
  screensaver: ScreensaverId;
  screensaverWaitMin: number;
  screensaverText: string;
  onApplyWallpaper: (wp: WallpaperId) => void;
  onChangeAeroColor: (color: AeroColorId) => void;
  onToggleAeroTransparent: (val: boolean) => void;
  onChangeScreensaver: (ss: ScreensaverId) => void;
  onChangeScreensaverWait: (min: number) => void;
  onChangeScreensaverText: (txt: string) => void;
  onPreviewScreensaver: (ss: Exclude<ScreensaverId, 'none'>) => void;
  onClose: () => void;
}

export const DisplayProps: React.FC<DisplayPropsProps> = ({
  currentWallpaper,
  aeroColor,
  aeroTransparent,
  screensaver,
  screensaverWaitMin,
  screensaverText,
  onApplyWallpaper,
  onChangeAeroColor,
  onToggleAeroTransparent,
  onChangeScreensaver,
  onChangeScreensaverWait,
  onChangeScreensaverText,
  onPreviewScreensaver,
  onClose,
}) => {
  const [page, setPage] = useState<'themes' | 'color' | 'screensaver'>('themes');

  const curSsInfo = SCREENSAVER_OPTIONS.find((s) => s.id === screensaver) || SCREENSAVER_OPTIONS[0];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: '#FFFFFF' }}>
      {/* Windows 7 Control Panel Breadcrumb Header */}
      <div
        style={{
          height: 30,
          padding: '0 10px',
          background: 'linear-gradient(180deg, #F5FAFF 0%, #E1EFFB 100%)',
          borderBottom: '1px solid #C2D7EC',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
          color: '#1E395B',
        }}
      >
        <span style={{ color: '#4A6E94' }}>控制面板</span>
        <span>▸</span>
        <span style={{ color: '#4A6E94' }}>外观和个性化</span>
        <span>▸</span>
        <span
          style={{ cursor: 'pointer', color: page === 'themes' ? '#000' : '#0066CC', fontWeight: page === 'themes' ? 700 : 400 }}
          onClick={() => setPage('themes')}
        >
          个性化
        </span>
        {page !== 'themes' && (
          <>
            <span>▸</span>
            <span style={{ fontWeight: 700 }}>{page === 'color' ? '窗口颜色和外观' : '屏幕保护程序设置'}</span>
          </>
        )}
      </div>

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Left Control Panel Task Pane */}
        <div className="w7-explorer-nav" style={{ width: 148, padding: '12px 10px', gap: 6 }}>
          <div className="w7-nav-section" style={{ color: '#003399' }}>个性化主页</div>
          <div
            className="w7-nav-item"
            style={{ fontWeight: page === 'themes' ? 700 : 400, color: '#0066CC' }}
            onClick={() => setPage('themes')}
          >
            Aero 主题与壁纸
          </div>
          <div
            className="w7-nav-item"
            style={{ fontWeight: page === 'color' ? 700 : 400, color: '#0066CC' }}
            onClick={() => setPage('color')}
          >
            更改窗口玻璃颜色
          </div>
          <div
            className="w7-nav-item"
            style={{ fontWeight: page === 'screensaver' ? 700 : 400, color: '#0066CC' }}
            onClick={() => setPage('screensaver')}
          >
            屏幕保护程序
          </div>
        </div>

        {/* Right Main Content */}
        <div style={{ flex: 1, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          {page === 'themes' && (
            <>
              <div>
                <div style={{ fontSize: 16, color: '#003399' }}>更改计算机上的视觉效果和声音</div>
                <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
                  单击主题即可同时更改桌面背景、窗口颜色、声音和屏幕保护程序。
                </div>
              </div>

              <div style={{ fontSize: 12, fontWeight: 700, color: '#1E395B', borderBottom: '1px solid #D8E5F2', paddingBottom: 3 }}>
                Aero 主题 (5)
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {(Object.keys(WALLPAPER_STYLES) as WallpaperId[]).map((key) => {
                  const item = WALLPAPER_STYLES[key];
                  const active = currentWallpaper === key;
                  return (
                    <div
                      key={key}
                      onClick={() => onApplyWallpaper(key)}
                      style={{
                        border: active ? '2px solid #2684E0' : '1px solid #C8D4E2',
                        borderRadius: 4,
                        padding: 5,
                        background: active ? '#EAF5FF' : '#F8FAFC',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div
                        style={{
                          height: 62,
                          borderRadius: 2,
                          border: '1px solid rgba(0,0,0,0.2)',
                          position: 'relative',
                          overflow: 'hidden',
                          ...item.css,
                        }}
                      >
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 9, background: AERO_COLORS[aeroColor].tint }} />
                      </div>
                      <div style={{ fontSize: 12, fontWeight: active ? 700 : 400, color: '#1A3452', textAlign: 'center' }}>
                        {item.label}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Iconic Win7 Bottom 4 Quick Tiles: Desktop Background / Window Color / Sounds / Screen Saver */}
              <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, borderTop: '1px solid #E2EAF2', paddingTop: 10 }}>
                <button type="button" className="w7-pers-tile" onClick={() => setPage('themes')}>
                  <div className="w7-pers-thumb" style={WALLPAPER_STYLES[currentWallpaper].css} />
                  <span>桌面背景</span>
                  <small>{WALLPAPER_STYLES[currentWallpaper].label}</small>
                </button>
                <button type="button" className="w7-pers-tile" onClick={() => setPage('color')}>
                  <div className="w7-pers-thumb" style={{ background: AERO_COLORS[aeroColor].swatch }} />
                  <span>窗口颜色</span>
                  <small>{AERO_COLORS[aeroColor].label}</small>
                </button>
                <button type="button" className="w7-pers-tile" onClick={() => soundEngine.playXpStartup()}>
                  <div className="w7-pers-thumb" style={{ background: 'linear-gradient(135deg, #E2F2FF, #8EC5F5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
                    🔊
                  </div>
                  <span>声音</span>
                  <small>Windows 默认</small>
                </button>
                <button type="button" className="w7-pers-tile" onClick={() => setPage('screensaver')}>
                  <div className="w7-pers-thumb" style={{ background: '#081222', color: '#6BD4FF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>
                    {curSsInfo.label}
                  </div>
                  <span>屏幕保护程序</span>
                  <small>{curSsInfo.label}</small>
                </button>
              </div>
            </>
          )}

          {page === 'color' && (
            <>
              <div>
                <div style={{ fontSize: 16, color: '#003399' }}>更改窗口边框、「开始」菜单和任务栏的颜色</div>
                <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
                  单击下面任意 Aero 玻璃色块，系统窗口与任务栏颜色将实时生效。
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 4 }}>
                {(Object.keys(AERO_COLORS) as AeroColorId[]).map((cid) => {
                  const c = AERO_COLORS[cid];
                  const active = aeroColor === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => onChangeAeroColor(cid)}
                      style={{
                        border: active ? '2px solid #0066CC' : '1px solid #B8C8D8',
                        borderRadius: 4,
                        padding: 6,
                        background: active ? '#EAF5FF' : '#FAFAFA',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: 36,
                          borderRadius: 3,
                          background: `linear-gradient(135deg, rgba(255,255,255,0.5) 0%, ${c.swatch} 55%, rgba(0,0,0,0.18) 100%)`,
                          border: '1px solid rgba(0,0,0,0.22)',
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.8)',
                        }}
                      />
                      <span style={{ fontSize: 12, color: '#1E395B', fontWeight: active ? 700 : 400 }}>{c.label}</span>
                    </button>
                  );
                })}
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginTop: 6 }}>
                <input
                  type="checkbox"
                  checked={aeroTransparent}
                  onChange={(e) => onToggleAeroTransparent(e.target.checked)}
                />
                <span>启用透明效果 (Windows Aero 毛玻璃)</span>
              </label>

              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="xp-btn primary" onClick={() => setPage('themes')}>
                  保存修改
                </button>
              </div>
            </>
          )}

          {page === 'screensaver' && (
            <>
              <div>
                <div style={{ fontSize: 16, color: '#003399' }}>屏幕保护程序设置</div>
                <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
                  选择经典 Windows 7 屏幕保护程序，点击「预览」即可全屏体验，移动鼠标或按任意键退出。
                </div>
              </div>

              {/* Classic Win7 Monitor Preview */}
              <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
                <div
                  style={{
                    width: 196,
                    height: 132,
                    border: '10px solid #2A3442',
                    borderRadius: '8px 8px 4px 4px',
                    background:
                      screensaver === 'bubbles'
                        ? 'linear-gradient(135deg, #1E7AD6 0%, #5EC2FF 100%)'
                        : '#000000',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  {screensaver === 'none' && <span style={{ color: '#666', fontSize: 11 }}>(无)</span>}
                  {screensaver === 'mystify' && (
                    <svg width="160" height="100" viewBox="0 0 160 100">
                      <polygon points="15,20 140,12 125,86 28,74" fill="none" stroke="#36D1FF" strokeWidth="1.6" />
                      <polygon points="22,26 132,18 118,80 34,68" fill="none" stroke="#FF58D8" strokeWidth="1.3" opacity="0.7" />
                      <polygon points="30,34 124,24 110,72 42,60" fill="none" stroke="#85FF7A" strokeWidth="1" opacity="0.5" />
                    </svg>
                  )}
                  {screensaver === 'ribbons' && (
                    <svg width="160" height="100" viewBox="0 0 160 100">
                      <path d="M10 80 Q60 10 150 65" fill="none" stroke="#FF5484" strokeWidth="4" strokeLinecap="round" />
                      <path d="M15 25 Q85 95 152 20" fill="none" stroke="#35D6FF" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
                      <path d="M25 90 Q90 35 140 85" fill="none" stroke="#A4FF54" strokeWidth="3.5" strokeLinecap="round" opacity="0.8" />
                    </svg>
                  )}
                  {screensaver === 'bubbles' && (
                    <svg width="160" height="100" viewBox="0 0 160 100">
                      <circle cx="46" cy="44" r="22" fill="rgba(255,255,255,0.22)" stroke="#FFF" strokeWidth="1.4" />
                      <circle cx="112" cy="58" r="26" fill="rgba(255,200,255,0.22)" stroke="#D8F8FF" strokeWidth="1.4" />
                      <circle cx="88" cy="26" r="14" fill="rgba(200,255,255,0.25)" stroke="#FFF" strokeWidth="1.2" />
                    </svg>
                  )}
                  {screensaver === 'text3d' && (
                    <span style={{ color: '#6BD4FF', fontWeight: 700, fontSize: 18, textShadow: '2px 2px 0 #134E8C' }}>
                      {screensaverText || 'Windows 7'}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ border: '1px solid #D0D7E0', borderRadius: 3, padding: 12, background: '#F9FBFE', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label style={{ width: 92 }}>屏幕保护程序:</label>
                  <select
                    className="w7-select"
                    style={{ width: 150 }}
                    value={screensaver}
                    onChange={(e) => onChangeScreensaver(e.target.value as ScreensaverId)}
                  >
                    {SCREENSAVER_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="xp-btn primary"
                    disabled={screensaver === 'none'}
                    onClick={() => screensaver !== 'none' && onPreviewScreensaver(screensaver)}
                  >
                    预览(V)
                  </button>
                </div>

                {screensaver === 'text3d' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label style={{ width: 92 }}>自定义文字:</label>
                    <input
                      className="qq-input"
                      style={{ width: 180, flex: 'none' }}
                      value={screensaverText}
                      onChange={(e) => onChangeScreensaverText(e.target.value)}
                      maxLength={18}
                    />
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label style={{ width: 92 }}>等待(W):</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="qq-input"
                    style={{ width: 58, flex: 'none' }}
                    value={screensaverWaitMin}
                    onChange={(e) => onChangeScreensaverWait(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                  />
                  <span>分钟 (无操作自动启动)</span>
                </div>

                <div style={{ fontSize: 11, color: '#5A7188' }}>{curSsInfo.desc}</div>
              </div>

              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="xp-btn primary" onClick={onClose}>
                  确定
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
