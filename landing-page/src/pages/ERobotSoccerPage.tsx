import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Gamepad2, QrCode, Trophy, X } from 'lucide-react';
import QRCode from 'qrcode';
import { buildSoccerManagementUrl } from '../soccer-arena/wirelessLink';
import { TournamentHubPage } from '../soccer-arena/tournament/TournamentHubPage';

const SoccerBotArena = lazy(() =>
  import('../soccer-arena/SoccerBotArena').then((m) => ({ default: m.SoccerBotArena })),
);

type SoccerTab = 'tournament' | 'quick';

function getInitialTab(): SoccerTab {
  if (typeof window === 'undefined') return 'tournament';
  const params = new URLSearchParams(window.location.search);
  return params.get('tab') === 'quick' ? 'quick' : 'tournament';
}

export function ERobotSoccerPage() {
  const [activeTab, setActiveTab] = useState<SoccerTab>(getInitialTab);
  const [mgmtQrOpen, setMgmtQrOpen] = useState(false);
  const [mgmtQrDataUrl, setMgmtQrDataUrl] = useState('');
  const [copiedMgmt, setCopiedMgmt] = useState(false);

  useEffect(() => {
    if (!mgmtQrOpen) return;
    const url = buildSoccerManagementUrl();
    void QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setMgmtQrDataUrl);
  }, [mgmtQrOpen]);

  return (
    <div className="flex min-h-screen flex-col bg-[#060d19] text-slate-100">
      {/* Dedicated E-Robot Soccer Top Bar */}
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
              EROVOUTIKA · E-ROBOT SOCCER
            </span>
          </div>
        </div>

        {/* Mode Switcher + Management Page QR */}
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

      {/* Main Content */}
      {activeTab === 'tournament' ? (
        <TournamentHubPage />
      ) : (
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <Suspense fallback={<div className="h-[540px] w-full animate-pulse rounded-2xl bg-slate-900" />}>
            <SoccerBotArena darkMode />
          </Suspense>
        </main>
      )}

      {/* Management Page QR Modal */}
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
              E-Robot Soccer Hub
            </span>
            <h2 className="font-display text-lg font-extrabold text-white">
              Room Management Page QR
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              Scan to open the dedicated E-Robot Soccer Tournament &amp; Room Management page.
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
