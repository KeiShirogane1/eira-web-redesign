import type { ProgramTab } from '../data/eiraData';
import { SafeImage } from './SafeImage';

interface HeroProps {
  onStartTrial: () => void;
  onNavigateProgram: (tab: ProgramTab) => void;
}

export function Hero({ onStartTrial, onNavigateProgram }: HeroProps) {
  return (
    <section
      id="hero"
      data-sc-act="flow"
      className="cinematic-slide relative min-h-[calc(100svh-4rem)] overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
    >
      {/* Far background plane: real EIRA competition arena with deep multi-plane parallax */}
      <div
        aria-hidden="true"
        data-sc-parallax="-0.95"
        className="pointer-events-none absolute -inset-y-20 inset-x-0 z-0 opacity-35 dark:opacity-45"
      >
        <SafeImage
          src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
          alt=""
          className="h-full w-full object-cover object-center"
        />
      </div>

      {/* Targeted scrim on the copy side only (never a flat full-frame overlay) */}
      <div aria-hidden="true" className="sc-scrim sc-scrim--left z-[1]" />
      <div aria-hidden="true" className="sc-scrim sc-scrim--lead z-[1]" />

      {/* Floor fade so parallax planes never hard-clip at the bottom edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-32 bg-gradient-to-t from-[var(--sc-canvas)] to-transparent"
      />

      <div className="relative z-10 mx-auto flex min-h-[calc(100svh-4rem)] max-w-7xl items-center px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left column: calm space for kinetic headline, subhead, two actions */}
          <div className="relative z-10 lg:col-span-6">
            <h1
              data-sc-kinetic="lines"
              data-sc-cue="0 1 0 0"
              className="font-display text-[clamp(2.5rem,5.2vw,4.25rem)] font-medium leading-[1.03] tracking-[-0.03em] text-[var(--sc-ink)]"
            >
              Turn curiosity into certified robotics skills
            </h1>

            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-[var(--sc-ink-soft)]">
              The Philippines’ first AI Robotics certification platform. Learn hardware and embedded
              AI, take proctored exams, earn verifiable microcredentials, and compete.
            </p>

            <div className="relative z-10 mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartTrial}
                className="h-12 rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
              >
                Start free trial
              </button>
              <button
                type="button"
                onClick={() => onNavigateProgram('certifications')}
                className="h-12 rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 px-6 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:bg-[var(--sc-raised)] active:scale-[0.98]"
              >
                Explore certifications
              </button>
            </div>
          </div>

          {/* Right column: layered real EIRA robotics photography planes */}
          <div className="relative lg:col-span-6">
            {/* Mid-ground architectural frame for depth separation */}
            <div
              aria-hidden="true"
              data-sc-parallax="-0.18"
              className="pointer-events-none absolute -inset-3 -z-10 hidden rounded-[22px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)]/25 lg:block"
            />

            <div className="grid grid-cols-12 items-end gap-4">
              <div
                data-sc-parallax="0.42"
                className="col-span-7 overflow-hidden rounded-[16px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-e3)]"
              >
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                  alt="Humanoid robotics demonstration at EIRA"
                  fallbackLabel="Humanoid robotics"
                  className="aspect-[4/5] w-full object-cover"
                />
              </div>

              <div className="col-span-5 flex flex-col gap-4">
                <div
                  data-sc-parallax="-0.36"
                  className="overflow-hidden rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-e2)]"
                >
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                    alt="Autonomous line-following robotics competition track"
                    fallbackLabel="Line-following track"
                    className="aspect-[3/2] w-full object-cover"
                  />
                </div>
                <div
                  data-sc-parallax="0.26"
                  className="overflow-hidden rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-e2)]"
                >
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/erobot-electronics.jpg"
                    alt="Microcontroller and electronics assembly lab"
                    fallbackLabel="Embedded electronics"
                    className="aspect-square w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
