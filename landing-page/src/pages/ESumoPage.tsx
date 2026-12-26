import { lazy, Suspense, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Eye,
  Gamepad2,
  History,
  Lock,
  Swords,
  Trophy,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { PlayerHistoryModal } from '../shared/PlayerHistoryModal';
import {
  findPlayerHistoryEntryForTournament,
  hasPlayerJoinedTournament,
  loadPlayerTournamentHistory,
  type PersonalTournamentHistoryEntry,
} from '../shared/playerTournamentHistory';
import { connectToManagementHub } from '../soccer-arena/wirelessLink';
import {
  buildPublicTournamentSummaries,
  formatEventDate,
  formatScheduleWindow,
  getDefaultTournamentEventMeta,
  loadAllTournaments,
  loadSavedTournamentState,
  TOURNAMENTS_LIST_STORAGE_KEY,
  type PublicTournamentSummary,
  type SavedTournamentState,
} from '../soccer-arena/tournament/tournamentEngine';
import { getTournamentSyncChannel } from '../soccer-arena/tournament/tournamentTypes';
import type { SumoPlayMode } from '../sumo-arena/types';

const SumoBotGame = lazy(() =>
  import('../sumo-arena/SumoBotGame').then((m) => ({ default: m.SumoBotGame })),
);
const OnlineQueuePage = lazy(() =>
  import('../soccer-arena/OnlineQueuePage').then((m) => ({ default: m.OnlineQueuePage })),
);
const PhoneControllerPage = lazy(() =>
  import('../soccer-arena/PhoneControllerPage').then((m) => ({ default: m.PhoneControllerPage })),
);
const SpectatorPage = lazy(() =>
  import('../soccer-arena/tournament/SpectatorPage').then((m) => ({ default: m.SpectatorPage })),
);
const TournamentTeamPortal = lazy(() =>
  import('../soccer-arena/tournament/TournamentTeamPortal').then((m) => ({
    default: m.TournamentTeamPortal,
  })),
);

function detectIsMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hoverNone = window.matchMedia?.('(hover: none)').matches ?? false;
  const maxTouch = navigator.maxTouchPoints ?? 0;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  );
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  return uaMobile || ((coarsePointer || hoverNone) && maxTouch > 0 && shortSide <= 1024);
}

type SumoRoleChoice = 'choose' | 'pvp' | 'tournament' | 'practice' | 'controller' | 'spectator';

export function ESumoPage() {
  const base = import.meta.env.BASE_URL;
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => detectIsMobileDevice());
  const [choice, setChoice] = useState<SumoRoleChoice>('choose');
  const [openTournamentRejoin, setOpenTournamentRejoin] = useState(false);
  const [joinRoomCode, setJoinRoomCode] = useState('');
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [playerHistoryOpen, setPlayerHistoryOpen] = useState(false);
  const [tournamentEntryOpen, setTournamentEntryOpen] = useState(false);
  const [entryModalTab, setEntryModalTab] = useState<'active' | 'finished'>('active');
  const [playerSumoHistory, setPlayerSumoHistory] = useState<PersonalTournamentHistoryEntry[]>(
    () => loadPlayerTournamentHistory('sumo'),
  );
  const [selectedEntryTournamentId, setSelectedEntryTournamentId] = useState<string | null>(null);
  const [preRegisteredTeams, setPreRegisteredTeams] = useState<Record<string, string>>(() => {
    try {
      const raw = window.localStorage.getItem('eira_preregistered_teams_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: Record<string, string> = {};
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) out[k] = v.trim();
        }
      }
      return out;
    } catch {
      return {};
    }
  });
  const [standbyRegTeamInput, setStandbyRegTeamInput] = useState('');
  const [standbyRegEditingId, setStandbyRegEditingId] = useState<string | null>(null);
  const [standbyRegBusy, setStandbyRegBusy] = useState(false);
  const [tournamentPreviewState, setTournamentPreviewState] = useState<SavedTournamentState>(() =>
    loadSavedTournamentState(),
  );
  const [localTournamentSummaries, setLocalTournamentSummaries] = useState<PublicTournamentSummary[]>(
    () => {
      const b = loadAllTournaments();
      return buildPublicTournamentSummaries(b.slots, b.activeTournamentId);
    },
  );

  useEffect(() => {
    const update = () => setIsMobileDevice(detectIsMobileDevice());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  // Sync live Sumo tournaments from localStorage / BroadcastChannel while on Role Chooser
  useEffect(() => {
    if (choice !== 'choose') return;
    const refreshLocal = () => {
      const saved = loadSavedTournamentState();
      setTournamentPreviewState(saved);
      const b = loadAllTournaments(saved);
      setLocalTournamentSummaries(buildPublicTournamentSummaries(b.slots, b.activeTournamentId));
    };
    refreshLocal();

    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key.startsWith('erovoutika-tournament-state') ||
        e.key === TOURNAMENTS_LIST_STORAGE_KEY
      ) {
        refreshLocal();
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(getTournamentSyncChannel());
        ch.onmessage = (ev) => {
          const data = ev.data as { type?: string; payload?: SavedTournamentState } | null;
          if (data?.type === 'TOURNAMENT_STATE_SYNC' && data.payload) {
            setTournamentPreviewState(data.payload);
            const b = loadAllTournaments(data.payload);
            setLocalTournamentSummaries(
              buildPublicTournamentSummaries(b.slots, b.activeTournamentId),
            );
          }
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      try {
        ch?.close();
      } catch {
        // ignore
      }
    };
  }, [choice]);

  // Connect read-only to Management Hub when Tournament Entry Popup is open
  useEffect(() => {
    if (!tournamentEntryOpen) return;
    const saved = loadSavedTournamentState();
    setTournamentPreviewState(saved);
    const b = loadAllTournaments(saved);
    setLocalTournamentSummaries(buildPublicTournamentSummaries(b.slots, b.activeTournamentId));
    setSelectedEntryTournamentId(null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTournamentEntryOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    const hub = connectToManagementHub({
      onState: (raw) => {
        if (raw && typeof raw === 'object' && Array.isArray((raw as SavedTournamentState).seedRooms)) {
          setTournamentPreviewState(raw as SavedTournamentState);
        }
      },
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      hub.disconnect();
    };
  }, [tournamentEntryOpen]);

  if (choice === 'controller') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <PhoneControllerPage
          initialRoomCode={joinRoomCode || undefined}
          onBack={() => {
            setJoinRoomCode('');
            setChoice('choose');
          }}
          onBackToChooser={() => {
            setJoinRoomCode('');
            setChoice('choose');
          }}
        />
      </Suspense>
    );
  }

  if (choice === 'tournament') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <TournamentTeamPortal
          gameType="sumo"
          onBack={() => setChoice('choose')}
          onJoinRoomCode={(code) => {
            setJoinRoomCode(code);
            setChoice('controller');
          }}
          initialRejoinOpen={openTournamentRejoin}
          onConsumeInitialRejoin={() => setOpenTournamentRejoin(false)}
        />
      </Suspense>
    );
  }

  if (choice === 'spectator') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <SpectatorPage gameFilter="sumo" onBack={() => setChoice('choose')} />
      </Suspense>
    );
  }

  if (choice === 'pvp') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <OnlineQueuePage gameType="sumo" onBack={() => setChoice('choose')} />
      </Suspense>
    );
  }

  if (choice === 'practice') {
    const initialPlayMode: SumoPlayMode = '1vcpu';
    return (
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#060d19] text-slate-100">
        {/* Exact E-Robot Soccer Practice Match Outer Header */}
        <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/95 px-3 py-1.5 sm:px-4 sm:py-2">
          <button
            type="button"
            onClick={() => setLeaveConfirmOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={`${base}erovoutika-header-logo.png`}
              alt="Erovoutika"
              className="h-7 w-auto shrink-0 object-contain sm:h-8"
            />
            <span className="hidden rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300 sm:inline">
              Practice Match
            </span>
          </div>
          <div className="w-12 sm:w-16" />
        </header>

        {/* Exact E-Robot Soccer Centered max-w-6xl Framed Arena Container */}
        <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-2 py-1.5 sm:px-4 sm:py-2">
          <Suspense fallback={<div className="flex-1 animate-pulse rounded-2xl bg-slate-900" />}>
            <SumoBotGame initialPlayMode={initialPlayMode} embedded />
          </Suspense>
        </main>

        {leaveConfirmOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-[#020612]/88 p-4"
            onClick={() => setLeaveConfirmOpen(false)}
          >
            <div
              className="flex w-full max-w-sm flex-col gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                Leave Practice Match?
              </span>
              <h3 className="font-display text-xl font-extrabold text-white">Exit to Role Menu?</h3>
              <p className="font-mono text-xs leading-relaxed text-slate-300">
                Your current practice match progress will be reset if you leave now.
              </p>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(false)}
                  className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  Continue Playing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeaveConfirmOpen(false);
                    setChoice('choose');
                  }}
                  className="flex-1 cursor-pointer rounded-xl border border-rose-500/50 bg-rose-500/15 py-2.5 font-mono text-xs font-extrabold text-rose-300 hover:bg-rose-500/25"
                >
                  Leave Match
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-x-clip bg-[#070d19] text-[#f1f5fb]">
      {/* Subtle circular Dohyo architectural blueprint (no photo backdrop) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(50% 48% at 22% 40%, rgba(239, 68, 68, 0.14) 0%, rgba(239, 68, 68, 0) 68%), radial-gradient(58% 54% at 72% 52%, rgba(24, 52, 98, 0.28) 0%, rgba(7, 13, 25, 0) 100%)',
          }}
        />
        <svg
          viewBox="0 0 1200 760"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full opacity-[0.075]"
          fill="none"
        >
          <circle cx="600" cy="380" r="290" stroke="#93c5fd" strokeWidth="1.5" />
          <circle cx="600" cy="380" r="260" stroke="#93c5fd" strokeWidth="1" />
          <line x1="340" y1="380" x2="860" y2="380" stroke="#93c5fd" strokeWidth="1" />
          <line x1="545" y1="330" x2="545" y2="430" stroke="#EF4444" strokeWidth="2" />
          <line x1="655" y1="330" x2="655" y2="430" stroke="#0EA5E9" strokeWidth="2" />
        </svg>
      </div>

      {/* Exact E-Robot Soccer Header */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#070d19]/92 px-2.5 backdrop-blur-md sm:h-16 sm:gap-2 sm:px-6">
        <a
          href={`${base}?entered=1`}
          aria-label="Back to EIRA"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] sm:h-11 sm:w-auto sm:gap-2 sm:px-3"
        >
          <ArrowLeft className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Back to EIRA</span>
        </a>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <div className="hidden shrink-0 items-center sm:flex">
            <img
              src={`${base}erovoutika-header-logo.png`}
              alt="Erovoutika Robotics and Automation Solutions"
              className="h-9 w-auto shrink-0 object-contain sm:h-11"
            />
          </div>

          <nav
            aria-label="Arena games"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.1] bg-[#0b1324] p-0.5 sm:p-1"
          >
            <a
              href={`${base}soccer.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Soccer</span>
              <span className="hidden sm:inline">E-Robot Soccer</span>
            </a>
            <a
              href={`${base}maze.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Maze</span>
              <span className="hidden sm:inline">Ero-MazeBot</span>
            </a>
            <a
              href={`${base}sumo.html`}
              aria-current="page"
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg bg-[#DC2626] px-2.5 py-1 text-[11.5px] font-semibold text-white transition-colors duration-150 hover:bg-[#EF4444] sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Sumo</span>
              <span className="hidden sm:inline">E-Sumo</span>
            </a>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setPlayerHistoryOpen(true)}
          aria-label="Open My Tournament History"
          title="My History"
          className="hidden h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-3 text-[13px] font-semibold text-[#bae6fd] transition-colors duration-150 ease-out hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] sm:inline-flex"
        >
          <History className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
          <span>My History</span>
        </button>
      </header>

      {/* Exact E-Robot Soccer 12-Col Role Chooser */}
      <main
        id="main-content"
        className="relative z-10 flex flex-1 flex-col justify-center px-4 py-5 sm:px-6 sm:py-6 lg:py-8"
      >
        <div className="mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
          {/* Left column — E-Sumo identity + Dohyo diagram card */}
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#EF4444]/40 bg-[#EF4444]/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#fca5a5] sm:text-[12px]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" aria-hidden="true" />
                <span>ARENA 03 · AUTONOMOUS DOHYO</span>
              </div>
              <button
                type="button"
                onClick={() => setPlayerHistoryOpen(true)}
                aria-label="Open My Tournament History"
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 px-2.5 text-[12px] font-semibold text-[#bae6fd] transition-colors hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/22 hover:text-white sm:hidden"
              >
                <History className="h-3.5 w-3.5 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                <span>My History</span>
              </button>
            </div>

            <h1 className="mt-3 font-display text-[34px] font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-[44px] lg:text-[50px]">
              E-Sumo Arena
            </h1>

            <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[#a4b6cf]">
              Pure rigid-body robot sumo on a 3D competition Dohyo — no health bars, just steel-plow
              momentum, turbo push, and ring-out physics.
            </p>

            <div className="mt-5 overflow-hidden rounded-2xl border border-[#EF4444]/40 bg-[#050a14] shadow-[0_24px_56px_-24px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0a1222]/90 px-3.5 py-2 font-mono text-[11px] text-[#9eb0c9]">
                <span>E-SumoBot V1</span>
                <span>120 cm Dohyo · 1v1 · 60 Hz</span>
              </div>
              <video
                src={`${base}videos/fleet-megasumo.mp4`}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-label="E-SumoBot V1 real Dohyo match reference video"
                className="aspect-[16/10] max-h-[250px] w-full bg-[#050a14] object-cover"
              />
            </div>
          </div>

          {/* Right column — EXACT E-Robot Soccer 4-Card Role Chooser */}
          <div className="lg:col-span-7">
            <div className="mb-4 flex items-end justify-between gap-4 text-left">
              <h2 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.015em] text-white">
                Choose your role
              </h2>
              <span className="shrink-0 text-[13px] font-medium text-[#8ba0be]">
                {!isMobileDevice ? '4 arena modes' : 'Mobile modes'}
              </span>
            </div>

            {!isMobileDevice ? (
              <div className="flex flex-col gap-3">
                {/* Primary competitive match modes — EXACT Soccer order & colors */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Top-Left Red: PVP Online */}
                  <button
                    type="button"
                    onClick={() => setChoice('pvp')}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#EF4444]/35 bg-[#0c1629]/95 p-6 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#EF4444]/80 hover:bg-[#101e36] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#EF4444]"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/12 text-[#EF4444]">
                          <Zap className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-[#fca5a5]">1v1 Versus</span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        PVP Online
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Head-to-head 1v1 Sumo battle with PC keyboard or paired Phone QR
                        controllers.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-[14px] font-semibold text-white transition-[background-color,transform] duration-150 ease-out group-hover:bg-[#EF4444] group-active:scale-[0.985]">
                        <span>Find PVP match</span>
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-[3px]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>

                  {/* Top-Right Amber: Tournament */}
                  <button
                    type="button"
                    onClick={() => {
                      setEntryModalTab('active');
                      setPlayerSumoHistory(loadPlayerTournamentHistory('sumo'));
                      setTournamentEntryOpen(true);
                    }}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#F59E0B]/30 bg-[#0c1526]/95 p-6 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F59E0B]/75 hover:bg-[#111e35] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#F59E0B] transition-colors duration-150 group-hover:border-[#F59E0B]/55 group-hover:bg-[#F59E0B]/18">
                          <Trophy className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-[#fcd34d]/90">
                          Dohyo bracket
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        Tournament
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Join a scheduled E-Sumo tournament room, pair phones via QR, and compete on
                        the live bracket.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-4 text-[14px] font-semibold text-[#fef3c7] transition-[background-color,border-color,transform] duration-150 ease-out group-hover:border-[#F59E0B]/75 group-hover:bg-[#F59E0B]/22 group-active:scale-[0.985]">
                        <span>Enter tournament</span>
                        <ArrowRight
                          className="h-4 w-4 text-[#F59E0B] transition-transform duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#fde68a]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>
                </div>

                {/* Secondary watch and practice modes — EXACT Soccer order & colors */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Bottom-Left Sky: Spectator */}
                  <button
                    type="button"
                    onClick={() => setChoice('spectator')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#0EA5E9]/25 bg-[#0a1222]/95 px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#0EA5E9]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#0EA5E9]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/12 text-[#38bdf8] transition-colors duration-150 group-hover:border-[#0EA5E9]/55 group-hover:bg-[#0EA5E9]/18">
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Spectator
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Browse Tournament brackets, PVP Online, and Practice rooms in 3D.
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#38bdf8]/75 transition-[transform,color] duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#38bdf8]"
                      aria-hidden="true"
                    />
                  </button>

                  {/* Bottom-Right Emerald: Practice */}
                  <button
                    type="button"
                    onClick={() => setChoice('practice')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#10B981]/25 bg-[#0a1222]/95 px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#10B981]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#10B981]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#34d399] transition-colors duration-150 group-hover:border-[#10B981]/55 group-hover:bg-[#10B981]/18">
                      <Swords className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Practice
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Play 1vCPU (Easy / Med / Hard) or 1v1 Local with keyboard or QR phones.
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#34d399]/75 transition-[transform,color] duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#34d399]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            ) : (
              /* Mobile Role Chooser — EXACT Soccer mobile layout */
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => setChoice('pvp')}
                  className="group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-rose-500/45 bg-[#0e1526]/95 px-5 py-4 text-left"
                >
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-rose-500"
                    aria-hidden="true"
                  />
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/14 text-rose-400">
                    <Zap className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[18px] font-semibold text-white">PVP Online</h3>
                    <p className="mt-0.5 text-[13px] text-[#94a8c4]">
                      Match 1v1 head-to-head online on mobile with Erovoutika Pad or Joystick.
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-rose-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setChoice('spectator')}
                  className="group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#0EA5E9]/30 bg-[#0a1222]/95 px-5 py-4 text-left"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/12 text-[#38bdf8]">
                    <Eye className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[18px] font-semibold text-white">Spectator</h3>
                    <p className="mt-0.5 text-[13px] text-[#94a8c4]">
                      Browse live broadcasts and tournament brackets in 3D.
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#38bdf8]" />
                </button>

                <button
                  type="button"
                  onClick={() => setChoice('practice')}
                  className="group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#10B981]/35 bg-[#0a1222]/95 px-5 py-4 text-left"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#34d399]">
                    <Swords className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[18px] font-semibold text-white">Practice</h3>
                    <p className="mt-0.5 text-[13px] text-[#94a8c4]">
                      Play E-Sumo on mobile with Erovoutika Pad or 360° Joystick.
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#34d399]" />
                </button>

                <button
                  type="button"
                  onClick={() => setChoice('controller')}
                  className="group flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#0a1222]/95 px-4 py-3 text-left transition-colors duration-150 ease-out hover:border-[#F05A1A]/50 hover:bg-[#101c32] active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Gamepad2 className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                    <span className="truncate text-[13.5px] font-medium text-[#dce7f7]">
                      Have a PC room code? Join as controller
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#7e93b0]" aria-hidden="true" />
                </button>

                <p className="pt-0.5 text-center text-[13px] text-[#7e93b0]">
                  Tournament requires a desktop browser.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Tournament Entry Modal (Exact Soccer layout, filtered to E-Sumo tournaments) */}
      {tournamentEntryOpen && (() => {
        const hasLiveChoices =
          Array.isArray(tournamentPreviewState.availableTournaments) &&
          tournamentPreviewState.availableTournaments.length > 0;
        const hasLocalChoices = localTournamentSummaries.length > 0;
        const fallbackMeta = tournamentPreviewState.eventMeta ?? getDefaultTournamentEventMeta();
        const rawChoices: PublicTournamentSummary[] = hasLiveChoices
          ? tournamentPreviewState.availableTournaments!
          : hasLocalChoices
            ? localTournamentSummaries
            : tournamentPreviewState.tournamentCreated
              ? [
                  {
                    id: tournamentPreviewState.activeSlotId || 'active-current',
                    eventMeta: fallbackMeta,
                    format: '2p-1v1',
                    targetScore: tournamentPreviewState.targetScore,
                    tournamentLocked: Boolean(tournamentPreviewState.tournamentLocked),
                    tournamentStatus: tournamentPreviewState.tournamentStatus ?? 'STANDBY',
                    roomCount: tournamentPreviewState.seedRooms?.length ?? 0,
                    championName: null,
                    isActive: true,
                  },
                ]
              : [];
        const allSumoTournaments = rawChoices.filter((t) => t.eventMeta?.gameType === 'sumo');
        const isFinishedSumo = (t: PublicTournamentSummary) =>
          t.tournamentStatus === 'FINISHED' || Boolean(t.championName);
        const activeSumoTournaments = allSumoTournaments.filter((t) => !isFinishedSumo(t));
        const myFinishedSumoTournaments = allSumoTournaments.filter(
          (t) =>
            isFinishedSumo(t) &&
            hasPlayerJoinedTournament(
              'sumo',
              { id: t.id, tournamentId: t.id, eventName: t.eventMeta?.eventName },
              playerSumoHistory,
            ),
        );
        const sumoTournaments =
          entryModalTab === 'finished' ? myFinishedSumoTournaments : activeSumoTournaments;
        const activeChoice =
          sumoTournaments.find((t) => t.id === selectedEntryTournamentId) ??
          sumoTournaments.find((t) => t.isActive) ??
          sumoTournaments[0] ??
          null;
        const isFinishedTab = entryModalTab === 'finished';
        const mySumoHistoryMatch =
          isFinishedTab && activeChoice
            ? findPlayerHistoryEntryForTournament(
                'sumo',
                {
                  id: activeChoice.id,
                  tournamentId: activeChoice.id,
                  eventName: activeChoice.eventMeta?.eventName,
                },
                playerSumoHistory,
              )
            : null;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sumo-tournament-entry-title"
            onClick={() => setTournamentEntryOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative flex max-h-[92dvh] w-full flex-col gap-4 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-5 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-6 ${
                sumoTournaments.length > 1 ? 'max-w-[820px] md:overflow-hidden' : 'max-w-[520px]'
              }`}
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setTournamentEntryOpen(false)}
                aria-label="Close tournament info"
                className="absolute right-4 top-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3.5 pr-10">
                <div
                  role="tablist"
                  aria-label="Tournament status filter"
                  className="inline-flex items-center rounded-lg border border-white/[0.12] bg-[#060c18] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={entryModalTab === 'active'}
                    onClick={() => setEntryModalTab('active')}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      entryModalTab === 'active'
                        ? 'bg-[#F05A1A] text-white'
                        : 'text-[#9eb0c9] hover:text-white'
                    }`}
                  >
                    <span>Active</span>
                    <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {activeSumoTournaments.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={entryModalTab === 'finished'}
                    onClick={() => setEntryModalTab('finished')}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      entryModalTab === 'finished'
                        ? 'bg-[#F59E0B] text-slate-950'
                        : 'text-[#9eb0c9] hover:text-white'
                    }`}
                  >
                    <span>Finished</span>
                    <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {myFinishedSumoTournaments.length}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isFinishedTab
                      ? 'My Finished E-Sumo'
                      : activeChoice
                        ? 'E-Sumo Official 1v1'
                        : 'Waiting for Management'}
                  </span>
                </div>
              </div>

              {!activeChoice ? (
                isFinishedTab ? (
                  <>
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/12 text-emerald-300">
                        <History className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          My Finished E-Sumo Tournaments
                        </div>
                        <h2
                          id="sumo-tournament-entry-title"
                          className="mt-0.5 font-display text-2xl font-bold leading-tight text-[#f1f5fb]"
                        >
                          No Finished Tournaments Yet
                        </h2>
                      </div>
                    </div>
                    <p className="rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13.5px] leading-relaxed text-[#a4b6cf]">
                      Completed E-Sumo <strong className="font-semibold text-white">1v1</strong>{' '}
                      tournaments that you participated in appear here with final standings and PDF
                      match reports.
                    </p>
                    <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                      {playerSumoHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setTournamentEntryOpen(false);
                            setPlayerHistoryOpen(true);
                          }}
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A]"
                        >
                          <History className="h-4 w-4" aria-hidden="true" />
                          <span>Open My History ({playerSumoHistory.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTournamentEntryOpen(false)}
                        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] px-5 text-[14px] font-semibold text-white transition-colors hover:border-white/25 hover:bg-white/[0.09]"
                      >
                        Back to Roles
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#F59E0B]">
                        <Trophy className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                          E-Sumo · Waiting for Management
                        </div>
                        <h2
                          id="sumo-tournament-entry-title"
                          className="mt-0.5 font-display text-2xl font-bold leading-tight text-[#f1f5fb]"
                        >
                          No Active Tournament Yet
                        </h2>
                      </div>
                    </div>
                    <p className="rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13.5px] leading-relaxed text-[#a4b6cf]">
                      Once Management opens an E-Sumo{' '}
                      <strong className="font-semibold text-white">1v1</strong> bracket, the
                      schedule and Dohyo rooms will appear here automatically.
                    </p>
                    <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                      {myFinishedSumoTournaments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEntryModalTab('finished')}
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/14 px-4 text-[14px] font-semibold text-[#fde68a] transition-colors hover:bg-[#F59E0B]/22"
                        >
                          <Trophy className="h-4 w-4" aria-hidden="true" />
                          <span>View My Finished ({myFinishedSumoTournaments.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTournamentEntryOpen(false);
                          setChoice('pvp');
                        }}
                        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A]"
                      >
                        <span>Play 1v1 PVP Instead</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTournamentEntryOpen(false)}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] px-5 text-[14px] font-semibold text-white transition-colors hover:border-white/25 hover:bg-white/[0.09]"
                      >
                        Close
                      </button>
                    </div>
                  </>
                )
              ) : (
                <div
                  className={
                    sumoTournaments.length > 1
                      ? 'grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-start'
                      : 'flex flex-col gap-4'
                  }
                >
                  {sumoTournaments.length > 1 && (
                    <div className="flex flex-col gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Choose Tournament ({sumoTournaments.length})
                      </span>
                      <div className="flex max-h-[320px] flex-col gap-1.5 overflow-y-auto pr-1">
                        {sumoTournaments.map((item) => {
                          const itemLocked = Boolean(item.tournamentLocked);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedEntryTournamentId(item.id)}
                              className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                                item.id === activeChoice.id
                                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-white'
                                  : 'border-white/10 bg-[#060d19] text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-bold">{item.eventMeta.eventName}</span>
                                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-amber-300">
                                    1V1
                                  </span>
                                  {isFinishedTab ? (
                                    <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                                      Finished
                                    </span>
                                  ) : item.isActive ? (
                                    <span className="rounded bg-[#F59E0B]/20 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-[#fcd34d]">
                                      Active
                                    </span>
                                  ) : null}
                                </div>
                                <span className="mt-0.5 block font-mono text-[10px] text-slate-400">
                                  {formatEventDate(item.eventMeta.eventDate)} ·{' '}
                                  {formatScheduleWindow(item.eventMeta.startTime, item.eventMeta.endTime)}
                                </span>
                              </div>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                  isFinishedTab
                                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                    : itemLocked
                                      ? 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                                      : 'border-[#10B981]/40 bg-[#10B981]/12 text-[#6ee7b7]'
                                }`}
                              >
                                {isFinishedTab ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : itemLocked ? (
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Unlock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {isFinishedTab ? 'Done' : itemLocked ? 'Locked' : 'Open'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-3">
                    <h2
                      id="sumo-tournament-entry-title"
                      className="font-display text-2xl font-bold text-[#f1f5fb]"
                    >
                      {activeChoice.eventMeta.eventName}
                    </h2>

                    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#060d19] px-3.5 py-3 text-xs text-slate-300">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-amber-400" />
                          {formatEventDate(activeChoice.eventMeta.eventDate)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-sky-400" />
                          {formatScheduleWindow(
                            activeChoice.eventMeta.startTime,
                            activeChoice.eventMeta.endTime,
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-amber-300">
                          1v1 Dohyo · First to {activeChoice.targetScore ?? 2}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-white/[0.07] pt-2 font-mono text-[11px] text-[#8da2bf]">
                        {isFinishedTab ? (
                          <span className="inline-flex items-center gap-1 font-bold uppercase text-emerald-300">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Finished · Done</span>
                          </span>
                        ) : activeChoice.tournamentLocked ? (
                          <span className="inline-flex items-center gap-1 font-bold uppercase text-rose-300">
                            <Lock className="h-3 w-3 text-rose-400" aria-hidden="true" />
                            <span>Locked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-bold uppercase text-emerald-300">
                            <Unlock className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                            <span>Open Lobby</span>
                          </span>
                        )}
                        <span>
                          {isFinishedTab
                            ? activeChoice.roomCount > 0
                              ? `${activeChoice.roomCount} ${activeChoice.roomCount === 1 ? 'completed room' : 'completed rooms'}`
                              : 'Final standings archived'
                            : `${activeChoice.roomCount} ${activeChoice.roomCount === 1 ? 'active room' : 'active rooms'}`}
                        </span>
                      </div>
                    </div>

                    {isFinishedTab && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
                        {activeChoice.championName && (
                          <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#fcd34d]">
                            Champion: {activeChoice.championName}
                          </div>
                        )}
                        {mySumoHistoryMatch ? (
                          <div className="mt-1 font-medium text-white">
                            Your Result ({mySumoHistoryMatch.playerName}):{' '}
                            <span className="text-emerald-300">{mySumoHistoryMatch.resultSummary}</span>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-slate-300">
                            Finished tournament. View standings or export your PDF report.
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 pt-1">
                      {isFinishedTab ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTournamentEntryOpen(false);
                            setPlayerHistoryOpen(true);
                          }}
                          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] px-4 text-xs font-extrabold text-white hover:bg-[#ff6a2b]"
                        >
                          <History className="h-4 w-4" aria-hidden="true" />
                          <span>View Results &amp; PDF</span>
                        </button>
                      ) : !activeChoice.isActive && !activeChoice.tournamentLocked ? (() => {
                        const registeredTeam = preRegisteredTeams[activeChoice.id] ?? '';
                        const isEditingReg =
                          !registeredTeam || standbyRegEditingId === activeChoice.id;
                        const submitStandbyRegister = () => {
                          const cleanTeam = standbyRegTeamInput.trim().toUpperCase().slice(0, 22);
                          if (!cleanTeam || standbyRegBusy) return;
                          setStandbyRegBusy(true);
                          const nextMap = { ...preRegisteredTeams, [activeChoice.id]: cleanTeam };
                          setPreRegisteredTeams(nextMap);
                          try {
                            window.localStorage.setItem(
                              'eira_preregistered_teams_v1',
                              JSON.stringify(nextMap),
                            );
                          } catch {
                            // ignore
                          }
                          setStandbyRegEditingId(null);
                          setStandbyRegTeamInput('');
                          try {
                            if (typeof BroadcastChannel !== 'undefined') {
                              const ch = new BroadcastChannel(getTournamentSyncChannel());
                              ch.postMessage({
                                type: 'REGISTER_STANDBY_TEAM',
                                targetSlotId: activeChoice.id,
                                teamName: cleanTeam,
                              });
                              window.setTimeout(() => {
                                try {
                                  ch.close();
                                } catch {
                                  // ignore
                                }
                              }, 300);
                            }
                          } catch {
                            // ignore BroadcastChannel errors
                          }
                          let sent = false;
                          const hub = connectToManagementHub({
                            onState: () => {},
                            onConnectedChange: (connected) => {
                              if (!connected || sent) return;
                              sent = true;
                              hub.sendCommand({
                                kind: 'register_standby_team',
                                targetSlotId: activeChoice.id,
                                teamName: cleanTeam,
                              });
                              window.setTimeout(() => {
                                hub.disconnect();
                                setStandbyRegBusy(false);
                              }, 1200);
                            },
                          });
                          window.setTimeout(() => {
                            hub.disconnect();
                            setStandbyRegBusy(false);
                          }, 3000);
                        };
                        return registeredTeam && !isEditingReg ? (
                          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-100">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                                Team Pre-Registered
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setStandbyRegTeamInput(registeredTeam);
                                  setStandbyRegEditingId(activeChoice.id);
                                }}
                                className="cursor-pointer font-mono text-[10.5px] font-semibold text-emerald-200 hover:text-white hover:underline"
                              >
                                Change
                              </button>
                            </div>
                            <div className="mt-1 font-display text-sm font-bold text-white">
                              {registeredTeam}
                            </div>
                            <div className="mt-0.5 text-[11px] text-emerald-100/80">
                              Your spot is reserved. Click Enter once Management activates this tournament.
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                            <div className="font-semibold text-white">
                              Pre-Register Your Team (Standby)
                            </div>
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                              <input
                                type="text"
                                value={standbyRegTeamInput}
                                maxLength={22}
                                onChange={(e) => setStandbyRegTeamInput(e.target.value.toUpperCase())}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') submitStandbyRegister();
                                }}
                                placeholder="Enter Team Name"
                                className="h-10 flex-1 rounded-lg border border-white/15 bg-[#060c18] px-3 font-mono text-xs font-semibold uppercase text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!standbyRegTeamInput.trim() || standbyRegBusy}
                                onClick={submitStandbyRegister}
                                className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#F05A1A] px-4 text-xs font-extrabold text-white hover:bg-[#ff6a2b] disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {standbyRegBusy ? 'Registering…' : 'Register Team'}
                              </button>
                            </div>
                          </div>
                        );
                      })() : (
                        <>
                          {preRegisteredTeams[activeChoice.id] && (
                            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-1.5 text-[11.5px] text-emerald-200">
                              Pre-registered as <strong className="text-white">{preRegisteredTeams[activeChoice.id]}</strong> · Ready to Join
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(Boolean(activeChoice.tournamentLocked));
                              setTournamentEntryOpen(false);
                              setChoice('tournament');
                            }}
                            className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] px-4 text-xs font-extrabold text-white hover:bg-[#ff6a2b]"
                          >
                            {activeChoice.tournamentLocked
                              ? 'Rejoin Existing Match'
                              : 'Enter 1v1 Sumo Tournament'}
                          </button>
                        </>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setTournamentEntryOpen(false);
                            setChoice('spectator');
                          }}
                          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                        >
                          Watch / View Bracket
                        </button>
                        <button
                          type="button"
                          onClick={() => setTournamentEntryOpen(false)}
                          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-300 hover:text-white"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <PlayerHistoryModal
        open={playerHistoryOpen}
        onClose={() => setPlayerHistoryOpen(false)}
        defaultGame="sumo"
      />
    </div>
  );
}
