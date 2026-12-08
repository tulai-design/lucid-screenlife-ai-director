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
  followCursor: false,
  followZoom: 1.35,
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

  useEffect(() => {
    return cursorActivity.subscribe((mode, frame) => {
      setBusyMode(mode);
      setBusyFrame(frame);
    });
  }, []);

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

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        background: '#000000',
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
          transform: isIdentity
            ? 'none'
            : `translate3d(${camera.tx.toFixed(2)}px, ${camera.ty.toFixed(2)}px, 0) scale(${camera.scale.toFixed(4)})`,
          transition:
            camera.durationMs > 0
              ? `transform ${camera.durationMs}ms ${EASING_MAP[camera.easing]}`
              : 'none',
          willChange: isIdentity ? 'auto' : 'transform',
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

      {/* Cinematic Vignette Overlay (outside camera scale) */}
      {camera.vignette > 0.01 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 99990,
            background: `radial-gradient(ellipse at center, transparent 48%, rgba(0, 6, 18, ${(camera.vignette * 0.72).toFixed(3)}) 100%)`,
            transition: 'opacity 450ms ease',
          }}
        />
      )}

      {/* Documentary / Story Subtitle Overlay */}
      {subtitle.visible && subtitle.text && (
        <div
          className={`director-subtitle-wrap pos-${subtitle.position}`}
          style={{ pointerEvents: 'none', zIndex: 99992 }}
        >
          <div className="director-subtitle-box">
            {subtitle.speaker && <span className="director-subtitle-speaker">{subtitle.speaker}</span>}
            <span>{subtitle.text}</span>
          </div>
        </div>
      )}

      {/* Cinematic Fade-to-Black & Title Card Curtain */}
      <div
        style={{
          position: 'fixed',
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
          gap: 10,
        }}
      >
        {camera.fadeText && (
          <div
            style={{
              color: '#F2F6FA',
              fontSize: 28,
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
              fontSize: 14,
              letterSpacing: 2,
              fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif",
            }}
          >
            {camera.fadeSubtext}
          </div>
        )}
      </div>
    </div>
  );
};
