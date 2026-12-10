import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, FileQuestion, Search } from 'lucide-react';
import { COMPETITIONS } from '../data/eiraCatalog';
import type { CompetitionSubject } from '../types/eira';
import { TrackSchematic } from '../components/EiraBrandMark';

const SUBJECT_FILTERS: ('All' | CompetitionSubject)[] = [
  'All',
  'Biology',
  'Chemistry',
  'Mathematics',
  'Physics',
];

const CATEGORY_FILTERS = ['All', 'C1', 'C2', 'C3', 'C4', 'C5'] as const;

function subjectVariant(subject: CompetitionSubject) {
  if (subject === 'Biology') return 'bio' as const;
  if (subject === 'Chemistry') return 'chem' as const;
  if (subject === 'Mathematics') return 'math' as const;
  return 'physics' as const;
}

export function CompetitionPage() {
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState<'All' | CompetitionSubject>('All');
  const [category, setCategory] = useState<(typeof CATEGORY_FILTERS)[number]>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COMPETITIONS.filter((c) => {
      if (subject !== 'All' && c.subject !== subject) return false;
      if (category !== 'All' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.gradeBand.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q)
      );
    });
  }, [query, subject, category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Competition</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Browse eROBOLUTION STEM rounds by subject and grade bracket. Assigned participants can enter live proctored rounds.
          </p>
        </div>
        <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
          {filtered.length} of {COMPETITIONS.length} rounds
        </span>
      </div>

      {/* Search + Subject + Category Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {SUBJECT_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSubject(s)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                subject === s
                  ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                  : 'text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by grade category"
            value={category}
            onChange={(e) => setCategory(e.target.value as (typeof CATEGORY_FILTERS)[number])}
            className="rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-2.5 py-1.5 text-xs text-[var(--eira-ink)]"
          >
            {CATEGORY_FILTERS.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All brackets (C1–C5)' : `Bracket ${c}`}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--eira-ink-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rounds..."
              className="w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 py-1.5 pl-8 pr-3 text-xs text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:border-[var(--eira-blue)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((comp) => (
          <article
            key={comp.id}
            className="flex flex-col overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] transition-colors hover:border-[var(--eira-hairline-strong)]"
          >
            <TrackSchematic label={`${comp.subject} · ${comp.gradeBand}`} variant={subjectVariant(comp.subject)} />
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                  {comp.status}
                </span>
                <span className="font-mono text-[11px] text-[var(--eira-ink-muted)]">{comp.category}</span>
              </div>

              <h2 className="mt-2 font-display text-base font-semibold text-[var(--eira-ink)]">{comp.title}</h2>

              <div className="tabular-nums mt-2.5 flex items-center gap-4 text-xs text-[var(--eira-ink-muted)]">
                <span className="inline-flex items-center gap-1">
                  <FileQuestion className="h-3.5 w-3.5" />
                  {comp.questionsCount} questions
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {comp.durationMin} min
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--eira-hairline)] pt-3.5">
                <span className="text-[11.5px] text-[var(--eira-ink-muted)]">
                  {comp.isAssignedParticipant ? 'Participant assigned' : 'Roster assignment required'}
                </span>
                <Link
                  to={`/preview/competition/${comp.id}`}
                  className="rounded-lg bg-[var(--eira-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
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
