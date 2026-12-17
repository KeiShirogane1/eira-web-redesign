import { useLayoutEffect, useState, type RefObject } from 'react';
import type { BracketMatch } from './tournamentTypes';

interface ConnectorPath {
  id: string;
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
}

function getLocalRect(
  el: HTMLElement,
  ancestor: HTMLElement,
): { x: number; y: number; w: number; h: number } | null {
  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = el;
  let guard = 0;
  while (cur && cur !== ancestor && guard < 20) {
    x += cur.offsetLeft;
    y += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
    guard++;
  }
  if (cur !== ancestor) return null;
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/**
 * Renders crisp orthogonal tournament bracket lines connecting each match card
 * (`data-bracket-match-id="<id>"`) to its `nextMatchId` destination box.
 * Uses local offset coordinates so it scales & pans with CSS transforms at 0fps cost.
 */
export function BracketConnectorOverlay({
  containerRef,
  matches,
  layoutKey = '',
}: BracketConnectorOverlayProps) {
  const [paths, setPaths] = useState<ConnectorPath[]>([]);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const w = container.scrollWidth || container.offsetWidth;
      const h = container.scrollHeight || container.offsetHeight;
      setSize({ w, h });

      const cards = container.querySelectorAll<HTMLElement>('[data-bracket-match-id]');
      const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
      cards.forEach((el) => {
        const id = el.dataset.bracketMatchId;
        if (!id) return;
        const r = getLocalRect(el, container);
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
    const raf = window.requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [containerRef, matches, layoutKey]);

  if (paths.length === 0 || size.w === 0 || size.h === 0) return null;

  return (
    <svg
      aria-hidden="true"
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
    >
      {paths.map((p) => (
        <g key={p.id}>
          <path
            d={p.d}
            fill="none"
            stroke={p.stroke}
            strokeWidth={p.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={p.x2} cy={p.y2} r={p.isAdvanced ? 3.5 : 2.75} fill={p.stroke} />
        </g>
      ))}
    </svg>
  );
}
