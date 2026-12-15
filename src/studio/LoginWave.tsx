import { useEffect, useRef } from 'react';

/** One continuous sheet of dots. Folding the sheet changes their density and brightness. */
export default function LoginWave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const dark = document.documentElement.classList.contains('dark');
    let width = 0, height = 0, frame = 0, last = 0;
    const tau = Math.PI * 2;

    function paint(t: number) {
      if (!ctx || !width || !height) return;
      ctx.clearRect(0, 0, width, height);
      const compact = width < 800;
      const columns = Math.ceil(width / (compact ? 4 : 5));
      const rows = compact ? 30 : 44;
      const drift = Math.sin(t * .37);
      const depth = Math.min(height * .21, width * .28, 210);
      const origin = height * (compact ? .4 : .67);
      for (let i = 0; i <= rows; i++) {
        const v = i / rows * 2 - 1;
        const edge = Math.cos(v * Math.PI / 2);
        ctx.globalAlpha = (dark ? .72 : .57) * Math.pow(edge, 1.5);
        ctx.beginPath();
        for (let j = -8; j <= columns + 8; j++) {
          const u = j / columns;
          const phase = tau * u;
          const curl = phase * 1.45 - 1.2 + drift * .55;
          const x = u * width + depth * v * .14 * Math.cos(curl);
          const center = .86 * Math.sin(phase - .13 + drift * .15) - .23 * Math.sin(phase * 2 + .55 - t * .22);
          const fold = v * (.95 * Math.sin(curl) + .38) + .21 * Math.sin(phase * 1.9 + v * 3.5 + t * .46);
          const y = origin + depth * (center + fold);
          const glint = .5 + .5 * Math.cos(phase * 2.6 - t * .6 + v * 1.8);
          const radius = (.44 + glint * .85) * (.62 + edge * .38) * (compact ? .82 : 1);
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, tau);
        }
        ctx.fill();
      }
    }

    function tick(now: number) {
      if (now - last >= 1000 / 24) {
        paint(now / 1000);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      if (!ctx || document.hidden) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.scale(ratio, ratio);
      const tint = ctx.createLinearGradient(0, 0, width, 0);
      tint.addColorStop(0, dark ? '#5095ff' : '#4081ec');
      tint.addColorStop(.34, dark ? '#758cff' : '#6d71ec');
      tint.addColorStop(.66, dark ? '#bf8fff' : '#9962dd');
      tint.addColorStop(1, dark ? '#fa92d8' : '#dd70b6');
      ctx.fillStyle = tint;
      paint(still.matches ? 0 : performance.now() / 1000);
      if (!still.matches) frame = requestAnimationFrame(tick);
    }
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
  }, []);
  return <canvas className="studio-login-wave" aria-hidden="true" ref={ref} />;
}
