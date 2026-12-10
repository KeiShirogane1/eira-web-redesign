import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Moon, Sun, UserCheck } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';
import { EiraLogo } from '../components/EiraBrandMark';

export function AuthPage() {
  const { isAuthenticated, availableMockUsers, login, registerMockAccount, theme, toggleTheme } = useTeacher();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: string } | null)?.from || '/app/teacher/dashboard';

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(availableMockUsers[0]?.email ?? '');
  const [password, setPassword] = useState(availableMockUsers[0]?.password ?? '');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = mode === 'login' ? 'Sign in — EIRA Teacher Portal' : 'Create account — EIRA Teacher Portal';
  }, [mode]);

  useEffect(() => {
    if (isAuthenticated) navigate(fromPath, { replace: true });
  }, [isAuthenticated, navigate, fromPath]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res =
      mode === 'login' ? login(email, password) : registerMockAccount(fullName, email, password);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    navigate(mode === 'login' ? fromPath : '/app/teacher/dashboard', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--eira-canvas)] text-[var(--eira-ink)]">
      <header className="flex h-14 items-center justify-between border-b border-[var(--eira-hairline)] bg-[var(--eira-surface)]/90 px-5 sm:px-8">
        <EiraLogo />
        <div className="flex items-center gap-2 sm:gap-3">
          <a
            href={import.meta.env.DEV ? 'http://localhost:5173/?entered=1' : '../?entered=1'}
            className="rounded-lg border border-[var(--eira-hairline)] px-2.5 py-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            Landing
          </a>
          <a
            href={import.meta.env.DEV ? 'http://localhost:5174/auth' : '../student/#/auth'}
            className="rounded-lg border border-[var(--eira-hairline)] px-2.5 py-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            Student Portal
          </a>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:border-[var(--eira-hairline-strong)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-6">
          <div>
            <h1 className="font-display text-3xl font-semibold leading-tight text-[var(--eira-ink)] sm:text-4xl">
              EIRA Teacher &amp; Faculty Workspace
            </h1>
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-[var(--eira-ink-soft)]">
              Manage assigned organizations, teaching classrooms, LMS modules, and faculty certifications. Authenticates locally via{' '}
              <code className="rounded bg-[var(--eira-raised)] px-1.5 py-0.5 font-mono text-xs text-[var(--eira-ink)]">
                src/data/mockUsers.json
              </code>{' '}
              for offline design review.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--eira-ink)]">Quick-fill teacher accounts</span>
              <span className="font-mono text-[11px] text-[var(--eira-ink-muted)]">mockUsers.json</span>
            </div>
            <div className="divide-y divide-[var(--eira-hairline)]">
              {availableMockUsers.map((user) => {
                const selected = mode === 'login' && email.toLowerCase() === user.email.toLowerCase();
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setEmail(user.email);
                      setPassword(user.password);
                      setError(null);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--eira-raised)]/55 ${
                      selected ? 'bg-[var(--eira-blue-soft)]/50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--eira-blue)]" />
                        <span className="truncate text-xs font-semibold text-[var(--eira-ink)]">{user.fullName}</span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--eira-ink-muted)]">
                        {user.email} · {user.password}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--eira-ink-soft)]">{user.label}</p>
                    </div>
                    {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--eira-blue)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-6 shadow-sm sm:p-7 lg:col-span-6">
          <div className="flex rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/70 p-1">
            {(
              [
                { id: 'login', label: 'Sign in' },
                { id: 'register', label: 'Create mock account' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                }}
                className={`flex-1 cursor-pointer rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === tab.id
                    ? 'bg-[var(--eira-surface)] text-[var(--eira-ink)] shadow-xs'
                    : 'text-[var(--eira-ink-muted)] hover:text-[var(--eira-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="t-auth-name" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  Full name
                </label>
                <input
                  id="t-auth-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Engr. Maria Santos"
                  className="mt-1.5 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2.5 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="t-auth-email" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Email address
              </label>
              <input
                id="t-auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="marco.teacher@eira.local"
                className="mt-1.5 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2.5 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="t-auth-pw" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="t-auth-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 py-2.5 pl-3 pr-10 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[var(--eira-ink-muted)] hover:text-[var(--eira-ink)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-[var(--eira-danger)]/10 px-3 py-2 text-xs text-[var(--eira-danger)]">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full cursor-pointer rounded-lg bg-[var(--eira-accent)] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
            >
              {mode === 'login' ? 'Sign in to Teacher Portal' : 'Create mock teacher account'}
            </button>
          </form>

          <p className="mt-4 text-center text-[11.5px] text-[var(--eira-ink-muted)]">
            Local prototype only — credentials are stored in <code className="font-mono">mockUsers.json</code> and browser storage.
          </p>
        </section>
      </main>
    </div>
  );
}
