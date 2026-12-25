import { ArrowRight, Check, Crown, Eye, LogOut, Trophy, X } from 'lucide-react';
import type { SpectatorBracketItem } from '../wirelessLink';
import { ChampionConfetti } from './ChampionConfetti';
import type { BracketMatch } from './tournamentTypes';

export type OutcomeBracketNode = Pick<
  BracketMatch | SpectatorBracketItem,
  | 'id'
  | 'roundIndex'
  | 'roundTitle'
  | 'label'
  | 'homeTeam'
  | 'awayTeam'
  | 'scoreHome'
  | 'scoreAway'
  | 'isBye'
  | 'status'
  | 'winner'
>;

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
  onEnterNextRoom,
  onWatchLive,
  onDismiss,
  onExit,
}: TournamentOutcomeBracketModalProps) {
  const isWin = outcome === 'win' || outcome === 'champion';
  const isChampion = outcome === 'champion';
  const cleanMyTeam = myTeamName?.trim().toUpperCase() || '';

  // Group bracket matches by roundIndex
  const roundMap = new Map<number, OutcomeBracketNode[]>();
  for (const m of bracket) {
    const arr = roundMap.get(m.roundIndex) ?? [];
    arr.push(m);
    roundMap.set(m.roundIndex, arr);
  }
  const rounds = Array.from(roundMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, list]) => list);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-2 backdrop-blur-md sm:p-4">
      {isChampion && <ChampionConfetti />}
      <div
        className={`flex max-h-[96dvh] w-full flex-col overflow-hidden rounded-2xl border-2 bg-slate-950 shadow-2xl sm:rounded-3xl ${
          rounds.length <= 1
            ? 'max-w-lg'
            : rounds.length === 2
              ? 'max-w-2xl'
              : 'max-w-4xl'
        } ${
          isChampion
            ? 'border-amber-400/85 shadow-amber-500/25'
            : isWin
              ? 'border-emerald-400/80 shadow-emerald-500/20'
              : 'border-rose-500/80 shadow-rose-500/25'
        }`}
      >
        {/* TOP RESULT HEADER (Compact so mobile landscape 390px fits cleanly!) */}
        <div
          className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-5 sm:py-3 ${
            isChampion
              ? 'border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-slate-900'
              : isWin
                ? 'border-emerald-400/40 bg-gradient-to-r from-emerald-500/20 via-slate-900 to-sky-500/10'
                : 'border-rose-500/40 bg-gradient-to-r from-rose-600/25 via-slate-900 to-slate-950'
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
                  className={`font-display text-xl font-black uppercase tracking-tight sm:text-3xl ${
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
            <div className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3 py-1.5 font-mono text-xs font-extrabold sm:text-sm">
              <span className="max-w-[90px] truncate text-white">{homeTeam}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-amber-300">
                {scoreHome} – {scoreAway}
              </span>
              <span className="max-w-[90px] truncate text-white">{awayTeam}</span>
            </div>
          )}
        </div>

        {/* LIVE TOURNAMENT BRACKET (Green = Winner, Red X = Loser!) */}
        <div className="min-h-0 flex-1 overflow-auto p-2.5 sm:p-4">
          {rounds.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-slate-800 bg-slate-900/50 p-4 font-mono text-xs text-slate-400">
              Match Complete
            </div>
          ) : (
            <div
              className="mx-auto grid min-w-max items-center justify-center gap-3 sm:gap-4"
              style={{
                gridTemplateColumns: `repeat(${rounds.length}, minmax(180px, ${rounds.length === 1 ? '290px' : '240px'}))`,
              }}
            >
              {rounds.map((roundMatches, rIdx) => (
                <div key={rIdx} className="flex flex-col justify-around gap-2.5">
                  <div
                    className={`text-center font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                      rIdx === rounds.length - 1 ? 'text-amber-300' : 'text-sky-300'
                    }`}
                  >
                    {roundMatches[0]?.roundTitle || `Round ${rIdx + 1}`}
                  </div>

                  {roundMatches.map((m) => {
                    const isSource = highlightMatchId === m.id;
                    const isDest = destMatchId === m.id;
                    const homeWon = m.status === 'FINISHED' && m.winner === 'home';
                    const awayWon = m.status === 'FINISHED' && m.winner === 'away';
                    const homeLost = m.status === 'FINISHED' && m.winner === 'away';
                    const awayLost = m.status === 'FINISHED' && m.winner === 'home';
                    const isMyHome = Boolean(
                      cleanMyTeam && m.homeTeam.trim().toUpperCase() === cleanMyTeam,
                    );
                    const isMyAway = Boolean(
                      cleanMyTeam && m.awayTeam.trim().toUpperCase() === cleanMyTeam,
                    );

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col gap-1 rounded-xl border p-2 transition-all ${
                          isDest
                            ? isWin
                              ? 'border-emerald-400/80 bg-emerald-500/10 shadow-lg shadow-emerald-500/15'
                              : 'border-amber-400/80 bg-amber-500/10 shadow-lg shadow-amber-500/15'
                            : isSource
                              ? isWin
                                ? 'border-emerald-400/60 bg-slate-900/95'
                                : 'border-rose-500/70 bg-rose-950/25'
                              : 'border-slate-800 bg-slate-900/85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-bold uppercase">
                          <span className="truncate text-slate-400">{m.label}</span>
                          {isDest ? (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[8px] font-extrabold ${
                                isWin
                                  ? 'bg-emerald-500/25 text-emerald-300'
                                  : 'bg-amber-500/25 text-amber-300'
                              }`}
                            >
                              NEXT ROOM
                            </span>
                          ) : m.isBye ? (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[8px] text-amber-300">
                              BYE
                            </span>
                          ) : m.status === 'FINISHED' ? (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[8px] text-slate-300">
                              FINAL
                            </span>
                          ) : (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[8px] text-sky-300">
                              {m.status}
                            </span>
                          )}
                        </div>

                        {/* HOME TEAM ROW */}
                        <div
                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] font-extrabold ${
                            homeWon
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                              : homeLost
                                ? 'border-rose-500/80 bg-rose-500/20 text-rose-200'
                                : isMyHome
                                  ? 'border-sky-400/60 bg-sky-500/15 text-white'
                                  : 'border-slate-800 bg-slate-950/90 text-slate-200'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1">
                            {homeWon && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300 stroke-[3]" />}
                            {homeLost && <X className="h-3.5 w-3.5 shrink-0 text-rose-400 stroke-[3]" />}
                            <span className={`truncate uppercase ${homeLost ? 'line-through decoration-rose-400' : ''}`}>
                              {m.homeTeam}
                            </span>
                            {isMyHome && (
                              <span className="shrink-0 rounded bg-sky-400/25 px-1 text-[8px] text-sky-200">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {homeWon && (
                              <span className="rounded bg-emerald-500 px-1 py-0.5 text-[8px] font-black text-slate-950">
                                WIN
                              </span>
                            )}
                            {homeLost && (
                              <span className="rounded bg-rose-500 px-1 py-0.5 text-[8px] font-black text-white">
                                ✕
                              </span>
                            )}
                            <span
                              className={
                                homeWon
                                  ? 'text-emerald-300'
                                  : homeLost
                                    ? 'text-rose-300'
                                    : 'text-slate-400'
                              }
                            >
                              {m.scoreHome}
                            </span>
                          </div>
                        </div>

                        {/* AWAY TEAM ROW */}
                        <div
                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] font-extrabold ${
                            m.isBye
                              ? 'border-dashed border-amber-500/40 bg-amber-500/10 text-amber-300'
                              : awayWon
                                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                                : awayLost
                                  ? 'border-rose-500/80 bg-rose-500/20 text-rose-200'
                                  : isMyAway
                                    ? 'border-sky-400/60 bg-sky-500/15 text-white'
                                    : 'border-slate-800 bg-slate-950/90 text-slate-200'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1">
                            {awayWon && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300 stroke-[3]" />}
                            {awayLost && <X className="h-3.5 w-3.5 shrink-0 text-rose-400 stroke-[3]" />}
                            <span className={`truncate uppercase ${awayLost ? 'line-through decoration-rose-400' : ''}`}>
                              {m.isBye ? 'BYE · AUTO-ADVANCE' : m.awayTeam}
                            </span>
                            {isMyAway && !m.isBye && (
                              <span className="shrink-0 rounded bg-sky-400/25 px-1 text-[8px] text-sky-200">
                                YOU
                              </span>
                            )}
                          </div>
                          {!m.isBye && (
                            <div className="flex shrink-0 items-center gap-1">
                              {awayWon && (
                                <span className="rounded bg-emerald-500 px-1 py-0.5 text-[8px] font-black text-slate-950">
                                  WIN
                                </span>
                              )}
                              {awayLost && (
                                <span className="rounded bg-rose-500 px-1 py-0.5 text-[8px] font-black text-white">
                                  ✕
                                </span>
                              )}
                              <span
                                className={
                                  awayWon
                                    ? 'text-emerald-300'
                                    : awayLost
                                      ? 'text-rose-300'
                                      : 'text-slate-400'
                                }
                              >
                                {m.scoreAway}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* BOTTOM ACTION BAR (Always visible, zero clipping!) */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-slate-900/90 px-3 py-2 sm:px-5 sm:py-2.5">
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
