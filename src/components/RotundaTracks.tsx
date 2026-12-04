import { useMemo, useState } from 'react';
import { Clock, FileQuestion, Search, X } from 'lucide-react';
import { PROGRAMS, type ProgramItem, type ProgramTab } from '../data/eiraData';
import { SafeImage } from './SafeImage';

export interface RotundaTracksProps {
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

export function RotundaTracks({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onSelectProgram,
  enrolledIds,
}: RotundaTracksProps) {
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
      id="tracks"
      data-sc-act="flow"
      className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-16 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Slide 03 Header */}
        <div data-sc-in className="max-w-2xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
            03 / Certifications &amp; Programs
          </span>
          <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
            Four ways to grow with EIRA
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
            Select a certification, hands-on training track, ECT board review module, or eROBOLUTION
            qualifying round to inspect exam specs and enroll.
          </p>
        </div>

        {/* Aligned Category Tabs + Search Input */}
        <div className="mt-8 flex flex-col gap-3 border-b border-[var(--sc-hairline)] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap gap-2"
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
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-4 text-sm font-medium transition-colors duration-150 sm:min-h-0 sm:h-10 ${
                    active
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'border border-[var(--sc-hairline)] bg-[var(--sc-surface)] text-[var(--sc-ink-soft)] hover:border-[var(--sc-hairline-strong)] hover:bg-[var(--sc-raised)] hover:text-[var(--sc-ink)]'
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

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sc-ink-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search programs"
              aria-label="Search programs"
              className="min-h-[44px] w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] pl-10 pr-10 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:min-h-0 sm:h-10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        {/* Program Grid */}
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visiblePrograms.map((program) => {
            const isEnrolled = enrolledIds.includes(program.id);
            return (
              <article
                key={program.id}
                onClick={() => onSelectProgram(program)}
                className="flex cursor-pointer flex-col justify-between overflow-hidden rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)]"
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
                      <span className="truncate text-[var(--sc-ink-muted)]">{program.category}</span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--sc-ink-muted)]">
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

                <div className="flex items-center justify-between gap-3 border-t border-[var(--sc-hairline)] bg-[var(--sc-raised)]/45 px-5 py-3.5">
                  <div className="tabular-nums">
                    <span
                      className={`font-mono text-sm font-medium ${
                        program.isFree ? 'text-[#3fa876]' : 'text-[var(--sc-ink)]'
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
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProgram(program);
                    }}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-3.5 text-xs font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:min-h-0 sm:h-9"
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
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[var(--sc-accent)] px-5 text-xs font-medium text-[var(--sc-accent-ink)] sm:min-h-0 sm:h-9"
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
              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-5 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:bg-[var(--sc-raised)] sm:min-h-0 sm:h-10"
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
