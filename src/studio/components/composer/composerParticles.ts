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
    const img = ctx.createImageData(SPRITE_SIZE, SPRITE_SIZE);
    const p = img.data;

    // Color ramp: warm rose-magenta -> cool lavender-blue
    const r = isDark ? 255 - 92 * weight : 228 - 118 * weight;
    const g = isDark ? 131 + 22 * weight : 82 + 46 * weight;
    const b = isDark ? 214 + 41 * weight : 186 + 64 * weight;

    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < SPRITE_SIZE; x++) {
        const dx = Math.abs(x - 23.5) / 24;
        const dy = Math.abs(y - 23.5) / 24;
        const dist = Math.hypot(dx, dy);
        const diamond = Math.pow(Math.pow(dx, 0.79) + Math.pow(dy, 0.79), 1 / 0.79);
        const alpha = 0.45 * gauss(dist / 0.44) + 0.55 * (1 - smoothstep(0.22, 0.68, diamond));
        const idx = 4 * (y * SPRITE_SIZE + x);
        p[idx] = Math.round(r);
        p[idx + 1] = Math.round(g);
        p[idx + 2] = Math.round(b);
        p[idx + 3] = Math.round(255 * clip(alpha));
      }
    }

    ctx.putImageData(img, 0, 0);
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

  const pitch = compact ? 11.2 : 9.4;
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
  const waveAmp = compact ? 2.1 : 2.85;
  const basePeakAlpha = isDark ? 0.42 : 0.30;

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
      const x = ix * pitch + xOffset;
      if (x > W - 10) break;

      // Skip the interior of the composer box so text stays 100% pure
      if (x > X + R && x < X + BW - R && py > Y + 14 && py < Y + BH - 4) continue;

      const u = (x - X) / Math.max(1, BW);
      const wave = Math.sin(6.3 * u - 3.5 * drift);
      const y = py - (compact ? 6 : 9) * drift + waveAmp * wave * (0.4 + drift);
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
      const a = rim * progress * (0.62 + 0.38 * across) * go;

      if (a < 0.012) continue;

      const radius = (compact ? 1.55 : 1.86) + (compact ? 2.5 : 3.3) * Math.pow(a, 0.69) + 1.15 * smoothstep(435, 930, t);
      ctx.globalAlpha = clip(basePeakAlpha * Math.pow(a, 0.88) * (0.48 + 0.52 * upper));
      const temp = clip((t - 200) / 545 + 0.25 * (0.4 - u));
      const sprite = sprites[Math.round(temp * (SPRITE_STEPS - 1))];
      ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  ctx.restore();
}
