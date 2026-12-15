import { clip, gauss, roundedRectDistance, smoothstep, type ComposerGeometry } from './composerLight';

const SPRITE_STEPS = 9;
const SPRITE_SIZE = 48;

const spriteCache: Partial<Record<'dark' | 'light', HTMLCanvasElement[]>> = {};

/**
 * Pre-renders 9 temperature-stepped 4-point star / soft halftone dot sprites.
 * Preserves the crisp 4-point star silhouette at small sizes and softens into
 * a diffused dot at the outer rim, matching Google AI Era & Lucid-Focus.html.
 */
function getDotSprites(isDark: boolean): HTMLCanvasElement[] {
  const key = isDark ? 'dark' : 'light';
  const cached = spriteCache[key];
  if (cached) return cached;

  const sprites = Array.from({ length: SPRITE_STEPS }, (_, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_SIZE;
    canvas.height = SPRITE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const weight = i / (SPRITE_STEPS - 1);
    const r = Math.round(isDark ? 255 - 92 * weight : 228 - 118 * weight);
    const g = Math.round(isDark ? 151 + 19 * weight : 82 + 46 * weight);
    const b = Math.round(isDark ? 216 + 39 * weight : 186 + 64 * weight);
    const rgb = `${r} ${g} ${b}`;
    const mid = SPRITE_SIZE / 2;
    ctx.translate(mid, mid);
    ctx.scale(mid, mid);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, `rgb(${rgb} / 42%)`);
    glow.addColorStop(1, `rgb(${rgb} / 0%)`);
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.beginPath();
    ctx.moveTo(0, -.9);
    for (let arm = 0; arm < 4; arm++) {
      ctx.quadraticCurveTo(.15, -.15, .9, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.fill();
    return canvas;
  });

  spriteCache[key] = sprites;
  return sprites;
}

/**
 * Renders the staggered diagonal Dynamic Halftone wave around the composer contour.
 * Emerges from below at ~30ms, crests around 300-450ms, dissolves into the diffuse
 * glow by 1090ms, and completely disappears for t >= 1100ms.
 */
export function drawDynamicHalftone(
  ctx: CanvasRenderingContext2D,
  geo: ComposerGeometry,
  t: number,
  drift: number,
  isDark: boolean,
): void {
  if (t < 30 || t >= 1100) return;

  const go = smoothstep(32, 142, t) * (1 - smoothstep(450, 1090, t));
  if (go <= 0.002) return;

  const sprites = getDotSprites(isDark);
  const { width: W, height: H, bx: X, by: Y, bw: BW, bh: BH, radius: R, compact } = geo;

  const pitch = compact ? 10.8 : 12.6;
  const step = pitch / 2;
  const bottomLimit = Y + BH + (compact ? 14 : 20);
  const startY = Y + BH + (compact ? 8 : 14);
  const travel = BH + (compact ? 38 : 66);
  const height =
    startY -
    travel * (1 - Math.pow(1 - clip((t - 38) / 448), 1.38)) -
    (compact ? 12 : 21) * smoothstep(430, 1020, t);
  const center = 0.23 + 0.56 * smoothstep(110, 840, t);
  const maxDist = compact ? 44 : 76;
  const waveAmp = compact ? 5 : 9;
  const basePeakAlpha = isDark ? 0.56 : 0.4;

  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

  const rowStart = Math.max(0, Math.floor(8 / step));
  const rowEnd = Math.ceil((H - 8) / step);
  const colEnd = Math.ceil((W - 14) / pitch);

  for (let row = rowStart; row <= rowEnd; row++) {
    const py = 10 + row * step;
    if (py > bottomLimit + 10) break;
    const xOffset = (row % 2) * step + 12;

    for (let ix = 0; ix <= colEnd; ix++) {
      const px = ix * pitch + xOffset;
      if (px > W - 10) break;
      if (px > X + R && px < X + BW - R && py > Y + 24 && py < Y + BH - 16) continue;

      // Bend both axes of one continuous mesh. The folds control scale and light,
      // independently of the slower rose-to-violet change in temperature.
      const u = (px - X) / BW;
      const v = (py - Y) / 64;
      const wave = Math.sin(8 * u + 1.2 * v - 3.5 * drift);
      const fold = Math.cos(9.3 * u - 1.7 * v - 4 * drift + 0.65 * wave);
      const depth = 0.5 + 0.5 * fold;
      const x = px + waveAmp * (Math.sin(v * 2 + u * 4 - drift) + 0.45 * fold);
      const y = py - waveAmp * drift + waveAmp * (wave + 0.64 * fold);
      if (y > bottomLimit || y < 4) continue;

      const d = roundedRectDistance(x, y, X, Y, BW, BH, R);
      if (d < -4 || d > maxDist) continue;

      const upper = 1 - smoothstep(Y, Y + BH, y);
      const across = gauss((u - center) / 0.28);
      const reach = (compact ? 14 : 19) + (compact ? 8 : 11) * upper + (compact ? 8 : 11) * across + (compact ? 5 : 7) * wave;
      const rim =
        gauss((d - 3 - 6 * drift) / Math.max(4, reach)) *
        smoothstep(6, 32, y) *
        (1 - smoothstep(bottomLimit - 18, bottomLimit, y));
      const progress = gauss((y - height - 8 * wave) / (37 + drift * 7));
      const a = rim * progress * (0.66 + 0.34 * across) * (0.28 + 0.72 * depth) * go;

      if (a < 0.012) continue;

      const radius = (compact ? 1.1 : 1.35) + (compact ? 2.9 : 3.7) * Math.pow(a, 0.64);
      ctx.globalAlpha = clip(basePeakAlpha * Math.pow(a, 0.88) * (0.48 + 0.52 * upper));
      const temp = clip((t - 200) / 545 + 0.25 * (0.4 - u));
      const sprite = sprites[Math.round(temp * (SPRITE_STEPS - 1))];
      ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  ctx.restore();
}
