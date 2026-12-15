import { useEffect, useId, useRef } from 'react';
import type { ComposerActivity } from './composerActivity';
import { useComposerEffects } from './useComposerEffects';
import './ComposerEffects.css';

export interface ComposerEffectsOptions {
  welcome: boolean;
  phase: ComposerActivity['phase'];
  visible: boolean;
  startedAt?: number;
}

/**
 * Provides the two non-interactive visual slots for AIComposer:
 * - `fieldBackdrop`: Canvas 2D continuous Ambient Glow + Dynamic Halftone behind the glass surface.
 * - `fieldOverlay`: Specular glass reflections (top & offset bottom) + uniform-speed SVG Agent Light Trail.
 */
export function useStudioComposerEffects({ welcome, phase, visible, startedAt }: ComposerEffectsOptions) {
  const active = phase !== 'idle';
  const { canvasRef, topHighlightRef, bottomHighlightRef, fieldSize } = useComposerEffects({
    welcome,
    active,
  });
  const gradId = useId();
  const launchRef = useRef<HTMLDivElement>(null);
  // Only a new submission gets a send pulse. Reopening a busy chat mustn't replay it.
  const lastStart = useRef(startedAt);
  useEffect(() => {
    const fresh = startedAt !== undefined && lastStart.current !== startedAt;
    lastStart.current = startedAt;
    if (!fresh || !active || !visible || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pulse = launchRef.current?.animate([
      { opacity: 0, transform: 'translate(2%, 0) scale(.24)' },
      { opacity: 1, transform: 'translate(-8%, -6%) scale(.68)', offset: 0.23 },
      { opacity: 0, transform: 'translate(-60%, -34%) scale(1.28)' },
    ], { duration: 720, easing: 'cubic-bezier(.25,.55,.36,1)' });
    return () => pulse?.cancel();
  }, [active, visible, startedAt]);

  const fieldBackdrop = (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="lucid-composer-backdrop"
    />
  );

  const hasSize = fieldSize.width > 0 && fieldSize.height > 0;
  const rx = Math.max(1, fieldSize.radius - 0.5);

  const fieldOverlay = (
    <div aria-hidden="true" className="lucid-composer-overlay" data-active={active || undefined} data-phase={phase} data-hidden={!visible || undefined}>
      <div className="lucid-send-mask"><div className="lucid-send-light" ref={launchRef} /></div>
      {/* Layer 4: Localized 1px Glass Specular Highlights */}
      <div className="lucid-edit-glint" />
      <div ref={topHighlightRef} className="lucid-specular lucid-specular--top" />
      <div ref={bottomHighlightRef} className="lucid-specular lucid-specular--bottom" />

      {/* Layer 5: Uniform-speed SVG Agent Light Trail (pathLength=100) */}
      {hasSize && (
        <svg
          className="lucid-agent-trail"
          viewBox={`0 0 ${fieldSize.width} ${fieldSize.height}`}
          width={fieldSize.width}
          height={fieldSize.height}
          fill="none"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--crew-tint, #3b7bff)" />
              <stop offset="52%" stopColor="var(--crew-shift, #9e8cff)" />
              <stop offset="100%" stopColor="var(--crew-tint, #3b7bff)" />
            </linearGradient>
          </defs>
          <rect
            className="lucid-trail-bloom"
            x={0.75}
            y={0.75}
            width={Math.max(1, fieldSize.width - 1.5)}
            height={Math.max(1, fieldSize.height - 1.5)}
            rx={rx}
            ry={rx}
            pathLength={100}
            stroke={`url(#${gradId})`}
          />
          <rect
            className="lucid-trail-body"
            x={0.75}
            y={0.75}
            width={Math.max(1, fieldSize.width - 1.5)}
            height={Math.max(1, fieldSize.height - 1.5)}
            rx={rx}
            ry={rx}
            pathLength={100}
            stroke={`url(#${gradId})`}
          />
          <rect
            className="lucid-trail-head"
            x={0.75}
            y={0.75}
            width={Math.max(1, fieldSize.width - 1.5)}
            height={Math.max(1, fieldSize.height - 1.5)}
            rx={rx}
            ry={rx}
            pathLength={100}
            stroke="var(--crew-core, #e4f4ff)"
          />
        </svg>
      )}
    </div>
  );

  return { fieldBackdrop, fieldOverlay };
}
