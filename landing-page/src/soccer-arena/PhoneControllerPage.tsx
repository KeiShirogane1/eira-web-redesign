import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { SPEED_PWM_TABLE } from './physics';
import { resolveRobotHex, type PlayerSlot, type RobotColor } from './types';
import {
  connectPhoneController,
  isPlayerSlot,
  sanitizeRoomCode,
  type ControllerAction,
  type PhoneControllerClient,
} from './wirelessLink';

type ConnState = 'idle' | 'connecting' | 'connected' | 'rejected' | 'disconnected';
type SpeedPreset = 'low' | 'med' | 'high';

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 3, // 120 PWM
  med: 6, // 186 PWM
  high: 9, // 255 PWM
};

const PAD_MAX_TRAVEL = 64;
const PAD_DEADZONE = 0.08;

function parseColorParam(raw: string | null, fallback: RobotColor): RobotColor {
  if (!raw) return resolveRobotHex(fallback);
  return resolveRobotHex(raw);
}

function getInitialQueryParams(): {
  room: string;
  slot: PlayerSlot;
  body: RobotColor;
  arm: RobotColor;
} {
  if (typeof window === 'undefined') {
    return { room: '', slot: 'p1', body: '#F05A1A', arm: '#F05A1A' };
  }
  const params = new URLSearchParams(window.location.search);
  const room = sanitizeRoomCode(params.get('room') || '');
  const rawSlot = params.get('slot');
  const slot: PlayerSlot = isPlayerSlot(rawSlot) ? rawSlot : 'p1';
  const defaultBody: RobotColor = slot === 'p2' ? 'blue' : 'orange';
  const body = parseColorParam(params.get('body'), defaultBody);
  const arm = parseColorParam(params.get('arm'), body);
  return { room, slot, body, arm };
}

export function PhoneControllerPage() {
  const initial = useRef(getInitialQueryParams());
  const lockedSlot = initial.current.slot;
  const bodyColor = initial.current.body;
  const armColor = initial.current.arm;

  const [roomInput, setRoomInput] = useState<string>(initial.current.room);
  const [connState, setConnState] = useState<ConnState>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('Scan QR or enter room code');
  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('med');
  const [boostHeld, setBoostHeld] = useState(false);
  const [launchedFullscreen, setLaunchedFullscreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : false,
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );

  // Dual E-Robot split pad visuals: Left = Vertical (FWD/BWD), Right = Horizontal (LEFT/RIGHT)
  const [leftKnobDy, setLeftKnobDy] = useState(0);
  const [leftActive, setLeftActive] = useState(false);
  const [rightKnobDx, setRightKnobDx] = useState(0);
  const [rightActive, setRightActive] = useState(false);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const connStateRef = useRef<ConnState>(connState);
  connStateRef.current = connState;
  const roomInputRef = useRef(roomInput);
  roomInputRef.current = roomInput;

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

  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  const playerLabel = `PLAYER ${lockedSlot.slice(1)}`;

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
      // Wake Lock not supported or blocked
    }
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    setLaunchedFullscreen(true);
    void acquireWakeLock();
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // iOS Safari may not support requestFullscreen
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock not supported on all browsers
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

  const handleConnect = useCallback(
    (codeOverride?: string) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInputRef.current);
      if (code.length < 4) {
        setStatusMsg('Enter 4-letter room code');
        return;
      }

      resetAllPads();
      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        slot: lockedSlot,
        speedLevel: effectiveSpeedRef.current,
        onStateChange: (state, msg) => {
          setConnState(state);
          if (msg) setStatusMsg(msg);
          if (state === 'disconnected' || state === 'rejected') {
            resetAllPads();
          }
          if (state === 'connected' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(40);
            } catch {
              // ignore
            }
          }
        },
      });
    },
    [lockedSlot, resetAllPads],
  );

  useEffect(() => {
    if (initial.current.room.length >= 4) {
      handleConnect(initial.current.room);
    }

    const handleWakeOrOnline = () => {
      resetAllPads();
      if (document.visibilityState === 'hidden') return;
      void acquireWakeLock();
      if (
        (connStateRef.current === 'disconnected' || connStateRef.current === 'idle') &&
        sanitizeRoomCode(roomInputRef.current).length >= 4
      ) {
        handleConnect(roomInputRef.current);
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
    const norm = -dy / (maxTravel || 1); // up (-dy) = +1 FWD, down (+dy) = -1 BWD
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
    const norm = -dx / (maxTravel || 1); // left (-dx) = +1 turn left, right (+dx) = -1 turn right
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

  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] select-none flex-col overflow-hidden bg-[#060d19] text-slate-100 touch-none">
      {/* 1-Tap Fullscreen + Auto-Landscape Launch Gate on Phones */}
      {!launchedFullscreen && connState !== 'rejected' && (
        <div
          onClick={() => {
            void requestLandscapeFullscreen();
            if (connState === 'idle' || connState === 'disconnected') {
              handleConnect();
            }
          }}
          className="absolute inset-0 z-40 flex cursor-pointer flex-col items-center justify-center gap-4 bg-slate-950/92 p-6 text-center backdrop-blur-md"
        >
          <div
            className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 shadow-xl"
            style={{ borderColor: bodyHex, backgroundColor: `${bodyHex}22` }}
          >
            <Smartphone className="h-8 w-8 rotate-90 text-white" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            Tap to Launch {playerLabel}
          </h2>
          <p className="max-w-xs font-mono text-xs text-slate-300">
            Enters <strong className="text-white">Fullscreen Landscape</strong> with E-Robot dual controls (FWD/BWD left · LEFT/RIGHT right).
          </p>
          <button
            type="button"
            style={{ backgroundColor: bodyHex }}
            className="inline-flex items-center gap-2 rounded-2xl px-6 py-3 font-display text-sm font-extrabold text-white shadow-xl"
          >
            <Maximize2 className="h-4 w-4" />
            Enter Fullscreen Landscape
          </button>
        </div>
      )}

      {/* Clear Disconnected Overlay — Reconnect Without Reloading Page */}
      {connState === 'disconnected' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3.5 bg-slate-950/92 p-6 text-center backdrop-blur-md">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/15 text-amber-300">
            <WifiOff className="h-7 w-7" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
            You Are Disconnected
          </h2>
          <p className="max-w-sm font-mono text-xs text-amber-200">
            You are not connected to the game anymore. Tap below to connect again — no need to reload the page!
          </p>
          <p className="max-w-sm font-mono text-[10px] text-slate-400">{statusMsg}</p>
          <button
            type="button"
            onClick={() => {
              void requestLandscapeFullscreen();
              handleConnect();
            }}
            className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3 font-display text-sm font-extrabold text-slate-950 shadow-xl hover:bg-emerald-400 active:scale-95"
          >
            <RefreshCw className="h-4 w-4" />
            Connect Again
          </button>
        </div>
      )}

      {/* Strict 1-Device-Per-Slot Rejection Overlay */}
      {connState === 'rejected' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/50 bg-red-500/15 text-red-400">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white">
            {playerLabel} ALREADY CONNECTED
          </h2>
          <p className="max-w-sm font-mono text-xs text-red-300">{statusMsg}</p>
          <p className="max-w-sm text-xs text-slate-400">
            Only 1 phone is allowed per player slot. Ask the arena host to disconnect the current device or scan another player&apos;s QR code.
          </p>
        </div>
      )}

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

          {/* Vertical track guide + draggable circular knob */}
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
          {/* Header Row */}
          <div className="flex items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: bodyHex }} />
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/60"
                style={{ backgroundColor: armHex }}
              />
              <span className="truncate font-mono text-[10px] font-bold tracking-wider text-white">
                {playerLabel}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                  connState === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : connState === 'connecting'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-800 text-slate-400'
                }`}
              >
                {connState === 'connected' ? (
                  <Wifi className="h-2.5 w-2.5" />
                ) : (
                  <WifiOff className="h-2.5 w-2.5" />
                )}
                {connState === 'connected' ? 'LIVE' : connState === 'connecting' ? 'WAIT' : 'OFF'}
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

          {/* Compact Room Code Row */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
              placeholder="ROOM"
              maxLength={6}
              className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => {
                void requestLandscapeFullscreen();
                handleConnect();
              }}
              style={{ backgroundColor: bodyHex }}
              className="shrink-0 rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold text-white"
            >
              {connState === 'connected' ? 'OK' : 'GO'}
            </button>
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

          {/* Middle Action Buttons: BOOST + PLAY/PAUSE + KICKOFF */}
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

          {/* Horizontal track guide + draggable circular knob */}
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
