// One stop on the single-page journey. It comes into focus ("blur to clear") the first time
// it scrolls into view, and leaves room under the sticky header when the navbar jumps to it.

import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';

export function Section({ id, children, className = '' }: { id: string; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.dataset.shown = 'true';
          io.disconnect();
        }
      },
      { threshold: 0.06 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section id={id} ref={ref} aria-label={id} className={`reveal scroll-mt-32 md:scroll-mt-24 ${className}`}>
      {children}
    </section>
  );
}

/** The path between two sections: a dashed trail and the name of the next stop. */
export function NextStop({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="flex flex-col items-center py-10 sm:py-14" aria-hidden={false}>
      <span className="h-12 w-px border-l-2 border-dashed border-ember/35" aria-hidden />
      <button
        onClick={onClick}
        className="press group mt-2 flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface/80 px-4 text-sm font-medium text-muted backdrop-blur hover:border-ember/50 hover:text-ember"
      >
        Next: {label}
        <ArrowDown className="h-4 w-4 transition-transform duration-300 group-hover:translate-y-0.5" aria-hidden />
      </button>
    </div>
  );
}
