import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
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

const JOY_MAX_RADIUS = 56;
const JOY_DEADZONE = 0.08;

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
    return { room: '', slot: 'p1', body: 'orange', arm: 'orange' };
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

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const connStateRef = useRef<ConnState>(connState);
  connStateRef.current = connState;
  const roomInputRef = useRef(roomInput);
  roomInputRef.current = roomInput;

  const [joyVisual, setJoyVisual] = useState<{
    active: boolean;
    originX: number;
    originY: number;
    dx: number;
    dy: number;
  }>({
    active: false,
    originX: 0,
    originY: 0,
    dx: 0,
    dy: 0,
  });

  const clientRef = useRef<PhoneControllerClient | null>(null);
  const joyZoneRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const driveRef = useRef<{ throttle: number; turn: number; active: boolean }>({
    throttle: 0,
    turn: 0,
    active: false,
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

  const resetJoystickPointer = useCallback(() => {
    activePointerRef.current = null;
    setBoostHeld(false);
    setJoyVisual((prev) => (prev.active ? { ...prev, active: false, dx: 0, dy: 0 } : prev));
    driveRef.current = { throttle: 0, turn: 0, active: false };
  }, []);

  const handleConnect = useCallback(
    (codeOverride?: string) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInputRef.current);
      if (code.length < 4) {
        setStatusMsg('Enter 4-letter room code');
        return;
      }

      resetJoystickPointer();
      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        slot: lockedSlot,
        speedLevel: effectiveSpeedRef.current,
        onStateChange: (state, msg) => {
          setConnState(state);
          if (msg) setStatusMsg(msg);
          if (state === 'disconnected' || state === 'rejected') {
            resetJoystickPointer();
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
    [lockedSlot, resetJoystickPointer],
  );

  // Auto-connect on load + automatic recovery when phone wakes from sleep/background
  useEffect(() => {
    if (initial.current.room.length >= 4) {
      handleConnect(initial.current.room);
    }

    const handleWakeOrOnline = () => {
      resetJoystickPointer();
      if (document.visibilityState === 'hidden') return;
      void acquireWakeLock();
      // If connection dropped while phone was asleep/locked, auto-reconnect immediately without reloading page!
      if (
        (connStateRef.current === 'disconnected' || connStateRef.current === 'idle') &&
        sanitizeRoomCode(roomInputRef.current).length >= 4
      ) {
        handleConnect(roomInputRef.current);
      }
    };

    const handleBlurOrHide = () => {
      resetJoystickPointer();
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
      const d = driveRef.current;
      clientRef.current?.sendDrive(d.throttle, d.turn, effectiveSpeedLevel, d.active);
    }
  }, [connState, effectiveSpeedLevel]);

  const emitDrive = (throttle: number, turn: number, active: boolean, force = false) => {
    driveRef.current = { throttle, turn, active };
    if (connState !== 'connected') return;
    const now = performance.now();
    if (force || now - lastSendAtRef.current >= 32) {
      lastSendAtRef.current = now;
      clientRef.current?.sendDrive(throttle, turn, effectiveSpeedRef.current, active);
    }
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

  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (connState !== 'connected' || activePointerRef.current !== null) return;
    const zone = joyZoneRef.current;
    if (!zone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerRef.current = e.pointerId;

    const rect = zone.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    joyOriginRef.current = { x: ox, y: oy };

    setJoyVisual({ active: true, originX: ox, originY: oy, dx: 0, dy: 0 });
    emitDrive(0, 0, true, true);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    const zone = joyZoneRef.current;
    if (!zone) return;

    const rect = zone.getBoundingClientRect();
    let dx = e.clientX - rect.left - joyOriginRef.current.x;
    let dy = e.clientY - rect.top - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_MAX_RADIUS) {
      const s = JOY_MAX_RADIUS / dist;
      dx *= s;
      dy *= s;
    }

    const normMag = Math.min(1, dist / JOY_MAX_RADIUS);
    let throttle = 0;
    let turn = 0;
    if (normMag > JOY_DEADZONE) {
      const scaled = (normMag - JOY_DEADZONE) / (1 - JOY_DEADZONE);
      const ux = dx / (dist || 1);
      const uy = dy / (dist || 1);
      throttle = Number((-uy * scaled).toFixed(3));
      turn = Number((-ux * scaled).toFixed(3));
    }

    setJoyVisual({
      active: true,
      originX: joyOriginRef.current.x,
      originY: joyOriginRef.current.y,
      dx,
      dy,
    });
    emitDrive(throttle, turn, true, false);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    setJoyVisual((prev) => ({ ...prev, active: false, dx: 0, dy: 0 }));
    emitDrive(0, 0, false, true);
  };

  const pwmValue = SPEED_PWM_TABLE[effectiveSpeedLevel] ?? 186;

  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] select-none flex-col overflow-hidden bg-[#060d19] text-slate-100 touch-none">
      {/* 1-Tap Fullscreen + Auto-Landscape Launch Gate on Phones (satisfies browser user-gesture requirement) */}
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
            Enters <strong className="text-white">Fullscreen Landscape</strong> and keeps your screen awake while driving.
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
            Rotate phone to landscape for best gamepad grip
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

      {/* Main Landscape Gamepad Chassis */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-2 p-2.5 sm:gap-3 sm:p-4">
        {/* LEFT HALF: Floating Analog Joystick Zone */}
        <div
          ref={joyZoneRef}
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className="relative col-span-5 flex items-center justify-center overflow-hidden rounded-3xl border-2 bg-slate-900/75 shadow-inner"
          style={{ touchAction: 'none', borderColor: `${bodyHex}99` }}
        >
          {!joyVisual.active && (
            <div className="pointer-events-none flex flex-col items-center gap-2 opacity-70">
              <div
                className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed sm:h-36 sm:w-36"
                style={{ borderColor: bodyHex }}
              >
                <div
                  className="h-12 w-12 rounded-full border-2 border-white/60 shadow-lg sm:h-14 sm:w-14"
                  style={{ backgroundColor: armHex }}
                />
              </div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                Touch Anywhere to Steer
              </span>
            </div>
          )}

          {joyVisual.active && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-slate-950/60"
              style={{
                left: joyVisual.originX,
                top: joyVisual.originY,
                width: JOY_MAX_RADIUS * 2,
                height: JOY_MAX_RADIUS * 2,
                borderColor: bodyHex,
              }}
            >
              <div
                className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/80 shadow-xl"
                style={{
                  backgroundColor: armHex,
                  transform: `translate(calc(-50% + ${joyVisual.dx}px), calc(-50% + ${joyVisual.dy}px))`,
                }}
              />
            </div>
          )}

          {/* Robot Body + Arm Color Badge */}
          <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider">
            <span className="text-white">{playerLabel}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2 py-0.5 text-[9px] text-slate-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: bodyHex }} />
              {bodyColor} body
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2 py-0.5 text-[9px] text-slate-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: armHex }} />
              {armColor} arm
            </span>
          </div>
        </div>

        {/* CENTER CONSOLE: Erovoutika OLED Telemetry (Locked to Scanned Slot) */}
        <div className="col-span-3 flex flex-col justify-between gap-2 rounded-2xl border border-slate-700/80 bg-[#040914] p-2.5 shadow-xl sm:p-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="truncate font-mono text-[10px] font-bold tracking-wider text-sky-300">
              EROVOUTIKA
            </span>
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
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Room Code
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                placeholder="ER42"
                maxLength={6}
                className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-xs font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => {
                  void requestLandscapeFullscreen();
                  handleConnect();
                }}
                style={{ backgroundColor: bodyHex }}
                className="shrink-0 rounded-lg px-2 py-1 font-mono text-[10px] font-bold text-white"
              >
                {connState === 'connected' ? 'OK' : 'GO'}
              </button>
            </div>
            <p className="truncate font-mono text-[9px] text-slate-400" title={statusMsg}>
              {statusMsg}
            </p>
          </div>

          {/* Locked Player Identity Pill (1 Device Only) */}
          <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/70 px-2 py-1.5 text-center">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-white">
              <Lock className="h-3 w-3 text-emerald-400" />
              {playerLabel} LOCKED
            </span>
            <span className="font-mono text-[9px] uppercase text-slate-400">
              {bodyColor} body · {armColor} arm
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-1.5 font-mono text-[9px] text-slate-400">
            <span>PWM:{pwmValue}</span>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:bg-slate-800"
            >
              {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              FS
            </button>
          </div>
        </div>

        {/* RIGHT HALF: 3-Way Speed Switch + Ergonomic Action Buttons */}
        <div className="col-span-4 flex flex-col justify-between gap-2.5 rounded-3xl border border-slate-700/80 bg-slate-900/75 p-3">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              3-Way Speed · {pwmValue} PWM
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-950 p-1">
              {(['low', 'med', 'high'] as const).map((preset) => {
                const active = speedPreset === preset && !boostHeld;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSpeedPreset(preset)}
                    style={active ? { backgroundColor: bodyHex } : undefined}
                    className={`rounded-lg py-2 font-mono text-[11px] font-bold uppercase transition-colors ${
                      active ? 'text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-2">
            <button
              type="button"
              onPointerDown={() => setBoostHeld(true)}
              onPointerUp={() => setBoostHeld(false)}
              onPointerLeave={() => setBoostHeld(false)}
              onPointerCancel={() => setBoostHeld(false)}
              className={`col-span-2 flex items-center justify-center gap-2 rounded-2xl border-2 font-display text-sm font-extrabold tracking-wider transition-transform active:scale-95 ${
                boostHeld
                  ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/40'
                  : 'border-amber-400/50 bg-amber-500/15 text-amber-300'
              }`}
            >
              <Zap className="h-4 w-4" />
              HOLD BOOST (MAX 255)
            </button>

            <button
              type="button"
              onClick={() => sendAction('pause')}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 py-2 font-mono text-[10px] font-bold text-emerald-300 active:scale-95"
            >
              <Pause className="h-4 w-4" />
              PLAY/PAUSE
            </button>

            <button
              type="button"
              onClick={() => sendAction('kickoff')}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-slate-600 bg-slate-800/80 py-2 font-mono text-[10px] font-bold text-slate-200 active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              KICKOFF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
