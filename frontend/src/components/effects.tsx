// A few effects, each with one job:
//   useTilt   Home's feature tiles lean toward the pointer (or finger, while pressed):
//             they are the doors into the app, so they invite a touch.
//   burst     sparks from the tap point when a skill is marked as learned.
//   LockOn    Job Hunter's target brackets close around a job you've marked.
// Everything is still with prefers-reduced-motion.

import React, { useCallback, useRef } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// -------------------------------------------------------------------- tilt
/** Pointer handlers that drive the `.tilt` CSS variables. Mouse: on hover. Touch: while pressed. */
export function useTilt<T extends HTMLElement>({ max = 7, depth = 6 }: { max?: number; depth?: number } = {}) {
  const pressed = useRef(false);

  const set = (el: T, e: React.PointerEvent<T>, sink: boolean) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-py * max).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(px * max).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${((px + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${((py + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--tz', sink ? `${-depth}px` : '0px');
    el.dataset.tilting = 'true';
  };
  const reset = (el: T) => {
    pressed.current = false;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--tz', '0px');
    delete el.dataset.tilting;
  };

  return {
    onPointerMove: useCallback((e: React.PointerEvent<T>) => {
      if (reduced()) return;
      if (e.pointerType === 'mouse' || pressed.current) set(e.currentTarget, e, pressed.current);
    }, []), // eslint-disable-line react-hooks/exhaustive-deps
    onPointerDown: useCallback((e: React.PointerEvent<T>) => {
      if (reduced()) return;
      pressed.current = true;
      set(e.currentTarget, e, true);
    }, []), // eslint-disable-line react-hooks/exhaustive-deps
    onPointerUp: useCallback((e: React.PointerEvent<T>) => {
      pressed.current = false;
      if (e.pointerType === 'mouse') set(e.currentTarget, e, false);
      else reset(e.currentTarget);
    }, []), // eslint-disable-line react-hooks/exhaustive-deps
    onPointerLeave: useCallback((e: React.PointerEvent<T>) => reset(e.currentTarget), []), // eslint-disable-line react-hooks/exhaustive-deps
    onPointerCancel: useCallback((e: React.PointerEvent<T>) => reset(e.currentTarget), []), // eslint-disable-line react-hooks/exhaustive-deps
  };
}

// ------------------------------------------------------------------- burst
/** Sparks from the tap point. Call with the click or pointer event. */
export function burst(e: { clientX: number; clientY: number }, color = 'var(--color-mint)') {
  // A keyboard press reports (0, 0): no sparks in the corner of the screen.
  if (reduced() || (e.clientX === 0 && e.clientY === 0)) return;
  const host = document.createElement('span');
  host.className = 'burst';
  host.style.left = `${e.clientX}px`;
  host.style.top = `${e.clientY}px`;
  host.style.color = color;
  for (let i = 0; i < 10; i++) {
    const spark = document.createElement('i');
    spark.style.setProperty('--a', `${i * 36 + (i % 2) * 12}deg`);
    spark.style.setProperty('--d', `${26 + (i % 3) * 10}px`);
    host.appendChild(spark);
  }
  document.body.appendChild(host);
  setTimeout(() => host.remove(), 700);
}

// ------------------------------------------------------------ Job Hunter
/** Target brackets around a marked job. They show on hover (mouse) and stay while `locked`. */
export const LockOn: React.FC<{ locked?: boolean; className?: string; children: React.ReactNode }> = ({
  locked = false,
  className = '',
  children,
}) => (
  <div className={`lock ${className}`} data-locked={locked}>
    <span className="lock-c lock-tl" aria-hidden />
    <span className="lock-c lock-tr" aria-hidden />
    <span className="lock-c lock-bl" aria-hidden />
    <span className="lock-c lock-br" aria-hidden />
    {children}
  </div>
);
