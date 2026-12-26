import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Crown } from 'lucide-react';
import type { GameMode } from '../types';
import { BracketConnectorOverlay } from './BracketConnectorOverlay';
import type { BracketMatch } from './tournamentTypes';

export interface ManagementBracketNode {
  id: string;
  roundIndex: number;
  roundTitle: string;
  label: string;
  mode?: GameMode;
  targetScore?: number | null;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  isBye?: boolean;
  status: string;
  winner: 'home' | 'away' | null;
  nextMatchId?: string | null;
  nextSide?: 'home' | 'away' | null;
  placementTier?: string | null;
  placementBadge?: string;
  placementGroup?: string;
  placementTitle?: string;
  isPlacementMatch?: boolean;
  roomCode?: string | null;
  homeStatusDot?: 'ready' | 'registered' | 'not-ready' | null;
  awayStatusDot?: 'ready' | 'registered' | 'not-ready' | null;
}

export interface ManagementBracketStatusBadge {
  label: string;
  tone: 'emerald' | 'amber' | 'orange' | 'sky' | 'red' | 'slate';
}

export interface ManagementStyleBracketProps {
  nodes: ManagementBracketNode[];
  myTeamName?: string;
  highlightMatchId?: string;
  destMatchId?: string;
  destTone?: 'emerald' | 'amber';
  passedByeIds?: string[];
  getStatusBadge?: (node: ManagementBracketNode) => ManagementBracketStatusBadge | null;
  renderCardFooter?: (node: ManagementBracketNode) => ReactNode;
  onCardClick?: (node: ManagementBracketNode) => void;
  onCardRef?: (id: string, el: HTMLDivElement | null) => void;
  getCardClassName?: (node: ManagementBracketNode) => string;
  showPlacementSection?: boolean;
  placementHeading?: string;
  emptyMessage?: string;
  compact?: boolean;
  initialZoom?: number;
  autoFit?: boolean;
  className?: string;
  layoutKey?: string;
  /** Match ID to smoothly pan & zoom the viewport camera dead-center onto. */
  cameraFocusMatchId?: string | null;
  /** Target spotlight zoom scale when cameraFocusMatchId is active (clamped cleanly to viewport). */
  cameraFocusScale?: number;
  /** Match ID whose finished Win (emerald) / Lose (crimson) rows play dramatic reveal effects. */
  animateResultMatchId?: string | null;
  /**
   * Choreographed sub-stage while `animateResultMatchId` is spotlighted:
   * - 'lock' (0–700ms): zoomed-in pre-elimination frame showing both teams & final score clearly
   * - 'eliminate' (700–2500ms): crimson flash + shake + red strikethrough slash + dim + ELIMINATED/ADVANCES stamps
   * - 'hold' (2500–3600ms): clean 1.1s hold in the final eliminated state before panning to next room
   */
  resultAnimStage?: 'lock' | 'eliminate' | 'hold' | null;
  /** Pauses active elimination CSS keyframes (e.g. while Ranking & History modal is open). */
  pauseCinema?: boolean;
  /** Softly dims non-focused match cards while cameraFocusMatchId is active. */
  dimUnfocused?: boolean;
  /** Destination room match ID illuminated with a radiant emerald/amber halo & NEXT BATTLE pulse. */
  pulseDestMatchId?: string | null;
}

interface CameraTransformState {
  tx: number;
  ty: number;
  scale: number;
  animate: boolean;
  mode: 'focus' | 'pullback';
}

const BRACKET_CINEMA_KEYFRAMES = `
@keyframes msbWinGlow {
  0% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.25), 0 0 0 rgba(16, 185, 129, 0);
  }
  28% {
    box-shadow: 0 0 0 2.5px rgba(110, 231, 183, 0.98), 0 0 32px rgba(16, 185, 129, 0.78);
  }
  65% {
    box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.92), 0 0 24px rgba(16, 185, 129, 0.58);
  }
  100% {
    box-shadow: 0 0 0 1.5px rgba(52, 211, 153, 0.82), 0 0 18px rgba(16, 185, 129, 0.45);
  }
}
@keyframes msbGoldWinGlow {
  0% {
    box-shadow: 0 0 0 0 rgba(251, 191, 36, 0.25), 0 0 0 rgba(245, 158, 11, 0);
  }
  28% {
    box-shadow: 0 0 0 2.5px rgba(253, 224, 71, 0.98), 0 0 34px rgba(251, 191, 36, 0.8);
  }
  65% {
    box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.92), 0 0 26px rgba(245, 158, 11, 0.6);
  }
  100% {
    box-shadow: 0 0 0 1.5px rgba(251, 191, 36, 0.85), 0 0 20px rgba(245, 158, 11, 0.48);
  }
}
@keyframes msbWinSheen {
  0% {
    transform: translateX(-135%) skewX(-20deg);
    opacity: 0;
  }
  20% {
    opacity: 0.95;
  }
  100% {
    transform: translateX(245%) skewX(-20deg);
    opacity: 0;
  }
}
@keyframes msbLoseImpact {
  0% {
    transform: translateX(0);
    background-color: rgba(239, 68, 68, 0.42);
    border-color: rgba(248, 113, 113, 0.98);
    box-shadow: 0 0 0 2px rgba(248, 113, 113, 0.95), 0 0 30px rgba(239, 68, 68, 0.78);
  }
  7% {
    transform: translateX(-6px);
    box-shadow: 0 0 0 2.5px rgba(252, 165, 165, 0.95), 0 0 34px rgba(239, 68, 68, 0.85);
  }
  14% {
    transform: translateX(5px);
  }
  21% {
    transform: translateX(-4px);
  }
  28% {
    transform: translateX(2.5px);
  }
  35% {
    transform: translateX(0);
    background-color: rgba(220, 38, 38, 0.34);
    box-shadow: 0 0 0 1.5px rgba(248, 113, 113, 0.88), 0 0 22px rgba(239, 68, 68, 0.56);
  }
  100% {
    transform: translateX(0);
    background-color: rgba(127, 29, 29, 0.36);
    border-color: rgba(239, 68, 68, 0.82);
    box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.75), 0 0 16px rgba(239, 68, 68, 0.36);
  }
}
@keyframes msbElimCrimsonFlash {
  0% {
    opacity: 0;
  }
  18% {
    opacity: 0.95;
  }
  55% {
    opacity: 0.45;
  }
  100% {
    opacity: 0;
  }
}
@keyframes msbElimSlash {
  0% {
    transform: translateY(-50%) scaleX(0);
    opacity: 0.92;
  }
  12% {
    opacity: 1;
  }
  100% {
    transform: translateY(-50%) scaleX(1);
    opacity: 1;
  }
}
@keyframes msbElimLoserDim {
  0% {
    opacity: 1;
    filter: saturate(1);
  }
  100% {
    opacity: 0.52;
    filter: saturate(0.45);
  }
}
@keyframes msbStampPop {
  0% {
    opacity: 0;
    transform: scale(2.15) rotate(-8deg);
  }
  60% {
    opacity: 1;
    transform: scale(0.92) rotate(1.5deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
}
@keyframes msbFocusPop {
  0% {
    transform: scale(0.975);
  }
  100% {
    transform: scale(1.02);
  }
}
@keyframes msbDestHaloEmerald {
  0%, 100% {
    box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.95), 0 0 26px rgba(16, 185, 129, 0.52);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(110, 231, 183, 0.55), 0 0 46px rgba(16, 185, 129, 0.88);
  }
}
@keyframes msbDestHaloAmber {
  0%, 100% {
    box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.95), 0 0 26px rgba(245, 158, 11, 0.52);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(240, 90, 26, 0.55), 0 0 46px rgba(245, 158, 11, 0.88);
  }
}
@keyframes msbConnectorFlow {
  0% {
    stroke-dashoffset: 28;
  }
  100% {
    stroke-dashoffset: 0;
  }
}
.msb-win-row {
  position: relative;
  overflow: hidden;
  animation: msbWinGlow 1400ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.msb-win-sheen {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(108deg, transparent 18%, rgba(167, 243, 208, 0.52) 47%, rgba(255, 255, 255, 0.62) 52%, transparent 78%);
  animation: msbWinSheen 1300ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both;
}
.msb-gold-win-row {
  position: relative;
  overflow: hidden;
  animation: msbGoldWinGlow 1400ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.msb-gold-win-sheen {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(108deg, transparent 18%, rgba(253, 224, 71, 0.56) 47%, rgba(255, 255, 255, 0.68) 52%, transparent 78%);
  animation: msbWinSheen 1300ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both;
}
.msb-lose-row {
  position: relative;
  overflow: hidden;
  animation: msbLoseImpact 1750ms cubic-bezier(0.36, 0.07, 0.19, 0.97) 0ms forwards;
}
.msb-elim-crimson-flash {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, rgba(239, 68, 68, 0.45), rgba(251, 113, 133, 0.58) 45%, rgba(239, 68, 68, 0.35));
  animation: msbElimCrimsonFlash 640ms ease-out 0ms both;
}
.msb-elim-slash {
  transform-origin: left center;
  animation: msbElimSlash 850ms cubic-bezier(0.22, 1, 0.36, 1) 300ms both;
}
.msb-elim-loser-dim {
  animation: msbElimLoserDim 800ms ease-out 950ms forwards;
}
.msb-stamp-win {
  animation: msbStampPop 540ms cubic-bezier(0.16, 1, 0.3, 1) 680ms both;
}
.msb-stamp-lose {
  animation: msbStampPop 560ms cubic-bezier(0.16, 1, 0.3, 1) 980ms both;
}
.msb-card-focus-pop {
  animation: msbFocusPop 580ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.msb-dest-halo-emerald {
  animation: msbDestHaloEmerald 1150ms ease-in-out infinite;
}
.msb-dest-halo-amber {
  animation: msbDestHaloAmber 1150ms ease-in-out infinite;
}
.msb-connector-pulse {
  animation: msbConnectorFlow 820ms linear infinite;
}
.msb-cinema-paused .msb-win-row,
.msb-cinema-paused .msb-win-sheen,
.msb-cinema-paused .msb-gold-win-row,
.msb-cinema-paused .msb-gold-win-sheen,
.msb-cinema-paused .msb-lose-row,
.msb-cinema-paused .msb-elim-crimson-flash,
.msb-cinema-paused .msb-elim-slash,
.msb-cinema-paused .msb-elim-loser-dim,
.msb-cinema-paused .msb-stamp-win,
.msb-cinema-paused .msb-stamp-lose,
.msb-cinema-paused .msb-card-focus-pop,
.msb-cinema-paused .msb-dest-halo-emerald,
.msb-cinema-paused .msb-dest-halo-amber,
.msb-cinema-paused .msb-connector-pulse {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  .msb-win-row,
  .msb-win-sheen,
  .msb-gold-win-row,
  .msb-gold-win-sheen,
  .msb-lose-row,
  .msb-elim-crimson-flash,
  .msb-elim-slash,
  .msb-elim-loser-dim,
  .msb-stamp-win,
  .msb-stamp-lose,
  .msb-card-focus-pop,
  .msb-dest-halo-emerald,
  .msb-dest-halo-amber,
  .msb-connector-pulse {
    animation: none !important;
  }
  .msb-elim-crimson-flash {
    opacity: 0 !important;
  }
  .msb-elim-slash {
    transform: translateY(-50%) scaleX(1) !important;
    opacity: 1 !important;
  }
  .msb-elim-loser-dim {
    opacity: 0.6 !important;
  }
}
`;

function findMatchCardEl(root: HTMLElement, matchId: string): HTMLElement | null {
  const cards = root.querySelectorAll<HTMLElement>('[data-bracket-match-id]');
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].dataset.bracketMatchId === matchId) return cards[i];
  }
  return null;
}

/**
 * Measures a match card's untransformed local box relative to `ancestor` (`contentRef`),
 * immune to any active CSS transform/transition on `ancestor`.
 */
function getLocalBoxRelativeTo(
  el: HTMLElement,
  ancestor: HTMLElement,
): { x: number; y: number; w: number; h: number } | null {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (w <= 0 || h <= 0) return null;

  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = el;
  let reached = false;
  let guard = 0;
  while (cur && guard < 32) {
    if (cur === ancestor) {
      reached = true;
      break;
    }
    x += cur.offsetLeft;
    y += cur.offsetTop;
    const parent = cur.offsetParent as HTMLElement | null;
    if (parent && parent !== ancestor) {
      x += parent.clientLeft;
      y += parent.clientTop;
    }
    cur = parent;
    guard++;
  }

  if (!reached) {
    const aRect = ancestor.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const sx = ancestor.offsetWidth > 0 ? aRect.width / ancestor.offsetWidth : 1;
    const sy = ancestor.offsetHeight > 0 ? aRect.height / ancestor.offsetHeight : 1;
    if (sx <= 0.01 || sy <= 0.01) return null;
    return {
      x: (eRect.left - aRect.left) / sx,
      y: (eRect.top - aRect.top) / sy,
      w: eRect.width / sx,
      h: eRect.height / sy,
    };
  }

  return { x, y, w, h };
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(z.toFixed(3))));
}

function normalizeTeam(name: string | undefined | null): string {
  return (name ?? '').trim().toUpperCase();
}

function isPlaceholderTeam(name: string | undefined | null): boolean {
  const u = normalizeTeam(name);
  return !u || u === 'TBD' || u === 'WAITING' || u === 'OPEN';
}

function modeShortLabel(mode: GameMode): string {
  if (mode === '5v5-cpu') return '5v5';
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  return '1v1';
}

function normalizeMatchStatus(status: string): 'WAITING' | 'POSITIONING' | 'LIVE' | 'FINISHED' {
  const u = (status || '').trim().toUpperCase();
  if (u === 'FINISHED' || u === 'DONE' || u === 'FINAL' || u === 'COMPLETE') return 'FINISHED';
  if (u === 'LIVE' || u === 'PLAYING' || u === 'IN_PROGRESS') return 'LIVE';
  if (u === 'POSITIONING' || u === 'READY') return 'POSITIONING';
  return 'WAITING';
}

/**
 * Returns true if a node represents the Grand Final / Championship match.
 * Grand Final MUST always render in the main horizontal knockout tree on the right,
 * never inside the lower Placement Matches section.
 */
export function isGrandFinalNode(node: ManagementBracketNode): boolean {
  if (node.placementTier === 'grand-final') return true;
  if (/grand\s*final/i.test(node.label || '')) return true;
  if (/grand\s*final/i.test(node.roundTitle || '')) return true;
  if (node.placementTitle && /grand\s*final/i.test(node.placementTitle)) return true;
  if (node.placementBadge && /^1ST\s*\/\s*2ND$/i.test(node.placementBadge.trim())) return true;
  return false;
}

/**
 * Returns true ONLY for true consolation/placement matches (3rd place, 5th place, 5th SF, 7th place, etc.).
 * Strictly excludes Grand Final even on legacy snapshots where `isPlacementMatch` was set from `Boolean(placementTier)`.
 */
export function isConsolationPlacementNode(node: ManagementBracketNode): boolean {
  if (isGrandFinalNode(node)) return false;
  if (node.placementTier && node.placementTier !== 'grand-final') return true;
  if (node.isPlacementMatch) return true;
  if (/^placement-/i.test(node.id || '')) return true;
  if (
    /placement|consolation|classification|\b(?:2nd|3rd|4th|5th|6th|7th|8th|9th|\d+th)\s*(?:place|sf|decider|playoff|–|-)/i.test(
      node.roundTitle || '',
    )
  ) {
    return true;
  }
  if (
    /\b(?:2nd|3rd|4th|5th|6th|7th|8th|9th|\d+th)\s*(?:place|sf|decider|playoff)|placement|consolation/i.test(
      node.label || '',
    )
  ) {
    return true;
  }
  return false;
}

function inferPlacementMeta(node: ManagementBracketNode): {
  tier: string;
  badge: string;
  group: string;
} {
  const combined = `${node.placementTier || ''} ${node.id || ''} ${node.placementTitle || ''} ${node.label || ''} ${node.roundTitle || ''}`;
  let tier = node.placementTier || '';
  if (!tier) {
    if (/\b2nd\s*place\b|2nd-place/i.test(combined)) tier = '2nd-place';
    else if (/\b3rd\s*place\b|3rd-place|placement-3rd/i.test(combined)) tier = '3rd-place';
    else if (/5th.*(?:sf|playoff)|5th-sf/i.test(combined)) tier = '5th-sf';
    else if (/\b5th\s*place\b|5th-place|placement-5th/i.test(combined)) tier = '5th-place';
    else if (/\b7th\s*place\b|7th-place|placement-7th/i.test(combined)) tier = '7th-place';
    else tier = 'classification-final';
  }

  let badge = node.placementBadge?.trim() || '';
  if (!badge) {
    if (tier === '2nd-place') badge = '2ND / 3RD';
    else if (tier === '3rd-place') badge = '3RD / 4TH';
    else if (tier === '5th-place') badge = '5TH / 6TH';
    else if (tier === '5th-sf') badge = '5TH PLAYOFF';
    else if (tier === '7th-place') badge = '7TH / 8TH';
    else badge = node.placementTitle?.trim() || node.label || 'PLACEMENT';
  }

  let group = node.placementGroup?.trim() || '';
  if (!group) {
    if (tier === '2nd-place') group = '2ND / 3RD';
    else if (tier === '3rd-place') group = '3RD / 4TH';
    else if (tier === '5th-place' || tier === '5th-sf' || tier === '7th-place') group = '5TH – 8TH';
    else group = badge || 'PLACEMENT';
  }

  return { tier, badge, group };
}

/**
 * Deterministically infers `nextMatchId` and `nextSide` across main elimination rounds
 * when historical or spectator bracket items omit explicit tree links, ensuring
 * `BracketConnectorOverlay` SVG elbow lines ALWAYS connect rounds cleanly.
 */
export function inferBracketLinks(nodes: ManagementBracketNode[]): ManagementBracketNode[] {
  if (nodes.length === 0) return [];

  const mainNodes = nodes.filter((n) => !isConsolationPlacementNode(n));
  const mainIdSet = new Set(mainNodes.map((n) => n.id));
  const byRound = new Map<number, ManagementBracketNode[]>();
  for (const n of mainNodes) {
    const r = Number.isFinite(n.roundIndex) ? n.roundIndex : 0;
    const arr = byRound.get(r) ?? [];
    arr.push(n);
    byRound.set(r, arr);
  }

  const sortedRoundKeys = Array.from(byRound.keys()).sort((a, b) => a - b);
  const inferred = new Map<string, { nextMatchId: string; nextSide: 'home' | 'away' }>();

  for (let idx = 0; idx < sortedRoundKeys.length - 1; idx++) {
    const curRound = byRound.get(sortedRoundKeys[idx]) ?? [];
    const nextRound = byRound.get(sortedRoundKeys[idx + 1]) ?? [];
    if (nextRound.length === 0) continue;

    for (let i = 0; i < curRound.length; i++) {
      const node = curRound[i];
      if (node.nextMatchId && mainIdSet.has(node.nextMatchId)) continue;
      const targetIdx = Math.min(Math.floor(i / 2), nextRound.length - 1);
      const target = nextRound[targetIdx];
      if (!target || target.id === node.id) continue;
      inferred.set(node.id, {
        nextMatchId: target.id,
        nextSide: i % 2 === 0 ? 'home' : 'away',
      });
    }
  }

  return nodes.map((n) => {
    const link = inferred.get(n.id);
    if (!link) return n;
    return {
      ...n,
      nextMatchId: link.nextMatchId,
      nextSide: n.nextSide ?? link.nextSide,
    };
  });
}

function toConnectorBracketMatch(node: ManagementBracketNode): BracketMatch {
  return {
    id: node.id,
    roundIndex: node.roundIndex,
    roundTitle: node.roundTitle,
    roomId: null,
    label: node.label,
    mode: node.mode ?? '2p-1v1',
    targetScore: node.targetScore ?? null,
    homeTeam: node.homeTeam,
    awayTeam: node.awayTeam,
    scoreHome: node.scoreHome,
    scoreAway: node.scoreAway,
    isBye: Boolean(node.isBye),
    status: normalizeMatchStatus(node.status),
    winner: node.winner,
    nextMatchId: node.nextMatchId ?? null,
    nextSide: node.nextSide ?? null,
    placementTier: node.placementTier ?? null,
    placementBadge: node.placementBadge,
    placementGroup: node.placementGroup,
  };
}

function statusPillClasses(tone: ManagementBracketStatusBadge['tone']): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-500/20 text-emerald-300';
    case 'amber':
      return 'bg-amber-500/20 text-amber-300';
    case 'orange':
      return 'bg-[#F05A1A]/25 text-[#F05A1A]';
    case 'red':
      return 'bg-red-500/25 text-red-200 ring-1 ring-red-400/50';
    case 'sky':
      return 'bg-sky-500/20 text-sky-300';
    default:
      return 'bg-slate-800 text-slate-300';
  }
}

export function ManagementStyleBracket({
  nodes,
  myTeamName,
  highlightMatchId,
  destMatchId,
  destTone = 'emerald',
  passedByeIds,
  getStatusBadge,
  renderCardFooter,
  onCardClick,
  onCardRef,
  getCardClassName,
  showPlacementSection = true,
  placementHeading,
  emptyMessage = 'No bracket matches available yet.',
  compact = false,
  initialZoom = 1,
  autoFit = false,
  className = '',
  layoutKey = '',
  cameraFocusMatchId = null,
  cameraFocusScale,
  animateResultMatchId = null,
  resultAnimStage = null,
  pauseCinema = false,
  dimUnfocused = false,
  pulseDestMatchId = null,
}: ManagementStyleBracketProps): JSX.Element {
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<number>(() => clampZoom(initialZoom));
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const userZoomedRef = useRef<boolean>(false);

  const [cameraState, setCameraState] = useState<CameraTransformState | null>(null);
  const prevCameraModeRef = useRef<'focus' | 'pullback' | null>(null);
  const pullbackDeadlineRef = useRef<number>(0);
  const pullbackTimerRef = useRef<number | null>(null);
  const enableAnimRafRef = useRef<number | null>(null);
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  const cancelPullbackIfActive = useCallback(() => {
    if (prevCameraModeRef.current !== 'pullback') return;
    if (pullbackTimerRef.current !== null) {
      window.clearTimeout(pullbackTimerRef.current);
      pullbackTimerRef.current = null;
    }
    prevCameraModeRef.current = null;
    setCameraState(null);
  }, []);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  const cleanMyTeam = normalizeTeam(myTeamName);
  const passedByeSet = useMemo(() => new Set(passedByeIds ?? []), [passedByeIds]);

  const linkedNodes = useMemo(() => inferBracketLinks(nodes), [nodes]);

  const { rounds, placementGroups, connectorMatches, grandFinalRoundIdx } = useMemo(() => {
    const mainList: ManagementBracketNode[] = [];
    const placementList: ManagementBracketNode[] = [];

    for (const n of linkedNodes) {
      if (isConsolationPlacementNode(n)) {
        placementList.push(n);
      } else {
        mainList.push(n);
      }
    }

    const roundMap = new Map<number, ManagementBracketNode[]>();
    for (const m of mainList) {
      const r = Number.isFinite(m.roundIndex) ? m.roundIndex : 0;
      const arr = roundMap.get(r) ?? [];
      arr.push(m);
      roundMap.set(r, arr);
    }

    const sortedRounds = Array.from(roundMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, list]) => list);

    const gfRoundIdx = sortedRounds.findIndex((list) => list.some((m) => isGrandFinalNode(m)));

    const groupsMap = new Map<
      string,
      Array<{ node: ManagementBracketNode; tier: string; badge: string }>
    >();
    for (const pm of placementList) {
      if (pm.isBye) continue;
      const meta = inferPlacementMeta(pm);
      const arr = groupsMap.get(meta.group) ?? [];
      arr.push({ node: pm, tier: meta.tier, badge: meta.badge });
      groupsMap.set(meta.group, arr);
    }

    return {
      rounds: sortedRounds,
      placementGroups: Array.from(groupsMap.entries()),
      connectorMatches: mainList.map(toConnectorBracketMatch),
      grandFinalRoundIdx: gfRoundIdx,
    };
  }, [linkedNodes]);

  // Measure untransformed natural content dimensions so scaled wrapper scrolls cleanly on desktop & mobile
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const update = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setNaturalSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rounds.length, placementGroups.length, linkedNodes.length, compact, layoutKey]);

  // Track visible scroll viewport dimensions for accurate Auto-Fit scaling on desktop & phones
  useLayoutEffect(() => {
    const el = viewportEl;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewportEl]);

  useEffect(() => {
    userZoomedRef.current = false;
  }, [layoutKey]);

  const computeFitZoom = useCallback((): number => {
    if (
      viewportSize.w <= 0 ||
      viewportSize.h <= 0 ||
      naturalSize.w <= 0 ||
      naturalSize.h <= 0
    ) {
      return clampZoom(initialZoom);
    }
    const padX = 12;
    const padY = 12;
    const fitW = (viewportSize.w - padX) / naturalSize.w;
    const fitH = (viewportSize.h - padY) / naturalSize.h;
    return clampZoom(Math.min(1, Math.max(MIN_ZOOM, Math.min(fitW, fitH))));
  }, [viewportSize.w, viewportSize.h, naturalSize.w, naturalSize.h, initialZoom]);

  useLayoutEffect(() => {
    if (cameraFocusMatchId) return;
    if (!autoFit || userZoomedRef.current) return;
    if (viewportSize.w <= 0 || viewportSize.h <= 0 || naturalSize.w <= 0 || naturalSize.h <= 0) {
      return;
    }
    const fit = computeFitZoom();
    if (Math.abs(fit - zoomRef.current) > 0.01) {
      zoomRef.current = fit;
      setZoom(fit);
    }
  }, [cameraFocusMatchId, autoFit, computeFitZoom, viewportSize.w, viewportSize.h, naturalSize.w, naturalSize.h]);

  // Cinematic GPU-accelerated camera focus & smooth pullback to overview
  useLayoutEffect(() => {
    const clearPending = () => {
      if (pullbackTimerRef.current !== null) {
        window.clearTimeout(pullbackTimerRef.current);
        pullbackTimerRef.current = null;
      }
      if (enableAnimRafRef.current !== null) {
        window.cancelAnimationFrame(enableAnimRafRef.current);
        enableAnimRafRef.current = null;
      }
    };
    clearPending();

    const contentEl = contentRef.current;
    if (!viewportEl || !contentEl) return clearPending;

    const vw = viewportSize.w || viewportEl.clientWidth;
    const vh = viewportSize.h || viewportEl.clientHeight;
    if (vw <= 0 || vh <= 0) return clearPending;

    let handledFocus = false;
    if (cameraFocusMatchId) {
      const cardEl = findMatchCardEl(contentEl, cameraFocusMatchId);
      const box = cardEl ? getLocalBoxRelativeTo(cardEl, contentEl) : null;
      if (box) {
        handledFocus = true;
        const target = cameraFocusScale ?? 1.48;
        const maxFitW = (vw * 0.8) / Math.max(box.w, 1);
        const maxFitH = (vh * 0.72) / Math.max(box.h, 1);
        const focusScale = clampZoom(Math.max(0.68, Math.min(target, maxFitW, maxFitH)));
        const cx = box.x + box.w * 0.5;
        const cy = box.y + box.h * 0.5;
        const tx = vw * 0.5 - cx * focusScale;
        const ty = vh * 0.5 - cy * focusScale;

        viewportEl.scrollLeft = 0;
        viewportEl.scrollTop = 0;

        const hadActiveCamera = prevCameraModeRef.current !== null;
        prevCameraModeRef.current = 'focus';
        setCameraState({
          tx,
          ty,
          scale: focusScale,
          animate: hadActiveCamera,
          mode: 'focus',
        });

        if (!hadActiveCamera && !prefersReducedMotion) {
          enableAnimRafRef.current = window.requestAnimationFrame(() => {
            enableAnimRafRef.current = null;
            setCameraState((prev) =>
              prev && prev.mode === 'focus' && !prev.animate
                ? { ...prev, animate: true }
                : prev,
            );
          });
        }
      }
    }

    if (
      !handledFocus &&
      (prevCameraModeRef.current === 'focus' || prevCameraModeRef.current === 'pullback')
    ) {
      const nw = naturalSize.w || contentEl.offsetWidth;
      const nh = naturalSize.h || contentEl.offsetHeight;
      if (nw <= 0 || nh <= 0) {
        prevCameraModeRef.current = null;
        setCameraState(null);
        return clearPending;
      }

      const fitZoom = computeFitZoom();
      userZoomedRef.current = false;
      zoomRef.current = fitZoom;
      setZoom(fitZoom);

      const txOverview = Math.max(4, 4 + (vw - 8 - nw * fitZoom) * 0.5);
      const tyOverview = Math.max(4, 4 + (vh - 20 - nh * fitZoom) * 0.5);

      const now = performance.now();
      if (prevCameraModeRef.current === 'focus') {
        pullbackDeadlineRef.current = now + (prefersReducedMotion ? 20 : 940);
      }
      const remaining = Math.max(0, pullbackDeadlineRef.current - now);
      if (remaining <= 16) {
        prevCameraModeRef.current = null;
        setCameraState(null);
        return clearPending;
      }

      prevCameraModeRef.current = 'pullback';
      setCameraState({
        tx: txOverview,
        ty: tyOverview,
        scale: fitZoom,
        animate: true,
        mode: 'pullback',
      });

      pullbackTimerRef.current = window.setTimeout(() => {
        pullbackTimerRef.current = null;
        prevCameraModeRef.current = null;
        setCameraState(null);
      }, remaining);
    }

    return clearPending;
  }, [
    cameraFocusMatchId,
    cameraFocusScale,
    viewportEl,
    viewportSize.w,
    viewportSize.h,
    naturalSize.w,
    naturalSize.h,
    computeFitZoom,
    prefersReducedMotion,
    linkedNodes.length,
    layoutKey,
  ]);

  // Ctrl/Cmd + Wheel zoom on desktop AND native 2-finger pinch-to-zoom on phones/tablets
  useEffect(() => {
    const el = viewportEl;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (prevCameraModeRef.current === 'focus') return;
      cancelPullbackIfActive();
      e.preventDefault();
      userZoomedRef.current = true;
      const prevZoom = zoomRef.current;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextZoom = clampZoom(prevZoom * factor);
      if (nextZoom === prevZoom) return;

      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;
      const contentX = (el.scrollLeft + pointerX) / prevZoom;
      const contentY = (el.scrollTop + pointerY) / prevZoom;

      zoomRef.current = nextZoom;
      setZoom(nextZoom);

      window.requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, contentX * nextZoom - pointerX);
        el.scrollTop = Math.max(0, contentY * nextZoom - pointerY);
      });
    };

    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchContentX = 0;
    let pinchContentY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2 || prevCameraModeRef.current === 'focus') {
        pinchStartDist = 0;
        return;
      }
      cancelPullbackIfActive();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchStartZoom = zoomRef.current;
      const rect = el.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const midY = (t0.clientY + t1.clientY) / 2 - rect.top;
      pinchContentX = (el.scrollLeft + midX) / pinchStartZoom;
      pinchContentY = (el.scrollTop + midY) / pinchStartZoom;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || pinchStartDist <= 10) return;
      e.preventDefault();
      userZoomedRef.current = true;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const nextZoom = clampZoom(pinchStartZoom * (dist / pinchStartDist));
      if (Math.abs(nextZoom - zoomRef.current) < 0.005) return;
      const rect = el.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const midY = (t0.clientY + t1.clientY) / 2 - rect.top;
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
      window.requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, pinchContentX * nextZoom - midX);
        el.scrollTop = Math.max(0, pinchContentY * nextZoom - midY);
      });
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [viewportEl, cancelPullbackIfActive]);

  const stepZoom = useCallback(
    (delta: number) => {
      cancelPullbackIfActive();
      userZoomedRef.current = true;
      setZoom((prev) => {
        const next = clampZoom(prev + delta);
        zoomRef.current = next;
        return next;
      });
    },
    [cancelPullbackIfActive],
  );

  const fitView = useCallback(() => {
    cancelPullbackIfActive();
    userZoomedRef.current = false;
    const next = computeFitZoom();
    zoomRef.current = next;
    setZoom(next);
    if (viewportEl) {
      viewportEl.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  }, [cancelPullbackIfActive, computeFitZoom, viewportEl]);

  const resetView = useCallback(() => {
    cancelPullbackIfActive();
    userZoomedRef.current = true;
    zoomRef.current = 1;
    setZoom(1);
    if (viewportEl) {
      viewportEl.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  }, [cancelPullbackIfActive, viewportEl]);

  // Mouse drag-to-pan on desktop while preserving native smooth touch scrolling on phones/tablets
  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (prevCameraModeRef.current === 'focus') return;
      cancelPullbackIfActive();
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea, [data-bracket-interactive="true"]')) {
        return;
      }
      const el = e.currentTarget;
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
      };
      setDragging(true);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture failures
      }
    },
    [cancelPullbackIfActive],
  );

  const handlePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const el = e.currentTarget;
    el.scrollLeft = dragRef.current.scrollLeft - (e.clientX - dragRef.current.startX);
    el.scrollTop = dragRef.current.scrollTop - (e.clientY - dragRef.current.startY);
  }, []);

  const handlePointerEnd = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }, []);

  const renderMatchCard = (m: ManagementBracketNode) => {
    const statusNorm = normalizeMatchStatus(m.status);
    const isFinished = statusNorm === 'FINISHED';
    const isLive = statusNorm === 'LIVE';
    const isBye = Boolean(m.isBye);
    const isDest = Boolean(destMatchId && m.id === destMatchId);
    const isHighlight = Boolean(highlightMatchId && m.id === highlightMatchId);
    const isPassedBye = passedByeSet.has(m.id);

    const hasWinnerSide = m.winner === 'home' || m.winner === 'away';
    const isResultFinished = isFinished || hasWinnerSide;
    const isGfCard = isGrandFinalNode(m);
    const isGfFinished = isGfCard && isResultFinished && Boolean(m.winner);
    const homeWon = isResultFinished && m.winner === 'home';
    const awayWon = isResultFinished && m.winner === 'away';
    const homeLost = isResultFinished && m.winner === 'away';
    const awayLost = isResultFinished && m.winner === 'home';

    const isCameraFocused = Boolean(cameraFocusMatchId && m.id === cameraFocusMatchId);
    const isDimmed = Boolean(dimUnfocused && cameraFocusMatchId && !isCameraFocused);
    const isResultTarget = Boolean(
      animateResultMatchId && m.id === animateResultMatchId && isResultFinished,
    );
    const effectiveResultStage = isResultTarget
      ? prefersReducedMotion && resultAnimStage === 'lock'
        ? 'hold'
        : resultAnimStage ?? 'eliminate'
      : null;
    const isPreElimLock = effectiveResultStage === 'lock';
    const isAnimatingResult =
      effectiveResultStage === 'eliminate' || effectiveResultStage === 'hold';
    const isPulsingDest = Boolean(pulseDestMatchId && m.id === pulseDestMatchId);
    const hasAdvancingTarget = Boolean(destMatchId || m.nextMatchId);
    const isPlacementLoserSlide = Boolean(destMatchId && destTone === 'amber');

    const homeIsBye = isBye && normalizeTeam(m.homeTeam) === 'BYE';
    const awayIsBye = isBye && (!homeIsBye || normalizeTeam(m.awayTeam) === 'BYE');
    const homeDisplay = homeIsBye ? 'BYE' : m.homeTeam || 'TBD';
    const awayDisplay = awayIsBye ? 'BYE' : m.awayTeam || 'TBD';

    const isMyHome = Boolean(
      cleanMyTeam && !homeIsBye && normalizeTeam(homeDisplay) === cleanMyTeam,
    );
    const isMyAway = Boolean(
      cleanMyTeam && !awayIsBye && normalizeTeam(awayDisplay) === cleanMyTeam,
    );

    const customBadge = getStatusBadge?.(m) ?? null;
    const badge: ManagementBracketStatusBadge = customBadge ?? (
      isPulsingDest
        ? { label: 'NEXT BATTLE', tone: destTone === 'amber' ? 'amber' : 'emerald' }
        : isDest
          ? { label: 'NEXT ROOM', tone: destTone === 'amber' ? 'amber' : 'emerald' }
          : isPassedBye
            ? { label: 'BYE PASS', tone: 'amber' }
            : isBye
              ? { label: 'BYE', tone: 'amber' }
              : isGfFinished
                ? { label: 'DONE', tone: 'amber' }
                : isFinished
                  ? { label: 'DONE', tone: 'emerald' }
                  : isLive
                    ? { label: 'LIVE', tone: 'orange' }
                    : statusNorm === 'POSITIONING'
                      ? { label: 'READY', tone: 'sky' }
                      : { label: 'WAITING', tone: 'sky' }
    );

    const showFormatRow = !isBye && (m.mode !== undefined || m.targetScore !== undefined);
    const extraCardClass = getCardClassName?.(m) ?? '';
    const cardFooter = renderCardFooter?.(m) ?? null;

    const baseCardTone = isBye
      ? 'border-amber-500/40 bg-amber-500/5'
      : isPulsingDest
        ? destTone === 'amber'
          ? 'border-amber-300 bg-amber-500/18 msb-dest-halo-amber'
          : 'border-emerald-300 bg-emerald-500/18 msb-dest-halo-emerald'
        : isDest
          ? destTone === 'amber'
            ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/45'
            : 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/45'
          : isPassedBye
            ? 'border-amber-400 bg-amber-500/15'
            : isGfFinished
              ? 'border-amber-400/90 bg-[#0b1322] shadow-[0_0_24px_rgba(251,191,36,0.22)]'
              : isHighlight
                ? 'border-sky-400 bg-sky-500/12'
                : isLive
                  ? 'border-[#F05A1A]/75 bg-slate-900/95'
                  : isFinished
                    ? 'border-emerald-500/40 bg-slate-900/75'
                    : 'border-slate-700/80 bg-slate-900/90';

    const renderTeamRow = (side: 'home' | 'away') => {
      const isHome = side === 'home';
      const display = isHome ? homeDisplay : awayDisplay;
      const isByeRow = isHome ? homeIsBye : awayIsBye;
      const won = isHome ? homeWon : awayWon;
      const lost = isHome ? homeLost : awayLost;
      const isMe = isHome ? isMyHome : isMyAway;
      const score = isHome ? m.scoreHome : m.scoreAway;
      const dot = isHome ? m.homeStatusDot : m.awayStatusDot;
      const isTbd = !isByeRow && isPlaceholderTeam(display);
      const animateWinRow = isAnimatingResult && won;
      const animateLoseRow = isAnimatingResult && lost;
      const showOutcomeVisuals = !isPreElimLock;
      const showWonState = showOutcomeVisuals && won;
      const showLostState = showOutcomeVisuals && lost;
      const highlightDestSlot = isPulsingDest && isMe && !isFinished;
      const winStampLabel = isGfFinished
        ? '1ST · WIN'
        : animateWinRow && hasAdvancingTarget
          ? 'ADVANCES'
          : 'WIN';
      const loseStampLabel = isGfFinished
        ? '2ND · LOSE'
        : animateLoseRow && !isPlacementLoserSlide
          ? 'ELIMINATED'
          : 'LOSE';

      const rowClasses = isByeRow
        ? 'border-dashed border-amber-500/40 bg-amber-500/10'
        : isPreElimLock
          ? isMe
            ? 'border-sky-400/75 bg-sky-500/15'
            : 'border-slate-600/80 bg-slate-900/95'
          : animateWinRow
            ? isGfFinished
              ? 'msb-gold-win-row border-amber-300 bg-amber-500/30 ring-1 ring-amber-300/85'
              : 'msb-win-row border-emerald-300 bg-emerald-500/35 ring-1 ring-emerald-300/85'
            : animateLoseRow
              ? isGfFinished
                ? 'msb-lose-row border-rose-400 bg-rose-500/30 ring-1 ring-rose-400/80'
                : 'msb-lose-row border-red-400 bg-red-500/35 ring-1 ring-red-400/80'
              : showWonState
                ? isGfFinished
                  ? 'border-amber-400 bg-amber-500/20'
                  : 'border-emerald-400 bg-emerald-500/25'
                : showLostState
                  ? isGfFinished
                    ? 'border-rose-500/85 bg-rose-500/20'
                    : 'border-red-500/80 bg-red-500/20'
                  : highlightDestSlot
                    ? destTone === 'amber'
                      ? 'border-amber-300 bg-amber-500/25 ring-1 ring-amber-300/70'
                      : 'border-emerald-300 bg-emerald-500/25 ring-1 ring-emerald-300/70'
                    : dot === 'ready'
                      ? 'border-emerald-400/90 bg-emerald-500/[0.12]'
                      : dot === 'registered'
                        ? 'border-amber-400/85 bg-amber-500/[0.10]'
                        : dot === 'not-ready'
                          ? 'border-rose-500/90 bg-rose-500/[0.12]'
                          : isMe
                            ? 'border-sky-400/75 bg-sky-500/15'
                            : 'border-slate-800 bg-slate-950/80';

      if (isBye && !isHome && !homeIsBye) {
        return (
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-2 py-1">
            <span className="truncate font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              BYE · Auto-Advances
            </span>
          </div>
        );
      }

      return (
        <div
          data-elim-row={animateLoseRow ? 'eliminated' : animateWinRow ? 'winner' : undefined}
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${rowClasses}`}
        >
          {animateWinRow && (
            <span
              aria-hidden="true"
              className={isGfFinished ? 'msb-gold-win-sheen' : 'msb-win-sheen'}
            />
          )}
          {animateLoseRow && (
            <span aria-hidden="true" className="msb-elim-crimson-flash" />
          )}
          <div className="relative z-10 flex min-w-0 flex-1 items-center gap-1.5">
            {dot && !isResultFinished && !isByeRow && (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  dot === 'ready'
                    ? 'bg-emerald-400'
                    : dot === 'registered'
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                }`}
                aria-hidden="true"
              />
            )}
            <span className="relative inline-flex min-w-0 max-w-full items-center">
              <span
                className={`min-w-0 truncate font-mono text-[11px] font-bold uppercase ${
                  isByeRow
                    ? 'text-amber-300'
                    : showWonState
                      ? isGfFinished
                        ? 'text-amber-100'
                        : animateWinRow
                          ? 'text-emerald-100'
                          : 'text-emerald-200'
                      : showLostState
                        ? animateLoseRow
                          ? 'msb-elim-loser-dim text-red-100'
                          : isGfFinished
                            ? 'text-rose-200 line-through decoration-rose-400/75'
                            : 'text-red-200 line-through decoration-red-400/70'
                        : isTbd
                          ? 'text-slate-500'
                          : 'text-white'
                }`}
                title={display}
              >
                {display}
              </span>
              {animateLoseRow && (
                <span
                  aria-hidden="true"
                  data-elim-slash="true"
                  className="msb-elim-slash pointer-events-none absolute left-[-3px] right-[-3px] top-1/2 h-[2.5px] rounded-full bg-gradient-to-r from-red-500 via-rose-300 to-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]"
                />
              )}
            </span>
            {isMe && (
              <span className="shrink-0 rounded bg-sky-500/25 px-1 py-0.5 font-mono text-[8px] font-extrabold uppercase text-sky-200">
                YOU
              </span>
            )}
          </div>

          <div className="relative z-10 flex shrink-0 items-center gap-1">
            {showWonState && (
              <span
                data-elim-stamp={animateWinRow ? 'win' : undefined}
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950 ${
                  isGfFinished
                    ? animateWinRow
                      ? 'msb-stamp-win bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.85)]'
                      : 'bg-amber-400'
                    : animateWinRow
                      ? 'msb-stamp-win bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.85)]'
                      : 'bg-emerald-500'
                }`}
              >
                {isGfFinished && <Crown className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />}
                {winStampLabel}
              </span>
            )}
            {showLostState && (
              <span
                data-elim-stamp={animateLoseRow ? 'eliminated' : undefined}
                className={`rounded px-1 py-0.5 font-mono text-[8px] font-extrabold tracking-wide text-white ${
                  isGfFinished
                    ? animateLoseRow
                      ? 'msb-stamp-lose bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.88)]'
                      : 'bg-rose-500'
                    : animateLoseRow
                      ? 'msb-stamp-lose border border-red-300/65 bg-red-600 shadow-[0_0_14px_rgba(239,68,68,0.9)]'
                      : 'bg-red-500/85'
                }`}
              >
                {loseStampLabel}
              </span>
            )}
            {!isBye && (
              <span
                className={`font-mono text-xs font-extrabold tabular-nums ${
                  showWonState
                    ? isGfFinished
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                    : showLostState
                      ? animateLoseRow
                        ? 'msb-elim-loser-dim text-red-300'
                        : isGfFinished
                          ? 'text-rose-300'
                          : 'text-red-300'
                      : isHome
                        ? 'text-sky-300'
                        : 'text-[#F05A1A]'
                }`}
              >
                {score}
              </span>
            )}
          </div>
        </div>
      );
    };

    return (
      <div
        key={m.id}
        ref={onCardRef ? (el) => onCardRef(m.id, el) : undefined}
        data-bracket-match-id={m.id}
        data-bracket-interactive={onCardClick ? 'true' : undefined}
        onClick={onCardClick ? () => onCardClick(m) : undefined}
        className={`flex flex-col gap-1.5 rounded-xl border transition-[opacity,filter,border-color,background-color,box-shadow] duration-500 ${
          compact ? 'p-2' : 'p-2.5'
        } ${baseCardTone} ${
          isDimmed
            ? 'opacity-35 saturate-50'
            : isCameraFocused
              ? `z-20 opacity-100 ${
                  !isPulsingDest
                    ? isGfFinished
                      ? 'msb-card-focus-pop shadow-[0_0_32px_rgba(251,191,36,0.34)]'
                      : 'msb-card-focus-pop shadow-[0_0_28px_rgba(56,189,248,0.24)]'
                    : ''
                }`
              : ''
        } ${
          onCardClick ? 'cursor-pointer hover:border-sky-400/75' : ''
        } ${extraCardClass}`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              {isLive && (
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F05A1A] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#F05A1A]" />
                </span>
              )}
              {isGfFinished && (
                <Crown className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
              )}
              <span
                className={`truncate whitespace-nowrap font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                  isGfFinished ? 'text-amber-300' : 'text-sky-300'
                }`}
              >
                {m.label}
              </span>
            </div>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${statusPillClasses(badge.tone)}`}
            >
              {badge.label}
            </span>
          </div>

          {showFormatRow && (
            <div className="flex items-center gap-1">
              {m.mode !== undefined && (
                <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                  {modeShortLabel(m.mode)}
                </span>
              )}
              {m.targetScore !== undefined && (
                <span className="whitespace-nowrap rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                  {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
                </span>
              )}
            </div>
          )}
        </div>

        {renderTeamRow('home')}
        {renderTeamRow('away')}

        {isBye && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[8.5px] font-bold leading-tight text-amber-200">
            BYE · Distributed to this stage after the next room game
          </div>
        )}

        {isPulsingDest && (
          <div
            className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-[0.14em] ${
              destTone === 'amber'
                ? 'border-amber-300/65 bg-amber-500/20 text-amber-200'
                : 'border-emerald-300/65 bg-emerald-500/20 text-emerald-200'
            }`}
          >
            <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-80 ${
                  destTone === 'amber' ? 'bg-amber-300' : 'bg-emerald-300'
                }`}
              />
              <span
                className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                  destTone === 'amber' ? 'bg-amber-300' : 'bg-emerald-300'
                }`}
              />
            </span>
            <span>ENTERING…</span>
          </div>
        )}

        {cardFooter && <div data-bracket-interactive="true">{cardFooter}</div>}
      </div>
    );
  };

  if (rounds.length === 0 && placementGroups.length === 0) {
    return (
      <div
        className={`flex h-full w-full min-h-0 min-w-0 items-center justify-center rounded-xl border border-white/[0.06] bg-[#060b16]/80 p-6 text-center font-mono text-xs text-slate-400 ${className}`}
      >
        {emptyMessage}
      </div>
    );
  }

  const colMin = compact ? '176px' : '188px';
  const colMax = rounds.length === 1 ? (compact ? '250px' : '270px') : compact ? '210px' : '224px';
  const scaledW = naturalSize.w > 0 ? Math.ceil(naturalSize.w * zoom) : undefined;
  const scaledH = naturalSize.h > 0 ? Math.ceil(naturalSize.h * zoom) : undefined;
  const cameraActive = cameraState !== null;
  const displayZoom = cameraState ? cameraState.scale : zoom;
  const hasCinemaStyles = Boolean(
    cameraFocusMatchId || animateResultMatchId || pulseDestMatchId || cameraActive,
  );

  return (
    <div
      className={`relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#060b16]/80 ${
        pauseCinema ? 'msb-cinema-paused' : ''
      } ${className}`}
    >
      {hasCinemaStyles && <style>{BRACKET_CINEMA_KEYFRAMES}</style>}
      {/* Scrollable + Desktop Drag-Pan + Ctrl+Scroll Zoom Viewport (safe centering never clips top/left!) */}
      <div
        ref={setViewportEl}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onDoubleClick={(e) => {
          if (prevCameraModeRef.current === 'focus') return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, a, input, [data-bracket-interactive="true"]')) return;
          if (autoFit) fitView();
          else resetView();
        }}
        title="Pinch or Ctrl+Scroll to zoom · Drag to pan · Double-click to fit"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: cameraActive ? 'none' : 'pan-x pan-y',
        }}
        className={`relative block min-h-0 flex-1 overscroll-contain ${
          cameraActive
            ? 'cursor-default select-none overflow-hidden'
            : `overflow-auto touch-pan-x touch-pan-y ${dragging ? 'cursor-grabbing select-none' : 'cursor-grab'}`
        }`}
      >
        <div
          className={
            cameraActive
              ? 'relative h-full w-full'
              : 'flex min-h-full w-max min-w-full items-center justify-center p-1 pb-4'
          }
        >
          <div
            className={cameraActive ? 'relative h-full w-full' : 'relative shrink-0'}
            style={
              cameraActive
                ? undefined
                : scaledW && scaledH
                  ? { width: `${scaledW}px`, height: `${scaledH}px` }
                  : undefined
            }
          >
          <div
            ref={contentRef}
            className={`inline-flex w-max flex-col items-center ${
              compact ? 'gap-4 p-2.5 sm:p-4' : 'gap-5 p-3.5 sm:p-5'
            }`}
            style={
              cameraActive && cameraState
                ? {
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    transform: `translate3d(${cameraState.tx.toFixed(1)}px, ${cameraState.ty.toFixed(1)}px, 0) scale(${cameraState.scale})`,
                    transformOrigin: '0 0',
                    transition:
                      cameraState.animate && !prefersReducedMotion
                        ? cameraState.mode === 'focus'
                          ? 'transform 1350ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'transform 900ms cubic-bezier(0.22, 1, 0.36, 1)'
                        : 'none',
                    willChange: 'transform',
                  }
                : {
                    position: scaledW && scaledH ? 'absolute' : 'relative',
                    left: 0,
                    top: 0,
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top left',
                  }
            }
          >
            {/* MAIN HORIZONTAL KNOCKOUT TREE WITH SVG ELBOW CONNECTORS */}
            {rounds.length > 0 && (
              <div
                ref={stageRef}
                className={`relative grid items-center justify-center ${
                  compact ? 'gap-x-8 gap-y-2.5' : 'gap-x-10 gap-y-3'
                }`}
                style={{
                  gridTemplateColumns: `repeat(${Math.max(rounds.length, 1)}, minmax(${colMin}, ${colMax}))`,
                }}
              >
                <BracketConnectorOverlay
                  containerRef={stageRef}
                  matches={connectorMatches}
                  layoutKey={`${rounds.length}-${connectorMatches.length}-${naturalSize.w}x${naturalSize.h}-${compact ? 'c' : 'f'}-${layoutKey}`}
                  activePathFromId={pulseDestMatchId ? highlightMatchId ?? null : null}
                  activePathToId={pulseDestMatchId ?? null}
                  activePathTone={destTone}
                />
                {rounds.map((roundMatches, rIdx) => {
                  const isFinalCol =
                    rIdx === rounds.length - 1 || (grandFinalRoundIdx >= 0 && rIdx === grandFinalRoundIdx);
                  const colTitle =
                    roundMatches.find((m) => isGrandFinalNode(m))?.roundTitle ||
                    roundMatches[0]?.roundTitle ||
                    `Round ${rIdx + 1}`;
                  return (
                    <div
                      key={`round-${rIdx}`}
                      className="relative z-10 flex flex-col justify-around gap-3"
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isFinalCol && (
                          <Crown className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
                        )}
                        <span
                          className={`text-center font-mono text-[10px] font-bold uppercase tracking-wider ${
                            isFinalCol ? 'text-amber-400' : 'text-slate-400'
                          }`}
                        >
                          {colTitle}
                        </span>
                      </div>
                      {roundMatches.map(renderMatchCard)}
                    </div>
                  );
                })}
              </div>
            )}

            {/* LOWER PLACEMENT MATCHES (Consolation matches ONLY — Grand Final never appears here) */}
            {showPlacementSection && placementGroups.length > 0 && (
              <div className="flex w-full flex-col items-center gap-4 border-t border-white/[0.08] pt-5">
                <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90">
                  {placementHeading || 'Placement Matches'}
                </span>
                <div className="flex w-full flex-col items-center gap-4">
                  {placementGroups.map(([groupLabel, items]) => {
                    const showGroupHeader =
                      items.length > 1 ||
                      (items[0] &&
                        items[0].badge.trim().toUpperCase() !== groupLabel.trim().toUpperCase());
                    return (
                      <div
                        key={groupLabel}
                        className="flex w-full flex-col items-center gap-2 rounded-2xl border border-white/[0.06] bg-[#070d19]/70 px-4 py-3"
                      >
                        {showGroupHeader && (
                          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                            {groupLabel}
                          </span>
                        )}
                        <div className="flex flex-wrap items-start justify-center gap-3">
                          {items.map(({ node: pm, tier, badge }) => (
                            <div key={pm.id} className="flex w-[210px] flex-col gap-1.5">
                              <span
                                className={`text-center font-display text-xs font-black uppercase tracking-wider ${
                                  tier === '2nd-place'
                                    ? 'text-amber-300'
                                    : tier === '3rd-place'
                                      ? 'text-orange-400'
                                      : tier === '5th-place' || tier === '5th-sf'
                                        ? 'text-emerald-400'
                                        : 'text-sky-400'
                                }`}
                              >
                                {badge}
                              </span>
                              {renderMatchCard(pm)}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
      </div>

      {/* Dedicated Non-Overlapping Zoom Footer Strip (Never covers Placement Matches on Desktop or Phone!) */}
      <div
        data-bracket-interactive="true"
        onPointerDown={(e) => e.stopPropagation()}
        className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] bg-[#070d19]/95 px-2.5 py-1.5 font-mono text-[10px] text-[#cbd5e1]"
      >
        <span className="truncate text-[9.5px] text-[#7e93b0]">
          <span className="hidden sm:inline">Ctrl+Scroll · Drag to pan</span>
          <span className="sm:hidden">Pinch to zoom · Swipe to scroll</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={fitView}
            aria-label="Fit entire bracket to screen"
            title="Fit entire bracket to screen"
            className="inline-flex h-7 cursor-pointer items-center justify-center rounded border border-sky-400/35 bg-sky-500/12 px-2 font-bold text-sky-200 transition-colors hover:bg-sky-500/25 hover:text-white sm:h-6"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() => stepZoom(-0.15)}
            aria-label="Zoom out bracket"
            title="Zoom out bracket"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#040914] font-bold text-white transition-colors hover:bg-white/[0.1] sm:h-6 sm:w-6"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset bracket zoom to 100%"
            title="Reset bracket zoom to 100%"
            className="inline-flex h-7 min-w-[44px] cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#040914] px-1.5 font-bold tabular-nums text-[#fcd34d] transition-colors hover:bg-white/[0.1] sm:h-6"
          >
            {Math.round(displayZoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => stepZoom(0.15)}
            aria-label="Zoom in bracket"
            title="Zoom in bracket"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#040914] font-bold text-white transition-colors hover:bg-white/[0.1] sm:h-6 sm:w-6"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
