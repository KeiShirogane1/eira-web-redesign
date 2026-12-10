import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Award, CheckCircle2, Clock, FileQuestion, ShieldCheck, X } from 'lucide-react';
import { LEGAL_DOCS, PROGRAMS, type LegalDocKey, type ProgramItem } from '../data/eiraData';
import type { UserSession } from './Navbar';
import { SafeImage } from './SafeImage';

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090e]/75 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="max-h-[88svh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-[16px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-5 text-[var(--sc-ink)] shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--sc-hairline)] pb-4">
          <h3 className="font-display text-base font-medium text-[var(--sc-ink)] sm:text-lg">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[var(--sc-ink-muted)] transition-colors duration-150 hover:bg-[var(--sc-raised)] hover:text-[var(--sc-ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

const DEMO_ACCOUNTS = [
  { label: 'Clara (Student — Active)', email: 'clara.student@eira.local', role: 'Student' as const },
  { label: 'Mark (Student — Fresh)', email: 'mark.student@eira.local', role: 'Student' as const },
  { label: 'Engr. Marco (Teacher — Active)', email: 'marco.teacher@eira.local', role: 'Educator' as const },
  { label: 'Mark (Teacher — Fresh)', email: 'mark.teacher@eira.local', role: 'Educator' as const },
];

function getPortalRedirectUrl(role: 'Student' | 'Educator', email: string): string {
  const encoded = encodeURIComponent(email.trim().toLowerCase());
  const isTeacher = role === 'Educator' || email.toLowerCase().includes('teacher');
  if (import.meta.env.DEV) {
    return isTeacher
      ? `http://localhost:5175/app/teacher/dashboard?demoUser=${encoded}`
      : `http://localhost:5174/app/student/dashboard?demoUser=${encoded}`;
  }
  const base = import.meta.env.BASE_URL;
  return isTeacher
    ? `${base}teacher/?demoUser=${encoded}#/app/teacher/dashboard`
    : `${base}student/?demoUser=${encoded}#/app/student/dashboard`;
}

export function AuthModal({
  mode,
  onClose,
  onAuthenticate,
}: {
  mode: 'login' | 'signup';
  onClose: () => void;
  onAuthenticate: (name: string, email: string, role: 'Student' | 'Educator') => void;
}) {
  const [tab, setTab] = useState<'login' | 'signup'>(mode);
  const [role, setRole] = useState<'Student' | 'Educator'>('Student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('clara.student@eira.local');
  const [password, setPassword] = useState('demo1234');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    const displayName = name.trim() || email.split('@')[0];
    const resolvedRole = email.toLowerCase().includes('teacher') ? 'Educator' : role;
    onAuthenticate(displayName, email.trim(), resolvedRole);
    window.location.assign(getPortalRedirectUrl(resolvedRole, email.trim()));
  };

  return (
    <ModalShell
      title={tab === 'login' ? 'Log in to EIRA' : 'Create your EIRA account'}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-1">
        <button
          type="button"
          onClick={() => setTab('login')}
          className={`rounded-[7px] py-2 text-xs font-medium transition-colors duration-150 ${
            tab === 'login'
              ? 'bg-[var(--sc-raised)] text-[var(--sc-ink)]'
              : 'text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)]'
          }`}
        >
          Log in
        </button>
        <button
          type="button"
          onClick={() => setTab('signup')}
          className={`rounded-[7px] py-2 text-xs font-medium transition-colors duration-150 ${
            tab === 'signup'
              ? 'bg-[var(--sc-raised)] text-[var(--sc-ink)]'
              : 'text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)]'
          }`}
        >
          Sign up
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(['Student', 'Educator'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`rounded-[8px] border py-2 text-xs font-medium transition-colors duration-150 ${
                role === r
                  ? 'border-[var(--sc-accent)] bg-[var(--sc-accent)]/10 text-[var(--sc-ink)]'
                  : 'border-[var(--sc-hairline)] text-[var(--sc-ink-soft)]'
              }`}
            >
              {r === 'Educator' ? 'Teacher' : 'Student'}
            </button>
          ))}
        </div>

        {tab === 'login' && (
          <div className="flex flex-wrap gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setRole(acc.role);
                  setEmail(acc.email);
                  setPassword('demo1234');
                }}
                className="cursor-pointer rounded-md border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] px-2 py-1 text-[11px] text-[var(--sc-ink-soft)] hover:border-[var(--sc-accent)] hover:text-[var(--sc-ink)]"
              >
                {acc.label}
              </button>
            ))}
          </div>
        )}

        {tab === 'signup' && (
          <div>
            <label
              htmlFor="auth-name"
              className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
            >
              Full name
            </label>
            <input
              id="auth-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Juan Dela Cruz"
              className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] px-3.5 text-sm text-[var(--sc-ink)] focus:border-[var(--sc-accent)] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
          >
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@school.edu.ph"
            className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] px-3.5 text-sm text-[var(--sc-ink)] focus:border-[var(--sc-accent)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
          >
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] px-3.5 text-sm text-[var(--sc-ink)] focus:border-[var(--sc-accent)] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          className="h-11 w-full rounded-[10px] bg-[var(--sc-accent)] text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
        >
          {tab === 'login' ? 'Log in to Dashboard' : 'Start free trial'}
        </button>
      </form>

      <div className="mt-5 border-t border-[var(--sc-hairline)] pt-4">
        <p className="text-xs font-medium text-[var(--sc-ink-muted)]">
          Or open dedicated EIRA portals directly:
        </p>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <a
            href={
              import.meta.env.DEV
                ? 'http://localhost:5174/auth'
                : `${import.meta.env.BASE_URL}student/#/auth`
            }
            className="flex h-10 items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-xs font-semibold text-[var(--sc-ink)] transition-colors hover:border-[var(--sc-accent)]"
          >
            Student Dashboard
          </a>
          <a
            href={
              import.meta.env.DEV
                ? 'http://localhost:5175/auth'
                : `${import.meta.env.BASE_URL}teacher/#/auth`
            }
            className="flex h-10 items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-xs font-semibold text-[var(--sc-ink)] transition-colors hover:border-[var(--sc-accent)]"
          >
            Teacher Dashboard
          </a>
        </div>
      </div>
    </ModalShell>
  );
}

export function ProgramDetailModal({
  program,
  isEnrolled,
  onClose,
  onEnroll,
}: {
  program: ProgramItem;
  isEnrolled: boolean;
  onClose: () => void;
  onEnroll: (program: ProgramItem) => void;
}) {
  return (
    <ModalShell title={program.title} onClose={onClose}>
      <div className="space-y-5">
        <div className="overflow-hidden rounded-[12px] border border-[var(--sc-hairline)]">
          <SafeImage
            src={program.thumbnail}
            alt={program.title}
            fallbackLabel={program.title}
            className="h-44 w-full object-cover"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
          <span className="rounded-[6px] bg-[var(--sc-raised)] px-2.5 py-1 text-[var(--sc-ink)]">
            {program.level}
          </span>
          <span className="inline-flex items-center gap-1">
            <FileQuestion className="h-3.5 w-3.5" strokeWidth={1.5} />
            {program.questions} questions
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
            {program.durationMinutes} min
          </span>
        </div>

        <p className="text-sm leading-relaxed text-[var(--sc-ink-soft)]">{program.description}</p>

        <div>
          <h4 className="text-xs font-medium text-[var(--sc-ink)]">What you will cover</h4>
          <ul className="mt-2.5 space-y-2 text-sm text-[var(--sc-ink-soft)]">
            {program.outcomes.map((out) => (
              <li key={out} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-[#4cc38a]"
                  strokeWidth={1.5}
                />
                <span>{out}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--sc-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs text-[var(--sc-ink-muted)]">Program fee</div>
            <div className="font-mono text-lg font-medium text-[var(--sc-ink)] tabular-nums">
              {program.price}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onEnroll(program)}
            className="inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium whitespace-nowrap text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] sm:h-10 sm:w-auto"
          >
            {isEnrolled ? 'Open in Dashboard' : 'Enroll now'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function DashboardModal({
  user,
  onClose,
  onBrowseMore,
}: {
  user: UserSession;
  onClose: () => void;
  onBrowseMore: () => void;
}) {
  const enrolledPrograms = PROGRAMS.filter((p) => user.enrolledIds.includes(p.id));

  return (
    <ModalShell title="Learner Dashboard" onClose={onClose}>
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-[12px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-4">
          <div>
            <div className="text-sm font-medium text-[var(--sc-ink)]">{user.name}</div>
            <div className="text-xs text-[var(--sc-ink-muted)]">
              {user.role}, {user.email}
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-[#4cc38a]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
            Active
          </span>
        </div>

        <div>
          <h4 className="text-xs font-medium text-[var(--sc-ink-soft)]">
            Enrolled programs ({enrolledPrograms.length})
          </h4>
          {enrolledPrograms.length === 0 ? (
            <div className="mt-3 rounded-[12px] border border-dashed border-[var(--sc-hairline-strong)] p-6 text-center text-sm text-[var(--sc-ink-muted)]">
              No programs enrolled yet. Pick any free or paid track to begin.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {enrolledPrograms.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-3.5"
                >
                  <div>
                    <div className="text-sm font-medium text-[var(--sc-ink)]">{p.title}</div>
                    <div className="font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                      {p.questions} questions, {p.durationMinutes} min
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sc-accent)]">
                    <Award className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Ready
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onBrowseMore();
          }}
          className="inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-[var(--sc-accent)] px-4 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] sm:h-10"
        >
          Browse more certifications and training
        </button>
      </div>
    </ModalShell>
  );
}

export function LegalModal({
  docKey,
  onClose,
}: {
  docKey: LegalDocKey;
  onClose: () => void;
}) {
  const doc = LEGAL_DOCS[docKey];

  return (
    <ModalShell title={doc.title} onClose={onClose}>
      <p className="font-mono text-xs text-[var(--sc-ink-muted)]">{doc.updated}</p>
      <div className="mt-4 space-y-4">
        {doc.sections.map((sec) => (
          <div key={sec.heading}>
            <h4 className="text-sm font-medium text-[var(--sc-ink)]">{sec.heading}</h4>
            <p className="mt-1 text-sm leading-relaxed text-[var(--sc-ink-soft)]">{sec.body}</p>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}
