import {
  useCallback,
  useEffect,
  useRef,
  useState,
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
  onTurnChange: (turn: number, active: boolean) => void;
  onBoostChange: (boosting: boolean) => void;
}

const SLIDER_DEADZONE = 0.06;
const SPEED_TIERS = [
  { id: 'lo', label: 'LO', level: 3 },
  { id: 'md', label: 'MD', level: 6 },
  { id: 'hi', label: 'HI', level: 9 },
] as const;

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

/**
 * Left hardware cockpit wing: 3-tier speed selector, machined vertical throttle track
 * (horizontal slider bar), and instant STOP brake button.
 */
export function ErovoutikaThrottleWing({
  speedLevel,
  rotatedLandscape = false,
  onThrottleChange,
  onSpeedChange,
  onStop,
}: ErovoutikaThrottleWingProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const rotatedRef = useRef(rotatedLandscape);
  rotatedRef.current = rotatedLandscape;
  const onThrottleChangeRef = useRef(onThrottleChange);
  onThrottleChangeRef.current = onThrottleChange;

  const [dragging, setDragging] = useState(false);
  const [throttle, setThrottle] = useState(0);

  const resetThrottle = useCallback(() => {
    if (activePointerIdRef.current === null && !dragging && throttle === 0) return;
    activePointerIdRef.current = null;
    setDragging(false);
    setThrottle(0);
    onThrottleChangeRef.current(0, false);
  }, [dragging, throttle]);

  // Safety cleanup: snap throttle to 0 on window blur, visibility hidden, or unmount
  useEffect(() => {
    const onBlur = () => {
      if (activePointerIdRef.current !== null) {
        activePointerIdRef.current = null;
        setDragging(false);
        setThrottle(0);
        onThrottleChangeRef.current(0, false);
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
      if (activePointerIdRef.current !== null) {
        activePointerIdRef.current = null;
        onThrottleChangeRef.current(0, false);
      }
    };
  }, []);

  const updateFromPointer = useCallback((clientX: number, clientY: number) => {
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

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture failure
    }
    setDragging(true);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    activePointerIdRef.current = null;
    setDragging(false);
    setThrottle(0);
    onThrottleChangeRef.current(0, false);
  };

  const handleLostCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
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
      aria-label="Erovoutika Throttle Wing"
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
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSpeedChange(tier.level);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSpeedChange(tier.level);
                  }
                }}
                style={{ touchAction: 'none' }}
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
        style={{ touchAction: 'none' }}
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
          {/* Machined groove */}
          <div className="absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2 rounded-full border border-white/10 bg-slate-950 shadow-[inset_0_1px_5px_rgba(0,0,0,0.95)]" />

          {/* Graduated LED tick marks */}
          {[-38, -25, -12, 0, 12, 25, 38].map((offset) => {
            const isCenter = offset === 0;
            return (
              <span
                key={offset}
                style={{ top: `${50 + offset}%` }}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isCenter
                    ? 'h-[2px] w-7 bg-slate-300/65'
                    : 'h-[1.5px] w-5 bg-slate-600/55'
                }`}
              />
            );
          })}

          {/* Dynamic Directional Fill Bar from center */}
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

        {/* Chunky Tactile Horizontal Slider Handle (Machined Metal + Bright Orange LED Core) */}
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

      {/* Bottom Compact STOP Pill — uses onPointerDown for multi-touch while steering/throttling */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          resetThrottle();
          onStop();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            resetThrottle();
            onStop();
          }
        }}
        style={{ touchAction: 'none' }}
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
 * steering track (vertical slider bar), and blazing HOLD BOOST button.
 */
export function ErovoutikaSteerWing({
  rotatedLandscape = false,
  boosting,
  onTurnChange,
  onBoostChange,
}: ErovoutikaSteerWingProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const boostPointerIdRef = useRef<number | null>(null);
  const rotatedRef = useRef(rotatedLandscape);
  rotatedRef.current = rotatedLandscape;
  const onTurnChangeRef = useRef(onTurnChange);
  onTurnChangeRef.current = onTurnChange;
  const onBoostChangeRef = useRef(onBoostChange);
  onBoostChangeRef.current = onBoostChange;

  const [steering, setSteering] = useState(false);
  const [turn, setTurn] = useState(0);

  // Safety cleanup: release steer and boost cleanly on window blur, visibility hidden, or unmount
  useEffect(() => {
    const releaseAll = () => {
      if (steerPointerIdRef.current !== null) {
        steerPointerIdRef.current = null;
        setSteering(false);
        setTurn(0);
        onTurnChangeRef.current(0, false);
      }
      if (boostPointerIdRef.current !== null) {
        boostPointerIdRef.current = null;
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
      if (steerPointerIdRef.current !== null) {
        steerPointerIdRef.current = null;
        onTurnChangeRef.current(0, false);
      }
      if (boostPointerIdRef.current !== null) {
        boostPointerIdRef.current = null;
        onBoostChangeRef.current(false);
      }
    };
  }, []);

  const updateSteerFromPointer = useCallback((clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();

    // Sign convention (matching physics.ts computeDifferentialPwm):
    // Dragging visually LEFT => turn = +1, dragging visually RIGHT => turn = -1.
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

    const next = applyDeadzone(raw);
    setTurn(next);
    onTurnChangeRef.current(next, true);
  }, []);

  const handleSteerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    steerPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setSteering(true);
    updateSteerFromPointer(e.clientX, e.clientY);
  };

  const handleSteerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateSteerFromPointer(e.clientX, e.clientY);
  };

  const handleSteerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    steerPointerIdRef.current = null;
    setSteering(false);
    setTurn(0);
    onTurnChangeRef.current(0, false);
  };

  const handleSteerLostCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    steerPointerIdRef.current = null;
    setSteering(false);
    setTurn(0);
    onTurnChangeRef.current(0, false);
  };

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
    onBoostChangeRef.current(true);
  };

  const handleBoostEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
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
    boostPointerIdRef.current = null;
    onBoostChangeRef.current(false);
  };

  const handleBoostLostCapture = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (boostPointerIdRef.current !== e.pointerId) return;
    boostPointerIdRef.current = null;
    onBoostChangeRef.current(false);
  };

  const leftActive = turn > 0.05;
  const rightActive = turn < -0.05;
  const fillPct = Math.abs(turn) * 44;
  // turn = +1 (LEFT) -> 16%, turn = 0 -> 50%, turn = -1 (RIGHT) -> 84%
  const handleLeftPct = 50 - turn * 34;

  return (
    <aside
      aria-label="Erovoutika Steering Wing"
      className="flex h-full w-[104px] shrink-0 select-none flex-col justify-between gap-1.5 border-l border-white/10 bg-slate-950/95 px-2 py-2 text-slate-100 shadow-[inset_1px_0_0_rgba(255,255,255,0.06)] touch-none sm:w-[134px] sm:gap-2 sm:px-2.5 sm:py-2.5"
    >
      {/* Top Directional Telemetry Header */}
      <div className="flex flex-col items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/80 px-1.5 py-1.5">
        <div className="flex w-full items-center justify-between font-mono text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
          <span
            className={`inline-flex items-center transition-colors ${
              leftActive ? 'text-sky-300' : 'text-slate-400'
            }`}
          >
            <ChevronLeft className="h-3 w-3 -mr-0.5" />L
          </span>
          <span className="text-slate-300">STEER</span>
          <span
            className={`inline-flex items-center transition-colors ${
              rightActive ? 'text-[#F05A1A]' : 'text-slate-400'
            }`}
          >
            R<ChevronRight className="h-3 w-3 -ml-0.5" />
          </span>
        </div>
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-slate-400">
          {leftActive
            ? `LEFT ${Math.round(Math.abs(turn) * 100)}%`
            : rightActive
              ? `RIGHT ${Math.round(Math.abs(turn) * 100)}%`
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
        aria-valuenow={Math.round(-turn * 100)}
        onPointerDown={handleSteerDown}
        onPointerMove={handleSteerMove}
        onPointerUp={handleSteerEnd}
        onPointerCancel={handleSteerEnd}
        onLostPointerCapture={handleSteerLostCapture}
        style={{ touchAction: 'none' }}
        className={`relative flex min-h-0 flex-1 cursor-grab flex-col items-center justify-center overflow-hidden rounded-2xl border px-1.5 transition-colors active:cursor-grabbing ${
          steering
            ? 'border-sky-400/75 bg-gradient-to-r from-slate-900 via-[#0a1428] to-slate-900 shadow-[inset_0_2px_14px_rgba(0,0,0,0.9),0_0_16px_rgba(56,189,248,0.18)]'
            : 'border-white/12 bg-gradient-to-r from-slate-900/95 via-[#070e1d] to-slate-900/95 shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)]'
        }`}
      >
        {/* Subtle left/right directional arrows inside pad */}
        <div className="pointer-events-none absolute inset-x-2 top-2.5 flex items-center justify-between font-mono text-[8px] font-bold text-slate-500">
          <span className={leftActive ? 'text-sky-300' : ''}>◄</span>
          <span className={rightActive ? 'text-[#F05A1A]' : ''}>►</span>
        </div>

        {/* Recessed Horizontal Slot + Graduated Ticks + Dynamic Side Fill */}
        <div className="pointer-events-none relative h-16 w-full sm:h-20">
          {/* Machined horizontal groove */}
          <div className="absolute inset-x-1.5 top-1/2 h-2.5 -translate-y-1/2 rounded-full border border-white/10 bg-slate-950 shadow-[inset_0_1px_5px_rgba(0,0,0,0.95)]" />

          {/* Graduated vertical tick marks */}
          {[-34, -22, -11, 0, 11, 22, 34].map((offset) => {
            const isCenter = offset === 0;
            return (
              <span
                key={offset}
                style={{ left: `${50 + offset}%` }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isCenter
                    ? 'h-8 w-[2px] bg-slate-300/65'
                    : 'h-5 w-[1.5px] bg-slate-600/55'
                }`}
              />
            );
          })}

          {/* Dynamic Side Fill Glow from Center */}
          {leftActive && (
            <div
              style={{ right: '50%', width: `${fillPct}%` }}
              className="absolute top-1/2 h-2 -translate-y-1/2 rounded-l-full bg-gradient-to-l from-sky-400 to-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
            />
          )}
          {rightActive && (
            <div
              style={{ left: '50%', width: `${fillPct}%` }}
              className="absolute top-1/2 h-2 -translate-y-1/2 rounded-r-full bg-gradient-to-r from-[#F05A1A] to-amber-300 shadow-[0_0_10px_rgba(240,90,26,0.85)]"
            />
          )}

          {/* Chunky Tactile Vertical Slider Handle (Machined Metal + Bright Cyan/Orange LED Core) */}
          <div
            aria-hidden="true"
            style={{
              left: `${handleLeftPct}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute z-20 flex h-[60px] w-7 items-center justify-center gap-1 rounded-xl border bg-gradient-to-r from-slate-700 via-slate-900 to-slate-950 shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition-shadow sm:h-[72px] sm:w-8 ${
              steering
                ? rightActive
                  ? 'border-[#F05A1A] shadow-[0_0_18px_rgba(240,90,26,0.55),0_6px_14px_rgba(0,0,0,0.9)]'
                  : 'border-sky-400 shadow-[0_0_18px_rgba(56,189,248,0.55),0_6px_14px_rgba(0,0,0,0.9)]'
                : 'border-slate-500/70'
            }`}
          >
            <span className="h-7 w-[1.5px] rounded-full bg-white/25 sm:h-9" />
            <span
              className={`h-10 w-1.5 rounded-full transition-all sm:h-12 ${
                rightActive
                  ? 'bg-[#F05A1A] shadow-[0_0_12px_rgba(240,90,26,0.95)]'
                  : leftActive
                    ? 'bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.95)]'
                    : 'bg-gradient-to-b from-sky-400 via-cyan-300 to-[#F05A1A]'
              }`}
            />
            <span className="h-7 w-[1.5px] rounded-full bg-white/25 sm:h-9" />
          </div>
        </div>
      </div>

      {/* Bottom Prominent Hold BOOST Button with Fiery Glow */}
      <button
        type="button"
        onPointerDown={handleBoostDown}
        onPointerUp={handleBoostEnd}
        onPointerCancel={handleBoostEnd}
        onLostPointerCapture={handleBoostLostCapture}
        style={{ touchAction: 'none' }}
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
        <span className="relative z-10">{boosting ? 'TURBO!' : 'BOOST'}</span>
      </button>
    </aside>
  );
}
