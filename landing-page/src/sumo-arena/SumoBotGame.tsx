import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Camera,
  Check,
  Copy,
  FlipHorizontal2,
  Gamepad2,
  Keyboard,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ColorWheelPicker } from '../soccer-arena/ColorWheelPicker';
import { resolveRobotHex } from '../soccer-arena/types';
import { ErovoutikaSteerWing, ErovoutikaThrottleWing } from '../soccer-arena/ErovoutikaSideDock';
import { MobileJoystick, type JoystickOutput } from '../soccer-arena/MobileJoystick';
import {
  buildRoomJoinUrl,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type ControllerDrivePacket,
  type WirelessHostStatus,
} from '../soccer-arena/wirelessLink';
import { setSoundMuted } from '../soccer-arena/soundFx';
import {
  MatchBroadcastOverlay,
  ReplayRingBuffer,
  deriveStakesBanner,
  unlockRobotAnnouncer,
  useMatchBroadcastSequence,
  type ReplayFrame,
} from '../shared/cinematics';
import {
  lerpAngle,
  sampleReplayFramePair,
} from '../shared/cinematics/matchBroadcastTypes';
import {
  loadPcKeybinds,
  PC_KEYBINDS_UPDATED_EVENT,
  type PcKeybinds,
} from '../shared/pcKeybinds';
import { PcKeyMountPanel } from '../shared/PcKeyMountPanel';
import { GameSettingsMenuModal } from '../shared/GameSettingsMenuModal';
import {
  computeSumoCpuInput,
  createInitialSumoMatch,
  resetSumoRound,
  stepSumoPhysics,
} from './sumoPhysics';
import { createSumoArenaScene, type SumoSceneController } from './sumoScene';
import {
  playBoostSurge,
  playCountdownBeep,
  playEdgePulse,
  playLaunchCue,
  playRingOutSound,
  playSumoImpact,
  playTireChirp,
  setSumoMuted,
} from './sumoSound';
import type {
  SumoCameraMode,
  SumoCollisionFX,
  SumoControlStyle,
  SumoDifficulty,
  SumoInput,
  SumoMatchPhase,
  SumoMatchState,
  SumoPlayMode,
} from './types';

interface SumoReplayBotSnap {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  wheelDist: number;
  boostEnergy: number;
  boostActive: boolean;
  anchorActive: boolean;
  scoopedTimer: number;
  edgeDanger: number;
  ringOut: boolean;
  fallY: number;
  fallPitch: number;
  fallRoll: number;
  name: string;
}

interface SumoReplaySnapshot {
  scoreP1: number;
  scoreP2: number;
  roundTimeLeft: number;
  roundNumber: number;
  shakeIntensity: number;
  lastCollision: SumoCollisionFX | null;
  bots: [SumoReplayBotSnap, SumoReplayBotSnap];
}

function captureSumoReplaySnapshot(state: SumoMatchState): SumoReplaySnapshot {
  const snapBot = (b: SumoMatchState['bots'][number]): SumoReplayBotSnap => ({
    x: b.x,
    z: b.z,
    vx: b.vx,
    vz: b.vz,
    yaw: b.yaw,
    wheelDist: b.wheelDist,
    boostEnergy: b.boostEnergy,
    boostActive: b.boostActive,
    anchorActive: Boolean(b.anchorActive),
    scoopedTimer: b.scoopedTimer ?? 0,
    edgeDanger: b.edgeDanger,
    ringOut: b.ringOut,
    fallY: b.fallY,
    fallPitch: b.fallPitch,
    fallRoll: b.fallRoll,
    name: b.name,
  });
  return {
    scoreP1: state.scoreP1,
    scoreP2: state.scoreP2,
    roundTimeLeft: state.roundTimeLeft,
    roundNumber: state.roundNumber,
    shakeIntensity: state.shakeIntensity,
    lastCollision: state.lastCollision ? { ...state.lastCollision } : null,
    bots: [snapBot(state.bots[0]), snapBot(state.bots[1])],
  };
}

function applyInterpolatedSumoReplaySnapshot(
  dst: SumoMatchState,
  snapA: SumoReplaySnapshot,
  snapB: SumoReplaySnapshot,
  alpha: number,
): void {
  const t = Math.max(0, Math.min(1, alpha));
  const pick = t >= 0.5 ? snapB : snapA;
  dst.phase = 'PLAYING';
  dst.hideOpponentSide = null;
  dst.scoreP1 = pick.scoreP1;
  dst.scoreP2 = pick.scoreP2;
  dst.roundTimeLeft = snapA.roundTimeLeft + (snapB.roundTimeLeft - snapA.roundTimeLeft) * t;
  dst.roundNumber = pick.roundNumber;
  dst.shakeIntensity = 0;
  dst.lastCollision = pick.lastCollision;
  for (let i = 0; i < 2; i += 1) {
    const ba = snapA.bots[i];
    const bb = snapB.bots[i];
    const bp = t >= 0.5 ? bb : ba;
    const b = dst.bots[i];
    b.hidden = false;
    b.x = ba.x + (bb.x - ba.x) * t;
    b.z = ba.z + (bb.z - ba.z) * t;
    b.vx = ba.vx + (bb.vx - ba.vx) * t;
    b.vz = ba.vz + (bb.vz - ba.vz) * t;
    b.yaw = lerpAngle(ba.yaw, bb.yaw, t);
    b.wheelDist = ba.wheelDist + (bb.wheelDist - ba.wheelDist) * t;
    b.boostEnergy = ba.boostEnergy + (bb.boostEnergy - ba.boostEnergy) * t;
    b.boostActive = bp.boostActive;
    b.anchorActive = bp.anchorActive;
    b.scoopedTimer = ba.scoopedTimer + (bb.scoopedTimer - ba.scoopedTimer) * t;
    b.edgeDanger = ba.edgeDanger + (bb.edgeDanger - ba.edgeDanger) * t;
    b.ringOut = bp.ringOut;
    b.fallY = ba.fallY + (bb.fallY - ba.fallY) * t;
    b.fallPitch = ba.fallPitch + (bb.fallPitch - ba.fallPitch) * t;
    b.fallRoll = ba.fallRoll + (bb.fallRoll - ba.fallRoll) * t;
    b.name = bp.name;
  }
}

const CAMERA_ORDER: SumoCameraMode[] = ['overhead', 'top', 'chase'];
const CAMERA_LABELS: Record<SumoCameraMode, string> = {
  overhead: 'Overhead',
  top: 'Top View',
  chase: 'Chase',
};

const DIFFICULTY_ORDER: SumoDifficulty[] = ['easy', 'medium', 'hard'];
const DIFFICULTY_LABELS: Record<SumoDifficulty, string> = {
  easy: 'Easy',
  medium: 'Med',
  hard: 'Hard',
};

const FIXED_HIGH_SPEED = 9;

interface HudSnapshot {
  phase: SumoMatchPhase;
  roundNumber: number;
  targetWins: number;
  scoreP1: number;
  scoreP2: number;
  roundTimeLeft: number;
  countdownCeil: number;
  p1Name: string;
  p2Name: string;
  p1Boost: number;
  p2Boost: number;
  p1BoostActive: boolean;
  p2BoostActive: boolean;
  p1BoostLocked: boolean;
  p2BoostLocked: boolean;
  p1Ready: boolean;
  p2Ready: boolean;
  lastRoundWinner: 'p1' | 'p2' | 'draw' | null;
  lastRoundReason: string;
  matchWinner: 'p1' | 'p2' | null;
}

function makeHudSnapshot(s: SumoMatchState): HudSnapshot {
  return {
    phase: s.phase,
    roundNumber: s.roundNumber,
    targetWins: s.targetWins,
    scoreP1: s.scoreP1,
    scoreP2: s.scoreP2,
    roundTimeLeft: s.roundTimeLeft,
    countdownCeil: Math.ceil(s.countdownTimer),
    p1Name: s.bots[0].name,
    p2Name: s.bots[1].name,
    p1Boost: s.bots[0].boostEnergy,
    p2Boost: s.bots[1].boostEnergy,
    p1BoostActive: s.bots[0].boostActive,
    p2BoostActive: s.bots[1].boostActive,
    p1BoostLocked: Boolean(s.bots[0].boostLockedOut),
    p2BoostLocked: Boolean(s.bots[1].boostLockedOut),
    p1Ready: s.p1Ready,
    p2Ready: s.p2Ready,
    lastRoundWinner: s.lastRoundWinner,
    lastRoundReason: s.lastRoundReason,
    matchWinner: s.matchWinner,
  };
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface SumoBotGameProps {
  /** Optional callback to return to the E-Sumo role chooser */
  onBackToRoles?: () => void;
  /** Optional initial mode when launched from a specific card */
  initialPlayMode?: SumoPlayMode;
  /** True when embedded inside ESumoPage's Practice Match outer header (matches SoccerBotArena practiceSolo) */
  embedded?: boolean;
}

const COLOR_PRESETS = ['#F05A1A', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#F8FAFC'] as const;

export function SumoBotGame({
  onBackToRoles,
  initialPlayMode = '1vcpu',
  embedded = false,
}: SumoBotGameProps = {}) {
  const base = import.meta.env.BASE_URL;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SumoSceneController | null>(null);

  const [playMode, setPlayMode] = useState<SumoPlayMode>(initialPlayMode);
  const [difficulty, setDifficulty] = useState<SumoDifficulty>('medium');
  const [targetWins, setTargetWins] = useState<number>(2);
  const [cameraMode, setCameraMode] = useState<SumoCameraMode>('overhead');
  const [flippedOverhead, setFlippedOverhead] = useState<boolean>(false);
  const [touchControlStyle, setTouchControlStyle] = useState<SumoControlStyle>('joystick');
  const [muted, setMuted] = useState<boolean>(false);
  const [paused, setPaused] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [, setFightFlash] = useState<boolean>(false);
  const [mobileBoostP1, setMobileBoostP1] = useState<boolean>(false);
  const [mobileAnchorP1, setMobileAnchorP1] = useState<boolean>(false);
  const [gameMenuOpen, setGameMenuOpen] = useState<boolean>(false);
  const [phoneSettingsOpen, setPhoneSettingsOpen] = useState<boolean>(false);
  const [kbControlsOpen, setKbControlsOpen] = useState<boolean>(false);
  const pausedByMenuRef = useRef<boolean>(false);
  const [pcKeybinds, setPcKeybinds] = useState<PcKeybinds>(() => loadPcKeybinds());
  const pcKeybindsRef = useRef<PcKeybinds>(pcKeybinds);
  pcKeybindsRef.current = pcKeybinds;
  useEffect(() => {
    const sync = () => setPcKeybinds(loadPcKeybinds());
    window.addEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Car Color Customizer (matches SoccerBotArena ColorWheelPicker — separate Chassis Body + Front Blade/Arm)
  const [p1ColorHex, setP1ColorHex] = useState<string>('#F05A1A');
  const [p2ColorHex, setP2ColorHex] = useState<string>('#0EA5E9');
  const [p1ArmColorHex, setP1ArmColorHex] = useState<string>('#1E293B');
  const [p2ArmColorHex, setP2ArmColorHex] = useState<string>('#1E293B');
  const botColorsRef = useRef({
    p1Body: '#F05A1A',
    p2Body: '#0EA5E9',
    p1Arm: '#1E293B',
    p2Arm: '#1E293B',
  });
  botColorsRef.current = {
    p1Body: p1ColorHex,
    p2Body: p2ColorHex,
    p1Arm: p1ArmColorHex,
    p2Arm: p2ArmColorHex,
  };
  const [colorModalOpen, setColorModalOpen] = useState<boolean>(false);
  const [colorEditSlot, setColorEditSlot] = useState<'p1' | 'p2'>('p1');
  const [colorEditPart, setColorEditPart] = useState<'body' | 'arm'>('body');
  const [readyColorSlot, setReadyColorSlot] = useState<'p1' | 'p2'>('p1');
  const [readyColorPart, setReadyColorPart] = useState<'body' | 'arm'>('body');
  const [readyColorWheelOpen, setReadyColorWheelOpen] = useState<boolean>(false);
  const [copiedJoinUrl, setCopiedJoinUrl] = useState<boolean>(false);

  // Global Erovoutika Phone QR Controller (identical to E-Robot Soccer)
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [wirelessStatus, setWirelessStatus] = useState<WirelessHostStatus | null>(null);
  const wirelessHostRef = useRef<ArenaWirelessHost | null>(null);
  const phoneDriveRef = useRef<{
    p1: { throttle: number; turn: number; speedLevel: number; boost: boolean; controlMode?: 'arcade' | 'car'; at: number } | null;
    p2: { throttle: number; turn: number; speedLevel: number; boost: boolean; controlMode?: 'arcade' | 'car'; at: number } | null;
  }>({ p1: null, p2: null });
  const prevPhoneReadyRef = useRef<{ p1: boolean; p2: boolean }>({ p1: false, p2: false });

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    );
    return coarse || uaMobile || 'ontouchstart' in window;
  });

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => {
    if (typeof window === 'undefined') return { w: 1280, h: 800 };
    const vv = window.visualViewport;
    return {
      w: Math.round(vv?.width ?? window.innerWidth),
      h: Math.round(vv?.height ?? window.innerHeight),
    };
  });

  const matchRef = useRef<SumoMatchState>(
    createInitialSumoMatch({ playMode: initialPlayMode, difficulty: 'medium', targetWins: 2 }),
  );
  const [hud, setHud] = useState<HudSnapshot>(() => makeHudSnapshot(matchRef.current));

  // Tekken Broadcast Cinematics + 5.0s Winning Ring-Out Highlight Replay
  const broadcast = useMatchBroadcastSequence();
  const broadcastRef = useRef(broadcast);
  broadcastRef.current = broadcast;
  const replayBufferRef = useRef<ReplayRingBuffer<SumoReplaySnapshot>>(
    new ReplayRingBuffer<SumoReplaySnapshot>(170, 33),
  );
  const frozenReplayRef = useRef<Array<ReplayFrame<SumoReplaySnapshot>>>([]);
  const replayScratchRef = useRef<SumoMatchState>(
    createInitialSumoMatch({ playMode: initialPlayMode, difficulty: 'medium', targetWins: 2 }),
  );
  const introHoldRef = useRef<boolean>(false);
  const matchOverSeqStartedRef = useRef<boolean>(false);
  const [showMatchOverModal, setShowMatchOverModal] = useState<boolean>(false);

  const keysRef = useRef<Set<string>>(new Set());
  const touchP1Ref = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const touchP2Ref = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const eroThrottleRef = useRef<number>(0);
  const eroTurnRef = useRef<number>(0);
  const mobileBoostP1Ref = useRef<boolean>(false);
  const mobileAnchorP1Ref = useRef<boolean>(false);
  const gripBtnRef = useRef<HTMLButtonElement>(null);
  const gripTouchIdsRef = useRef<Set<number>>(new Set());
  const gripMousePointerIdRef = useRef<number | null>(null);
  const pendingSnapPivotRef = useRef<{ p1: -1 | 0 | 1; p2: -1 | 0 | 1 }>({ p1: 0, p2: 0 });
  const lastDirTapRef = useRef<Record<string, number>>({});
  const cameraModeRef = useRef<SumoCameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const touchControlStyleRef = useRef<SumoControlStyle>(touchControlStyle);
  touchControlStyleRef.current = touchControlStyle;
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const fightTimerRef = useRef<number | null>(null);

  const syncHudNow = useCallback(() => {
    setHud(makeHudSnapshot(matchRef.current));
  }, []);

  const triggerFightFlash = useCallback(() => {
    setFightFlash(true);
    if (fightTimerRef.current !== null) window.clearTimeout(fightTimerRef.current);
    fightTimerRef.current = window.setTimeout(() => {
      setFightFlash(false);
      fightTimerRef.current = null;
    }, 650);
  }, []);

  // Track iOS/Android visualViewport + pointer capability + orientation
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    const updateViewport = () => {
      const vv = window.visualViewport;
      setViewport({
        w: Math.round(vv?.width ?? window.innerWidth),
        h: Math.round(vv?.height ?? window.innerHeight),
      });
      const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent,
      );
      setIsTouchDevice(Boolean(mq?.matches) || uaMobile || 'ontouchstart' in window);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    mq?.addEventListener?.('change', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      mq?.removeEventListener?.('change', updateViewport);
    };
  }, []);

  // Track browser fullscreen state (Android/Desktop native fullscreen)
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && !isTouchDevice) {
        setIsFullscreen(false);
      } else if (document.fullscreenElement) {
        setIsFullscreen(true);
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [isTouchDevice]);

  // Mount Three.js Sumo Arena Scene once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const ctrl = createSumoArenaScene(host, cameraMode);
    sceneRef.current = ctrl;

    const onResize = () => ctrl.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      ctrl.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync camera mode & flip into scene controller
  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setFlippedOverhead(flippedOverhead);
  }, [flippedOverhead]);

  // Sync live custom robot colors into 3D scene
  useEffect(() => {
    sceneRef.current?.setBotColors(p1ColorHex, p2ColorHex, p1ArmColorHex, p2ArmColorHex);
  }, [p1ColorHex, p2ColorHex, p1ArmColorHex, p2ArmColorHex]);

  // Cleanup wireless phone host on unmount
  useEffect(() => {
    return () => {
      wirelessHostRef.current?.destroy();
      wirelessHostRef.current = null;
    };
  }, []);

  const ensureWirelessHost = useCallback(() => {
    if (wirelessHostRef.current) return wirelessHostRef.current;
    const host = createArenaWirelessHost({
      initialMode: '2p-1v1',
      initialTeamNames: { home: 'P1', away: 'P2' },
      initialMatchPhase: 'READY',
      onStatus: (status) => {
        setWirelessStatus(status);
        // Sync Phone Controller READY button directly into E-Sumo Positioning / Ready flow
        // Track edge transitions via prevPhoneReadyRef so desktop Ready toggles or phase resets never wipe phone Ready.
        const st = matchRef.current;
        const nextP1Ready = Boolean(status.readySlots.p1);
        const nextP2Ready = Boolean(status.readySlots.p2);
        const p1Changed = nextP1Ready !== prevPhoneReadyRef.current.p1;
        const p2Changed = nextP2Ready !== prevPhoneReadyRef.current.p2;
        prevPhoneReadyRef.current = { p1: nextP1Ready, p2: nextP2Ready };

        if (st.phase === 'READY' && ((p1Changed && nextP1Ready) || (p2Changed && nextP2Ready))) {
          resetSumoRound(st, 'POSITIONING');
          if (nextP1Ready) st.p1Ready = true;
          if (st.playMode === '1vcpu') st.p2Ready = true;
          else if (nextP2Ready) st.p2Ready = true;
          playCountdownBeep(false);
          syncHudNow();
        } else if (st.phase === 'POSITIONING') {
          let changed = false;
          if (status.connectedSlots.p1 && p1Changed && st.p1Ready !== nextP1Ready) {
            st.p1Ready = nextP1Ready;
            changed = true;
          }
          if (st.playMode === '1vcpu') {
            if (!st.p2Ready) {
              st.p2Ready = true;
              changed = true;
            }
          } else if (status.connectedSlots.p2 && p2Changed && st.p2Ready !== nextP2Ready) {
            st.p2Ready = nextP2Ready;
            changed = true;
          }
          if (changed) {
            playCountdownBeep(false);
            syncHudNow();
          }
        }
      },
      onProfileChange: (profile) => {
        const cleanName = profile.playerName?.trim();
        if (profile.slot === 'p1') {
          if (cleanName) matchRef.current.bots[0].name = cleanName.slice(0, 14).toUpperCase();
          if (profile.bodyColor) setP1ColorHex(resolveRobotHex(profile.bodyColor));
          if (profile.armColor) setP1ArmColorHex(resolveRobotHex(profile.armColor));
          syncHudNow();
        } else if (profile.slot === 'p2' && matchRef.current.playMode === '1v1-local') {
          if (cleanName) matchRef.current.bots[1].name = cleanName.slice(0, 14).toUpperCase();
          if (profile.bodyColor) setP2ColorHex(resolveRobotHex(profile.bodyColor));
          if (profile.armColor) setP2ArmColorHex(resolveRobotHex(profile.armColor));
          syncHudNow();
        }
      },
      onDrive: (pkt: ControllerDrivePacket) => {
        const rawBoost = Boolean((pkt as { boost?: unknown }).boost) || pkt.speedLevel >= 10;
        const slotKey: 'p1' | 'p2' = pkt.slot === 'p2' ? 'p2' : 'p1';
        phoneDriveRef.current[slotKey] = {
          throttle: pkt.throttle,
          turn: pkt.turn,
          speedLevel: FIXED_HIGH_SPEED,
          boost: rawBoost,
          controlMode: pkt.controlMode === 'car' ? 'car' : 'arcade',
          at: performance.now(),
        };
      },
      onAction: (pkt) => {
        if (pkt.action === 'pause') {
          if (matchRef.current.phase === 'PLAYING') setPaused((p) => !p);
        } else if (pkt.action === 'start') {
          const st = matchRef.current;
          if (st.phase === 'POSITIONING') {
            if (pkt.slot === 'p2' && st.playMode === '1v1-local') st.p2Ready = true;
            else {
              st.p1Ready = true;
              if (st.playMode === '1vcpu') st.p2Ready = true;
            }
            playCountdownBeep(false);
            syncHudNow();
          } else if (st.phase === 'READY') {
            resetSumoRound(st, 'POSITIONING');
            if (st.playMode === '1vcpu') {
              st.p1Ready = true;
              st.p2Ready = true;
            }
            playCountdownBeep(false);
            syncHudNow();
          } else if (st.phase === 'MATCH_OVER') {
            introHoldRef.current = false;
            matchOverSeqStartedRef.current = false;
            setShowMatchOverModal(false);
            frozenReplayRef.current = [];
            replayBufferRef.current.clear();
            broadcastRef.current.resetSequence();
            st.scoreP1 = 0;
            st.scoreP2 = 0;
            st.roundNumber = 1;
            st.matchWinner = null;
            resetSumoRound(st, 'POSITIONING');
            prevPhoneReadyRef.current = { p1: false, p2: false };
            wirelessHostRef.current?.resetReadyStates();
            syncHudNow();
          }
        } else if (pkt.action === 'restart') {
          introHoldRef.current = false;
          matchOverSeqStartedRef.current = false;
          setShowMatchOverModal(false);
          frozenReplayRef.current = [];
          replayBufferRef.current.clear();
          broadcastRef.current.resetSequence();
          const st = matchRef.current;
          resetSumoRound(st, 'POSITIONING');
          prevPhoneReadyRef.current = { p1: false, p2: false };
          wirelessHostRef.current?.resetReadyStates();
          syncHudNow();
        } else if (pkt.action === 'camera') {
          setCameraMode((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length]);
        }
      },
    });
    wirelessHostRef.current = host;
    const joinUrl = buildRoomJoinUrl(host.roomCode, '2p-1v1');
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#060D19', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
    return host;
  }, [syncHudNow]);

  const handleOpenPhoneQr = useCallback(() => {
    ensureWirelessHost();
    setQrModalOpen(true);
  }, [ensureWirelessHost]);

  // Sync mute state (Sumo SFX + Ultron robot announcer + connected Phone Controller auto-audio routing)
  useEffect(() => {
    setSumoMuted(muted);
    setSoundMuted(muted);
    const host = wirelessHostRef.current;
    if (host) {
      const m = matchRef.current;
      const lobbyPhase =
        m.phase === 'MATCH_OVER'
          ? 'GAME_OVER'
          : m.phase === 'PLAYING'
            ? 'PLAYING'
            : m.phase === 'COUNTDOWN' || m.phase === 'REVEAL'
              ? 'COUNTDOWN'
              : 'READY';
      host.updateLobbyMeta(
        '2p-1v1',
        {
          home: m.bots[0]?.name || 'YOU',
          away: m.bots[1]?.name || (m.playMode === '1vcpu' ? 'CPU' : 'P2'),
        },
        lobbyPhase,
        { screenMuted: muted },
      );
    }
  }, [muted, wirelessStatus?.hostReady, wirelessStatus?.connectedSlots]);

  // Unlock Ultron robot announcer on first user gesture
  useEffect(() => {
    const onGesture = () => {
      unlockRobotAnnouncer();
    };
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  // Rebuild match when pre-match setup options change while in READY
  const configureMatch = useCallback(
    (
      nextMode: SumoPlayMode,
      nextDiff: SumoDifficulty,
      nextTarget: number,
      startImmediately = false,
    ) => {
      setPlayMode(nextMode);
      setDifficulty(nextDiff);
      setTargetWins(nextTarget);
      pausedByMenuRef.current = false;
      setPaused(false);
      setMobileBoostP1(false);
      mobileBoostP1Ref.current = false;
      setMobileAnchorP1(false);
      mobileAnchorP1Ref.current = false;
      pendingSnapPivotRef.current = { p1: 0, p2: 0 };
      introHoldRef.current = false;
      matchOverSeqStartedRef.current = false;
      setShowMatchOverModal(false);
      frozenReplayRef.current = [];
      replayBufferRef.current.clear();
      broadcastRef.current.resetSequence();
      const fresh = createInitialSumoMatch({
        playMode: nextMode,
        difficulty: nextDiff,
        targetWins: nextTarget,
      });
      if (startImmediately) {
        resetSumoRound(fresh, 'POSITIONING');
      }
      matchRef.current = fresh;
      syncHudNow();
    },
    [syncHudNow],
  );

  const handleStartFight = useCallback(() => {
    unlockRobotAnnouncer();
    setReadyColorWheelOpen(false);
    const st = matchRef.current;
    if (st.phase === 'POSITIONING') {
      st.p1Ready = true;
      if (st.playMode === '1vcpu') st.p2Ready = true;
      playCountdownBeep(false);
      syncHudNow();
      return;
    }
    if (st.phase === 'READY' && (st.roundNumber > 1 || st.scoreP1 > 0 || st.scoreP2 > 0)) {
      resetSumoRound(st, 'POSITIONING');
      syncHudNow();
      return;
    }
    configureMatch(playMode, difficulty, targetWins, true);
  }, [configureMatch, difficulty, playMode, syncHudNow, targetWins]);

  const handleToggleSlotReady = useCallback(
    (slot: 'p1' | 'p2') => {
      unlockRobotAnnouncer();
      const st = matchRef.current;
      if (st.phase !== 'POSITIONING') return;
      if (slot === 'p1') st.p1Ready = !st.p1Ready;
      else st.p2Ready = !st.p2Ready;
      playCountdownBeep(false);
      syncHudNow();
    },
    [syncHudNow],
  );

  const handleRestartRound = useCallback(() => {
    unlockRobotAnnouncer();
    pausedByMenuRef.current = false;
    setPaused(false);
    setMobileBoostP1(false);
    mobileBoostP1Ref.current = false;
    setMobileAnchorP1(false);
    mobileAnchorP1Ref.current = false;
    pendingSnapPivotRef.current = { p1: 0, p2: 0 };
    introHoldRef.current = false;
    matchOverSeqStartedRef.current = false;
    setShowMatchOverModal(false);
    frozenReplayRef.current = [];
    replayBufferRef.current.clear();
    broadcastRef.current.resetSequence();
    const st = matchRef.current;
    if (st.phase === 'READY' || st.phase === 'MATCH_OVER') {
      configureMatch(playMode, difficulty, targetWins, true);
      return;
    }
    resetSumoRound(st, 'POSITIONING');
    syncHudNow();
  }, [configureMatch, difficulty, playMode, syncHudNow, targetWins]);

  const handleReturnToSetup = useCallback(() => {
    configureMatch(playMode, difficulty, targetWins, false);
  }, [configureMatch, difficulty, playMode, targetWins]);

  const handleCycleCamera = useCallback(() => {
    setCameraMode((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length]);
  }, []);

  const handleCycleDifficulty = useCallback(() => {
    const next = DIFFICULTY_ORDER[(DIFFICULTY_ORDER.indexOf(difficulty) + 1) % DIFFICULTY_ORDER.length];
    const inReady = matchRef.current.phase === 'READY';
    configureMatch(playMode, next, targetWins, !inReady);
  }, [configureMatch, difficulty, playMode, targetWins]);

  const handleToggleMode = useCallback(() => {
    const next: SumoPlayMode = playMode === '1vcpu' ? '1v1-local' : '1vcpu';
    const inReady = matchRef.current.phase === 'READY';
    configureMatch(next, difficulty, targetWins, !inReady);
  }, [configureMatch, difficulty, playMode, targetWins]);

  const handleOpenGameMenu = useCallback(() => {
    const st = matchRef.current;
    if (
      (playMode === '1vcpu' || playMode === '1v1-local') &&
      (st.phase === 'PLAYING' || st.phase === 'COUNTDOWN') &&
      !pausedRef.current
    ) {
      pausedByMenuRef.current = true;
      setPaused(true);
    }
    setGameMenuOpen(true);
  }, [playMode]);

  const handleCloseGameMenu = useCallback(() => {
    setGameMenuOpen(false);
    if (pausedByMenuRef.current) {
      pausedByMenuRef.current = false;
      setPaused(false);
    }
  }, []);

  const handleExitFromMenu = useCallback(() => {
    setGameMenuOpen(false);
    pausedByMenuRef.current = false;
    if (onBackToRoles) {
      onBackToRoles();
    } else {
      window.location.href = `${base}?entered=1`;
    }
  }, [base, onBackToRoles]);

  const handleToggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
          await rootRef.current.requestFullscreen();
        }
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (o: string) => Promise<void>;
        };
        if (isTouchDevice && orient?.lock) {
          await orient.lock('landscape').catch(() => {});
        }
      } catch {
        // iOS Safari falls back to CSS-rotated fullscreen cleanly
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        screen.orientation?.unlock?.();
      } catch {
        // ignore
      }
    }
  }, [isFullscreen, isTouchDevice]);

  // Keyboard listeners
  useEffect(() => {
    const GAME_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyE',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ShiftLeft',
      'ShiftRight',
      'Slash',
      'Space',
      'Enter',
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (GAME_CODES.has(e.code)) {
        e.preventDefault();
        keysRef.current.add(e.code);
      }

      if (e.repeat) return;

      // Double-tap Left/Right (within 260ms) triggers Snap-Pivot / Matador Sidestep
      const kb = pcKeybindsRef.current;
      if (
        e.code === kb.left ||
        e.code === kb.right ||
        e.code === kb.p2Left ||
        e.code === kb.p2Right
      ) {
        const nowTap = performance.now();
        const prevTap = lastDirTapRef.current[e.code] ?? 0;
        lastDirTapRef.current[e.code] = nowTap;
        if (nowTap - prevTap > 35 && nowTap - prevTap <= 260) {
          lastDirTapRef.current[e.code] = 0;
          const is1v1 = matchRef.current.playMode === '1v1-local';
          if (e.code === kb.left) pendingSnapPivotRef.current.p1 = -1;
          else if (e.code === kb.right) pendingSnapPivotRef.current.p1 = 1;
          else if (e.code === kb.p2Left) {
            if (is1v1) pendingSnapPivotRef.current.p2 = -1;
            else pendingSnapPivotRef.current.p1 = -1;
          } else if (e.code === kb.p2Right) {
            if (is1v1) pendingSnapPivotRef.current.p2 = 1;
            else pendingSnapPivotRef.current.p1 = 1;
          }
        }
      }

      if (e.code === kb.pause) {
        if (matchRef.current.phase === 'PLAYING') {
          setPaused((p) => !p);
        }
        return;
      }
      if (e.code === 'KeyR') {
        handleRestartRound();
        return;
      }
      if (e.code === kb.camera) {
        handleCycleCamera();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const clearKeysAndPauseCpu = () => {
      keysRef.current.clear();
      const st = matchRef.current;
      // Auto-pause vs CPU when switching tabs or leaving the window; keep 1v1 human matches running (local keys released only)
      if (st.playMode === '1vcpu' && (st.phase === 'PLAYING' || st.phase === 'COUNTDOWN')) {
        setPaused(true);
      }
    };

    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        clearKeysAndPauseCpu();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeysAndPauseCpu);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeysAndPauseCpu);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [handleCycleCamera, handleRestartRound]);

  // Cleanup fight flash timer
  useEffect(() => {
    return () => {
      if (fightTimerRef.current !== null) window.clearTimeout(fightTimerRef.current);
    };
  }, []);

  // 60fps Animation & Physics Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSync = 0;
    let lastPhoneFrameAt = 0;
    let lastBroadcastSumoPhase: SumoMatchPhase | null = null;

    const readInputs = (state: SumoMatchState, nowSec: number): [SumoInput, SumoInput] => {
      const keys = keysRef.current;
      const lvl = FIXED_HIGH_SPEED;
      const is1v1 = state.playMode === '1v1-local';
      const nowMs = performance.now();
      const camIsChase = cameraModeRef.current === 'chase';
      const defaultControlMode: 'arcade' | 'car' = camIsChase ? 'car' : 'arcade';

      // P1 keyboard (customizable via PC Key Mount; defaults WASD + L-Shift Boost + Space Anchor)
      const kb = pcKeybindsRef.current;
      let p1Throttle =
        (keys.has(kb.forward) || (!is1v1 && keys.has('ArrowUp')) ? 1 : 0) -
        (keys.has(kb.backward) || (!is1v1 && keys.has('ArrowDown')) ? 1 : 0);
      let p1Steer =
        (keys.has(kb.right) || (!is1v1 && keys.has('ArrowRight')) ? 1 : 0) -
        (keys.has(kb.left) || (!is1v1 && keys.has('ArrowLeft')) ? 1 : 0);
      let p1Boost = keys.has(kb.boost) || mobileBoostP1Ref.current;
      const p1Anchor =
        keys.has(kb.anchor) ||
        (!is1v1 && keys.has(kb.p2Anchor)) ||
        mobileAnchorP1Ref.current;
      const p1SnapPivot = pendingSnapPivotRef.current.p1;
      pendingSnapPivotRef.current.p1 = 0;
      let p1Speed = lvl;
      let p1Mode: 'arcade' | 'car' = defaultControlMode;

      // Mobile touch controls (Erovoutika hardware wings OR Joystick)
      if (touchControlStyleRef.current === 'erovoutika') {
        if (Math.abs(eroThrottleRef.current) > 0.02 || Math.abs(eroTurnRef.current) > 0.02) {
          p1Throttle = eroThrottleRef.current;
          p1Steer = -eroTurnRef.current;
          p1Mode = 'car';
        }
      } else if (touchP1Ref.current.active) {
        p1Throttle = touchP1Ref.current.throttle;
        p1Steer = -touchP1Ref.current.turn;
        p1Mode = defaultControlMode;
      }

      // Global Phone QR Controller (P1) — seamless override when fresh (<2.5s)
      const phoneP1 = phoneDriveRef.current.p1;
      if (phoneP1 && nowMs - phoneP1.at < 2500) {
        p1Throttle = phoneP1.throttle;
        p1Steer = -phoneP1.turn;
        p1Boost = p1Boost || phoneP1.boost;
        p1Speed = phoneP1.speedLevel;
        p1Mode = phoneP1.controlMode === 'car' || camIsChase ? 'car' : 'arcade';
      }

      const inputP1: SumoInput = {
        throttle: p1Throttle,
        steer: p1Steer,
        boost: p1Boost,
        anchor: p1Anchor,
        snapPivot: p1SnapPivot,
        speedLevel: p1Speed,
        controlMode: p1Mode,
      };

      let inputP2: SumoInput;
      if (is1v1) {
        let p2Throttle = (keys.has(kb.p2Forward) ? 1 : 0) - (keys.has(kb.p2Backward) ? 1 : 0);
        let p2Steer = (keys.has(kb.p2Right) ? 1 : 0) - (keys.has(kb.p2Left) ? 1 : 0);
        let p2Boost = keys.has(kb.p2Boost);
        const p2Anchor = keys.has(kb.p2Anchor);
        const p2SnapPivot = pendingSnapPivotRef.current.p2;
        pendingSnapPivotRef.current.p2 = 0;
        let p2Speed = lvl;
        let p2Mode: 'arcade' | 'car' = defaultControlMode;
        if (touchP2Ref.current.active) {
          p2Throttle = touchP2Ref.current.throttle;
          p2Steer = -touchP2Ref.current.turn;
        }
        const phoneP2 = phoneDriveRef.current.p2;
        if (phoneP2 && nowMs - phoneP2.at < 2500) {
          p2Throttle = phoneP2.throttle;
          p2Steer = -phoneP2.turn;
          p2Boost = p2Boost || phoneP2.boost;
          p2Speed = phoneP2.speedLevel;
          p2Mode = phoneP2.controlMode === 'car' || camIsChase ? 'car' : 'arcade';
        }
        inputP2 = {
          throttle: p2Throttle,
          steer: p2Steer,
          boost: p2Boost,
          anchor: p2Anchor,
          snapPivot: p2SnapPivot,
          speedLevel: p2Speed,
          controlMode: p2Mode,
        };
      } else {
        inputP2 = computeSumoCpuInput(state.bots[1], state.bots[0], state.difficulty, nowSec);
      }

      return [inputP1, inputP2];
    };

    const tick = (nowMs: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTs) / 1000));
      lastTs = nowMs;
      const nowSec = nowMs / 1000;
      const state = matchRef.current;

      let stateChanged = false;
      if (!pausedRef.current) {
        const prevPhase = state.phase;
        const prevScoreP1 = state.scoreP1;
        const prevScoreP2 = state.scoreP2;
        const prevRound = state.roundNumber;
        const prevCeil = Math.ceil(state.countdownTimer);

        if (introHoldRef.current && state.phase === 'REVEAL') {
          // Hold bots cleanly in revealed starting poses while Tekken intro camera & announcer run
          state.shakeIntensity *= Math.exp(-dt * 12);
          if (state.shakeIntensity < 0.004) state.shakeIntensity = 0;
        } else {
          const [inP1, inP2] = readInputs(state, nowSec);
          const events = stepSumoPhysics(state, inP1, inP2, dt, nowSec);

          if (events.countdownTick !== undefined && !broadcastRef.current.isIntroActive) {
            if (events.countdownTick === 0) {
              playCountdownBeep(true);
              triggerFightFlash();
            } else {
              playCountdownBeep(false);
            }
            stateChanged = true;
          }
          if (events.clashIntensity !== undefined) {
            playSumoImpact(events.impactType ?? 'clash', events.clashIntensity);
          }
          if (events.tireSlip !== undefined && events.tireSlip > 0.45) {
            playTireChirp(events.tireSlip);
          }
          if (events.launchCue !== undefined) {
            playLaunchCue(events.launchCue);
          }
          if (events.boostStarted) {
            playBoostSurge();
          }
          if (state.phase === 'PLAYING') {
            const maxEdge = Math.max(state.bots[0].edgeDanger, state.bots[1].edgeDanger);
            if (maxEdge > 0.72) playEdgePulse(maxEdge);
          }
          if (events.ringOutWinner !== undefined) {
            const celebratory =
              state.playMode === '1v1-local' ? true : events.ringOutWinner === 'p1';
            playRingOutSound(celebratory);
            stateChanged = true;
          }
        }

        // Clear replay ring buffer at the start of each fresh round positioning
        if (prevPhase !== 'POSITIONING' && state.phase === 'POSITIONING') {
          replayBufferRef.current.clear();
        }

        // Both bots locked READY -> fire Tekken broadcast intro (Round 1 full OTS face-off, Rounds 2+ snappy READY -> FIGHT!)
        if (prevPhase === 'POSITIONING' && state.phase === 'REVEAL') {
          introHoldRef.current = true;
          state.revealTimer = 5.0;
          state.hideOpponentSide = null;
          const isFastRound = state.roundNumber > 1;
          const stakes = deriveStakesBanner({
            gameType: 'sumo',
            roundNumber: state.roundNumber,
            matchStakes:
              state.roundNumber === 1
                ? state.playMode === '1v1-local'
                  ? `1V1 DOHYO DUEL · FIRST TO ${state.targetWins}`
                  : `VS CPU (${state.difficulty.toUpperCase()}) · FIRST TO ${state.targetWins}`
                : `SCORE ${state.scoreP1} – ${state.scoreP2} · FIRST TO ${state.targetWins}`,
            isTournament: false,
          });
          broadcastRef.current.startIntro({
            gameType: 'sumo',
            stakes,
            homeName: state.bots[0].name,
            awayName: state.bots[1].name,
            fastRound: isFastRound,
            onUnlockControls: () => {
              introHoldRef.current = false;
              const cur = matchRef.current;
              if (cur.phase === 'REVEAL' || cur.phase === 'COUNTDOWN') {
                cur.phase = 'PLAYING';
                cur.revealTimer = 0;
                cur.countdownTimer = 0;
                setHud(makeHudSnapshot(cur));
              }
            },
            onComplete: () => {
              introHoldRef.current = false;
              const cur = matchRef.current;
              if (cur.phase === 'REVEAL' || cur.phase === 'COUNTDOWN') {
                cur.phase = 'PLAYING';
                cur.revealTimer = 0;
                cur.countdownTimer = 0;
                setHud(makeHudSnapshot(cur));
              }
            },
          });
          stateChanged = true;
        }

        // Record 5.0s lightweight replay snapshots during live fighting & ring-out fall
        if (state.phase === 'PLAYING' || state.phase === 'ROUND_OVER') {
          replayBufferRef.current.record(nowMs, () => captureSumoReplaySnapshot(state));
        }

        // MATCH_OVER -> 2.5s YOU WIN / YOU LOSE (winner closeup + Ultron voice) -> disappears -> 5.0s Highlight Replay -> Modal
        if (state.phase === 'MATCH_OVER' && !matchOverSeqStartedRef.current) {
          matchOverSeqStartedRef.current = true;
          setShowMatchOverModal(false);
          const frozen = replayBufferRef.current.freezeForPlayback(5000);
          frozenReplayRef.current = frozen;
          const winnerSide: 'home' | 'away' = state.matchWinner === 'p2' ? 'away' : 'home';
          const isLocal1v1 = state.playMode === '1v1-local';
          const outcomeKind = isLocal1v1 ? 'win' : state.matchWinner === 'p1' ? 'win' : 'lose';
          const winnerLabel =
            winnerSide === 'home' ? state.bots[0].name : state.bots[1].name;
          const subtitle = isLocal1v1
            ? `${winnerLabel} WINS · ${state.lastRoundReason || 'RING OUT'}`
            : state.lastRoundReason || (outcomeKind === 'win' ? 'RING-OUT VICTORY' : 'RING-OUT DEFEAT');
          const voiceLine = isLocal1v1
            ? winnerSide === 'home'
              ? 'Player one wins.'
              : 'Player two wins.'
            : outcomeKind === 'win'
              ? 'You win.'
              : 'You lose.';

          broadcastRef.current.startEndSequence({
            outcome: outcomeKind,
            outcomeSubtitle: subtitle,
            winnerSide,
            voiceLine,
            hasHighlight: frozen.length >= 2,
            bannerDurationMs: 2500,
            highlightDurationMs: 8000,
            onComplete: () => {
              setShowMatchOverModal(true);
            },
          });
          stateChanged = true;
        }

        if (
          state.phase !== prevPhase ||
          state.scoreP1 !== prevScoreP1 ||
          state.scoreP2 !== prevScoreP2 ||
          state.roundNumber !== prevRound ||
          Math.ceil(state.countdownTimer) !== prevCeil
        ) {
          stateChanged = true;
        }
      }

      // Enforce 1v1-local main-screen blackout during POSITIONING so neither player peeks on the shared PC screen
      state.hideOpponentSide =
        state.phase === 'POSITIONING'
          ? state.playMode === '1v1-local'
            ? 'both'
            : 'right'
          : null;

      sceneRef.current?.setCinematicOverride(broadcastRef.current.cameraOverrideRef.current);

      if (
        broadcastRef.current.phase === 'end_highlight' &&
        frozenReplayRef.current.length > 0
      ) {
        const pair = sampleReplayFramePair(
          frozenReplayRef.current,
          broadcastRef.current.highlightProgressRef.current,
        );
        if (pair) {
          applyInterpolatedSumoReplaySnapshot(
            replayScratchRef.current,
            pair.a,
            pair.b,
            pair.alpha,
          );
          sceneRef.current?.updateFrame(replayScratchRef.current, dt);
        } else {
          sceneRef.current?.updateFrame(state, pausedRef.current ? 0 : dt);
        }
      } else {
        sceneRef.current?.updateFrame(state, pausedRef.current ? 0 : dt);
      }

      // Stream live circular Sumo Dohyo frames to connected Phone Controllers (~30 Hz)
      if (
        wirelessHostRef.current &&
        wirelessHostRef.current.getTotalConnectionCount() > 0 &&
        nowMs - lastPhoneFrameAt >= 33
      ) {
        lastPhoneFrameAt = nowMs;
        const bc = botColorsRef.current;
        const mappedPhase =
          state.phase === 'MATCH_OVER'
            ? 'GAME_OVER'
            : state.phase === 'COUNTDOWN' || state.phase === 'REVEAL'
              ? 'COUNTDOWN'
              : state.phase === 'READY' || state.phase === 'POSITIONING'
                ? 'READY'
                : pausedRef.current
                  ? 'PAUSED'
                  : 'PLAYING';
        if (lastBroadcastSumoPhase !== state.phase) {
          lastBroadcastSumoPhase = state.phase;
          // Clear phone controller Ready flags when POSITIONING ends (REVEAL/COUNTDOWN/PLAYING/ROUND_OVER),
          // NEVER on entering POSITIONING — otherwise a phone READY press that triggered POSITIONING is wiped next frame!
          if (
            state.phase === 'REVEAL' ||
            state.phase === 'COUNTDOWN' ||
            state.phase === 'PLAYING' ||
            state.phase === 'ROUND_OVER' ||
            state.phase === 'MATCH_OVER'
          ) {
            prevPhoneReadyRef.current = { p1: false, p2: false };
            wirelessHostRef.current.resetReadyStates();
          }
          wirelessHostRef.current.updateLobbyMeta(
            '2p-1v1',
            { home: state.bots[0].name, away: state.bots[1].name },
            mappedPhase,
          );
        }
        wirelessHostRef.current.broadcastSpectatorFrame({
          roomCode: wirelessHostRef.current.roomCode,
          gameType: 'sumo',
          sumoPhase: state.phase,
          sumoP1Ready: state.p1Ready,
          sumoP2Ready: state.p2Ready,
          sumoRoundNumber: state.roundNumber,
          sumoLastRoundWinner:
            state.lastRoundWinner === 'p1' || state.lastRoundWinner === 'p2'
              ? state.lastRoundWinner
              : null,
          sumoFirstOutSlot: state.firstOutSlot ?? null,
          sumoBothOut: Boolean(state.bothOut),
          sumoLastRoundReason: state.lastRoundReason || undefined,
          mode: '2p-1v1',
          phase: mappedPhase,
          scoreHome: state.scoreP1,
          scoreAway: state.scoreP2,
          matchTimeRemaining: state.roundTimeLeft,
          targetScore: state.targetWins,
          teamNames: { home: state.bots[0].name, away: state.bots[1].name },
          lastScorer:
            state.lastRoundWinner === 'p1'
              ? 'home'
              : state.lastRoundWinner === 'p2'
                ? 'away'
                : null,
          goalBannerTimer: 0,
          countdownTimer: state.countdownTimer,
          startFlashTimer: 0,
          deadlockCount: null,
          idleCountdown: null,
          ball: { x: 0, z: 0, vx: 0, vz: 0, radius: 0 },
          robots: state.bots
            .filter((b) => !b.hidden)
            .map((b, idx) => ({
              id: b.id,
              slot: idx === 0 ? 'p1' : 'p2',
              team: idx === 0 ? 'home' : 'away',
              color: idx === 0 ? bc.p1Body : bc.p2Body,
              armColor: idx === 0 ? bc.p1Arm : bc.p2Arm,
              playerName: b.name,
              isReady: idx === 0 ? state.p1Ready : state.p2Ready,
              x: Number(b.x.toFixed(3)),
              z: Number(b.z.toFixed(3)),
              heading: Number(b.yaw.toFixed(3)),
              wheelAngleLeft: Number((b.wheelDist * 8).toFixed(2)),
              wheelAngleRight: Number((b.wheelDist * 8).toFixed(2)),
            })),
        });
      }

      if (stateChanged || nowMs - lastHudSync > 55) {
        lastHudSync = nowMs;
        setHud(makeHudSnapshot(state));
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [triggerFightFlash]);

  const handleTouchP1 = useCallback((out: JoystickOutput) => {
    touchP1Ref.current = out;
  }, []);

  const handleTouchP2 = useCallback((out: JoystickOutput) => {
    touchP2Ref.current = out;
  }, []);

  const handleTouchStop = useCallback(() => {
    touchP1Ref.current = { throttle: 0, turn: 0, active: false };
    touchP2Ref.current = { throttle: 0, turn: 0, active: false };
    eroThrottleRef.current = 0;
    eroTurnRef.current = 0;
    mobileBoostP1Ref.current = false;
    setMobileBoostP1(false);
    mobileAnchorP1Ref.current = false;
    setMobileAnchorP1(false);
  }, []);

  const handleEroThrottle = useCallback((v: number) => {
    eroThrottleRef.current = v;
  }, []);

  const handleEroTurn = useCallback((v: number) => {
    eroTurnRef.current = v;
  }, []);

  const handleMobileBoost = useCallback((boosting: boolean) => {
    mobileBoostP1Ref.current = boosting;
    setMobileBoostP1(boosting);
  }, []);

  const handleMobileAnchor = useCallback((anchoring: boolean) => {
    mobileAnchorP1Ref.current = anchoring;
    setMobileAnchorP1(anchoring);
  }, []);

  const isPlayingOrCountdown =
    hud.phase === 'PLAYING' || hud.phase === 'COUNTDOWN' || hud.phase === 'POSITIONING';
  const showTouchControls = isTouchDevice && isPlayingOrCountdown && !paused;
  const erovoutikaDockVisible =
    showTouchControls && touchControlStyle === 'erovoutika' && playMode !== '1v1-local';

  // Native non-passive multi-touch listeners for Mobile GRIP button (supports 3+ simultaneous fingers alongside Throttle/Steer/Boost!)
  useEffect(() => {
    const btn = gripBtnRef.current;
    if (!btn) return;

    const findTouch = (list: TouchList, id: number): boolean => {
      for (let i = 0; i < list.length; i += 1) {
        if (list[i]?.identifier === id) return true;
      }
      return false;
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t) gripTouchIdsRef.current.add(t.identifier);
      }
      if (!mobileAnchorP1Ref.current) {
        handleMobileAnchor(true);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t) gripTouchIdsRef.current.delete(t.identifier);
      }
      for (const id of Array.from(gripTouchIdsRef.current)) {
        if (!findTouch(e.touches, id)) {
          gripTouchIdsRef.current.delete(id);
        }
      }
      if (gripTouchIdsRef.current.size === 0 && gripMousePointerIdRef.current === null) {
        if (mobileAnchorP1Ref.current) {
          handleMobileAnchor(false);
        }
      }
    };

    btn.addEventListener('touchstart', onTouchStart, { passive: false });
    btn.addEventListener('touchmove', onTouchMove, { passive: false });
    btn.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    btn.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      btn.removeEventListener('touchstart', onTouchStart);
      btn.removeEventListener('touchmove', onTouchMove);
      btn.removeEventListener('touchend', onTouchEndOrCancel);
      btn.removeEventListener('touchcancel', onTouchEndOrCancel);
      gripTouchIdsRef.current.clear();
      gripMousePointerIdRef.current = null;
    };
  }, [showTouchControls, playMode, handleMobileAnchor]);
  const isCssRotatedLandscape = isFullscreen && isTouchDevice && viewport.h > viewport.w;
  const effectiveW = isCssRotatedLandscape ? viewport.h : viewport.w;
  const effectiveH = isCssRotatedLandscape ? viewport.w : viewport.h;
  const isShortLandscape = effectiveH <= 540 && effectiveW > effectiveH;
  const isCompactHud = isFullscreen || isShortLandscape || effectiveW < 900 || erovoutikaDockVisible;

  // Resize WebGL canvas whenever fullscreen, orientation, or Erovoutika side dock changes
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      sceneRef.current?.resize();
    });
    const t = window.setTimeout(() => {
      sceneRef.current?.resize();
    }, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [isFullscreen, isCssRotatedLandscape, erovoutikaDockVisible, viewport.w, viewport.h]);

  const connectedPhoneCount = wirelessStatus
    ? (wirelessStatus.connectedSlots.p1 ? 1 : 0) + (wirelessStatus.connectedSlots.p2 ? 1 : 0)
    : 0;

  return (
    <>
      {isFullscreen && <div aria-hidden="true" className="fixed inset-0 z-[74] bg-[#070d19]" />}
      <div
        ref={rootRef}
        style={
          isCssRotatedLandscape
            ? {
                width: `${viewport.h}px`,
                height: `${viewport.w}px`,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center',
                paddingTop: 'env(safe-area-inset-right, 0px)',
                paddingRight: 'env(safe-area-inset-bottom, 0px)',
                paddingBottom: 'env(safe-area-inset-left, 0px)',
                paddingLeft: 'env(safe-area-inset-top, 0px)',
              }
            : isFullscreen
              ? {
                  paddingTop: 'env(safe-area-inset-top, 0px)',
                  paddingRight: 'env(safe-area-inset-right, 0px)',
                  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                  paddingLeft: 'env(safe-area-inset-left, 0px)',
                }
              : undefined
        }
        className={
          isFullscreen
            ? isCssRotatedLandscape
              ? 'fixed z-[75] flex flex-col overflow-hidden bg-[#070d19] text-slate-100 touch-none overscroll-none select-none'
              : 'fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[#070d19] text-slate-100 touch-none overscroll-none select-none'
            : embedded
              ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#F05A1A] bg-[#070d19] text-slate-100 ring-2 ring-[#F05A1A]/35 touch-none overscroll-none select-none'
              : 'relative flex h-dvh w-screen flex-col overflow-hidden bg-[#060D19] text-slate-100 touch-none overscroll-none select-none'
        }
      >
      {/* Top HUD Bar — Exact 1:1 E-Robot Soccer layout, responsive across iOS/Android/Desktop */}
      <header
        className={`relative z-30 flex shrink-0 gap-1.5 border-b border-white/10 bg-slate-950/95 px-2 py-1 text-slate-100 sm:px-3 sm:py-1.5 ${
          isFullscreen || isShortLandscape
            ? 'flex-row items-center justify-between'
            : 'flex-col sm:flex-row sm:items-center sm:justify-between'
        }`}
      >
        {/* Left: EROVOUTIKA ARENA + Live Controller Status Pill + Mobile Portrait Fullscreen */}
        <div className="flex min-w-0 shrink-0 items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {!embedded && (onBackToRoles ? (
              <button
                type="button"
                onClick={onBackToRoles}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0B1526] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:border-white/30 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            ) : (
              <a
                href={`${base}?entered=1`}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-[#0B1526] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:border-white/30 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </a>
            ))}

            <div className="flex min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] font-bold tracking-wider sm:text-[11px]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />
              <span className={isFullscreen ? 'hidden xl:inline opacity-85' : 'opacity-85'}>
                EROVOUTIKA ARENA
              </span>
              {isFullscreen && <span className="opacity-85 xl:hidden">ARENA</span>}
            </div>

            {!isTouchDevice && (
              <button
                type="button"
                onClick={handleOpenPhoneQr}
                title={
                  connectedPhoneCount > 0
                    ? `Phone Controller Connected (${connectedPhoneCount}/${playMode === '1v1-local' ? 2 : 1}) — Click to manage Phone QR Hub`
                    : 'Controller Not Connected · Playing on Keyboard — Click to connect Phone via QR'
                }
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                  connectedPhoneCount > 0
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    connectedPhoneCount > 0 ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {connectedPhoneCount > 0 ? (
                  <span>
                    Phone Connected ({connectedPhoneCount}/{playMode === '1v1-local' ? 2 : 1})
                  </span>
                ) : (
                  <>
                    <span className="hidden 2xl:inline">Controller Not Connected · Keyboard</span>
                    <span className="2xl:hidden">Keyboard Mode</span>
                  </>
                )}
              </button>
            )}
          </div>

          {!isFullscreen && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              title="Fullscreen Arena (Landscape on Mobile)"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/20 px-2 py-1 font-mono text-xs transition-colors hover:bg-white/10 sm:hidden"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: Unified Erovoutika HUD Button Family (single orange primary CTA, zero rainbow border clutter) */}
        <div
          className={`flex min-w-0 items-center gap-1 whitespace-nowrap ${
            isFullscreen || isShortLandscape ? 'flex-nowrap overflow-x-auto' : 'flex-wrap sm:flex-nowrap'
          }`}
        >
          {(() => {
            const hudBtnBase =
              'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white';
            const hudBtnActive = 'border-[#F05A1A]/60 bg-[#F05A1A]/15 text-[#fdba74]';
            return (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (hud.phase === 'READY' || hud.phase === 'MATCH_OVER' || hud.phase === 'POSITIONING') {
                      handleStartFight();
                    } else if (hud.phase === 'PLAYING') {
                      setPaused((p) => !p);
                    }
                  }}
                  title={hud.phase === 'PLAYING' && !paused ? 'Pause match (P)' : 'Start or resume match'}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#F05A1A] px-2.5 py-1 font-mono text-[10px] font-semibold text-white shadow-sm transition-colors hover:bg-[#d94e12] sm:px-3 sm:text-[11px]"
                >
                  {hud.phase === 'PLAYING' && !paused ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{hud.phase === 'PLAYING' && !paused ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRestartRound}
                  aria-label="Reset round"
                  title="Reset round (R)"
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${hudBtnBase}`}
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden lg:inline">Reset</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleMode}
                  title="Change game mode (1vCPU / 1v1)"
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors sm:text-[11px] ${hudBtnBase}`}
                >
                  {playMode === '1v1-local' ? (
                    <Users className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  ) : (
                    <Bot className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  )}
                  <span>{playMode === '1v1-local' ? '1v1' : '1vCPU'}</span>
                </button>

                {playMode === '1vcpu' && (
                  <button
                    type="button"
                    onClick={handleCycleDifficulty}
                    title="Click to cycle CPU Difficulty (Easy / Medium / Hard)"
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold uppercase transition-colors sm:text-[11px] ${hudBtnBase}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        difficulty === 'easy'
                          ? 'bg-emerald-400'
                          : difficulty === 'hard'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                      }`}
                    />
                    <span>{DIFFICULTY_LABELS[difficulty]}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCycleCamera}
                  title={`Camera: ${CAMERA_LABELS[cameraMode]} — Click to cycle Overhead / Top View / Chase`}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${hudBtnBase}`}
                >
                  <Camera className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">{CAMERA_LABELS[cameraMode]}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFlippedOverhead((f) => !f)}
                  title="Flip Overhead / Top View 180°"
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${
                    flippedOverhead ? hudBtnActive : hudBtnBase
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden lg:inline">Flip</span>
                </button>

                {isTouchDevice && playMode !== '1v1-local' && (
                  <button
                    type="button"
                    onClick={() =>
                      setTouchControlStyle((prev) => (prev === 'joystick' ? 'erovoutika' : 'joystick'))
                    }
                    title="Switch Touch Controls (Erovoutika Pad vs Joystick)"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors sm:text-[11px] ${hudBtnBase}`}
                  >
                    {touchControlStyle === 'erovoutika' ? (
                      <>
                        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#F05A1A]" />
                        <span>{effectiveW < 420 ? 'Pad' : 'Erovoutika'}</span>
                      </>
                    ) : (
                      <>
                        <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                        <span>{effectiveW < 420 ? 'Stick' : 'Joystick'}</span>
                      </>
                    )}
                  </button>
                )}

                {isTouchDevice && (
                  <button
                    type="button"
                    onClick={() => setColorModalOpen(true)}
                    title="Customize Car Color"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors sm:px-2 sm:text-[11px] ${
                      colorModalOpen ? hudBtnActive : hudBtnBase
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5 shrink-0" />
                    {effectiveW >= 480 && <span>Color</span>}
                  </button>
                )}

                {!isTouchDevice && (
                  <button
                    type="button"
                    onClick={handleOpenPhoneQr}
                    title="Pair Phone Controller (Same as E-Soccer)"
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-medium transition-colors sm:text-[11px] ${
                      connectedPhoneCount > 0
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/22'
                        : hudBtnBase
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Phone QR</span>
                    {connectedPhoneCount > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-extrabold text-[#060D19]">
                        {connectedPhoneCount}
                      </span>
                    )}
                  </button>
                )}

                {!isTouchDevice && (
                  <button
                    type="button"
                    onClick={() => setKbControlsOpen(true)}
                    title="PC / Laptop Keyboard Controls & Settings"
                    className={`hidden cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-medium transition-colors sm:inline-flex sm:text-[11px] ${
                      kbControlsOpen ? hudBtnActive : hudBtnBase
                    }`}
                  >
                    <Keyboard className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden xl:inline">Controls</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOpenGameMenu}
                  aria-label="Game Options Menu"
                  title="Game Options & Settings"
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors sm:px-2 sm:text-[11px] ${
                    gameMenuOpen ? hudBtnActive : hudBtnBase
                  }`}
                >
                  <Settings className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Options</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  title={muted ? 'Unmute' : 'Mute'}
                  className={`inline-flex cursor-pointer items-center justify-center rounded-lg border px-1.5 py-1 transition-colors ${hudBtnBase}`}
                >
                  {muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Arena (Landscape on Mobile)'}
                  className={`${
                    isFullscreen ? 'inline-flex' : 'hidden sm:inline-flex'
                  } cursor-pointer items-center justify-center rounded-lg border px-1.5 py-1 transition-colors ${hudBtnBase}`}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
              </>
            );
          })()}
        </div>
      </header>

      {/* Main 3D WebGL Arena Viewport — Exact Soccer 3-Col Flex Row for Erovoutika Side Dock */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {erovoutikaDockVisible && (
          <ErovoutikaThrottleWing
            speedLevel={FIXED_HIGH_SPEED}
            rotatedLandscape={isCssRotatedLandscape}
            onThrottleChange={handleEroThrottle}
            onSpeedChange={() => {}}
            onStop={handleTouchStop}
          />
        )}

        {/* Center Unobstructed 3D Arena Stage */}
        <div className="relative h-full min-w-0 flex-1 overflow-hidden">
          {/* Three.js Canvas Host */}
          <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

          {/* Exact E-Robot Soccer 3-Pill Scoreboard (Compact on Mobile & Landscape) */}
          <div
            className={`pointer-events-none absolute inset-x-0 z-20 flex items-start justify-between ${
              isCompactHud ? 'top-1.5 px-2' : 'top-2.5 px-3 sm:top-3 sm:px-5'
            }`}
          >
            {/* Left: Home / P1 Score Pill */}
            <div
              className={`inline-flex items-center rounded-xl border border-[#F05A1A]/40 bg-[#26120b]/92 font-mono font-extrabold tracking-wider text-[#F05A1A] shadow-lg ${
                isCompactHud ? 'gap-1.5 px-2.5 py-0.5 text-xs' : 'gap-2 px-3 py-1.5 text-sm sm:text-base'
              }`}
            >
              <span
                className={`shrink-0 rounded-full bg-[#F05A1A] ${isCompactHud ? 'h-2 w-2' : 'h-2.5 w-2.5'}`}
              />
              <span>{playMode === '1v1-local' ? 'P1' : 'YOU'}</span>
              <span className={`ml-0.5 tabular-nums ${isCompactHud ? 'text-sm' : 'text-base sm:text-lg'}`}>
                {hud.scoreP1}
              </span>
            </div>

            {/* Center: Match Clock + Round Sub-pill */}
            <div className="flex flex-col items-center gap-0.5">
              <div
                className={`rounded-xl border border-white/15 bg-slate-950/92 font-mono font-extrabold tracking-widest text-white shadow-lg tabular-nums ${
                  isCompactHud ? 'px-2.5 py-0.5 text-sm' : 'px-3.5 py-1 text-lg sm:text-2xl'
                }`}
              >
                {formatClock(hud.roundTimeLeft)}
              </div>
              {!isShortLandscape && (
                <span className="rounded-full border border-white/10 bg-slate-950/85 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-300">
                  ROUND {hud.roundNumber} · FIRST TO {hud.targetWins}
                </span>
              )}
            </div>

            {/* Right: Away / CPU Score Pill */}
            <div
              className={`inline-flex items-center rounded-xl border border-sky-400/40 bg-sky-950/92 font-mono font-extrabold tracking-wider text-sky-300 shadow-lg ${
                isCompactHud ? 'gap-1.5 px-2.5 py-0.5 text-xs' : 'gap-2 px-3 py-1.5 text-sm sm:text-base'
              }`}
            >
              <span className={`mr-0.5 tabular-nums ${isCompactHud ? 'text-sm' : 'text-base sm:text-lg'}`}>
                {hud.scoreP2}
              </span>
              <span>{playMode === '1v1-local' ? 'P2' : 'CPU'}</span>
              <span
                className={`shrink-0 rounded-full bg-sky-400 ${isCompactHud ? 'h-2 w-2' : 'h-2.5 w-2.5'}`}
              />
            </div>
          </div>

          {/* Mobile Joystick Overlay (Exact Soccer MobileJoystick with rotatedLandscape support) */}
          {showTouchControls && (touchControlStyle === 'joystick' || playMode === '1v1-local') && (
            <MobileJoystick
              darkMode
              speedLevel={FIXED_HIGH_SPEED}
              rotatedLandscape={isCssRotatedLandscape}
              dualMode={playMode === '1v1-local'}
              boosting={mobileBoostP1}
              boostEnergy={Math.round(hud.p1Boost * 100)}
              onChange={handleTouchP1}
              onChangeP2={playMode === '1v1-local' ? handleTouchP2 : undefined}
              onSpeedChange={() => {}}
              onStop={handleTouchStop}
              onBoostChange={handleMobileBoost}
            />
          )}

          {/* Compact Mobile GRIP (Anchor-Lock) Button — True 3+ Finger Multi-Touch */}
          {showTouchControls && playMode !== '1v1-local' && (
            <button
              ref={gripBtnRef}
              type="button"
              style={{
                touchAction: 'none',
                WebkitTouchCallout: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none',
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') return;
                e.preventDefault();
                e.stopPropagation();
                gripMousePointerIdRef.current = e.pointerId;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                handleMobileAnchor(true);
              }}
              onPointerUp={(e) => {
                if (e.pointerType === 'touch') return;
                if (gripMousePointerIdRef.current !== e.pointerId) return;
                gripMousePointerIdRef.current = null;
                if (gripTouchIdsRef.current.size === 0) handleMobileAnchor(false);
              }}
              onPointerCancel={(e) => {
                if (e.pointerType === 'touch') return;
                if (gripMousePointerIdRef.current !== e.pointerId) return;
                gripMousePointerIdRef.current = null;
                if (gripTouchIdsRef.current.size === 0) handleMobileAnchor(false);
              }}
              onLostPointerCapture={(e) => {
                if (e.pointerType === 'touch') return;
                if (gripMousePointerIdRef.current !== e.pointerId) return;
                gripMousePointerIdRef.current = null;
                if (gripTouchIdsRef.current.size === 0) handleMobileAnchor(false);
              }}
              aria-label="Anchor Lock Grip"
              className={`absolute z-30 flex h-12 w-12 cursor-pointer select-none touch-none flex-col items-center justify-center rounded-full border-2 font-mono text-[10px] font-extrabold tracking-wider shadow-lg transition-transform active:scale-95 ${
                erovoutikaDockVisible
                  ? 'bottom-3 right-3'
                  : 'bottom-[106px] right-2.5 sm:bottom-[114px] sm:right-4'
              } ${
                mobileAnchorP1
                  ? 'border-amber-300 bg-amber-500/90 text-slate-950 shadow-[0_0_18px_rgba(245,158,11,0.7)]'
                  : 'border-amber-400/60 bg-slate-950/88 text-amber-300'
              }`}
            >
              <span>GRIP</span>
            </button>
          )}

        {/* READY Overlay — Full Setup before Round 1, Compact Ready Gate before every subsequent round */}
        {hud.phase === 'READY' && (hud.roundNumber > 1 || hud.scoreP1 > 0 || hud.scoreP2 > 0) && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#02050B]/65 p-4">
            <div className="w-full max-w-[360px] rounded-2xl border border-white/15 bg-[#060D19] p-5 text-center shadow-[0_24px_72px_rgba(0,0,0,0.85)]">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                Round {hud.roundNumber} · First to {hud.targetWins}
              </p>
              <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-white">
                GET READY
              </h2>
              <div className="mt-2 font-mono text-sm font-bold text-slate-300 tabular-nums">
                <span className="text-[#F05A1A]">{hud.p1Name} {hud.scoreP1}</span>
                <span className="mx-2 text-slate-500">–</span>
                <span className="text-[#0EA5E9]">{hud.scoreP2} {hud.p2Name}</span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Both SumoBots are aligned at the Shikiri lines. Press Ready when set to start Round {hud.roundNumber}.
              </p>
              <button
                type="button"
                onClick={handleStartFight}
                className="mt-4 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] font-display text-base font-extrabold tracking-wide text-white shadow-[0_10px_28px_rgba(240,90,26,0.45)] transition-colors hover:bg-[#ff6a2b] active:scale-[0.99]"
              >
                <span>READY · FIGHT!</span>
              </button>
            </div>
          </div>
        )}

        {hud.phase === 'READY' && hud.roundNumber === 1 && hud.scoreP1 === 0 && hud.scoreP2 === 0 && (
          <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#040812]/72 p-2 sm:p-4">
            <div className="relative my-auto max-h-full w-full max-w-[440px] overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-5">
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
                    Erovoutika Autonomous Dohyo
                  </p>
                  <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                    E-SUMO ARENA
                  </h1>
                </div>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.10] bg-white/[0.04] text-[#F05A1A]">
                  <Swords className="h-5 w-5" />
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {/* Match Mode + Series Format side-by-side so full card + Color Wheel fits cleanly at 1280x720 */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      Match Mode
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#060c18] p-1">
                      <button
                        type="button"
                        onClick={() => configureMatch('1vcpu', difficulty, targetWins, false)}
                        className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg font-mono text-[11px] font-bold transition-colors ${
                          playMode === '1vcpu'
                            ? 'bg-[#F05A1A] text-white'
                            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <Bot className="h-3.5 w-3.5 shrink-0" />
                        <span>1vCPU</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => configureMatch('1v1-local', difficulty, targetWins, false)}
                        className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg font-mono text-[11px] font-bold transition-colors ${
                          playMode === '1v1-local'
                            ? 'bg-[#F05A1A] text-white'
                            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span>1v1</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      Series Format
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#060c18] p-1">
                      {[
                        { label: 'Best of 3', wins: 2 },
                        { label: 'Best of 5', wins: 3 },
                      ].map((opt) => (
                        <button
                          key={opt.wins}
                          type="button"
                          onClick={() => configureMatch(playMode, difficulty, opt.wins, false)}
                          className={`h-8 cursor-pointer rounded-lg font-mono text-[11px] font-bold transition-colors ${
                            targetWins === opt.wins
                              ? 'bg-white/[0.14] text-white'
                              : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* CPU Difficulty (only in 1vCPU) */}
                {playMode === '1vcpu' && (
                  <div>
                    <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      CPU Difficulty
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#060c18] p-1">
                      {DIFFICULTY_ORDER.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => configureMatch(playMode, d, targetWins, false)}
                          className={`h-8 cursor-pointer rounded-lg font-mono text-xs font-bold capitalize transition-colors ${
                            difficulty === d
                              ? 'bg-[#F05A1A] text-white'
                              : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Phone-Only Control Style Picker (Exact Soccer parity) */}
                {isTouchDevice && playMode !== '1v1-local' && (
                  <div>
                    <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      Phone Controls
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTouchControlStyle('erovoutika')}
                        className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 font-mono transition-colors ${
                          touchControlStyle === 'erovoutika'
                            ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-white'
                            : 'border-white/12 bg-[#0B1526] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold">
                          <SlidersHorizontal className="h-3.5 w-3.5 text-[#F05A1A]" />
                          Erovoutika Pad
                        </span>
                        <span className="text-[9px] text-slate-400">Throttle · Steer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTouchControlStyle('joystick')}
                        className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 font-mono transition-colors ${
                          touchControlStyle === 'joystick'
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-white/12 bg-[#0B1526] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold">
                          <Gamepad2 className="h-3.5 w-3.5 text-sky-400" />
                          Joystick
                        </span>
                        <span className="text-[9px] text-slate-400">360° Stick · Boost</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Compact Robot Color Picker + Inline ColorWheelPicker (1:1 Soccer Parity, Live 3D Sync) */}
                {(() => {
                  const canSwitchP2 = playMode === '1v1-local';
                  const targetSlot: 'p1' | 'p2' = canSwitchP2 ? readyColorSlot : 'p1';
                  const bodyHex = targetSlot === 'p1' ? p1ColorHex : p2ColorHex;
                  const armHex = targetSlot === 'p1' ? p1ArmColorHex : p2ArmColorHex;
                  const activeHex = readyColorPart === 'arm' ? armHex : bodyHex;
                  const applyReadyColor = (hex: string) => {
                    if (targetSlot === 'p1') {
                      if (readyColorPart === 'arm') setP1ArmColorHex(hex);
                      else setP1ColorHex(hex);
                    } else {
                      if (readyColorPart === 'arm') setP2ArmColorHex(hex);
                      else setP2ColorHex(hex);
                    }
                  };
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-full rounded-xl border border-white/[0.10] bg-[#060c18] px-3 py-2 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Palette className="h-3.5 w-3.5 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Robot Color
                          </span>
                          <span
                            title={`Body ${bodyHex} · Arm ${armHex}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-[#0b1324] px-1.5 py-0.5"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/70"
                              style={{ backgroundColor: bodyHex }}
                            />
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/70"
                              style={{ backgroundColor: armHex }}
                            />
                          </span>
                          {canSwitchP2 && (
                            <div className="inline-flex rounded-md border border-white/10 bg-[#0b1324] p-0.5 font-mono text-[9.5px] font-bold">
                              {(['p1', 'p2'] as const).map((slotKey) => (
                                <button
                                  key={slotKey}
                                  type="button"
                                  onClick={() => setReadyColorSlot(slotKey)}
                                  className={`cursor-pointer rounded px-1.5 py-0.5 uppercase transition-colors ${
                                    targetSlot === slotKey
                                      ? 'bg-white/15 text-white'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  {slotKey}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="inline-flex shrink-0 rounded-lg border border-white/10 bg-[#0b1324] p-0.5 font-mono text-[10px] font-bold">
                          <button
                            type="button"
                            aria-pressed={readyColorPart === 'body'}
                            onClick={() => setReadyColorPart('body')}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 uppercase transition-colors ${
                              readyColorPart === 'body'
                                ? 'bg-[#F05A1A] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full border border-white/70"
                              style={{ backgroundColor: bodyHex }}
                            />
                            Body
                          </button>
                          <button
                            type="button"
                            aria-pressed={readyColorPart === 'arm'}
                            onClick={() => setReadyColorPart('arm')}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 uppercase transition-colors ${
                              readyColorPart === 'arm'
                                ? 'bg-[#F05A1A] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full border border-white/70"
                              style={{ backgroundColor: armHex }}
                            />
                            Arm
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {COLOR_PRESETS.map((hex) => {
                            const selected = activeHex.toUpperCase() === hex.toUpperCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Set ${targetSlot.toUpperCase()} ${readyColorPart} color to ${hex}`}
                                onClick={() => applyReadyColor(hex)}
                                style={{ backgroundColor: hex }}
                                className={`h-6 w-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 active:scale-95 sm:h-7 sm:w-7 ${
                                  selected
                                    ? 'scale-105 border-white ring-2 ring-white/40'
                                    : 'border-white/25'
                                }`}
                              />
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          aria-expanded={readyColorWheelOpen}
                          onClick={() => setReadyColorWheelOpen((v) => !v)}
                          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                            readyColorWheelOpen
                              ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fdba74]'
                              : 'border-white/15 bg-white/[0.05] text-slate-200 hover:border-[#F05A1A]/60 hover:text-white'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 rounded-full border border-white/60"
                            style={{
                              background:
                                'conic-gradient(#EF4444, #F59E0B, #10B981, #0EA5E9, #F05A1A, #EF4444)',
                            }}
                          />
                          <span>{readyColorWheelOpen ? 'Hide Wheel' : 'Color Wheel'}</span>
                        </button>
                      </div>

                      {readyColorWheelOpen && (
                        <div className="mt-2 flex justify-center rounded-xl border border-white/10 bg-[#040914] px-3 py-2">
                          <ColorWheelPicker
                            value={activeHex}
                            onChange={applyReadyColor}
                            size={viewport.h <= 500 ? 96 : 112}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={handleStartFight}
                className="mt-3.5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] font-display text-base font-extrabold tracking-wide text-white shadow-[0_10px_28px_rgba(240,90,26,0.45)] transition-colors hover:bg-[#ff6a2b] active:scale-[0.99]"
              >
                <span>READY · FIGHT!</span>
              </button>

              <div className={`mt-2.5 grid gap-2 ${isTouchDevice ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={handleOpenPhoneQr}
                  className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#F05A1A]/50 bg-[#F05A1A]/12 font-mono text-[11px] font-semibold text-[#fdba74] transition-colors hover:bg-[#F05A1A]/22 hover:text-white"
                >
                  <QrCode className="h-3.5 w-3.5 text-[#F05A1A]" />
                  <span>
                    {wirelessStatus &&
                    Object.values(wirelessStatus.connectedSlots).some(Boolean)
                      ? `Phone Connected (${Object.values(wirelessStatus.connectedSlots).filter(Boolean).length})`
                      : 'Connect Phone (QR)'}
                  </span>
                </button>
                {!isTouchDevice && (
                  <button
                    type="button"
                    onClick={() => setKbControlsOpen(true)}
                    className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/12 font-mono text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/22 hover:text-white"
                  >
                    <Keyboard className="h-3.5 w-3.5 text-sky-400" />
                    <span>PC Controls</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* POSITIONING Phase — 1v1-local Solid Blackout Overlay (no peeking on shared PC) vs 1vCPU Non-Blocking Half-Veil */}
        {hud.phase === 'POSITIONING' && playMode === '1v1-local' && (
          <div className="absolute inset-0 z-[15] flex flex-col items-center justify-center bg-black px-4 text-center">
            <div className="w-full max-w-[460px] rounded-2xl border border-white/15 bg-[#060D19] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.95)] sm:p-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-amber-500/12 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span>ROUND {hud.roundNumber} · BLIND POSITIONING</span>
              </div>

              <h2 className="mt-3 font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                POSITION ON YOUR CONTROLLER
              </h2>
              <p className="mt-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                ARENA HIDDEN UNTIL BOTH READY
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleToggleSlotReady('p1')}
                  className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border font-display text-sm font-extrabold tracking-wide transition-colors active:scale-[0.98] ${
                    hud.p1Ready
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-[#F05A1A] bg-[#F05A1A] text-white hover:bg-[#ff6a2b]'
                  }`}
                >
                  <span>{hud.p1Ready ? 'P1 READY ✓' : 'P1 READY'}</span>
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-wider opacity-85">
                    {hud.p1Ready ? 'Locked In' : 'Tap or Press on Phone'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleSlotReady('p2')}
                  className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border font-display text-sm font-extrabold tracking-wide transition-colors active:scale-[0.98] ${
                    hud.p2Ready
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-[#0EA5E9] bg-[#0EA5E9] text-slate-950 hover:bg-[#38bdf8]'
                  }`}
                >
                  <span>{hud.p2Ready ? 'P2 READY ✓' : 'P2 READY'}</span>
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-wider opacity-85">
                    {hud.p2Ready ? 'Locked In' : 'Tap or Press on Phone'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'POSITIONING' && playMode !== '1v1-local' && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-[82px] z-25 flex justify-center px-3 sm:top-[92px]">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-[#060D19]/92 px-3.5 py-1.5 font-mono text-[11px] font-bold text-amber-200 shadow-lg">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span>ROUND {hud.roundNumber} · POSITION YOUR BOT ON YOUR SIDE · OPPONENT HIDDEN</span>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-4 sm:bottom-16">
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#060D19]/95 p-2 shadow-[0_16px_48px_rgba(0,0,0,0.85)]">
                <button
                  type="button"
                  onClick={() => handleToggleSlotReady('p1')}
                  className={`flex h-11 cursor-pointer items-center gap-2 rounded-xl px-5 font-display text-sm font-extrabold tracking-wide transition-colors active:scale-[0.98] ${
                    hud.p1Ready
                      ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'bg-[#F05A1A] text-white shadow-[0_8px_24px_rgba(240,90,26,0.45)] hover:bg-[#ff6a2b]'
                  }`}
                >
                  <span>READY · LOCK POSITION</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* Tekken broadcast overlay handles round intro directly into FIGHT! (no 3-2-1 box) */}

        {/* PAUSED Overlay */}
        {paused && !gameMenuOpen && hud.phase === 'PLAYING' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#02050B]/70 p-4">
            <div className="w-full max-w-[320px] rounded-2xl border border-white/15 bg-[#060D19] p-5 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                Match Paused
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">PAUSED</h2>
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="h-11 w-full cursor-pointer rounded-xl bg-[#F05A1A] font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6a2b]"
                >
                  Resume Fight (P)
                </button>
                <button
                  type="button"
                  onClick={handleRestartRound}
                  className="h-10 w-full cursor-pointer rounded-xl border border-white/15 bg-[#0B1526] font-mono text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
                >
                  Restart Round
                </button>
                <button
                  type="button"
                  onClick={handleReturnToSetup}
                  className="h-10 w-full cursor-pointer rounded-xl border border-white/10 bg-transparent font-mono text-xs font-semibold text-slate-400 transition-colors hover:text-white"
                >
                  Change Mode
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ROUND_OVER Banner — Explicit Winner & Loser (never a draw on ring-out) */}
        {hud.phase === 'ROUND_OVER' && (
          <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center p-4">
            <div
              className={`rounded-2xl border bg-[#060D19]/95 px-6 py-4 text-center shadow-[0_20px_60px_rgba(0,0,0,0.85)] sm:px-8 sm:py-5 ${
                hud.lastRoundWinner === 'p1'
                  ? 'border-[#F05A1A]/60'
                  : 'border-[#0EA5E9]/60'
              }`}
            >
              <div
                className={`font-display text-3xl font-black tracking-tight sm:text-4xl ${
                  hud.lastRoundWinner === 'p1' ? 'text-[#F05A1A]' : 'text-[#0EA5E9]'
                }`}
              >
                {hud.lastRoundWinner === 'p1'
                  ? playMode === '1vcpu'
                    ? 'YOU WIN ROUND!'
                    : 'P1 WINS ROUND!'
                  : playMode === '1vcpu'
                    ? 'CPU WINS ROUND!'
                    : 'P2 WINS ROUND!'}
              </div>
              <div className="mt-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-slate-300">
                {hud.lastRoundWinner === 'p1'
                  ? playMode === '1vcpu'
                    ? 'CPU LOSES · +1 YOU'
                    : 'P2 LOSES · +1 P1'
                  : playMode === '1vcpu'
                    ? 'YOU LOSE · +1 CPU'
                    : 'P1 LOSES · +1 P2'}
              </div>
              <p className="mt-1.5 font-mono text-xs font-semibold text-slate-200 sm:text-sm">
                {hud.lastRoundReason}
              </p>
              <div className="mt-2 font-mono text-xs font-bold tracking-widest text-slate-400 tabular-nums">
                SCORE {hud.scoreP1} – {hud.scoreP2}
              </div>
            </div>
          </div>
        )}

        {/* MATCH_OVER Victory / Defeat Card (opens after 2.5s YOU WIN/LOSE + 5.0s Ring-Out Highlight Replay) */}
        {hud.phase === 'MATCH_OVER' && showMatchOverModal && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#02050B]/75 p-4">
            <div className="w-full max-w-[380px] rounded-2xl border border-white/15 bg-[#060D19] p-6 text-center shadow-[0_28px_80px_rgba(0,0,0,0.9)]">
              <div
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border ${
                  hud.matchWinner === 'p1'
                    ? 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#F05A1A]'
                    : 'border-[#0EA5E9]/50 bg-[#0EA5E9]/15 text-[#0EA5E9]'
                }`}
              >
                <Trophy className="h-6 w-6" />
              </div>

              <p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
                Match Complete
              </p>
              <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-white">
                {hud.matchWinner === 'p1'
                  ? playMode === '1vcpu'
                    ? 'VICTORY!'
                    : 'P1 WINS!'
                  : playMode === '1vcpu'
                    ? 'DEFEAT'
                    : 'P2 WINS!'}
              </h2>
              <p className="mt-1 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300">
                {hud.matchWinner === 'p1'
                  ? playMode === '1vcpu'
                    ? 'YOU WIN · CPU LOSES'
                    : 'P1 WINS · P2 LOSES'
                  : playMode === '1vcpu'
                    ? 'CPU WINS · YOU LOSE'
                    : 'P2 WINS · P1 LOSES'}
              </p>
              {hud.lastRoundReason && (
                <p className="mt-1 font-mono text-[11px] font-semibold text-slate-400">
                  {hud.lastRoundReason}
                </p>
              )}
              <p className="mt-2 font-mono text-sm font-bold text-slate-300 tabular-nums">
                Final Score: <span className="text-[#F05A1A]">{hud.scoreP1}</span> –{' '}
                <span className="text-[#0EA5E9]">{hud.scoreP2}</span>
              </p>

              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleStartFight}
                  className="h-11 w-full cursor-pointer rounded-xl bg-[#F05A1A] font-display text-sm font-bold text-white shadow-[0_10px_24px_rgba(240,90,26,0.4)] transition-colors hover:bg-[#ff6a2b] active:scale-[0.99]"
                >
                  Rematch
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleReturnToSetup}
                    className="h-10 cursor-pointer rounded-xl border border-white/15 bg-[#0B1526] font-mono text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
                  >
                    Change Mode
                  </button>
                  <a
                    href={`${base}?entered=1`}
                    className="flex h-10 items-center justify-center rounded-xl border border-white/15 bg-[#0B1526] font-mono text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
                  >
                    Back to EIRA
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        </div>

        {erovoutikaDockVisible && (
          <ErovoutikaSteerWing
            rotatedLandscape={isCssRotatedLandscape}
            boosting={mobileBoostP1}
            boostEnergy={Math.round(hud.p1Boost * 100)}
            onTurnChange={handleEroTurn}
            onBoostChange={handleMobileBoost}
          />
        )}
      </main>

      {/* Docked Bottom Controls & Boost Bar — Clean unified Erovoutika strip (single fixed competition speed hidden) */}
      {!showTouchControls && !isTouchDevice && (
        <footer className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#070d19] px-3 py-2 font-mono text-[11px] text-slate-300 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            {playMode === '1v1-local' ? (
              <span>
                <strong className="text-[#F05A1A]">P1: WASD</strong> ·{' '}
                <strong className="text-sky-400">P2: Arrows</strong>
              </span>
            ) : (
              <span>
                <strong className="text-[#F05A1A]">WASD</strong> Drive
              </span>
            )}
            <span className="opacity-35">·</span>
            <span>
              <strong className="text-amber-300">Shift</strong> Turbo
            </span>
            <span className="opacity-35">·</span>
            <span>
              <strong className="text-amber-200">Space</strong> Anchor
            </span>
            <span className="hidden sm:inline opacity-35">·</span>
            <span className="hidden sm:inline">
              <strong>P</strong> Pause
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5" title="Turbo Boost Energy">
              <Zap
                className={`h-3.5 w-3.5 shrink-0 ${
                  hud.p1BoostLocked
                    ? 'text-rose-400'
                    : hud.p1BoostActive
                      ? 'text-amber-300'
                      : 'text-amber-400'
                }`}
                aria-hidden="true"
              />
              <div className="relative h-2 w-24 overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${
                    hud.p1BoostLocked
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                  }`}
                  style={{ width: `${Math.round(hud.p1Boost * 100)}%` }}
                />
                {hud.p1BoostLocked && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-[15%] w-[1.5px] bg-white/80"
                  />
                )}
              </div>
              <span
                className={`w-8 text-right text-[10px] font-bold tabular-nums ${
                  hud.p1BoostLocked ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                {Math.round(hud.p1Boost * 100)}%
              </span>
            </div>

            {playMode === '1v1-local' && (
              <div className="flex items-center gap-1.5 border-l border-white/10 pl-3" title="P2 Turbo Boost Energy">
                <Zap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    hud.p2BoostLocked ? 'text-rose-400' : 'text-sky-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="relative h-2 w-20 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-[width] duration-75 ${
                      hud.p2BoostLocked ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                    style={{ width: `${Math.round(hud.p2Boost * 100)}%` }}
                  />
                  {hud.p2BoostLocked && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 bottom-0 left-[15%] w-[1.5px] bg-white/80"
                    />
                  )}
                </div>
                <span
                  className={`w-8 text-right text-[10px] font-bold tabular-nums ${
                    hud.p2BoostLocked ? 'text-rose-400' : 'text-sky-300'
                  }`}
                >
                  {Math.round(hud.p2Boost * 100)}%
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setColorModalOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
            >
              <Palette className="h-3 w-3 text-[#F05A1A]" aria-hidden="true" />
              <span>Paint</span>
            </button>
          </div>
        </footer>
      )}

      {/* Game Settings Menu Modal */}
      <GameSettingsMenuModal
        open={gameMenuOpen}
        isPaused={paused}
        gameTitle="E-Sumo"
        modeLabel={playMode === '1v1-local' ? '1v1 Local' : '1vCPU'}
        onChangeMode={handleToggleMode}
        cpuDifficulty={playMode === '1vcpu' ? difficulty : undefined}
        onChangeCpuDifficulty={
          playMode === '1vcpu'
            ? (nextDiff) => configureMatch(playMode, nextDiff, targetWins, matchRef.current.phase !== 'READY')
            : undefined
        }
        flippedOverhead={flippedOverhead}
        onToggleFlip={() => setFlippedOverhead((f) => !f)}
        cameraLabel={CAMERA_LABELS[cameraMode]}
        soundOn={!muted}
        isFullscreen={isFullscreen}
        showPhoneQr
        showCarColor
        showRestart
        restartLabel="Restart Round"
        teamName={hud.p1Name}
        teamNameLabel="Your Team / Bot Name"
        onTeamNameChange={(raw) => {
          const clean = raw.slice(0, 14).toUpperCase();
          const st = matchRef.current;
          st.bots[0].name = clean || 'P1';
          setHud(makeHudSnapshot(st));
          wirelessHostRef.current?.updateLobbyMeta('2p-1v1', {
            home: st.bots[0].name,
            away: st.bots[1].name,
          });
        }}
        bodyColorHex={p1ColorHex}
        armColorHex={p1ArmColorHex}
        onBodyColorChange={setP1ColorHex}
        onArmColorChange={setP1ArmColorHex}
        onResume={handleCloseGameMenu}
        onControllers={() => {
          setGameMenuOpen(false);
          if (isTouchDevice) setPhoneSettingsOpen(true);
          else setKbControlsOpen(true);
        }}
        onCycleCamera={handleCycleCamera}
        onToggleSound={() => setMuted((m) => !m)}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onPhoneQr={() => {
          setGameMenuOpen(false);
          handleOpenPhoneQr();
        }}
        onCarColor={() => {
          setGameMenuOpen(false);
          setColorModalOpen(true);
        }}
        onRestart={() => {
          setGameMenuOpen(false);
          pausedByMenuRef.current = false;
          handleRestartRound();
        }}
        onExit={handleExitFromMenu}
      />

      {/* Mobile Touch Controller Settings Modal */}
      {phoneSettingsOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-[#02050B]/80 p-4"
          onClick={() => setPhoneSettingsOpen(false)}
        >
          <div
            className="w-full max-w-[360px] rounded-2xl border border-white/15 bg-[#060D19] p-5 text-slate-100 shadow-[0_28px_80px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-4 w-4 text-[#F05A1A]" />
                <h2 className="font-display text-sm font-extrabold text-white">
                  Phone Controller Style
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPhoneSettingsOpen(false)}
                aria-label="Close Phone Controller Settings"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1526] text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTouchControlStyle('erovoutika')}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-3 py-3 font-mono transition-colors ${
                  touchControlStyle === 'erovoutika'
                    ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-white'
                    : 'border-white/12 bg-[#0B1526] text-slate-300 hover:border-white/25'
                }`}
              >
                <SlidersHorizontal className="h-5 w-5 text-[#F05A1A]" />
                <span className="text-xs font-extrabold">Erovoutika Pad</span>
                <span className="text-[10px] text-slate-400">Throttle · Steer</span>
              </button>
              <button
                type="button"
                onClick={() => setTouchControlStyle('joystick')}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-3 py-3 font-mono transition-colors ${
                  touchControlStyle === 'joystick'
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-white/12 bg-[#0B1526] text-slate-300 hover:border-white/25'
                }`}
              >
                <Gamepad2 className="h-5 w-5 text-sky-400" />
                <span className="text-xs font-extrabold">Joystick</span>
                <span className="text-[10px] text-slate-400">360° Stick · Boost</span>
              </button>
            </div>

            {playMode === '1v1-local' && (
              <p className="mt-3 font-mono text-[10px] text-slate-400">
                1v1 Local uses dual touch joysticks automatically. Your choice applies in 1vCPU mode.
              </p>
            )}

            <button
              type="button"
              onClick={() => setPhoneSettingsOpen(false)}
              className="mt-4 h-10 w-full cursor-pointer rounded-xl bg-[#F05A1A] font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6a2b]"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* PC Controls & Keybindings Modal (Exact SoccerBotArena PC Controls modal) */}
      {kbControlsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050B]/80 p-4"
          onClick={() => setKbControlsOpen(false)}
        >
          <div
            className="w-full max-w-[400px] rounded-2xl border border-white/15 bg-[#060D19] p-5 text-slate-100 shadow-[0_28px_80px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-sky-400" />
                <h2 className="font-display text-sm font-extrabold text-white">
                  PC / Laptop Controls
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setKbControlsOpen(false)}
                aria-label="Close PC Controls"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1526] text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3">
              <PcKeyMountPanel
                showAnchor
                showP2={playMode === '1v1-local'}
                showCameraPause
                onChange={setPcKeybinds}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setKbControlsOpen(false);
                  setColorModalOpen(true);
                }}
                className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Car Color</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setKbControlsOpen(false);
                  handleOpenPhoneQr();
                }}
                className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#F05A1A]/50 bg-[#F05A1A]/15 font-mono text-xs font-bold text-[#F05A1A] hover:bg-[#F05A1A]/25"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Phone QR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phone QR Controller Pairing Modal (Same Global Controller as E-Robot Soccer) */}
      {qrModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050B]/80 p-4"
            onClick={() => setQrModalOpen(false)}
          >
            <div
              className="w-full max-w-[360px] rounded-2xl border border-white/15 bg-[#060D19] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.9)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#F05A1A]" />
                  <h2 className="font-display text-base font-bold text-white">Phone Controller</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  aria-label="Close Phone QR modal"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1526] text-slate-300 transition-colors hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-300">
                Scan with your phone to drive using the Erovoutika or Joystick controller — same wireless controller as E-Robot Soccer.
              </p>

              <div className="mt-4 flex flex-col items-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Phone controller QR code"
                    className="h-48 w-48 rounded-xl border border-white/15 bg-white p-2"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border border-white/15 bg-[#0B1526] font-mono text-xs text-slate-400">
                    Generating QR…
                  </div>
                )}

                <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B1526] px-4 py-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Room Code
                  </span>
                  <span className="font-mono text-lg font-extrabold tracking-[0.22em] text-[#F05A1A]">
                    {wirelessHostRef.current?.roomCode ?? '----'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const code = wirelessHostRef.current?.roomCode;
                      if (!code) return;
                      const url = buildRoomJoinUrl(code, '2p-1v1');
                      navigator.clipboard?.writeText(url).catch(() => {});
                      setCopiedJoinUrl(true);
                      window.setTimeout(() => setCopiedJoinUrl(false), 1800);
                    }}
                    title="Copy Controller Join Link"
                    className="ml-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-300 transition-colors hover:text-white"
                  >
                    {copiedJoinUrl ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {(['p1', 'p2'] as const).map((slot) => {
                  const connected = Boolean(wirelessStatus?.connectedSlots[slot]);
                  return (
                    <div
                      key={slot}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs ${
                        connected
                          ? 'border-emerald-400/50 bg-emerald-500/12 text-emerald-200'
                          : 'border-white/12 bg-[#0B1526] text-slate-400'
                      }`}
                    >
                      <span className="font-bold uppercase">{slot}</span>
                      <span className="text-[10px] font-semibold">
                        {connected ? 'Connected' : 'Waiting'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Customize Car Color Modal (Exact SoccerBotArena ColorWheelPicker) */}
        {colorModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050B]/80 p-4"
            onClick={() => setColorModalOpen(false)}
          >
            <div
              className="w-full max-w-[340px] rounded-2xl border border-white/15 bg-[#060D19] p-5 text-slate-100 shadow-[0_28px_80px_rgba(0,0,0,0.9)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Palette className="h-4 w-4 text-amber-400" />
                  <h2 className="font-display text-sm font-extrabold text-white">
                    Customize Your Car Color
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setColorModalOpen(false)}
                  aria-label="Close Car Color Customizer"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1526] text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {(['p1', 'p2'] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setColorEditSlot(slot)}
                    className={`flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl border font-mono text-xs font-bold uppercase transition-colors ${
                      colorEditSlot === slot
                        ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                        : 'border-white/12 bg-[#0B1526] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-white/40"
                      style={{ backgroundColor: slot === 'p1' ? p1ColorHex : p2ColorHex }}
                    />
                    <span>{slot === 'p1' ? 'P1 Bot' : playMode === '1v1-local' ? 'P2 Bot' : 'CPU Bot'}</span>
                  </button>
                ))}
              </div>

              {/* Part Selector: Chassis Body vs Front Arm / Blade */}
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'body',
                      label: 'Body',
                      hex: colorEditSlot === 'p1' ? p1ColorHex : p2ColorHex,
                    },
                    {
                      id: 'arm',
                      label: 'Front Arm',
                      hex: colorEditSlot === 'p1' ? p1ArmColorHex : p2ArmColorHex,
                    },
                  ] as const
                ).map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => setColorEditPart(part.id)}
                    className={`flex h-8 cursor-pointer items-center justify-center gap-2 rounded-lg border font-mono text-[11px] font-bold uppercase transition-colors ${
                      colorEditPart === part.id
                        ? 'border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                        : 'border-white/10 bg-[#0B1526] text-slate-400 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-white/40"
                      style={{ backgroundColor: part.hex }}
                    />
                    <span>{part.label}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex justify-center">
                <ColorWheelPicker
                  value={
                    colorEditSlot === 'p1'
                      ? colorEditPart === 'arm'
                        ? p1ArmColorHex
                        : p1ColorHex
                      : colorEditPart === 'arm'
                        ? p2ArmColorHex
                        : p2ColorHex
                  }
                  onChange={(hex) => {
                    if (colorEditSlot === 'p1') {
                      if (colorEditPart === 'arm') setP1ArmColorHex(hex);
                      else setP1ColorHex(hex);
                    } else {
                      if (colorEditPart === 'arm') setP2ArmColorHex(hex);
                      else setP2ColorHex(hex);
                    }
                  }}
                  size={176}
                />
              </div>

              <div className="mt-4 flex items-center justify-center gap-2">
                {COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      if (colorEditSlot === 'p1') {
                        if (colorEditPart === 'arm') setP1ArmColorHex(hex);
                        else setP1ColorHex(hex);
                      } else {
                        if (colorEditPart === 'arm') setP2ArmColorHex(hex);
                        else setP2ColorHex(hex);
                      }
                    }}
                    aria-label={`Select color ${hex}`}
                    className="h-7 w-7 cursor-pointer rounded-full border-2 border-white/30 transition-transform hover:scale-110"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
        {/* Tekken Broadcast Cinematics & 8.0s Slow-Mo Highlight Replay Overlay */}
        <MatchBroadcastOverlay
          phase={broadcast.phase}
          gameType="sumo"
          stakes={broadcast.stakes}
          homeName={broadcast.homeName}
          awayName={broadcast.awayName}
          outcome={broadcast.outcome}
          outcomeSubtitle={broadcast.outcomeSubtitle}
          scoreText={`${hud.scoreP1} – ${hud.scoreP2}`}
          highlightProgress={broadcast.highlightProgress}
          highlightLinearProgress={broadcast.highlightLinearProgress}
          onSkipHighlight={broadcast.skipHighlight}
        />

      </div>
    </>
  );
}
