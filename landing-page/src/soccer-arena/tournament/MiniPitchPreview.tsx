import { useEffect, useRef } from 'react';
import { getArenaDimForMode } from '../physics';
import { resolveRobotHex, type MatchState } from '../types';
import { DOHYO_RADIUS, SHIKIRI_OFFSET_X, TAWARA_INNER_RADIUS } from '../../sumo-arena/types';

interface MiniPitchPreviewProps {
  getState: () => MatchState | undefined;
  active: boolean;
  gameType?: 'soccer' | 'sumo';
}

/**
 * Ultra-lightweight 2D Canvas mini-arena for the Management room cards (~15fps, zero WebGL overhead).
 * Renders a rectangular Soccer pitch for E-Robot Soccer or a circular Tawara Dohyo for E-Sumo.
 */
export function MiniPitchPreview({ getState, active, gameType = 'soccer' }: MiniPitchPreviewProps) {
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
        ? `${gameType}|${state.phase}|${state.mode}|${Math.round(state.ball.x * 40)},${Math.round(state.ball.z * 40)}|` +
          state.robots
            .map((r) => (r.hidden ? '' : `${Math.round(r.x * 40)},${Math.round(r.z * 40)},${Math.round(r.heading * 20)},${r.isReady ? 1 : 0},${r.color},${r.armColor ?? ''}`))
            .join(';')
        : `${gameType}|empty`;
      if (sig === lastSig) return;
      lastSig = sig;
      ctx.clearRect(0, 0, w, h);

      if (gameType === 'sumo') {
        const cx = w / 2;
        const cy = h / 2;
        const outerR = Math.min(w, h) / 2 - 5;
        const innerR = outerR * (TAWARA_INNER_RADIUS / DOHYO_RADIUS);
        const mapSumoX = (x: number) => cx + (x / DOHYO_RADIUS) * outerR;
        const mapSumoZ = (z: number) => cy + (z / DOHYO_RADIUS) * outerR;

        // Subtle outer studio ring highlight
        if (active) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, outerR + 2.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Crisp white outer Tawara ring
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.fill();

        // Matte-black competition Dohyo inner floor
        const grad = ctx.createRadialGradient(cx, cy, innerR * 0.1, cx, cy, innerR);
        grad.addColorStop(0, '#191f2a');
        grad.addColorStop(1, '#0a0d13');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
        ctx.fill();

        // Official parallel Shikiri starting lines
        const shikiriPx = (SHIKIRI_OFFSET_X / DOHYO_RADIUS) * outerR;
        const lineHalfH = outerR * 0.22;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - shikiriPx, cy - lineHalfH);
        ctx.lineTo(cx - shikiriPx, cy + lineHalfH);
        ctx.moveTo(cx + shikiriPx, cy - lineHalfH);
        ctx.lineTo(cx + shikiriPx, cy + lineHalfH);
        ctx.stroke();

        if (!state) return;

        // Pre-round / Positioning center divider
        if (state.phase === 'READY' || state.phase === 'COUNTDOWN') {
          ctx.save();
          ctx.strokeStyle = state.phase === 'COUNTDOWN' ? '#38bdf8' : '#fbbf24';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(cx, cy - innerR + 1);
          ctx.lineTo(cx, cy + innerR - 1);
          ctx.stroke();
          ctx.restore();
        }

        // SumoBots (no soccer ball, no goals)
        for (const r of state.robots) {
          if (r.hidden) continue;
          const rx = mapSumoX(r.x);
          const rz = mapSumoZ(r.z);
          ctx.fillStyle = resolveRobotHex(r.color);
          ctx.beginPath();
          ctx.arc(rx, rz, 5.4, 0, Math.PI * 2);
          ctx.fill();

          // Front steel plow / blade direction tick (Sumo yaw: +PI/2 faces +X, -PI/2 faces -X)
          const fx = Math.sin(r.heading);
          const fz = Math.cos(r.heading);
          ctx.strokeStyle = resolveRobotHex(r.armColor ?? '#e2e8f0');
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(rx + fx * 3.5 - fz * 4.5, rz + fz * 3.5 + fx * 4.5);
          ctx.lineTo(rx + fx * 3.5 + fz * 4.5, rz + fz * 3.5 - fx * 4.5);
          ctx.stroke();

          if (state.phase === 'READY' && r.isReady) {
            ctx.strokeStyle = '#34d399';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(rx, rz, 7.6, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        return;
      }

      const dim = getArenaDimForMode(state?.mode);
      const mapX = (x: number) => padX + ((x + dim.pitchHalfX) / dim.pitchLength) * pitchW;
      const mapZ = (z: number) => padY + ((z + dim.pitchHalfZ) / dim.pitchWidth) * pitchH;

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
  }, [active, gameType, getState]);

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={96}
      className="h-20 w-full rounded-lg bg-slate-950/80 object-contain"
    />
  );
}
