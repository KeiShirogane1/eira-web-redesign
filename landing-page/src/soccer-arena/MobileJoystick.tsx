import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Square } from 'lucide-react';

export interface JoystickOutput {
  /** Forward/reverse in [-1, 1] (+1 up/forward, -1 down/reverse) */
  throttle: number;
  /** Turn in [-1, 1] (+1 left/CCW, -1 right/CW) */
  turn: number;
  /** True while user is actively holding/dragging the stick */
  active: boolean;
}

export interface MobileJoystickProps {
  darkMode: boolean;
  speedLevel: number;
  onChange: (output: JoystickOutput) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
}

const BASE_SIZE = 128;
const KNOB_SIZE = 50;
const MAX_RADIUS = (BASE_SIZE - KNOB_SIZE) * 0.5 + 8;
const DEADZONE = 0.12;

export function MobileJoystick({
  darkMode,
  speedLevel,
  onChange,
  onSpeedChange,
  onStop,
}: MobileJoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const emitFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist > MAX_RADIUS) {
        const scale = MAX_RADIUS / dist;
        dx *= scale;
        dy *= scale;
      }

      setKnobOffset({ x: dx, y: dy });

      const normX = dx / MAX_RADIUS; // +1 right, -1 left
      const normY = -dy / MAX_RADIUS; // +1 up (forward), -1 down (reverse)
      const mag = Math.hypot(normX, normY);

      if (mag < DEADZONE) {
        onChange({ throttle: 0, turn: 0, active: true });
        return;
      }

      // Smoothly rescale past deadzone
      const scaledMag = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE));
      const scale = scaledMag / mag;
      const throttle = normY * scale;
      // Turn: +1 = left (CCW), -1 = right (CW) -> invert screen X
      const turn = -normX * scale;

      onChange({ throttle, turn, active: true });
    },
    [onChange],
  );

  const resetStick = useCallback(() => {
    activePointerId.current = null;
    setDragging(false);
    setKnobOffset({ x: 0, y: 0 });
    onChange({ throttle: 0, turn: 0, active: false });
  }, [onChange]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    emitFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    emitFromClient(e.clientX, e.clientY);
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  const panelBg = darkMode
    ? 'bg-slate-950/75 border-white/15 text-slate-100'
    : 'bg-white/85 border-slate-900/15 text-slate-900';

  return (
    <div className="pointer-events-none flex items-end justify-between gap-3">
      {/* Analog Virtual Thumbstick */}
      <div className="pointer-events-auto flex flex-col items-center gap-1.5">
        <div
          ref={baseRef}
          role="application"
          aria-label="Virtual soccerbot driving joystick"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          style={{
            width: BASE_SIZE,
            height: BASE_SIZE,
            touchAction: 'none',
          }}
          className={`relative flex select-none items-center justify-center rounded-full border backdrop-blur-md shadow-xl transition-colors ${
            dragging
              ? 'border-[#F05A1A]/80 bg-slate-950/80 ring-2 ring-[#F05A1A]/35'
              : darkMode
                ? 'border-white/20 bg-slate-950/65'
                : 'border-slate-900/20 bg-white/75'
          }`}
        >
          {/* Subtle cardinal ticks */}
          <span className="pointer-events-none absolute top-2 font-mono text-[9px] font-bold tracking-wider opacity-60">
            F
          </span>
          <span className="pointer-events-none absolute bottom-2 font-mono text-[9px] font-bold tracking-wider opacity-60">
            B
          </span>
          <span className="pointer-events-none absolute left-2.5 font-mono text-[9px] font-bold tracking-wider opacity-60">
            L
          </span>
          <span className="pointer-events-none absolute right-2.5 font-mono text-[9px] font-bold tracking-wider opacity-60">
            R
          </span>

          {/* Inner guide ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none h-14 w-14 rounded-full border border-dashed border-current opacity-20"
          />

          {/* Draggable Knob */}
          <div
            aria-hidden="true"
            style={{
              width: KNOB_SIZE,
              height: KNOB_SIZE,
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
            className={`pointer-events-none absolute flex items-center justify-center rounded-full border-2 shadow-lg transition-transform ${
              dragging
                ? 'duration-0 border-white/80 bg-[#F05A1A] shadow-[#F05A1A]/40'
                : 'duration-150 border-[#F05A1A]/80 bg-[#F05A1A]/90'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-white/90" />
          </div>
        </div>
        <span className="rounded-full bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-200">
          Drag to Drive
        </span>
      </div>

      {/* Right-hand quick Speed & Stop pad */}
      <div
        className={`pointer-events-auto flex flex-col items-end gap-2 rounded-2xl border p-2.5 backdrop-blur-md shadow-lg ${panelBg}`}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider opacity-75">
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
