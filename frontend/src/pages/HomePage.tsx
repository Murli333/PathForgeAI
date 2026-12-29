import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, Crosshair, FileText, MessageCircle, Plus, Route, Upload, X } from 'lucide-react';

import type { PageKey, PageProps } from '../App';
import { JourneyCard } from '../components/JourneyCard';
import { useTilt } from '../components/effects';
import { Button, Card, Notice, PageTitle, Skeleton, Tag, toneFor, useRipple } from '../components/ui';
import { skillName } from '../lib/profile';
import { api } from '../services/api';
import { SkillOutlook } from '../types';

const SHOWN = new Set(['demonstrated', 'certified']);

export function HomePage({ profile, setProfile, plan, journey, go }: PageProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [outlook, setOutlook] = useState<SkillOutlook[] | null>(null);

  useEffect(() => {
    api.roles().then(setRoles).catch(() => setRoles([]));
  }, []);

  useEffect(() => {
    if (profile.skills.length === 0) {
      setOutlook(null);
      return;
    }
    api.outlook(profile.skills).then(setOutlook).catch(() => setOutlook([]));
  }, [profile.skills]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const parsed = await api.parseResume(file);
      const evidence: Record<string, string> = {};
      parsed.skills.forEach((s) => (evidence[s.skill] = s.evidence_strength));
      setProfile({
        ...profile,
        skills: parsed.skills.map((s) => s.skill),
        evidence,
        fileName: file.name,
        feedback: parsed.feedback,
      });
      api.progress.report(profile.profileId, 'resume_uploaded');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  function addSkills(text: string) {
    const extra = text
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s && !profile.skills.includes(s));
    if (extra.length) setProfile({ ...profile, skills: [...profile.skills, ...extra] });
  }

  function removeSkill(skill: string) {
    const evidence = { ...profile.evidence };
    delete evidence[skill];
    setProfile({ ...profile, skills: profile.skills.filter((s) => s !== skill), evidence });
  }

  const hasProfile = profile.skills.length > 0;

  // ------------------------------------------------------------ first visit
  if (!hasProfile) {
    return (
      <div className="space-y-14 sm:space-y-20">
        <section className="grid items-center gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
          <div>
            <h1 className="text-[2.1rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl lg:text-[3.4rem]">
              Find your next step,
              <span className="block text-muted">then take it.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-2 sm:text-lg">
              Upload your resume. PathForge shows where you stand, the one skill to learn next, the roles that fit and
              live jobs to apply for, in plain words.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-muted">
              <li className="rounded-full border border-line bg-surface px-3 py-1.5">Your resume file is never stored</li>
              <li className="rounded-full border border-line bg-surface px-3 py-1.5">Nothing is sent without your yes</li>
            </ul>
          </div>
          <ResumeCard
            fileName={profile.fileName}
            uploading={uploading}
            error={error}
            onFile={handleFile}
            onAdd={addSkills}
            placeholder="Or type your skills, e.g. Python, SQL, Excel"
          />
        </section>

        <HowItWorks />
        <FeatureTour go={go} />
      </div>
    );
  }

  // ---------------------------------------------------------- with a profile
  const shown = profile.skills.filter((s) => SHOWN.has(profile.evidence[s]));
  const listed = profile.skills.filter((s) => !SHOWN.has(profile.evidence[s]));
  const outlookBySkill = new Map((outlook ?? []).map((o) => [o.skill, o]));

  return (
    <div className="space-y-10 sm:space-y-14">
      <PageTitle title="Your profile" subtitle="What we found in your resume. Fix anything that looks wrong." />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        <div className="min-w-0 space-y-5">
          <Card>
            <h2 className="text-base font-semibold text-ink">Your skills</h2>
            {shown.length > 0 && (
              <SkillGroup title="Shown in your work or projects" skills={shown} outlook={outlookBySkill} onRemove={removeSkill} />
            )}
            {listed.length > 0 && (
              <SkillGroup
                title={shown.length ? 'Listed, but not shown in a project yet' : 'Listed on your resume'}
                skills={listed}
                outlook={outlookBySkill}
                onRemove={removeSkill}
              />
            )}
            {outlook === null && <Skeleton lines={2} className="mt-5" />}
            <AddSkill onAdd={addSkills} placeholder="Add a skill we missed" />
            <p className="mt-3 text-xs text-faint">Each tag shows how widely employers value that skill.</p>
          </Card>

          {profile.feedback.length > 0 && (
            <Card>
              <h2 className="text-base font-semibold text-ink">Quick resume tips</h2>
              <ul className="mt-3 space-y-2.5">
                {profile.feedback.slice(0, 4).map((f) => (
                  <li key={f.check + f.message} className="flex gap-2.5 text-sm leading-relaxed text-ink-2">
                    <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${f.severity === 'high' ? 'bg-peach' : 'bg-line-strong'}`} />
                    <span>
                      {f.message}
                      {f.skills.length > 0 && <span className="text-muted"> ({f.skills.map(skillName).join(', ')})</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <ResumeCard fileName={profile.fileName} uploading={uploading} error={error} onFile={handleFile} compact />
        </div>

        {/* Phones show the journey and goal first; desktops keep them in the side column. */}
        <div className="order-first min-w-0 space-y-5 lg:sticky lg:top-24 lg:order-none">
          <JourneyCard journey={journey} plan={plan} />

          <Card>
            <h2 className="text-base font-semibold text-ink">Your goal</h2>
            <p className="mt-1 text-sm text-muted">Pick a role, or let PathForge suggest the one that fits you best.</p>
            <select
              value={profile.targetRole ?? ''}
              onChange={(e) => setProfile({ ...profile, targetRole: e.target.value || null })}
              className="mt-3 min-h-11 w-full cursor-pointer rounded-xl border border-line-strong bg-raised px-3 py-2.5 text-sm text-ink transition-colors hover:border-faint focus:border-ember focus:outline-none"
              aria-label="Target role"
            >
              <option value="">
                Suggest one for me{plan && plan.target_role_source === 'best_match' ? ` (currently ${plan.target_role})` : ''}
              </option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button onClick={() => go('plan')}>
                See my plan <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
              <Button variant="secondary" onClick={() => go('roles')}>
                Roles that fit
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <FeatureTour go={go} compact />

      <p className="text-center text-xs text-faint">
        Your skill names, goal and progress are saved for this browser. Your resume file is not.{' '}
        <button onClick={() => go('profile')} className="font-semibold text-ink-2 underline-offset-4 hover:text-ember hover:underline">
          Manage it in your profile
        </button>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- resume card
function ResumeCard({
  fileName,
  uploading,
  error,
  onFile,
  onAdd,
  placeholder = '',
  compact = false,
}: {
  fileName: string | null;
  uploading: boolean;
  error: string | null;
  onFile: (f: File | undefined) => void;
  onAdd?: (text: string) => void;
  placeholder?: string;
  compact?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <Card className={compact ? '' : 'shadow-[0_30px_80px_-40px_rgb(0_0_0/0.9)]'}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFile(e.dataTransfer.files[0]);
        }}
        className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed text-center transition-all duration-300 ${
          compact ? 'px-5 py-5 sm:flex-row sm:text-left' : 'px-6 py-10 sm:py-12'
        } ${dragging ? 'scale-[1.01] border-ember bg-ember/10' : 'border-line hover:border-line-strong'}`}
      >
        <span
          className={`flex shrink-0 items-center justify-center rounded-2xl ${compact ? 'h-11 w-11' : 'h-14 w-14'} ${
            fileName ? 'bg-ember/15 text-ember' : 'bg-raised text-muted'
          }`}
        >
          {fileName ? <FileText className="h-6 w-6" aria-hidden /> : <Upload className="h-6 w-6" aria-hidden />}
        </span>
        <div className={compact ? 'flex-1' : ''}>
          <p className="font-semibold text-ink">{fileName ?? 'Drop your resume here'}</p>
          <p className="text-sm text-muted">PDF or Word. It's read once and never stored.</p>
        </div>
        <Button variant={fileName ? 'secondary' : 'primary'} busy={uploading} onClick={() => fileInput.current?.click()}>
          {uploading ? 'Reading your resume…' : fileName ? 'Upload a different resume' : 'Choose a file'}
        </Button>
        <input ref={fileInput} type="file" accept=".pdf,.docx" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {onAdd && <AddSkill onAdd={onAdd} placeholder={placeholder} />}
    </Card>
  );
}

function AddSkill({ onAdd, placeholder }: { onAdd: (text: string) => void; placeholder: string }) {
  const [typed, setTyped] = useState('');
  const submit = () => {
    if (!typed.trim()) return;
    onAdd(typed);
    setTyped('');
  };
  return (
    <div className="mt-4 flex gap-2">
      <input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder={placeholder}
        className="min-h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-raised px-3.5 py-2 text-base text-ink placeholder:text-faint transition-colors hover:border-faint focus:border-ember focus:outline-none sm:text-sm"
        aria-label="Add skills"
      />
      <Button variant="secondary" onClick={submit} disabled={!typed.trim()} aria-label="Add skill">
        <Plus className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Add</span>
      </Button>
    </div>
  );
}

// ------------------------------------------------------------ skills list
function SkillGroup({
  title,
  skills,
  outlook,
  onRemove,
}: {
  title: string;
  skills: string[];
  outlook: Map<string, SkillOutlook>;
  onRemove: (s: string) => void;
}) {
  return (
    <div className="mt-5">
      <p className="mb-2.5 text-sm font-medium text-muted">{title}</p>
      <div className="flex flex-wrap gap-2">
        {skills.map((s) => {
          const o = outlook.get(s);
          const hint = o?.outlook_label ? `${o.outlook_label}. ${o.ai_label ?? 'AI effect not rated yet'}.` : 'Not rated yet';
          return (
            <span
              key={s}
              title={hint}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised py-1 pl-3 pr-1 text-sm text-ink transition-colors hover:border-line-strong"
            >
              {skillName(s)}
              {o?.outlook_label && <Tag tone={toneFor(o.outlook_label)}>{o.outlook_label}</Tag>}
              <button
                onClick={() => onRemove(s)}
                className="press flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-faint hover:bg-danger/15 hover:text-danger"
                aria-label={`Remove ${skillName(s)}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------- how it works
const STEPS = [
  { title: 'Add your resume', text: 'PathForge picks out your skills and notes which ones your projects prove.' },
  { title: 'See where you stand', text: 'A stage, the must-have skills you already bring and the ones still missing.' },
  { title: 'Learn in order', text: 'One skill at a time, starting with the one that opens the most doors.' },
  { title: 'Apply on your terms', text: 'Openings in India matched to you. You apply on each job’s own site yourself.' },
];

function HowItWorks() {
  return (
    <section aria-labelledby="how">
      <h2 id="how" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
        How it works
      </h2>
      <p className="mt-1.5 text-sm text-muted sm:text-base">Four steps. Your progress is saved as you go.</p>
      <ol className="relative mt-8 grid gap-6 md:grid-cols-4 md:gap-5">
        {/* The trail joining the steps: horizontal on wide screens, vertical on phones. */}
        <span className="trail-reveal pointer-events-none absolute left-[12.5%] right-[12.5%] top-5 hidden border-t-2 border-dashed border-ember/45 md:block" aria-hidden />
        <span className="absolute bottom-6 left-5 top-6 w-px border-l-2 border-dashed border-ember/40 md:hidden" aria-hidden />
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative flex gap-4 md:flex-col md:items-center md:text-center">
            <span
              className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${
                i === 0
                  ? 'border-ember bg-ember text-on-ember shadow-[0_0_24px_-4px_rgb(245_168_60/0.8)]'
                  : 'border-line-strong bg-surface text-ink-2'
              }`}
            >
              {i + 1}
            </span>
            <div>
              <h3 className="font-semibold text-ink">{s.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------- feature tour
const FEATURES: {
  page: PageKey;
  icon: typeof Route;
  title: string;
  text: string;
  how: string;
  span: string;
}[] = [
  {
    page: 'plan',
    icon: Route,
    title: 'My plan',
    text: 'Your learning path, one skill at a time. Tick a skill off when you learn it and the plan moves on.',
    how: 'Open it after adding your resume',
    span: 'md:col-span-2 md:row-span-2',
  },
  {
    page: 'hunter',
    icon: Crosshair,
    title: 'Job Hunter',
    text: 'Finds jobs in India that fit you, keeps a queue of the ones you mark, and opens each job’s site only when you say so.',
    how: 'India first, abroad if you ask',
    span: 'md:col-span-2',
  },
  {
    page: 'roles',
    icon: Compass,
    title: 'Roles',
    text: 'Jobs that fit the skills you have today, and what each one still needs.',
    how: 'Make one your goal',
    span: '',
  },
  {
    page: 'copilot',
    icon: MessageCircle,
    title: 'Ask',
    text: 'A career assistant that answers from your own plan.',
    how: 'Try "What should I learn first?"',
    span: '',
  },
];

function FeatureTour({ go, compact = false }: { go: (p: PageKey) => void; compact?: boolean }) {
  return (
    <section aria-labelledby="tour">
      <h2 id="tour" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {compact ? 'Where to next' : 'What you can do here'}
      </h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 md:auto-rows-fr md:grid-cols-4">
        {FEATURES.map((f) => (
          <FeatureTile key={f.page} {...f} span={compact ? '' : f.span} large={!compact && f.page === 'plan'} onOpen={() => go(f.page)} />
        ))}
      </div>
    </section>
  );
}

function FeatureTile({
  icon: Icon,
  title,
  text,
  how,
  span,
  large,
  onOpen,
}: {
  icon: typeof Route;
  title: string;
  text: string;
  how: string;
  span: string;
  large: boolean;
  onOpen: () => void;
}) {
  const ripple = useRipple<HTMLButtonElement>();
  const tilt = useTilt<HTMLButtonElement>({ max: large ? 6 : 9 });
  return (
    <button
      onClick={onOpen}
      {...tilt}
      onPointerDown={(e) => {
        ripple(e);
        tilt.onPointerDown(e);
      }}
      className={`tilt ripple-host group flex cursor-pointer flex-col rounded-2xl border border-line bg-surface p-5 text-left text-ember hover:border-line-strong sm:p-6 ${span}`}
    >
      <span className="tilt-pop flex h-11 w-11 items-center justify-center rounded-xl bg-ember/12 text-ember">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <h3 className={`tilt-pop mt-4 font-bold text-ink ${large ? 'text-xl' : 'text-base'}`}>{title}</h3>
      <p className={`mt-1.5 leading-relaxed text-muted ${large ? 'max-w-sm text-base' : 'text-sm'}`}>{text}</p>
      {large && <PlanPreview />}
      <span className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-semibold text-ember">
        {how}
        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
      </span>
    </button>
  );
}

/** A small picture of a plan: steps on a trail, the first one lit. Illustration only. */
function PlanPreview() {
  const steps = ['SQL', 'Data modelling', 'Power BI', 'Statistics'];
  return (
    <div className="mt-6 hidden rounded-xl border border-line bg-raised/60 p-4 md:block" aria-hidden>
      <ul className="space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span
              className={`h-3 w-3 rounded-full ${i === 0 ? 'bg-ember shadow-[0_0_12px_rgb(245_168_60/0.8)]' : 'border-2 border-line-strong'}`}
            />
            <span className={`text-sm ${i === 0 ? 'font-semibold text-ink' : 'text-faint'}`}>{s}</span>
            {i === 0 && <span className="ml-auto rounded-full bg-ember/15 px-2 py-0.5 text-[11px] font-semibold text-ember">Start here</span>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-faint">Example</p>
    </div>
  );
}
