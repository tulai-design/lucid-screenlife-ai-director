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
  c.translate(w*.52,h*.42); c.globalAlpha = Math.min(1,(1-p)*2);
  c.strokeStyle = '#fff9c9'; c.fillStyle = '#fff'; c.lineWidth = 2;
  if (kind === 'circle' || kind === 'ring' || kind === 'hitstop') {
    const a = r*(kind === 'circle' ? .29 * Math.min(1,p*4) : Math.sqrt(p)*.53);
    c.rotate(t); c.shadowBlur=15; c.shadowColor='#4bcbff'; c.strokeStyle='#cefdff';
    for (const size of [a,a*.93]) { c.lineWidth=kind==='circle'?2:10*(1-p); c.beginPath();c.arc(0,0,size,0,tau);c.stroke(); }
    if (kind === 'circle') for(let i=0;i<12;i++) {
      c.rotate(tau/12); line(c,0,-a,a*.8,a*.47); disc(c,0,-a,4);
    }
    if (kind === 'hitstop') light(c,0,0,r*(1-p),'#fff3c5');
  } else if (kind === 'slash' || kind === 'cross' || kind === 'claw' || kind === 'beam') {
    c.shadowColor='#7bdfff'; c.shadowBlur=25;
    for (let i=0;i<(kind==='cross'?2:kind==='claw'?3:1);i++) {
      c.save(); c.rotate(kind==='beam'?0:i===1&&kind==='cross'?.51:-.51); c.translate(0,i*36);
      const width = kind==='beam' ? 35 : 13; c.lineWidth=width*(1-p);
      line(c,-w,0,w*Math.min(1,p*7-.56),0); c.restore();
    }
  } else if (kind === 'lightning' || kind === 'crack') {
    c.strokeStyle = kind === 'lightning' ? '#d7f3ff' : '#ffffffc9';
    c.shadowBlur = kind === 'lightning' ? 20 : 3; c.shadowColor='#6e99ff';
    for (let n=0;n<(kind === 'lightning'?3:15);n++) {
      c.save(); c.rotate(kind === 'lightning' ? (n-1)*.5 : random(n)*tau); c.lineWidth = kind==='lightning'?4:1.6;
      let x=0,y=kind==='lightning'?-h*.5:0;
      for(let j=0;j<16;j++){const nx=(random(j+n*43)-.5)*r*.105,ny=y+h*.053;line(c,x,y,nx,ny); x=nx; y=ny;}
      c.restore();
    }
  } else for(let i=0;i<60;i++) {
    const a = tau*random(i), b = random(i+73), dist = r*Math.sqrt(p)*(.14+b*.38);
    const x = Math.cos(a)*dist,y = Math.sin(a)*dist - p*r*.13;
    if (kind === 'smoke' || kind === 'fire') {
      light(c,x*.54,y*.58,r*(.12 + .09*p),kind === 'smoke' ? '#79819a' : i%3?'#fa5515':'#ffdf54');
    } else {
      c.strokeStyle = kind==='ice'?'#a4faff':'#ffb039'; c.lineWidth=kind==='ice'?6:2;
      line(c,x,y,x*(kind==='ice'?.47:.89),y*(kind==='ice'?.47:.89));
    }
  }
}
