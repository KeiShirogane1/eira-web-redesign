import { lazy, Suspense, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Eye,
  Gamepad2,
  History,
  Swords,
  Users,
} from 'lucide-react';
import { PlayerHistoryModal } from '../shared/PlayerHistoryModal';
import type { SumoPlayMode } from '../sumo-arena/types';

const SumoBotGame = lazy(() =>
  import('../sumo-arena/SumoBotGame').then((m) => ({ default: m.SumoBotGame })),
);
const PhoneControllerPage = lazy(() =>
  import('../soccer-arena/PhoneControllerPage').then((m) => ({ default: m.PhoneControllerPage })),
);
const SpectatorPage = lazy(() =>
  import('../soccer-arena/tournament/SpectatorPage').then((m) => ({ default: m.SpectatorPage })),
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

type SumoRoleChoice = 'choose' | 'practice' | 'local1v1' | 'controller' | 'spectator';

export function ESumoPage() {
  const base = import.meta.env.BASE_URL;
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => detectIsMobileDevice());
  const [choice, setChoice] = useState<SumoRoleChoice>('choose');
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [playerHistoryOpen, setPlayerHistoryOpen] = useState(false);

  useEffect(() => {
    const update = () => setIsMobileDevice(detectIsMobileDevice());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  if (choice === 'controller') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <PhoneControllerPage onBackToChooser={() => setChoice('choose')} />
      </Suspense>
    );
  }

  if (choice === 'spectator') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#070d19]" />}>
        <SpectatorPage onBack={() => setChoice('choose')} />
      </Suspense>
    );
  }

  if (choice === 'practice' || choice === 'local1v1') {
    const initialPlayMode: SumoPlayMode = choice === 'local1v1' ? '1v1-local' : '1vcpu';
    return (
      <div className="relative h-dvh w-screen overflow-hidden bg-[#060D19]">
        <Suspense fallback={<div className="fixed inset-0 bg-[#060D19]" />}>
          <SumoBotGame
            initialPlayMode={initialPlayMode}
            onBackToRoles={() => setLeaveConfirmOpen(true)}
          />
        </Suspense>

        {leaveConfirmOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4"
            onClick={() => setLeaveConfirmOpen(false)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-amber-400/35 bg-slate-950 p-5 text-center shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                Leave Sumo Match?
              </span>
              <h3 className="font-display text-xl font-extrabold text-white">Exit to Role Menu?</h3>
              <p className="font-mono text-xs leading-relaxed text-slate-300">
                Your current match progress will be reset if you leave now.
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
              'radial-gradient(50% 48% at 22% 40%, rgba(240, 90, 26, 0.13) 0%, rgba(240, 90, 26, 0) 68%), radial-gradient(58% 54% at 72% 52%, rgba(24, 52, 98, 0.28) 0%, rgba(7, 13, 25, 0) 100%)',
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
          <line x1="545" y1="330" x2="545" y2="430" stroke="#F05A1A" strokeWidth="2" />
          <line x1="655" y1="330" x2="655" y2="430" stroke="#0EA5E9" strokeWidth="2" />
        </svg>
      </div>

      {/* Exact E-Robot Soccer Header */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#070d19]/92 px-3 backdrop-blur-md sm:px-6">
        <a
          href={`${base}?entered=1`}
          aria-label="Back to EIRA"
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] sm:gap-2 sm:px-3"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Back to EIRA</span>
          <span className="hidden min-[380px]:inline sm:hidden">Back</span>
        </a>

        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden shrink-0 items-center sm:flex">
            <img
              src={`${base}erovoutika-header-logo.png`}
              alt="Erovoutika Robotics and Automation Solutions"
              className="h-9 w-auto shrink-0 object-contain sm:h-11"
            />
          </div>

          <nav
            aria-label="Arena games"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.1] bg-[#0b1324] p-1"
          >
            <a
              href={`${base}soccer.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              E-Robot Soccer
            </a>
            <a
              href={`${base}maze.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:bg-white/[0.05] hover:text-white sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              Ero-MazeBot
            </a>
            <a
              href={`${base}sumo.html`}
              aria-current="page"
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg bg-[#F05A1A] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-[#ff6a2b] sm:min-h-[32px] sm:px-3 sm:text-[13px]"
            >
              E-Sumo
            </a>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setPlayerHistoryOpen(true)}
          aria-label="Open My Tournament History"
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-2.5 text-[13px] font-semibold text-[#bae6fd] transition-colors duration-150 ease-out hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] sm:gap-2 sm:px-3"
        >
          <History className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
          <span className="hidden min-[380px]:inline">My History</span>
        </button>
      </header>

      {/* Exact E-Robot Soccer 12-Col Role Chooser */}
      <main
        id="main-content"
        className="relative z-10 flex flex-1 flex-col justify-center px-4 py-6 sm:px-6 lg:py-8"
      >
        <div className="mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
          {/* Left column — E-Sumo identity + real 3D robot showcase */}
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-3 py-1 text-[12px] font-semibold uppercase tracking-wider text-[#fdba74]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F05A1A]" aria-hidden="true" />
              <span>ARENA 03 · AUTONOMOUS DOHYO</span>
            </div>

            <h1 className="mt-3 font-display text-[34px] font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-[44px] lg:text-[50px]">
              E-Sumo Arena
            </h1>

            <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[#a4b6cf]">
              Pure rigid-body robot sumo on a 3D competition Dohyo — no health bars, just steel-plow
              momentum, turbo push, and ring-out physics.
            </p>

            <div className="mt-5 overflow-hidden rounded-2xl border border-[#F05A1A]/35 bg-[#050a14] shadow-[0_24px_56px_-24px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0a1222]/90 px-3.5 py-2 font-mono text-[11px] text-[#9eb0c9]">
                <span>E-SumoBot V1</span>
                <span>1v1 Dohyo · 60 Hz</span>
              </div>
              <video
                src={`${base}videos/fleet-megasumo.mp4`}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-label="E-SumoBot V1 3D robot showcase"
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
                {/* Primary match modes */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setChoice('practice')}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#F05A1A]/35 bg-[#0c1629]/95 p-6 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/80 hover:bg-[#101e36] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F05A1A]/30 bg-[#F05A1A]/12 text-[#F05A1A]">
                          <Bot className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-[#f6a57f]">1vCPU Arena</span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        Practice vs CPU
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Battle Easy, Medium, or Hard Sumo AI on the dark Dohyo with keyboard or
                        paired phone controller.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-[background-color,transform] duration-150 ease-out group-hover:bg-[#F05A1A] group-active:scale-[0.985]">
                        <span>Enter Dohyo</span>
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-[3px]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setChoice('local1v1')}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#F59E0B]/30 bg-[#0c1526]/95 p-6 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F59E0B]/75 hover:bg-[#111e35] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#F59E0B]">
                          <Users className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-[#fcd34d]/90">
                          2P Keyboard / QR
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        1v1 Versus
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Head-to-head 1v1 Sumo match using WASD + Arrows or two paired Phone QR
                        controllers.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-4 text-[14px] font-semibold text-[#fef3c7] transition-[background-color,border-color,transform] duration-150 ease-out group-hover:border-[#F59E0B]/75 group-hover:bg-[#F59E0B]/22 group-active:scale-[0.985]">
                        <span>Start 1v1 Match</span>
                        <ArrowRight
                          className="h-4 w-4 text-[#F59E0B] transition-transform duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#fde68a]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>
                </div>

                {/* Secondary spectator & phone controller modes */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setChoice('spectator')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#0EA5E9]/25 bg-[#0a1222]/95 px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#0EA5E9]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#0EA5E9]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/12 text-[#38bdf8]">
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Spectator
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Watch live Erovoutika arena broadcasts and tournament rooms in 3D.
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#38bdf8]/75 transition-[transform,color] duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#38bdf8]"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setChoice('controller')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#10B981]/25 bg-[#0a1222]/95 px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#10B981]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#10B981]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#34d399]">
                      <Gamepad2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Phone Controller
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Join any arena room by 4-char code with Joystick or Erovoutika Pad.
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
                <button
                  type="button"
                  onClick={() => setChoice('controller')}
                  className="group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#F05A1A]/40 bg-[#0c1629]/95 px-5 py-4 text-left"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#F05A1A]/35 bg-[#F05A1A]/15 text-[#F05A1A]">
                    <Gamepad2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[18px] font-semibold text-white">
                      Phone Controller
                    </h3>
                    <p className="mt-0.5 text-[13px] text-[#a4b6cf]">
                      Enter a room code to drive P1 or P2 on the PC Dohyo screen.
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#F05A1A]" />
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
                      Play E-Sumo directly on mobile with Erovoutika Pad or 360° Joystick.
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#34d399]" />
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
              </div>
            )}
          </div>
        </div>
      </main>

      <PlayerHistoryModal
        open={playerHistoryOpen}
        onClose={() => setPlayerHistoryOpen(false)}
      />
    </div>
  );
}
