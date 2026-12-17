import { useEffect, useRef } from 'react';

const CONFETTI_COLORS = [
  '#F59E0B', // gold
  '#FBBF24', // amber
  '#10B981', // emerald
  '#38BDF8', // sky
  '#F05A1A', // erovoutika orange
  '#FFFFFF', // crisp white
];

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
}

/** Lightweight 60fps canvas confetti burst for 1st Place / Tournament Champion screens. */
export function ChampionConfetti() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const spawnBurst = (count: number, fromTop: boolean): ConfettiPiece[] => {
      const list: ConfettiPiece[] = [];
      for (let i = 0; i < count; i++) {
        const angle = fromTop
          ? Math.PI * 0.5 + (Math.random() - 0.5) * 1.1
          : -Math.PI * 0.5 + (Math.random() - 0.5) * 1.3;
        const speed = fromTop ? 90 + Math.random() * 190 : 320 + Math.random() * 440;
        list.push({
          x: fromTop ? Math.random() * width : width * (0.15 + Math.random() * 0.7),
          y: fromTop ? -12 - Math.random() * height * 0.35 : height * 0.78,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          w: 6 + Math.random() * 6,
          h: 4 + Math.random() * 5,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 9,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          alpha: 1,
        });
      }
      return list;
    };

    let pieces: ConfettiPiece[] = [...spawnBurst(90, false), ...spawnBurst(70, true)];
    let rafId = 0;
    let lastT = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.vy += 420 * dt;
        p.vx *= 0.992;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;

        if (elapsed > 4.5) {
          p.alpha = Math.max(0, p.alpha - dt * 0.45);
        }

        if (p.y > height + 30 || p.alpha <= 0.02) {
          if (elapsed < 4.5) {
            p.x = Math.random() * width;
            p.y = -15;
            p.vx = (Math.random() - 0.5) * 120;
            p.vy = 90 + Math.random() * 150;
            p.alpha = 1;
          } else {
            pieces.splice(i, 1);
            continue;
          }
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (pieces.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[75] h-full w-full"
    />
  );
}

/** Big non-blocking 10 -> 1 final countdown overlay when <= 10s remain in regulation play. */
export function FinalTenCountdown({
  seconds,
  compact = false,
}: {
  seconds: number;
  compact?: boolean;
}) {
  const n = Math.ceil(seconds);
  if (n < 1 || n > 10) return null;
  const isCritical = n <= 3;

  return (
    <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center">
      <div
        key={n}
        className={`flex flex-col items-center justify-center rounded-3xl border-2 px-6 py-2 text-center shadow-2xl backdrop-blur-[2px] ${
          isCritical
            ? 'animate-pulse border-rose-400/80 bg-rose-950/65 text-rose-200 shadow-rose-500/30'
            : 'border-amber-400/70 bg-slate-950/55 text-amber-200 shadow-amber-500/20'
        }`}
      >
        {!compact && (
          <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.26em] opacity-90">
            FINAL SECONDS
          </span>
        )}
        <span
          className={`font-display font-black leading-none drop-shadow-[0_4px_20px_rgba(0,0,0,0.7)] ${
            compact ? 'text-5xl sm:text-6xl' : 'text-7xl sm:text-8xl'
          } ${isCritical ? 'text-rose-300' : 'text-amber-300'}`}
        >
          {n}
        </span>
      </div>
    </div>
  );
}
