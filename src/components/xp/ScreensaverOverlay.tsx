import React, { useEffect, useRef } from 'react';
import { ScreensaverId } from '../../types/os';

interface ScreensaverOverlayProps {
  mode: Exclude<ScreensaverId, 'none'>;
  text3dValue?: string;
  onExit: () => void;
}

export const ScreensaverOverlay: React.FC<ScreensaverOverlayProps> = ({
  mode,
  text3dValue = 'Windows 7',
  onExit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const startTs = performance.now();
    let startMouse: { x: number; y: number } | null = null;

    const handleMove = (e: MouseEvent) => {
      if (performance.now() - startTs < 450) return;
      if (!startMouse) {
        startMouse = { x: e.clientX, y: e.clientY };
        return;
      }
      if (Math.hypot(e.clientX - startMouse.x, e.clientY - startMouse.y) > 10) {
        onExit();
      }
    };
    const handleDismiss = () => {
      if (performance.now() - startTs < 350) return;
      onExit();
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mousedown', handleDismiss);
    window.addEventListener('keydown', handleDismiss);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mousedown', handleDismiss);
      window.removeEventListener('keydown', handleDismiss);
    };
  }, [onExit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;

    if (mode === 'mystify') {
      type Pt = { x: number; y: number; vx: number; vy: number };
      const makePoly = (hue: number) => ({
        hue,
        pts: Array.from({ length: 4 }, () => ({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          vx: (Math.random() * 2.8 + 1.6) * (Math.random() < 0.5 ? 1 : -1),
          vy: (Math.random() * 2.8 + 1.6) * (Math.random() < 0.5 ? 1 : -1),
        })) as Pt[],
        trail: [] as Array<{ pts: Array<{ x: number; y: number }>; hue: number }>,
      });
      const polys = [makePoly(195), makePoly(300)];

      const loop = () => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (const poly of polys) {
          poly.hue = (poly.hue + 0.35) % 360;
          for (const p of poly.pts) {
            p.x += p.vx;
            p.y += p.vy;
            if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
            if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
            p.x = Math.max(0, Math.min(canvas.width, p.x));
            p.y = Math.max(0, Math.min(canvas.height, p.y));
          }
          poly.trail.push({ pts: poly.pts.map((p) => ({ x: p.x, y: p.y })), hue: poly.hue });
          if (poly.trail.length > 26) poly.trail.shift();

          poly.trail.forEach((step, idx) => {
            const alpha = ((idx + 1) / poly.trail.length) * 0.85;
            ctx.beginPath();
            ctx.moveTo(step.pts[0].x, step.pts[0].y);
            for (let i = 1; i < step.pts.length; i++) ctx.lineTo(step.pts[i].x, step.pts[i].y);
            ctx.closePath();
            ctx.strokeStyle = `hsla(${step.hue}, 95%, 62%, ${alpha})`;
            ctx.lineWidth = idx === poly.trail.length - 1 ? 2.2 : 1.3;
            ctx.stroke();
          });
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    } else if (mode === 'ribbons') {
      const strands = Array.from({ length: 5 }, (_, i) => ({
        hue: i * 68 + 160,
        phase: i * 1.15,
        speed: 0.012 + i * 0.0022,
        ampX: 0.34 + i * 0.03,
        ampY: 0.36 + (i % 3) * 0.04,
      }));
      let t = 0;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const loop = () => {
        t += 1;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const cx = canvas.width / 2;
        const cy = canvas.height / 2;
        for (const s of strands) {
          const a = t * s.speed + s.phase;
          const x1 = cx + Math.sin(a * 1.1) * canvas.width * s.ampX;
          const y1 = cy + Math.cos(a * 0.85) * canvas.height * s.ampY;
          const x2 = cx + Math.cos(a * 0.72) * canvas.width * s.ampX;
          const y2 = cy + Math.sin(a * 1.25) * canvas.height * s.ampY;
          const cpx = cx + Math.sin(a * 0.5) * canvas.width * 0.25;
          const cpy = cy + Math.cos(a * 0.6) * canvas.height * 0.25;

          const grad = ctx.createLinearGradient(x1, y1, x2, y2);
          const h1 = (s.hue + t * 0.4) % 360;
          const h2 = (h1 + 65) % 360;
          grad.addColorStop(0, `hsla(${h1}, 95%, 60%, 0.75)`);
          grad.addColorStop(1, `hsla(${h2}, 95%, 65%, 0.75)`);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(cpx, cpy, x2, y2);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    } else if (mode === 'bubbles') {
      // Classic Win7 Bubbles floating transparently directly over the live desktop!
      const bubbles = Array.from({ length: 18 }, () => {
        const r = 24 + Math.random() * 44;
        return {
          x: r + Math.random() * Math.max(100, canvas.width - 2 * r),
          y: r + Math.random() * Math.max(100, canvas.height - 2 * r),
          vx: (Math.random() * 1.8 + 0.7) * (Math.random() < 0.5 ? 1 : -1),
          vy: (Math.random() * 1.8 + 0.7) * (Math.random() < 0.5 ? 1 : -1),
          r,
          hue: Math.random() * 360,
        };
      });

      const loop = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        for (let i = 0; i < bubbles.length; i++) {
          const b = bubbles[i];
          b.x += b.vx;
          b.y += b.vy;
          b.hue = (b.hue + 0.4) % 360;

          if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); }
          if (b.x + b.r > canvas.width) { b.x = canvas.width - b.r; b.vx = -Math.abs(b.vx); }
          if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy); }
          if (b.y + b.r > canvas.height) { b.y = canvas.height - b.r; b.vy = -Math.abs(b.vy); }

          // Elastic bubble-to-bubble collision
          for (let j = i + 1; j < bubbles.length; j++) {
            const o = bubbles[j];
            const dx = o.x - b.x;
            const dy = o.y - b.y;
            const dist = Math.hypot(dx, dy);
            const minD = b.r + o.r;
            if (dist > 0 && dist < minD) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              b.x -= nx * overlap;
              b.y -= ny * overlap;
              o.x += nx * overlap;
              o.y += ny * overlap;
              const dvx = b.vx - o.vx;
              const dvy = b.vy - o.vy;
              const p = dvx * nx + dvy * ny;
              if (p > 0) {
                b.vx -= p * nx;
                b.vy -= p * ny;
                o.vx += p * nx;
                o.vy += p * ny;
              }
            }
          }

          // Iridescent soap bubble body
          const grad = ctx.createRadialGradient(
            b.x - b.r * 0.3,
            b.y - b.r * 0.3,
            b.r * 0.08,
            b.x,
            b.y,
            b.r
          );
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
          grad.addColorStop(0.55, `hsla(${b.hue}, 85%, 75%, 0.14)`);
          grad.addColorStop(0.84, `hsla(${(b.hue + 90) % 360}, 95%, 68%, 0.38)`);
          grad.addColorStop(0.96, `hsla(${(b.hue + 190) % 360}, 95%, 78%, 0.65)`);
          grad.addColorStop(1, 'rgba(255, 255, 255, 0.85)');

          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = `hsla(${(b.hue + 40) % 360}, 90%, 82%, 0.72)`;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Glossy window highlight crescent
          ctx.beginPath();
          ctx.ellipse(
            b.x - b.r * 0.34,
            b.y - b.r * 0.34,
            b.r * 0.24,
            b.r * 0.12,
            -Math.PI / 4,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.fill();
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    } else if (mode === 'text3d') {
      let angle = 0;
      const loop = () => {
        angle += 0.025;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const cx = canvas.width / 2 + Math.sin(angle * 0.6) * Math.min(180, canvas.width * 0.18);
        const cy = canvas.height / 2 + Math.cos(angle * 0.45) * Math.min(90, canvas.height * 0.14);
        const scaleX = Math.cos(angle) * 0.85 + (Math.cos(angle) >= 0 ? 0.15 : -0.15);
        const tilt = Math.sin(angle * 0.7) * 0.14;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.scale(Math.abs(scaleX) < 0.12 ? 0.12 : scaleX, 1);
        ctx.font = '700 68px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 3D metallic extrusion layers
        for (let d = 14; d >= 1; d--) {
          ctx.fillStyle = `hsl(206, 78%, ${18 + (14 - d) * 2.2}%)`;
          ctx.fillText(text3dValue, d * 0.85, d * 0.75);
        }
        const faceGrad = ctx.createLinearGradient(0, -34, 0, 34);
        faceGrad.addColorStop(0, '#E8F7FF');
        faceGrad.addColorStop(0.45, '#59BFFF');
        faceGrad.addColorStop(0.55, '#197AD6');
        faceGrad.addColorStop(1, '#8CE0FF');
        ctx.fillStyle = faceGrad;
        ctx.fillText(text3dValue, 0, 0);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 1.2;
        ctx.strokeText(text3dValue, 0, 0);
        ctx.restore();

        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode, text3dValue]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99990,
        cursor: 'none',
        background: mode === 'bubbles' ? 'transparent' : '#000000',
      }}
    />
  );
};
