import { BookOpen, Clock, FileQuestion, Trophy } from 'lucide-react';
import { TEACHER_TRAINING_COURSES } from '../data/teacherCatalog';
import { formatPHP } from '../services/teacherApi';
import { useTeacher } from '../context/TeacherContext';
import { TrackSchematic } from '../components/EiraBrandMark';

export function TeacherTrainingPage() {
  const { state, unlockFreeCourse, openCheckout, paymentOrders, showToast } = useTeacher();

  const training = TEACHER_TRAINING_COURSES.filter((c) => c.kind === 'training');
  const reviews = TEACHER_TRAINING_COURSES.filter((c) => c.kind === 'online_review');
  const assignedTraining = state.assignedAssessments.filter((a) => a.source === 'training');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Training</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          Offered faculty training courses, ECT online reviews, and assigned training assessments.
        </p>
      </div>

      {/* Offered Training Courses — fixes "1 modules" pluralization & ₱0.00 Pay Now bug */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Offered training courses</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {training.map((course) => {
            const isFree = course.price === 0;
            const unlocked = state.unlockedCourseIds.includes(course.id);
            const pendingOrder = paymentOrders.find(
              (o) => o.courseId === course.id && o.status === 'pending_verification'
            );
            return (
              <article
                key={course.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
              >
                <TrackSchematic label={course.track} variant="robotics" />
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-display text-base font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                  <p className="mt-1.5 line-clamp-2 text-xs text-[var(--eira-ink-muted)]">{course.summary}</p>
                  <p className="tabular-nums mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--eira-ink-muted)]">
                    <BookOpen className="h-3.5 w-3.5" />
                    {course.modulesCount} {course.modulesCount === 1 ? 'module' : 'modules'}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--eira-hairline)] pt-3.5">
                    <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                      {formatPHP(course.price)}
                    </span>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => showToast(`Opened ${course.title} curriculum`)}
                        className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-1.5 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                      >
                        Open course
                      </button>
                    ) : isFree ? (
                      <button
                        type="button"
                        onClick={() => unlockFreeCourse(course.id, course.title)}
                        className="cursor-pointer rounded-lg bg-[var(--eira-blue)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                      >
                        Access free
                      </button>
                    ) : pendingOrder ? (
                      <button
                        type="button"
                        onClick={() =>
                          openCheckout({ courseId: course.id, courseTitle: course.title, amount: course.price })
                        }
                        className="cursor-pointer rounded-lg border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--eira-warn)]"
                      >
                        Pending verification
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          openCheckout({ courseId: course.id, courseTitle: course.title, amount: course.price })
                        }
                        className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                      >
                        Enroll &amp; pay
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Offered Online Review */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Offered online review</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {reviews.map((course) => {
            const unlocked = state.unlockedCourseIds.includes(course.id);
            const pendingOrder = paymentOrders.find(
              (o) => o.courseId === course.id && o.status === 'pending_verification'
            );
            return (
            <article
              key={course.id}
              className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
            >
              <TrackSchematic label={course.track} variant="review" />
              <div className="flex flex-1 flex-col p-4">
                <h3 className="font-display text-base font-semibold text-[var(--eira-ink)]">{course.title}</h3>
                <p className="mt-1.5 line-clamp-2 text-xs text-[var(--eira-ink-muted)]">{course.summary}</p>
                <p className="tabular-nums mt-3 text-xs text-[var(--eira-ink-muted)]">
                  {course.modulesCount} modules
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--eira-hairline)] pt-3.5">
                  <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                    {formatPHP(course.price)}
                  </span>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => showToast(`Opened ${course.title} curriculum`)}
                      className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-1.5 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                    >
                      Open course
                    </button>
                  ) : pendingOrder ? (
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout({ courseId: course.id, courseTitle: course.title, amount: course.price })
                      }
                      className="cursor-pointer rounded-lg border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--eira-warn)]"
                    >
                      Pending verification
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout({ courseId: course.id, courseTitle: course.title, amount: course.price })
                      }
                      className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                    >
                      Enroll &amp; pay
                    </button>
                  )}
                </div>
              </div>
            </article>
            );
          })}
        </div>
      </section>

      {/* Assigned Training Assessments */}
      <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        <div className="border-b border-[var(--eira-hairline)] px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
            Assigned training assessments
          </h2>
        </div>
        {assignedTraining.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[var(--eira-ink-muted)]">
            No training assessment certifications assigned to your teacher account yet.
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {assignedTraining.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div>
                  <p className="text-sm font-semibold text-[var(--eira-ink)]">{a.title}</p>
                  <p className="tabular-nums mt-0.5 flex items-center gap-3 text-xs text-[var(--eira-ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <FileQuestion className="h-3.5 w-3.5" />
                      {a.questionsCount} questions
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {a.durationMin} min
                    </span>
                  </p>
                </div>
                <span className="rounded bg-[var(--eira-success-soft)] px-2.5 py-1 text-xs font-medium text-[var(--eira-success)]">
                  Assigned
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function TeacherCompetitionPage() {
  const { state } = useTeacher();
  const assignedComps = state.assignedAssessments.filter((a) => a.source === 'competition');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Competition</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          eROBOLUTION competition tracks assigned to you as a coach or proctor.
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {assignedComps.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <Trophy className="h-6 w-6 text-[var(--eira-ink-muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--eira-ink)]">
              No competition certifications assigned yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--eira-ink-muted)]">
              When an EIRA coordinator assigns you to coach or proctor an eROBOLUTION bracket, it will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--eira-hairline)]">
            {assignedComps.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--eira-ink)]">{c.title}</h2>
                    <span className="rounded bg-[var(--eira-blue-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-blue)]">
                      {c.category}
                    </span>
                  </div>
                  <p className="tabular-nums mt-1 text-xs text-[var(--eira-ink-muted)]">
                    {c.questionsCount} questions · {c.durationMin} min · Assigned {c.assignedDate}
                  </p>
                </div>
                <span className="rounded bg-[var(--eira-success-soft)] px-2.5 py-1 text-xs font-medium text-[var(--eira-success)]">
                  Active proctor seat
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
