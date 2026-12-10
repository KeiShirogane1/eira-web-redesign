import { Link } from 'react-router-dom';
import { Award, CheckCircle2 } from 'lucide-react';
import { usePortal } from '../context/PortalContext';

export function CertificatesPage() {
  const { state, showToast } = usePortal();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">My certificates</h1>
        <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
          QR-verifiable EIRA microcredentials and completion records issued to your account.
        </p>
      </div>

      {state.certificates.length === 0 ? (
        <section className="flex flex-col items-center rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-6 py-14 text-center">
          <Award className="h-7 w-7 text-[var(--eira-ink-muted)]" />
          <h2 className="mt-3 font-display text-base font-semibold text-[var(--eira-ink)]">
            No certificates earned yet
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--eira-ink-muted)]">
            Pass a proctored EIRA certification exam (70% minimum) to receive your downloadable credential and public verification code.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              to="/app/student/certifications"
              className="rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
            >
              Browse certifications
            </Link>
            <Link
              to="/app/student/training-assessment"
              className="rounded-lg border border-[var(--eira-hairline-strong)] px-4 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
            >
              Practice assessments
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {state.certificates.map((cert) => (
            <article
              key={cert.id}
              className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                  <CheckCircle2 className="h-3 w-3" />
                  Verified
                </span>
                <span className="font-mono text-[11px] text-[var(--eira-ink-muted)]">{cert.verifyCode}</span>
              </div>
              <h2 className="mt-3 font-display text-base font-semibold text-[var(--eira-ink)]">{cert.title}</h2>
              <p className="mt-1 text-xs text-[var(--eira-ink-muted)]">
                Issued {cert.issuedAt} · Score {cert.scorePercent}%
              </p>
              <button
                type="button"
                onClick={() => showToast(`Verification code ${cert.verifyCode} copied`)}
                className="mt-4 w-full cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
              >
                Copy verification ID
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
