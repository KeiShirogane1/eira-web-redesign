import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Eye, Gamepad2, QrCode, Trophy, X } from 'lucide-react';
import QRCode from 'qrcode';
import { TournamentHubPage } from '../soccer-arena/tournament/TournamentHubPage';

const SoccerBotArena = lazy(() =>
  import('../soccer-arena/SoccerBotArena').then((m) => ({ default: m.SoccerBotArena })),
);

type SoccerTab = 'tournament' | 'quick';

function isManagementRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  return view === 'management' || view === 'tournament';
}

function getInitialTab(): SoccerTab {
  if (typeof window === 'undefined') return 'tournament';
  const params = new URLSearchParams(window.location.search);
  return params.get('tab') === 'quick' ? 'quick' : 'tournament';
}

function getManagementDirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${import.meta.env.BASE_URL}soccer.html?view=management`;
}

export function ERobotSoccerPage() {
  const isManager = isManagementRoute();
  const [activeTab, setActiveTab] = useState<SoccerTab>(getInitialTab);
  const [mgmtQrOpen, setMgmtQrOpen] = useState(false);
  const [mgmtQrDataUrl, setMgmtQrDataUrl] = useState('');
  const [copiedMgmt, setCopiedMgmt] = useState(false);

  useEffect(() => {
    if (!mgmtQrOpen) return;
    const url = getManagementDirectUrl();
    void QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setMgmtQrDataUrl);
  }, [mgmtQrOpen]);

  // PUBLIC PORTAL (when clicking "E-Robot Soccer" from the website):
  // Shows ONLY Player or Spectator — Room Management is hidden on its own organizer URL (?view=management).
  if (!isManager) {
    return (
      <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col overflow-y-auto bg-[#060d19] p-4 text-slate-100">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between py-2">
          <a
            href={`${import.meta.env.BASE_URL}?view=landing`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to EIRA
          </a>
          <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-[#F05A1A]">
            <span className="h-2 w-2 rounded-full bg-[#F05A1A]" />
            E-Robot Soccer
          </span>
        </div>

        <div className="mx-auto my-auto flex w-full max-w-2xl flex-col items-center gap-6 py-8 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              Erovoutika International Academy
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Choose Your Role
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Join a live E-Robot Soccer room as a <strong className="text-emerald-300">Player</strong> to
              drive your robot, or enter as a <strong className="text-sky-300">Spectator</strong> to watch
              in 3D.
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
            {/* PLAYER CARD */}
            <a
              href={`${import.meta.env.BASE_URL}?view=controller`}
              className="group flex flex-col items-center gap-4 rounded-3xl border-2 border-emerald-500/40 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-emerald-400 hover:bg-emerald-500/10"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 transition-transform group-hover:scale-110">
                <Gamepad2 className="h-8 w-8" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-white">Player</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Enter Room Code, pick your team &amp; robot colors, choose Erovoutika Controller /
                  Joystick / Keyboard, position your car, and tap READY.
                </p>
              </div>
              <span className="mt-auto inline-flex w-full items-center justify-center rounded-2xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg group-hover:bg-emerald-400">
                Join as Player
              </span>
            </a>

            {/* SPECTATOR CARD */}
            <a
              href={`${import.meta.env.BASE_URL}?view=spectator`}
              className="group flex flex-col items-center gap-4 rounded-3xl border-2 border-sky-500/40 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-sky-400 hover:bg-sky-500/10"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400 transition-transform group-hover:scale-110">
                <Eye className="h-8 w-8" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-white">Spectator</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Watch any live match in 3D (watch-only). Switch freely between Overhead &amp;
                  Chase POV and follow any player (P1–P6).
                </p>
              </div>
              <span className="mt-auto inline-flex w-full items-center justify-center rounded-2xl bg-sky-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg group-hover:bg-sky-400">
                Watch as Spectator
              </span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ORGANIZER / ROOM MANAGER DASHBOARD (separate private URL: soccer.html?view=management)
  return (
    <div className="flex min-h-screen flex-col bg-[#060d19] text-slate-100">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-2.5 backdrop-blur-md">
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
              onClick={() => setActiveTab('tournament')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                activeTab === 'tournament'
                  ? 'bg-[#F05A1A] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Tournament &amp; Rooms
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('quick')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                activeTab === 'quick'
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

      {activeTab === 'tournament' ? (
        <TournamentHubPage />
      ) : (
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
              Room Management QR
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              Scan to open the private Room Management &amp; Bracket dashboard.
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
                void navigator.clipboard?.writeText(getManagementDirectUrl());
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
