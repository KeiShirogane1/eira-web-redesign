import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Gamepad2,
  Monitor,
  Plus,
  QrCode,
  Shuffle,
  Smartphone,
  Swords,
  Trash2,
  Trophy,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { GameMode, PlayerSlot } from '../types';
import {
  buildRoomJoinUrl,
  connectToManagementHub,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type ManagementHubClient,
  type WirelessHostStatus,
} from '../wirelessLink';
import {
  isPlaceholderTeamName,
  loadSavedTournamentState,
  register1v1InstantMatch,
  registerTournamentTeamToManagement,
  syncTeamPlayersAndRandomEnemy,
  TOURNAMENT_STORAGE_KEY,
  TOURNAMENT_SYNC_CHANNEL,
  unregisterTournamentTeamFromManagement,
  type BracketMatch,
  type SavedTournamentState,
} from './tournamentTypes';

export interface TournamentTeamPortalProps {
  onBack: () => void;
  onJoinRoomCode: (roomCode: string) => void;
}

type PortalStep = 'format' | 'rule' | 'team' | 'screen' | 'duel1v1';
type TeamTab = 'create' | 'join';
type TournamentRule = 'race7' | 'deathmatch';

function ruleLabel(rule: TournamentRule): string {
  return rule === 'race7' ? 'Race to 7' : 'Team Deathmatch';
}

function ruleToTargetScore(rule: TournamentRule): number | null {
  return rule === 'race7' ? 7 : null;
}

function formatLabel(mode: GameMode): string {
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  return '1v1';
}

function phonesPerTeam(mode: GameMode): number {
  if (mode === '3v3-cpu') return 3;
  if (mode === '2v2-cpu') return 2;
  return 1;
}

/**
 * Finds the LATEST bracket match containing `teamName` (highest roundIndex, preferring non-BYE
 * active/waiting rooms) so the team's dedicated screen automatically follows them into the
 * next room (Semifinals -> Grand Final) as soon as they win!
 */
function resolveTeamBracketProgress(
  bracket: BracketMatch[],
  teamName: string,
): {
  currentMatch: BracketMatch | null;
  mySide: 'home' | 'away' | null;
  opponentName: string;
  waitingForOpponent: boolean;
  waitingOnMatch: BracketMatch | null;
  isChampion: boolean;
  isEliminated: boolean;
} {
  const target = teamName.trim().toUpperCase();
  const mine = bracket
    .filter(
      (m) =>
        m.homeTeam.trim().toUpperCase() === target ||
        m.awayTeam.trim().toUpperCase() === target,
    )
    .sort((a, b) => b.roundIndex - a.roundIndex);

  if (mine.length === 0) {
    return {
      currentMatch: null,
      mySide: null,
      opponentName: 'TBD',
      waitingForOpponent: true,
      waitingOnMatch: null,
      isChampion: false,
      isEliminated: false,
    };
  }

  // Prefer the highest-round non-BYE match (or the highest match overall)
  const currentMatch = mine.find((m) => !m.isBye) ?? mine[0];
  const mySide: 'home' | 'away' =
    currentMatch.homeTeam.trim().toUpperCase() === target ? 'home' : 'away';
  const opponentName = mySide === 'home' ? currentMatch.awayTeam : currentMatch.homeTeam;

  const isGrandFinal = currentMatch.nextMatchId === null;
  const wonCurrent = currentMatch.status === 'FINISHED' && currentMatch.winner === mySide;
  const lostCurrent =
    currentMatch.status === 'FINISHED' &&
    currentMatch.winner !== null &&
    currentMatch.winner !== mySide;

  const isChampion = isGrandFinal && wonCurrent;
  const isEliminated = lostCurrent;

  const opponentIsPending = isPlaceholderTeamName(opponentName);
  const waitingForOpponent = !isChampion && !isEliminated && opponentIsPending;

  // Find which feeder match is still playing for the opposing side
  let waitingOnMatch: BracketMatch | null = null;
  if (waitingForOpponent) {
    const oppSide: 'home' | 'away' = mySide === 'home' ? 'away' : 'home';
    waitingOnMatch =
      bracket.find(
        (m) => m.nextMatchId === currentMatch.id && m.nextSide === oppSide && m.status !== 'FINISHED',
      ) ?? null;
  }

  return {
    currentMatch,
    mySide,
    opponentName,
    waitingForOpponent,
    waitingOnMatch,
    isChampion,
    isEliminated,
  };
}

export function TournamentTeamPortal({ onBack, onJoinRoomCode }: TournamentTeamPortalProps) {
  const [step, setStep] = useState<PortalStep>('format');
  const [selectedMode, setSelectedMode] = useState<GameMode>('3v3-cpu');
  const [selectedRule, setSelectedRule] = useState<TournamentRule>('race7');
  const [teamTab, setTeamTab] = useState<TeamTab>('create');

  const [tournamentState, setTournamentState] = useState<SavedTournamentState>(() =>
    loadSavedTournamentState(7),
  );

  // Create Team form state (rule is fixed from Step 2: Race to 7 or Team Deathmatch — no custom score input!)
  const [teamNameInput, setTeamNameInput] = useState('');
  const [formError, setFormError] = useState('');

  // Join by Room Code state
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Active Dedicated Team Screen state
  const [activeTeamName, setActiveTeamName] = useState<string>('');
  const [transferBanner, setTransferBanner] = useState<string | null>(null);
  const [bracketModalOpen, setBracketModalOpen] = useState<boolean>(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState<boolean>(false);
  const prevMatchIdRef = useRef<string | null>(null);

  // 1v1 Instant-QR Duel matchmaking state (no Create/Join Team — scan QR immediately!)
  const [duelP1Name, setDuelP1Name] = useState<string>('');
  const [duelP2Name, setDuelP2Name] = useState<string>('');
  const [duelRandomMatched, setDuelRandomMatched] = useState<boolean>(false);
  const duelRegisteredRef = useRef<{ p1: string; p2: string }>({ p1: '', p2: '' });

  // WebRTC Host + QR state for the Team's Screen
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [hostStatus, setHostStatus] = useState<WirelessHostStatus | null>(null);
  const [mgmtLinked, setMgmtLinked] = useState<boolean>(false);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const mgmtClientRef = useRef<ManagementHubClient | null>(null);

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

  // Live cross-tab sync with Management (?view=management) via BroadcastChannel + storage events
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

  // Cross-device live sync with Management (?view=management) via PeerJS WebRTC!
  useEffect(() => {
    const client = connectToManagementHub({
      onState: (raw) => {
        const incoming = raw as SavedTournamentState;
        if (incoming && Array.isArray(incoming.seedRooms)) {
          setTournamentState(incoming);
        }
      },
      onConnectedChange: (ok) => setMgmtLinked(ok),
    });
    mgmtClientRef.current = client;
    return () => {
      client.disconnect();
      mgmtClientRef.current = null;
    };
  }, []);

  const selectedTargetScore = ruleToTargetScore(selectedRule);

  // Filter bracket strictly to the selected match format & rule (1v1 shows ONLY 1v1, 2v2 ONLY 2v2, 3v3 ONLY 3v3)
  const formatBracket = useMemo(
    () =>
      tournamentState.bracket.filter(
        (m) => m.mode === selectedMode && m.targetScore === selectedTargetScore,
      ),
    [tournamentState.bracket, selectedMode, selectedTargetScore],
  );

  // Resolve this team's current bracket match & auto-transfer state on the SAME screen
  const progress = useMemo(
    () =>
      activeTeamName ? resolveTeamBracketProgress(formatBracket, activeTeamName) : null,
    [formatBracket, activeTeamName],
  );

  // Detect automatic transfer to the next room when this team wins!
  useEffect(() => {
    if (step !== 'screen' || !progress?.currentMatch) return;
    const curId = progress.currentMatch.id;
    if (prevMatchIdRef.current && prevMatchIdRef.current !== curId) {
              setTransferBanner(
        progress.waitingForOpponent
          ? `VICTORY! Auto-transferred to ${progress.currentMatch.label} (${progress.currentMatch.roundTitle}) — Waiting for next opponent…`
          : `VICTORY! Auto-transferred to ${progress.currentMatch.label} — Mystery opponent locked in!`,
      );
    }
    prevMatchIdRef.current = curId;
  }, [step, progress]);

  // Clear transfer toast after 8s
  useEffect(() => {
    if (!transferBanner) return;
    const t = window.setTimeout(() => setTransferBanner(null), 8000);
    return () => window.clearTimeout(t);
  }, [transferBanner]);

  // Resolve active room code (prefer Management's live hosted room code for this match if available!)
  const managementRoomCode =
    progress?.currentMatch && tournamentState.roomCodesByMatchId
      ? tournamentState.roomCodesByMatchId[progress.currentMatch.id]
      : undefined;

  const activeRoomCode = managementRoomCode || hostRef.current?.roomCode || '';

  // Keep QR code updated whenever the team transfers to a new room or Management publishes a room code
  // Strictly locks scanned phones to THIS team side & auto-fills their Team Name (no opponent shown on phone!)
  useEffect(() => {
    if (step !== 'screen' || !activeRoomCode) return;
    const activeMode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    const url = buildRoomJoinUrl(activeRoomCode, activeMode, {
      side,
      teamName: activeTeamName,
    });
    void QRCode.toDataURL(url, {
      width: 260,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [step, activeRoomCode, progress?.currentMatch?.mode, progress?.mySide, selectedMode, activeTeamName]);

  const startLocalTeamHost = useCallback(
    (teamName: string, mode: GameMode, opponentName: string, side: 'home' | 'away') => {
      destroyHost();
      const teamNames =
        side === 'home'
          ? { home: teamName, away: opponentName }
          : { home: opponentName, away: teamName };

      const host = createArenaWirelessHost({
        initialMode: mode,
        initialTeamNames: teamNames,
        initialMatchPhase: 'READY',
        onStatus: (status) => setHostStatus(status),
        onProfileChange: () => {},
        onDrive: () => {},
        onAction: () => {},
      });
      hostRef.current = host;

      const joinUrl = buildRoomJoinUrl(host.roomCode, mode, {
        side,
        teamName,
      });
      void QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      }).then(setQrDataUrl);
    },
    [destroyHost],
  );

  const start1v1InstantQrHost = useCallback(
    (targetScore: number | null) => {
      destroyHost();
      setDuelP1Name('');
      setDuelP2Name('');
      setDuelRandomMatched(false);
      duelRegisteredRef.current = { p1: '', p2: '' };

      const host = createArenaWirelessHost({
        initialMode: '2p-1v1',
        initialTeamNames: { home: 'PLAYER 1', away: 'WAITING…' },
        initialMatchPhase: 'READY',
        onStatus: (status) => {
          setHostStatus(status);
          const p1Conn = Boolean(status.connectedSlots.p1);
          const p2Conn = Boolean(status.connectedSlots.p2);
          const rawP1 =
            status.profiles.p1?.playerName?.trim().toUpperCase().slice(0, 14) ||
            (p1Conn ? 'PLAYER 1' : '');
          const rawP2 =
            status.profiles.p2?.playerName?.trim().toUpperCase().slice(0, 14) ||
            (p2Conn ? 'PLAYER 2' : '');

          if (p1Conn && rawP1) {
            setDuelP1Name(rawP1);
            setActiveTeamName(rawP1);
          }
          if (p2Conn && rawP2) {
            setDuelP2Name(rawP2);
            setDuelRandomMatched(false);
          }

          // Auto-sync into live 1v1 Management Bracket when 1 or 2 people scan this QR!
          if (p1Conn && p2Conn) {
            const p1Final = rawP1 || 'PLAYER 1';
            const p2Final = rawP2 || 'PLAYER 2';
            if (
              duelRegisteredRef.current.p1 !== p1Final ||
              duelRegisteredRef.current.p2 !== p2Final
            ) {
              duelRegisteredRef.current = { p1: p1Final, p2: p2Final };
              const res = register1v1InstantMatch({
                homeName: p1Final,
                awayName: p2Final,
                targetScore,
              });
              setTournamentState(res.state);
              mgmtClientRef.current?.sendCommand({
                kind: 'register_1v1',
                homeName: p1Final,
                awayName: p2Final,
                targetScore,
              });
            }
          } else if (p1Conn && !p2Conn) {
            const p1Final = rawP1 || 'PLAYER 1';
            if (duelRegisteredRef.current.p1 !== p1Final && !duelRegisteredRef.current.p2) {
              duelRegisteredRef.current = { p1: p1Final, p2: '' };
              const res = register1v1InstantMatch({
                homeName: p1Final,
                targetScore,
              });
              setTournamentState(res.state);
              mgmtClientRef.current?.sendCommand({
                kind: 'register_1v1',
                homeName: p1Final,
                targetScore,
              });
            }
          }
        },
        onProfileChange: () => {},
        onDrive: () => {},
        onAction: () => {},
      });
      hostRef.current = host;

      // Open 1v1 QR so 1 or 2 players can scan the SAME QR code!
      const joinUrl = buildRoomJoinUrl(host.roomCode, '2p-1v1');
      void QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      }).then(setQrDataUrl);
    },
    [destroyHost],
  );

  const handleRandom1v1Opponent = () => {
    const p1 = duelP1Name.trim() || 'PLAYER 1';
    const targetScore = ruleToTargetScore(selectedRule);
    const res = register1v1InstantMatch({
      homeName: p1,
      targetScore,
      pickRandomOpponent: true,
    });
    duelRegisteredRef.current = { p1: res.homeTeam, p2: res.awayTeam };
    setDuelP1Name(res.homeTeam);
    setDuelP2Name(res.awayTeam);
    setActiveTeamName(res.homeTeam);
    setDuelRandomMatched(true);
    setTournamentState(res.state);
    mgmtClientRef.current?.sendCommand({
      kind: 'register_1v1',
      homeName: p1,
      targetScore,
      pickRandomOpponent: true,
    });
  };

  const handleSelectFormat = (mode: GameMode) => {
    setSelectedMode(mode);
    setFormError('');
    setStep('rule');
  };

  const handleSelectRule = (rule: TournamentRule) => {
    setSelectedRule(rule);
    setFormError('');
    if (selectedMode === '2p-1v1') {
      // 1v1: NO Create/Join Team — immediately show the 1v1 QR code!
      prevMatchIdRef.current = null;
      start1v1InstantQrHost(ruleToTargetScore(rule));
      setStep('duel1v1');
      return;
    }
    setStep('team');
  };

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = teamNameInput.trim().toUpperCase().slice(0, 14);
    if (!cleaned) {
      setFormError('Please enter a Team Name first.');
      return;
    }
    setFormError('');

    const targetScore: number | null = ruleToTargetScore(selectedRule);

    // Automatically register into Management Bracket & broadcast live (local + PeerJS WebRTC!)
    const reg = registerTournamentTeamToManagement({
      teamName: cleaned,
      mode: selectedMode,
      targetScore,
    });
    setTournamentState(reg.state);
    mgmtClientRef.current?.sendCommand({
      kind: 'register_team',
      teamName: cleaned,
      mode: selectedMode,
      targetScore,
    });
    setActiveTeamName(cleaned);
    prevMatchIdRef.current = null;
    startLocalTeamHost(cleaned, selectedMode, reg.opponentName, reg.assignedSide);
    setStep('screen');
  };

  const handleOpenExistingTeamScreen = (
    teamName: string,
    mode: GameMode,
    opponentName: string,
    side: 'home' | 'away',
  ) => {
    setSelectedMode(mode);
    setActiveTeamName(teamName);
    prevMatchIdRef.current = null;
    startLocalTeamHost(teamName, mode, opponentName, side);
    setStep('screen');
  };

  const handleCopyJoinUrl = () => {
    if (!activeRoomCode) return;
    const activeMode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    const url = buildRoomJoinUrl(activeRoomCode, activeMode, {
      side,
      teamName: activeTeamName,
    });
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleDeleteActiveTeam = () => {
    if (activeTeamName) {
      const updated = unregisterTournamentTeamFromManagement(activeTeamName);
      setTournamentState(updated);
      mgmtClientRef.current?.sendCommand({
        kind: 'unregister_team',
        teamName: activeTeamName,
      });
    }
    destroyHost();
    setLeaveConfirmOpen(false);
    setActiveTeamName('');
    setDuelP1Name('');
    setDuelP2Name('');
    setDuelRandomMatched(false);
    duelRegisteredRef.current = { p1: '', p2: '' };
    setTeamNameInput('');
    setTeamTab('create');
    setStep(selectedMode === '2p-1v1' ? 'rule' : 'team');
  };

  const handleJoinRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    onJoinRoomCode(cleaned);
  };

  // Filter rooms matching selected format & win rule for Step 3 Join/Create list
  const matchingRooms = tournamentState.seedRooms.filter(
    (r) => r.mode === selectedMode && (r.targetScore ?? 7) === selectedTargetScore,
  );

  // Slots owned by this team on Step 3
  const mySlots: PlayerSlot[] = useMemo(() => {
    const mode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    if (mode === '3v3-cpu') return side === 'home' ? ['p1', 'p2', 'p3'] : ['p4', 'p5', 'p6'];
    if (mode === '2v2-cpu') return side === 'home' ? ['p1', 'p2'] : ['p3', 'p4'];
    return side === 'home' ? ['p1'] : ['p2'];
  }, [progress?.currentMatch?.mode, progress?.mySide, selectedMode]);

  const connectedCount = mySlots.filter((s) => hostStatus?.connectedSlots[s]).length;
  const lastSyncedPlayersSigRef = useRef<string>('');

  // When phones connect on 2v2 / 3v3, sync their Player Names into the bracket and randomly pair with an enemy!
  useEffect(() => {
    if (step !== 'screen' || !activeTeamName || !hostStatus) return;
    if (selectedMode !== '2v2-cpu' && selectedMode !== '3v3-cpu') return;
    const connectedNames = mySlots
      .filter((s) => hostStatus.connectedSlots[s])
      .map(
        (s) =>
          hostStatus.profiles[s]?.playerName?.trim().toUpperCase().slice(0, 12) ||
          `PLAYER ${s.slice(1)}`,
      );
    const sig = `${activeTeamName}|${connectedNames.join(',')}`;
    if (sig === lastSyncedPlayersSigRef.current || connectedNames.length === 0) return;
    lastSyncedPlayersSigRef.current = sig;
    const updated = syncTeamPlayersAndRandomEnemy({
      teamName: activeTeamName,
      mode: selectedMode,
      targetScore: ruleToTargetScore(selectedRule),
      playerNames: connectedNames,
    });
    setTournamentState(updated);
    mgmtClientRef.current?.sendCommand({
      kind: 'sync_players',
      teamName: activeTeamName,
      mode: selectedMode,
      targetScore: ruleToTargetScore(selectedRule),
      playerNames: connectedNames,
    });
  }, [step, activeTeamName, hostStatus, mySlots, selectedMode, selectedRule]);

  // Build deduplicated list of registered teams + their player names (shown on Live Bracket — no enemy reveal!)
  const formatTeamRoster = useMemo(() => {
    const entries: { teamName: string; players: string[]; isMine: boolean }[] = [];
    const seen = new Set<string>();
    const add = (name: string, players?: string[]) => {
      const key = name.trim().toUpperCase();
      if (!key || isPlaceholderTeamName(key) || seen.has(key)) return;
      seen.add(key);
      entries.push({
        teamName: name,
        players: players && players.length > 0 ? players : [],
        isMine: key === activeTeamName.trim().toUpperCase(),
      });
    };
    for (const r of matchingRooms) {
      add(r.homeTeam, r.homePlayers);
      add(r.awayTeam, r.awayPlayers);
    }
    return entries;
  }, [matchingRooms, activeTeamName]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#060d19] text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-2.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            if (step === 'screen' || (step === 'duel1v1' && activeTeamName)) {
              setLeaveConfirmOpen(true);
            } else if (step === 'duel1v1') {
              destroyHost();
              setStep('rule');
            } else if (step === 'team') {
              setStep('rule');
            } else if (step === 'rule') {
              setStep('format');
            } else {
              destroyHost();
              onBack();
            }
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {step === 'screen' || (step === 'duel1v1' && activeTeamName)
            ? 'Back / Delete Team'
            : step === 'team' || step === 'duel1v1'
              ? 'Change Rule'
              : step === 'rule'
                ? 'Change Format'
                : 'Back'}
        </button>

        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#F05A1A]" />
          <span className="font-display text-sm font-extrabold tracking-tight text-white">
            EROVOUTIKA · TOURNAMENT
          </span>
          {step !== 'format' && (
            <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-sky-300">
              {formatLabel(selectedMode)}
            </span>
          )}
          {(step === 'team' || step === 'screen' || step === 'duel1v1') && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
              {ruleLabel(selectedRule)}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
            <Monitor className="h-3 w-3" />
            PC Exclusive
          </span>
          {mgmtLinked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
              <Wifi className="h-3 w-3" />
              Live Sync
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setBracketModalOpen(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 font-mono text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/25"
        >
          <Trophy className="h-3.5 w-3.5" />
          Open Bracket
        </button>
      </header>

      {/* ==================================================================== */}
      {/* STEP 1: SELECT MATCH FORMAT FIRST (1v1 / 2v2 / 3v3)                  */}
      {/* ==================================================================== */}
      {step === 'format' && (
        <main className="mx-auto my-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4 py-10 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              Step 1 of 4 · Match Format
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Select Tournament Format
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Choose <strong className="text-white">1v1</strong>,{' '}
              <strong className="text-white">2v2</strong>, or{' '}
              <strong className="text-white">3v3</strong> first — each team gets their own dedicated
              PC screen that automatically transfers to the next round on every win.
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
            {/* 1v1 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('2p-1v1')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-sky-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-sky-400 hover:bg-sky-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 transition-transform group-hover:scale-110">
                <Users className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">1v1</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                1 Robot per Team · 1 Mobile Phone Controller per Team Screen. Fast head-to-head
                elimination bracket.
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Select 1v1 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* 2v2 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('2v2-cpu')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-violet-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-violet-400 hover:bg-violet-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-400 transition-transform group-hover:scale-110">
                <Swords className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">2v2</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                2 Robots per Team · Up to 2 Mobile Phone Controllers per Team Screen (Striker +
                Defender).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                Select 2v2 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* 3v3 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('3v3-cpu')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-[#F05A1A]/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-[#F05A1A] hover:bg-[#F05A1A]/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F05A1A]/20 text-[#F05A1A] transition-transform group-hover:scale-110">
                <Trophy className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">3v3</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                3 Robots per Team · Up to 3 Mobile Phone Controllers per Team Screen (Striker, Wing
                &amp; Defender).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F05A1A] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                Select 3v3 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 2: SELECT MATCH RULE (TEAM DEATHMATCH OR RACE TO 7 ONLY!)       */}
      {/* ==================================================================== */}
      {step === 'rule' && (
        <main className="mx-auto my-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 py-10 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              Step 2 of 4 · {formatLabel(selectedMode)} Match Rule
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Select Tournament Mode
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Choose official <strong className="text-white">Race to 7</strong> or{' '}
              <strong className="text-white">Team Deathmatch</strong> for your{' '}
              <strong className="text-sky-300">{formatLabel(selectedMode)}</strong> tournament.
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
            {/* RACE TO 7 */}
            <button
              type="button"
              onClick={() => handleSelectRule('race7')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/55 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-amber-400 hover:bg-amber-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400 transition-transform group-hover:scale-110">
                <Trophy className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">Race to 7</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                First team to score <strong className="text-amber-300">7 goals</strong> wins the
                match and automatically advances to the next round.
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Select Race to 7 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* TEAM DEATHMATCH */}
            <button
              type="button"
              onClick={() => handleSelectRule('deathmatch')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-[#F05A1A]/55 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-[#F05A1A] hover:bg-[#F05A1A]/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F05A1A]/20 text-[#F05A1A] transition-transform group-hover:scale-110">
                <Swords className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">Team Deathmatch</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                Full <strong className="text-[#F05A1A]">3:00 timed battle</strong> — highest score
                when the clock hits zero wins (Golden Goal overtime if tied).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F05A1A] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                Select Deathmatch <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 3: CREATE TEAM OR JOIN TEAM (FOR THE SELECTED FORMAT & RULE)    */}
      {/* ==================================================================== */}
      {step === 'team' && (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
                Step 3 of 4 · {formatLabel(selectedMode)} · {ruleLabel(selectedRule)}
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-white">
                Create or Join Your Team Screen
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Each team gets their own dedicated PC screen ({phonesPerTeam(selectedMode)} phone
                {phonesPerTeam(selectedMode) === 1 ? '' : 's'} per team). Winners automatically
                transfer to the next room on the same screen.
              </p>
            </div>

            <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1 font-mono text-xs">
              <button
                type="button"
                onClick={() => setTeamTab('create')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                  teamTab === 'create'
                    ? 'bg-[#F05A1A] text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Create Team
              </button>
              <button
                type="button"
                onClick={() => setTeamTab('join')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                  teamTab === 'join'
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Join Team
              </button>
            </div>
          </div>

          {teamTab === 'create' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleCreateTeam}
                className="flex flex-col gap-4 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-7"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-[#F05A1A]" />
                    <h2 className="font-display text-lg font-extrabold text-white">
                      Create {formatLabel(selectedMode)} Team
                    </h2>
                  </div>
                  <span className="rounded-full bg-[#F05A1A]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#F05A1A]">
                    {phonesPerTeam(selectedMode)} Phone
                    {phonesPerTeam(selectedMode) === 1 ? '' : 's'} / Team
                  </span>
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

                {/* Locked Tournament Rule Summary (no custom race-to input on Tournament!) */}
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 font-mono text-xs">
                  <span className="text-slate-400">Tournament Rule</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase ${
                      selectedRule === 'race7'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#F05A1A]/20 text-[#F05A1A]'
                    }`}
                  >
                    {formatLabel(selectedMode)} · {ruleLabel(selectedRule)}
                  </span>
                </div>

                <button
                  type="submit"
                  className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg transition-transform hover:bg-emerald-400 active:scale-[0.99]"
                >
                  <QrCode className="h-4 w-4" />
                  Create Team &amp; Open Team Screen
                </button>
              </form>

              {/* Right Preview: Live Bracket Teams & Players (No enemy reveal before match!) */}
              <aside className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Live {formatLabel(selectedMode)} Teams
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                    {formatTeamRoster.length} Team{formatTeamRoster.length === 1 ? '' : 's'}
                  </span>
                </div>

                {formatTeamRoster.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center font-mono text-[11px] text-slate-400">
                    No {formatLabel(selectedMode)} teams yet — create the first team to join the{' '}
                    {formatLabel(selectedMode)} bracket!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {formatTeamRoster.map((entry) => (
                      <div
                        key={entry.teamName}
                        className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-bold text-white">{entry.teamName}</span>
                          <span className="shrink-0 rounded bg-[#F05A1A]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F05A1A]">
                            {formatLabel(selectedMode)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {entry.players.length > 0 ? (
                            entry.players.map((pName, idx) => (
                              <span
                                key={`${entry.teamName}-p-${idx}`}
                                className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-200"
                              >
                                {pName}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-500">Phone players pending…</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="mt-auto rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-emerald-200">
                  Enemies are chosen <strong>randomly</strong> when phones connect — matchups stay
                  hidden until match start!
                </p>
              </aside>
            </div>
          ) : (
            /* JOIN TEAM TAB */
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleJoinRoomSubmit}
                className="flex flex-col gap-3.5 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-5"
              >
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <Gamepad2 className="h-5 w-5 text-sky-400" />
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Join by Room Code
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Have a 4-character Room Code from Management? Enter it to jump directly into the
                  room.
                </p>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) =>
                    setJoinCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
                    )
                  }
                  placeholder="ROOM CODE (e.g. WJ3U)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-base font-extrabold tracking-[0.2em] text-white placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 font-display text-sm font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <Gamepad2 className="h-4 w-4" />
                  {joinCodeInput.trim()
                    ? `Join Room ${joinCodeInput.trim()}`
                    : 'Open Player Join Screen'}
                </button>
              </form>

              <div className="flex flex-col gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <span className="font-display text-base font-extrabold text-white">
                    {formatLabel(selectedMode)} Registered Teams
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {matchingRooms.length} Room{matchingRooms.length === 1 ? '' : 's'}
                  </span>
                </div>

                {matchingRooms.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-700 p-6 text-center">
                    <p className="font-mono text-xs text-slate-400">
                      No {formatLabel(selectedMode)} teams registered yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTeamTab('create')}
                      className="cursor-pointer rounded-lg bg-[#F05A1A] px-3.5 py-1.5 font-mono text-xs font-bold text-white hover:bg-[#F05A1A]/90"
                    >
                      + Create First {formatLabel(selectedMode)} Team
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {matchingRooms.map((r) => {
                      const homeReal = !isPlaceholderTeamName(r.homeTeam);
                      const awayReal = !isPlaceholderTeamName(r.awayTeam);
                      return (
                        <div
                          key={r.roomId}
                          className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/85 p-3"
                        >
                          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                            <span className="font-bold text-sky-300">
                              Room {r.roomId} · {formatLabel(r.mode)}
                            </span>
                            <span>
                              {r.targetScore === null ? 'Deathmatch 3:00' : `First to ${r.targetScore ?? 5}`}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenExistingTeamScreen(r.homeTeam, r.mode, r.awayTeam, 'home')
                              }
                              className="flex cursor-pointer items-center justify-between rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-left font-mono text-xs hover:bg-sky-500/20"
                            >
                              <span className="truncate font-bold text-white">{r.homeTeam}</span>
                              <span className="shrink-0 text-[10px] font-bold text-sky-300">
                                {homeReal ? 'Open Screen →' : 'Join Slot →'}
                              </span>
                            </button>

                            {awayReal ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenExistingTeamScreen(r.awayTeam, r.mode, r.homeTeam, 'away')
                                }
                                className="flex cursor-pointer items-center justify-between rounded-lg border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-3 py-2 text-left font-mono text-xs hover:bg-[#F05A1A]/20"
                              >
                                <span className="truncate font-bold text-white">{r.awayTeam}</span>
                                <span className="shrink-0 text-[10px] font-bold text-[#F05A1A]">
                                  Open Screen →
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setTeamTab('create')}
                                className="flex cursor-pointer items-center justify-between rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-left font-mono text-xs hover:bg-emerald-500/20"
                              >
                                <span className="font-bold text-amber-300">TBD (Open Slot)</span>
                                <span className="shrink-0 text-[10px] font-bold text-emerald-300">
                                  + Create Opponent
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      )}

      {/* ==================================================================== */}
      {/* 1v1 INSTANT-QR ARENA SCREEN (NO CREATE/JOIN TEAM — SCAN QR DIRECTLY!)*/}
      {/* 2 scans on same QR = Opponents | 1 scan = Wait or Random Opponent    */}
      {/* ==================================================================== */}
      {step === 'duel1v1' && (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-5">
          {/* Status Hero Banner */}
          {duelP1Name && duelP2Name ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-emerald-400/55 bg-gradient-to-r from-sky-950/70 via-slate-900/95 to-[#2b130a]/80 px-6 py-4 shadow-2xl">
              <div className="flex flex-col">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                  1v1 {ruleLabel(selectedRule)} ·{' '}
                  {duelRandomMatched ? 'RANDOM OPPONENT MATCHED!' : '2 PLAYERS SCANNED — OPPONENTS LOCKED!'}
                </span>
                <div className="mt-1 flex items-center gap-3 font-display text-2xl font-extrabold text-white sm:text-3xl">
                  <span className="text-sky-300">{duelP1Name}</span>
                  <span className="text-sm text-slate-400">VS</span>
                  <span className="text-[#F05A1A]">{duelP2Name}</span>
                </div>
              </div>
              <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-extrabold text-emerald-300">
                MATCH READY
              </span>
            </div>
          ) : duelP1Name ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/60 bg-gradient-to-br from-amber-500/15 via-slate-900/95 to-sky-500/10 p-6 text-center shadow-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-amber-500/20 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Clock className="h-3.5 w-3.5 animate-pulse" />
                1 Player Connected ({duelP1Name})
              </div>
              <h1 className="animate-pulse font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                WAITING FOR OPPONENT
              </h1>
              <p className="max-w-xl font-mono text-xs leading-relaxed text-slate-300">
                Have a <strong className="text-white">2nd player scan this same QR code</strong> to
                become your opponent — or click below to{' '}
                <strong className="text-amber-300">randomly match an opponent</strong> right now!
              </p>
              <button
                type="button"
                onClick={handleRandom1v1Opponent}
                className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 font-display text-sm font-extrabold text-slate-950 shadow-lg transition-transform hover:scale-[1.02] hover:bg-amber-300 active:scale-[0.98]"
              >
                <Shuffle className="h-4 w-4" />
                Match Random Opponent
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-3xl border border-sky-400/40 bg-slate-900/90 p-5 text-center shadow-xl">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-sky-400">
                1v1 Instant Match · {ruleLabel(selectedRule)}
              </span>
              <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                Scan QR Code to Join 1v1
              </h1>
              <p className="max-w-lg font-mono text-xs text-slate-400">
                If <strong className="text-white">2 players scan this QR</strong>, they automatically
                face each other. If only <strong className="text-white">1 player scans</strong>, you
                can match a random opponent!
              </p>
            </div>
          )}

          {/* Main Grid: Left = Instant QR Code, Right = P1 vs P2 Slots & 1v1 Bracket */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LEFT: 1 BIG QR CODE */}
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#F05A1A]/45 bg-slate-900/95 p-5 text-center shadow-xl lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1 font-mono text-[10.5px] font-bold uppercase text-sky-300">
                <QrCode className="h-3.5 w-3.5" />
                1v1 Instant QR (Up to 2 Phones)
              </div>

              <div className="rounded-2xl bg-white p-3 shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Scan QR to join 1v1 tournament match"
                    className="h-52 w-52"
                  />
                ) : (
                  <div className="h-52 w-52 animate-pulse rounded-xl bg-slate-200" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-bold text-white">
                  CODE: <span className="text-[#F05A1A]">{hostRef.current?.roomCode || '----'}</span>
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
                onClick={() => {
                  const code = hostRef.current?.roomCode;
                  if (!code) return;
                  void navigator.clipboard?.writeText(buildRoomJoinUrl(code, '2p-1v1'));
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 1800);
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied 1v1 Join Link!' : 'Copy 1v1 Join Link'}
              </button>
            </div>

            {/* RIGHT: P1 vs P2 LIVE SLOTS + 1v1 BRACKET */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4 font-mono">
                <div
                  className={`flex flex-col gap-1.5 rounded-xl border p-3.5 ${
                    duelP1Name
                      ? 'border-emerald-400/55 bg-emerald-500/15'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-sky-300">PLAYER 1</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        duelP1Name
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {duelP1Name ? 'CONNECTED' : 'SCAN QR'}
                    </span>
                  </div>
                  <span className="truncate font-display text-base font-extrabold text-white">
                    {duelP1Name || 'Waiting for Scan…'}
                  </span>
                </div>

                <div
                  className={`flex flex-col gap-1.5 rounded-xl border p-3.5 ${
                    duelP2Name
                      ? 'border-[#F05A1A]/60 bg-[#F05A1A]/15'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#F05A1A]">OPPONENT (P2)</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        duelP2Name
                          ? 'bg-[#F05A1A] text-white'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {duelRandomMatched ? 'RANDOM' : duelP2Name ? 'CONNECTED' : 'WAITING'}
                    </span>
                  </div>
                  <span className="truncate font-display text-base font-extrabold text-white">
                    {duelP2Name || '2nd Scan or Random'}
                  </span>
                </div>
              </div>

              {/* Live 1v1 Bracket Tree (Quarterfinals -> Semifinals -> Grand Final, live-synced with Management!) */}
              <div className="flex flex-1 flex-col gap-2.5 overflow-x-auto rounded-2xl border border-sky-400/35 bg-slate-900/90 p-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Tournament Bracket · 1v1 ({ruleLabel(selectedRule)})
                    </h3>
                  </div>
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    {formatBracket.length} Match{formatBracket.length === 1 ? '' : 'es'}
                  </span>
                </div>

                {formatBracket.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center font-mono text-[11px] text-slate-400">
                    Scan the QR code to automatically create your 1v1 room in Management &amp; appear
                    in the live bracket!
                  </div>
                ) : (
                  (() => {
                    const maxR = formatBracket.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
                    const cols: BracketMatch[][] = [];
                    for (let r = 0; r <= maxR; r++) {
                      const list = formatBracket.filter((m) => m.roundIndex === r);
                      if (list.length > 0) cols.push(list);
                    }
                    return (
                      <div
                        className="grid flex-1 items-center gap-3"
                        style={{
                          gridTemplateColumns: `repeat(${Math.max(cols.length, 1)}, minmax(165px, 1fr))`,
                        }}
                      >
                        {cols.map((colMatches, cIdx) => (
                          <div key={cIdx} className="flex flex-col justify-around gap-2.5">
                            <span
                              className={`text-center font-mono text-[10px] font-bold uppercase ${
                                cIdx === cols.length - 1 ? 'text-amber-400' : 'text-slate-400'
                              }`}
                            >
                              {colMatches[0]?.roundTitle ?? `Round ${cIdx + 1}`}
                            </span>
                            {colMatches.map((m) => {
                              const isMine =
                                activeTeamName &&
                                (m.homeTeam.trim().toUpperCase() === activeTeamName.trim().toUpperCase() ||
                                  m.awayTeam.trim().toUpperCase() === activeTeamName.trim().toUpperCase());
                              return (
                                <div
                                  key={m.id}
                                  className={`flex flex-col gap-1.5 rounded-2xl border p-2.5 font-mono text-xs ${
                                    isMine
                                      ? 'border-sky-400 bg-sky-500/10 shadow-lg shadow-sky-500/10'
                                      : m.isBye
                                        ? 'border-dashed border-amber-500/45 bg-amber-500/5'
                                        : 'border-slate-800 bg-slate-950/85'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 text-[10px]">
                                    <span className="font-bold uppercase text-sky-300">{m.label}</span>
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                      {m.isBye
                                        ? 'BYE'
                                        : isPlaceholderTeamName(m.awayTeam)
                                          ? 'WAITING'
                                          : m.status}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2 py-1 font-bold text-white">
                                    <span className="truncate">{m.homeTeam}</span>
                                    <span className="text-sky-300">{m.scoreHome}</span>
                                  </div>
                                  {m.isBye ? (
                                    <div className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[9.5px] font-bold text-amber-300">
                                      BYE · AUTO-ADVANCES TO WAITING AREA
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2 py-1 font-bold text-white">
                                      <span
                                        className={`truncate ${
                                          isPlaceholderTeamName(m.awayTeam) ? 'text-amber-300' : ''
                                        }`}
                                      >
                                        {m.awayTeam}
                                      </span>
                                      <span className="text-[#F05A1A]">{m.scoreAway}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })()
                )}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBracketModalOpen(true)}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-display text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Open Bracket
                  </button>
                  {duelP1Name && !duelP2Name && (
                    <button
                      type="button"
                      onClick={handleRandom1v1Opponent}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 font-mono text-xs font-bold text-amber-300 hover:bg-amber-500/25"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      Random Opponent
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 4: DEDICATED TEAM SCREEN (AUTO-TRANSFER + WAITING FOR OPPONENT) */}
      {/* ==================================================================== */}
      {step === 'screen' && progress && (
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-5">
          {/* Auto-Transfer Celebratory Toast Banner */}
          {transferBanner && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-500/15 px-4 py-3 font-mono text-xs font-bold text-emerald-200 shadow-lg">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{transferBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setTransferBanner(null)}
                className="cursor-pointer rounded-md border border-emerald-400/40 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* BIG STATUS HERO: CHAMPION / ELIMINATED / WAITING FOR NEXT OPPONENT / LIVE MATCHUP */}
          {progress.isChampion ? (
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-400/70 bg-gradient-to-br from-amber-500/20 via-slate-900 to-[#F05A1A]/15 p-6 text-center shadow-2xl">
              <Crown className="h-12 w-12 text-amber-400" />
              <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-amber-300">
                Tournament Champion
              </p>
              <h1 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
                {activeTeamName} WINS THE TOURNAMENT!
              </h1>
              <p className="font-mono text-xs text-slate-300">
                Final Score: {progress.currentMatch?.homeTeam} {progress.currentMatch?.scoreHome} –{' '}
                {progress.currentMatch?.scoreAway} {progress.currentMatch?.awayTeam}
              </p>
            </div>
          ) : progress.isEliminated ? (
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-rose-500/50 bg-rose-950/30 p-6 text-center shadow-2xl">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-rose-400">
                Match Complete · Eliminated
              </p>
              <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                {activeTeamName} — Thank You for Playing!
              </h1>
              <p className="font-mono text-xs text-slate-300">
                {progress.currentMatch?.label}: {progress.currentMatch?.homeTeam}{' '}
                {progress.currentMatch?.scoreHome} – {progress.currentMatch?.scoreAway}{' '}
                {progress.currentMatch?.awayTeam}
              </p>
            </div>
          ) : progress.waitingForOpponent ? (
            /* BIG WAITING FOR NEXT OPPONENT BANNER RIGHT ON THE TEAM'S SCREEN! */
            <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/60 bg-gradient-to-br from-amber-500/15 via-slate-900/95 to-sky-500/10 p-6 text-center shadow-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-amber-500/20 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Clock className="h-3.5 w-3.5 animate-pulse" />
                {progress.currentMatch
                  ? `${progress.currentMatch.roundTitle} · ${progress.currentMatch.label}`
                  : 'Waiting Area'}
              </div>
              <h1 className="animate-pulse font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                WAITING FOR NEXT OPPONENT
              </h1>
              <p className="max-w-xl font-mono text-xs leading-relaxed text-slate-300">
                <strong className="text-white">{activeTeamName}</strong> is locked in on this screen.{' '}
                {progress.waitingOnMatch ? (
                  <>
                    Waiting for <strong className="text-amber-300">{progress.waitingOnMatch.label}</strong>{' '}
                    ({progress.waitingOnMatch.homeTeam} vs {progress.waitingOnMatch.awayTeam}) to
                    finish — the winner will automatically join your room here!
                  </>
                ) : (
                  <>
                    Keep your mobile phone controllers paired below. As soon as your opponent joins
                    or finishes their match, this screen will update automatically!
                  </>
                )}
              </p>
            </div>
          ) : (
            /* ACTIVE ROOM MATCHUP HEADER (Blind/Random Enemy: opponent name stays hidden as ??? until match starts!) */
            (() => {
              const revealEnemy =
                progress.currentMatch?.status === 'LIVE' ||
                progress.currentMatch?.status === 'FINISHED';
              const displayHome =
                progress.mySide === 'home' || revealEnemy
                  ? progress.currentMatch?.homeTeam
                  : '??? (RANDOM ENEMY)';
              const displayAway =
                progress.mySide === 'away' || revealEnemy
                  ? progress.currentMatch?.awayTeam
                  : '??? (RANDOM ENEMY)';
              return (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-400/45 bg-gradient-to-r from-sky-950/70 via-slate-900/95 to-[#2b130a]/80 px-6 py-4 shadow-2xl">
                  <div className="flex flex-col">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      {progress.currentMatch?.roundTitle} · {progress.currentMatch?.label} ·{' '}
                      {formatLabel(progress.currentMatch?.mode ?? selectedMode)}
                    </span>
                    <div className="mt-1 flex items-center gap-3 font-display text-xl font-extrabold text-white sm:text-2xl">
                      <span className="text-sky-300">{displayHome}</span>
                      <span className="rounded-lg bg-slate-950/80 px-2.5 py-0.5 font-mono text-base text-white">
                        {progress.currentMatch?.scoreHome ?? 0} : {progress.currentMatch?.scoreAway ?? 0}
                      </span>
                      <span className="text-[#F05A1A]">{displayAway}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 font-bold text-emerald-300">
                      {revealEnemy ? `VS ${progress.opponentName}` : 'RANDOM ENEMY LOCKED · ???'}
                    </span>
                  </div>
                </div>
              );
            })()
          )}

          {/* MAIN GRID: LEFT = MOBILE QR CONTROLS, RIGHT = CONNECTED PHONES + AUTO-SYNCED BRACKET */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LEFT: SCANNABLE MOBILE CONTROLS QR CODE */}
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#F05A1A]/45 bg-slate-900/95 p-5 text-center shadow-xl lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-3 py-1 font-mono text-[10.5px] font-bold uppercase text-[#F05A1A]">
                <Smartphone className="h-3.5 w-3.5" />
                Team Screen · {activeTeamName}
              </div>

              <div className="rounded-2xl bg-white p-3 shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Scan QR for ${activeTeamName} mobile controls`}
                    className="h-48 w-48"
                  />
                ) : (
                  <div className="h-48 w-48 animate-pulse rounded-xl bg-slate-200" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-bold text-white">
                  ROOM CODE: <span className="text-[#F05A1A]">{activeRoomCode || '----'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    managementRoomCode || hostStatus?.hostReady
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5" />
                  {managementRoomCode
                    ? 'LINKED TO MANAGEMENT'
                    : hostStatus?.hostReady
                      ? 'QR LIVE'
                      : 'CONNECTING…'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyJoinUrl}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied Mobile Controller Link!' : 'Copy Mobile Controller Link'}
              </button>

              <p className="font-mono text-[10px] leading-relaxed text-slate-400">
                Scan on your mobile phone for Erovoutika Pad / Joystick controls. When you win, this
                same screen automatically updates to your next room!
              </p>
            </div>

            {/* RIGHT: CONNECTED PHONES + LIVE BRACKET TRACKER */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              {/* Team Phone Slots */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-[#F05A1A]" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      {activeTeamName} Phone Controllers ({formatLabel(progress.currentMatch?.mode ?? selectedMode)})
                    </h3>
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-300">
                    {connectedCount} / {mySlots.length} Linked
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {mySlots.map((slot) => {
                    const isConn = Boolean(hostStatus?.connectedSlots[slot]);
                    const isRdy = Boolean(hostStatus?.readySlots[slot]);
                    const playerName = hostStatus?.profiles[slot]?.playerName;
                    return (
                      <div
                        key={slot}
                        className={`flex flex-col gap-1 rounded-xl border p-2.5 font-mono ${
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
                            {isRdy ? 'READY' : isConn ? 'LINKED' : 'SCAN QR'}
                          </span>
                        </div>
                        <span className="truncate text-[10.5px] text-slate-300">
                          {playerName || (isConn ? 'Phone Linked' : 'Waiting for phone')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Tournament Bracket Roster (Shows ONLY Team Name & Player Names — Enemies Stay Random/Hidden!) */}
              <div className="flex flex-1 flex-col gap-2.5 rounded-2xl border border-sky-400/35 bg-slate-900/90 p-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Live {formatLabel(selectedMode)} Bracket · Teams &amp; Players
                    </h3>
                  </div>
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    {formatTeamRoster.length} Team{formatTeamRoster.length === 1 ? '' : 's'}
                  </span>
                </div>

                {formatTeamRoster.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center font-mono text-[11px] text-slate-400">
                    No {formatLabel(selectedMode)} teams registered yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {formatTeamRoster.map((entry) => (
                      <div
                        key={entry.teamName}
                        className={`flex flex-col gap-1.5 rounded-xl border p-2.5 font-mono text-xs ${
                          entry.isMine
                            ? 'border-[#F05A1A] bg-[#F05A1A]/15 shadow-md shadow-[#F05A1A]/10'
                            : 'border-slate-800 bg-slate-950/75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-display text-sm font-extrabold text-white">
                            {entry.teamName}
                          </span>
                          {entry.isMine && (
                            <span className="shrink-0 rounded bg-[#F05A1A] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                              YOUR TEAM
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          {entry.players.length > 0 ? (
                            entry.players.map((pName, idx) => (
                              <span
                                key={`${entry.teamName}-${idx}`}
                                className="rounded-md border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 font-bold text-sky-200"
                              >
                                {pName}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-500">Waiting for phone players…</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="font-mono text-[10px] text-slate-400">
                  Matchups are drawn <strong className="text-amber-300">randomly</strong> once phones
                  connect — enemies stay hidden until match start!
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBracketModalOpen(true)}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-display text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Open Bracket
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeaveConfirmOpen(true)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2 font-mono text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Team
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* LEAVE / DELETE TEAM CONFIRMATION MODAL (Prevents leaving hanging teams in the bracket!) */}
      {leaveConfirmOpen && activeTeamName && (
        <div
          onClick={() => setLeaveConfirmOpen(false)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-rose-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-rose-400" />
                <h2 className="font-display text-base font-extrabold text-white">
                  Leave Team Screen?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(false)}
                aria-label="Cancel"
                className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Going back will <strong className="text-rose-300">delete {activeTeamName}</strong>{' '}
              from the live bracket so it won&apos;t stay hanging. Continue?
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleDeleteActiveTeam}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-rose-500 py-2.5 font-display text-sm font-extrabold text-white shadow-lg hover:bg-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                Delete Team from Bracket
              </button>
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(false)}
                className="inline-flex w-full cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-950 py-2.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* READ-ONLY OPEN BRACKET MODAL (Players & Spectators NEVER enter Admin Management!) */}
      {bracketModalOpen && (
        <div
          onClick={() => setBracketModalOpen(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-3xl border border-sky-400/40 bg-slate-900 p-5 text-slate-100 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  {step === 'format' ? 'Live Tournament Bracket' : `Live ${formatLabel(selectedMode)} Bracket`}
                </h2>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-300">
                  View Only
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBracketModalOpen(false)}
                aria-label="Close Bracket"
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              // On 2v2 / 3v3 blind-draw tournament, Open Bracket shows ONLY Team Names + Player Names (enemies stay hidden!)
              if (
                step !== 'format' &&
                (selectedMode === '2v2-cpu' || selectedMode === '3v3-cpu')
              ) {
                if (formatTeamRoster.length === 0) {
                  return (
                    <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                      No {formatLabel(selectedMode)} teams registered yet.
                    </div>
                  );
                }
                return (
                  <div className="flex flex-col gap-3">
                    <p className="font-mono text-xs text-amber-300">
                      Blind Draw Active — Enemies are randomly paired when phones connect and stay
                      hidden until match start.
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                      {formatTeamRoster.map((entry) => (
                        <div
                          key={`modal-${entry.teamName}`}
                          className={`flex flex-col gap-2 rounded-2xl border p-3.5 font-mono text-xs ${
                            entry.isMine
                              ? 'border-[#F05A1A] bg-[#F05A1A]/15'
                              : 'border-slate-800 bg-slate-950/85'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-display text-sm font-extrabold text-white">
                              {entry.teamName}
                            </span>
                            {entry.isMine && (
                              <span className="rounded bg-[#F05A1A] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                            {entry.players.length > 0 ? (
                              entry.players.map((pName, idx) => (
                                <span
                                  key={`modal-${entry.teamName}-${idx}`}
                                  className="rounded-lg border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 font-bold text-sky-200"
                                >
                                  {pName}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-500">Waiting for phone players…</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }

              const displayMatches =
                step === 'format' ? tournamentState.bracket : formatBracket;
              if (displayMatches.length === 0) {
                return (
                  <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                    No {step === 'format' ? '' : `${formatLabel(selectedMode)} `}matches in the
                    bracket yet.
                  </div>
                );
              }
              const maxRound = displayMatches.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
              const rounds: BracketMatch[][] = [];
              for (let r = 0; r <= maxRound; r++) {
                const list = displayMatches.filter((m) => m.roundIndex === r);
                if (list.length > 0) rounds.push(list);
              }
              return (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {rounds.map((roundList) => (
                    <div key={roundList[0].roundIndex} className="flex flex-col gap-2.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-sky-300">
                        {roundList[0].roundTitle}
                      </span>
                      {roundList.map((m) => {
                        const isCurrent = progress?.currentMatch?.id === m.id;
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col gap-1.5 rounded-2xl border p-3 font-mono text-xs ${
                              isCurrent
                                ? 'border-[#F05A1A] bg-[#F05A1A]/15'
                                : m.status === 'FINISHED'
                                  ? 'border-emerald-500/35 bg-emerald-950/20'
                                  : 'border-slate-800 bg-slate-950/85'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span className="font-bold text-white">
                                {m.label} {isCurrent ? '· YOU' : ''}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-[#F05A1A]">
                                {formatLabel(m.mode)}
                              </span>
                            </div>
                            <div
                              className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                                m.winner === 'home'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : m.winner === 'away'
                                    ? 'bg-rose-500/15 text-rose-300 line-through'
                                    : 'bg-slate-900 text-white'
                              }`}
                            >
                              <span className="truncate font-bold">{m.homeTeam}</span>
                              <span className="font-extrabold">{m.scoreHome}</span>
                            </div>
                            <div
                              className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                                m.winner === 'away'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : m.winner === 'home'
                                    ? 'bg-rose-500/15 text-rose-300 line-through'
                                    : isPlaceholderTeamName(m.awayTeam)
                                      ? 'bg-slate-900 text-amber-300'
                                      : 'bg-slate-900 text-white'
                              }`}
                            >
                              <span className="truncate font-bold">{m.awayTeam}</span>
                              <span className="font-extrabold">{m.scoreAway}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
