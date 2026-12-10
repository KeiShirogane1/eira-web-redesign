import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Clock, Eye, FileQuestion, Lock, Search } from 'lucide-react';
import { TRAINING_ASSESSMENTS, TRAINING_COURSES } from '../data/eiraCatalog';
import { formatPHP } from '../services/eiraApi';
import { usePortal } from '../context/PortalContext';
import { TrackSchematic } from '../components/EiraBrandMark';

type SectionTab = 'all' | 'training' | 'online_review' | 'assessments';

export function TrainingPage() {
  const { state, enrollInCourse, requestAssessmentAccess, openCheckout } = usePortal();
  const [tab, setTab] = useState<SectionTab>('all');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const trainingCourses = useMemo(
    () =>
      TRAINING_COURSES.filter(
        (c) => c.kind === 'training' && (!q || c.title.toLowerCase().includes(q) || c.track.toLowerCase().includes(q))
      ),
    [q]
  );

  const onlineReviews = useMemo(
    () =>
      TRAINING_COURSES.filter(
        (c) =>
          c.kind === 'online_review' && (!q || c.title.toLowerCase().includes(q) || c.track.toLowerCase().includes(q))
      ),
    [q]
  );

  const assessments = useMemo(
    () =>
      TRAINING_ASSESSMENTS.filter(
        (a) => !q || a.title.toLowerCase().includes(q) || a.provider.toLowerCase().includes(q)
      ),
    [q]
  );

  const courseCatalogMap: Record<string, string> = {
    'course-robotics-automation': 'cat-robotics-automation',
    'course-ai-robotics-entry': 'cat-ai-robotics-entry',
    'course-ai-robotics-electronics-l2': 'cat-ai-robotics-l2',
    'review-ect-law': 'cat-ect-law',
    'review-ect-math': 'cat-ect-math',
    'review-ect-electronics': 'cat-ect-electronics',
  };

  const handleCourseAction = (course: (typeof TRAINING_COURSES)[number]) => {
    const mappedId = courseCatalogMap[course.id] ?? course.id;
    if (course.price === 0) {
      enrollInCourse(mappedId);
      return;
    }
    openCheckout({
      courseId: course.id,
      catalogCourseId: mappedId,
      courseTitle: course.title,
      amount: course.price,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Training</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Structured LMS training tracks, ECT online board reviews, and practice assessments.
          </p>
        </div>
        <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
          {trainingCourses.length + onlineReviews.length} courses · {assessments.length} assessments
        </span>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'training', label: `Training courses (${trainingCourses.length})` },
              { id: 'online_review', label: `Online review (${onlineReviews.length})` },
              { id: 'assessments', label: `Assessments (${assessments.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                  : 'border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search courses or assessments..."
            className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-2 pl-9 pr-3 text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
          />
        </div>
      </div>

      {/* 1. Offered Training Courses */}
      {(tab === 'all' || tab === 'training') && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                Offered training courses
              </h2>
              <p className="text-xs text-[var(--eira-ink-muted)]">Hands-on LMS courses you can enroll in directly.</p>
            </div>
            <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">{trainingCourses.length}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {trainingCourses.map((course) => {
              const isFree = course.price === 0;
              const mappedId = courseCatalogMap[course.id] ?? course.id;
              const isEnrolled = state.enrollments.some((e) => e.courseId === mappedId);
              const pendingOrder = state.paymentOrders.find(
                (o) => (o.courseId === mappedId || o.courseId === course.id) && o.status === 'pending_verification'
              );
              return (
                <article
                  key={course.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
                >
                  <TrackSchematic label={course.track} variant="robotics" />
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="font-display text-base font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--eira-ink-muted)]">
                      {course.summary}
                    </p>
                    <div className="tabular-nums mt-3 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" />
                        {course.modulesCount} module{course.modulesCount === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {course.durationHours}h
                      </span>
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--eira-hairline)] pt-3.5">
                      <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                        {formatPHP(course.price)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Link
                          to="/preview/certification/cert-ai-robotics-electronics-l2?source=training"
                          aria-label={`Preview coverage for ${course.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--eira-hairline-strong)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
                        <button
                          type="button"
                          disabled={isEnrolled}
                          onClick={() => handleCourseAction(course)}
                          className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-default disabled:opacity-60 ${
                            pendingOrder
                              ? 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)] border border-[var(--eira-warn)]/40'
                              : isFree
                                ? 'bg-[var(--eira-blue)] text-white hover:opacity-90'
                                : 'bg-[var(--eira-accent)] text-white hover:bg-[var(--eira-accent-hover)]'
                          }`}
                        >
                          {isEnrolled
                            ? 'Enrolled'
                            : pendingOrder
                              ? 'Pending verification'
                              : isFree
                                ? 'Enroll free'
                                : 'Enroll & pay'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Offered Online Review */}
      {(tab === 'all' || tab === 'online_review') && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                Offered online review
              </h2>
              <p className="text-xs text-[var(--eira-ink-muted)]">Focused ECT licensure review modules.</p>
            </div>
            <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">{onlineReviews.length}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {onlineReviews.map((course) => {
              const mappedId = courseCatalogMap[course.id] ?? course.id;
              const isEnrolled = state.enrollments.some((e) => e.courseId === mappedId);
              const pendingOrder = state.paymentOrders.find(
                (o) => (o.courseId === mappedId || o.courseId === course.id) && o.status === 'pending_verification'
              );
              return (
              <article
                key={course.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
              >
                <TrackSchematic label={course.track} variant="review" />
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-display text-base font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--eira-ink-muted)]">
                    {course.summary}
                  </p>
                  <div className="tabular-nums mt-3 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                    <span>{course.modulesCount} modules</span>
                    <span>{course.durationHours}h</span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--eira-hairline)] pt-3.5">
                    <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                      {formatPHP(course.price)}
                    </span>
                    <button
                      type="button"
                      disabled={isEnrolled}
                      onClick={() => handleCourseAction(course)}
                      className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:cursor-default disabled:opacity-60 ${
                        pendingOrder
                          ? 'border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                          : 'bg-[var(--eira-accent)] text-white hover:bg-[var(--eira-accent-hover)]'
                      }`}
                    >
                      {isEnrolled ? 'Enrolled' : pendingOrder ? 'Pending verification' : 'Enroll & pay'}
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Training Assessments — Scannable Architectural Table/Ledger */}
      {(tab === 'all' || tab === 'assessments') && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                Training assessments
              </h2>
              <p className="text-xs text-[var(--eira-ink-muted)]">
                Free practice banks. Start open assessments immediately or request access for restricted sets.
              </p>
            </div>
            <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">{assessments.length}</span>
          </div>

          <div className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="divide-y divide-[var(--eira-hairline)]">
              {assessments.map((a) => {
                const isRequested = state.requestedAssessmentIds.includes(a.id);
                const isOpen = a.accessState === 'open';
                return (
                  <div
                    key={a.id}
                    className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--eira-ink)]">{a.title}</h3>
                        <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                          {a.provider}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                            isOpen
                              ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                              : isRequested
                                ? 'bg-[var(--eira-blue-soft)] text-[var(--eira-blue)]'
                                : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                          }`}
                        >
                          {isOpen ? 'Open' : isRequested ? 'Requested' : 'Access required'}
                        </span>
                      </div>
                      <div className="tabular-nums mt-1 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <FileQuestion className="h-3.5 w-3.5" />
                          {a.questionsCount} questions
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {a.durationMin} min
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        to={`/preview/certification/${a.id}?source=training`}
                        className="rounded-lg border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                      >
                        Details
                      </Link>
                      {!isOpen && (
                        <button
                          type="button"
                          disabled={isRequested}
                          onClick={() => requestAssessmentAccess(a.id, a.title)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--eira-ink)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-default disabled:opacity-50 dark:bg-[var(--eira-blue)] dark:text-[#071021]"
                        >
                          <Lock className="h-3 w-3" />
                          {isRequested ? 'Pending' : 'Request access'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
