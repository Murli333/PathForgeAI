// A small UI kit: card, button, tag and friends, in the "night forge" theme.
// Touch feedback lives here so every page gets it: buttons sink and ripple
// from the tap point; interactive cards lift and catch a pointer light on desktop.

import React, { useCallback } from 'react';
import { Loader2 } from 'lucide-react';

// ------------------------------------------------------------------ effects
/** Ripple from the exact tap or click point. Needs the `ripple-host` class on the element. */
export function useRipple<T extends HTMLElement>() {
  return useCallback((e: React.PointerEvent<T>) => {
    const host = e.currentTarget;
    if ((host as unknown as HTMLButtonElement).disabled) return;
    const rect = host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.width = dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - rect.left - size / 2}px`;
    dot.style.top = `${e.clientY - rect.top - size / 2}px`;
    host.appendChild(dot);
    dot.addEventListener('animationend', () => dot.remove(), { once: true });
  }, []);
}

/** Feeds the pointer position to the `.spot` hover light. */
export function trackPointer(e: React.PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

// -------------------------------------------------------------------- card
export const Card: React.FC<{ children: React.ReactNode; className?: string; interactive?: boolean }> = ({
  children,
  className = '',
  interactive = false,
}) => (
  <section
    onPointerMove={interactive ? trackPointer : undefined}
    className={`rounded-2xl border border-line bg-surface p-5 sm:p-6 ${interactive ? 'lift spot' : ''} ${className}`}
  >
    {children}
  </section>
);

// ------------------------------------------------------------------ button
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  busy?: boolean;
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  busy,
  children,
  className = '',
  disabled,
  onPointerDown,
  ...rest
}) => {
  const ripple = useRipple<HTMLButtonElement>();
  const styles = {
    primary:
      'bg-ember text-on-ember font-semibold hover:bg-ember-strong shadow-[0_6px_20px_-8px_rgb(245_168_60/0.55)] disabled:bg-line-strong disabled:text-muted disabled:shadow-none',
    secondary: 'border border-line-strong bg-raised text-ink hover:border-faint hover:bg-[#1f2a3b] disabled:text-faint',
    ghost: 'text-ember hover:bg-ember/10 disabled:text-faint',
    danger: 'border border-danger/30 bg-danger/5 text-danger hover:bg-danger/10',
  }[variant];
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      onPointerDown={(e) => {
        ripple(e);
        onPointerDown?.(e);
      }}
      className={`press ripple-host inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium
        disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
};

// --------------------------------------------------------------------- tags
type Tone = 'good' | 'ok' | 'warn' | 'muted' | 'accent';

const TONES: Record<Tone, string> = {
  good: 'bg-mint/10 text-mint border-mint/25',
  ok: 'bg-tide/10 text-tide border-tide/25',
  warn: 'bg-peach/10 text-peach border-peach/25',
  muted: 'bg-raised text-muted border-line',
  accent: 'bg-ember/10 text-ember border-ember/30',
};

export const Tag: React.FC<{ tone?: Tone; children: React.ReactNode }> = ({ tone = 'muted', children }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>
    {children}
  </span>
);

/** Colour for the word labels the backend sends. */
export function toneFor(label: string | null | undefined): Tone {
  switch (label) {
    case 'Strong fit':
    case 'Widely valued':
    case 'Mostly human work':
    case 'Applied':
      return 'good';
    case 'Good fit':
    case 'Solid':
    case 'AI assists here':
    case 'Must-have':
      return 'ok';
    case 'Possible fit':
    case 'Often asked':
    case 'AI can do much of this':
    case 'Waiting for you to submit':
      return 'warn';
    default:
      return 'muted';
  }
}

/** Progress as a trail of segments, not a percentage. */
export const StageDots: React.FC<{ index: number; count: number }> = ({ index, count }) => (
  <div className="flex items-center gap-1.5" role="img" aria-label={`Stage ${index} of ${count}`}>
    {Array.from({ length: count }, (_, i) => (
      <span
        key={i}
        className={`h-2 w-9 rounded-full transition-colors duration-500 ${
          i < index ? 'bg-ember shadow-[0_0_12px_-2px_rgb(245_168_60/0.7)]' : 'bg-line'
        }`}
      />
    ))}
  </div>
);

export const Notice: React.FC<{ tone?: 'info' | 'error' | 'success' | 'warn'; children: React.ReactNode }> = ({
  tone = 'info',
  children,
}) => {
  const styles = {
    info: 'bg-raised text-ink-2 border-line',
    error: 'bg-danger/10 text-danger border-danger/30',
    success: 'bg-mint/10 text-mint border-mint/30',
    warn: 'bg-peach/10 text-peach border-peach/30',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`animate-rise rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
};

export const PageTitle: React.FC<{ title: string; subtitle?: string; action?: React.ReactNode }> = ({
  title,
  subtitle,
  action,
}) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-3 sm:mb-8">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-base">{subtitle}</p>}
    </div>
    {action}
  </header>
);

export const Empty: React.FC<{ title: string; text: string; action?: React.ReactNode }> = ({ title, text, action }) => (
  <Card className="py-10 text-center">
    <h2 className="text-base font-semibold text-ink">{title}</h2>
    <p className="mx-auto mt-1 max-w-md text-sm text-muted">{text}</p>
    {action && <div className="mt-5">{action}</div>}
  </Card>
);

export const Spinner: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center gap-2 py-6 text-sm text-muted" role="status">
    <Loader2 className="h-4 w-4 animate-spin text-ember" aria-hidden /> {label}
  </div>
);

/** Placeholder blocks while content loads (instead of a spinner in the middle of a page). */
export const Skeleton: React.FC<{ lines?: number; className?: string }> = ({ lines = 3, className = '' }) => (
  <div className={`space-y-3 ${className}`} aria-hidden>
    {Array.from({ length: lines }, (_, i) => (
      <div key={i} className="h-4 animate-pulse rounded-lg bg-raised" style={{ width: `${92 - i * 14}%` }} />
    ))}
  </div>
);
