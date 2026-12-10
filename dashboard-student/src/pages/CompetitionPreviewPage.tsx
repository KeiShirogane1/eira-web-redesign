import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Info, ShieldAlert, Video } from 'lucide-react';
import { COMPETITIONS } from '../data/eiraCatalog';
import { SampleExamRunner } from '../components/SampleExamRunner';

export function CompetitionPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const comp = COMPETITIONS.find((c) => c.id === id);

  if (!comp) {
    return (
      <div className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-6">
        <p className="text-sm font-semibold text-[var(--eira-ink)]">Competition round not found</p>
        <Link
          to="/app/student/competition"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-blue)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Competition
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/student/competition"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Competition
        </Link>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-[var(--eira-blue-soft)] px-2 py-0.5 text-xs font-medium text-[var(--eira-blue)]">
            Timed round
          </span>
          <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-xs text-[var(--eira-ink-soft)]">
            {comp.gradeBand}
          </span>
        </div>
      </div>

      <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-[28px]">{comp.title}</h1>

      <section className="grid grid-cols-3 divide-x divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {[
          { label: 'Questions', value: String(comp.questionsCount) },
          { label: 'Duration', value: `${comp.durationMin} min` },
          { label: 'Passing benchmark', value: `${comp.passingScore}%` },
        ].map((tile) => (
          <div key={tile.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{tile.label}</p>
            <p className="tabular-nums mt-1 font-mono text-lg font-semibold text-[var(--eira-ink)]">{tile.value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:col-span-7">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Round coverage</h2>
            <ul className="mt-3 divide-y divide-[var(--eira-hairline)]">
              {comp.coverage.map((c) => (
                <li key={c.name} className="flex items-start justify-between gap-4 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-[var(--eira-ink)]">{c.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">{c.summary}</p>
                  </div>
                  <span className="tabular-nums shrink-0 font-mono text-xs font-semibold text-[var(--eira-ink)]">
                    {c.weight}%
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-3.5 text-xs text-[var(--eira-ink-soft)]">
            <Video className="mt-0.5 h-4 w-4 shrink-0 text-[var(--eira-blue)]" />
            <p>{comp.proctoringNote}</p>
          </div>
        </section>

        {/* Honest Eligibility Card (fixes live site's misleading "Attempt limit reached" bug) */}
        <section className="space-y-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Eligibility status</h2>
            <span className="rounded bg-[var(--eira-warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-warn)]">
              Not assigned
            </span>
          </div>

          <dl className="space-y-2 border-t border-[var(--eira-hairline)] pt-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-[var(--eira-ink-muted)]">Participant roster</dt>
              <dd className="font-medium text-[var(--eira-ink)]">Not on participants list</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--eira-ink-muted)]">Official attempts</dt>
              <dd className="tabular-nums font-mono text-[var(--eira-ink)]">0 used of {comp.maxAttempts}</dd>
            </div>
          </dl>

          <div className="flex items-start gap-2 rounded-lg bg-[var(--eira-warn-soft)] px-3 py-2.5 text-xs text-[var(--eira-warn)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Official round entry is locked until your school coordinator or EIRA administrator adds your account to the participant roster.
            </p>
          </div>

          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-raised)]/60 px-4 py-2 text-xs font-semibold text-[var(--eira-ink-muted)]"
          >
            Start official round (roster required)
          </button>

          <div className="flex items-start gap-2 text-xs text-[var(--eira-ink-muted)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>You can still practice with the 4-question sample round below.</p>
          </div>
        </section>
      </div>

      <SampleExamRunner
        targetId={comp.id}
        targetName={comp.title}
        passingScore={comp.passingScore}
        questions={comp.sampleQuestions}
      />
    </div>
  );
}
