// Profile: the user's record in one place.
// Progress at a glance, the full activity history (learning, job search, assistant),
// skills learned, applications, and the "clear my data" control.

import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Briefcase, CalendarDays, Flame, ListChecks, MessageCircle, Route, Sparkles, Target, Trash2 } from 'lucide-react';

import type { PageProps } from '../App';
import { ApplicationsList } from '../components/ApplicationsList';
import { Brand } from '../components/Brand';
import { Button, Card, Empty, Notice, Skeleton, StageDots } from '../components/ui';
import { resetProfile, skillName } from '../lib/profile';
import { api } from '../services/api';
import { ActivityCategory, ActivityLog, Application } from '../types';

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

const FILTERS: { id: ActivityCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'learning', label: 'Learning' },
  { id: 'jobs', label: 'Job search' },
  { id: 'assistant', label: 'Assistant' },
];
const CATEGORY_ICON = { learning: BookOpen, jobs: Briefcase, assistant: MessageCircle };
const CATEGORY_TONE = { learning: 'text-mint bg-mint/10', jobs: 'text-tide bg-tide/10', assistant: 'text-ember bg-ember/10' };

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return DAY.format(d);
}

export function ProfilePage({ profile, setProfile, plan, journey, go }: PageProps) {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [log, setLog] = useState<ActivityLog | null>(null);
  const [filter, setFilter] = useState<ActivityCategory | 'all'>('all');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLog(null);
    api.progress
      .activity(profile.profileId, filter === 'all' ? undefined : filter)
      .then(setLog)
      .catch((e) => setError(e.message));
  }, [profile.profileId, filter, apps?.length, journey?.timeline.length]);

  // Group the record by day, newest first.
  const days = useMemo(() => {
    const groups: [string, ActivityLog['events']][] = [];
    for (const e of log?.events ?? []) {
      const label = dayLabel(e.at);
      const last = groups[groups.length - 1];
      if (last && last[0] === label) last[1].push(e);
      else groups.push([label, [e]]);
    }
    return groups;
  }, [log]);

  if (profile.skills.length === 0 && profile.learned.length === 0)
    return (
      <Empty
        title="Your profile starts with your resume"
        text="Add your resume or a few skills, and your progress, activity and applications collect here."
        action={<Button onClick={() => go('home')}>Add my resume</Button>}
      />
    );

  async function startOver() {
    if (!window.confirm('Remove your skills, plan, activity history and applications? This cannot be undone.')) return;
    await Promise.all([
      api.progress.forget(profile.profileId).catch(() => undefined),
      api.hunter.clear(profile.profileId).catch(() => undefined),
    ]);
    setProfile(resetProfile());
    go('home');
  }

  const stand = plan?.where_you_stand;
  const goal = plan?.target_role ?? profile.targetRole;
  const count = (s: Application['status']) => apps?.filter((a) => a.status === s).length ?? 0;
  const stats = [
    { icon: Sparkles, tone: 'text-mint', label: 'Skills learned', value: journey?.learned_count ?? profile.learned.length },
    { icon: Flame, tone: 'text-ember', label: 'Days in a row', value: journey?.streak_days ?? 0 },
    { icon: ListChecks, tone: 'text-tide', label: 'In your queue', value: count('queued') + count('handed_off') },
    { icon: Briefcase, tone: 'text-peach', label: 'Applied', value: count('applied') },
  ];

  return (
    <div className="space-y-10">
      {/* Identity */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#182033] via-surface to-surface p-6 sm:p-8">
        <div className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-ember/10 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Brand size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Your profile</h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <CalendarDays className="h-4 w-4" aria-hidden />
              {journey?.started_at ? `On PathForge since ${DATE.format(new Date(journey.started_at))}` : 'Your progress, activity and applications'}
            </p>
            {goal && (
              <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
                <Target className="h-4 w-4 shrink-0 text-ember" aria-hidden />
                <span>
                  Heading for <span className="font-semibold text-ink">{goal}</span>
                </span>
              </p>
            )}
          </div>
          {stand && (
            <div className="sm:text-right">
              <StageDots index={stand.stage_index} count={stand.stage_count} />
              <p className="mt-2 text-sm font-semibold text-ember">{stand.stage}</p>
            </div>
          )}
        </div>
      </section>

      {/* At a glance */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ icon: Icon, tone, label, value }) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm text-muted">
              <Icon className={`h-4 w-4 ${tone}`} aria-hidden /> {label}
            </dt>
            <dd className="mt-2 text-3xl font-extrabold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Activity record */}
        <section aria-labelledby="activity" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="activity" className="text-xl font-bold tracking-tight text-ink">
                Activity
              </h2>
              <p className="text-sm text-muted">Everything you've done on PathForge, newest first.</p>
            </div>
          </div>
          <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1" role="tablist" aria-label="Filter activity">
            {FILTERS.map((f) => {
              const n = f.id === 'all' ? null : log?.counts[f.id];
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={`press min-h-9 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-medium ${
                    filter === f.id ? 'border-ember/50 bg-ember/10 text-ember' : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  {f.label}
                  {n != null && filter === 'all' && <span className="ml-1.5 text-xs text-faint">{n}</span>}
                </button>
              );
            })}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <Card>
            {!log ? (
              <Skeleton lines={4} />
            ) : days.length === 0 ? (
              <p className="text-sm text-muted">Nothing here yet.</p>
            ) : (
              <div className="space-y-6">
                {days.map(([label, events]) => (
                  <div key={label}>
                    <p className="mb-3 text-xs font-semibold text-faint">{label}</p>
                    <ul className="space-y-3">
                      {events.map((e, i) => {
                        const Icon = CATEGORY_ICON[e.category];
                        return (
                          <li key={`${e.at}-${i}`} className="flex items-start gap-3">
                            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${CATEGORY_TONE[e.category]}`}>
                              <Icon className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1 pt-1 text-sm text-ink">{e.text}</span>
                            <span className="shrink-0 pt-1 text-xs tabular-nums text-faint">{TIME.format(new Date(e.at))}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {log.total > log.events.length && filter === 'all' && (
                  <p className="text-xs text-faint">Showing the latest {log.events.length} of {log.total}.</p>
                )}
              </div>
            )}
          </Card>
        </section>

        <div className="min-w-0 space-y-6">
          <section aria-labelledby="learned">
            <div className="mb-4 flex items-end justify-between gap-3">
              <h2 id="learned" className="text-xl font-bold tracking-tight text-ink">
                Skills learned
              </h2>
              <Button variant="ghost" onClick={() => go('plan')}>
                <Route className="h-4 w-4" aria-hidden /> My plan
              </Button>
            </div>
            <Card>
              {profile.learned.length ? (
                <ul className="flex flex-wrap gap-2">
                  {profile.learned.map((s) => (
                    <li key={s} className="rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-sm font-medium text-mint">
                      {skillName(s)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Tick a skill off in My plan when you've learned it.</p>
              )}
            </Card>
          </section>

          <Card>
            <h2 className="text-base font-semibold text-ink">Your data</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
              PathForge keeps your skill names, goal, progress, activity and applications for this browser. It never
              keeps your resume file, your questions to the assistant, or anything you type on a job site.
            </p>
            <div className="mt-4">
              <Button variant="danger" onClick={startOver}>
                <Trash2 className="h-4 w-4" aria-hidden /> Start over and clear my data
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Applications */}
      <section aria-labelledby="apps">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 id="apps" className="text-xl font-bold tracking-tight text-ink">
            Applications
          </h2>
          <Button variant="ghost" onClick={() => go('hunter')}>
            Open Job Hunter
          </Button>
        </div>
        <ApplicationsList
          profileId={profile.profileId}
          onLoaded={setApps}
          emptyAction={<Button onClick={() => go('hunter')}>Open Job Hunter</Button>}
        />
      </section>
    </div>
  );
}
