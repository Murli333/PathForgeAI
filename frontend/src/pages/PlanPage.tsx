import { useEffect, useState } from 'react';
import { Check, MessageCircle, PartyPopper, Sparkles, Undo2 } from 'lucide-react';

import type { PageProps } from '../App';
import { JourneyCard } from '../components/JourneyCard';
import { burst } from '../components/effects';
import { Button, Card, Empty, Notice, PageTitle, Skeleton, StageDots, Tag, toneFor, trackPointer } from '../components/ui';
import { skillName } from '../lib/profile';

export function PlanPage({
  profile,
  setProfile,
  plan,
  planLoading,
  planError,
  journey,
  go,
  hasProfile,
}: PageProps & { hasProfile: boolean }) {
  const [cheer, setCheer] = useState<string | null>(null);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 3200);
    return () => clearTimeout(t);
  }, [cheer]);

  if (!hasProfile)
    return (
      <Empty
        title="No plan yet"
        text="Add your resume or a few skills first, and your plan appears here."
        action={<Button onClick={() => go('home')}>Add my resume</Button>}
      />
    );
  if (planError) return <Notice tone="error">{planError}</Notice>;
  if (!plan)
    return (
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <Skeleton lines={4} />
        </Card>
        <Card>
          <Skeleton lines={3} />
        </Card>
      </div>
    );

  const stand = plan.where_you_stand;
  const [start, ...next] = plan.roadmap;
  const markLearned = (skill: string) => {
    setProfile({ ...profile, learned: Array.from(new Set([...profile.learned, skill])) });
    setCheer(skill);
  };
  const undoLearned = (skill: string) => setProfile({ ...profile, learned: profile.learned.filter((s) => s !== skill) });

  return (
    <div>
      <PageTitle
        title={`Your plan for ${plan.target_role}`}
        subtitle={
          plan.target_role_source === 'best_match' ? 'Suggested because it fits your skills best. You can change it on Home.' : undefined
        }
        action={planLoading ? <span className="text-sm text-muted">Updating…</span> : undefined}
      />

      {cheer && (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm md:bottom-8" role="status">
          <div className="flex animate-rise items-center gap-3 rounded-2xl border border-mint/30 bg-surface px-4 py-3 text-sm text-ink shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)]">
            <PartyPopper className="h-5 w-5 shrink-0 text-mint" aria-hidden />
            <span>
              Nice work. <span className="font-semibold">{skillName(cheer)}</span> is saved to your journey.
            </span>
          </div>
        </div>
      )}

      {/* Phones: the stage up front, since the full "Where you stand" card sits below the path. */}
      <div className="-mt-2 mb-5 flex items-center gap-3 lg:hidden">
        <StageDots index={stand.stage_index} count={stand.stage_count} />
        <span className="text-sm font-semibold text-ember">{stand.stage}</span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        <div className="space-y-5">
          {/* Start here: the one thing to do now. */}
          {start ? (
            <section className="relative overflow-hidden rounded-2xl border border-ember/35 bg-gradient-to-br from-ember/[0.14] via-surface to-surface p-5 sm:p-7">
              <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-ember/15 blur-3xl" aria-hidden />
              <div className="relative">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ember">
                  <Sparkles className="h-4 w-4" aria-hidden /> Start here
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{skillName(start.skill)}</h2>
                  <Tag tone={toneFor(start.importance_label)}>{start.importance_label}</Tag>
                </div>
                <p className="mt-3 max-w-xl leading-relaxed text-ink-2">{start.plain_reason}</p>
                <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                  <Button
                    onClick={(e) => {
                      burst(e);
                      markLearned(start.skill);
                    }}
                  >
                    <Check className="h-4 w-4" aria-hidden /> I've learned this
                  </Button>
                  <Button variant="secondary" onClick={() => go('copilot')}>
                    <MessageCircle className="h-4 w-4" aria-hidden /> How do I start?
                  </Button>
                </div>
              </div>
            </section>
          ) : (
            <Notice tone="success">You already have every skill this role asks for. Show them off in projects.</Notice>
          )}

          {/* Then: the rest of the path. */}
          {next.length > 0 && (
            <Card>
              <h2 className="text-base font-semibold text-ink">Then</h2>
              <ol className="relative mt-4">
                <span className="absolute bottom-6 left-[15px] top-6 border-l-2 border-dashed border-line-strong" aria-hidden />
                {next.slice(0, 7).map((step) => (
                  <li
                    key={step.skill}
                    onPointerMove={trackPointer}
                    className="spot group relative flex items-center gap-4 rounded-xl py-3 pr-1 transition-colors hover:bg-raised/60"
                  >
                    <span className="relative z-10 ml-[9px] h-3.5 w-3.5 shrink-0 rounded-full border-2 border-line-strong bg-surface transition-colors group-hover:border-ember" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{skillName(step.skill)}</span>
                        <Tag tone={toneFor(step.importance_label)}>{step.importance_label}</Tag>
                      </div>
                      {step.builds_on.length > 0 && (
                        <p className="mt-0.5 text-sm text-muted" title={step.plain_reason}>
                          Builds on {step.builds_on.slice(0, 2).map((b) => skillName(b.skill)).join(' and ')}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={(e) => {
                        burst(e);
                        markLearned(step.skill);
                      }}
                      className="press flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-line text-faint hover:border-mint/40 hover:bg-mint/10 hover:text-mint"
                      aria-label={`Mark ${skillName(step.skill)} as learned`}
                      title="I've learned this"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-faint">Ordered by how much {plan.target_role} roles need each skill.</p>
            </Card>
          )}

          {plan.strengths_needing_evidence.length > 0 && (
            <Card>
              <h2 className="text-base font-semibold text-ink">Make these visible</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
                You list {plan.strengths_needing_evidence.map(skillName).join(', ')}, but no project or job shows it yet. One
                small project for each makes your resume much stronger.
              </p>
            </Card>
          )}
        </div>

        <div className="space-y-5 lg:sticky lg:top-24">
          <Card>
            <h2 className="text-sm font-medium text-muted">Where you stand</h2>
            <p className="mt-2 text-2xl font-bold text-ink">{stand.stage}</p>
            <div className="mt-3">
              <StageDots index={stand.stage_index} count={stand.stage_count} />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">{stand.guidance}</p>
            {plan.strengths.length > 0 && (
              <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-ink-2">
                <span className="font-semibold text-ink">You already bring </span>
                {plan.strengths.slice(0, 6).map((s) => skillName(s.skill)).join(', ')}
              </p>
            )}
          </Card>

          {profile.learned.length > 0 && (
            <Card>
              <h2 className="text-base font-semibold text-ink">Learned along the way</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.learned.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-full border border-mint/25 bg-mint/10 py-1 pl-3 pr-1 text-sm font-medium text-mint"
                  >
                    {skillName(s)}
                    <button
                      onClick={() => undoLearned(s)}
                      className="press flex h-7 w-7 cursor-pointer items-center justify-center rounded-full hover:bg-mint/20"
                      aria-label={`Undo ${skillName(s)}`}
                      title="Move back to my plan"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </Card>
          )}

          <JourneyCard journey={journey} plan={null} compact />
        </div>
      </div>
    </div>
  );
}
