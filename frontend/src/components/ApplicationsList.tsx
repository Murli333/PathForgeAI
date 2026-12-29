// The application record, shared by Job Hunter ("My applications") and the Profile page.
// Three groups: in your queue, waiting for you to submit, applied. No form data, ever.

import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';

import { Button, Empty, Notice, Skeleton, Tag } from './ui';
import { api } from '../services/api';
import { Application } from '../types';

const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

const GROUPS: { status: Application['status']; title: string; tone: 'accent' | 'warn' | 'good' }[] = [
  { status: 'queued', title: 'In your queue', tone: 'accent' },
  { status: 'handed_off', title: 'Waiting for you to submit', tone: 'warn' },
  { status: 'applied', title: 'Applied', tone: 'good' },
];

export function ApplicationsList({
  profileId,
  onLoaded,
  onApplied,
  emptyAction,
}: {
  profileId: string;
  onLoaded?: (apps: Application[]) => void;
  onApplied?: (title: string) => void;
  emptyAction?: React.ReactNode;
}) {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = (list: Application[]) => {
    setApps(list);
    onLoaded?.(list);
  };

  useEffect(() => {
    api.hunter.applications(profileId).then(show).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  const applied = (a: Application) =>
    api.hunter
      .markSubmitted(profileId, a.job_key)
      .then((r) => {
        show(r.applications);
        onApplied?.(a.title);
      })
      .catch((e) => setError(e.message));
  const remove = (a: Application) =>
    api.hunter.cancel(profileId, a.job_key).then(show).catch((e) => setError(e.message));

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!apps)
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <Skeleton lines={3} />
      </div>
    );
  if (apps.length === 0)
    return (
      <Empty
        title="No applications yet"
        text="Jobs you queue in Job Hunter appear here, so you always know what's waiting and never apply twice."
        action={emptyAction}
      />
    );

  return (
    <div className="space-y-6">
      {GROUPS.map(({ status, title, tone }) => {
        const list = apps.filter((a) => a.status === status);
        if (list.length === 0) return null;
        return (
          <section key={status}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
              {title} <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-ink-2">{list.length}</span>
            </h3>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {list.map((a) => (
                <li key={a.job_key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold text-ink">{a.title}</h4>
                      <Tag tone={tone}>{a.status_label}</Tag>
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      {a.company} · {a.apply_site} · {WHEN.format(new Date(a.updated_at))}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={a.application_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line-strong px-3.5 text-sm font-medium text-ink-2 hover:bg-raised hover:text-ink"
                    >
                      {a.status === 'handed_off' ? 'Open site' : 'View listing'}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                    {a.status !== 'applied' && (
                      <>
                        <Button variant="ghost" onClick={() => applied(a)}>
                          I've applied
                        </Button>
                        <Button variant="ghost" onClick={() => remove(a)}>
                          {a.status === 'queued' ? 'Remove' : "I didn't apply"}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
