import React from 'react';
import {
  getHighlightVisualState,
  type BroadcastCinematicPhase,
  type BroadcastGameType,
  type BroadcastOutcomeKind,
  type BroadcastStakesBanner,
  type BroadcastStakesTone,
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
  highlightLinearProgress?: number;
  onSkipHighlight?: () => void;
}

const TEKKEN_FONT = '"Barlow Condensed", "Teko", "Arial Narrow", Impact, sans-serif';

const OVERLAY_KEYFRAMES_CSS = `
@keyframes eira-bc-ribbon-in {
  0% { opacity: 0; transform: scaleY(0.22) translate3d(0, 0, 0); }
  28% { opacity: 1; transform: scaleY(1.04) translate3d(0, 0, 0); }
  100% { opacity: 1; transform: scaleY(1) translate3d(0, 0, 0); }
}
@keyframes eira-bc-ribbon-text {
  0% { opacity: 0; transform: translate3d(-40px, 0, 0) skewX(-6deg); letter-spacing: 0.18em; }
  100% { opacity: 1; transform: translate3d(0, 0, 0) skewX(0deg); letter-spacing: 0.05em; }
}
@keyframes eira-bc-sheen {
  0% { transform: translate3d(-120%, 0, 0) skewX(-28deg); opacity: 0; }
  22% { opacity: 0.65; }
  68% { opacity: 0.45; }
  100% { transform: translate3d(260%, 0, 0) skewX(-28deg); opacity: 0; }
}
@keyframes eira-bc-lower-left {
  0% { opacity: 0; transform: translate3d(-32px, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-bc-lower-right {
  0% { opacity: 0; transform: translate3d(32px, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-bc-round-in {
  0% { opacity: 0; transform: scale3d(1.55, 1.55, 1); filter: blur(6px); }
  20% { opacity: 1; transform: scale3d(0.97, 0.97, 1); filter: blur(0px); }
  30% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  100% { opacity: 1; transform: scale3d(1.02, 1.02, 1); filter: blur(0px); }
}
@keyframes eira-bc-ready-in {
  0% { opacity: 0; transform: scale3d(1.42, 1.42, 1); filter: blur(5px); }
  12% { opacity: 1; transform: scale3d(0.98, 0.98, 1); filter: blur(0px); }
  20% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  90% { opacity: 1; transform: scale3d(1.02, 1.02, 1); filter: blur(0px); }
  100% { opacity: 0.85; transform: scale3d(0.98, 0.98, 1); filter: blur(0px); }
}
@keyframes eira-bc-fight-slam {
  0% { opacity: 0.25; transform: scale3d(3.4, 3.4, 1); filter: blur(12px); }
  12% { opacity: 1; transform: scale3d(0.95, 0.95, 1); filter: blur(0px); }
  20% { opacity: 1; transform: scale3d(1.03, 1.03, 1); filter: blur(0px); }
  78% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  100% { opacity: 0; transform: scale3d(1.12, 1.12, 1); filter: blur(2px); }
}
@keyframes eira-bc-fight-ghost {
  0% { opacity: 0.92; transform: scale3d(3.5, 3.5, 1); filter: blur(14px); }
  18% { opacity: 0.45; transform: scale3d(1.24, 1.24, 1); filter: blur(5px); }
  52% { opacity: 0; transform: scale3d(1.52, 1.52, 1); filter: blur(9px); }
  100% { opacity: 0; transform: scale3d(1.6, 1.6, 1); filter: blur(10px); }
}
@keyframes eira-bc-slash-line {
  0% { opacity: 0; transform: scaleX(0); }
  12% { opacity: 1; transform: scaleX(1.15); }
  26% { opacity: 1; transform: scaleX(1); }
  78% { opacity: 0.85; transform: scaleX(0.98); }
  100% { opacity: 0; transform: scaleX(0.35); }
}
@keyframes eira-bc-flare-core {
  0% { opacity: 0; transform: scale3d(0.4, 0.4, 1); }
  16% { opacity: 1; transform: scale3d(1.3, 1.3, 1); }
  62% { opacity: 0.8; transform: scale3d(1, 1, 1); }
  100% { opacity: 0; transform: scale3d(0.5, 0.5, 1); }
}
@keyframes eira-bc-outcome-in {
  0% { opacity: 0; transform: scale3d(1.48, 1.48, 1); filter: blur(8px); }
  12% { opacity: 1; transform: scale3d(0.97, 0.97, 1); filter: blur(0px); }
  19% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  88% { opacity: 1; transform: scale3d(1, 1, 1); filter: blur(0px); }
  100% { opacity: 0; transform: scale3d(0.95, 0.95, 1); filter: blur(2px); }
}
@keyframes eira-bc-rec-dot {
  0%, 100% { opacity: 1; transform: scale3d(1, 1, 1); }
  50% { opacity: 0.28; transform: scale3d(0.84, 0.84, 1); }
}
.eira-bc-ribbon-in {
  animation: eira-bc-ribbon-in 260ms cubic-bezier(0.2, 1, 0.32, 1) both;
}
.eira-bc-ribbon-text {
  animation: eira-bc-ribbon-text 340ms cubic-bezier(0.18, 1, 0.3, 1) 40ms both;
}
.eira-bc-sheen {
  animation: eira-bc-sheen 1.5s cubic-bezier(0.22, 1, 0.36, 1) 100ms both;
}
.eira-bc-lower-left {
  animation: eira-bc-lower-left 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-lower-right {
  animation: eira-bc-lower-right 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.eira-bc-round-in {
  animation: eira-bc-round-in 680ms cubic-bezier(0.18, 1, 0.3, 1) both;
}
.eira-bc-ready-in {
  animation: eira-bc-ready-in 2000ms cubic-bezier(0.2, 1, 0.32, 1) both;
}
.eira-bc-fight-slam {
  animation: eira-bc-fight-slam 1350ms cubic-bezier(0.14, 1, 0.28, 1) both;
}
.eira-bc-fight-ghost {
  animation: eira-bc-fight-ghost 1250ms cubic-bezier(0.14, 1, 0.28, 1) both;
}
.eira-bc-slash-line {
  animation: eira-bc-slash-line 1350ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-bc-flare-core {
  animation: eira-bc-flare-core 1300ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-bc-outcome-in {
  animation: eira-bc-outcome-in 2480ms cubic-bezier(0.2, 1, 0.32, 1) both;
}
.eira-bc-rec-dot {
  animation: eira-bc-rec-dot 1.1s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .eira-bc-ribbon-in,
  .eira-bc-ribbon-text,
  .eira-bc-sheen,
  .eira-bc-lower-left,
  .eira-bc-lower-right,
  .eira-bc-round-in,
  .eira-bc-ready-in,
  .eira-bc-fight-slam,
  .eira-bc-fight-ghost,
  .eira-bc-slash-line,
  .eira-bc-flare-core,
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
  subText: string;
}

const TONE_PALETTES: Readonly<Record<BroadcastStakesTone, TonePalette>> = {
  crimson: {
    barBg:
      'linear-gradient(90deg, rgba(120, 10, 26, 0.72) 0%, rgba(168, 16, 38, 0.88) 18%, rgba(190, 18, 44, 0.92) 50%, rgba(168, 16, 38, 0.88) 82%, rgba(120, 10, 26, 0.72) 100%)',
    edgeBorder: 'linear-gradient(90deg, rgba(251, 113, 133, 0.35) 0%, rgba(254, 205, 211, 0.82) 50%, rgba(251, 113, 133, 0.35) 100%)',
    accentGlow: '0 0 36px rgba(190, 18, 60, 0.52)',
    subText: '#fecdd3',
  },
  gold: {
    barBg:
      'linear-gradient(90deg, rgba(113, 52, 12, 0.76) 0%, rgba(180, 83, 9, 0.9) 20%, rgba(217, 119, 6, 0.94) 50%, rgba(180, 83, 9, 0.9) 80%, rgba(113, 52, 12, 0.76) 100%)',
    edgeBorder: 'linear-gradient(90deg, rgba(251, 191, 36, 0.4) 0%, rgba(254, 249, 195, 0.9) 50%, rgba(251, 191, 36, 0.4) 100%)',
    accentGlow: '0 0 38px rgba(245, 158, 11, 0.56)',
    subText: '#fef3c7',
  },
  amber: {
    barBg:
      'linear-gradient(90deg, rgba(124, 45, 18, 0.76) 0%, rgba(194, 65, 12, 0.9) 20%, rgba(234, 88, 12, 0.92) 50%, rgba(194, 65, 12, 0.9) 80%, rgba(124, 45, 18, 0.76) 100%)',
    edgeBorder: 'linear-gradient(90deg, rgba(251, 146, 60, 0.38) 0%, rgba(255, 237, 213, 0.85) 50%, rgba(251, 146, 60, 0.38) 100%)',
    accentGlow: '0 0 34px rgba(234, 88, 12, 0.52)',
    subText: '#ffedd5',
  },
  sky: {
    barBg:
      'linear-gradient(90deg, rgba(12, 74, 110, 0.76) 0%, rgba(3, 105, 161, 0.9) 20%, rgba(2, 132, 199, 0.92) 50%, rgba(3, 105, 161, 0.9) 80%, rgba(12, 74, 110, 0.76) 100%)',
    edgeBorder: 'linear-gradient(90deg, rgba(56, 189, 248, 0.4) 0%, rgba(224, 242, 254, 0.88) 50%, rgba(56, 189, 248, 0.4) 100%)',
    accentGlow: '0 0 34px rgba(14, 165, 233, 0.52)',
    subText: '#e0f2fe',
  },
};

// Tekken 8 brushed metallic chrome with warm rose-steel lower reflection (Ref 3, 5, 6, 8)
const TEKKEN_CHROME_STYLE: React.CSSProperties = {
  fontFamily: TEKKEN_FONT,
  backgroundImage:
    'linear-gradient(180deg, #ffffff 0%, #f8fafc 38%, #e2e8f0 56%, #f1c6cb 82%, #fda4af 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  WebkitTextStroke: '1.2px rgba(72, 10, 20, 0.72)',
};

const TEKKEN_CHROME_COOL_STYLE: React.CSSProperties = {
  fontFamily: TEKKEN_FONT,
  backgroundImage:
    'linear-gradient(180deg, #ffffff 0%, #f0f9ff 40%, #bae6fd 72%, #38bdf8 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  WebkitTextStroke: '1.2px rgba(8, 36, 62, 0.76)',
};

// Ref 3 crimson numeral gradient ("ROUND 1")
const TEKKEN_RED_NUMERAL_STYLE: React.CSSProperties = {
  fontFamily: TEKKEN_FONT,
  backgroundImage:
    'linear-gradient(180deg, #ff7084 0%, #ef4444 35%, #b91c1c 74%, #7f1d1d 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  WebkitTextStroke: '1.5px rgba(45, 4, 10, 0.85)',
};

function getOutcomeVisual(outcome: BroadcastOutcomeKind): {
  label: string;
  textStyle: React.CSSProperties;
  rimFilter: string;
  pillBorder: string;
  pillAccent: string;
} {
  switch (outcome) {
    case 'win':
      return {
        label: 'YOU WIN',
        textStyle: TEKKEN_CHROME_STYLE,
        rimFilter:
          'drop-shadow(0 4px 0 rgba(12, 8, 12, 0.96)) drop-shadow(0 0 18px rgba(251, 113, 133, 0.92)) drop-shadow(0 0 42px rgba(225, 29, 72, 0.72))',
        pillBorder: 'rgba(245, 158, 11, 0.65)',
        pillAccent: '#fcd34d',
      };
    case 'lose':
      return {
        label: 'YOU LOSE',
        textStyle: TEKKEN_CHROME_STYLE,
        rimFilter:
          'drop-shadow(0 4px 0 rgba(12, 6, 10, 0.98)) drop-shadow(0 0 22px rgba(220, 38, 38, 0.92)) drop-shadow(0 0 46px rgba(153, 27, 27, 0.75))',
        pillBorder: 'rgba(239, 68, 68, 0.6)',
        pillAccent: '#fca5a5',
      };
    case 'finish':
      return {
        label: 'FINISH!',
        textStyle: TEKKEN_CHROME_COOL_STYLE,
        rimFilter:
          'drop-shadow(0 4px 0 rgba(8, 12, 20, 0.96)) drop-shadow(0 0 20px rgba(56, 189, 248, 0.9)) drop-shadow(0 0 42px rgba(16, 185, 129, 0.65))',
        pillBorder: 'rgba(16, 185, 129, 0.6)',
        pillAccent: '#6ee7b7',
      };
    case 'draw':
      return {
        label: 'DRAW',
        textStyle: TEKKEN_CHROME_STYLE,
        rimFilter:
          'drop-shadow(0 4px 0 rgba(12, 8, 12, 0.96)) drop-shadow(0 0 20px rgba(245, 158, 11, 0.72))',
        pillBorder: 'rgba(245, 158, 11, 0.55)',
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
  highlightLinearProgress,
  onSkipHighlight,
}) => {
  if (phase === 'idle') return null;

  const showStakesRibbon = (phase === 'intro_shot_1' || phase === 'intro_shot_2') && Boolean(stakes);
  const showFighterFaceOff =
    gameType !== 'mazebot' && (phase === 'intro_shot_1' || phase === 'intro_shot_2');
  const isMaze = gameType === 'mazebot';
  const fightWord = isMaze ? 'GO!' : 'FIGHT';
  const palette = TONE_PALETTES[stakes?.tone ?? (isMaze ? 'sky' : 'crimson')];
  const rawLinear = highlightLinearProgress ?? highlightProgress ?? 0;
  const clampedProgress = Math.max(0, Math.min(1, Number.isFinite(rawLinear) ? rawLinear : 0));
  const highlightVisual = phase === 'end_highlight' ? getHighlightVisualState(clampedProgress) : null;
  const outcomeVisual = outcome ? getOutcomeVisual(outcome) : null;

  // Detect Tekken "ROUND 1" / "ROUND 2" style headline to render Ref 3 chrome + tall crimson numeral
  const roundHeadlineMatch = stakes?.headline.trim().match(/^ROUND\s+(\d+)$/i) ?? null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
      role="status"
      aria-live="polite"
    >
      <style>{OVERLAY_KEYFRAMES_CSS}</style>

      {/* Stakes Callout: Ref 3 metallic ROUND N stamp OR Ref 7 full-bleed crimson PROMOTION MATCH / FIGHT FOR NTH PLACE bar */}
      {showStakesRibbon && stakes && (
        roundHeadlineMatch ? (
          <div
            className="eira-bc-round-in absolute inset-x-0 top-[20%] flex flex-col items-center px-3 sm:top-[22%]"
            style={{ willChange: 'transform, opacity' }}
          >
            <div className="flex items-baseline justify-center gap-2 sm:gap-3">
              <span
                className="font-black italic uppercase tracking-[0.03em]"
                style={{
                  ...TEKKEN_CHROME_STYLE,
                  fontSize: 'clamp(3rem, 8.8vw, 6.2rem)',
                  lineHeight: 0.9,
                  filter:
                    'drop-shadow(0 5px 0 rgba(10, 6, 10, 0.96)) drop-shadow(0 0 22px rgba(225, 29, 72, 0.55))',
                }}
              >
                ROUND
              </span>
              <span
                className="font-black italic leading-none"
                style={{
                  ...TEKKEN_RED_NUMERAL_STYLE,
                  fontSize: 'clamp(4rem, 11.4vw, 8.1rem)',
                  lineHeight: 0.82,
                  filter:
                    'drop-shadow(0 6px 0 rgba(10, 4, 8, 0.98)) drop-shadow(0 0 28px rgba(239, 68, 68, 0.85))',
                }}
              >
                {roundHeadlineMatch[1]}
              </span>
            </div>
            {stakes.subline && (
              <div
                className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-rose-100/90 sm:text-xs"
                style={{
                  fontFamily: TEKKEN_FONT,
                  textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)',
                }}
              >
                {stakes.subline}
              </div>
            )}
          </div>
        ) : (
          /* Ref 7: Full-bleed translucent crimson PROMOTION MATCH / FIGHT FOR 5TH PLACE bar */
          <div
            className="eira-bc-ribbon-in absolute inset-x-0 top-[20%] w-full sm:top-[22%]"
            style={{ willChange: 'transform, opacity' }}
          >
            <div
              className="relative w-full overflow-hidden py-2.5 sm:py-3.5"
              style={{
                background: palette.barBg,
                boxShadow: palette.accentGlow,
              }}
            >
              <div
                className="absolute inset-x-0 top-0 h-[1.5px]"
                style={{ background: palette.edgeBorder }}
              />
              <div
                className="eira-bc-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.38) 50%, transparent 100%)',
                  willChange: 'transform, opacity',
                }}
              />
              <div className="eira-bc-ribbon-text relative z-10 flex flex-col items-center justify-center px-4 text-center">
                <div
                  className="font-black italic uppercase tracking-[0.05em] text-white"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    fontSize: 'clamp(1.75rem, 5.2vw, 3.85rem)',
                    lineHeight: 0.96,
                    textShadow:
                      '0 3px 0 rgba(25, 4, 8, 0.92), 0 0 22px rgba(255, 255, 255, 0.35)',
                  }}
                >
                  {stakes.headline}
                </div>
                {stakes.subline && (
                  <div
                    className="mt-1 text-xs font-bold uppercase tracking-[0.2em] sm:text-sm"
                    style={{
                      fontFamily: TEKKEN_FONT,
                      color: palette.subText,
                      textShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
                    }}
                  >
                    {stakes.subline}
                  </div>
                )}
              </div>
              <div
                className="absolute inset-x-0 bottom-0 h-[1.5px]"
                style={{ background: palette.edgeBorder }}
              />
            </div>
          </div>
        )
      )}

      {/* Fighter Face-Off Lower Third (clear of 3D robots and bottom control dock) */}
      {showFighterFaceOff && (
        <div className="eira-safe-bottom eira-safe-x absolute inset-x-0 bottom-16 flex items-end justify-between px-4 sm:bottom-20 sm:px-8">
          {phase === 'intro_shot_1' ? (
            <div
              key="faceoff-home"
              className="eira-bc-lower-left max-w-[min(86vw,24rem)] overflow-hidden border-l-4 border-sky-400 bg-[#07101f]/94 px-4 py-2.5 shadow-[0_12px_28px_rgba(2,6,18,0.78)]"
              style={{
                clipPath: 'polygon(0 0, 100% 0, 94% 100%, 0 100%)',
                willChange: 'transform, opacity',
              }}
            >
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">
                <span className="inline-block h-2 w-2 bg-sky-400" />
                <span>P1 · HOME CONTENDER</span>
              </div>
              <div
                className="mt-0.5 truncate text-2xl font-black italic uppercase tracking-[0.04em] text-white sm:text-3xl"
                style={{ fontFamily: TEKKEN_FONT, lineHeight: 1 }}
              >
                {homeName}
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                VS <span className="text-orange-300">{awayName}</span>
              </div>
            </div>
          ) : (
            <div />
          )}

          {phase === 'intro_shot_2' ? (
            <div
              key="faceoff-away"
              className="eira-bc-lower-right ml-auto max-w-[min(86vw,24rem)] overflow-hidden border-r-4 border-orange-500 bg-[#160b07]/94 px-4 py-2.5 text-right shadow-[0_12px_28px_rgba(2,6,18,0.78)]"
              style={{
                clipPath: 'polygon(6% 0, 100% 0, 100% 100%, 0 100%)',
                willChange: 'transform, opacity',
              }}
            >
              <div className="flex items-center justify-end gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-300">
                <span>P2 · AWAY CONTENDER</span>
                <span className="inline-block h-2 w-2 bg-orange-500" />
              </div>
              <div
                className="mt-0.5 truncate text-2xl font-black italic uppercase tracking-[0.04em] text-white sm:text-3xl"
                style={{ fontFamily: TEKKEN_FONT, lineHeight: 1 }}
              >
                {awayName}
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                VS <span className="text-sky-300">{homeName}</span>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Ref 5: READY Stamp (ultra-condensed Tekken 8 metallic italic chrome with crimson bevel) */}
      {phase === 'intro_zoom_ready' && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div
            className="eira-bc-ready-in flex flex-col items-center"
            style={{ willChange: 'transform, opacity' }}
          >
            <div
              className="font-black italic uppercase tracking-[0.03em]"
              style={{
                ...(isMaze ? TEKKEN_CHROME_COOL_STYLE : TEKKEN_CHROME_STYLE),
                fontSize: 'clamp(3.6rem, 11.2vw, 8.2rem)',
                lineHeight: 0.92,
                filter: isMaze
                  ? 'drop-shadow(0 6px 0 rgba(6, 12, 22, 0.96)) drop-shadow(0 0 24px rgba(14, 165, 233, 0.72))'
                  : 'drop-shadow(0 6px 0 rgba(16, 4, 8, 0.96)) drop-shadow(0 0 20px rgba(225, 29, 72, 0.65))',
              }}
            >
              READY
            </div>
          </div>
        </div>
      )}

      {/* Ref 4 → Ref 6: Huge crimson motion-blur FIGHT slam + blazing horizontal laser flare */}
      {phase === 'intro_fight' && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div className="relative flex w-full items-center justify-center">
            {/* Full-width blazing incandescent crimson-white laser beam (Ref 6) */}
            <div
              className="eira-bc-slash-line absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 sm:h-[4px]"
              style={{
                background: isMaze
                  ? 'linear-gradient(90deg, transparent 0%, #0284c7 14%, #bae6fd 38%, #ffffff 50%, #bae6fd 62%, #10b981 86%, transparent 100%)'
                  : 'linear-gradient(90deg, transparent 0%, #dc2626 12%, #fb7185 36%, #ffffff 50%, #fb7185 64%, #dc2626 88%, transparent 100%)',
                boxShadow: isMaze
                  ? '0 0 18px rgba(56, 189, 248, 1), 0 0 42px rgba(14, 165, 233, 0.85)'
                  : '0 0 18px rgba(244, 63, 94, 1), 0 0 44px rgba(225, 29, 72, 0.92), 0 0 72px rgba(249, 115, 22, 0.55)',
                willChange: 'transform, opacity',
              }}
            />
            {/* Hot center optical flare behind FIGHT */}
            <div
              aria-hidden="true"
              className="eira-bc-flare-core pointer-events-none absolute left-1/2 top-1/2 h-24 w-[min(70vw,36rem)] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                background: isMaze
                  ? 'radial-gradient(ellipse at center, rgba(224,242,254,0.65) 0%, rgba(14,165,233,0.32) 45%, transparent 72%)'
                  : 'radial-gradient(ellipse at center, rgba(255,228,230,0.68) 0%, rgba(225,29,72,0.42) 42%, transparent 72%)',
                willChange: 'transform, opacity',
              }}
            />

            {/* Ref 4: Oversized blurred crimson motion-zoom ghost slamming inward */}
            <div
              aria-hidden="true"
              className="eira-bc-fight-ghost pointer-events-none absolute font-black italic uppercase tracking-[0.02em]"
              style={{
                fontFamily: TEKKEN_FONT,
                fontSize: 'clamp(4.8rem, 15.5vw, 11.4rem)',
                lineHeight: 0.88,
                color: isMaze ? 'rgba(56, 189, 248, 0.9)' : 'rgba(244, 63, 94, 0.92)',
                textShadow: isMaze
                  ? '0 0 42px rgba(14, 165, 233, 0.95)'
                  : '0 0 46px rgba(225, 29, 72, 0.98)',
                willChange: 'transform, opacity',
              }}
            >
              {fightWord}
            </div>

            {/* Ref 6: Razor-sharp Tekken 8 metallic italic FIGHT */}
            <div
              className="eira-bc-fight-slam relative font-black italic uppercase tracking-[0.02em]"
              style={{
                ...(isMaze ? TEKKEN_CHROME_COOL_STYLE : TEKKEN_CHROME_STYLE),
                fontSize: 'clamp(4.6rem, 14.8vw, 10.6rem)',
                lineHeight: 0.88,
                filter: isMaze
                  ? 'drop-shadow(0 7px 0 rgba(6, 12, 22, 0.98)) drop-shadow(0 0 28px rgba(56, 189, 248, 0.95))'
                  : 'drop-shadow(0 7px 0 rgba(16, 4, 8, 0.98)) drop-shadow(0 0 24px rgba(244, 63, 94, 0.95)) drop-shadow(0 0 54px rgba(225, 29, 72, 0.72))',
                willChange: 'transform, opacity',
              }}
            >
              {fightWord}
            </div>
          </div>
        </div>
      )}

      {/* Ref 8: YOU WIN / YOU LOSE / FINISH! (2.5s glowing chrome stamp, disappears cleanly before 5s replay) */}
      {phase === 'end_banner' && outcomeVisual && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div
            className="eira-bc-outcome-in relative flex flex-col items-center text-center"
            style={{ willChange: 'transform, opacity' }}
          >
            <div
              className="font-black italic uppercase tracking-[0.03em]"
              style={{
                ...outcomeVisual.textStyle,
                fontSize: 'clamp(3.8rem, 12.6vw, 9.2rem)',
                lineHeight: 0.9,
                filter: outcomeVisual.rimFilter,
              }}
            >
              {outcomeVisual.label}
            </div>
            {(scoreText || outcomeSubtitle) && (() => {
              const normScore = scoreText?.trim().toUpperCase() ?? '';
              const normSub = outcomeSubtitle?.trim().toUpperCase() ?? '';
              const isDuplicate = Boolean(normScore && normSub && (normSub === normScore || normSub.includes(normScore)));
              return (
                <div
                  className="mt-4 inline-flex flex-wrap items-center justify-center gap-2.5 bg-[#090d16]/94 px-5 py-1.5 text-sm font-bold uppercase tracking-[0.14em] text-slate-100 shadow-[0_12px_28px_rgba(2,6,18,0.85)] sm:text-base"
                  style={{
                    fontFamily: TEKKEN_FONT,
                    border: `1px solid ${outcomeVisual.pillBorder}`,
                  }}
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

      {/* 8.0s Slow-Mo Final Goal / Ring-Out Instant Replay HUD */}
      {phase === 'end_highlight' && highlightVisual && (
        <>
          {/* Subtle cinema letterbox bars during slow-mo finish window */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 bg-[#020612]"
            style={{
              height: highlightVisual.isSlowMo ? 'clamp(20px, 4.4vh, 42px)' : '0px',
              transition: 'height 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#020612]"
            style={{
              height: highlightVisual.isSlowMo ? 'clamp(20px, 4.4vh, 42px)' : '0px',
              transition: 'height 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />

          {/* Subtle golden/crimson impact pulse flash at the decisive climax */}
          {highlightVisual.impactFlashOpacity > 0.005 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                opacity: highlightVisual.impactFlashOpacity,
                background:
                  'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.56) 0%, rgba(239, 68, 68, 0.28) 52%, transparent 84%)',
                transition: 'opacity 60ms linear',
              }}
            />
          )}

          <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-red-700 via-orange-500 to-red-700 opacity-85" />

          <div className="eira-safe-top eira-safe-x absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 sm:left-6 sm:top-5">
            <div className="inline-flex items-center gap-2 border border-red-500/45 bg-[#090d16]/94 px-3 py-1.5 shadow-[0_8px_20px_rgba(2,6,18,0.72)]">
              <span className="eira-bc-rec-dot inline-block h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-100 sm:text-xs">
                MATCH HIGHLIGHT · REPLAY
              </span>
            </div>

            {highlightVisual.isSlowMo ? (
              <div
                data-slowmo-badge="true"
                className="inline-flex items-center gap-2 border border-amber-400/80 bg-gradient-to-r from-rose-900/95 via-red-800/95 to-amber-700/95 px-3 py-1.5 shadow-[0_0_24px_rgba(245,158,11,0.45)]"
              >
                <span className="inline-block h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.95)]" />
                <span
                  className="text-xs font-black italic uppercase tracking-[0.12em] text-amber-100 sm:text-sm"
                  style={{ fontFamily: TEKKEN_FONT }}
                >
                  {highlightVisual.speedLabel}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center border border-slate-600/60 bg-[#090d16]/90 px-2.5 py-1.5 text-[11px] font-bold tabular-nums tracking-[0.14em] text-slate-300">
                {highlightVisual.speedLabel}
              </div>
            )}
          </div>

          {/* Full-bleed dark #020612 fade-out curtain into Bracket / Podium */}
          {highlightVisual.fadeOutOpacity > 0 && (
            <div
              aria-hidden="true"
              data-replay-fadeout="true"
              className="pointer-events-none fixed inset-0 z-20 bg-[#020612]"
              style={{
                opacity: highlightVisual.fadeOutOpacity,
                transition: 'opacity 75ms linear',
              }}
            />
          )}

          <div className="eira-safe-bottom eira-safe-x absolute inset-x-0 bottom-0 z-30 px-3 pb-3 sm:px-6 sm:pb-5">
            <div className="mx-auto flex max-w-4xl items-center gap-3">
              <div className="relative h-1.5 flex-1 overflow-hidden bg-slate-900/95 ring-1 ring-white/15">
                {/* Slow-mo zone marker at 50% */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-1/2 z-10 w-[2px] bg-amber-300/75"
                />
                <div
                  className={`h-full w-full origin-left ${
                    highlightVisual.isSlowMo
                      ? 'bg-gradient-to-r from-rose-600 via-amber-400 to-yellow-200'
                      : 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-400'
                  }`}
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
