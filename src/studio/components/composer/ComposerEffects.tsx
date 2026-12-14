import { useId } from 'react';
import { AGENT_TRAIL_PALETTE, type ComposerAgentRole } from './composerLight';
import { useComposerEffects } from './useComposerEffects';
import './ComposerEffects.css';

export interface ComposerEffectsOptions {
  welcome: boolean;
  active: boolean;
  workingRole?: ComposerAgentRole;
}

/**
 * Provides the two non-interactive visual slots for AIComposer:
 * - `fieldBackdrop`: Canvas 2D continuous Ambient Glow + Dynamic Halftone behind the glass surface.
 * - `fieldOverlay`: Specular glass reflections (top & offset bottom) + uniform-speed SVG Agent Light Trail.
 */
export function useStudioComposerEffects({ welcome, active, workingRole }: ComposerEffectsOptions) {
  const { canvasRef, topHighlightRef, bottomHighlightRef, fieldSize } = useComposerEffects({
    welcome,
    active,
  });
  const gradId = useId();
  const palette = AGENT_TRAIL_PALETTE[workingRole ?? 'director'];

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
    <div aria-hidden="true" className="lucid-composer-overlay" data-active={active || undefined}>
      {/* Layer 4: Localized 1px Glass Specular Highlights */}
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
              <stop offset="0%" stopColor={palette.primary} />
              <stop offset="52%" stopColor={palette.secondary} />
              <stop offset="100%" stopColor={palette.primary} />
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
            stroke={palette.core}
          />
        </svg>
      )}
    </div>
  );

  return { fieldBackdrop, fieldOverlay };
}
