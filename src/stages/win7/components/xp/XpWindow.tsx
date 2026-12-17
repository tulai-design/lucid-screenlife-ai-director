import React, { useRef } from 'react';
import { WindowInstance } from '../../types/os';
import { QQ2010SkinId } from '../../types/qq';
import { QQ2010_SKINS } from '../../data/qqData';
import {
  CalculatorIcon,
  CmdIcon,
  DisplayPropsIcon,
  IE6Icon,
  MinesweeperIcon,
  MousePropsIcon,
  MyComputerIcon,
  MyDocumentsIcon,
  NetworkPlacesIcon,
  NotepadIcon,
  RecycleBinIcon,
  ScreenSaverDialogIcon,
  SoundDialogIcon,
  TaskManagerIcon,
} from '../icons/XpIcons';
import { QQPenguinIcon } from '../icons/QQIcons';
import {
  Antivirus360Icon,
  BaofengIcon,
  CrossFireIcon,
  MeituKanKanIcon,
  MeituXiuXiuIcon,
  PhotoshopIcon,
  PPTVIcon,
  QQMusicIcon,
  QQPlayerIcon,
  Safe360Icon,
  SoftMgr360Icon,
  SogouBrowserIcon,
  XunleiIcon,
} from '../icons/App2010Icons';

export const renderAppIcon = (icon: string, size = 16, recycleFull = true) => {
  switch (icon) {
    case 'my-computer':
      return <MyComputerIcon size={size} />;
    case 'my-documents':
      return <MyDocumentsIcon size={size} />;
    case 'network-places':
      return <NetworkPlacesIcon size={size} />;
    case 'recycle-bin':
      return <RecycleBinIcon size={size} full={recycleFull} />;
    case 'ie6':
      return <IE6Icon size={size} />;
    case 'notepad':
      return <NotepadIcon size={size} />;
    case 'minesweeper':
      return <MinesweeperIcon size={size} />;
    case 'calculator':
      return <CalculatorIcon size={size} />;
    case 'cmd':
      return <CmdIcon size={size} />;
    case 'task-manager':
      return <TaskManagerIcon size={size} />;
    case 'display-props':
      return <DisplayPropsIcon size={size} />;
    case 'sound-props':
      return <SoundDialogIcon size={size} />;
    case 'screensaver-props':
      return <ScreenSaverDialogIcon size={size} />;
    case 'mouse-props':
      return <MousePropsIcon size={size} />;
    case 'qq':
      return <QQPenguinIcon size={size} />;
    case 'qq-music':
      return <QQMusicIcon size={size} />;
    case 'ps':
      return <PhotoshopIcon size={size} />;
    case 'pptv':
      return <PPTVIcon size={size} />;
    case 'baofeng':
      return <BaofengIcon size={size} />;
    case 'qq-player':
      return <QQPlayerIcon size={size} />;
    case 'xunlei':
      return <XunleiIcon size={size} />;
    case '360safe':
      return <Safe360Icon size={size} />;
    case '360softmgr':
      return <SoftMgr360Icon size={size} />;
    case '360sd':
      return <Antivirus360Icon size={size} />;
    case 'cf':
      return <CrossFireIcon size={size} />;
    case 'sogou-browser':
      return <SogouBrowserIcon size={size} />;
    case 'meitu-xiuxiu':
      return <MeituXiuXiuIcon size={size} />;
    case 'meitu-kankan':
      return <MeituKanKanIcon size={size} />;
    default:
      return <MyComputerIcon size={size} />;
  }
};

export type SnapZone = 'left' | 'right' | 'top' | null;

interface XpWindowProps {
  win: WindowInstance;
  active: boolean;
  nudging?: boolean;
  aeroPeeking?: boolean;
  recycleFull?: boolean;
  qqSkinId?: QQ2010SkinId;
  onFocus: (id: string) => void;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onToggleMaximize: (id: string) => void;
  onUpdateRect: (id: string, rect: { x: number; y: number; width: number; height: number }) => void;
  onSnapPreview?: (zone: SnapZone) => void;
  children: React.ReactNode;
}

// Pixel-aligned Windows 7 Aero Caption Glyphs (uniform size, crisp white fill + dark outline)
const Win7MinGlyph = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" style={{ display: 'block' }}>
    <rect x="1.5" y="7.5" width="9" height="2.6" rx="0.4" fill="#FFFFFF" stroke="#2D4258" strokeWidth="0.9" />
  </svg>
);

const Win7MaxGlyph = ({ restored }: { restored: boolean }) =>
  restored ? (
    <svg width="12" height="12" viewBox="0 0 12 12" style={{ display: 'block' }}>
      <path
        d="M3.5 1.5 H10.5 V7.5 H8.5 V9.5 H1.5 V3.5 H3.5 Z M4.5 3.2 V3.5 H8.5 V6.2 H9.2 V3.2 Z M2.8 5.2 V8.2 H7.2 V5.2 Z"
        fill="#FFFFFF"
        fillRule="evenodd"
        stroke="#2D4258"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg width="12" height="12" viewBox="0 0 12 12" style={{ display: 'block' }}>
      <path
        d="M1.5 2 H10.5 V10 H1.5 Z M3 4.2 V8.5 H9 V4.2 Z"
        fill="#FFFFFF"
        fillRule="evenodd"
        stroke="#2D4258"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );

const Win7CloseGlyph = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" style={{ display: 'block' }}>
    <path
      d="M2.2 2.2 L4.4 2.2 L6 4.3 L7.6 2.2 L9.8 2.2 L7.2 5.9 L9.9 9.8 L7.7 9.8 L6 7.5 L4.3 9.8 L2.1 9.8 L4.8 5.9 Z"
      fill="#FFFFFF"
      stroke="#4E1610"
      strokeWidth="0.85"
      strokeLinejoin="round"
    />
  </svg>
);

export const XpWindow: React.FC<XpWindowProps> = ({
  win,
  active,
  nudging,
  aeroPeeking = false,
  recycleFull = true,
  qqSkinId = 'color_1',
  onFocus,
  onClose,
  onMinimize,
  onToggleMaximize,
  onUpdateRect,
  onSnapPreview,
  children,
}) => {
  const dragStateRef = useRef<{
    mode: 'drag' | 'resize';
    dir?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  if (win.minimized && win.animState !== 'minimizing') return null;

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    onFocus(win.id);

    const canSnap = Boolean(win.resizable && !win.hideMaximizer);
    let currentSnap: SnapZone = null;
    let wasMaximized = win.maximized;
    let origX = win.x;
    let origY = win.y;
    const origW = win.width;
    const origH = win.height;
    const startX = e.clientX;
    const startY = e.clientY;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      // Dragging away from a maximized window restores it under the cursor (authentic Win7 Aero Snap!)
      if (wasMaximized) {
        if (Math.hypot(dx, dy) < 10) return;
        wasMaximized = false;
        onToggleMaximize(win.id);
        origX = Math.max(0, Math.min(window.innerWidth - origW, ev.clientX - Math.round(origW / 2)));
        origY = Math.max(0, ev.clientY - 14);
        onUpdateRect(win.id, { x: origX, y: origY, width: origW, height: origH });
        return;
      }

      const nextY = Math.max(0, Math.min(window.innerHeight - 66, origY + dy));
      const nextX = Math.max(-origW + 80, Math.min(window.innerWidth - 80, origX + dx));
      onUpdateRect(win.id, { x: nextX, y: nextY, width: origW, height: origH });

      if (canSnap) {
        let nextSnap: SnapZone = null;
        if (ev.clientY <= 6) nextSnap = 'top';
        else if (ev.clientX <= 10) nextSnap = 'left';
        else if (ev.clientX >= window.innerWidth - 10) nextSnap = 'right';
        if (nextSnap !== currentSnap) {
          currentSnap = nextSnap;
          onSnapPreview?.(nextSnap);
        }
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (currentSnap) {
        const snap = currentSnap;
        currentSnap = null;
        onSnapPreview?.(null);
        const workH = window.innerHeight - 40;
        if (snap === 'top') {
          if (!win.maximized) onToggleMaximize(win.id);
        } else if (snap === 'left') {
          onUpdateRect(win.id, { x: 0, y: 0, width: Math.floor(window.innerWidth / 2), height: workH });
        } else if (snap === 'right') {
          const half = Math.floor(window.innerWidth / 2);
          onUpdateRect(win.id, { x: half, y: 0, width: window.innerWidth - half, height: workH });
        }
      } else {
        onSnapPreview?.(null);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResize = (dir: string) => (e: React.MouseEvent) => {
    if (e.button !== 0 || win.maximized || !win.resizable) return;
    e.stopPropagation();
    onFocus(win.id);

    const resizeCursorMap: Record<string, string> = {
      n: "url('/win7/cursors/ns-resize.png') 15 15, ns-resize",
      s: "url('/win7/cursors/ns-resize.png') 15 15, ns-resize",
      e: "url('/win7/cursors/ew-resize.png') 15 15, ew-resize",
      w: "url('/win7/cursors/ew-resize.png') 15 15, ew-resize",
      nw: "url('/win7/cursors/nwse-resize.png') 15 15, nwse-resize",
      se: "url('/win7/cursors/nwse-resize.png') 15 15, nwse-resize",
      ne: "url('/win7/cursors/nesw-resize.png') 15 15, nesw-resize",
      sw: "url('/win7/cursors/nesw-resize.png') 15 15, nesw-resize",
    };
    const prevBodyCursor = document.body.style.cursor;
    document.body.style.cursor = resizeCursorMap[dir] || '';

    dragStateRef.current = {
      mode: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
    };

    const minW = win.minWidth || 260;
    const minH = win.minHeight || 180;

    const onMove = (ev: MouseEvent) => {
      const st = dragStateRef.current;
      if (!st || !st.dir) return;
      const dx = ev.clientX - st.startX;
      const dy = ev.clientY - st.startY;

      let x = st.origX;
      let y = st.origY;
      let w = st.origW;
      let h = st.origH;

      if (st.dir.includes('e')) w = Math.max(minW, st.origW + dx);
      if (st.dir.includes('s')) h = Math.max(minH, st.origH + dy);
      if (st.dir.includes('w')) {
        const nextW = Math.max(minW, st.origW - dx);
        x = st.origX + (st.origW - nextW);
        w = nextW;
      }
      if (st.dir.includes('n')) {
        const nextH = Math.max(minH, st.origH - dy);
        y = Math.max(0, st.origY + (st.origH - nextH));
        h = nextH;
      }

      onUpdateRect(win.id, { x, y, width: w, height: h });
    };

    const onUp = () => {
      dragStateRef.current = null;
      document.body.style.cursor = prevBodyCursor;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isQQ = Boolean(win.customChrome);
  const isQQMusic = win.appId === 'qq-music';
  const isSafe360 = win.appId === '360-safe' || win.appId === '360-softmgr';
  const isMeitu = win.appId === 'meitu-xiuxiu' || win.appId === 'meitu-kankan';
  const isQQPlayer = win.appId === 'qq-player';
  const isThunder5 = win.appId === 'xunlei';
  const isFramelessCustom = isQQMusic || isSafe360 || isMeitu || isQQPlayer || isThunder5;
  const isQQStdOrLogining = isQQ && win.appId === 'qq-login';

  const dwmClass =
    win.animState === 'opening'
      ? 'dwm-opening'
      : win.animState === 'closing'
        ? 'dwm-closing'
        : win.animState === 'minimizing'
          ? 'dwm-minimizing'
          : win.animState === 'restoring'
            ? 'dwm-restoring'
            : '';

  const style: React.CSSProperties = win.maximized
    ? {
        left: 0,
        top: 0,
        width: '100vw',
        height: 'calc(100vh - 40px)',
        zIndex: win.zIndex,
      }
    : {
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.height,
        zIndex: win.zIndex,
      };

  if (win.animDelta) {
    (style as Record<string, string>)['--w7-min-dx'] = `${Math.round(win.animDelta.dx)}px`;
    (style as Record<string, string>)['--w7-min-dy'] = `${Math.round(win.animDelta.dy)}px`;
  }

  // Apply official QQ 2010 pure color theme (default #1EA9E0 classic blue) or image skin!
  if (isQQ && win.appId !== 'qq-login' && !isFramelessCustom) {
    const activeSkin = QQ2010_SKINS.find((s) => s.id === qqSkinId) || QQ2010_SKINS[0];
    if (activeSkin.kind === 'color' && activeSkin.gradient) {
      style.backgroundImage = activeSkin.gradient;
      style.backgroundSize = '100% 100%';
      style.backgroundRepeat = 'no-repeat';
    } else {
      style.backgroundImage = `url(/qq2010/skins/${qqSkinId}/main.jpg)`;
      style.backgroundSize = qqSkinId === '1.45_3' ? 'auto' : 'cover';
      style.backgroundRepeat = qqSkinId === '1.45_3' ? 'repeat' : 'no-repeat';
    }
    (style as Record<string, string>)['--qq-skin-accent'] = activeSkin.accent;
  }

  return (
    <div
      data-director-id={`window:${win.appId}`}
      data-window-id={win.id}
      data-director-subid={win.payload?.targetId ? `window:${win.appId}:${win.payload.targetId}` : undefined}
      className={`${isQQMusic ? 'qqmusic-window-host' : isSafe360 ? 's360-window-host' : isMeitu ? 'meitu-window-host' : isQQPlayer ? 'qqplayer-window-host' : isThunder5 ? 'thunder5-window-host' : isQQ ? 'qq-window' : 'w7-window'} ${isQQStdOrLogining ? 'qq-stdlogin-frame' : ''} ${dwmClass} ${win.animBounds ? 'dwm-bounds' : ''} ${aeroPeeking ? 'aero-peeking' : ''} ${active ? '' : 'inactive'} ${win.maximized ? 'maximized' : ''} ${nudging ? 'nudging' : ''}`}
      style={style}
      onMouseDown={(e) => {
        onFocus(win.id);
        if (isFramelessCustom && (e.target as HTMLElement).closest('[data-window-drag="true"]')) {
          startDrag(e);
        }
      }}
    >
      {/* Title Bar */}
      {isFramelessCustom ? null : isQQ ? (
        isQQStdOrLogining ? (
          /* Official QQ 2010 StdLoginPanel & Logining Frame using unpacked LoginPanel_window_windowBkg.png + official sysbtn sprites */
          <div className="qq-stdlogin-titlebar" onMouseDown={startDrag}>
            <span className="qq-stdlogin-title-text">QQ2010</span>
            <div className="qq-stdlogin-syscaps">
              <button className="qq-sysbtn mini" title="最小化" onClick={() => onMinimize(win.id)} />
              <button
                data-director-id="window:qq-login.close"
                className="qq-sysbtn close"
                title="关闭"
                onClick={() => onClose(win.id)}
              />
            </div>
          </div>
        ) : win.appId === 'qq-chat' ? (
          /* QQ 2010 ChatFrame: Flush-top SysButtons overlaid directly on top-right of ProfileFrame (1:1 official!) */
          <>
            <div
              onMouseDown={startDrag}
              onDoubleClick={() => !win.hideMaximizer && win.resizable && onToggleMaximize(win.id)}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 92,
                height: 44,
                zIndex: 5,
                cursor: 'var(--w7-cur-default)',
              }}
            />
            <div
              className="qq-titlebar-controls"
              style={{ position: 'absolute', top: 0, right: 2, zIndex: 25 }}
            >
              <button className="qq-sysbtn mini" title="最小化" onClick={() => onMinimize(win.id)} />
              {!win.hideMaximizer && win.resizable && (
                <button
                  className={`qq-sysbtn ${win.maximized ? 'restore' : 'max'}`}
                  title={win.maximized ? '向下还原' : '最大化'}
                  onClick={() => onToggleMaximize(win.id)}
                />
              )}
              <button className="qq-sysbtn close" title="关闭" onClick={() => onClose(win.id)} />
            </div>
          </>
        ) : (
          <div
            className="qq-titlebar"
            onMouseDown={startDrag}
            onDoubleClick={() => !win.hideMaximizer && win.resizable && onToggleMaximize(win.id)}
          >
            <div
              className="qq-titlebar-left"
              style={(() => {
                const sk = QQ2010_SKINS.find((s) => s.id === qqSkinId);
                const isDarkSkin = win.appId !== 'qq-login' && sk && !sk.darkText;
                return isDarkSkin
                  ? { color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }
                  : undefined;
              })()}
            >
              {win.appId !== 'qq-main' && <QQPenguinIcon size={15} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{win.title}</span>
            </div>
            <div className="qq-titlebar-controls">
              <button className="qq-sysbtn mini" title="最小化" onClick={() => onMinimize(win.id)} />
              {!win.hideMaximizer && win.resizable && (
                <button
                  className={`qq-sysbtn ${win.maximized ? 'restore' : 'max'}`}
                  title={win.maximized ? '向下还原' : '最大化'}
                  onClick={() => onToggleMaximize(win.id)}
                />
              )}
              <button className="qq-sysbtn close" title="关闭" onClick={() => onClose(win.id)} />
            </div>
          </div>
        )
      ) : (
        <div
          data-director-id={`window:${win.appId}.titlebar`}
          className="w7-titlebar"
          onMouseDown={startDrag}
          onDoubleClick={() => !win.hideMaximizer && win.resizable && onToggleMaximize(win.id)}
        >
          <div className="w7-titlebar-left">
            {renderAppIcon(win.icon, 16, recycleFull)}
            <span className="w7-titlebar-text">{win.title}</span>
          </div>
          {/* Iconic Joined Windows 7 Aero Glass Caption Buttons */}
          <div className="w7-caption-group">
            {!win.dialogOnlyClose && (
              <button className="w7-cap-btn" title="最小化" onClick={() => onMinimize(win.id)}>
                <Win7MinGlyph />
              </button>
            )}
            {!win.dialogOnlyClose && !win.hideMaximizer && (
              <button
                className="w7-cap-btn"
                title={win.maximized ? '向下还原' : '最大化'}
                disabled={Boolean(!win.resizable)}
                onClick={() => win.resizable && onToggleMaximize(win.id)}
              >
                <Win7MaxGlyph restored={win.maximized} />
              </button>
            )}
            <button data-director-id={`window:${win.appId}.close`} className="w7-cap-btn close" title="关闭" onClick={() => onClose(win.id)}>
              <Win7CloseGlyph />
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div
        className={isQQ ? '' : `w7-window-body ${win.glassExtended ? 'glass-extended' : ''}`}
        style={isQQ ? { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 } : undefined}
      >
        {children}
      </div>

      {/* Resize handles */}
      {win.resizable && !win.maximized && (
        <>
          <div className="xp-resize-handle xp-resize-n" onMouseDown={startResize('n')} />
          <div className="xp-resize-handle xp-resize-s" onMouseDown={startResize('s')} />
          <div className="xp-resize-handle xp-resize-e" onMouseDown={startResize('e')} />
          <div className="xp-resize-handle xp-resize-w" onMouseDown={startResize('w')} />
          <div className="xp-resize-handle xp-resize-ne" onMouseDown={startResize('ne')} />
          <div className="xp-resize-handle xp-resize-nw" onMouseDown={startResize('nw')} />
          <div className="xp-resize-handle xp-resize-se" onMouseDown={startResize('se')} />
          <div className="xp-resize-handle xp-resize-sw" onMouseDown={startResize('sw')} />
        </>
      )}
    </div>
  );
};
