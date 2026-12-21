import { type JSX, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  clearPlayerTournamentHistory,
  deletePlayerTournamentHistoryEntry,
  exportPlayerHistoryCsv,
  exportPlayerHistoryJson,
  loadPlayerTournamentHistory,
  PLAYER_HISTORY_STORAGE_KEY,
  PLAYER_HISTORY_UPDATED_EVENT,
  type PersonalHistoryGame,
  type PersonalTournamentHistoryEntry,
} from './playerTournamentHistory';

export interface PlayerHistoryModalProps {
  open: boolean;
  onClose: () => void;
  defaultGame?: 'all' | PersonalHistoryGame;
}

type FilterTab = 'all' | PersonalHistoryGame;

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

function formatPlayedAt(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

function slugifyForFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'tournament'
  );
}

function placementBadgeClass(placement: number): string {
  if (placement === 1) {
    return 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#fcd34d]';
  }
  if (placement === 2) {
    return 'border-slate-400/45 bg-slate-400/15 text-slate-200';
  }
  if (placement === 3) {
    return 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#fdba74]';
  }
  return 'border-white/[0.14] bg-white/[0.05] text-[#cbd5e1]';
}

export function PlayerHistoryModal({
  open,
  onClose,
  defaultGame = 'all',
}: PlayerHistoryModalProps): JSX.Element | null {
  const [activeFilter, setActiveFilter] = useState<FilterTab>(defaultGame);
  const [entries, setEntries] = useState<PersonalTournamentHistoryEntry[]>(() =>
    loadPlayerTournamentHistory(),
  );
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = useCallback(() => {
    setEntries(loadPlayerTournamentHistory());
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveFilter(defaultGame);
    setConfirmClear(false);
    refresh();
  }, [open, defaultGame, refresh]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === PLAYER_HISTORY_STORAGE_KEY) {
        refresh();
      }
    };
    const onUpdated = () => refresh();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('storage', onStorage);
    window.addEventListener(PLAYER_HISTORY_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(PLAYER_HISTORY_UPDATED_EVENT, onUpdated);
    };
  }, [open, onClose, refresh]);

  const counts = useMemo(() => {
    let soccer = 0;
    let mazebot = 0;
    for (const item of entries) {
      if (item.game === 'soccer') soccer += 1;
      else if (item.game === 'mazebot') mazebot += 1;
    }
    return { all: entries.length, soccer, mazebot };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (activeFilter === 'all') return entries;
    return entries.filter((item) => item.game === activeFilter);
  }, [entries, activeFilter]);

  if (!open) return null;

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDelete = (id: string) => {
    deletePlayerTournamentHistoryEntry(id);
    setEntries(loadPlayerTournamentHistory());
  };

  const handleClearFiltered = () => {
    clearPlayerTournamentHistory(activeFilter === 'all' ? undefined : activeFilter);
    setConfirmClear(false);
    setEntries(loadPlayerTournamentHistory());
  };

  const filterLabel =
    activeFilter === 'soccer'
      ? 'soccer'
      : activeFilter === 'mazebot'
        ? 'mazebot'
        : 'all';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-history-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040812]/88 p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] text-[#f1f5fb] shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)]"
      >
        {/* Top accent line */}
        <span
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#06B6D4]"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] bg-[#070d19] px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#38bdf8]">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Personal Record</span>
            </div>
            <h2
              id="player-history-modal-title"
              className="mt-1 font-display text-xl font-bold tracking-[-0.02em] text-white sm:text-2xl"
            >
              My Tournament History
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[#8da2bf]">
              Only tournaments you personally played on this device.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() =>
                exportPlayerHistoryCsv(filteredEntries, `my-${filterLabel}-history.csv`)
              }
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/12 px-3 font-mono text-[11.5px] font-bold text-[#67e8f9] transition-colors hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/22 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export All CSV</span>
            </button>
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() =>
                exportPlayerHistoryJson(filteredEntries, `my-${filterLabel}-history.json`)
              }
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#F05A1A]/40 bg-[#F05A1A]/12 px-3 font-mono text-[11.5px] font-bold text-[#fdba74] transition-colors hover:border-[#F05A1A]/75 hover:bg-[#F05A1A]/22 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export All JSON</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close My Tournament History"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.26] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0a1222] px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter history by game">
            {(
              [
                { id: 'all', label: 'All', count: counts.all },
                { id: 'soccer', label: 'E-Robot Soccer', count: counts.soccer },
                { id: 'mazebot', label: 'Ero-MazeBot', count: counts.mazebot },
              ] as const
            ).map((tab) => {
              const isSelected = activeFilter === tab.id;
              const activeClass =
                tab.id === 'soccer'
                  ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                  : tab.id === 'mazebot'
                    ? 'border-[#06B6D4] bg-[#06B6D4] text-[#04111d]'
                    : 'border-white/25 bg-white text-[#070d19]';
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setActiveFilter(tab.id);
                    setConfirmClear(false);
                  }}
                  className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 font-mono text-[11.5px] font-bold transition-colors ${
                    isSelected
                      ? activeClass
                      : 'border-white/[0.10] bg-[#070d19] text-[#9eb0c9] hover:border-white/[0.22] hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      isSelected ? 'bg-black/20' : 'bg-white/[0.06] text-[#cbd5e1]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredEntries.length > 0 && (
            <div className="flex items-center gap-1.5">
              {confirmClear ? (
                <>
                  <span className="font-mono text-[11px] text-rose-300">Clear listed?</span>
                  <button
                    type="button"
                    onClick={handleClearFiltered}
                    className="inline-flex min-h-[30px] cursor-pointer items-center rounded-md border border-rose-500/50 bg-rose-500/20 px-2.5 font-mono text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="inline-flex min-h-[30px] cursor-pointer items-center rounded-md border border-white/[0.12] bg-white/[0.04] px-2.5 font-mono text-[11px] font-semibold text-[#cbd5e1] hover:bg-white/[0.08]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-white/[0.10] bg-transparent px-2.5 font-mono text-[11px] font-semibold text-[#8da2bf] transition-colors hover:border-rose-500/45 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.12] bg-[#070d19] px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.10] bg-[#0c1629] text-[#38bdf8]">
                <Trophy className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-white">
                No personal tournaments recorded yet
              </h3>
              <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[#8da2bf]">
                {activeFilter === 'soccer'
                  ? 'Complete a match in an E-Robot Soccer tournament and your team placement, record, and standings will appear here.'
                  : activeFilter === 'mazebot'
                    ? 'Finish an Ero-MazeBot tournament run and your completion time, placement, and leaderboard will appear here.'
                    : 'Play an E-Robot Soccer or Ero-MazeBot tournament and your personal results will be saved automatically on this device.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredEntries.map((entry) => {
                const isSoccer = entry.game === 'soccer';
                const hasStandings = Boolean(entry.standings && entry.standings.length > 0);
                const isExpanded = Boolean(expandedIds[entry.id]);
                const detailPairs = entry.details
                  ? Object.entries(entry.details).filter(
                      ([, v]) => v !== null && v !== undefined && v !== '',
                    )
                  : [];

                return (
                  <article
                    key={entry.id}
                    className="overflow-hidden rounded-xl border border-white/[0.10] bg-[#0c1629] transition-colors hover:border-white/[0.18]"
                  >
                    <div className="p-4">
                      {/* Top badges + timestamp */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider ${
                              isSoccer
                                ? 'border-[#F05A1A]/45 bg-[#F05A1A]/15 text-[#fdba74]'
                                : 'border-[#06B6D4]/45 bg-[#06B6D4]/15 text-[#67e8f9]'
                            }`}
                          >
                            {isSoccer ? 'E-Robot Soccer' : 'Ero-MazeBot'}
                          </span>
                          {entry.placement !== null &&
                            entry.placement !== undefined &&
                            entry.placement > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-extrabold uppercase ${placementBadgeClass(
                                  entry.placement,
                                )}`}
                              >
                                <Trophy className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  {formatOrdinal(entry.placement)}
                                  {entry.totalParticipants
                                    ? ` / ${entry.totalParticipants}`
                                    : ''}
                                </span>
                              </span>
                            )}
                          {entry.shortCode && (
                            <span className="rounded-md border border-white/[0.10] bg-[#070d19] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#9eb0c9]">
                              #{entry.shortCode}
                            </span>
                          )}
                        </div>
                        <time
                          dateTime={new Date(entry.playedAt).toISOString()}
                          className="font-mono text-[11px] text-[#8da2bf]"
                        >
                          {formatPlayedAt(entry.playedAt)}
                        </time>
                      </div>

                      {/* Event title + player + result */}
                      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className="font-display text-[17px] font-semibold leading-snug text-white">
                          {entry.eventName}
                        </h3>
                        <span className="font-mono text-[12px] font-bold text-[#e2ecf9]">
                          {entry.resultSummary}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-[#9eb0c9]">
                        <span>
                          Player:{' '}
                          <strong className="font-bold text-white">{entry.playerName}</strong>
                        </span>
                        <span className="text-white/25">·</span>
                        <span>{entry.modeLabel}</span>
                      </div>

                      {/* Optional details chips */}
                      {detailPairs.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {detailPairs.map(([key, val]) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] px-2 py-0.5 font-mono text-[10.5px] text-[#9eb0c9]"
                            >
                              <span className="text-[#6f85a6]">{key}:</span>
                              <span className="font-semibold text-[#dce7f7]">
                                {typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Actions row */}
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                        <div>
                          {hasStandings && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(entry.id)}
                              aria-expanded={isExpanded}
                              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#070d19] px-2.5 font-mono text-[11px] font-bold text-[#cbd5e1] transition-colors hover:border-[#06B6D4]/50 hover:text-white"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5 text-[#38bdf8]" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-[#38bdf8]" aria-hidden="true" />
                              )}
                              <span>
                                {isExpanded ? 'Hide Standings' : `Standings (${entry.standings!.length})`}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              exportPlayerHistoryCsv(
                                [entry],
                                `${entry.game}-${slugifyForFilename(entry.eventName)}.csv`,
                              )
                            }
                            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#06B6D4]/35 bg-[#06B6D4]/10 px-2.5 font-mono text-[11px] font-bold text-[#67e8f9] transition-colors hover:border-[#06B6D4]/70 hover:bg-[#06B6D4]/20"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>Export CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportPlayerHistoryJson(
                                [entry],
                                `${entry.game}-${slugifyForFilename(entry.eventName)}.json`,
                              )
                            }
                            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-2.5 font-mono text-[11px] font-bold text-[#fdba74] transition-colors hover:border-[#F05A1A]/70 hover:bg-[#F05A1A]/20"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>Export JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(entry.id)}
                            aria-label={`Delete ${entry.eventName} from history`}
                            title="Delete entry"
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.10] bg-[#070d19] text-[#8da2bf] transition-colors hover:border-rose-500/50 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Expandable Standings Table */}
                    {hasStandings && isExpanded && (
                      <div className="border-t border-white/[0.08] bg-[#070d19] px-4 py-3">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left font-mono text-[11.5px]">
                            <thead>
                              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-[#6f85a6]">
                                <th className="py-1.5 pr-3 font-bold">#</th>
                                <th className="py-1.5 pr-3 font-bold">Player / Team</th>
                                <th className="py-1.5 text-right font-bold">Result</th>
                              </tr>
                            </thead>
                            <tbody>
                              {entry.standings!.map((row) => (
                                <tr
                                  key={`${entry.id}-${row.rank}-${row.name}`}
                                  className={`border-b border-white/[0.05] last:border-b-0 ${
                                    row.isMe
                                      ? isSoccer
                                        ? 'bg-[#F05A1A]/12 text-white'
                                        : 'bg-[#06B6D4]/12 text-white'
                                      : 'text-[#cbd5e1]'
                                  }`}
                                >
                                  <td className="py-1.5 pr-3 font-bold text-[#9eb0c9]">
                                    {row.rank}
                                  </td>
                                  <td className="py-1.5 pr-3 font-semibold">
                                    <span>{row.name}</span>
                                    {row.isMe && (
                                      <span
                                        className={`ml-2 rounded px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase ${
                                          isSoccer
                                            ? 'bg-[#F05A1A]/25 text-[#fdba74]'
                                            : 'bg-[#06B6D4]/25 text-[#67e8f9]'
                                        }`}
                                      >
                                        You
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 text-right text-[#dce7f7]">{row.result}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
