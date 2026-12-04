import { useMemo, useState } from 'react';
import { Clock, FileQuestion, Search, X } from 'lucide-react';
import { PROGRAMS, type ProgramItem, type ProgramTab } from '../data/eiraData';
import { SafeImage } from './SafeImage';

interface ProgramCatalogProps {
  activeTab: ProgramTab;
  onTabChange: (tab: ProgramTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectProgram: (program: ProgramItem) => void;
  enrolledIds: string[];
}

const TABS: { id: ProgramTab; label: string; count: number }[] = [
  { id: 'certifications', label: 'Certifications', count: 4 },
  { id: 'training', label: 'Training', count: 3 },
  { id: 'review', label: 'Online Review', count: 3 },
  { id: 'competitions', label: 'Competitions', count: 20 },
];

export function ProgramCatalog({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onSelectProgram,
  enrolledIds,
}: ProgramCatalogProps) {
  const [showAllCompetitions, setShowAllCompetitions] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PROGRAMS.filter(
      (item) =>
        item.tab === activeTab &&
        (!q ||
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.level.toLowerCase().includes(q)),
    );
  }, [activeTab, searchQuery]);

  const visiblePrograms =
    activeTab === 'competitions' && !showAllCompetitions && !searchQuery.trim()
      ? filtered.slice(0, 6)
      : filtered;

  return (
    <section
      id="courses"
      data-sc-act="flow"
      className="border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-20 sm:py-28 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          data-sc-in
          data-sc-stagger="50"
          className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"
        >
          <div>
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
              05 / Programs
            </span>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
              Four ways to grow with EIRA
            </h2>
            <p className="mt-3 max-w-2xl text-base text-[var(--sc-ink-soft)]">
              Select a certification, hands-on training track, ECT board review module, or
              eROBOLUTION round to inspect exam specs and enroll.
            </p>
          </div>

          <div className="relative w-full lg:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sc-ink-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search"
              aria-label="Search programs"
              className="h-10 w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] pl-9 pr-9 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        {/* Category Tabs */}
        <div
          className="mt-8 flex flex-wrap gap-2 border-b border-[var(--sc-hairline)] pb-4"
          role="tablist"
          aria-label="Program offerings"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex h-9 items-center gap-2 rounded-[8px] px-3.5 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                    : 'bg-[var(--sc-surface)] text-[var(--sc-ink-soft)] hover:bg-[var(--sc-raised)] hover:text-[var(--sc-ink)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-[var(--sc-accent-ink)]/85' : 'text-[var(--sc-ink-muted)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Program Grid */}
        <div
          data-sc-in
          data-sc-stagger="50"
          className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          {visiblePrograms.map((program) => {
            const isEnrolled = enrolledIds.includes(program.id);
            return (
              <article
                key={program.id}
                data-sc-tilt="4"
                className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] shadow-[var(--sc-e1)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)]"
              >
                <div>
                  <div className="relative h-44 w-full overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)]">
                    <SafeImage
                      src={program.thumbnail}
                      alt={program.title}
                      fallbackLabel={program.title}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--sc-ink-muted)]">{program.category}</span>
                      <span className="text-[var(--sc-ink-muted)]">
                        {isEnrolled ? 'Enrolled' : program.level}
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-medium leading-snug text-[var(--sc-ink)]">
                      {program.title}
                    </h3>
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      {program.description}
                    </p>

                    <div className="mt-4 flex items-center gap-4 font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <FileQuestion className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {program.questions} questions
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {program.durationMinutes} min
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--sc-hairline)] bg-[var(--sc-raised)]/50 px-5 py-3.5">
                  <div className="tabular-nums">
                    <span
                      className={`font-mono text-sm font-medium ${
                        program.isFree ? 'text-[#4cc38a]' : 'text-[var(--sc-ink)]'
                      }`}
                    >
                      {program.price}
                    </span>
                    {program.originalPrice && (
                      <span className="ml-2 font-mono text-xs text-[var(--sc-ink-muted)] line-through">
                        {program.originalPrice}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectProgram(program)}
                    className="h-8 rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-3 text-xs font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] active:scale-[0.98]"
                  >
                    {isEnrolled ? 'Open access' : 'View details'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <div className="mt-8 rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-10 text-center">
            <p className="text-sm text-[var(--sc-ink-soft)]">
              No programs found in this tab for “{searchQuery}”.
            </p>
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="mt-3 h-9 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)]"
            >
              Reset search
            </button>
          </div>
        )}

        {activeTab === 'competitions' && !searchQuery.trim() && filtered.length > 6 && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setShowAllCompetitions((prev) => !prev)}
              className="h-10 rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-5 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:bg-[var(--sc-raised)]"
            >
              {showAllCompetitions
                ? 'Show fewer competition rounds'
                : `Show all ${filtered.length} eROBOLUTION rounds`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
