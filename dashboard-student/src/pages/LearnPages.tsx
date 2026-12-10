import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, CheckCircle2, Clock } from 'lucide-react';
import { COURSE_CATALOG } from '../data/eiraCatalog';
import { formatPHP } from '../services/eiraApi';
import { usePortal } from '../context/PortalContext';
import { TrackSchematic } from '../components/EiraBrandMark';

export function CoursesCatalogPage() {
  const { state, enrollInCourse, openCheckout } = usePortal();
  const [category, setCategory] = useState<'All' | 'Robotics' | 'Electronics' | 'AI' | 'Review' | 'Automation'>('All');

  const filtered = useMemo(
    () => COURSE_CATALOG.filter((c) => category === 'All' || c.category === category),
    [category]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/student/classroom"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Classrooms
        </Link>
        <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
          {COURSE_CATALOG.length} available · {state.enrollments.length} enrolled
        </span>
      </div>

      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Course catalog</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          Enroll in self-paced robotics, electronics, automation, and ECT review courses.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Robotics', 'Electronics', 'AI', 'Review', 'Automation'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              category === cat
                ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                : 'border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((course) => {
          const enrolled = state.enrollments.some((e) => e.courseId === course.id);
          const pendingOrder = state.paymentOrders.find(
            (o) => o.courseId === course.id && o.status === 'pending_verification'
          );
          const isFree = course.price === 0;
          return (
            <article
              key={course.id}
              className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
            >
              <TrackSchematic
                label={course.category}
                variant={
                  course.category === 'Robotics'
                    ? 'robotics'
                    : course.category === 'Electronics'
                      ? 'electronics'
                      : course.category === 'AI'
                        ? 'ai'
                        : course.category === 'Review'
                          ? 'review'
                          : 'automation'
                }
              />
              <div className="flex flex-1 flex-col p-4">
                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">{course.title}</h2>
                <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">{course.instructor}</p>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--eira-ink-soft)]">
                  {course.summary}
                </p>

                <div className="tabular-nums mt-3 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5" />
                    {course.modulesCount} modules · {course.lessonsCount} lessons
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {course.estimatedHours}h
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--eira-hairline)] pt-3.5">
                  <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                    {formatPHP(course.price)}
                  </span>
                  {enrolled ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--eira-success)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Enrolled
                    </span>
                  ) : isFree ? (
                    <button
                      type="button"
                      onClick={() => enrollInCourse(course.id)}
                      className="cursor-pointer rounded-lg bg-[var(--eira-blue)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                    >
                      Enroll free
                    </button>
                  ) : pendingOrder ? (
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout({
                          courseId: course.id,
                          catalogCourseId: course.id,
                          courseTitle: course.title,
                          amount: course.price,
                        })
                      }
                      className="cursor-pointer rounded-lg border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--eira-warn)]"
                    >
                      Pending verification
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout({
                          courseId: course.id,
                          catalogCourseId: course.id,
                          courseTitle: course.title,
                          amount: course.price,
                        })
                      }
                      className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                    >
                      Enroll & pay
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function GradesPage() {
  const { state } = usePortal();

  const total = state.examResults.length;
  const avgScore =
    total === 0
      ? null
      : Math.round(state.examResults.reduce((sum, r) => sum + r.scorePercent, 0) / total);

  return (
    <div className="space-y-6">
      <Link
        to="/app/student/classroom"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Classrooms
      </Link>

      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">My grades</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          Graded quizzes, assessments, and sample exam submissions.
        </p>
      </div>

      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Total submissions', value: String(total) },
          { label: 'Graded', value: String(total) },
          { label: 'Pending review', value: '0' },
          { label: 'Average score', value: avgScore === null ? '—' : `${avgScore}%` },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {total === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[var(--eira-ink)]">No submissions yet</p>
            <p className="mt-1 max-w-md text-xs text-[var(--eira-ink-muted)]">
              Complete a certification sample exam or classroom quiz and your graded score will be recorded here automatically.
            </p>
            <Link
              to="/app/student/certifications"
              className="mt-4 rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Try a sample exam
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--eira-hairline)] bg-[var(--eira-raised)]/45 text-[var(--eira-ink-muted)]">
                <tr>
                  <th className="px-5 py-3 font-medium">Assessment</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                  <th className="px-4 py-3 font-medium text-right">Score</th>
                  <th className="px-5 py-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--eira-hairline)]">
                {state.examResults.map((res) => (
                  <tr key={res.id} className="hover:bg-[var(--eira-raised)]/30">
                    <td className="px-5 py-3 font-medium text-[var(--eira-ink)]">{res.targetName}</td>
                    <td className="px-4 py-3 capitalize text-[var(--eira-ink-muted)]">
                      {res.kind.replace('_', ' ')}
                    </td>
                    <td className="tabular-nums px-4 py-3 font-mono text-[var(--eira-ink-muted)]">
                      {new Date(res.submittedAt).toLocaleDateString()}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right font-mono font-semibold text-[var(--eira-ink)]">
                      {res.scorePercent}%
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          res.passed
                            ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                            : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                        }`}
                      >
                        {res.passed ? 'Passed' : 'Needs review'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * Honest Analytics — strictly derived from live student state (zero hardcoded 2024 mock numbers).
 * Uses a lightweight inline SVG 35-day heatmap with zero third-party chart libraries.
 */
export function AnalyticsPage() {
  const { state } = usePortal();
  const [range, setRange] = useState<'week' | 'month' | 'year'>('month');

  const totalLessonsCompleted = state.enrollments.reduce((sum, e) => sum + e.completedLessons, 0);
  const totalLessonsAssigned = state.enrollments.reduce((sum, e) => sum + e.totalLessons, 0);
  const completionPct =
    totalLessonsAssigned === 0 ? 0 : Math.round((totalLessonsCompleted / totalLessonsAssigned) * 100);
  const avgScore =
    state.examResults.length === 0
      ? null
      : Math.round(state.examResults.reduce((sum, r) => sum + r.scorePercent, 0) / state.examResults.length);

  // Build honest 35-day activity grid ending today
  const cells = useMemo(() => {
    const out: { date: string; active: boolean }[] = [];
    const today = new Date();
    for (let i = 34; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      out.push({ date: iso, active: state.activityDates.includes(iso) });
    }
    return out;
  }, [state.activityDates]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/student/classroom"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Classrooms
        </Link>

        <div className="flex rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-0.5">
          {(['week', 'month', 'year'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium capitalize ${
                range === r
                  ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                  : 'text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">My analytics</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          Live study metrics calculated directly from your enrollments, lesson progress, and graded attempts.
        </p>
      </div>

      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Active study days', value: `${state.activityDates.length} d` },
          { label: 'Lessons completed', value: `${completionPct}%` },
          { label: 'Average exam score', value: avgScore === null ? '—' : `${avgScore}%` },
          { label: 'Enrolled courses', value: `${state.enrollments.length}/${COURSE_CATALOG.length}` },
        ].map((kpi) => (
          <div key={kpi.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{kpi.label}</p>
            <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Course Progress */}
        <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:col-span-7">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Course progress</h2>
          {state.enrollments.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-[var(--eira-hairline-strong)] p-5 text-center">
              <p className="text-xs text-[var(--eira-ink-muted)]">
                No enrolled courses yet. Progress bars appear here as soon as you enroll and complete lessons.
              </p>
              <Link
                to="/app/learn/courses"
                className="mt-3 inline-block text-xs font-semibold text-[var(--eira-blue)] hover:underline"
              >
                Open course catalog
              </Link>
            </div>
          ) : (
            <ul className="mt-4 space-y-4">
              {state.enrollments.map((enr) => {
                const course = COURSE_CATALOG.find((c) => c.id === enr.courseId);
                if (!course) return null;
                const pct = Math.round((enr.completedLessons / enr.totalLessons) * 100);
                return (
                  <li key={enr.courseId}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--eira-ink)]">{course.title}</span>
                      <span className="tabular-nums font-mono text-[var(--eira-ink-muted)]">{pct}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--eira-raised)]">
                      <div className="h-full rounded-full bg-[var(--eira-blue)]" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Native Inline SVG 35-Day Activity Heatmap */}
        <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">35-day activity</h2>
            <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
              {range} view
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
            Highlighted cells mark days with completed lessons, classroom joins, or graded attempts.
          </p>

          <svg viewBox="0 0 216 154" className="mt-4 w-full max-w-[260px]" role="img" aria-label="35-day study activity heatmap">
            {cells.map((cell, idx) => {
              const col = idx % 7;
              const row = Math.floor(idx / 7);
              return (
                <rect
                  key={cell.date}
                  x={col * 31}
                  y={row * 31}
                  width="25"
                  height="25"
                  rx="5"
                  fill={cell.active ? 'var(--eira-blue)' : 'var(--eira-raised)'}
                >
                  <title>{`${cell.date}: ${cell.active ? 'Active study day' : 'No activity'}`}</title>
                </rect>
              );
            })}
          </svg>
        </section>
      </div>
    </div>
  );
}
