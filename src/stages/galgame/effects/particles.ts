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
  const scale = Math.max(.6, Math.min(w, h) / 720);

  if (kind === 'rays') {
    // Cinematic volumetric god-rays (Makoto Shinkai diagonal sunbeams + sunlit dust)
    c.save();
    c.globalCompositeOperation = 'screen';
    const ox = w * .82, oy = -h * .28;
    c.translate(ox, oy);
    c.rotate(.42 + .025 * Math.sin(t * .35));
    for (let i = 0; i < 14; i++) {
      const a = random(i * 13 + 3), width = (0.04 + a * 0.11) * w;
      const angle = (i - 7) * 0.055 + Math.sin(t * .28 + i) * 0.008;
      const pulse = 0.55 + 0.45 * Math.sin(t * (.4 + a * .5) + i * 2.1);
      c.save();
      c.rotate(angle);
      const g = c.createLinearGradient(0, 0, 0, h * 1.65);
      g.addColorStop(0, `rgba(255, 244, 214, ${(0.22 * pulse).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(255, 224, 178, ${(0.1 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 215, 165, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-width * 0.18, 0);
      c.lineTo(width * 0.18, 0);
      c.lineTo(width * 1.1, h * 1.65);
      c.lineTo(-width * 1.1, h * 1.65);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
    // Subtle sunlit dust floating inside the beams
    c.save();
    c.globalCompositeOperation = 'screen';
    for (let i = 1; i <= 36; i++) {
      const a = random(i + 201), b = random(i + 619), d = random(i + 911);
      const phase = (b + t * 0.028 * (0.5 + d)) % 1;
      const x = a * w + Math.sin(t * 0.6 + i) * 18;
      const y = (1 - phase) * h;
      const r = (1.5 + d * 3.2) * scale;
      c.globalAlpha = Math.sin(phase * Math.PI) * (0.25 + d * 0.45);
      light(c, x, y, r * 2.4, '#fff2cc');
    }
    c.restore();
    return;
  }

  const count = {
    rain: 170, storm: 380, snow: 120, hail: 95, blizzard: 240, fog: 14, shadows: 48,
    speed: 90, burst: 150, drop: 100, stars: 34, hearts: 22, feathers: 22, bokeh: 30, bubbles: 34,
    embers: 78, fireflies: 36, dust: 90, petals: 56, leaves: 34, fluff: 48,
  }[kind];

  for (let i = 1; i <= count; i++) {
    const a = random(i), b = random(i + 441), d = random(i + 829);
    // Depth-of-field sizing: foreground particles are slightly larger and brighter
    const depth = 0.4 + d * 1.05;
    const k = depth * scale;
    const wind = Math.sin(t * .78 + 24 * a);
    c.globalAlpha = .2 + d * .65;
    c.fillStyle = c.strokeStyle = '#fff9eb';
    c.lineWidth = Math.max(.6, k);

    if (kind === 'speed' || kind === 'drop' || kind === 'burst') {
      const f = (a + t * (1.2 + d)) % 1;
      c.globalAlpha *= .72;
      if (kind === 'burst') {
        const theta = tau * b, x = w * Math.cos(theta), y = h * Math.sin(theta), radius = .23 + f * .28;
        c.lineWidth = 1 + 4 * d; c.strokeStyle = i % 3 ? '#fff5e1' : '#001128';
        line(c, w / 2 + x * radius, h / 2 + y * radius, w / 2 + x, h / 2 + y);
      } else if (kind === 'speed') line(c, w * f, h * b, w * (f - .12 - d * .23), h * b);
      else line(c, w * b, h * f, w * b, h * (f + .15 + d * .12));
      continue;
    }

    if (kind === 'storm' || kind === 'rain' || kind === 'hail') {
      const storm = kind === 'storm';
      const p = (t * (storm ? 1.75 : 1.08) * (.55 + d) + b) % 1;
      const x = ((a + 1 - p * (storm ? .34 : .08)) % 1) * w;
      const y = p * (h + 40) - 20;
      c.globalAlpha *= storm ? .52 : .34;
      if (kind === 'hail') {
        disc(c, x, y - (p > .8 ? Math.sin((p - .8) * Math.PI * 5) * 42 : 0), 3.1 * k);
      } else if (storm && p > .91) {
        const r = (p - .91) * 130 * k;
        for (const sign of [-1, 1]) line(c, x, y, x + sign * r, y - r * .65);
      } else {
        const dx = k * (storm ? 15 : 2.2), dy = k * (storm ? 38 : 18);
        const g = c.createLinearGradient(x, y, x + dx, y - dy);
        g.addColorStop(0, 'rgba(220, 240, 255, 0.85)');
        g.addColorStop(1, 'rgba(220, 240, 255, 0)');
        c.strokeStyle = g;
        line(c, x, y, x + dx, y - dy);
      }
      continue;
    }

    const fast = kind === 'blizzard';
    const falling = fast || ['snow', 'leaves', 'feathers', 'petals', 'fluff'].includes(kind);
    const velocity = fast ? .48 : kind === 'embers' ? .2 : kind === 'petals' ? .095 : falling ? .11 : .04;
    const phase = (b + t * velocity * (.45 + d)) % 1;
    const y = (falling ? phase : 1 - phase) * (h + 90) - 45;
    const x = ((a + 1 + (fast ? phase * .75 : kind === 'petals' ? phase * .22 : phase * .1)) % 1) * (w + 90) - 45 + wind * (kind === 'petals' ? 38 : 26);

    if (kind === 'fog' || kind === 'shadows') {
      c.globalAlpha *= kind === 'fog' ? .22 : .65;
      light(c, x, y, kind === 'fog' ? w * .4 : k * 84, kind === 'fog' ? '#c8daf0' : '#12062b');
      continue;
    }

    if (kind === 'bokeh') {
      // Optical lens bokeh: soft luminous disc + delicate glowing rim
      const palette = ['#ffd4b8', '#ffbfd8', '#ffe8a8', '#b8deff'];
      const color = palette[i % palette.length];
      const r = (14 + d * 36) * scale;
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.1 + b * 29);
      c.save();
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = (0.12 + d * 0.16) * pulse;
      const g = c.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, `${color}55`);
      g.addColorStop(0.76, `${color}aa`);
      g.addColorStop(0.92, `${color}dd`);
      g.addColorStop(1, `${color}00`);
      c.fillStyle = g;
      disc(c, x, y, r);
      c.restore();
      continue;
    }

    if (kind === 'fireflies' || kind === 'embers') {
      const color = kind === 'embers' ? '#ff6a24' : '#ffe885';
      const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * (1.8 + a * 1.4) + b * 37));
      c.save();
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = (0.25 + d * 0.65) * pulse;
      light(c, x, y, k * 22, color);
      c.fillStyle = '#fffce8';
      disc(c, x, y, 2.2 * k);
      c.restore();
      continue;
    }

    if (kind === 'bubbles') {
      const r = k * 12;
      c.save();
      c.globalAlpha = (0.22 + d * 0.45) * Math.sin(phase * Math.PI);
      const g = c.createRadialGradient(x - r * .3, y - r * .3, r * .1, x, y, r);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      g.addColorStop(0.7, 'rgba(186, 232, 255, 0.12)');
      g.addColorStop(1, 'rgba(195, 238, 255, 0.72)');
      c.fillStyle = g;
      disc(c, x, y, r);
      c.fillStyle = 'rgba(255, 255, 255, 0.9)';
      disc(c, x - r * .35, y - r * .35, r * .18);
      c.restore();
      continue;
    }

    if (kind === 'snow' || fast || kind === 'dust') {
      // 3-layer photographic snow / dust: far soft mist, mid crisp crystal, near bokeh flake
      const isNear = d > 0.82 && kind !== 'dust';
      const r = k * (kind === 'dust' ? 2.2 : isNear ? 7.2 : 3.2);
      c.save();
      c.globalAlpha = isNear ? 0.36 : kind === 'dust' ? 0.55 : 0.45 + d * 0.48;
      if (isNear) {
        light(c, x, y, r * 2.1, '#ffffff');
      } else if (kind !== 'dust' && d > 0.52) {
        // Delicate 6-arm snow crystal with soft inner glow
        light(c, x, y, r * 2.0, '#e8f4ff');
        c.translate(x, y); c.rotate(t * .4 + a * tau);
        c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = Math.max(.7, r * .22);
        for (let arm = 0; arm < 3; arm++) { c.rotate(Math.PI / 3); line(c, 0, -r * 1.15, 0, r * 1.15); }
      } else {
        light(c, x, y, r * 1.85, kind === 'dust' ? '#ffecc4' : '#ffffff');
      }
      c.restore();
      continue;
    }

    c.save();
    c.translate(x, y);
    c.rotate(wind * .85 + (falling ? t * (.45 + a * .9) : 0));
    c.scale(k, k);

    if (kind === 'stars') {
      const twinkle = 0.5 + 0.5 * Math.sin(t * (2.2 + a * 2) + b * 41);
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = (0.25 + d * 0.7) * twinkle;
      light(c, 0, 0, 14, '#ffe5a8');
      c.scale(0.65 + twinkle * 0.6, 0.65 + twinkle * 0.6);
      c.fillStyle = '#fff9e6';
      c.beginPath();
      c.moveTo(0, -13); c.quadraticCurveTo(1.5, -1.5, 10, 0);
      c.quadraticCurveTo(1.5, 1.5, 0, 13); c.quadraticCurveTo(-1.5, 1.5, -10, 0);
      c.quadraticCurveTo(-1.5, -1.5, 0, -13);
      c.fill();
    } else if (kind === 'hearts') {
      const fade = Math.sin(phase * Math.PI);
      c.globalAlpha = (0.3 + d * 0.55) * fade;
      light(c, 0, -2, 16, '#ff9dbb');
      const g = c.createLinearGradient(0, -14, 0, 10);
      g.addColorStop(0, '#ffd1e0');
      g.addColorStop(1, '#ff7ca3');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 9);
      c.bezierCurveTo(-18, -3, -8, -16, 0, -6);
      c.bezierCurveTo(8, -16, 18, -3, 0, 9);
      c.fill();
    } else if (kind === 'fluff') {
      line(c, 0, 9, 0, -2);
      for (let j = -3; j < 4; j++) line(c, 0, -2, j * 1.7, -7 + j * j * .36);
    } else if (kind === 'feathers') {
      c.rotate(.6);
      const g = c.createLinearGradient(0, -18, 0, 18);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#dbe8f8');
      c.fillStyle = g;
      c.beginPath(); c.ellipse(0, 0, 5, 19, .15, 0, tau); c.fill();
      c.strokeStyle = 'rgba(131, 153, 182, 0.65)'; line(c, -2, 18, 2, -15);
    } else if (kind === 'petals') {
      // 3-layer depth-of-field sakura petal with soft crease highlight & foreground bokeh
      const isNear = d > 0.84;
      if (isNear) {
        c.globalAlpha = 0.34;
        c.scale(1.65, 1.65);
        light(c, 0, 0, 13, '#ffc2da');
      }
      const tumble = 0.25 + 0.75 * Math.abs(Math.cos(t * (1.25 + a) + b * 17));
      c.scale(tumble, 1);
      const g = c.createRadialGradient(-2, -3, 1, 0, 0, 12);
      g.addColorStop(0, '#fff9fc');
      g.addColorStop(0.55, i % 3 === 0 ? '#ffd6e7' : '#ffb8d4');
      g.addColorStop(1, i % 2 === 0 ? '#f48fb1' : '#ff9ec2');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 10.5);
      c.bezierCurveTo(-8.5, 4.5, -9.5, -6.5, -3.2, -11);
      c.lineTo(0, -7.8);
      c.lineTo(3.2, -11);
      c.bezierCurveTo(9.5, -6.5, 8.5, 4.5, 0, 10.5);
      c.closePath();
      c.fill();
      // Subtle translucent petal crease
      c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = .7;
      line(c, 0, 8, 0, -6);
    } else {
      // Authentic 5-lobe Japanese maple leaf (momiji) with warm autumn gradient & veins
      const isNear = d > 0.85;
      if (isNear) { c.globalAlpha = 0.42; c.scale(1.5, 1.5); }
      const tumble = 0.35 + 0.65 * Math.abs(Math.cos(t * (1.1 + a) + b * 13));
      c.scale(tumble, 1);
      const g = c.createLinearGradient(0, -14, 0, 12);
      if (i % 3 === 0) { g.addColorStop(0, '#ff6b4a'); g.addColorStop(1, '#b81d24'); }
      else if (i % 3 === 1) { g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#d94816'); }
      else { g.addColorStop(0, '#ffd166'); g.addColorStop(1, '#e76f51'); }
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 10);
      c.lineTo(-2, 4); c.lineTo(-10, 6); c.lineTo(-6, 1); c.lineTo(-13, -3);
      c.lineTo(-5, -3); c.lineTo(-8, -11); c.lineTo(-2, -6); c.lineTo(0, -15);
      c.lineTo(2, -6); c.lineTo(8, -11); c.lineTo(5, -3); c.lineTo(13, -3);
      c.lineTo(6, 1); c.lineTo(10, 6); c.lineTo(2, 4);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(110, 24, 12, 0.45)'; c.lineWidth = .8;
      line(c, 0, 12, 0, -11); line(c, 0, 2, -8, -2); line(c, 0, 2, 8, -2);
    }
    c.restore();
  }
}
