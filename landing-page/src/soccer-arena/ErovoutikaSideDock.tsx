import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Square, Zap } from 'lucide-react';

export interface ErovoutikaThrottleWingProps {
  speedLevel: number;
  rotatedLandscape?: boolean;
  onThrottleChange: (throttle: number, active: boolean) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
}

export interface ErovoutikaSteerWingProps {
  rotatedLandscape?: boolean;
  boosting: boolean;
  boostMode?: 'hold' | 'toggle';
  invertSteer?: boolean;
  /** Boost energy level in [0, 100] */
  boostEnergy?: number;
  onTurnChange: (turn: number, active: boolean) => void;
  onBoostChange: (boosting: boolean) => void;
}

const SLIDER_DEADZONE = 0.06;
const SPEED_TIERS = [
  { id: 'lo', label: 'LO', level: 3 },
  { id: 'md', label: 'MD', level: 6 },
  { id: 'hi', label: 'HI', level: 9 },
] as const;

const TOUCH_SURFACE_STYLE: CSSProperties = {
  touchAction: 'none',
  WebkitTouchCallout: 'none',
  WebkitUserSelect: 'none',
  userSelect: 'none',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function applyDeadzone(raw: number): number {
  const clamped = clamp(raw, -1, 1);
  const mag = Math.abs(clamped);
  if (mag <= SLIDER_DEADZONE) return 0;
  return Number((Math.sign(clamped) * ((mag - SLIDER_DEADZONE) / (1 - SLIDER_DEADZONE))).toFixed(3));
}

function activeTierIndex(speedLevel: number): number {
  if (speedLevel <= 4) return 0;
  if (speedLevel <= 7) return 1;
  return 2;
}

function findTouchById(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    if (t && t.identifier === id) return t;
  }
  return null;
}

/**
 * Left hardware cockpit wing: 3-tier speed selector, machined vertical throttle track
 * (horizontal slider bar), and instant STOP brake button.
 * Uses native non-passive TouchEvent listeners with independent Touch.identifier tracking
 * so 3+ simultaneous fingers (Throttle + Steer + Boost/Speed/Stop) work reliably on iOS & Android.
 */
export function ErovoutikaThrottleWing({
  speedLevel,
  rotatedLandscape = false,
  onThrottleChange,
  onSpeedChange,
  onStop,
}: ErovoutikaThrottleWingProps) {
  const asideRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const stopBtnRef = useRef<HTMLButtonElement>(null);
  const speedBtnRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);

  const activeTouchIdRef = useRef<number | null>(null);
  const activeMousePointerIdRef = useRef<number | null>(null);
  const lastStopTouchAtRef = useRef<number>(0);
  const lastSpeedTouchAtRef = useRef<number>(0);

  const rotatedRef = useRef(rotatedLandscape);
  rotatedRef.current = rotatedLandscape;
  const onThrottleChangeRef = useRef(onThrottleChange);
  onThrottleChangeRef.current = onThrottleChange;
  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  const [dragging, setDragging] = useState(false);
  const [throttle, setThrottle] = useState(0);

  const releaseThrottle = useCallback(() => {
    activeTouchIdRef.current = null;
    activeMousePointerIdRef.current = null;
    setDragging(false);
    setThrottle(0);
    onThrottleChangeRef.current(0, false);
  }, []);

  const updateFromClientCoords = useCallback((clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();

    // When stage is CSS-rotated 90deg CW on portrait mobile:
    // visual TOP (FWD) is screen rect.right, visual BOTTOM (REV) is screen rect.left, visual height is rect.width.
    // Dragging visually UP => clientX moves toward rect.right => positive throttle (+1).
    let raw: number;
    if (rotatedRef.current) {
      const centerX = (rect.left + rect.right) * 0.5;
      const halfSpan = Math.max(12, rect.width * 0.44);
      raw = (clientX - centerX) / halfSpan;
    } else {
      const centerY = (rect.top + rect.bottom) * 0.5;
      const halfSpan = Math.max(12, rect.height * 0.44);
      raw = (centerY - clientY) / halfSpan;
    }

    const next = applyDeadzone(raw);
    setThrottle(next);
    onThrottleChangeRef.current(next, true);
  }, []);

  // Native non-passive multi-touch listeners for Throttle Track (independent Touch.identifier)
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeTouchIdRef.current !== null) return;
      let touch: Touch | null = null;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t) {
          touch = t;
          break;
        }
      }
      if (!touch) return;
      activeTouchIdRef.current = touch.identifier;
      setDragging(true);
      updateFromClientCoords(touch.clientX, touch.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const id = activeTouchIdRef.current;
      if (id === null) return;
      const touch = findTouchById(e.touches, id) ?? findTouchById(e.changedTouches, id);
      if (!touch) return;
      updateFromClientCoords(touch.clientX, touch.clientY);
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
      setThrottle(0);
      onThrottleChangeRef.current(0, false);
    };

    track.addEventListener('touchstart', onTouchStart, { passive: false });
    track.addEventListener('touchmove', onTouchMove, { passive: false });
    track.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    track.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      track.removeEventListener('touchstart', onTouchStart);
      track.removeEventListener('touchmove', onTouchMove);
      track.removeEventListener('touchend', onTouchEndOrCancel);
      track.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [updateFromClientCoords]);

  // Native non-passive touchstart on LO/MD/HI speed pills and STOP so they fire cleanly even with 3+ fingers active
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    SPEED_TIERS.forEach((tier, idx) => {
      const btn = speedBtnRefs.current[idx];
      if (!btn) return;
      const onTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        lastSpeedTouchAtRef.current = performance.now();
        onSpeedChangeRef.current(tier.level);
      };
      btn.addEventListener('touchstart', onTouchStart, { passive: false });
      cleanups.push(() => btn.removeEventListener('touchstart', onTouchStart));
    });

    const stopBtn = stopBtnRef.current;
    if (stopBtn) {
      const onStopTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        lastStopTouchAtRef.current = performance.now();
        releaseThrottle();
        onStopRef.current();
      };
      stopBtn.addEventListener('touchstart', onStopTouchStart, { passive: false });
      cleanups.push(() => stopBtn.removeEventListener('touchstart', onStopTouchStart));
    }

    const aside = asideRef.current;
    if (aside) {
      const preventMultiTouchGesture = (e: TouchEvent) => {
        if (e.target === aside) {
          e.preventDefault();
        }
      };
      aside.addEventListener('touchstart', preventMultiTouchGesture, { passive: false });
      aside.addEventListener('touchmove', preventMultiTouchGesture, { passive: false });
      cleanups.push(() => {
        aside.removeEventListener('touchstart', preventMultiTouchGesture);
        aside.removeEventListener('touchmove', preventMultiTouchGesture);
      });
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [releaseThrottle]);

  // Safety cleanup: snap throttle to 0 on window blur, visibility hidden, or unmount
  useEffect(() => {
    const onBlur = () => {
      if (activeTouchIdRef.current !== null || activeMousePointerIdRef.current !== null) {
        releaseThrottle();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onBlur();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (activeTouchIdRef.current !== null || activeMousePointerIdRef.current !== null) {
        activeTouchIdRef.current = null;
        activeMousePointerIdRef.current = null;
        onThrottleChangeRef.current(0, false);
      }
    };
  }, [releaseThrottle]);

  // Non-touch (mouse/pen) pointer handlers — touch is handled exclusively by native non-passive TouchEvents above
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
    setDragging(true);
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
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
    activeMousePointerIdRef.current = null;
    setDragging(false);
    setThrottle(0);
    onThrottleChangeRef.current(0, false);
  };

  const handleLostCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeMousePointerIdRef.current !== e.pointerId) return;
    activeMousePointerIdRef.current = null;
    setDragging(false);
    setThrottle(0);
    onThrottleChangeRef.current(0, false);
  };

  const tierIdx = activeTierIndex(speedLevel);
  const fwdActive = throttle > 0.05;
  const revActive = throttle < -0.05;
  const fillPct = Math.abs(throttle) * 44; // % of track height from center
  const handleTopPct = 50 - throttle * 38;

  return (
    <aside
      ref={asideRef}
      aria-label="Erovoutika Throttle Wing"
      style={TOUCH_SURFACE_STYLE}
      className="flex h-full w-[104px] shrink-0 select-none flex-col justify-between gap-1.5 border-r border-white/10 bg-slate-950/95 px-2 py-2 text-slate-100 shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)] touch-none sm:w-[134px] sm:gap-2 sm:px-2.5 sm:py-2.5"
    >
      {/* Top Compact 3-Speed Segmented Pill */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between px-0.5 font-mono text-[8px] font-bold uppercase tracking-wider text-slate-400">
          <span>SPEED</span>
          <span className="text-[#F05A1A]">LV {Math.min(9, Math.max(1, speedLevel))}</span>
        </div>
        <div className="grid grid-cols-3 gap-0.5 rounded-xl border border-white/10 bg-slate-900/90 p-0.5">
          {SPEED_TIERS.map((tier, idx) => {
            const active = tierIdx === idx;
            return (
              <button
                key={tier.id}
                ref={(el) => {
                  speedBtnRefs.current[idx] = el;
                }}
                type="button"
                style={TOUCH_SURFACE_STYLE}
                onPointerDown={(e) => {
                  if (e.pointerType === 'touch') return;
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (performance.now() - lastSpeedTouchAtRef.current < 450) return;
                  onSpeedChange(tier.level);
                }}
                className={`cursor-pointer rounded-lg py-1 font-mono text-[9px] font-extrabold tracking-wider transition-all sm:text-[10px] ${
                  active
                    ? 'bg-[#F05A1A] text-white shadow-[0_0_10px_rgba(240,90,26,0.5)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tier.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center Tall Machined Vertical Throttle Track */}
      <div
        ref={trackRef}
        role="slider"
        aria-label="Throttle forward and reverse slider"
        aria-orientation="vertical"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(throttle * 100)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handleLostCapture}
        style={TOUCH_SURFACE_STYLE}
        className={`relative flex min-h-0 flex-1 cursor-grab flex-col items-center justify-between overflow-hidden rounded-2xl border py-2 transition-colors active:cursor-grabbing ${
          dragging
            ? 'border-[#F05A1A]/75 bg-gradient-to-b from-slate-900 via-[#0a1326] to-slate-900 shadow-[inset_0_2px_14px_rgba(0,0,0,0.9),0_0_16px_rgba(240,90,26,0.18)]'
            : 'border-white/12 bg-gradient-to-b from-slate-900/95 via-[#070e1d] to-slate-900/95 shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)]'
        }`}
      >
        {/* FWD top indicator */}
        <div
          className={`pointer-events-none z-10 flex items-center gap-0.5 font-mono text-[9px] font-extrabold tracking-widest transition-colors ${
            fwdActive ? 'text-[#F05A1A]' : 'text-slate-400'
          }`}
        >
          <span>FWD</span>
          <ChevronUp className="h-3.5 w-3.5" />
        </div>

        {/* Recessed Vertical Slot + LED Graduated Ticks + Dynamic Fill Bar */}
        <div className="pointer-events-none absolute inset-y-7 left-1/2 w-5 -translate-x-1/2">
          <div className="absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2 rounded-full border border-white/10 bg-slate-950 shadow-[inset_0_1px_5px_rgba(0,0,0,0.95)]" />

          {[-38, -25, -12, 0, 12, 25, 38].map((offset) => {
            const isCenter = offset === 0;
            return (
              <span
                key={offset}
                style={{ top: `${50 + offset}%` }}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isCenter ? 'h-[2px] w-7 bg-slate-300/65' : 'h-[1.5px] w-5 bg-slate-600/55'
                }`}
              />
            );
          })}

          {fwdActive && (
            <div
              style={{ bottom: '50%', height: `${fillPct}%` }}
              className="absolute left-1/2 w-2 -translate-x-1/2 rounded-t-full bg-gradient-to-t from-[#F05A1A] to-amber-300 shadow-[0_0_10px_rgba(240,90,26,0.75)]"
            />
          )}
          {revActive && (
            <div
              style={{ top: '50%', height: `${fillPct}%` }}
              className="absolute left-1/2 w-2 -translate-x-1/2 rounded-b-full bg-gradient-to-b from-sky-400 to-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.7)]"
            />
          )}
        </div>

        {/* Chunky Tactile Horizontal Slider Handle */}
        <div
          aria-hidden="true"
          style={{
            top: `${handleTopPct}%`,
            left: '50%',
            transform: 'translate(-50%, -50%)',
          }}
          className={`pointer-events-none absolute z-20 flex h-8 w-[74px] flex-col items-center justify-center gap-1 rounded-xl border bg-gradient-to-b from-slate-700 via-slate-900 to-slate-950 shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition-shadow sm:h-9 sm:w-[96px] ${
            dragging
              ? 'border-[#F05A1A] shadow-[0_0_18px_rgba(240,90,26,0.55),0_6px_14px_rgba(0,0,0,0.9)]'
              : 'border-slate-500/70'
          }`}
        >
          <span className="h-[1.5px] w-8 rounded-full bg-white/25 sm:w-10" />
          <span
            className={`h-1.5 w-11 rounded-full transition-all sm:w-14 ${
              revActive
                ? 'bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.95)]'
                : dragging
                  ? 'bg-[#F05A1A] shadow-[0_0_12px_rgba(240,90,26,0.95)]'
                  : 'bg-[#F05A1A]/85'
            }`}
          />
          <span className="h-[1.5px] w-8 rounded-full bg-white/25 sm:w-10" />
        </div>

        {/* REV bottom indicator */}
        <div
          className={`pointer-events-none z-10 flex items-center gap-0.5 font-mono text-[9px] font-extrabold tracking-widest transition-colors ${
            revActive ? 'text-sky-300' : 'text-slate-400'
          }`}
        >
          <span>REV</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </div>
      </div>

      {/* Bottom Compact STOP Pill */}
      <button
        ref={stopBtnRef}
        type="button"
        style={TOUCH_SURFACE_STYLE}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return;
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (performance.now() - lastStopTouchAtRef.current < 450) return;
          releaseThrottle();
          onStop();
        }}
        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/45 bg-red-500/15 py-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-300 transition-colors hover:bg-red-500/25 active:scale-95 active:bg-red-500/35"
      >
        <Square className="h-3 w-3 fill-current" />
        STOP
      </button>
    </aside>
  );
}

/**
 * Right hardware cockpit wing: directional steer telemetry header, machined horizontal
 * steering track (vertical slider bar), and blazing Hold/Toggle BOOST button.
 * Uses native non-passive TouchEvent listeners with independent Touch.identifier tracking
 * so holding Throttle (#1) + Steer (#2) + Boost (#3) works seamlessly on iOS & Android.
 */
export function ErovoutikaSteerWing({
  rotatedLandscape = false,
  boosting,
  boostMode = 'hold',
  invertSteer = false,
  boostEnergy = 100,
  onTurnChange,
  onBoostChange,
}: ErovoutikaSteerWingProps) {
  const asideRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const boostBtnRef = useRef<HTMLButtonElement>(null);

  const steerTouchIdRef = useRef<number | null>(null);
  const steerMousePointerIdRef = useRef<number | null>(null);
  const boostTouchIdsRef = useRef<Set<number>>(new Set());
  const boostMousePointerIdRef = useRef<number | null>(null);

  const rotatedRef = useRef(rotatedLandscape);
  rotatedRef.current = rotatedLandscape;
  const boostingRef = useRef(boosting);
  boostingRef.current = boosting;
  const boostModeRef = useRef<'hold' | 'toggle'>(boostMode);
  boostModeRef.current = boostMode;
  const invertSteerRef = useRef(invertSteer);
  invertSteerRef.current = invertSteer;
  const onTurnChangeRef = useRef(onTurnChange);
  onTurnChangeRef.current = onTurnChange;
  const onBoostChangeRef = useRef(onBoostChange);
  onBoostChangeRef.current = onBoostChange;

  const [steering, setSteering] = useState(false);
  const [visualTurn, setVisualTurn] = useState(0);

  // If switching from 'toggle' back to 'hold' while no finger is pressing Boost, release cleanly
  useEffect(() => {
    if (
      boostMode === 'hold' &&
      boostingRef.current &&
      boostTouchIdsRef.current.size === 0 &&
      boostMousePointerIdRef.current === null
    ) {
      onBoostChangeRef.current(false);
    }
  }, [boostMode]);

  const updateSteerFromClientCoords = useCallback((clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();

    // Sign convention (matching physics.ts computeDifferentialPwm):
    // Dragging visually LEFT => +1, dragging visually RIGHT => -1.
    // When stage is CSS-rotated 90deg CW: visual LEFT is rect.top, visual RIGHT is rect.bottom, visual width is rect.height.
    let raw: number;
    if (rotatedRef.current) {
      const centerY = (rect.top + rect.bottom) * 0.5;
      const halfSpan = Math.max(12, rect.height * 0.44);
      raw = (centerY - clientY) / halfSpan;
    } else {
      const centerX = (rect.left + rect.right) * 0.5;
      const halfSpan = Math.max(12, rect.width * 0.44);
      raw = (centerX - clientX) / halfSpan;
    }

    const nextVisual = applyDeadzone(raw);
    const nextOutput = invertSteerRef.current ? -nextVisual : nextVisual;
    setVisualTurn(nextVisual);
    onTurnChangeRef.current(nextOutput, true);
  }, []);

  // Native non-passive multi-touch listeners for Steer Track (independent Touch.identifier)
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (steerTouchIdRef.current !== null) return;
      let touch: Touch | null = null;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t) {
          touch = t;
          break;
        }
      }
      if (!touch) return;
      steerTouchIdRef.current = touch.identifier;
      setSteering(true);
      updateSteerFromClientCoords(touch.clientX, touch.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const id = steerTouchIdRef.current;
      if (id === null) return;
      const touch = findTouchById(e.touches, id) ?? findTouchById(e.changedTouches, id);
      if (!touch) return;
      updateSteerFromClientCoords(touch.clientX, touch.clientY);
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const id = steerTouchIdRef.current;
      if (id === null) return;
      const ended = Boolean(findTouchById(e.changedTouches, id)) || !findTouchById(e.touches, id);
      if (!ended) return;
      e.preventDefault();
      e.stopPropagation();
      steerTouchIdRef.current = null;
      setSteering(false);
      setVisualTurn(0);
      onTurnChangeRef.current(0, false);
    };

    track.addEventListener('touchstart', onTouchStart, { passive: false });
    track.addEventListener('touchmove', onTouchMove, { passive: false });
    track.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    track.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      track.removeEventListener('touchstart', onTouchStart);
      track.removeEventListener('touchmove', onTouchMove);
      track.removeEventListener('touchend', onTouchEndOrCancel);
      track.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [updateSteerFromClientCoords]);

  // Native non-passive multi-touch listeners for BOOST button (tracks Set<Touch.identifier> for true 3-finger play!)
  useEffect(() => {
    const btn = boostBtnRef.current;
    if (!btn) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (boostModeRef.current === 'toggle') {
        const next = !boostingRef.current;
        boostingRef.current = next;
        onBoostChangeRef.current(next);
        return;
      }
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t) boostTouchIdsRef.current.add(t.identifier);
      }
      if (!boostingRef.current) {
        boostingRef.current = true;
        onBoostChangeRef.current(true);
      }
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
      // Also prune any identifier no longer present in active touches
      for (const id of Array.from(boostTouchIdsRef.current)) {
        if (!findTouchById(e.touches, id)) {
          boostTouchIdsRef.current.delete(id);
        }
      }
      if (boostTouchIdsRef.current.size === 0 && boostMousePointerIdRef.current === null) {
        if (boostingRef.current) {
          boostingRef.current = false;
          onBoostChangeRef.current(false);
        }
      }
    };

    btn.addEventListener('touchstart', onTouchStart, { passive: false });
    btn.addEventListener('touchmove', onTouchMove, { passive: false });
    btn.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    btn.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    const aside = asideRef.current;
    const preventMultiTouchGesture = (e: TouchEvent) => {
      if (e.target === aside) {
        e.preventDefault();
      }
    };
    aside?.addEventListener('touchstart', preventMultiTouchGesture, { passive: false });
    aside?.addEventListener('touchmove', preventMultiTouchGesture, { passive: false });

    return () => {
      btn.removeEventListener('touchstart', onTouchStart);
      btn.removeEventListener('touchmove', onTouchMove);
      btn.removeEventListener('touchend', onTouchEndOrCancel);
      btn.removeEventListener('touchcancel', onTouchEndOrCancel);
      aside?.removeEventListener('touchstart', preventMultiTouchGesture);
      aside?.removeEventListener('touchmove', preventMultiTouchGesture);
    };
  }, []);

  // Safety cleanup: release steer and boost cleanly on window blur, visibility hidden, or unmount
  useEffect(() => {
    const releaseAll = () => {
      if (steerTouchIdRef.current !== null || steerMousePointerIdRef.current !== null) {
        steerTouchIdRef.current = null;
        steerMousePointerIdRef.current = null;
        setSteering(false);
        setVisualTurn(0);
        onTurnChangeRef.current(0, false);
      }
      if (
        boostTouchIdsRef.current.size > 0 ||
        boostMousePointerIdRef.current !== null ||
        boostingRef.current
      ) {
        boostTouchIdsRef.current.clear();
        boostMousePointerIdRef.current = null;
        boostingRef.current = false;
        onBoostChangeRef.current(false);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') releaseAll();
    };
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVisibility);
      if (steerTouchIdRef.current !== null || steerMousePointerIdRef.current !== null) {
        steerTouchIdRef.current = null;
        steerMousePointerIdRef.current = null;
        onTurnChangeRef.current(0, false);
      }
      if (
        boostTouchIdsRef.current.size > 0 ||
        boostMousePointerIdRef.current !== null ||
        boostingRef.current
      ) {
        boostTouchIdsRef.current.clear();
        boostMousePointerIdRef.current = null;
        boostingRef.current = false;
        onBoostChangeRef.current(false);
      }
    };
  }, []);

  // Non-touch (mouse/pen) pointer handlers for Steer Track
  const handleSteerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (steerMousePointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    steerMousePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setSteering(true);
    updateSteerFromClientCoords(e.clientX, e.clientY);
  };

  const handleSteerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (steerMousePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateSteerFromClientCoords(e.clientX, e.clientY);
  };

  const handleSteerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (steerMousePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    steerMousePointerIdRef.current = null;
    setSteering(false);
    setVisualTurn(0);
    onTurnChangeRef.current(0, false);
  };

  const handleSteerLostCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (steerMousePointerIdRef.current !== e.pointerId) return;
    steerMousePointerIdRef.current = null;
    setSteering(false);
    setVisualTurn(0);
    onTurnChangeRef.current(0, false);
  };

  // Non-touch (mouse/pen) pointer handlers for BOOST button
  const handleBoostDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    if (boostModeRef.current === 'toggle') {
      const next = !boostingRef.current;
      boostingRef.current = next;
      onBoostChangeRef.current(next);
      return;
    }
    if (boostMousePointerIdRef.current !== null) return;
    boostMousePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    boostingRef.current = true;
    onBoostChangeRef.current(true);
  };

  const handleBoostEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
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
      boostingRef.current = false;
      onBoostChangeRef.current(false);
    }
  };

  const handleBoostLostCapture = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (boostModeRef.current === 'toggle') return;
    if (boostMousePointerIdRef.current !== e.pointerId) return;
    boostMousePointerIdRef.current = null;
    if (boostTouchIdsRef.current.size === 0) {
      boostingRef.current = false;
      onBoostChangeRef.current(false);
    }
  };

  const commandedTurn = invertSteer ? -visualTurn : visualTurn;
  const visualLeftActive = visualTurn > 0.05;
  const visualRightActive = visualTurn < -0.05;
  const cmdLeftActive = commandedTurn > 0.05;
  const cmdRightActive = commandedTurn < -0.05;
  const fillPct = Math.abs(visualTurn) * 44;
  // Handle stays directly under thumb: visualTurn = +1 (LEFT) -> 16%, 0 -> 50%, -1 (RIGHT) -> 84%
  const handleLeftPct = 50 - visualTurn * 34;

  return (
    <aside
      ref={asideRef}
      aria-label="Erovoutika Steering Wing"
      style={TOUCH_SURFACE_STYLE}
      className="flex h-full w-[104px] shrink-0 select-none flex-col justify-between gap-1.5 border-l border-white/10 bg-slate-950/95 px-2 py-2 text-slate-100 shadow-[inset_1px_0_0_rgba(255,255,255,0.06)] touch-none sm:w-[134px] sm:gap-2 sm:px-2.5 sm:py-2.5"
    >
      {/* Top Directional Telemetry Header */}
      <div className="flex flex-col items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/80 px-1.5 py-1.5">
        <div className="flex w-full items-center justify-between font-mono text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
          <span
            className={`inline-flex items-center transition-colors ${
              cmdLeftActive ? 'text-sky-300' : 'text-slate-400'
            }`}
          >
            <ChevronLeft className="h-3 w-3 -mr-0.5" />L
          </span>
          <span className="text-slate-300">{invertSteer ? 'INV' : 'STEER'}</span>
          <span
            className={`inline-flex items-center transition-colors ${
              cmdRightActive ? 'text-[#F05A1A]' : 'text-slate-400'
            }`}
          >
            R<ChevronRight className="h-3 w-3 -ml-0.5" />
          </span>
        </div>
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-slate-400">
          {cmdLeftActive
            ? `LEFT ${Math.round(Math.abs(commandedTurn) * 100)}%`
            : cmdRightActive
              ? `RIGHT ${Math.round(Math.abs(commandedTurn) * 100)}%`
              : 'CENTER'}
        </span>
      </div>

      {/* Center Wide Machined Horizontal Steering Track (full-height thumb target zone) */}
      <div
        ref={trackRef}
        role="slider"
        aria-label="Steering left and right slider"
        aria-orientation="horizontal"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(-commandedTurn * 100)}
        onPointerDown={handleSteerDown}
        onPointerMove={handleSteerMove}
        onPointerUp={handleSteerEnd}
        onPointerCancel={handleSteerEnd}
        onLostPointerCapture={handleSteerLostCapture}
        style={TOUCH_SURFACE_STYLE}
        className={`relative flex min-h-0 flex-1 cursor-grab flex-col items-center justify-center overflow-hidden rounded-2xl border px-1.5 transition-colors active:cursor-grabbing ${
          steering
            ? 'border-sky-400/75 bg-gradient-to-r from-slate-900 via-[#0a1428] to-slate-900 shadow-[inset_0_2px_14px_rgba(0,0,0,0.9),0_0_16px_rgba(56,189,248,0.18)]'
            : 'border-white/12 bg-gradient-to-r from-slate-900/95 via-[#070e1d] to-slate-900/95 shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)]'
        }`}
      >
        {/* Subtle left/right directional arrows inside pad */}
        <div className="pointer-events-none absolute inset-x-2 top-2.5 flex items-center justify-between font-mono text-[8px] font-bold text-slate-500">
          <span className={visualLeftActive ? 'text-sky-300' : ''}>◄</span>
          <span className={visualRightActive ? 'text-[#F05A1A]' : ''}>►</span>
        </div>

        {/* Recessed Horizontal Slot + Graduated Ticks + Dynamic Side Fill */}
        <div className="pointer-events-none relative h-16 w-full sm:h-20">
          <div className="absolute inset-x-1.5 top-1/2 h-2.5 -translate-y-1/2 rounded-full border border-white/10 bg-slate-950 shadow-[inset_0_1px_5px_rgba(0,0,0,0.95)]" />

          {[-34, -22, -11, 0, 11, 22, 34].map((offset) => {
            const isCenter = offset === 0;
            return (
              <span
                key={offset}
                style={{ left: `${50 + offset}%` }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isCenter ? 'h-8 w-[2px] bg-slate-300/65' : 'h-5 w-[1.5px] bg-slate-600/55'
                }`}
              />
            );
          })}

          {visualLeftActive && (
            <div
              style={{ right: '50%', width: `${fillPct}%` }}
              className="absolute top-1/2 h-2 -translate-y-1/2 rounded-l-full bg-gradient-to-l from-sky-400 to-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
            />
          )}
          {visualRightActive && (
            <div
              style={{ left: '50%', width: `${fillPct}%` }}
              className="absolute top-1/2 h-2 -translate-y-1/2 rounded-r-full bg-gradient-to-r from-[#F05A1A] to-amber-300 shadow-[0_0_10px_rgba(240,90,26,0.85)]"
            />
          )}

          {/* Chunky Tactile Vertical Slider Handle */}
          <div
            aria-hidden="true"
            style={{
              left: `${handleLeftPct}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute z-20 flex h-[60px] w-7 items-center justify-center gap-1 rounded-xl border bg-gradient-to-r from-slate-700 via-slate-900 to-slate-950 shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition-shadow sm:h-[72px] sm:w-8 ${
              steering
                ? visualRightActive
                  ? 'border-[#F05A1A] shadow-[0_0_18px_rgba(240,90,26,0.55),0_6px_14px_rgba(0,0,0,0.9)]'
                  : 'border-sky-400 shadow-[0_0_18px_rgba(56,189,248,0.55),0_6px_14px_rgba(0,0,0,0.9)]'
                : 'border-slate-500/70'
            }`}
          >
            <span className="h-7 w-[1.5px] rounded-full bg-white/25 sm:h-9" />
            <span
              className={`h-10 w-1.5 rounded-full transition-all sm:h-12 ${
                visualRightActive
                  ? 'bg-[#F05A1A] shadow-[0_0_12px_rgba(240,90,26,0.95)]'
                  : visualLeftActive
                    ? 'bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.95)]'
                    : 'bg-gradient-to-b from-sky-400 via-cyan-300 to-[#F05A1A]'
              }`}
            />
            <span className="h-7 w-[1.5px] rounded-full bg-white/25 sm:h-9" />
          </div>
        </div>
      </div>

      {/* Bottom Prominent Hold / Toggle BOOST Button with Fiery Glow */}
      <button
        ref={boostBtnRef}
        type="button"
        aria-pressed={boosting}
        onPointerDown={handleBoostDown}
        onPointerUp={handleBoostEnd}
        onPointerCancel={handleBoostEnd}
        onLostPointerCapture={handleBoostLostCapture}
        style={TOUCH_SURFACE_STYLE}
        className={`relative flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 overflow-hidden rounded-2xl border-2 py-2.5 font-display text-[11px] font-black uppercase tracking-wider transition-all sm:py-3 sm:text-xs ${
          boosting
            ? 'scale-[0.97] border-amber-200 bg-gradient-to-b from-amber-300 via-[#F05A1A] to-orange-700 text-slate-950 shadow-[0_0_24px_rgba(251,146,60,0.85),inset_0_1px_4px_rgba(255,255,255,0.7)]'
            : 'border-amber-400/60 bg-gradient-to-b from-amber-500/25 via-orange-600/20 to-slate-950 text-amber-300 shadow-[0_0_14px_rgba(240,90,26,0.2)] hover:border-amber-300'
        }`}
      >
        {boosting && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(254,240,138,0.5),transparent_70%)]"
          />
        )}
        <Zap className={`relative z-10 h-4 w-4 ${boosting ? 'fill-slate-950' : 'fill-amber-300/30'}`} />
        <span className="relative z-10">
          {boostEnergy <= 0.5
            ? 'EMPTY'
            : boosting
              ? boostMode === 'toggle'
                ? 'TURBO ON'
                : 'TURBO!'
              : 'BOOST'}
        </span>
        {/* Live Boost Energy Bar (drains on use, recharges slowly when idle) */}
        <div className="relative z-10 mt-0.5 h-1.5 w-[86%] overflow-hidden rounded-full bg-slate-950/75">
          <div
            className={`h-full rounded-full transition-[width] duration-75 ${
              boostEnergy <= 15
                ? 'bg-rose-500'
                : boosting
                  ? 'bg-white'
                  : 'bg-gradient-to-r from-amber-400 to-emerald-400'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, Math.round(boostEnergy)))}%` }}
          />
        </div>
      </button>
    </aside>
  );
}
