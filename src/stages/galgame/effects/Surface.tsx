import { useLayoutEffect, useRef } from 'react';
import type { Frame } from '../engine/run';
import type { Work } from '../work';
import { framing, impact, post, texture, transition } from './composite';
import { particles } from './particles';
import { loadMask } from './mask';
import { pose } from './pose';

function capture(work: Work, frame: Frame, width: number, height: number, invalidate: () => void, expression?: string) {
  const buffer = document.createElement('canvas');
  buffer.width = width; buffer.height = height;
  const ctx = buffer.getContext('2d')!;
  const portrait = height >= width;
  const images: HTMLImageElement[] = [];
  function image(key: string) {
    const img = new Image(); img.src = work.url(key); images.push(img);
    if (!img.complete) img.onload = invalidate;
    return img;
  }
  const { background, actors } = frame.world;
  const bg = background && image(background);
  const target = frame.prompt.kind === 'say' ? frame.prompt.direction?.target ?? frame.prompt.speaker : undefined;
  const cast = Object.entries(actors).flatMap(([slot, actor]) => {
    if (!actor) return [];
    const face = actor.actor === target && expression ? work.story.manifest.actors[actor.actor].expressions[expression] : undefined;
    return [{ slot, img: image(face ?? actor.image) }];
  });
  return {
    buffer,
    draw() {
      ctx.clearRect(0,0,width,height);
      if (bg && bg.naturalWidth) {
        const s = Math.max(width / bg.naturalWidth, height / bg.naturalHeight);
        const w = bg.naturalWidth * s, h = bg.naturalHeight * s;
        ctx.drawImage(bg,(width-w)*.54,(height-h)/2,w,h);
      }
      for (const { slot, img } of cast) {
        if (!img.naturalWidth) continue;
        const { x, y, height: ratio } = pose(slot,portrait,frame.prompt.kind === 'say');
        const h = height * ratio, w = h * img.naturalWidth / img.naturalHeight;
        ctx.drawImage(img,width*x-w/2,height*y,w,h);
      }
    },
    dispose() { for (const img of images) img.onload = null; },
  };
}

/** One bounded, scene-local compositor. Still frames and completed finite effects stop scheduling work. */
export function Surface({ work, frame, previous, paused, snap, reduced, expression, offsetMs }: {
  work: Work; frame: Frame; previous?: Frame; expression?: string; paused: boolean; snap: boolean; reduced: boolean; offsetMs?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const d = frame.prompt.kind === 'say' ? frame.prompt.direction : undefined;
  const time = useRef(0);
  const controlled = offsetMs !== undefined;
  const paint = useRef<(() => void) | undefined>(undefined);
  // The cut clock also drives paused seeks. Keep decoded layers across samples of the same shot.
  useLayoutEffect(() => {
    if (offsetMs !== undefined) {
      time.current = offsetMs / 1000;
      paint.current?.();
    }
  }, [offsetMs]);
  const filter = d?.atmosphere;
  const sample = !!filter && ['wave','heat','glitch','rgb','radial','streak'].includes(filter);
  const grain = filter === 'film' || filter === 'crt';
  const active = d && (sample || grain || d.particle || d.framing || d.impact || (d.transition && previous));
  useLayoutEffect(() => {
    const el = canvas.current, c = el?.getContext('2d');
    if (!el || !c || !d) return;
    let id = 0, last = -Infinity;
    const start = performance.now();
    let old: ReturnType<typeof capture> | undefined, src: ReturnType<typeof capture> | undefined;
    const clock = time.current;
    const moving = filter === 'wave' || filter === 'glitch' || filter === 'heat';
    const still = sample && !moving ? document.createElement('canvas') : undefined;
    const mask = d.mask && previous && !snap && !reduced ? loadMask(work.url(d.mask), refresh) : undefined;
    function run(fn: () => void) { c!.save(); fn(); c!.restore(); }
    function draw(now: number) {
      id = 0;
      if (!controlled && now-last < 32) { id = requestAnimationFrame(draw); return; }
      last = now;
      const t = time.current = controlled ? time.current : paused || reduced ? clock : clock + Math.max(0, now - start) / 1000;
      const finite = !snap && !reduced;
      c!.clearRect(0,0,el!.width,el!.height);
      if (still) c!.drawImage(still,0,0);
      else if (src && sample) run(() => post(c!,src!.buffer,filter,t));
      if (grain) run(() => texture(c!,filter,t));
      if (d!.particle) run(() => particles(c!,d!.particle!,t));
      if (d!.framing) run(() => framing(c!,d!.framing!,t));
      if (finite && d!.impact === 'hitstop' && t < .09 && src) c!.drawImage(src.buffer,0,0);
      else if (finite && d!.impact && t < 1.45) run(() => impact(c!,src?.buffer,d!.impact!,d!.impact === 'hitstop' ? Math.max(0,t-.09) : t));
      if (finite && old && d!.transition && t < 1.1) {
        const progress = t / 1.1;
        run(() => transition(c!,old!.buffer,d!.transition!,progress,mask?.frame(progress,old!.buffer)));
      }
      if (!controlled && !reduced && !paused && (d!.particle || grain || d!.framing === 'camera' || d!.framing === 'window' || d!.framing === 'drops' ||
          moving || (finite && ((d!.impact && t < 1.45) || (old && t < 1.1))))) id = requestAnimationFrame(draw);
    }
    function refresh() {
      src?.draw(); old?.draw();
      if (still && src) {
        still.width = src.buffer.width; still.height = src.buffer.height;
        const target = still.getContext('2d');
        if (target) post(target,src.buffer,filter,0);
      }
      last = -Infinity; cancelAnimationFrame(id); draw(performance.now());
    }
    let initialized = false;
    function resize() {
      const scale = Math.min(1.5, devicePixelRatio, 1280 / Math.max(1,el!.clientWidth,el!.clientHeight));
      const w = Math.max(1,Math.round(el!.clientWidth*scale)), h = Math.max(1,Math.round(el!.clientHeight*scale));
      if (initialized && w === el!.width && h === el!.height) return;
      initialized = true;
      src?.dispose(); old?.dispose();
      el!.width = w; el!.height = h;
      if (previous && d!.transition && !snap && !reduced) {
        const finalFace = previous.prompt.kind === 'say' ? previous.prompt.direction?.cues?.filter(cue => cue.expression).pop()?.expression : undefined;
        old = capture(work,previous,w,h,refresh,finalFace);
      }
      if (sample || d!.impact === 'slice' || d!.impact === 'hitstop') src = capture(work,frame,w,h,refresh,expression);
      refresh();
    }
    if (controlled) paint.current = () => draw(0);
    resize();
    const observer = new ResizeObserver(resize); observer.observe(el);
    return () => { paint.current = undefined; cancelAnimationFrame(id); observer.disconnect(); mask?.dispose(); old?.dispose(); src?.dispose(); };
  }, [d, frame, work, previous, paused, snap, reduced, sample, filter, grain, expression, controlled]);
  return active ? <canvas ref={canvas} className="vn-surface" aria-hidden="true" /> : null;
}
