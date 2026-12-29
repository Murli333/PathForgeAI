import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Crosshair, Home, Mail, MessageCircle, Route, UserRound } from 'lucide-react';

import { Background } from './components/Background';
import { Brand } from './components/Brand';
import { Contact } from './components/Contact';
import { NextStop, Section } from './components/Section';
import { SkillRibbon } from './components/SkillRibbon';
import { Notice } from './components/ui';
import { OWNER } from './config/owner';
import { loadProfile, saveProfile } from './lib/profile';
import { CopilotPage } from './pages/CopilotPage';
import { HomePage } from './pages/HomePage';
import { JobHunterPage } from './pages/JobHunterPage';
import { PlanPage } from './pages/PlanPage';
import { ProfilePage } from './pages/ProfilePage';
import { RolesPage } from './pages/RolesPage';
import { API_CONNECTED, api } from './services/api';
import { ChatTurn, Journey, Plan, Profile } from './types';

// PathForge is one continuous page: every stop of the journey in order, top to bottom.
// The navbar stays at the top and scrolls to a stop; it never swaps pages.
export type PageKey = 'home' | 'plan' | 'roles' | 'copilot' | 'hunter' | 'profile' | 'contact';

const STOPS: { key: PageKey; label: string; icon: typeof Home }[] = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'plan', label: 'My plan', icon: Route },
  { key: 'roles', label: 'Roles', icon: Compass },
  { key: 'copilot', label: 'Ask', icon: MessageCircle },
  { key: 'hunter', label: 'Job Hunter', icon: Crosshair },
  { key: 'profile', label: 'Profile', icon: UserRound },
  { key: 'contact', label: 'Contact', icon: Mail },
];
const KEYS = STOPS.map((s) => s.key);

export interface PageProps {
  profile: Profile;
  setProfile: (p: Profile) => void;
  plan: Plan | null;
  planLoading: boolean;
  planError: string | null;
  journey: Journey | null;
  go: (page: PageKey) => void;
}

function stopFromHash(): PageKey | null {
  const key = window.location.hash.replace('#/', '').replace('#', '') as PageKey;
  return KEYS.includes(key) ? key : null;
}

export function App() {
  const [active, setActive] = useState<PageKey>(stopFromHash() ?? 'home');
  const [profile, setProfileState] = useState<Profile>(loadProfile);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [online, setOnline] = useState(true);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const chipsRef = useRef<HTMLDivElement>(null);

  /** Scroll to a stop on the page. */
  const go = useCallback((key: PageKey) => {
    document.getElementById(key)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // A shared link such as /#/hunter lands on that stop.
  useEffect(() => {
    const target = stopFromHash();
    if (target && target !== 'home') {
      const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }), 120);
      return () => clearTimeout(t);
    }
  }, []);

  // Scroll position drives the progress line, the background parallax and which stop is lit.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const root = document.documentElement.style;
        root.setProperty('--scroll', String(Math.round(window.scrollY)));
        root.setProperty('--progress', max > 0 ? (window.scrollY / max).toFixed(4) : '0');
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as PageKey);
      },
      { rootMargin: '-35% 0px -60% 0px' },
    );
    KEYS.forEach((k) => {
      const el = document.getElementById(k);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  // Keep the address bar and the phone's chip row in step with the stop you're on.
  useEffect(() => {
    history.replaceState(null, '', active === 'home' ? window.location.pathname : `#/${active}`);
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-key="${active}"]`);
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' });
  }, [active]);

  const setProfile = useCallback((next: Profile) => {
    setProfileState(next);
    saveProfile(next);
  }, []);

  useEffect(() => {
    api.health().then(() => setOnline(true)).catch(() => setOnline(false));
  }, []);

  // On first load: if this browser lost its skills but the database still has them, restore them.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    api.progress
      .journey(profile.profileId)
      .then((j) => {
        setJourney(j);
        const saved = j.profile;
        if (saved && saved.skills.length > 0 && profile.skills.length === 0 && profile.learned.length === 0) {
          setProfile({
            ...profile,
            skills: saved.skills,
            evidence: saved.evidence,
            learned: saved.learned,
            targetRole: saved.target_role,
          });
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The plan follows the profile: new skills, a new goal or a learned skill all refresh it.
  const planKey = JSON.stringify([profile.skills, profile.learned, profile.targetRole, profile.evidence]);
  useEffect(() => {
    if (profile.skills.length === 0 && profile.learned.length === 0) {
      setPlan(null);
      return;
    }
    let cancelled = false;
    setPlanLoading(true);
    setPlanError(null);
    api
      .plan(profile)
      .then((p) => !cancelled && setPlan(p))
      .catch((e) => !cancelled && setPlanError(e.message))
      .finally(() => !cancelled && setPlanLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);

  // Keep the database in step with the profile and plan stage (debounced), then refresh the journey.
  const stage = plan?.where_you_stand.stage ?? null;
  const syncKey = JSON.stringify([planKey, stage]);
  useEffect(() => {
    if (!restored.current || (profile.skills.length === 0 && profile.learned.length === 0)) return;
    const timer = setTimeout(() => {
      api.progress
        .sync(profile, planLoading ? null : stage)
        .then(() => api.progress.journey(profile.profileId))
        .then(setJourney)
        .catch(() => undefined); // the app works without the tracker
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey, planLoading]);

  // "Start over" gives a new profile id: the old history no longer applies.
  useEffect(() => {
    if (profile.skills.length === 0 && profile.learned.length === 0) setJourney(null);
  }, [profile.profileId, profile.skills.length, profile.learned.length]);

  const hasProfile = profile.skills.length > 0;
  const shared: PageProps = { profile, setProfile, plan, planLoading, planError, journey, go };
  const next = (key: PageKey) => {
    const stop = STOPS[KEYS.indexOf(key) + 1];
    return <NextStop label={stop.label} onClick={() => go(stop.key)} />;
  };
  const activeIndex = KEYS.indexOf(active);

  return (
    <div className="min-h-dvh">
      <Background />

      {/* Navbar: always at the top. Its links scroll the page; nothing swaps out. */}
      <header className="sticky top-0 z-30 border-b border-line/60 bg-canvas/75 backdrop-blur-xl">
        <div className="scroll-progress absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-tide via-ember to-ember-strong" aria-hidden />
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:h-16 sm:px-6 lg:px-8">
          <button onClick={() => go('home')} className="press flex items-center gap-2.5 rounded-lg font-bold text-ink">
            <Brand size={32} />
            <span className="text-[1.05rem] tracking-tight">PathForge</span>
          </button>
          <nav className="ml-auto hidden items-center gap-1 lg:flex" aria-label="Sections">
            {STOPS.filter((s) => s.key !== 'profile' && s.key !== 'contact').map(({ key, label, icon: Icon }) => (
              <a
                key={key}
                href={`#/${key}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(key);
                }}
                aria-current={active === key ? 'location' : undefined}
                className={`press flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                  active === key ? 'bg-ember/12 text-ember' : 'text-muted hover:bg-raised hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </a>
            ))}
            <a
              href="#/contact"
              onClick={(e) => {
                e.preventDefault();
                go('contact');
              }}
              aria-current={active === 'contact' ? 'location' : undefined}
              className={`press rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                active === 'contact' ? 'bg-ember/12 text-ember' : 'text-muted hover:bg-raised hover:text-ink'
              }`}
            >
              Contact
            </a>
          </nav>
          <button
            onClick={() => go('profile')}
            aria-current={active === 'profile' ? 'location' : undefined}
            aria-label="Your profile"
            title="Your profile: progress and applications"
            className={`press ml-auto flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors lg:ml-1 ${
              active === 'profile'
                ? 'border-ember bg-ember text-on-ember shadow-[0_0_18px_-4px_rgb(245_168_60/0.8)]'
                : 'border-line-strong bg-raised text-ink-2 hover:border-ember/60 hover:text-ember'
            }`}
          >
            <UserRound className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {/* Phones and tablets: the same stops as a row of chips under the brand. */}
        <div ref={chipsRef} className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2.5 sm:px-6 lg:hidden" role="navigation" aria-label="Sections">
          {STOPS.map(({ key, label }) => (
            <button
              key={key}
              data-key={key}
              onClick={() => go(key)}
              aria-current={active === key ? 'location' : undefined}
              className={`press min-h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-semibold transition-colors ${
                active === key ? 'bg-ember text-on-ember' : 'bg-raised/80 text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* The journey rail (wide screens): every stop on one path, lit up to where you are. */}
      <nav aria-label="Journey" className="fixed left-[max(1rem,calc(50%-44rem))] top-1/2 z-20 hidden -translate-y-1/2 2xl:block">
        <ol className="relative flex flex-col gap-5">
          <span className="absolute bottom-1 left-[7px] top-1 w-0.5 rounded-full bg-line" aria-hidden />
          <span
            className="absolute left-[7px] top-1 w-0.5 rounded-full bg-gradient-to-b from-tide to-ember transition-[height] duration-500"
            style={{ height: `calc(${(activeIndex / (KEYS.length - 1)) * 100}% - 0.5rem)` }}
            aria-hidden
          />
          {STOPS.map(({ key, label }, i) => (
            <li key={key}>
              <button onClick={() => go(key)} className="group relative flex items-center gap-3" aria-label={label}>
                <span
                  className={`relative z-10 h-4 w-4 rounded-full border-2 transition-all duration-300 ${
                    i <= activeIndex ? 'border-ember bg-ember' : 'border-line-strong bg-canvas group-hover:border-ember/60'
                  } ${i === activeIndex ? 'shadow-[0_0_12px_rgb(245_168_60/0.8)]' : ''}`}
                />
                <span
                  className={`text-xs font-semibold transition-opacity duration-300 ${
                    i === activeIndex ? 'text-ember opacity-100' : 'text-muted opacity-0 group-hover:opacity-100'
                  }`}
                >
                  {label}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10 lg:px-8">
        {!online && (
          <div className="mb-6">
            {API_CONNECTED ? (
              <Notice tone="error">PathForge can't reach its server. Start the backend, then reload this page.</Notice>
            ) : (
              <Notice tone="info">
                You're looking at PathForge's interface. Its analysis server isn't connected to this site yet, so
                resume analysis, plans, roles, the assistant and Job Hunter won't respond here. To try everything, run
                it on your computer using the steps in the{' '}
                <a href={OWNER.repo} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                  project on GitHub
                </a>
                .
              </Notice>
            )}
          </div>
        )}

        <Section id="home">
          <HomePage {...shared} />
          <div className="mt-14 sm:mt-20">
            <SkillRibbon />
          </div>
        </Section>
        {next('home')}

        <Section id="plan">
          <PlanPage {...shared} hasProfile={hasProfile} />
        </Section>
        {next('plan')}

        <Section id="roles">
          <RolesPage {...shared} hasProfile={hasProfile} />
        </Section>
        {next('roles')}

        <Section id="copilot">
          <CopilotPage {...shared} messages={chat} setMessages={setChat} />
        </Section>
        {next('copilot')}

        <Section id="hunter">
          <JobHunterPage {...shared} hasProfile={hasProfile} />
        </Section>
        {next('hunter')}

        <Section id="profile">
          <ProfilePage {...shared} />
        </Section>
        {next('profile')}

        <Section id="contact">
          <Contact />
        </Section>

        <footer className="mt-16 flex flex-col gap-2 border-t border-line/60 pt-6 text-xs leading-relaxed text-faint sm:flex-row sm:justify-between">
          <p>
            Guidance is based on tech job postings from 2024 and live listings from public job boards. It is advice, not
            a promise of any outcome.
          </p>
          <p className="shrink-0">
            PathForge · built by{' '}
            <a href={OWNER.github} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink-2">
              {OWNER.name}
            </a>
          </p>
        </footer>
      </main>
    </div>
  );
}

export default App;
