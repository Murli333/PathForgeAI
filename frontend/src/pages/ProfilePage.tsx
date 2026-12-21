// Profile: everything PathForge keeps for this browser, in one place.
// Progress (journey, stages, learned skills), Job Hunter applications, remembered
// employer accounts (never passwords) and the "clear my data" control.

import { useEffect, useState } from 'react';
import { Briefcase, Building2, Flame, Route, ShieldCheck, Sparkles, Target, Trash2, UserRound } from 'lucide-react';

import type { PageProps } from '../App';
import { ApplicationsList } from '../components/ApplicationsList';
import { Tilt } from '../components/effects';
import { Button, Card, Empty, Notice, StageDots, Tag } from '../components/ui';
import { resetProfile, skillName } from '../lib/profile';
import { api } from '../services/api';
import { Application, EmployerAccount } from '../types';

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const SHORT = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

const ACCOUNT_WORDS: Record<EmployerAccount['state'], string> = {
  sign_in: 'Account ready',
  register: 'No account yet',
  check_needed: 'Password check due',
  password_compromised: 'Password in a breach',
  account_unknown: 'Not answered',
};

export function ProfilePage({ profile, setProfile, plan, journey, go }: PageProps) {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [accounts, setAccounts] = useState<EmployerAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.hunter.accounts(profile.profileId).then(setAccounts).catch(() => setAccounts([]));
  }, [profile.profileId]);

  if (profile.skills.length === 0 && profile.learned.length === 0)
    return (
      <Empty
        title="Your profile starts with your resume"
        text="Add your resume or a few skills, and your progress and applications collect here."
        action={<Button onClick={() => go('home')}>Add my resume</Button>}
      />
    );

  async function startOver() {
    if (!window.confirm('Remove your skills, plan, progress history, applications and saved accounts? This cannot be undone.'))
      return;
    await Promise.all([
      api.progress.forget(profile.profileId).catch(() => undefined),
      api.hunter.clear(profile.profileId).catch(() => undefined),
    ]);
    setProfile(resetProfile());
    go('home');
  }

  const forget = (employer: string) =>
    api.hunter.forgetAccount(profile.profileId, employer).then(setAccounts).catch((e) => setError(e.message));

  const stand = plan?.where_you_stand;
  const goal = plan?.target_role ?? profile.targetRole;
  const learnedAt = new Map(
    (journey?.timeline ?? []).filter((t) => t.kind === 'learned').map((t) => [t.text.replace(/^Learned /, '').toLowerCase(), t.at]),
  );
  const started = apps?.filter((a) => a.status === 'handed_off').length ?? 0;
  const submitted = apps?.filter((a) => a.status === 'applied').length ?? 0;

  const stats = [
    { icon: Sparkles, tone: 'text-mint', label: 'Skills learned', value: journey?.learned_count ?? profile.learned.length },
    { icon: Flame, tone: 'text-ember', label: 'Days in a row', value: journey?.streak_days ?? 0 },
    { icon: Briefcase, tone: 'text-peach', label: 'Waiting to submit', value: started },
    { icon: ShieldCheck, tone: 'text-tide', label: 'Applied', value: submitted },
  ];

  return (
    <div className="space-y-10">
      {/* Identity strip */}
      <Tilt max={4} className="overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1b2335] via-surface to-surface p-6 sm:p-8">
        <div className="pointer-events-none absolute -left-10 -top-24 h-64 w-64 rounded-full bg-ember/10 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="tilt-pop flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-ember text-on-ember shadow-[0_12px_30px_-10px_rgb(245_168_60/0.8)]">
            <UserRound className="h-8 w-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Your profile</h1>
            <p className="mt-1 text-sm text-muted">
              {journey?.started_at ? `On PathForge since ${DATE.format(new Date(journey.started_at))}` : 'Your progress, applications and accounts'}
            </p>
            {goal && (
              <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
                <Target className="h-4 w-4 text-ember" aria-hidden /> Heading for <span className="font-semibold text-ink">{goal}</span>
              </p>
            )}
          </div>
          {stand && (
            <div className="tilt-pop sm:text-right">
              <StageDots index={stand.stage_index} count={stand.stage_count} />
              <p className="mt-2 text-sm font-semibold text-ember">{stand.stage}</p>
            </div>
          )}
        </div>
      </Tilt>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ icon: Icon, tone, label, value }) => (
          <Tilt key={label} max={10} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <Icon className={`tilt-pop h-5 w-5 ${tone}`} aria-hidden />
            <p className="tilt-pop mt-3 text-3xl font-extrabold text-ink">{value}</p>
            <p className="mt-0.5 text-sm text-muted">{label}</p>
          </Tilt>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Progress */}
        <section aria-labelledby="journey" className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <h2 id="journey" className="text-xl font-bold tracking-tight text-ink">
              Your journey
            </h2>
            <Button variant="ghost" onClick={() => go('plan')}>
              <Route className="h-4 w-4" aria-hidden /> Open my plan
            </Button>
          </div>
          <Card>
            {journey && journey.timeline.length > 0 ? (
              <ol className="relative space-y-5">
                <span className="absolute bottom-2 left-[7px] top-2 border-l-2 border-dashed border-line-strong" aria-hidden />
                {journey.timeline.map((t, i) => (
                  <li key={`${t.at}-${i}`} className="relative flex items-start gap-4 animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                    <span
                      className={`relative z-10 mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                        t.kind === 'learned'
                          ? 'border-mint bg-mint/30'
                          : t.kind === 'stage'
                            ? 'border-ember bg-ember/30'
                            : 'border-line-strong bg-surface'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{t.text}</p>
                      <p className="text-xs text-faint">{DATE.format(new Date(t.at))}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">Your steps show up here as you learn skills and set goals.</p>
            )}
          </Card>
        </section>

        <div className="space-y-6">
          <section aria-labelledby="learned">
            <h2 id="learned" className="mb-4 text-xl font-bold tracking-tight text-ink">
              Skills learned
            </h2>
            <Card>
              {profile.learned.length ? (
                <ul className="flex flex-wrap gap-2">
                  {profile.learned.map((s) => {
                    const at = learnedAt.get(skillName(s).toLowerCase());
                    return (
                      <li key={s} className="rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-sm font-medium text-mint">
                        {skillName(s)}
                        {at && <span className="ml-1.5 text-xs text-mint/70">{SHORT.format(new Date(at))}</span>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">Tick a skill off in My plan when you've learned it.</p>
              )}
            </Card>
          </section>

          <section aria-labelledby="accounts">
            <h2 id="accounts" className="mb-1 text-xl font-bold tracking-tight text-ink">
              Employer accounts
            </h2>
            <p className="mb-4 text-sm text-muted">What Job Hunter remembers. No passwords are ever stored.</p>
            {error && <Notice tone="error">{error}</Notice>}
            <Card className="p-0 sm:p-0">
              {accounts && accounts.length > 0 ? (
                <ul className="divide-y divide-line">
                  {accounts.map((a) => (
                    <li key={a.employer} className="flex items-center gap-3 px-5 py-3.5">
                      <Building2 className="h-4 w-4 shrink-0 text-tide" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{a.employer}</p>
                        <p className="text-xs text-faint">
                          {a.site}
                          {a.checked_at ? ` · checked ${SHORT.format(new Date(a.checked_at))}` : ''}
                        </p>
                      </div>
                      <Tag tone={a.state === 'sign_in' ? 'good' : a.state === 'password_compromised' ? 'warn' : 'muted'}>
                        {ACCOUNT_WORDS[a.state]}
                      </Tag>
                      <button
                        onClick={() => forget(a.employer)}
                        className="press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-faint hover:bg-danger/10 hover:text-danger"
                        aria-label={`Forget ${a.employer}`}
                        title="Forget this employer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-muted">Employers appear here after you answer Job Hunter's account question.</p>
              )}
            </Card>
          </section>
        </div>
      </div>

      {/* Applications */}
      <section aria-labelledby="apps">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 id="apps" className="text-xl font-bold tracking-tight text-ink">
            Your applications
          </h2>
          <Button variant="ghost" onClick={() => go('hunter')}>
            Find more roles
          </Button>
        </div>
        <ApplicationsList
          profileId={profile.profileId}
          onLoaded={setApps}
          emptyAction={<Button onClick={() => go('hunter')}>Open Job Hunter</Button>}
        />
      </section>

      {/* Data */}
      <Card>
        <h2 className="text-base font-semibold text-ink">Your data</h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">
          PathForge saves your skill names, goal, progress, applications and which employers you have an account with,
          for this browser only. It never saves your resume file or any password.
        </p>
        <div className="mt-4">
          <Button variant="danger" onClick={startOver}>
            <Trash2 className="h-4 w-4" aria-hidden /> Start over and clear my data
          </Button>
        </div>
      </Card>
    </div>
  );
}
