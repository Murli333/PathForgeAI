import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Send } from 'lucide-react';

import type { PageProps } from '../App';
import { Card, PageTitle } from '../components/ui';
import { api } from '../services/api';
import { ChatTurn } from '../types';

const STARTERS = [
  'Where should I start?',
  'Which roles suit me best?',
  'Will AI change the work I want to do?',
];

type Props = PageProps & { messages: ChatTurn[]; setMessages: (m: ChatTurn[]) => void };

export function CopilotPage({ profile, plan, messages, setMessages }: Props) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(STARTERS);
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Keep the newest message in view by scrolling the conversation box only. (Scrolling the
  // page itself would yank you down to Ask whenever the chat changed.)
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    const history = messages;
    setMessages([...history, { role: 'user', content: message }]);
    setInput('');
    setBusy(true);
    setNote(null);
    try {
      api.progress.report(profile.profileId, 'assistant_asked'); // the fact only, never the question
      const reply = await api.chat(message, history, profile, plan?.target_role ?? profile.targetRole);
      setMessages([...history, { role: 'user', content: message }, { role: 'assistant', content: reply.reply }]);
      setSuggestions(reply.follow_ups.length ? reply.follow_ups : STARTERS);
      if (reply.source === 'fallback' && reply.note) setNote('Short answer from PathForge data (the AI is unavailable right now).');
    } catch (e: any) {
      setMessages([...history, { role: 'user', content: message }, { role: 'assistant', content: e.message }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle
        title="Ask PathForge"
        subtitle="A career coach that knows your skills and the job market."
        action={
          messages.length > 0 ? (
            <button
              onClick={() => {
                setMessages([]);
                setSuggestions(STARTERS);
              }}
              className="press flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm font-medium text-muted hover:border-line-strong hover:text-ink"
              aria-label="Start a new conversation"
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> New chat
            </button>
          ) : undefined
        }
      />

      <Card className="flex h-[70dvh] max-h-[620px] min-h-[420px] flex-col p-0 sm:p-0">
        <div ref={box} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {messages.length === 0 && (
            <p className="text-sm text-muted">
              Ask anything about your next step{plan ? ` towards ${plan.target_role}` : ''}. Try one of the questions below.
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                style={{ '--origin': m.role === 'user' ? 'bottom right' : 'bottom left' } as React.CSSProperties}
                className={`pop-in max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-3 text-[15px] leading-relaxed sm:max-w-[80%] ${
                  m.role === 'user'
                    ? 'rounded-br-md bg-ember font-medium text-on-ember'
                    : 'rounded-bl-md border border-line bg-raised text-ink'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex gap-1 px-2" role="status" aria-label="Thinking">
              {[0, 150, 300].map((d) => (
                <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-ember/70" style={{ animationDelay: `${d}ms` }} />
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-line p-3 sm:p-4">
          {note && <p className="mb-2 text-xs text-faint">{note}</p>}
          {!busy && (
            <div className="no-scrollbar -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 sm:flex-wrap">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="press min-h-9 shrink-0 cursor-pointer rounded-full border border-line bg-raised/60 px-3.5 text-xs font-medium text-ink-2 hover:border-ember/50 hover:bg-ember/10 hover:text-ember"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-raised px-4 text-base text-ink placeholder:text-faint transition-colors focus:border-ember focus:outline-none sm:text-sm"
              aria-label="Your question"
            />
            <button
              type="submit"
              disabled={!input.trim() || busy}
              className="press flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-ember text-on-ember hover:bg-ember-strong disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-muted"
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </Card>
    </div>
  );
}
