import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Gamepad2,
  History,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  RotateCcw,
  Swords,
  Trophy,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { buildSoccerManagementUrl, connectToManagementHub } from '../soccer-arena/wirelessLink';
import { TournamentHubPage } from '../soccer-arena/tournament/TournamentHubPage';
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
import {
  getTournamentSyncChannel,
  listActiveRejoinableTeams,
} from '../soccer-arena/tournament/tournamentTypes';
import { PlayerHistoryModal } from '../shared/PlayerHistoryModal';
import {
  findPlayerHistoryEntryForTournament,
  hasPlayerJoinedTournament,
  loadPlayerTournamentHistory,
  type PersonalTournamentHistoryEntry,
} from '../shared/playerTournamentHistory';
import { IS_SOCCER_ONLY } from '../shared/buildConfig';

const PhoneControllerPage = lazy(() =>
  import('../soccer-arena/PhoneControllerPage').then((m) => ({ default: m.PhoneControllerPage })),
);
const SpectatorPage = lazy(() =>
  import('../soccer-arena/tournament/SpectatorPage').then((m) => ({ default: m.SpectatorPage })),
);
const SoccerBotArena = lazy(() =>
  import('../soccer-arena/SoccerBotArena').then((m) => ({ default: m.SoccerBotArena })),
);
const TournamentTeamPortal = lazy(() =>
  import('../soccer-arena/tournament/TournamentTeamPortal').then((m) => ({
    default: m.TournamentTeamPortal,
  })),
);
const OnlineQueuePage = lazy(() =>
  import('../soccer-arena/OnlineQueuePage').then((m) => ({ default: m.OnlineQueuePage })),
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

export interface ERobotSoccerPageProps {
  /** 'public' = Role chooser (PC: Tournament/Spectator/Practice; Mobile: Player/Spectator/Practice); 'management' = Organizer Tournament & Room Management (?view=management) */
  access?: 'public' | 'management';
}

type PublicChoice = 'choose' | 'queue' | 'tournament' | 'spectator' | 'player' | 'quick';

const PUBLIC_CHOICE_STORAGE_KEY = 'eira_soccer_public_choice_v1';
const PORTAL_ACTIVE_TEAM_STORAGE_KEY = 'eira_portal_active_team_v1';
const PREREGISTERED_TEAMS_STORAGE_KEY = 'eira_preregistered_teams_v1';

function loadPreRegisteredTeams(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(PREREGISTERED_TEAMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function savePreRegisteredTeam(tournamentId: string, teamName: string): Record<string, string> {
  const next = { ...loadPreRegisteredTeams(), [tournamentId]: teamName };
  try {
    window.localStorage.setItem(PREREGISTERED_TEAMS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

function loadInitialPublicChoice(isMobile: boolean): PublicChoice {
  try {
    const savedChoice = window.sessionStorage.getItem(PUBLIC_CHOICE_STORAGE_KEY) as PublicChoice | null;
    if (
      savedChoice === 'queue' ||
      savedChoice === 'tournament' ||
      savedChoice === 'spectator' ||
      savedChoice === 'player' ||
      savedChoice === 'quick'
    ) {
      if (isMobile && savedChoice === 'tournament') {
        return 'choose';
      }
      return savedChoice;
    }
    // If desktop has an active non-deleted tournament team saved, auto-resume into Tournament!
    if (!isMobile) {
      const activeTeamRaw = window.localStorage.getItem(PORTAL_ACTIVE_TEAM_STORAGE_KEY);
      if (activeTeamRaw) {
        const parsed = JSON.parse(activeTeamRaw) as { teamName?: string };
        if (parsed?.teamName) {
          return 'tournament';
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'choose';
}

export function ERobotSoccerPage({ access = 'public' }: ERobotSoccerPageProps) {
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => detectIsMobileDevice());
  const [publicChoice, setPublicChoiceState] = useState<PublicChoice>(() =>
    loadInitialPublicChoice(detectIsMobileDevice()),
  );
  const setPublicChoice = (next: PublicChoice) => {
    setPublicChoiceState(next);
    try {
      if (next === 'choose') {
        window.sessionStorage.removeItem(PUBLIC_CHOICE_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(PUBLIC_CHOICE_STORAGE_KEY, next);
      }
    } catch {
      // ignore storage errors
    }
  };
  const [joinRoomCode, setJoinRoomCode] = useState<string>('');
  const [spectatorModalOpen, setSpectatorModalOpen] = useState(false);
  const [spectatorFullscreen, setSpectatorFullscreen] = useState(false);
  const spectatorModalRef = useRef<HTMLDivElement | null>(null);
  const nativeFsActiveRef = useRef(false);
  const [mgmtQrOpen, setMgmtQrOpen] = useState(false);
  const [mgmtQrBlurred, setMgmtQrBlurred] = useState(false);
  const [mgmtQrDataUrl, setMgmtQrDataUrl] = useState('');
  const [copiedMgmt, setCopiedMgmt] = useState(false);
  const [practiceLeaveConfirmOpen, setPracticeLeaveConfirmOpen] = useState(false);
  const [tournamentEntryOpen, setTournamentEntryOpen] = useState(false);
  const [entryModalTab, setEntryModalTab] = useState<'active' | 'finished'>('active');
  const [playerHistoryOpen, setPlayerHistoryOpen] = useState(false);
  const [playerSoccerHistory, setPlayerSoccerHistory] = useState<PersonalTournamentHistoryEntry[]>(
    () => loadPlayerTournamentHistory('soccer'),
  );
  const [openTournamentRejoin, setOpenTournamentRejoin] = useState(false);
  const [selectedEntryTournamentId, setSelectedEntryTournamentId] = useState<string | null>(null);
  const [preRegisteredTeams, setPreRegisteredTeams] = useState<Record<string, string>>(() =>
    loadPreRegisteredTeams(),
  );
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
  const [activeMgmtTournament, setActiveMgmtTournament] = useState<{
    name: string;
    gameType: 'soccer' | 'mazebot' | 'sumo';
  } | null>(null);

  // Sync live tournament schedule, multi-tournament choices & lock status while on Public Role Chooser
  useEffect(() => {
    if (access !== 'public' || publicChoice !== 'choose') return;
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
  }, [access, publicChoice]);

  // Connect read-only to Management Hub when the Tournament Entry Popup is open for live cross-device sync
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

  useEffect(() => {
    const update = () => setIsMobileDevice(detectIsMobileDevice());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    if (!mgmtQrOpen) return;
    const url = buildSoccerManagementUrl();
    void QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setMgmtQrDataUrl);
  }, [mgmtQrOpen]);

  const closeSpectatorModal = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    nativeFsActiveRef.current = false;
    setSpectatorFullscreen(false);
    setSpectatorModalOpen(false);
  }, []);

  const toggleSpectatorFullscreen = useCallback(() => {
    setSpectatorFullscreen((prev) => {
      const next = !prev;
      if (next) {
        const el = spectatorModalRef.current;
        if (el?.requestFullscreen) {
          void el
            .requestFullscreen()
            .then(() => {
              nativeFsActiveRef.current = true;
            })
            .catch(() => {
              // Fallback to CSS fullscreen on iOS Safari / restricted browsers
              nativeFsActiveRef.current = false;
            });
        }
      } else {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        nativeFsActiveRef.current = false;
      }
      return next;
    });
  }, []);

  // Sync native browser fullscreen exit (e.g. Esc from browser fullscreen) + trigger Three.js resize
  useEffect(() => {
    if (!spectatorModalOpen) return;
    const onFsChange = () => {
      const isNativeFs = Boolean(document.fullscreenElement);
      if (nativeFsActiveRef.current && !isNativeFs) {
        nativeFsActiveRef.current = false;
        setSpectatorFullscreen(false);
      }
      window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        closeSpectatorModal();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeSpectatorModal, spectatorModalOpen]);

  // Trigger Three.js viewport resize whenever modal toggles between 80% and 100% fullscreen
  useEffect(() => {
    if (!spectatorModalOpen) return;
    const raf = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const t = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 120);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [spectatorFullscreen, spectatorModalOpen]);

  // ============================================================================
  // PUBLIC WEB ENTRY (Clicking "E-Robot Soccer" in Navbar -> Choose Spectator or Player ONLY!)
  // ============================================================================
  if (access === 'public') {
    if (publicChoice === 'queue') {
      return (
        <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
          <OnlineQueuePage onBack={() => setPublicChoice('choose')} />
        </Suspense>
      );
    }

    if (publicChoice === 'spectator') {
      return (
        <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
          <SpectatorPage onBack={() => setPublicChoice('choose')} />
        </Suspense>
      );
    }

    if (publicChoice === 'tournament' && !isMobileDevice) {
      return (
        <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
          <TournamentTeamPortal
            initialRejoinOpen={openTournamentRejoin}
            onConsumeInitialRejoin={() => setOpenTournamentRejoin(false)}
            onBack={() => {
              setOpenTournamentRejoin(false);
              setPublicChoice('choose');
            }}
            onJoinRoomCode={(code) => {
              setOpenTournamentRejoin(false);
              setJoinRoomCode(code);
              setPublicChoice('player');
            }}
          />
        </Suspense>
      );
    }

    if (publicChoice === 'player') {
      return (
        <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
          <PhoneControllerPage
            initialRoomCode={joinRoomCode || undefined}
            onBack={() => {
              setJoinRoomCode('');
              setPublicChoice(isMobileDevice ? 'choose' : 'tournament');
            }}
            onBackToChooser={() => {
              setJoinRoomCode('');
              setPublicChoice('choose');
            }}
          />
        </Suspense>
      );
    }

    if (publicChoice === 'quick') {
      return (
        <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#060d19] text-slate-100">
          <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/95 px-3 py-1.5 sm:px-4 sm:py-2">
            <button
              type="button"
              onClick={() => setPracticeLeaveConfirmOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800 sm:px-3 sm:py-1.5 sm:text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                alt="Erovoutika"
                className="h-7 w-auto shrink-0 object-contain sm:h-8"
              />
              <span className="hidden rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300 sm:inline">
                Practice Match
              </span>
            </div>
            <div className="w-12 sm:w-16" />
          </header>
          <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-2 py-1.5 sm:px-4 sm:py-2">
            <Suspense fallback={<div className="flex-1 animate-pulse rounded-2xl bg-slate-900" />}>
              <SoccerBotArena darkMode practiceSolo />
            </Suspense>
          </main>

          {/* Leave Practice Confirmation Modal */}
          {practiceLeaveConfirmOpen && (
            <div
              onClick={() => setPracticeLeaveConfirmOpen(false)}
              className="fixed inset-0 z-[90] flex items-center justify-center bg-[#020612]/88 p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex w-full max-w-sm flex-col gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl"
              >
                <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  Leave Practice Match?
                </span>
                <h3 className="font-display text-xl font-extrabold text-white">
                  Exit to Role Menu?
                </h3>
                <p className="font-mono text-xs leading-relaxed text-slate-300">
                  Your current practice match progress will be reset if you leave now.
                </p>
                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPracticeLeaveConfirmOpen(false)}
                    className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    Continue Playing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeLeaveConfirmOpen(false);
                      setPublicChoice('choose');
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
        {/* Warm orange stadium floodlight + architectural soccer pitch blueprint */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(50% 48% at 22% 40%, rgba(240, 90, 26, 0.13) 0%, rgba(240, 90, 26, 0) 68%), radial-gradient(58% 54% at 72% 52%, rgba(24, 52, 98, 0.28) 0%, rgba(7, 13, 25, 0) 100%)',
            }}
          />
          <svg
            viewBox="0 0 1200 760"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full opacity-[0.075]"
            fill="none"
          >
            <line x1="600" y1="0" x2="600" y2="760" stroke="#93c5fd" strokeWidth="1" />
            <circle cx="600" cy="380" r="196" stroke="#93c5fd" strokeWidth="1" />
            <circle cx="600" cy="380" r="5" fill="#F05A1A" fillOpacity="0.85" />
            <rect x="44" y="44" width="1112" height="672" stroke="#93c5fd" strokeWidth="1" />
            <rect x="44" y="210" width="142" height="340" stroke="#93c5fd" strokeWidth="1" />
            <rect x="1014" y="210" width="142" height="340" stroke="#93c5fd" strokeWidth="1" />
            <rect x="44" y="300" width="52" height="160" stroke="#93c5fd" strokeWidth="1" />
            <rect x="1104" y="300" width="52" height="160" stroke="#93c5fd" strokeWidth="1" />
          </svg>
        </div>

        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#070d19]/92 px-2.5 backdrop-blur-md sm:h-16 sm:gap-2 sm:px-6">
          <a
            href={`${import.meta.env.BASE_URL}?entered=1`}
            aria-label="Back to EIRA"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] sm:h-11 sm:w-auto sm:gap-2 sm:px-3"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Back to EIRA</span>
          </a>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden shrink-0 items-center sm:flex">
              <img
                src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                alt="Erovoutika Robotics and Automation Solutions"
                className="h-9 w-auto shrink-0 object-contain sm:h-11"
              />
            </div>

            <nav
              aria-label="Arena games"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.1] bg-[#0b1324] p-0.5 sm:p-1"
            >
              <a
                href={`${import.meta.env.BASE_URL}soccer.html`}
                aria-current="page"
                className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg bg-[#F05A1A] px-2.5 py-1 text-[11.5px] font-semibold text-white transition-colors duration-150 hover:bg-[#ff6a2b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1324] sm:min-h-[32px] sm:px-3 sm:text-[13px]"
              >
                <span className="sm:hidden">Soccer</span>
                <span className="hidden sm:inline">E-Robot Soccer</span>
              </a>
              {!IS_SOCCER_ONLY && (
                <>
                  <a
                    href={`${import.meta.env.BASE_URL}maze.html`}
                    className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1324] sm:min-h-[32px] sm:px-3 sm:text-[13px]"
                  >
                    <span className="sm:hidden">Maze</span>
                    <span className="hidden sm:inline">Ero-MazeBot</span>
                  </a>
                  <a
                    href={`${import.meta.env.BASE_URL}sumo.html`}
                    className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1324] sm:min-h-[32px] sm:px-3 sm:text-[13px]"
                  >
                    <span className="sm:hidden">Sumo</span>
                    <span className="hidden sm:inline">E-Sumo</span>
                  </a>
                </>
              )}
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

        <main
          id="main-content"
          className="relative z-10 flex flex-1 flex-col justify-center px-4 py-5 sm:px-6 sm:py-6 lg:py-8"
        >
          <div className="mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
            {/* Left column — E-Robot Soccer identity + real 3D robot showcase */}
            <div className="lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#fdba74] sm:text-[12px]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F05A1A]" aria-hidden="true" />
                  <span>ARENA 01 · ROBOTIC SOCCER</span>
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
                E-Robot Soccer
              </h1>

              <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[#a4b6cf]">
                Physics robot soccer from 1v1 to 5v5 with turbo boost, pit-stop repairs, and live
                tournament brackets.
              </p>

              <div className="mt-5 overflow-hidden rounded-2xl border border-[#F05A1A]/35 bg-[#050a14] shadow-[0_24px_56px_-24px_rgba(0,0,0,0.9)]">
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0a1222]/90 px-3.5 py-2 font-mono text-[11px] text-[#9eb0c9]">
                  <span>E-SoccerBot V1</span>
                  <span>1v1–5v5 · 60 Hz</span>
                </div>
                <video
                  src={`${import.meta.env.BASE_URL}videos/fleet-soccerbot.mp4`}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  aria-label="E-SoccerBot V1 3D robot showcase"
                  className="aspect-[16/10] max-h-[250px] w-full bg-[#050a14] object-cover"
                />
              </div>
            </div>

            {/* Right column — role chooser */}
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
                  {/* Primary competitive match modes */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPublicChoice('queue')}
                      className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#F05A1A]/35 bg-[#0c1629]/95 p-6 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/80 hover:bg-[#101e36] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F05A1A]/30 bg-[#F05A1A]/12 text-[#F05A1A]">
                            <Zap className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <span className="text-[13px] font-medium text-[#f6a57f]">Online 1v1</span>
                        </div>
                        <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                          PVP Online
                        </h3>
                        <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                          Match against the next online player in a live 1v1 with PC keyboard or
                          phone controller.
                        </p>
                      </div>
                      <div className="mt-5">
                        <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-[background-color,transform] duration-150 ease-out group-hover:bg-[#F05A1A] group-active:scale-[0.985]">
                          <span>Find PVP match</span>
                          <ArrowRight
                            className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-[3px]"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEntryModalTab('active');
                        setPlayerSoccerHistory(loadPlayerTournamentHistory('soccer'));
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
                            Team bracket
                          </span>
                        </div>
                        <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                          Tournament
                        </h3>
                        <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                          Create a team or join a PC room, pair phones via QR, and feed the live
                          management bracket.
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

                  {/* Secondary watch and practice modes */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPublicChoice('spectator')}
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

                    <button
                      type="button"
                      onClick={() => setPublicChoice('quick')}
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
                          Play 1vCPU, 1v1, 2v2, 3v3, or 5v5 vs AI with keyboard or QR phones.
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
                <div className="flex flex-col gap-3">
                  {/* Mobile PVP Online (Flame Orange) */}
                  <button
                    type="button"
                    onClick={() => setPublicChoice('queue')}
                    className="group relative flex w-full cursor-pointer flex-col gap-3 overflow-hidden rounded-xl border border-[#F05A1A]/45 bg-[#0e1526]/95 p-5 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A] hover:bg-[#131d33] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F05A1A]/35 bg-[#F05A1A]/14 text-[#fb923c]">
                        <Zap className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-medium text-[#fdba74]">Online 1v1</span>
                    </div>
                    <div>
                      <h3 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        PVP Online
                      </h3>
                      <p className="mt-1 text-[14px] leading-[1.5] text-[#a4b6cf]">
                        Match head-to-head against another online player with touch controls.
                      </p>
                    </div>
                    <span className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-[#F05A1A] px-4 text-[14px] font-semibold text-white transition-colors duration-150 group-hover:bg-[#fb6a2c]">
                      <span>Find PVP match</span>
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[3px]"
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {/* Mobile Spectator (Broadcast Sky) */}
                  <button
                    type="button"
                    onClick={() => setPublicChoice('spectator')}
                    className="group relative flex w-full cursor-pointer flex-col gap-3 overflow-hidden rounded-xl border border-[#0EA5E9]/30 bg-[#0c1526]/95 p-5 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#0EA5E9]/75 hover:bg-[#111e35] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#0EA5E9]"
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/12 text-[#38bdf8]">
                        <Eye className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-medium text-[#7dd3fc]">Live 3D view</span>
                    </div>
                    <div>
                      <h3 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        Spectator
                      </h3>
                      <p className="mt-1 text-[14px] leading-[1.5] text-[#a4b6cf]">
                        Browse live Tournament brackets, PVP Online, and Practice rooms in 3D.
                      </p>
                    </div>
                    <span className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#e0f2fe] transition-colors duration-150 group-hover:border-[#0EA5E9]/75 group-hover:bg-[#0EA5E9]/22">
                      <span>Browse live matches</span>
                      <ArrowRight
                        className="h-4 w-4 text-[#38bdf8] transition-transform duration-150 group-hover:translate-x-[3px] group-hover:text-[#bae6fd]"
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {/* Mobile Practice (Arena Emerald) */}
                  <button
                    type="button"
                    onClick={() => setPublicChoice('quick')}
                    className="group relative flex w-full cursor-pointer flex-col gap-3 overflow-hidden rounded-xl border border-[#10B981]/35 bg-[#0c1629]/95 p-5 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#10B981]/80 hover:bg-[#101e36] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#10B981]"
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#34d399]">
                        <Swords className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-medium text-[#6ee7b7]">Touch controls</span>
                    </div>
                    <div>
                      <h3 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        Practice
                      </h3>
                      <p className="mt-1 text-[14px] leading-[1.5] text-[#a4b6cf]">
                        Play 1vCPU, 1v1, 2v2, or 3v3 vs AI with Touch Joystick and Erovoutika Pad.
                      </p>
                    </div>
                    <span className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-[#059669] px-4 text-[14px] font-semibold text-white transition-colors duration-150 group-hover:bg-[#10B981]">
                      <span>Start practice</span>
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[3px]"
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {/* Mobile Room Code Phone Controller */}
                  <button
                    type="button"
                    onClick={() => setPublicChoice('player')}
                    className="group flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#0a1222]/95 px-4 py-3 text-left transition-colors duration-150 ease-out hover:border-[#F05A1A]/50 hover:bg-[#101c32] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Gamepad2 className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                      <span className="truncate text-[13.5px] font-medium text-[#dce7f7]">
                        Have a PC room code? Join as controller
                      </span>
                    </span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#7e93b0] transition-transform duration-150 group-hover:translate-x-[3px] group-hover:text-white"
                      aria-hidden="true"
                    />
                  </button>

                  <p className="pt-0.5 text-center text-[13px] text-[#7e93b0]">
                    Tournament requires a desktop browser.
                  </p>
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Tournament Entry Schedule, Choices & Lock Status Popup */}
        {tournamentEntryOpen && (() => {
          const hasLiveChoices =
            Array.isArray(tournamentPreviewState.availableTournaments) &&
            tournamentPreviewState.availableTournaments.length > 0;
          const hasLocalChoices = localTournamentSummaries.length > 0;
          const hasCreatedTournament = Boolean(
            hasLiveChoices ||
              hasLocalChoices ||
              tournamentPreviewState.tournamentCreated ||
              (tournamentPreviewState.seedRooms && tournamentPreviewState.seedRooms.length > 0),
          );

          const fallbackMeta = tournamentPreviewState.eventMeta ?? getDefaultTournamentEventMeta();
          const fallbackChoice: PublicTournamentSummary = {
            id: tournamentPreviewState.activeSlotId || 'active-current',
            eventMeta: fallbackMeta,
            format: fallbackMeta.format ?? tournamentPreviewState.seedRooms?.[0]?.mode ?? '2v2-cpu',
            targetScore: tournamentPreviewState.targetScore,
            tournamentLocked: Boolean(tournamentPreviewState.tournamentLocked),
            tournamentStatus: tournamentPreviewState.tournamentStatus ?? 'STANDBY',
            roomCount: tournamentPreviewState.seedRooms?.length ?? 0,
            championName: null,
            isActive: true,
          };
          const rawTournamentChoices: PublicTournamentSummary[] = hasLiveChoices
            ? tournamentPreviewState.availableTournaments!
            : hasLocalChoices
              ? localTournamentSummaries
              : hasCreatedTournament
                ? [fallbackChoice]
                : [];
          const allSoccerChoices: PublicTournamentSummary[] = rawTournamentChoices.filter(
            (t) => (t.eventMeta?.gameType ?? 'soccer') === 'soccer',
          );
          const isFinishedSummary = (t: PublicTournamentSummary) =>
            t.tournamentStatus === 'FINISHED' || Boolean(t.championName);
          const activeChoices = allSoccerChoices.filter((t) => !isFinishedSummary(t));
          const myFinishedChoices = allSoccerChoices.filter(
            (t) =>
              isFinishedSummary(t) &&
              hasPlayerJoinedTournament(
                'soccer',
                { id: t.id, tournamentId: t.id, eventName: t.eventMeta?.eventName },
                playerSoccerHistory,
              ),
          );
          const tournamentChoices =
            entryModalTab === 'finished' ? myFinishedChoices : activeChoices;

          if (tournamentChoices.length === 0) {
            return (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="tournament-entry-title"
                onClick={() => setTournamentEntryOpen(false)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative flex max-h-[92dvh] w-full max-w-[520px] flex-col gap-4 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-5 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-6"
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

                  {/* Top Switch: Active vs My Finished */}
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
                          {activeChoices.length}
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
                          {myFinishedChoices.length}
                        </span>
                      </button>
                    </div>
                  </div>

                  {entryModalTab === 'finished' ? (
                    <>
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/12 text-emerald-300">
                          <History className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                            My Finished Tournaments
                          </div>
                          <h2
                            id="tournament-entry-title"
                            className="mt-0.5 font-display text-2xl font-bold leading-tight text-[#f1f5fb]"
                          >
                            No Finished Tournaments Yet
                          </h2>
                        </div>
                      </div>
                      <p className="rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13.5px] leading-relaxed text-[#a4b6cf]">
                        Completed E-Robot Soccer brackets that you participated in appear here with
                        final standings and PDF match reports.
                      </p>
                      <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                        {playerSoccerHistory.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTournamentEntryOpen(false);
                              setPlayerHistoryOpen(true);
                            }}
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A]"
                          >
                            <History className="h-4 w-4" aria-hidden="true" />
                            <span>Open My History ({playerSoccerHistory.length})</span>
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
                            E-Robot Soccer · Waiting for Management
                          </div>
                          <h2
                            id="tournament-entry-title"
                            className="mt-0.5 font-display text-2xl font-bold leading-tight text-[#f1f5fb]"
                          >
                            No Active Tournament Yet
                          </h2>
                        </div>
                      </div>
                      <p className="rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13.5px] leading-relaxed text-[#a4b6cf]">
                        Once Management opens an E-Robot Soccer bracket (
                        <strong className="font-semibold text-white">1v1 / 2v2 / 3v3</strong>), the
                        schedule and join rooms will appear here automatically.
                      </p>
                      <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                        {myFinishedChoices.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setEntryModalTab('finished')}
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/14 px-4 text-[14px] font-semibold text-[#fde68a] transition-colors hover:bg-[#F59E0B]/22"
                          >
                            <Trophy className="h-4 w-4" aria-hidden="true" />
                            <span>View My Finished ({myFinishedChoices.length})</span>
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
                  )}
                </div>
              </div>
            );
          }

          const selectedTournament =
            tournamentChoices.find((t) => t.id === selectedEntryTournamentId) ??
            tournamentChoices.find((t) => t.isActive) ??
            tournamentChoices[0];
          const isFinishedTab = entryModalTab === 'finished';
          const myHistoryMatch = isFinishedTab
            ? findPlayerHistoryEntryForTournament(
                'soccer',
                {
                  id: selectedTournament.id,
                  tournamentId: selectedTournament.id,
                  eventName: selectedTournament.eventMeta?.eventName,
                },
                playerSoccerHistory,
              )
            : null;

          const meta = selectedTournament.eventMeta ?? fallbackMeta;
          const selectedFormat =
            selectedTournament.format ??
            meta.format ??
            tournamentPreviewState.seedRooms?.[0]?.mode ??
            '2v2-cpu';
          const selectedFormatLabel =
            selectedFormat === '2p-1v1' ? '1v1' : selectedFormat === '2v2-cpu' ? '2v2' : '3v3';
          const selectedTargetScore =
            selectedTournament.targetScore !== undefined
              ? selectedTournament.targetScore
              : tournamentPreviewState.targetScore;
          const selectedRuleLabel =
            selectedTargetScore === null
              ? 'Deathmatch 3:00'
              : `Race to ${selectedTargetScore}`;
          const formatBadgeClass =
            selectedFormat === '2p-1v1'
              ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
              : selectedFormat === '2v2-cpu'
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                : 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#fb923c]';
          const isLocked = Boolean(selectedTournament.tournamentLocked);
          const isActiveChoice = Boolean(selectedTournament.isActive);
          const activeRejoinCount = listActiveRejoinableTeams(
            tournamentPreviewState.bracket ?? [],
          ).length;
          const canRejoinExisting =
            isActiveChoice &&
            selectedTournament.tournamentStatus !== 'FINISHED' &&
            (isLocked ||
              selectedTournament.tournamentStatus === 'STARTED' ||
              selectedTournament.tournamentStatus === 'PAUSED' ||
              selectedTournament.tournamentStatus === 'COUNTDOWN' ||
              activeRejoinCount > 0);
          const dateLabel = formatEventDate(meta.eventDate);
          const timeLabel = formatScheduleWindow(meta.startTime, meta.endTime);
          const roomCount = selectedTournament.roomCount;
          const statusText =
            selectedTournament.tournamentStatus === 'FINISHED'
              ? 'Finished · Final standings'
              : selectedTournament.tournamentStatus === 'PAUSED'
                ? 'Paused by Management'
                : selectedTournament.tournamentStatus === 'STARTED'
                  ? 'Live in progress'
                  : selectedTournament.tournamentStatus === 'COUNTDOWN'
                    ? 'Starting now'
                    : isActiveChoice
                      ? 'Standby · Open lobby'
                      : 'Scheduled · Standby';

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="tournament-entry-title"
              onClick={() => setTournamentEntryOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`relative flex max-h-[92dvh] w-full flex-col gap-4 overflow-y-auto overflow-x-hidden rounded-2xl border border-[#F59E0B]/35 bg-[#0b1324] p-4 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.9)] sm:p-6 md:max-h-[86dvh] md:overflow-hidden ${
                  tournamentChoices.length > 1 ? 'max-w-[540px] md:max-w-[900px]' : 'max-w-[540px]'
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
                  className="absolute right-4 top-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                >
                  <X className="h-4 w-4" />
                </button>

                {/* Top Switch + Registration Status Badge */}
                <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3.5 pr-10">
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
                        {activeChoices.length}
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
                        {myFinishedChoices.length}
                      </span>
                    </button>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider ${
                      isFinishedTab
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                        : isLocked
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                          : 'border-[#10B981]/45 bg-[#10B981]/15 text-[#6ee7b7]'
                    }`}
                  >
                    {isFinishedTab ? (
                      <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : isLocked ? (
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isFinishedTab
                        ? 'FINISHED · JOINED'
                        : isLocked
                          ? 'LOCKED BY MANAGEMENT'
                          : 'OPEN FOR JOINING'}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider ${formatBadgeClass}`}
                  >
                    {selectedFormatLabel} · {selectedRuleLabel}
                  </span>
                </div>

                {/* Desktop 2-Column Split (Left: scrollable Choose Tournament | Right: non-scrolling Official Details & Actions) */}
                <div
                  className={`grid min-h-0 flex-1 grid-cols-1 gap-4 md:overflow-hidden ${
                    tournamentChoices.length > 1 ? 'md:grid-cols-12 md:gap-5' : ''
                  }`}
                >
                  {/* Left Column: Tournament Selector Choices (only scrollable area on PC) */}
                  {tournamentChoices.length > 1 && (
                    <div className="flex min-h-0 flex-col gap-2 md:col-span-5 md:border-r md:border-white/[0.08] md:pr-5">
                      <div className="shrink-0 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8da2bf]">
                        Choose Tournament
                      </div>
                      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 max-h-[200px] md:max-h-[420px]">
                        {tournamentChoices.map((choice) => {
                          const isSelected = choice.id === selectedTournament.id;
                          const choiceLocked = Boolean(choice.tournamentLocked);
                          return (
                            <button
                              key={choice.id}
                              type="button"
                              onClick={() => setSelectedEntryTournamentId(choice.id)}
                              className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                                isSelected
                                  ? 'border-[#F59E0B] bg-[#F59E0B]/12'
                                  : 'border-white/[0.09] bg-[#070d19] hover:border-white/[0.22] hover:bg-[#0e182d]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-display text-[14px] font-semibold text-[#f1f5fb]">
                                    {choice.eventMeta.eventName}
                                  </span>
                                  {(() => {
                                    const cf = choice.format ?? choice.eventMeta.format ?? '2v2-cpu';
                                    const cl = cf === '2p-1v1' ? '1v1' : cf === '2v2-cpu' ? '2v2' : '3v3';
                                    const cls =
                                      cf === '2p-1v1'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : cf === '2v2-cpu'
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-[#F05A1A]/20 text-[#fb923c]';
                                    return (
                                      <span className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase ${cls}`}>
                                        {cl}
                                      </span>
                                    );
                                  })()}
                                  {isFinishedTab ? (
                                    <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                                      Finished
                                    </span>
                                  ) : choice.isActive ? (
                                    <span className="rounded bg-[#F59E0B]/20 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-[#fcd34d]">
                                      Active
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-[#8da2bf]">
                                  <span>{formatEventDate(choice.eventMeta.eventDate)}</span>
                                  <span>·</span>
                                  <span>
                                    {formatScheduleWindow(
                                      choice.eventMeta.startTime,
                                      choice.eventMeta.endTime,
                                    )}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                  isFinishedTab
                                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                    : choiceLocked
                                      ? 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                                      : 'border-[#10B981]/40 bg-[#10B981]/12 text-[#6ee7b7]'
                                }`}
                              >
                                {isFinishedTab ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : choiceLocked ? (
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Unlock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {isFinishedTab ? 'Done' : choiceLocked ? 'Locked' : 'Open'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Right Column: Selected Tournament Details & Actions (fits cleanly with zero scroll on PC) */}
                  <div
                    className={`flex min-h-0 flex-col justify-between gap-4 ${
                      tournamentChoices.length > 1 ? 'md:col-span-7' : ''
                    }`}
                  >
                    {/* Selected Tournament Name & Schedule */}
                    <div>
                      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                        <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Erovoutika Official Tournament</span>
                      </div>
                      <h2
                        id="tournament-entry-title"
                        className="mt-1 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]"
                      >
                        {meta.eventName || 'Tournament 1'}
                      </h2>

                      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-white/[0.09] bg-[#070d19] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] font-medium text-[#dce7f7]">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                            <span>{dateLabel}</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-4 w-4 text-[#0EA5E9]" aria-hidden="true" />
                            <span>{timeLabel}</span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-white/[0.07] pt-2 font-mono text-[11.5px] text-[#8da2bf]">
                          <span>{statusText}</span>
                          <span>
                            {isFinishedTab
                              ? roomCount > 0
                                ? `${roomCount} ${roomCount === 1 ? 'completed room' : 'completed rooms'}`
                                : 'Final standings archived'
                              : `${roomCount} ${roomCount === 1 ? 'active room' : 'active rooms'}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isFinishedTab ? (
                      <div className="flex flex-col gap-3">
                        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-[13px] leading-relaxed text-emerald-100">
                          {selectedTournament.championName && (
                            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#fcd34d]">
                              Champion: {selectedTournament.championName}
                            </div>
                          )}
                          {myHistoryMatch ? (
                            <div className="mt-1 font-medium text-white">
                              Your Result ({myHistoryMatch.playerName}):{' '}
                              <span className="text-emerald-300">{myHistoryMatch.resultSummary}</span>
                            </div>
                          ) : (
                            <div className="mt-0.5 text-[#cbd5e1]">
                              This tournament has finished. View your standings or export your PDF report.
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => {
                              setTournamentEntryOpen(false);
                              setPlayerHistoryOpen(true);
                            }}
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A]"
                          >
                            <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>View Results &amp; PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(false);
                              setTournamentEntryOpen(false);
                              setPublicChoice('spectator');
                            }}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#bae6fd] transition-colors hover:border-[#0EA5E9]/75 hover:bg-[#0EA5E9]/22"
                          >
                            <Eye className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                            <span>View Bracket</span>
                          </button>
                        </div>
                      </div>
                    ) : isLocked ? (
                      <div className="flex flex-col gap-3">
                        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-[13px] leading-relaxed text-rose-200">
                          New team registration is locked by Management.{' '}
                          {canRejoinExisting ? (
                            <span className="font-semibold text-white">
                              Already-registered teams can still rejoin their live match or switch to a
                              replacement PC.
                            </span>
                          ) : (
                            'You can still view the live bracket or spectate matches.'
                          )}
                        </div>
                        {canRejoinExisting && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(true);
                              setTournamentEntryOpen(false);
                              setPublicChoice('tournament');
                            }}
                            title="Rejoin your already-registered team or live match on this PC"
                            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#10B981] px-4 text-[14px] font-semibold text-slate-950 transition-colors hover:bg-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                          >
                            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              Rejoin Existing Team / Match
                              {activeRejoinCount > 0 ? ` (${activeRejoinCount})` : ''}
                            </span>
                          </button>
                        )}
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(false);
                              setTournamentEntryOpen(false);
                              setPublicChoice('spectator');
                            }}
                            title="Open Spectator Hub to view the live bracket and watch matches"
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0284C7] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                          >
                            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Watch / View Bracket</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTournamentEntryOpen(false)}
                            title="Close tournament info popup"
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.04] px-5 text-[14px] font-medium text-[#cbd5e1] transition-colors hover:border-white/[0.26] hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    ) : !isActiveChoice ? (() => {
                      const registeredTeam = preRegisteredTeams[selectedTournament.id] ?? '';
                      const isEditingReg =
                        !registeredTeam || standbyRegEditingId === selectedTournament.id;
                      const submitStandbyRegister = () => {
                        const cleanTeam = standbyRegTeamInput.trim().toUpperCase().slice(0, 22);
                        if (!cleanTeam || standbyRegBusy) return;
                        setStandbyRegBusy(true);
                        const nextMap = savePreRegisteredTeam(selectedTournament.id, cleanTeam);
                        setPreRegisteredTeams(nextMap);
                        setStandbyRegEditingId(null);
                        setStandbyRegTeamInput('');
                        // Send pre-registration immediately via BroadcastChannel (same-browser) + Management Hub WS (cross-device)
                        try {
                          if (typeof BroadcastChannel !== 'undefined') {
                            const ch = new BroadcastChannel(getTournamentSyncChannel());
                            ch.postMessage({
                              type: 'REGISTER_STANDBY_TEAM',
                              targetSlotId: selectedTournament.id,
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
                              targetSlotId: selectedTournament.id,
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
                      return (
                        <div className="flex flex-col gap-3">
                          {registeredTeam && !isEditingReg ? (
                            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-3 text-[13px] leading-relaxed text-emerald-100">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Team Pre-Registered</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStandbyRegTeamInput(registeredTeam);
                                    setStandbyRegEditingId(selectedTournament.id);
                                  }}
                                  className="cursor-pointer font-mono text-[11px] font-semibold text-emerald-200 underline-offset-2 hover:text-white hover:underline"
                                >
                                  Change
                                </button>
                              </div>
                              <div className="mt-1 font-display text-[16px] font-bold text-white">
                                {registeredTeam}
                              </div>
                              <p className="mt-0.5 text-[12px] text-emerald-100/80">
                                Your spot is reserved. Return here and click <strong className="text-white">Join</strong> once Management activates this tournament.
                              </p>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] leading-relaxed text-amber-100">
                              <div className="font-semibold text-white">
                                Pre-Register Your Team (Standby)
                              </div>
                              <p className="mt-0.5 text-[12px] text-amber-200/85">
                                Register your team name now. When Management activates this tournament, the Join button will unlock automatically.
                              </p>
                              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                <input
                                  type="text"
                                  value={standbyRegTeamInput}
                                  maxLength={22}
                                  onChange={(e) => setStandbyRegTeamInput(e.target.value.toUpperCase())}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') submitStandbyRegister();
                                  }}
                                  placeholder="Enter Team Name (e.g. TEAM ALPHA)"
                                  className="min-h-[42px] flex-1 rounded-lg border border-white/[0.16] bg-[#060c18] px-3 font-mono text-[13px] font-semibold uppercase tracking-wide text-white placeholder:text-[#64748b] focus:border-[#F59E0B] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={!standbyRegTeamInput.trim() || standbyRegBusy}
                                  onClick={submitStandbyRegister}
                                  className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#D94A10] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#F05A1A] disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <span>{standbyRegBusy ? 'Registering…' : 'Register Team'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                          <div className="flex flex-col gap-2.5 sm:flex-row">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenTournamentRejoin(false);
                                setTournamentEntryOpen(false);
                                setPublicChoice('spectator');
                              }}
                              title="Open Spectator Hub to view the live bracket and watch matches"
                              className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#bae6fd] transition-colors hover:border-[#0EA5E9]/75 hover:bg-[#0EA5E9]/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                            >
                              <Eye className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                              <span>View Bracket / Spectate</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setTournamentEntryOpen(false)}
                              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.04] px-5 text-[14px] font-medium text-[#cbd5e1] transition-colors hover:border-white/[0.26] hover:bg-white/[0.08] hover:text-white"
                            >
                              Close
                            </button>
                          </div>
                        </div>
                      );
                    })() : (
                      <div className="flex flex-col gap-2.5">
                        {preRegisteredTeams[selectedTournament.id] && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-2 text-[12px] text-emerald-200">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                              Pre-registered as <strong className="text-white">{preRegisteredTeams[selectedTournament.id]}</strong>
                            </span>
                            <span className="font-mono text-[10.5px] uppercase text-emerald-300">Ready to Join</span>
                          </div>
                        )}
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(false);
                              setTournamentEntryOpen(false);
                              setPublicChoice('tournament');
                            }}
                            title={`Enter ${selectedFormatLabel} Tournament (${selectedRuleLabel})`}
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                          >
                            <span>Join {selectedFormatLabel} Tournament</span>
                            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(false);
                              setTournamentEntryOpen(false);
                              setPublicChoice('spectator');
                            }}
                            title="Open Spectator Hub to view the live bracket and watch matches"
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#bae6fd] transition-colors hover:border-[#0EA5E9]/75 hover:bg-[#0EA5E9]/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                          >
                            <Eye className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                            <span>View Bracket / Spectate</span>
                          </button>
                        </div>
                        {canRejoinExisting && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTournamentRejoin(true);
                              setTournamentEntryOpen(false);
                              setPublicChoice('tournament');
                            }}
                            title="Rejoin an already-registered team or match on this PC"
                            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#10B981]/45 bg-[#10B981]/14 px-4 text-[14px] font-semibold text-[#a7f3d0] transition-colors hover:border-[#10B981]/80 hover:bg-[#10B981]/24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                          >
                            <RotateCcw className="h-4 w-4 shrink-0 text-[#34d399]" aria-hidden="true" />
                            <span>
                              Rejoin Existing Team / Match
                              {activeRejoinCount > 0 ? ` (${activeRejoinCount})` : ''}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        <PlayerHistoryModal
          open={playerHistoryOpen}
          onClose={() => setPlayerHistoryOpen(false)}
          defaultGame="soccer"
        />
      </div>
    );
  }

  // ============================================================================
  // PRIVATE ORGANIZER / ROOM MANAGEMENT PAGE (?view=management)
  // ============================================================================
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#060d19] text-slate-100 xl:h-[100dvh] xl:overflow-hidden">
      <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.09] bg-[#070d19]/95 px-3 py-2 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <a
            href={`${import.meta.env.BASE_URL}?entered=1`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0b1324] px-2.5 font-mono text-[11px] font-bold text-slate-300 transition-colors hover:border-white/[0.24] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">EIRA Home</span>
            <span className="sm:hidden">Home</span>
          </a>
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
              alt="Erovoutika"
              className="h-7 w-auto shrink-0 object-contain sm:h-8"
            />
            <span className="truncate font-display text-[13px] font-extrabold tracking-tight text-white sm:text-sm">
              <span className="hidden sm:inline">ROOM MANAGEMENT</span>
              <span className="sm:hidden">MANAGEMENT</span>
            </span>
          </div>
        </div>

        {activeMgmtTournament && (
          <div className="pointer-events-none hidden max-w-[36vw] items-center gap-2 rounded-xl border border-white/[0.11] bg-[#0b1324]/95 px-3 py-1 md:flex xl:absolute xl:left-1/2 xl:-translate-x-1/2">
            <span className="truncate font-display text-sm font-extrabold tracking-tight text-white">
              {activeMgmtTournament.name}
            </span>
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.12em] ${
                activeMgmtTournament.gameType === 'mazebot'
                  ? 'border-[#06B6D4]/45 bg-[#06B6D4]/15 text-[#22D3EE]'
                  : activeMgmtTournament.gameType === 'sumo'
                    ? 'border-[#F59E0B]/45 bg-[#F59E0B]/15 text-[#FBBF24]'
                    : 'border-[#F05A1A]/45 bg-[#F05A1A]/15 text-[#FB923C]'
              }`}
            >
              {activeMgmtTournament.gameType === 'mazebot'
                ? 'MazeBot'
                : activeMgmtTournament.gameType === 'sumo'
                  ? 'E-Sumo'
                  : 'E-Soccer'}
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex rounded-lg border border-white/[0.12] bg-[#0b1324] p-0.5 font-mono text-[11px] sm:text-xs">
            <button
              type="button"
              onClick={closeSpectatorModal}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-bold transition-colors sm:px-3 ${
                !spectatorModalOpen
                  ? 'bg-[#D94A10] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tournament &amp; Rooms</span>
              <span className="sm:hidden">Tournament</span>
            </button>
            <button
              type="button"
              onClick={() => setSpectatorModalOpen(true)}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-bold transition-colors sm:px-3 ${
                spectatorModalOpen
                  ? 'bg-[#D94A10] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Open Live Tournament Spectator Modal"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Spectator</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMgmtQrOpen(true)}
            title="Show Organizer Management QR Code"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#0EA5E9]/45 bg-[#0EA5E9]/12 px-2.5 font-mono text-[11px] font-bold text-[#bae6fd] transition-colors hover:bg-[#0EA5E9]/22 sm:px-3 sm:text-xs"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Management QR</span>
            <span className="sm:hidden">QR</span>
          </button>
        </div>
      </header>

      {/* Keep TournamentHubPage always mounted underneath so live rooms never stop */}
      <div className="flex min-h-0 flex-1 flex-col">
        <TournamentHubPage onActiveTournamentChange={setActiveMgmtTournament} />
      </div>

      {/* 80% Responsive Live Tournament Spectator Modal (with 100vw x 100dvh Fullscreen Toggle) */}
      {spectatorModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live Tournament Spectator"
          onClick={() => {
            if (!spectatorFullscreen) closeSpectatorModal();
          }}
          className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 ${
            spectatorFullscreen ? 'p-0' : 'p-2 sm:p-4'
          }`}
        >
          <div
            ref={spectatorModalRef}
            onClick={(e) => e.stopPropagation()}
            className={`relative flex flex-col overflow-hidden bg-[#060d19] text-slate-100 ${
              spectatorFullscreen
                ? 'h-[100dvh] w-[100vw] rounded-none border-0'
                : 'h-[90dvh] w-[96vw] rounded-2xl border border-white/[0.15] shadow-[0_28px_80px_-16px_rgba(0,0,0,0.92)] sm:h-[84dvh] sm:w-[88vw] lg:h-[80dvh] lg:w-[80vw]'
            }`}
          >
            {/* Modal Header Bar */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.1] bg-[#070d19] px-3 py-2 sm:px-4">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/15 text-[#38bdf8]">
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="truncate font-display text-sm font-extrabold tracking-tight text-white sm:text-base">
                  Live Tournament Spectator
                </h2>
                {activeMgmtTournament && (
                  <span className="hidden truncate rounded-md border border-white/[0.1] bg-[#0c1629] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300 md:inline">
                    {activeMgmtTournament.name}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleSpectatorFullscreen}
                  aria-label={spectatorFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  title={spectatorFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-[#0EA5E9]/70 hover:bg-[#111f38] hover:text-white"
                >
                  {spectatorFullscreen ? (
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {spectatorFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={closeSpectatorModal}
                  aria-label="Close Live Tournament Spectator"
                  title="Close (Esc)"
                  className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg border border-white/[0.14] bg-[#0c1629] text-slate-300 transition-colors hover:border-rose-400/60 hover:bg-rose-500/15 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Embedded Live Spectator Content */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center bg-[#060d19] font-mono text-xs text-slate-400">
                    Loading Live Spectator…
                  </div>
                }
              >
                <SpectatorPage
                  gameFilter={activeMgmtTournament?.gameType === 'sumo' ? 'sumo' : 'soccer'}
                  embeddedModal
                  autoWatchLive
                  liveOnly
                  onBack={closeSpectatorModal}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {mgmtQrOpen && (
        <div
          onClick={() => setMgmtQrOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setMgmtQrOpen(false)}
              className="absolute right-4 top-4 cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>

            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
              Organizer Link Only
            </span>
            <h2 className="font-display text-lg font-extrabold text-white">
              Room Management Page QR
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              Scan on an organizer laptop/tablet to open the private Tournament &amp; Room Management
              dashboard.
            </p>
            {mgmtQrDataUrl ? (
              <button
                type="button"
                onClick={() => setMgmtQrBlurred((b) => !b)}
                title={
                  mgmtQrBlurred
                    ? 'Click to reveal Management QR'
                    : 'Click to blur & hide Management QR'
                }
                aria-label={
                  mgmtQrBlurred ? 'Reveal Management QR' : 'Blur and hide Management QR'
                }
                className="group relative h-52 w-52 cursor-pointer overflow-hidden rounded-2xl bg-white p-2.5 shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
              >
                <img
                  src={mgmtQrDataUrl}
                  alt="E-Robot Soccer Management QR"
                  className={`h-full w-full object-contain transition-all duration-200 ${
                    mgmtQrBlurred ? 'scale-95 opacity-55 blur-md' : ''
                  }`}
                />
                <span
                  className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 transition-opacity duration-150 ${
                    mgmtQrBlurred
                      ? 'bg-slate-950/65 opacity-100 backdrop-blur-[2px]'
                      : 'bg-slate-950/55 opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-slate-900/90 text-white shadow-lg">
                    {mgmtQrBlurred ? (
                      <EyeOff className="h-5 w-5 text-amber-300" />
                    ) : (
                      <Eye className="h-5 w-5 text-[#F05A1A]" />
                    )}
                  </span>
                  <span className="rounded-md bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    {mgmtQrBlurred ? 'Click to Reveal' : 'Click to Blur'}
                  </span>
                </span>
              </button>
            ) : (
              <div className="h-52 w-52 animate-pulse rounded-2xl bg-slate-800" />
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(buildSoccerManagementUrl());
                setCopiedMgmt(true);
                window.setTimeout(() => setCopiedMgmt(false), 1500);
              }}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              {copiedMgmt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedMgmt ? 'Copied Management URL!' : 'Copy Management URL'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
