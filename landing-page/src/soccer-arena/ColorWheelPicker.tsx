import { useRef, type PointerEvent as ReactPointerEvent } from 'react';

interface ColorWheelPickerProps {
  value: string;
  onChange: (hex: string) => void;
  size?: number;
}

function hsvToHex(hDeg: number, s: number, v: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.round(Math.max(0, Math.min(255, (n + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255 || 0;
  const g = parseInt(clean.slice(2, 4), 16) / 255 || 0;
  const b = parseInt(clean.slice(4, 6), 16) / 255 || 0;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function ColorWheelPicker({ value, onChange, size = 132 }: ColorWheelPickerProps) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const { h, s, v } = hexToHsv(value);
  const radius = size / 2;

  const pickAt = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    // Match conic-gradient starting at top (12 o'clock = red = 0 deg, clockwise)
    const angleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    const sat = dist / radius;
    onChange(hsvToHex(angleDeg, sat, Math.max(0.25, v || 1)));
  };

  const handleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    pickAt(e.clientX, e.clientY);
  };

  const handleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    pickAt(e.clientX, e.clientY);
  };

  const handleUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    draggingRef.current = false;
  };

  const thumbAngleRad = ((h - 90) * Math.PI) / 180;
  const thumbX = radius + Math.cos(thumbAngleRad) * s * (radius - 6);
  const thumbY = radius + Math.sin(thumbAngleRad) * s * (radius - 6);

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        ref={wheelRef}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        style={{
          width: size,
          height: size,
          touchAction: 'none',
          background:
            'radial-gradient(circle closest-side, #ffffff 0%, rgba(255,255,255,0) 92%), conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
        }}
        className="relative cursor-crosshair rounded-full border-2 border-white/25 shadow-xl"
      >
        <div
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md ring-1 ring-slate-950/80"
          style={{
            left: thumbX,
            top: thumbY,
            backgroundColor: value,
          }}
        />
      </div>

      <div className="flex w-full items-center gap-2 font-mono text-[10px] text-slate-300">
        <span
          className="h-4 w-4 shrink-0 rounded-full border border-white/50"
          style={{ backgroundColor: value }}
        />
        <span className="shrink-0 font-bold text-white">{value}</span>
        <input
          type="range"
          min={25}
          max={100}
          value={Math.round((v || 1) * 100)}
          onChange={(e) => onChange(hsvToHex(h, s, Number(e.target.value) / 100))}
          aria-label="Brightness"
          className="h-1.5 flex-1 cursor-pointer accent-white"
        />
      </div>
    </div>
  );
}
