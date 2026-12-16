import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Gauge, Square, Zap } from 'lucide-react';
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

const BASE_SIZE = 140;
const KNOB_SIZE = 54;
const MAX_RADIUS = 54;
const FOLLOW_THRESHOLD = 72; // Mobile Legends-style soft follow when thumb drifts far past rim
const DEADZONE = 0.09;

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
  const [dragAngleDeg, setDragAngleDeg] = useState<number>(0);
  const [dragMag, setDragMag] = useState<number>(0);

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
    const mag = Math.min(1, Math.hypot(normX, normY));
    setDragMag(mag);
    if (mag > 0.06) {
      setDragAngleDeg(Math.atan2(dy, dx) * (180 / Math.PI));
    }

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
    setDragMag(0);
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
    setDragMag(0);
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
  const accentHex = isOrange ? '#F05A1A' : '#38BDF8';
  const accentBright = isOrange ? '#FDBA74' : '#BAE6FD';
  const coneGradId = `mlbb-cone-${side}-${accent}`;

  const baseActiveClass = isOrange
    ? 'border-[#F05A1A]/70 bg-slate-950/60 ring-1 ring-amber-300/30 opacity-100 shadow-[0_0_24px_rgba(240,90,26,0.22)]'
    : 'border-sky-400/70 bg-slate-950/60 ring-1 ring-cyan-300/30 opacity-100 shadow-[0_0_24px_rgba(56,189,248,0.22)]';
  const baseIdleClass = darkMode
    ? 'border-white/25 bg-slate-950/40 opacity-55'
    : 'border-slate-900/25 bg-white/45 opacity-65';

  const knobStyle = {
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
    background: isOrange
      ? dragging
        ? 'radial-gradient(circle at 35% 30%, #fde68a 0%, #f97316 42%, #9a3412 85%, #1e293b 100%)'
        : 'radial-gradient(circle at 35% 30%, #fb923c 0%, #c2410c 55%, #0f172a 100%)'
      : dragging
        ? 'radial-gradient(circle at 35% 30%, #e0f2fe 0%, #38bdf8 44%, #0369a1 85%, #0f172a 100%)'
        : 'radial-gradient(circle at 35% 30%, #7dd3fc 0%, #0284c7 55%, #0f172a 100%)',
    boxShadow: dragging
      ? isOrange
        ? '0 0 22px rgba(240,90,26,0.72), inset 0 1px 3px rgba(255,255,255,0.65)'
        : '0 0 22px rgba(56,189,248,0.72), inset 0 1px 3px rgba(255,255,255,0.65)'
      : '0 4px 12px rgba(0,0,0,0.55), inset 0 1px 2px rgba(255,255,255,0.35)',
  };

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
        className={`pointer-events-none absolute flex items-center justify-center rounded-full border backdrop-blur-sm transition-opacity duration-150 ${
          dragging ? baseActiveClass : baseIdleClass
        }`}
      >
        {/* Metallic inner double-ring */}
        <div
          aria-hidden="true"
          className="absolute inset-[7px] rounded-full border border-white/15"
        />

        {/* Subtle crosshair + deadzone ring */}
        <div aria-hidden="true" className="absolute inset-x-7 top-1/2 h-px -translate-y-1/2 bg-white/10" />
        <div aria-hidden="true" className="absolute inset-y-7 left-1/2 w-px -translate-x-1/2 bg-white/10" />
        <div
          aria-hidden="true"
          className="h-12 w-12 rounded-full border border-dashed border-white/25"
        />

        {/* 4-Way Crisp Mini Directional Chevrons around rim */}
        <span aria-hidden="true" className="absolute top-2 font-mono text-[8px] leading-none text-white/45">
          ▲
        </span>
        <span aria-hidden="true" className="absolute bottom-2 font-mono text-[8px] leading-none text-white/45">
          ▼
        </span>
        <span aria-hidden="true" className="absolute left-2.5 font-mono text-[8px] leading-none text-white/45">
          ◄
        </span>
        <span aria-hidden="true" className="absolute right-2.5 font-mono text-[8px] leading-none text-white/45">
          ►
        </span>

        {/* Rotating 360° Mobile Legends Directional Cone & Rim Arc Glow */}
        {dragging && dragMag > 0.12 && (
          <svg
            aria-hidden="true"
            viewBox="0 0 140 140"
            style={{
              transform: `rotate(${dragAngleDeg}deg)`,
              opacity: Math.min(1, 0.45 + dragMag * 0.55),
            }}
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <radialGradient id={coneGradId} cx="50%" cy="50%" r="50%">
                <stop offset="15%" stopColor={accentHex} stopOpacity="0.04" />
                <stop offset="72%" stopColor={accentHex} stopOpacity="0.28" />
                <stop offset="100%" stopColor={accentBright} stopOpacity="0.58" />
              </radialGradient>
            </defs>
            {/* Glowing directional cone wedge pointing along +X (0 deg) */}
            <path d="M 70 70 L 128 34 A 67 67 0 0 1 128 106 Z" fill={`url(#${coneGradId})`} />
            {/* Bright curved outer directional arc */}
            <path
              d="M 124 34 A 64 64 0 0 1 124 106"
              fill="none"
              stroke={accentBright}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {/* Crisp outer directional pointer triangle */}
            <polygon points="139,70 130,64 130,76" fill={accentBright} />
          </svg>
        )}

        {/* Sculpted Glowing Thumb Cap */}
        <div
          aria-hidden="true"
          style={knobStyle}
          className="absolute flex items-center justify-center rounded-full border-2 border-white/85"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/55 bg-white/15">
            <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]" />
          </span>
        </div>
      </div>

      {!dragging && (
        <span
          className={`pointer-events-none absolute bottom-1 rounded-full bg-slate-950/65 px-2 py-0.5 font-mono text-[8px] uppercase tracking-wider text-slate-300 ${
            side === 'left' ? 'left-3' : 'right-3'
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

function speedTierInfo(level: number): { label: 'LO' | 'MD' | 'HI'; nextLevel: number; ringClass: string } {
  if (level <= 4) {
    return {
      label: 'LO',
      nextLevel: 6,
      ringClass: 'border-sky-400/60 text-sky-300',
    };
  }
  if (level <= 7) {
    return {
      label: 'MD',
      nextLevel: 9,
      ringClass: 'border-amber-400/65 text-amber-300',
    };
  }
  return {
    label: 'HI',
    nextLevel: 3,
    ringClass: 'border-[#F05A1A]/80 text-[#F05A1A]',
  };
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
  const [speedFlash, setSpeedFlash] = useState(false);
  const speedFlashTimerRef = useRef<number | null>(null);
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
      if (speedFlashTimerRef.current !== null) {
        window.clearTimeout(speedFlashTimerRef.current);
      }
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

  const displayedSpeed = boosting ? preBoostSpeedRef.current : Math.min(9, Math.max(1, speedLevel));
  const tier = speedTierInfo(displayedSpeed);

  const triggerSpeedCycle = () => {
    const cur = boostingRef.current
      ? preBoostSpeedRef.current
      : Math.min(9, Math.max(1, speedLevelRef.current));
    const nextLevel = speedTierInfo(cur).nextLevel;
    preBoostSpeedRef.current = nextLevel;
    onSpeedChangeRef.current(nextLevel);
    setSpeedFlash(true);
    if (speedFlashTimerRef.current !== null) {
      window.clearTimeout(speedFlashTimerRef.current);
    }
    speedFlashTimerRef.current = window.setTimeout(() => {
      speedFlashTimerRef.current = null;
      setSpeedFlash(false);
    }, 220);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Left-half floating joystick (Player 1 Orange) */}
      <FloatingStickZone
        side="left"
        accent="orange"
        label={dualMode ? 'P1 Orange' : 'Touch Left to Drive'}
        darkMode={darkMode}
        rotatedLandscape={rotatedLandscape}
        centerVertically={dualMode}
        widthClass={dualMode ? 'w-[50%]' : 'w-[48%]'}
        onChange={onChange}
      />

      {/* Right-half floating joystick (Player 2 Blue) in 2P 1v1 mode — OR Right Skill-Button Arc in 1P modes */}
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
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 h-[138px] w-[148px] sm:bottom-4 sm:right-4">
          {/* Top-Left Skill Satellite: Circular SPD Tier Cycler (LO 3 -> MD 6 -> HI 9) — uses onPointerDown for multi-touch while driving! */}
          <button
            type="button"
            aria-label={`Cycle robot speed tier (currently ${tier.label} level ${displayedSpeed})`}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerSpeedCycle();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                triggerSpeedCycle();
              }
            }}
            style={{ touchAction: 'none' }}
            className={`pointer-events-auto absolute bottom-[76px] right-[50px] flex h-[50px] w-[50px] cursor-pointer flex-col items-center justify-center rounded-full border-2 bg-slate-950/85 shadow-[0_6px_16px_rgba(0,0,0,0.65)] backdrop-blur-md transition-transform active:scale-90 ${
              speedFlash ? 'scale-110 ring-2 ring-white/70' : ''
            } ${tier.ringClass}`}
          >
            <Gauge className="h-3.5 w-3.5" />
            <span className="font-mono text-[9px] font-black leading-none tracking-wider">
              {tier.label}
            </span>
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white/40 bg-slate-900 px-1 font-mono text-[9px] font-extrabold text-white shadow">
              {displayedSpeed}
            </span>
          </button>

          {/* Left Skill Satellite: Circular STOP Brake Button — uses onPointerDown for instant multi-touch! */}
          <button
            type="button"
            aria-label="Stop robot immediately"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              endBoost();
              onStop();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                endBoost();
                onStop();
              }
            }}
            style={{ touchAction: 'none' }}
            className="pointer-events-auto absolute bottom-[10px] right-[86px] flex h-[48px] w-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full border-2 border-red-400/65 bg-slate-950/85 text-red-300 shadow-[0_6px_16px_rgba(0,0,0,0.65)] backdrop-blur-md transition-transform hover:border-red-300 active:scale-90 active:bg-red-500/30"
          >
            <Square className="h-3 w-3 fill-current" />
            <span className="font-mono text-[8px] font-extrabold leading-none tracking-wider">
              STOP
            </span>
          </button>

          {/* Primary Bottom-Right Skill Button: Large Circular BOOST (MLBB Attack Button Position) */}
          <button
            type="button"
            aria-label="Hold to boost robot speed"
            onPointerDown={handleBoostDown}
            onPointerUp={handleBoostUpOrCancel}
            onPointerCancel={handleBoostUpOrCancel}
            onLostPointerCapture={handleBoostLostCapture}
            style={{ touchAction: 'none' }}
            className={`pointer-events-auto absolute bottom-0 right-0 flex h-[76px] w-[76px] cursor-pointer flex-col items-center justify-center rounded-full border-[3px] backdrop-blur-md transition-all ${
              boosting
                ? 'scale-95 border-amber-200 bg-gradient-to-br from-yellow-300 via-[#F05A1A] to-orange-700 text-slate-950 shadow-[0_0_28px_rgba(251,146,60,0.9),inset_0_2px_6px_rgba(255,255,255,0.75)]'
                : 'border-amber-400/75 bg-gradient-to-br from-amber-500/30 via-orange-600/20 to-slate-950/90 text-amber-300 shadow-[0_8px_20px_rgba(0,0,0,0.7),0_0_16px_rgba(240,90,26,0.28)] hover:border-amber-300'
            }`}
          >
            {/* Expanding animated fiery pulse aura while holding Boost */}
            {boosting && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-2 animate-ping rounded-full border-2 border-amber-300/60"
              />
            )}
            {/* Inner metallic bevel ring */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-[4px] rounded-full border ${
                boosting ? 'border-white/70' : 'border-amber-300/30'
              }`}
            />
            {/* Floating MAX badge when actively boosting */}
            {boosting && (
              <span className="pointer-events-none absolute -top-2.5 rounded-full border border-amber-100 bg-slate-950 px-1.5 py-0.5 font-mono text-[8px] font-black tracking-widest text-amber-300 shadow">
                MAX
              </span>
            )}
            <Zap
              className={`relative z-10 h-6 w-6 ${
                boosting ? 'fill-slate-950 text-slate-950' : 'fill-amber-300/30 text-amber-300'
              }`}
            />
            <span className="relative z-10 mt-0.5 font-display text-[10px] font-black uppercase leading-none tracking-wider">
              BOOST
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
