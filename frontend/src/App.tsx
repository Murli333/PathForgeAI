import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Crosshair, Home, MessageCircle, Route, UserRound } from 'lucide-react';

import { Notice } from './components/ui';
import { loadProfile, saveProfile } from './lib/profile';
import { CopilotPage } from './pages/CopilotPage';
import { HomePage } from './pages/HomePage';
import { JobHunterPage } from './pages/JobHunterPage';
import { PlanPage } from './pages/PlanPage';
import { ProfilePage } from './pages/ProfilePage';
import { RolesPage } from './pages/RolesPage';
import { api } from './services/api';
import { ChatTurn, Journey, Plan, Profile } from './types';

export type PageKey = 'home' | 'plan' | 'roles' | 'copilot' | 'hunter' | 'profile';

const NAV: { key: PageKey; label: string; short: string; icon: typeof Home }[] = [
  { key: 'home', label: 'Home', short: 'Home', icon: Home },
  { key: 'plan', label: 'My plan', short: 'Plan', icon: Route },
  { key: 'roles', label: 'Roles', short: 'Roles', icon: Compass },
  { key: 'copilot', label: 'Ask', short: 'Ask', icon: MessageCircle },
  { key: 'hunter', label: 'Job Hunter', short: 'Jobs', icon: Crosshair },
];
const PAGES: PageKey[] = [...NAV.map((n) => n.key), 'profile'];

export interface PageProps {
  profile: Profile;
  setProfile: (p: Profile) => void;
  plan: Plan | null;
  planLoading: boolean;
  planError: string | null;
  journey: Journey | null;
  go: (page: PageKey) => void;
}

/** The page lives in the URL hash, so the phone's back button and reloads work. */
function pageFromHash(): PageKey {
  const key = window.location.hash.replace('#/', '').replace('#', '') as PageKey;
  return PAGES.includes(key) ? key : 'home';
}

export function App() {
  const [page, setPageState] = useState<PageKey>(pageFromHash);
  const [profile, setProfileState] = useState<Profile>(loadProfile);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [online, setOnline] = useState(true);
  const [chat, setChat] = useState<ChatTurn[]>([]);

  const go = useCallback((next: PageKey) => {
    if (next !== pageFromHash()) window.location.hash = `#/${next}`;
    setPageState(next);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onHash = () => setPageState(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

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

  return (
    <div className="min-h-dvh">
      {/* Top bar: full navigation from tablet up; brand only on phones (tabs move to the bottom). */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:h-16 sm:px-6 lg:px-8">
          <button onClick={() => go('home')} className="press flex items-center gap-2.5 rounded-lg font-bold text-ink">
            <Logo />
            <span className="text-[1.05rem] tracking-tight">PathForge</span>
          </button>
          <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(({ key, label, icon: Icon }) => {
              const active = page === key;
              return (
                <button
                  key={key}
                  onClick={() => go(key)}
                  aria-current={active ? 'page' : undefined}
                  className={`press flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ${
                    active ? 'bg-ember/12 text-ember' : 'text-muted hover:bg-raised hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </button>
              );
            })}
          </nav>
          <button
            onClick={() => go('profile')}
            aria-current={page === 'profile' ? 'page' : undefined}
            aria-label="Your profile"
            title="Your profile: progress and applications"
            className={`press ml-auto flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors md:ml-1 ${
              page === 'profile'
                ? 'border-ember bg-ember text-on-ember shadow-[0_0_18px_-4px_rgb(245_168_60/0.8)]'
                : 'border-line-strong bg-raised text-ink-2 hover:border-ember/60 hover:text-ember'
            }`}
          >
            <UserRound className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </header>

      <main key={page} className="mx-auto max-w-6xl animate-rise px-4 pb-28 pt-6 sm:px-6 sm:pt-10 md:pb-12 lg:px-8">
        {!online && (
          <div className="mb-6">
            <Notice tone="error">PathForge can't reach its server. Start the backend, then reload this page.</Notice>
          </div>
        )}
        {page === 'home' && <HomePage {...shared} />}
        {page === 'plan' && <PlanPage {...shared} hasProfile={hasProfile} />}
        {page === 'roles' && <RolesPage {...shared} hasProfile={hasProfile} />}
        {page === 'copilot' && <CopilotPage {...shared} messages={chat} setMessages={setChat} />}
        {page === 'hunter' && <JobHunterPage {...shared} hasProfile={hasProfile} />}
        {page === 'profile' && <ProfilePage {...shared} />}

        <footer className="mt-14 border-t border-line/60 pt-6 text-xs leading-relaxed text-faint">
          Guidance is based on tech job postings from 2024 and live listings from public job boards. It is advice, not
          a promise of any outcome.
        </footer>
      </main>

      {/* Phone tab bar: thumb-reachable, above the home indicator. */}
      <nav
        aria-label="Main"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-canvas/90 backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {NAV.map(({ key, short, icon: Icon }) => {
            const active = page === key;
            return (
              <button
                key={key}
                onClick={() => go(key)}
                aria-current={active ? 'page' : undefined}
                className={`press flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                  active ? 'text-ember' : 'text-muted'
                }`}
              >
                <span
                  key={active ? 'on' : 'off'}
                  className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-300 ${
                    active ? 'bounce-in bg-ember/15' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                {short}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** A path mark: two steps joined by a rising trail. */
function Logo() {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ember text-on-ember shadow-[0_6px_18px_-6px_rgb(245_168_60/0.7)]">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <circle cx="6" cy="17" r="2.2" fill="currentColor" stroke="none" />
        <circle cx="18" cy="7" r="2.2" fill="currentColor" stroke="none" />
        <path d="M7.8 15.6c3-1 2.4-5.6 5.6-6.6 1.2-.4 2.2-.6 2.8-.9" strokeDasharray="0.1 3.4" />
      </svg>
    </span>
  );
}

export default App;
