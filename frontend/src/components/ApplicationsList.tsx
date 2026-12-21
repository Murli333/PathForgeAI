// The application ledger, shared by Job Hunter ("My applications") and the Profile page.

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

import { Button, Empty, Notice, Skeleton, Tag, toneFor } from './ui';
import { LockOn } from './effects';
import { api } from '../services/api';
import { Application } from '../types';

export function CopyButton({ text, label = 'Copy note' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : label}
    </Button>
  );
}

const WHEN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

export function ApplicationsList({
  profileId,
  onLoaded,
  emptyAction,
}: {
  profileId: string;
  onLoaded?: (apps: Application[]) => void;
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

  const act = (fn: Promise<Application[]>) => fn.then(show).catch((e) => setError(e.message));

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
        text="Roles you apply to through Job Hunter appear here, so you never apply twice."
        action={emptyAction}
      />
    );

  const groups: [string, Application[]][] = [
    ['Waiting for you to submit', apps.filter((a) => a.status === 'handed_off')],
    ['Applied', apps.filter((a) => a.status === 'applied')],
  ];

  return (
    <div className="space-y-6">
      {groups.map(([title, list]) =>
        list.length === 0 ? null : (
          <section key={title}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
              {title} <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-ink-2">{list.length}</span>
            </h3>
            <div className="space-y-3">
              {list.map((a) => (
                <LockOn key={a.job_key} locked={a.status === 'applied'}>
                  <div className="rounded-2xl border border-line bg-surface p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-ink">{a.title}</h4>
                          <Tag tone={toneFor(a.status_label)}>{a.status_label}</Tag>
                        </div>
                        <p className="mt-0.5 text-sm text-muted">
                          {a.company} · via {a.source_name} · {WHEN.format(new Date(a.updated_at))}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={a.application_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line-strong px-3.5 text-sm font-medium text-ink-2 hover:bg-raised hover:text-ink"
                        >
                          Open <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                        {a.status === 'handed_off' && (
                          <>
                            <CopyButton text={a.note} />
                            <Button variant="ghost" onClick={() => act(api.hunter.markSubmitted(profileId, a.job_key))}>
                              I've submitted it
                            </Button>
                            <Button variant="ghost" onClick={() => act(api.hunter.cancel(profileId, a.job_key))}>
                              I didn't apply
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </LockOn>
              ))}
            </div>
          </section>
        ),
      )}
    </div>
  );
}
