import { useEffect, useRef, useState } from 'react';

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], input, select, textarea, label, [data-cursor="interactive"]';

const TRAIL_COUNT = 7;

export function RoboticCursor() {
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: fine) and (hover: hover)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const reticleRef = useRef<SVGGElement | null>(null);
  const reticleFlashRef = useRef<SVGCircleElement | null>(null);
  const upperJawRef = useRef<SVGGElement | null>(null);
  const lowerJawRef = useRef<SVGGElement | null>(null);
  const trailDotRefs = useRef<(SVGCircleElement | null)[]>([]);

  useEffect(() => {
    const finePointerMq = window.matchMedia('(pointer: fine) and (hover: hover)');
    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

    const canEnable = () => finePointerMq.matches && !reducedMotionMq.matches;
    if (!canEnable()) {
      setEnabled(false);
      document.documentElement.classList.remove('eira-custom-cursor');
      return;
    }

    setEnabled(true);

    const state = {
      visible: false,
      x: -100,
      y: -100,
      prevX: -100,
      prevY: -100,
      speed: 0,
      bankDeg: 0,
      hovering: false,
      pressed: false,
      jawAngle: 18,
      reticleDeg: 0,
      reticleScale: 1,
      flashAlpha: 0,
      trail: Array.from({ length: TRAIL_COUNT }, () => ({ x: -100, y: -100 })),
    };

    let rafId = 0;
    let lastTime = performance.now();
    let lastHoverTarget: EventTarget | null = null;
    let lastRenderedX = -999;
    let lastRenderedY = -999;
    let lastRenderedBank = -999;
    let lastRenderedJaw = -999;
    let flashVisible = false;
    let trailVisible = false;

    const startLoop = () => {
      if (rafId || document.hidden || !state.visible) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const setVisible = (next: boolean) => {
      state.visible = next;
      if (cursorRef.current) {
        cursorRef.current.style.opacity = next ? '1' : '0';
      }
      if (!next) {
        stopLoop();
        if (trailVisible) {
          trailVisible = false;
          for (let i = 0; i < TRAIL_COUNT; i++) {
            const dot = trailDotRefs.current[i];
            if (dot) dot.setAttribute('fill-opacity', '0');
          }
        }
      } else {
        startLoop();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;

      if (!document.documentElement.classList.contains('eira-custom-cursor')) {
        document.documentElement.classList.add('eira-custom-cursor');
      }

      if (!state.visible) {
        state.x = e.clientX;
        state.y = e.clientY;
        state.prevX = e.clientX;
        state.prevY = e.clientY;
        for (let i = 0; i < TRAIL_COUNT; i++) {
          state.trail[i].x = e.clientX + 18;
          state.trail[i].y = e.clientY + 18;
        }
        setVisible(true);
      } else {
        state.x = e.clientX;
        state.y = e.clientY;
        startLoop();
      }

      if (e.target !== lastHoverTarget) {
        lastHoverTarget = e.target;
        const target = e.target as Element | null;
        const isInteractive = Boolean(target && target.closest(INTERACTIVE_SELECTOR));
        if (state.hovering !== isInteractive) {
          state.hovering = isInteractive;
          if (rootRef.current) {
            rootRef.current.setAttribute('data-cursor-hover', isInteractive ? 'true' : 'false');
          }
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      state.pressed = true;
      state.flashAlpha = 1;
      if (rootRef.current) {
        rootRef.current.setAttribute('data-cursor-pressed', 'true');
      }
      startLoop();
    };

    const handlePointerUp = () => {
      state.pressed = false;
      if (rootRef.current) {
        rootRef.current.setAttribute('data-cursor-pressed', 'false');
      }
    };

    const handlePointerLeave = () => {
      lastHoverTarget = null;
      setVisible(false);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else if (state.visible) {
        startLoop();
      }
    };

    const handleMediaChange = () => {
      if (!canEnable()) {
        document.documentElement.classList.remove('eira-custom-cursor');
        setEnabled(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    window.addEventListener('blur', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    finePointerMq.addEventListener('change', handleMediaChange);
    reducedMotionMq.addEventListener('change', handleMediaChange);

    const tick = (now: number) => {
      rafId = 0;
      if (!state.visible || document.hidden) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (cursorRef.current) {
        if (cursorRef.current.style.opacity !== '1') {
          cursorRef.current.style.opacity = '1';
        }
        const vx = state.x - state.prevX;
        const vy = state.y - state.prevY;
        state.prevX = state.x;
        state.prevY = state.y;

        const instSpeed = Math.hypot(vx, vy);
        state.speed += (instSpeed - state.speed) * Math.min(1, dt * 14);
        if (state.speed < 0.05 && instSpeed === 0) state.speed = 0;

        // Subtle mechanical velocity banking (±7 deg)
        const desiredBank = Math.max(-7, Math.min(7, vx * 0.35));
        state.bankDeg += (desiredBank - state.bankDeg) * Math.min(1, dt * 16);
        if (Math.abs(state.bankDeg) < 0.02 && desiredBank === 0) state.bankDeg = 0;

        // Exact hotspot alignment at (clientX, clientY) — skip style write when stationary
        if (
          Math.abs(state.x - lastRenderedX) > 0.05 ||
          Math.abs(state.y - lastRenderedY) > 0.05 ||
          Math.abs(state.bankDeg - lastRenderedBank) > 0.02
        ) {
          lastRenderedX = state.x;
          lastRenderedY = state.y;
          lastRenderedBank = state.bankDeg;
          cursorRef.current.style.transform = `translate3d(${state.x.toFixed(1)}px, ${state.y.toFixed(1)}px, 0) rotate(${state.bankDeg.toFixed(2)}deg)`;
        }

        // Interactive claw kinematics: idle 18 deg, hover 10 deg, pressed 0 deg (clamped)
        const targetJaw = state.pressed ? 0 : state.hovering ? 10 : 18;
        state.jawAngle += (targetJaw - state.jawAngle) * Math.min(1, dt * 22);
        if (Math.abs(targetJaw - state.jawAngle) < 0.05) state.jawAngle = targetJaw;

        if (Math.abs(state.jawAngle - lastRenderedJaw) > 0.02) {
          lastRenderedJaw = state.jawAngle;
          if (upperJawRef.current) {
            upperJawRef.current.setAttribute(
              'transform',
              `translate(9 9) rotate(${(-state.jawAngle).toFixed(2)})`,
            );
          }
          if (lowerJawRef.current) {
            lowerJawRef.current.setAttribute(
              'transform',
              `translate(9 9) rotate(${state.jawAngle.toFixed(2)})`,
            );
          }
        }

        // Cyan HUD reticle rotation & hover tightening
        state.reticleDeg = (state.reticleDeg + dt * (state.hovering ? 72 : 28)) % 360;
        const targetScale = state.pressed ? 0.72 : state.hovering ? 0.84 : 1;
        state.reticleScale += (targetScale - state.reticleScale) * Math.min(1, dt * 18);

        if (reticleRef.current) {
          reticleRef.current.setAttribute(
            'transform',
            `rotate(${state.reticleDeg.toFixed(1)}) scale(${state.reticleScale.toFixed(3)})`,
          );
        }

        // Click flash pulse (only mutate SVG when active or clearing once)
        if (state.flashAlpha > 0.01) {
          state.flashAlpha = Math.max(0, state.flashAlpha - dt * 5.5);
          flashVisible = true;
          if (reticleFlashRef.current) {
            reticleFlashRef.current.setAttribute('stroke-opacity', state.flashAlpha.toFixed(2));
            reticleFlashRef.current.setAttribute('r', (7 + (1 - state.flashAlpha) * 9).toFixed(1));
          }
        } else if (flashVisible) {
          state.flashAlpha = 0;
          flashVisible = false;
          if (reticleFlashRef.current) {
            reticleFlashRef.current.setAttribute('stroke-opacity', '0');
          }
        }

        // Subtle cyan energy trail streaming from wrist joint when moving fast
        const speedFactor = Math.min(1, Math.max(0, (state.speed - 1.5) / 14));
        if (speedFactor > 0.002) {
          trailVisible = true;
          const wristX = state.x + 22;
          const wristY = state.y + 22;
          state.trail[0].x += (wristX - state.trail[0].x) * Math.min(1, dt * 26);
          state.trail[0].y += (wristY - state.trail[0].y) * Math.min(1, dt * 26);
          for (let i = 1; i < TRAIL_COUNT; i++) {
            state.trail[i].x += (state.trail[i - 1].x - state.trail[i].x) * Math.min(1, dt * 22);
            state.trail[i].y += (state.trail[i - 1].y - state.trail[i].y) * Math.min(1, dt * 22);
          }

          for (let i = 0; i < TRAIL_COUNT; i++) {
            const dot = trailDotRefs.current[i];
            if (!dot) continue;
            const p = state.trail[i];
            const falloff = (1 - i / TRAIL_COUNT) * 0.65 * speedFactor;
            dot.setAttribute('cx', p.x.toFixed(1));
            dot.setAttribute('cy', p.y.toFixed(1));
            dot.setAttribute('fill-opacity', falloff.toFixed(3));
          }
        } else if (trailVisible) {
          trailVisible = false;
          for (let i = 0; i < TRAIL_COUNT; i++) {
            const dot = trailDotRefs.current[i];
            if (dot) dot.setAttribute('fill-opacity', '0');
            state.trail[i].x = state.x + 22;
            state.trail[i].y = state.y + 22;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    return () => {
      stopLoop();
      document.documentElement.classList.remove('eira-custom-cursor');
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      finePointerMq.removeEventListener('change', handleMediaChange);
      reducedMotionMq.removeEventListener('change', handleMediaChange);
    };
  }, []);

  if (!enabled) return null;

  return (
    <div
      ref={rootRef}
      data-robotic-cursor="true"
      data-cursor-hover="false"
      data-cursor-pressed="false"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {/* Subtle cyan trailing energy particles */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        {Array.from({ length: TRAIL_COUNT }, (_, idx) => (
          <circle
            key={idx}
            ref={(el) => {
              trailDotRefs.current[idx] = el;
            }}
            cx="-100"
            cy="-100"
            r={(2.6 - idx * 0.28).toFixed(2)}
            fill="#22d3ee"
            fillOpacity="0"
          />
        ))}
      </svg>

      {/* 6-Axis Mechanical Robotic Claw Cursor (Hotspot at exact 0,0 -> 14px,14px inside 60x60 box) */}
      <div
        ref={cursorRef}
        style={{
          opacity: 0,
          marginLeft: '-14px',
          marginTop: '-14px',
          transformOrigin: '14px 14px',
          transform: 'translate3d(-100px, -100px, 0)',
          transition: 'opacity 140ms ease-out',
        }}
        className="pointer-events-none absolute left-0 top-0 h-[60px] w-[60px] will-change-transform"
      >
        <svg
          width="60"
          height="60"
          viewBox="-14 -14 60 60"
          className="block"
          style={{
            filter: 'drop-shadow(0 2px 4px rgba(9, 12, 18, 0.55))',
          }}
        >
          <defs>
            <linearGradient id="eira-claw-metal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#cbd5e1" />
              <stop offset="50%" stopColor="#64748b" />
              <stop offset="100%" stopColor="#1e293b" />
            </linearGradient>
            <linearGradient id="eira-claw-steel" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>

          {/* Cyan HUD Targeting Reticle centered at exact hotspot (0, 0) */}
          <g ref={reticleRef}>
            <circle
              cx="0"
              cy="0"
              r="9.5"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="1.2"
              strokeDasharray="4 3"
              strokeOpacity="0.9"
            />
            <polygon
              points="0,-11.5 10,-5.8 10,5.8 0,11.5 -10,5.8 -10,-5.8"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="0.85"
              strokeOpacity="0.45"
            />
            <line x1="-12.5" y1="0" x2="-8" y2="0" stroke="#22d3ee" strokeWidth="1.2" />
            <line x1="8" y1="0" x2="12.5" y2="0" stroke="#22d3ee" strokeWidth="1.2" />
            <line x1="0" y1="-12.5" x2="0" y2="-8" stroke="#22d3ee" strokeWidth="1.2" />
            <line x1="0" y1="8" x2="0" y2="12.5" stroke="#22d3ee" strokeWidth="1.2" />
          </g>

          {/* Click flash ring */}
          <circle
            ref={reticleFlashRef}
            cx="0"
            cy="0"
            r="7"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeOpacity="0"
          />

          {/* Exact hotspot pinpoint */}
          <circle cx="0" cy="0" r="1.4" fill="#22d3ee" />

          {/* Copper/Orange (#F05A1A) Hydraulic Cables running along the arm */}
          <path
            d="M 14 9 Q 22 10 27 18 Q 33 24 38 33"
            fill="none"
            stroke="#f05a1a"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M 9 14 Q 11 22 19 27 Q 25 33 34 38"
            fill="none"
            stroke="#f05a1a"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />

          {/* Upper Shoulder Link (24,24 -> 39,39) */}
          <path
            d="M 22 26 L 26 22 L 41 37 L 37 41 Z"
            fill="url(#eira-claw-metal)"
            stroke="#0f172a"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />

          {/* Forearm Link (10,10 -> 24,24) */}
          <path
            d="M 8 12 L 12 8 L 26 22 L 22 26 Z"
            fill="url(#eira-claw-steel)"
            stroke="#0f172a"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />

          {/* Elbow Harmonic-Drive Servo Joint at (24, 24) */}
          <circle cx="24" cy="24" r="5.2" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="24" cy="24" r="3" fill="#475569" stroke="#f05a1a" strokeWidth="1.1" />
          <circle cx="24" cy="24" r="1.2" fill="#22d3ee" />

          {/* Base Shoulder Joint at (38, 38) */}
          <circle cx="38" cy="38" r="4.2" fill="#1e293b" stroke="#0f172a" strokeWidth="1.1" />
          <circle cx="38" cy="38" r="1.8" fill="#f05a1a" />

          {/* Articulated Upper Pincer Jaw pivoting at (9, 9) toward (0, 0) */}
          <g ref={upperJawRef} transform="translate(9 9) rotate(-18)">
            <path
              d="M 0 0 L -2 -6.5 L -9.5 -7.5 L -8.5 -4.5 L -3.5 -3.5 L -1.5 0 Z"
              fill="url(#eira-claw-steel)"
              stroke="#0f172a"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <line x1="-9.5" y1="-7.5" x2="-6.5" y2="-4.8" stroke="#22d3ee" strokeWidth="1.2" strokeLinecap="round" />
          </g>

          {/* Articulated Lower Pincer Jaw pivoting at (9, 9) toward (0, 0) */}
          <g ref={lowerJawRef} transform="translate(9 9) rotate(18)">
            <path
              d="M 0 0 L -6.5 -2 L -7.5 -9.5 L -4.5 -8.5 L -3.5 -3.5 L 0 -1.5 Z"
              fill="url(#eira-claw-steel)"
              stroke="#0f172a"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <line x1="-7.5" y1="-9.5" x2="-4.8" y2="-6.5" stroke="#22d3ee" strokeWidth="1.2" strokeLinecap="round" />
          </g>

          {/* Wrist Rotary Servo Joint at (9, 9) */}
          <circle cx="9" cy="9" r="4.4" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="9" cy="9" r="2.2" fill="#f05a1a" />
          <circle cx="9" cy="9" r="0.9" fill="#ffffff" />
        </svg>
      </div>
    </div>
  );
}
