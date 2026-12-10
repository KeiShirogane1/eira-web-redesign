import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, KeyRound, Lock, RefreshCw } from 'lucide-react';
import { CERTIFICATIONS, TRAINING_ASSESSMENTS } from '../data/eiraCatalog';
import { formatPHP } from '../services/eiraApi';
import { usePortal } from '../context/PortalContext';
import { SampleExamRunner } from '../components/SampleExamRunner';

type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest';

export function CertificationPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isTrainingSource = searchParams.get('source') === 'training';

  const { state, redeemAccessCode, requestAssessmentAccess, showToast } = usePortal();
  const [codeInput, setCodeInput] = useState('');
  const [codeMessage, setCodeMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const cert = CERTIFICATIONS.find((c) => c.id === id);
  const assessment = TRAINING_ASSESSMENTS.find((a) => a.id === id);

  const item = cert
    ? {
        id: cert.id,
        kind: 'certification' as const,
        title: cert.title,
        badge: 'Certification preview',
        questionsCount: cert.questionsCount,
        durationMin: cert.durationMin,
        passingScore: cert.passingScore,
        priceLabel: formatPHP(cert.price),
        about: cert.about,
        examFormat: cert.examFormat,
        whoItsFor: cert.whoItsFor,
        whatYouGain: cert.whatYouGain,
        coverage: cert.coverage,
        resources: cert.resources,
        sampleQuestions: cert.sampleQuestions,
        maxAttempts: cert.maxAttempts,
      }
    : assessment
      ? {
          id: assessment.id,
          kind: 'assessment' as const,
          title: assessment.title,
          badge: 'Training assessment',
          questionsCount: assessment.questionsCount,
          durationMin: assessment.durationMin,
          passingScore: 70,
          priceLabel: 'Free practice',
          about: assessment.about,
          examFormat: `${assessment.questionsCount} practice items in ${assessment.durationMin} minutes. Unlimited attempts once granted; no certificate issued.`,
          whoItsFor: 'Students preparing for EIRA certification or CompTIA readiness benchmarks.',
          whatYouGain: 'Instant score diagnostics to pinpoint weak domains before booking an official exam.',
          coverage: assessment.coverage,
          resources: [{ title: 'Practice Assessment Guidelines', type: 'Checklist' as const, size: '210 KB' }],
          sampleQuestions: assessment.sampleQuestions,
          maxAttempts: null,
        }
      : null;

  const activeCode = useMemo(
    () => state.accessCodes.find((c) => c.certificationId === id && c.status === 'active'),
    [state.accessCodes, id]
  );

  const isRequested = id ? state.requestedAssessmentIds.includes(id) : false;

  const myResults = useMemo(() => {
    const list = state.examResults.filter((r) => r.targetId === id);
    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return b.submittedAt.localeCompare(a.submittedAt);
      if (sortBy === 'oldest') return a.submittedAt.localeCompare(b.submittedAt);
      if (sortBy === 'highest') return b.scorePercent - a.scorePercent;
      return a.scorePercent - b.scorePercent;
    });
  }, [state.examResults, id, sortBy]);

  if (!item) {
    return (
      <div className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-6">
        <p className="text-sm font-semibold text-[var(--eira-ink)]">Program not found</p>
        <Link
          to="/app/student/certifications"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-blue)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Certifications
        </Link>
      </div>
    );
  }

  const handleCodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = redeemAccessCode(codeInput, item.id);
    setCodeMessage({ ok: res.ok, text: res.message });
    if (res.ok) setCodeInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isTrainingSource || item.kind === 'assessment' ? '/app/student/training-assessment' : '/app/student/certifications'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {isTrainingSource || item.kind === 'assessment' ? 'Training' : 'Certifications'}
        </Link>
        <span className="rounded bg-[var(--eira-blue-soft)] px-2.5 py-1 text-xs font-medium text-[var(--eira-blue)]">
          {item.badge}
        </span>
      </div>

      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-[28px]">
          {item.title}
        </h1>
      </div>

      {/* Unified 4-metric spec strip */}
      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Questions', value: String(item.questionsCount) },
          { label: 'Duration', value: `${item.durationMin} min` },
          { label: 'Passing score', value: `${item.passingScore}%` },
          { label: 'Fee', value: item.priceLabel },
        ].map((tile) => (
          <div key={tile.label} className="px-5 py-3.5">
            <p className="text-xs text-[var(--eira-ink-muted)]">{tile.label}</p>
            <p className="tabular-nums mt-1 font-mono text-lg font-semibold text-[var(--eira-ink)]">{tile.value}</p>
          </div>
        ))}
      </section>

      {/* Balanced 7 / 5 Grid (eliminates the live site's left-column whitespace void) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">About this program</h2>
              <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-[var(--eira-ink-soft)]">{item.about}</p>
            </div>

            <div className="border-t border-[var(--eira-hairline)] pt-4">
              <h3 className="text-xs font-semibold text-[var(--eira-ink)]">What the exam covers</h3>
              {/* Stacked proportional weight bar */}
              <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-[var(--eira-raised)]">
                {item.coverage.map((c, idx) => (
                  <div
                    key={c.name}
                    style={{ width: `${c.weight}%` }}
                    className={
                      idx === 0
                        ? 'bg-[var(--eira-blue)]'
                        : idx === 1
                          ? 'bg-[var(--eira-accent)]'
                          : 'bg-[var(--eira-success)]'
                    }
                    title={`${c.name}: ${c.weight}%`}
                  />
                ))}
              </div>
              <ul className="mt-3 divide-y divide-[var(--eira-hairline)]">
                {item.coverage.map((c) => (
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

            <div className="grid gap-4 border-t border-[var(--eira-hairline)] pt-4 sm:grid-cols-2">
              <div>
                <h3 className="text-xs font-semibold text-[var(--eira-ink)]">Exam format</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--eira-ink-muted)]">{item.examFormat}</p>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-[var(--eira-ink)]">Who it&apos;s for</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--eira-ink-muted)]">{item.whoItsFor}</p>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-5 lg:col-span-5">
          {/* Exam Status & Access Card */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Exam status</h2>
              {item.kind === 'certification' ? (
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    activeCode
                      ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                      : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                  }`}
                >
                  {activeCode ? 'Ready to start' : 'Code needed'}
                </span>
              ) : (
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    assessment?.accessState === 'open'
                      ? 'bg-[var(--eira-success-soft)] text-[var(--eira-success)]'
                      : 'bg-[var(--eira-warn-soft)] text-[var(--eira-warn)]'
                  }`}
                >
                  {assessment?.accessState === 'open'
                    ? 'Open practice'
                    : isRequested
                      ? 'Access requested'
                      : 'Access required'}
                </span>
              )}
            </div>

            <dl className="mt-3 space-y-2 border-t border-[var(--eira-hairline)] pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--eira-ink-muted)]">Attempts</dt>
                <dd className="tabular-nums font-mono text-[var(--eira-ink)]">
                  {item.maxAttempts ? `0 used of ${item.maxAttempts}` : 'Unlimited'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--eira-ink-muted)]">Outcome</dt>
                <dd className="text-right text-[var(--eira-ink-soft)]">
                  {item.kind === 'certification' ? 'QR-verifiable certificate' : 'Practice only (no certificate)'}
                </dd>
              </div>
            </dl>

            {item.kind === 'certification' ? (
              activeCode ? (
                <div className="mt-4 space-y-2">
                  <div className="flex items-center gap-2 rounded-lg bg-[var(--eira-success-soft)] px-3 py-2 text-xs text-[var(--eira-success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Code <strong className="font-mono">{activeCode.code}</strong> active
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => showToast('Official proctored exam launcher requires live Supabase session')}
                    className="w-full cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                  >
                    Launch proctored exam
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCodeSubmit} className="mt-4 space-y-2">
                  <label htmlFor="cert-code-input" className="flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)]">
                    <KeyRound className="h-3.5 w-3.5" />
                    Enter access code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="cert-code-input"
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="EIRA-CERT-2026"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-xs text-[var(--eira-ink)] focus:border-[var(--eira-blue)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                    >
                      Unlock
                    </button>
                  </div>
                  {codeMessage && (
                    <p className={`text-xs ${codeMessage.ok ? 'text-[var(--eira-success)]' : 'text-[var(--eira-danger)]'}`}>
                      {codeMessage.text}
                    </p>
                  )}
                </form>
              )
            ) : assessment?.accessState === 'open' ? (
              <button
                type="button"
                onClick={() => showToast('Practice bank ready — try the sample questions below')}
                className="mt-4 w-full cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
              >
                Start open practice
              </button>
            ) : (
              <button
                type="button"
                disabled={isRequested}
                onClick={() => requestAssessmentAccess(item.id, item.title)}
                className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-4 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)] disabled:cursor-default disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                {isRequested ? 'Access request pending' : 'Request assessment access'}
              </button>
            )}
          </section>

          {/* My Results */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[var(--eira-ink)]">My results</h2>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Sort exam results"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-md border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2 py-1 text-[11px] text-[var(--eira-ink)]"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="highest">Highest score</option>
                  <option value="lowest">Lowest score</option>
                </select>
                <button
                  type="button"
                  onClick={() => showToast('Results synced')}
                  aria-label="Refresh results"
                  className="cursor-pointer rounded-md border border-[var(--eira-hairline)] p-1 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {myResults.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--eira-ink-muted)]">
                No attempts recorded yet. Complete the sample exam below to log a practice score.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--eira-hairline)]">
                {myResults.map((res) => (
                  <li key={res.id} className="flex items-center justify-between py-2 text-xs">
                    <span className="text-[var(--eira-ink-muted)]">
                      {new Date(res.submittedAt).toLocaleDateString()} · Sample
                    </span>
                    <span
                      className={`tabular-nums font-mono font-semibold ${
                        res.passed ? 'text-[var(--eira-success)]' : 'text-[var(--eira-warn)]'
                      }`}
                    >
                      {res.scorePercent}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Resources */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5">
            <h2 className="font-display text-sm font-semibold text-[var(--eira-ink)]">Study resources</h2>
            <ul className="mt-3 divide-y divide-[var(--eira-hairline)]">
              {item.resources.map((r) => (
                <li key={r.title} className="flex items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--eira-blue)]" />
                    <span className="truncate text-xs font-medium text-[var(--eira-ink)]">{r.title}</span>
                  </span>
                  <span className="tabular-nums shrink-0 font-mono text-[11px] text-[var(--eira-ink-muted)]">
                    {r.size}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Interactive Sample Exam */}
      <SampleExamRunner
        targetId={item.id}
        targetName={item.title}
        passingScore={item.passingScore}
        questions={item.sampleQuestions}
      />
    </div>
  );
}
