import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Maximize2,
  Minimize2,
  Pause,
  RotateCcw,
  Smartphone,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { SPEED_PWM_TABLE } from './physics';
import {
  connectPhoneController,
  sanitizeRoomCode,
  type ControllerAction,
  type PhoneControllerClient,
  type PlayerSlot,
} from './wirelessLink';

type ConnState = 'idle' | 'connecting' | 'connected' | 'disconnected';
type SpeedPreset = 'low' | 'med' | 'high';

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 3, // 120 PWM
  med: 6, // 186 PWM
  high: 9, // 255 PWM
};

const JOY_MAX_RADIUS = 56;
const JOY_DEADZONE = 0.08;

function getInitialQueryParams(): { room: string; slot: PlayerSlot } {
  if (typeof window === 'undefined') return { room: '', slot: 'p1' };
  const params = new URLSearchParams(window.location.search);
  const room = sanitizeRoomCode(params.get('room') || '');
  const slot: PlayerSlot = params.get('slot') === 'p2' ? 'p2' : 'p1';
  return { room, slot };
}

export function PhoneControllerPage() {
  const initial = useRef(getInitialQueryParams());
  const [roomInput, setRoomInput] = useState<string>(initial.current.room);
  const [slot, setSlot] = useState<PlayerSlot>(initial.current.slot);
  const [connState, setConnState] = useState<ConnState>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('Enter room code or scan QR');
  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('med');
  const [boostHeld, setBoostHeld] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );

  // Floating joystick visual state
  const [joyVisual, setJoyVisual] = useState<{
    active: boolean;
    originX: number;
    originY: number;
    dx: number;
    dy: number;
    throttle: number;
    turn: number;
  }>({
    active: false,
    originX: 0,
    originY: 0,
    dx: 0,
    dy: 0,
    throttle: 0,
    turn: 0,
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

  const isP1 = slot === 'p1';
  const accentHex = isP1 ? '#F05A1A' : '#38BDF8';
  const accentBg = isP1 ? 'bg-[#F05A1A]' : 'bg-sky-500';
  const accentBorder = isP1 ? 'border-[#F05A1A]/60' : 'border-sky-400/60';
  const accentText = isP1 ? 'text-[#F05A1A]' : 'text-sky-400';

  // Track orientation & fullscreen
  useEffect(() => {
    const onResize = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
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

  const requestLandscapeFullscreen = useCallback(async () => {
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
  }, []);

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

  const handleConnect = useCallback(
    (codeOverride?: string, slotOverride?: PlayerSlot) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInput);
      const targetSlot = slotOverride ?? slot;
      if (code.length < 4) {
        setStatusMsg('Enter 4-letter room code');
        return;
      }

      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        slot: targetSlot,
        speedLevel: effectiveSpeedRef.current,
        onStateChange: (state, msg) => {
          setConnState(state);
          if (msg) setStatusMsg(msg);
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
    [roomInput, slot],
  );

  // Auto-connect if launched from QR code with ?room=XXXX
  useEffect(() => {
    if (initial.current.room.length >= 4) {
      handleConnect(initial.current.room, initial.current.slot);
    }
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push speed changes immediately when connected
  useEffect(() => {
    if (connState === 'connected') {
      const d = driveRef.current;
      clientRef.current?.sendDrive(d.throttle, d.turn, effectiveSpeedLevel, d.active);
    }
  }, [connState, effectiveSpeedLevel]);

  const handleSwitchSlot = (nextSlot: PlayerSlot) => {
    setSlot(nextSlot);
    clientRef.current?.setSlot(nextSlot);
  };

  const emitDrive = (throttle: number, turn: number, active: boolean, force = false) => {
    driveRef.current = { throttle, turn, active };
    const now = performance.now();
    if (force || now - lastSendAtRef.current >= 32) {
      lastSendAtRef.current = now;
      clientRef.current?.sendDrive(throttle, turn, effectiveSpeedRef.current, active);
    }
  };

  const sendAction = (action: ControllerAction) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore
      }
    }
    clientRef.current?.sendAction(action);
  };

  // Floating Mobile-Legends-style Analog Joystick handlers
  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== null) return;
    const zone = joyZoneRef.current;
    if (!zone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerRef.current = e.pointerId;

    const rect = zone.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    joyOriginRef.current = { x: ox, y: oy };

    setJoyVisual({
      active: true,
      originX: ox,
      originY: oy,
      dx: 0,
      dy: 0,
      throttle: 0,
      turn: 0,
    });
    emitDrive(0, 0, true, true);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    const zone = joyZoneRef.current;
    if (!zone) return;

    const rect = zone.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let dx = px - joyOriginRef.current.x;
    let dy = py - joyOriginRef.current.y;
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
      // Up (-dy) = +throttle, Left (-dx) = +turn (matches SoccerBotArena physics)
      throttle = Number((-uy * scaled).toFixed(3));
      turn = Number((-ux * scaled).toFixed(3));
    }

    setJoyVisual({
      active: true,
      originX: joyOriginRef.current.x,
      originY: joyOriginRef.current.y,
      dx,
      dy,
      throttle,
      turn,
    });
    emitDrive(throttle, turn, true, false);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    setJoyVisual((prev) => ({
      ...prev,
      active: false,
      dx: 0,
      dy: 0,
      throttle: 0,
      turn: 0,
    }));
    emitDrive(0, 0, false, true);
  };

  const pwmValue = SPEED_PWM_TABLE[effectiveSpeedLevel] ?? 186;

  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] select-none flex-col overflow-hidden bg-[#060d19] text-slate-100 touch-none">
      {/* Subtle Portrait Hint Strip */}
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
          className={`relative col-span-5 flex items-center justify-center overflow-hidden rounded-3xl border-2 bg-slate-900/75 shadow-inner ${accentBorder}`}
          style={{ touchAction: 'none' }}
        >
          {/* Resting guide ring */}
          {!joyVisual.active && (
            <div className="pointer-events-none flex flex-col items-center gap-2 opacity-65">
              <div
                className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed sm:h-36 sm:w-36"
                style={{ borderColor: accentHex }}
              >
                <div
                  className="h-12 w-12 rounded-full shadow-lg sm:h-14 sm:w-14"
                  style={{ backgroundColor: accentHex }}
                />
              </div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                Touch Anywhere to Steer
              </span>
            </div>
          )}

          {/* Active floating joystick under thumb */}
          {joyVisual.active && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-slate-950/60"
              style={{
                left: joyVisual.originX,
                top: joyVisual.originY,
                width: JOY_MAX_RADIUS * 2,
                height: JOY_MAX_RADIUS * 2,
                borderColor: accentHex,
              }}
            >
              <div
                className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/80 shadow-xl"
                style={{
                  backgroundColor: accentHex,
                  transform: `translate(calc(-50% + ${joyVisual.dx}px), calc(-50% + ${joyVisual.dy}px))`,
                }}
              />
            </div>
          )}

          {/* Corner team badge */}
          <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider">
            <span className={`h-2 w-2 rounded-full ${accentBg}`} />
            <span className={accentText}>{isP1 ? 'P1 ORANGE' : 'P2 BLUE'}</span>
          </div>
        </div>

        {/* CENTER CONSOLE: Erovoutika OLED Telemetry & Pairing */}
        <div className="col-span-3 flex flex-col justify-between gap-2 rounded-2xl border border-slate-700/80 bg-[#040914] p-2.5 shadow-xl sm:p-3">
          {/* OLED Header */}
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

          {/* Room Code Input + Connect */}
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
                className={`shrink-0 rounded-lg px-2 py-1 font-mono text-[10px] font-bold text-white ${accentBg}`}
              >
                {connState === 'connected' ? 'OK' : 'GO'}
              </button>
            </div>
            <p className="truncate font-mono text-[9px] text-slate-400" title={statusMsg}>
              {statusMsg}
            </p>
          </div>

          {/* P1 / P2 Slot Switcher */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => handleSwitchSlot('p1')}
              className={`rounded-lg border py-1 font-mono text-[10px] font-bold transition-colors ${
                isP1
                  ? 'border-[#F05A1A] bg-[#F05A1A]/25 text-[#F05A1A]'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              P1 ORG
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSlot('p2')}
              className={`rounded-lg border py-1 font-mono text-[10px] font-bold transition-colors ${
                !isP1
                  ? 'border-sky-400 bg-sky-500/25 text-sky-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              P2 BLU
            </button>
          </div>

          {/* Live Telemetry + Fullscreen */}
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
          {/* 3-Way Speed Switch (LOW / MED / HIGH) */}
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
                    className={`rounded-lg py-2 font-mono text-[11px] font-bold uppercase transition-colors ${
                      active
                        ? `${accentBg} text-white shadow`
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Action Pad (BOOST + CAM / PAUSE / KICKOFF) */}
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
              onClick={() => sendAction('camera')}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-sky-400/40 bg-sky-500/15 py-2 font-mono text-[10px] font-bold text-sky-300 active:scale-95"
            >
              <Camera className="h-4 w-4" />
              VIEW CAM
            </button>

            <button
              type="button"
              onClick={() => sendAction('kickoff')}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 py-1.5 font-mono text-[10px] font-bold text-slate-200 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              KICKOFF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
