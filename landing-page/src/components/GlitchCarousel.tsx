import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { ProgramItem } from '../data/eiraData';
import { SafeImage } from './SafeImage';

export interface GlitchCarouselProps {
  programs: ProgramItem[];
  activeIdx: number;
  onSelectIndex: (idx: number) => void;
  onOpenProgram: (program: ProgramItem) => void;
}

const COLS = 5;
const ROWS = 7;
const TOTAL_TILES = COLS * ROWS;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Deterministic pseudo-random per (card, tile) so outer-card glitch pattern looks crisp and organic
function tileHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function GlitchCarousel({
  programs,
  activeIdx,
  onSelectIndex,
  onOpenProgram,
}: GlitchCarouselProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const hoverClearTimerRef = useRef<number | null>(null);

  const [dragOffsetCards, setDragOffsetCards] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);
  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null);
  const [glitchTick, setGlitchTick] = useState(0);

  const count = programs.length;

  // Trigger block-reveal entrance animation once when scrolled into view
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setRevealed(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Subtle tile flicker only while actively hovering a card
  useEffect(() => {
    if (hoveredCard === null) return;
    const id = window.setInterval(() => {
      setGlitchTick((t) => (t + 1) % 64);
    }, 110);
    return () => window.clearInterval(id);
  }, [hoveredCard]);

  useEffect(() => {
    return () => {
      if (hoverClearTimerRef.current !== null) {
        window.clearTimeout(hoverClearTimerRef.current);
      }
    };
  }, []);

  // Build 7 visible slots around activeIdx (-3..+3) for continuous repeating curling band
  const visibleSlots = useMemo(() => {
    const offsets = [-3, -2, -1, 0, 1, 2, 3];
    return offsets.map((slotOffset) => {
      const programIdx = (((activeIdx + slotOffset) % count) + count) % count;
      return {
        slotOffset,
        programIdx,
        program: programs[programIdx],
      };
    });
  }, [activeIdx, count, programs]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
    didDragRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 8) {
      didDragRef.current = true;
    }
    setDragOffsetCards(-dx / 220);
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    setIsDragging(false);

    if (Math.abs(dx) > 36) {
      const stepDelta = dx > 0 ? -1 : 1;
      const next = (((activeIdx + stepDelta) % count) + count) % count;
      onSelectIndex(next);
    }
    setDragOffsetCards(0);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleCardPointerMove = (e: PointerEvent<HTMLDivElement>, programIdx: number) => {
    if (hoverClearTimerRef.current !== null) {
      window.clearTimeout(hoverClearTimerRef.current);
      hoverClearTimerRef.current = null;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.min(COLS - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * COLS)));
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * ROWS)));
    setHoveredCard(programIdx);
    setHoverCell({ col, row });
  };

  const handleCardPointerLeave = () => {
    if (hoverClearTimerRef.current !== null) {
      window.clearTimeout(hoverClearTimerRef.current);
    }
    hoverClearTimerRef.current = window.setTimeout(() => {
      setHoveredCard(null);
      setHoverCell(null);
      hoverClearTimerRef.current = null;
    }, 260);
  };

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      style={{ perspective: '1450px', touchAction: 'pan-y pinch-zoom' }}
      className="relative mx-auto mt-4 flex h-[340px] w-full max-w-7xl select-none items-center justify-center overflow-hidden rounded-[22px] border border-[var(--sc-hairline-strong)] bg-[#dce6f4] transition-colors duration-200 dark:bg-[#060911] cursor-grab active:cursor-grabbing sm:h-[395px] lg:h-[420px]"
    >
      {/* Theme-aware studio edge vignette (Light Lab Ice-Blue / Dark Lab #060911) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,transparent_54%,#dce6f4_100%)] dark:bg-[radial-gradient(ellipse_at_center,transparent_54%,#060911_100%)]"
      />

      {/* Continuous Curling Band */}
      <div
        className="relative flex h-full w-full items-center justify-center"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {visibleSlots.map(({ slotOffset, programIdx, program }) => {
          const d = slotOffset + dragOffsetCards;
          const absD = Math.abs(d);
          const sign = d === 0 ? 0 : Math.sign(d);

          // OriginKit base-preset smoothstep curling geometry (flatEnd: 0.66, foldEnd: 2.05)
          const fold = smoothstep(0.66, 2.05, absD);
          const spreadX = d * 218 - sign * fold * 22;
          const curlUpY = -fold * 30 - absD * 3;
          const depthZ = -fold * 95 - absD * 14;
          const rotY = -sign * (absD * 7 + fold * 22);
          const rotZ = -sign * fold * 4.2;
          const scale = 1 - fold * 0.08 - Math.min(absD, 3) * 0.025;
          const opacity = Math.max(0.18, 1 - Math.max(0, absD - 2.15) * 0.72);
          const zIndex = 30 - Math.round(absD * 6);
          const isCenter = slotOffset === 0;
          const isHovered = hoveredCard === programIdx;

          return (
            <div
              key={`${program.id}-slot-${slotOffset}`}
              onPointerMove={(e) => handleCardPointerMove(e, programIdx)}
              onPointerLeave={handleCardPointerLeave}
              onClick={() => {
                if (didDragRef.current) {
                  didDragRef.current = false;
                  return;
                }
                if (isCenter) {
                  onOpenProgram(program);
                } else {
                  onSelectIndex(programIdx);
                }
              }}
              style={{
                transform: `translate3d(${spreadX.toFixed(1)}px, ${curlUpY.toFixed(1)}px, ${depthZ.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                opacity,
                zIndex,
                transition: isDragging
                  ? 'none'
                  : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
              }}
              className={`group absolute h-[282px] w-[198px] cursor-pointer overflow-hidden rounded-[16px] border bg-[#0d1424] shadow-[0_18px_40px_-14px_rgba(13,31,60,0.32)] dark:shadow-[0_22px_48px_-16px_rgba(0,0,0,0.8)] sm:h-[312px] sm:w-[214px] ${
                isCenter
                  ? 'border-[#f05a1a]/85 shadow-[0_22px_48px_-14px_rgba(240,90,26,0.34)]'
                  : 'border-[#0d1f3c]/20 hover:border-[#0d1f3c]/40 dark:border-white/14 dark:hover:border-white/30'
              }`}
            >
              {/* Full-bleed portrait program photograph */}
              <SafeImage
                src={program.thumbnail}
                alt={program.title}
                fallbackLabel={program.title}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />

              {/* Rich editorial dark scrim for legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,9,17,0.35)_0%,rgba(6,9,17,0.12)_38%,rgba(6,9,17,0.88)_76%,rgba(6,9,17,0.97)_100%)]"
              />

              {/* Dark-Pixel Square-Block Glitch Grid Overlay (Entrance Reveal + Outer Curl + Hover Break-Up) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid"
                style={{
                  gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: TOTAL_TILES }, (_, tileIdx) => {
                  const col = tileIdx % COLS;
                  const row = Math.floor(tileIdx / COLS);
                  const h = tileHash((programIdx + 1) * 53 + tileIdx * 17);

                  // Outer curling cards naturally carry dark-pixel glitch blocks (matching OriginKit base)
                  const outerGlitchThreshold = absD >= 1.6 ? 0.34 : absD >= 0.75 ? 0.16 : 0;
                  const isOuterDark = h < outerGlitchThreshold;

                  // Hover dark-pixel break-up near pointer cell (~28% coverage)
                  let isHoverDark = false;
                  if (isHovered && hoverCell) {
                    const dist = Math.hypot(col - hoverCell.col, row - hoverCell.row);
                    const flicker = tileHash((programIdx + 1) * 97 + tileIdx * 31 + glitchTick * 7);
                    isHoverDark = dist <= 1.85 && flicker < 0.42;
                  }

                  const tileOpacity = !revealed
                    ? 0.92
                    : isHoverDark
                      ? 0.78
                      : isOuterDark
                        ? 0.62
                        : 0;

                  const revealDelayMs = !revealed
                    ? 0
                    : Math.round((absD * 80) + h * 360);

                  return (
                    <span
                      key={tileIdx}
                      style={{
                        opacity: tileOpacity,
                        transitionDelay: isHovered ? '0ms' : `${revealDelayMs}ms`,
                      }}
                      className="block bg-[#dce6f4] transition-opacity duration-200 dark:bg-[#05070c]"
                    />
                  );
                })}
              </div>

              {/* Card Metadata Overlay */}
              <div className="absolute inset-0 z-10 flex flex-col justify-between p-3.5 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/20 bg-[#060911]/75 px-2.5 py-0.5 font-mono text-[10px] text-white backdrop-blur-xs">
                    {program.level}
                  </span>
                  <span className="font-mono text-[10px] text-white/60 tabular-nums">
                    0{programIdx + 1}
                  </span>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#38bdf8]">
                    {program.category}
                  </div>
                  <h4 className="mt-1 line-clamp-2 font-display text-[15px] font-medium leading-snug text-white">
                    {program.title}
                  </h4>
                  <div className="mt-2.5 flex items-center justify-between border-t border-white/15 pt-2 text-[11px]">
                    <span
                      className={`font-mono font-medium tabular-nums ${
                        program.isFree ? 'text-[#4ade80]' : 'text-white'
                      }`}
                    >
                      {program.price}
                    </span>
                    <span className="font-medium text-[#f97316]">
                      {isCenter ? 'Inspect →' : 'Focus'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quiet interaction hint */}
      <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 px-3 py-0.5 font-mono text-[10px] tracking-[0.06em] text-[var(--sc-ink-soft)] backdrop-blur-xs dark:border-white/15 dark:bg-[#060911]/85 dark:text-[#94a3b8]">
        Scroll, drag, or click any track
      </div>
    </div>
  );
}
