// The moving background: slow-drifting glows (CSS) and "forge embers" (canvas) that rise,
// flicker, link into faint paths when they pass close, and drift aside from the mouse.
// Light on purpose: the frame rate is capped, it pauses in a hidden tab, and with
// prefers-reduced-motion it draws one still frame.

import { useEffect, useRef } from 'react';

type Ember = { x: number; y: number; vx: number; vy: number; r: number; tint: 0 | 1; phase: number };

const TINTS = ['245,168,60', '122,183,255']; // ember, tide
const LINK = 110; // px: embers closer than this are joined by a faint line
const PUSH = 120; // px: radius the mouse clears around itself

export function Background() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let embers: Ember[] = [];
    let raf = 0;
    let last = 0;
    const mouse = { x: -1e4, y: -1e4 };

    const spawn = (atBottom = false): Ember => ({
      x: Math.random() * w,
      y: atBottom ? h + 8 : Math.random() * h,
      vx: (Math.random() - 0.5) * 0.12,
      vy: -(0.1 + Math.random() * 0.32),
      r: 0.6 + Math.random() * 1.7,
      tint: Math.random() < 0.8 ? 0 : 1,
      phase: Math.random() * Math.PI * 2,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const widthChanged = Math.abs(window.innerWidth - w) > 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // A phone's address bar changes the height while scrolling: keep the embers then.
      if (widthChanged || embers.length === 0) {
        const count = Math.round(Math.min(80, Math.max(24, (w * h) / 19000)));
        embers = Array.from({ length: count }, () => spawn());
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const e of embers) {
        e.phase += 0.018;
        e.x += e.vx + Math.sin(e.phase) * 0.14;
        e.y += e.vy;
        const dx = e.x - mouse.x;
        const dy = e.y - mouse.y;
        const d = Math.hypot(dx, dy);
        if (d < PUSH && d > 0) {
          const f = ((PUSH - d) / PUSH) * 1.4;
          e.x += (dx / d) * f;
          e.y += (dy / d) * f;
        }
        if (e.y < -10 || e.x < -20 || e.x > w + 20) Object.assign(e, spawn(true));
      }
      ctx.lineWidth = 1;
      for (let i = 0; i < embers.length; i++) {
        for (let j = i + 1; j < embers.length; j++) {
          const a = embers[i];
          const b = embers[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK) {
            ctx.strokeStyle = `rgba(245,168,60,${((1 - d / LINK) * 0.09).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      for (const e of embers) {
        const flicker = 0.55 + 0.45 * Math.sin(e.phase * 2.3);
        ctx.fillStyle = `rgba(${TINTS[e.tint]},${(0.12 + flicker * 0.38).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 1000 / 45) return; // about 45 frames a second is plenty for embers
      last = t;
      draw();
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onLeave = () => {
      mouse.x = -1e4;
      mouse.y = -1e4;
    };

    resize();
    if (still) draw();
    else raf = requestAnimationFrame(loop);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="aurora-wrap">
        <div className="aurora aurora-a" />
        <div className="aurora aurora-b" />
        <div className="aurora aurora-c" />
      </div>
      <canvas ref={canvasRef} className="absolute inset-0" />
      {/* Keeps text readable: the edges sit darker than the middle. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_35%,rgb(11_16_25/0.65))]" />
    </div>
  );
}
