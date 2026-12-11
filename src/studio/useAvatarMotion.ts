import { useEffect, type RefObject } from 'react';

type Face = {
  host: HTMLElement; features: SVGGElement; background: SVGRectElement;
  x: number; y: number; visible: boolean;
};

// Enhance the installed boring-avatars Beam SVG without replacing its seeded
// shapes. Individual translate composes with the library's SVG transform.
// One pointer listener/frame serves the few explicitly animated portraits.
const faces = new Set<Face>();
let pointer: { x: number; y: number } | undefined;
let frame: number | undefined;
let stop: (() => void) | undefined;

function paint(face: Face) {
  face.features.style.translate = `${(face.x * 4.2).toFixed(3)}px ${(face.y * 3.4).toFixed(3)}px`;
  face.background.style.translate = `${(face.x * 1.4).toFixed(3)}px ${(face.y * 1.4).toFixed(3)}px`;
}
function wake() {
  if (frame !== undefined || document.hidden || ![...faces].some(face => face.visible)) return;
  frame = requestAnimationFrame(tick);
}
function tick() {
  frame = undefined;
  let moving = false;
  for (const face of faces) {
    if (!face.visible) continue;
    const box = face.host.getBoundingClientRect();
    const dx = pointer ? pointer.x - box.x - box.width / 2 : 0;
    const dy = pointer ? pointer.y - box.y - box.height / 2 : 0;
    const scale = Math.max(140, Math.hypot(dx, dy));
    const targetX = dx / scale, targetY = dy / scale;
    face.x += (targetX - face.x) * .12; face.y += (targetY - face.y) * .12;
    if (Math.abs(targetX - face.x) + Math.abs(targetY - face.y) > .002) moving = true;
    else { face.x = targetX; face.y = targetY; }
    paint(face);
  }
  if (moving) wake();
}
function listen() {
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    pointer = { x: event.clientX, y: event.clientY }; wake();
  };
  const reset = () => { pointer = undefined; wake(); };
  const visibility = () => {
    if (document.hidden) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined; pointer = undefined;
      for (const face of faces) { face.host.dataset.motion = 'paused'; face.x = face.y = 0; paint(face); }
    } else {
      for (const face of faces) face.host.dataset.motion = face.visible ? 'active' : 'paused';
      wake();
    }
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('blur', reset);
  window.addEventListener('resize', wake, { passive: true });
  document.addEventListener('scroll', wake, { passive: true, capture: true });
  document.documentElement.addEventListener('pointerleave', reset);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('blur', reset);
    window.removeEventListener('resize', wake); document.removeEventListener('scroll', wake, true);
    document.documentElement.removeEventListener('pointerleave', reset); document.removeEventListener('visibilitychange', visibility);
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined; pointer = undefined;
  };
}

export function useAvatarMotion(ref: RefObject<HTMLSpanElement | null>, enabled: boolean, seed: string) {
  useEffect(() => {
    const host = ref.current;
    if (!enabled || !host) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let cleanup: (() => void) | undefined;
    function update() {
      cleanup?.(); cleanup = undefined;
      if (reduced.matches || !host) return;
      const features = host.querySelector<SVGGElement>(':scope > svg > g > g');
      const background = host.querySelector<SVGRectElement>(':scope > svg > g > rect[transform]');
      if (!features || !background) return;
      const face: Face = { host, features, background, x: 0, y: 0, visible: false };
      const phase = Array.from(seed).reduce((value, char) => ((value * 31 + char.charCodeAt(0)) >>> 0), 0);
      host.style.setProperty('--avatar-blink-duration', `${3.6 + (phase % 23) / 10}s`);
      host.style.setProperty('--avatar-blink-delay', `${-(phase % 31) / 10}s`);
      host.dataset.motion = 'paused';
      faces.add(face); stop ??= listen();
      const observer = new IntersectionObserver(([entry]) => {
        face.visible = entry.isIntersecting;
        host.dataset.motion = face.visible && !document.hidden ? 'active' : 'paused';
        wake();
      });
      observer.observe(host);
      cleanup = () => {
        observer.disconnect(); faces.delete(face);
        features.style.removeProperty('translate'); background.style.removeProperty('translate');
        host.style.removeProperty('--avatar-blink-duration'); host.style.removeProperty('--avatar-blink-delay');
        delete host.dataset.motion;
        if (!faces.size) { stop?.(); stop = undefined; }
      };
    }
    update(); reduced.addEventListener('change', update);
    return () => { reduced.removeEventListener('change', update); cleanup?.(); };
  }, [ref, enabled, seed]);
}
