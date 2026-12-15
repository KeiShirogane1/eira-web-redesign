import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Gamepad2,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Trophy,
  User,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { ColorWheelPicker } from './ColorWheelPicker';
import { ARENA_DIM, BOOST_SPEED_LEVEL, SPEED_PWM_TABLE } from './physics';
import { resolveRobotHex, type GameMode, type PlayerSlot, type RobotColor } from './types';
import {
  connectPhoneController,
  sanitizeRoomCode,
  type ControllerAction,
  type HostTransferPacket,
  type LobbySnapshot,
  type PhoneControllerClient,
  type SpectatorStateSnapshot,
} from './wirelessLink';

type ConnState = 'idle' | 'connecting' | 'lobby' | 'connected' | 'disconnected';
type SetupStep = 'profile' | 'controller';
type ControlStyle = 'erovoutika' | 'joystick' | 'keyboard';
type SpeedPreset = 'low' | 'med' | 'high';

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 3, // 120 PWM
  med: 6, // 186 PWM
  high: 9, // 255 PWM
};

const PAD_MAX_TRAVEL = 64;
const JOY_MAX_RADIUS = 56;
const PAD_DEADZONE = 0.08;

function getInitialQueryParams(): { room: string; mode: GameMode } {
  if (typeof window === 'undefined') {
    return { room: '', mode: '2p-1v1' };
  }
  const params = new URLSearchParams(window.location.search);
  const room = sanitizeRoomCode(params.get('room') || '');
  const rawMode = params.get('mode');
  const mode: GameMode =
    rawMode === '3v3-cpu' || rawMode === '2p-1v1' || rawMode === '1v1-cpu' ? rawMode : '2p-1v1';
  return { room, mode };
}

function getAvailableSlotsForMode(mode: GameMode): PlayerSlot[] {
  if (mode === '1v1-cpu') return ['p1'];
  if (mode === '2p-1v1') return ['p1', 'p2'];
  return ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
}

function isHomeSlot(slot: PlayerSlot, mode: GameMode): boolean {
  if (mode === '3v3-cpu') return slot === 'p1' || slot === 'p2' || slot === 'p3';
  return slot === 'p1';
}

function formatMiniClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

/** Live on-screen Mini Arena Canvas so players can see & drive their car right on their controller screen! */
function ControllerLivePitch({
  frameRef,
  mySlot,
  scoreLabel,
}: {
  frameRef: MutableRefObject<SpectatorStateSnapshot | null>;
  mySlot: PlayerSlot;
  scoreLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const padX = 12;
    const padY = 8;
    const pitchW = w - padX * 2;
    const pitchH = h - padY * 2;
    const mapX = (x: number) => padX + ((x + ARENA_DIM.pitchHalfX) / ARENA_DIM.pitchLength) * pitchW;
    const mapZ = (z: number) => padY + ((z + ARENA_DIM.pitchHalfZ) / ARENA_DIM.pitchWidth) * pitchH;

    let rafId = 0;
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      const frame = frameRef.current;
      ctx.clearRect(0, 0, w, h);

      // Stadium oval floor
      ctx.fillStyle = '#0c1f3d';
      ctx.beginPath();
      ctx.roundRect(padX, padY, pitchW, pitchH, 20);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Halfway line & center circle
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, padY);
      ctx.lineTo(w / 2, h - padY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 16, 0, Math.PI * 2);
      ctx.stroke();

      // Goals
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(padX - 6, h / 2 - 16, 6, 32);
      ctx.fillStyle = 'rgba(240, 90, 26, 0.65)';
      ctx.fillRect(w - padX, h / 2 - 16, 6, 32);

      if (!frame) return;

      for (const r of frame.robots) {
        const rx = mapX(r.x);
        const rz = mapZ(r.z);
        const isMe = r.slot === mySlot;

        if (isMe) {
          // Bright highlight ring around YOUR robot
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(rx, rz, 10, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = resolveRobotHex(r.color);
        ctx.beginPath();
        ctx.arc(rx, rz, 6.2, 0, Math.PI * 2);
        ctx.fill();

        // Front arm heading notch
        ctx.strokeStyle = resolveRobotHex(r.armColor);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(rx, rz);
        ctx.lineTo(rx + Math.cos(r.heading) * 8.5, rz - Math.sin(r.heading) * 8.5);
        ctx.stroke();

        if (frame.phase === 'READY' && r.isReady) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(rx, rz, 12.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Soccer ball
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mapX(frame.ball.x), mapZ(frame.ball.z), 4, 0, Math.PI * 2);
      ctx.fill();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [frameRef, mySlot]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-sky-500/35 bg-slate-950/90 p-1">
      <div className="mb-0.5 flex items-center justify-between px-1 font-mono text-[8px] font-bold uppercase text-sky-300">
        <span>Live Arena (You = White Ring)</span>
        <span className="text-white">{scoreLabel}</span>
      </div>
      <canvas ref={canvasRef} width={220} height={110} className="h-[78px] w-full object-contain sm:h-[96px]" />
    </div>
  );
}

export function PhoneControllerPage() {
  const initial = useRef(getInitialQueryParams());

  const [roomInput, setRoomInput] = useState<string>(initial.current.room);
  const [connState, setConnState] = useState<ConnState>('idle');
  const [setupStep, setSetupStep] = useState<SetupStep>('profile');
  const [statusMsg, setStatusMsg] = useState<string>('Connecting to arena room…');
  const [slotError, setSlotError] = useState<string | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<HostTransferPacket | null>(null);
  const [transferBanner, setTransferBanner] = useState<string | null>(null);
  const [eliminatedMsg, setEliminatedMsg] = useState<string | null>(null);
  const [showLivePitch, setShowLivePitch] = useState<boolean>(true);
  const [liveScoreHud, setLiveScoreHud] = useState<string>('0 - 0 · 3:00');
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const liveFrameRef = useRef<SpectatorStateSnapshot | null>(null);

  // Player selection & customization on the phone
  const [selectedSlot, setSelectedSlot] = useState<PlayerSlot>('p1');
  const [playerName, setPlayerName] = useState<string>('');
  const [groupName, setGroupName] = useState<string>('');
  const [bodyColor, setBodyColor] = useState<RobotColor>('#F05A1A');
  const [armColor, setArmColor] = useState<RobotColor>('#F05A1A');
  const [activeWheel, setActiveWheel] = useState<'body' | 'arm' | null>(null);

  // Controller choice & settings (auto-default to keyboard on desktop non-touch screens)
  const [controlStyle, setControlStyle] = useState<ControlStyle>(() => {
    if (typeof window !== 'undefined' && !window.matchMedia('(pointer: coarse)').matches && window.innerWidth >= 900) {
      return 'keyboard';
    }
    return 'erovoutika';
  });
  const [pressedKeys, setPressedKeys] = useState<Record<string, boolean>>({});
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [steerSensitivity, setSteerSensitivity] = useState<number>(1.0);
  const [invertSteer, setInvertSteer] = useState<boolean>(false);
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(true);
  const [isReady, setIsReady] = useState<boolean>(false);

  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('med');
  const [boostHeld, setBoostHeld] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsPromptDismissed, setFsPromptDismissed] = useState(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );

  // Dual E-Robot split pad visuals
  const [leftKnobDy, setLeftKnobDy] = useState(0);
  const [leftActive, setLeftActive] = useState(false);
  const [rightKnobDx, setRightKnobDx] = useState(0);
  const [rightActive, setRightActive] = useState(false);

  // Single 360° Mobile Legends-style dynamic floating Joystick visuals
  const [joyOrigin, setJoyOrigin] = useState<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const connStateRef = useRef<ConnState>(connState);
  connStateRef.current = connState;
  const roomInputRef = useRef(roomInput);
  roomInputRef.current = roomInput;
  const joinedOnceRef = useRef(false);
  const steerSensitivityRef = useRef(steerSensitivity);
  steerSensitivityRef.current = steerSensitivity;
  const invertSteerRef = useRef(invertSteer);
  invertSteerRef.current = invertSteer;
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;
  const controlStyleRef = useRef<ControlStyle>(controlStyle);
  controlStyleRef.current = controlStyle;
  const activeModeRef = useRef<GameMode>(initial.current.mode);

  const profileRef = useRef<{
    slot: PlayerSlot;
    playerName: string;
    teamName?: string;
    bodyColor: RobotColor;
    armColor: RobotColor;
  }>({
    slot: selectedSlot,
    playerName,
    teamName: groupName || undefined,
    bodyColor,
    armColor,
  });
  profileRef.current = {
    slot: selectedSlot,
    playerName,
    teamName: groupName.trim().toUpperCase().slice(0, 14) || undefined,
    bodyColor,
    armColor,
  };

  const clientRef = useRef<PhoneControllerClient | null>(null);
  const leftPadRef = useRef<HTMLDivElement>(null);
  const rightPadRef = useRef<HTMLDivElement>(null);
  const joyPadRef = useRef<HTMLDivElement>(null);
  const leftPointerRef = useRef<number | null>(null);
  const rightPointerRef = useRef<number | null>(null);
  const joyPointerRef = useRef<number | null>(null);
  const boostPointerRef = useRef<number | null>(null);
  const boostHeldRef = useRef<boolean>(false);
  boostHeldRef.current = boostHeld;

  const driveRef = useRef<{
    throttle: number;
    turn: number;
    leftHeld: boolean;
    rightHeld: boolean;
    joyHeld: boolean;
  }>({
    throttle: 0,
    turn: 0,
    leftHeld: false,
    rightHeld: false,
    joyHeld: false,
  });
  const lastSendAtRef = useRef<number>(0);

  const effectiveSpeedLevel = boostHeld ? BOOST_SPEED_LEVEL : SPEED_PRESET_LEVEL[speedPreset];
  const effectiveSpeedRef = useRef(effectiveSpeedLevel);
  effectiveSpeedRef.current = effectiveSpeedLevel;

  const activeMode: GameMode = lobby?.mode ?? initial.current.mode;
  activeModeRef.current = activeMode;
  const matchPhase = lobby?.matchPhase ?? 'READY';
  const homeTeamLabel =
    lobby?.teamNames.home || (activeMode === '3v3-cpu' ? 'BLUE TEAM' : 'ORANGE');
  const awayTeamLabel =
    lobby?.teamNames.away || (activeMode === '3v3-cpu' ? 'ORANGE TEAM' : 'BLUE');

  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  const displayPlayerName = playerName.trim() || `PLAYER ${selectedSlot.slice(1)}`;

  const pulseVibrate = useCallback((ms: number) => {
    if (!hapticsRef.current) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    const onResize = () => setIsPortrait(window.innerHeight > window.innerWidth);
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setFsPromptDismissed(false);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // ignore if unsupported
    }
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    void acquireWakeLock();
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // ignore on iOS Safari
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // ignore
    }
  }, [acquireWakeLock]);

  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    } else {
      await requestLandscapeFullscreen();
    }
  }, [requestLandscapeFullscreen]);

  const resetAllPads = useCallback(() => {
    leftPointerRef.current = null;
    rightPointerRef.current = null;
    joyPointerRef.current = null;
    boostPointerRef.current = null;
    boostHeldRef.current = false;
    setLeftActive(false);
    setRightActive(false);
    setJoyActive(false);
    setJoyOrigin(null);
    setLeftKnobDy(0);
    setRightKnobDx(0);
    setJoyKnob({ x: 0, y: 0 });
    setBoostHeld(false);
    driveRef.current = { throttle: 0, turn: 0, leftHeld: false, rightHeld: false, joyHeld: false };
  }, []);

  const emitDrive = useCallback((force = false) => {
    if (connStateRef.current !== 'connected') return;
    const now = performance.now();
    if (force || now - lastSendAtRef.current >= 30) {
      lastSendAtRef.current = now;
      const d = driveRef.current;
      const boosting = boostHeldRef.current;
      const isJoystick = controlStyleRef.current === 'joystick';
      const driveControlMode = isJoystick ? 'arcade' : 'car';

      let outThrottle = d.throttle;
      let outTurn = d.turn;

      // While HOLD BOOST is pressed without touching the stick, boost forward toward opponent goal!
      if (boosting && Math.abs(d.throttle) < 0.05 && Math.abs(d.turn) < 0.05 && !d.leftHeld && !d.joyHeld) {
        if (isJoystick) {
          // Arcade mode: Left-side team attacks right (+X => turn = -1), Right-side team attacks left (-X => turn = +1)
          const homeSide = isHomeSlot(profileRef.current.slot, activeModeRef.current);
          outThrottle = 0;
          outTurn = homeSide ? -1 : 1;
        } else {
          outThrottle = 1;
        }
      }

      const active =
        boosting ||
        d.leftHeld ||
        d.rightHeld ||
        d.joyHeld ||
        Math.abs(outThrottle) > 0 ||
        Math.abs(outTurn) > 0;
      const scaledTurn = isJoystick
        ? Math.max(-1, Math.min(1, outTurn))
        : Math.max(
            -1,
            Math.min(1, outTurn * steerSensitivityRef.current * (invertSteerRef.current ? -1 : 1)),
          );
      clientRef.current?.sendDrive(
        outThrottle,
        Number(scaledTurn.toFixed(3)),
        effectiveSpeedRef.current,
        active,
        driveControlMode,
      );
    }
  }, []);

  const handleConnectRoom = useCallback(
    (codeOverride?: string, autoRejoin = false) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInputRef.current);
      if (code.length < 4) {
        setStatusMsg('Enter 4-letter room code');
        return;
      }

      resetAllPads();
      setSlotError(null);
      setEliminatedMsg(null);
      setPendingTransfer(null);
      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        onFrame: (frame) => {
          liveFrameRef.current = frame;
          setLiveScoreHud(
            `${frame.scoreHome} - ${frame.scoreAway} · ${formatMiniClock(frame.matchTimeRemaining)}`,
          );
        },
        onTransfer: (pkt) => {
          // Popup Victory + NEXT MATCH button! Clicking it moves this player straight into the next Waiting Room!
          resetAllPads();
          setPendingTransfer(pkt);
          pulseVibrate(60);
        },
        onEliminated: (msg) => {
          setEliminatedMsg(msg);
          resetAllPads();
        },
        onLobbyUpdate: (snap) => {
          setLobby(snap);
          // Sync local ready indicator with host truth
          if (connStateRef.current === 'connected') {
            const mine = snap.slots[profileRef.current.slot];
            if (mine) {
              setIsReady(mine.ready);
            }
          } else {
            // Auto-select first free slot if current selection is not in this mode or already taken while in lobby
            const avail = getAvailableSlotsForMode(snap.mode);
            setSelectedSlot((cur) => {
              if (avail.includes(cur) && !snap.slots[cur]?.connected) return cur;
              const firstFree = avail.find((s) => !snap.slots[s]?.connected);
              const next = firstFree ?? avail[0] ?? 'p1';
              const def = snap.slots[next];
              if (def) {
                setBodyColor(resolveRobotHex(def.bodyColor));
                setArmColor(resolveRobotHex(def.armColor));
              }
              return next;
            });
          }
        },
        onStateChange: (state, msg) => {
          if (state === 'slot_taken') {
            setSlotError(msg || 'Slot already taken — pick another player.');
            setConnState('lobby');
            setSetupStep('profile');
            return;
          }
          setConnState(state);
          if (msg) setStatusMsg(msg);
          if (state === 'lobby' && autoRejoin && joinedOnceRef.current) {
            clientRef.current?.joinSlot(profileRef.current);
          }
          if (state === 'disconnected') {
            resetAllPads();
            setIsReady(false);
          }
          if (state === 'connected') {
            joinedOnceRef.current = true;
            setSlotError(null);
            setIsReady(false);
            pulseVibrate(40);
          }
        },
      });
    },
    [pulseVibrate, resetAllPads],
  );

  // Auto-connect to room lobby on load + automatic wake-from-sleep recovery
  useEffect(() => {
    if (initial.current.room.length >= 4) {
      handleConnectRoom(initial.current.room, false);
    }

    const handleWakeOrOnline = () => {
      resetAllPads();
      if (document.visibilityState === 'hidden') return;
      void acquireWakeLock();
      if (
        (connStateRef.current === 'disconnected' || connStateRef.current === 'idle') &&
        sanitizeRoomCode(roomInputRef.current).length >= 4
      ) {
        handleConnectRoom(roomInputRef.current, joinedOnceRef.current);
      }
    };

    const handleBlurOrHide = () => {
      resetAllPads();
      if (connStateRef.current === 'connected') {
        clientRef.current?.sendDrive(0, 0, effectiveSpeedRef.current, false);
      }
    };

    document.addEventListener('visibilitychange', handleWakeOrOnline);
    window.addEventListener('pageshow', handleWakeOrOnline);
    window.addEventListener('online', handleWakeOrOnline);
    window.addEventListener('blur', handleBlurOrHide);

    return () => {
      document.removeEventListener('visibilitychange', handleWakeOrOnline);
      window.removeEventListener('pageshow', handleWakeOrOnline);
      window.removeEventListener('online', handleWakeOrOnline);
      window.removeEventListener('blur', handleBlurOrHide);
      void wakeLockRef.current?.release();
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connState !== 'connected') return;
    emitDrive(true);
    if (!boostHeld) return;
    // Stream continuous boost packets while HOLD BOOST is pressed so it never drops until released
    const id = window.setInterval(() => {
      emitDrive(true);
    }, 50);
    return () => window.clearInterval(id);
  }, [connState, boostHeld, effectiveSpeedLevel, emitDrive]);

  const handleSelectSlot = (slot: PlayerSlot) => {
    if (lobby?.slots[slot]?.connected) return;
    setSelectedSlot(slot);
    setSlotError(null);
    const info = lobby?.slots[slot];
    if (info) {
      setBodyColor(resolveRobotHex(info.bodyColor));
      setArmColor(resolveRobotHex(info.armColor));
    }
  };

  const handleContinueToController = () => {
    if (lobby?.slots[selectedSlot]?.connected) {
      setSlotError('That player slot is already taken! Pick another open player.');
      return;
    }
    setActiveWheel(null);
    setSlotError(null);
    setSetupStep('controller');
  };

  const handleJoinAndEnterFullscreen = () => {
    if (lobby?.slots[selectedSlot]?.connected) {
      setSlotError('That player slot was just taken! Pick another open player.');
      setSetupStep('profile');
      return;
    }
    void requestLandscapeFullscreen();
    setActiveWheel(null);
    clientRef.current?.joinSlot({
      slot: selectedSlot,
      playerName: playerName.trim().slice(0, 12),
      teamName: groupName.trim().toUpperCase().slice(0, 14) || undefined,
      bodyColor: bodyHex,
      armColor: armHex,
    });
  };

  const syncProfileLive = (
    nextName: string,
    nextBody: RobotColor,
    nextArm: RobotColor,
    nextGroup = groupName,
  ) => {
    if (connState !== 'connected') return;
    clientRef.current?.updateProfile({
      slot: selectedSlot,
      playerName: nextName.trim().slice(0, 12),
      teamName: nextGroup.trim().toUpperCase().slice(0, 14) || undefined,
      bodyColor: resolveRobotHex(nextBody),
      armColor: resolveRobotHex(nextArm),
    });
  };

  const handleProceedNextMatch = useCallback(() => {
    setPendingTransfer((pkt) => {
      if (!pkt) return null;
      setTransferBanner(pkt.bannerText);
      setRoomInput(pkt.targetRoomCode);
      roomInputRef.current = pkt.targetRoomCode;
      setSelectedSlot(pkt.targetSlot);
      profileRef.current = { ...profileRef.current, slot: pkt.targetSlot };
      joinedOnceRef.current = true;
      liveFrameRef.current = null;
      window.setTimeout(() => {
        handleConnectRoom(pkt.targetRoomCode, true);
      }, 40);
      window.setTimeout(() => {
        setTransferBanner((cur) => (cur === pkt.bannerText ? null : cur));
      }, 5000);
      return null;
    });
  }, [handleConnectRoom]);

  // Auto-switch winning player to the next Waiting Room after 3.5s (or immediately when they press Next Match!)
  useEffect(() => {
    if (!pendingTransfer) return;
    const t = window.setTimeout(() => {
      handleProceedNextMatch();
    }, 3500);
    return () => window.clearTimeout(t);
  }, [pendingTransfer, handleProceedNextMatch]);

  const handleToggleReady = useCallback(() => {
    if (connStateRef.current !== 'connected') return;
    setIsReady((prev) => {
      const next = !prev;
      pulseVibrate(next ? 35 : 15);
      clientRef.current?.setReady(next);
      return next;
    });
  }, [pulseVibrate]);

  const sendAction = useCallback(
    (action: ControllerAction) => {
      if (connStateRef.current !== 'connected') return;
      pulseVibrate(20);
      clientRef.current?.sendAction(action);
    },
    [pulseVibrate],
  );

  // PC / Laptop Keyboard controls when connected in 'keyboard' mode (also works anytime while not typing in an input!)
  useEffect(() => {
    if (connState !== 'connected') return;

    const DRIVE_KEYS = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ShiftLeft',
      'ShiftRight',
    ]);

    const syncKeyboardDrive = (force = false) => {
      const k = pressedKeysRef.current;
      let throttle = 0;
      let turn = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) throttle += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) throttle -= 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) turn += 1;
      if (k.has('KeyD') || k.has('ArrowRight')) turn -= 1;

      const shiftBoost = k.has('ShiftLeft') || k.has('ShiftRight');
      setBoostHeld(shiftBoost);

      const kbActive = throttle !== 0 || turn !== 0;
      driveRef.current.throttle = throttle;
      driveRef.current.turn = turn;
      driveRef.current.joyHeld = kbActive;
      emitDrive(force);
    };

    const isInputTarget = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputTarget(e.target) || settingsOpen) return;
      if (e.code === 'Digit1') {
        setSpeedPreset('low');
        return;
      }
      if (e.code === 'Digit2') {
        setSpeedPreset('med');
        return;
      }
      if (e.code === 'Digit3') {
        setSpeedPreset('high');
        return;
      }
      if (e.code === 'KeyR' && matchPhase === 'READY') {
        e.preventDefault();
        handleToggleReady();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        sendAction('pause');
        return;
      }
      if (DRIVE_KEYS.has(e.code)) {
        e.preventDefault();
        if (!pressedKeysRef.current.has(e.code)) {
          pressedKeysRef.current.add(e.code);
          setPressedKeys((prev) => ({ ...prev, [e.code]: true }));
          syncKeyboardDrive(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (DRIVE_KEYS.has(e.code)) {
        pressedKeysRef.current.delete(e.code);
        setPressedKeys((prev) => ({ ...prev, [e.code]: false }));
        syncKeyboardDrive(true);
      }
    };

    const onBlur = () => {
      if (pressedKeysRef.current.size > 0) {
        pressedKeysRef.current.clear();
        setPressedKeys({});
        syncKeyboardDrive(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [connState, emitDrive, handleToggleReady, matchPhase, sendAction, settingsOpen]);

  // --- EROVOUTIKA DUAL-PAD HANDLERS ---
  const updateLeftThrottle = (clientY: number, force = false) => {
    const pad = leftPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cy = rect.top + rect.height / 2;
    const maxTravel = Math.min(PAD_MAX_TRAVEL, rect.height * 0.34);
    const dy = Math.max(-maxTravel, Math.min(maxTravel, clientY - cy));
    const norm = -dy / (maxTravel || 1);
    const mag = Math.abs(norm);
    const throttle =
      mag > PAD_DEADZONE
        ? Number((Math.sign(norm) * ((mag - PAD_DEADZONE) / (1 - PAD_DEADZONE))).toFixed(3))
        : 0;

    setLeftKnobDy(dy);
    driveRef.current.throttle = throttle;
    driveRef.current.leftHeld = true;
    emitDrive(force);
  };

  const handleLeftDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (connState !== 'connected' || leftPointerRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    leftPointerRef.current = e.pointerId;
    setLeftActive(true);
    updateLeftThrottle(e.clientY, true);
  };

  const handleLeftMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (leftPointerRef.current !== e.pointerId) return;
    updateLeftThrottle(e.clientY, false);
  };

  const handleLeftUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (leftPointerRef.current !== e.pointerId) return;
    leftPointerRef.current = null;
    setLeftActive(false);
    setLeftKnobDy(0);
    driveRef.current.throttle = 0;
    driveRef.current.leftHeld = false;
    emitDrive(true);
  };

  const updateRightSteer = (clientX: number, force = false) => {
    const pad = rightPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const maxTravel = Math.min(PAD_MAX_TRAVEL, rect.width * 0.34);
    const dx = Math.max(-maxTravel, Math.min(maxTravel, clientX - cx));
    const norm = -dx / (maxTravel || 1);
    const mag = Math.abs(norm);
    const turn =
      mag > PAD_DEADZONE
        ? Number((Math.sign(norm) * ((mag - PAD_DEADZONE) / (1 - PAD_DEADZONE))).toFixed(3))
        : 0;

    setRightKnobDx(dx);
    driveRef.current.turn = turn;
    driveRef.current.rightHeld = true;
    emitDrive(force);
  };

  const handleRightDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (connState !== 'connected' || rightPointerRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    rightPointerRef.current = e.pointerId;
    setRightActive(true);
    updateRightSteer(e.clientX, true);
  };

  const handleRightMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (rightPointerRef.current !== e.pointerId) return;
    updateRightSteer(e.clientX, false);
  };

  const handleRightUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (rightPointerRef.current !== e.pointerId) return;
    rightPointerRef.current = null;
    setRightActive(false);
    setRightKnobDx(0);
    driveRef.current.turn = 0;
    driveRef.current.rightHeld = false;
    emitDrive(true);
  };

  // --- 360° MOBILE LEGENDS-STYLE DYNAMIC FLOATING JOYSTICK HANDLERS ---
  const JOY_FOLLOW_THRESHOLD = 76;

  const updateJoystick = (clientX: number, clientY: number, force = false) => {
    const pad = joyPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const maxR = Math.min(JOY_MAX_RADIUS, Math.min(rect.width, rect.height) * 0.34);

    let dx = localX - joyOriginRef.current.x;
    let dy = localY - joyOriginRef.current.y;
    const rawDist = Math.hypot(dx, dy);

    // Mobile Legends-style soft follow when thumb drifts far past the rim
    if (rawDist > JOY_FOLLOW_THRESHOLD && rawDist > 0.001) {
      const pull = (rawDist - JOY_FOLLOW_THRESHOLD) * 0.55;
      const margin = 52;
      const nextX = Math.max(
        margin,
        Math.min(rect.width - margin, joyOriginRef.current.x + (dx / rawDist) * pull),
      );
      const nextY = Math.max(
        margin,
        Math.min(rect.height - margin, joyOriginRef.current.y + (dy / rawDist) * pull),
      );
      joyOriginRef.current = { x: nextX, y: nextY };
      setJoyOrigin({ x: nextX, y: nextY });
      dx = localX - nextX;
      dy = localY - nextY;
    }

    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    const normX = -dx / (maxR || 1); // left = +1, right = -1
    const normY = -dy / (maxR || 1); // up = +1, down = -1
    const mag = Math.hypot(normX, normY);

    let throttle = 0;
    let turn = 0;
    if (mag > PAD_DEADZONE) {
      const scaledMag = (mag - PAD_DEADZONE) / (1 - PAD_DEADZONE);
      throttle = Number(((normY / mag) * Math.min(1, scaledMag)).toFixed(3));
      turn = Number(((normX / mag) * Math.min(1, scaledMag)).toFixed(3));
    }

    setJoyKnob({ x: dx, y: dy });
    driveRef.current.throttle = throttle;
    driveRef.current.turn = turn;
    driveRef.current.joyHeld = true;
    emitDrive(force);
  };

  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (connState !== 'connected' || joyPointerRef.current !== null) return;
    const pad = joyPadRef.current;
    if (!pad) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerRef.current = e.pointerId;

    // Spawn/center the joystick directly where the thumb touched (just like Mobile Legends!)
    const rect = pad.getBoundingClientRect();
    const margin = 56;
    const clampedX = Math.max(margin, Math.min(rect.width - margin, e.clientX - rect.left));
    const clampedY = Math.max(margin, Math.min(rect.height - margin, e.clientY - rect.top));
    joyOriginRef.current = { x: clampedX, y: clampedY };
    setJoyOrigin({ x: clampedX, y: clampedY });
    setJoyKnob({ x: 0, y: 0 });
    setJoyActive(true);
    driveRef.current.throttle = 0;
    driveRef.current.turn = 0;
    driveRef.current.joyHeld = true;
    emitDrive(true);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerRef.current !== e.pointerId) return;
    updateJoystick(e.clientX, e.clientY, false);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerRef.current !== e.pointerId) return;
    joyPointerRef.current = null;
    setJoyActive(false);
    setJoyOrigin(null);
    setJoyKnob({ x: 0, y: 0 });
    driveRef.current.throttle = 0;
    driveRef.current.turn = 0;
    driveRef.current.joyHeld = false;
    emitDrive(true);
  };

  const pwmValue = SPEED_PWM_TABLE[effectiveSpeedLevel] ?? 186;
  const availableSlots = getAvailableSlotsForMode(activeMode);

  // Compute live connected/ready counts from lobby snapshot
  const connectedCount = availableSlots.filter((s) => lobby?.slots[s]?.connected).length;
  const readyCount = availableSlots.filter((s) => lobby?.slots[s]?.ready).length;

  // ============================================================================
  // PRE-CONNECTION SETUP FLOW (Step 1: Name/Team/Color -> Step 2: Choose Controller & Fullscreen)
  // ============================================================================
  if (connState !== 'connected') {
    const homeSlots = availableSlots.filter((s) => isHomeSlot(s, activeMode));
    const awaySlots = availableSlots.filter((s) => !isHomeSlot(s, activeMode));

    return (
      <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col overflow-y-auto bg-[#060d19] p-4 text-slate-100">
        <div className="mx-auto my-auto flex w-full max-w-md flex-col gap-4 rounded-3xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
                EROVOUTIKA SOCCER ARENA · STEP {setupStep === 'profile' ? '1 / 2' : '2 / 2'}
              </p>
              <h1 className="font-display text-lg font-extrabold text-white">
                {setupStep === 'profile' ? 'Join & Customize Robot' : 'Choose Your Controller'}
              </h1>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold ${
                connState === 'lobby'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : connState === 'connecting'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-red-500/20 text-red-300'
              }`}
            >
              {connState === 'lobby' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {connState === 'lobby' ? 'CONNECTED' : connState === 'connecting' ? 'CONNECTING' : 'OFFLINE'}
            </span>
          </div>

          {/* Disconnected Retry Box */}
          {connState === 'disconnected' && (
            <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 text-center">
              <p className="font-display text-sm font-bold text-white">You Are Disconnected</p>
              <p className="font-mono text-[11px] text-amber-200">{statusMsg}</p>
              <button
                type="button"
                onClick={() => handleConnectRoom(roomInput, joinedOnceRef.current)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Connect Again
              </button>
            </div>
          )}

          {slotError && (
            <div className="rounded-xl border border-red-500/50 bg-red-500/15 px-3 py-2 font-mono text-[11px] text-red-200">
              {slotError}
            </div>
          )}

          {setupStep === 'profile' ? (
            <>
              {/* Room Code (auto-filled from QR) */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                  placeholder="ROOM CODE"
                  maxLength={6}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-sm font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
                />
                {connState !== 'lobby' && (
                  <button
                    type="button"
                    onClick={() => handleConnectRoom(roomInput, false)}
                    className="shrink-0 cursor-pointer rounded-xl bg-[#F05A1A] px-4 py-2 font-mono text-xs font-bold text-white"
                  >
                    Connect
                  </button>
                )}
              </div>

              {/* 1. Player Name & Group / Team Name Inputs */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <User className="h-3.5 w-3.5 text-sky-400" />
                    Player Name
                  </label>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value.slice(0, 12))}
                    placeholder={`e.g. MARK (${selectedSlot.toUpperCase()})`}
                    maxLength={12}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-[#F05A1A]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <User className="h-3.5 w-3.5 text-emerald-400" />
                    Group / Team Name
                  </label>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value.slice(0, 14))}
                    placeholder={
                      isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel
                    }
                    maxLength={14}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm font-bold uppercase text-white outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              {/* 2. Choose Team & Player Slot (P1-P3 vs P4-P6 in 3v3, strictly 1 device per slot) */}
              <div className="flex flex-col gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Choose Team &amp; Player Slot (1 Device Only)
                </span>

                <div className={`grid gap-2 ${awaySlots.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {/* Left / Home Team Column (P1, P2, P3) */}
                  <div className="flex flex-col gap-1.5 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-2">
                    <span className="px-1 font-mono text-[10px] font-bold uppercase text-sky-400">
                      {homeTeamLabel}
                    </span>
                    {homeSlots.map((slotKey) => {
                      const info = lobby?.slots[slotKey];
                      const isTaken = Boolean(info?.connected);
                      const isSelected = selectedSlot === slotKey && !isTaken;
                      return (
                        <button
                          key={slotKey}
                          type="button"
                          disabled={isTaken}
                          onClick={() => handleSelectSlot(slotKey)}
                          className={`flex flex-col items-start gap-0.5 rounded-xl border p-2 text-left transition-all ${
                            isTaken
                              ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-50'
                              : isSelected
                                ? 'cursor-pointer border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400'
                                : 'cursor-pointer border-slate-700 bg-slate-950/80 hover:border-slate-500'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="font-display text-sm font-bold text-white">
                              Player {slotKey.slice(1)}
                            </span>
                            {isTaken ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-red-300">
                                <Lock className="h-2.5 w-2.5" />
                                TAKEN
                              </span>
                            ) : isSelected ? (
                              <Check className="h-4 w-4 text-emerald-400" />
                            ) : null}
                          </div>
                          {isTaken && info?.playerName && (
                            <span className="truncate font-mono text-[10px] uppercase text-slate-400">
                              {info.playerName}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Right / Away Team Column (P4, P5, P6) */}
                  {awaySlots.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-2xl border border-[#F05A1A]/30 bg-[#F05A1A]/5 p-2">
                      <span className="px-1 font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
                        {awayTeamLabel}
                      </span>
                      {awaySlots.map((slotKey) => {
                        const info = lobby?.slots[slotKey];
                        const isTaken = Boolean(info?.connected);
                        const isSelected = selectedSlot === slotKey && !isTaken;
                        return (
                          <button
                            key={slotKey}
                            type="button"
                            disabled={isTaken}
                            onClick={() => handleSelectSlot(slotKey)}
                            className={`flex flex-col items-start gap-0.5 rounded-xl border p-2 text-left transition-all ${
                              isTaken
                                ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-50'
                                : isSelected
                                  ? 'cursor-pointer border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400'
                                  : 'cursor-pointer border-slate-700 bg-slate-950/80 hover:border-slate-500'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between">
                              <span className="font-display text-sm font-bold text-white">
                                Player {slotKey.slice(1)}
                              </span>
                              {isTaken ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-red-300">
                                  <Lock className="h-2.5 w-2.5" />
                                  TAKEN
                                </span>
                              ) : isSelected ? (
                                <Check className="h-4 w-4 text-emerald-400" />
                              ) : null}
                            </div>
                            {isTaken && info?.playerName && (
                              <span className="truncate font-mono text-[10px] uppercase text-slate-400">
                                {info.playerName}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Customize Body & Arm Colors on Phone */}
              <div className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Palette className="h-3.5 w-3.5 text-[#F05A1A]" />
                  Customize Your Robot Colors
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
                      activeWheel === 'body'
                        ? 'border-white bg-slate-800 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-200'
                    }`}
                  >
                    <span>Body</span>
                    <span
                      className="h-5 w-5 rounded-full border-2 border-white/70"
                      style={{ backgroundColor: bodyHex }}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
                      activeWheel === 'arm'
                        ? 'border-white bg-slate-800 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-200'
                    }`}
                  >
                    <span>Arm</span>
                    <span
                      className="h-5 w-5 rounded-full border-2 border-white/70"
                      style={{ backgroundColor: armHex }}
                    />
                  </button>
                </div>

                {activeWheel && (
                  <div className="flex flex-col items-center rounded-2xl border border-slate-700 bg-slate-950 p-3">
                    <div className="mb-2 flex w-full items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-300">
                      <span>Pick {activeWheel} Color</span>
                      <button
                        type="button"
                        onClick={() => setActiveWheel(null)}
                        className="rounded bg-slate-800 px-2 py-0.5 text-slate-200"
                      >
                        Done
                      </button>
                    </div>
                    <ColorWheelPicker
                      value={activeWheel === 'body' ? bodyHex : armHex}
                      onChange={(hex) => {
                        if (activeWheel === 'body') setBodyColor(hex);
                        else setArmColor(hex);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Next: Choose Controller */}
              <button
                type="button"
                disabled={connState !== 'lobby' || Boolean(lobby?.slots[selectedSlot]?.connected)}
                onClick={handleContinueToController}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#F05A1A] py-3.5 font-display text-sm font-extrabold text-white shadow-xl transition-transform hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next: Choose Controller
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          ) : (
            /* STEP 2: CHOOSE CONTROLLER STYLE + CONTINUE & ENTER FULLSCREEN */
            <>
              {/* Player Summary Strip */}
              <div className="flex items-center justify-between rounded-2xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border border-white/70" style={{ backgroundColor: bodyHex }} />
                  <span
                    className="h-4 w-4 rounded-full border-2 border-dashed border-white/70"
                    style={{ backgroundColor: armHex }}
                  />
                  <div>
                    <p className="font-display text-sm font-bold text-white">{displayPlayerName}</p>
                    <p className="font-mono text-[10px] uppercase text-slate-400">
                      Player {selectedSlot.slice(1)} ·{' '}
                      {isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSetupStep('profile')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-mono text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Edit
                </button>
              </div>

              {/* Controller Style Cards */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => setControlStyle('erovoutika')}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all ${
                    controlStyle === 'erovoutika'
                      ? 'border-emerald-400 bg-emerald-500/15 shadow-lg'
                      : 'border-slate-700 bg-slate-950/80 hover:border-slate-500'
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[#F05A1A]">
                    <SlidersHorizontal className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-extrabold text-white">
                        Erovoutika Controller
                      </span>
                      {controlStyle === 'erovoutika' && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Official E-Robot dual-pad: Left ↑FWD/↓BWD · Middle Controls · Right ←LEFT/→RIGHT
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setControlStyle('joystick')}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all ${
                    controlStyle === 'joystick'
                      ? 'border-emerald-400 bg-emerald-500/15 shadow-lg'
                      : 'border-slate-700 bg-slate-950/80 hover:border-slate-500'
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sky-400">
                    <Gamepad2 className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-extrabold text-white">
                        Joystick
                      </span>
                      {controlStyle === 'joystick' && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Single 360° analog thumb joystick on the left + Speed, Boost &amp; Ready on the right
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setControlStyle('keyboard')}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all ${
                    controlStyle === 'keyboard'
                      ? 'border-emerald-400 bg-emerald-500/15 shadow-lg'
                      : 'border-slate-700 bg-slate-950/80 hover:border-slate-500'
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-emerald-400">
                    <Keyboard className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-extrabold text-white">
                        Keyboard (PC / Laptop)
                      </span>
                      {controlStyle === 'keyboard' && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Drive with WASD or Arrow Keys · Shift Boost · 1/2/3 Speed · R Ready · Space Pause
                    </p>
                  </div>
                </button>
              </div>

              <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-center font-mono text-[10px] text-sky-200">
                Tip: After joining, drive your robot into position on the pitch, then tap{' '}
                <strong className="text-emerald-300">READY</strong>!
              </p>

              {/* Continue & Enter Fullscreen Button */}
              <button
                type="button"
                disabled={connState !== 'lobby' || Boolean(lobby?.slots[selectedSlot]?.connected)}
                onClick={handleJoinAndEnterFullscreen}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 font-display text-sm font-extrabold text-slate-950 shadow-xl transition-transform hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Maximize2 className="h-4 w-4" />
                Continue &amp; Enter Fullscreen
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // SHARED CENTER CONTROLS PANEL (Used in both Erovoutika Dual-Pad & Joystick modes)
  // ============================================================================
  const renderMiddleControls = (compact = false) => (
    <div
      className={`flex flex-col justify-between gap-2 rounded-2xl border border-slate-700/80 bg-[#040914] p-2.5 shadow-xl sm:p-3.5 ${
        compact ? 'col-span-6' : 'col-span-4'
      }`}
    >
      {/* Top Bar: Player + LIVE + Settings + Fullscreen */}
      <div className="flex items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: bodyHex }} />
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/60"
            style={{ backgroundColor: armHex }}
          />
          <span className="truncate font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            {displayPlayerName}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
            <Wifi className="h-2.5 w-2.5" />
            LIVE
          </span>
          <button
            type="button"
            onClick={() => setShowLivePitch((v) => !v)}
            className={`inline-flex cursor-pointer items-center rounded border p-1 ${
              showLivePitch
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
            title="Toggle Live Arena View on Screen"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex cursor-pointer items-center rounded border border-slate-700 bg-slate-900 p-1 text-slate-200 hover:bg-slate-800"
            title="Controller Settings"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex cursor-pointer items-center rounded border border-slate-700 bg-slate-900 p-1 text-slate-200 hover:bg-slate-800"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Team & Slot Badge */}
      <div className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-1 font-mono text-[9px] uppercase text-slate-300">
        <span className="truncate">
          {lobby?.roomLabel ? `${lobby.roomLabel} · ` : ''}
          {isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel}
        </span>
        <span className="shrink-0 font-bold text-sky-300">{selectedSlot.toUpperCase()}</span>
      </div>

      {/* Auto-Transfer Victory Banner */}
      {transferBanner && (
        <div className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-2.5 py-1.5 text-center font-mono text-[10px] font-extrabold text-amber-200">
          {transferBanner}
        </div>
      )}

      {/* Live On-Screen Arena View (Play & see your car directly on your phone/laptop screen!) */}
      {showLivePitch && (
        <ControllerLivePitch
          frameRef={liveFrameRef}
          mySlot={selectedSlot}
          scoreLabel={liveScoreHud}
        />
      )}

      {/* PRE-MATCH POSITIONING READY / CANCEL READY BUTTON (Auto-starts match when everyone is Ready!) */}
      {matchPhase === 'READY' && (
        <div className="flex flex-col gap-1">
          {lobby?.waitingForOpponent ? (
            <div className="rounded-xl border border-sky-400/60 bg-sky-500/15 px-2.5 py-2 text-center">
              <p className="font-display text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
                Waiting for Opponent · Please Standby
              </p>
              <p className="mt-0.5 font-mono text-[9px] text-slate-200">
                Drive your car on screen while waiting!
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between font-mono text-[9px] uppercase text-sky-300">
                <span>{isReady ? 'Ready! Waiting for others' : 'Position Car, Then Ready'}</span>
                <span className="font-bold text-emerald-300">
                  {readyCount}/{Math.max(connectedCount, 1)} Ready
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleReady}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 py-2 font-display text-xs font-extrabold tracking-wider transition-all active:scale-95 ${
                  isReady
                    ? 'border-red-400/80 bg-red-500/20 text-red-200 hover:bg-red-500/30'
                    : 'animate-pulse border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/35 hover:bg-emerald-400'
                }`}
              >
                {isReady ? <X className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                {isReady ? 'CANCEL READY' : 'READY'}
              </button>
            </>
          )}
        </div>
      )}

      {/* 3-Way Speed Selector */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-slate-400">
          <span>Speed</span>
          <span className="text-slate-200">{pwmValue} PWM</span>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1">
          {(['low', 'med', 'high'] as const).map((preset) => {
            const active = speedPreset === preset && !boostHeld;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setSpeedPreset(preset)}
                style={active ? { backgroundColor: bodyHex } : undefined}
                className={`cursor-pointer rounded-lg py-1.5 font-mono text-[10px] font-bold uppercase transition-colors ${
                  active ? 'text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      {/* Middle Action Buttons: HOLD BOOST + PAUSE (NO KICKOFF!) */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onPointerDown={(e) => {
            if (connState !== 'connected') return;
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            boostPointerRef.current = e.pointerId;
            boostHeldRef.current = true;
            setBoostHeld(true);
            emitDrive(true);
          }}
          onPointerUp={(e) => {
            if (boostPointerRef.current !== e.pointerId) return;
            boostPointerRef.current = null;
            boostHeldRef.current = false;
            setBoostHeld(false);
            emitDrive(true);
          }}
          onPointerCancel={(e) => {
            if (boostPointerRef.current !== e.pointerId) return;
            boostPointerRef.current = null;
            boostHeldRef.current = false;
            setBoostHeld(false);
            emitDrive(true);
          }}
          style={{ touchAction: 'none' }}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 py-2 font-display text-xs font-extrabold tracking-wider transition-colors ${
            boostHeld
              ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/40'
              : 'border-amber-400/50 bg-amber-500/15 text-amber-300'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          {boostHeld ? 'BOOSTING!' : 'HOLD BOOST'}
        </button>

        <button
          type="button"
          onClick={() => sendAction('pause')}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 py-2 font-mono text-[10px] font-bold text-slate-200 active:scale-95"
        >
          <Pause className="h-3.5 w-3.5" />
          PAUSE / RESUME
        </button>
      </div>
    </div>
  );

  // ============================================================================
  // ACTIVE LANDSCAPE CONTROLLER (Erovoutika Dual-Pad OR 360° Joystick + Settings)
  // ============================================================================
  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] select-none flex-col overflow-hidden bg-[#060d19] text-slate-100 touch-none">
      {/* Centered Enter Fullscreen Popup in the Middle of the Screen */}
      {!isFullscreen && !fsPromptDismissed && !settingsOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-xs flex-col items-center gap-3 rounded-3xl border border-emerald-400/45 bg-slate-900/95 p-5 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Maximize2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-white">
                Enter Fullscreen
              </h2>
              <p className="mt-1 font-mono text-[11px] text-slate-300">
                {isPortrait
                  ? 'Tap below to enter landscape fullscreen for full controller grip.'
                  : 'Tap below to lock fullscreen so controls stay smooth.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFsPromptDismissed(true);
                void requestLandscapeFullscreen();
              }}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400 active:scale-95"
            >
              <Maximize2 className="h-4 w-4" />
              Enter Fullscreen
            </button>
            <button
              type="button"
              onClick={() => setFsPromptDismissed(true)}
              className="cursor-pointer font-mono text-[10px] text-slate-400 underline-offset-4 hover:text-slate-200 hover:underline"
            >
              Continue without fullscreen
            </button>
          </div>
        </div>
      )}

      {controlStyle === 'erovoutika' ? (
        /* EROVOUTIKA DUAL-PAD CONTROLLER: Left FWD/BWD · Middle Controls · Right LEFT/RIGHT */
        <div className="grid min-h-0 flex-1 grid-cols-12 gap-2.5 p-2.5 sm:gap-3.5 sm:p-4">
          {/* LEFT PAD: Vertical Throttle (↑ FWD / ↓ BWD) */}
          <div
            ref={leftPadRef}
            onPointerDown={handleLeftDown}
            onPointerMove={handleLeftMove}
            onPointerUp={handleLeftUp}
            onPointerCancel={handleLeftUp}
            className="relative col-span-4 flex flex-col items-center justify-between overflow-hidden rounded-[2rem] border-2 bg-slate-900/80 py-4 shadow-inner"
            style={{ touchAction: 'none', borderColor: leftActive ? bodyHex : `${bodyHex}66` }}
          >
            <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-300">
              <ChevronUp className="h-4 w-4 text-slate-400" />
              <span>FWD</span>
            </div>

            <div className="pointer-events-none relative flex flex-1 items-center justify-center">
              <div className="h-28 w-1.5 rounded-full bg-slate-800/90" />
              <div
                className="absolute flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-white/80 text-white shadow-2xl sm:h-20 sm:w-20"
                style={{
                  backgroundColor: bodyHex,
                  transform: `translateY(${leftKnobDy}px)`,
                }}
              >
                <ChevronUp className="h-4 w-4 -mb-0.5" />
                <ChevronDown className="h-4 w-4 -mt-0.5" />
              </div>
            </div>

            <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-300">
              <span>BWD</span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </div>
          </div>

          {renderMiddleControls(false)}

          {/* RIGHT PAD: Horizontal Steering (← LEFT / → RIGHT) */}
          <div
            ref={rightPadRef}
            onPointerDown={handleRightDown}
            onPointerMove={handleRightMove}
            onPointerUp={handleRightUp}
            onPointerCancel={handleRightUp}
            className="relative col-span-4 flex items-center justify-between overflow-hidden rounded-[2rem] border-2 bg-slate-900/80 px-3 shadow-inner sm:px-5"
            style={{ touchAction: 'none', borderColor: rightActive ? armHex : `${armHex}66` }}
          >
            <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-300">
              <ChevronLeft className="h-4 w-4 text-slate-400" />
              <span>LEFT</span>
            </div>

            <div className="pointer-events-none relative flex flex-1 items-center justify-center">
              <div className="h-1.5 w-28 rounded-full bg-slate-800/90" />
              <div
                className="absolute flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/80 text-white shadow-2xl sm:h-20 sm:w-20"
                style={{
                  backgroundColor: armHex,
                  transform: `translateX(${rightKnobDx}px)`,
                }}
              >
                <ChevronLeft className="h-4 w-4 -mr-0.5" />
                <ChevronRight className="h-4 w-4 -ml-0.5" />
              </div>
            </div>

            <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-300">
              <ChevronRight className="h-4 w-4 text-slate-400" />
              <span>RIGHT</span>
            </div>
          </div>
        </div>
      ) : controlStyle === 'joystick' ? (
        /* 360° JOYSTICK CONTROLLER: Large Analog Stick Left + Controls Right */
        <div className="grid min-h-0 flex-1 grid-cols-12 gap-3 p-3 sm:gap-4 sm:p-4">
          {/* LEFT 6 COLS: 360° Mobile Legends-Style Dynamic Floating Joystick */}
          <div
            ref={joyPadRef}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            className="relative col-span-6 overflow-hidden rounded-[2rem] border-2 bg-slate-900/80 shadow-inner"
            style={{ touchAction: 'none', borderColor: joyActive ? bodyHex : `${bodyHex}66` }}
          >
            {/* Outer Joystick Ring — snaps directly under thumb on touch, returns to center on release */}
            <div
              className="pointer-events-none absolute flex h-40 w-40 items-center justify-center rounded-full border-2 border-dashed border-slate-700/90 bg-slate-950/60 sm:h-48 sm:w-48"
              style={{
                left: joyOrigin ? `${joyOrigin.x}px` : '50%',
                top: joyOrigin ? `${joyOrigin.y}px` : '50%',
                transform: 'translate(-50%, -50%)',
                opacity: joyActive ? 1 : 0.78,
              }}
            >
              <span className="absolute top-2 font-mono text-[10px] font-bold text-slate-400">▲</span>
              <span className="absolute bottom-2 font-mono text-[10px] font-bold text-slate-400">▼</span>
              <span className="absolute left-2.5 font-mono text-[10px] font-bold text-slate-400">◀</span>
              <span className="absolute right-2.5 font-mono text-[10px] font-bold text-slate-400">▶</span>

              {/* Movable Thumb Knob */}
              <div
                className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/85 text-white shadow-2xl sm:h-20 sm:w-20"
                style={{
                  backgroundColor: bodyHex,
                  transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
                }}
              >
                <Gamepad2 className="h-6 w-6 opacity-90" />
              </div>
            </div>
          </div>

          {renderMiddleControls(true)}
        </div>
      ) : (
        /* PC / LAPTOP KEYBOARD CONTROLLER: Live Keycap Telemetry + Center Controls */
        <div className="grid min-h-0 flex-1 grid-cols-12 gap-3 p-3 sm:gap-4 sm:p-4">
          <div className="col-span-6 flex flex-col items-center justify-center gap-4 rounded-[2rem] border-2 border-slate-700/80 bg-slate-900/80 p-4 shadow-inner">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald-300">
              <Keyboard className="h-4 w-4" />
              PC / Laptop Keyboard Active
            </div>

            {/* Live WASD / Arrows Keycap Grid */}
            <div className="flex flex-col items-center gap-2">
              <div
                className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                  pressedKeys.KeyW || pressedKeys.ArrowUp
                    ? 'scale-95 border-white text-white shadow-lg'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
                style={
                  pressedKeys.KeyW || pressedKeys.ArrowUp ? { backgroundColor: bodyHex } : undefined
                }
              >
                <span>W</span>
                <span className="text-[9px] opacity-70">↑ FWD</span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyA || pressedKeys.ArrowLeft
                      ? 'scale-95 border-white text-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyA || pressedKeys.ArrowLeft
                      ? { backgroundColor: armHex }
                      : undefined
                  }
                >
                  <span>A</span>
                  <span className="text-[9px] opacity-70">← LEFT</span>
                </div>
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyS || pressedKeys.ArrowDown
                      ? 'scale-95 border-white text-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyS || pressedKeys.ArrowDown
                      ? { backgroundColor: bodyHex }
                      : undefined
                  }
                >
                  <span>S</span>
                  <span className="text-[9px] opacity-70">↓ BWD</span>
                </div>
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyD || pressedKeys.ArrowRight
                      ? 'scale-95 border-white text-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyD || pressedKeys.ArrowRight
                      ? { backgroundColor: armHex }
                      : undefined
                  }
                >
                  <span>D</span>
                  <span className="text-[9px] opacity-70">→ RIGHT</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-amber-300">Shift</strong> Boost
              </span>
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-sky-300">1 / 2 / 3</strong> Speed
              </span>
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-emerald-300">R</strong> Ready
              </span>
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-white">Space</strong> Pause
              </span>
            </div>
          </div>

          {renderMiddleControls(true)}
        </div>
      )}

      {/* VICTORY -> NEXT MATCH POPUP MODAL (Even 1 player clicking moves straight into the Waiting Room!) */}
      {pendingTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border-2 border-emerald-400/70 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
              <Trophy className="h-8 w-8" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                Match Victory
              </p>
              <h2 className="mt-1 font-display text-2xl font-extrabold text-white">You Won!</h2>
              <p className="mt-1.5 font-mono text-xs text-slate-300">
                {pendingTransfer.bannerText}
              </p>
            </div>
            <button
              type="button"
              onClick={handleProceedNextMatch}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 font-display text-base font-extrabold text-slate-950 shadow-xl transition-transform hover:bg-emerald-400 active:scale-95"
            >
              Next Match
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Eliminated / Match Complete Overlay */}
      {eliminatedMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-white">Match Finished</h2>
            <p className="font-mono text-xs text-slate-300">{eliminatedMsg}</p>
            <div className="flex w-full gap-2">
              <a
                href={`${import.meta.env.BASE_URL}?view=spectator&room=${roomInput}`}
                className="inline-flex flex-1 items-center justify-center rounded-xl bg-sky-500 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-sky-400"
              >
                Watch Finals
              </a>
              <button
                type="button"
                onClick={() => {
                  setEliminatedMsg(null);
                  clientRef.current?.disconnect();
                  setConnState('idle');
                }}
                className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Join New Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONTROLLER SETTINGS MODAL (Live switch Erovoutika ↔ Joystick, Sensitivity, Invert, Name/Colors) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="relative flex max-h-[90dvh] w-full max-w-md flex-col gap-3.5 overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#F05A1A]" />
                <h2 className="font-display text-base font-extrabold text-white">
                  Controller Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setSettingsOpen(false);
                }}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Switch Control Layout */}
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Control Type
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    resetAllPads();
                    setControlStyle('erovoutika');
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2.5 font-mono text-[10px] font-bold ${
                    controlStyle === 'erovoutika'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Erovoutika
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAllPads();
                    setControlStyle('joystick');
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2.5 font-mono text-[10px] font-bold ${
                    controlStyle === 'joystick'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  Joystick
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAllPads();
                    setControlStyle('keyboard');
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2.5 font-mono text-[10px] font-bold ${
                    controlStyle === 'keyboard'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  Keyboard
                </button>
              </div>
            </div>

            {/* Steering Sensitivity */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-400">
                <span>Steering Sensitivity</span>
                <span className="text-sky-300">{Math.round(steerSensitivity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.1}
                value={steerSensitivity}
                onChange={(e) => setSteerSensitivity(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[#F05A1A]"
              />
            </div>

            {/* Toggles: Invert Steering & Haptics */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInvertSteer((v) => !v)}
                className={`cursor-pointer rounded-xl border px-3 py-2 font-mono text-[11px] font-bold ${
                  invertSteer
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                Invert Steer: {invertSteer ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setHapticsEnabled((v) => !v)}
                className={`cursor-pointer rounded-xl border px-3 py-2 font-mono text-[11px] font-bold ${
                  hapticsEnabled
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                Vibration: {hapticsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Live Player Name, Group Name & Robot Colors */}
            <div className="flex flex-col gap-2 border-t border-slate-800 pt-2.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Player Name, Group Name &amp; Colors (Live Sync)
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => {
                    const next = e.target.value.slice(0, 12);
                    setPlayerName(next);
                    syncProfileLive(next, bodyColor, armColor, groupName);
                  }}
                  placeholder={`PLAYER ${selectedSlot.slice(1)}`}
                  maxLength={12}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold text-white outline-none focus:border-[#F05A1A]"
                />
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => {
                    const nextG = e.target.value.slice(0, 14);
                    setGroupName(nextG);
                    syncProfileLive(playerName, bodyColor, armColor, nextG);
                  }}
                  placeholder="GROUP NAME"
                  maxLength={14}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-emerald-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold text-slate-200"
                >
                  <span>Body</span>
                  <span
                    className="h-4 w-4 rounded-full border border-white/70"
                    style={{ backgroundColor: bodyHex }}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold text-slate-200"
                >
                  <span>Arm</span>
                  <span
                    className="h-4 w-4 rounded-full border border-white/70"
                    style={{ backgroundColor: armHex }}
                  />
                </button>
              </div>
              {activeWheel && (
                <div className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-950 p-2.5">
                  <ColorWheelPicker
                    value={activeWheel === 'body' ? bodyHex : armHex}
                    onChange={(hex) => {
                      if (activeWheel === 'body') {
                        setBodyColor(hex);
                        syncProfileLive(playerName, hex, armColor);
                      } else {
                        setArmColor(hex);
                        syncProfileLive(playerName, bodyColor, hex);
                      }
                    }}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveWheel(null);
                setSettingsOpen(false);
              }}
              className="w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
