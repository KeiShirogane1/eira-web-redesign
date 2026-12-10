import { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { SampleQuestion } from '../types/eira';
import { usePortal } from '../context/PortalContext';

export function SampleExamRunner({
  targetId,
  targetName,
  passingScore,
  questions,
}: {
  targetId: string;
  targetName: string;
  passingScore: number;
  questions: SampleQuestion[];
}) {
  const { recordExamAttempt, showToast } = usePortal();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const answeredCount = Object.keys(answers).length;
  const correctCount = questions.reduce(
    (acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const scorePercent = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
  const passed = scorePercent >= passingScore;

  const handleGrade = () => {
    setSubmitted(true);
    recordExamAttempt({
      targetId,
      targetName,
      kind: 'sample_exam',
      scorePercent,
      passed,
      durationUsedMin: Math.max(1, questions.length),
    });
    showToast(`Sample graded: ${scorePercent}% (${correctCount}/${questions.length})`);
  };

  const handleReset = () => {
    setAnswers({});
    setSubmitted(false);
  };

  return (
    <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--eira-hairline)] px-5 py-3.5">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Sample exam</h2>
          <p className="text-xs text-[var(--eira-ink-muted)]">
            {questions.length} representative questions · graded locally and logged to My Grades
          </p>
        </div>
        {submitted && (
          <div className="flex items-center gap-2">
            <span
              className={`tabular-nums rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
                passed
                  ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                  : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
              }`}
            >
              {scorePercent}% ({correctCount}/{questions.length})
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--eira-hairline-strong)] px-2.5 py-1 text-xs font-medium text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}
      </div>

      <div className="divide-y divide-[var(--eira-hairline)]">
        {questions.map((q, qIdx) => {
          const picked = answers[q.id];
          return (
            <div key={q.id} className="px-5 py-4">
              <p className="text-sm font-medium text-[var(--eira-ink)]">
                <span className="mr-2 font-mono text-xs text-[var(--eira-ink-muted)]">
                  Q{qIdx + 1}.
                </span>
                {q.prompt}
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.choices.map((choice, cIdx) => {
                  const isSelected = picked === cIdx;
                  const isCorrect = submitted && cIdx === q.correctIndex;
                  const isWrongSelected = submitted && isSelected && cIdx !== q.correctIndex;

                  return (
                    <button
                      key={choice}
                      type="button"
                      disabled={submitted}
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: cIdx }))}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-default ${
                        isCorrect
                          ? 'border-[var(--eira-success)] bg-[var(--eira-success-soft)] text-[var(--eira-ink)]'
                          : isWrongSelected
                            ? 'border-[var(--eira-danger)] bg-[var(--eira-danger)]/10 text-[var(--eira-ink)]'
                            : isSelected
                              ? 'border-[var(--eira-blue)] bg-[var(--eira-blue-soft)] text-[var(--eira-ink)]'
                              : 'border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 text-[var(--eira-ink-soft)] hover:border-[var(--eira-hairline-strong)]'
                      }`}
                    >
                      <span className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--eira-ink-muted)]">
                        {String.fromCharCode(65 + cIdx)}
                      </span>
                      <span className="flex-1">{choice}</span>
                      {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--eira-success)]" />}
                      {isWrongSelected && <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--eira-danger)]" />}
                    </button>
                  );
                })}
              </div>
              {submitted && (
                <p className="mt-2.5 text-xs text-[var(--eira-ink-muted)]">{q.explanation}</p>
              )}
            </div>
          );
        })}
      </div>

      {!submitted && (
        <div className="flex items-center justify-between border-t border-[var(--eira-hairline)] px-5 py-3">
          <span className="tabular-nums text-xs text-[var(--eira-ink-muted)]">
            {answeredCount} of {questions.length} answered
          </span>
          <button
            type="button"
            disabled={answeredCount < questions.length}
            onClick={handleGrade}
            className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Check sample answers
          </button>
        </div>
      )}
    </section>
  );
}
