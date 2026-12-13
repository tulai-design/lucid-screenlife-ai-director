import React, { useState } from 'react';
import { AeroColorId, AppId, ScreensaverId, WallpaperId } from '../../types/os';
import { DisplayPropsIcon } from '../icons/XpIcons';

export const WALLPAPER_STYLES: Record<WallpaperId, { label: string; desc: string; css: React.CSSProperties }> = {
  'win7-default': {
    label: 'Windows 7',
    desc: 'Windows 7 默认 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-default.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-architecture': {
    label: 'Architecture',
    desc: '现代建筑 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-architecture.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-landscape': {
    label: 'Landscape',
    desc: '自然风光 Aero 主题',
    css: { backgroundImage: 'url(/wallpapers/win7-landscape.webp)', backgroundSize: 'cover', backgroundPosition: 'center' },
  },
  'win7-nature': {
    label: 'Nature',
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
    label: '默认',
    swatch: '#9ECDF6',
    tint: 'rgba(116, 178, 238, 0.48)',
    inactive: 'rgba(192, 218, 242, 0.52)',
  },
  twilight: {
    label: '暮光',
    swatch: '#5A85C8',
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
    swatch: '#A784C8',
    tint: 'rgba(155, 114, 214, 0.48)',
    inactive: 'rgba(206, 188, 236, 0.52)',
  },
  graphite: {
    label: '石墨',
    swatch: '#9AA4AE',
    tint: 'rgba(84, 96, 112, 0.54)',
    inactive: 'rgba(168, 176, 186, 0.52)',
  },
  frost: {
    label: '霜白',
    swatch: '#D8E6F2',
    tint: 'rgba(216, 230, 242, 0.55)',
    inactive: 'rgba(232, 238, 244, 0.55)',
  },
};

export const SCREENSAVER_OPTIONS: Array<{ id: ScreensaverId; label: string; desc: string }> = [
  { id: 'none', label: '无', desc: '不启用屏幕保护程序' },
  { id: 'bubbles', label: '气泡', desc: '透明七彩立体肥皂泡直接漂浮在当前桌面之上' },
  { id: 'ribbons', label: '彩带', desc: '丝滑流光彩带在深邃黑底上交织舞动' },
  { id: 'mystify', label: '变幻线', desc: '彩色发光多边形在纯黑屏幕中流畅变换轨迹' },
  { id: 'text3d', label: '三维文字', desc: '旋转金属质感三维 Windows 7 文字' },
];

const AERO_THEMES: Array<{ id: string; label: string; wp: WallpaperId; color: AeroColorId; chipBg: string }> = [
  { id: 'aero-win7', label: 'Windows 7', wp: 'win7-default', color: 'sky', chipBg: 'rgba(170, 210, 248, 0.72)' },
  { id: 'aero-arch', label: 'Architecture', wp: 'win7-architecture', color: 'twilight', chipBg: 'rgba(118, 152, 208, 0.72)' },
  { id: 'aero-land', label: 'Landscape', wp: 'win7-landscape', color: 'graphite', chipBg: 'rgba(176, 178, 182, 0.74)' },
  { id: 'aero-nat', label: 'Nature', wp: 'win7-nature', color: 'lavender', chipBg: 'rgba(182, 148, 202, 0.72)' },
];

const BASIC_THEMES: Array<{
  id: string;
  label: string;
  wp: WallpaperId;
  color: AeroColorId;
  transparent: boolean;
  wallBg?: string;
  barBg: string;
  winBg: string;
  lineColor: string;
}> = [
  { id: 'basic-7', label: 'Windows 7 Basic', wp: 'win7-default', color: 'sky', transparent: false, barBg: '#B9D1EA', winBg: '#EAEFF5', lineColor: '#000' },
  { id: 'classic', label: 'Windows Classic', wp: 'bliss', color: 'twilight', transparent: false, wallBg: '#3A6EA5', barBg: '#0A54B5', winBg: '#FFFFFF', lineColor: '#000' },
  { id: 'hc-black', label: '高对比度黑色', wp: 'win7-default', color: 'graphite', transparent: false, wallBg: '#000000', barBg: '#800080', winBg: '#000000', lineColor: '#FFFFFF' },
  { id: 'hc-white', label: '高对比度白色', wp: 'win7-default', color: 'frost', transparent: false, wallBg: '#FFFFFF', barBg: '#000000', winBg: '#FFFFFF', lineColor: '#000' },
];

const SoundPianoTileIcon = () => (
  <svg width="42" height="36" viewBox="0 0 42 36" style={{ display: 'block' }}>
    {/* Blue musical notes above mini keyboard matching Win7 Personalization Sound tile */}
    <path d="M13 13 V5 L21 3 V11" fill="none" stroke="#2D7DD2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <ellipse cx="11" cy="13.5" rx="3" ry="2.2" fill="#2D7DD2" />
    <ellipse cx="19" cy="11.5" rx="3" ry="2.2" fill="#2D7DD2" />
    <path d="M29 14 V6 L34 8" fill="none" stroke="#4DA6F5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <ellipse cx="27" cy="14.5" rx="2.8" ry="2.1" fill="#4DA6F5" />
    {/* Angled keyboard base */}
    <polygon points="7,28 24,18 35,23 18,33" fill="#FFFFFF" stroke="#364656" strokeWidth="1.2" />
    <polygon points="18,33 35,23 35,26 18,35" fill="#24303C" />
    <polygon points="7,28 18,33 18,35 7,30" fill="#4B5B6B" />
    <line x1="12" y1="25" x2="21" y2="29.5" stroke="#1E2832" strokeWidth="2.2" />
    <line x1="16" y1="22.8" x2="25" y2="27.2" stroke="#1E2832" strokeWidth="2.2" />
    <line x1="20" y1="20.5" x2="29" y2="24.8" stroke="#1E2832" strokeWidth="2.2" />
  </svg>
);

const ScreenSaverTileIcon = ({ active }: { active: boolean }) => (
  <svg width="42" height="36" viewBox="0 0 42 36" style={{ display: 'block' }}>
    <rect x="6" y="4" width="30" height="22" rx="2" fill="#E3EAF2" stroke="#5B6B7C" strokeWidth="1.2" />
    <rect x="9" y="7" width="24" height="16" fill={active ? '#185AA9' : '#B7CEE4'} />
    <rect x="17" y="26" width="8" height="4" fill="#8C99A8" />
    <rect x="12" y="30" width="18" height="2.5" rx="1" fill="#6D7A88" />
    {active ? (
      <>
        <circle cx="17" cy="14" r="4" fill="rgba(160,235,255,0.5)" stroke="#FFF" strokeWidth="0.9" />
        <circle cx="25" cy="17" r="3.2" fill="rgba(255,200,255,0.5)" stroke="#FFF" strokeWidth="0.8" />
      </>
    ) : (
      <>
        <circle cx="21" cy="15" r="7.5" fill="none" stroke="#D93226" strokeWidth="2.4" />
        <line x1="15.8" y1="9.8" x2="26.2" y2="20.2" stroke="#D93226" strokeWidth="2.4" />
      </>
    )}
  </svg>
);

interface DisplayPropsProps {
  currentWallpaper: WallpaperId;
  aeroColor: AeroColorId;
  aeroTransparent: boolean;
  screensaver: ScreensaverId;
  onApplyWallpaper: (wp: WallpaperId) => void;
  onChangeAeroColor: (color: AeroColorId) => void;
  onToggleAeroTransparent: (val: boolean) => void;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onNotify: (title: string, message: string) => void;
}

export const DisplayProps: React.FC<DisplayPropsProps> = ({
  currentWallpaper,
  aeroColor,
  aeroTransparent,
  screensaver,
  onApplyWallpaper,
  onChangeAeroColor,
  onToggleAeroTransparent,
  onOpenApp,
  onNotify,
}) => {
  const [history, setHistory] = useState<Array<'home' | 'background' | 'color'>>(['home']);
  const [histIdx, setHistIdx] = useState(0);
  const [activeThemeId, setActiveThemeId] = useState<string>('aero-win7');

  const page = history[histIdx];
  const curSsInfo = SCREENSAVER_OPTIONS.find((s) => s.id === screensaver) || SCREENSAVER_OPTIONS[0];

  const navigate = (next: 'home' | 'background' | 'color') => {
    if (next === page) return;
    const sliced = history.slice(0, histIdx + 1);
    sliced.push(next);
    setHistory(sliced);
    setHistIdx(sliced.length - 1);
  };

  const goBack = () => {
    if (histIdx > 0) setHistIdx(histIdx - 1);
  };

  const goForward = () => {
    if (histIdx < history.length - 1) setHistIdx(histIdx + 1);
  };

  const applyAeroTheme = (t: (typeof AERO_THEMES)[number]) => {
    setActiveThemeId(t.id);
    onApplyWallpaper(t.wp);
    onChangeAeroColor(t.color);
    onToggleAeroTransparent(true);
  };

  const applyBasicTheme = (t: (typeof BASIC_THEMES)[number]) => {
    setActiveThemeId(t.id);
    onApplyWallpaper(t.wp);
    onChangeAeroColor(t.color);
    onToggleAeroTransparent(t.transparent);
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* DWM Extended Aero Glass Navigation Bar (pixel-aligned to Screenshot 1) */}
      <div className="w7-glass-nav">
        <div className="w7-nav-circles">
          <button type="button" className="w7-nav-circle" disabled={histIdx === 0} onClick={goBack} title="后退">
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M8 2 L3.5 6 L8 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className="w7-nav-circle" disabled={histIdx >= history.length - 1} onClick={goForward} title="前进">
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M4 2 L8.5 6 L4 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className="w7-breadcrumb-box">
          <div className="w7-breadcrumb-trail">
            <DisplayPropsIcon size={16} />
            <button type="button" className="w7-crumb-btn" onClick={() => navigate('home')}>
              个性化
            </button>
            <span className="w7-crumb-arrow">▸</span>
            {page !== 'home' && (
              <>
                <span style={{ padding: '0 4px' }}>
                  {page === 'background' ? '桌面背景' : '窗口颜色和外观'}
                </span>
              </>
            )}
          </div>
          <button type="button" className="w7-crumb-refresh" title="刷新" onClick={() => {}}>
            <svg width="13" height="13" viewBox="0 0 16 16">
              <path d="M12.5 8 A4.5 4.5 0 1 1 11 4.6" fill="none" stroke="#2D6EA8" strokeWidth="1.7" strokeLinecap="round" />
              <polygon points="11.5,1.8 13.8,5.6 9.5,5.5" fill="#2D6EA8" />
            </svg>
          </button>
        </div>
      </div>

      {/* Main White Client Frame */}
      <div className="w7-client-frame" style={{ flexDirection: 'row' }}>
        {/* Left Control Panel Sidebar (matching Screenshot 1) */}
        <div className="w7-cp-sidebar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <button type="button" className="w7-cp-link" onClick={() => navigate('home')}>
              控制面板主页
            </button>
            <div style={{ height: 10 }} />
            <button type="button" className="w7-cp-link" onClick={() => onOpenApp('my-computer')}>
              更改桌面图标
            </button>
            <button type="button" className="w7-cp-link" onClick={() => onOpenApp('mouse-props')}>
              更改鼠标指针
            </button>
            <button
              type="button"
              className="w7-cp-link"
              onClick={() => onNotify('用户帐户', '当前帐户图片为 Windows 7 默认橙色雏菊头像。')}
            >
              更改您的图片
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontSize: 12, color: '#5A6C82', marginBottom: 4 }}>另请参阅</div>
            <button type="button" className="w7-cp-link" onClick={() => navigate('background')}>
              显示
            </button>
            <button type="button" className="w7-cp-link" onClick={() => navigate('color')}>
              任务栏和「开始」菜单
            </button>
          </div>
        </div>

        {/* Right Content Area */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', padding: '16px 20px 8px 20px', background: '#FFFFFF' }}>
          {page === 'home' && (
            <>
              <div style={{ fontSize: 16, color: '#003399', marginBottom: 6 }}>
                更改计算机上的视觉效果和声音
              </div>
              <div style={{ fontSize: 12, color: '#111111', marginBottom: 12 }}>
                单击一个主题可以一次性更改桌面背景、窗口颜色和声音
              </div>

              {/* Scrollable Theme Gallery Box */}
              <div className="w7-pers-gallery">
                {/* Aero Themes (4) */}
                <div className="w7-pers-group-hdr">
                  <span>◢ Aero 主题 (4)</span>
                  <div className="w7-pers-group-line" />
                </div>

                <div className="w7-theme-grid">
                  {AERO_THEMES.map((t) => {
                    const active = activeThemeId === t.id && aeroTransparent;
                    return (
                      <button
                        key={t.id}
                        data-director-id={`pers.theme:${t.id}`}
                        type="button"
                        className={`w7-theme-card ${active ? 'active' : ''}`}
                        onClick={() => applyAeroTheme(t)}
                      >
                        <div className="w7-theme-preview">
                          <div className="w7-theme-wall" style={WALLPAPER_STYLES[t.wp].css} />
                          <div className="w7-theme-glass-chip" style={{ background: t.chipBg }} />
                        </div>
                        <span style={{ fontSize: 12, color: '#000' }}>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Basic & High Contrast Themes (4) */}
                <div className="w7-pers-group-hdr">
                  <span>◢ 基本和高对比度主题 (4)</span>
                  <div className="w7-pers-group-line" />
                </div>

                <div className="w7-theme-grid" style={{ marginBottom: 2 }}>
                  {BASIC_THEMES.map((t) => {
                    const active = activeThemeId === t.id;
                    return (
                      <button
                        key={t.id}
                        data-director-id={`pers.theme:${t.id}`}
                        type="button"
                        className={`w7-theme-card ${active ? 'active' : ''}`}
                        onClick={() => applyBasicTheme(t)}
                      >
                        <div className="w7-theme-preview">
                          <div
                            className="w7-theme-wall"
                            style={t.wallBg ? { background: t.wallBg } : WALLPAPER_STYLES[t.wp].css}
                          />
                          <div className="w7-theme-basic-chip" style={{ background: t.winBg }}>
                            <div style={{ height: 12, background: t.barBg, borderBottom: '1px solid rgba(0,0,0,0.25)', padding: '3px 5px' }}>
                              <div style={{ height: 4, width: 26, background: '#FFFFFF', opacity: 0.9 }} />
                            </div>
                            <div style={{ padding: '7px 6px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <div style={{ height: 4, width: 28, background: t.lineColor }} />
                              <div style={{ height: 4, width: 20, background: t.lineColor, opacity: 0.75 }} />
                            </div>
                          </div>
                        </div>
                        <span style={{ fontSize: 12, color: '#000' }}>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Iconic Win7 Bottom 4 Quick Tiles (Desktop Background / Window Color / Sounds / Screen Saver) */}
              <div className="w7-pers-bottom-row">
                <button data-director-id="pers.tile:background" type="button" className="w7-pers-bottom-tile" onClick={() => navigate('background')}>
                  <div
                    style={{
                      width: 52,
                      height: 36,
                      border: '1px solid rgba(0,0,0,0.32)',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                      ...WALLPAPER_STYLES[currentWallpaper].css,
                    }}
                  />
                  <span>桌面背景</span>
                  <small>{WALLPAPER_STYLES[currentWallpaper].label}</small>
                </button>

                <button data-director-id="pers.tile:color" type="button" className="w7-pers-bottom-tile" onClick={() => navigate('color')}>
                  <div
                    style={{
                      width: 38,
                      height: 36,
                      borderRadius: 5,
                      background: `linear-gradient(135deg, rgba(255,255,255,0.7) 0%, ${AERO_COLORS[aeroColor].swatch} 55%, rgba(60,90,130,0.35) 100%)`,
                      border: '1px solid rgba(90,120,155,0.65)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 3px rgba(0,0,0,0.2)',
                    }}
                  />
                  <span>窗口颜色</span>
                  <small>{AERO_COLORS[aeroColor].label}</small>
                </button>

                <button data-director-id="pers.tile:sound" type="button" className="w7-pers-bottom-tile" onClick={() => onOpenApp('sound-props')}>
                  <SoundPianoTileIcon />
                  <span>声音</span>
                  <small>Windows 默认</small>
                </button>

                <button data-director-id="pers.tile:screensaver" type="button" className="w7-pers-bottom-tile" onClick={() => onOpenApp('screensaver-props')}>
                  <ScreenSaverTileIcon active={screensaver !== 'none'} />
                  <span>屏幕保护程序</span>
                  <small>{curSsInfo.label}</small>
                </button>
              </div>
            </>
          )}

          {page === 'background' && (
            <>
              <div style={{ fontSize: 16, color: '#003399', marginBottom: 6 }}>选择您的桌面背景</div>
              <div style={{ fontSize: 12, color: '#111', marginBottom: 12 }}>
                单击以下任意图片即可即时将其设为桌面背景。
              </div>

              <div className="w7-pers-gallery">
                <div className="w7-pers-group-hdr">
                  <span>◢ Windows 桌面背景 ({Object.keys(WALLPAPER_STYLES).length})</span>
                  <div className="w7-pers-group-line" />
                </div>
                <div className="w7-theme-grid">
                  {(Object.keys(WALLPAPER_STYLES) as WallpaperId[]).map((key) => {
                    const item = WALLPAPER_STYLES[key];
                    const active = currentWallpaper === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`w7-theme-card ${active ? 'active' : ''}`}
                        onClick={() => onApplyWallpaper(key)}
                      >
                        <div
                          style={{
                            width: 102,
                            height: 66,
                            border: '1px solid rgba(0,0,0,0.28)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                            ...item.css,
                          }}
                        />
                        <span style={{ fontSize: 12, color: '#000' }}>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10 }}>
                <button type="button" className="xp-btn primary" onClick={() => navigate('home')}>
                  保存修改
                </button>
                <button type="button" className="xp-btn" onClick={() => navigate('home')}>
                  取消
                </button>
              </div>
            </>
          )}

          {page === 'color' && (
            <>
              <div style={{ fontSize: 16, color: '#003399', marginBottom: 6 }}>更改窗口边框、「开始」菜单和任务栏的颜色</div>
              <div style={{ fontSize: 12, color: '#111', marginBottom: 12 }}>
                单击下面的颜色方块，所有 Aero 玻璃窗口边框将实时更新。
              </div>

              <div className="w7-pers-gallery">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, padding: '6px 2px' }}>
                  {(Object.keys(AERO_COLORS) as AeroColorId[]).map((cid) => {
                    const c = AERO_COLORS[cid];
                    const active = aeroColor === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        className={`w7-theme-card ${active ? 'active' : ''}`}
                        style={{ width: 'auto', padding: 8 }}
                        onClick={() => onChangeAeroColor(cid)}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: 36,
                            borderRadius: 4,
                            background: `linear-gradient(135deg, rgba(255,255,255,0.65) 0%, ${c.swatch} 55%, rgba(0,0,0,0.18) 100%)`,
                            border: '1px solid rgba(0,0,0,0.28)',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9)',
                          }}
                        />
                        <span style={{ fontSize: 12, color: '#000' }}>{c.label}</span>
                      </button>
                    );
                  })}
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 14, cursor: 'var(--w7-cur-default)' }}>
                  <input
                    type="checkbox"
                    checked={aeroTransparent}
                    onChange={(e) => onToggleAeroTransparent(e.target.checked)}
                  />
                  <span>启用透明效果</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10 }}>
                <button type="button" className="xp-btn primary" onClick={() => navigate('home')}>
                  保存修改
                </button>
                <button type="button" className="xp-btn" onClick={() => navigate('home')}>
                  取消
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
