import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Plus, RotateCcw, Wrench } from 'lucide-react';
import { resolveRobotHex, type RepairProgress, type RobotColor } from './types';

// Workbench virtual coordinate space (bigger than a phone viewport so zoom/pan matters)
const BOARD_W = 920;
const BOARD_H = 600;
const CAR_CX = BOARD_W / 2;
const CAR_CY = BOARD_H / 2;

// Target snap coordinates in workbench space
// Car faces RIGHT (+X in SVG) matching the user's Blender Top & Bottom screenshots
const TARGET_WHEEL_L = { x: CAR_CX - 62, y: CAR_CY - 82 }; // Top wheel in top view
const TARGET_WHEEL_R = { x: CAR_CX - 62, y: CAR_CY + 82 }; // Bottom wheel in top view
const TARGET_BAT_1 = { x: CAR_CX - 26, y: CAR_CY - 16 };   // Upper 18650 bay in bottom view
const TARGET_BAT_2 = { x: CAR_CX - 26, y: CAR_CY + 16 };   // Lower 18650 bay in bottom view

const SNAP_RADIUS = 62;

type PartId = 'wheelL' | 'wheelR' | 'bat1' | 'bat2';

interface ScatteredPart {
  id: PartId;
  x: number;
  y: number;
  rot: number;
  attached: boolean;
}

function randomInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createInitialParts(): Record<PartId, ScatteredPart> {
  // Scatter each part into a distinct outer quadrant of the workbench so players pan/zoom to find them
  const corners = [
    { x: randomInRange(85, 220), y: randomInRange(85, 195) },
    { x: randomInRange(700, 835), y: randomInRange(85, 195) },
    { x: randomInRange(85, 220), y: randomInRange(415, 520) },
    { x: randomInRange(700, 835), y: randomInRange(415, 520) },
  ];
  // Shuffle corners
  for (let i = corners.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [corners[i], corners[j]] = [corners[j], corners[i]];
  }
  return {
    wheelL: { id: 'wheelL', x: corners[0].x, y: corners[0].y, rot: randomInRange(-45, 45), attached: false },
    wheelR: { id: 'wheelR', x: corners[1].x, y: corners[1].y, rot: randomInRange(-45, 45), attached: false },
    bat1: { id: 'bat1', x: corners[2].x, y: corners[2].y, rot: randomInRange(-35, 35), attached: false },
    bat2: { id: 'bat2', x: corners[3].x, y: corners[3].y, rot: randomInRange(-35, 35), attached: false },
  };
}

/** Crisp Blender-matched Top & Bottom E-SoccerBot SVG (shared by Puzzle & Ally PiP Camera) */
function SoccerBotSchematicSvg({
  view,
  bodyHex,
  armHex,
  wheelL,
  wheelR,
  bat1,
  bat2,
  showGuides,
  highlightTarget,
}: {
  view: 'wheels' | 'battery';
  bodyHex: string;
  armHex: string;
  wheelL: boolean;
  wheelR: boolean;
  bat1: boolean;
  bat2: boolean;
  showGuides?: boolean;
  highlightTarget?: PartId | null;
}) {
  return (
    <svg viewBox="-165 -115 350 230" className="w-full h-full select-none overflow-visible">
      <defs>
        <linearGradient id="cellBlueGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="45%" stopColor="#1D6FEB" />
          <stop offset="100%" stopColor="#13459E" />
        </linearGradient>
        <linearGradient id="tireGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2A2F3A" />
          <stop offset="50%" stopColor="#14171D" />
          <stop offset="100%" stopColor="#0C0E12" />
        </linearGradient>
      </defs>

      {/* Wheel axles (always visible on chassis sides) */}
      <rect x="-72" y="-92" width="20" height="184" rx="4" fill="#CBD5E1" stroke="#475569" strokeWidth="1.5" />

      {/* Front C-Arm Scoop (in player's exact armHex) */}
      <path
        d="M 48 -42 L 72 -42 L 106 -68 L 154 -56 L 154 -36 L 114 -45 L 90 -24 L 90 24 L 114 45 L 154 36 L 154 56 L 106 68 L 72 42 L 48 42 Z"
        fill={armHex}
        stroke="#0F172A"
        strokeOpacity="0.45"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Main Chassis Body (in player's exact bodyHex) */}
      <path
        d="M -126 -72 L -116 -72 L -112 -58 L 8 -58 L 20 -46 L 62 -46 L 62 46 L 20 46 L 8 58 L -112 58 L -116 72 L -126 72 L -132 48 L -132 -48 Z"
        fill={bodyHex}
        stroke="#0F172A"
        strokeOpacity="0.45"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {view === 'wheels' ? (
        /* === TOP VIEW (matching Blender Screenshot 1) === */
        <g>
          {/* Rear slots & mounting screws */}
          <rect x="-112" y="-44" width="6" height="22" rx="1.5" fill="#1E293B" />
          <rect x="-112" y="14" width="6" height="32" rx="1.5" fill="#1E293B" />
          <circle cx="-114" cy="-54" r="3.5" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
          <circle cx="-114" cy="54" r="3.5" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />

          {/* Front standoff screws */}
          <circle cx="24" cy="-16" r="3.2" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
          <circle cx="24" cy="16" r="3.2" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
          <circle cx="48" cy="-16" r="3.2" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
          <circle cx="48" cy="16" r="3.2" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />

          {/* Blue Arduino Nano / Sensor Shield PCB */}
          <rect x="-86" y="-34" width="70" height="68" rx="4" fill="#1D4ED8" stroke="#0F172A" strokeWidth="1.5" />
          {/* Red Motor Driver daughter board */}
          <rect x="-60" y="-28" width="32" height="24" rx="2.5" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1" />
          <rect x="-49" y="-22" width="12" height="12" rx="1.5" fill="#1E293B" />
          {/* Microcontroller IC chip */}
          <rect x="-76" y="4" width="44" height="18" rx="2" fill="#2563EB" stroke="#93C5FD" strokeWidth="1" />
          <rect x="-58" y="8" width="10" height="10" transform="rotate(45 -53 13)" fill="#1E293B" />
          {/* Pin headers */}
          <rect x="-24" y="-24" width="5" height="48" fill="#0F172A" />

          {/* Curved motor wires */}
          <path d="M -72 -34 Q -42 -56 -12 -44" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M -68 -34 Q -40 -52 -12 -41" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M -72 34 Q -42 56 -12 44" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M -68 34 Q -40 52 -12 41" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />

          {/* Left Wheel (Top side in top view) */}
          {wheelL ? (
            <g transform="translate(-62, -82)">
              <rect x="-42" y="-16" width="84" height="32" rx="6" fill="url(#tireGrad)" stroke="#38BDF8" strokeWidth="1.5" />
              {[-30, -18, -6, 6, 18, 30].map((tx) => (
                <line key={tx} x1={tx} y1="-15" x2={tx + 4} y2="15" stroke="#334155" strokeWidth="3" />
              ))}
            </g>
          ) : (
            showGuides && (
              <g transform="translate(-62, -82)">
                <rect
                  x="-42"
                  y="-16"
                  width="84"
                  height="32"
                  rx="6"
                  fill={highlightTarget === 'wheelL' ? 'rgba(56,189,248,0.28)' : 'rgba(56,189,248,0.12)'}
                  stroke={highlightTarget === 'wheelL' ? '#38BDF8' : '#7DD3FC'}
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />
                <text x="0" y="4" textAnchor="middle" fill="#BAE6FD" fontSize="10" fontWeight="700" fontFamily="monospace">
                  LEFT WHEEL
                </text>
              </g>
            )
          )}

          {/* Right Wheel (Bottom side in top view) */}
          {wheelR ? (
            <g transform="translate(-62, 82)">
              <rect x="-42" y="-16" width="84" height="32" rx="6" fill="url(#tireGrad)" stroke="#38BDF8" strokeWidth="1.5" />
              {[-30, -18, -6, 6, 18, 30].map((tx) => (
                <line key={tx} x1={tx} y1="-15" x2={tx + 4} y2="15" stroke="#334155" strokeWidth="3" />
              ))}
            </g>
          ) : (
            showGuides && (
              <g transform="translate(-62, 82)">
                <rect
                  x="-42"
                  y="-16"
                  width="84"
                  height="32"
                  rx="6"
                  fill={highlightTarget === 'wheelR' ? 'rgba(56,189,248,0.28)' : 'rgba(56,189,248,0.12)'}
                  stroke={highlightTarget === 'wheelR' ? '#38BDF8' : '#7DD3FC'}
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />
                <text x="0" y="4" textAnchor="middle" fill="#BAE6FD" fontSize="10" fontWeight="700" fontFamily="monospace">
                  RIGHT WHEEL
                </text>
              </g>
            )
          )}
        </g>
      ) : (
        /* === BOTTOM VIEW (matching Blender Screenshot 2 — Dual 18650 Holder) === */
        <g>
          {/* Both Wheels (already attached in Stage 2) */}
          <g transform="translate(-62, -82)">
            <rect x="-42" y="-16" width="84" height="32" rx="6" fill="url(#tireGrad)" stroke="#475569" strokeWidth="1.2" />
            {[-30, -18, -6, 6, 18, 30].map((tx) => (
              <line key={tx} x1={tx} y1="-15" x2={tx + 4} y2="15" stroke="#334155" strokeWidth="3" />
            ))}
          </g>
          <g transform="translate(-62, 82)">
            <rect x="-42" y="-16" width="84" height="32" rx="6" fill="url(#tireGrad)" stroke="#475569" strokeWidth="1.2" />
            {[-30, -18, -6, 6, 18, 30].map((tx) => (
              <line key={tx} x1={tx} y1="-15" x2={tx + 4} y2="15" stroke="#334155" strokeWidth="3" />
            ))}
          </g>

          {/* Yellow TT Gearmotors + silver motor cans */}
          <rect x="-86" y="-56" width="54" height="20" rx="3" fill="#CA8A04" stroke="#713F12" strokeWidth="1.2" />
          <rect x="-32" y="-54" width="26" height="16" rx="3" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />
          <rect x="-86" y="36" width="54" height="20" rx="3" fill="#CA8A04" stroke="#713F12" strokeWidth="1.2" />
          <rect x="-32" y="38" width="26" height="16" rx="3" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />

          {/* Front Silver Caster Wheel */}
          <rect x="26" y="-14" width="22" height="28" rx="4" fill="#94A3B8" stroke="#334155" strokeWidth="1.2" />
          <circle cx="37" cy="0" r="10" fill="#E2E8F0" stroke="#475569" strokeWidth="1.5" />

          {/* Red Power Switch & rear wires */}
          <rect x="-112" y="-36" width="12" height="18" rx="2" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1" />
          <path d="M -92 -4 Q -104 -10 -106 -18" fill="none" stroke="#EF4444" strokeWidth="2.2" />
          <path d="M -92 4 Q -104 6 -110 14" fill="none" stroke="#111827" strokeWidth="2.2" />

          {/* Matte Black Dual-18650 Battery Holder Case */}
          <rect x="-92" y="-34" width="114" height="68" rx="4" fill="#111318" stroke="#334155" strokeWidth="1.8" />
          {/* Rear cap block + screw boss */}
          <rect x="-92" y="-34" width="20" height="68" rx="3" fill="#1B1F27" />
          <circle cx="-73" cy="0" r="3.5" fill="#0F172A" stroke="#64748B" strokeWidth="1.2" />
          {/* Center bay divider rib */}
          <rect x="-72" y="-2" width="90" height="4" fill="#232834" />

          {/* Silver coiled springs at opposite ends */}
          <path d="M -69 -21 L -64 -16 L -69 -11" fill="none" stroke="#CBD5E1" strokeWidth="1.8" />
          <path d="M 17 11 L 12 16 L 17 21" fill="none" stroke="#CBD5E1" strokeWidth="1.8" />

          {/* Battery Bay 1 (Upper) */}
          {bat1 ? (
            <g transform="translate(-26, -16)">
              <rect x="-41" y="-12" width="82" height="24" rx="5" fill="url(#cellBlueGrad)" stroke="#60A5FA" strokeWidth="1.3" />
              <rect x="41" y="-5" width="4" height="10" rx="1.5" fill="#E2E8F0" />
              <rect x="-36" y="-8" width="70" height="3.5" rx="1.5" fill="#93C5FD" fillOpacity="0.45" />
            </g>
          ) : (
            showGuides && (
              <g transform="translate(-26, -16)">
                <rect
                  x="-41"
                  y="-12"
                  width="82"
                  height="24"
                  rx="5"
                  fill={highlightTarget === 'bat1' ? 'rgba(59,130,246,0.34)' : 'rgba(59,130,246,0.14)'}
                  stroke={highlightTarget === 'bat1' ? '#60A5FA' : '#93C5FD'}
                  strokeWidth="2.2"
                  strokeDasharray="5 3"
                />
                <text x="0" y="3.5" textAnchor="middle" fill="#DBEAFE" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                  18650 CELL A
                </text>
              </g>
            )
          )}

          {/* Battery Bay 2 (Lower) */}
          {bat2 ? (
            <g transform="translate(-26, 16)">
              <rect x="-41" y="-12" width="82" height="24" rx="5" fill="url(#cellBlueGrad)" stroke="#60A5FA" strokeWidth="1.3" />
              <rect x="-45" y="-5" width="4" height="10" rx="1.5" fill="#E2E8F0" />
              <rect x="-36" y="-8" width="70" height="3.5" rx="1.5" fill="#93C5FD" fillOpacity="0.45" />
            </g>
          ) : (
            showGuides && (
              <g transform="translate(-26, 16)">
                <rect
                  x="-41"
                  y="-12"
                  width="82"
                  height="24"
                  rx="5"
                  fill={highlightTarget === 'bat2' ? 'rgba(59,130,246,0.34)' : 'rgba(59,130,246,0.14)'}
                  stroke={highlightTarget === 'bat2' ? '#60A5FA' : '#93C5FD'}
                  strokeWidth="2.2"
                  strokeDasharray="5 3"
                />
                <text x="0" y="3.5" textAnchor="middle" fill="#DBEAFE" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                  18650 CELL B
                </text>
              </g>
            )
          )}
        </g>
      )}
    </svg>
  );
}

/** Draggable loose part (Wheel or 18650 Battery) rendered on the workbench */
function LoosePartVisual({ id }: { id: PartId }) {
  if (id === 'wheelL' || id === 'wheelR') {
    return (
      <svg viewBox="-50 -24 100 48" className="w-[92px] h-[44px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] pointer-events-none">
        <rect x="-44" y="-18" width="88" height="36" rx="7" fill="#181C24" stroke="#38BDF8" strokeWidth="2.2" />
        {[-32, -20, -8, 4, 16, 28].map((tx) => (
          <line key={tx} x1={tx} y1="-16" x2={tx + 5} y2="16" stroke="#475569" strokeWidth="3.5" />
        ))}
        <circle cx="0" cy="0" r="6" fill="#EAB308" stroke="#FDE047" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="-50 -18 100 36" className="w-[92px] h-[34px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] pointer-events-none">
      <rect x="-42" y="-13" width="84" height="26" rx="6" fill="#1D6FEB" stroke="#93C5FD" strokeWidth="2" />
      <rect x="42" y="-5" width="5" height="10" rx="1.5" fill="#E2E8F0" />
      <rect x="-36" y="-8" width="70" height="4" rx="2" fill="#BFDBFE" fillOpacity="0.5" />
      <text x="0" y="4" textAnchor="middle" fill="#EFF6FF" fontSize="8.5" fontWeight="700" fontFamily="monospace">
        18650
      </text>
    </svg>
  );
}

export interface RobotRepairPuzzleProps {
  bodyColor: RobotColor;
  armColor: RobotColor;
  playerLabel?: string;
  onProgressChange?: (progress: RepairProgress) => void;
  onRepaired: () => void;
}

export function RobotRepairPuzzle({
  bodyColor,
  armColor,
  playerLabel,
  onProgressChange,
  onRepaired,
}: RobotRepairPuzzleProps) {
  const bodyHex = useMemo(() => resolveRobotHex(bodyColor), [bodyColor]);
  const armHex = useMemo(() => resolveRobotHex(armColor), [armColor]);

  const [parts, setParts] = useState<Record<PartId, ScatteredPart>>(() => createInitialParts());
  const [stage, setStage] = useState<'wheels' | 'battery'>('wheels');
  const [flipping, setFlipping] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Zoom & Pan state (starts slightly zoomed in so players zoom out or pan to find scattered parts)
  const [zoom, setZoom] = useState(1.05);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingPartRef = useRef<{
    id: PartId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const panningRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  const [draggingId, setDraggingId] = useState<PartId | null>(null);
  const [nearTargetId, setNearTargetId] = useState<PartId | null>(null);

  const onProgressRef = useRef(onProgressChange);
  onProgressRef.current = onProgressChange;
  const onRepairedRef = useRef(onRepaired);
  onRepairedRef.current = onRepaired;

  const clientToBoard = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return { x: CAR_CX, y: CAR_CY };
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return {
        x: CAR_CX + (clientX - cx - pan.x) / zoom,
        y: CAR_CY + (clientY - cy - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom],
  );

  // Emit progress updates whenever parts or stage change
  useEffect(() => {
    onProgressRef.current?.({
      stage,
      wheelL: parts.wheelL.attached,
      wheelR: parts.wheelR.attached,
      bat1: parts.bat1.attached,
      bat2: parts.bat2.attached,
    });
  }, [stage, parts.wheelL.attached, parts.wheelR.attached, parts.bat1.attached, parts.bat2.attached]);

  // Transition Stage 1 -> Stage 2 (flip upside down!) when both wheels are attached
  useEffect(() => {
    if (stage === 'wheels' && parts.wheelL.attached && parts.wheelR.attached && !flipping) {
      setFlipping(true);
      const t1 = window.setTimeout(() => {
        setStage('battery');
        setPan({ x: 0, y: 0 });
      }, 280);
      const t2 = window.setTimeout(() => {
        setFlipping(false);
      }, 620);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [stage, parts.wheelL.attached, parts.wheelR.attached, flipping]);

  // Complete repair automatically when both batteries are attached
  useEffect(() => {
    if (stage === 'battery' && parts.bat1.attached && parts.bat2.attached && !completed) {
      setCompleted(true);
      const t = window.setTimeout(() => {
        onRepairedRef.current();
      }, 420);
      return () => window.clearTimeout(t);
    }
  }, [stage, parts.bat1.attached, parts.bat2.attached, completed]);

  const getMatchingTargets = useCallback(
    (id: PartId): Array<{ targetId: PartId; x: number; y: number }> => {
      if (id === 'wheelL' || id === 'wheelR') {
        const list: Array<{ targetId: PartId; x: number; y: number }> = [];
        if (!parts.wheelL.attached) list.push({ targetId: 'wheelL', ...TARGET_WHEEL_L });
        if (!parts.wheelR.attached) list.push({ targetId: 'wheelR', ...TARGET_WHEEL_R });
        return list;
      }
      const list: Array<{ targetId: PartId; x: number; y: number }> = [];
      if (!parts.bat1.attached) list.push({ targetId: 'bat1', ...TARGET_BAT_1 });
      if (!parts.bat2.attached) list.push({ targetId: 'bat2', ...TARGET_BAT_2 });
      return list;
    },
    [parts.bat1.attached, parts.bat2.attached, parts.wheelL.attached, parts.wheelR.attached],
  );

  const handlePartPointerDown = (e: React.PointerEvent, id: PartId) => {
    if (completed || flipping) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const boardPt = clientToBoard(e.clientX, e.clientY);
    const p = parts[id];
    draggingPartRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: p.x - boardPt.x,
      offsetY: p.y - boardPt.y,
    };
    setDraggingId(id);
  };

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size === 2) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(10, dist), zoom };
      panningRef.current = null;
      return;
    }
    if (draggingPartRef.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panningRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activeTouchesRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.min(1.65, Math.max(0.45, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)));
      setZoom(nextZoom);
      return;
    }

    const drag = draggingPartRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const boardPt = clientToBoard(e.clientX, e.clientY);
      const nx = Math.min(BOARD_W - 40, Math.max(40, boardPt.x + drag.offsetX));
      const ny = Math.min(BOARD_H - 40, Math.max(40, boardPt.y + drag.offsetY));
      const targets = getMatchingTargets(drag.id);
      let closest: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of targets) {
        const d = Math.hypot(nx - t.x, ny - t.y);
        if (d < bestDist) {
          bestDist = d;
          closest = t.targetId;
        }
      }
      setNearTargetId(closest);
      setParts((prev) => ({
        ...prev,
        [drag.id]: {
          ...prev[drag.id],
          x: nx,
          y: ny,
          rot: closest ? 0 : prev[drag.id].rot * 0.85,
        },
      }));
      return;
    }

    const panDrag = panningRef.current;
    if (panDrag && panDrag.pointerId === e.pointerId) {
      const dx = e.clientX - panDrag.startX;
      const dy = e.clientY - panDrag.startY;
      setPan({
        x: Math.min(340, Math.max(-340, panDrag.origPanX + dx)),
        y: Math.min(240, Math.max(-240, panDrag.origPanY + dy)),
      });
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const drag = draggingPartRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const p = parts[drag.id];
      const targets = getMatchingTargets(drag.id);
      let snappedTarget: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of targets) {
        const d = Math.hypot(p.x - t.x, p.y - t.y);
        if (d < bestDist) {
          bestDist = d;
          snappedTarget = t.targetId;
        }
      }
      if (snappedTarget) {
        // Snap onto the matched guide slot (wheels and batteries are interchangeable within their pair)
        setParts((prev) => {
          const next = { ...prev };
          if (snappedTarget === drag.id) {
            next[drag.id] = { ...prev[drag.id], attached: true };
          } else {
            // Mark the target slot attached AND swap the remaining loose part to the other slot ID
            next[snappedTarget] = { ...prev[snappedTarget], attached: true };
            next[drag.id] = {
              ...prev[snappedTarget],
              id: drag.id,
              attached: false,
            };
          }
          return next;
        });
      }
      draggingPartRef.current = null;
      setDraggingId(null);
      setNearTargetId(null);
    }

    if (panningRef.current?.pointerId === e.pointerId) {
      panningRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Math.min(1.65, Math.max(0.45, Number((z + delta).toFixed(2)))));
  };

  const activeLooseParts: ScatteredPart[] =
    stage === 'wheels'
      ? [parts.wheelL, parts.wheelR].filter((p) => !p.attached)
      : [parts.bat1, parts.bat2].filter((p) => !p.attached);

  const attachedCount =
    (parts.wheelL.attached ? 1 : 0) +
    (parts.wheelR.attached ? 1 : 0) +
    (parts.bat1.attached ? 1 : 0) +
    (parts.bat2.attached ? 1 : 0);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-md text-white select-none touch-none">
      {/* Top Status Bar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-slate-900/90 border-b border-amber-500/30">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
            <Wrench className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black tracking-wide uppercase text-amber-300 truncate">
                {completed
                  ? 'ROBOT REPAIRED!'
                  : stage === 'wheels'
                  ? 'STEP 1/2 · REATTACH BOTH WHEELS (TOP VIEW)'
                  : 'STEP 2/2 · INSERT BOTH 18650 BATTERIES (BOTTOM VIEW)'}
              </span>
              {playerLabel && (
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300">
                  {playerLabel}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-slate-300/90 truncate">
              {completed
                ? 'Returning to live driving controls...'
                : 'Zoom out or drag the workbench to find scattered parts, then drag them onto the glowing guides.'}
            </p>
          </div>
        </div>

        {/* Zoom & Reset Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2 py-1 rounded-md bg-slate-800 border border-white/10 font-mono text-xs font-bold text-emerald-300">
            {attachedCount}/4
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.18).toFixed(2))))}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom Out (find scattered parts)"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="hidden sm:inline-block w-11 text-center font-mono text-xs text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.18).toFixed(2))))}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.62);
              setPan({ x: 0, y: 0 });
            }}
            className="h-8 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center gap-1 text-[11px] font-semibold text-sky-300"
            title="Fit Whole Workbench"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit All</span>
          </button>
        </div>
      </div>

      {/* Interactive Zoomable / Pannable Workbench */}
      <div
        ref={containerRef}
        onPointerDown={handleBoardPointerDown}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={handleBoardPointerUp}
        onWheel={handleWheel}
        className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.16) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      >
        <div
          className="absolute left-1/2 top-1/2 origin-center"
          style={{
            width: BOARD_W,
            height: BOARD_H,
            transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
          }}
        >
          {/* Workbench boundary frame */}
          <div className="absolute inset-4 rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/35 pointer-events-none" />

          {/* Center Car Schematic with 180° flip animation between Stage 1 & Stage 2 */}
          <div
            className="absolute transition-transform duration-500"
            style={{
              left: CAR_CX - 175,
              top: CAR_CY - 115,
              width: 350,
              height: 230,
              transform: flipping ? 'perspective(900px) rotateX(90deg) scale(0.92)' : 'perspective(900px) rotateX(0deg)',
            }}
          >
            <SoccerBotSchematicSvg
              view={stage}
              bodyHex={bodyHex}
              armHex={armHex}
              wheelL={parts.wheelL.attached}
              wheelR={parts.wheelR.attached}
              bat1={parts.bat1.attached}
              bat2={parts.bat2.attached}
              showGuides
              highlightTarget={nearTargetId}
            />
          </div>

          {/* Scattered Loose Parts for the current stage */}
          {activeLooseParts.map((part) => {
            const isDragging = draggingId === part.id;
            return (
              <div
                key={part.id}
                onPointerDown={(e) => handlePartPointerDown(e, part.id)}
                className={`absolute flex flex-col items-center justify-center cursor-grab active:cursor-grabbing transition-shadow ${
                  isDragging ? 'z-30 scale-110' : 'z-20 hover:scale-105'
                }`}
                style={{
                  left: part.x - 52,
                  top: part.y - 32,
                  width: 104,
                  height: 64,
                  transform: `rotate(${part.rot}deg)`,
                }}
              >
                <LoosePartVisual id={part.id} />
                <span className="mt-0.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-sky-400/40 text-[9px] font-mono font-bold text-sky-200 pointer-events-none">
                  {part.id === 'wheelL' || part.id === 'wheelR' ? 'DRAG WHEEL' : 'DRAG 18650'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Completion Flash */}
        {completed && (
          <div className="absolute inset-0 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs pointer-events-none">
            <div className="flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-emerald-600/95 border border-emerald-300/60 shadow-2xl">
              <Check className="w-6 h-6 text-white" />
              <span className="text-base font-black tracking-wide uppercase">Repaired! Back to Driving</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Ally-only bottom-right Repair PiP Camera (visible ONLY to teammates, disappears once fixed) */
export function AllyRepairPipCamera({
  allies,
}: {
  allies: Array<{
    id: string;
    label: string;
    bodyColor: RobotColor;
    armColor: RobotColor;
    progress?: RepairProgress;
  }>;
}) {
  if (allies.length === 0) return null;
  const primary = allies[0];
  const prog: RepairProgress = primary.progress ?? {
    stage: 'wheels',
    wheelL: false,
    wheelR: false,
    bat1: false,
    bat2: false,
  };
  const doneCount =
    (prog.wheelL ? 1 : 0) + (prog.wheelR ? 1 : 0) + (prog.bat1 ? 1 : 0) + (prog.bat2 ? 1 : 0);

  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-30 w-[196px] sm:w-[224px] rounded-xl bg-slate-950/90 border border-amber-400/45 shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-amber-500/15 border-b border-amber-400/25">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="text-[10px] font-black tracking-wider uppercase text-amber-200 truncate">
            ALLY REPAIR · {primary.label}
          </span>
        </div>
        <span className="font-mono text-[10px] font-bold text-emerald-300 shrink-0">
          {doneCount}/4
        </span>
      </div>

      <div className="relative h-[108px] sm:h-[122px] px-2 py-1.5 bg-slate-900/75">
        <SoccerBotSchematicSvg
          view={prog.stage}
          bodyHex={resolveRobotHex(primary.bodyColor)}
          armHex={resolveRobotHex(primary.armColor)}
          wheelL={prog.wheelL}
          wheelR={prog.wheelR}
          bat1={prog.bat1}
          bat2={prog.bat2}
          showGuides
        />
        <span className="absolute bottom-1 left-2 px-1.5 py-0.5 rounded bg-slate-950/85 text-[9px] font-mono text-slate-300">
          {prog.stage === 'wheels' ? 'TOP · WHEELS' : 'BOTTOM · 18650'}
        </span>
        {allies.length > 1 && (
          <span className="absolute bottom-1 right-2 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono text-amber-200">
            +{allies.length - 1} ally
          </span>
        )}
      </div>
    </div>
  );
}
