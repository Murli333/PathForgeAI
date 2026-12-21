// Touch and hover effects, one family per part of the app:
//   Tilt      3D cards that lean toward the pointer or finger, with a light glare and
//             layers (.tilt-pop) that float forward: Home, Roles, Plan, Profile.
//   burst     a small spark burst from the tap point, for "I've learned this".
//   LockOn    Job Hunter's own style: target brackets close in on a card, a scan line
//             sweeps it once, and a tap sends out a radar ping.
// Everything is still with prefers-reduced-motion.

import React, { useCallback, useRef } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// -------------------------------------------------------------------- tilt
type TiltOptions = { max?: number; depth?: number };

/** Pointer handlers that drive the `.tilt` CSS variables. Mouse: on hover. Touch: while pressed. */
export function useTilt<T extends HTMLElement>({ max = 7, depth = 6 }: TiltOptions = {}) {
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

/** A 3D card. `glare` tints the light that follows the pointer (defaults to ember). */
export const Tilt: React.FC<
  React.HTMLAttributes<HTMLDivElement> & TiltOptions & { glare?: string; children: React.ReactNode }
> = ({ max, depth, glare, className = '', style, children, ...rest }) => {
  const tilt = useTilt<HTMLDivElement>({ max, depth });
  return (
    <div
      {...rest}
      {...tilt}
      className={`tilt ${className}`}
      style={{ ...(glare ? ({ '--glare': glare } as React.CSSProperties) : {}), ...style }}
    >
      {children}
    </div>
  );
};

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
/** Radar ping from the tap point. Needs `ripple-host` (position + overflow) on the element. */
export function ping(e: React.PointerEvent<HTMLElement>) {
  if (reduced()) return;
  const host = e.currentTarget;
  const r = host.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'ping';
  dot.style.left = `${e.clientX - r.left}px`;
  dot.style.top = `${e.clientY - r.top}px`;
  host.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
}

/** Target brackets + one scan sweep on hover; brackets stay locked while `locked`. */
export const LockOn: React.FC<{ locked?: boolean; className?: string; children: React.ReactNode }> = ({
  locked = false,
  className = '',
  children,
}) => (
  <div className={`lock ripple-host ${className}`} data-locked={locked} onPointerDown={ping}>
    <span className="lock-scan" aria-hidden />
    <span className="lock-c lock-tl" aria-hidden />
    <span className="lock-c lock-tr" aria-hidden />
    <span className="lock-c lock-bl" aria-hidden />
    <span className="lock-c lock-br" aria-hidden />
    {children}
  </div>
);
