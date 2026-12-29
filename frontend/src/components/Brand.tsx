// The PathForge mark: a path that winds up from a starting point to a spark from the forge.
// The same drawing is in public/favicon.svg and the app icons (public/icons/).

import { useId } from 'react';

export function Brand({ size = 32, className = '' }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`shrink-0 drop-shadow-[0_6px_16px_rgb(245_168_60/0.45)] ${className}`}
      role="img"
      aria-label="PathForge"
    >
      <defs>
        <linearGradient id={`pf-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffc871" />
          <stop offset="1" stopColor="#ee8a23" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#pf-${id})`} />
      <path d="M15 47c10 0 8-14 17-16s9-13 15-13" fill="none" stroke="#1f1405" strokeWidth="5" strokeLinecap="round" />
      <circle cx="15" cy="47" r="5.5" fill="#1f1405" />
      <path d="M47 7.5l2.7 6.8 6.8 2.7-6.8 2.7L47 26.5l-2.7-6.8-6.8-2.7 6.8-2.7z" fill="#1f1405" />
    </svg>
  );
}
