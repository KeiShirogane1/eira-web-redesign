import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Eye, Gamepad2, QrCode, Swords, Trophy, X, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import { buildSoccerManagementUrl } from '../soccer-arena/wirelessLink';
import { TournamentHubPage } from '../soccer-arena/tournament/TournamentHubPage';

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
type ManagerTab = 'tournament' | 'quick';

export function ERobotSoccerPage({ access = 'public' }: ERobotSoccerPageProps) {
  const [publicChoice, setPublicChoice] = useState<PublicChoice>('choose');
  const [joinRoomCode, setJoinRoomCode] = useState<string>('');
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => detectIsMobileDevice());
  const [managerTab, setManagerTab] = useState<ManagerTab>('tournament');
  const [mgmtQrOpen, setMgmtQrOpen] = useState(false);
  const [mgmtQrDataUrl, setMgmtQrDataUrl] = useState('');
  const [copiedMgmt, setCopiedMgmt] = useState(false);
  const [practiceLeaveConfirmOpen, setPracticeLeaveConfirmOpen] = useState(false);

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

  // ============================================================================
  // PUBLIC WEB ENTRY (Clicking "E-Robot Soccer" in Navbar -> Choose Spectator or Player ONLY!)
  // ============================================================================
  if (access === 'public') {
    if (publicChoice === 'queue' && !isMobileDevice) {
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
            onBack={() => setPublicChoice('choose')}
            onJoinRoomCode={(code) => {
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
          />
        </Suspense>
      );
    }

    if (publicChoice === 'quick') {
      return (
        <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#060d19] text-slate-100">
          <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/90 px-3 py-1.5 backdrop-blur-md sm:px-4 sm:py-2">
            <button
              type="button"
              onClick={() => setPracticeLeaveConfirmOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800 sm:px-3 sm:py-1.5 sm:text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <span className="font-display text-xs font-extrabold tracking-tight text-white sm:text-sm">
              EROVOUTIKA · PRACTICE MATCH
            </span>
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
              className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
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
      <div className="flex min-h-[100dvh] flex-col bg-[#060d19] text-slate-100">
        <header className="flex items-center justify-between border-b border-white/10 bg-slate-950/90 px-4 py-3 backdrop-blur-md">
          <a
            href={`${import.meta.env.BASE_URL}?view=landing`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to EIRA
          </a>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F05A1A]" />
            <span className="font-display text-sm font-extrabold tracking-tight text-white">
              EROVOUTIKA · E-ROBOT SOCCER
            </span>
          </div>
          <div className="w-24" />
        </header>

        <main className="mx-auto my-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-8 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              E-Robot Soccer Arena
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Choose Your Role
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {!isMobileDevice ? (
                <>
                  Jump into <strong className="text-white">Queue</strong> for an online 1v1, enter a{' '}
                  <strong className="text-white">Tournament</strong>, watch as a{' '}
                  <strong className="text-white">Spectator</strong>, or warm up in{' '}
                  <strong className="text-white">Practice</strong>.
                </>
              ) : (
                <>
                  Watch live matches as a <strong className="text-white">Spectator</strong> or jump
                  into <strong className="text-white">Practice</strong> vs CPU &amp; 1v1!{' '}
                  <span className="text-slate-500">(Queue &amp; Tournament are PC / Desktop exclusive)</span>
                </>
              )}
            </p>
          </div>

          <div
            className={`grid w-full grid-cols-1 gap-4 ${
              !isMobileDevice ? 'sm:grid-cols-2 lg:grid-cols-4' : 'max-w-2xl sm:grid-cols-2'
            }`}
          >
            {/* PC / DESKTOP EXCLUSIVE: ONLINE 1V1 QUEUE & TOURNAMENT */}
            {!isMobileDevice && (
              <>
                <button
                  type="button"
                  onClick={() => setPublicChoice('queue')}
                  className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-violet-400/55 bg-slate-900/90 p-5 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-violet-400 hover:bg-violet-500/10 active:scale-[0.98]"
                >
                  <div className="flex h-15 w-15 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-300 transition-transform group-hover:scale-110">
                    <Zap className="h-8 w-8" />
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white">Queue</h2>
                  <p className="flex-1 text-xs leading-relaxed text-slate-300">
                    Enter your name &amp; match against the next online player in a live 1v1! Play with{' '}
                    <strong className="text-white">PC Keyboard</strong> or{' '}
                    <strong className="text-white">Phone Controller</strong>.
                  </p>
                  <span className="mt-2 inline-flex items-center rounded-full bg-violet-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                    Find 1v1 Match
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPublicChoice('tournament')}
                  className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-[#F05A1A]/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-[#F05A1A] hover:bg-[#F05A1A]/10 active:scale-[0.98]"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F05A1A]/20 text-[#F05A1A] transition-transform group-hover:scale-110">
                    <Trophy className="h-8 w-8" />
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white">Tournament</h2>
                  <p className="flex-1 text-xs leading-relaxed text-slate-300">
                    Create a Team or join a Tournament Room on PC. Scan QR to connect mobile phone
                    controls — teams automatically build the Management Bracket.
                  </p>
                  <span className="mt-2 inline-flex items-center rounded-full bg-[#F05A1A] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                    Enter Tournament
                  </span>
                </button>
              </>
            )}

            {/* SPECTATOR CARD */}
            <button
              type="button"
              onClick={() => setPublicChoice('spectator')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-sky-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-sky-400 hover:bg-sky-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 transition-transform group-hover:scale-110">
                <Eye className="h-8 w-8" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">Spectator</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                Watch live 3D matches only. Switch freely between Overhead &amp; Chase POV and
                follow any player (P1–P6) in fullscreen.
              </p>
              <span className="mt-2 inline-flex items-center rounded-full bg-sky-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Watch as Spectator
              </span>
            </button>

            {/* PRACTICE CARD (Solo vs AI/CPU, 1v1, 2v2, 3v3) */}
            <button
              type="button"
              onClick={() => setPublicChoice('quick')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-emerald-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-emerald-400 hover:bg-emerald-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 transition-transform group-hover:scale-110">
                <Swords className="h-8 w-8" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">Practice</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                Play <strong className="text-white">1vCPU</strong>,{' '}
                <strong className="text-white">1v1</strong>,{' '}
                <strong className="text-white">2v2</strong>, or{' '}
                <strong className="text-white">3v3</strong> vs AI!{' '}
                {!isMobileDevice ? 'Supports PC Keyboard & Phone QR Controllers.' : 'Touch Joystick & Erovoutika Pad ready.'}
              </p>
              <span className="mt-2 inline-flex items-center rounded-full bg-emerald-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Play Practice
              </span>
            </button>
          </div>

          {isMobileDevice && (
            <button
              type="button"
              onClick={() => setPublicChoice('player')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/90 px-4 py-2 font-mono text-[11px] font-bold text-slate-300 hover:border-[#F05A1A]/60 hover:text-white"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-[#F05A1A]" />
              Have a PC Room Code? Join as Phone Controller
            </button>
          )}
        </main>
      </div>
    );
  }

  // ============================================================================
  // PRIVATE ORGANIZER / ROOM MANAGEMENT PAGE (?view=management)
  // ============================================================================
  return (
    <div
      className={`flex flex-col bg-[#060d19] text-slate-100 ${
        managerTab === 'tournament' ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-2 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <a
            href={`${import.meta.env.BASE_URL}?view=landing`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            EIRA Home
          </a>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F05A1A]" />
            <span className="font-display text-sm font-extrabold tracking-tight text-white sm:text-base">
              EROVOUTIKA · ROOM MANAGEMENT
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-0.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => setManagerTab('tournament')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                managerTab === 'tournament'
                  ? 'bg-[#F05A1A] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Tournament &amp; Rooms
            </button>
            <button
              type="button"
              onClick={() => setManagerTab('quick')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                managerTab === 'quick'
                  ? 'bg-[#F05A1A] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Quick Match
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMgmtQrOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
          >
            <QrCode className="h-3.5 w-3.5" />
            Management QR
          </button>
        </div>
      </header>

      {/* Keep TournamentHubPage always mounted so switching to Quick Match never destroys live rooms */}
      <div className={managerTab === 'tournament' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
        <TournamentHubPage />
      </div>
      {managerTab === 'quick' && (
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <Suspense fallback={<div className="h-[540px] w-full animate-pulse rounded-2xl bg-slate-900" />}>
            <SoccerBotArena darkMode />
          </Suspense>
        </main>
      )}

      {mgmtQrOpen && (
        <div
          onClick={() => setMgmtQrOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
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
              <img
                src={mgmtQrDataUrl}
                alt="E-Robot Soccer Management QR"
                className="h-52 w-52 rounded-2xl bg-white p-2.5 shadow-xl"
              />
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
