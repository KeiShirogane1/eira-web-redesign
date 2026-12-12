import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Square } from 'lucide-react';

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
  onChange: (output: JoystickOutput) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
}

const BASE_SIZE = 136;
const KNOB_SIZE = 52;
const MAX_RADIUS = 54;
const FOLLOW_THRESHOLD = 72; // Mobile Legends-style soft follow when thumb drifts far past rim
const DEADZONE = 0.1;

export function MobileJoystick({
  darkMode,
  speedLevel,
  rotatedLandscape = false,
  onChange,
  onSpeedChange,
  onStop,
}: MobileJoystickProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const originLocalRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [dragging, setDragging] = useState(false);
  const [spawnPos, setSpawnPos] = useState<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  /** Convert screen client (X, Y) into visual local (X, Y) inside the touch zone */
  const clientToZoneLocal = useCallback(
    (clientX: number, clientY: number) => {
      const el = zoneRef.current;
      if (!el) return { x: 0, y: 0, w: 200, h: 200 };
      const rect = el.getBoundingClientRect();
      if (rotatedLandscape) {
        // Container is rotated +90deg CW: visual +X = screen +Y, visual +Y = screen -X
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

  const emitFromLocalDelta = useCallback(
    (rawDx: number, rawDy: number) => {
      let dx = rawDx;
      let dy = rawDy;
      const dist = Math.hypot(dx, dy);

      if (dist > MAX_RADIUS) {
        const scale = MAX_RADIUS / dist;
        dx *= scale;
        dy *= scale;
      }

      setKnobOffset({ x: dx, y: dy });

      const normX = dx / MAX_RADIUS; // +1 visual right, -1 visual left
      const normY = -dy / MAX_RADIUS; // +1 visual up, -1 visual down
      const mag = Math.hypot(normX, normY);

      if (mag < DEADZONE) {
        onChange({ throttle: 0, turn: 0, active: true });
        return;
      }

      // Smooth non-linear precision curve: fine control near center, full speed at rim
      const linearMag = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE));
      const curvedMag = Math.pow(linearMag, 1.4);
      const scale = curvedMag / mag;
      const throttle = normY * scale;
      const turn = -normX * scale; // +1 left, -1 right

      onChange({ throttle, turn, active: true });
    },
    [onChange],
  );

  const resetStick = useCallback(() => {
    activePointerId.current = null;
    setDragging(false);
    setSpawnPos(null);
    setKnobOffset({ x: 0, y: 0 });
    onChange({ throttle: 0, turn: 0, active: false });
  }, [onChange]);

  const handleZonePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();

    const local = clientToZoneLocal(e.clientX, e.clientY);
    const half = BASE_SIZE * 0.5;
    // Clamp spawn center slightly inside zone edges so the ring stays visible
    const clampedX = Math.max(half * 0.7, Math.min(local.w - half * 0.7, local.x));
    const clampedY = Math.max(half * 0.7, Math.min(local.h - half * 0.7, local.y));

    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    originLocalRef.current = { x: clampedX, y: clampedY };
    setSpawnPos({ x: clampedX, y: clampedY });
    setKnobOffset({ x: 0, y: 0 });
    setDragging(true);
    onChange({ throttle: 0, turn: 0, active: true });
  };

  const handleZonePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const local = clientToZoneLocal(e.clientX, e.clientY);
    let dx = local.x - originLocalRef.current.x;
    let dy = local.y - originLocalRef.current.y;
    const dist = Math.hypot(dx, dy);

    // Mobile Legends-style soft base follow: if thumb slides far past rim, gently pull center along
    // so reversing direction feels instant instead of dragging across the whole screen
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

  const handleZonePointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  const panelBg = darkMode
    ? 'bg-slate-950/75 border-white/15 text-slate-100'
    : 'bg-white/85 border-slate-900/15 text-slate-900';

  const ringBaseClass = dragging
    ? 'border-[#F05A1A]/85 bg-slate-950/75 ring-2 ring-[#F05A1A]/35 opacity-100'
    : darkMode
      ? 'border-white/25 bg-slate-950/45 opacity-55'
      : 'border-slate-900/25 bg-white/55 opacity-65';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Left-half Mobile Legends-style dynamic floating joystick zone */}
      <div
        ref={zoneRef}
        role="application"
        aria-label="Touch anywhere on left half to spawn virtual driving joystick"
        onPointerDown={handleZonePointerDown}
        onPointerMove={handleZonePointerMove}
        onPointerUp={handleZonePointerUpOrCancel}
        onPointerCancel={handleZonePointerUpOrCancel}
        style={{ touchAction: 'none' }}
        className="pointer-events-auto absolute inset-y-0 left-0 w-[54%]"
      >
        {/* Joystick Ring: spawns at touch point when pressed, rests in bottom-left when idle */}
        <div
          style={
            spawnPos
              ? {
                  width: BASE_SIZE,
                  height: BASE_SIZE,
                  left: spawnPos.x - BASE_SIZE * 0.5,
                  top: spawnPos.y - BASE_SIZE * 0.5,
                }
              : {
                  width: BASE_SIZE,
                  height: BASE_SIZE,
                  left: 18,
                  bottom: 18,
                }
          }
          className={`pointer-events-none absolute flex items-center justify-center rounded-full border backdrop-blur-sm shadow-xl transition-opacity duration-150 ${ringBaseClass}`}
        >
          {/* Inner dashed guide ring */}
          <div
            aria-hidden="true"
            className="h-14 w-14 rounded-full border border-dashed border-white/30"
          />

          {/* Draggable Thumb Knob */}
          <div
            aria-hidden="true"
            style={{
              width: KNOB_SIZE,
              height: KNOB_SIZE,
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
            className={`absolute flex items-center justify-center rounded-full border-2 shadow-lg ${
              dragging
                ? 'border-white/90 bg-[#F05A1A] shadow-[#F05A1A]/50'
                : 'border-[#F05A1A]/80 bg-[#F05A1A]/85'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-white/95" />
          </div>
        </div>

        {/* Subtle resting hint */}
        {!dragging && (
          <span className="pointer-events-none absolute bottom-1.5 left-4 rounded-full bg-slate-950/65 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-200">
            Touch Left Area to Drive
          </span>
        )}
      </div>

      {/* Bottom-right quick Speed & Stop cluster */}
      <div
        className={`pointer-events-auto absolute bottom-3 right-3 flex flex-col items-end gap-2 rounded-2xl border p-2.5 backdrop-blur-md shadow-lg sm:bottom-5 sm:right-5 ${panelBg}`}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
            SPD {speedLevel}
          </span>
          <input
            type="range"
            min={1}
            max={9}
            step={1}
            value={speedLevel}
            aria-label="Robot motor speed level"
            onChange={(e) => onSpeedChange(Number(e.target.value))}
            className="h-1.5 w-20 cursor-pointer accent-[#F05A1A]"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            resetStick();
            onStop();
          }}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-red-400 transition-colors active:bg-red-500/30"
        >
          <Square className="h-3 w-3 fill-current" />
          Stop
        </button>
      </div>
    </div>
  );
}
