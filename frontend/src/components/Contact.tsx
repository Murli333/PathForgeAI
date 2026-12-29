// The last stop: who built PathForge, their other projects, and a way to get in touch.
// The form never sends anything itself: it opens the visitor's own email app with the
// message addressed to the owner. Nothing is stored in PathForge.

import { useState } from 'react';
import { Briefcase, ExternalLink, GitBranch, Globe, Mail, Send } from 'lucide-react';

import { Brand } from './Brand';
import { Button, Card, Notice, Tag } from './ui';
import { OWNER } from '../config/owner';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const LINKS = [
  { icon: Globe, label: 'Portfolio', value: 'View my portfolio', href: OWNER.portfolio },
  { icon: GitBranch, label: 'GitHub', value: `github.com/${OWNER.handle}`, href: OWNER.github },
  { icon: Briefcase, label: 'LinkedIn', value: 'Connect on LinkedIn', href: OWNER.linkedin },
  { icon: Mail, label: 'Email', value: OWNER.email, href: `mailto:${OWNER.email}` },
];

export function Contact() {
  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
        <About />
        <AskForm />
      </div>
      <Projects />
    </div>
  );
}

function About() {
  return (
    <Card className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-ember/10 blur-3xl" aria-hidden />
      <div className="relative">
        <Brand size={56} />
        <h2 className="mt-5 text-2xl font-bold tracking-tight text-ink">Built by {OWNER.name}</h2>
        <p className="mt-1 text-sm font-medium text-ember">{OWNER.title}</p>
        <p className="mt-3 leading-relaxed text-ink-2">{OWNER.bio}</p>
        <ul className="mt-6 grid gap-2 sm:grid-cols-2">
          {LINKS.map(({ icon: Icon, label, value, href }) => (
            <li key={label} className="min-w-0">
              <a
                href={href}
                target={href.startsWith('mailto:') ? undefined : '_blank'}
                rel="noopener noreferrer"
                className="press flex min-h-12 items-center gap-3 rounded-xl border border-line bg-raised/60 px-4 py-2.5 hover:border-ember/40 hover:bg-ember/[0.06]"
              >
                <Icon className="h-5 w-5 shrink-0 text-ember" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-xs text-muted">{label}</span>
                  <span className="block truncate text-sm font-semibold text-ink">{value}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function Projects() {
  return (
    <section aria-labelledby="projects-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <h2 id="projects-title" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
          Projects
        </h2>
        <a
          href={OWNER.portfolio}
          target="_blank"
          rel="noopener noreferrer"
          className="press inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ember hover:bg-ember/10"
        >
          More on my portfolio <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {OWNER.projects.map((p) => (
          <li key={p.name} className="min-w-0">
            <Card interactive className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-ink">{p.name}</h3>
                {p.current && <Tag tone="accent">This app</Tag>}
                {p.status && <Tag tone="warn">{p.status}</Tag>}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{p.summary}</p>
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Built with">
                {p.stack.map((s) => (
                  <li key={s} className="rounded-full border border-line bg-raised/70 px-2.5 py-0.5 text-xs text-muted">
                    {s}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                {p.repo ? (
                  <a
                    href={p.repo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong px-3.5 text-sm font-medium text-ink-2 hover:border-ember/40 hover:text-ember"
                  >
                    <GitBranch className="h-4 w-4" aria-hidden /> View the code
                  </a>
                ) : (
                  <span className="inline-flex min-h-10 items-center text-sm text-faint">Code will be shared when it's ready</span>
                )}
                {p.demo && (
                  <a
                    href={p.demo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium text-ember hover:bg-ember/10"
                  >
                    Live demo <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </a>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AskForm() {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Add your name.');
    if (!EMAIL_RE.test(from.trim())) return setError('Add an email address to reply to.');
    if (message.trim().length < 10) return setError('Write a short message (at least a sentence).');
    setError(null);
    const subject = `PathForge: message from ${name.trim()}`;
    const body = `${message.trim()}\n\n${name.trim()}\n${from.trim()}`;
    window.location.href = `mailto:${OWNER.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setOpened(true);
  }

  const field =
    'min-h-11 w-full rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-base text-ink placeholder:text-faint transition-colors hover:border-faint focus:border-ember focus:outline-none sm:text-sm';

  return (
    <Card>
      <h2 className="text-2xl font-bold tracking-tight text-ink">Ask for details</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Questions about PathForge, feedback, or want to work together? Send a message.
      </p>
      <form onSubmit={send} className="mt-5 space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink-2">Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink-2">Your email</span>
            <input type="email" value={from} onChange={(e) => setFrom(e.target.value)} autoComplete="email" className={field} />
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-ink-2">Message</span>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} className={`${field} resize-y`} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        {opened && !error && <Notice tone="success">Your email app should now be open with the message ready. Press send there.</Notice>}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit">
            <Send className="h-4 w-4" aria-hidden /> Write the email
          </Button>
          <p className="text-xs text-faint">Opens your email app. Nothing is stored in PathForge.</p>
        </div>
      </form>
    </Card>
  );
}
