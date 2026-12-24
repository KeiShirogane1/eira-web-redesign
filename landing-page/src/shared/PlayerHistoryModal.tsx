import { type JSX, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Crown,
  Eye,
  History,
  Printer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  clearPlayerTournamentHistory,
  deletePlayerTournamentHistoryEntry,
  exportPlayerHistoryPdf,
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
  const [selectedEntry, setSelectedEntry] = useState<PersonalTournamentHistoryEntry | null>(null);
  const [detailTab, setDetailTab] = useState<'standings' | 'bracket'>('standings');
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = useCallback(() => {
    setEntries(loadPlayerTournamentHistory());
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveFilter(defaultGame);
    setSelectedEntry(null);
    setConfirmClear(false);
    refresh();
  }, [open, defaultGame, refresh]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedEntry) setSelectedEntry(null);
        else onClose();
      }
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
  }, [open, onClose, refresh, selectedEntry]);

  const counts = useMemo(() => {
    let soccer = 0;
    let mazebot = 0;
    let sumo = 0;
    for (const item of entries) {
      if (item.game === 'soccer') soccer += 1;
      else if (item.game === 'mazebot') mazebot += 1;
      else if (item.game === 'sumo') sumo += 1;
    }
    return { all: entries.length, soccer, mazebot, sumo };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (activeFilter === 'all') return entries;
    return entries.filter((item) => item.game === activeFilter);
  }, [entries, activeFilter]);

  if (!open) return null;

  const handleDelete = (id: string) => {
    deletePlayerTournamentHistoryEntry(id);
    if (selectedEntry?.id === id) setSelectedEntry(null);
    setEntries(loadPlayerTournamentHistory());
  };

  const handleClearFiltered = () => {
    clearPlayerTournamentHistory(activeFilter === 'all' ? undefined : activeFilter);
    setSelectedEntry(null);
    setConfirmClear(false);
    setEntries(loadPlayerTournamentHistory());
  };

  return (
    <>
      {/* Main History List Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-history-modal-title"
        onClick={onClose}
        className="fixed inset-0 z-[75] flex items-center justify-center bg-[#020612]/85 p-3 sm:p-5"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88dvh] w-full max-w-[780px] flex-col overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#070d19] text-[#f1f5fb] shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] bg-[#040914] px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#38bdf8]">
                <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Personal Record</span>
              </div>
              <h2
                id="player-history-modal-title"
                className="mt-1 font-display text-xl font-bold tracking-[-0.02em] text-white"
              >
                My Tournament History
              </h2>
              <p className="mt-0.5 text-xs text-[#8da2bf]">
                Only tournaments you personally played on this device. Click View to inspect standings or export PDF.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close My Tournament History"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Filter pills + Clear (clean single-row on phone & desktop) */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#060c18] px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 sm:gap-1.5 sm:pb-0"
              role="tablist"
              aria-label="Filter tournaments by game"
            >
              {(
                [
                  { id: 'all', label: 'All', shortLabel: 'All', count: counts.all },
                  { id: 'soccer', label: 'E-Robot Soccer', shortLabel: 'Soccer', count: counts.soccer },
                  { id: 'mazebot', label: 'Ero-MazeBot', shortLabel: 'Maze', count: counts.mazebot },
                  { id: 'sumo', label: 'E-Sumo', shortLabel: 'Sumo', count: counts.sumo },
                ] as const
              ).map((tab) => {
                const isActive = activeFilter === tab.id;
                const activeCls =
                  tab.id === 'soccer'
                    ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                    : tab.id === 'mazebot'
                      ? 'border-[#06B6D4] bg-[#06B6D4] text-[#041019]'
                      : tab.id === 'sumo'
                        ? 'border-[#E11D48] bg-[#E11D48] text-white'
                        : 'border-[#F59E0B]/60 bg-[#F59E0B]/18 text-[#fde68a]';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setActiveFilter(tab.id);
                      setConfirmClear(false);
                    }}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 font-mono text-[10.5px] font-bold transition-colors sm:gap-1.5 sm:px-3 sm:text-[11px] ${
                      isActive
                        ? activeCls
                        : 'border-white/[0.1] bg-white/[0.03] text-[#9eb0c9] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span
                      className={`rounded px-1 py-0.5 text-[9.5px] tabular-nums sm:px-1.5 sm:text-[10px] ${
                        isActive ? 'bg-black/20' : 'bg-white/[0.06] text-[#cbd5e1]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {filteredEntries.length > 0 && (
              <div className="flex shrink-0 items-center gap-1">
                {confirmClear ? (
                  <>
                    <button
                      type="button"
                      onClick={handleClearFiltered}
                      className="h-8 cursor-pointer rounded-lg border border-rose-500/60 bg-rose-500/20 px-2.5 font-mono text-[10.5px] font-bold text-rose-200 transition-colors hover:bg-rose-500/35"
                    >
                      Clear?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="h-8 cursor-pointer rounded-lg border border-white/15 bg-white/5 px-2 font-mono text-[10.5px] font-semibold text-slate-300 transition-colors hover:bg-white/10"
                    >
                      No
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    title="Clear filtered history"
                    aria-label="Clear filtered history"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] font-mono text-[10.5px] font-semibold text-[#9eb0c9] transition-colors hover:border-rose-500/45 hover:bg-rose-500/12 hover:text-rose-200 sm:w-auto sm:px-2.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Clean History List */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
            {filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.12] bg-[#040914] px-6 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-[#38bdf8]">
                  <Trophy className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-base font-semibold text-white">
                  No personal tournaments recorded yet
                </h3>
                <p className="mt-1 max-w-md text-xs text-[#8da2bf]">
                  {activeFilter === 'soccer'
                    ? 'Complete a match in an E-Robot Soccer tournament and your team placement and standings will appear here.'
                    : activeFilter === 'mazebot'
                      ? 'Finish a run in an Ero-MazeBot tournament and your placement, clear time, and standings will appear here.'
                      : activeFilter === 'sumo'
                        ? 'Complete a match in an E-Sumo 1v1 tournament and your placement and standings will appear here.'
                        : 'Play a tournament in E-Robot Soccer, Ero-MazeBot, or E-Sumo and your personal results will be saved here automatically.'}
                </p>
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const isSoccer = entry.game === 'soccer';
                const isSumo = entry.game === 'sumo';
                const placement =
                  typeof entry.placement === 'number' && entry.placement > 0 ? entry.placement : null;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-3 rounded-xl border border-white/[0.1] bg-[#040914] p-3.5 transition-colors hover:border-cyan-400/35 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-wider ${
                            isSoccer
                              ? 'border-[#F05A1A]/45 bg-[#F05A1A]/14 text-[#fdba74]'
                              : isSumo
                                ? 'border-[#E11D48]/45 bg-[#E11D48]/14 text-[#fda4af]'
                                : 'border-cyan-400/45 bg-cyan-500/14 text-cyan-200'
                          }`}
                        >
                          {isSoccer ? 'E-Robot Soccer' : isSumo ? 'E-Sumo' : 'Ero-MazeBot'}
                        </span>
                        {placement !== null && (
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${placementBadgeClass(placement)}`}
                          >
                            <Trophy className="h-3 w-3" aria-hidden="true" />
                            {formatOrdinal(placement)}
                            {entry.totalParticipants && entry.totalParticipants > 0
                              ? ` / ${entry.totalParticipants}`
                              : ''}
                          </span>
                        )}
                        {entry.shortCode && (
                          <span className="rounded border border-white/[0.12] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300">
                            {entry.shortCode}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-[#8da2bf]">
                          {formatPlayedAt(entry.playedAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h3 className="truncate font-display text-base font-bold text-white">
                          {entry.eventName}
                        </h3>
                        <span className="font-mono text-xs font-bold text-emerald-300">
                          {entry.resultSummary}
                        </span>
                      </div>

                      <p className="font-mono text-[11px] text-[#8da2bf]">
                        {isSoccer ? 'Team' : 'Player'}:{' '}
                        <strong className="text-slate-200">{entry.playerName}</strong> · {entry.modeLabel}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 border-t border-white/[0.06] pt-2.5 sm:gap-1.5 sm:border-t-0 sm:pt-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('standings');
                          setSelectedEntry(entry);
                        }}
                        className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-3.5 font-mono text-xs font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25 hover:text-white sm:flex-none"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(entry.id)}
                        aria-label={`Delete ${entry.eventName} from history`}
                        title="Delete entry"
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-400 transition-colors hover:border-rose-500/45 hover:bg-rose-500/15 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* SoccerBot-Parity Official Results & PDF Export Modal (opens when clicking View) */}
      {selectedEntry && (() => {
        const isSoccer = selectedEntry.game === 'soccer' || selectedEntry.game === 'sumo';
        const isSumo = selectedEntry.game === 'sumo';
        const placement =
          typeof selectedEntry.placement === 'number' && selectedEntry.placement > 0
            ? selectedEntry.placement
            : null;
        const standings = Array.isArray(selectedEntry.standings) ? selectedEntry.standings : [];
        const bracketNodes = Array.isArray(selectedEntry.bracket) ? selectedEntry.bracket : [];
        const mainBracketNodes = bracketNodes.filter((m) => !m.isPlacementMatch);
        const placementNodes = bracketNodes.filter((m) => m.isPlacementMatch);
        const roundMap = new Map<number, typeof mainBracketNodes>();
        for (const m of mainBracketNodes) {
          const arr = roundMap.get(m.roundIndex) ?? [];
          arr.push(m);
          roundMap.set(m.roundIndex, arr);
        }
        const bracketRounds = Array.from(roundMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, list]) => list);
        const cleanMyTeam = selectedEntry.playerName.trim().toUpperCase();

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="player-result-detail-title"
            onClick={() => setSelectedEntry(null)}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-[#020612]/90 p-3 sm:p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl border border-[#F59E0B]/55 bg-[#070d19] text-[#f1f5fb] shadow-[0_24px_80px_rgba(0,0,0,0.8)]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] bg-[#040914] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Official Tournament Results</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                        isSumo
                          ? 'border-[#E11D48]/45 bg-[#E11D48]/14 text-[#fda4af]'
                          : isSoccer
                            ? 'border-[#F05A1A]/45 bg-[#F05A1A]/14 text-[#fdba74]'
                            : 'border-cyan-400/45 bg-cyan-500/14 text-cyan-200'
                      }`}
                    >
                      {isSumo ? 'E-Sumo' : isSoccer ? 'E-Robot Soccer' : 'Ero-MazeBot'}
                    </span>
                  </div>
                  <h2
                    id="player-result-detail-title"
                    className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-white"
                  >
                    {selectedEntry.eventName}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#8da2bf]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-[#38bdf8]" aria-hidden="true" />
                      {formatPlayedAt(selectedEntry.playedAt)}
                    </span>
                    {selectedEntry.shortCode && <span>· Code {selectedEntry.shortCode}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEntry(null)}
                  aria-label="Close Tournament Results"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {/* Export PDF Bar (SoccerBot Official Style — PDF Only for Players) */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#040914] px-4 py-3">
                  <span className="font-mono text-xs text-slate-300">
                    Download your official Erovoutika tournament standings report:
                  </span>
                  <button
                    type="button"
                    onClick={() => exportPlayerHistoryPdf(selectedEntry)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#F05A1A] px-4 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6d2d] active:scale-95"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export PDF</span>
                  </button>
                </div>

                {/* 4 KPI Cards (Exact SoccerBot Modal Style) */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8da2bf]">
                      Your Placement
                    </div>
                    <div className="mt-1 font-display text-lg font-extrabold text-[#fcd34d]">
                      {placement !== null
                        ? selectedEntry.totalParticipants && selectedEntry.totalParticipants > 0
                          ? `${formatOrdinal(placement)} / ${selectedEntry.totalParticipants}`
                          : formatOrdinal(placement)
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-400/35 bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8da2bf]">
                      Result
                    </div>
                    <div className="mt-1 truncate font-display text-base font-extrabold text-emerald-300">
                      {selectedEntry.resultSummary}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8da2bf]">
                      {isSoccer ? 'Team' : 'Player'}
                    </div>
                    <div className="mt-1 truncate font-display text-base font-bold text-white">
                      {selectedEntry.playerName}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8da2bf]">
                      Mode
                    </div>
                    <div className="mt-1 truncate font-mono text-xs font-bold text-cyan-200">
                      {selectedEntry.modeLabel}
                    </div>
                  </div>
                </div>

                {/* Standings / Show Bracket Tabs */}
                <div>
                  <div className="mb-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailTab('standings')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                        detailTab === 'standings'
                          ? 'bg-[#F59E0B] text-slate-950'
                          : 'border border-white/15 bg-white/[0.04] text-slate-300 hover:border-white/30 hover:text-white'
                      }`}
                    >
                      Official Standings ({standings.length})
                    </button>
                    {isSoccer && (
                      <button
                        type="button"
                        onClick={() => setDetailTab('bracket')}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                          detailTab === 'bracket'
                            ? 'bg-cyan-400 text-slate-950'
                            : 'border border-cyan-400/40 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/22 hover:text-white'
                        }`}
                      >
                        <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                        Show Bracket
                      </button>
                    )}
                  </div>

                  {detailTab === 'bracket' && isSoccer ? (
                    <div className="overflow-x-auto rounded-xl border border-white/[0.1] bg-[#040914] p-4">
                      {bracketRounds.length === 0 ? (
                        <div className="p-6 text-center font-mono text-xs text-slate-400">
                          No bracket tree was saved for this older tournament record. Future E-Robot Soccer tournaments automatically save the full visual bracket.
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex min-w-max items-stretch gap-5">
                            {bracketRounds.map((roundList, rIdx) => (
                              <div key={`round-${rIdx}`} className="flex w-52 shrink-0 flex-col justify-around gap-3">
                                <div className="text-center font-mono text-[10px] font-extrabold uppercase tracking-widest text-cyan-300">
                                  {roundList[0]?.roundTitle || `Round ${rIdx + 1}`}
                                </div>
                                <div className="flex flex-1 flex-col justify-around gap-3">
                                  {roundList.map((m) => {
                                    const homeIsMe = m.homeTeam.trim().toUpperCase() === cleanMyTeam;
                                    const awayIsMe = m.awayTeam.trim().toUpperCase() === cleanMyTeam;
                                    const involvesMe = homeIsMe || awayIsMe;
                                    return (
                                      <div
                                        key={m.id}
                                        className={`overflow-hidden rounded-xl border bg-[#060D19] font-mono text-[11px] ${
                                          involvesMe
                                            ? 'border-cyan-400/75 ring-1 ring-cyan-400/35'
                                            : 'border-white/[0.1]'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#081224] px-2.5 py-1 text-[9.5px] font-bold uppercase text-slate-400">
                                          <span>{m.label}</span>
                                          <span
                                            className={
                                              m.status === 'FINISHED'
                                                ? 'text-emerald-300'
                                                : m.status === 'LIVE'
                                                  ? 'text-amber-300'
                                                  : 'text-slate-500'
                                            }
                                          >
                                            {m.isBye ? 'BYE' : m.status === 'FINISHED' ? 'DONE' : m.status}
                                          </span>
                                        </div>
                                        <div
                                          className={`flex items-center justify-between gap-2 border-b border-white/[0.05] px-2.5 py-1.5 ${
                                            m.winner === 'home'
                                              ? 'bg-emerald-500/12 font-extrabold text-emerald-200'
                                              : homeIsMe
                                                ? 'bg-cyan-500/10 font-bold text-cyan-200'
                                                : 'text-slate-300'
                                          }`}
                                        >
                                          <span className="truncate">
                                            {m.homeTeam || 'TBD'}
                                            {homeIsMe ? ' (YOU)' : ''}
                                          </span>
                                          <span className="shrink-0 tabular-nums font-extrabold">
                                            {m.isBye ? '—' : m.scoreHome}
                                          </span>
                                        </div>
                                        <div
                                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 ${
                                            m.winner === 'away'
                                              ? 'bg-emerald-500/12 font-extrabold text-emerald-200'
                                              : awayIsMe
                                                ? 'bg-cyan-500/10 font-bold text-cyan-200'
                                                : 'text-slate-300'
                                          }`}
                                        >
                                          <span className="truncate">
                                            {m.awayTeam || 'TBD'}
                                            {awayIsMe ? ' (YOU)' : ''}
                                          </span>
                                          <span className="shrink-0 tabular-nums font-extrabold">
                                            {m.isBye ? '—' : m.scoreAway}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>

                          {placementNodes.length > 0 && (
                            <div className="border-t border-white/[0.08] pt-3">
                              <div className="mb-2 font-mono text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                                Placement Matches
                              </div>
                              <div className="flex flex-wrap gap-3">
                                {placementNodes.map((m) => {
                                  const homeIsMe = m.homeTeam.trim().toUpperCase() === cleanMyTeam;
                                  const awayIsMe = m.awayTeam.trim().toUpperCase() === cleanMyTeam;
                                  return (
                                    <div
                                      key={m.id}
                                      className={`w-52 overflow-hidden rounded-xl border bg-[#060D19] font-mono text-[11px] ${
                                        homeIsMe || awayIsMe
                                          ? 'border-cyan-400/75 ring-1 ring-cyan-400/35'
                                          : 'border-amber-400/35'
                                      }`}
                                    >
                                      <div className="border-b border-white/[0.06] bg-[#081224] px-2.5 py-1 text-[9.5px] font-bold uppercase text-amber-300">
                                        {m.placementTitle || m.label}
                                      </div>
                                      <div
                                        className={`flex items-center justify-between border-b border-white/[0.05] px-2.5 py-1.5 ${
                                          m.winner === 'home' ? 'bg-emerald-500/12 font-extrabold text-emerald-200' : 'text-slate-300'
                                        }`}
                                      >
                                        <span className="truncate">
                                          {m.homeTeam || 'TBD'}
                                          {homeIsMe ? ' (YOU)' : ''}
                                        </span>
                                        <span className="tabular-nums font-extrabold">{m.scoreHome}</span>
                                      </div>
                                      <div
                                        className={`flex items-center justify-between px-2.5 py-1.5 ${
                                          m.winner === 'away' ? 'bg-emerald-500/12 font-extrabold text-emerald-200' : 'text-slate-300'
                                        }`}
                                      >
                                        <span className="truncate">
                                          {m.awayTeam || 'TBD'}
                                          {awayIsMe ? ' (YOU)' : ''}
                                        </span>
                                        <span className="tabular-nums font-extrabold">{m.scoreAway}</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/[0.1] bg-[#040914]">
                    {standings.length === 0 ? (
                      <div className="p-6 text-center font-mono text-xs text-slate-400">
                        No standings rows recorded for this tournament.
                      </div>
                    ) : (
                      <table className="w-full text-left font-mono text-xs">
                        <thead className="border-b border-white/[0.08] bg-[#060d19] text-[10px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="px-3.5 py-2.5">#</th>
                            <th className="px-3.5 py-2.5">{isSoccer ? 'Team / Player' : 'Player'}</th>
                            <th className="px-3.5 py-2.5">Result</th>
                            <th className="px-3.5 py-2.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {standings.map((row) => (
                            <tr
                              key={`${selectedEntry.id}-row-${row.rank}-${row.name}`}
                              className={
                                row.isMe
                                  ? 'bg-cyan-500/12'
                                  : row.rank === 1
                                    ? 'bg-[#F59E0B]/8'
                                    : ''
                              }
                            >
                              <td className="px-3.5 py-2.5 font-extrabold text-[#fcd34d]">
                                #{row.rank}
                              </td>
                              <td className="px-3.5 py-2.5 font-bold text-white">
                                <span className="inline-flex items-center gap-1.5">
                                  {row.rank === 1 && (
                                    <Crown className="h-3.5 w-3.5 text-[#fcd34d]" aria-hidden="true" />
                                  )}
                                  <span>{row.name}</span>
                                  {row.isMe && (
                                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-cyan-200">
                                      YOU
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5 font-bold text-emerald-300">
                                {row.result}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <span
                                  className={`inline-block rounded border px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                                    row.rank === 1
                                      ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#fcd34d]'
                                      : 'border-white/10 bg-white/[0.04] text-slate-300'
                                  }`}
                                >
                                  {row.rank === 1 ? 'Champion' : `${formatOrdinal(row.rank)} Place`}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#040914] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setSelectedEntry(null)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 font-mono text-xs font-bold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to History</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPlayerHistoryPdf(selectedEntry)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#F05A1A] px-4 font-mono text-xs font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6d2d]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export PDF</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
