import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Square, Zap } from 'lucide-react';
import { BOOST_SPEED_LEVEL } from './physics';

export interface JoystickOutput {
  /** Forward/reverse (car) or screen Up/Down (arcade) in [-1, 1] */
  throttle: number;
  /** Left/right turn in [-1, 1] (+1 left, -1 right) */
  turn: number;
  /** True while user is actively holding/dragging the stick */
  active: boolean;
}

export interface MobileJoystickProps {
  darkMode: boolean;
  speedLevel: number;
  /** True when the fullscreen container is CSS-rotated 90deg CW on portrait mobile */
  rotatedLandscape?: boolean;
  /** True in 2-Player (1v1) mode: enables independent Left (P1 Orange) + Right (P2 Blue) multi-touch joysticks */
  dualMode?: boolean;
  onChange: (output: JoystickOutput) => void;
  onChangeP2?: (output: JoystickOutput) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
  /** Optional hold-to-boost callback (consistent with PhoneControllerPage's hold boost feel) */
  onBoostChange?: (boosting: boolean) => void;
}

const BASE_SIZE = 136;
const KNOB_SIZE = 52;
const MAX_RADIUS = 54;
const FOLLOW_THRESHOLD = 72; // Mobile Legends-style soft follow when thumb drifts far past rim
const DEADZONE = 0.1;

interface SingleStickZoneProps {
  side: 'left' | 'right';
  accent: 'orange' | 'blue';
  label: string;
  darkMode: boolean;
  rotatedLandscape: boolean;
  centerVertically?: boolean;
  widthClass: string;
  onChange: (output: JoystickOutput) => void;
}

function FloatingStickZone({
  side,
  accent,
  label,
  darkMode,
  rotatedLandscape,
  centerVertically = false,
  widthClass,
  onChange,
}: SingleStickZoneProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const originLocalRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [dragging, setDragging] = useState(false);
  const [spawnPos, setSpawnPos] = useState<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const clientToZoneLocal = useCallback(
    (clientX: number, clientY: number) => {
      const el = zoneRef.current;
      if (!el) return { x: 0, y: 0, w: 200, h: 200 };
      const rect = el.getBoundingClientRect();
      if (rotatedLandscape) {
        return {
          x: clientY - rect.top,
          y: rect.right - clientX,
          w: rect.height,
          h: rect.width,
        };
      }
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
        w: rect.width,
        h: rect.height,
      };
    },
    [rotatedLandscape],
  );

  const emitFromLocalDelta = useCallback((rawDx: number, rawDy: number) => {
    let dx = rawDx;
    let dy = rawDy;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_RADIUS) {
      const scale = MAX_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }

    setKnobOffset({ x: dx, y: dy });

    const normX = dx / MAX_RADIUS;
    const normY = -dy / MAX_RADIUS;
    const mag = Math.hypot(normX, normY);

    if (mag < DEADZONE) {
      onChangeRef.current({ throttle: 0, turn: 0, active: true });
      return;
    }

    const linearMag = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE));
    const curvedMag = Math.pow(linearMag, 1.4);
    const scale = curvedMag / mag;
    onChangeRef.current({ throttle: normY * scale, turn: -normX * scale, active: true });
  }, []);

  const resetStick = useCallback(() => {
    if (activePointerId.current === null) return;
    activePointerId.current = null;
    setDragging(false);
    setSpawnPos(null);
    setKnobOffset({ x: 0, y: 0 });
    onChangeRef.current({ throttle: 0, turn: 0, active: false });
  }, []);

  // Ensure an interrupted touch (tab switch, OS gesture, window blur, unmount) NEVER leaves the robot stuck driving
  useEffect(() => {
    const onWindowBlur = () => {
      resetStick();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        resetStick();
      }
    };
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (activePointerId.current !== null) {
        activePointerId.current = null;
        onChangeRef.current({ throttle: 0, turn: 0, active: false });
      }
    };
  }, [resetStick]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();

    const local = clientToZoneLocal(e.clientX, e.clientY);
    const half = BASE_SIZE * 0.5;
    const clampedX = Math.max(half * 0.7, Math.min(local.w - half * 0.7, local.x));
    const clampedY = Math.max(half * 0.7, Math.min(local.h - half * 0.7, local.y));

    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture failure
    }

    originLocalRef.current = { x: clampedX, y: clampedY };
    setSpawnPos({ x: clampedX, y: clampedY });
    setKnobOffset({ x: 0, y: 0 });
    setDragging(true);
    onChangeRef.current({ throttle: 0, turn: 0, active: true });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const local = clientToZoneLocal(e.clientX, e.clientY);
    let dx = local.x - originLocalRef.current.x;
    let dy = local.y - originLocalRef.current.y;
    const dist = Math.hypot(dx, dy);

    if (dist > FOLLOW_THRESHOLD && dist > 0.001) {
      const pull = (dist - FOLLOW_THRESHOLD) * 0.55;
      const half = BASE_SIZE * 0.5;
      const nextOriginX = Math.max(
        half * 0.65,
        Math.min(local.w - half * 0.65, originLocalRef.current.x + (dx / dist) * pull),
      );
      const nextOriginY = Math.max(
        half * 0.65,
        Math.min(local.h - half * 0.65, originLocalRef.current.y + (dy / dist) * pull),
      );
      originLocalRef.current = { x: nextOriginX, y: nextOriginY };
      setSpawnPos({ x: nextOriginX, y: nextOriginY });
      dx = local.x - nextOriginX;
      dy = local.y - nextOriginY;
    }

    emitFromLocalDelta(dx, dy);
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    resetStick();
  };

  const handleLostPointerCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    resetStick();
  };

  const isOrange = accent === 'orange';
  const ringActiveClass = isOrange
    ? 'border-[#F05A1A]/85 bg-slate-950/75 ring-2 ring-[#F05A1A]/35 opacity-100'
    : 'border-sky-400/85 bg-slate-950/75 ring-2 ring-sky-400/35 opacity-100';
  const ringIdleClass = darkMode
    ? 'border-white/25 bg-slate-950/45 opacity-55'
    : 'border-slate-900/25 bg-white/55 opacity-65';

  const knobClass = isOrange
    ? dragging
      ? 'border-white/90 bg-[#F05A1A] shadow-[#F05A1A]/50'
      : 'border-[#F05A1A]/80 bg-[#F05A1A]/85'
    : dragging
      ? 'border-white/90 bg-sky-500 shadow-sky-500/50'
      : 'border-sky-400/80 bg-sky-500/85';

  return (
    <div
      ref={zoneRef}
      role="application"
      aria-label={label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onLostPointerCapture={handleLostPointerCapture}
      style={{ touchAction: 'none' }}
      className={`pointer-events-auto absolute inset-y-0 ${
        side === 'left' ? 'left-0' : 'right-0'
      } ${widthClass}`}
    >
      <div
        style={
          spawnPos
            ? {
                width: BASE_SIZE,
                height: BASE_SIZE,
                left: spawnPos.x - BASE_SIZE * 0.5,
                top: spawnPos.y - BASE_SIZE * 0.5,
              }
            : centerVertically
              ? side === 'left'
                ? {
                    width: BASE_SIZE,
                    height: BASE_SIZE,
                    left: 18,
                    top: '50%',
                    transform: 'translateY(-50%)',
                  }
                : {
                    width: BASE_SIZE,
                    height: BASE_SIZE,
                    right: 18,
                    top: '50%',
                    transform: 'translateY(-50%)',
                  }
              : side === 'left'
                ? { width: BASE_SIZE, height: BASE_SIZE, left: 18, bottom: 18 }
                : { width: BASE_SIZE, height: BASE_SIZE, right: 18, bottom: 18 }
        }
        className={`pointer-events-none absolute flex items-center justify-center rounded-full border backdrop-blur-sm shadow-xl transition-opacity duration-150 ${
          dragging ? ringActiveClass : ringIdleClass
        }`}
      >
        <div
          aria-hidden="true"
          className="h-14 w-14 rounded-full border border-dashed border-white/30"
        />
        <div
          aria-hidden="true"
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
          className={`absolute flex items-center justify-center rounded-full border-2 shadow-lg ${knobClass}`}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-white/95" />
        </div>
      </div>

      {!dragging && (
        <span
          className={`pointer-events-none absolute bottom-1.5 rounded-full bg-slate-950/65 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-200 ${
            side === 'left' ? 'left-4' : 'right-4'
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

export function MobileJoystick({
  darkMode,
  speedLevel,
  rotatedLandscape = false,
  dualMode = false,
  onChange,
  onChangeP2,
  onSpeedChange,
  onStop,
  onBoostChange,
}: MobileJoystickProps) {
  const [boosting, setBoosting] = useState(false);
  const boostPointerIdRef = useRef<number | null>(null);
  const boostingRef = useRef(false);
  const preBoostSpeedRef = useRef<number>(Math.min(9, Math.max(1, speedLevel)));
  const speedLevelRef = useRef(speedLevel);
  speedLevelRef.current = speedLevel;
  const onBoostChangeRef = useRef(onBoostChange);
  onBoostChangeRef.current = onBoostChange;
  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;

  const endBoost = useCallback(() => {
    if (!boostingRef.current && boostPointerIdRef.current === null) return;
    boostPointerIdRef.current = null;
    boostingRef.current = false;
    setBoosting(false);
    if (onBoostChangeRef.current) {
      onBoostChangeRef.current(false);
    } else {
      onSpeedChangeRef.current(preBoostSpeedRef.current);
    }
  }, []);

  // Release held boost safely on window blur, visibility hidden, or unmount
  useEffect(() => {
    const onBlur = () => endBoost();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') endBoost();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (boostingRef.current) {
        boostingRef.current = false;
        boostPointerIdRef.current = null;
        if (onBoostChangeRef.current) {
          onBoostChangeRef.current(false);
        } else {
          onSpeedChangeRef.current(preBoostSpeedRef.current);
        }
      }
    };
  }, [endBoost]);

  const handleBoostDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (boostPointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    boostPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!boostingRef.current) {
      if (speedLevelRef.current <= 9) {
        preBoostSpeedRef.current = Math.max(1, speedLevelRef.current);
      }
      boostingRef.current = true;
      setBoosting(true);
      if (onBoostChangeRef.current) {
        onBoostChangeRef.current(true);
      } else {
        onSpeedChangeRef.current(BOOST_SPEED_LEVEL);
      }
    }
  };

  const handleBoostUpOrCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (boostPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    endBoost();
  };

  const handleBoostLostCapture = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (boostPointerIdRef.current !== e.pointerId) return;
    endBoost();
  };

  const panelBg = darkMode
    ? 'bg-slate-950/75 border-white/15 text-slate-100'
    : 'bg-white/85 border-slate-900/15 text-slate-900';
  const displayedSpeed = boosting ? preBoostSpeedRef.current : Math.min(9, Math.max(1, speedLevel));

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Left-half floating joystick (Player 1 Orange) */}
      <FloatingStickZone
        side="left"
        accent="orange"
        label={dualMode ? 'P1 Orange' : 'Touch Left Area to Drive'}
        darkMode={darkMode}
        rotatedLandscape={rotatedLandscape}
        centerVertically={dualMode}
        widthClass={dualMode ? 'w-[50%]' : 'w-[54%]'}
        onChange={onChange}
      />

      {/* Right-half floating joystick (Player 2 Blue) in 2P 1v1 mode — OR Speed/Boost/Stop pad in 1P modes */}
      {dualMode && onChangeP2 ? (
        <FloatingStickZone
          side="right"
          accent="blue"
          label="P2 Blue"
          darkMode={darkMode}
          rotatedLandscape={rotatedLandscape}
          centerVertically
          widthClass="w-[50%]"
          onChange={onChangeP2}
        />
      ) : (
        <div
          className={`pointer-events-auto absolute bottom-3 right-3 flex flex-col items-end gap-2 rounded-2xl border p-2.5 backdrop-blur-md shadow-lg sm:bottom-5 sm:right-5 ${panelBg}`}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
              {boosting ? 'BOOST' : `SPD ${displayedSpeed}`}
            </span>
            <input
              type="range"
              min={1}
              max={9}
              step={1}
              value={displayedSpeed}
              aria-label="Robot motor speed level"
              onChange={(e) => {
                const next = Number(e.target.value);
                preBoostSpeedRef.current = next;
                onSpeedChange(next);
              }}
              className="h-1.5 w-20 cursor-pointer accent-[#F05A1A]"
            />
          </div>
          <button
            type="button"
            onPointerDown={handleBoostDown}
            onPointerUp={handleBoostUpOrCancel}
            onPointerCancel={handleBoostUpOrCancel}
            onLostPointerCapture={handleBoostLostCapture}
            style={{ touchAction: 'none' }}
            className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
              boosting
                ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-md shadow-amber-500/40'
                : 'border-amber-400/50 bg-amber-500/15 text-amber-400 active:bg-amber-500/30'
            }`}
          >
            <Zap className="h-3 w-3" />
            {boosting ? 'Boosting!' : 'Boost'}
          </button>
          <button
            type="button"
            onClick={() => {
              endBoost();
              onStop();
            }}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-red-400 transition-colors active:bg-red-500/30"
          >
            <Square className="h-3 w-3 fill-current" />
            Stop
          </button>
        </div>
      )}
    </div>
  );
}
