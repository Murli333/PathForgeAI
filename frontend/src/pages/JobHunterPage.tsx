import { useEffect, useMemo, useState } from 'react';
import { Building2, ExternalLink, KeyRound, Lock, Route, Search, ShieldAlert, ShieldCheck, UserPlus } from 'lucide-react';

import type { PageProps } from '../App';
import { ApplicationsList, CopyButton } from '../components/ApplicationsList';
import { LockOn, ping } from '../components/effects';
import { Button, Card, Empty, Notice, PageTitle, Spinner, Tag, toneFor } from '../components/ui';
import { listSkills, passwordIsBreached } from '../lib/profile';
import { api } from '../services/api';
import {
  AccountState,
  ApplyResult,
  EmployerAccount,
  FindResult,
  HunterInfo,
  HunterJob,
  PermissionId,
  PrepareResult,
} from '../types';

type View = 'hunt' | 'applications' | 'about';
type Step = 'permissions' | 'jobs' | 'accounts' | 'confirm' | 'done';
type CheckResult = 'passed' | 'compromised';

/** Same rule as the backend: 'Acme, Inc.' and 'acme inc' are one employer. */
const employerKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const READY: AccountState[] = ['register', 'sign_in'];
const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** The searched role that best matches a job title (for "start preparing"). */
function roleFor(title: string, roles: string[], current: string | null): string | null {
  const words = new Set(title.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2));
  let best: string | null = null;
  let score = 0;
  for (const role of roles) {
    const s = role.toLowerCase().split(/[^a-z]+/).filter((w) => words.has(w)).length;
    if (s > score) [best, score] = [role, s];
  }
  return best ?? current ?? roles[0] ?? null;
}

export function JobHunterPage({ profile, setProfile, go, hasProfile }: PageProps & { hasProfile: boolean }) {
  const [view, setView] = useState<View>('hunt');
  const [info, setInfo] = useState<HunterInfo | null>(null);

  // Permissions live only in this screen's memory: Job Hunter asks again on every visit.
  // Employer accounts (never passwords) come from the database, so returning users skip ahead.
  const [step, setStep] = useState<Step>('permissions');
  const [permissions, setPermissions] = useState<PermissionId[]>([]);
  const [found, setFound] = useState<FindResult | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<Record<string, EmployerAccount>>({});
  const [remembered, setRemembered] = useState<Set<string>>(new Set());
  const [prepared, setPrepared] = useState<PrepareResult | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.hunter.info().then(setInfo).catch((e) => setError(e.message));
    api.hunter
      .accounts(profile.profileId)
      .then((list) => {
        setAccounts(Object.fromEntries(list.map((a) => [employerKey(a.employer), a])));
        setRemembered(new Set(list.map((a) => employerKey(a.employer))));
      })
      .catch(() => undefined);
  }, [profile.profileId]);

  if (!hasProfile)
    return (
      <Empty
        title="Job Hunter needs your resume"
        text="Add your resume or skills first, so Job Hunter knows which openings fit you."
        action={<Button onClick={() => go('home')}>Add my resume</Button>}
      />
    );

  async function run<T>(fn: () => Promise<T>, then: (value: T) => void) {
    setBusy(true);
    setError(null);
    try {
      then(await fn());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const search = (chosen = permissions) =>
    run(() => api.hunter.find(profile, chosen), (r) => {
      setFound(r);
      setSelected([]);
      setStep('jobs');
    });

  const restart = () => {
    setStep('permissions');
    setFound(null);
    setPrepared(null);
    setApplied(null);
    setSelected([]);
    setError(null);
  };

  const prepare = () =>
    run(() => api.hunter.prepare(profile, permissions, selected), (r) => {
      setPrepared(r);
      setStep('confirm');
    });

  function handleOption(id: string) {
    if (id === 'allow_web_search' || id === 'done') return restart();
    if (id === 'search_again') return search();
    if (id === 'view_applications') return setView('applications');
    if (id === 'apply_selected') return setStep('accounts');
  }

  const confirmApply = () =>
    run(async () => {
      const ready = (prepared?.items ?? [])
        .filter((i) => i.status === 'ready')
        .map((i) => ({ job_key: i.job_key, package_hash: i.package_hash! }));
      const { approval_id } = await api.hunter.approve(profile.profileId, ready);
      return api.hunter.apply(profile.profileId, approval_id, permissions);
    }, (r) => {
      setApplied(r);
      setStep('done');
    });

  const saveAccount = async (jobKey: string, hasAccount: boolean, check: CheckResult | null) => {
    const account = await api.hunter.saveAccount(profile.profileId, jobKey, hasAccount, check);
    setAccounts((a) => ({ ...a, [employerKey(account.employer)]: account }));
    return account;
  };

  // Case 3: after applying, prepare for the role in My plan.
  const startPreparing = (jobTitle: string) => {
    const role = roleFor(jobTitle, found?.roles_searched ?? [], profile.targetRole);
    if (role && role !== profile.targetRole) setProfile({ ...profile, targetRole: role });
    go('plan');
  };

  const selectedJobs = (found?.jobs ?? []).filter((j) => selected.includes(j.job_key));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageTitle title="Job Hunter" subtitle={info?.tagline} />

      <div className="flex w-full rounded-2xl border border-line bg-surface p-1 sm:inline-flex sm:w-auto" role="tablist">
        {(
          [
            ['hunt', 'Find jobs'],
            ['applications', 'My applications'],
            ['about', 'About'],
          ] as [View, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            onPointerDown={ping}
            className={`press ripple-host min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-semibold sm:flex-none ${
              view === key ? 'bg-tide/15 text-tide' : 'text-muted hover:bg-raised hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {view === 'about' && <About info={info} />}
      {view === 'applications' && (
        <ApplicationsList
          profileId={profile.profileId}
          emptyAction={<Button onClick={() => setView('hunt')}>Find jobs</Button>}
        />
      )}

      {view === 'hunt' && (
        <>
          <Steps current={step} />

          {step === 'permissions' && info && (
            <PermissionStep
              info={info}
              initial={permissions}
              busy={busy}
              onContinue={(chosen) => {
                setPermissions(chosen);
                search(chosen);
              }}
            />
          )}

          {step === 'jobs' && found && (
            <JobsStep found={found} selected={selected} setSelected={setSelected} onOption={handleOption} busy={busy} />
          )}

          {step === 'accounts' && (
            <AccountsStep
              jobs={selectedJobs}
              accounts={accounts}
              remembered={remembered}
              onSave={saveAccount}
              onContinue={prepare}
              onBack={() => setStep('jobs')}
              busy={busy}
            />
          )}

          {step === 'confirm' && prepared && (
            <ConfirmStep
              prepared={prepared}
              busy={busy}
              onYes={confirmApply}
              onBack={() => setStep('jobs')}
              onFixAccounts={() => setStep('accounts')}
            />
          )}

          {step === 'done' && applied && (
            <DoneStep result={applied} profileId={profile.profileId} onOption={handleOption} onPrepare={startPreparing} />
          )}

          {busy && step === 'permissions' && <Spinner label="Job Hunter is searching…" />}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ steps
const STEP_LABELS: [Step, string][] = [
  ['permissions', 'Choose'],
  ['jobs', 'Openings'],
  ['accounts', 'Accounts'],
  ['confirm', 'Confirm'],
  ['done', 'Apply'],
];

/** Job Hunter's step beam: a line that fills from blue to amber as you move on. */
function Steps({ current }: { current: Step }) {
  const index = STEP_LABELS.findIndex(([s]) => s === current);
  return (
    <div aria-label="Progress">
      <div className="relative mb-3 h-1 overflow-hidden rounded-full bg-line">
        <div
          className="beam absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${((index + 1) / STEP_LABELS.length) * 100}%` }}
        />
      </div>
      <ol className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 text-xs sm:mx-0 sm:px-0">
        {STEP_LABELS.map(([key, label], i) => (
          <li
            key={key}
            aria-current={i === index ? 'step' : undefined}
            className={`shrink-0 rounded-full px-3 py-1.5 font-semibold transition-colors duration-300 ${
              i === index ? 'bg-tide/15 text-tide' : i < index ? 'text-ink-2' : 'text-faint'
            }`}
          >
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}

function PermissionStep({
  info,
  initial,
  onContinue,
  busy,
}: {
  info: HunterInfo;
  initial: PermissionId[];
  onContinue: (p: PermissionId[]) => void;
  busy: boolean;
}) {
  const [chosen, setChosen] = useState<PermissionId[]>(initial);
  const toggle = (id: PermissionId) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">What may Job Hunter do for you?</h2>
      <p className="mt-1 text-sm text-muted">Job Hunter asks every visit. You can say no to both and still get job links.</p>
      <div className="mt-4 space-y-3">
        {info.permissions.map((p) => {
          const on = chosen.includes(p.id);
          const Icon = p.id === 'web_search' ? Search : KeyRound;
          return (
            <label
              key={p.id}
              onPointerDown={ping}
              className={`press ripple-host flex cursor-pointer gap-3.5 rounded-xl border p-4 ${
                on
                  ? 'border-tide/50 bg-tide/[0.07] shadow-[0_0_0_1px_rgb(122_183_255/0.25)]'
                  : 'border-line hover:border-line-strong hover:bg-raised'
              }`}
            >
              <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="sr-only" />
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${
                  on ? 'bg-tide text-canvas shadow-[0_0_18px_-2px_rgb(122_183_255/0.8)]' : 'bg-raised text-muted'
                }`}
                aria-hidden
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{p.title}</span>
                  <span
                    className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-tide' : 'bg-line-strong'}`}
                    aria-hidden
                  >
                    <span
                      className={`absolute top-1 h-4 w-4 rounded-full bg-canvas transition-transform duration-300 ${
                        on ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </span>
                <span className="mt-0.5 block text-sm text-ink-2">{p.allows}</span>
                <span className="mt-1 block text-xs text-faint">If you say no: {p.if_denied}</span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => onContinue(chosen)} busy={busy}>
          {chosen.length === 0 ? 'Just show me links' : 'Continue'}
        </Button>
      </div>
    </Card>
  );
}

function postedWords(iso: string | null): string | null {
  if (!iso) return null;
  const days = (Date.now() - new Date(iso).getTime()) / 86_400_000;
  if (Number.isNaN(days)) return null;
  if (days < 1) return 'Posted today';
  if (days < 7) return 'Posted this week';
  if (days < 31) return 'Posted this month';
  return 'Posted a while ago';
}

const MAX_PICK = 5;

function StickyBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-24 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-line-strong bg-surface/90 p-3 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.95)] backdrop-blur-xl md:bottom-6">
      {children}
    </div>
  );
}

function JobsStep({
  found,
  selected,
  setSelected,
  onOption,
  busy,
}: {
  found: FindResult;
  selected: string[];
  setSelected: (s: string[]) => void;
  onOption: (id: string) => void;
  busy: boolean;
}) {
  const canApply = found.mode === 'can_apply';
  const toggle = (key: string) =>
    setSelected(
      selected.includes(key) ? selected.filter((k) => k !== key) : selected.length < MAX_PICK ? [...selected, key] : selected,
    );

  return (
    <div className="space-y-4">
      <Notice tone="info">{found.message}</Notice>

      {found.jobs.map((job) => (
        <JobCard
          key={job.job_key}
          job={job}
          canSelect={canApply}
          selected={selected.includes(job.job_key)}
          onToggle={() => toggle(job.job_key)}
        />
      ))}

      {found.search_links.length > 0 && (
        <Card>
          <h2 className="text-base font-semibold text-ink">Search these yourself</h2>
          <div className="mt-3 space-y-3">
            {found.search_links.map((group) => (
              <div key={group.role}>
                <p className="text-sm font-medium text-ink">{group.role}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {group.links.map((l) => (
                    <a
                      key={l.site}
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onPointerDown={ping}
                      className="press ripple-host inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-raised/60 px-3.5 text-sm font-medium text-tide hover:border-tide/40 hover:bg-tide/10"
                    >
                      {l.site} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {found.sources.length > 0 && (
        <p className="text-xs text-faint">
          Openings from{' '}
          {found.sources.map((s, i) => (
            <span key={s.name}>
              {i > 0 && ' and '}
              <a href={s.site_url} target="_blank" rel="noopener noreferrer" className="underline">
                {s.name}
              </a>
              {s.status !== 'ok' && ' (unavailable right now)'}
            </span>
          ))}
          . A listing may close at any time.
        </p>
      )}

      <StickyBar>
        {found.options.map((o) =>
          o.id === 'apply_selected' ? (
            <Button key={o.id} onClick={() => onOption(o.id)} disabled={selected.length === 0} busy={busy}>
              {selected.length
                ? `Apply to ${selected.length === 1 ? 'this role' : `these ${selected.length} roles`}`
                : 'Pick roles to apply'}
            </Button>
          ) : (
            <Button key={o.id} variant="secondary" onClick={() => onOption(o.id)} disabled={busy}>
              {o.label}
            </Button>
          ),
        )}
        {canApply && <span className="text-xs text-faint">Up to five at a time</span>}
      </StickyBar>
    </div>
  );
}

function JobCard({
  job,
  canSelect,
  selected,
  onToggle,
}: {
  job: HunterJob;
  canSelect: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const posted = postedWords(job.posted_at);
  return (
    <LockOn locked={selected}>
      <div
        className={`rounded-2xl border p-5 transition-colors sm:p-6 ${
          selected ? 'border-ember/40 bg-[#1a1d22]' : 'border-line bg-surface hover:border-line-strong'
        }`}
      >
        <div className="flex gap-3">
          {canSelect && (
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggle}
              className="relative z-10 mt-1 h-5 w-5 shrink-0 cursor-pointer accent-ember"
              aria-label={`Select ${job.title} at ${job.company}`}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-ink">{job.title}</h3>
              <Tag tone={toneFor(job.fit_label)}>{job.fit_label}</Tag>
              {job.application_status === 'applied' && <Tag tone="good">Applied</Tag>}
              {job.application_status === 'handed_off' && <Tag tone="warn">Started</Tag>}
              {job.account?.state === 'sign_in' && <Tag tone="ok">You have an account</Tag>}
            </div>
            <p className="mt-0.5 text-sm text-muted">
              {[job.company, job.location, job.workplace_type === 'remote' ? 'Remote' : null, posted]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {job.matched_skills.length > 0 && (
              <p className="mt-2 text-sm text-ink-2">
                <span className="text-muted">You have </span>
                {listSkills(job.matched_skills)}
              </p>
            )}
            {job.missing_skills.length > 0 && (
              <p className="mt-0.5 text-sm text-ink-2">
                <span className="text-muted">They also want </span>
                {listSkills(job.missing_skills, 3)}
              </p>
            )}
          </div>
          <a
            href={job.application_url}
            target="_blank"
            rel="noopener noreferrer"
            className="press relative z-10 flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-xl text-faint hover:bg-raised hover:text-tide"
            aria-label={`Open the ${job.title} listing on ${job.source_name}`}
            title={`View on ${job.source_name}`}
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </LockOn>
  );
}

// -------------------------------------------------- accounts (cases 1 and 2)
function AccountsStep({
  jobs,
  accounts,
  remembered,
  onSave,
  onContinue,
  onBack,
  busy,
}: {
  jobs: HunterJob[];
  accounts: Record<string, EmployerAccount>;
  remembered: Set<string>;
  onSave: (jobKey: string, hasAccount: boolean, check: CheckResult | null) => Promise<EmployerAccount>;
  onContinue: () => void;
  onBack: () => void;
  busy: boolean;
}) {
  // One card per employer, even when several picked roles share one.
  const groups = useMemo(() => {
    const map = new Map<string, HunterJob[]>();
    jobs.forEach((j) => map.set(employerKey(j.company), [...(map.get(employerKey(j.company)) ?? []), j]));
    return Array.from(map.entries());
  }, [jobs]);
  const allReady = groups.every(([key]) => READY.includes(accounts[key]?.state ?? 'account_unknown'));

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tide/15 text-tide">
            <Building2 className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">Your accounts with these employers</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">
              Each application finishes on the employer's own page, where you either create an account or sign in. Job
              Hunter remembers which employers you have an account with, never the password: you only ever type that on
              their site.
            </p>
          </div>
        </div>
      </Card>

      {groups.map(([key, list]) => (
        <EmployerCard
          key={key}
          company={list[0].company}
          site={list[0].apply_site}
          url={list[0].application_url}
          roles={list.map((j) => j.title)}
          account={accounts[key] ?? null}
          wasRemembered={remembered.has(key)}
          onSave={(has, check) => onSave(list[0].job_key, has, check)}
        />
      ))}

      <StickyBar>
        <Button onClick={onContinue} disabled={!allReady} busy={busy}>
          Prepare my applications
        </Button>
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Back to openings
        </Button>
        {!allReady && <span className="text-xs text-faint">Answer for each employer first</span>}
      </StickyBar>
    </div>
  );
}

function EmployerCard({
  company,
  site,
  url,
  roles,
  account,
  wasRemembered,
  onSave,
}: {
  company: string;
  site: string;
  url: string;
  roles: string[];
  account: EmployerAccount | null;
  wasRemembered: boolean;
  onSave: (hasAccount: boolean, check: CheckResult | null) => Promise<EmployerAccount>;
}) {
  const [checkAgain, setCheckAgain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state: AccountState = account?.state ?? 'account_unknown';
  const save = (has: boolean, check: CheckResult | null = null) =>
    onSave(has, check)
      .then(() => {
        setError(null);
        setCheckAgain(false);
      })
      .catch((e) => setError(e.message));

  const showCheck = state === 'check_needed' || state === 'password_compromised' || (state === 'sign_in' && checkAgain);

  return (
    <LockOn locked={READY.includes(state) && !checkAgain}>
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-ink">{company}</h3>
            <p className="text-sm text-muted">
              {roles.join(', ')} · finishes on <span className="text-ink-2">{site}</span>
            </p>
          </div>
          {wasRemembered && account && <Tag tone="ok">Remembered from before</Tag>}
        </div>

        {state === 'account_unknown' && (
          <>
            <p className="mt-4 font-semibold text-ink">Do you already have an account with {company}?</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <ChoiceButton icon={KeyRound} title="Yes, I have one" text="I'll sign in on their page" onClick={() => save(true)} />
              <ChoiceButton icon={UserPlus} title="No, not yet" text="I'll create one on their page" onClick={() => save(false)} />
            </div>
          </>
        )}

        {state === 'register' && (
          <div className="mt-4 space-y-3">
            <Notice tone="success">
              <span className="flex items-start gap-2">
                <UserPlus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  You'll create your account on {site} when you apply, and choose your password there. Job Hunter never
                  sees it. Pick one you don't use anywhere else.
                </span>
              </span>
            </Notice>
            <details className="rounded-xl border border-line bg-raised/50 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">
                Check a password idea against known breaches first
              </summary>
              <div className="mt-3">
                <PasswordCheck label={`A password idea for ${company}`} onResult={() => undefined} showResult />
              </div>
            </details>
            <button onClick={() => save(true)} className="min-h-9 text-sm font-medium text-tide underline-offset-4 hover:underline">
              Actually, I already have an account
            </button>
          </div>
        )}

        {state === 'sign_in' && !checkAgain && (
          <div className="mt-4 space-y-3">
            <Notice tone="success">
              <span className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  Account ready. Your {company} password passed the breach check
                  {account?.checked_at ? ` on ${WHEN.format(new Date(account.checked_at))}` : ''}. You'll sign in on {site}{' '}
                  yourself.
                </span>
              </span>
            </Notice>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
              <button onClick={() => setCheckAgain(true)} className="min-h-9 text-tide underline-offset-4 hover:underline">
                Check the password again
              </button>
              <button onClick={() => save(false)} className="min-h-9 text-muted underline-offset-4 hover:text-ink hover:underline">
                I don't have an account
              </button>
            </div>
          </div>
        )}

        {showCheck && (
          <div className="mt-4 space-y-3">
            {state === 'password_compromised' ? (
              <div className="shake">
                <Notice tone="warn">
                  <span className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                      Your {company} password appeared in a known data breach. Change it on{' '}
                      <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                        {site}
                      </a>{' '}
                      (and anywhere else you use it), then check the new one here.
                    </span>
                  </span>
                </Notice>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-ink-2">
                <span className="font-semibold text-ink">Quick safety check.</span> Type the password you use to sign in
                with {company} on {site}. It's scrambled on this device, and only a short piece of the scrambled form is
                sent to the breach database. Job Hunter never stores it.
              </p>
            )}
            <PasswordCheck
              label={state === 'password_compromised' ? `Your new ${company} password` : `Your ${company} password`}
              onResult={(result) => save(true, result)}
            />
            <button
              onClick={() => save(false)}
              className="min-h-9 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              I don't have an account with {company}
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </section>
    </LockOn>
  );
}

function ChoiceButton({
  icon: Icon,
  title,
  text,
  onClick,
}: {
  icon: typeof KeyRound;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      onPointerDown={ping}
      className="press ripple-host flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-line bg-raised/60 px-4 py-3 text-left hover:border-tide/50 hover:bg-tide/[0.08]"
    >
      <Icon className="h-5 w-5 shrink-0 text-tide" aria-hidden />
      <span>
        <span className="block font-semibold text-ink">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
    </button>
  );
}

/** The breach check (k-anonymity). The password is cleared right after checking and never sent or kept. */
function PasswordCheck({
  label,
  onResult,
  showResult = false,
}: {
  label: string;
  onResult: (r: CheckResult) => void;
  showResult?: boolean;
}) {
  const [password, setPassword] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setChecking(true);
    setError(null);
    try {
      const r: CheckResult = (await passwordIsBreached(password)) ? 'compromised' : 'passed';
      setResult(r);
      onResult(r);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPassword('');
      setChecking(false);
    }
  }

  return (
    <div className="space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (password) check();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Lock
            className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-tide ${checking ? 'shield-scan' : ''}`}
            aria-hidden
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="off"
            placeholder={label}
            className="min-h-11 w-full rounded-xl border border-line-strong bg-raised pl-10 pr-3.5 text-base text-ink placeholder:text-faint focus:border-tide focus:outline-none sm:text-sm"
            aria-label={label}
          />
        </div>
        <Button type="submit" busy={checking} disabled={!password}>
          Check
        </Button>
      </form>
      {showResult && result === 'passed' && <p className="text-sm text-mint">Not found in any known breach.</p>}
      {showResult && result === 'compromised' && (
        <p className="shake text-sm text-peach">That one has appeared in a breach. Choose a different password.</p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

// ------------------------------------------------------------- confirm
function ConfirmStep({
  prepared,
  onYes,
  onBack,
  onFixAccounts,
  busy,
}: {
  prepared: PrepareResult;
  onYes: () => void;
  onBack: () => void;
  onFixAccounts: () => void;
  busy: boolean;
}) {
  const needsAccount = prepared.items.some((i) =>
    ['account_unknown', 'check_needed', 'password_compromised'].includes(i.status),
  );
  return (
    <div className="space-y-4">
      {prepared.items.map((item) =>
        item.status === 'ready' ? (
          <LockOn key={item.job_key} locked>
            <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-ink">{item.title}</h3>
                {item.fit_label && <Tag tone={toneFor(item.fit_label)}>{item.fit_label}</Tag>}
                <Tag tone="ok">{item.account_step === 'sign_in' ? "You'll sign in" : "You'll create an account"}</Tag>
              </div>
              <p className="text-sm text-muted">
                {item.company} · finishes on {item.apply_site}
              </p>
              <p className="mt-3 text-sm font-medium text-muted">Your note</p>
              <p className="mt-1 rounded-xl bg-raised p-3 text-sm leading-relaxed text-ink-2">{item.note}</p>
              {item.skills_you_cannot_show_yet && item.skills_you_cannot_show_yet.length > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Heads up: they also ask for {listSkills(item.skills_you_cannot_show_yet, 3)}, which your resume doesn't
                  show.
                </p>
              )}
            </div>
          </LockOn>
        ) : (
          <Notice key={item.job_key} tone="warn">
            <strong>{item.title}</strong> at {item.company}: {item.message}
          </Notice>
        ),
      )}

      <Card className="border-ember/35 bg-ember/[0.06]">
        {prepared.question ? (
          <>
            <h2 className="text-lg font-bold text-ink">{prepared.question}</h2>
            <p className="mt-1 text-sm text-ink-2">
              Job Hunter will open each official application page with your note ready to paste. Nothing is sent without
              you.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onYes} busy={busy}>
                Yes, apply
              </Button>
              <Button variant="secondary" onClick={onBack} disabled={busy}>
                Go back
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-base font-semibold text-ink">{prepared.message}</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {needsAccount && <Button onClick={onFixAccounts}>Answer the account questions</Button>}
              <Button variant="secondary" onClick={onBack}>
                Go back
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------- done (case 3)
function DoneStep({
  result,
  profileId,
  onOption,
  onPrepare,
}: {
  result: ApplyResult;
  profileId: string;
  onOption: (id: string) => void;
  onPrepare: (jobTitle: string) => void;
}) {
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handed = result.results.filter((r) => r.status === 'handed_off' || r.status === 'applied');

  return (
    <div className="space-y-4">
      <Notice tone="info">{result.message}</Notice>
      {error && <Notice tone="error">{error}</Notice>}
      {result.results.map((r) =>
        r.status === 'handed_off' || r.status === 'applied' ? (
          <LockOn key={r.job_key} locked>
            <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-ink">{r.title}</h3>
                <Tag tone={submitted.includes(r.job_key) || r.status === 'applied' ? 'good' : 'warn'}>
                  {submitted.includes(r.job_key) || r.status === 'applied' ? 'Applied' : 'Waiting for you to submit'}
                </Tag>
              </div>
              <p className="text-sm text-muted">{r.company}</p>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">{r.message}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={r.application_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press relative z-10 inline-flex min-h-11 items-center gap-2 rounded-xl bg-ember px-4 py-2.5 text-sm font-semibold text-on-ember hover:bg-ember-strong"
                >
                  {r.account_step === 'sign_in' ? `Sign in on ${r.apply_site}` : `Create account on ${r.apply_site}`}
                  <ExternalLink className="h-4 w-4" aria-hidden />
                </a>
                {r.note && <CopyButton text={r.note} />}
                {!submitted.includes(r.job_key) && r.status !== 'applied' && (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      api.hunter
                        .markSubmitted(profileId, r.job_key)
                        .then(() => setSubmitted((s) => [...s, r.job_key]))
                        .catch((e) => setError(e.message))
                    }
                  >
                    I've submitted it
                  </Button>
                )}
              </div>
            </div>
          </LockOn>
        ) : (
          <Notice key={r.job_key} tone="warn">
            {r.title ? <strong>{r.title}: </strong> : null}
            {r.message}
          </Notice>
        ),
      )}

      {result.next_question && handed.length > 0 && !declined && (
        <section className="relative animate-rise overflow-hidden rounded-2xl border border-ember/35 bg-gradient-to-br from-ember/[0.14] via-surface to-surface p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-ember/15 blur-3xl" aria-hidden />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ember text-on-ember">
              <Route className="h-6 w-6" aria-hidden />
            </span>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-ink">{result.next_question}</h2>
              <p className="mt-0.5 text-sm text-ink-2">
                Your plan shows the skills to work on before the interview, one at a time.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => onPrepare(handed[0].title ?? '')}>Yes, start preparing</Button>
              <Button variant="secondary" onClick={() => setDeclined(true)}>
                Not now
              </Button>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => onOption('view_applications')}>
          See my applications
        </Button>
        <Button variant="secondary" onClick={() => onOption('done')}>
          Find more roles
        </Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ about
function About({ info }: { info: HunterInfo | null }) {
  if (!info) return <Spinner label="Loading…" />;
  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-base font-semibold text-ink">How it works</h2>
        <ol className="mt-3 space-y-2.5">
          {info.steps.map((s, i) => (
            <li key={s} className="flex gap-3 text-sm text-ink-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tide/15 text-xs font-semibold text-tide">
                {i + 1}
              </span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div>
        <h2 className="mb-3 text-base font-semibold text-ink">What makes Job Hunter different</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {info.novelty.map((n) => (
            <LockOn key={n.title}>
              <div className="h-full rounded-2xl border border-line bg-surface p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{n.text}</p>
              </div>
            </LockOn>
          ))}
        </div>
      </div>

      <Card>
        <h2 className="text-base font-semibold text-ink">Good to know</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          {info.limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-faint">
          Job sources:{' '}
          {info.sources.map((s, i) => (
            <span key={s.name}>
              {i > 0 && ', '}
              <a href={s.site_url} target="_blank" rel="noopener noreferrer" className="underline">
                {s.name}
              </a>
            </span>
          ))}
        </p>
      </Card>
    </div>
  );
}
