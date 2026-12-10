import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BarChart3, BookOpen, GraduationCap, LayoutGrid, List, Plus, Search } from 'lucide-react';
import { COURSE_CATALOG } from '../data/eiraCatalog';
import { usePortal } from '../context/PortalContext';

export function ClassroomsPage() {
  const { state, openJoinClassroom, advanceCourseLesson } = usePortal();
  const [courseQuery, setCourseQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const enrolledItems = useMemo(() => {
    const q = courseQuery.trim().toLowerCase();
    return state.enrollments
      .map((enr) => {
        const course = COURSE_CATALOG.find((c) => c.id === enr.courseId);
        return course ? { enr, course } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter(({ enr, course }) => {
        if (statusFilter !== 'all' && enr.status !== statusFilter) return false;
        if (q && !course.title.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [state.enrollments, courseQuery, statusFilter]);

  const completedCount = state.enrollments.filter((e) => e.status === 'completed').length;
  const avgProgress =
    state.enrollments.length === 0
      ? 0
      : Math.round(
          state.enrollments.reduce(
            (sum, enr) => sum + (enr.totalLessons > 0 ? (enr.completedLessons / enr.totalLessons) * 100 : 0),
            0
          ) / state.enrollments.length
        );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Classrooms</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Manage instructor cohorts, enrolled LMS courses, grades, and study analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/app/learn/courses"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Browse courses
          </Link>
          <Link
            to="/app/learn/grades"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            My grades
          </Link>
          <Link
            to="/app/learn/analytics"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            My analytics
          </Link>
        </div>
      </div>

      {/* Unified KPI Strip */}
      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Enrolled courses', value: String(state.enrollments.length) },
          { label: 'Completed', value: String(completedCount) },
          { label: 'Average progress', value: `${avgProgress}%` },
          { label: 'Certificates', value: String(state.certificates.length) },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      {/* My Classrooms (single clear action — no duplicate stacked buttons) */}
      <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">My classrooms</h2>
            <p className="text-xs text-[var(--eira-ink-muted)]">Joined cohorts and scheduled lab sessions</p>
          </div>
          <button
            type="button"
            onClick={openJoinClassroom}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Join classroom
          </button>
        </div>

        {state.classrooms.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-[var(--eira-ink)]">No classroom memberships yet</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Click <strong className="font-medium text-[var(--eira-ink)]">Join classroom</strong> above and enter an invite code such as <code className="font-mono">EIRA-LAB-2026</code>.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {state.classrooms.map((cls) => (
              <div key={cls.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--eira-ink)]">{cls.name}</h3>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    {cls.instructor} · {cls.term} · {cls.studentsCount} students
                  </p>
                  <p className="mt-1 text-xs text-[var(--eira-ink-soft)]">Next: {cls.nextSession}</p>
                </div>
                <span className="rounded border border-[var(--eira-hairline)] bg-[var(--eira-raised)]/60 px-2.5 py-1 font-mono text-xs font-semibold text-[var(--eira-ink)]">
                  {cls.code}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Courses */}
      <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--eira-hairline)] px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">My courses</h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
              <input
                type="search"
                value={courseQuery}
                onChange={(e) => setCourseQuery(e.target.value)}
                placeholder="Search courses..."
                className="w-44 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 py-1.5 pl-8 pr-2.5 text-xs text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter courses by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'in_progress' | 'completed')}
              className="rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2.5 py-1.5 text-xs text-[var(--eira-ink)]"
            >
              <option value="all">All courses</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>

            <div className="flex rounded-lg border border-[var(--eira-hairline-strong)] p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setViewMode('grid')}
                className={`cursor-pointer rounded p-1 ${
                  viewMode === 'grid' ? 'bg-[var(--eira-raised)] text-[var(--eira-ink)]' : 'text-[var(--eira-ink-muted)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="List view"
                onClick={() => setViewMode('list')}
                className={`cursor-pointer rounded p-1 ${
                  viewMode === 'list' ? 'bg-[var(--eira-raised)] text-[var(--eira-ink)]' : 'text-[var(--eira-ink-muted)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {enrolledItems.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-10 text-center">
            <p className="text-sm font-medium text-[var(--eira-ink)]">No enrolled courses yet</p>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Browse the catalog to start free robotics, electronics, or PLC courses.
            </p>
            <Link
              to="/app/learn/courses"
              className="mt-4 rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Browse course catalog
            </Link>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {enrolledItems.map(({ enr, course }) => {
              const pct = Math.round((enr.completedLessons / enr.totalLessons) * 100);
              return (
                <div
                  key={course.id}
                  className="flex flex-col justify-between rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 p-4"
                >
                  <div>
                    <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                      {course.category}
                    </span>
                    <h3 className="mt-2 font-display text-sm font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--eira-raised)]">
                      <div className="h-full rounded-full bg-[var(--eira-blue)]" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="tabular-nums mt-1.5 font-mono text-[11px] text-[var(--eira-ink-muted)]">
                      {enr.completedLessons}/{enr.totalLessons} lessons · {pct}%
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={enr.status === 'completed'}
                    onClick={() => advanceCourseLesson(course.id)}
                    className="mt-4 w-full cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)] disabled:opacity-50"
                  >
                    {enr.status === 'completed' ? 'Completed' : 'Complete next lesson'}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {enrolledItems.map(({ enr, course }) => {
              const pct = Math.round((enr.completedLessons / enr.totalLessons) * 100);
              return (
                <div key={course.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-[var(--eira-ink)]">{course.title}</p>
                    <p className="tabular-nums mt-0.5 font-mono text-xs text-[var(--eira-ink-muted)]">
                      {enr.completedLessons}/{enr.totalLessons} lessons ({pct}%)
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={enr.status === 'completed'}
                    onClick={() => advanceCourseLesson(course.id)}
                    className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)] disabled:opacity-50"
                  >
                    {enr.status === 'completed' ? 'Completed' : 'Complete next lesson'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** Direct invite-link handler for /app/join-classroom/:code */
export function JoinClassroomRoutePage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { joinClassroomByCode } = usePortal();
  const [status, setStatus] = useState<string>('Checking invite link...');

  useEffect(() => {
    if (!code) return;
    const res = joinClassroomByCode(code);
    setStatus(res.message);
    if (res.ok) {
      const id = window.setTimeout(() => navigate('/app/student/classroom', { replace: true }), 900);
      return () => window.clearTimeout(id);
    }
  }, [code]);

  return (
    <div className="mx-auto max-w-md rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-6 text-center">
      <h1 className="font-display text-lg font-semibold text-[var(--eira-ink)]">Classroom invite</h1>
      <p className="mt-2 text-xs text-[var(--eira-ink-muted)]">{status}</p>
      <Link
        to="/app/student/classroom"
        className="mt-4 inline-block rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white"
      >
        Go to Classrooms
      </Link>
    </div>
  );
}
