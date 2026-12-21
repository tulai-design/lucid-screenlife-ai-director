import React, { useEffect, useState } from 'react';
import { CameraEasing, CameraState, GhostCursorState, SogouImeState, SubtitleState } from './types';
import { BusyCursorMode, cursorActivity } from '../utils/cursorActivity';
import { SogouCandidatePopup } from '../components/xp/SogouIme';

interface CameraStageProps {
  camera: CameraState;
  cursor: GhostCursorState;
  subtitle: SubtitleState;
  ime: SogouImeState;
  stageRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

const EASING_MAP: Record<CameraEasing, string> = {
  smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
  snappy: 'cubic-bezier(0.16, 1, 0.3, 1)',
  gentle: 'cubic-bezier(0.42, 0, 0.25, 1)',
  linear: 'linear',
};

const CURSOR_IMG: Record<GhostCursorState['variant'], { src: string; hx: number; hy: number }> = {
  default: { src: '/win7/cursors/arrow.png', hx: 0, hy: 0 },
  pointer: { src: '/win7/cursors/pointer.png', hx: 5, hy: 0 },
  text: { src: '/win7/cursors/text.png', hx: 15, hy: 16 },
  wait: { src: '/win7/cursors/progress.png', hx: 0, hy: 8 },
  move: { src: '/win7/cursors/move.png', hx: 15, hy: 15 },
};

export const INITIAL_CAMERA_STATE: CameraState = {
  tx: 0,
  ty: 0,
  scale: 1,
  durationMs: 700,
  easing: 'smooth',
  aspectRatio: 'full',
  followCursor: false,
  followZoom: 1.5,
  followDeadzone: 0.3,
  followDamping: 0.14,
  followLead: 32,
  macroTarget: null,
  macroTrackCaret: false,
  macroAnchorX: 0.56,
  macroAnchorY: 0.46,
  macroZoom: 4.8,
  macroBgColor: null,
  spotlight: null,
  driftEnabled: false,
  driftAmplitude: 2.5,
  driftSpeed: 0.4,
  shakeX: 0,
  shakeY: 0,
  vignette: 0,
  fadeOpacity: 0,
  fadeDurationMs: 600,
  fadeText: '',
  fadeSubtext: '',
};

export const INITIAL_CURSOR_STATE: GhostCursorState = {
  visible: false,
  x: 420,
  y: 260,
  variant: 'default',
  clicking: false,
  rippleKey: 0,
  rippleX: 0,
  rippleY: 0,
};

export const INITIAL_SUBTITLE_STATE: SubtitleState = {
  visible: false,
  text: '',
  speaker: undefined,
  position: 'bottom',
};

export const INITIAL_IME_STATE: SogouImeState = {
  visible: false,
  x: 0,
  y: 0,
  pinyin: '',
  candidates: [],
  selectedIdx: 0,
};

export const CameraStage: React.FC<CameraStageProps> = ({
  camera,
  cursor,
  subtitle,
  ime,
  stageRef,
  children,
}) => {
  const [busyMode, setBusyMode] = useState<BusyCursorMode>('idle');
  const [busyFrame, setBusyFrame] = useState(0);
  const [driftOffset, setDriftOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    return cursorActivity.subscribe((mode, frame) => {
      setBusyMode(mode);
      setBusyFrame(frame);
    });
  }, []);

  // Subtle organic handheld breathing drift (only runs when explicitly enabled)
  useEffect(() => {
    if (!camera.driftEnabled || camera.driftAmplitude <= 0) {
      setDriftOffset({ x: 0, y: 0 });
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      const sec = ((performance.now() - t0) / 1000) * Math.max(0.1, camera.driftSpeed);
      const amp = camera.driftAmplitude;
      const x = (Math.sin(sec * 1.15) * 0.65 + Math.sin(sec * 2.3 + 1.2) * 0.35) * amp;
      const y = (Math.cos(sec * 0.92 + 0.4) * 0.7 + Math.sin(sec * 1.85) * 0.3) * amp;
      setDriftOffset({ x, y });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [camera.driftEnabled, camera.driftAmplitude, camera.driftSpeed]);

  const isIdentity =
    Math.abs(camera.scale - 1) < 0.001 &&
    Math.abs(camera.tx) < 0.5 &&
    Math.abs(camera.ty) < 0.5;

  const cursorMeta =
    busyMode === 'working'
      ? { src: `/win7/cursors/anim/working-${busyFrame}.png`, hx: 0, hy: 8 }
      : busyMode === 'busy'
        ? { src: `/win7/cursors/anim/busy-${busyFrame}.png`, hx: 16, hy: 15 }
        : CURSOR_IMG[cursor.variant] || CURSOR_IMG.default;

  // Active cinema viewport dimensions (16:9 widescreen, 9:16 vertical phone, or full viewport)
  // NOTE: Use `overflow: 'clip'` (NOT 'hidden') so browser focus()/scrollIntoView() can NEVER
  // silently scroll the stage container and shift overlays (vignette/spotlight/fade) halfway up!
  const frameStyle: React.CSSProperties =
    camera.aspectRatio === '9:16'
      ? {
          position: 'relative',
          width: 'min(100vw, calc(100vh * 9 / 16))',
          height: 'min(100vh, calc(100vw * 16 / 9))',
          overflow: 'clip',
          isolation: 'isolate',
          background: camera.macroBgColor || '#000000',
          boxShadow: '0 0 0 1px rgba(255,255,255,0.12), 0 18px 60px rgba(0,0,0,0.85)',
          transition: 'background-color 260ms ease',
        }
      : camera.aspectRatio === '16:9'
        ? {
            position: 'relative',
            width: 'min(100vw, calc(100vh * 16 / 9))',
            height: 'min(100vh, calc(100vw * 9 / 16))',
            overflow: 'clip',
            isolation: 'isolate',
            background: camera.macroBgColor || '#000000',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
            transition: 'background-color 260ms ease',
          }
        : {
            position: 'relative',
            width: '100vw',
            height: '100vh',
            overflow: 'clip',
            isolation: 'isolate',
            background: camera.macroBgColor || '#000000',
            transition: 'background-color 260ms ease',
          };

  const microX = camera.shakeX + driftOffset.x;
  const microY = camera.shakeY + driftOffset.y;
  const hasMicro = Math.abs(microX) > 0.05 || Math.abs(microY) > 0.05;

  // High-zoom crispness: use 2D translate+scale (without willChange: transform) when scale > 1.6
  // so Chromium/Safari re-rasterizes vector text & UI borders sharply at 5x+ macro magnification.
  const transformStr = isIdentity
    ? 'none'
    : `translate(${camera.tx.toFixed(2)}px, ${camera.ty.toFixed(2)}px) scale(${camera.scale.toFixed(4)})`;

  const sp = camera.spotlight;

  return (
    <div
      onScroll={(e) => {
        if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
        if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
      }}
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'clip',
        background: '#05070B',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Active Cinema Viewport Frame (16:9 / 9:16 / Full) */}
      <div
        data-director-frame="true"
        onScroll={(e) => {
          if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
          if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
        }}
        data-film-ratio={camera.aspectRatio}
        style={frameStyle}
      >
        {/* Micro-Motion Wrapper (Impact Shake + Handheld Breathing Drift — decoupled from main CSS transition) */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transform: hasMicro ? `translate(${microX.toFixed(2)}px, ${microY.toFixed(2)}px)` : 'none',
          }}
        >
          {/* Transformed Camera Plane — wraps entire Win7 OS + Taskbar + Ghost Cursor */}
          <div
            ref={stageRef}
            className="director-camera-plane"
            style={{
              position: 'relative',
              width: '100vw',
              height: '100vh',
              transformOrigin: '0 0',
              transform: transformStr,
              transition:
                camera.durationMs > 0
                  ? `transform ${camera.durationMs}ms ${EASING_MAP[camera.easing]}`
                  : 'none',
              willChange: !isIdentity && camera.scale <= 1.6 && camera.durationMs > 0 ? 'transform' : 'auto',
            }}
          >
            {children}

            {/* Classic 2010 Sogou Pinyin 5.0 Candidate Window (inside camera space so it scales with zoom!) */}
            <SogouCandidatePopup ime={ime} />

            {/* Click Ripple Effect (inside camera space so it scales with zoom) */}
            {cursor.rippleKey > 0 && (
              <div
                key={cursor.rippleKey}
                className="director-click-ripple"
                style={{
                  left: cursor.rippleX,
                  top: cursor.rippleY,
                }}
              />
            )}

            {/* Authentic Windows 7 Aero Ghost Cursor */}
            {cursor.visible && (
              <img
                src={cursorMeta.src}
                alt=""
                draggable={false}
                className={`director-ghost-cursor ${cursor.clicking ? 'clicking' : ''}`}
                style={{
                  left: cursor.x - cursorMeta.hx,
                  top: cursor.y - cursorMeta.hy,
                }}
              />
            )}
          </div>
        </div>

        {/* Optical Shallow-DOF Lens Rack-Focus Overlay (smooth feathered radial defocus — no hard rectangle hole!) */}
        {sp && (sp.blur > 0.05 || sp.dim > 0.01) && (() => {
          const cx = camera.tx + (sp.x + sp.width / 2) * camera.scale + microX;
          const cy = camera.ty + (sp.y + sp.height / 2) * camera.scale + microY;
          const rx = Math.max(110, sp.width * camera.scale * 0.72);
          const ry = Math.max(85, sp.height * camera.scale * 0.72);
          const blurPx = Math.max(0, Math.min(8, sp.blur || 3));
          const subtleDim = Math.max(0, Math.min(0.42, sp.dim * 0.55));
          const maskGrad = `radial-gradient(ellipse ${rx.toFixed(1)}px ${ry.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent 36%, rgba(0,0,0,0.45) 72%, black 100%)`;
          return (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                zIndex: 99982,
                backdropFilter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                WebkitBackdropFilter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                background: subtleDim > 0 ? `rgba(5, 10, 20, ${subtleDim.toFixed(3)})` : 'transparent',
                maskImage: maskGrad,
                WebkitMaskImage: maskGrad,
                transition: `opacity ${sp.durationMs}ms ease`,
              }}
            />
          );
        })()}

        {/* Aspect-Ratio Badge Hint when recording/previewing in 9:16 or 16:9 */}
        {camera.aspectRatio !== 'full' && (
          <div
            data-director-ui="true"
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              zIndex: 99985,
              pointerEvents: 'none',
              padding: '2px 7px',
              borderRadius: 3,
              background: 'rgba(0, 0, 0, 0.45)',
              color: 'rgba(255, 255, 255, 0.72)',
              fontSize: 10,
              fontFamily: 'ui-monospace, monospace',
              letterSpacing: 0.6,
            }}
          >
            {camera.aspectRatio}
          </div>
        )}

        {/* Cinematic Vignette Overlay (inside active cinema frame) */}
        {camera.vignette > 0.01 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 99990,
              background: `radial-gradient(ellipse at center, transparent 48%, rgba(0, 6, 18, ${(camera.vignette * 0.72).toFixed(3)}) 100%)`,
              transition: 'opacity 450ms ease',
            }}
          />
        )}

        {/* Documentary / Story Subtitle Overlay (inside active cinema frame so 9:16 stays centered!) */}
        {subtitle.visible && subtitle.text && (
          <div
            className={`director-subtitle-wrap pos-${subtitle.position}`}
            style={{ position: 'absolute', pointerEvents: 'none', zIndex: 99992 }}
          >
            <div className="director-subtitle-box">
              {subtitle.speaker && <span className="director-subtitle-speaker">{subtitle.speaker}</span>}
              <span>{subtitle.text}</span>
            </div>
          </div>
        )}

        {/* Cinematic Fade-to-Black & Title Card Curtain */}
        <div
          data-director-curtain=""
          style={{
            position: 'absolute',
            inset: 0,
            background: '#000000',
            opacity: camera.fadeOpacity,
            pointerEvents: camera.fadeOpacity > 0.05 ? 'auto' : 'none',
            transition: `opacity ${camera.fadeDurationMs}ms ease`,
            zIndex: 99995,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--portrait-caption-gap, 10px)',
            padding: '0 24px',
            textAlign: 'center',
          }}
        >
          {camera.fadeText && (
            <div
              style={{
                color: '#F2F6FA',
                fontSize: 'var(--portrait-title, 28px)',
                fontWeight: 300,
                letterSpacing: 3,
                textShadow: '0 2px 14px rgba(100,180,255,0.35)',
                fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif",
              }}
            >
              {camera.fadeText}
            </div>
          )}
          {camera.fadeSubtext && (
            <div
              style={{
                color: 'rgba(210, 226, 244, 0.78)',
                fontSize: 'var(--portrait-subtitle, 14px)',
                letterSpacing: 1.8,
                lineHeight: 1.6,
                fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif",
              }}
            >
              {camera.fadeSubtext}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
