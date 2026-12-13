import type { Direction } from '../engine/protocol.ts';

export const tau = Math.PI * 2;
export function random(seed: number) {
  const x = Math.sin(seed * 71.317 + 8.29) * 48391.317;
  return x - Math.floor(x);
}
export function line(c: CanvasRenderingContext2D, x: number, y: number, u: number, v: number) {
  c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
}
export function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath(); c.arc(x, y, r, 0, tau); c.fill();
}
export function light(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, `${color}00`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

// Positions depend only on seed, viewport and elapsed scene time. No per-frame object pools or timers.
export function particles(c: CanvasRenderingContext2D, kind: NonNullable<Direction['particle']>, t: number) {
  const { width: w, height: h } = c.canvas;
  const scale = Math.max(.6, Math.min(w,h) / 720);
  if (kind === 'rays') {
    c.translate(w * .85, -h * .42); c.rotate(.36 + .05 * Math.sin(t * .4));
    const g = c.createLinearGradient(0,0,0,h * 1.6);
    g.addColorStop(0, '#fff9cdec'); g.addColorStop(1, '#fff0aa00'); c.fillStyle = g;
    for (let i = 0; i < 18; i++) {
      c.rotate(.054); c.globalAlpha = random(i) * .42; c.beginPath(); c.moveTo(0,0);
      c.lineTo(-random(i + 8) * w * .16, h * 1.65); c.lineTo(w * .024, h * 1.65); c.fill();
    }
    return;
  }
  const count = { rain: 180, storm: 435, snow: 135, hail: 105, blizzard: 280, fog: 13, shadows: 54,
    speed: 95, burst: 170, drop: 110, stars: 33, hearts: 19, feathers: 21, bokeh: 27, bubbles: 35,
    embers: 85, fireflies: 33, dust: 110, petals: 50, leaves: 32, fluff: 55 }[kind];
  for (let i = 1; i <= count; i++) {
    const a = random(i), b = random(i + 441), d = random(i + 829), k = (.45 + d) * scale;
    const wind = Math.sin(t * .83 + 24 * a);
    c.globalAlpha = .23 + d * .65;
    c.fillStyle = c.strokeStyle = '#fff9eb'; c.lineWidth = Math.max(.6, k);
    if (kind === 'speed' || kind === 'drop' || kind === 'burst') {
      const f = (a + t * (1.2 + d)) % 1;
      c.globalAlpha *= .72;
      if (kind === 'burst') {
        const theta = tau * b, x = w * Math.cos(theta), y = h * Math.sin(theta), radius = .23 + f * .28;
        c.lineWidth = 1 + 4 * d; c.strokeStyle = i % 3 ? '#fff5e1' : '#001128';
        line(c,w / 2 + x * radius,h / 2 + y * radius,w / 2 + x,h / 2 + y);
      } else if (kind === 'speed') line(c, w * f, h * b, w * (f - .12 - d * .23), h * b);
      else line(c, w * b, h * f, w * b, h * (f + .15 + d * .12));
      continue;
    }
    if (kind === 'storm' || kind === 'rain' || kind === 'hail') {
      const storm = kind === 'storm';
      const p = (t * (storm ? 1.8 : 1.1) * (.55 + d) + b) % 1;
      const x = ((a + 1 - p * (storm ? .36 : .09)) % 1) * w;
      const y = p * (h + 40) - 20;
      c.globalAlpha *= storm ? .56 : .35;
      if (kind === 'hail') disc(c, x, y - (p > .8 ? Math.sin((p - .8) * Math.PI * 5) * 42 : 0), 3.3 * k);
      else if (storm && p > .91) {
        const r = (p - .91) * 130 * k;
        for (const sign of [-1,1]) line(c,x,y,x + sign * r,y - r * .65);
      } else line(c,x,y,x + k * (storm ? 16 : 2),y - k * (storm ? 38 : 15));
      continue;
    }
    const fast = kind === 'blizzard';
    const falling = fast || ['snow','leaves','feathers','petals','fluff'].includes(kind);
    const velocity = fast ? .52 : kind === 'embers' ? .23 : falling ? .12 : .045;
    const phase = (b + t * velocity * (.45 + d)) % 1;
    const y = (falling ? phase : 1 - phase) * (h + 80) - 40;
    const x = ((a + 1 + (fast ? phase * .78 : phase * .11)) % 1) * (w + 70) - 35 + wind * 29;
    if (kind === 'fog' || kind === 'shadows') {
      c.globalAlpha *= kind === 'fog' ? .25 : .7;
      light(c,x,y, kind === 'fog' ? w * .39 : k * 84,kind === 'fog' ? '#c3d5ec' : '#14072f'); continue;
    }
    if (kind === 'fireflies' || kind === 'embers' || kind === 'bokeh') {
      const color = kind === 'embers' ? '#ff6219' : kind === 'fireflies' ? '#ffed8e' : i % 2 ? '#f6a78b' : '#93ccff';
      c.globalAlpha *= .64 + Math.sin(t * 2 + b * 37) * .35;
      if (kind === 'bokeh') { c.globalAlpha *= .33; c.fillStyle = color; disc(c,x,y,k * 37); }
      else { light(c,x,y,k * 17,color); c.fillStyle = '#fff9dc'; disc(c,x,y,2.1 * k); }
      continue;
    }
    if (kind === 'bubbles') {
      c.beginPath(); c.arc(x,y,k * 11,0,tau); c.strokeStyle = '#bceaff'; c.stroke(); disc(c,x - k * 4,y - k * 6,2 * k); continue;
    }
    if (kind === 'snow' || fast || kind === 'dust') { disc(c,x,y,k * (kind === 'dust' ? 1.4 : 2.9)); continue; }
    c.save(); c.translate(x,y); c.rotate(wind * .75 + (falling ? t * (.5 + a) : 0)); c.scale(k,k);
    if (kind === 'stars') {
      c.scale(1 + wind * .5,1 + wind * .5); c.fillStyle = '#ffdf9f';
      c.beginPath(); c.moveTo(0,-14); c.lineTo(2,-2); c.lineTo(9,0); c.lineTo(2,2);
      c.lineTo(0,14); c.lineTo(-2,2); c.lineTo(-9,0); c.lineTo(-2,-2); c.fill();
    } else if (kind === 'hearts') {
      c.fillStyle = '#ff83a1'; c.beginPath(); c.moveTo(0,9); c.bezierCurveTo(-22,-4,-6,-16,0,-6); c.bezierCurveTo(6,-16,22,-4,0,9); c.fill();
    } else if (kind === 'fluff') {
      line(c,0,9,0,-2); for (let j = -3; j < 4; j++) line(c,0,-2,j * 1.7,-7 + j * j * .36);
    } else if (kind === 'feathers') {
      c.rotate(.6); c.beginPath(); c.ellipse(0,0,5,19,.15,0,tau); c.fill(); line(c,-4,25,3,-14);
      c.strokeStyle = '#8399b6'; line(c,-2,15,2,-15);
    } else {
      c.scale(.3 + Math.abs(wind),1); c.fillStyle = kind === 'petals' ? (i % 2 ? '#ffe0ed' : '#ff9ec0') : i % 2 ? '#e44225' : '#f89536';
      c.beginPath(); c.moveTo(0,10); c.bezierCurveTo(-7,2,-8,-14,0,-7); c.bezierCurveTo(8,-14,7,2,0,10); c.fill();
      if (kind === 'leaves') { c.strokeStyle = '#81301c'; line(c,0,-6,0,14); }
    }
    c.restore();
  }
}
