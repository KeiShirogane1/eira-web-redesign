import { useState, type FormEvent } from 'react';
import { Building2 } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';

export function OrganizationPage() {
  const { state, joinOrganization } = useTeacher();
  const [token, setToken] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const res = joinOrganization(token);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) setToken('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Organization</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          Your assigned partner institutions and their classroom coverage.
        </p>
      </div>

      {/* Join Organization Card */}
      <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
        <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Join organization</h2>
        <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
          Paste an institutional invite URL or token issued by your EIRA coordinator.
        </p>

        <form onSubmit={handleJoin} className="mt-3.5 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="e.g. ORG-EIRA-2026 or ORG-TUP-LAB"
            aria-label="Invite URL or Token"
            className="flex-1 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-xs text-[var(--eira-ink)] placeholder:font-sans placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
          />
          <button
            type="submit"
            className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
          >
            Join organization
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--eira-ink-muted)]">
          <span>Demo tokens:</span>
          {['ORG-EIRA-2026', 'ORG-TUP-LAB'].map((demo) => (
            <button
              key={demo}
              type="button"
              onClick={() => {
                setToken(demo);
                setFeedback(null);
              }}
              className="cursor-pointer rounded border border-[var(--eira-hairline)] bg-[var(--eira-raised)]/60 px-2 py-0.5 font-mono text-[11px] text-[var(--eira-ink-soft)] hover:border-[var(--eira-blue)]"
            >
              {demo}
            </button>
          ))}
        </div>

        {feedback && (
          <p className={`mt-2 text-xs ${feedback.ok ? 'text-[var(--eira-success)]' : 'text-[var(--eira-danger)]'}`}>
            {feedback.text}
          </p>
        )}
      </section>

      {/* Assigned Organizations Table */}
      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        <div className="border-b border-[var(--eira-hairline)] px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Assigned organizations</h2>
        </div>

        {state.organizations.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <Building2 className="h-6 w-6 text-[var(--eira-ink-muted)]" />
            <p className="mt-2.5 text-sm font-medium text-[var(--eira-ink)]">No assigned organizations found</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Use one of the demo tokens above to join an organization and unlock classroom creation.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {state.organizations.map((org) => {
              const orgRooms = state.classrooms.filter((r) => r.organizationId === org.id);
              const orgStudents = orgRooms.reduce((sum, r) => sum + r.membersCount, 0);
              return (
                <div key={org.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--eira-ink)]">{org.name}</h3>
                    <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                      {org.region} · {org.roleLabel}
                    </p>
                  </div>
                  <div className="tabular-nums flex items-center gap-4 font-mono text-xs text-[var(--eira-ink-soft)]">
                    <span>{orgRooms.length} room{orgRooms.length === 1 ? '' : 's'}</span>
                    <span>{orgStudents} students</span>
                    <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px]">{org.token}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
