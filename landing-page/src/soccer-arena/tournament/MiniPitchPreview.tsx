import { useEffect, useRef } from 'react';
import { getArenaDimForMode } from '../physics';
import { resolveRobotHex, type MatchState } from '../types';

interface MiniPitchPreviewProps {
  getState: () => MatchState | undefined;
  active: boolean;
}

/**
 * Ultra-lightweight 2D Canvas mini-pitch for the 6 Management room cards (~15fps, zero WebGL overhead).
 */
export function MiniPitchPreview({ getState, active }: MiniPitchPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const padX = 12;
    const padY = 8;
    const pitchW = w - padX * 2;
    const pitchH = h - padY * 2;

    let lastSig = '';
    const draw = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const state = getState();
      const sig = state
        ? `${state.phase}|${state.mode}|${Math.round(state.ball.x * 40)},${Math.round(state.ball.z * 40)}|` +
          state.robots
            .map((r) => (r.hidden ? '' : `${Math.round(r.x * 40)},${Math.round(r.z * 40)},${Math.round(r.heading * 20)},${r.isReady ? 1 : 0}`))
            .join(';')
        : 'empty';
      if (sig === lastSig) return;
      lastSig = sig;
      const dim = getArenaDimForMode(state?.mode);
      const mapX = (x: number) => padX + ((x + dim.pitchHalfX) / dim.pitchLength) * pitchW;
      const mapZ = (z: number) => padY + ((z + dim.pitchHalfZ) / dim.pitchWidth) * pitchH;
      ctx.clearRect(0, 0, w, h);

      // Stadium dark blue floor
      ctx.fillStyle = '#0c1c36';
      ctx.beginPath();
      ctx.roundRect(padX, padY, pitchW, pitchH, 16);
      ctx.fill();

      ctx.strokeStyle = active ? 'rgba(56, 189, 248, 0.7)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Center line & circle
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, padY);
      ctx.lineTo(w / 2, h - padY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 13, 0, Math.PI * 2);
      ctx.stroke();

      // Left & Right goals
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(padX - 5, h / 2 - 14, 5, 28);
      ctx.fillStyle = 'rgba(240, 90, 26, 0.55)';
      ctx.fillRect(w - padX, h / 2 - 14, 5, 28);

      if (!state) return;

      // Glowing pre-match Center Barrier along x = 0 until kickoff!
      if (state.phase === 'READY' || state.phase === 'COUNTDOWN') {
        ctx.save();
        ctx.strokeStyle = state.phase === 'COUNTDOWN' ? '#38bdf8' : '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(w / 2, padY + 1);
        ctx.lineTo(w / 2, h - padY - 1);
        ctx.stroke();
        ctx.restore();
      }

      // Robots (skip hidden TBD-side robots in Waiting Area)
      for (const r of state.robots) {
        if (r.hidden) continue;
        const rx = mapX(r.x);
        const rz = mapZ(r.z);
        ctx.fillStyle = resolveRobotHex(r.color);
        ctx.beginPath();
        ctx.arc(rx, rz, 5.2, 0, Math.PI * 2);
        ctx.fill();

        // Heading tick
        ctx.strokeStyle = resolveRobotHex(r.armColor);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx, rz);
        ctx.lineTo(rx + Math.cos(r.heading) * 6.5, rz - Math.sin(r.heading) * 6.5);
        ctx.stroke();

        // Emerald ready ring
        if (state.phase === 'READY' && r.isReady) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rx, rz, 7.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Ball
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mapX(state.ball.x), mapZ(state.ball.z), 3.3, 0, Math.PI * 2);
      ctx.fill();
    };

    draw();
    const timer = window.setInterval(draw, 65); // ~15fps ultra-low CPU
    return () => window.clearInterval(timer);
  }, [active, getState]);

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={96}
      className="h-20 w-full rounded-lg bg-slate-950/80 object-contain"
    />
  );
}
