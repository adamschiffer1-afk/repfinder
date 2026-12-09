'use client';
import { useEffect, useRef, useState } from 'react';
import { isChristmasSeason } from '@/lib/seasonal';

/**
 * Light snowfall over the whole page: small soft dots plus a few ❄ flakes.
 * One <canvas>, no clicks caught, paused while the tab is hidden, and a still
 * scattering of flakes for people who prefer reduced motion.
 */
export default function Snowfall() {
  const canvasRef = useRef(null);
  const [on, setOn] = useState(false);

  useEffect(() => { setOn(isChristmasSeason()); }, []);

  useEffect(() => {
    if (!on) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0, height = 0, flakes = [], frame = 0, last = performance.now();

    const makeFlake = (anywhere) => {
      const glyph = Math.random() < 0.12;
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -20,
        r: glyph ? 7 + Math.random() * 6 : 0.8 + Math.random() * 1.8,
        speed: glyph ? 18 + Math.random() * 18 : 22 + Math.random() * 45, // px per second
        sway: 8 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.6,
        angle: Math.random() * Math.PI,
        alpha: glyph ? 0.18 + Math.random() * 0.22 : 0.25 + Math.random() * 0.5,
        glyph,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, Math.max(28, width / 20)) * (still ? 0.5 : 1));
      flakes = Array.from({ length: count }, () => makeFlake(true));
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        const x = f.x + Math.sin(f.phase) * f.sway;
        ctx.globalAlpha = f.alpha;
        if (f.glyph) {
          ctx.save();
          ctx.translate(x, f.y);
          ctx.rotate(f.angle);
          ctx.fillStyle = '#ffffff';
          ctx.font = `${f.r * 2}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('❄', 0, 0);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.speed * dt;
        f.phase += dt * 0.8;
        f.angle += f.spin * dt;
        if (f.y > height + 20) flakes[i] = makeFlake(false);
      }
      draw();
      frame = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !still) { last = performance.now(); frame = requestAnimationFrame(tick); }
    };

    resize();
    if (still) draw(); else frame = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [on]);

  if (!on) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, zIndex: 900, pointerEvents: 'none' }}
    />
  );
}
