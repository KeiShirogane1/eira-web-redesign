import React, { useEffect } from 'react';
import { BarChart3, Crown, LogOut, Trophy, X } from 'lucide-react';
import { ChampionConfetti } from '../../soccer-arena/tournament/ChampionConfetti';
import { RobotHeroPreview3D } from './RobotHeroPreview3D';
import { playTekkenImpactSfx } from './robotAnnouncer';

export interface PodiumPlacer {
  teamName: string;
  playerName?: string;
  bodyColor?: string;
  armColor?: string;
  record?: string;
  scoreLine?: string;
}

export interface ChampionPodiumOverlayProps {
  open: boolean;
  gameType: 'soccer' | 'sumo';
  tournamentName?: string;
  first: PodiumPlacer;
  second?: PodiumPlacer | null;
  third?: PodiumPlacer | null;
  isFullscreen?: boolean;
  onViewBracket?: () => void;
  onViewRankingHistory?: () => void;
  onClose?: () => void;
  onLeave?: () => void;
}

const TEKKEN_FONT = '"Barlow Condensed", "Teko", "Arial Narrow", Impact, sans-serif';

const PODIUM_KEYFRAMES_CSS = `
@keyframes eira-podium-rise {
  0% { opacity: 0; transform: translate3d(0, 56px, 0) scale3d(0.95, 0.95, 1); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale3d(1, 1, 1); }
}
@keyframes eira-crown-float {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -6px, 0); }
}
@keyframes eira-beam-sway {
  0%, 100% { opacity: 0.42; transform: rotate(var(--beam-a)); }
  50% { opacity: 0.62; transform: rotate(var(--beam-b)); }
}
.eira-podium-rise-3rd {
  animation: eira-podium-rise 520ms cubic-bezier(0.16, 1, 0.3, 1) 80ms both;
}
.eira-podium-rise-2nd {
  animation: eira-podium-rise 560ms cubic-bezier(0.16, 1, 0.3, 1) 240ms both;
}
.eira-podium-rise-1st {
  animation: eira-podium-rise 640ms cubic-bezier(0.16, 1, 0.3, 1) 420ms both;
}
.eira-crown-float {
  animation: eira-crown-float 2.4s ease-in-out infinite;
}
.eira-beam-sway {
  animation: eira-beam-sway 4.2s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .eira-podium-rise-3rd,
  .eira-podium-rise-2nd,
  .eira-podium-rise-1st,
  .eira-crown-float,
  .eira-beam-sway {
    animation: none !important;
    transform: none !important;
    opacity: 1 !important;
  }
}
`;

export const ChampionPodiumOverlay: React.FC<ChampionPodiumOverlayProps> = ({
  open,
  gameType,
  tournamentName,
  first,
  second,
  third,
  isFullscreen = false,
  onViewBracket,
  onViewRankingHistory,
  onClose,
  onLeave,
}) => {
  useEffect(() => {
    if (!open) return;
    playTekkenImpactSfx('win_drop');
  }, [open]);

  if (!open) return null;

  const hasSecond = Boolean(second && second.teamName.trim());
  const hasThird = Boolean(third && third.teamName.trim());
  const headerSubtitle =
    tournamentName?.trim() ||
    (gameType === 'sumo' ? 'E-SUMO CHAMPIONSHIP' : 'E-ROBOT SOCCER CHAMPIONSHIP');

  return (
    <div
      data-champion-podium="true"
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      role="dialog"
      aria-modal="true"
      aria-label={`Champion Podium — ${first.teamName}`}
      className="fixed inset-0 z-[72] flex flex-col overflow-hidden bg-[#020612] text-slate-100 select-none"
    >
      <style>{PODIUM_KEYFRAMES_CSS}</style>
      <ChampionConfetti />

      {/* Stadium Spotlight Beams & Atmospheric Arena Glow (zero violet/lavender) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 72% 55% at 50% 24%, rgba(245, 158, 11, 0.22) 0%, rgba(15, 23, 42, 0.55) 52%, rgba(2, 6, 18, 0.98) 100%)',
          }}
        />
        {/* Left stadium spotlight */}
        <div
          className="eira-beam-sway absolute -top-24 left-[14%] h-[78vh] w-56 origin-top"
          style={
            {
              '--beam-a': '-16deg',
              '--beam-b': '-9deg',
              background:
                'linear-gradient(180deg, rgba(254, 243, 199, 0.28) 0%, rgba(245, 158, 11, 0.08) 55%, transparent 100%)',
              clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)',
            } as React.CSSProperties
          }
        />
        {/* Center gold hero beam */}
        <div
          className="absolute -top-16 left-1/2 h-[82vh] w-80 -translate-x-1/2 opacity-55"
          style={{
            background:
              'linear-gradient(180deg, rgba(254, 240, 138, 0.34) 0%, rgba(245, 158, 11, 0.12) 55%, transparent 100%)',
            clipPath: 'polygon(30% 0%, 70% 0%, 100% 100%, 0% 100%)',
          }}
        />
        {/* Right stadium spotlight */}
        <div
          className="eira-beam-sway absolute -top-24 right-[14%] h-[78vh] w-56 origin-top"
          style={
            {
              '--beam-a': '16deg',
              '--beam-b': '9deg',
              background:
                'linear-gradient(180deg, rgba(186, 230, 253, 0.22) 0%, rgba(14, 165, 233, 0.06) 55%, transparent 100%)',
              clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)',
            } as React.CSSProperties
          }
        />
      </div>

      {/* Top Championship Title Bar */}
      <header className="eira-safe-top eira-safe-x relative z-10 flex shrink-0 items-center justify-between border-b border-amber-400/20 bg-[#050b18]/92 px-4 py-3 sm:px-6 sm:py-4">
        <div className="w-11 shrink-0" aria-hidden="true" />
        <div className="flex flex-col items-center text-center">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.26em] text-amber-300 sm:text-xs">
            {headerSubtitle}
          </span>
          <h1
            className="mt-0.5 font-black italic uppercase tracking-[0.05em] text-white"
            style={{
              fontFamily: TEKKEN_FONT,
              fontSize: 'clamp(1.7rem, 4.2vw, 2.8rem)',
              lineHeight: 0.94,
              textShadow: '0 3px 0 rgba(12, 8, 2, 0.95), 0 0 22px rgba(245, 158, 11, 0.45)',
            }}
          >
            TOURNAMENT CHAMPION PODIUM
          </h1>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Champion Podium"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-600/70 bg-slate-900/90 text-slate-300 transition-colors hover:border-amber-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <div className="w-11 shrink-0" aria-hidden="true" />
        )}
      </header>

      {/* Main 3-Step Olympic Podium Stage */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-end overflow-y-auto px-3 pb-2 pt-4 sm:px-8 sm:pt-6">
        <div className="mx-auto flex w-full max-w-5xl items-end justify-center gap-2 sm:gap-5 md:gap-7">
          {/* LEFT STAND — 2ND PLACE (SILVER, MEDIUM HEIGHT) */}
          {hasSecond && second && (
            <section
              data-podium-rank="2"
              className="eira-podium-rise-2nd flex w-1/3 max-w-[270px] flex-col items-center"
            >
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-slate-300/60 bg-slate-900/95 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-200 sm:px-3 sm:py-1 sm:text-[11px]">
                <span className="inline-block h-2 w-2 rounded-full bg-slate-300" />
                <span>2ND · SILVER</span>
              </div>

              <RobotHeroPreview3D
                gameType={gameType}
                bodyColor={second.bodyColor}
                armColor={second.armColor}
                facing="front"
                size="md"
                className="-mb-2 sm:-mb-3"
              />

              {/* Name & Record */}
              <div className="mb-2 flex w-full flex-col items-center px-1 text-center">
                <div
                  className="max-w-full truncate font-black italic uppercase tracking-[0.03em] text-slate-100"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    fontSize: 'clamp(1.05rem, 2.6vw, 1.75rem)',
                    lineHeight: 1,
                  }}
                >
                  {second.teamName}
                </div>
                {second.playerName && (
                  <div className="mt-0.5 max-w-full truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 sm:text-xs">
                    {second.playerName}
                  </div>
                )}
                {(second.record || second.scoreLine) && (
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold tabular-nums text-slate-300 sm:text-xs">
                    {second.record && (
                      <span className="rounded bg-slate-800/95 px-1.5 py-0.5 text-slate-200">
                        {second.record}
                      </span>
                    )}
                    {second.scoreLine && (
                      <span className="text-slate-400">{second.scoreLine}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Silver Metallic Plinth */}
              <div
                className="relative flex h-[96px] w-full flex-col items-center justify-center overflow-hidden rounded-t-xl border-x border-t-4 border-slate-300/80 shadow-[0_-8px_26px_rgba(148,163,184,0.18)] sm:h-[136px]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(148, 163, 184, 0.34) 0%, rgba(51, 65, 85, 0.85) 38%, rgba(15, 23, 42, 0.98) 100%)',
                }}
              >
                <span
                  className="font-black italic text-slate-200/90"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    fontSize: 'clamp(2.8rem, 6.2vw, 4.8rem)',
                    lineHeight: 0.9,
                    textShadow: '0 4px 12px rgba(2, 6, 18, 0.85)',
                  }}
                >
                  2
                </span>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-300">
                  RUNNER-UP
                </span>
              </div>
            </section>
          )}

          {/* CENTER STAND — 1ST PLACE CHAMPION (GOLD, HIGHEST) */}
          <section
            data-podium-rank="1"
            className="eira-podium-rise-1st relative flex w-[38%] max-w-[330px] flex-col items-center"
          >
            {/* Floating Crown + Gold Medalist Banner */}
            <div className="eira-crown-float mb-1 flex flex-col items-center">
              <Crown
                className="h-7 w-7 text-amber-300 drop-shadow-[0_0_14px_rgba(251,191,36,0.95)] sm:h-9 sm:w-9"
                strokeWidth={2.2}
              />
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-amber-200/90 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.16em] text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.65)] sm:px-4 sm:py-1 sm:text-xs">
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                <span>CHAMPION · GOLD MEDALIST</span>
              </div>
            </div>

            {/* Golden spotlight halo behind Champion robot */}
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-44 w-44 rounded-full sm:h-60 sm:w-60"
                style={{
                  background:
                    'radial-gradient(circle, rgba(251, 191, 36, 0.34) 0%, rgba(245, 158, 11, 0.14) 52%, transparent 74%)',
                }}
              />
              <RobotHeroPreview3D
                gameType={gameType}
                bodyColor={first.bodyColor}
                armColor={first.armColor}
                facing="front"
                size="lg"
                className="-mb-2 sm:-mb-3"
              />
            </div>

            {/* Champion Name & Record */}
            <div className="mb-2.5 flex w-full flex-col items-center px-1 text-center">
              <div
                className="max-w-full truncate font-black italic uppercase tracking-[0.04em]"
                style={{
                  fontFamily: TEKKEN_FONT,
                  fontSize: 'clamp(1.35rem, 3.6vw, 2.45rem)',
                  lineHeight: 0.96,
                  backgroundImage:
                    'linear-gradient(180deg, #ffffff 0%, #fef3c7 48%, #f59e0b 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  filter: 'drop-shadow(0 3px 0 rgba(18, 10, 2, 0.95))',
                }}
              >
                {first.teamName}
              </div>
              {first.playerName && (
                <div className="mt-0.5 max-w-full truncate text-[11px] font-bold uppercase tracking-[0.14em] text-amber-200/90 sm:text-xs">
                  {first.playerName}
                </div>
              )}
              {(first.record || first.scoreLine) && (
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold tabular-nums sm:text-xs">
                  {first.record && (
                    <span className="rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-amber-200">
                      {first.record}
                    </span>
                  )}
                  {first.scoreLine && (
                    <span className="text-amber-100/80">{first.scoreLine}</span>
                  )}
                </div>
              )}
            </div>

            {/* Tall Gleaming Gold Championship Plinth */}
            <div
              className="relative flex h-[136px] w-full flex-col items-center justify-center overflow-hidden rounded-t-xl border-x border-t-4 border-amber-300 shadow-[0_-12px_38px_rgba(245,158,11,0.38)] sm:h-[188px]"
              style={{
                background:
                  'linear-gradient(180deg, rgba(251, 191, 36, 0.45) 0%, rgba(180, 83, 9, 0.72) 42%, rgba(28, 16, 6, 0.98) 100%)',
              }}
            >
              <span
                className="font-black italic text-amber-100"
                style={{
                  fontFamily: TEKKEN_FONT,
                  fontSize: 'clamp(3.6rem, 8vw, 6.2rem)',
                  lineHeight: 0.88,
                  textShadow:
                    '0 5px 14px rgba(18, 10, 2, 0.92), 0 0 24px rgba(251, 191, 36, 0.65)',
                }}
              >
                1
              </span>
              <span className="text-[11px] font-black uppercase tracking-[0.24em] text-amber-200">
                1ST PLACE
              </span>
            </div>
          </section>

          {/* RIGHT STAND — 3RD PLACE (BRONZE, LOWER HEIGHT — gracefully omitted in 2-team events) */}
          {hasThird && third && (
            <section
              data-podium-rank="3"
              className="eira-podium-rise-3rd flex w-1/3 max-w-[250px] flex-col items-center"
            >
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-orange-400/55 bg-[#1e1008]/95 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-orange-200 sm:px-3 sm:py-1 sm:text-[11px]">
                <span className="inline-block h-2 w-2 rounded-full bg-orange-400" />
                <span>3RD · BRONZE</span>
              </div>

              <RobotHeroPreview3D
                gameType={gameType}
                bodyColor={third.bodyColor}
                armColor={third.armColor}
                facing="front"
                size="sm"
                className="-mb-1 sm:-mb-2"
              />

              {/* Name & Record */}
              <div className="mb-2 flex w-full flex-col items-center px-1 text-center">
                <div
                  className="max-w-full truncate font-black italic uppercase tracking-[0.03em] text-orange-100"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    fontSize: 'clamp(1rem, 2.4vw, 1.6rem)',
                    lineHeight: 1,
                  }}
                >
                  {third.teamName}
                </div>
                {third.playerName && (
                  <div className="mt-0.5 max-w-full truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 sm:text-xs">
                    {third.playerName}
                  </div>
                )}
                {(third.record || third.scoreLine) && (
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold tabular-nums text-orange-200/85 sm:text-xs">
                    {third.record && (
                      <span className="rounded bg-orange-950/90 px-1.5 py-0.5 text-orange-200">
                        {third.record}
                      </span>
                    )}
                    {third.scoreLine && (
                      <span className="text-slate-400">{third.scoreLine}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Bronze Plinth */}
              <div
                className="relative flex h-[74px] w-full flex-col items-center justify-center overflow-hidden rounded-t-xl border-x border-t-4 border-orange-500/80 shadow-[0_-8px_22px_rgba(234,88,12,0.2)] sm:h-[104px]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(217, 119, 6, 0.36) 0%, rgba(124, 45, 18, 0.8) 44%, rgba(20, 10, 6, 0.98) 100%)',
                }}
              >
                <span
                  className="font-black italic text-orange-200/90"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    fontSize: 'clamp(2.4rem, 5.4vw, 4.1rem)',
                    lineHeight: 0.9,
                    textShadow: '0 4px 12px rgba(2, 6, 18, 0.85)',
                  }}
                >
                  3
                </span>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-300">
                  3RD PLACE
                </span>
              </div>
            </section>
          )}
        </div>

        {/* Crisp stage floor deck divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full max-w-5xl bg-gradient-to-r from-transparent via-amber-400/75 to-transparent"
        />
      </main>

      {/* Dedicated Non-Overlapping Bottom Action Bar */}
      <footer className="eira-safe-bottom eira-safe-x relative z-10 shrink-0 border-t border-white/10 bg-[#050b18]/96 px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {onViewBracket && (
            <button
              type="button"
              onClick={onViewBracket}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-amber-300/80 bg-amber-400 px-5 py-2.5 text-xs font-black uppercase tracking-[0.12em] text-slate-950 shadow-[0_8px_22px_rgba(245,158,11,0.32)] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:text-sm"
            >
              <Trophy className="h-4 w-4 shrink-0" />
              <span>View Final Bracket</span>
            </button>
          )}
          {onViewRankingHistory && (
            <button
              type="button"
              onClick={onViewRankingHistory}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-sky-400/55 bg-sky-950/90 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-sky-100 transition-transform duration-150 hover:-translate-y-0.5 hover:border-sky-300 hover:bg-sky-900 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 sm:text-sm"
            >
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span>View Ranking &amp; History</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-600/80 bg-slate-900/95 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-slate-200 transition-transform duration-150 hover:-translate-y-0.5 hover:border-slate-400 hover:text-white active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-300 sm:text-sm"
            >
              <X className="h-4 w-4 shrink-0" />
              <span>Close</span>
            </button>
          )}
          {onLeave && (
            <button
              type="button"
              onClick={onLeave}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-rose-500/60 bg-rose-950/90 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-rose-100 transition-transform duration-150 hover:-translate-y-0.5 hover:border-rose-400 hover:bg-rose-900 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 sm:text-sm"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>Leave</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
