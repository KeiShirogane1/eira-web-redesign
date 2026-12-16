import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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
  /** Hold Boost (default) or Tap Toggle Turbo */
  boostMode?: 'hold' | 'toggle';
  /** Optional controlled boost state sync (keeps UI synced when parent clears boost on pause/stop) */
  boosting?: boolean;
  /** Boost energy level in [0, 100] */
  boostEnergy?: number;
  onChange: (output: JoystickOutput) => void;
  onChangeP2?: (output: JoystickOutput) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
  /** Optional hold/toggle boost callback (consistent with PhoneControllerPage's boost feel) */
  onBoostChange?: (boosting: boolean) => void;
}

const BASE_SIZE = 140;
const KNOB_SIZE = 54;
const MAX_RADIUS = 54;
const FOLLOW_THRESHOLD = 72; // Mobile Legends-style soft follow when thumb drifts far past rim
const DEADZONE = 0.09;

const TOUCH_SURFACE_STYLE: CSSProperties = {
  touchAction: 'none',
  WebkitTouchCallout: 'none',
  WebkitUserSelect: 'none',
  userSelect: 'none',
};

function findTouchById(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    if (t && t.identifier === id) return t;
  }
  return null;
}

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
  const activeTouchIdRef = useRef<number | null>(null);
  const activeMousePointerIdRef = useRef<number | null>(null);
  const originLocalRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rotatedRef = useRef(rotatedLandscape);
  rotatedRef.current = rotatedLandscape;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [dragging, setDragging] = useState(false);
  const [spawnPos, setSpawnPos] = useState<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragAngleDeg, setDragAngleDeg] = useState<number>(0);
  const [dragMag, setDragMag] = useState<number>(0);

  const clientToZoneLocal = useCallback((clientX: number, clientY: number) => {
    const el = zoneRef.current;
    if (!el) return { x: 0, y: 0, w: 200, h: 200 };
    const rect = el.getBoundingClientRect();
    if (rotatedRef.current) {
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
  }, []);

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

  const beginStickAt = useCallback(
    (clientX: number, clientY: number) => {
      const local = clientToZoneLocal(clientX, clientY);
      const half = BASE_SIZE * 0.5;
      const clampedX = Math.max(half * 0.7, Math.min(local.w - half * 0.7, local.x));
      const clampedY = Math.max(half * 0.7, Math.min(local.h - half * 0.7, local.y));

      originLocalRef.current = { x: clampedX, y: clampedY };
      setSpawnPos({ x: clampedX, y: clampedY });
      setKnobOffset({ x: 0, y: 0 });
      setDragMag(0);
      setDragging(true);
      onChangeRef.current({ throttle: 0, turn: 0, active: true });
    },
    [clientToZoneLocal],
  );

  const moveStickTo = useCallback(
    (clientX: number, clientY: number) => {
      const local = clientToZoneLocal(clientX, clientY);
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
    },
    [clientToZoneLocal, emitFromLocalDelta],
  );

  const resetStick = useCallback(() => {
    if (activeTouchIdRef.current === null && activeMousePointerIdRef.current === null) return;
    activeTouchIdRef.current = null;
    activeMousePointerIdRef.current = null;
    setDragging(false);
    setSpawnPos(null);
    setKnobOffset({ x: 0, y: 0 });
    setDragMag(0);
    onChangeRef.current({ throttle: 0, turn: 0, active: false });
  }, []);

  // Native non-passive multi-touch listeners with independent Touch.identifier tracking
  useEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeTouchIdRef.current !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      activeTouchIdRef.current = touch.identifier;
      beginStickAt(touch.clientX, touch.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const id = activeTouchIdRef.current;
      if (id === null) return;
      const touch = findTouchById(e.touches, id) ?? findTouchById(e.changedTouches, id);
      if (!touch) return;
      moveStickTo(touch.clientX, touch.clientY);
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const id = activeTouchIdRef.current;
      if (id === null) return;
      const ended = Boolean(findTouchById(e.changedTouches, id)) || !findTouchById(e.touches, id);
      if (!ended) return;
      e.preventDefault();
      e.stopPropagation();
      activeTouchIdRef.current = null;
      setDragging(false);
      setSpawnPos(null);
      setKnobOffset({ x: 0, y: 0 });
      setDragMag(0);
      onChangeRef.current({ throttle: 0, turn: 0, active: false });
    };

    zone.addEventListener('touchstart', onTouchStart, { passive: false });
    zone.addEventListener('touchmove', onTouchMove, { passive: false });
    zone.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    zone.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      zone.removeEventListener('touchstart', onTouchStart);
      zone.removeEventListener('touchmove', onTouchMove);
      zone.removeEventListener('touchend', onTouchEndOrCancel);
      zone.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [beginStickAt, moveStickTo]);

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
      if (activeTouchIdRef.current !== null || activeMousePointerIdRef.current !== null) {
        activeTouchIdRef.current = null;
        activeMousePointerIdRef.current = null;
        onChangeRef.current({ throttle: 0, turn: 0, active: false });
      }
    };
  }, [resetStick]);

  // Non-touch (mouse/pen) pointer handlers — touch is handled exclusively via native non-passive listeners above
  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    activeMousePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture failure
    }
    beginStickAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    moveStickTo(e.clientX, e.clientY);
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== e.pointerId) return;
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
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== e.pointerId) return;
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
      style={TOUCH_SURFACE_STYLE}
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
            <path d="M 70 70 L 128 34 A 67 67 0 0 1 128 106 Z" fill={`url(#${coneGradId})`} />
            <path
              d="M 124 34 A 64 64 0 0 1 124 106"
              fill="none"
              stroke={accentBright}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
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
  boostMode = 'hold',
  boosting: boostingProp,
  boostEnergy = 100,
  onChange,
  onChangeP2,
  onSpeedChange,
  onStop,
  onBoostChange,
}: MobileJoystickProps) {
  const [localBoosting, setLocalBoosting] = useState(Boolean(boostingProp));
  const boostBtnRef = useRef<HTMLButtonElement>(null);
  const spdBtnRef = useRef<HTMLButtonElement>(null);
  const stopBtnRef = useRef<HTMLButtonElement>(null);

  const boostTouchIdsRef = useRef<Set<number>>(new Set());
  const boostMousePointerIdRef = useRef<number | null>(null);
  const lastSpdTouchAtRef = useRef<number>(0);
  const lastStopTouchAtRef = useRef<number>(0);

  const boostingRef = useRef<boolean>(Boolean(boostingProp));
  const boostModeRef = useRef<'hold' | 'toggle'>(boostMode);
  boostModeRef.current = boostMode;
  const preBoostSpeedRef = useRef<number>(Math.min(9, Math.max(1, speedLevel)));
  const speedLevelRef = useRef(speedLevel);
  speedLevelRef.current = speedLevel;
  const onBoostChangeRef = useRef(onBoostChange);
  onBoostChangeRef.current = onBoostChange;
  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  // Keep internal boost state synchronized when controlled `boosting` prop changes (e.g. parent Pause/Stop)
  useEffect(() => {
    if (boostingProp === undefined) return;
    boostingRef.current = boostingProp;
    setLocalBoosting(boostingProp);
    if (!boostingProp) {
      boostTouchIdsRef.current.clear();
      boostMousePointerIdRef.current = null;
    }
  }, [boostingProp]);

  const setBoostActive = useCallback((next: boolean) => {
    if (next) {
      if (boostingRef.current) return;
      if (speedLevelRef.current <= 9) {
        preBoostSpeedRef.current = Math.max(1, speedLevelRef.current);
      }
      boostingRef.current = true;
      setLocalBoosting(true);
      if (onBoostChangeRef.current) {
        onBoostChangeRef.current(true);
      } else {
        onSpeedChangeRef.current(BOOST_SPEED_LEVEL);
      }
    } else {
      if (
        !boostingRef.current &&
        boostTouchIdsRef.current.size === 0 &&
        boostMousePointerIdRef.current === null
      ) {
        return;
      }
      boostTouchIdsRef.current.clear();
      boostMousePointerIdRef.current = null;
      boostingRef.current = false;
      setLocalBoosting(false);
      if (onBoostChangeRef.current) {
        onBoostChangeRef.current(false);
      } else {
        onSpeedChangeRef.current(preBoostSpeedRef.current);
      }
    }
  }, []);

  // If switching boostMode from 'toggle' -> 'hold' while no finger is pressing Boost, release cleanly
  useEffect(() => {
    if (
      boostMode === 'hold' &&
      boostingRef.current &&
      boostTouchIdsRef.current.size === 0 &&
      boostMousePointerIdRef.current === null
    ) {
      setBoostActive(false);
    }
  }, [boostMode, setBoostActive]);

  const showSkillArc = !(dualMode && Boolean(onChangeP2));

  // Native non-passive multi-touch listeners for BOOST, SPD, and STOP skill-arc buttons
  useEffect(() => {
    if (!showSkillArc) return;
    const cleanups: Array<() => void> = [];

    const boostBtn = boostBtnRef.current;
    if (boostBtn) {
      const onTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (boostModeRef.current === 'toggle') {
          setBoostActive(!boostingRef.current);
          return;
        }
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const t = e.changedTouches[i];
          if (t) boostTouchIdsRef.current.add(t.identifier);
        }
        setBoostActive(true);
      };

      const onTouchMove = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };

      const onTouchEndOrCancel = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (boostModeRef.current === 'toggle') return;
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const t = e.changedTouches[i];
          if (t) boostTouchIdsRef.current.delete(t.identifier);
        }
        for (const id of Array.from(boostTouchIdsRef.current)) {
          if (!findTouchById(e.touches, id)) {
            boostTouchIdsRef.current.delete(id);
          }
        }
        if (boostTouchIdsRef.current.size === 0 && boostMousePointerIdRef.current === null) {
          setBoostActive(false);
        }
      };

      boostBtn.addEventListener('touchstart', onTouchStart, { passive: false });
      boostBtn.addEventListener('touchmove', onTouchMove, { passive: false });
      boostBtn.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
      boostBtn.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });
      cleanups.push(() => {
        boostBtn.removeEventListener('touchstart', onTouchStart);
        boostBtn.removeEventListener('touchmove', onTouchMove);
        boostBtn.removeEventListener('touchend', onTouchEndOrCancel);
        boostBtn.removeEventListener('touchcancel', onTouchEndOrCancel);
      });
    }

    const spdBtn = spdBtnRef.current;
    if (spdBtn) {
      const onSpdTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        lastSpdTouchAtRef.current = performance.now();
        const currentDisp = boostingRef.current
          ? preBoostSpeedRef.current
          : Math.min(9, Math.max(1, speedLevelRef.current));
        const nextLvl = speedTierInfo(currentDisp).nextLevel;
        preBoostSpeedRef.current = nextLvl;
        onSpeedChangeRef.current(nextLvl);
      };
      spdBtn.addEventListener('touchstart', onSpdTouchStart, { passive: false });
      cleanups.push(() => spdBtn.removeEventListener('touchstart', onSpdTouchStart));
    }

    const stopBtn = stopBtnRef.current;
    if (stopBtn) {
      const onStopTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        lastStopTouchAtRef.current = performance.now();
        setBoostActive(false);
        onStopRef.current();
      };
      stopBtn.addEventListener('touchstart', onStopTouchStart, { passive: false });
      cleanups.push(() => stopBtn.removeEventListener('touchstart', onStopTouchStart));
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [showSkillArc, setBoostActive]);

  // Release boost safely on window blur, visibility hidden, or unmount
  useEffect(() => {
    const onBlur = () => setBoostActive(false);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') setBoostActive(false);
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (boostingRef.current) {
        boostingRef.current = false;
        boostTouchIdsRef.current.clear();
        boostMousePointerIdRef.current = null;
        if (onBoostChangeRef.current) {
          onBoostChangeRef.current(false);
        } else {
          onSpeedChangeRef.current(preBoostSpeedRef.current);
        }
      }
    };
  }, [setBoostActive]);

  // Non-touch (mouse/pen) pointer handlers for BOOST button
  const handleBoostDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    if (boostModeRef.current === 'toggle') {
      setBoostActive(!boostingRef.current);
      return;
    }
    if (boostMousePointerIdRef.current !== null) return;
    boostMousePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setBoostActive(true);
  };

  const handleBoostUpOrCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (boostModeRef.current === 'toggle') return;
    if (boostMousePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    boostMousePointerIdRef.current = null;
    if (boostTouchIdsRef.current.size === 0) {
      setBoostActive(false);
    }
  };

  const handleBoostLostCapture = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (boostModeRef.current === 'toggle') return;
    if (boostMousePointerIdRef.current !== e.pointerId) return;
    boostMousePointerIdRef.current = null;
    if (boostTouchIdsRef.current.size === 0) {
      setBoostActive(false);
    }
  };

  const isBoosting = boostingProp !== undefined ? boostingProp : localBoosting;
  const displayedSpeed = isBoosting
    ? preBoostSpeedRef.current
    : Math.min(9, Math.max(1, speedLevel));
  const tier = speedTierInfo(displayedSpeed);

  return (
    <div
      style={TOUCH_SURFACE_STYLE}
      className="pointer-events-none absolute inset-0 z-20 select-none"
    >
      {/* Left-half floating Mobile Legends joystick (Player 1 Orange) */}
      <FloatingStickZone
        side="left"
        accent="orange"
        label={dualMode ? 'P1 Orange' : 'Touch Left Area to Drive'}
        darkMode={darkMode}
        rotatedLandscape={rotatedLandscape}
        centerVertically={dualMode}
        widthClass={dualMode ? 'w-[50%]' : 'w-[56%]'}
        onChange={onChange}
      />

      {/* Right-half floating joystick (Player 2 Blue) in 2P 1v1 mode — OR MLBB Skill-Button Arc in 1P modes */}
      {!showSkillArc && onChangeP2 ? (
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
          style={TOUCH_SURFACE_STYLE}
          className="pointer-events-none absolute bottom-3 right-3 h-[142px] w-[152px] sm:bottom-5 sm:right-5"
        >
          {/* Top-Left Skill Satellite: Circular SPD Tier Cycler (LO 3 -> MD 6 -> HI 9) */}
          <button
            ref={spdBtnRef}
            type="button"
            style={TOUCH_SURFACE_STYLE}
            aria-label={`Cycle robot speed tier (currently ${tier.label} level ${displayedSpeed})`}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (performance.now() - lastSpdTouchAtRef.current < 450) return;
              preBoostSpeedRef.current = tier.nextLevel;
              onSpeedChange(tier.nextLevel);
            }}
            className={`pointer-events-auto absolute bottom-[78px] right-[52px] flex h-[50px] w-[50px] cursor-pointer flex-col items-center justify-center rounded-full border-2 bg-slate-950/80 shadow-[0_6px_16px_rgba(0,0,0,0.65)] backdrop-blur-md transition-transform active:scale-90 ${tier.ringClass}`}
          >
            <Gauge className="h-3.5 w-3.5" />
            <span className="font-mono text-[9px] font-black leading-none tracking-wider">
              {tier.label}
            </span>
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white/40 bg-slate-900 px-1 font-mono text-[9px] font-extrabold text-white shadow">
              {displayedSpeed}
            </span>
          </button>

          {/* Left Skill Satellite: Circular STOP Brake Button */}
          <button
            ref={stopBtnRef}
            type="button"
            style={TOUCH_SURFACE_STYLE}
            aria-label="Stop robot immediately"
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (performance.now() - lastStopTouchAtRef.current < 450) return;
              setBoostActive(false);
              onStop();
            }}
            className="pointer-events-auto absolute bottom-[12px] right-[88px] flex h-[48px] w-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full border-2 border-red-400/65 bg-slate-950/80 text-red-300 shadow-[0_6px_16px_rgba(0,0,0,0.65)] backdrop-blur-md transition-transform hover:border-red-300 active:scale-90 active:bg-red-500/30"
          >
            <Square className="h-3 w-3 fill-current" />
            <span className="font-mono text-[8px] font-extrabold leading-none tracking-wider">
              STOP
            </span>
          </button>

          {/* Primary Bottom-Right Skill Button: Large Circular BOOST (Hold or Toggle Turbo) */}
          <button
            ref={boostBtnRef}
            type="button"
            aria-pressed={isBoosting}
            aria-label={
              boostMode === 'toggle'
                ? 'Toggle turbo boost on or off'
                : 'Hold to boost robot speed'
            }
            onPointerDown={handleBoostDown}
            onPointerUp={handleBoostUpOrCancel}
            onPointerCancel={handleBoostUpOrCancel}
            onLostPointerCapture={handleBoostLostCapture}
            style={TOUCH_SURFACE_STYLE}
            className={`pointer-events-auto absolute bottom-0 right-0 flex h-[76px] w-[76px] cursor-pointer flex-col items-center justify-center rounded-full border-[3px] backdrop-blur-md transition-all ${
              isBoosting
                ? 'scale-95 border-amber-200 bg-gradient-to-br from-yellow-300 via-[#F05A1A] to-orange-700 text-slate-950 shadow-[0_0_28px_rgba(251,146,60,0.9),inset_0_2px_6px_rgba(255,255,255,0.75)]'
                : 'border-amber-400/75 bg-gradient-to-br from-amber-500/30 via-orange-600/20 to-slate-950/90 text-amber-300 shadow-[0_8px_20px_rgba(0,0,0,0.7),0_0_16px_rgba(240,90,26,0.28)] hover:border-amber-300'
            }`}
          >
            {isBoosting && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-2 animate-ping rounded-full border-2 border-amber-300/60"
              />
            )}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-[4px] rounded-full border ${
                isBoosting ? 'border-white/70' : 'border-amber-300/30'
              }`}
            />
            {isBoosting && (
              <span className="pointer-events-none absolute -top-2.5 rounded-full border border-amber-100 bg-slate-950 px-1.5 py-0.5 font-mono text-[8px] font-black tracking-widest text-amber-300 shadow">
                {boostMode === 'toggle' ? 'ON' : 'MAX'}
              </span>
            )}
            <Zap
              className={`relative z-10 h-5 w-5 ${
                isBoosting ? 'fill-slate-950 text-slate-950' : 'fill-amber-300/30 text-amber-300'
              }`}
            />
            <span className="relative z-10 font-mono text-[8.5px] font-black uppercase">
              {boostEnergy <= 0.5 ? 'EMPTY' : `${Math.round(boostEnergy)}%`}
            </span>
            {/* Live Boost Energy Bar */}
            <div className="relative z-10 mt-0.5 h-1.5 w-[52px] overflow-hidden rounded-full bg-slate-950/80">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  boostEnergy <= 15
                    ? 'bg-rose-500'
                    : isBoosting
                      ? 'bg-white'
                      : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, Math.round(boostEnergy)))}%` }}
              />
            </div>
            <span className="relative z-10 mt-0.5 font-display text-[9px] font-black uppercase leading-none tracking-wider">
              {isBoosting && boostMode === 'toggle' ? 'TURBO' : 'BOOST'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
