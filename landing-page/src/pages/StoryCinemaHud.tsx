import { useEffect, useRef } from 'react';
import {
  STORY_CHAPTERS,
  type StoryChapterMeta,
  type StoryColorGrade,
} from './storyTimeline';

export interface StoryCinemaHudProps {
  /** Smooth 0..1 hyperframe scroll progress */
  scrollP: number;
  /** Currently active chapter metadata from getActiveStoryChapter(scrollP) */
  activeChapter: StoryChapterMeta;
  /** Active continuous film-LUT color grade from sampleStoryColorGrade(scrollP) */
  colorGrade: StoryColorGrade;
  /** True when user enables prefers-reduced-motion */
  prefersReducedMotion: boolean;
  /** True on mobile viewports (<768px) */
  isMobile?: boolean;
}

const SEAM_HALF_WINDOW = 0.012;
const SERVO_TICKS = Array.from({ length: 36 }, (_, i) => i * 10);
const CALIPER_TICKS = Array.from({ length: 41 }, (_, i) => i);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Bilateral foreground cinema HUD overlay for YansheeAvelonStory.
 *
 * Guardrails:
 *   - GPU-only compositor transforms & opacity; zero React setState on scroll or pointer.
 *   - Decorative layers are strictly pointer-events-none + aria-hidden, clipped inside 100svh (0px overflow 320px..1920px+).
 *   - Optical gimbal brackets (Ch 03 & Ch 13) drive nested SVG `<g>` joints ONLY via native SVG
 *     `transform="rotate(...)"` attributes — never CSS `style.transform` — so pins stay 100% welded.
 *   - Zero violet/lavender; strict WCAG AA+ contrast via `colorGrade.accentTextHex`.
 */
export function StoryCinemaHud({
  scrollP,
  activeChapter,
  colorGrade,
  prefersReducedMotion,
  isMobile = false,
}: StoryCinemaHudProps) {
  const isLight = colorGrade.isLight;
  const gimbalsActive = !isMobile && (activeChapter.index === 2 || activeChapter.index === 12);

  // Refs for native-SVG optical gimbal bracket joints (Ch 03 Architecture & Ch 13 6-Model Studio)
  const leftBaseRef = useRef<SVGGElement>(null);
  const leftArmRef = useRef<SVGGElement>(null);
  const leftHeadRef = useRef<SVGGElement>(null);
  const rightBaseRef = useRef<SVGGElement>(null);
  const rightArmRef = useRef<SVGGElement>(null);
  const rightHeadRef = useRef<SVGGElement>(null);

  // Passive pointer-driven rAF kinematics for Ch 03 & Ch 13 optical gimbals (zero setState, auto-stops off-chapter)
  useEffect(() => {
    const resetJoints = () => {
      leftBaseRef.current?.setAttribute('transform', 'rotate(0)');
      leftArmRef.current?.setAttribute('transform', 'rotate(0)');
      leftHeadRef.current?.setAttribute('transform', 'rotate(0)');
      rightBaseRef.current?.setAttribute('transform', 'rotate(0)');
      rightArmRef.current?.setAttribute('transform', 'rotate(0)');
      rightHeadRef.current?.setAttribute('transform', 'rotate(0)');
    };

    if (!gimbalsActive || prefersReducedMotion) {
      resetJoints();
      return;
    }

    let targetNx = 0;
    let targetNy = 0;
    let curNx = 0;
    let curNy = 0;
    let rafId = 0;
    let lastTs = performance.now();

    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      targetNx = clamp((e.clientX / w) * 2 - 1, -1, 1);
      targetNy = clamp((e.clientY / h) * 2 - 1, -1, 1);
    };

    const onPointerLeave = () => {
      targetNx = 0;
      targetNy = 0;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (!document.hidden) {
        const alpha = 1 - Math.exp(-8.5 * dt);
        curNx += (targetNx - curNx) * alpha;
        curNy += (targetNy - curNy) * alpha;

        // Left corner gimbal tracks cursor smoothly with damped mechanical limits
        const lBaseDeg = clamp(curNy * 14 - curNx * 9, -18, 22);
        const lArmDeg = clamp(curNy * 16 + curNx * 14, -24, 24);
        const lHeadDeg = clamp(-lBaseDeg - lArmDeg + curNx * 22 + curNy * 18, -42, 42);

        // Right corner gimbal mirrors naturally toward cursor
        const rBaseDeg = clamp(-curNy * 14 - curNx * 9, -22, 18);
        const rArmDeg = clamp(-curNy * 16 + curNx * 14, -24, 24);
        const rHeadDeg = clamp(-rBaseDeg - rArmDeg + curNx * 22 - curNy * 18, -42, 42);

        leftBaseRef.current?.setAttribute('transform', `rotate(${lBaseDeg.toFixed(2)})`);
        leftArmRef.current?.setAttribute('transform', `rotate(${lArmDeg.toFixed(2)})`);
        leftHeadRef.current?.setAttribute('transform', `rotate(${lHeadDeg.toFixed(2)})`);

        rightBaseRef.current?.setAttribute('transform', `rotate(${rBaseDeg.toFixed(2)})`);
        rightArmRef.current?.setAttribute('transform', `rotate(${rArmDeg.toFixed(2)})`);
        rightHeadRef.current?.setAttribute('transform', `rotate(${rHeadDeg.toFixed(2)})`);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', onPointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [gimbalsActive, prefersReducedMotion]);

  // Surface tokens with strict WCAG AA+ contrast in both light and dark worlds
  const inkPrimary = isLight ? '#07162E' : '#F8FAFC';
  const inkSecondary = isLight ? '#334155' : '#CBD5E1';
  const inkMuted = isLight ? '#475569' : '#94A3B8';
  const hairline = isLight ? 'rgba(7, 22, 46, 0.16)' : 'rgba(248, 250, 252, 0.18)';
  const softStroke = isLight ? 'rgba(7, 22, 46, 0.24)' : 'rgba(248, 250, 252, 0.28)';
  const cardBg = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(6, 19, 41, 0.84)';
  const gimbalMetal = isLight ? '#0F2547' : '#E2E8F0';
  const gimbalSubMetal = isLight ? '#334155' : '#94A3B8';

  // Left plane: cleanly attenuate optical ring during Ch 01/02/03 where left-column copy exists
  const hasLeftColumnCopy = activeChapter.index <= 2;
  const ringOpacity = hasLeftColumnCopy ? 0.24 : 0.78;
  const ringRotationDeg = prefersReducedMotion ? 0 : scrollP * 360;
  const innerArcRotationDeg = prefersReducedMotion ? 0 : -scrollP * 240;

  // Compact Active Platform Credit Card: hidden on Ch 01 Hero, Ch 02 Mission, Ch 12 Impact, Ch 13 Bento
  const creditWindowOpacity =
    smoothstep(0.108, 0.118, scrollP) * (1 - smoothstep(0.904, 0.914, scrollP));
  const showCreditCard =
    activeChapter.index >= 2 && activeChapter.index <= 10 && creditWindowOpacity > 0.02;

  // Right plane cinema frame counter (FR 001 / 999) + sliding CAD caliper ticks
  const frameNum = Math.min(999, Math.max(1, Math.round(scrollP * 998) + 1));
  const frameLabel = `FR ${String(frameNum).padStart(3, '0')} / 999`;
  const caliperShiftPx = prefersReducedMotion ? 0 : (0.5 - scrollP) * 140;
  const navCollapsed = scrollP >= 0.028;

  // Theatrical Chapter Seam Pulse (|scrollP - chapter.startP| < 0.012 on seams 1..12)
  let nearestSeamIdx = -1;
  let nearestSeamDist = Infinity;
  for (let i = 1; i < STORY_CHAPTERS.length; i++) {
    const dist = Math.abs(scrollP - STORY_CHAPTERS[i].startP);
    if (dist < nearestSeamDist) {
      nearestSeamDist = dist;
      nearestSeamIdx = i;
    }
  }
  const seamActive = !prefersReducedMotion && nearestSeamIdx > 0 && nearestSeamDist < SEAM_HALF_WINDOW;
  const seamNorm = seamActive ? 1 - nearestSeamDist / SEAM_HALF_WINDOW : 0;
  const seamPulse = seamNorm * seamNorm * (3 - 2 * seamNorm);
  const seamSignedT = seamActive
    ? (scrollP - STORY_CHAPTERS[nearestSeamIdx].startP) / SEAM_HALF_WINDOW
    : 0;
  const seamBannerSlideX = -seamSignedT * 26;
  const prevSeamChapter = seamActive ? STORY_CHAPTERS[nearestSeamIdx - 1] : null;
  const nextSeamChapter = seamActive ? STORY_CHAPTERS[nearestSeamIdx] : null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* =====================================================================
       * 1. BILATERAL LEFT PLANE (hidden lg:flex, z-[15])
       *    - Rotating 220px Machined Optical Servo Ring & Viewfinder Arc
       *    - Vertical Editorial Folio Strip (EIRA // 3D ROBOTICS STORY · MAKATI, PH)
       *    - Compact Active Platform Credit Card (Ch 03..11 only)
       * =================================================================== */}
      <div
        data-story-hud-plane="left"
        className="pointer-events-none absolute inset-y-0 left-0 z-[15] hidden w-[290px] lg:flex"
      >
        {/* Vertical Editorial Folio Strip anchored high in outer-left bezel (strictly above optical ring, hidden during Ch 03/13 gimbals) */}
        {!gimbalsActive && (
          <div
            data-story-hud-folio="left"
            style={{
              color: inkMuted,
              opacity: activeChapter.index === 0 ? 0.52 : 0.78,
            }}
            className="absolute left-3 top-[88px] flex flex-col items-center gap-2 xl:left-5"
          >
            <span
              style={{ backgroundColor: colorGrade.accentHex }}
              className="h-1.5 w-1.5 rounded-full"
            />
            <span
              style={{ backgroundColor: hairline }}
              className="h-5 w-px"
            />
            <span
              style={{
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
              }}
              className="font-mono text-[8.5px] font-medium tracking-[0.16em] uppercase whitespace-nowrap"
            >
              EIRA // 3D STORY · MAKATI
            </span>
          </div>
        )}

        {/* Rotating Translucent Machined Optical Servo Ring & Viewfinder Arc (220px diameter) */}
        <div
          style={{
            opacity: ringOpacity,
            transform: hasLeftColumnCopy
              ? 'translate3d(-66%, -50%, 0)'
              : 'translate3d(-48%, -50%, 0)',
            transition: 'opacity 300ms ease-out, transform 360ms ease-out',
          }}
          className="absolute left-5 top-1/2 xl:left-8 will-change-transform"
        >
          <svg
            width="220"
            height="220"
            viewBox="0 0 220 220"
            fill="none"
            className="overflow-visible"
          >
            {/* Outer static viewfinder corner brackets */}
            <path
              d="M 110 4 L 110 14 M 110 206 L 110 216 M 4 110 L 14 110 M 206 110 L 216 110"
              stroke={softStroke}
              strokeWidth="1.2"
            />

            {/* Primary Rotating Optical Servo Ring (scrollP * 360deg, native SVG transform) */}
            <g transform={`rotate(${ringRotationDeg.toFixed(2)} 110 110)`}>
              {/* Machined outer bezel track */}
              <circle
                cx="110"
                cy="110"
                r="98"
                stroke={softStroke}
                strokeWidth="1"
                strokeDasharray="4 6"
              />
              {/* 36 precision optical calibration degree ticks */}
              {SERVO_TICKS.map((deg) => {
                const isMajor = deg % 90 === 0;
                const rad = (deg * Math.PI) / 180;
                const rInner = isMajor ? 88 : 93;
                const rOuter = 98;
                const x1 = 110 + Math.cos(rad) * rInner;
                const y1 = 110 + Math.sin(rad) * rInner;
                const x2 = 110 + Math.cos(rad) * rOuter;
                const y2 = 110 + Math.sin(rad) * rOuter;
                return (
                  <line
                    key={deg}
                    x1={x1.toFixed(1)}
                    y1={y1.toFixed(1)}
                    x2={x2.toFixed(1)}
                    y2={y2.toFixed(1)}
                    stroke={isMajor ? colorGrade.accentHex : softStroke}
                    strokeWidth={isMajor ? '1.8' : '1'}
                    strokeOpacity={isMajor ? '0.92' : '0.65'}
                  />
                );
              })}
              {/* Highlighted Servo Viewfinder Arc */}
              <circle
                cx="110"
                cy="110"
                r="82"
                stroke={colorGrade.accentHex}
                strokeWidth="2.2"
                strokeOpacity="0.82"
                strokeDasharray="116 64 42 84"
                strokeLinecap="butt"
              />
              {/* Index vernier marker pip */}
              <circle cx="192" cy="110" r="3.2" fill={colorGrade.accentHex} />
            </g>

            {/* Counter-rotating Inner Optical Vernier Ring (native SVG transform) */}
            <g transform={`rotate(${innerArcRotationDeg.toFixed(2)} 110 110)`}>
              <circle
                cx="110"
                cy="110"
                r="60"
                stroke={softStroke}
                strokeWidth="1"
                strokeDasharray="28 18"
              />
              <circle
                cx="110"
                cy="110"
                r="42"
                stroke={colorGrade.accentHex}
                strokeWidth="1.2"
                strokeOpacity="0.48"
                strokeDasharray="52 40"
              />
            </g>

            {/* Optical center hub */}
            <circle cx="110" cy="110" r="14" stroke={softStroke} strokeWidth="1" />
            <circle cx="110" cy="110" r="3" fill={colorGrade.accentHex} />
          </svg>
        </div>

        {/* Compact Active Platform Credit Card (Ch 03..11; hidden on Ch 01, Ch 02, Ch 12, Ch 13) */}
        {showCreditCard && (
          <div
            data-story-hud-card="platform"
            style={{
              opacity: Number(creditWindowOpacity.toFixed(3)),
              backgroundColor: cardBg,
              borderTopColor: hairline,
              borderRightColor: hairline,
              borderBottomColor: hairline,
              borderLeftColor: colorGrade.accentHex,
              transform: `translate3d(0, ${((1 - creditWindowOpacity) * 10).toFixed(1)}px, 0)`,
            }}
            className={`absolute bottom-12 left-6 w-[214px] border border-l-[3px] px-3.5 py-2.5 shadow-[0_12px_28px_-14px_rgba(6,19,41,0.28)] backdrop-blur-md xl:left-10 xl:w-[232px] 2xl:w-[248px] ${
              activeChapter.index === 10 ? 'hidden xl:block' : 'block'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  style={{ backgroundColor: colorGrade.accentHex }}
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                />
                <span
                  style={{ color: colorGrade.accentTextHex }}
                  className="truncate font-mono text-[9.5px] font-semibold tracking-[0.14em] uppercase"
                >
                  {activeChapter.viewerTag}
                </span>
              </div>
              <span
                style={{ color: inkMuted }}
                className="shrink-0 font-mono text-[9.5px] tabular-nums"
              >
                {activeChapter.num}/13
              </span>
            </div>

            <div
              style={{ color: inkPrimary }}
              className="mt-1 truncate font-display text-[13.5px] font-semibold leading-tight tracking-[-0.02em]"
            >
              {activeChapter.platform}
            </div>

            <div
              style={{ color: inkSecondary }}
              className="mt-1 truncate font-mono text-[10px] font-medium tracking-[0.04em]"
            >
              {activeChapter.specBadge}
            </div>

            <div
              style={{
                borderTopColor: hairline,
                color: inkMuted,
              }}
              className="mt-2 truncate border-t pt-1.5 font-mono text-[9.5px] tracking-[0.06em]"
            >
              {activeChapter.arenaCredit}
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
       * 2. RIGHT PLANE CINEMA DEPTH ACCENT (hidden xl:flex, z-[22])
       *    - Above Ch 12's z-20 dark scrim, below z-30 spine/bento & z-40 navbar
       *    - Live FR XXX / 999 cinema film counter (tucked cleanly in top-right bezel)
       *    - Vertical CAD caliper ticks sliding smoothly beside the 13-chapter spine
       * =================================================================== */}
      <div
        data-story-hud-plane="right"
        className="pointer-events-none absolute inset-y-0 right-0 z-[22] hidden w-[160px] xl:flex"
      >
        {/* Live FR XXX / 999 Cinema Film Counter (GPU-only translate3d shift) */}
        <div
          style={{
            backgroundColor: cardBg,
            borderTopColor: hairline,
            borderRightColor: colorGrade.accentHex,
            borderBottomColor: hairline,
            borderLeftColor: hairline,
            transform: `translate3d(0, ${navCollapsed ? 0 : 64}px, 0)`,
          }}
          className="absolute right-5 top-[22px] flex items-center gap-2 border border-r-2 px-2.5 py-1 backdrop-blur-md transition-transform duration-300 will-change-transform"
        >
          <span
            style={{ backgroundColor: colorGrade.accentHex }}
            className="h-1.5 w-1.5 rounded-full"
          />
          <span
            style={{ color: colorGrade.accentTextHex }}
            className="font-mono text-[10px] font-semibold tracking-[0.14em] tabular-nums"
          >
            {frameLabel}
          </span>
        </div>

        {/* Vertical CAD Caliper Ticks tucked cleanly beside the right 13-chapter spine */}
        <div
          style={{
            opacity: activeChapter.index === 0 || activeChapter.index === 12 ? 0.36 : 0.72,
          }}
          className="absolute right-[60px] top-1/2 mt-5 flex h-[240px] w-[18px] -translate-y-1/2 items-center justify-end overflow-hidden"
        >
          {/* Fixed center caliper pointer pip */}
          <span
            style={{ backgroundColor: colorGrade.accentHex }}
            className="absolute right-0 top-1/2 z-10 h-[2px] w-3 -translate-y-1/2"
          />

          {/* Top & bottom subtle fade masks */}
          <div
            style={{
              background: `linear-gradient(to bottom, ${colorGrade.bgCss}, transparent 22%, transparent 78%, ${colorGrade.bgCss})`,
            }}
            className="absolute inset-0 z-10"
          />

          {/* Scrolling CAD caliper ruler strip (pure GPU transform) */}
          <div
            style={{
              transform: `translate3d(0, ${caliperShiftPx.toFixed(1)}px, 0)`,
            }}
            className="flex flex-col items-end gap-[7px] will-change-transform"
          >
            {CALIPER_TICKS.map((idx) => {
              const isMajor = idx % 5 === 0;
              return (
                <span
                  key={idx}
                  style={{
                    backgroundColor: isMajor ? colorGrade.accentHex : softStroke,
                    opacity: isMajor ? 0.85 : 0.55,
                  }}
                  className={isMajor ? 'block h-[1.5px] w-3.5' : 'block h-px w-2'}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* =====================================================================
       * 3. MOUSE-FOLLOWING NATIVE-SVG OPTICAL GIMBAL BRACKETS (hidden lg:block, z-[16])
       *    - Active ONLY on Ch 03 Architecture & Ch 13 6-Model Studio (centered 3D subject)
       *    - Nested SVG `<g transform="translate(...)">` + `<g ref=... transform="rotate(...)">`
       *      updated ONLY via `setAttribute('transform', ...)` — ZERO CSS transform on `<g>`!
       * =================================================================== */}
      {gimbalsActive && (
        <div
          data-story-hud-gimbals="active"
          className="pointer-events-none absolute inset-0 z-[16] hidden lg:block"
        >
          {/* TOP-LEFT OPTICAL GIMBAL BRACKET */}
          <svg
            width="210"
            height="170"
            viewBox="0 0 210 170"
            fill="none"
            className="absolute left-5 top-[84px] overflow-visible xl:left-8"
          >
            {/* Static machined corner mount bezel */}
            <path
              d="M 6 66 L 6 6 L 84 6"
              stroke={gimbalMetal}
              strokeOpacity="0.45"
              strokeWidth="1.8"
            />
            <path
              d="M 14 54 L 14 14 L 68 14"
              stroke={colorGrade.accentHex}
              strokeOpacity="0.78"
              strokeWidth="1.2"
            />
            <circle cx="14" cy="14" r="2.2" fill={colorGrade.accentHex} />
            <text
              x="22"
              y="24"
              fill={inkMuted}
              fontSize="7.5"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              letterSpacing="1.4"
            >
              OPT-L // TRACK
            </text>

            {/* JOINT 1: Shoulder Gimbal Pivot welded at exact (34, 38) */}
            <g transform="translate(34, 38)">
              {/* Static outer turret mount */}
              <circle
                cx="0"
                cy="0"
                r="14"
                stroke={gimbalMetal}
                strokeOpacity="0.38"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <circle
                cx="0"
                cy="0"
                r="9.5"
                fill={cardBg}
                stroke={gimbalMetal}
                strokeOpacity="0.72"
                strokeWidth="1.4"
              />

              {/* Rotating Link 1 (native SVG transform attribute ONLY) */}
              <g ref={leftBaseRef} transform="rotate(0)">
                {/* Primary optical boom arm: (0,0) -> (74,36) */}
                <line
                  x1="0"
                  y1="0"
                  x2="74"
                  y2="36"
                  stroke={gimbalMetal}
                  strokeOpacity="0.72"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <line
                  x1="6"
                  y1="3"
                  x2="68"
                  y2="33"
                  stroke={colorGrade.accentHex}
                  strokeOpacity="0.9"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                {/* Concentric shoulder weld pin */}
                <circle cx="0" cy="0" r="4" fill={colorGrade.accentHex} />

                {/* JOINT 2: Elbow Scanner Pivot nested at exact boom tip (74, 36) */}
                <g transform="translate(74, 36)">
                  <g ref={leftArmRef} transform="rotate(0)">
                    {/* Secondary optical forearm carriage: (0,0) -> (54,24) */}
                    <line
                      x1="0"
                      y1="0"
                      x2="54"
                      y2="24"
                      stroke={gimbalSubMetal}
                      strokeOpacity="0.82"
                      strokeWidth="4.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="4"
                      y1="1.8"
                      x2="48"
                      y2="21.4"
                      stroke={colorGrade.accentHex}
                      strokeOpacity="0.82"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                    {/* Concentric elbow weld collar & pin */}
                    <circle
                      cx="0"
                      cy="0"
                      r="7.5"
                      fill={cardBg}
                      stroke={gimbalMetal}
                      strokeOpacity="0.8"
                      strokeWidth="1.4"
                    />
                    <circle cx="0" cy="0" r="3" fill={colorGrade.accentHex} />

                    {/* JOINT 3: Optical Reticle Head nested at exact forearm tip (54, 24) */}
                    <g transform="translate(54, 24)">
                      <g ref={leftHeadRef} transform="rotate(0)">
                        {/* Reticle housing ring */}
                        <circle
                          cx="0"
                          cy="0"
                          r="15"
                          stroke={colorGrade.accentHex}
                          strokeOpacity="0.82"
                          strokeWidth="1.4"
                          strokeDasharray="16 8"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r="8"
                          fill={cardBg}
                          stroke={gimbalMetal}
                          strokeOpacity="0.78"
                          strokeWidth="1.2"
                        />
                        {/* Precision reticle crosshairs & micro-sight */}
                        <path
                          d="M -20 0 L -11 0 M 11 0 L 24 0 M 0 -20 L 0 -11 M 0 11 L 0 20"
                          stroke={gimbalMetal}
                          strokeOpacity="0.62"
                          strokeWidth="1.1"
                        />
                        <circle cx="0" cy="0" r="2.6" fill={colorGrade.accentHex} />
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </svg>

          {/* TOP-RIGHT OPTICAL GIMBAL BRACKET */}
          <svg
            width="210"
            height="170"
            viewBox="0 0 210 170"
            fill="none"
            className="absolute right-5 top-[84px] overflow-visible xl:right-8"
          >
            {/* Static machined corner mount bezel */}
            <path
              d="M 204 66 L 204 6 L 126 6"
              stroke={gimbalMetal}
              strokeOpacity="0.45"
              strokeWidth="1.8"
            />
            <path
              d="M 196 54 L 196 14 L 142 14"
              stroke={colorGrade.accentHex}
              strokeOpacity="0.78"
              strokeWidth="1.2"
            />
            <circle cx="196" cy="14" r="2.2" fill={colorGrade.accentHex} />
            <text
              x="188"
              y="24"
              textAnchor="end"
              fill={inkMuted}
              fontSize="7.5"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              letterSpacing="1.4"
            >
              OPT-R // LOCK
            </text>

            {/* JOINT 1: Shoulder Gimbal Pivot welded at exact (176, 38) */}
            <g transform="translate(176, 38)">
              <circle
                cx="0"
                cy="0"
                r="14"
                stroke={gimbalMetal}
                strokeOpacity="0.38"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <circle
                cx="0"
                cy="0"
                r="9.5"
                fill={cardBg}
                stroke={gimbalMetal}
                strokeOpacity="0.72"
                strokeWidth="1.4"
              />

              {/* Rotating Link 1 (native SVG transform attribute ONLY) */}
              <g ref={rightBaseRef} transform="rotate(0)">
                {/* Primary optical boom arm: (0,0) -> (-74,36) */}
                <line
                  x1="0"
                  y1="0"
                  x2="-74"
                  y2="36"
                  stroke={gimbalMetal}
                  strokeOpacity="0.72"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <line
                  x1="-6"
                  y1="3"
                  x2="-68"
                  y2="33"
                  stroke={colorGrade.accentHex}
                  strokeOpacity="0.9"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                {/* Concentric shoulder weld pin */}
                <circle cx="0" cy="0" r="4" fill={colorGrade.accentHex} />

                {/* JOINT 2: Elbow Scanner Pivot nested at exact boom tip (-74, 36) */}
                <g transform="translate(-74, 36)">
                  <g ref={rightArmRef} transform="rotate(0)">
                    {/* Secondary optical forearm carriage: (0,0) -> (-54,24) */}
                    <line
                      x1="0"
                      y1="0"
                      x2="-54"
                      y2="24"
                      stroke={gimbalSubMetal}
                      strokeOpacity="0.82"
                      strokeWidth="4.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="-4"
                      y1="1.8"
                      x2="-48"
                      y2="21.4"
                      stroke={colorGrade.accentHex}
                      strokeOpacity="0.82"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                    {/* Concentric elbow weld collar & pin */}
                    <circle
                      cx="0"
                      cy="0"
                      r="7.5"
                      fill={cardBg}
                      stroke={gimbalMetal}
                      strokeOpacity="0.8"
                      strokeWidth="1.4"
                    />
                    <circle cx="0" cy="0" r="3" fill={colorGrade.accentHex} />

                    {/* JOINT 3: Optical Reticle Head nested at exact forearm tip (-54, 24) */}
                    <g transform="translate(-54, 24)">
                      <g ref={rightHeadRef} transform="rotate(0)">
                        <circle
                          cx="0"
                          cy="0"
                          r="15"
                          stroke={colorGrade.accentHex}
                          strokeOpacity="0.82"
                          strokeWidth="1.4"
                          strokeDasharray="16 8"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r="8"
                          fill={cardBg}
                          stroke={gimbalMetal}
                          strokeOpacity="0.78"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M -24 0 L -11 0 M 11 0 L 20 0 M 0 -20 L 0 -11 M 0 11 L 0 20"
                          stroke={gimbalMetal}
                          strokeOpacity="0.62"
                          strokeWidth="1.1"
                        />
                        <circle cx="0" cy="0" r="2.6" fill={colorGrade.accentHex} />
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </svg>
        </div>
      )}

      {/* =====================================================================
       * 4. THEATRICAL CHAPTER SEAM PULSE (z-[24])
       *    - Top & bottom razor cinema shutter hairlines peaking at |scrollP - startP| < 0.012
       *    - Sliding high-contrast chapter transition micro-banner ("06 -> 07 · E-LINEBOT V1")
       * =================================================================== */}
      {seamActive && seamPulse > 0.02 && prevSeamChapter && nextSeamChapter && (
        <div
          data-story-hud-seam="active"
          style={{ opacity: Number(seamPulse.toFixed(3)) }}
          className="pointer-events-none absolute inset-0 z-[24] overflow-hidden"
        >
          {/* Top cinema shutter hairline */}
          <div
            style={{
              backgroundColor: colorGrade.accentHex,
              transform: `scaleX(${(0.2 + seamPulse * 0.8).toFixed(4)})`,
            }}
            className="absolute inset-x-0 top-0 h-[2px] origin-center will-change-transform"
          />

          {/* Bottom cinema shutter hairline */}
          <div
            style={{
              backgroundColor: colorGrade.accentHex,
              transform: `scaleX(${(0.2 + seamPulse * 0.8).toFixed(4)})`,
            }}
            className="absolute inset-x-0 bottom-0 h-[2px] origin-center will-change-transform"
          />

          {/* Sliding chapter transition micro-banner (bottom-center on seams 1..11 to clear top eyebrows; top-center on seam 12 -> 13 above rising bento) */}
          <div
            className={`absolute inset-x-0 flex justify-center px-3 ${
              nearestSeamIdx === STORY_CHAPTERS.length - 1
                ? 'top-[70px] sm:top-[74px]'
                : 'bottom-[76px] sm:bottom-5'
            }`}
          >
            <div
              style={{
                backgroundColor: isLight ? '#061329' : '#FAF4EA',
                color: isLight ? '#F8FAFC' : '#061329',
                borderTopColor: colorGrade.accentHex,
                borderRightColor: isLight ? 'rgba(248, 250, 252, 0.16)' : 'rgba(6, 19, 41, 0.16)',
                borderBottomColor: isLight ? 'rgba(248, 250, 252, 0.16)' : 'rgba(6, 19, 41, 0.16)',
                borderLeftColor: isLight ? 'rgba(248, 250, 252, 0.16)' : 'rgba(6, 19, 41, 0.16)',
                transform: `translate3d(${seamBannerSlideX.toFixed(1)}px, 0, 0)`,
              }}
              className="flex max-w-full items-center gap-2 border border-t-2 px-3 py-1 shadow-[0_10px_28px_-8px_rgba(6,19,41,0.45)] will-change-transform"
            >
              <span
                style={{ backgroundColor: nextSeamChapter.accentHex }}
                className="h-1.5 w-1.5 shrink-0 rounded-full"
              />
              <span className="shrink-0 font-mono text-[10px] font-semibold tracking-[0.14em] tabular-nums">
                {prevSeamChapter.num} → {nextSeamChapter.num}
              </span>
              <span className="opacity-40">·</span>
              <span className="truncate font-mono text-[10px] font-semibold tracking-[0.14em] uppercase">
                {nextSeamChapter.title}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
