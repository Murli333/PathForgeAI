import { Crosshair, Target } from 'lucide-react';

import type { PageProps } from '../App';
import { Tilt } from '../components/effects';
import { Button, Card, Empty, Notice, PageTitle, Skeleton, Tag, toneFor } from '../components/ui';

const GLARE: Record<string, string> = {
  good: 'rgb(76 212 166 / 0.16)',
  ok: 'rgb(122 183 255 / 0.16)',
  warn: 'rgb(255 158 125 / 0.16)',
};
import { listSkills } from '../lib/profile';

export function RolesPage({ profile, setProfile, plan, planError, go, hasProfile }: PageProps & { hasProfile: boolean }) {
  if (!hasProfile)
    return (
      <Empty
        title="Tell us about you first"
        text="Add your resume or skills and PathForge shows the roles that fit."
        action={<Button onClick={() => go('home')}>Add my resume</Button>}
      />
    );
  if (planError) return <Notice tone="error">{planError}</Notice>;
  if (!plan)
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <Skeleton lines={3} />
          </Card>
        ))}
      </div>
    );

  const roles = plan.relevant_roles.roles;
  return (
    <div>
      <PageTitle title="Roles that fit you" subtitle="Based on the skills in your resume and what these jobs usually ask for." />
      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((r) => {
          const isGoal = r.role === plan.target_role;
          return (
            <Tilt
              key={r.role}
              max={6}
              glare={GLARE[toneFor(r.fit_label)]}
              className={`flex flex-col rounded-2xl border bg-surface p-5 sm:p-6 ${isGoal ? 'border-ember/40' : 'border-line'}`}
            >
              <div className="tilt-pop flex flex-wrap items-center gap-2">
                <Tag tone={toneFor(r.fit_label)}>{r.fit_label}</Tag>
                {isGoal && <Tag tone="accent">Your goal</Tag>}
              </div>
              <h2 className="tilt-pop mt-3 text-lg font-bold leading-snug text-ink">{r.role}</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {r.matched_skills.length > 0 && (
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-muted">You have</dt>
                    <dd className="text-ink-2">{listSkills(r.matched_skills)}</dd>
                  </div>
                )}
                {r.missing_core_skills.length > 0 && (
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-muted">To learn</dt>
                    <dd className="text-ink-2">{listSkills(r.missing_core_skills, 3)}</dd>
                  </div>
                )}
              </dl>
              <div className="mt-auto pt-5">
                {isGoal ? (
                  <Button variant="ghost" className="w-full sm:w-auto" onClick={() => go('plan')}>
                    Open my plan
                  </Button>
                ) : (
                  <Button variant="secondary" className="w-full sm:w-auto" onClick={() => setProfile({ ...profile, targetRole: r.role })}>
                    <Target className="h-4 w-4" aria-hidden /> Make it my goal
                  </Button>
                )}
              </div>
            </Tilt>
          );
        })}
      </div>
      <Card className="mt-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-semibold text-ink">See real openings for these roles</h2>
          <p className="mt-0.5 text-sm text-muted">Job Hunter searches public job boards and asks before every step.</p>
        </div>
        <Button onClick={() => go('hunter')}>
          <Crosshair className="h-4 w-4" aria-hidden /> Open Job Hunter
        </Button>
      </Card>
    </div>
  );
}
