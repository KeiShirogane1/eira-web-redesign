import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gamepad2,
  Monitor,
  Plus,
  QrCode,
  Smartphone,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { GameMode, PlayerSlot } from '../types';
import {
  buildRoomJoinUrl,
  buildSoccerManagementUrl,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type WirelessHostStatus,
} from '../wirelessLink';
import {
  isPlaceholderTeamName,
  loadSavedTournamentState,
  registerTournamentTeamToManagement,
  TOURNAMENT_STORAGE_KEY,
  TOURNAMENT_SYNC_CHANNEL,
  type SavedTournamentState,
} from './tournamentTypes';

export interface TournamentTeamPortalProps {
  onBack: () => void;
  onJoinRoomCode: (roomCode: string) => void;
}

type PortalTab = 'create' | 'join';

interface CreatedTeamSession {
  teamName: string;
  mode: GameMode;
  targetScore: number | null;
  assignedRoomId: number;
  assignedSide: 'home' | 'away';
  opponentName: string;
  roomCode: string;
}

export function TournamentTeamPortal({ onBack, onJoinRoomCode }: TournamentTeamPortalProps) {
  const [tab, setTab] = useState<PortalTab>('create');
  const [tournamentState, setTournamentState] = useState<SavedTournamentState>(() =>
    loadSavedTournamentState(5),
  );

  // Create Team form state
  const [teamNameInput, setTeamNameInput] = useState('');
  const [mode, setMode] = useState<GameMode>('3v3-cpu');
  const [ruleType, setRuleType] = useState<'score' | 'deathmatch'>('score');
  const [scoreInput, setScoreInput] = useState('5');
  const [formError, setFormError] = useState('');

  // Join by Room Code state
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Active created team + QR WebRTC host state
  const [createdSession, setCreatedSession] = useState<CreatedTeamSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [hostStatus, setHostStatus] = useState<WirelessHostStatus | null>(null);
  const hostRef = useRef<ArenaWirelessHost | null>(null);

  const destroyHost = useCallback(() => {
    if (hostRef.current) {
      hostRef.current.destroy();
      hostRef.current = null;
    }
    setHostStatus(null);
    setQrDataUrl('');
  }, []);

  useEffect(() => {
    return () => {
      destroyHost();
    };
  }, [destroyHost]);

  // Keep live bracket preview synced across tabs (e.g. if Management updates rooms)
  useEffect(() => {
    const refreshFromStorage = () => {
      setTournamentState(loadSavedTournamentState(5));
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === TOURNAMENT_STORAGE_KEY) {
        refreshFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(TOURNAMENT_SYNC_CHANNEL);
        ch.onmessage = (ev) => {
          if (ev.data?.type === 'TOURNAMENT_STATE_SYNC' && ev.data.payload) {
            setTournamentState(ev.data.payload as SavedTournamentState);
          }
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      ch?.close();
    };
  }, []);

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = teamNameInput.trim().toUpperCase().slice(0, 14);
    if (!cleaned) {
      setFormError('Please enter a Team Name first.');
      return;
    }
    setFormError('');

    const parsedScore = Math.max(1, Math.min(99, parseInt(scoreInput, 10) || 5));
    const targetScore: number | null = ruleType === 'deathmatch' ? null : parsedScore;

    // 1. Automatically register team into Management Bracket & broadcast live!
    const reg = registerTournamentTeamToManagement({
      teamName: cleaned,
      mode,
      targetScore,
    });
    setTournamentState(reg.state);

    // 2. Spin up WebRTC host room so player(s) can immediately scan QR on mobile phone for controls
    destroyHost();
    const teamNames =
      reg.assignedSide === 'home'
        ? { home: cleaned, away: reg.opponentName }
        : { home: reg.opponentName, away: cleaned };

    const host = createArenaWirelessHost({
      initialMode: mode,
      initialTeamNames: teamNames,
      initialMatchPhase: 'READY',
      onStatus: (status) => setHostStatus(status),
      onProfileChange: () => {
        // Profile updates are reflected automatically in WirelessHostStatus
      },
      onDrive: () => {
        // Live phone drive telemetry ready
      },
      onAction: () => {
        // Live phone action telemetry ready
      },
    });
    hostRef.current = host;

    const joinUrl = buildRoomJoinUrl(host.roomCode, mode);
    void QRCode.toDataURL(joinUrl, {
      width: 260,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setQrDataUrl);

    setCreatedSession({
      teamName: cleaned,
      mode,
      targetScore,
      assignedRoomId: reg.assignedRoomId,
      assignedSide: reg.assignedSide,
      opponentName: reg.opponentName,
      roomCode: host.roomCode,
    });
  };

  const handleCreateAnother = () => {
    destroyHost();
    setCreatedSession(null);
    setTeamNameInput('');
    setFormError('');
  };

  const handleCopyJoinUrl = () => {
    if (!createdSession) return;
    const url = buildRoomJoinUrl(createdSession.roomCode, createdSession.mode);
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    onJoinRoomCode(cleaned);
  };

  const slotsForSession: PlayerSlot[] = createdSession
    ? createdSession.mode === '3v3-cpu'
      ? createdSession.assignedSide === 'home'
        ? ['p1', 'p2', 'p3']
        : ['p4', 'p5', 'p6']
      : createdSession.mode === '2v2-cpu'
        ? createdSession.assignedSide === 'home'
          ? ['p1', 'p2']
          : ['p3', 'p4']
        : createdSession.assignedSide === 'home'
          ? ['p1']
          : ['p2']
    : [];

  const connectedCount = slotsForSession.filter((s) => hostStatus?.connectedSlots[s]).length;
  const managementUrl = buildSoccerManagementUrl();
  const realTeamCount = tournamentState.seedRooms.reduce((acc, r) => {
    return (
      acc +
      (isPlaceholderTeamName(r.homeTeam) ? 0 : 1) +
      (isPlaceholderTeamName(r.awayTeam) ? 0 : 1)
    );
  }, 0);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#060d19] text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-2.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            destroyHost();
            onBack();
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#F05A1A]" />
          <span className="font-display text-sm font-extrabold tracking-tight text-white">
            EROVOUTIKA · TOURNAMENT
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
            <Monitor className="h-3 w-3" />
            PC Exclusive
          </span>
        </div>

        <a
          href={managementUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 font-mono text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/25"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Management Bracket
        </a>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6">
        {/* Mode Switcher Tabs: Create Team vs Join Team / Room */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
              Tournament Team Hub
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Create your team to auto-generate a bracket in{' '}
              <strong className="text-sky-300">Management</strong>, then scan the QR code on your
              mobile phone for controls — or join an existing tournament room.
            </p>
          </div>

          <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1 font-mono text-xs">
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                tab === 'create'
                  ? 'bg-[#F05A1A] text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Create Team
            </button>
            <button
              type="button"
              onClick={() => setTab('join')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                tab === 'join'
                  ? 'bg-sky-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Join Team / Room
            </button>
          </div>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: CREATE TEAM -> AUTO-BRACKET + MOBILE QR CONTROLS          */}
        {/* ================================================================ */}
        {tab === 'create' && !createdSession && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handleCreateTeam}
              className="flex flex-col gap-4 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-7"
            >
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <Trophy className="h-5 w-5 text-[#F05A1A]" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Create Tournament Team
                </h2>
              </div>

              {/* Team Name */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="tournament-team-name"
                  className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300"
                >
                  Team / Group Name
                </label>
                <input
                  id="tournament-team-name"
                  type="text"
                  value={teamNameInput}
                  onChange={(e) => {
                    setTeamNameInput(e.target.value.slice(0, 14));
                    if (formError) setFormError('');
                  }}
                  placeholder="e.g. EIRA STRIKERS"
                  maxLength={14}
                  autoFocus
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm font-bold uppercase text-white placeholder:text-slate-500 focus:border-[#F05A1A] focus:outline-none"
                />
                {formError && (
                  <p className="font-mono text-[11px] text-rose-400">{formError}</p>
                )}
              </div>

              {/* Match Format: 1v1, 2v2, 3v3 */}
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Match Format
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('2p-1v1')}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-3 text-center transition-colors ${
                      mode === '2p-1v1'
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="font-display text-sm font-extrabold">1v1</span>
                    <span className="font-mono text-[10px] text-slate-400">1 phone / team</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('2v2-cpu')}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-3 text-center transition-colors ${
                      mode === '2v2-cpu'
                        ? 'border-violet-400 bg-violet-500/20 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="font-display text-sm font-extrabold">2v2</span>
                    <span className="font-mono text-[10px] text-slate-400">2 phones / team</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('3v3-cpu')}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-3 text-center transition-colors ${
                      mode === '3v3-cpu'
                        ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="font-display text-sm font-extrabold">3v3</span>
                    <span className="font-mono text-[10px] text-slate-400">3 phones / team</span>
                  </button>
                </div>
              </div>

              {/* Win Condition */}
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Win Condition
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setRuleType('score')}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setRuleType('score');
                      }
                    }}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 font-mono text-xs font-bold transition-colors ${
                      ruleType === 'score'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <span>First to</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={scoreInput}
                      onFocus={() => setRuleType('score')}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setRuleType('score');
                      }}
                      onChange={(ev) => {
                        setRuleType('score');
                        setScoreInput(ev.target.value);
                      }}
                      className="w-12 rounded-lg border border-amber-400/50 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-xs font-extrabold text-white outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setRuleType('deathmatch')}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 font-mono text-xs font-bold transition-colors ${
                      ruleType === 'deathmatch'
                        ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#F05A1A]'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    Deathmatch (3:00)
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg transition-transform hover:bg-emerald-400 active:scale-[0.99]"
              >
                <QrCode className="h-4 w-4" />
                Create Team &amp; Generate Phone QR
              </button>
            </form>

            {/* Right Preview: Live Management Bracket Status */}
            <aside className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Live Management Bracket
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                  {tournamentState.seedRooms.length} Room
                  {tournamentState.seedRooms.length === 1 ? '' : 's'} · {realTeamCount} Team
                  {realTeamCount === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {tournamentState.seedRooms.map((r) => (
                  <div
                    key={r.roomId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                        R{r.roomId}
                      </span>
                      <span className="truncate font-bold text-white">{r.homeTeam}</span>
                      <span className="text-[10px] text-slate-500">vs</span>
                      <span
                        className={`truncate font-bold ${
                          isPlaceholderTeamName(r.awayTeam) ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {r.awayTeam}
                      </span>
                    </div>
                    <span className="shrink-0 rounded bg-[#F05A1A]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F05A1A]">
                      {r.mode === '3v3-cpu' ? '3v3' : r.mode === '2v2-cpu' ? '2v2' : '1v1'}
                    </span>
                  </div>
                ))}
              </div>

              <p className="mt-auto rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-emerald-200">
                Every team created here is automatically paired into the{' '}
                <strong>Management Bracket</strong> in real time.
              </p>
            </aside>
          </div>
        )}

        {/* ================================================================ */}
        {/* STEP 2 AFTER CREATING TEAM: BIG QR FOR MOBILE PHONE CONTROLS     */}
        {/* ================================================================ */}
        {tab === 'create' && createdSession && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Big Scannable QR Code */}
            <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-[#F05A1A]/45 bg-slate-900/95 p-5 text-center shadow-2xl lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Team Registered in Management Bracket
              </div>

              <div>
                <h2 className="font-display text-xl font-extrabold text-white">
                  {createdSession.teamName}
                </h2>
                <p className="font-mono text-xs text-slate-400">
                  Room {createdSession.assignedRoomId} ·{' '}
                  {createdSession.mode === '3v3-cpu'
                    ? '3v3 Team'
                    : createdSession.mode === '2v2-cpu'
                      ? '2v2 Team'
                      : '1v1 Duel'}{' '}
                  · vs <span className="text-amber-300">{createdSession.opponentName}</span>
                </p>
              </div>

              <div className="rounded-2xl bg-white p-3 shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Scan QR for ${createdSession.teamName} phone controls`}
                    className="h-52 w-52"
                  />
                ) : (
                  <div className="h-52 w-52 animate-pulse rounded-xl bg-slate-200" />
                )}
              </div>

              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-bold text-white">
                  CODE: <span className="text-[#F05A1A]">{createdSession.roomCode}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    hostStatus?.hostReady
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5" />
                  {hostStatus?.hostReady ? 'QR LIVE' : 'CONNECTING…'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyJoinUrl}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2.5 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied Mobile Controller Link!' : 'Copy Mobile Controller Link'}
              </button>

              <p className="font-mono text-[10.5px] leading-relaxed text-slate-400">
                Scan this QR code with your <strong className="text-white">mobile phone</strong> to
                open the Erovoutika Pad / Joystick controller.
              </p>
            </div>

            {/* Right: Connected Mobile Controllers + Live Bracket Confirmation */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              {/* Connected Phones Card */}
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-[#F05A1A]" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Connected Mobile Phone Controllers
                    </h3>
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-300">
                    {connectedCount} / {slotsForSession.length} Connected
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {slotsForSession.map((slot) => {
                    const isConn = Boolean(hostStatus?.connectedSlots[slot]);
                    const isRdy = Boolean(hostStatus?.readySlots[slot]);
                    const playerName = hostStatus?.profiles[slot]?.playerName;
                    return (
                      <div
                        key={slot}
                        className={`flex flex-col gap-1 rounded-xl border p-3 font-mono ${
                          isConn
                            ? 'border-emerald-400/50 bg-emerald-500/15'
                            : 'border-slate-800 bg-slate-950/80'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase text-white">
                            {slot.toUpperCase()}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                              isRdy
                                ? 'bg-emerald-500 text-slate-950'
                                : isConn
                                  ? 'bg-sky-500/25 text-sky-300'
                                  : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isRdy ? 'READY' : isConn ? 'LINKED' : 'WAITING'}
                          </span>
                        </div>
                        <span className="truncate text-[11px] text-slate-300">
                          {playerName || (isConn ? 'Phone Linked' : 'Scan QR to connect')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Management Bracket Sync Card */}
              <div className="flex flex-1 flex-col gap-3 rounded-2xl border border-sky-400/35 bg-slate-900/90 p-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Auto-Created Management Bracket
                    </h3>
                  </div>
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    {tournamentState.bracket.length} Match
                    {tournamentState.bracket.length === 1 ? '' : 'es'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {tournamentState.bracket.map((m) => {
                    const isMine =
                      m.homeTeam === createdSession.teamName ||
                      m.awayTeam === createdSession.teamName;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col gap-1 rounded-xl border p-2.5 font-mono text-xs ${
                          isMine
                            ? 'border-[#F05A1A]/60 bg-[#F05A1A]/10'
                            : 'border-slate-800 bg-slate-950/75'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="font-bold uppercase text-sky-300">{m.label}</span>
                          <span>{m.roundTitle}</span>
                        </div>
                        <div className="flex items-center justify-between font-bold text-white">
                          <span className="truncate">{m.homeTeam}</span>
                          <span className="px-1 text-[10px] text-slate-500">vs</span>
                          <span className="truncate">{m.awayTeam}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-2">
                  <a
                    href={managementUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open Management Bracket
                  </a>
                  <button
                    type="button"
                    onClick={handleCreateAnother}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create Another Team
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: JOIN EXISTING TEAM OR TOURNAMENT ROOM                     */}
        {/* ================================================================ */}
        {tab === 'join' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Join by Room Code */}
            <form
              onSubmit={handleJoinSubmit}
              className="flex flex-col gap-3.5 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-5"
            >
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <Gamepad2 className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Join Live Tournament Room
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Already have a 4-character Room Code from Tournament Management? Enter it below to
                join the room, select your team slot, and play.
              </p>
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) =>
                  setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                placeholder="ROOM CODE (e.g. WJ3U)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-base font-extrabold tracking-[0.2em] text-white placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 font-display text-sm font-extrabold text-slate-950 hover:bg-sky-400"
              >
                <Gamepad2 className="h-4 w-4" />
                {joinCodeInput.trim() ? `Join Room ${joinCodeInput.trim()}` : 'Open Player Join Screen'}
              </button>
            </form>

            {/* Registered Bracket Rooms */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="font-display text-base font-extrabold text-white">
                  Registered Bracket Teams
                </span>
                <span className="font-mono text-xs text-slate-400">
                  {tournamentState.seedRooms.length} Round-1 Room
                  {tournamentState.seedRooms.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-col gap-2.5">
                {tournamentState.seedRooms.map((r) => {
                  const hasOpenSlot = isPlaceholderTeamName(r.awayTeam);
                  return (
                    <div
                      key={r.roomId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/85 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5 font-mono text-xs">
                        <span className="rounded-lg bg-slate-800 px-2 py-1 font-bold text-sky-300">
                          Room {r.roomId}
                        </span>
                        <span className="truncate font-bold text-white">{r.homeTeam}</span>
                        <span className="text-[10px] text-slate-500">vs</span>
                        <span
                          className={`truncate font-bold ${
                            hasOpenSlot ? 'text-amber-300' : 'text-white'
                          }`}
                        >
                          {r.awayTeam}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                          {r.mode === '3v3-cpu' ? '3v3' : r.mode === '2v2-cpu' ? '2v2' : '1v1'}
                        </span>
                        {hasOpenSlot ? (
                          <button
                            type="button"
                            onClick={() => {
                              setMode(r.mode);
                              setTab('create');
                            }}
                            className="cursor-pointer rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10.5px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            + Challenge (Create Team)
                          </button>
                        ) : (
                          <span className="rounded-lg bg-emerald-500/15 px-2 py-1 font-mono text-[10px] font-bold text-emerald-300">
                            MATCHED
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
