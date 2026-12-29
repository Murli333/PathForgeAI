// The last stop: who built PathForge, and a way to get in touch.
// The form never sends anything itself: it opens the visitor's own email app with the
// message addressed to the owner. Nothing is stored in PathForge.

import { useState } from 'react';
import { Code2, GitBranch, Mail, Send } from 'lucide-react';

import { Brand } from './Brand';
import { Button, Card, Notice } from './ui';
import { OWNER } from '../config/owner';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function Contact() {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Add your name.');
    if (!EMAIL_RE.test(from.trim())) return setError('Add an email address we can reply to.');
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-ember/10 blur-3xl" aria-hidden />
        <div className="relative">
          <Brand size={56} />
          <h2 className="mt-5 text-2xl font-bold tracking-tight text-ink">Built by {OWNER.handle}</h2>
          <p className="mt-2 leading-relaxed text-ink-2">
            PathForge started from a simple question: what should someone moving into tech learn next, and will it last?
            It answers from real job postings, explains itself in plain words, and never acts without your say-so.
          </p>
          <ul className="mt-6 space-y-2">
            {[
              { icon: GitBranch, label: 'GitHub', value: `github.com/${OWNER.handle}`, href: OWNER.github },
              { icon: Mail, label: 'Email', value: OWNER.email, href: `mailto:${OWNER.email}` },
              { icon: Code2, label: 'Source code', value: 'PathForgeAI on GitHub', href: OWNER.repo },
            ].map(({ icon: Icon, label, value, href }) => (
              <li key={label}>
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
              <input
                type="email"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                autoComplete="email"
                className={field}
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink-2">Message</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} className={`${field} resize-y`} />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          {opened && !error && (
            <Notice tone="success">Your email app should now be open with the message ready. Press send there.</Notice>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit">
              <Send className="h-4 w-4" aria-hidden /> Write the email
            </Button>
            <p className="text-xs text-faint">Opens your email app. Nothing is stored in PathForge.</p>
          </div>
        </form>
      </Card>
    </div>
  );
}
