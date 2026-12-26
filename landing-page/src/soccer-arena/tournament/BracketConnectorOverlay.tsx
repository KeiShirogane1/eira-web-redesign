import { useLayoutEffect, useState, type RefObject } from 'react';
import type { BracketMatch } from './tournamentTypes';

interface ConnectorPath {
  id: string;
  fromId: string;
  toId: string;
  d: string;
  stroke: string;
  strokeWidth: number;
  x2: number;
  y2: number;
  isAdvanced: boolean;
}

interface BracketConnectorOverlayProps {
  containerRef: RefObject<HTMLDivElement | null>;
  matches: BracketMatch[];
  /** Optional key that triggers re-measurement when filters/layout change */
  layoutKey?: string;
  /** Optional source match ID to illuminate an animated route pulse from. */
  activePathFromId?: string | null;
  /** Optional destination match ID to illuminate an animated route pulse to. */
  activePathToId?: string | null;
  /** Color tone for the illuminated active route pulse. */
  activePathTone?: 'emerald' | 'amber';
}

function getRelativeRect(
  el: HTMLElement,
  ancestorRect: DOMRect,
  scaleX: number,
  scaleY: number,
): { x: number; y: number; w: number; h: number } | null {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  const sx = scaleX > 0.01 ? scaleX : 1;
  const sy = scaleY > 0.01 ? scaleY : 1;
  return {
    x: (r.left - ancestorRect.left) / sx,
    y: (r.top - ancestorRect.top) / sy,
    w: r.width / sx,
    h: r.height / sy,
  };
}

/**
 * Renders crisp orthogonal tournament bracket lines connecting each match card
 * (`data-bracket-match-id="<id>"`) to its `nextMatchId` destination box.
 * Uses transform-invariant local coordinates so it scales & pans with CSS transforms at 0fps cost.
 */
export function BracketConnectorOverlay({
  containerRef,
  matches,
  layoutKey = '',
  activePathFromId = null,
  activePathToId = null,
  activePathTone = 'emerald',
}: BracketConnectorOverlayProps) {
  const [paths, setPaths] = useState<ConnectorPath[]>([]);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const w = container.offsetWidth || container.scrollWidth;
      const h = container.offsetHeight || container.scrollHeight;
      if (w === 0 || h === 0) return;
      setSize({ w, h });

      const cRect = container.getBoundingClientRect();
      const scaleX = w > 0 ? cRect.width / w : 1;
      const scaleY = h > 0 ? cRect.height / h : 1;

      const cards = container.querySelectorAll<HTMLElement>('[data-bracket-match-id]');
      const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
      cards.forEach((el) => {
        const id = el.dataset.bracketMatchId;
        if (!id) return;
        const r = getRelativeRect(el, cRect, scaleX, scaleY);
        if (r) rects.set(id, r);
      });

      const nextPaths: ConnectorPath[] = [];
      for (const m of matches) {
        if (!m.nextMatchId) continue;
        const src = rects.get(m.id);
        const dst = rects.get(m.nextMatchId);
        if (!src || !dst) continue;

        const x1 = src.x + src.w;
        const y1 = src.y + src.h * 0.5;
        const x2 = dst.x;
        // Connect cleanly to the upper slot (home) or lower slot (away) of the next box
        const y2 =
          m.nextSide === 'home'
            ? dst.y + dst.h * 0.36
            : m.nextSide === 'away'
              ? dst.y + dst.h * 0.7
              : dst.y + dst.h * 0.5;
        const midX = x1 + (x2 - x1) * 0.5;

        const isAdvanced = m.status === 'FINISHED' && m.winner !== null;
        const isLive = m.status === 'LIVE';
        const stroke = isAdvanced
          ? '#10B981'
          : isLive
            ? '#F59E0B'
            : 'rgba(148, 163, 184, 0.42)';

        // Rounded orthogonal elbow path
        const dy = y2 - y1;
        const r = Math.min(8, Math.abs(dy) / 2, Math.abs(midX - x1), Math.abs(x2 - midX));
        let d: string;
        if (Math.abs(dy) < 1 || r < 1) {
          d = `M ${x1} ${y1} H ${x2}`;
        } else {
          const sign = dy > 0 ? 1 : -1;
          d = [
            `M ${x1} ${y1}`,
            `H ${midX - r}`,
            `Q ${midX} ${y1} ${midX} ${y1 + sign * r}`,
            `V ${y2 - sign * r}`,
            `Q ${midX} ${y2} ${midX + r} ${y2}`,
            `H ${x2}`,
          ].join(' ');
        }

        nextPaths.push({
          id: `${m.id}->${m.nextMatchId}`,
          fromId: m.id,
          toId: m.nextMatchId,
          d,
          stroke,
          strokeWidth: isAdvanced ? 2.25 : 1.75,
          x2,
          y2,
          isAdvanced,
        });
      }

      setPaths(nextPaths);
    };

    measure();
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      measure();
      raf2 = window.requestAnimationFrame(measure);
    });
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      ro.disconnect();
    };
  }, [containerRef, matches, layoutKey]);

  if (paths.length === 0 || size.w === 0 || size.h === 0) return null;

  const activeRouteStroke = activePathTone === 'amber' ? '#FBBF24' : '#34D399';

  return (
    <svg
      aria-hidden="true"
      data-bracket-connectors="true"
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
      className="pointer-events-none absolute left-0 top-0 z-[2] overflow-visible"
    >
      {paths.map((p) => {
        const isActiveRoute = Boolean(
          activePathFromId &&
            activePathToId &&
            p.fromId === activePathFromId &&
            p.toId === activePathToId,
        );
        return (
          <g key={p.id}>
            {isActiveRoute && (
              <path
                d={p.d}
                fill="none"
                stroke={activeRouteStroke}
                strokeWidth={7}
                strokeOpacity={0.28}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <path
              d={p.d}
              fill="none"
              stroke={isActiveRoute ? activeRouteStroke : p.stroke}
              strokeWidth={isActiveRoute ? 3 : p.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {isActiveRoute && (
              <path
                d={p.d}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeOpacity={0.92}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="10 18"
                className="msb-connector-pulse"
              />
            )}
            <circle
              cx={p.x2}
              cy={p.y2}
              r={isActiveRoute ? 4.5 : p.isAdvanced ? 3.5 : 2.75}
              fill={isActiveRoute ? activeRouteStroke : p.stroke}
            />
          </g>
        );
      })}
    </svg>
  );
}
