import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, FileQuestion, KeyRound, Search } from 'lucide-react';
import { TEACHER_CERTIFICATIONS } from '../data/teacherCatalog';
import { formatPHP } from '../services/teacherApi';
import { TrackSchematic } from '../components/EiraBrandMark';
import { useTeacher } from '../context/TeacherContext';

function trackVariant(track: string) {
  if (track.includes('Robotics')) return 'robotics' as const;
  if (track.includes('AI')) return 'ai' as const;
  if (track.includes('Electronics')) return 'electronics' as const;
  if (track.includes('Automation')) return 'automation' as const;
  return 'web' as const;
}

export function TeacherCertificationsPage() {
  const [query, setQuery] = useState('');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TEACHER_CERTIFICATIONS.filter((cert) => {
      if (priceFilter === 'free' && cert.price > 0) return false;
      if (priceFilter === 'paid' && cert.price === 0) return false;
      if (!q) return true;
      return cert.title.toLowerCase().includes(q) || cert.track.toLowerCase().includes(q);
    });
  }, [query, priceFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Certifications</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Browse faculty and student certification tracks, rules, and exam requirements.
          </p>
        </div>
        <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
          {filtered.length} of {TEACHER_CERTIFICATIONS.length} active
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter certifications..."
            className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-2 pl-9 pr-3 text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'free', label: 'Free seat' },
              { id: 'paid', label: 'Paid exam' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPriceFilter(f.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                priceFilter === f.id
                  ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                  : 'border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((cert) => (
          <article
            key={cert.id}
            className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]"
          >
            <TrackSchematic label={cert.track} variant={trackVariant(cert.track)} />
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                  Active
                </span>
                <span className="text-[11px] text-[var(--eira-ink-muted)]">{cert.level}</span>
              </div>
              <h2 className="mt-2.5 font-display text-base font-semibold text-[var(--eira-ink)]">{cert.title}</h2>
              <div className="tabular-nums mt-3 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                <span className="inline-flex items-center gap-1">
                  <FileQuestion className="h-3.5 w-3.5" />
                  {cert.questionsCount} questions
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {cert.durationMin} min
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-[var(--eira-hairline)] pt-3.5">
                <span className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                  {formatPHP(cert.price)}
                </span>
                <Link
                  to={`/app/certifications/${cert.id}`}
                  className="rounded-lg bg-[var(--eira-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                >
                  View details
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function CertificationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useTeacher();
  const [code, setCode] = useState('');

  const cert = TEACHER_CERTIFICATIONS.find((c) => c.id === id);

  if (!cert) {
    return (
      <div className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-6">
        <p className="text-sm font-semibold text-[var(--eira-ink)]">Certification not found</p>
        <Link
          to="/app/teacher/certifications"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-blue)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Certifications
        </Link>
      </div>
    );
  }

  const handleCode = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    showToast(`Access code ${code.trim().toUpperCase()} verified (local preview)`);
    setCode('');
  };

  return (
    <div className="space-y-6">
      <Link
        to="/app/teacher/certifications"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)] hover:text-[var(--eira-ink)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Certifications
      </Link>

      <div>
        <p className="text-xs font-medium text-[var(--eira-blue)]">{cert.provider}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-[28px]">
          {cert.title}
        </h1>
      </div>

      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Questions', value: String(cert.questionsCount) },
          { label: 'Duration', value: `${cert.durationMin} min` },
          { label: 'Passing score', value: `${cert.passingScore}%` },
          { label: 'Validity', value: `${cert.validMonths} mo` },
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
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Overview</h2>
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-[var(--eira-ink-soft)]">{cert.about}</p>
          </div>
          <div className="border-t border-[var(--eira-hairline)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--eira-ink)]">Exam rules</h3>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--eira-ink-soft)]">
              {cert.rules.map((r) => (
                <li key={r} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--eira-blue)]" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Exam status</h2>
            <span className="rounded bg-[var(--eira-warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-warn)]">
              Code needed
            </span>
          </div>
          <dl className="space-y-2 border-t border-[var(--eira-hairline)] pt-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-[var(--eira-ink-muted)]">Attempts</dt>
              <dd className="tabular-nums font-mono text-[var(--eira-ink)]">0 used of {cert.maxAttempts}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--eira-ink-muted)]">Proctoring</dt>
              <dd className="text-[var(--eira-ink)]">{cert.proctoringRequired ? 'Required' : 'Optional'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--eira-ink-muted)]">Fee</dt>
              <dd className="tabular-nums font-mono font-semibold text-[var(--eira-ink)]">{formatPHP(cert.price)}</dd>
            </div>
          </dl>

          <form onSubmit={handleCode} className="space-y-2 border-t border-[var(--eira-hairline)] pt-3">
            <label htmlFor="t-cert-code" className="flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink-soft)]">
              <KeyRound className="h-3.5 w-3.5" />
              Enter access code
            </label>
            <div className="flex gap-2">
              <input
                id="t-cert-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="EIRA-FAC-2026"
                className="min-w-0 flex-1 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-xs text-[var(--eira-ink)]"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
              >
                Apply
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
