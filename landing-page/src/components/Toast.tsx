import { CheckCircle2, X } from 'lucide-react';

interface ToastProps {
  message: string | null;
  onDismiss: () => void;
}

export function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-4 py-3 text-sm font-medium text-[var(--sc-ink)] shadow-xl"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4cc38a]" strokeWidth={1.5} />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)]"
      >
        <X className="h-4 w-4" strokeWidth={1.5} />
      </button>
    </div>
  );
}
