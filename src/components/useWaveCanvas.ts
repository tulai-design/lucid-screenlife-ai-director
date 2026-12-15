import { useEffect, useRef } from 'react';

type PaintWave = (ctx: CanvasRenderingContext2D, width: number, height: number, seconds: number) => void;

/** Static frame for reduced motion. Hidden tabs and hidden responsive variants do no work. */
export function useWaveCanvas(paint: PaintWave) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0, height = 0, frame = 0, last = 0;
    const tick = (now: number) => {
      if (now - last >= 1000 / 24) {
        ctx.clearRect(0, 0, width, height);
        paint(ctx, width, height, now / 1000);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height || document.hidden) return;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.scale(ratio, ratio);
      paint(ctx, width, height, still.matches ? 0 : performance.now() / 1000);
      if (!still.matches) frame = requestAnimationFrame(tick);
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(canvas);
    still.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      still.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [paint]);
  return ref;
}
