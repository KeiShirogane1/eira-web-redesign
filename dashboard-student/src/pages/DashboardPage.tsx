import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Plus,
  School,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { CERTIFICATIONS, COMPETITIONS, COURSE_CATALOG, TRAINING_ASSESSMENTS, TRAINING_COURSES } from '../data/eiraCatalog';
import { usePortal } from '../context/PortalContext';

export function DashboardPage() {
  const { state, openJoinClassroom, redeemAccessCode, advanceCourseLesson } = usePortal();
  const [codeInput, setCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const avgProgress =
    state.enrollments.length === 0
      ? 0
      : Math.round(
          state.enrollments.reduce(
            (sum, enr) => sum + (enr.totalLessons > 0 ? (enr.completedLessons / enr.totalLessons) * 100 : 0),
            0
          ) / state.enrollments.length
        );

  const kpis = [
    {
      label: 'Available certifications',
      value: String(CERTIFICATIONS.length),
      meta: '1 free · 5 paid',
      icon: BookOpen,
      to: '/app/student/certifications',
    },
    {
      label: 'Earned certificates',
      value: String(state.certificates.length),
      meta: state.certificates.length === 0 ? 'Pass ≥ 70% exam' : 'QR verifiable',
      icon: Award,
      to: '/app/student/certificates',
    },
    {
      label: 'Active classrooms',
      value: String(state.classrooms.length),
      meta: state.classrooms.length === 0 ? 'Join via invite code' : 'Synced with cohort',
      icon: School,
      to: '/app/student/classroom',
    },
    {
      label: 'Average progress',
      value: `${avgProgress}%`,
      meta: `${state.enrollments.length} enrolled course${state.enrollments.length === 1 ? '' : 's'}`,
      icon: TrendingUp,
      to: '/app/learn/analytics',
    },
  ];

  const handleRedeem = (e: FormEvent) => {
    e.preventDefault();
    const res = redeemAccessCode(codeInput);
    setCodeFeedback({ ok: res.ok, text: res.message });
    if (res.ok) setCodeInput('');
  };

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-[28px]">
            Welcome back, {state.profile.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Track your certifications, classrooms, access codes, and exam readiness in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openJoinClassroom}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] transition-colors hover:bg-[var(--eira-raised)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Join classroom
          </button>
          <Link
            to="/app/student/certifications"
            className="inline-flex items-center rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
          >
            Browse certifications
          </Link>
        </div>
      </div>

      {/* First-Glance Architectural KPI Ledger (unified hairline strip) */}
      <section
        aria-label="Key student metrics"
        className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              to={kpi.to}
              className="group block px-3.5 py-3.5 transition-colors odd:border-r odd:border-[var(--eira-hairline)] hover:bg-[var(--eira-raised)]/45 sm:px-5 sm:py-4 sm:odd:border-r-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[var(--eira-ink-muted)] sm:text-xs">{kpi.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-[var(--eira-blue)]" />
              </div>
              <p className="tabular-nums mt-2 font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-3xl">
                {kpi.value}
              </p>
              <p className="mt-1 text-[11px] text-[var(--eira-ink-muted)] sm:text-[11.5px]">{kpi.meta}</p>
            </Link>
          );
        })}
      </section>

      {/* Quiet Exam Session Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-[var(--eira-ink-soft)]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--eira-success)]" />
          <span>No unfinished proctored exam sessions pending.</span>
        </div>
        <span className="tabular-nums font-mono text-[11.5px] text-[var(--eira-ink-muted)]">
          {state.examResults.length} sample attempt{state.examResults.length === 1 ? '' : 's'} logged
        </span>
      </div>

      {/* Monitor Sequence: 8 / 4 Split Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Primary Learning Column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Continue Learning */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                  Continue learning
                </h2>
                <p className="text-xs text-[var(--eira-ink-muted)]">Active course enrollments</p>
              </div>
              <Link
                to="/app/learn/courses"
                className="text-xs font-medium text-[var(--eira-blue)] hover:underline"
              >
                Course catalog
              </Link>
            </div>

            {state.enrollments.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 px-5 py-6 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-[var(--eira-ink)]">No active course enrollments yet</p>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    Enroll in a free robotics or electronics lab course to start tracking lesson progress.
                  </p>
                </div>
                <Link
                  to="/app/learn/courses"
                  className="shrink-0 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                >
                  Explore 8 courses
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[var(--eira-hairline)]">
                {state.enrollments.map((enr) => {
                  const course = COURSE_CATALOG.find((c) => c.id === enr.courseId);
                  if (!course) return null;
                  const pct = Math.round((enr.completedLessons / enr.totalLessons) * 100);
                  return (
                    <div key={enr.courseId} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                          <span className="shrink-0 rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                            {course.category}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-[var(--eira-raised)]">
                            <div
                              className="h-full rounded-full bg-[var(--eira-blue)] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="tabular-nums shrink-0 whitespace-nowrap font-mono text-xs text-[var(--eira-ink-muted)]">
                            {enr.completedLessons}/{enr.totalLessons} lessons ({pct}%)
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={enr.status === 'completed'}
                        onClick={() => advanceCourseLesson(enr.courseId)}
                        className="self-start cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)] disabled:cursor-default disabled:opacity-50 sm:self-center"
                      >
                        {enr.status === 'completed' ? 'Completed' : 'Complete next lesson'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* My Classrooms */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">My classrooms</h2>
                <p className="text-xs text-[var(--eira-ink-muted)]">Teacher-led cohorts and lab sessions</p>
              </div>
              <Link
                to="/app/student/classroom"
                className="text-xs font-medium text-[var(--eira-blue)] hover:underline"
              >
                Manage classrooms
              </Link>
            </div>

            {state.classrooms.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 px-5 py-6 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-[var(--eira-ink)]">You have not joined a classroom yet</p>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    Use an invite code or link from your EIRA instructor (demo code: <code className="font-mono">EIRA-LAB-2026</code>).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openJoinClassroom}
                  className="shrink-0 cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
                >
                  Join a classroom
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--eira-hairline)]">
                {state.classrooms.map((cls) => (
                  <div key={cls.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-[var(--eira-ink)]">{cls.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                        {cls.instructor} · {cls.nextSession}
                      </p>
                    </div>
                    <span className="rounded border border-[var(--eira-hairline)] bg-[var(--eira-raised)]/60 px-2 py-0.5 font-mono text-xs text-[var(--eira-ink-soft)]">
                      {cls.code}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Utility Rail: Access Codes + Program Directory */}
        <div className="space-y-6 lg:col-span-4">
          {/* Access Codes */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--eira-accent)]" />
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Access codes</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
              Codes appear here after payment confirmation, or enter a code issued by your administrator.
            </p>

            <form onSubmit={handleRedeem} className="mt-3.5 flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="EIRA-CERT-2026"
                aria-label="Certification access code"
                className="min-w-0 flex-1 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-[var(--eira-ink)] px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[var(--eira-blue)] dark:text-[#071021]"
              >
                Apply
              </button>
            </form>

            {codeFeedback && (
              <p
                className={`mt-2 text-xs ${
                  codeFeedback.ok ? 'text-[var(--eira-success)]' : 'text-[var(--eira-danger)]'
                }`}
              >
                {codeFeedback.text}
              </p>
            )}

            <div className="mt-4 border-t border-[var(--eira-hairline)] pt-3">
              {state.accessCodes.length === 0 ? (
                <p className="text-xs text-[var(--eira-ink-muted)]">
                  No active access codes saved. Try <code className="font-mono">EIRA-CERT-2026</code> to preview activation.
                </p>
              ) : (
                <ul className="space-y-2">
                  {state.accessCodes.map((ac) => (
                    <li
                      key={ac.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-[var(--eira-ink)]">{ac.code}</p>
                        <p className="truncate text-[11px] text-[var(--eira-ink-muted)]">{ac.certificationName}</p>
                      </div>
                      <Link
                        to={`/preview/certification/${ac.certificationId}`}
                        className="shrink-0 text-xs font-medium text-[var(--eira-blue)] hover:underline"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Portal Directory Ledger */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="border-b border-[var(--eira-hairline)] px-5 py-3">
              <h2 className="font-display text-sm font-semibold text-[var(--eira-ink)]">Program directory</h2>
            </div>
            <div className="divide-y divide-[var(--eira-hairline)]">
              {[
                {
                  label: 'Certifications',
                  count: CERTIFICATIONS.length,
                  note: 'Proctored exams',
                  icon: BookOpen,
                  to: '/app/student/certifications',
                },
                {
                  label: 'Training & reviews',
                  count: TRAINING_COURSES.length + TRAINING_ASSESSMENTS.length,
                  note: '6 courses · 13 assessments',
                  icon: ClipboardList,
                  to: '/app/student/training-assessment',
                },
                {
                  label: 'Competitions',
                  count: COMPETITIONS.length,
                  note: 'eROBOLUTION STEM rounds',
                  icon: Trophy,
                  to: '/app/student/competition',
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <Link
                    key={row.label}
                    to={row.to}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--eira-raised)]/45"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[var(--eira-ink-muted)]" />
                      <span>
                        <span className="block text-sm font-medium text-[var(--eira-ink)]">{row.label}</span>
                        <span className="block text-[11.5px] text-[var(--eira-ink-muted)]">{row.note}</span>
                      </span>
                    </span>
                    <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                      {row.count}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
