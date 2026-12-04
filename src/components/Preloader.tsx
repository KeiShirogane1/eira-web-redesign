import { useEffect, useRef, useState } from 'react';

interface PreloaderProps {
  darkMode: boolean;
}

const CALIBRATION_DURATION_MS = 1250;
const EXIT_DURATION_MS = 500;
const GEAR_MODULE = 5.2;

interface GearSpec {
  id: string;
  teeth: number;
  cx: number;
  cy: number;
  pitchRadius: number;
  rootRadius: number;
  dir: 1 | -1;
  phaseRad: number;
  accent: boolean;
  path: string;
}

function buildSpurGearPath(teeth: number, moduleSize: number): string {
  const rp = (moduleSize * teeth) / 2;
  const ro = rp + 0.82 * moduleSize;
  const rr = rp - 1.02 * moduleSize;
  const step = (Math.PI * 2) / teeth;

  // Half-angles for root, pitch, and tip to create crisp involute-style trapezoidal teeth
  const halfRoot = step * 0.28;
  const halfTip = step * 0.16;

  const pts: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const center = i * step;
    const a1 = center - halfRoot;
    const a2 = center - halfTip;
    const a3 = center + halfTip;
    const a4 = center + halfRoot;
    const nextRoot = (i + 1) * step - halfRoot;

    const p1x = (rr * Math.cos(a1)).toFixed(2);
    const p1y = (rr * Math.sin(a1)).toFixed(2);
    const p2x = (ro * Math.cos(a2)).toFixed(2);
    const p2y = (ro * Math.sin(a2)).toFixed(2);
    const p3x = (ro * Math.cos(a3)).toFixed(2);
    const p3y = (ro * Math.sin(a3)).toFixed(2);
    const p4x = (rr * Math.cos(a4)).toFixed(2);
    const p4y = (rr * Math.sin(a4)).toFixed(2);
    const p5x = (rr * Math.cos(nextRoot)).toFixed(2);
    const p5y = (rr * Math.sin(nextRoot)).toFixed(2);

    if (i === 0) {
      pts.push(`M ${p1x} ${p1y}`);
    }
    pts.push(`L ${p2x} ${p2y}`);
    pts.push(`L ${p3x} ${p3y}`);
    pts.push(`L ${p4x} ${p4y}`);
    pts.push(`A ${rr.toFixed(2)} ${rr.toFixed(2)} 0 0 1 ${p5x} ${p5y}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

function createInterlockingGearTrain(): GearSpec[] {
  const defs: Array<{ teeth: number; angleDegFromPrev?: number; accent: boolean }> = [
    { teeth: 16, accent: true },
    { teeth: 12, angleDegFromPrev: -24, accent: false },
    { teeth: 10, angleDegFromPrev: 32, accent: false },
    { teeth: 14, angleDegFromPrev: -20, accent: false },
    { teeth: 8, angleDegFromPrev: 28, accent: true },
  ];

  const gears: GearSpec[] = [];

  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i];
    const rp = (GEAR_MODULE * def.teeth) / 2;
    const rr = rp - 1.02 * GEAR_MODULE;

    if (i === 0) {
      gears.push({
        id: `gear-${i}`,
        teeth: def.teeth,
        cx: 68,
        cy: 86,
        pitchRadius: rp,
        rootRadius: rr,
        dir: 1,
        phaseRad: 0,
        accent: def.accent,
        path: buildSpurGearPath(def.teeth, GEAR_MODULE),
      });
    } else {
      const prev = gears[i - 1];
      const phi = ((def.angleDegFromPrev ?? 0) * Math.PI) / 180;
      const dist = prev.pitchRadius + rp;
      const cx = prev.cx + dist * Math.cos(phi);
      const cy = prev.cy + dist * Math.sin(phi);
      const dir: 1 | -1 = prev.dir === 1 ? -1 : 1;

      // Exact meshing phase so prev tooth aligns into current gear valley at contact angle phi
      const phaseRad =
        phi + Math.PI + (prev.teeth / def.teeth) * (phi - prev.phaseRad) - Math.PI / def.teeth;

      gears.push({
        id: `gear-${i}`,
        teeth: def.teeth,
        cx,
        cy,
        pitchRadius: rp,
        rootRadius: rr,
        dir,
        phaseRad,
        accent: def.accent,
        path: buildSpurGearPath(def.teeth, GEAR_MODULE),
      });
    }
  }

  return gears;
}

const GEAR_TRAIN = createInterlockingGearTrain();

function getStatusLabel(progress: number): string {
  if (progress < 35) return 'Engaging gear train';
  if (progress < 85) return 'Calibrating kinematics';
  return 'System ready';
}

export function Preloader({ darkMode }: PreloaderProps) {
  const [mounted, setMounted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [progress, setProgress] = useState(0);
  const [driveRad, setDriveRad] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const rafIdRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const exitingRef = useRef(false);

  const startExit = () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    setProgress(100);
    setExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      setMounted(false);
    }, EXIT_DURATION_MS);
  };

  useEffect(() => {
    if (!mounted) return;

    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = Math.max(0, now - startTime);
      const t = Math.max(0, Math.min(elapsed / CALIBRATION_DURATION_MS, 1));
      const eased = 1 - Math.pow(1 - t, 2.2);
      const nextProgress = Math.max(0, Math.min(100, Math.round(eased * 100)));

      setProgress(nextProgress);
      // Drive tooth-phase continuously; each gear divides by its tooth count to stay meshed
      setDriveRad(eased * Math.PI * 10);

      if (t < 1) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        startExit();
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [mounted]);

  if (!mounted) return null;

  const formattedPercent = `${String(progress).padStart(2, '0')}%`;
  const statusLabel = getStatusLabel(progress);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading EIRA Academy, ${formattedPercent}`}
      onClick={startExit}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[var(--sc-canvas)] px-6 text-[var(--sc-ink)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        exiting ? 'pointer-events-none -translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="w-full max-w-sm space-y-6">
        {/* 5-Gear Interlocking Mechanical Drive Train */}
        <div className="rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)]/80 px-3 py-4">
          <svg
            viewBox="0 0 340 160"
            className="mx-auto h-32 w-full max-w-[320px] overflow-visible"
            aria-hidden="true"
          >
            {/* Subtle schematic baseline linking axle centers */}
            <polyline
              points={GEAR_TRAIN.map((g) => `${g.cx.toFixed(1)},${g.cy.toFixed(1)}`).join(' ')}
              fill="none"
              stroke="var(--sc-hairline-strong)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />

            {GEAR_TRAIN.map((gear) => {
              const angleRad = gear.phaseRad + gear.dir * (driveRad / gear.teeth);
              const angleDeg = (angleRad * 180) / Math.PI;
              const holeCount = gear.teeth >= 14 ? 5 : gear.teeth >= 10 ? 4 : 0;
              const holeOrbit = gear.rootRadius * 0.56;
              const holeR = gear.rootRadius * 0.16;

              return (
                <g key={gear.id} transform={`translate(${gear.cx.toFixed(2)} ${gear.cy.toFixed(2)})`}>
                  <g transform={`rotate(${angleDeg.toFixed(2)})`}>
                    <path
                      d={gear.path}
                      fill={gear.accent ? 'var(--sc-accent)' : 'var(--sc-raised)'}
                      fillOpacity={gear.accent ? 0.18 : 0.95}
                      stroke={gear.accent ? 'var(--sc-accent)' : 'var(--sc-ink-muted)'}
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    <circle
                      r={gear.pitchRadius}
                      fill="none"
                      stroke={gear.accent ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)'}
                      strokeOpacity={gear.accent ? 0.45 : 0.8}
                      strokeWidth="0.8"
                      strokeDasharray="2 3"
                    />
                    {holeCount > 0 &&
                      Array.from({ length: holeCount }).map((_, idx) => {
                        const a = (idx * Math.PI * 2) / holeCount;
                        return (
                          <circle
                            key={idx}
                            cx={(holeOrbit * Math.cos(a)).toFixed(2)}
                            cy={(holeOrbit * Math.sin(a)).toFixed(2)}
                            r={holeR.toFixed(2)}
                            fill="var(--sc-canvas)"
                            stroke={gear.accent ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)'}
                            strokeOpacity={gear.accent ? 0.5 : 0.9}
                            strokeWidth="1"
                          />
                        );
                      })}
                    <circle
                      r={Math.max(4.5, gear.rootRadius * 0.24).toFixed(2)}
                      fill="var(--sc-surface)"
                      stroke={gear.accent ? 'var(--sc-accent)' : 'var(--sc-ink-soft)'}
                      strokeWidth="1.4"
                    />
                  </g>
                  {/* Stationary center axle pin */}
                  <circle
                    r="2.4"
                    fill={gear.accent ? 'var(--sc-accent)' : 'var(--sc-ink-muted)'}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Brand & Readout */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            {!logoError ? (
              <img
                src={
                  darkMode
                    ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                    : 'https://eira.erovoutika.ph/eiralogo.png'
                }
                alt="EIRA Academy"
                onError={() => setLogoError(true)}
                className="h-7 w-auto object-contain"
              />
            ) : (
              <span className="font-display text-lg font-medium tracking-tight text-[var(--sc-ink)]">
                EIRA
              </span>
            )}
            <span className="font-mono text-xs font-medium text-[var(--sc-ink)] tabular-nums">
              {formattedPercent}
            </span>
          </div>

          <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--sc-hairline-strong)]">
            <div
              className="h-full w-full origin-left bg-[var(--sc-accent)]"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </div>

          <div className="flex items-center justify-between font-mono text-[11px] text-[var(--sc-ink-muted)]">
            <span>{statusLabel}</span>
            <span>Click to skip</span>
          </div>
        </div>
      </div>
    </div>
  );
}
