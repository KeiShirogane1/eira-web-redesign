import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Check,
  Copy,
  Crown,
  Eye,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Swords,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  DEFAULT_TARGET_SCORE,
  resetFullMatch,
  resetPositionsForKickoff,
  setMatchMode,
  setRobotColors,
  setTargetScore,
  startCountdownInPlace,
  stepMatchPhysics,
} from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import {
  resolveRobotHex,
  type CameraMode,
  type DriveInput,
  type GameMode,
  type MatchState,
  type PlayerSlot,
} from '../types';
import {
  buildRoomJoinUrl,
  buildSpectatorUrl,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type SpectatorBracketItem,
  type SpectatorRoomDirectoryItem,
  type SpectatorStateSnapshot,
  type WirelessHostStatus,
} from '../wirelessLink';
import { MiniPitchPreview } from './MiniPitchPreview';
import {
  buildDynamicBracket,
  resolveDestinationAfterWin,
  type BracketMatch,
  type RoomRuntimeSummary,
  type SeedRoomConfig,
} from './tournamentTypes';

const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const TOURNAMENT_STORAGE_KEY = 'erovoutika-tournament-state-v2';

const DEFAULT_SEED_ROOMS: SeedRoomConfig[] = [
  { roomId: 1, mode: '3v3-cpu', homeTeam: 'TEAM 1', awayTeam: 'TEAM 2' },
  { roomId: 2, mode: '3v3-cpu', homeTeam: 'TEAM 3', awayTeam: 'TEAM 4' },
  { roomId: 3, mode: '3v3-cpu', homeTeam: 'TEAM 5', awayTeam: 'TEAM 6' },
];

function loadSavedTournamentState(): {
  seedRooms: SeedRoomConfig[];
  bracket: BracketMatch[];
  targetScore: number | null;
} {
  try {
    const raw = localStorage.getItem(TOURNAMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        seedRooms?: SeedRoomConfig[];
        bracket?: BracketMatch[];
        targetScore?: number | null;
      };
      if (Array.isArray(parsed.seedRooms) && parsed.seedRooms.length >= 1) {
        const bracket =
          Array.isArray(parsed.bracket) && parsed.bracket.length >= 1
            ? parsed.bracket
            : buildDynamicBracket(parsed.seedRooms);
        return {
          seedRooms: parsed.seedRooms,
          bracket,
          targetScore: parsed.targetScore !== undefined ? parsed.targetScore : DEFAULT_TARGET_SCORE,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    seedRooms: DEFAULT_SEED_ROOMS,
    bracket: buildDynamicBracket(DEFAULT_SEED_ROOMS),
    targetScore: DEFAULT_TARGET_SCORE,
  };
}

interface RoomRuntime {
  roomId: number;
  matchId: string;
  label: string;
  isWaitingStage: boolean;
  waitingForOpponent: boolean;
  match: MatchState;
  host: ArenaWirelessHost;
  status: WirelessHostStatus | null;
  teamNames: { home: string; away: string };
  remoteSlots: Record<
    PlayerSlot,
    {
      throttle: number;
      turn: number;
      speedLevel: number;
      active: boolean;
      connected: boolean;
      controlMode: 'arcade' | 'car';
    }
  >;
  autoStartTimer: number | null;
  lastBroadcastAt: number;
  finishedReported: boolean;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function activeSlotsForMode(mode: GameMode): PlayerSlot[] {
  if (mode === '1v1-cpu') return ['p1'];
  if (mode === '2p-1v1') return ['p1', 'p2'];
  return ALL_SLOTS;
}

function teamSlotsForSide(mode: GameMode, side: 'home' | 'away'): PlayerSlot[] {
  if (mode === '2p-1v1' || mode === '1v1-cpu') {
    return side === 'home' ? ['p1'] : ['p2'];
  }
  return side === 'home' ? ['p1', 'p2', 'p3'] : ['p4', 'p5', 'p6'];
}

function modeShortLabel(mode: GameMode): string {
  return mode === '3v3-cpu' ? '3v3' : '1v1';
}

function buildSnapshot(
  rt: RoomRuntime,
  availableRooms?: SpectatorRoomDirectoryItem[],
  bracketItems?: SpectatorBracketItem[],
): SpectatorStateSnapshot {
  const s = rt.match;
  return {
    roomCode: rt.host.roomCode,
    roomLabel: rt.label,
    waitingForOpponent: rt.waitingForOpponent,
    availableRooms,
    bracket: bracketItems,
    mode: s.mode,
    phase: s.phase,
    scoreHome: s.scoreHome,
    scoreAway: s.scoreAway,
    matchTimeRemaining: s.matchTimeRemaining,
    targetScore: s.targetScore,
    teamNames: { ...rt.teamNames },
    lastScorer: s.lastScorer,
    goalBannerTimer: s.goalBannerTimer,
    countdownTimer: s.countdownTimer,
    startFlashTimer: s.startFlashTimer,
    deadlockCount: s.deadlockCount,
    idleCountdown: s.idleCountdown !== null ? Number(s.idleCountdown.toFixed(1)) : null,
    ball: {
      x: Number(s.ball.x.toFixed(3)),
      z: Number(s.ball.z.toFixed(3)),
      vx: Number(s.ball.vx.toFixed(2)),
      vz: Number(s.ball.vz.toFixed(2)),
      radius: s.ball.radius,
    },
    robots: s.robots
      .filter((r) => !r.hidden)
      .map((r) => ({
        id: r.id,
        slot: r.slot,
        team: r.team,
        color: r.color,
        armColor: r.armColor,
        playerName: r.playerName,
        isReady: r.isReady,
        x: Number(r.x.toFixed(3)),
        z: Number(r.z.toFixed(3)),
        heading: Number(r.heading.toFixed(3)),
        wheelAngleLeft: Number(r.wheelAngleLeft.toFixed(2)),
        wheelAngleRight: Number(r.wheelAngleRight.toFixed(2)),
      })),
  };
}

export function TournamentHubPage() {
  const initialSaved = useRef(loadSavedTournamentState());
  const [seedRooms, setSeedRooms] = useState<SeedRoomConfig[]>(initialSaved.current.seedRooms);
  const [bracket, setBracket] = useState<BracketMatch[]>(initialSaved.current.bracket);
  const [targetScoreState, setTargetScoreState] = useState<number | null>(
    initialSaved.current.targetScore,
  );

  // Auto-save rooms, bracket, and win condition so refreshing/restarting keeps exact changes!
  useEffect(() => {
    try {
      localStorage.setItem(
        TOURNAMENT_STORAGE_KEY,
        JSON.stringify({ seedRooms, bracket, targetScore: targetScoreState }),
      );
    } catch {
      // ignore
    }
  }, [seedRooms, bracket, targetScoreState]);

  // Add New Room Modal state
  const [addRoomModalOpen, setAddRoomModalOpen] = useState(false);
  const [newRoomMode, setNewRoomMode] = useState<GameMode>('3v3-cpu');
  const [newRoomRule, setNewRoomRule] = useState<'score' | 'deathmatch'>('score');
  const [newRoomScoreInput, setNewRoomScoreInput] = useState<string>('5');
  const [newRoomHome, setNewRoomHome] = useState('');
  const [newRoomAway, setNewRoomAway] = useState('');
  const [globalScoreInput, setGlobalScoreInput] = useState<string>(() =>
    initialSaved.current.targetScore !== null ? String(initialSaved.current.targetScore) : '5',
  );

  const [spotlightRoomId, setSpotlightRoomId] = useState<number>(1);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [specFullscreen, setSpecFullscreen] = useState(false);

  const [roomSummaries, setRoomSummaries] = useState<RoomRuntimeSummary[]>([]);
  const [qrModalRoomId, setQrModalRoomId] = useState<number | null>(null);
  const [qrImages, setQrImages] = useState<{ player: string; spectator: string }>({
    player: '',
    spectator: '',
  });
  const [copiedType, setCopiedType] = useState<'player' | 'spectator' | null>(null);

  const roomsRef = useRef<Map<number, RoomRuntime>>(new Map());
  const bracketRef = useRef<BracketMatch[]>(bracket);
  bracketRef.current = bracket;
  const spotlightRoomRef = useRef<number>(spotlightRoomId);
  spotlightRoomRef.current = spotlightRoomId;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const targetScoreRef = useRef<number | null>(targetScoreState);
  targetScoreRef.current = targetScoreState;

  const spectatorWrapRef = useRef<HTMLDivElement>(null);
  const spectatorCanvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  const startRoomMatch = useCallback((roomId: number) => {
    const rt = roomsRef.current.get(roomId);
    if (!rt) return;
    if (rt.waitingForOpponent) return;
    if (rt.autoStartTimer !== null) {
      window.clearTimeout(rt.autoStartTimer);
      rt.autoStartTimer = null;
    }
    rt.finishedReported = false;
    for (const r of rt.match.robots) {
      r.isReady = false;
    }
    startCountdownInPlace(rt.match);
    rt.host.resetReadyStates();
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
      waitingForOpponent: false,
      roomLabel: rt.label,
    });
  }, []);

  const togglePauseRoom = useCallback((roomId: number) => {
    const rt = roomsRef.current.get(roomId);
    if (!rt) return;
    if (rt.match.phase === 'PLAYING' || rt.match.phase === 'COUNTDOWN') {
      rt.match.phase = 'PAUSED';
    } else if (rt.match.phase === 'PAUSED') {
      rt.match.phase = 'PLAYING';
    }
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
      waitingForOpponent: rt.waitingForOpponent,
      roomLabel: rt.label,
    });
  }, []);

  const resetRoomMatch = useCallback((roomId: number) => {
    const rt = roomsRef.current.get(roomId);
    if (!rt) return;
    if (rt.autoStartTimer !== null) {
      window.clearTimeout(rt.autoStartTimer);
      rt.autoStartTimer = null;
    }
    rt.finishedReported = false;
    resetFullMatch(rt.match);
    rt.match.phase = 'READY';
    for (const r of rt.match.robots) {
      r.isReady = false;
    }
    rt.host.resetReadyStates();
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
      waitingForOpponent: rt.waitingForOpponent,
      roomLabel: rt.label,
    });
  }, []);

  const ensureRoomRuntime = useCallback(
    (m: BracketMatch): RoomRuntime | null => {
      if (m.roomId === null) return null;
      const existing = roomsRef.current.get(m.roomId);
      const isWaitingStage = m.roundIndex > 0;
      const waitingForOpponent = m.homeTeam === 'TBD' || m.awayTeam === 'TBD';

      if (existing) {
        const enemyJustArrived = existing.waitingForOpponent && !waitingForOpponent;
        existing.matchId = m.id;
        existing.label = m.label;
        existing.isWaitingStage = isWaitingStage;
        existing.waitingForOpponent = waitingForOpponent;
        existing.teamNames = { home: m.homeTeam, away: m.awayTeam };
        if (existing.match.mode !== m.mode) {
          setMatchMode(existing.match, m.mode);
          existing.match.phase = 'READY';
        }
        // Empty any TBD side while waiting; show both sides once enemy arrives!
        for (const r of existing.match.robots) {
          r.hidden =
            (r.team === 'home' && m.homeTeam === 'TBD') ||
            (r.team === 'away' && m.awayTeam === 'TBD');
        }
        // When the opposing winning team arrives, reset every robot cleanly back to its starting kickoff place!
        if (enemyJustArrived) {
          resetPositionsForKickoff(existing.match);
          existing.match.phase = 'READY';
          for (const r of existing.match.robots) {
            r.isReady = false;
          }
          existing.host.resetReadyStates();
        }
        setTargetScore(existing.match, m.targetScore !== undefined ? m.targetScore : targetScoreRef.current);
        existing.host.updateLobbyMeta(existing.match.mode, existing.teamNames, existing.match.phase, {
          waitingForOpponent,
          roomLabel: m.label,
        });
        return existing;
      }

      const match = createInitialMatchState(m.mode, DEFAULT_SPEED_LEVEL);
      setTargetScore(match, m.targetScore !== undefined ? m.targetScore : targetScoreRef.current);
      match.phase = 'READY';
      // Empty any TBD side on initial Waiting Room creation
      for (const r of match.robots) {
        r.hidden =
          (r.team === 'home' && m.homeTeam === 'TBD') ||
          (r.team === 'away' && m.awayTeam === 'TBD');
      }

      const initTeams = { home: m.homeTeam, away: m.awayTeam };
      const rt: RoomRuntime = {
        roomId: m.roomId,
        matchId: m.id,
        label: m.label,
        isWaitingStage,
        waitingForOpponent,
        match,
        host: null as unknown as ArenaWirelessHost,
        status: null,
        teamNames: initTeams,
        remoteSlots: {
          p1: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p2: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p3: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p4: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p5: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p6: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
        },
        autoStartTimer: null,
        lastBroadcastAt: 0,
        finishedReported: false,
      };

      const roomId = m.roomId;
      rt.host = createArenaWirelessHost({
        initialMode: m.mode,
        initialTeamNames: initTeams,
        initialMatchPhase: 'READY',
        onStatus: (status) => {
          rt.status = status;
          for (const s of ALL_SLOTS) {
            rt.remoteSlots[s].connected = status.connectedSlots[s];
            if (!status.connectedSlots[s]) {
              rt.remoteSlots[s].throttle = 0;
              rt.remoteSlots[s].turn = 0;
              rt.remoteSlots[s].active = false;
            }
            const robot = rt.match.robots.find((r) => r.slot === s);
            if (robot) {
              robot.isReady = Boolean(status.readySlots[s]);
            }
          }

          // Auto-start when ALL connected players in this room are READY (and both teams have arrived!)
          if (rt.match.phase === 'READY' && !rt.waitingForOpponent) {
            const avail = activeSlotsForMode(rt.match.mode);
            const conn = avail.filter((s) => status.connectedSlots[s]);
            const rdy = avail.filter((s) => status.readySlots[s]);
            const minReq = rt.match.mode === '1v1-cpu' ? 1 : 2;
            if (conn.length >= minReq && rdy.length === conn.length) {
              if (rt.autoStartTimer === null) {
                const delay = conn.length === avail.length ? 350 : 2200;
                rt.autoStartTimer = window.setTimeout(() => {
                  rt.autoStartTimer = null;
                  if (rt.match.phase === 'READY' && !rt.waitingForOpponent) {
                    startRoomMatch(roomId);
                  }
                }, delay);
              }
            } else if (rt.autoStartTimer !== null) {
              window.clearTimeout(rt.autoStartTimer);
              rt.autoStartTimer = null;
            }
          }
        },
        onProfileChange: (profile) => {
          setRobotColors(
            rt.match,
            profile.slot,
            profile.bodyColor,
            profile.armColor,
            profile.playerName,
          );
          const cleanGroup = profile.teamName?.trim().toUpperCase().slice(0, 14);
          if (cleanGroup) {
            const isHome =
              rt.match.mode === '3v3-cpu'
                ? profile.slot === 'p1' || profile.slot === 'p2' || profile.slot === 'p3'
                : profile.slot === 'p1';
            if (isHome) {
              rt.teamNames = { ...rt.teamNames, home: cleanGroup };
            } else {
              rt.teamNames = { ...rt.teamNames, away: cleanGroup };
            }
            // Live-sync Group Name into Bracket & Seed Rooms so winners carry this Group Name to the next round!
            setBracket((prev) =>
              prev.map((bm) =>
                bm.id === rt.matchId
                  ? isHome
                    ? { ...bm, homeTeam: cleanGroup }
                    : { ...bm, awayTeam: cleanGroup }
                  : bm,
              ),
            );
            setSeedRooms((prev) =>
              prev.map((sr) =>
                sr.roomId === roomId
                  ? isHome
                    ? { ...sr, homeTeam: cleanGroup }
                    : { ...sr, awayTeam: cleanGroup }
                  : sr,
              ),
            );
          }
        },
        onDrive: (pkt) => {
          rt.remoteSlots[pkt.slot] = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
            connected: true,
            controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
          };
        },
        onAction: (pkt) => {
          if (pkt.action === 'pause') {
            togglePauseRoom(roomId);
          }
        },
      });

      rt.host.updateLobbyMeta(m.mode, initTeams, 'READY', {
        waitingForOpponent,
        roomLabel: m.label,
      });

      roomsRef.current.set(roomId, rt);
      return rt;
    },
    [startRoomMatch, togglePauseRoom],
  );

  // Advance winner, handle BYE pass-through, and AUTO-TRANSFER winning players straight into the Waiting Room!
  const handleMatchComplete = useCallback(
    (roomId: number, scoreHome: number, scoreAway: number, forcedWinner?: 'home' | 'away') => {
      const sourceRt = roomsRef.current.get(roomId);
      const currentBracket = bracketRef.current;
      const finishedMatch = currentBracket.find((m) => m.roomId === roomId && m.status !== 'FINISHED');
      if (!finishedMatch) return;

      const winner: 'home' | 'away' = forcedWinner ?? (scoreHome >= scoreAway ? 'home' : 'away');
      const loser: 'home' | 'away' = winner === 'home' ? 'away' : 'home';
      const winnerName = winner === 'home' ? finishedMatch.homeTeam : finishedMatch.awayTeam;

      const { passedByeIds, destMatch, destSide } = resolveDestinationAfterWin(
        currentBracket,
        finishedMatch.id,
      );

      // Update bracket state (mark this match finished, mark passed BYEs finished, populate destMatch!)
      setBracket((prev) =>
        prev.map((m) => {
          if (m.id === finishedMatch.id) {
            return { ...m, scoreHome, scoreAway, status: 'FINISHED', winner };
          }
          if (passedByeIds.includes(m.id)) {
            return { ...m, homeTeam: winnerName, status: 'FINISHED', winner: 'home' };
          }
          if (destMatch && destSide && m.id === destMatch.id) {
            return destSide === 'home'
              ? { ...m, homeTeam: winnerName }
              : { ...m, awayTeam: winnerName };
          }
          return m;
        }),
      );

      if (!sourceRt) return;

      // Notify losing players cleanly
      const loserSlots = teamSlotsForSide(sourceRt.match.mode, loser);
      for (const ls of loserSlots) {
        sourceRt.host.notifyEliminated(
          ls,
          `${winnerName} won ${finishedMatch.label} (${scoreHome} - ${scoreAway}). Thanks for playing!`,
        );
      }

      // If there is a next Waiting Room (including after passing a BYE!), auto-transfer ALL winning players!
      if (destMatch && destSide && destMatch.roomId !== null) {
        const updatedDest: BracketMatch =
          destSide === 'home'
            ? { ...destMatch, homeTeam: winnerName }
            : { ...destMatch, awayTeam: winnerName };
        const destRt = ensureRoomRuntime(updatedDest);
        if (destRt) {
          const opponentAlreadyHere =
            (destSide === 'home' ? updatedDest.awayTeam : updatedDest.homeTeam) !== 'TBD';
          const banner = passedByeIds.length > 0
            ? `🏆 BYE ADVANCE! Joined ${updatedDest.label} — drive while waiting!`
            : opponentAlreadyHere
              ? `🏆 YOU WON! Joined ${updatedDest.label} — opponent is ready!`
              : `🏆 YOU WON! Moved to ${updatedDest.label} — drive while waiting!`;

          const winSrcSlots = teamSlotsForSide(sourceRt.match.mode, winner);
          const winDstSlots = teamSlotsForSide(destRt.match.mode, destSide);

          winSrcSlots.forEach((srcSlot, i) => {
            const dstSlot = winDstSlots[i];
            if (!dstSlot) return;
            const srcRobot = sourceRt.match.robots.find((r) => r.slot === srcSlot);
            if (srcRobot) {
              setRobotColors(
                destRt.match,
                dstSlot,
                srcRobot.color,
                srcRobot.armColor,
                srcRobot.playerName,
              );
            }
            sourceRt.host.transferSlot(
              srcSlot,
              destRt.host.roomCode,
              dstSlot,
              destRt.match.mode,
              banner,
            );
          });

          // Automatically switch remote Spectators watching this finished room to the new Waiting Room after a brief celebration!
          const nextCode = destRt.host.roomCode;
          const nextLabel = destRt.label;
          window.setTimeout(() => {
            sourceRt.host.transferSpectators(nextCode, nextLabel);
            if (spotlightRoomRef.current === roomId) {
              setSpotlightRoomId(destRt.roomId);
            }
          }, 2600);
        }
      }
    },
    [ensureRoomRuntime],
  );

  // Sync every non-BYE bracket match with a live RoomRuntime (and clean up removed rooms)
  useEffect(() => {
    const validRoomIds = new Set<number>();
    for (const m of bracket) {
      if (m.roomId !== null) {
        validRoomIds.add(m.roomId);
        ensureRoomRuntime(m);
      }
    }
    for (const [id, rt] of roomsRef.current.entries()) {
      if (!validRoomIds.has(id)) {
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy();
        roomsRef.current.delete(id);
      }
    }
    if (!validRoomIds.has(spotlightRoomRef.current)) {
      const first = bracket.find((m) => m.roomId !== null)?.roomId;
      if (typeof first === 'number') setSpotlightRoomId(first);
    }
  }, [bracket, ensureRoomRuntime, targetScoreState]);

  // Cleanup all rooms on unmount
  useEffect(() => {
    return () => {
      for (const rt of roomsRef.current.values()) {
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy();
      }
      roomsRef.current.clear();
    };
  }, []);

  // Mount SINGLE Three.js 3D Spectator Scene + unified multi-room physics loop
  useEffect(() => {
    const container = spectatorCanvasRef.current;
    if (!container) return;

    const scene = createSoccerArenaScene(container, {
      darkMode: true,
      cameraMode: 'overhead',
    });
    sceneRef.current = scene;

    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const buildRoomDirectory = (): SpectatorRoomDirectoryItem[] => {
      const list: SpectatorRoomDirectoryItem[] = [];
      for (const m of bracketRef.current) {
        if (m.roomId === null) continue;
        const rt = roomsRef.current.get(m.roomId);
        if (!rt) continue;
        // Include Round-1 rooms + any active Waiting Stage room that has at least 1 advancing team
        if (rt.isWaitingStage && rt.teamNames.home === 'TBD' && rt.teamNames.away === 'TBD') {
          continue;
        }
        list.push({
          roomId: rt.roomId,
          label: rt.label,
          roomCode: rt.host.roomCode,
          teamHome: rt.teamNames.home,
          teamAway: rt.teamNames.away,
          scoreHome: rt.match.scoreHome,
          scoreAway: rt.match.scoreAway,
          phase: rt.match.phase,
        });
      }
      return list;
    };

    const buildBracketDirectory = (): SpectatorBracketItem[] =>
      bracketRef.current.map((m) => {
        const rt = m.roomId !== null ? roomsRef.current.get(m.roomId) : undefined;
        return {
          id: m.id,
          roundIndex: m.roundIndex,
          roundTitle: m.roundTitle,
          label: m.label,
          roomCode: rt ? rt.host.roomCode : null,
          mode: m.mode,
          targetScore: m.targetScore,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          scoreHome: m.status === 'FINISHED' ? m.scoreHome : (rt?.match.scoreHome ?? m.scoreHome),
          scoreAway: m.status === 'FINISHED' ? m.scoreAway : (rt?.match.scoreAway ?? m.scoreAway),
          isBye: m.isBye,
          status:
            m.status === 'FINISHED'
              ? 'FINISHED'
              : rt?.match.phase === 'PLAYING'
                ? 'LIVE'
                : 'WAITING',
          winner: m.winner,
        };
      });

    const stepAllRooms = (now: number, render3D: boolean) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;

      let directoryCache: SpectatorRoomDirectoryItem[] | null = null;
      let bracketCache: SpectatorBracketItem[] | null = null;

      for (const rt of roomsRef.current.values()) {
        const remoteInputs: Partial<Record<PlayerSlot, DriveInput>> = {};
        for (const s of ALL_SLOTS) {
          const rs = rt.remoteSlots[s];
          if (rs.connected) {
            remoteInputs[s] = {
              throttle: rs.throttle,
              turn: rs.turn,
              speedLevel: rs.speedLevel,
              controlMode:
                cameraModeRef.current === 'chase' && rt.roomId === spotlightRoomRef.current
                  ? 'car'
                  : rs.controlMode,
            };
          }
        }

        const p1Fallback: DriveInput = remoteInputs.p1 ?? {
          throttle: 0,
          turn: 0,
          speedLevel: DEFAULT_SPEED_LEVEL,
          controlMode: 'car',
        };
        const p2Fallback: DriveInput | null =
          rt.match.mode === '2p-1v1'
            ? (remoteInputs.p2 ?? {
                throttle: 0,
                turn: 0,
                speedLevel: DEFAULT_SPEED_LEVEL,
                controlMode: 'car',
              })
            : null;

        stepMatchPhysics(rt.match, p1Fallback, p2Fallback, dt, remoteInputs);

        if (rt.match.phase === 'GAME_OVER' && !rt.finishedReported) {
          rt.finishedReported = true;
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'GAME_OVER', {
            waitingForOpponent: false,
            roomLabel: rt.label,
          });
          handleMatchComplete(rt.roomId, rt.match.scoreHome, rt.match.scoreAway);
        }

        if (rt.host.getSpectatorCount() > 0 && now - rt.lastBroadcastAt >= 36) {
          rt.lastBroadcastAt = now;
          if (!directoryCache) directoryCache = buildRoomDirectory();
          if (!bracketCache) bracketCache = buildBracketDirectory();
          rt.host.broadcastSpectatorFrame(buildSnapshot(rt, directoryCache, bracketCache));
        }
      }

      if (render3D) {
        const spot = roomsRef.current.get(spotlightRoomRef.current);
        if (spot) {
          scene.syncState(spot.match, dt);
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.16) {
        hudTimer = 0;
        const summaries: RoomRuntimeSummary[] = [];
        for (const m of bracketRef.current) {
          if (m.roomId === null) continue;
          const rt = roomsRef.current.get(m.roomId);
          if (!rt) continue;
          const avail = activeSlotsForMode(rt.match.mode);
          const connectedCount = avail.filter((s) => rt.status?.connectedSlots[s]).length;
          const readyCount = avail.filter((s) => rt.status?.readySlots[s]).length;
          summaries.push({
            roomId: rt.roomId,
            roomCode: rt.host.roomCode,
            matchId: m.id,
            label: m.label,
            isWaitingStage: rt.isWaitingStage,
            waitingForOpponent: rt.waitingForOpponent,
            mode: rt.match.mode,
            phase: rt.match.phase,
            teamHome: rt.teamNames.home,
            teamAway: rt.teamNames.away,
            scoreHome: rt.match.scoreHome,
            scoreAway: rt.match.scoreAway,
            timeRemaining: rt.match.matchTimeRemaining,
            connectedCount,
            readyCount,
            maxSlots: avail.length,
            spectatorCount: rt.host.getSpectatorCount(),
          });
        }
        setRoomSummaries(summaries);
      }
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;
      stepAllRooms(now, true);
    };

    // Unthrottled inline Web Worker ticker so all rooms keep running & streaming at ~30fps
    // EVEN when the Management tab is in the background (e.g. while viewing Spectator in another tab!)
    let bgWorker: Worker | null = null;
    let bgWorkerUrl: string | null = null;
    try {
      const blob = new Blob(['setInterval(() => postMessage(0), 33);'], {
        type: 'application/javascript',
      });
      bgWorkerUrl = URL.createObjectURL(blob);
      bgWorker = new Worker(bgWorkerUrl);
      bgWorker.onmessage = () => {
        if (document.hidden) {
          stepAllRooms(performance.now(), false);
        }
      };
    } catch {
      // Fallback if Worker blocked
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      bgWorker?.terminate();
      if (bgWorkerUrl) URL.revokeObjectURL(bgWorkerUrl);
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [handleMatchComplete]);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  useEffect(() => {
    const onFs = () => setSpecFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (qrModalRoomId === null) return;
    const rt = roomsRef.current.get(qrModalRoomId);
    if (!rt) return;
    const playerUrl = buildRoomJoinUrl(rt.host.roomCode, rt.match.mode);
    const specUrl = buildSpectatorUrl(rt.host.roomCode);
    void Promise.all([
      QRCode.toDataURL(playerUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
      QRCode.toDataURL(specUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
    ]).then(([player, spectator]) => setQrImages({ player, spectator }));
  }, [qrModalRoomId]);

  const handleOpenAddRoomModal = () => {
    const nextNum = seedRooms.length + 1;
    setNewRoomMode('3v3-cpu');
    setNewRoomRule(targetScoreState === null ? 'deathmatch' : 'score');
    setNewRoomScoreInput(targetScoreState !== null ? String(targetScoreState) : globalScoreInput || '5');
    setNewRoomHome(`TEAM ${nextNum * 2 - 1}`);
    setNewRoomAway(`TEAM ${nextNum * 2}`);
    setAddRoomModalOpen(true);
  };

  const handleConfirmAddRoom = () => {
    const nextRoomId = seedRooms.length > 0 ? Math.max(...seedRooms.map((r) => r.roomId)) + 1 : 1;
    const parsedScore = Math.max(1, Math.min(99, parseInt(newRoomScoreInput, 10) || 5));
    const roomTarget: number | null = newRoomRule === 'deathmatch' ? null : parsedScore;
    const nextSeeds: SeedRoomConfig[] = [
      ...seedRooms,
      {
        roomId: nextRoomId,
        mode: newRoomMode,
        targetScore: roomTarget,
        homeTeam: newRoomHome.trim().toUpperCase().slice(0, 14) || `TEAM ${nextRoomId * 2 - 1}`,
        awayTeam: newRoomAway.trim().toUpperCase().slice(0, 14) || `TEAM ${nextRoomId * 2}`,
      },
    ];
    setSeedRooms(nextSeeds);
    setBracket(buildDynamicBracket(nextSeeds));
    setSpotlightRoomId(nextRoomId);
    setAddRoomModalOpen(false);
  };

  const applyGlobalWinRule = (nextTarget: number | null) => {
    setTargetScoreState(nextTarget);
    setSeedRooms((prev) => prev.map((r) => ({ ...r, targetScore: nextTarget })));
    setBracket((prev) => prev.map((m) => ({ ...m, targetScore: nextTarget })));
  };

  const handleRemoveSeedRoom = (roomId: number) => {
    if (seedRooms.length <= 1) return;
    const nextSeeds = seedRooms.filter((r) => r.roomId !== roomId);
    setSeedRooms(nextSeeds);
    setBracket(buildDynamicBracket(nextSeeds));
  };

  const handleResetBracket = () => {
    setBracket(buildDynamicBracket(seedRooms));
    for (const rt of roomsRef.current.values()) {
      resetRoomMatch(rt.roomId);
    }
  };

  const handleEditTeamName = (matchId: string, side: 'home' | 'away', val: string) => {
    const cleaned = val.slice(0, 14).toUpperCase();
    setBracket((prev) =>
      prev.map((m) =>
        m.id === matchId
          ? side === 'home'
            ? { ...m, homeTeam: cleaned }
            : { ...m, awayTeam: cleaned }
          : m,
      ),
    );
    const targetMatch = bracket.find((m) => m.id === matchId);
    if (targetMatch && targetMatch.roundIndex === 0 && targetMatch.roomId !== null) {
      setSeedRooms((prev) =>
        prev.map((s) =>
          s.roomId === targetMatch.roomId
            ? side === 'home'
              ? { ...s, homeTeam: cleaned }
              : { ...s, awayTeam: cleaned }
            : s,
        ),
      );
    }
  };

  const toggleSpecFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else if (spectatorWrapRef.current?.requestFullscreen) {
      await spectatorWrapRef.current.requestFullscreen().catch(() => {});
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (cameraMode !== 'chase' || povDragRef.current.pointerId !== null) return;
    povDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - povDragRef.current.lastX;
    const dy = e.clientY - povDragRef.current.lastY;
    povDragRef.current.lastX = e.clientX;
    povDragRef.current.lastY = e.clientY;
    sceneRef.current?.rotateChasePov(-dx * 0.007, dy * 0.005);
  };
  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    povDragRef.current.pointerId = null;
  };

  const spotSummary = roomSummaries.find((r) => r.roomId === spotlightRoomId);
  const spotMatchState = roomsRef.current.get(spotlightRoomId)?.match;

  // Group bracket dynamically by roundIndex (works for 1, 2, 3, 4, 5, 6+ rooms!)
  const maxRound = bracket.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
  const rounds: BracketMatch[][] = [];
  for (let r = 0; r <= maxRound; r++) {
    rounds.push(bracket.filter((m) => m.roundIndex === r));
  }

  const finalMatch = rounds[rounds.length - 1]?.[0];
  const championName =
    finalMatch?.winner === 'home'
      ? finalMatch.homeTeam
      : finalMatch?.winner === 'away'
        ? finalMatch.awayTeam
        : null;

  // Show Round-1 rooms + any Waiting Stage rooms that already have at least 1 advancing team
  const visibleRooms = roomSummaries.filter(
    (r) => !r.isWaitingStage || r.teamHome !== 'TBD' || r.teamAway !== 'TBD',
  );

  const renderBracketCard = (m: BracketMatch) => {
    const liveRoom = m.roomId !== null ? roomSummaries.find((r) => r.roomId === m.roomId) : undefined;
    const isSpot = m.roomId !== null && spotlightRoomId === m.roomId;
    const scoreH = m.status === 'FINISHED' ? m.scoreHome : (liveRoom?.scoreHome ?? m.scoreHome);
    const scoreA = m.status === 'FINISHED' ? m.scoreAway : (liveRoom?.scoreAway ?? m.scoreAway);

    return (
      <div
        key={m.id}
        onClick={() => {
          if (m.roomId !== null) setSpotlightRoomId(m.roomId);
        }}
        className={`flex flex-col gap-1.5 rounded-xl border p-2.5 transition-all ${
          m.isBye
            ? 'border-amber-500/40 bg-amber-500/5'
            : isSpot
              ? 'cursor-pointer border-sky-400 bg-sky-500/10 shadow-lg shadow-sky-500/10'
              : m.status === 'FINISHED'
                ? 'cursor-pointer border-emerald-500/40 bg-slate-900/70'
                : 'cursor-pointer border-slate-700/80 bg-slate-900/90 hover:border-slate-500'
        }`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate whitespace-nowrap font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
              {m.label}
            </span>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                m.isBye
                  ? 'bg-amber-500/20 text-amber-300'
                  : m.status === 'FINISHED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : liveRoom?.phase === 'PLAYING'
                      ? 'bg-[#F05A1A]/25 text-[#F05A1A]'
                      : liveRoom?.waitingForOpponent
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-slate-800 text-slate-300'
              }`}
            >
              {m.isBye
                ? 'BYE'
                : m.status === 'FINISHED'
                  ? 'DONE'
                  : liveRoom?.phase === 'PLAYING'
                    ? 'LIVE'
                    : liveRoom?.waitingForOpponent
                      ? 'WAITING'
                      : liveRoom
                        ? `${liveRoom.readyCount}/${liveRoom.connectedCount} RDY`
                        : 'WAIT'}
            </span>
          </div>

          {!m.isBye && (
            <div className="flex items-center gap-1">
              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                {modeShortLabel(m.mode)}
              </span>
              <span className="whitespace-nowrap rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
              </span>
            </div>
          )}
        </div>

        {/* Home Team Row (Green = Winner, Red = Loser) */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            m.status === 'FINISHED' && m.winner === 'home'
              ? 'border-emerald-400 bg-emerald-500/25'
              : m.status === 'FINISHED' && m.winner === 'away'
                ? 'border-red-500/80 bg-red-500/20'
                : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          <input
            type="text"
            value={m.homeTeam}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => handleEditTeamName(m.id, 'home', e.target.value)}
            maxLength={14}
            className={`min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase outline-none ${
              m.status === 'FINISHED' && m.winner === 'home'
                ? 'text-emerald-200'
                : m.status === 'FINISHED' && m.winner === 'away'
                  ? 'text-red-200 line-through decoration-red-400/70'
                  : 'text-white'
            }`}
          />
          <div className="flex shrink-0 items-center gap-1">
            {m.status === 'FINISHED' && m.winner === 'home' && (
              <span className="rounded bg-emerald-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                WIN
              </span>
            )}
            {m.status === 'FINISHED' && m.winner === 'away' && (
              <span className="rounded bg-red-500/85 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                LOSE
              </span>
            )}
            {!m.isBye && (
              <span
                className={`font-mono text-xs font-extrabold ${
                  m.status === 'FINISHED' && m.winner === 'home'
                    ? 'text-emerald-300'
                    : m.status === 'FINISHED' && m.winner === 'away'
                      ? 'text-red-300'
                      : 'text-sky-300'
                }`}
              >
                {scoreH}
              </span>
            )}
          </div>
        </div>

        {/* Away Team Row (Green = Winner, Red = Loser, or BYE badge) */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            m.isBye
              ? 'border-dashed border-amber-500/40 bg-amber-500/10'
              : m.status === 'FINISHED' && m.winner === 'away'
                ? 'border-emerald-400 bg-emerald-500/25'
                : m.status === 'FINISHED' && m.winner === 'home'
                  ? 'border-red-500/80 bg-red-500/20'
                  : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          {m.isBye ? (
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              BYE · Auto-Advances to Waiting Area
            </span>
          ) : (
            <>
              <input
                type="text"
                value={m.awayTeam}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => handleEditTeamName(m.id, 'away', e.target.value)}
                maxLength={14}
                className={`min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase outline-none ${
                  m.status === 'FINISHED' && m.winner === 'away'
                    ? 'text-emerald-200'
                    : m.status === 'FINISHED' && m.winner === 'home'
                      ? 'text-red-200 line-through decoration-red-400/70'
                      : 'text-white'
                }`}
              />
              <div className="flex shrink-0 items-center gap-1">
                {m.status === 'FINISHED' && m.winner === 'away' && (
                  <span className="rounded bg-emerald-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                    WIN
                  </span>
                )}
                {m.status === 'FINISHED' && m.winner === 'home' && (
                  <span className="rounded bg-red-500/85 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                    LOSE
                  </span>
                )}
                <span
                  className={`font-mono text-xs font-extrabold ${
                    m.status === 'FINISHED' && m.winner === 'away'
                      ? 'text-emerald-300'
                      : m.status === 'FINISHED' && m.winner === 'home'
                        ? 'text-red-300'
                        : 'text-[#F05A1A]'
                  }`}
                >
                  {scoreA}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      {/* Tournament Settings Strip (4 Teams / 8 Teams toggle REMOVED — grows dynamically from added rooms!) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-white sm:text-sm">
            Dynamic Tournament Bracket · {seedRooms.length} Round-1 Rooms
          </span>
          {championName && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              CHAMPION: {championName}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          {/* Custom Scoring Input OR Deathmatch (3:00) */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => {
                const n = Math.max(1, Math.min(99, parseInt(globalScoreInput, 10) || 5));
                setGlobalScoreInput(String(n));
                applyGlobalWinRule(n);
              }}
              className={`cursor-pointer rounded-md px-2 py-1 font-bold ${
                targetScoreState !== null
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              First to
            </button>
            <input
              type="number"
              min={1}
              max={99}
              value={globalScoreInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                setGlobalScoreInput(raw);
                const parsed = parseInt(raw, 10);
                if (!Number.isNaN(parsed) && parsed >= 1) {
                  applyGlobalWinRule(Math.min(99, parsed));
                }
              }}
              aria-label="Custom target score"
              className="w-11 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-xs font-extrabold text-amber-300 outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={() => applyGlobalWinRule(null)}
              className={`cursor-pointer rounded-md px-2 py-1 font-bold ${
                targetScoreState === null
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Deathmatch (3:00)
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetBracket}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Bracket
          </button>
        </div>
      </div>

      {/* MAIN 3-PANEL LAYOUT */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        {/* LEFT PANEL (5 cols): DYNAMIC TOURNAMENT BRACKET */}
        <section className="flex flex-col gap-3 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-sky-300">
              Tournament Bracket
            </h2>
            <span className="font-mono text-[10px] text-slate-400">
              Winners Auto-Transfer to Waiting Room
            </span>
          </div>

          <div
            className="grid flex-1 items-center gap-3"
            style={{ gridTemplateColumns: `repeat(${Math.max(rounds.length, 1)}, minmax(168px, 1fr))` }}
          >
            {rounds.map((roundMatches, rIdx) => (
              <div key={rIdx} className="flex flex-col justify-around gap-3">
                <span
                  className={`text-center font-mono text-[10px] font-bold uppercase ${
                    rIdx === rounds.length - 1 ? 'text-amber-400' : 'text-slate-500'
                  }`}
                >
                  {roundMatches[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                </span>
                {roundMatches.map(renderBracketCard)}
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT COLUMN (7 cols): TOP SPECTATOR + BOTTOM MANAGEMENT */}
        <div className="flex min-h-0 flex-col gap-3 xl:col-span-7">
          {/* TOP-RIGHT: LIVE 3D SPECTATOR VIEWPORT */}
          <section
            ref={spectatorWrapRef}
            className="flex flex-col overflow-hidden rounded-2xl border border-sky-500/40 bg-slate-950 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                  <Eye className="h-3 w-3" />
                  SPECTATOR · {spotSummary?.label ?? `Room ${spotlightRoomId}`}
                </span>
                {spotSummary && (
                  <span className="font-mono text-[11px] font-bold text-slate-300">
                    CODE: <strong className="text-amber-300">{spotSummary.roomCode}</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() => setCameraMode('overhead')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-bold ${
                      cameraMode === 'overhead' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Overhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraMode('chase')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-bold ${
                      cameraMode === 'chase' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Chase
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setQrModalRoomId(spotlightRoomId)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  <QrCode className="h-3 w-3" />
                  Room QR
                </button>

                <button
                  type="button"
                  onClick={() => void toggleSpecFullscreen()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] font-bold text-slate-200 hover:bg-slate-800"
                  title="Fullscreen Spectator Projector"
                >
                  {specFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={() => sceneRef.current?.resetChasePov()}
              className={`relative w-full overflow-hidden ${
                specFullscreen ? 'min-h-0 flex-1' : 'aspect-[16/9] max-h-[340px]'
              }`}
            >
              <div ref={spectatorCanvasRef} className="h-full w-full" />

              {spotSummary && (
                <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex items-center justify-between px-3">
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-950/85 px-2.5 py-1 font-mono text-xs font-extrabold text-sky-300 backdrop-blur-sm">
                    <span>{spotSummary.teamHome}</span>
                    <span className="text-white">{spotSummary.scoreHome}</span>
                  </div>
                  <div className="rounded-lg border border-white/15 bg-slate-950/85 px-3 py-1 font-mono text-xs font-extrabold text-white backdrop-blur-sm">
                    {spotSummary.waitingForOpponent
                      ? 'WAITING AREA'
                      : formatClock(spotSummary.timeRemaining)}
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#F05A1A]/45 bg-[#26120b]/85 px-2.5 py-1 font-mono text-xs font-extrabold text-[#F05A1A] backdrop-blur-sm">
                    <span className="text-white">{spotSummary.scoreAway}</span>
                    <span>{spotSummary.teamAway}</span>
                  </div>
                </div>
              )}

              {/* BIG Waiting for the Next Opponents Banner (Built-in Spectator) */}
              {spotSummary && spotSummary.waitingForOpponent && spotMatchState?.phase === 'READY' && (
                <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                  <div className="rounded-2xl border-2 border-amber-400/70 bg-slate-950/90 px-5 py-2.5 text-center shadow-2xl backdrop-blur-md">
                    <p className="font-display text-base font-extrabold uppercase tracking-wider text-amber-300 sm:text-xl">
                      Waiting for the Next Opponents
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-300">
                      {spotSummary.teamHome !== 'TBD' ? spotSummary.teamHome : spotSummary.teamAway}{' '}
                      is warming up · Please standby
                    </p>
                  </div>
                </div>
              )}

              {/* Built-in Spectator Ball Reset / Lock Countdowns, Goal Flash & Winner Banner */}
              {spotMatchState && spotMatchState.phase === 'COUNTDOWN' && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="rounded-2xl border border-[#F05A1A]/70 bg-slate-950/90 px-7 py-3 font-display text-4xl font-extrabold text-white shadow-2xl">
                    {Math.ceil(spotMatchState.countdownTimer) >= 3
                      ? '3'
                      : Math.ceil(spotMatchState.countdownTimer) === 2
                        ? '2'
                        : '1'}
                  </div>
                </div>
              )}
              {spotMatchState && spotMatchState.phase === 'PLAYING' && spotMatchState.startFlashTimer > 0 && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="rounded-2xl border border-emerald-400/70 bg-emerald-500/90 px-7 py-3 font-display text-3xl font-extrabold text-white shadow-2xl">
                    START!
                  </div>
                </div>
              )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.goalBannerTimer > 0 &&
                spotMatchState.lastScorer &&
                spotSummary && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="rounded-xl border border-white/25 bg-[#F05A1A]/90 px-4 py-1.5 font-display text-sm font-extrabold text-white shadow-xl">
                      GOAL! ·{' '}
                      {spotMatchState.lastScorer === 'home'
                        ? spotSummary.teamHome
                        : spotSummary.teamAway}{' '}
                      SCORES!
                    </div>
                  </div>
                )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.deadlockCount !== null && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="flex items-center gap-2 rounded-full border border-[#F05A1A]/70 bg-slate-950/90 px-3.5 py-1 font-mono text-[11px] font-bold text-white shadow-lg">
                      <span className="text-amber-300">BALL LOCKED · RESET</span>
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F05A1A] text-xs font-extrabold">
                        {spotMatchState.deadlockCount}
                      </span>
                    </div>
                  </div>
                )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.deadlockCount === null &&
                spotMatchState.idleCountdown !== null && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="rounded-full border border-amber-400/60 bg-slate-950/90 px-3.5 py-1 font-mono text-[11px] font-bold text-amber-300 shadow-lg">
                      BALL IDLE — CENTER IN {spotMatchState.idleCountdown.toFixed(1)}s
                    </div>
                  </div>
                )}
              {spotMatchState && spotMatchState.phase === 'GAME_OVER' && spotSummary && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/55">
                  <div className="rounded-2xl border border-emerald-400/60 bg-slate-950/95 px-6 py-4 text-center shadow-2xl">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                      MATCH COMPLETE
                    </p>
                    <p className="mt-1 font-display text-xl font-extrabold text-emerald-300">
                      {spotSummary.scoreHome > spotSummary.scoreAway
                        ? `${spotSummary.teamHome} WINS!`
                        : spotSummary.scoreAway > spotSummary.scoreHome
                          ? `${spotSummary.teamAway} WINS!`
                          : 'DRAW MATCH!'}
                    </p>
                  </div>
                </div>
              )}

              {cameraMode === 'chase' && spotMatchState && (
                <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center px-2">
                  <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-xl border border-white/15 bg-slate-950/90 p-1.5 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setFollowTarget('all')}
                      className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                        followTarget === 'all'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      All
                    </button>
                    {spotMatchState.robots.map((r) => (
                      <button
                        key={r.slot}
                        type="button"
                        onClick={() => setFollowTarget(r.slot)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
                          followTarget === r.slot
                            ? 'border-white bg-[#F05A1A] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-200'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: resolveRobotHex(r.color) }}
                        />
                        <span>{r.playerName || r.slot.toUpperCase()}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* BOTTOM-RIGHT: MANAGEMENT ROOMS + WAITING AREAS */}
          <section className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-[#F05A1A]">
                  Management · {visibleRooms.length} Active Rooms
                </h2>
                <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
                  Auto-Starts on all READY · Winners auto-move to Waiting Area
                </span>
              </div>
              <button
                type="button"
                onClick={handleOpenAddRoomModal}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 shadow hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Room
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleRooms.map((summary) => {
                const isSpot = spotlightRoomId === summary.roomId;
                const isPlaying = summary.phase === 'PLAYING' || summary.phase === 'COUNTDOWN';

                return (
                  <div
                    key={summary.roomId}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-all ${
                      summary.isWaitingStage
                        ? isSpot
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-amber-500/40 bg-amber-500/5'
                        : isSpot
                          ? 'border-sky-400 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-900/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-display text-xs font-extrabold text-white">
                          {summary.label}
                        </span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                          {modeShortLabel(summary.mode)}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-slate-300">
                          <Users className="h-3 w-3 text-emerald-400" />
                          {summary.connectedCount}/{summary.maxSlots}
                          {summary.phase === 'READY' && summary.connectedCount > 0 && (
                            <span className="text-emerald-300">({summary.readyCount}✓)</span>
                          )}
                        </span>
                        {!summary.isWaitingStage && seedRooms.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSeedRoom(summary.roomId)}
                            title={`Remove ${summary.label}`}
                            className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-red-500/15 hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {summary.waitingForOpponent && (
                      <div className="rounded-md bg-sky-500/15 px-2 py-0.5 text-center font-mono text-[9px] font-bold uppercase text-sky-300">
                        Waiting Area · Robots can warm up!
                      </div>
                    )}

                    <div
                      onClick={() => setSpotlightRoomId(summary.roomId)}
                      className="cursor-pointer"
                      title={`Spectate ${summary.label}`}
                    >
                      <MiniPitchPreview
                        getState={() => roomsRef.current.get(summary.roomId)?.match}
                        active={isSpot}
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg bg-slate-950 px-2 py-1 font-mono text-[10px]">
                      <span className="text-slate-400">
                        CODE:{' '}
                        <strong className="tracking-widest text-amber-300">
                          {summary.roomCode}
                        </strong>
                      </span>
                      <span className="font-bold text-white">
                        {summary.scoreHome} - {summary.scoreAway}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => setQrModalRoomId(summary.roomId)}
                        className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border border-sky-400/40 bg-sky-500/15 py-1.5 font-bold text-sky-300 hover:bg-sky-500/25"
                      >
                        <QrCode className="h-3 w-3" />
                        QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpotlightRoomId(summary.roomId)}
                        className={`inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border py-1.5 font-bold ${
                          isSpot
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </button>
                      <button
                        type="button"
                        disabled={summary.waitingForOpponent}
                        onClick={() =>
                          isPlaying
                            ? togglePauseRoom(summary.roomId)
                            : startRoomMatch(summary.roomId)
                        }
                        className={`inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg py-1.5 font-extrabold disabled:cursor-not-allowed disabled:opacity-40 ${
                          isPlaying
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                      >
                        {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {isPlaying ? 'Pause' : 'Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() => resetRoomMatch(summary.roomId)}
                        className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Reset Room"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* ADD NEW ROOM MODAL (Choose Game Mode 1v1 / 3v3 + Team Names -> Auto-added to Bracket!) */}
      {addRoomModalOpen && (
        <div
          onClick={() => setAddRoomModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-md flex-col gap-4 rounded-3xl border border-emerald-400/40 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="h-5 w-5 text-emerald-400" />
                <h3 className="font-display text-lg font-extrabold text-white">Add New Room</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddRoomModalOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Choose Game Mode for this Room */}
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Select Room Game Mode
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewRoomMode('3v3-cpu')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3.5 transition-all ${
                    newRoomMode === '3v3-cpu'
                      ? 'border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <Swords className="h-6 w-6 text-[#F05A1A]" />
                  <span className="font-display text-sm font-extrabold">3v3 Arena</span>
                  <span className="font-mono text-[10px] opacity-80">6 Players (3 vs 3)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNewRoomMode('2p-1v1')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3.5 transition-all ${
                    newRoomMode === '2p-1v1'
                      ? 'border-sky-400 bg-sky-500/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <Users className="h-6 w-6 text-sky-400" />
                  <span className="font-display text-sm font-extrabold">1v1 Match</span>
                  <span className="font-mono text-[10px] opacity-80">2 Players (1 vs 1)</span>
                </button>
              </div>
            </div>

            {/* Scoring Mode: Custom Target Score Input OR Deathmatch (3:00) */}
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Win Rule &amp; Scoring
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewRoomRule('score')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3 transition-all ${
                    newRoomRule === 'score'
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">Target Score</span>
                  <span className="font-mono text-[10px] opacity-80">Type exact points to win</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewRoomRule('deathmatch')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3 transition-all ${
                    newRoomRule === 'deathmatch'
                      ? 'border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">Deathmatch</span>
                  <span className="font-mono text-[10px] opacity-80">3:00 timer · highest wins</span>
                </button>
              </div>

              {newRoomRule === 'score' && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-slate-950 px-3.5 py-2.5">
                  <label className="font-mono text-xs font-bold text-amber-300">
                    Points to Win (First to):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={newRoomScoreInput}
                    onChange={(e) =>
                      setNewRoomScoreInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                    }
                    placeholder="5"
                    className="w-20 rounded-lg border border-amber-400/60 bg-slate-900 px-2.5 py-1.5 text-center font-mono text-sm font-extrabold text-white outline-none focus:border-amber-300"
                  />
                </div>
              )}
            </div>

            {/* Team Names */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[10px] font-bold uppercase text-sky-400">
                  Left Team
                </label>
                <input
                  type="text"
                  value={newRoomHome}
                  onChange={(e) => setNewRoomHome(e.target.value.slice(0, 14))}
                  placeholder="TEAM A"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-sky-400"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
                  Right Team
                </label>
                <input
                  type="text"
                  value={newRoomAway}
                  onChange={(e) => setNewRoomAway(e.target.value.slice(0, 14))}
                  placeholder="TEAM B"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-[#F05A1A]"
                />
              </div>
            </div>

            <p className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-[10px] text-slate-400">
              Room will be <strong className="text-emerald-300">automatically added to the Bracket</strong>. Odd rooms automatically receive a <strong className="text-amber-300">BYE</strong> into the next Waiting Room!
            </p>

            <button
              type="button"
              onClick={handleConfirmAddRoom}
              className="w-full cursor-pointer rounded-2xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400"
            >
              Create Room &amp; Add to Bracket
            </button>
          </div>
        </div>
      )}

      {/* PER-ROOM QR MODAL */}
      {qrModalRoomId !== null && (
        <div
          onClick={() => setQrModalRoomId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl rounded-3xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setQrModalRoomId(null)}
              className="absolute right-4 top-4 cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="font-display text-lg font-extrabold text-white">
              {roomsRef.current.get(qrModalRoomId)?.label} QR Codes ·{' '}
              <span className="font-mono text-amber-300">
                CODE {roomsRef.current.get(qrModalRoomId)?.host.roomCode}
              </span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Players scan the <strong className="text-emerald-300">Player Join QR</strong> to join
              &amp; tap READY. Projectors scan the{' '}
              <strong className="text-sky-300">Spectator QR</strong> to watch only.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-emerald-300">
                  1. Player Controller QR
                </span>
                {qrImages.player ? (
                  <img
                    src={qrImages.player}
                    alt="Player Join QR"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoomId);
                    if (!rt) return;
                    void navigator.clipboard?.writeText(
                      buildRoomJoinUrl(rt.host.roomCode, rt.match.mode),
                    );
                    setCopiedType('player');
                    window.setTimeout(() => setCopiedType(null), 1500);
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  {copiedType === 'player' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedType === 'player' ? 'Copied Player Link!' : 'Copy Player Link'}
                </button>
              </div>

              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-sky-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-sky-300">
                  2. Watch-Only Spectator QR
                </span>
                {qrImages.spectator ? (
                  <img
                    src={qrImages.spectator}
                    alt="Spectator Watch QR"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoomId);
                    if (!rt) return;
                    void navigator.clipboard?.writeText(buildSpectatorUrl(rt.host.roomCode));
                    setCopiedType('spectator');
                    window.setTimeout(() => setCopiedType(null), 1500);
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 py-2 font-mono text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                >
                  {copiedType === 'spectator' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedType === 'spectator' ? 'Copied Spectator Link!' : 'Copy Spectator Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
