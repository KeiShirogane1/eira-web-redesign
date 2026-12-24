import { memo, useEffect, useRef } from 'react';
import { getArenaDimForMode } from '../physics';
import { resolveRobotHex, type MatchState } from '../types';
import { DOHYO_RADIUS, SHIKIRI_OFFSET_X, TAWARA_INNER_RADIUS } from '../../sumo-arena/types';

interface MiniPitchPreviewProps {
  getState: () => MatchState | undefined;
  active: boolean;
  gameType?: 'soccer' | 'sumo';
}

const CANVAS_W = 180;
const CANVAS_H = 96;
const PAD_X = 12;
const PAD_Y = 8;
const PITCH_W = CANVAS_W - PAD_X * 2;
const PITCH_H = CANVAS_H - PAD_Y * 2;

const staticBgCache = new Map<string, HTMLCanvasElement>();

function getStaticBackgroundCanvas(gameType: 'soccer' | 'sumo', active: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${gameType}|${active ? 1 : 0}`;
  const cached = staticBgCache.get(key);
  if (cached) return cached;

  const offscreen = document.createElement('canvas');
  offscreen.width = CANVAS_W;
  offscreen.height = CANVAS_H;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  if (gameType === 'sumo') {
    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;
    const outerR = Math.min(CANVAS_W, CANVAS_H) / 2 - 5;
    const innerR = outerR * (TAWARA_INNER_RADIUS / DOHYO_RADIUS);

    if (active) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + 2.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(cx, cy, innerR * 0.1, cx, cy, innerR);
    grad.addColorStop(0, '#191f2a');
    grad.addColorStop(1, '#0a0d13');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();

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
  } else {
    ctx.fillStyle = '#0c1c36';
    ctx.beginPath();
    ctx.roundRect(PAD_X, PAD_Y, PITCH_W, PITCH_H, 16);
    ctx.fill();

    ctx.strokeStyle = active ? 'rgba(56, 189, 248, 0.7)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(CANVAS_W / 2, PAD_Y);
    ctx.lineTo(CANVAS_W / 2, CANVAS_H - PAD_Y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(CANVAS_W / 2, CANVAS_H / 2, 13, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.fillRect(PAD_X - 5, CANVAS_H / 2 - 14, 5, 28);
    ctx.fillStyle = 'rgba(240, 90, 26, 0.55)';
    ctx.fillRect(CANVAS_W - PAD_X, CANVAS_H / 2 - 14, 5, 28);
  }

  staticBgCache.set(key, offscreen);
  return offscreen;
}

/**
 * Ultra-lightweight 2D Canvas mini-arena for the Management room cards (zero WebGL overhead).
 * Uses React.memo, IntersectionObserver off-screen pausing, visibility pausing, cached static backgrounds,
 * and rAF throttling (~30fps active / ~20fps background).
 */
function MiniPitchPreviewInner({ getState, active, gameType = 'soccer' }: MiniPitchPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgCanvas = getStaticBackgroundCanvas(gameType, active);
    const minIntervalMs = active ? 33 : 50;
    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;
    const outerR = Math.min(CANVAS_W, CANVAS_H) / 2 - 5;
    const innerR = outerR * (TAWARA_INNER_RADIUS / DOHYO_RADIUS);

    let lastSig = '';
    let lastDrawAt = 0;
    let isVisible = true;
    let rafId: number | null = null;
    let disposed = false;

    const draw = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const state = getStateRef.current();
      let sig: string;
      if (state) {
        sig = `${gameType}|${state.phase}|${state.mode}|${Math.round(state.ball.x * 40)},${Math.round(state.ball.z * 40)}`;
        for (let i = 0; i < state.robots.length; i++) {
          const r = state.robots[i];
          if (r.hidden) continue;
          sig += `|${Math.round(r.x * 40)},${Math.round(r.z * 40)},${Math.round(r.heading * 20)},${r.isReady ? 1 : 0},${r.color},${r.armColor ?? ''}`;
        }
      } else {
        sig = `${gameType}|empty`;
      }
      if (sig === lastSig) return;
      lastSig = sig;

      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      if (bgCanvas) {
        ctx.drawImage(bgCanvas, 0, 0);
      }

      if (!state) return;

      if (gameType === 'sumo') {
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

        const invDohyoR = outerR / DOHYO_RADIUS;
        for (let i = 0; i < state.robots.length; i++) {
          const r = state.robots[i];
          if (r.hidden) continue;
          const rx = cx + r.x * invDohyoR;
          const rz = cy + r.z * invDohyoR;
          ctx.fillStyle = resolveRobotHex(r.color);
          ctx.beginPath();
          ctx.arc(rx, rz, 5.4, 0, Math.PI * 2);
          ctx.fill();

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

      const dim = getArenaDimForMode(state.mode);
      const scaleX = PITCH_W / dim.pitchLength;
      const scaleZ = PITCH_H / dim.pitchWidth;

      if (state.phase === 'READY' || state.phase === 'COUNTDOWN') {
        ctx.save();
        ctx.strokeStyle = state.phase === 'COUNTDOWN' ? '#38bdf8' : '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, PAD_Y + 1);
        ctx.lineTo(cx, CANVAS_H - PAD_Y - 1);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < state.robots.length; i++) {
        const r = state.robots[i];
        if (r.hidden) continue;
        const rx = PAD_X + (r.x + dim.pitchHalfX) * scaleX;
        const rz = PAD_Y + (r.z + dim.pitchHalfZ) * scaleZ;
        ctx.fillStyle = resolveRobotHex(r.color);
        ctx.beginPath();
        ctx.arc(rx, rz, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = resolveRobotHex(r.armColor);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx, rz);
        ctx.lineTo(rx + Math.cos(r.heading) * 6.5, rz - Math.sin(r.heading) * 6.5);
        ctx.stroke();

        if (state.phase === 'READY' && r.isReady) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rx, rz, 7.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(
        PAD_X + (state.ball.x + dim.pitchHalfX) * scaleX,
        PAD_Y + (state.ball.z + dim.pitchHalfZ) * scaleZ,
        3.3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      rafId = null;
      if (disposed || !isVisible || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      if (now - lastDrawAt >= minIntervalMs) {
        lastDrawAt = now;
        draw();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = (drawImmediately: boolean) => {
      if (disposed || !isVisible || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      if (drawImmediately) {
        lastDrawAt = performance.now();
        draw();
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          const nextVisible = Boolean(entry?.isIntersecting);
          if (nextVisible === isVisible) return;
          isVisible = nextVisible;
          if (isVisible) {
            startLoop(true);
          } else {
            stopLoop();
          }
        },
        { rootMargin: '60px' },
      );
      observer.observe(canvas);
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else if (isVisible) {
        startLoop(true);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    startLoop(true);

    return () => {
      disposed = true;
      stopLoop();
      observer?.disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [active, gameType]);

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_W}
      height={CANVAS_H}
      className="h-20 w-full rounded-lg bg-slate-950/80 object-contain"
    />
  );
}

export const MiniPitchPreview = memo(
  MiniPitchPreviewInner,
  (prev, next) => prev.active === next.active && prev.gameType === next.gameType,
);
