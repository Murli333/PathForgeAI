// "Your journey": the progress tracker, read from the database (backend /progress).
// Plain counts and dates only: what you learned, which days you showed up, where you are.

import { Flame, Sparkles, Target } from 'lucide-react';

import { Tilt } from './effects';
import { Card, StageDots } from './ui';
import type { Journey, Plan } from '../types';

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

function relative(iso: string): string {
  const then = new Date(iso);
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return WHEN.format(then);
}

export function JourneyCard({ journey, plan, compact = false }: { journey: Journey | null; plan: Plan | null; compact?: boolean }) {
  const stand = plan?.where_you_stand;
  const goal = plan?.target_role ?? journey?.goal ?? null;

  return (
    <Card className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-ember/10 blur-3xl" aria-hidden />
      <div className="relative">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">Your journey</h2>
          {journey?.started_at && <span className="text-xs text-faint">Since {WHEN.format(new Date(journey.started_at))}</span>}
        </div>

        {goal && (
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
            <Target className="h-4 w-4 shrink-0 text-ember" aria-hidden />
            <span>
              Heading for <span className="font-semibold text-ink">{goal}</span>
            </span>
          </p>
        )}

        {stand && (
          <div className="mt-4">
            <StageDots index={stand.stage_index} count={stand.stage_count} />
            <p className="mt-2 text-sm font-semibold text-ember">{stand.stage}</p>
          </div>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-3">
          <Tilt max={12} glare="rgb(76 212 166 / 0.16)" className="rounded-xl border border-line bg-raised px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <Sparkles className="h-3.5 w-3.5 text-mint" aria-hidden /> Skills learned
            </dt>
            <dd className="mt-1 text-xl font-bold text-ink">
              {journey?.learned_count ?? 0}
              {journey && journey.learned_this_week > 0 && (
                <span className="ml-1.5 text-xs font-semibold text-mint">+{journey.learned_this_week} this week</span>
              )}
            </dd>
          </Tilt>
          <Tilt max={12} className="rounded-xl border border-line bg-raised px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <Flame className="h-3.5 w-3.5 text-ember" aria-hidden /> Days in a row
            </dt>
            <dd className="mt-1 text-xl font-bold text-ink">{journey?.streak_days ?? 0}</dd>
          </Tilt>
        </dl>

        {journey && (
          <div className="mt-4">
            <p className="text-xs text-muted">This week</p>
            <ol className="mt-2 flex justify-between gap-1.5" aria-label="Days you worked on your plan this week">
              {journey.week.map((d) => (
                <li key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                  <span
                    className={`h-2.5 w-full rounded-full ${d.active ? 'bg-ember shadow-[0_0_10px_-2px_rgb(245_168_60/0.7)]' : 'bg-line'}`}
                    title={d.active ? 'Active' : 'No activity'}
                  />
                  <span className="text-[10px] font-semibold text-faint">{DAY.format(new Date(`${d.day}T12:00:00`))}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {!compact && journey && journey.timeline.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-xs text-muted">Recently</p>
            <ul className="mt-2 space-y-2.5">
              {journey.timeline.slice(0, 4).map((t, i) => (
                <li key={`${t.at}-${i}`} className="flex items-start gap-2.5 text-sm">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.kind === 'learned' ? 'bg-mint' : 'bg-line-strong'}`} />
                  <span className="flex-1 text-ink-2">{t.text}</span>
                  <span className="shrink-0 text-xs text-faint">{relative(t.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!journey && <p className="mt-4 text-xs text-faint">Your progress shows up here once PathForge can reach its server.</p>}
      </div>
    </Card>
  );
}
