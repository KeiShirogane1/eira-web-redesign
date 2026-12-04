import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Bell, Cpu, Trophy } from 'lucide-react';
import { CATEGORIES, ECOSYSTEM_NODES, type ProgramTab } from '../data/eiraData';
import { SafeImage } from './SafeImage';

interface CategoriesAndEcosystemProps {
  onFilterCategory: (tab: ProgramTab, query: string) => void;
  onNotifyIot: () => void;
}

export function CategoriesAndEcosystem({
  onFilterCategory,
  onNotifyIot,
}: CategoriesAndEcosystemProps) {
  const [activeNodeId, setActiveNodeId] = useState(ECOSYSTEM_NODES[0].id);
  const activeNode = ECOSYSTEM_NODES.find((n) => n.id === activeNodeId) ?? ECOSYSTEM_NODES[0];

  return (
    <>
      {/* Slide 06: Lateral scroll-craft PAN rail for Choose your field (un-snapped) */}
      <section
        id="fields"
        data-sc-act="pan"
        data-sc-span="2.8"
        className="border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]"
      >
        <div
          data-sc-stage
          className="flex flex-col justify-center py-16 md:py-10"
        >
          <div className="mx-auto mb-8 flex w-full max-w-7xl flex-col gap-4 px-4 sm:px-6 md:flex-row md:items-end md:justify-between lg:px-8">
            <div>
              <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
                06 / Fields
              </span>
              <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
                Choose your field
              </h2>
              <p className="mt-2 max-w-xl text-base text-[var(--sc-ink-soft)]">
                Scroll to move across EIRA’s six technical tracks. Click any field to filter the
                program catalog.
              </p>
            </div>

            {/* Live desktop rail progress indicator driven by --sc-p */}
            <div className="hidden items-center gap-3 md:flex" aria-hidden="true">
              <span className="font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                01 / 0{CATEGORIES.length}
              </span>
              <div className="h-[2px] w-28 overflow-hidden rounded-full bg-[var(--sc-hairline-strong)]">
                <div className="sc-pan-progress-fill h-full w-full bg-[var(--sc-accent)]" />
              </div>
            </div>
          </div>

          <div className="sc-pan-viewport relative w-full">
            <div
              data-sc-pan="0.06"
              className="items-stretch gap-5 pl-[max(1rem,calc((100vw-80rem)/2+2rem))] pr-8 sm:pr-14"
            >
              {CATEGORIES.map((cat, idx) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    cat.comingSoon
                      ? onNotifyIot()
                      : onFilterCategory(cat.targetTab, cat.filterQuery)
                  }
                  className="flex w-[19rem] shrink-0 flex-col overflow-hidden rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] text-left shadow-[var(--sc-e2)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] sm:w-[23rem]"
                >
                  <div className="relative h-52 w-full overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)]">
                    <SafeImage
                      src={cat.image}
                      alt={cat.name}
                      fallbackLabel={cat.name}
                      className="h-full w-full object-cover"
                    />
                    <span className="pointer-events-none absolute left-3 top-3 rounded-[6px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/85 px-2 py-0.5 font-mono text-[11px] text-[var(--sc-ink-soft)] tabular-nums backdrop-blur-xs">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-lg font-medium text-[var(--sc-ink)]">
                          {cat.name}
                        </h3>
                        <span className="font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                          {cat.comingSoon ? 'Soon' : `${cat.programCount} programs`}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                        {cat.description}
                      </p>
                    </div>

                    <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sc-accent)]">
                      {cat.comingSoon ? (
                        <>
                          <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>Join IoT waitlist</span>
                        </>
                      ) : (
                        <span>Explore courses</span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Slide 07: Connected Ecosystem */}
      <section
        id="ecosystem"
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div data-sc-in className="max-w-2xl">
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
              07 / Ecosystem
            </span>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
              One connected tech community
            </h2>
            <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
              EIRA links directly to Erovoutika’s hardware engineering arm, competition hubs, and
              national robotics leagues.
            </p>
          </div>

          <div
            data-sc-in
            data-sc-stagger="60"
            className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6">
              {ECOSYSTEM_NODES.map((node) => {
                const active = node.id === activeNode.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setActiveNodeId(node.id)}
                    className={`flex flex-col justify-between rounded-[14px] border p-5 text-left transition-colors duration-150 ${
                      active
                        ? 'border-[var(--sc-accent)] bg-[var(--sc-surface)]'
                        : 'border-[var(--sc-hairline)] bg-[var(--sc-surface)]/60 hover:border-[var(--sc-hairline-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      {node.logo ? (
                        <img
                          src={node.logo}
                          alt={node.name}
                          className="h-9 w-auto rounded-[6px] bg-white p-1 object-contain"
                        />
                      ) : (
                        <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]">
                          <Trophy className="h-4 w-4" strokeWidth={1.5} />
                        </div>
                      )}
                    </div>
                    <div className="mt-4">
                      <h3 className="font-display text-base font-medium text-[var(--sc-ink)]">
                        {node.name}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--sc-ink-muted)]">{node.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-6">
              <div className="flex h-full flex-col justify-between rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-6 sm:p-8">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeNode.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="flex items-center gap-2 text-xs text-[var(--sc-ink-muted)]">
                      <Cpu className="h-4 w-4 text-[var(--sc-accent)]" strokeWidth={1.5} />
                      <span>{activeNode.subtitle}</span>
                    </div>
                    <h3 className="mt-3 font-display text-2xl font-medium text-[var(--sc-ink)]">
                      {activeNode.name}
                    </h3>
                    <p className="mt-3 max-w-prose text-base leading-relaxed text-[var(--sc-ink-soft)]">
                      {activeNode.description}
                    </p>
                  </motion.div>
                </AnimatePresence>

                <div className="mt-8 border-t border-[var(--sc-hairline)] pt-5">
                  {activeNode.url ? (
                    <a
                      href={activeNode.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                    >
                      {activeNode.ctaLabel}
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onFilterCategory(activeNode.targetTab || 'competitions', '')
                      }
                      className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                    >
                      {activeNode.ctaLabel}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
