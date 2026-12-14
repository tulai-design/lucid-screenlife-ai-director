import type { SpecialistRole } from '@/director/agentProtocol';

export type ComposerAgentRole = SpecialistRole | 'director';

export const ACTIVATION_DURATION_MS = 1450;
export const BLUR_FADE_MS = 380;

export function clip(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function smoothstep(start: number, end: number, value: number): number {
  const u = clip((value - start) / (end - start));
  return u * u * (3 - 2 * u);
}

export function gauss(n: number): number {
  return Math.exp(-n * n);
}

/**
 * Signed distance field (SDF) of a rounded rectangle.
 * Returns 0 on the boundary, negative inside, positive outside.
 */
export function roundedRectDistance(
  x: number,
  y: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  radius: number,
): number {
  const ax = Math.abs(x - bx - bw / 2) - bw / 2 + radius;
  const ay = Math.abs(y - by - bh / 2) - bh / 2 + radius;
  return Math.hypot(Math.max(ax, 0), Math.max(ay, 0)) + Math.min(0, Math.max(ax, ay)) - radius;
}

export interface ComposerGeometry {
  /** Total offscreen/display canvas width in CSS pixels. */
  width: number;
  /** Total offscreen/display canvas height in CSS pixels. */
  height: number;
  /** Composer box X offset inside the canvas in CSS pixels. */
  bx: number;
  /** Composer box Y offset inside the canvas in CSS pixels. */
  by: number;
  /** Composer box width in CSS pixels. */
  bw: number;
  /** Composer box height in CSS pixels. */
  bh: number;
  /** Composer box border-radius in CSS pixels. */
  radius: number;
  /** Compact/mobile layout flag for gentler spread and lighter dot density. */
  compact: boolean;
}

export function computeGeometry(bw: number, bh: number, compact: boolean): ComposerGeometry {
  const padX = compact ? 38 : 88;
  const padTop = compact ? 42 : 76;
  const padBottom = compact ? 22 : 44;
  return {
    width: Math.max(1, Math.round(bw + padX * 2)),
    height: Math.max(1, Math.round(bh + padTop + padBottom)),
    bx: padX,
    by: padTop,
    bw: Math.max(1, Math.round(bw)),
    bh: Math.max(1, Math.round(bh)),
    radius: compact ? 20 : 22,
    compact,
  };
}

/**
 * Continuous horizontal hue-shifted color ramp inspired by Lucid-Focus & Google AI Era.
 * Blue (left) -> warm rose-violet (center) -> cool indigo-blue (right), unbroken across the width.
 */
function hueRamp(x: number, bx: number, bw: number, isDark: boolean): [number, number, number] {
  const u = (x - bx) / Math.max(1, bw);
  const warm = smoothstep(0.02, 0.8, u);
  const cool = smoothstep(0.65, 1.12, u);
  if (isDark) {
    return [
      0.38 + 0.66 * warm - 0.47 * cool,
      0.4 - 0.09 * warm + 0.06 * cool,
      1 - 0.22 * warm + 0.22 * cool,
    ];
  }
  // Light mode: slightly cooler, cleaner chroma that stays airy on white glass
  return [
    0.26 + 0.68 * warm - 0.52 * cool,
    0.46 - 0.14 * warm + 0.1 * cool,
    0.98 - 0.14 * warm + 0.14 * cool,
  ];
}

export interface LightPlates {
  still: HTMLCanvasElement;
  rose: HTMLCanvasElement;
  violet: HTMLCanvasElement;
  soft: HTMLCanvasElement;
}

/**
 * Pre-renders a single continuous contour-following Gaussian ambient light plate.
 * Computed at 0.5x CSS resolution (purely smooth Gaussian glow) so resize rebuilds stay < 2ms.
 */
function buildPlate(
  geo: ComposerGeometry,
  depth: number,
  side: number,
  power: number,
  mode: 0 | 1 | 2,
  isDark: boolean,
): HTMLCanvasElement {
  const scale = 0.5;
  const pw = Math.max(2, Math.round(geo.width * scale));
  const ph = Math.max(2, Math.round(geo.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = pw;
  canvas.height = ph;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(pw, ph);
  const data = img.data;
  const invScale = 1 / scale;
  const { width: W, height: H, bx: X, by: Y, bw: BW, bh: BH, radius: R } = geo;
  const edgeFadeY = geo.compact ? 22 : 36;
  const edgeFadeX = geo.compact ? 26 : 46;
  const bottomFade = geo.compact ? 18 : 32;

  for (let px = 0; px < pw; px++) {
    const x = (px + 0.5) * invScale;
    const un = (x - X) / Math.max(1, BW);
    const [r, g, b]: [number, number, number] =
      mode === 1
        ? isDark
          ? [1, 0.21, 0.44 + 0.4 * clip(un)]
          : [0.96, 0.28, 0.52 + 0.34 * clip(un)]
        : mode === 2
          ? isDark
            ? [0.36 + 0.28 * clip(un), 0.31, 1]
            : [0.34 + 0.28 * clip(un), 0.38, 0.98]
          : hueRamp(x, X, BW, isDark);

    const feel = 0.96 + 0.04 * Math.cos((un - 0.45) * 5.9);
    const w = depth * (0.98 + 0.08 * Math.sin(4 * un - 1));
    const xEdge = smoothstep(0, edgeFadeX, x) * smoothstep(0, edgeFadeX, W - x);

    for (let py = 0; py < ph; py++) {
      const y = (py + 0.5) * invScale;
      const sdf = roundedRectDistance(x, y, X, Y, BW, BH, R);
      const d = Math.max(0, sdf);
      const v = smoothstep(Y + 1, Y + BH - 5, y);
      const spread = (1 - v) * w + v * side;
      const halo = gauss(d / Math.max(1, spread));
      const yEdge = smoothstep(0, edgeFadeY, y) * smoothstep(H, H - bottomFade, y);
      const bottomSuppression = 1 - (mode === 1 ? 0.38 : 0.69) * v;
      const envelope = feel * bottomSuppression * xEdge * yEdge;
      const amount = halo * envelope * power;

      const idx = 4 * (py * pw + px);
      if (isDark) {
        // Premultiplied-style alpha plate for clean transparent composition over Studio canvas
        const alpha = clip(amount / 255);
        data[idx] = Math.min(255, Math.round(255 * clip(r * (1 - 0.32 * v))));
        data[idx + 1] = Math.min(255, Math.round(255 * clip(g + 0.04 * v)));
        data[idx + 2] = Math.min(255, Math.round(255 * clip(b + 0.16 * v)));
        data[idx + 3] = Math.min(255, Math.round(255 * alpha));
      } else {
        // Light mode: delicate pastel air glow with controlled saturation
        const alpha = clip((amount / 255) * 0.58);
        data[idx] = Math.min(255, Math.round(255 * clip(r)));
        data[idx + 1] = Math.min(255, Math.round(255 * clip(g)));
        data[idx + 2] = Math.min(255, Math.round(255 * clip(b)));
        data[idx + 3] = Math.min(255, Math.round(255 * alpha));
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function buildLightPlates(geo: ComposerGeometry, isDark: boolean): LightPlates {
  const s = geo.compact ? 0.68 : 1;
  const boost = isDark ? 1.55 : 1.15;
  return {
    still: buildPlate(geo, 38 * s, 17 * s, 45 * boost, 0, isDark),
    rose: buildPlate(geo, 26 * s, 12 * s, 58 * boost, 1, isDark),
    violet: buildPlate(geo, 24 * s, 14 * s, 47 * boost, 2, isDark),
    soft: buildPlate(geo, 48 * s, 22 * s, 42 * boost, 2, isDark),
  };
}

export interface ActivationCurves {
  ambient: number;
  warm: number;
  cool: number;
  diffuse: number;
  highlight: number;
  drift: number;
  highlightXRatio: number;
}

export function evaluateActivation(t: number): ActivationCurves {
  const ambient = smoothstep(23, 335, t);
  const warm = smoothstep(0, 159, t) * (1 - smoothstep(159, 527, t));
  const cool = smoothstep(160, 438, t) * (1 - smoothstep(438, 946, t));
  const diffuse = smoothstep(160, 590, t) * (1 - smoothstep(590, ACTIVATION_DURATION_MS, t));
  const highlight = smoothstep(0, 107, t) * (1 - smoothstep(169, 862, t));
  const drift = 1 - Math.pow(1 - clip(t / 1140), 2);
  // Proportionally matches Lucid-Focus.html (354 -> 568 across 104..856)
  const highlightXRatio = 0.33 + 0.285 * smoothstep(65, 904, t);
  return { ambient, warm, cool, diffuse, highlight, drift, highlightXRatio };
}

export interface AgentTrailColors {
  primary: string;
  secondary: string;
  core: string;
}

export const AGENT_TRAIL_PALETTE: Record<ComposerAgentRole, AgentTrailColors> = {
  director: { primary: '#3b7bff', secondary: '#9e8cff', core: '#e4f4ff' },
  writer: { primary: '#9b5cff', secondary: '#f57cd6', core: '#fceaff' },
  art_director: { primary: '#ec4899', secondary: '#ffa470', core: '#fff0f5' },
  cinematographer: { primary: '#18b8f2', secondary: '#8eb4ff', core: '#e6fbff' },
  sound_designer: { primary: '#f97352', secondary: '#ffd25a', core: '#fff5e6' },
  script_engineer: { primary: '#f5a623', secondary: '#ff9070', core: '#fff8e5' },
  qc_reviewer: { primary: '#12d3a8', secondary: '#79c8ff', core: '#e5fff8' },
};
