import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Globe2, ListChecks, MapPin, Route, Search } from 'lucide-react';

import type { PageProps } from '../App';
import { ApplicationsList } from '../components/ApplicationsList';
import { LockOn } from '../components/effects';
import { Button, Card, Empty, Notice, PageTitle, Spinner, Tag, toneFor } from '../components/ui';
import { listSkills } from '../lib/profile';
import { api } from '../services/api';
import {
  Application,
  FindResult,
  HunterInfo,
  HunterJob,
  PermissionId,
  QueueResult,
  QueueState,
  Region,
  SearchLinkGroup,
} from '../types';

type View = 'hunt' | 'applications' | 'about';
type Step = 'choose' | 'jobs' | 'confirm' | 'queue';
const MAX_MARK = 10;

/** The searched role that best matches a job title (for "start preparing"). */
function roleFor(title: string, roles: string[], current: string | null): string | null {
  const words = new Set(title.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2));
  let best: string | null = null;
  let score = 0;
  for (const role of roles) {
    const s = role.toLowerCase().split(/[^a-z]+/).filter((w) => words.has(w)).length;
    if (s > score) [best, score] = [role, s];
  }
  return best ?? current;
}

export function JobHunterPage({ profile, setProfile, go, hasProfile }: PageProps & { hasProfile: boolean }) {
  const [view, setView] = useState<View>('hunt');
  const [info, setInfo] = useState<HunterInfo | null>(null);

  // Permissions and the region live only in this screen's memory: Job Hunter asks on every visit.
  const [step, setStep] = useState<Step>('choose');
  const [permissions, setPermissions] = useState<PermissionId[]>([]);
  const [region, setRegion] = useState<Region>('india');
  const [found, setFound] = useState<FindResult | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [refused, setRefused] = useState<QueueResult['refused']>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.hunter.info().then(setInfo).catch((e) => setError(e.message));
    api.hunter.queue(profile.profileId).then(setQueue).catch(() => undefined);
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

  const search = (chosen = permissions, where = region) =>
    run(() => api.hunter.find(profile, chosen, where), (r) => {
      setFound(r);
      setMarked([]);
      setStep('jobs');
    });

  const restart = () => {
    setStep('choose');
    setFound(null);
    setMarked([]);
    setRefused([]);
    setError(null);
  };

  const addToQueue = () =>
    run(() => api.hunter.queueJobs(profile.profileId, permissions, marked), (r) => {
      setQueue(r);
      setRefused(r.refused);
      setMarked([]);
      setStep('queue');
    });

  // After applying: prepare for the role in My plan.
  const startPreparing = (jobTitle: string) => {
    const role = roleFor(jobTitle, found?.roles_searched ?? [], profile.targetRole);
    if (role && role !== profile.targetRole) setProfile({ ...profile, targetRole: role });
    go('plan');
  };

  const markedJobs = (found?.jobs ?? []).filter((j) => marked.includes(j.job_key));
  const waiting = queue?.queue.length ?? 0;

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
            className={`press min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-semibold sm:flex-none ${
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
          onLoaded={(apps) => setQueue((q) => (q ? { ...q, queue: apps.filter((a) => a.status === 'queued') } : q))}
          emptyAction={<Button onClick={() => setView('hunt')}>Find jobs</Button>}
        />
      )}

      {view === 'hunt' && (
        <>
          <Steps current={step} />

          {step === 'choose' && info && (
            <ChooseStep
              info={info}
              permissions={permissions}
              region={region}
              waiting={waiting}
              busy={busy}
              onSearch={(chosen, where) => {
                setPermissions(chosen);
                setRegion(where);
                search(chosen, where);
              }}
              onContinueQueue={(chosen) => {
                setPermissions(chosen);
                setStep('queue');
              }}
            />
          )}
          {step === 'choose' && !info && <Spinner label="Loading Job Hunter…" />}

          {step === 'jobs' && found && (
            <JobsStep
              found={found}
              marked={marked}
              setMarked={setMarked}
              busy={busy}
              onApply={() => setStep('confirm')}
              onSearchAgain={() => search()}
              onDone={restart}
            />
          )}

          {step === 'confirm' && (
            <ConfirmStep jobs={markedJobs} busy={busy} onYes={addToQueue} onBack={() => setStep('jobs')} />
          )}

          {step === 'queue' && queue && (
            <QueueStep
              profileId={profile.profileId}
              permissions={permissions}
              queue={queue}
              setQueue={setQueue}
              refused={refused}
              onPrepare={startPreparing}
              onFindMore={restart}
              onRecord={() => setView('applications')}
            />
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ steps
const STEP_LABELS: [Step, string][] = [
  ['choose', 'Choose'],
  ['jobs', 'Openings'],
  ['confirm', 'Confirm'],
  ['queue', 'Apply queue'],
];

/** Job Hunter's step bar: fills from blue to amber as you move on. */
function Steps({ current }: { current: Step }) {
  const index = STEP_LABELS.findIndex(([s]) => s === current);
  return (
    <div aria-label="Progress">
      <div className="relative mb-3 h-1 overflow-hidden rounded-full bg-line">
        <div className="beam absolute inset-y-0 left-0 rounded-full" style={{ width: `${((index + 1) / STEP_LABELS.length) * 100}%` }} />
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

// --------------------------------------------------------------- 1. choose
const REGION_HINTS: Record<Region, string> = {
  india: 'Jobs in India and remote roles open to India',
  both: 'India first, plus openings abroad',
  abroad: 'Only openings outside India',
};

function ChooseStep({
  info,
  permissions,
  region,
  waiting,
  busy,
  onSearch,
  onContinueQueue,
}: {
  info: HunterInfo;
  permissions: PermissionId[];
  region: Region;
  waiting: number;
  busy: boolean;
  onSearch: (p: PermissionId[], r: Region) => void;
  onContinueQueue: (p: PermissionId[]) => void;
}) {
  const [chosen, setChosen] = useState<PermissionId[]>(permissions);
  const [where, setWhere] = useState<Region>(region);
  const toggle = (id: PermissionId) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const canQueue = chosen.includes('apply');

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-base font-semibold text-ink">What may Job Hunter do for you?</h2>
        <p className="mt-1 text-sm text-muted">Job Hunter asks every visit. Say no to both and you still get job-site links.</p>
        <div className="mt-4 space-y-3">
          {info.permissions.map((p) => {
            const on = chosen.includes(p.id);
            const Icon = p.id === 'web_search' ? Search : ListChecks;
            return (
              <label
                key={p.id}
                className={`press flex cursor-pointer gap-3.5 rounded-xl border p-4 ${
                  on ? 'border-tide/50 bg-tide/[0.07]' : 'border-line hover:border-line-strong hover:bg-raised'
                }`}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="sr-only" />
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-300 ${
                    on ? 'bg-tide text-canvas' : 'bg-raised text-muted'
                  }`}
                  aria-hidden
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="flex-1">
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-ink">{p.title}</span>
                    <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-tide' : 'bg-line-strong'}`} aria-hidden>
                      <span className={`absolute top-1 h-4 w-4 rounded-full bg-canvas transition-transform duration-300 ${on ? 'translate-x-5' : 'translate-x-1'}`} />
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm text-ink-2">{p.allows}</span>
                  <span className="mt-1 block text-xs text-faint">If you say no: {p.if_denied}</span>
                </span>
              </label>
            );
          })}
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-ink">Where should Job Hunter look?</h2>
        <p className="mt-1 text-sm text-muted">India comes first. Look abroad only if you want to.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Where to look">
          {info.regions.map((r) => {
            const on = where === r.id;
            const Icon = r.id === 'india' ? MapPin : Globe2;
            return (
              <button
                key={r.id}
                role="radio"
                aria-checked={on}
                onClick={() => setWhere(r.id)}
                className={`press flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-left ${
                  on ? 'border-ember/60 bg-ember/[0.08]' : 'border-line hover:border-line-strong hover:bg-raised'
                }`}
              >
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${on ? 'text-ember' : 'text-muted'}`} aria-hidden />
                <span>
                  <span className="block font-semibold text-ink">{r.label}</span>
                  <span className="block text-xs text-muted">{REGION_HINTS[r.id]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {waiting > 0 && (
        <Notice tone="info">
          You have {waiting} {waiting === 1 ? 'job' : 'jobs'} waiting in your apply queue.
          {!canQueue && ' Turn on "Keep an apply queue" to continue with them.'}
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onSearch(chosen, where)} busy={busy}>
          {chosen.includes('web_search') ? 'Find openings' : 'Show me job-site links'}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
        {waiting > 0 && canQueue && (
          <Button variant="secondary" onClick={() => onContinueQueue(chosen)} disabled={busy}>
            Continue my queue ({waiting})
          </Button>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- 2. openings
function postedWords(iso: string | null): string | null {
  if (!iso) return null;
  const days = (Date.now() - new Date(iso).getTime()) / 86_400_000;
  if (Number.isNaN(days)) return null;
  if (days < 1) return 'Posted today';
  if (days < 7) return 'Posted this week';
  if (days < 31) return 'Posted this month';
  return 'Posted a while ago';
}

function StickyBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-24 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-line-strong bg-surface/90 p-3 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.95)] backdrop-blur-xl md:bottom-6">
      {children}
    </div>
  );
}

function JobsStep({
  found,
  marked,
  setMarked,
  busy,
  onApply,
  onSearchAgain,
  onDone,
}: {
  found: FindResult;
  marked: string[];
  setMarked: (s: string[]) => void;
  busy: boolean;
  onApply: () => void;
  onSearchAgain: () => void;
  onDone: () => void;
}) {
  const canQueue = found.mode === 'can_apply';
  const toggle = (key: string) =>
    setMarked(marked.includes(key) ? marked.filter((k) => k !== key) : marked.length < MAX_MARK ? [...marked, key] : marked);

  return (
    <div className="space-y-4">
      <Notice tone="info">{found.message}</Notice>

      {found.jobs.map((job) => (
        <JobCard key={job.job_key} job={job} canMark={canQueue} marked={marked.includes(job.job_key)} onToggle={() => toggle(job.job_key)} />
      ))}

      <SiteLinks groups={found.search_links} />

      {found.sources.length > 0 && (
        <p className="text-xs leading-relaxed text-faint">
          Live openings from{' '}
          {found.sources.map((s, i) => (
            <span key={s.name + i}>
              {i > 0 && ', '}
              <a href={s.site_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink-2">
                {s.name}
              </a>
              {s.status !== 'ok' && ' (unavailable right now)'}
            </span>
          ))}
          . A listing may close at any time.
        </p>
      )}

      <StickyBar>
        {canQueue && found.jobs.length > 0 && (
          <Button onClick={onApply} disabled={marked.length === 0}>
            {marked.length ? `Apply to ${marked.length === 1 ? 'this job' : `these ${marked.length} jobs`}` : 'Mark jobs to apply'}
          </Button>
        )}
        <Button variant="secondary" onClick={onSearchAgain} busy={busy}>
          Search again
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Done
        </Button>
        {canQueue && found.jobs.length > 0 && <span className="text-xs text-faint">Up to ten at a time</span>}
      </StickyBar>
    </div>
  );
}

function JobCard({ job, canMark, marked, onToggle }: { job: HunterJob; canMark: boolean; marked: boolean; onToggle: () => void }) {
  const posted = postedWords(job.posted_at);
  const status = job.application_status;
  return (
    <LockOn locked={marked}>
      <div
        className={`rounded-2xl border p-5 transition-colors sm:p-6 ${
          marked ? 'border-ember/40 bg-[#1a1d22]' : 'border-line bg-surface hover:border-line-strong'
        }`}
      >
        <div className="flex gap-3">
          {canMark && !status && (
            <input
              type="checkbox"
              checked={marked}
              onChange={onToggle}
              className="relative z-10 mt-1 h-5 w-5 shrink-0 cursor-pointer accent-ember"
              aria-label={`Mark ${job.title} at ${job.company}`}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-ink">{job.title}</h3>
              <Tag tone={toneFor(job.fit_label)}>{job.fit_label}</Tag>
              {status === 'queued' && <Tag tone="accent">In your queue</Tag>}
              {status === 'handed_off' && <Tag tone="warn">Started</Tag>}
              {status === 'applied' && <Tag tone="good">Applied</Tag>}
            </div>
            <p className="mt-0.5 text-sm text-muted">
              {[job.company, job.location, posted].filter(Boolean).join(' · ')}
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
            <p className="mt-2 text-xs text-faint">
              {job.market === 'india' ? 'India' : 'Abroad'} · via {job.source_name}
            </p>
          </div>
          <a
            href={job.application_url}
            target="_blank"
            rel="noopener noreferrer"
            className="press relative z-10 flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-xl text-faint hover:bg-raised hover:text-tide"
            aria-label={`View the ${job.title} listing on ${job.apply_site}`}
            title={`View on ${job.apply_site}`}
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </LockOn>
  );
}

/** Search links to job sites with no public API. They open the site; nothing is fetched from it. */
function SiteLinks({ groups }: { groups: SearchLinkGroup[] }) {
  const [open, setOpen] = useState(0);
  if (groups.length === 0) return null;
  const group = groups[Math.min(open, groups.length - 1)];
  const india = group.links.filter((l) => l.market === 'india');
  const abroad = group.links.filter((l) => l.market === 'abroad');
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">Search more job sites</h2>
      <p className="mt-1 text-sm text-muted">Each link opens that site's own search for the role. Nothing is sent from PathForge.</p>
      {groups.length > 1 && (
        <div className="no-scrollbar -mx-1 mt-4 flex gap-2 overflow-x-auto px-1" role="tablist" aria-label="Role">
          {groups.map((g, i) => (
            <button
              key={g.role}
              role="tab"
              aria-selected={i === open}
              onClick={() => setOpen(i)}
              className={`press min-h-9 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-medium ${
                i === open ? 'border-ember/50 bg-ember/10 text-ember' : 'border-line text-muted hover:text-ink'
              }`}
            >
              {g.role}
            </button>
          ))}
        </div>
      )}
      {[['In India', india], ['Abroad', abroad]].map(([label, links]) =>
        (links as SearchLinkGroup['links']).length ? (
          <div key={label as string} className="mt-4">
            <p className="mb-2 text-xs font-semibold text-faint">{label as string}</p>
            <div className="flex flex-wrap gap-2">
              {(links as SearchLinkGroup['links']).map((l) => (
                <a
                  key={l.site + l.url}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-raised/60 px-3.5 text-sm font-medium text-ink-2 hover:border-tide/40 hover:bg-tide/10 hover:text-tide"
                >
                  {l.site} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ))}
            </div>
          </div>
        ) : null,
      )}
    </Card>
  );
}

// -------------------------------------------------------------- 3. confirm
function ConfirmStep({ jobs, busy, onYes, onBack }: { jobs: HunterJob[]; busy: boolean; onYes: () => void; onBack: () => void }) {
  return (
    <div className="space-y-4">
      <Card className="border-ember/35 bg-ember/[0.06]">
        <h2 className="text-lg font-bold text-ink">
          Apply to {jobs.length === 1 ? 'this job' : `these ${jobs.length} jobs`}?
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
          {jobs.length === 1 ? 'It goes' : 'They go'} into your apply queue. Job Hunter then asks before opening each
          job's site, one at a time. You fill in every application yourself: Job Hunter never fills in forms or sees
          what you enter.
        </p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {jobs.map((j) => (
            <li key={j.job_key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{j.title}</span>
                <span className="block text-sm text-muted">
                  {j.company} · {j.apply_site}
                </span>
              </span>
              <Tag tone={toneFor(j.fit_label)}>{j.fit_label}</Tag>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={onYes} busy={busy}>
            Yes, add to my queue
          </Button>
          <Button variant="secondary" onClick={onBack} disabled={busy}>
            Go back
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- 4. queue
type Phase = { kind: 'ask' } | { kind: 'on_site'; item: Application; message: string } | { kind: 'prepare'; title: string };

function QueueStep({
  profileId,
  permissions,
  queue,
  setQueue,
  refused,
  onPrepare,
  onFindMore,
  onRecord,
}: {
  profileId: string;
  permissions: PermissionId[];
  queue: QueueState;
  setQueue: (q: QueueState) => void;
  refused: QueueResult['refused'];
  onPrepare: (title: string) => void;
  onFindMore: () => void;
  onRecord: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'ask' });
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const act = <T,>(p: Promise<T>, then: (v: T) => void) => p.then(then).catch((e) => setError(e.message));
  const next = queue.next;
  const total = done + queue.queue.length;

  const open = (item: Application) =>
    act(api.hunter.open(profileId, permissions, item.job_key), (r) => {
      setQueue(r);
      setPhase({ kind: 'on_site', item, message: r.message });
    });

  const appliedFor = (item: Application) =>
    act(api.hunter.markSubmitted(profileId, item.job_key), () => {
      setDone((d) => d + 1);
      setPhase({ kind: 'prepare', title: item.title });
    });

  return (
    <div className="space-y-4">
      {refused.map((r) => (
        <Notice key={r.job_key} tone="warn">
          <strong>{r.title}</strong> at {r.company}: {r.message}
        </Notice>
      ))}
      {error && <Notice tone="error">{error}</Notice>}

      {phase.kind === 'on_site' && (
        <Card className="border-tide/35 bg-tide/[0.05]">
          <p className="text-sm font-semibold text-tide">On {phase.item.apply_site}</p>
          <h2 className="mt-1 text-lg font-bold text-ink">
            {phase.item.title} at {phase.item.company}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{phase.message}</p>
          <p className="mt-4 font-semibold text-ink">Did you submit your application?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => appliedFor(phase.item)}>Yes, I applied</Button>
            <Button variant="secondary" onClick={() => setPhase({ kind: 'ask' })}>
              Not yet
            </Button>
            <a
              href={phase.item.application_url}
              target="_blank"
              rel="noopener noreferrer"
              className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium text-tide hover:bg-tide/10"
            >
              Reopen the site <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
          <p className="mt-3 text-xs text-faint">"Not yet" keeps it under My applications, waiting for you to submit.</p>
        </Card>
      )}

      {phase.kind === 'prepare' && (
        <section className="relative animate-rise overflow-hidden rounded-2xl border border-ember/35 bg-gradient-to-br from-ember/[0.14] via-surface to-surface p-5 sm:p-6">
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ember text-on-ember">
              <Route className="h-6 w-6" aria-hidden />
            </span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-mint">Application recorded</p>
              <h2 className="text-lg font-bold text-ink">Start preparing for this role?</h2>
              <p className="mt-0.5 text-sm text-ink-2">Your plan shows the skills to work on before the interview, one at a time.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => onPrepare(phase.title)}>Yes, start preparing</Button>
              <Button variant="secondary" onClick={() => setPhase({ kind: 'ask' })}>
                {next ? 'Next job' : 'Not now'}
              </Button>
            </div>
          </div>
        </section>
      )}

      {phase.kind === 'ask' && next && (
        <LockOn locked>
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-tide">
                Job {done + 1} of {total}
              </p>
              <Tag tone="accent">In your queue</Tag>
            </div>
            <h2 className="mt-2 text-lg font-bold leading-snug text-ink">{queue.question}</h2>
            <p className="mt-1.5 text-sm text-ink-2">
              It opens in a new tab. You fill in the application there yourself; Job Hunter only notes that you opened it.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href={next.application_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => open(next)}
                className="press inline-flex min-h-11 items-center gap-2 rounded-xl bg-ember px-4 py-2.5 text-sm font-semibold text-on-ember shadow-[0_6px_20px_-8px_rgb(245_168_60/0.55)] hover:bg-ember-strong"
              >
                Yes, open {next.apply_site} <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
              <Button variant="secondary" disabled={queue.queue.length < 2} onClick={() => act(api.hunter.skip(profileId, next.job_key), setQueue)}>
                Skip for now
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  act(api.hunter.cancel(profileId, next.job_key), () => api.hunter.queue(profileId).then(setQueue))
                }
              >
                Remove from queue
              </Button>
            </div>
          </section>
        </LockOn>
      )}

      {phase.kind === 'ask' && !next && (
        <Card className="text-center">
          <h2 className="text-base font-semibold text-ink">Your apply queue is empty</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {done > 0 ? 'Nice work. Every queued job has been dealt with.' : 'Mark jobs in Openings to add them here.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={onFindMore}>Find more jobs</Button>
            <Button variant="secondary" onClick={onRecord}>
              See my applications
            </Button>
          </div>
        </Card>
      )}

      {queue.queue.length > 1 && phase.kind === 'ask' && (
        <div>
          <p className="mb-2 text-sm font-semibold text-muted">Up next</p>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {queue.queue.slice(1).map((q) => (
              <li key={q.job_key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate text-ink-2">
                  <span className="font-semibold text-ink">{q.title}</span> · {q.company}
                </span>
                <span className="shrink-0 text-xs text-faint">{q.apply_site}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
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
            <Card key={n.title} className="p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{n.text}</p>
            </Card>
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
        <p className="mt-3 text-xs leading-relaxed text-faint">
          Live listings:{' '}
          {info.sources
            .filter((s, i, all) => all.findIndex((x) => x.name === s.name) === i)
            .map((s, i) => (
              <span key={s.name}>
                {i > 0 && ', '}
                <a href={s.site_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {s.name}
                </a>
              </span>
            ))}
          . Search links: {info.link_sites.india.join(', ')}.
        </p>
      </Card>
    </div>
  );
}
