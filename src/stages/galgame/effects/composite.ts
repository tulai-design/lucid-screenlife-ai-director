import type { Direction } from '../engine/protocol.ts';
import { disc, light, line, random, tau } from './particles.ts';

type Context = CanvasRenderingContext2D;
type Image = HTMLCanvasElement;

/** Reveal the live stage underneath a frozen, decoded previous scene. */
export function transition(c: Context, old: Image, type: NonNullable<Direction['transition']>, p: number, mask?: Image) {
  const { width: w, height: h } = c.canvas;
  if (type === 'rule' && mask) {
    c.drawImage(mask,0,0);
    return;
  }
  if (type === 'page') {
    const x = w*(1-p), fold = Math.sin(p*Math.PI)*w*.17;
    c.save(); c.beginPath(); c.rect(0,0,x,h); c.clip(); c.drawImage(old,0,0); c.restore();
    const shadow = c.createLinearGradient(x-fold,0,x+fold,0);
    shadow.addColorStop(0,'#fff4e5'); shadow.addColorStop(.44,'#a0948c');
    shadow.addColorStop(.5,'#14112394'); shadow.addColorStop(1,'#16041200');
    c.fillStyle=shadow; c.beginPath(); c.moveTo(x,0); c.lineTo(x+fold,h); c.lineTo(x-fold,h); c.fill(); return;
  }
  if (type === 'rip' || type === 'zip') {
    const x = w*(1.12*p-.06);
    c.beginPath(); c.moveTo(w,0);
    for (let i=0; i<=120; i++) {
      const dx = type === 'rip' ? (.5-random(i))*.045 : (i%4 < 2 ? -.012 : .012);
      c.lineTo(x+dx*w, i*h/120);
    }
    c.lineTo(w,h); c.closePath(); c.strokeStyle=type==='rip' ? '#fff5d7' : '#b3b4c4';
    c.lineWidth=type==='rip' ? 12 : 6; c.stroke(); c.clip();
  }
  if (type === 'black' || type === 'white') {
    if (p < .5) c.drawImage(old,0,0);
    c.fillStyle = type; c.globalAlpha = 1 - Math.abs(p * 2 - 1); c.fillRect(0,0,w,h); return;
  }
  if (type === 'blink' || type === 'shutter') {
    if (p < .5) c.drawImage(old,0,0);
    const y = (1 - Math.abs(p * 2 - 1)) * .53 * h;
    c.fillStyle = '#03070d'; c.fillRect(0,0,w,y); c.fillRect(0,h-y,w,y);
    if (type === 'shutter') { c.fillStyle = '#fff'; c.globalAlpha = Math.max(0,1 - Math.abs(.53 - p) * 8); c.fillRect(0,0,w,h); }
    return;
  }
  if (type === 'cross' || type === 'rule') c.globalAlpha = 1 - p;
  if (type === 'slide') { c.drawImage(old,-p * w,0); return; }
  if (type === 'wipe' || type === 'down') {
    c.beginPath(); c.rect(type === 'wipe' ? w*p : 0, type === 'down' ? h*p : 0,w,h); c.clip();
  } else if (type === 'blinds') {
    c.beginPath(); for (let i = 0; i < 13; i++) c.rect(0,(i+p)*h/13,w,h/13*(1-p)); c.clip();
  } else if (type === 'diagonal') {
    c.beginPath(); c.moveTo(w*1.4*p,0); c.lineTo(w,0); c.lineTo(w,h); c.lineTo(w*(1.4*p-.4),h); c.clip();
  } else if (type === 'iris' || type === 'clock') {
    c.beginPath(); const r = Math.hypot(w,h) * .51;
    if (type === 'iris') { c.rect(0,0,w,h); c.moveTo(w/2+r*p,h/2); c.arc(w/2,h/2,r*p,0,tau); }
    else { c.moveTo(w/2,h/2); c.arc(w/2,h/2,r,(p-.25)*tau,tau*.75); }
    c.clip('evenodd');
  } else if (type === 'sand' || type === 'ink') {
    const cell = Math.max(4, Math.ceil(w/156));
    c.beginPath();
    for (let y=0;y<h;y+=cell) for (let x=0;x<w;x+=cell) {
      const m = type === 'sand' ? random(x + w*y) : Math.hypot(x/w-.5,y/h-.5)*1.1 + .08*Math.sin(x*.06) + .07*Math.cos(y*.05) + random(y*w+x)*.1;
      if (m >= p) c.rect(x,y,cell,cell);
    }
    c.clip();
  }
  c.drawImage(old,0,0);
}

export function post(c: Context, src: Image, type: Direction['atmosphere'], t: number) {
  const { width: w, height: h } = src;
  if (type === 'wave' || type === 'heat' || type === 'glitch') {
    const band = type === 'glitch' ? Math.ceil(h / 34) : 3;
    for (let y=0;y<h;y+=band) {
      const r = random(y+Math.floor(t*9)*71);
      const dx = type === 'glitch' ? (r > .78 ? (r-.9)*w*.64 : 0) : type === 'wave' ? Math.sin(t*3+y*.039)*14 : Math.sin(y*.12+t*7)*5*y/h;
      c.drawImage(src,0,y,w,band,dx,y,w,band);
      if (type === 'glitch' && r > .9) { c.fillStyle = '#6bfcf74a'; c.fillRect(0,y,w,band); }
    }
  } else if (type === 'rgb') {
    const input = src.getContext('2d')!.getImageData(0,0,w,h).data;
    const result = c.createImageData(w,h), output = result.data;
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const i=(y*w+x)*4;
      output[i]=input[i+(x+7<w?28:0)]; output[i+1]=input[i+1];
      output[i+2]=input[i+2-(x>6?28:0)]; output[i+3]=input[i+3];
    }
    c.putImageData(result,0,0);
  } else if (type === 'radial' || type === 'streak') {
    c.globalAlpha = .21;
    for (let n=10;n>0;n--) {
      const a = type === 'radial' ? .011*n : 0;
      c.drawImage(src,a ? -w*a/2 : n*4,-h*a/2,w*(1+a),h*(1+a));
    }
  }
}
export function texture(c: Context, type: Direction['atmosphere'], t: number) {
  const { width: w, height: h } = c.canvas;
  if (type === 'film' || type === 'crt') {
    const frame = Math.floor(t * 10);
    c.fillStyle = '#ffffff56';
    for (let i=0;i<1800;i++) c.fillRect(random(i+frame)*w,random(i*4+frame)*h,type === 'crt' ? 4 : 1.6,1.4);
    if (type === 'film') {
      for (let n=0;n<5;n++) c.fillRect(random(n*23)*w+random(frame)*3,0,.6,h);
    } else {
      c.fillStyle = '#02132e57'; for (let y=0;y<h;y+=4) c.fillRect(0,y,w,2);
      c.fillStyle = '#b0fffc25'; c.fillRect(0, (t*.35%1)*h, w, h*.07);
    }
  }
}
export function framing(c: Context, kind: NonNullable<Direction['framing']>, t: number) {
  const { width: w, height: h } = c.canvas;
  const r = Math.min(w,h);
  if (kind === 'camera') {
    c.strokeStyle = '#fff'; c.lineWidth = 2;
    for (const x of [.07,.93]) for (const y of [.16,.84]) {
      line(c,x*w,y*h,(x < .5 ? x+.08 : x-.08)*w,y*h); line(c,x*w,y*h,x*w,(y<.5?y+.09:y-.09)*h);
    }
    c.fillStyle = '#ff574b'; disc(c,w*.115,h*.218,r*.012); c.fillStyle = '#fff'; c.font = `bold ${Math.max(13,r*.029)}px monospace`;
    c.fillText(`REC   ${new Date(t * 1000).toISOString().slice(11,19)}`, w*.115+r*.022, h*.23);
  } else if (kind === 'drops') {
    for (let i=0;i<34;i++) {
      const x = random(i)*w, y = ((random(i+70)+t*.018)%1)*h, a = 3+random(i+130)*14;
      c.fillStyle = '#cedcf432'; disc(c,x,y,a); c.strokeStyle='#f4ffffb0'; c.lineWidth=2;
      c.beginPath(); c.arc(x,y,a*.8,3.5,4.8); c.stroke();
    }
  } else if (kind === 'window') {
    c.strokeStyle = '#081427'; c.lineWidth = r*.09; c.strokeRect(0,h*.06,w,h*.8);
    c.fillStyle = '#071224e3'; c.fillRect(w*(1-t*.4%1),0,r*.07,h);
  } else {
    c.fillStyle = '#03050a'; c.beginPath(); c.rect(0,0,w,h);
    if (kind === 'keyhole') {
      const x=w*.54, y=h*.35, a=r*.23;
      c.moveTo(x+a*.5,y+a*.866); c.arc(x,y,a,Math.PI/3,Math.PI*2/3,true);
      c.lineTo(x-a,h*.82); c.lineTo(x+a,h*.82);
    } else {
      const a=Math.min(r*.36,w*.235), x=w/2, y=h*.44;
      c.moveTo(x,y-a*.6); c.arc(x+a*.8,y,a,Math.PI*1.205,Math.PI*2.795);
      c.arc(x-a*.8,y,a,.205*Math.PI,1.795*Math.PI);
    }
    c.closePath(); c.fill('evenodd');
  }
}
export function impact(c: Context, src: Image | undefined, kind: NonNullable<Direction['impact']>, t: number) {
  const { width:w, height:h } = c.canvas;
  const r = Math.min(w,h), p = Math.min(1, Math.max(0, t / 1.35));
  if (kind === 'slice' && src) {
    const dx = Math.sin(p*Math.PI) * w * .052;
    for (const sign of [-1,1]) {
      c.save(); c.beginPath(); c.moveTo(0,h*.68); c.lineTo(w,h*.15); c.lineTo(w,h*sign*2); c.lineTo(0,h*sign*2); c.clip();
      c.drawImage(src,sign*dx,0); c.restore();
    }
    c.strokeStyle = '#fff'; c.lineWidth = 6*(1-p); line(c,0,h*.68,w,h*.15); return;
  }
  c.translate(w * .52, h * .44);
  const fade = Math.min(1, p * 5) * Math.min(1, (1 - p) * 2.2);
  c.globalAlpha = fade;
  c.globalCompositeOperation = 'screen';

  if (kind === 'circle') {
    // Layered Type-Moon / anime sacred geometry magic circle
    const ease = 1 - Math.pow(1 - Math.min(1, p * 2.6), 3);
    const a = r * .33 * ease;
    light(c, 0, 0, a * 1.45, '#38bdf8');
    light(c, 0, 0, a * .85, '#ffe69a');

    // Outer clockwise ring + rune ticks + cardinal orbs
    c.save();
    c.rotate(t * .45);
    c.shadowBlur = 18; c.shadowColor = '#38bdf8'; c.strokeStyle = '#e0f7ff';
    for (const [ratio, lw] of [[1, 2.2], [.93, 1.2], [.82, 1.8], [.78, .9]] as const) {
      c.lineWidth = lw; c.beginPath(); c.arc(0, 0, a * ratio, 0, tau); c.stroke();
    }
    // 36 arcane dial ticks & glyph bars between .82 and .93
    for (let i = 0; i < 36; i++) {
      c.save(); c.rotate(i * tau / 36);
      c.lineWidth = i % 3 === 0 ? 1.8 : .9;
      c.strokeStyle = i % 3 === 0 ? '#fff3c4' : 'rgba(186, 238, 255, 0.78)';
      line(c, 0, -a * .82, 0, -a * (i % 3 === 0 ? .93 : .88));
      if (i % 6 === 0) {
        c.fillStyle = '#fff9e0';
        disc(c, 0, -a * .965, 3.2);
        c.beginPath(); c.arc(0, -a * .875, a * .055, 0, tau); c.stroke();
      }
      c.restore();
    }
    // Inscribed hexagram (two opposing equilateral triangles)
    c.strokeStyle = '#fff0b8'; c.shadowColor = '#fbbf24'; c.shadowBlur = 14; c.lineWidth = 1.6;
    for (const offset of [0, Math.PI / 3]) {
      c.beginPath();
      for (let i = 0; i <= 3; i++) {
        const ang = offset + i * tau / 3 - Math.PI / 2;
        const x = Math.cos(ang) * a * .78, y = Math.sin(ang) * a * .78;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.restore();

    // Inner counter-rotating octagram & core sanctuary
    c.save();
    c.rotate(-t * .75);
    c.strokeStyle = '#bae6fd'; c.shadowColor = '#38bdf8'; c.shadowBlur = 16; c.lineWidth = 1.4;
    c.beginPath(); c.arc(0, 0, a * .48, 0, tau); c.stroke();
    c.beginPath(); c.arc(0, 0, a * .42, 0, tau); c.stroke();
    for (const offset of [0, Math.PI / 4]) {
      c.beginPath();
      for (let i = 0; i <= 4; i++) {
        const ang = offset + i * tau / 4;
        const x = Math.cos(ang) * a * .48, y = Math.sin(ang) * a * .48;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.fillStyle = '#fffbe6'; disc(c, 0, 0, a * .06);
    c.restore();

    // Rising mana motes around the circle
    for (let i = 0; i < 24; i++) {
      const ang = random(i * 19) * tau;
      const dist = a * (.3 + random(i * 31) * .85);
      const rise = ((p * 1.4 + random(i * 7)) % 1) * a * .55;
      const x = Math.cos(ang) * dist, y = Math.sin(ang) * dist - rise;
      light(c, x, y, 7 + random(i) * 8, i % 2 ? '#7dd3fc' : '#fde68a');
    }
    return;
  }

  if (kind === 'ring' || kind === 'hitstop') {
    const a = r * Math.sqrt(p) * .56;
    c.shadowBlur = 22; c.shadowColor = '#7dd3fc'; c.strokeStyle = '#e0f7ff';
    c.lineWidth = 10 * (1 - p); c.beginPath(); c.arc(0, 0, a, 0, tau); c.stroke();
    c.lineWidth = 3 * (1 - p); c.strokeStyle = '#fff7d6'; c.beginPath(); c.arc(0, 0, a * .86, 0, tau); c.stroke();
    if (kind === 'hitstop') light(c, 0, 0, r * .7 * (1 - p), '#fff3c5');
    return;
  }

  if (kind === 'slash' || kind === 'cross' || kind === 'claw' || kind === 'beam') {
    const count = kind === 'cross' ? 2 : kind === 'claw' ? 3 : 1;
    for (let i = 0; i < count; i++) {
      c.save();
      c.rotate(kind === 'beam' ? 0 : i === 1 && kind === 'cross' ? .52 : -.48);
      c.translate(0, (i - (count - 1) / 2) * 32);
      const reach = w * .72 * Math.min(1, p * 4.5);
      const thick = (kind === 'beam' ? 38 : 16) * (1 - p * .85);
      c.shadowColor = kind === 'beam' ? '#60a5fa' : '#93c5fd'; c.shadowBlur = 28;
      const g = c.createLinearGradient(-reach, 0, reach, 0);
      g.addColorStop(0, 'rgba(186,230,253,0)');
      g.addColorStop(.5, '#ffffff');
      g.addColorStop(1, 'rgba(186,230,253,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-reach, 0);
      c.quadraticCurveTo(0, -thick, reach, 0);
      c.quadraticCurveTo(0, thick * .45, -reach, 0);
      c.fill();
      c.restore();
    }
    return;
  }

  if (kind === 'lightning' || kind === 'crack') {
    c.strokeStyle = kind === 'lightning' ? '#e0f7ff' : 'rgba(255,255,255,0.85)';
    c.shadowBlur = kind === 'lightning' ? 26 : 4; c.shadowColor = '#60a5fa';
    if (kind === 'lightning') light(c, 0, 0, r * .6 * (1 - p), '#93c5fd');
    for (let n = 0; n < (kind === 'lightning' ? 4 : 16); n++) {
      c.save();
      c.rotate(kind === 'lightning' ? (n - 1.5) * .32 : random(n) * tau);
      c.lineWidth = kind === 'lightning' ? (n < 2 ? 3.5 : 1.6) * (1 - p * .5) : 1.5;
      let x = 0, y = kind === 'lightning' ? -h * .55 : 0;
      c.beginPath(); c.moveTo(x, y);
      for (let j = 0; j < 18; j++) {
        x += (random(j + n * 43) - .5) * r * .11;
        y += h * .055;
        c.lineTo(x, y);
      }
      c.stroke();
      c.restore();
    }
    return;
  }

  if (kind === 'ice') {
    // Crystalline frost bloom + faceted 6-point hexagonal ice shards
    light(c, 0, 0, r * .46 * (1 - p * .4), '#7dd3fc');
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * tau + random(i) * .25;
      const dist = r * (.06 + Math.sqrt(p) * (.18 + random(i + 51) * .34));
      const len = r * (.05 + random(i + 97) * .09) * (1 - p * .35);
      const wid = len * .28;
      c.save();
      c.translate(Math.cos(ang) * dist, Math.sin(ang) * dist);
      c.rotate(ang);
      c.shadowColor = '#38bdf8'; c.shadowBlur = 12;
      const g = c.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0, 'rgba(186, 230, 253, 0.15)');
      g.addColorStop(.55, 'rgba(224, 247, 255, 0.92)');
      g.addColorStop(1, 'rgba(125, 211, 252, 0.35)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(len, 0); c.lineTo(0, -wid); c.lineTo(-len * .6, 0); c.lineTo(0, wid); c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = .9; c.stroke();
      c.restore();
    }
    return;
  }

  // fire, smoke, sparks
  for (let i = 0; i < 54; i++) {
    const a = tau * random(i), b = random(i + 73), dist = r * Math.sqrt(p) * (.1 + b * .4);
    const x = Math.cos(a) * dist, y = Math.sin(a) * dist - p * r * .18;
    if (kind === 'smoke' || kind === 'fire') {
      if (kind === 'smoke') c.globalCompositeOperation = 'source-over';
      light(c, x * .56, y * .6, r * (.1 + .1 * p), kind === 'smoke' ? '#7b859c' : i % 4 === 0 ? '#fff4b8' : i % 2 ? '#fb923c' : '#ef4444');
    } else {
      c.strokeStyle = i % 2 ? '#fde68a' : '#fb923c'; c.lineWidth = 2.2 * (1 - p * .5);
      line(c, x, y, x * .84, y * .84);
      light(c, x, y, 6, '#fde047');
    }
  }
}
