import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RobotHeroPreview3D } from './RobotHeroPreview3D';
import { playTekkenImpactSfx, stopCinematicBackgroundBed } from './robotAnnouncer';
import { resolveRobotHex } from '../../soccer-arena/types';

export type VersusFaceOffStage =
  | 'vs-drop'
  | 'vs-impact'
  | 'split-slam'
  | 'faceoff-hold'
  | 'fade-out';

export interface VersusFaceOffOverlayProps {
  open: boolean;
  gameType: 'soccer' | 'sumo';
  bannerLabel?: string;
  stakesSubline?: string;
  homeTeam: string;
  awayTeam: string;
  homePlayerName?: string;
  awayPlayerName?: string;
  homeBodyColor?: string;
  homeArmColor?: string;
  awayBodyColor?: string;
  awayArmColor?: string;
  durationMs?: number;
  isFullscreen?: boolean;
  onStageChange?: (stage: VersusFaceOffStage) => void;
  onComplete: () => void;
}

const DEFAULT_VS_DURATION_MS = 5000;
const TEKKEN_FONT = '"Barlow Condensed", "Teko", "Arial Narrow", Impact, sans-serif';

/**
 * Pure stage timeline resolver for the 5.0-second Versus Face-Off storyboard:
 * - 0–750ms:     vs-drop      (giant VS. drops from 4.2x scale toward dead center)
 * - 750–1350ms:  vs-impact    (VS. slams into center with shockwave ring, micro shake & sparks)
 * - 1350–2150ms: split-slam   (neon lightning tears center; Home & Away panels slam in from edges)
 * - 2150–4400ms: faceoff-hold (Team Names above, facing 3D low-angle robots center, player nameplates below)
 * - 4400–5000ms: fade-out     (smooth obsidian fade out before invoking onComplete)
 */
export function getVersusStageForElapsed(
  elapsedMs: number,
  durationMs = DEFAULT_VS_DURATION_MS,
): VersusFaceOffStage {
  const total = Math.max(500, Number.isFinite(durationMs) ? durationMs : DEFAULT_VS_DURATION_MS);
  const scale = total / DEFAULT_VS_DURATION_MS;
  const t = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);

  if (t < 750 * scale) return 'vs-drop';
  if (t < 1350 * scale) return 'vs-impact';
  if (t < 2150 * scale) return 'split-slam';
  if (t < 4400 * scale) return 'faceoff-hold';
  return 'fade-out';
}

const VS_KEYFRAMES_CSS = `
@keyframes eira-vs-drop {
  0% { opacity: 0; transform: scale3d(4.2, 4.2, 1) translate3d(0, -18px, 0); }
  25% { opacity: 1; }
  100% { opacity: 1; transform: scale3d(1, 1, 1) translate3d(0, 0, 0); }
}
@keyframes eira-vs-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  14% { transform: translate3d(-7px, 5px, 0); }
  28% { transform: translate3d(7px, -6px, 0); }
  44% { transform: translate3d(-5px, -3px, 0); }
  62% { transform: translate3d(5px, 4px, 0); }
  80% { transform: translate3d(-2px, 1px, 0); }
}
@keyframes eira-vs-shockwave {
  0% { opacity: 0.95; transform: scale3d(0.25, 0.25, 1); border-width: 6px; }
  100% { opacity: 0; transform: scale3d(3.1, 3.1, 1); border-width: 1px; }
}
@keyframes eira-vs-spark-burst {
  0% { opacity: 1; transform: rotate(var(--spark-rot)) translate3d(18px, 0, 0) scaleX(0.4); }
  55% { opacity: 0.95; transform: rotate(var(--spark-rot)) translate3d(115px, 0, 0) scaleX(1.25); }
  100% { opacity: 0; transform: rotate(var(--spark-rot)) translate3d(175px, 0, 0) scaleX(0.3); }
}
@keyframes eira-vs-bolt-tear {
  0% { stroke-dashoffset: 1200; opacity: 0.4; }
  30% { opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes eira-vs-bolt-pulse {
  0%, 100% { opacity: 0.92; filter: drop-shadow(0 0 12px rgba(251, 191, 36, 0.95)) drop-shadow(0 0 28px rgba(239, 68, 68, 0.85)); }
  50% { opacity: 0.68; filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.7)) drop-shadow(0 0 16px rgba(239, 68, 68, 0.55)); }
}
@keyframes eira-vs-panel-left {
  0% { opacity: 0; transform: translate3d(-100%, 0, 0); }
  78% { opacity: 1; transform: translate3d(1.5%, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-vs-panel-right {
  0% { opacity: 0; transform: translate3d(100%, 0, 0); }
  78% { opacity: 1; transform: translate3d(-1.5%, 0, 0); }
  100% { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes eira-vs-banner-flash {
  0% { opacity: 0; transform: translate3d(0, -18px, 0) scale3d(0.92, 0.92, 1); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale3d(1, 1, 1); }
}
@keyframes eira-vs-speedlines {
  0% { background-position: 0 0; }
  100% { background-position: 240px 0; }
}
.eira-vs-drop {
  animation: eira-vs-drop 750ms cubic-bezier(0.16, 1, 0.24, 1) both;
}
.eira-vs-shake {
  animation: eira-vs-shake 420ms cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
}
.eira-vs-shockwave {
  animation: eira-vs-shockwave 620ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-vs-spark {
  animation: eira-vs-spark-burst 580ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-vs-bolt-tear {
  stroke-dasharray: 1200;
  animation: eira-vs-bolt-tear 420ms cubic-bezier(0.16, 1, 0.3, 1) both, eira-vs-bolt-pulse 1.3s ease-in-out 420ms infinite;
}
.eira-vs-panel-left {
  animation: eira-vs-panel-left 540ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-vs-panel-right {
  animation: eira-vs-panel-right 540ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-vs-banner-flash {
  animation: eira-vs-banner-flash 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.eira-vs-speedlines {
  animation: eira-vs-speedlines 1.1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .eira-vs-drop,
  .eira-vs-shake,
  .eira-vs-shockwave,
  .eira-vs-spark,
  .eira-vs-bolt-tear,
  .eira-vs-panel-left,
  .eira-vs-panel-right,
  .eira-vs-banner-flash,
  .eira-vs-speedlines {
    animation: none !important;
    transform: none !important;
    opacity: 1 !important;
  }
}
`;

const SPARK_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

const VS_CHROME_TEXT_STYLE: React.CSSProperties = {
  fontFamily: TEKKEN_FONT,
  backgroundImage:
    'linear-gradient(180deg, #ffffff 0%, #fef3c7 34%, #f59e0b 62%, #dc2626 92%, #7f1d1d 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  WebkitTextStroke: '2px rgba(28, 6, 10, 0.92)',
};

function safeHex(raw: string | undefined, fallback: string): string {
  if (!raw || !raw.trim()) return fallback;
  if (/^#[0-9a-fA-F]{6}$/.test(raw.trim())) return raw.trim().toUpperCase();
  return resolveRobotHex(raw.trim());
}

export const VersusFaceOffOverlay: React.FC<VersusFaceOffOverlayProps> = ({
  open,
  gameType,
  bannerLabel,
  stakesSubline,
  homeTeam,
  awayTeam,
  homePlayerName,
  awayPlayerName,
  homeBodyColor,
  homeArmColor,
  awayBodyColor,
  awayArmColor,
  durationMs = DEFAULT_VS_DURATION_MS,
  isFullscreen = false,
  onStageChange,
  onComplete,
}) => {
  const [stage, setStage] = useState<VersusFaceOffStage>('vs-drop');
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onStageChangeRef = useRef(onStageChange);
  onStageChangeRef.current = onStageChange;

  const finishOnce = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    stopCinematicBackgroundBed();
    onCompleteRef.current();
  }, []);

  useEffect(() => {
    if (!open) {
      completedRef.current = false;
      setStage('vs-drop');
      stopCinematicBackgroundBed();
      return;
    }

    completedRef.current = false;
    setStage('vs-drop');
    onStageChangeRef.current?.('vs-drop');

    const totalMs = Math.max(500, Number.isFinite(durationMs) ? durationMs : DEFAULT_VS_DURATION_MS);
    const scale = totalMs / DEFAULT_VS_DURATION_MS;
    const tImpact = Math.round(750 * scale);
    const tSplit = Math.round(1350 * scale);
    const tHold = Math.round(2150 * scale);
    const tFade = Math.round(4400 * scale);

    playTekkenImpactSfx('vs_drop_bed');

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        setStage('vs-impact');
        onStageChangeRef.current?.('vs-impact');
        playTekkenImpactSfx('vs_impact_drop');
      }, tImpact),
    );
    timers.push(
      setTimeout(() => {
        setStage('split-slam');
        onStageChangeRef.current?.('split-slam');
        playTekkenImpactSfx('vs_split_slam');
      }, tSplit),
    );
    timers.push(
      setTimeout(() => {
        setStage('faceoff-hold');
        onStageChangeRef.current?.('faceoff-hold');
      }, tHold),
    );
    timers.push(
      setTimeout(() => {
        setStage('fade-out');
        onStageChangeRef.current?.('fade-out');
        stopCinematicBackgroundBed();
      }, tFade),
    );
    timers.push(
      setTimeout(() => {
        finishOnce();
      }, totalMs),
    );

    return () => {
      for (const id of timers) clearTimeout(id);
      stopCinematicBackgroundBed();
    };
  }, [open, durationMs, finishOnce]);

  if (!open) return null;

  const panelsRevealed =
    stage === 'split-slam' || stage === 'faceoff-hold' || stage === 'fade-out';
  const showImpactBurst = stage === 'vs-impact';
  const isFadingOut = stage === 'fade-out';

  const resolvedHomeBody = safeHex(homeBodyColor, '#F05A1A');
  const resolvedHomeArm = safeHex(homeArmColor, resolvedHomeBody);
  const resolvedAwayBody = safeHex(awayBodyColor, '#0EA5E9');
  const resolvedAwayArm = safeHex(awayArmColor, resolvedAwayBody);

  const homeLabel = homeTeam.trim() || 'HOME';
  const awayLabel = awayTeam.trim() || 'AWAY';
  const homeSub = homePlayerName?.trim() || (gameType === 'sumo' ? 'P1 · SUMO BOT' : 'P1 · SOCCER BOT');
  const awaySub = awayPlayerName?.trim() || (gameType === 'sumo' ? 'P2 · SUMO BOT' : 'P2 · SOCCER BOT');

  return (
    <div
      data-vs-stage={stage}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      role="dialog"
      aria-modal="true"
      aria-label={`${homeLabel} versus ${awayLabel}`}
      className="fixed inset-0 z-[72] flex flex-col overflow-hidden bg-[#020612] select-none"
      style={{
        opacity: isFadingOut ? 0 : 1,
        transition: 'opacity 560ms cubic-bezier(0.4, 0, 0.2, 1)',
      }}
    >
      <style>{VS_KEYFRAMES_CSS}</style>

      {/* Main arena stage (micro-shakes on vs-impact) */}
      <div
        className={`relative flex h-full w-full flex-col overflow-hidden ${
          showImpactBurst ? 'eira-vs-shake' : ''
        }`}
      >
        {/* Subtle broadcast studio base lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(220, 38, 38, 0.2) 0%, rgba(15, 23, 42, 0.45) 48%, rgba(2, 6, 18, 0.98) 100%)',
          }}
        />

        {/* Top Stakes Header Banner + Unobtrusive Skip button */}
        <div className="eira-safe-top eira-safe-x relative z-30 flex items-start justify-between px-4 pt-3 sm:px-6 sm:pt-5">
          <div className="w-[76px] shrink-0" aria-hidden="true" />
          <div className="eira-vs-banner-flash flex flex-col items-center text-center">
            {bannerLabel && (
              <div className="inline-flex items-center gap-2 border border-amber-400/65 bg-gradient-to-r from-red-950/95 via-rose-900/95 to-amber-900/95 px-4 py-1.5 shadow-[0_0_26px_rgba(239,68,68,0.45)]">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]" />
                <span
                  className="text-sm font-black italic uppercase tracking-[0.14em] text-amber-100 sm:text-lg"
                  style={{ fontFamily: TEKKEN_FONT }}
                >
                  {bannerLabel}
                </span>
              </div>
            )}
            {stakesSubline && (
              <div
                className="mt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300 sm:text-xs"
                style={{ fontFamily: TEKKEN_FONT }}
              >
                {stakesSubline}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={finishOnce}
            className="inline-flex min-h-[44px] min-w-[76px] shrink-0 items-center justify-center border border-slate-400/35 bg-[#0a1222]/95 px-3 py-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-200 transition-transform duration-150 hover:-translate-y-0.5 hover:border-amber-400 hover:text-white active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            Skip →
          </button>
        </div>

        {/* Two-Side Hero Split Stage (always mounted so 3D robots preload cleanly before panels slam in!) */}
        <div className="relative z-10 flex min-h-0 flex-1 items-stretch">
          {/* LEFT / HOME CONTENDER PANEL */}
          <div
            className={`relative flex w-1/2 flex-col items-center justify-between overflow-hidden px-2 py-4 sm:px-6 sm:py-8 ${
              panelsRevealed ? 'eira-vs-panel-left opacity-100' : 'pointer-events-none opacity-0'
            }`}
            style={{
              background:
                'linear-gradient(125deg, rgba(12, 74, 110, 0.56) 0%, rgba(240, 90, 26, 0.24) 55%, rgba(2, 6, 18, 0.96) 100%)',
            }}
          >
            {/* Dynamic horizontal energy speed-lines */}
            <div
              aria-hidden="true"
              className="eira-vs-speedlines pointer-events-none absolute inset-0 opacity-30"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, transparent 0px, transparent 14px, rgba(56, 189, 248, 0.35) 14px, rgba(56, 189, 248, 0.35) 15px, transparent 15px, transparent 34px, rgba(249, 115, 22, 0.28) 34px, rgba(249, 115, 22, 0.28) 36px)',
              }}
            />

            {/* TOP: Bold Home Team Name */}
            <div className="relative z-10 flex w-full flex-col items-center text-center">
              <div className="inline-flex items-center gap-1.5 border border-sky-400/50 bg-[#071527]/95 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-sky-300">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: resolvedHomeBody }}
                />
                <span>HOME</span>
              </div>
              <h2
                className="mt-1.5 max-w-full truncate px-2 font-black italic uppercase tracking-[0.04em] text-white"
                style={{
                  fontFamily: TEKKEN_FONT,
                  fontSize: 'clamp(1.5rem, 4.6vw, 3.6rem)',
                  lineHeight: 0.94,
                  textShadow:
                    '0 4px 0 rgba(4, 10, 22, 0.96), 0 0 24px rgba(56, 189, 248, 0.6)',
                }}
              >
                {homeLabel}
              </h2>
            </div>

            {/* CENTER: Real 3D Low-Angle Robot Facing RIGHT Toward Rival */}
            <div className="relative z-10 my-auto flex items-center justify-center">
              <RobotHeroPreview3D
                gameType={gameType}
                bodyColor={resolvedHomeBody}
                armColor={resolvedHomeArm}
                facing="right"
                size="lg"
              />
            </div>

            {/* BOTTOM: Crisp Robot / Player Nameplate Pill */}
            <div className="relative z-10 mb-2 flex max-w-full items-center gap-2 border-l-4 border-sky-400 bg-[#07101f]/95 px-3 py-1.5 shadow-[0_10px_24px_rgba(2,6,18,0.85)] sm:px-5 sm:py-2">
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: resolvedHomeBody }}
                aria-hidden="true"
              />
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: resolvedHomeArm }}
                aria-hidden="true"
              />
              <span
                className="truncate text-sm font-black uppercase tracking-[0.12em] text-slate-100 sm:text-lg"
                style={{ fontFamily: TEKKEN_FONT }}
              >
                {homeSub}
              </span>
            </div>
          </div>

          {/* RIGHT / AWAY CONTENDER PANEL */}
          <div
            className={`relative flex w-1/2 flex-col items-center justify-between overflow-hidden px-2 py-4 sm:px-6 sm:py-8 ${
              panelsRevealed ? 'eira-vs-panel-right opacity-100' : 'pointer-events-none opacity-0'
            }`}
            style={{
              background:
                'linear-gradient(235deg, rgba(153, 27, 27, 0.56) 0%, rgba(245, 158, 11, 0.24) 55%, rgba(2, 6, 18, 0.96) 100%)',
            }}
          >
            {/* Opposing horizontal energy speed-lines */}
            <div
              aria-hidden="true"
              className="eira-vs-speedlines pointer-events-none absolute inset-0 opacity-30"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, transparent 0px, transparent 14px, rgba(244, 63, 94, 0.35) 14px, rgba(244, 63, 94, 0.35) 15px, transparent 15px, transparent 34px, rgba(251, 191, 36, 0.28) 34px, rgba(251, 191, 36, 0.28) 36px)',
              }}
            />

            {/* TOP: Bold Away Team Name */}
            <div className="relative z-10 flex w-full flex-col items-center text-center">
              <div className="inline-flex items-center gap-1.5 border border-orange-400/50 bg-[#220c08]/95 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-300">
                <span>AWAY</span>
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: resolvedAwayBody }}
                />
              </div>
              <h2
                className="mt-1.5 max-w-full truncate px-2 font-black italic uppercase tracking-[0.04em] text-white"
                style={{
                  fontFamily: TEKKEN_FONT,
                  fontSize: 'clamp(1.5rem, 4.6vw, 3.6rem)',
                  lineHeight: 0.94,
                  textShadow:
                    '0 4px 0 rgba(22, 6, 8, 0.96), 0 0 24px rgba(249, 115, 22, 0.6)',
                }}
              >
                {awayLabel}
              </h2>
            </div>

            {/* CENTER: Real 3D Low-Angle Robot Facing LEFT Toward Rival */}
            <div className="relative z-10 my-auto flex items-center justify-center">
              <RobotHeroPreview3D
                gameType={gameType}
                bodyColor={resolvedAwayBody}
                armColor={resolvedAwayArm}
                facing="left"
                size="lg"
              />
            </div>

            {/* BOTTOM: Crisp Robot / Player Nameplate Pill */}
            <div className="relative z-10 mb-2 flex max-w-full items-center gap-2 border-r-4 border-orange-500 bg-[#180a08]/95 px-3 py-1.5 shadow-[0_10px_24px_rgba(2,6,18,0.85)] sm:px-5 sm:py-2">
              <span
                className="truncate text-sm font-black uppercase tracking-[0.12em] text-slate-100 sm:text-lg"
                style={{ fontFamily: TEKKEN_FONT }}
              >
                {awaySub}
              </span>
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: resolvedAwayBody }}
                aria-hidden="true"
              />
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: resolvedAwayArm }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* CENTER VERTICAL NEON LIGHTNING TEAR (appears on split-slam -> fade-out) */}
        {panelsRevealed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 z-20 flex w-24 -translate-x-1/2 items-center justify-center sm:w-32"
          >
            <svg
              viewBox="0 0 120 800"
              preserveAspectRatio="none"
              className="h-full w-full overflow-visible"
            >
              {/* Outer crimson-amber glow stroke */}
              <polyline
                points="66,0 44,120 74,210 38,335 78,425 42,540 72,665 52,800"
                fill="none"
                stroke="#EF4444"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="eira-vs-bolt-tear opacity-70"
              />
              {/* Mid blazing amber lightning core */}
              <polyline
                points="66,0 44,120 74,210 38,335 78,425 42,540 72,665 52,800"
                fill="none"
                stroke="#FBBF24"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="eira-vs-bolt-tear"
              />
              {/* Incandescent white plasma center */}
              <polyline
                points="66,0 44,120 74,210 38,335 78,425 42,540 72,665 52,800"
                fill="none"
                stroke="#FFFBEB"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="eira-vs-bolt-tear"
              />
            </svg>
          </div>
        )}

        {/* CENTER IMPACT SHOCKWAVE RING + METALLIC SPARKS (on vs-impact) */}
        {showImpactBurst && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          >
            <div className="eira-vs-shockwave h-44 w-44 rounded-full border-amber-300 shadow-[0_0_48px_rgba(245,158,11,0.9),inset_0_0_24px_rgba(239,68,68,0.85)]" />
            {SPARK_ANGLES.map((deg) => (
              <span
                key={deg}
                className="eira-vs-spark absolute h-[3px] w-14 rounded-full bg-gradient-to-r from-white via-amber-300 to-red-500 shadow-[0_0_12px_rgba(251,191,36,0.95)]"
                style={{ '--spark-rot': `${deg}deg` } as React.CSSProperties}
              />
            ))}
          </div>
        )}

        {/* DEAD-CENTER GIANT BRUSHED-METAL / CRIMSON "VS." EMBLEM */}
        <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center">
          <div
            className={`relative flex items-center justify-center ${
              stage === 'vs-drop' ? 'eira-vs-drop' : ''
            }`}
            style={{
              transform: panelsRevealed ? 'scale3d(0.84, 0.84, 1)' : 'scale3d(1, 1, 1)',
              transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
              willChange: 'transform, opacity',
            }}
          >
            {/* Radial fire aura behind VS. */}
            <div
              aria-hidden="true"
              className="absolute h-40 w-40 rounded-full sm:h-52 sm:w-52"
              style={{
                background:
                  'radial-gradient(circle, rgba(251, 191, 36, 0.42) 0%, rgba(220, 38, 38, 0.32) 45%, transparent 72%)',
              }}
            />
            <span
              className="relative font-black italic tracking-[-0.04em]"
              style={{
                ...VS_CHROME_TEXT_STYLE,
                fontSize: 'clamp(4.4rem, 13vw, 9.5rem)',
                lineHeight: 0.85,
                filter:
                  'drop-shadow(0 8px 0 rgba(12, 4, 8, 0.98)) drop-shadow(0 0 28px rgba(245, 158, 11, 0.88)) drop-shadow(0 0 58px rgba(220, 38, 38, 0.75))',
              }}
            >
              VS.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
