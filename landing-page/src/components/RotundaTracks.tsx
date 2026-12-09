import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  FileQuestion,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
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

const TABS: { id: ProgramTab; label: string; shortNote: string; count: number }[] = [
  { id: 'certifications', label: 'Certifications', shortNote: 'Industry & PRC credentials', count: 4 },
  { id: 'training', label: 'Training', shortNote: 'Hands-on hardware labs', count: 3 },
  { id: 'review', label: 'Online Review', shortNote: 'ECT board exam drills', count: 3 },
  { id: 'competitions', label: 'Competitions', shortNote: 'eROBOLUTION qualifiers', count: 20 },
];

export function RotundaTracks({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onSelectProgram,
  enrolledIds,
}: RotundaTracksProps) {
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(false);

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

  useEffect(() => {
    setAtBottom(filtered.length <= 4);
    if (filtered.length === 0) {
      setFeaturedId(null);
      return;
    }
    if (!featuredId || !filtered.some((p) => p.id === featuredId)) {
      setFeaturedId(filtered[0].id);
    }
  }, [filtered, featuredId]);

  const activeProgram =
    filtered.find((p) => p.id === featuredId) ?? filtered[0] ?? null;
  const activeTabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  const activeEnrolled = activeProgram ? enrolledIds.includes(activeProgram.id) : false;

  return (
    <section
      data-sc-act="flow"
      className="cinematic-slide border-b border-[var(--sc-hairline)] bg-transparent py-16 sm:py-24"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Editorial Header */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
              <span>09 / Curriculum &amp; Tracks</span>
              <span className="h-1 w-1 rounded-full bg-[var(--sc-hairline-strong)]" />
              <span className="text-[var(--sc-ink-muted)]">{activeTabMeta.shortNote}</span>
            </div>
            <h2 className="mt-2.5 font-display text-3xl font-medium tracking-[-0.03em] text-[var(--sc-ink)] sm:text-4xl lg:text-[2.6rem] lg:leading-[1.08]">
              Four welcoming pathways to learn and get certified
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
              Choose a pathway below, review exam details and syllabi in the live preview, and
              enroll whenever you&apos;re ready.
            </p>
          </div>

          {/* Integrated Search Input */}
          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sc-ink-muted)]"
              strokeWidth={1.6}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Search ${activeTabMeta.label.toLowerCase()}…`}
              aria-label="Search programs"
              className="min-h-[44px] w-full rounded-xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/85 pl-10 pr-12 text-base text-[var(--sc-ink)] backdrop-blur-md placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:h-11 sm:min-h-0 sm:pr-10 sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[var(--sc-ink-muted)] hover:text-[var(--sc-ink)] sm:right-2 sm:h-8 sm:w-8"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            )}
          </div>
        </div>

        {/* Unified Frosted Track Rail */}
        <div
          role="tablist"
          aria-label="Program offerings"
          className="mt-7 grid grid-cols-2 gap-2 rounded-2xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/80 p-1.5 backdrop-blur-md sm:grid-cols-4"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onTabChange(tab.id);
                }}
                className={`relative flex min-h-[46px] cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-all duration-150 sm:px-3.5 ${
                  active
                    ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)] shadow-[0_8px_20px_-6px_rgba(240,90,26,0.55)]'
                    : 'text-[var(--sc-ink-soft)] hover:bg-[var(--sc-raised)]/80 hover:text-[var(--sc-ink)]'
                }`}
              >
                <span className="truncate text-[13px] font-medium sm:text-sm">{tab.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                    active
                      ? 'bg-black/20 text-white'
                      : 'bg-[var(--sc-raised)] text-[var(--sc-ink-muted)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Master-Detail Editorial Catalog Console (strictly even heights on desktop) */}
        {activeProgram ? (
          <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            {/* LEFT 7 COLS: Featured Program Visual Dossier */}
            <article className="flex flex-col overflow-hidden rounded-2xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 shadow-[var(--sc-e2)] backdrop-blur-md lg:col-span-7 lg:h-[520px]">
              <div className="relative h-52 w-full shrink-0 overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)] sm:h-60">
                <SafeImage
                  src={activeProgram.thumbnail}
                  alt={activeProgram.title}
                  fallbackLabel={activeProgram.title}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070d1b]/90 via-[#070d1b]/25 to-transparent"
                />
                <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-1.5 sm:inset-x-4 sm:top-4">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0b1324]/80 px-2.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-sm sm:px-3">
                      <Sparkles className="h-3 w-3 shrink-0 text-[#F05A1A]" />
                      {activeProgram.category}
                    </span>
                    <span className="rounded-full border border-white/15 bg-[#0b1324]/75 px-2.5 py-1 font-mono text-[11px] text-slate-200 backdrop-blur-sm sm:px-3">
                      {activeProgram.level}
                    </span>
                  </div>

                  {activeEnrolled && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-200 backdrop-blur-sm sm:px-3">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      Enrolled
                    </span>
                  )}
                </div>

                <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                  <h3 className="font-display text-xl font-medium leading-tight tracking-[-0.02em] text-white sm:text-2xl">
                    {activeProgram.title}
                  </h3>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <p className="text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-[15px]">
                  {activeProgram.description}
                </p>

                {/* 3-Column Spec Telemetry Strip */}
                <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-2.5">
                  <div className="rounded-xl border border-[var(--sc-hairline)] bg-[var(--sc-raised)]/55 p-2.5 sm:p-3">
                    <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--sc-ink-muted)] sm:gap-1.5 sm:tracking-[0.12em]">
                      <FileQuestion className="h-3.5 w-3.5 shrink-0 text-[var(--sc-accent)]" />
                      <span className="truncate">Scope</span>
                    </span>
                    <p className="mt-1 truncate font-mono text-xs font-medium text-[var(--sc-ink)] tabular-nums sm:text-sm">
                      {activeProgram.questions} items
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--sc-hairline)] bg-[var(--sc-raised)]/55 p-2.5 sm:p-3">
                    <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--sc-ink-muted)] sm:gap-1.5 sm:tracking-[0.12em]">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--sc-accent)]" />
                      <span className="truncate">Duration</span>
                    </span>
                    <p className="mt-1 truncate font-mono text-xs font-medium text-[var(--sc-ink)] tabular-nums sm:text-sm">
                      {activeProgram.durationMinutes} min
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--sc-hairline)] bg-[var(--sc-raised)]/55 p-2.5 sm:p-3">
                    <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--sc-ink-muted)] sm:gap-1.5 sm:tracking-[0.12em]">
                      <Award className="h-3.5 w-3.5 shrink-0 text-[var(--sc-accent)]" />
                      <span className="truncate">Tuition</span>
                    </span>
                    <p
                      className={`mt-1 truncate font-mono text-xs font-semibold tabular-nums sm:text-sm ${
                        activeProgram.isFree ? 'text-[#3fa876]' : 'text-[var(--sc-ink)]'
                      }`}
                    >
                      {activeProgram.price}
                    </p>
                  </div>
                </div>

                {/* Action Footer pinned cleanly to bottom */}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sc-hairline)] pt-5">
                  <div className="tabular-nums">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--sc-ink-muted)]">
                      Credential &amp; LMS Access
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <span
                        className={`font-display text-xl font-semibold ${
                          activeProgram.isFree ? 'text-[#3fa876]' : 'text-[var(--sc-ink)]'
                        }`}
                      >
                        {activeProgram.price}
                      </span>
                      {activeProgram.originalPrice && (
                        <span className="font-mono text-xs text-[var(--sc-ink-muted)] line-through">
                          {activeProgram.originalPrice}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectProgram(activeProgram)}
                    className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--sc-accent)] px-5 text-sm font-semibold text-[var(--sc-accent-ink)] shadow-[0_10px_24px_-6px_rgba(240,90,26,0.5)] transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 sm:min-h-[44px] sm:w-auto"
                  >
                    <span>{activeEnrolled ? 'Open LMS access' : 'Inspect syllabus & enroll'}</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>

            {/* RIGHT 5 COLS: Frosted Scrollable Program Roster with Bottom Blur Fade */}
            <div className="relative flex max-h-[460px] flex-col overflow-hidden rounded-2xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/85 shadow-[var(--sc-e2)] backdrop-blur-md lg:col-span-5 lg:h-[520px] lg:max-h-none">
              <div className="flex shrink-0 items-center justify-between border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)]/45 px-4 py-3">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--sc-ink)]">
                  {activeTabMeta.label} · {filtered.length}{' '}
                  {filtered.length === 1 ? 'module' : 'modules'}
                </span>
                <span className="font-mono text-[10px] text-[var(--sc-ink-muted)]">
                  {filtered.length > 4 ? 'Scroll to browse' : 'Select to preview'}
                </span>
              </div>

              <div className="relative min-h-0 flex-1">
                <div
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    setAtBottom(el.scrollTop + el.clientHeight >= el.scrollHeight - 16);
                  }}
                  className="eira-roster-scroll h-full space-y-2 overflow-y-auto overscroll-contain p-3 pb-12"
                >
                  {filtered.map((program) => {
                    const isSelected = program.id === activeProgram.id;
                    const isEnrolled = enrolledIds.includes(program.id);
                    return (
                      <button
                        key={program.id}
                        type="button"
                        onClick={() => setFeaturedId(program.id)}
                        onDoubleClick={() => onSelectProgram(program)}
                        className={`group relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-xl border p-2.5 text-left transition-all duration-150 ${
                          isSelected
                            ? 'border-[var(--sc-accent)] bg-[var(--sc-raised)]/90 shadow-[0_6px_18px_-8px_rgba(240,90,26,0.4)]'
                            : 'border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/45 hover:border-[var(--sc-hairline-strong)] hover:bg-[var(--sc-raised)]/55'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2 left-0 w-1 rounded-r-full transition-opacity ${
                            isSelected ? 'bg-[var(--sc-accent)] opacity-100' : 'opacity-0'
                          }`}
                        />

                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--sc-hairline)] bg-[var(--sc-raised)] sm:h-13 sm:w-18">
                          <SafeImage
                            src={program.thumbnail}
                            alt={program.title}
                            fallbackLabel={program.title}
                            className="h-full w-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--sc-ink-muted)]">
                              {program.category}
                            </span>
                            <span
                              className={`shrink-0 font-mono text-[11px] font-medium tabular-nums ${
                                program.isFree ? 'text-[#3fa876]' : 'text-[var(--sc-ink)]'
                              }`}
                            >
                              {isEnrolled ? 'Enrolled' : program.price}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate font-display text-sm font-medium text-[var(--sc-ink)]">
                            {program.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2.5 font-mono text-[10px] text-[var(--sc-ink-muted)] tabular-nums">
                            <span>{program.questions} Qs</span>
                            <span>{program.durationMinutes} min</span>
                            <span className="truncate">{program.level}</span>
                          </div>
                        </div>

                        <ArrowUpRight
                          className={`h-4 w-4 shrink-0 transition-transform ${
                            isSelected
                              ? 'text-[var(--sc-accent)] translate-x-0.5 -translate-y-0.5'
                              : 'text-[var(--sc-ink-muted)] group-hover:text-[var(--sc-ink)]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Aesthetic Bottom Blur + Gradient Fade Scrim */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--sc-surface)] via-[var(--sc-surface)]/80 to-transparent backdrop-blur-[2px] transition-opacity duration-200 ${
                    atBottom ? 'opacity-0' : 'opacity-100'
                  }`}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/85 p-10 text-center backdrop-blur-md">
            <p className="text-sm text-[var(--sc-ink-soft)]">
              No programs found in {activeTabMeta.label} for “{searchQuery}”.
            </p>
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[var(--sc-accent)] px-5 text-xs font-semibold text-[var(--sc-accent-ink)]"
            >
              Reset search
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
