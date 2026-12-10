import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, FileQuestion, Search } from 'lucide-react';
import { CERTIFICATIONS } from '../data/eiraCatalog';
import { formatPHP } from '../services/eiraApi';
import { TrackSchematic } from '../components/EiraBrandMark';
import { usePortal } from '../context/PortalContext';

type PriceFilter = 'all' | 'free' | 'paid';

function trackVariant(track: string) {
  if (track.includes('Robotics')) return 'robotics' as const;
  if (track.includes('AI')) return 'ai' as const;
  if (track.includes('Electronics')) return 'electronics' as const;
  if (track.includes('Automation')) return 'automation' as const;
  return 'web' as const;
}

export function CertificationsPage() {
  const { state } = usePortal();
  const [query, setQuery] = useState('');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CERTIFICATIONS.filter((cert) => {
      if (priceFilter === 'free' && cert.price > 0) return false;
      if (priceFilter === 'paid' && cert.price === 0) return false;
      if (!q) return true;
      return (
        cert.title.toLowerCase().includes(q) ||
        cert.track.toLowerCase().includes(q) ||
        cert.level.toLowerCase().includes(q)
      );
    });
  }, [query, priceFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Certifications</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Browse proctored EIRA certification programs, preview exam coverage, and try sample questions.
          </p>
        </div>
        <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
          {filtered.length} of {CERTIFICATIONS.length} active
        </span>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by title or discipline..."
            className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] py-2 pl-9 pr-3 text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All programs' },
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

      {/* Catalog Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-6 py-10 text-center text-sm text-[var(--eira-ink-muted)]">
          No certification matches &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((cert) => {
            const hasCode = state.accessCodes.some((c) => c.certificationId === cert.id && c.status === 'active');
            return (
              <article
                key={cert.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] transition-colors hover:border-[var(--eira-hairline-strong)]"
              >
                <TrackSchematic label={cert.track} variant={trackVariant(cert.track)} />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                      {cert.status}
                    </span>
                    <span className="text-[11px] text-[var(--eira-ink-muted)]">{cert.level}</span>
                  </div>

                  <h2 className="mt-2.5 font-display text-base font-semibold leading-snug text-[var(--eira-ink)]">
                    {cert.title}
                  </h2>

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
                    <div>
                      <p className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                        {formatPHP(cert.price)}
                      </p>
                      {hasCode && (
                        <p className="text-[11px] font-medium text-[var(--eira-success)]">Access code active</p>
                      )}
                    </div>
                    <Link
                      to={`/preview/certification/${cert.id}`}
                      className="rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
                    >
                      View details
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
