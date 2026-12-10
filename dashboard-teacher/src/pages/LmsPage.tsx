import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';
import type { LmsContentItem } from '../types/teacher';

export function LmsPage() {
  const { state, addLmsContent, toggleLmsStatus } = useTeacher();
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [classroomId, setClassroomId] = useState(state.classrooms[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<LmsContentItem['kind']>('Module');

  const activeItemsCount = state.lmsItems.filter((i) => i.status === 'active').length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.lmsItems;
    return state.lmsItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.classroomName.toLowerCase().includes(q) ||
        item.organizationName.toLowerCase().includes(q)
    );
  }, [state.lmsItems, query]);

  const handlePublish = (e: FormEvent) => {
    e.preventDefault();
    const targetRoomId = classroomId || state.classrooms[0]?.id || '';
    const res = addLmsContent({ classroomId: targetRoomId, title, kind });
    if (res.ok) {
      setTitle('');
      setShowAdd(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">LMS</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Classroom learning content scoped to your assigned organizations.
          </p>
        </div>

        {state.classrooms.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add content
          </button>
        )}
      </div>

      {/* 4-KPI Strip */}
      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Organizations', value: String(state.organizations.length) },
          { label: 'Classrooms', value: String(state.classrooms.length) },
          { label: 'Content items', value: String(state.lmsItems.length) },
          { label: 'Active content', value: String(activeItemsCount) },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">{kpi.value}</p>
          </div>
        ))}
      </section>

      {showAdd && state.classrooms.length > 0 && (
        <form
          onSubmit={handlePublish}
          className="grid gap-3 rounded-xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-4">
            <label htmlFor="lms-room" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
              Classroom
            </label>
            <select
              id="lms-room"
              value={classroomId || state.classrooms[0]?.id}
              onChange={(e) => setClassroomId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2.5 py-2 text-xs text-[var(--eira-ink)]"
            >
              {state.classrooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="lms-title" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
              Material title
            </label>
            <input
              id="lms-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Week 4 — Ultrasonic Obstacle Avoidance"
              className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-xs text-[var(--eira-ink)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="lms-kind" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
              Type
            </label>
            <select
              id="lms-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as LmsContentItem['kind'])}
              className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2.5 py-2 text-xs text-[var(--eira-ink)]"
            >
              <option value="Module">Module</option>
              <option value="Lab Guide">Lab Guide</option>
              <option value="Quiz">Quiz</option>
              <option value="Slide Deck">Slide Deck</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Publish
            </button>
          </div>
        </form>
      )}

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search classrooms, materials, or organizations..."
          className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-2 pl-9 pr-3 text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {state.classrooms.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[var(--eira-ink)]">No classrooms assigned yet</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Classrooms and LMS content appear here once you join an organization and create a room.
            </p>
            <Link
              to="/app/teacher/organization"
              className="mt-4 inline-block rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Go to Organization
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[var(--eira-ink-muted)]">
            No LMS materials match your filter.
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--eira-ink)]">{item.title}</h2>
                    <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                      {item.kind}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        item.status === 'active'
                          ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                          : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                      }`}
                    >
                      {item.status === 'active' ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    {item.classroomName} · Updated {item.updatedAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleLmsStatus(item.id)}
                  className="self-start cursor-pointer rounded-md border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)] sm:self-center"
                >
                  {item.status === 'active' ? 'Move to draft' : 'Publish'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
