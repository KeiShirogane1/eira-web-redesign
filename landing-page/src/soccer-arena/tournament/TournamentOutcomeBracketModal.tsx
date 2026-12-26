import { useMemo } from 'react';
import { ArrowRight, Crown, Eye, LogOut, Trophy, X } from 'lucide-react';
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
  onWatchLive,
  onDismiss,
  onExit,
}: TournamentOutcomeBracketModalProps) {
  const isWin = outcome === 'win' || outcome === 'champion';
  const isChampion = outcome === 'champion';

  const mainRoundCount = useMemo(() => {
    const roundSet = new Set<number>();
    for (const m of bracket) {
      if (!isConsolationPlacementNode(m)) {
        roundSet.add(m.roundIndex);
      }
    }
    return roundSet.size;
  }, [bracket]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-2 sm:p-4"
    >
      {isChampion && <ChampionConfetti />}
      <div
        className={`flex max-h-[96dvh] w-full flex-col overflow-hidden rounded-2xl border-2 bg-[#070d19] shadow-2xl sm:rounded-3xl ${
          mainRoundCount <= 1
            ? 'max-w-xl'
            : mainRoundCount === 2
              ? 'max-w-3xl'
              : 'max-w-5xl'
        } ${
          isChampion
            ? 'border-amber-400/85 shadow-amber-500/25'
            : isWin
              ? 'border-emerald-400/80 shadow-emerald-500/20'
              : 'border-rose-500/80 shadow-rose-500/25'
        }`}
      >
        {/* TOP RESULT HEADER (Compact so mobile landscape 390px fits cleanly) */}
        <div
          className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-5 sm:py-3 ${
            isChampion
              ? 'border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-[#070d19]'
              : isWin
                ? 'border-emerald-400/40 bg-gradient-to-r from-emerald-500/20 via-[#070d19] to-sky-500/10'
                : 'border-rose-500/40 bg-gradient-to-r from-rose-600/25 via-[#070d19] to-[#040914]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:h-11 sm:w-11 ${
                isChampion
                  ? 'border-amber-300/70 bg-amber-400/20 text-amber-300'
                  : isWin
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                    : 'border-rose-500/80 bg-rose-500/25 text-rose-300'
              }`}
            >
              {isChampion ? (
                <Crown className="h-5 w-5 sm:h-6 sm:w-6" />
              ) : isWin ? (
                <Trophy className="h-5 w-5 sm:h-6 sm:w-6" />
              ) : (
                <X className="h-5 w-5 stroke-[3] sm:h-6 sm:w-6" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={`font-display text-lg font-black uppercase tracking-tight sm:text-3xl ${
                    isChampion
                      ? 'text-amber-300'
                      : isWin
                        ? 'text-emerald-300'
                        : 'text-rose-400'
                  }`}
                >
                  {isChampion ? 'YOU WIN! · CHAMPION' : isWin ? 'YOU WIN!' : 'YOU LOSE'}
                </h2>
                {matchLabel && (
                  <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-300">
                    {matchLabel}
                  </span>
                )}
              </div>
              <p className="truncate font-mono text-[10px] text-slate-300 sm:text-xs">
                {subtitle ||
                  (isChampion
                    ? `${myTeamName || homeTeam || 'YOUR TEAM'} won the Tournament!`
                    : isWin
                      ? nextRoomLabel
                        ? `Advancing to ${nextRoomLabel} — tap Ready in the next room to start!`
                        : 'Advancing to the next round!'
                      : onEnterNextRoom
                        ? nextRoomLabel
                          ? `Moving to ${nextRoomLabel} — tap Go to Next Room to continue!`
                          : 'Moving to placement match!'
                        : 'Eliminated from the bracket.')}
              </p>
            </div>
          </div>

          {homeTeam && awayTeam && scoreHome !== undefined && scoreAway !== undefined && (
            <div className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/95 px-2.5 py-1 font-mono text-xs font-extrabold sm:px-3 sm:py-1.5 sm:text-sm">
              <span className="max-w-[90px] truncate text-white">{homeTeam}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 tabular-nums text-amber-300">
                {scoreHome} – {scoreAway}
              </span>
              <span className="max-w-[90px] truncate text-white">{awayTeam}</span>
            </div>
          )}
        </div>

        {/* MANAGEMENT-STYLE TOURNAMENT BRACKET (SVG Connectors + WIN/LOSE + Placement Matches) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2 sm:p-3.5">
          <ManagementStyleBracket
            nodes={bracket}
            myTeamName={myTeamName}
            highlightMatchId={highlightMatchId}
            destMatchId={destMatchId}
            destTone={isWin ? 'emerald' : 'amber'}
            showPlacementSection={showPlacementSection}
            compact
            emptyMessage="Match Complete"
            className="min-h-[200px] flex-1 sm:min-h-[280px]"
            layoutKey={`outcome-${outcome}-${bracket.length}-${highlightMatchId ?? ''}-${destMatchId ?? ''}`}
          />
        </div>

        {/* BOTTOM ACTION BAR (Always visible, zero clipping) */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-[#040914] px-3 py-2 sm:px-5 sm:py-2.5">
          {Boolean(onEnterNextRoom) && (
            <button
              type="button"
              onClick={onEnterNextRoom}
              className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition-transform active:scale-[0.98] sm:flex-none sm:text-sm ${
                isWin
                  ? 'bg-emerald-500 shadow-emerald-500/25 hover:bg-emerald-400'
                  : 'bg-amber-400 shadow-amber-500/25 hover:bg-amber-300'
              }`}
            >
              <span>
                {isWin
                  ? opponentAlreadyHere
                    ? `Enter ${nextRoomLabel || 'Next Room'} & Ready Up`
                    : `Go to ${nextRoomLabel || 'Next Room'} (Waiting Area)`
                  : opponentAlreadyHere
                    ? `Go to ${nextRoomLabel || 'Next Room'} & Ready Up`
                    : `Go to ${nextRoomLabel || 'Next Room'}`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {onWatchLive && (
            <button
              type="button"
              onClick={onWatchLive}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/60 bg-sky-500/20 px-3.5 py-2 font-mono text-xs font-extrabold text-sky-200 hover:bg-sky-500/30"
            >
              <Eye className="h-3.5 w-3.5" />
              Watch Live Matches
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Close
            </button>
          )}
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 font-mono text-xs font-bold text-rose-200 hover:bg-rose-500/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
