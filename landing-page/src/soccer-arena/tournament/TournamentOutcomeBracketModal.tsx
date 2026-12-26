import { useMemo } from 'react';
import { ArrowRight, BarChart3, Crown, Eye, LogOut, Trophy, X } from 'lucide-react';
import { ChampionConfetti } from './ChampionConfetti';
import {
  isConsolationPlacementNode,
  ManagementStyleBracket,
  type ManagementBracketNode,
} from './ManagementStyleBracket';

export type OutcomeBracketNode = ManagementBracketNode;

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
  onEnterNextRoom?: () => void;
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
  onEnterNextRoom,
  onViewRankingHistory,
  onWatchLive,
  onDismiss,
  onExit,
}: TournamentOutcomeBracketModalProps) {
  const isWin = outcome === 'win' || outcome === 'champion';
  const isChampion = outcome === 'champion';

  const { mainRoundCount, hasConsolation } = useMemo(() => {
    const roundSet = new Set<number>();
    let consolation = false;
    for (const m of bracket) {
      if (isConsolationPlacementNode(m)) {
        if (!m.isBye) consolation = true;
      } else {
        roundSet.add(m.roundIndex);
      }
    }
    return { mainRoundCount: roundSet.size, hasConsolation: consolation };
  }, [bracket]);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-1.5 sm:p-4"
    >
      {isChampion && <ChampionConfetti />}
      <div
        className={`flex max-h-[96dvh] w-full flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#070d19] shadow-[0_24px_72px_rgba(0,0,0,0.85)] ${modalWidthClass}`}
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
              </div>
              <p className="mt-0.5 line-clamp-2 font-mono text-[10.5px] leading-snug text-slate-300 sm:mt-1 sm:text-xs">
                {subtitle ||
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

        {/* MANAGEMENT-STYLE TOURNAMENT BRACKET (Auto-fits viewport, 2-finger pinch zoom, unclipped Placement Matches) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#040914]/60 p-1.5 sm:p-3.5">
          <ManagementStyleBracket
            nodes={bracket}
            myTeamName={myTeamName}
            highlightMatchId={highlightMatchId}
            destMatchId={destMatchId}
            destTone={isWin ? 'emerald' : 'amber'}
            showPlacementSection={showPlacementSection}
            compact
            autoFit
            initialZoom={hasConsolation ? 0.9 : 0.96}
            emptyMessage="Match Complete"
            className="min-h-0 flex-1"
            layoutKey={`outcome-${outcome}-${bracket.length}-${highlightMatchId ?? ''}-${destMatchId ?? ''}`}
          />
        </div>

        {/* CLEAN SPLIT ACTION FOOTER (Left: Ranking & History / Spectate | Right: Primary CTA or Close/Leave) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#050a15] px-3 py-2 sm:px-5 sm:py-3">
          <div className="flex flex-wrap items-center gap-2">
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
                  {isWin
                    ? opponentAlreadyHere
                      ? `Go to ${nextRoomLabel || 'Next Room'} & Ready Up`
                      : `Go to ${nextRoomLabel || 'Next Room'}`
                    : opponentAlreadyHere
                      ? `Go to ${nextRoomLabel || 'Next Room'} & Ready Up`
                      : `Go to ${nextRoomLabel || 'Next Room'}`}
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
      </div>
    </div>
  );
}
