import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Copy, Plus, X } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

export function ClassroomsPage() {
  const { state, createClassroom, toggleClassroomStatus, showToast } = useTeacher();
  const [modalOpen, setModalOpen] = useState(false);

  useBodyScrollLock(modalOpen);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [orgId, setOrgId] = useState(state.organizations[0]?.id ?? '');
  const [schedule, setSchedule] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId && state.organizations[0]) setOrgId(state.organizations[0].id);
  }, [state.organizations, orgId]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const hasOrgs = state.organizations.length > 0;
  const activeCount = state.classrooms.filter((r) => r.status === 'active').length;
  const totalStudents = state.classrooms.reduce((sum, r) => sum + r.membersCount, 0);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const res = createClassroom({ name, subject, organizationId: orgId, schedule });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setName('');
    setSubject('');
    setSchedule('');
    setError(null);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Consistent H1 ("Classrooms" — fixing live site's mismatched "Overview" heading) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Classrooms</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Create rooms, manage enrolled students, and share classroom invite codes.
          </p>
        </div>

        <button
          type="button"
          disabled={!hasOrgs}
          onClick={() => setModalOpen(true)}
          title={!hasOrgs ? 'Join an organization first to create a classroom' : undefined}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus className="h-3.5 w-3.5" />
          Create room
        </button>
      </div>

      {/* Clear explanation when Create Room is locked (fixing live site's silent disabled buttons) */}
      {!hasOrgs && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--eira-warn)]/35 bg-[var(--eira-warn-soft)] px-4 py-3 text-xs text-[var(--eira-warn)]">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              <strong>Organization required:</strong> Join at least one organization before creating classrooms.
            </span>
          </span>
          <Link
            to="/app/teacher/organization"
            className="rounded-md bg-[var(--eira-ink)] px-3 py-1.5 font-semibold text-white hover:opacity-90 dark:bg-[var(--eira-blue)] dark:text-[#071021]"
          >
            Join organization
          </Link>
        </div>
      )}

      {/* 3-KPI Strip */}
      <section className="grid grid-cols-3 divide-x divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {[
          { label: 'Rooms', value: String(state.classrooms.length) },
          { label: 'Active rooms', value: String(activeCount) },
          { label: 'Students', value: String(totalStudents) },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">{kpi.value}</p>
          </div>
        ))}
      </section>

      {/* Rooms Table/Ledger */}
      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {state.classrooms.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[var(--eira-ink)]">No rooms created yet</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              {hasOrgs
                ? 'Click Create room above to set up your first student cohort.'
                : 'Join an organization first, then create your first room to start enrolling students.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {state.classrooms.map((room) => (
              <div
                key={room.id}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--eira-ink)]">{room.name}</h2>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        room.status === 'active'
                          ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                          : 'bg-[var(--eira-raised)] text-[var(--eira-ink-muted)]'
                      }`}
                    >
                      {room.status === 'active' ? 'Active' : 'Archived'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    {room.subject} · {room.organizationName} · {room.schedule}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-soft)]">
                    {room.membersCount} students
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(room.code).catch(() => {});
                      showToast(`Copied invite code ${room.code}`);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2.5 py-1 font-mono text-xs text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                  >
                    <Copy className="h-3 w-3" />
                    {room.code}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleClassroomStatus(room.id)}
                    className="cursor-pointer rounded-md border border-[var(--eira-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]"
                  >
                    {room.status === 'active' ? 'Archive' : 'Reopen'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Accessible Create Room Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center touch-none overscroll-none bg-[#071021]/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-room-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[90svh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-5 shadow-2xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="create-room-title" className="font-display text-lg font-semibold text-[var(--eira-ink)]">
                  Create classroom
                </h2>
                <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                  A unique student invite code will be generated automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="cursor-pointer rounded-md p-1 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-3">
              <div>
                <label htmlFor="room-org" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  Organization
                </label>
                <select
                  id="room-org"
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-xs text-[var(--eira-ink)]"
                >
                  {state.organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="room-name" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                  Classroom name
                </label>
                <input
                  id="room-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Robotics Lab — Section B"
                  className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="room-subject" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                    Subject
                  </label>
                  <input
                    id="room-subject"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="AI & Robotics"
                    className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="room-sched" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                    Schedule
                  </label>
                  <input
                    id="room-sched"
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value)}
                    placeholder="Fri 3:00 PM PHT"
                    className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-sm text-[var(--eira-ink)]"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-[var(--eira-danger)]">{error}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-2 text-xs font-medium text-[var(--eira-ink-soft)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                >
                  Create room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
