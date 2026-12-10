import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Award, Bell, CheckCheck, CheckCircle2, Eye, EyeOff, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';

export function TeacherCertificatesPage() {
  const { state, showToast } = useTeacher();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring_soon'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');

  const activeCount = state.certificates.filter((c) => c.status === 'active').length;
  const expiringCount = state.certificates.filter((c) => c.status === 'expiring_soon').length;
  const providerCount = new Set(state.certificates.map((c) => c.provider)).size;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...state.certificates]
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (q && !c.title.toLowerCase().includes(q) && !c.provider.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') return b.issuedAt.localeCompare(a.issuedAt);
        if (sortBy === 'oldest') return a.issuedAt.localeCompare(b.issuedAt);
        return a.title.localeCompare(b.title);
      });
  }, [state.certificates, query, statusFilter, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Certificates</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            View and verify your earned faculty microcredentials.
          </p>
        </div>
        <span className="tabular-nums rounded-md bg-[var(--eira-raised)] px-2.5 py-1 font-mono text-xs text-[var(--eira-ink-soft)]">
          {activeCount} active
        </span>
      </div>

      {/* Uniform single-line KPI strip (fixes live site's 2-line "Expiring Soon" height mismatch) */}
      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Total earned', value: String(state.certificates.length) },
          { label: 'Active', value: String(activeCount) },
          { label: 'Expiring soon', value: String(expiringCount) },
          { label: 'Providers', value: String(providerCount) },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="whitespace-nowrap text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">{kpi.value}</p>
          </div>
        ))}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search certificates..."
            className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--eira-ink)]"
          />
        </div>
        <select
          aria-label="Filter certificates by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'expiring_soon')}
          className="rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-2.5 py-1.5 text-xs text-[var(--eira-ink)]"
        >
          <option value="all">All certificates</option>
          <option value="active">Active only</option>
          <option value="expiring_soon">Expiring soon</option>
        </select>
        <select
          aria-label="Sort certificates"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name')}
          className="rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-2.5 py-1.5 text-xs text-[var(--eira-ink)]"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">By name</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <section className="flex flex-col items-center rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-6 py-12 text-center">
          <Award className="h-7 w-7 text-[var(--eira-ink-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[var(--eira-ink)]">No certificates earned yet</p>
          <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
            Complete a certification exam to earn your first verifiable credential.
          </p>
          <Link
            to="/app/teacher/certifications"
            className="mt-4 rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
          >
            Browse certifications
          </Link>
        </section>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cert) => (
            <article key={cert.id} className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                  <CheckCircle2 className="h-3 w-3" />
                  Active
                </span>
                <span className="font-mono text-[11px] text-[var(--eira-ink-muted)]">{cert.verifyCode}</span>
              </div>
              <h2 className="mt-3 font-display text-base font-semibold text-[var(--eira-ink)]">{cert.title}</h2>
              <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
                {cert.provider} · Issued {cert.issuedAt} · Score {cert.scorePercent}%
              </p>
              <button
                type="button"
                onClick={() => showToast(`Copied ${cert.verifyCode}`)}
                className="mt-4 w-full cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
              >
                Copy verification ID
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeacherProfilePage() {
  const { state, updateProfileName, showToast, resetDemoState } = useTeacher();
  const [fullName, setFullName] = useState(state.profile.fullName);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const isVerified = state.profile.accountStatus === 'verified';

  const handleName = (e: FormEvent) => {
    e.preventDefault();
    updateProfileName(fullName);
  };

  const handlePassword = (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPw || !newPw || !confirmPw) {
      setPwError('Complete all three password fields.');
      return;
    }
    if (newPw.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    showToast('Password updated (local preview)');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Profile</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">Your teacher account details and security settings.</p>
        </div>
        <button
          type="button"
          onClick={resetDemoState}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset local preview state
        </button>
      </div>

      <section className="grid gap-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Full name</p>
          <p className="mt-1 text-sm font-semibold text-[var(--eira-ink)]">{state.profile.fullName}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Email</p>
          <p className="mt-1 truncate font-mono text-xs text-[var(--eira-ink)]">{state.profile.email}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Account status</p>
          <p className="mt-1">
            {isVerified ? (
              <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-xs font-medium text-[var(--eira-success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-warn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--eira-warn)]">
                <AlertCircle className="h-3.5 w-3.5" />
                Pending verification
              </span>
            )}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Role</p>
          <p className="mt-1 text-sm font-medium capitalize text-[var(--eira-ink)]">{state.profile.role}</p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Personal details</h2>
          <form onSubmit={handleName} className="mt-4 space-y-4">
            <div>
              <label htmlFor="tp-name" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Full name
              </label>
              <input
                id="tp-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
              />
            </div>
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Save profile name
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Password &amp; security</h2>
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
              className="cursor-pointer rounded-md border border-[var(--eira-hairline)] p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <form onSubmit={handlePassword} className="mt-4 space-y-3">
            <div>
              <label htmlFor="tp-cur" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Current password
              </label>
              <input
                id="tp-cur"
                type={showPw ? 'text' : 'password'}
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="tp-new" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  New password
                </label>
                <input
                  id="tp-new"
                  type={showPw ? 'text' : 'password'}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
                />
              </div>
              <div>
                <label htmlFor="tp-conf" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  Confirm password
                </label>
                <input
                  id="tp-conf"
                  type={showPw ? 'text' : 'password'}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
                />
              </div>
            </div>
            {pwError && <p className="text-xs text-[var(--eira-danger)]">{pwError}</p>}
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[var(--eira-ink)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 dark:bg-[var(--eira-blue)] dark:text-[#071021]"
            >
              Update password
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export function TeacherNotificationsPage() {
  const { state, markNotificationRead, markAllNotificationsRead, showToast } = useTeacher();
  const unreadCount = state.notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Notifications</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            {unreadCount === 0 ? 'You are all caught up.' : `${unreadCount} unread updates.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={() => showToast('Notifications synced')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {state.notifications.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <Bell className="h-6 w-6 text-[var(--eira-ink-muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--eira-ink)]">No notifications yet</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Student submissions, classroom invites, and organization updates will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--eira-hairline)]">
            {state.notifications.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    {!n.read && <span className="h-2 w-2 rounded-full bg-[var(--eira-accent)]" />}
                    <p className="text-sm font-semibold text-[var(--eira-ink)]">{n.title}</p>
                  </div>
                  <p className="mt-1 text-xs text-[var(--eira-ink-soft)]">{n.detail}</p>
                </div>
                <div className="flex items-center gap-2">
                  {n.actionPath && (
                    <Link
                      to={n.actionPath}
                      onClick={() => markNotificationRead(n.id)}
                      className="rounded-lg border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                    >
                      {n.actionLabel ?? 'Open'}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
