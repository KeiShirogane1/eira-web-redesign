import React from 'react';
import type {
  BroadcastCinematicPhase,
  BroadcastGameType,
  BroadcastOutcomeKind,
  BroadcastStakesBanner,
  BroadcastStakesTone,
} from './matchBroadcastTypes';

export interface MatchBroadcastOverlayProps {
  phase: BroadcastCinematicPhase;
  gameType?: BroadcastGameType;
  stakes?: BroadcastStakesBanner | null;
  homeName?: string;
  awayName?: string;
  outcome?: BroadcastOutcomeKind | null;
  outcomeSubtitle?: string;
  scoreText?: string;
  highlightProgress?: number;
  onSkipHighlight?: () => void;
}

const OVERLAY_KEYFRAMES_CSS = `
@keyframes eira-bc-ribbon-in {
  0% { opacity: 0; transform: translate3d(-44px, 0, 0) scaleX(0.92); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scaleX(1); }
}
@keyframes eira-bc-sheen {
  0% { transform: translate3d(-120%, 0, 0) skewX(-24deg); opacity: 0; }
  20% { opacity: 0.72; }
  65% { opacity: 0.55; }
  100% { transform: translate3d(240%, 0, 0) skewX(-24deg); opacity: 0; }
}
@keyframes eira-bc-lower-left {
  0% { opacity: 0; transform: translate3d(-32px, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-bc-lower-right {
  0% { opacity: 0; transform: translate3d(32px, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-bc-ready-in {
  0% { opacity: 0; transform: scale3d(1.26, 1.26, 1); }
  24% { opacity: 1; transform: scale3d(1, 1, 1); }
  88% { opacity: 1; transform: scale3d(0.985, 0.985, 1); }
  100% { opacity: 0.92; transform: scale3d(0.97, 0.97, 1); }
}
@keyframes eira-bc-fight-slam {
  0% { opacity: 0.18; transform: scale3d(2.8, 2.8, 1); filter: blur(8px); }
  22% { opacity: 1; transform: scale3d(0.96, 0.96, 1); filter: blur(0px); }
  30% { opacity: 1; transform: scale3d(1.03, 1.03, 1); filter: blur(0px); }
  78% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  100% { opacity: 0; transform: scale3d(1.08, 1.08, 1); filter: blur(0px); }
}
@keyframes eira-bc-fight-ghost {
  0% { opacity: 0.75; transform: scale3d(2.8, 2.8, 1); filter: blur(8px); }
  26% { opacity: 0.32; transform: scale3d(1.16, 1.16, 1); filter: blur(3px); }
  58% { opacity: 0; transform: scale3d(1.38, 1.38, 1); filter: blur(5px); }
  100% { opacity: 0; transform: scale3d(1.42, 1.42, 1); filter: blur(6px); }
}
@keyframes eira-bc-slash-line {
  0% { opacity: 0; transform: scaleX(0); }
  16% { opacity: 1; transform: scaleX(1.12); }
  34% { opacity: 0.95; transform: scaleX(1); }
  78% { opacity: 0.7; transform: scaleX(0.96); }
  100% { opacity: 0; transform: scaleX(0.4); }
}
@keyframes eira-bc-outcome-in {
  0% { opacity: 0; transform: scale3d(1.34, 1.34, 1); }
  12% { opacity: 1; transform: scale3d(0.98, 0.98, 1); }
  18% { opacity: 1; transform: scale3d(1, 1, 1); }
  88% { opacity: 1; transform: scale3d(1, 1, 1); }
  100% { opacity: 0; transform: scale3d(0.96, 0.96, 1); }
}
@keyframes eira-bc-rec-dot {
  0%, 100% { opacity: 1; transform: scale3d(1, 1, 1); }
  50% { opacity: 0.28; transform: scale3d(0.84, 0.84, 1); }
}
.eira-bc-ribbon-in {
  animation: eira-bc-ribbon-in 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-sheen {
  animation: eira-bc-sheen 1.45s cubic-bezier(0.22, 1, 0.36, 1) 120ms both;
}
.eira-bc-lower-left {
  animation: eira-bc-lower-left 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-lower-right {
  animation: eira-bc-lower-right 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-ready-in {
  animation: eira-bc-ready-in 960ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-fight-slam {
  animation: eira-bc-fight-slam 860ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-bc-fight-ghost {
  animation: eira-bc-fight-ghost 760ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-bc-slash-line {
  animation: eira-bc-slash-line 820ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-bc-outcome-in {
  animation: eira-bc-outcome-in 2480ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-rec-dot {
  animation: eira-bc-rec-dot 1.1s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .eira-bc-ribbon-in,
  .eira-bc-sheen,
  .eira-bc-lower-left,
  .eira-bc-lower-right,
  .eira-bc-ready-in,
  .eira-bc-fight-slam,
  .eira-bc-fight-ghost,
  .eira-bc-slash-line,
  .eira-bc-outcome-in,
  .eira-bc-rec-dot {
    animation: none !important;
    filter: none !important;
    transform: none !important;
    opacity: 1 !important;
  }
  .eira-bc-fight-ghost {
    display: none !important;
  }
}
`;

interface TonePalette {
  barBg: string;
  edgeBorder: string;
  accentGlow: string;
  tagBg: string;
  tagText: string;
}

const TONE_PALETTES: Readonly<Record<BroadcastStakesTone, TonePalette>> = {
  crimson: {
    barBg:
      'linear-gradient(90deg, rgba(15, 6, 8, 0.04) 0%, rgba(127, 29, 29, 0.94) 16%, rgba(185, 28, 28, 0.97) 50%, rgba(154, 52, 18, 0.94) 84%, rgba(15, 6, 8, 0.04) 100%)',
    edgeBorder: 'linear-gradient(90deg, transparent 0%, #f97316 20%, #fef08a 50%, #ef4444 80%, transparent 100%)',
    accentGlow: '0 0 28px rgba(220, 38, 38, 0.55)',
    tagBg: '#1c0a0d',
    tagText: '#fca5a5',
  },
  gold: {
    barBg:
      'linear-gradient(90deg, rgba(16, 12, 4, 0.04) 0%, rgba(120, 53, 15, 0.95) 16%, rgba(180, 83, 9, 0.97) 50%, rgba(146, 64, 14, 0.95) 84%, rgba(16, 12, 4, 0.04) 100%)',
    edgeBorder: 'linear-gradient(90deg, transparent 0%, #f59e0b 20%, #fef9c3 50%, #f59e0b 80%, transparent 100%)',
    accentGlow: '0 0 30px rgba(245, 158, 11, 0.55)',
    tagBg: '#1c1205',
    tagText: '#fde68a',
  },
  amber: {
    barBg:
      'linear-gradient(90deg, rgba(16, 10, 5, 0.04) 0%, rgba(124, 45, 18, 0.94) 16%, rgba(194, 65, 12, 0.96) 50%, rgba(154, 52, 18, 0.94) 84%, rgba(16, 10, 5, 0.04) 100%)',
    edgeBorder: 'linear-gradient(90deg, transparent 0%, #fb923c 20%, #ffedd5 50%, #ea580c 80%, transparent 100%)',
    accentGlow: '0 0 26px rgba(234, 88, 12, 0.52)',
    tagBg: '#1c0e06',
    tagText: '#fed7aa',
  },
  sky: {
    barBg:
      'linear-gradient(90deg, rgba(6, 15, 28, 0.04) 0%, rgba(12, 74, 110, 0.94) 16%, rgba(3, 105, 161, 0.97) 50%, rgba(14, 116, 144, 0.94) 84%, rgba(6, 15, 28, 0.04) 100%)',
    edgeBorder: 'linear-gradient(90deg, transparent 0%, #38bdf8 20%, #e0f2fe 50%, #0ea5e9 80%, transparent 100%)',
    accentGlow: '0 0 28px rgba(14, 165, 233, 0.52)',
    tagBg: '#071826',
    tagText: '#bae6fd',
  },
};

const CHROME_TEXT_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(180deg, #ffffff 0%, #f1f5f9 36%, #94a3b8 54%, #e2e8f0 74%, #ffffff 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
};

function getOutcomeVisual(outcome: BroadcastOutcomeKind): {
  label: string;
  rimFilter: string;
  slashBg: string;
  pillBorder: string;
  pillAccent: string;
} {
  switch (outcome) {
    case 'win':
      return {
        label: 'YOU WIN',
        rimFilter:
          'drop-shadow(0 4px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 22px rgba(245, 158, 11, 0.72)) drop-shadow(0 0 42px rgba(16, 185, 129, 0.42))',
        slashBg:
          'linear-gradient(90deg, transparent 0%, #f59e0b 24%, #fef9c3 50%, #10b981 76%, transparent 100%)',
        pillBorder: 'rgba(245, 158, 11, 0.6)',
        pillAccent: '#fcd34d',
      };
    case 'lose':
      return {
        label: 'YOU LOSE',
        rimFilter:
          'drop-shadow(0 4px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 22px rgba(220, 38, 38, 0.72))',
        slashBg:
          'linear-gradient(90deg, transparent 0%, #991b1b 22%, #f87171 50%, #991b1b 78%, transparent 100%)',
        pillBorder: 'rgba(239, 68, 68, 0.55)',
        pillAccent: '#fca5a5',
      };
    case 'finish':
      return {
        label: 'FINISH!',
        rimFilter:
          'drop-shadow(0 4px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 22px rgba(16, 185, 129, 0.72)) drop-shadow(0 0 40px rgba(14, 165, 233, 0.44))',
        slashBg:
          'linear-gradient(90deg, transparent 0%, #0ea5e9 22%, #d1fae5 50%, #10b981 78%, transparent 100%)',
        pillBorder: 'rgba(16, 185, 129, 0.6)',
        pillAccent: '#6ee7b7',
      };
    case 'draw':
      return {
        label: 'DRAW',
        rimFilter:
          'drop-shadow(0 4px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 20px rgba(245, 158, 11, 0.6))',
        slashBg:
          'linear-gradient(90deg, transparent 0%, #d97706 24%, #fde68a 50%, #d97706 76%, transparent 100%)',
        pillBorder: 'rgba(245, 158, 11, 0.5)',
        pillAccent: '#fde68a',
      };
  }
}

export const MatchBroadcastOverlay: React.FC<MatchBroadcastOverlayProps> = ({
  phase,
  gameType = 'soccer',
  stakes,
  homeName = 'HOME',
  awayName = 'AWAY',
  outcome,
  outcomeSubtitle,
  scoreText,
  highlightProgress = 0,
  onSkipHighlight,
}) => {
  if (phase === 'idle') return null;

  const showStakesRibbon = (phase === 'intro_shot_1' || phase === 'intro_shot_2') && Boolean(stakes);
  const showFighterFaceOff =
    gameType !== 'mazebot' && (phase === 'intro_shot_1' || phase === 'intro_shot_2');
  const isMaze = gameType === 'mazebot';
  const fightWord = isMaze ? 'GO!' : 'FIGHT!';
  const palette = TONE_PALETTES[stakes?.tone ?? (isMaze ? 'sky' : 'crimson')];
  const clampedProgress = Math.max(0, Math.min(1, Number.isFinite(highlightProgress) ? highlightProgress : 0));
  const outcomeVisual = outcome ? getOutcomeVisual(outcome) : null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
      role="status"
      aria-live="polite"
    >
      <style>{OVERLAY_KEYFRAMES_CSS}</style>

      {/* Stakes Ribbon (Tekken PROMOTION MATCH aesthetic) */}
      {showStakesRibbon && stakes && (
        <div
          className="eira-bc-ribbon-in absolute inset-x-0 top-[19%] flex flex-col items-center px-3 sm:top-[21%]"
          style={{ willChange: 'transform, opacity' }}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden py-2.5 sm:py-3"
            style={{
              background: palette.barBg,
              boxShadow: palette.accentGlow,
              clipPath: 'polygon(2.5% 0%, 100% 0%, 97.5% 100%, 0% 100%)',
            }}
          >
            {/* Top metallic edge trim */}
            <div
              className="absolute inset-x-0 top-0 h-[2px]"
              style={{ background: palette.edgeBorder }}
            />
            {/* Sliding light sheen */}
            <div
              className="eira-bc-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
                willChange: 'transform, opacity',
              }}
            />
            <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
              <div
                className="font-black italic uppercase tracking-[0.08em]"
                style={{
                  ...CHROME_TEXT_STYLE,
                  fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)',
                  fontSize: 'clamp(1.25rem, 3.2vw, 2.35rem)',
                  lineHeight: 1.05,
                  filter: 'drop-shadow(0 3px 0 rgba(10, 8, 12, 0.92))',
                }}
              >
                {stakes.headline}
              </div>
              {stakes.subline && (
                <div
                  className="mt-1 inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] sm:text-xs"
                  style={{
                    backgroundColor: palette.tagBg,
                    color: palette.tagText,
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                  }}
                >
                  {stakes.subline}
                </div>
              )}
            </div>
            {/* Bottom metallic edge trim */}
            <div
              className="absolute inset-x-0 bottom-0 h-[2px]"
              style={{ background: palette.edgeBorder }}
            />
          </div>
        </div>
      )}

      {/* Fighter Face-Off Lower Third (minimal corner callout clear of 3D robots and bottom control dock) */}
      {showFighterFaceOff && (
        <div className="eira-safe-bottom eira-safe-x absolute inset-x-0 bottom-16 flex items-end justify-between px-4 sm:bottom-20 sm:px-8">
          {phase === 'intro_shot_1' ? (
            <div
              key="faceoff-home"
              className="eira-bc-lower-left max-w-[min(86vw,24rem)] overflow-hidden border border-sky-400/50 bg-[#07101f]/95 px-4 py-2.5 shadow-[0_12px_28px_rgba(2,6,18,0.75)]"
              style={{
                clipPath: 'polygon(0 0, 100% 0, 95% 100%, 0 100%)',
                willChange: 'transform, opacity',
              }}
            >
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">
                <span className="inline-block h-2 w-2 bg-sky-400" />
                <span>P1 · HOME CONTENDER</span>
              </div>
              <div
                className="mt-0.5 truncate text-lg font-black italic uppercase tracking-[0.04em] text-white sm:text-2xl"
                style={{ fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)' }}
              >
                {homeName}
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">
                VS <span className="text-orange-300">{awayName}</span>
              </div>
            </div>
          ) : (
            <div />
          )}

          {phase === 'intro_shot_2' ? (
            <div
              key="faceoff-away"
              className="eira-bc-lower-right ml-auto max-w-[min(86vw,24rem)] overflow-hidden border border-orange-500/55 bg-[#160b07]/95 px-4 py-2.5 text-right shadow-[0_12px_28px_rgba(2,6,18,0.75)]"
              style={{
                clipPath: 'polygon(5% 0, 100% 0, 100% 100%, 0 100%)',
                willChange: 'transform, opacity',
              }}
            >
              <div className="flex items-center justify-end gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-300">
                <span>P2 · AWAY CONTENDER</span>
                <span className="inline-block h-2 w-2 bg-orange-500" />
              </div>
              <div
                className="mt-0.5 truncate text-lg font-black italic uppercase tracking-[0.04em] text-white sm:text-2xl"
                style={{ fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)' }}
              >
                {awayName}
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">
                VS <span className="text-sky-300">{homeName}</span>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* READY Stamp (heavy metallic brushed chrome italic) */}
      {phase === 'intro_zoom_ready' && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div
            className="eira-bc-ready-in flex flex-col items-center"
            style={{ willChange: 'transform, opacity' }}
          >
            <div className="flex items-center gap-3 sm:gap-5">
              <span
                className="hidden h-[2px] w-12 sm:block sm:w-20"
                style={{
                  background: isMaze
                    ? 'linear-gradient(90deg, transparent, #38bdf8)'
                    : 'linear-gradient(90deg, transparent, #ef4444)',
                }}
              />
              <div
                className="font-black italic uppercase tracking-[0.09em]"
                style={{
                  ...CHROME_TEXT_STYLE,
                  fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)',
                  fontSize: 'clamp(2.75rem, 8.5vw, 6.25rem)',
                  lineHeight: 0.98,
                  filter: isMaze
                    ? 'drop-shadow(0 5px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 24px rgba(14, 165, 233, 0.65))'
                    : 'drop-shadow(0 5px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 22px rgba(220, 38, 38, 0.65))',
                }}
              >
                READY
              </div>
              <span
                className="hidden h-[2px] w-12 sm:block sm:w-20"
                style={{
                  background: isMaze
                    ? 'linear-gradient(90deg, #38bdf8, transparent)'
                    : 'linear-gradient(90deg, #ef4444, transparent)',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* FIGHT! / GO! Slam with crimson motion-zoom ghost + laser slash line */}
      {phase === 'intro_fight' && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div className="relative flex items-center justify-center">
            {/* Horizontal crimson/orange laser slash intersecting the slam */}
            <div
              className="eira-bc-slash-line absolute left-1/2 top-1/2 h-[4px] w-[min(92vw,54rem)] -translate-x-1/2 -translate-y-1/2 sm:h-[5px]"
              style={{
                background: isMaze
                  ? 'linear-gradient(90deg, transparent 0%, #0ea5e9 18%, #e0f2fe 50%, #10b981 82%, transparent 100%)'
                  : 'linear-gradient(90deg, transparent 0%, #dc2626 18%, #fef08a 50%, #f97316 82%, transparent 100%)',
                boxShadow: isMaze
                  ? '0 0 18px rgba(56, 189, 248, 0.95), 0 0 36px rgba(16, 185, 129, 0.65)'
                  : '0 0 18px rgba(239, 68, 68, 0.95), 0 0 38px rgba(249, 115, 22, 0.72)',
                willChange: 'transform, opacity',
              }}
            />

            {/* Motion-blur crimson zoom echo */}
            <div
              aria-hidden="true"
              className="eira-bc-fight-ghost pointer-events-none absolute font-black italic uppercase tracking-[0.06em]"
              style={{
                fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)',
                fontSize: 'clamp(3.6rem, 11.5vw, 8.2rem)',
                lineHeight: 0.95,
                color: isMaze ? 'rgba(56, 189, 248, 0.72)' : 'rgba(239, 68, 68, 0.78)',
                willChange: 'transform, opacity',
              }}
            >
              {fightWord}
            </div>

            {/* Razor-sharp brushed-chrome foreground slam */}
            <div
              className="eira-bc-fight-slam relative font-black italic uppercase tracking-[0.06em]"
              style={{
                ...CHROME_TEXT_STYLE,
                fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)',
                fontSize: 'clamp(3.6rem, 11.5vw, 8.2rem)',
                lineHeight: 0.95,
                filter: isMaze
                  ? 'drop-shadow(0 6px 0 rgba(8, 12, 20, 0.98)) drop-shadow(0 0 26px rgba(14, 165, 233, 0.85))'
                  : 'drop-shadow(0 6px 0 rgba(8, 12, 20, 0.98)) drop-shadow(0 0 24px rgba(220, 38, 38, 0.9)) drop-shadow(0 0 46px rgba(249, 115, 22, 0.55))',
                willChange: 'transform, opacity',
              }}
            >
              {fightWord}
            </div>
          </div>
        </div>
      )}

      {/* YOU WIN / YOU LOSE / FINISH! (Exact 2.5s metallic 3D-beveled stamp, disappears at end_highlight) */}
      {phase === 'end_banner' && outcomeVisual && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div
            className="eira-bc-outcome-in relative flex flex-col items-center text-center"
            style={{ willChange: 'transform, opacity' }}
          >
            {/* Accent horizontal slash */}
            <div
              className="mb-2 h-[3px] w-[min(80vw,34rem)]"
              style={{ background: outcomeVisual.slashBg }}
            />
            <div
              className="font-black italic uppercase tracking-[0.07em]"
              style={{
                ...CHROME_TEXT_STYLE,
                fontFamily: 'var(--font-display, "Space Grotesk", system-ui, sans-serif)',
                fontSize: 'clamp(3rem, 10vw, 7.2rem)',
                lineHeight: 0.96,
                filter: outcomeVisual.rimFilter,
              }}
            >
              {outcomeVisual.label}
            </div>
            <div
              className="mt-2 h-[3px] w-[min(80vw,34rem)]"
              style={{ background: outcomeVisual.slashBg }}
            />
            {(scoreText || outcomeSubtitle) && (() => {
              const normScore = scoreText?.trim().toUpperCase() ?? '';
              const normSub = outcomeSubtitle?.trim().toUpperCase() ?? '';
              const isDuplicate = Boolean(normScore && normSub && (normSub === normScore || normSub.includes(normScore)));
              return (
                <div
                  className="mt-3.5 inline-flex flex-wrap items-center justify-center gap-2.5 bg-[#090f1c]/95 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-slate-100 shadow-[0_10px_24px_rgba(2,6,18,0.8)] sm:text-sm"
                  style={{ border: `1px solid ${outcomeVisual.pillBorder}` }}
                >
                  {scoreText && !isDuplicate && (
                    <span
                      className="tabular-nums font-black"
                      style={{ color: outcomeVisual.pillAccent }}
                    >
                      {scoreText}
                    </span>
                  )}
                  {scoreText && outcomeSubtitle && !isDuplicate && (
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {outcomeSubtitle && (
                    <span
                      className={isDuplicate ? 'tabular-nums font-black' : undefined}
                      style={isDuplicate ? { color: outcomeVisual.pillAccent } : undefined}
                    >
                      {outcomeSubtitle}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 5.0s Instant Replay HUD */}
      {phase === 'end_highlight' && (
        <>
          {/* Subtle top/bottom broadcast trim bars */}
          <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-red-700 via-orange-500 to-red-700 opacity-85" />

          {/* Top-left compact live replay bug */}
          <div className="eira-safe-top eira-safe-x absolute left-3 top-3 sm:left-6 sm:top-5">
            <div className="inline-flex items-center gap-2 border border-red-500/45 bg-[#090d16]/94 px-3 py-1.5 shadow-[0_8px_20px_rgba(2,6,18,0.72)]">
              <span className="eira-bc-rec-dot inline-block h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-100 sm:text-xs">
                MATCH HIGHLIGHT · REPLAY
              </span>
            </div>
          </div>

          {/* Bottom progress rail + interactive Skip button */}
          <div className="eira-safe-bottom eira-safe-x absolute inset-x-0 bottom-0 px-3 pb-3 sm:px-6 sm:pb-5">
            <div className="mx-auto flex max-w-4xl items-center gap-3">
              <div className="relative h-1.5 flex-1 overflow-hidden bg-slate-900/95 ring-1 ring-white/15">
                <div
                  className="h-full w-full origin-left bg-gradient-to-r from-red-600 via-orange-500 to-amber-400"
                  style={{
                    transform: `scaleX(${clampedProgress})`,
                    transition: 'transform 75ms linear',
                    willChange: 'transform',
                  }}
                />
              </div>

              {onSkipHighlight && (
                <button
                  type="button"
                  onClick={onSkipHighlight}
                  className="pointer-events-auto inline-flex min-h-[44px] items-center justify-center border border-slate-300/35 bg-[#0a1222]/95 px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-100 shadow-[0_6px_18px_rgba(2,6,18,0.7)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-orange-400 hover:bg-[#131f38] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
                >
                  Skip →
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
