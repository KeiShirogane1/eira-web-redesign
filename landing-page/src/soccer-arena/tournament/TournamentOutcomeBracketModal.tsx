import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BarChart3, Crown, Eye, LogOut, Trophy, X } from 'lucide-react';
import { ChampionConfetti } from './ChampionConfetti';
import {
  isConsolationPlacementNode,
  isGrandFinalNode,
  ManagementStyleBracket,
  type ManagementBracketNode,
} from './ManagementStyleBracket';

export type OutcomeBracketNode = ManagementBracketNode;

export type BracketCinemaPhase = 'spotlight-result' | 'slide-next' | 'fade-enter' | 'overview';
export type BracketEliminationStage = 'lock' | 'eliminate' | 'hold' | null;

// Slower, expressive 6.8s 3-beat elimination bracket choreography:
// - Beat 1 (0 -> 3600ms): 0–700ms tight camera lock -> 700–2500ms opponent elimination sequence -> 2500–3600ms clean 1.1s hold
// - Beat 2 (3600 -> 6000ms): 2.4s smooth glide along glowing connector into next room
// - Beat 3 (6000 -> 6800ms): 0.8s smooth dark fade & auto-enter next room
export const BEAT1_LOCK_END_MS = 700;
export const BEAT1_ELIM_END_MS = 2500;
export const BEAT1_END_MS = 3600;
export const BEAT2_END_MS = 6000;
export const BEAT3_FIRE_MS = 6750;
export const BEAT3_TOTAL_MS = 6800;

export function getOutcomeBracketTimelineState(
  elapsedMs: number,
  shouldAutoTransition: boolean,
): {
  phase: BracketCinemaPhase;
  elimStage: BracketEliminationStage;
} {
  const safeMs = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const phase: BracketCinemaPhase = shouldAutoTransition
    ? safeMs < BEAT1_END_MS
      ? 'spotlight-result'
      : safeMs < BEAT2_END_MS
        ? 'slide-next'
        : 'fade-enter'
    : safeMs < BEAT1_END_MS
      ? 'spotlight-result'
      : 'overview';

  if (phase !== 'spotlight-result') {
    return { phase, elimStage: null };
  }
  const elimStage: BracketEliminationStage =
    safeMs < BEAT1_LOCK_END_MS
      ? 'lock'
      : safeMs < BEAT1_ELIM_END_MS
        ? 'eliminate'
        : 'hold';
  return { phase, elimStage };
}

export interface TournamentOutcomeBracketModalProps {
  outcome: 'win' | 'lose' | 'champion';
  myTeamName?: string;
  homeTeam?: string;
  awayTeam?: string;
  scoreHome?: number;
  scoreAway?: number;
  matchLabel?: string;
  nextRoomLabel?: string;
  opponentAlreadyHere?: boolean;
  subtitle?: string;
  bracket: OutcomeBracketNode[];
  highlightMatchId?: string;
  destMatchId?: string;
  showPlacementSection?: boolean;
  /**
   * When true (defaults to Boolean(onEnterNextRoom)), plays the 3-beat cinematic
   * bracket camera sequence and automatically invokes onEnterNextRoom() with zero click needed.
   */
  autoTransition?: boolean;
  /** Freezes the auto-transition timer while another modal (e.g. Ranking & History) is open on top. */
  pauseAutoTransition?: boolean;
  /** Expands modal to full-screen broadcast framing when the arena/controller is in fullscreen. */
  isFullscreen?: boolean;
  onEnterNextRoom?: () => void;
  onViewPodium?: () => void;
  onViewRankingHistory?: () => void;
  onWatchLive?: () => void;
  onDismiss?: () => void;
  onExit?: () => void;
}

export function TournamentOutcomeBracketModal({
  outcome,
  myTeamName,
  homeTeam,
  awayTeam,
  scoreHome,
  scoreAway,
  matchLabel,
  nextRoomLabel,
  opponentAlreadyHere,
  subtitle,
  bracket,
  highlightMatchId,
  destMatchId,
  showPlacementSection = true,
  autoTransition,
  pauseAutoTransition = false,
  isFullscreen = false,
  onEnterNextRoom,
  onViewPodium,
  onViewRankingHistory,
  onWatchLive,
  onDismiss,
  onExit,
}: TournamentOutcomeBracketModalProps) {
  const isWin = outcome === 'win' || outcome === 'champion';
  const isChampion = outcome === 'champion';
  const shouldAutoTransition = Boolean(
    (autoTransition ?? Boolean(onEnterNextRoom)) && onEnterNextRoom,
  );
  const nextRoomDisplay = nextRoomLabel || 'Next Room';

  const {
    mainRoundCount,
    hasConsolation,
    hasHighlightInBracket,
    hasDestInBracket,
    hasGrandFinalWinner,
    foughtMatchNode,
  } = useMemo(() => {
    const roundSet = new Set<number>();
    let consolation = false;
    let hasHighlight = false;
    let hasDest = false;
    let gfWinner = false;
    let foughtNode: OutcomeBracketNode | null = null;
    for (const m of bracket) {
      if (highlightMatchId && m.id === highlightMatchId) {
        hasHighlight = true;
        foughtNode = m;
      }
      if (destMatchId && m.id === destMatchId) hasDest = true;
      if (isGrandFinalNode(m) && (m.winner === 'home' || m.winner === 'away')) {
        gfWinner = true;
      }
      if (isConsolationPlacementNode(m)) {
        if (!m.isBye) consolation = true;
      } else {
        roundSet.add(m.roundIndex);
      }
    }
    return {
      mainRoundCount: roundSet.size,
      hasConsolation: consolation,
      hasHighlightInBracket: hasHighlight,
      hasDestInBracket: hasDest,
      hasGrandFinalWinner: gfWinner,
      foughtMatchNode: foughtNode,
    };
  }, [bracket, highlightMatchId, destMatchId]);

  const defeatedTeamName = useMemo(() => {
    const cleanName = (raw?: string | null) => {
      const t = (raw ?? '').trim();
      const u = t.toUpperCase();
      if (!t || u === 'TBD' || u === 'BYE' || u === 'WAITING' || u === 'OPEN') return null;
      return t;
    };
    if (foughtMatchNode?.winner === 'home') return cleanName(foughtMatchNode.awayTeam);
    if (foughtMatchNode?.winner === 'away') return cleanName(foughtMatchNode.homeTeam);
    if (scoreHome !== undefined && scoreAway !== undefined && scoreHome !== scoreAway) {
      return scoreHome > scoreAway ? cleanName(awayTeam) : cleanName(homeTeam);
    }
    return null;
  }, [awayTeam, foughtMatchNode, homeTeam, scoreAway, scoreHome]);

  const hasCrownedChampion = isChampion || hasGrandFinalWinner;

  const onEnterNextRoomRef = useRef(onEnterNextRoom);
  onEnterNextRoomRef.current = onEnterNextRoom;

  const sequenceKey = `${outcome}:${highlightMatchId ?? ''}:${destMatchId ?? ''}:${shouldAutoTransition ? 'auto' : 'stay'}`;
  const elapsedRef = useRef<number>(0);
  const enteredNextRoomRef = useRef<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  // Reset timeline whenever a fresh match outcome opens
  useEffect(() => {
    elapsedRef.current = 0;
    enteredNextRoomRef.current = false;
    setElapsedMs(0);
  }, [sequenceKey]);

  // Pause-safe 3-beat choreography clock (auto-enters at ~6750ms over 6.8s; pulls back to overview at 3600ms if final)
  useEffect(() => {
    if (pauseAutoTransition) return;
    if (enteredNextRoomRef.current) return;
    if (!shouldAutoTransition && elapsedRef.current >= BEAT1_END_MS) return;

    let lastTick = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(250, Math.max(0, now - lastTick));
      lastTick = now;
      elapsedRef.current += dt;

      if (shouldAutoTransition) {
        const clamped = Math.min(BEAT3_TOTAL_MS, elapsedRef.current);
        setElapsedMs(clamped);
        if (clamped >= BEAT3_FIRE_MS && !enteredNextRoomRef.current) {
          enteredNextRoomRef.current = true;
          window.clearInterval(intervalId);
          onEnterNextRoomRef.current?.();
        }
      } else {
        const clamped = Math.min(BEAT1_END_MS, elapsedRef.current);
        setElapsedMs(clamped);
        if (clamped >= BEAT1_END_MS) {
          window.clearInterval(intervalId);
        }
      }
    }, 40);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [sequenceKey, shouldAutoTransition, pauseAutoTransition]);

  const handleSkipToNextRoom = useCallback(() => {
    if (enteredNextRoomRef.current) return;
    enteredNextRoomRef.current = true;
    elapsedRef.current = BEAT3_TOTAL_MS;
    setElapsedMs(BEAT3_TOTAL_MS);
    onEnterNextRoomRef.current?.();
  }, []);

  const { phase, elimStage } = getOutcomeBracketTimelineState(elapsedMs, shouldAutoTransition);

  const isFadingOut = shouldAutoTransition && phase === 'fade-enter';
  const progressPct = shouldAutoTransition
    ? Math.min(100, Math.max(0, (elapsedMs / BEAT3_FIRE_MS) * 100))
    : 0;
  const remainingSecs = shouldAutoTransition
    ? Math.max(0, Math.ceil((BEAT3_FIRE_MS - elapsedMs) / 1000))
    : 0;

  const cameraFocusMatchId =
    phase === 'spotlight-result'
      ? hasHighlightInBracket
        ? highlightMatchId ?? null
        : null
      : phase === 'slide-next' || phase === 'fade-enter'
        ? hasDestInBracket
          ? destMatchId ?? null
          : null
        : null;

  const animateResultMatchId =
    phase === 'spotlight-result' && hasHighlightInBracket ? highlightMatchId ?? null : null;

  const pulseDestMatchId =
    (phase === 'slide-next' || phase === 'fade-enter') && hasDestInBracket
      ? destMatchId ?? null
      : null;

  const dimUnfocused = Boolean(cameraFocusMatchId);

  const modalWidthClass =
    mainRoundCount <= 1
      ? 'max-w-3xl'
      : mainRoundCount === 2
        ? 'max-w-5xl'
        : 'max-w-6xl';

  const topAccentClass = isChampion
    ? 'from-amber-400 via-[#F05A1A] to-emerald-400'
    : isWin
      ? 'from-emerald-400 via-teal-400 to-sky-400'
      : 'from-rose-500 via-[#F05A1A] to-amber-400';

  const hasScore =
    Boolean(homeTeam && awayTeam) &&
    scoreHome !== undefined &&
    scoreAway !== undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-cinema-phase={phase}
      data-elim-stage={elimStage ?? undefined}
      className={`fixed inset-0 z-50 flex items-center justify-center transition-opacity duration-[750ms] ease-out ${
        isFullscreen ? 'bg-[#020612] p-0' : 'bg-[#020612]/90 p-1.5 sm:p-4'
      } ${isFadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      {isChampion && <ChampionConfetti />}
      <div
        className={`flex flex-col overflow-hidden bg-[#070d19] transition-[transform,opacity] duration-[750ms] ease-out ${
          isFullscreen
            ? 'h-full w-full max-w-none max-h-none rounded-none border-0'
            : `h-[86dvh] max-h-[86dvh] sm:h-[88dvh] sm:max-h-[88dvh] w-full rounded-2xl border border-white/[0.12] shadow-[0_24px_72px_rgba(0,0,0,0.85)] ${modalWidthClass}`
        } ${isFadingOut ? 'scale-[1.02] opacity-0' : 'scale-100 opacity-100'}`}
      >
        {/* Crisp 3px Top Status Accent Bar (clean architectural framing — no harsh neon box border) */}
        <div className={`h-[3px] w-full shrink-0 bg-gradient-to-r ${topAccentClass}`} aria-hidden="true" />

        {/* BROADCAST RESULT HEADER (Widescreen single-row on desktop, compact stack on phones) */}
        <div
          className={`flex shrink-0 flex-col gap-1.5 border-b border-white/[0.08] px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-3 ${
            isChampion
              ? 'bg-gradient-to-r from-amber-500/[0.12] via-[#0b1324] to-[#070d19]'
              : isWin
                ? 'bg-gradient-to-r from-emerald-500/[0.12] via-[#0b1324] to-[#070d19]'
                : 'bg-gradient-to-r from-rose-500/[0.12] via-[#0b1324] to-[#070d19]'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:h-11 sm:w-11 ${
                isChampion
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : isWin
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-rose-500/55 bg-rose-500/15 text-rose-300'
              }`}
            >
              {isChampion ? (
                <Crown className="h-4 w-4 sm:h-6 sm:w-6" aria-hidden="true" />
              ) : isWin ? (
                <Trophy className="h-4 w-4 sm:h-6 sm:w-6" aria-hidden="true" />
              ) : (
                <X className="h-4 w-4 stroke-[2.75] sm:h-6 sm:w-6" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={`font-display text-lg font-black uppercase leading-none tracking-tight sm:text-2xl ${
                    isChampion
                      ? 'text-amber-300'
                      : isWin
                        ? 'text-emerald-300'
                        : 'text-rose-400'
                  }`}
                >
                  {isChampion ? 'TOURNAMENT CHAMPION' : isWin ? 'YOU WIN!' : 'YOU LOSE'}
                </h2>
                {matchLabel && (
                  <span className="rounded-md border border-white/[0.12] bg-[#040914] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {matchLabel}
                  </span>
                )}
                {phase === 'spotlight-result' &&
                  (elimStage === 'eliminate' || elimStage === 'hold') &&
                  isWin &&
                  defeatedTeamName && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/60 bg-red-500/18 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-200">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-400"
                        aria-hidden="true"
                      />
                      <span>{`${defeatedTeamName.toUpperCase()} ELIMINATED`}</span>
                    </span>
                  )}
                {shouldAutoTransition && (phase === 'slide-next' || phase === 'fade-enter') && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                      pauseAutoTransition
                        ? 'border-slate-500/50 bg-slate-800/80 text-slate-200'
                        : isWin
                          ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                          : 'border-amber-400/60 bg-amber-500/18 text-amber-200'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        pauseAutoTransition
                          ? 'bg-slate-400'
                          : isWin
                            ? 'animate-pulse bg-emerald-300'
                            : 'animate-pulse bg-amber-300'
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {pauseAutoTransition
                        ? 'TRANSITION PAUSED'
                        : `MOVING TO ${nextRoomDisplay.toUpperCase()}…`}
                    </span>
                  </span>
                )}
              </div>
              <p className="mt-0.5 line-clamp-2 font-mono text-[10.5px] leading-snug text-slate-300 sm:mt-1 sm:text-xs">
                {shouldAutoTransition
                  ? phase === 'slide-next' || phase === 'fade-enter'
                    ? `Entering ${nextRoomDisplay} automatically — tap Ready once inside to start.`
                    : elimStage === 'lock'
                      ? `Final score locked — spotlighting ${matchLabel || 'match result'}…`
                      : isWin && defeatedTeamName
                        ? `${defeatedTeamName} eliminated — advancing to ${nextRoomDisplay}.`
                        : subtitle ||
                          (isWin
                            ? `Victory locked — advancing to ${nextRoomDisplay}.`
                            : `Match recorded — sliding to ${nextRoomDisplay}.`)
                  : subtitle ||
                    (isChampion
                      ? `${myTeamName || homeTeam || 'YOUR TEAM'} won the Tournament!`
                      : isWin
                        ? nextRoomLabel
                          ? `Advancing to ${nextRoomLabel} — enter the room and tap Ready to start.`
                          : 'Advancing to the next round!'
                        : onEnterNextRoom
                          ? nextRoomLabel
                            ? `Moving to ${nextRoomLabel} — enter the room first, then both sides tap Ready.`
                            : 'Moving to placement match!'
                          : 'Eliminated from the bracket. View your final ranking & history or spectate live matches.')}
              </p>
            </div>
          </div>

          {hasScore && (
            <div className="flex shrink-0 items-center justify-between gap-2 self-start rounded-xl border border-white/[0.10] bg-[#040914] px-2.5 py-1 font-mono text-[11px] font-extrabold sm:self-center sm:gap-2.5 sm:px-3.5 sm:py-2 sm:text-xs">
              <span className="max-w-[130px] truncate uppercase text-slate-100 sm:max-w-[180px]">
                {homeTeam}
              </span>
              <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 tabular-nums text-amber-300 sm:px-2">
                {scoreHome} – {scoreAway}
              </span>
              <span className="max-w-[130px] truncate uppercase text-slate-100 sm:max-w-[180px]">
                {awayTeam}
              </span>
            </div>
          )}
        </div>

        {/* MANAGEMENT-STYLE TOURNAMENT BRACKET (Cinematic camera focus + Auto-fit + Pinch zoom) */}
        <div
          className={`flex min-h-0 flex-1 flex-col overflow-hidden bg-[#040914]/60 ${
            isFullscreen ? 'p-1 sm:p-2.5' : 'p-1.5 sm:p-3.5'
          }`}
        >
          <ManagementStyleBracket
            nodes={bracket}
            myTeamName={myTeamName}
            highlightMatchId={highlightMatchId}
            destMatchId={destMatchId}
            destTone={isWin ? 'emerald' : 'amber'}
            cameraFocusMatchId={cameraFocusMatchId}
            cameraFocusScale={phase === 'spotlight-result' ? 1.62 : 1.48}
            animateResultMatchId={animateResultMatchId}
            resultAnimStage={elimStage}
            pauseCinema={pauseAutoTransition}
            dimUnfocused={dimUnfocused}
            pulseDestMatchId={pulseDestMatchId}
            showPlacementSection={showPlacementSection}
            compact
            autoFit
            initialZoom={hasConsolation ? 0.9 : 0.96}
            emptyMessage="Match Complete"
            className="h-full min-h-0 flex-1"
            layoutKey={`outcome-${outcome}-${bracket.length}-${highlightMatchId ?? ''}-${destMatchId ?? ''}`}
          />
        </div>

        {/* FOOTER: Compact auto-transition broadcast strip OR Full static post-tournament actions */}
        {shouldAutoTransition ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] bg-[#050a15] px-3 py-2 sm:flex-nowrap sm:gap-4 sm:px-5 sm:py-2.5">
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {onViewPodium && hasCrownedChampion && (
                <button
                  type="button"
                  onClick={onViewPodium}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/75 bg-amber-400 px-3 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.28)] transition-colors hover:bg-amber-300 active:scale-[0.98] sm:px-3.5 sm:text-xs"
                >
                  <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>View Champion Podium</span>
                </button>
              )}
              {onViewRankingHistory && (
                <button
                  type="button"
                  onClick={onViewRankingHistory}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/12 px-3 py-1.5 font-mono text-[11px] font-extrabold text-amber-200 transition-colors hover:border-amber-300/75 hover:bg-amber-500/22 hover:text-white active:scale-[0.98] sm:px-3.5 sm:text-xs"
                >
                  <BarChart3 className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>View Ranking &amp; History</span>
                </button>
              )}
            </div>

            <div className="flex min-w-[160px] flex-1 flex-col gap-1">
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] font-bold uppercase tracking-wider">
                <span
                  className={`truncate ${
                    pauseAutoTransition
                      ? 'text-slate-300'
                      : isWin
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                  }`}
                >
                  {pauseAutoTransition
                    ? `Paused · ${nextRoomDisplay}`
                    : phase === 'spotlight-result'
                      ? elimStage === 'lock'
                        ? `Match Result · Next: ${nextRoomDisplay}`
                        : isWin && defeatedTeamName
                          ? `${defeatedTeamName} Eliminated · Next: ${nextRoomDisplay}`
                          : `Result Locked · Next: ${nextRoomDisplay}`
                      : `Get Ready · Entering ${nextRoomDisplay}…`}
                </span>
                <span className="shrink-0 tabular-nums text-slate-300">
                  {pauseAutoTransition ? 'PAUSED' : `${remainingSecs}s`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ease-linear ${
                    pauseAutoTransition
                      ? 'bg-slate-400'
                      : isWin
                        ? 'bg-gradient-to-r from-emerald-500 via-emerald-300 to-sky-300'
                        : 'bg-gradient-to-r from-[#F05A1A] via-amber-400 to-amber-200'
                  }`}
                  style={{ width: `${progressPct.toFixed(1)}%` }}
                />
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end">
              <button
                type="button"
                onClick={handleSkipToNextRoom}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-white/30 hover:bg-white/[0.12] hover:text-white active:scale-[0.98] sm:px-3.5 sm:text-xs"
              >
                <span>Skip</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#050a15] px-3 py-2 sm:px-5 sm:py-3">
            <div className="flex flex-wrap items-center gap-2">
              {onViewPodium && hasCrownedChampion && (
                <button
                  type="button"
                  onClick={onViewPodium}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/75 bg-amber-400 px-3.5 py-2 font-mono text-xs font-extrabold text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.28)] transition-colors hover:bg-amber-300 active:scale-[0.98]"
                >
                  <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>View Champion Podium</span>
                </button>
              )}
              {onViewRankingHistory && (
                <button
                  type="button"
                  onClick={onViewRankingHistory}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2 font-mono text-xs font-extrabold text-amber-200 transition-colors hover:border-amber-300/75 hover:bg-amber-500/22 hover:text-white active:scale-[0.98]"
                >
                  <BarChart3 className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>View Ranking &amp; History</span>
                </button>
              )}
              {onWatchLive && (
                <button
                  type="button"
                  onClick={onWatchLive}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/12 px-3.5 py-2 font-mono text-xs font-extrabold text-sky-200 transition-colors hover:border-sky-300/75 hover:bg-sky-500/22 hover:text-white active:scale-[0.98]"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                  <span>Watch Live Matches</span>
                </button>
              )}
            </div>

            <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-none">
              {Boolean(onEnterNextRoom) && (
                <button
                  type="button"
                  onClick={onEnterNextRoom}
                  className={`inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition-colors active:scale-[0.98] sm:flex-none sm:px-5 sm:text-sm ${
                    isWin
                      ? 'bg-emerald-500 hover:bg-emerald-400'
                      : 'bg-amber-400 hover:bg-amber-300'
                  }`}
                >
                  <span>
                    {opponentAlreadyHere
                      ? `Go to ${nextRoomDisplay} & Ready Up`
                      : `Go to ${nextRoomDisplay}`}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              )}
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 font-mono text-xs font-bold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.10] hover:text-white"
                >
                  Close
                </button>
              )}
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2 font-mono text-xs font-bold text-rose-200 transition-colors hover:border-rose-400/70 hover:bg-rose-500/22 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Leave</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
