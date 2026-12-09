import { useEffect, useRef, useState } from 'react';
import { MessageCircle, RotateCcw, Send, X } from 'lucide-react';
import {
  buildContext,
  localAnswer,
  QUICK_QUESTIONS,
  retrieve,
} from '../lib/chatRetrieval';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

const GREETING: ChatMessage = {
  id: 0,
  role: 'assistant',
  content: "Hi! I'm EIRA Support. Ask me about programs, enrollment, payments, or certificates.",
};

async function askAssistant(history: ChatMessage[], question: string): Promise<string> {
  const hits = retrieve(question, 3);
  const context = buildContext(hits);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context,
        messages: history
          .filter((m) => m.id !== 0)
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { reply?: string };
      if (data.reply) return data.reply;
    }
  } catch {
    // network error: fall through to on-device ML answer
  }

  return localAnswer(question);
}

export function AiChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [quickChatOpen, setQuickChatOpen] = useState(true);
  const idRef = useRef(1);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, busy, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (text: string) => {
    const question = text.trim().slice(0, 400);
    if (!question || busy) return;

    const userMsg: ChatMessage = { id: idRef.current++, role: 'user', content: question };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setQuickChatOpen(false);
    setBusy(true);

    const reply = await askAssistant(nextHistory, question);
    setMessages((prev) => [...prev, { id: idRef.current++, role: 'assistant', content: reply }]);
    setBusy(false);
  };

  const restart = () => {
    setMessages([GREETING]);
    setInput('');
    setBusy(false);
    setQuickChatOpen(true);
  };

  const showChips = quickChatOpen && !busy;
  const showQuickChatBtn = input.length === 0;

  return (
    <div
      data-eira-chat-widget
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 z-[45] flex flex-col items-start gap-3 sm:bottom-5 sm:left-5"
    >
      {open && (
        <section
          role="dialog"
          aria-label="EIRA Support chat"
          onWheel={(e) => e.stopPropagation()}
          className="flex h-[min(520px,calc(100svh-6rem))] w-[min(380px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        >
          <header className="flex items-center justify-between gap-3 border-b border-[var(--sc-hairline)] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--sc-accent)] font-display text-sm font-medium text-[var(--sc-accent-ink)]">
                E
              </span>
              <div className="leading-tight">
                <p className="text-sm font-medium text-[var(--sc-ink)]">EIRA Support</p>
                <p className="flex items-center gap-1.5 text-[11px] text-emerald-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Online
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-1">
              <button
                type="button"
                onClick={restart}
                aria-label="Restart chat"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--sc-ink-muted)] transition-colors duration-150 hover:text-[var(--sc-ink)] sm:h-9 sm:w-9"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--sc-ink-muted)] transition-colors duration-150 hover:text-[var(--sc-ink)] sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <p
                  className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'border border-[var(--sc-hairline)] bg-[var(--sc-raised)] text-[var(--sc-ink)]'
                  }`}
                >
                  {m.content}
                </p>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <span className="inline-flex items-center gap-1 rounded-2xl border border-[var(--sc-hairline)] bg-[var(--sc-raised)] px-3.5 py-3">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      style={{ animationDelay: `${i * 140}ms` }}
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--sc-ink-muted)]"
                    />
                  ))}
                </span>
              </div>
            )}
          </div>

          {showChips && (
            <div className="border-t border-[var(--sc-hairline)] px-4 py-3">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--sc-ink-muted)]">
                Quick questions
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void send(q)}
                    className="min-h-[44px] rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] px-3 text-[11.5px] font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] sm:min-h-[34px]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex items-center gap-2 border-t border-[var(--sc-hairline)] px-3 py-3"
          >
            <div className="relative min-w-0 flex-1">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (val.length > 0 && quickChatOpen) {
                    setQuickChatOpen(false);
                  }
                }}
                maxLength={400}
                placeholder="Ask about EIRA..."
                aria-label="Type your question"
                className={`h-11 w-full rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] pl-4 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm ${
                  showQuickChatBtn ? 'pr-[114px]' : 'pr-4'
                }`}
              />
              {showQuickChatBtn && (
                <button
                  type="button"
                  onClick={() => setQuickChatOpen((v) => !v)}
                  aria-expanded={quickChatOpen}
                  className="absolute right-1 top-1/2 min-h-[36px] -translate-y-1/2 rounded-full border border-[var(--sc-accent)] bg-transparent px-3 py-1 text-[11px] font-medium text-[var(--sc-accent)] transition-colors duration-150 hover:bg-[var(--sc-accent)]/10"
                >
                  Quick Chat
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--sc-accent)] text-[var(--sc-accent-ink)] transition-opacity duration-150 disabled:opacity-40"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Close EIRA Support chat' : 'Open EIRA Support chat'}
        className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-accent)] text-[var(--sc-accent-ink)] shadow-[0_10px_28px_rgba(0,0,0,0.4)] transition-transform duration-150 active:translate-y-px sm:h-14 sm:w-14"
      >
        {open ? (
          <X className="h-6 w-6" strokeWidth={1.75} />
        ) : (
          <MessageCircle className="h-6 w-6" strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
}
