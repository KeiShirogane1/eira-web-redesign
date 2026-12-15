import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Smartphone,
  User,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { ColorWheelPicker } from './ColorWheelPicker';
import { SPEED_PWM_TABLE } from './physics';
import { resolveRobotHex, type GameMode, type PlayerSlot, type RobotColor } from './types';
import {
  connectPhoneController,
  sanitizeRoomCode,
  type ControllerAction,
  type LobbySnapshot,
  type PhoneControllerClient,
} from './wirelessLink';

type ConnState = 'idle' | 'connecting' | 'lobby' | 'connected' | 'disconnected';
type SpeedPreset = 'low' | 'med' | 'high';

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 3, // 120 PWM
  med: 6, // 186 PWM
  high: 9, // 255 PWM
};

const PAD_MAX_TRAVEL = 64;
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

export function PhoneControllerPage() {
  const initial = useRef(getInitialQueryParams());

  const [roomInput, setRoomInput] = useState<string>(initial.current.room);
  const [connState, setConnState] = useState<ConnState>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('Connecting to arena room…');
  const [slotError, setSlotError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);

  // Player selection & customization on the phone
  const [selectedSlot, setSelectedSlot] = useState<PlayerSlot>('p1');
  const [playerName, setPlayerName] = useState<string>('');
  const [bodyColor, setBodyColor] = useState<RobotColor>('#F05A1A');
  const [armColor, setArmColor] = useState<RobotColor>('#F05A1A');
  const [activeWheel, setActiveWheel] = useState<'body' | 'arm' | null>(null);

  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('med');
  const [boostHeld, setBoostHeld] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );

  // Dual E-Robot split pad visuals
  const [leftKnobDy, setLeftKnobDy] = useState(0);
  const [leftActive, setLeftActive] = useState(false);
  const [rightKnobDx, setRightKnobDx] = useState(0);
  const [rightActive, setRightActive] = useState(false);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const connStateRef = useRef<ConnState>(connState);
  connStateRef.current = connState;
  const roomInputRef = useRef(roomInput);
  roomInputRef.current = roomInput;
  const joinedOnceRef = useRef(false);
  const profileRef = useRef({
    slot: selectedSlot,
    playerName,
    bodyColor,
    armColor,
  });
  profileRef.current = { slot: selectedSlot, playerName, bodyColor, armColor };

  const clientRef = useRef<PhoneControllerClient | null>(null);
  const leftPadRef = useRef<HTMLDivElement>(null);
  const rightPadRef = useRef<HTMLDivElement>(null);
  const leftPointerRef = useRef<number | null>(null);
  const rightPointerRef = useRef<number | null>(null);

  const driveRef = useRef<{
    throttle: number;
    turn: number;
    leftHeld: boolean;
    rightHeld: boolean;
  }>({
    throttle: 0,
    turn: 0,
    leftHeld: false,
    rightHeld: false,
  });
  const lastSendAtRef = useRef<number>(0);

  const effectiveSpeedLevel = boostHeld ? 9 : SPEED_PRESET_LEVEL[speedPreset];
  const effectiveSpeedRef = useRef(effectiveSpeedLevel);
  effectiveSpeedRef.current = effectiveSpeedLevel;

  const activeMode: GameMode = lobby?.mode ?? initial.current.mode;
  const homeTeamLabel =
    lobby?.teamNames.home || (activeMode === '3v3-cpu' ? 'BLUE TEAM' : 'ORANGE');
  const awayTeamLabel =
    lobby?.teamNames.away || (activeMode === '3v3-cpu' ? 'ORANGE TEAM' : 'BLUE');

  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  const displayPlayerName = playerName.trim() || `PLAYER ${selectedSlot.slice(1)}`;

  useEffect(() => {
    const onResize = () => setIsPortrait(window.innerHeight > window.innerWidth);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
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
    setLeftActive(false);
    setRightActive(false);
    setLeftKnobDy(0);
    setRightKnobDx(0);
    setBoostHeld(false);
    driveRef.current = { throttle: 0, turn: 0, leftHeld: false, rightHeld: false };
  }, []);

  const emitDrive = useCallback((force = false) => {
    if (connStateRef.current !== 'connected') return;
    const now = performance.now();
    if (force || now - lastSendAtRef.current >= 30) {
      lastSendAtRef.current = now;
      const d = driveRef.current;
      const active = d.leftHeld || d.rightHeld || Math.abs(d.throttle) > 0 || Math.abs(d.turn) > 0;
      clientRef.current?.sendDrive(d.throttle, d.turn, effectiveSpeedRef.current, active);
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
      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        onLobbyUpdate: (snap) => {
          setLobby(snap);
          // Auto-select first free slot if current selection is not in this mode or already taken while in lobby
          if (connStateRef.current !== 'connected') {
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
            return;
          }
          setConnState(state);
          if (msg) setStatusMsg(msg);
          if (state === 'lobby' && autoRejoin && joinedOnceRef.current) {
            clientRef.current?.joinSlot(profileRef.current);
          }
          if (state === 'disconnected') {
            resetAllPads();
          }
          if (state === 'connected') {
            joinedOnceRef.current = true;
            setSlotError(null);
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(40);
              } catch {
                // ignore
              }
            }
          }
        },
      });
    },
    [resetAllPads],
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
    if (connState === 'connected') {
      emitDrive(true);
    }
  }, [connState, effectiveSpeedLevel, emitDrive]);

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

  const handleJoinMatch = () => {
    if (lobby?.slots[selectedSlot]?.connected) {
      setSlotError('That player slot is already taken! Pick another open player.');
      return;
    }
    void requestLandscapeFullscreen();
    setActiveWheel(null);
    clientRef.current?.joinSlot({
      slot: selectedSlot,
      playerName: playerName.trim().slice(0, 12),
      bodyColor: bodyHex,
      armColor: armHex,
    });
  };

  const sendAction = (action: ControllerAction) => {
    if (connState !== 'connected') return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore
      }
    }
    clientRef.current?.sendAction(action);
  };

  // LEFT PAD: Vertical Throttle (↑ FWD / ↓ BWD)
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

  // RIGHT PAD: Horizontal Steering (← LEFT / → RIGHT)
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

  const pwmValue = SPEED_PWM_TABLE[effectiveSpeedLevel] ?? 186;
  const availableSlots = getAvailableSlotsForMode(activeMode);

  // STEP 1: PHONE JOIN & CUSTOMIZE LOBBY (before entering Landscape Gamepad)
  if (connState !== 'connected') {
    return (
      <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col overflow-y-auto bg-[#060d19] p-4 text-slate-100">
        <div className="mx-auto my-auto flex w-full max-w-md flex-col gap-4 rounded-3xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
                EROVOUTIKA SOCCER ARENA
              </p>
              <h1 className="font-display text-lg font-extrabold text-white">
                Join &amp; Customize Robot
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

          {slotError && (
            <div className="rounded-xl border border-red-500/50 bg-red-500/15 px-3 py-2 font-mono text-[11px] text-red-200">
              {slotError}
            </div>
          )}

          {/* 1. Player Name Input */}
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <User className="h-3.5 w-3.5 text-sky-400" />
              Your Player Name (Shown Below Robot)
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value.slice(0, 12))}
              placeholder={`e.g. MARK (default: ${selectedSlot.toUpperCase()})`}
              maxLength={12}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-[#F05A1A]"
            />
          </div>

          {/* 2. Choose Team & Player Slot (Strictly 1 Device Per Slot) */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Choose Your Team &amp; Player Slot (1 Device Only)
            </span>
            <div className="grid grid-cols-2 gap-2">
              {availableSlots.map((slotKey) => {
                const info = lobby?.slots[slotKey];
                const isTaken = Boolean(info?.connected);
                const isSelected = selectedSlot === slotKey && !isTaken;
                const isHome = isHomeSlot(slotKey, activeMode);
                const teamTag = isHome ? homeTeamLabel : awayTeamLabel;
                return (
                  <button
                    key={slotKey}
                    type="button"
                    disabled={isTaken}
                    onClick={() => handleSelectSlot(slotKey)}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-all ${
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
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      {isTaken && info?.playerName ? info.playerName : teamTag}
                    </span>
                  </button>
                );
              })}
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

          {/* 4. Join & Enter Fullscreen Landscape Controller */}
          <button
            type="button"
            disabled={connState !== 'lobby' || Boolean(lobby?.slots[selectedSlot]?.connected)}
            onClick={handleJoinMatch}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 font-display text-sm font-extrabold text-slate-950 shadow-xl transition-transform hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            Join as {displayPlayerName} · Fullscreen Landscape
          </button>
        </div>
      </div>
    );
  }

  // STEP 2: ACTIVE E-ROBOT DUAL-PAD LANDSCAPE CONTROLLER
  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] select-none flex-col overflow-hidden bg-[#060d19] text-slate-100 touch-none">
      {/* Portrait Hint Strip */}
      {isPortrait && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-200">
          <span className="flex items-center gap-1.5 font-medium">
            <Smartphone className="h-3.5 w-3.5 rotate-90 shrink-0" />
            Rotate phone to landscape for best E-Robot grip
          </span>
          <button
            type="button"
            onClick={() => void requestLandscapeFullscreen()}
            className="shrink-0 rounded-md bg-amber-400 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-950"
          >
            Landscape FS
          </button>
        </div>
      )}

      {/* E-Robot Official Dual-Pad Layout: Left FWD/BWD · Middle Buttons & Speed · Right LEFT/RIGHT */}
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

        {/* CENTER COLUMN: All Controls, Speed & Action Buttons in the Middle */}
        <div className="col-span-4 flex flex-col justify-between gap-2 rounded-2xl border border-slate-700/80 bg-[#040914] p-2.5 shadow-xl sm:p-3.5">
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
                onClick={() => void toggleFullscreen()}
                className="inline-flex items-center rounded border border-slate-700 p-1 text-slate-200 hover:bg-slate-800"
                title="Toggle Fullscreen"
              >
                {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              </button>
            </div>
          </div>

          {/* Team & Slot Badge */}
          <div className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-1 font-mono text-[9px] uppercase text-slate-300">
            <span>{isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel}</span>
            <span className="font-bold text-sky-300">{selectedSlot.toUpperCase()}</span>
          </div>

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
                    className={`rounded-lg py-1.5 font-mono text-[10px] font-bold uppercase transition-colors ${
                      active ? 'text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Middle Action Buttons: BOOST + PAUSE + KICKOFF */}
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onPointerDown={() => setBoostHeld(true)}
              onPointerUp={() => setBoostHeld(false)}
              onPointerLeave={() => setBoostHeld(false)}
              onPointerCancel={() => setBoostHeld(false)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border-2 py-2 font-display text-xs font-extrabold tracking-wider transition-transform active:scale-95 ${
                boostHeld
                  ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/40'
                  : 'border-amber-400/50 bg-amber-500/15 text-amber-300'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              HOLD BOOST
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => sendAction('pause')}
                className="flex items-center justify-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 py-2 font-mono text-[10px] font-bold text-emerald-300 active:scale-95"
              >
                <Pause className="h-3.5 w-3.5" />
                PAUSE
              </button>
              <button
                type="button"
                onClick={() => sendAction('kickoff')}
                className="flex items-center justify-center gap-1 rounded-xl border border-slate-600 bg-slate-800/80 py-2 font-mono text-[10px] font-bold text-slate-200 active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                KICKOFF
              </button>
            </div>
          </div>
        </div>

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
    </div>
  );
}
