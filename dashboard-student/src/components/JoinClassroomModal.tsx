import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

export function JoinClassroomModal() {
  const { joinClassroomModalOpen, closeJoinClassroom, joinClassroomByCode } = usePortal();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useBodyScrollLock(joinClassroomModalOpen);

  useEffect(() => {
    if (!joinClassroomModalOpen) {
      setInput('');
      setError(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeJoinClassroom();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [joinClassroomModalOpen, closeJoinClassroom]);

  if (!joinClassroomModalOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = joinClassroomByCode(input);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    closeJoinClassroom();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center touch-none overscroll-none bg-[#071021]/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-classroom-title"
      onClick={closeJoinClassroom}
    >
      <div
        className="w-full max-w-md overscroll-contain rounded-t-2xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-5 shadow-2xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="join-classroom-title" className="font-display text-lg font-semibold text-[var(--eira-ink)]">
              Join a classroom
            </h2>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Paste your teacher&apos;s invite code or `/app/join-classroom/CODE` link.
            </p>
          </div>
          <button
            type="button"
            onClick={closeJoinClassroom}
            aria-label="Close dialog"
            className="cursor-pointer rounded-md p-1 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="classroom-invite-input" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
              Class invite code or link
            </label>
            <input
              id="classroom-invite-input"
              autoFocus
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. EIRA-LAB-2026 or /app/join-classroom/ABC123"
              className="mt-1.5 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-sm text-[var(--eira-ink)] placeholder:font-sans placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
            />
            {error && <p className="mt-1.5 text-xs text-[var(--eira-danger)]">{error}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--eira-ink-muted)]">
            <span>Demo codes:</span>
            {['EIRA-LAB-2026', 'ABC123'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setInput(code);
                  setError(null);
                }}
                className="cursor-pointer rounded border border-[var(--eira-hairline)] bg-[var(--eira-raised)]/60 px-2 py-0.5 font-mono text-[11px] text-[var(--eira-ink-soft)] hover:border-[var(--eira-blue)]"
              >
                {code}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeJoinClassroom}
              className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-2 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!input.trim()}
              className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Join classroom
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
