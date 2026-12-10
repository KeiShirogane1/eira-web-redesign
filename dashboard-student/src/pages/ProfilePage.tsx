import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, RotateCcw } from 'lucide-react';
import { usePortal } from '../context/PortalContext';

export function ProfilePage() {
  const { state, updateProfileName, showToast, resetDemoState } = usePortal();

  const [fullName, setFullName] = useState(state.profile.fullName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const handleSaveName = (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast('Full name cannot be empty');
      return;
    }
    updateProfileName(fullName);
  };

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwError('Complete all three password fields.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    showToast('Password updated (local preview)');
  };

  const isVerified = state.profile.accountStatus === 'verified';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Profile</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Manage your student identity, verification status, and account security.
          </p>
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

      {/* Account Summary Ledger (fixes live site's misleading green shield on Unverified) */}
      <section className="grid gap-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Full name</p>
          <p className="mt-1 text-sm font-semibold text-[var(--eira-ink)]">{state.profile.fullName}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--eira-ink-muted)]">Email address</p>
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

      {/* Separated Forms (fixes live site's combined name + password Save button) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Personal details</h2>
          <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
            Your full name appears on earned EIRA certificates and classroom rosters.
          </p>

          <form onSubmit={handleSaveName} className="mt-4 space-y-4">
            <div>
              <label htmlFor="profile-fullname" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Full name
              </label>
              <input
                id="profile-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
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
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Password & security</h2>
              <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
                Update your password independently from your profile name.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
              className="cursor-pointer rounded-md border border-[var(--eira-hairline)] p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3">
            <div>
              <label htmlFor="pw-current" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                Current password
              </label>
              <input
                id="pw-current"
                type={showPw ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pw-new" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  New password
                </label>
                <input
                  id="pw-new"
                  type={showPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pw-confirm" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  Confirm password
                </label>
                <input
                  id="pw-confirm"
                  type={showPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
                />
              </div>
            </div>

            {pwError && <p className="text-xs text-[var(--eira-danger)]">{pwError}</p>}

            <button
              type="submit"
              className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-ink)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 dark:bg-[var(--eira-blue)] dark:text-[#071021]"
            >
              Update password
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
