import { useWaveCanvas } from '../components/useWaveCanvas';

function paintDockWave(ctx: CanvasRenderingContext2D, width: number, height: number, t: number) {
  const compact = width < 350;
  const columns = Math.ceil(width / (compact ? 3.4 : 4.1));
  const rows = compact ? 10 : 14;
  const tau = 2 * Math.PI;
  const baseline = height - 22;
  const crest = .5 + .23 * Math.sin(t * .64);
  const tint = ctx.createLinearGradient(0, 0, width, 0);
  tint.addColorStop(0, '#7a99ff');
  tint.addColorStop(.31, '#81f5ff');
  tint.addColorStop(.51, '#c6d9ff');
  tint.addColorStop(.72, '#dbadff');
  tint.addColorStop(1, '#ff95bf');

  // Sweep a small patch of diffuse light underneath the closest fold.
  ctx.save();
  ctx.translate(crest * width, baseline);
  ctx.scale(width * .23, 28);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, '#d2f4ff96');
  light.addColorStop(1, '#b6c7ff00');
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  ctx.fillStyle = tint;
  for (let row = -rows; row <= rows; row++) {
    const v = row / rows;
    const falloff = Math.cos(v * Math.PI / 2);
    ctx.globalAlpha = falloff * falloff * (compact ? .56 : .8);
    ctx.beginPath();
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const phase = (u - crest) * tau * 1.72;
      const curl = tau * 1.18 * u - t * .86 + .9 * v;
      const rise = 10 * Math.cos(phase + .65 * v) + 5 * Math.sin(2 * curl);
      const fold = v * (17 + 11 * Math.sin(curl)) + 4 * Math.sin(phase + v * 3.2 + t * 1.13);
      const x = u * width + v * 14 * Math.cos(curl);
      const y = baseline - (rise + fold) * (compact ? .56 : 1);
      const radius = (.94 + .39 * Math.cos(phase - v)) * Math.sin(Math.PI * u) ** .6;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, tau);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function DockLight() {
  const ref = useWaveCanvas(paintDockWave);
  return <span className="cinema-dock-light" aria-hidden="true"><canvas ref={ref} /></span>;
}
