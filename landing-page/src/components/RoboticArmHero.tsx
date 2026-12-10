import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface RoboticArmHeroProps {
  onStartTrial: () => void;
  onExploreTracks: () => void;
  /** Compact embedded mode inside a pinned horizontal panel (no 100svh min-height, no duplicate id/h1) */
  embedded?: boolean;
}

const VIEW_W = 600;
const VIEW_H = 392;
const BASE_X = 118;
const BASE_Y = 336;
const L1 = 198;
const L2 = 168;
const GRIP_OFFSET = 30;
const L2_TOTAL = L2 + GRIP_OFFSET;
const R_MIN = 58;
const R_MAX = L1 + L2_TOTAL - 14;

// Calm parked standby pose between Circuit Board and Parts Tray
const STANDBY_TARGET = { x: 288, y: 220 };

interface Point {
  x: number;
  y: number;
}

interface LabSpec {
  index: number;
  code: string;
  name: string;
  boardTitle: string;
  parts: string[];
  sockets: Point[];
  tracePath: string;
  controlSocketIndex: number;
  actionLabel: string;
  liveStatus: string;
  idleStatus: string;
  liveColor: string;
}

const SOCKETS_4: Point[] = [
  { x: 222, y: 128 },
  { x: 286, y: 128 },
  { x: 350, y: 128 },
  { x: 414, y: 128 },
];

const SOCKETS_5: Point[] = [
  { x: 240, y: 106 },
  { x: 314, y: 106 },
  { x: 388, y: 106 },
  { x: 277, y: 158 },
  { x: 351, y: 158 },
];

const SOCKETS_6: Point[] = [
  { x: 240, y: 106 },
  { x: 314, y: 106 },
  { x: 388, y: 106 },
  { x: 240, y: 158 },
  { x: 314, y: 158 },
  { x: 388, y: 158 },
];

const TRAY_SLOTS_6: Point[] = [
  { x: 288, y: 282 },
  { x: 360, y: 282 },
  { x: 432, y: 282 },
  { x: 288, y: 334 },
  { x: 360, y: 334 },
  { x: 432, y: 334 },
];

const LAB_TASKS: LabSpec[] = [
  {
    index: 0,
    code: '01',
    name: 'Series Light Circuit',
    boardTitle: 'SERIES LIGHT CIRCUIT · 9V DC',
    parts: ['BATTERY', 'RESISTOR', 'SWITCH', 'LIGHT'],
    sockets: SOCKETS_4,
    tracePath:
      'M 222 108 L 222 92 L 286 92 L 286 108 M 311 128 L 325 128 M 375 128 L 389 128 M 414 148 L 414 166 L 222 166 L 222 148',
    controlSocketIndex: 2,
    actionLabel: 'Flip switch',
    liveStatus: 'LIGHT: ON · 9.0V',
    idleStatus: 'LIGHT: OFF',
    liveColor: '#fbbf24',
  },
  {
    index: 1,
    code: '02',
    name: 'Blinking Christmas Tree LEDs',
    boardTitle: 'ARDUINO 3-LED CHASER · 9V DC',
    parts: ['BATTERY', 'SWITCH', 'ARDUINO', 'RED LED', 'BLUE LED', 'GREEN LED'],
    sockets: SOCKETS_6,
    tracePath:
      'M 265 106 L 289 106 M 339 106 L 363 106 M 388 124 L 388 140 M 388 132 L 314 132 L 314 140 M 314 132 L 240 132 L 240 140 M 240 176 L 240 184 L 388 184 L 388 176 M 240 184 L 204 184 L 204 106 L 215 106',
    controlSocketIndex: 1,
    actionLabel: 'Flip switch',
    liveStatus: 'BLINK: ON · R/B/G',
    idleStatus: 'BLINK: OFF',
    liveColor: '#22c55e',
  },
  {
    index: 2,
    code: '03',
    name: 'DC Motor Wheel Drive',
    boardTitle: 'ARDUINO + L298N MOTOR DRIVE · 9V',
    parts: ['BATTERY', 'SWITCH', 'ARDUINO', 'L298N', 'MOTOR'],
    sockets: SOCKETS_5,
    tracePath:
      'M 265 106 L 289 106 M 339 106 L 363 106 M 388 124 L 388 134 L 277 134 L 277 140 M 302 158 L 326 158 M 351 176 L 351 184 L 204 184 L 204 106 L 215 106',
    controlSocketIndex: 1,
    actionLabel: 'Flip switch',
    liveStatus: 'MOTOR: 240 RPM',
    idleStatus: 'MOTOR: IDLE',
    liveColor: '#f05a1a',
  },
  {
    index: 3,
    code: '04',
    name: 'Ultrasonic Radar Alarm',
    boardTitle: 'ARDUINO ULTRASONIC RADAR · 5V',
    parts: ['BATTERY', 'ARDUINO', 'RESISTOR', 'SONAR', 'BUZZER'],
    sockets: SOCKETS_5,
    tracePath:
      'M 265 106 L 289 106 M 339 106 L 363 106 M 388 124 L 388 134 L 277 134 L 277 140 M 302 158 L 326 158 M 351 176 L 351 184 L 204 184 L 204 106 L 215 106',
    controlSocketIndex: 3,
    actionLabel: 'Arm radar',
    liveStatus: 'RADAR: ARMED',
    idleStatus: 'RADAR: IDLE',
    liveColor: '#38bdf8',
  },
  {
    index: 4,
    code: '05',
    name: 'Autonomous Line-Follower Core',
    boardTitle: 'ARDUINO PID LINE-FOLLOWER · 5V',
    parts: ['BATTERY', 'IR ARRAY', 'ARDUINO', 'DRIVER', 'SERVO'],
    sockets: SOCKETS_5,
    tracePath:
      'M 265 106 L 289 106 M 339 106 L 363 106 M 388 124 L 388 134 L 277 134 L 277 140 M 302 158 L 326 158 M 351 176 L 351 184 L 204 184 L 204 106 L 215 106',
    controlSocketIndex: 2,
    actionLabel: 'Run PID',
    liveStatus: 'PID: LOCKED',
    idleStatus: 'PID: IDLE',
    liveColor: '#f05a1a',
  },
];

const BOARD_BOUNDS = { minX: 184, maxX: 468, minY: 62, maxY: 198 };

interface SensorNode {
  id: number;
  x: number;
  y: number;
}

const SENSOR_NODES: SensorNode[] = [
  { id: 1, x: 74, y: 90 },
  { id: 2, x: 146, y: 84 },
  { id: 3, x: 502, y: 88 },
  { id: 4, x: 554, y: 134 },
  { id: 5, x: 74, y: 178 },
  { id: 6, x: 152, y: 204 },
  { id: 7, x: 244, y: 222 },
  { id: 8, x: 356, y: 222 },
  { id: 9, x: 492, y: 214 },
  { id: 10, x: 554, y: 238 },
  { id: 11, x: 544, y: 318 },
  { id: 12, x: 206, y: 314 },
];

interface IkSolution {
  theta1Rad: number;
  theta2Rad: number;
  theta1Deg: number;
  theta2Deg: number;
  wristDeg: number;
  elbowX: number;
  elbowY: number;
  wristX: number;
  wristY: number;
  tipX: number;
  tipY: number;
  mmX: number;
  mmY: number;
}

function solveTwoDofIk(targetX: number, targetY: number): IkSolution {
  const rawDx = targetX - BASE_X;
  const rawDy = targetY - BASE_Y;
  const rawDist = Math.hypot(rawDx, rawDy) || 1;
  const clampedDist = Math.min(R_MAX, Math.max(R_MIN, rawDist));

  const dx = (rawDx / rawDist) * clampedDist;
  const dy = (rawDy / rawDist) * clampedDist;

  const tipX = BASE_X + dx;
  const tipY = BASE_Y + dy;

  const cosBeta = Math.min(
    1,
    Math.max(
      -1,
      (clampedDist * clampedDist - L1 * L1 - L2_TOTAL * L2_TOTAL) / (2 * L1 * L2_TOTAL),
    ),
  );
  const beta = Math.acos(cosBeta);
  const phi = Math.atan2(dy, dx);
  const alpha = Math.atan2(L2_TOTAL * Math.sin(beta), L1 + L2_TOTAL * Math.cos(beta));

  const theta1Rad = phi - alpha;
  const theta2Rad = beta;
  const forearmRad = theta1Rad + theta2Rad;

  const elbowX = BASE_X + L1 * Math.cos(theta1Rad);
  const elbowY = BASE_Y + L1 * Math.sin(theta1Rad);
  const wristX = elbowX + L2 * Math.cos(forearmRad);
  const wristY = elbowY + L2 * Math.sin(forearmRad);

  const deg = 180 / Math.PI;
  const theta1Deg = -theta1Rad * deg;
  const theta2Deg = theta2Rad * deg;
  const wristDeg = forearmRad * deg;

  const mmX = Math.round(dx * 1.25);
  const mmY = Math.round(-dy * 1.25);

  return {
    theta1Rad,
    theta2Rad,
    theta1Deg,
    theta2Deg,
    wristDeg,
    elbowX,
    elbowY,
    wristX,
    wristY,
    tipX,
    tipY,
    mmX,
    mmY,
  };
}

const INITIAL_IK = solveTwoDofIk(STANDBY_TARGET.x, STANDBY_TARGET.y);

function formatAngle(val: number): string {
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}°`;
}

interface PartRuntime {
  index: number;
  location: 'tray' | 'carried' | 'board';
  x: number;
  y: number;
  rot: number;
}

function createPartsForLab(labIdx: number): PartRuntime[] {
  const count = LAB_TASKS[labIdx].parts.length;
  return Array.from({ length: count }, (_, idx) => ({
    index: idx,
    location: 'tray',
    x: TRAY_SLOTS_6[idx].x,
    y: TRAY_SLOTS_6[idx].y,
    rot: 0,
  }));
}

export function RoboticArmHero({
  onStartTrial,
  onExploreTracks,
  embedded = false,
}: RoboticArmHeroProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Direct SVG refs for 60fps spring-damped kinematics & live lab effects
  const link1GroupRef = useRef<SVGGElement | null>(null);
  const link2GroupRef = useRef<SVGGElement | null>(null);
  const wristGroupRef = useRef<SVGGElement | null>(null);
  const upperJawRef = useRef<SVGGElement | null>(null);
  const lowerJawRef = useRef<SVGGElement | null>(null);
  const targetReticleRef = useRef<SVGGElement | null>(null);
  const gripRingRef = useRef<SVGCircleElement | null>(null);
  const wristLedRef = useRef<SVGCircleElement | null>(null);
  const sensorGroupRefs = useRef<(SVGGElement | null)[]>([]);
  const sensorDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const sensorTickRefs = useRef<(SVGLineElement | null)[]>([]);
  const partGroupRefs = useRef<(SVGGElement | null)[]>([]);
  const partOutlineRefs = useRef<(SVGRectElement | null)[]>([]);
  const socketLedRefs = useRef<(SVGCircleElement | null)[]>([]);
  const socketRectRefs = useRef<(SVGRectElement | null)[]>([]);
  const liveTraceRef = useRef<SVGPathElement | null>(null);

  // Per-lab animated SVG refs
  const rgbLedRefs = useRef<(SVGCircleElement | null)[]>([]);
  const rgbHaloRefs = useRef<(SVGCircleElement | null)[]>([]);
  const motorWheelRef = useRef<SVGGElement | null>(null);
  const sonarArcRefs = useRef<(SVGPathElement | null)[]>([]);
  const buzzerWaveRefs = useRef<(SVGCircleElement | null)[]>([]);
  const irLedRefs = useRef<(SVGCircleElement | null)[]>([]);
  const servoHornRef = useRef<SVGGElement | null>(null);

  // Telemetry text refs
  const j1TextRef = useRef<HTMLSpanElement | null>(null);
  const j2TextRef = useRef<HTMLSpanElement | null>(null);

  // Interactive UI state
  const [labIndex, setLabIndex] = useState<number>(0);
  const [controlMode, setControlMode] = useState<'STANDBY' | 'TRACKING' | 'STATIC'>('STANDBY');
  const [statusBadge, setStatusBadge] = useState<string>('OPEN');
  const [statusAccent, setStatusAccent] = useState<boolean>(false);
  const [placedCount, setPlacedCount] = useState<number>(0);
  const [placedMask, setPlacedMask] = useState<boolean[]>(() =>
    LAB_TASKS[0].parts.map(() => false),
  );
  const [powerOn, setPowerOn] = useState<boolean>(false);
  const [showSuccessPopup, setShowSuccessPopup] = useState<boolean>(false);
  const [isMobileFullscreen, setIsMobileFullscreen] = useState<boolean>(false);
  const [fullscreenZoom, setFullscreenZoom] = useState<number>(1);
  const popupDismissedRef = useRef<boolean>(false);

  // Lock body scroll & hide global navbar/chat bubble while mobile full-screen lab mode is active
  useEffect(() => {
    if (!isMobileFullscreen) {
      setFullscreenZoom(1);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('eira-lab-fullscreen');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileFullscreen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setIsMobileFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('eira-lab-fullscreen');
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [isMobileFullscreen]);

  const activeLab = LAB_TASKS[labIndex];
  const totalParts = activeLab.parts.length;
  const allConnected = placedCount === totalParts;
  const circuitLive = allConnected && powerOn;

  const runtimeRef = useRef({
    labIndex: 0,
    pointerActive: false,
    gripping: false,
    reducedMotion: false,
    powerOn: false,
    targetX: STANDBY_TARGET.x,
    targetY: STANDBY_TARGET.y,
    curX: STANDBY_TARGET.x,
    curY: STANDBY_TARGET.y,
    velX: 0,
    velY: 0,
    gripVal: 0,
    gripVel: 0,
    parts: createPartsForLab(0),
    carriedIndex: -1,
    lockedIndex: -1,
    grabStartX: 0,
    grabStartY: 0,
    grabStartTime: 0,
    dashPhase: 0,
    effectTime: 0,
    lastStatus: 'OPEN',
    lastAccent: false,
    lastPlaced: 0,
  });

  // Trigger completion popup 700ms after the user powers on a completed circuit
  useEffect(() => {
    if (!circuitLive) {
      setShowSuccessPopup(false);
      return;
    }
    if (popupDismissedRef.current) return;
    const timer = window.setTimeout(() => {
      setShowSuccessPopup(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [circuitLive, labIndex]);

  const syncUiIndicators = (statusText: string, accent: boolean, placed: number) => {
    const r = runtimeRef.current;
    if (r.lastStatus !== statusText) {
      r.lastStatus = statusText;
      setStatusBadge(statusText);
    }
    if (r.lastAccent !== accent) {
      r.lastAccent = accent;
      setStatusAccent(accent);
    }
    if (r.lastPlaced !== placed) {
      r.lastPlaced = placed;
      setPlacedCount(placed);
    }
  };

  const applyFrameToDom = (x: number, y: number, grip: number) => {
    const r = runtimeRef.current;
    const lab = LAB_TASKS[r.labIndex];
    const partCount = lab.parts.length;
    const ik = solveTwoDofIk(x, y);
    const deg = 180 / Math.PI;
    const link1Deg = ik.theta1Rad * deg;
    const link2Deg = (ik.theta1Rad + ik.theta2Rad) * deg;

    if (link1GroupRef.current) {
      link1GroupRef.current.setAttribute(
        'transform',
        `translate(${BASE_X} ${BASE_Y}) rotate(${link1Deg.toFixed(2)})`,
      );
    }

    if (link2GroupRef.current) {
      link2GroupRef.current.setAttribute(
        'transform',
        `translate(${ik.elbowX.toFixed(2)} ${ik.elbowY.toFixed(2)}) rotate(${link2Deg.toFixed(2)})`,
      );
    }

    if (wristGroupRef.current) {
      wristGroupRef.current.setAttribute(
        'transform',
        `translate(${ik.wristX.toFixed(2)} ${ik.wristY.toFixed(2)}) rotate(${ik.wristDeg.toFixed(2)})`,
      );
    }

    const jawOffset = r.carriedIndex >= 0 ? 16 - grip * 2.5 : 13 - grip * 8.2;
    const jawTilt = (1 - grip) * 9;
    if (upperJawRef.current) {
      upperJawRef.current.setAttribute(
        'transform',
        `translate(14 ${(-jawOffset).toFixed(2)}) rotate(${(-jawTilt).toFixed(2)})`,
      );
    }
    if (lowerJawRef.current) {
      lowerJawRef.current.setAttribute(
        'transform',
        `translate(14 ${jawOffset.toFixed(2)}) rotate(${jawTilt.toFixed(2)})`,
      );
    }

    if (targetReticleRef.current) {
      targetReticleRef.current.setAttribute(
        'transform',
        `translate(${ik.tipX.toFixed(2)} ${ik.tipY.toFixed(2)})`,
      );
    }

    if (gripRingRef.current) {
      const ringR = r.carriedIndex >= 0 ? 17.5 : 13 - grip * 5;
      gripRingRef.current.setAttribute('r', ringR.toFixed(2));
      gripRingRef.current.setAttribute(
        'stroke',
        grip > 0.35 || r.lockedIndex >= 0 ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)',
      );
    }

    if (wristLedRef.current) {
      wristLedRef.current.setAttribute(
        'fill',
        grip > 0.35 || r.carriedIndex >= 0 ? 'var(--sc-accent)' : 'var(--sc-ink-muted)',
      );
    }

    // 12 micro-sensor swarm nodes
    for (let i = 0; i < SENSOR_NODES.length; i++) {
      const node = SENSOR_NODES[i];
      const groupEl = sensorGroupRefs.current[i];
      const dotEl = sensorDotRefs.current[i];
      const tickEl = sensorTickRefs.current[i];
      if (!groupEl) continue;

      const ndx = ik.tipX - node.x;
      const ndy = ik.tipY - node.y;
      const dist = Math.hypot(ndx, ndy) || 1;
      const angleDeg = Math.atan2(ndy, ndx) * deg;
      const proximity = Math.max(0, 1 - dist / 145);
      const drift = r.reducedMotion ? 0 : proximity * 6;
      const ox = (ndx / dist) * drift;
      const oy = (ndy / dist) * drift;

      groupEl.setAttribute(
        'transform',
        `translate(${(node.x + ox).toFixed(2)} ${(node.y + oy).toFixed(2)}) rotate(${angleDeg.toFixed(1)})`,
      );

      const active = dist < 100;
      if (dotEl) {
        dotEl.setAttribute('fill', active ? 'var(--sc-accent)' : 'var(--sc-ink-muted)');
        dotEl.setAttribute('fill-opacity', active ? '0.95' : '0.5');
      }
      if (tickEl) {
        tickEl.setAttribute('stroke', active ? 'var(--sc-accent)' : 'var(--sc-ink-muted)');
        tickEl.setAttribute('stroke-opacity', active ? '0.8' : '0.32');
      }
    }

    // Update parts transform & border
    let boardCount = 0;
    const occupiedSockets = new Array<boolean>(partCount).fill(false);
    for (let i = 0; i < r.parts.length; i++) {
      const part = r.parts[i];
      if (part.location === 'carried') {
        part.x = ik.tipX;
        part.y = ik.tipY;
        part.rot = Math.max(-22, Math.min(22, ik.wristDeg * 0.22));
      } else if (part.location === 'board') {
        boardCount++;
        occupiedSockets[part.index] = true;
      }

      const partGroup = partGroupRefs.current[i];
      if (partGroup) {
        partGroup.setAttribute(
          'transform',
          `translate(${part.x.toFixed(2)} ${part.y.toFixed(2)}) rotate(${part.rot.toFixed(1)})`,
        );
      }

      const outline = partOutlineRefs.current[i];
      if (outline) {
        const isLit =
          part.location === 'carried' ||
          r.lockedIndex === i ||
          part.location === 'board';
        outline.setAttribute(
          'stroke',
          boardCount === partCount && r.powerOn
            ? lab.liveColor
            : isLit
              ? 'var(--sc-accent)'
              : 'var(--sc-hairline-strong)',
        );
        outline.setAttribute('stroke-width', isLit ? '1.75' : '1.3');
      }
    }

    const overBoard =
      r.carriedIndex >= 0 &&
      ik.tipX >= BOARD_BOUNDS.minX &&
      ik.tipX <= BOARD_BOUNDS.maxX &&
      ik.tipY >= BOARD_BOUNDS.minY &&
      ik.tipY <= BOARD_BOUNDS.maxY;

    const liveNow = boardCount === partCount && r.powerOn;

    for (let s = 0; s < partCount; s++) {
      const led = socketLedRefs.current[s];
      if (led) {
        led.setAttribute(
          'fill',
          liveNow
            ? lab.liveColor
            : occupiedSockets[s]
              ? 'var(--sc-accent)'
              : 'var(--sc-hairline-strong)',
        );
      }
      const socketRect = socketRectRefs.current[s];
      if (socketRect) {
        const isMatchingTarget = overBoard && r.carriedIndex === s && !occupiedSockets[s];
        socketRect.setAttribute(
          'stroke',
          liveNow
            ? lab.liveColor
            : occupiedSockets[s] || isMatchingTarget
              ? 'var(--sc-accent)'
              : 'var(--sc-hairline-strong)',
        );
      }
    }

    if (liveTraceRef.current) {
      liveTraceRef.current.setAttribute('stroke-dashoffset', (-r.dashPhase).toFixed(1));
    }

    // Per-lab live rAF hardware animations
    const t = r.effectTime;
    if (liveNow) {
      // Lab 02: 3 individual Christmas LEDs (Red, Blue, Green) pulsing & chasing sequentially
      if (r.labIndex === 1) {
        const activeStep = Math.floor(t * 3.6) % 3;
        for (let k = 0; k < 3; k++) {
          const litNow = r.reducedMotion ? true : k === activeStep;
          const led = rgbLedRefs.current[k];
          const halo = rgbHaloRefs.current[k];
          if (led) {
            led.setAttribute('fill-opacity', litNow ? '1' : '0.25');
          }
          if (halo) {
            halo.setAttribute('fill-opacity', litNow ? '0.52' : '0.06');
          }
        }
      }

      // Lab 03: DC Motor Wheel Drive (240 RPM smooth wheel rotation)
      if (r.labIndex === 2 && motorWheelRef.current && !r.reducedMotion) {
        const wheelDeg = (t * 280) % 360;
        motorWheelRef.current.setAttribute(
          'transform',
          `translate(0 -4) rotate(${wheelDeg.toFixed(1)})`,
        );
      }

      // Lab 04: Ultrasonic Radar Alarm (expanding sonar ping arcs + buzzer sound waves)
      if (r.labIndex === 3) {
        for (let k = 0; k < 3; k++) {
          const arc = sonarArcRefs.current[k];
          if (arc) {
            const p = r.reducedMotion ? (k + 1) / 3 : (t * 1.15 + k / 3) % 1;
            const scale = 0.65 + p * 0.95;
            const opacity = r.reducedMotion ? 0.55 : Math.max(0, 1 - p);
            arc.setAttribute('transform', `translate(0 -14) scale(${scale.toFixed(2)})`);
            arc.setAttribute('stroke-opacity', opacity.toFixed(2));
          }
          const wave = buzzerWaveRefs.current[k];
          if (wave) {
            const p = r.reducedMotion ? (k + 1) / 3 : (t * 1.4 + k / 3) % 1;
            const radius = 6 + p * 12;
            const opacity = r.reducedMotion ? 0.5 : Math.max(0, 1 - p);
            wave.setAttribute('r', radius.toFixed(1));
            wave.setAttribute('stroke-opacity', opacity.toFixed(2));
          }
        }
      }

      // Lab 05: Autonomous Line-Follower Core (scanning IR LEDs + oscillating servo horn)
      if (r.labIndex === 4) {
        const scanVal = r.reducedMotion ? 0 : Math.sin(t * 3.1);
        const activeIr = scanVal < -0.35 ? 0 : scanVal > 0.35 ? 2 : 1;
        for (let k = 0; k < 3; k++) {
          const ir = irLedRefs.current[k];
          if (ir) {
            ir.setAttribute('fill', k === activeIr ? '#f05a1a' : 'var(--sc-ink-muted)');
            ir.setAttribute('fill-opacity', k === activeIr ? '1' : '0.35');
          }
        }
        if (servoHornRef.current) {
          const hornAngle = r.reducedMotion ? 0 : scanVal * 36;
          servoHornRef.current.setAttribute(
            'transform',
            `translate(0 -4) rotate(${hornAngle.toFixed(1)})`,
          );
        }
      }
    }

    if (j1TextRef.current) {
      j1TextRef.current.textContent = formatAngle(ik.theta1Deg);
    }
    if (j2TextRef.current) {
      j2TextRef.current.textContent = formatAngle(ik.theta2Deg);
    }

    if (r.carriedIndex >= 0 && r.carriedIndex < partCount) {
      syncUiIndicators(`CARRYING: ${lab.parts[r.carriedIndex]}`, true, boardCount);
    } else if (r.lockedIndex >= 0) {
      syncUiIndicators('TARGET LOCK', true, boardCount);
    } else if (r.gripping) {
      syncUiIndicators('LOCKED', true, boardCount);
    } else {
      syncUiIndicators('OPEN', false, boardCount);
    }
  };

  const findNearestTrayPart = (x: number, y: number, maxRadius: number): number => {
    const r = runtimeRef.current;
    let bestIdx = -1;
    let bestDist = maxRadius;
    for (let i = 0; i < r.parts.length; i++) {
      const part = r.parts[i];
      if (part.location !== 'tray') continue;
      const d = Math.hypot(part.x - x, part.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const releaseCarriedPart = (tipX: number, tipY: number) => {
    const r = runtimeRef.current;
    if (r.carriedIndex < 0) return;
    const part = r.parts[r.carriedIndex];
    const overBoard =
      tipX >= BOARD_BOUNDS.minX &&
      tipX <= BOARD_BOUNDS.maxX &&
      tipY >= BOARD_BOUNDS.minY &&
      tipY <= BOARD_BOUNDS.maxY;

    if (overBoard) {
      part.location = 'board';
      r.carriedIndex = -1;
      r.gripping = false;
      setPlacedMask(r.parts.map((p) => p.location === 'board'));
      return;
    }

    part.location = 'tray';
    r.carriedIndex = -1;
    r.gripping = false;
    setPlacedMask(r.parts.map((p) => p.location === 'board'));
  };

  const togglePower = (e?: React.MouseEvent<HTMLButtonElement>) => {
    if (e) e.stopPropagation();
    const r = runtimeRef.current;
    const allPlaced = r.parts.every((p) => p.location === 'board');
    if (!allPlaced) return;
    const next = !r.powerOn;
    r.powerOn = next;
    setPowerOn(next);
    if (r.reducedMotion) {
      applyFrameToDom(r.curX, r.curY, r.gripVal);
    }
  };

  const resetPartsForLab = (nextLabIndex: number) => {
    const r = runtimeRef.current;
    r.labIndex = nextLabIndex;
    r.carriedIndex = -1;
    r.gripping = false;
    r.powerOn = false;
    r.pointerActive = false;
    r.targetX = r.curX;
    r.targetY = r.curY;
    r.effectTime = 0;
    r.parts = createPartsForLab(nextLabIndex);
    r.lastPlaced = 0;
    r.lastStatus = 'OPEN';
    r.lastAccent = false;
    popupDismissedRef.current = false;
    setShowSuccessPopup(false);
    setLabIndex(nextLabIndex);
    setPowerOn(false);
    setPlacedCount(0);
    setPlacedMask(LAB_TASKS[nextLabIndex].parts.map(() => false));
    setStatusBadge('OPEN');
    setStatusAccent(false);
    setControlMode(r.reducedMotion ? 'STATIC' : 'STANDBY');
    if (r.reducedMotion) {
      applyFrameToDom(r.curX, r.curY, 0);
    }
  };

  const handleResetCircuit = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    resetPartsForLab(runtimeRef.current.labIndex);
  };

  const handlePrevLab = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const next = (runtimeRef.current.labIndex - 1 + LAB_TASKS.length) % LAB_TASKS.length;
    resetPartsForLab(next);
  };

  const handleNextLab = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const next = (runtimeRef.current.labIndex + 1) % LAB_TASKS.length;
    resetPartsForLab(next);
  };

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const r = runtimeRef.current;
    r.reducedMotion = mq.matches;

    if (mq.matches) {
      r.parts = createPartsForLab(r.labIndex);
      r.carriedIndex = -1;
      r.gripping = false;
      r.gripVal = 0;
      setControlMode('STATIC');
      applyFrameToDom(STANDBY_TARGET.x, STANDBY_TARGET.y, 0);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let isInView = true;
    let isPageVisible = !document.hidden;

    const tick = (now: number) => {
      rafId = 0;
      if (!isInView || !isPageVisible) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Spring-damped mechanical tracking driven strictly by user pointer target
      const stiffness = 78;
      const damping = 15.5;

      const ax = (r.targetX - r.curX) * stiffness - r.velX * damping;
      const ay = (r.targetY - r.curY) * stiffness - r.velY * damping;
      r.velX += ax * dt;
      r.velY += ay * dt;
      r.curX += r.velX * dt;
      r.curY += r.velY * dt;

      // Spring-damped servo gripper actuation
      const desiredGrip = r.gripping || r.carriedIndex >= 0 ? 1 : 0;
      const ag = (desiredGrip - r.gripVal) * 150 - r.gripVel * 19;
      r.gripVel += ag * dt;
      r.gripVal = Math.min(1, Math.max(0, r.gripVal + r.gripVel * dt));

      // Smoothly glide non-carried parts into their tray or circuit board sockets
      const lerpAlpha = 1 - Math.exp(-12 * dt);
      const lab = LAB_TASKS[r.labIndex];
      let boardCount = 0;
      for (let i = 0; i < r.parts.length; i++) {
        const part = r.parts[i];
        if (part.location === 'tray') {
          const home = TRAY_SLOTS_6[part.index];
          part.x += (home.x - part.x) * lerpAlpha;
          part.y += (home.y - part.y) * lerpAlpha;
          part.rot += (0 - part.rot) * lerpAlpha;
        } else if (part.location === 'board') {
          boardCount++;
          const home = lab.sockets[part.index];
          part.x += (home.x - part.x) * lerpAlpha;
          part.y += (home.y - part.y) * lerpAlpha;
          part.rot += (0 - part.rot) * lerpAlpha;
        }
      }

      if (boardCount === lab.parts.length && r.powerOn) {
        r.dashPhase = (r.dashPhase + dt * 28) % 24;
        r.effectTime += dt;
      }

      const ikPreview = solveTwoDofIk(r.curX, r.curY);
      if (r.pointerActive && r.carriedIndex < 0) {
        r.lockedIndex = findNearestTrayPart(ikPreview.tipX, ikPreview.tipY, 34);
      } else {
        r.lockedIndex = -1;
      }

      applyFrameToDom(r.curX, r.curY, r.gripVal);
      if (isInView && isPageVisible) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const startLoop = () => {
      if (!rafId && isInView && isPageVisible) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const io = svgRef.current
      ? new IntersectionObserver(
          (entries) => {
            isInView = Boolean(entries[0]?.isIntersecting);
            if (isInView) startLoop();
            else stopLoop();
          },
          { rootMargin: '200px' },
        )
      : null;
    if (io && svgRef.current) io.observe(svgRef.current);

    const onVisChange = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisChange);

    startLoop();

    const handleWindowPointerUp = () => {
      const s = runtimeRef.current;
      if (!s.pointerActive) return;
      if (s.carriedIndex >= 0) {
        const ik = solveTwoDofIk(s.curX, s.curY);
        const dragDist = Math.hypot(ik.tipX - s.grabStartX, ik.tipY - s.grabStartY);
        const elapsed = performance.now() - s.grabStartTime;
        const overBoard =
          ik.tipX >= BOARD_BOUNDS.minX &&
          ik.tipX <= BOARD_BOUNDS.maxX &&
          ik.tipY >= BOARD_BOUNDS.minY &&
          ik.tipY <= BOARD_BOUNDS.maxY;
        if (dragDist > 22 || elapsed > 320 || overBoard) {
          releaseCarriedPart(ik.tipX, ik.tipY);
        }
      } else if (s.gripping) {
        s.gripping = false;
      }
    };

    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);

    return () => {
      stopLoop();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, []);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    let rawX: number;
    let rawY: number;
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const svgPt = pt.matrixTransform(ctm.inverse());
      rawX = svgPt.x;
      rawY = svgPt.y;
    } else {
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      rawX = ((clientX - rect.left) / rect.width) * VIEW_W;
      rawY = ((clientY - rect.top) / rect.height) * VIEW_H;
    }
    return {
      x: Math.min(VIEW_W - 26, Math.max(44, rawX)),
      y: Math.min(VIEW_H - 20, Math.max(40, rawY)),
    };
  };

  const handoffToUserPointer = () => {
    const r = runtimeRef.current;
    if (r.pointerActive || r.reducedMotion) return;
    r.pointerActive = true;
    setControlMode('TRACKING');
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (runtimeRef.current.reducedMotion) return;
    handoffToUserPointer();
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (pt) {
      runtimeRef.current.targetX = pt.x;
      runtimeRef.current.targetY = pt.y;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (runtimeRef.current.reducedMotion) return;
    if (!runtimeRef.current.pointerActive) {
      handoffToUserPointer();
    }
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (pt) {
      runtimeRef.current.targetX = pt.x;
      runtimeRef.current.targetY = pt.y;
    }
  };

  const handlePointerLeave = () => {
    const r = runtimeRef.current;
    if (r.reducedMotion) return;
    if (r.carriedIndex >= 0) {
      r.parts[r.carriedIndex].location = 'tray';
      r.carriedIndex = -1;
    }
    r.pointerActive = false;
    r.gripping = false;
    r.targetX = r.curX;
    r.targetY = r.curY;
    setControlMode('STANDBY');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = runtimeRef.current;
    if (r.reducedMotion) return;
    handoffToUserPointer();
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (pt) {
      r.targetX = pt.x;
      r.targetY = pt.y;
    }

    const probeX = pt ? pt.x : r.curX;
    const probeY = pt ? pt.y : r.curY;
    const ik = solveTwoDofIk(probeX, probeY);

    if (r.carriedIndex >= 0) {
      releaseCarriedPart(ik.tipX, ik.tipY);
      return;
    }

    // Clicking the control socket once all parts are placed toggles power
    const lab = LAB_TASKS[r.labIndex];
    const allPlaced = r.parts.every((p) => p.location === 'board');
    if (allPlaced) {
      const controlSocket = lab.sockets[lab.controlSocketIndex];
      if (Math.hypot(probeX - controlSocket.x, probeY - controlSocket.y) < 30) {
        togglePower();
        return;
      }
    }

    const grabRadius = e.pointerType === 'touch' ? 44 : 36;
    const nearIdx = findNearestTrayPart(probeX, probeY, grabRadius);
    if (nearIdx >= 0) {
      r.parts[nearIdx].location = 'carried';
      r.carriedIndex = nearIdx;
      r.gripping = true;
      r.grabStartX = ik.tipX;
      r.grabStartY = ik.tipY;
      r.grabStartTime = performance.now();
      return;
    }

    r.gripping = true;
  };

  const deg = 180 / Math.PI;
  const initLink1Deg = INITIAL_IK.theta1Rad * deg;
  const initLink2Deg = (INITIAL_IK.theta1Rad + INITIAL_IK.theta2Rad) * deg;

  const activeZoom = isMobileFullscreen ? fullscreenZoom : 1;
  const baseW = 544;
  const baseH = 356;
  const vbW = baseW / activeZoom;
  const vbH = baseH / activeZoom;
  const vbX = activeZoom === 1 ? 28 : 300 - vbW / 2;
  const vbY = activeZoom === 1 ? 18 : 196 - vbH / 2;
  const svgViewBox = `${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`;

  return (
    <section
      id={embedded ? undefined : 'hero'}
      data-sc-act={embedded ? undefined : 'flow'}
      className={
        embedded
          ? `relative w-full bg-transparent ${isMobileFullscreen ? '' : 'overflow-hidden'}`
          : `cinematic-slide relative min-h-[100svh] border-b border-[var(--sc-hairline)] bg-transparent lg:flex lg:h-[100svh] lg:flex-col lg:justify-center ${
              isMobileFullscreen ? '' : 'overflow-hidden'
            }`
      }
    >
      <div
        className={
          embedded
            ? 'relative z-10 mx-auto flex w-full max-w-6xl flex-col px-1 py-1 sm:px-3 lg:px-0 lg:py-1'
            : 'relative z-10 mx-auto flex min-h-[100svh] w-full max-w-7xl flex-col px-4 pb-20 pt-20 sm:px-6 lg:h-full lg:min-h-0 lg:flex-row lg:items-center lg:px-8 lg:pb-6 lg:pt-20'
        }
      >
        <div
          className={
            embedded
              ? 'flex w-full flex-col gap-2.5 sm:gap-3 lg:grid lg:grid-cols-12 lg:items-center lg:gap-8'
              : 'flex w-full flex-1 flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12'
          }
        >
          {/* Left column (5 cols on lg): Unslopped display heading, 1-sentence subhead, two aligned actions */}
          <div className={embedded ? 'text-center lg:col-span-5 lg:text-left' : 'lg:col-span-5'}>
            {embedded ? (
              <>
                <p className="mb-1 text-xs font-medium text-[var(--sc-accent)] sm:mb-1.5 sm:text-sm">
                  Interactive 5-task robotics lab
                </p>
                <h2 className="mx-auto max-w-xl font-display text-lg font-medium leading-[1.08] tracking-[-0.03em] text-[var(--sc-ink)] sm:text-2xl lg:mx-0 lg:max-w-none lg:text-[clamp(1.75rem,3.2vw,2.75rem)]">
                  Turn your curiosity into certified robotics skills
                </h2>
              </>
            ) : (
              <h1 className="font-display text-[clamp(2.1rem,4.4vw,3.75rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[var(--sc-ink)]">
                Turn your curiosity into certified robotics skills
              </h1>
            )}

            <p
              className={
                embedded
                  ? 'hidden max-w-[28rem] text-sm leading-relaxed text-[var(--sc-ink-soft)] lg:mt-3 lg:block lg:text-[15px]'
                  : 'mt-4 max-w-[30rem] text-[15px] leading-relaxed text-[var(--sc-ink-soft)] sm:mt-5 sm:text-base lg:text-lg'
              }
            >
              Try our interactive robotic arm workbench right now—wire live circuits, build
              embedded AI hardware, and prepare for proctored certifications and national arenas.
            </p>

            <div
              className={
                embedded
                  ? 'mt-2.5 flex flex-row flex-wrap items-center justify-center gap-2 sm:mt-3 sm:gap-2.5 lg:mt-5 lg:justify-start'
                  : 'mt-7 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3'
              }
            >
              <button
                type="button"
                onClick={onStartTrial}
                className={
                  embedded
                    ? 'inline-flex h-9 cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98] sm:h-10 sm:px-5 sm:text-sm lg:h-11'
                    : 'inline-flex h-11 min-h-[44px] w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98] sm:w-auto'
                }
              >
                Start free trial
              </button>
              <button
                type="button"
                onClick={onExploreTracks}
                className={
                  embedded
                    ? 'inline-flex h-9 cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-4 text-xs font-medium text-[var(--sc-ink)] shadow-[var(--sc-e1)] transition-colors duration-150 hover:bg-[var(--sc-raised)] active:scale-[0.98] sm:h-10 sm:px-5 sm:text-sm lg:h-11'
                    : 'inline-flex h-11 min-h-[44px] w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-5 text-sm font-medium text-[var(--sc-ink)] shadow-[var(--sc-e1)] transition-colors duration-150 hover:bg-[var(--sc-raised)] active:scale-[0.98] sm:w-auto'
                }
              >
                Explore certifications
              </button>
            </div>
          </div>

          {/* Right column (7 cols on lg): Manual 2-DOF Robotic Arm & 5 Multi-Component Labs */}
          <div className="flex flex-col lg:col-span-7">
            <div
              onPointerEnter={handlePointerEnter}
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              onPointerDown={handlePointerDown}
              role="application"
              aria-label={`Interactive 2-DOF robotic arm workbench. Current lab: ${activeLab.name} (${totalParts} parts: ${activeLab.parts.join(', ')}).`}
              className={
                isMobileFullscreen
                  ? 'fixed inset-0 z-[120] flex h-[100dvh] w-[100vw] select-none flex-col overflow-hidden rounded-none border-0 bg-[var(--sc-surface)] touch-none cursor-crosshair'
                  : `relative flex w-full select-none flex-col overflow-hidden rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[0_10px_28px_-6px_rgba(22,28,38,0.18),0_2px_8px_rgba(22,28,38,0.08)] touch-none cursor-crosshair ${
                      embedded
                        ? 'mx-auto h-[min(calc(100svh-11.5rem),470px)] max-w-[440px] sm:h-[min(calc(100svh-11rem),520px)] sm:max-w-[560px] lg:h-[min(calc(100svh-10rem),600px)] lg:max-w-none'
                        : 'flex-1 lg:flex-none lg:h-[min(calc(100svh-7.5rem),640px)]'
                    }`
              }
            >
              {/* Top workbench header bar (fixed height so Reset/Flip Switch never shifts or shrinks the SVG stage) */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`relative z-10 flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/95 px-3 font-mono text-[11px] tracking-[0.06em] text-[var(--sc-ink-muted)] backdrop-blur-sm sm:px-4 ${
                  isMobileFullscreen
                    ? 'min-h-11 pt-[env(safe-area-inset-top)] sm:min-h-12'
                    : 'h-11 sm:h-12'
                }`}
              >
                <span className="shrink-0 whitespace-nowrap">
                  <span className="hidden sm:inline">EIRA-RIG-01 / </span>LAB {activeLab.code}
                </span>
                <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-end gap-1.5 sm:gap-2">
                  {allConnected && (
                    <button
                      type="button"
                      onClick={togglePower}
                      onPointerDown={(e) => e.stopPropagation()}
                      style={
                        powerOn
                          ? {
                              backgroundColor: 'var(--sc-accent)',
                              borderColor: 'var(--sc-accent)',
                              color: '#ffffff',
                            }
                          : {
                              backgroundColor: 'var(--sc-raised)',
                              borderColor: 'var(--sc-accent)',
                              color: 'var(--sc-ink)',
                            }
                      }
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[7px] border px-2 text-[11px] font-medium tracking-[0.02em] transition-colors duration-150 sm:h-8 sm:px-3 sm:text-xs"
                    >
                      {activeLab.actionLabel}: {powerOn ? 'ON' : 'OFF'}
                    </button>
                  )}
                  {placedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetCircuit}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[7px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-2 text-[11px] font-medium tracking-[0.02em] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:h-8 sm:px-3 sm:text-xs"
                    >
                      Reset
                    </button>
                  )}
                  <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                    <span
                      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: circuitLive
                          ? activeLab.liveColor
                          : controlMode === 'TRACKING' || statusAccent
                            ? 'var(--sc-accent)'
                            : 'var(--sc-ink-muted)',
                      }}
                    />
                    <span className="truncate text-[var(--sc-ink-soft)]">{controlMode}</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMobileFullscreen((v) => !v);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    aria-label={isMobileFullscreen ? 'Exit full screen lab' : 'Open full screen lab'}
                    className="inline-flex h-7 w-[64px] shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-2 text-[11px] font-medium tracking-[0.02em] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] lg:hidden"
                  >
                    {isMobileFullscreen ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Exit</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Full</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Top Interactive SVG Workbench Stage (adapts cleanly to any mobile or desktop viewport height) */}
              <div
                className={
                  isMobileFullscreen
                    ? 'relative flex min-h-0 w-full flex-1 items-center justify-center bg-[linear-gradient(to_right,var(--sc-hairline)_1px,transparent_1px),linear-gradient(to_bottom,var(--sc-hairline)_1px,transparent_1px)] bg-[size:26px_26px]'
                    : embedded
                      ? 'relative flex min-h-0 w-full flex-1 items-center justify-center bg-[linear-gradient(to_right,var(--sc-hairline)_1px,transparent_1px),linear-gradient(to_bottom,var(--sc-hairline)_1px,transparent_1px)] bg-[size:26px_26px] lg:bg-none'
                      : 'relative flex aspect-[600/392] min-h-[210px] w-full flex-1 items-center justify-center bg-[linear-gradient(to_right,var(--sc-hairline)_1px,transparent_1px),linear-gradient(to_bottom,var(--sc-hairline)_1px,transparent_1px)] bg-[size:26px_26px] lg:min-h-0 lg:aspect-auto lg:flex-1 lg:bg-none'
                }
              >

              {/* Precision Mechanical SVG Rig + Multi-Component Circuit Board */}
              <svg
                ref={svgRef}
                viewBox={svgViewBox}
                preserveAspectRatio="xMidYMid meet"
                className="h-full w-full max-h-full"
                aria-hidden="true"
              >
                <defs>
                  <pattern
                    id="eira-workbench-grid"
                    width="40"
                    height="40"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 40 0 L 0 0 0 40"
                      fill="none"
                      stroke="var(--sc-hairline)"
                      strokeWidth="1"
                    />
                  </pattern>
                  <radialGradient id="eira-bulb-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#fde047" stopOpacity="0.85" />
                    <stop offset="45%" stopColor="#fbbf24" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#f05a1a" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Workbench grid */}
                <rect width={VIEW_W} height={VIEW_H} fill="url(#eira-workbench-grid)" />

                {/* Reach envelope arcs */}
                <circle cx={BASE_X} cy={BASE_Y} r={R_MAX} fill="none" stroke="var(--sc-hairline-strong)" strokeWidth="1.3" strokeDasharray="4 6" />
                <circle cx={BASE_X} cy={BASE_Y} r={R_MIN} fill="none" stroke="var(--sc-hairline)" strokeWidth="1.2" strokeDasharray="3 5" />

                {/* Calibration axes */}
                <line x1={BASE_X} y1={40} x2={BASE_X} y2={VIEW_H - 16} stroke="var(--sc-hairline)" strokeWidth="1.2" />
                <line x1={32} y1={BASE_Y} x2={VIEW_W - 28} y2={BASE_Y} stroke="var(--sc-hairline)" strokeWidth="1.2" />

                {/* 12 mouse-reactive micro-sensor swarm nodes */}
                <g>
                  {SENSOR_NODES.map((node, idx) => (
                    <g
                      key={node.id}
                      ref={(el) => {
                        sensorGroupRefs.current[idx] = el;
                      }}
                      transform={`translate(${node.x} ${node.y})`}
                    >
                      <circle cx="0" cy="0" r="7" fill="none" stroke="var(--sc-hairline)" strokeWidth="1" />
                      <line
                        ref={(el) => {
                          sensorTickRefs.current[idx] = el;
                        }}
                        x1="3"
                        y1="0"
                        x2="10.5"
                        y2="0"
                        stroke="var(--sc-ink-muted)"
                        strokeOpacity="0.32"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                      />
                      <circle
                        ref={(el) => {
                          sensorDotRefs.current[idx] = el;
                        }}
                        cx="0"
                        cy="0"
                        r="2"
                        fill="var(--sc-ink-muted)"
                        fillOpacity="0.5"
                      />
                    </g>
                  ))}
                </g>

                {/* Wired Circuit Board (4 to 6 labelled sockets inside IK reach) */}
                <g>
                  <rect
                    x="186"
                    y="66"
                    width="278"
                    height="128"
                    rx="12"
                    fill="var(--sc-canvas)"
                    fillOpacity="0.72"
                    stroke={circuitLive ? activeLab.liveColor : 'var(--sc-hairline-strong)'}
                    strokeWidth={circuitLive ? '2' : '1.6'}
                  />
                  <text
                    x="198"
                    y="79"
                    fill={circuitLive ? activeLab.liveColor : 'var(--sc-ink-muted)'}
                    fontSize="8"
                    fontFamily="var(--sc-font-mono)"
                    letterSpacing="0.08em"
                  >
                    {activeLab.boardTitle}
                  </text>

                  {/* Unpowered PCB loop */}
                  <path
                    d={activeLab.tracePath}
                    fill="none"
                    stroke="var(--sc-hairline-strong)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Energized PCB loop when circuitLive */}
                  {circuitLive && (
                    <>
                      <path
                        d={activeLab.tracePath}
                        fill="none"
                        stroke="#f05a1a"
                        strokeOpacity="0.55"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        ref={liveTraceRef}
                        d={activeLab.tracePath}
                        fill="none"
                        stroke={activeLab.liveColor}
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray="6 6"
                      />
                    </>
                  )}

                  {/* Labelled Circuit Sockets */}
                  {activeLab.sockets.map((socket, idx) => (
                    <g key={`${labIndex}-sock-${idx}`}>
                      <rect
                        ref={(el) => {
                          socketRectRefs.current[idx] = el;
                        }}
                        x={socket.x - 25}
                        y={socket.y - 18}
                        width="50"
                        height="36"
                        rx="6"
                        fill="var(--sc-surface)"
                        stroke="var(--sc-hairline-strong)"
                        strokeWidth="1.6"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={socket.x}
                        y={socket.y + 3}
                        textAnchor="middle"
                        fill="var(--sc-ink-muted)"
                        fillOpacity="0.62"
                        fontSize="6.8"
                        fontFamily="var(--sc-font-mono)"
                        letterSpacing="0.03em"
                      >
                        {activeLab.parts[idx]}
                      </text>
                      <circle
                        ref={(el) => {
                          socketLedRefs.current[idx] = el;
                        }}
                        cx={socket.x + 19}
                        cy={socket.y - 12}
                        r="2.2"
                        fill="var(--sc-hairline-strong)"
                      />
                    </g>
                  ))}

                  {/* Lab 01 warm radial bulb halo */}
                  {labIndex === 0 && circuitLive && (
                    <circle
                      cx={activeLab.sockets[3].x}
                      cy={activeLab.sockets[3].y - 4}
                      r="44"
                      fill="url(#eira-bulb-glow)"
                      className="pointer-events-none"
                    />
                  )}
                </g>

                {/* Compact 2-Row Parts Tray (4 to 6 cradles inside IK reach) */}
                <g>
                  <rect
                    x="252"
                    y="246"
                    width="224"
                    height="116"
                    rx="10"
                    fill="var(--sc-canvas)"
                    fillOpacity="0.68"
                    stroke="var(--sc-hairline-strong)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="262"
                    y="259"
                    fill="var(--sc-ink-muted)"
                    fontSize="8"
                    fontFamily="var(--sc-font-mono)"
                    letterSpacing="0.08em"
                  >
                    PARTS TRAY ({totalParts} COMPONENTS)
                  </text>
                  {activeLab.parts.map((label, idx) => {
                    const slot = TRAY_SLOTS_6[idx];
                    return (
                      <rect
                        key={`${labIndex}-tray-${label}`}
                        x={slot.x - 25}
                        y={slot.y - 18}
                        width="50"
                        height="36"
                        rx="6"
                        fill="var(--sc-surface)"
                        stroke="var(--sc-hairline-strong)"
                        strokeWidth="1.4"
                      />
                    );
                  })}
                </g>

                {/* Pedestal base assembly anchored at J1 */}
                <g transform={`translate(${BASE_X} ${BASE_Y})`}>
                  <rect x="-50" y="16" width="100" height="22" rx="6" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.5" />
                  <circle cx="-36" cy="27" r="2.8" fill="var(--sc-canvas)" stroke="var(--sc-ink-muted)" strokeWidth="1" />
                  <circle cx="36" cy="27" r="2.8" fill="var(--sc-canvas)" stroke="var(--sc-ink-muted)" strokeWidth="1" />
                  <path d="M -26 16 L -20 -4 L 20 -4 L 26 16 Z" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.5" />
                  <circle cx="0" cy="0" r="22" fill="var(--sc-surface)" stroke="var(--sc-hairline-strong)" strokeWidth="1.75" />
                  <circle cx="0" cy="0" r="13" fill="var(--sc-raised)" stroke="var(--sc-hairline)" strokeWidth="1.25" />
                </g>

                {/* Individual Electronic Components for Active Lab */}
                <g>
                  {activeLab.parts.map((partLabel, idx) => {
                    const initSlot = TRAY_SLOTS_6[idx];
                    const isRgbLed =
                      partLabel === 'RED LED' ||
                      partLabel === 'BLUE LED' ||
                      partLabel === 'GREEN LED';
                    const rgbIdx =
                      partLabel === 'RED LED' ? 0 : partLabel === 'BLUE LED' ? 1 : 2;
                    const rgbHex =
                      partLabel === 'RED LED'
                        ? '#ef4444'
                        : partLabel === 'BLUE LED'
                          ? '#3b82f6'
                          : '#22c55e';

                    return (
                      <g
                        key={`${labIndex}-${partLabel}`}
                        ref={(el) => {
                          partGroupRefs.current[idx] = el;
                        }}
                        transform={`translate(${initSlot.x} ${initSlot.y})`}
                      >
                        <rect
                          ref={(el) => {
                            partOutlineRefs.current[idx] = el;
                          }}
                          x="-23"
                          y="-16"
                          width="46"
                          height="32"
                          rx="5.5"
                          fill="var(--sc-raised)"
                          stroke="var(--sc-hairline-strong)"
                          strokeWidth="1.3"
                        />

                        {/* BATTERY 9V */}
                        {partLabel === 'BATTERY' && (
                          <>
                            <rect x="-15" y="-10" width="30" height="13" rx="2" fill="var(--sc-surface)" stroke="var(--sc-hairline-strong)" strokeWidth="1" />
                            <rect x="-12" y="-13" width="5.5" height="3" rx="0.8" fill="var(--sc-accent)" />
                            <rect x="6.5" y="-13" width="5.5" height="3" rx="0.8" fill="var(--sc-ink-muted)" />
                            <text x="0" y="-1.5" textAnchor="middle" fill="var(--sc-ink)" fontSize="7" fontWeight="500" fontFamily="var(--sc-font-mono)">9V</text>
                          </>
                        )}

                        {/* RESISTOR 220 Ohm */}
                        {partLabel === 'RESISTOR' && (
                          <>
                            <line x1="-18" y1="-4.5" x2="-10" y2="-4.5" stroke="var(--sc-ink-muted)" strokeWidth="1.4" />
                            <line x1="10" y1="-4.5" x2="18" y2="-4.5" stroke="var(--sc-ink-muted)" strokeWidth="1.4" />
                            <rect x="-10" y="-8.5" width="20" height="8" rx="2.5" fill="var(--sc-surface)" stroke="var(--sc-hairline-strong)" strokeWidth="1.1" />
                            <line x1="-5.5" y1="-8" x2="-5.5" y2="-1" stroke="#ef4444" strokeWidth="1.8" />
                            <line x1="-1" y1="-8" x2="-1" y2="-1" stroke="#ef4444" strokeWidth="1.8" />
                            <line x1="3.5" y1="-8" x2="3.5" y2="-1" stroke="#a16207" strokeWidth="1.8" />
                            <line x1="7" y1="-8" x2="7" y2="-1" stroke="#fbbf24" strokeWidth="1.4" />
                          </>
                        )}

                        {/* SPST Toggle SWITCH */}
                        {partLabel === 'SWITCH' && (
                          <>
                            <line x1="-16" y1="-4" x2="-8" y2="-4" stroke={circuitLive ? activeLab.liveColor : 'var(--sc-ink-muted)'} strokeWidth="1.5" strokeLinecap="round" />
                            <line x1="8" y1="-4" x2="16" y2="-4" stroke={circuitLive ? activeLab.liveColor : 'var(--sc-ink-muted)'} strokeWidth="1.5" strokeLinecap="round" />
                            <circle cx="-8" cy="-4" r="2.2" fill={circuitLive ? activeLab.liveColor : 'var(--sc-accent)'} />
                            <circle cx="8" cy="-4" r="2.2" fill={circuitLive ? activeLab.liveColor : 'var(--sc-ink-muted)'} />
                            <line
                              x1="-8"
                              y1="-4"
                              x2="8"
                              y2={powerOn && allConnected ? '-4' : '-11.5'}
                              stroke={circuitLive ? activeLab.liveColor : 'var(--sc-ink)'}
                              strokeWidth="1.9"
                              strokeLinecap="round"
                            />
                          </>
                        )}

                        {/* ARDUINO Uno-style controller */}
                        {partLabel === 'ARDUINO' && (
                          <>
                            <rect x="-14" y="-11" width="28" height="14" rx="2" fill="var(--sc-surface)" stroke={circuitLive ? '#0ea5e9' : 'var(--sc-hairline-strong)'} strokeWidth="1.2" />
                            <rect x="-5" y="-8.5" width="12" height="6" rx="1" fill="var(--sc-raised)" stroke="var(--sc-ink-muted)" strokeWidth="0.9" />
                            <rect x="-15" y="-8" width="4" height="5" rx="0.8" fill="var(--sc-ink-muted)" />
                            <circle cx="10" cy="-8" r="1.5" fill={circuitLive ? '#22c55e' : 'var(--sc-accent)'} />
                          </>
                        )}

                        {/* Individual RED / BLUE / GREEN LEDs (Lab 02) */}
                        {isRgbLed && (
                          <>
                            <circle
                              ref={(el) => {
                                rgbHaloRefs.current[rgbIdx] = el;
                              }}
                              cx="0"
                              cy="-5.5"
                              r="12"
                              fill={rgbHex}
                              fillOpacity="0"
                            />
                            <line x1="-2.5" y1="0" x2="-2.5" y2="3.5" stroke="var(--sc-ink-muted)" strokeWidth="1.2" />
                            <line x1="2.5" y1="0" x2="2.5" y2="3.5" stroke="var(--sc-ink-muted)" strokeWidth="1.2" />
                            <circle
                              ref={(el) => {
                                rgbLedRefs.current[rgbIdx] = el;
                              }}
                              cx="0"
                              cy="-5.5"
                              r="6"
                              fill={rgbHex}
                              fillOpacity={circuitLive ? '1' : '0.45'}
                              stroke={rgbHex}
                              strokeWidth="1.2"
                            />
                          </>
                        )}

                        {/* Lab 01: LIGHT bulb */}
                        {partLabel === 'LIGHT' && (
                          <>
                            <circle
                              cx="0"
                              cy="-5.5"
                              r="7"
                              fill={circuitLive ? '#fde047' : 'var(--sc-surface)'}
                              fillOpacity={circuitLive ? '0.92' : '1'}
                              stroke={circuitLive ? '#fbbf24' : 'var(--sc-hairline-strong)'}
                              strokeWidth="1.3"
                            />
                            <path
                              d="M -2.8 -4 L -1 -7.2 L 1 -4 L 2.8 -7.2"
                              fill="none"
                              stroke={circuitLive ? '#b45309' : 'var(--sc-ink-muted)'}
                              strokeWidth="1.1"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <rect x="-3" y="1.2" width="6" height="2.2" rx="0.6" fill="var(--sc-ink-muted)" />
                            {circuitLive && (
                              <g stroke="#fde047" strokeWidth="1.2" strokeLinecap="round">
                                <line x1="0" y1="-14.5" x2="0" y2="-17.5" />
                                <line x1="-10" y1="-10.5" x2="-12.5" y2="-12.5" />
                                <line x1="10" y1="-10.5" x2="12.5" y2="-12.5" />
                                <line x1="-11" y1="-5.5" x2="-13.8" y2="-5.5" />
                                <line x1="11" y1="-5.5" x2="13.8" y2="-5.5" />
                              </g>
                            )}
                          </>
                        )}

                        {/* L298N / DRIVER */}
                        {(partLabel === 'L298N' || partLabel === 'DRIVER') && (
                          <>
                            <rect x="-11" y="-10.5" width="22" height="13" rx="2" fill="var(--sc-surface)" stroke={circuitLive ? '#f05a1a' : 'var(--sc-hairline-strong)'} strokeWidth="1.2" />
                            <line x1="-15" y1="-7.5" x2="-11" y2="-7.5" stroke="var(--sc-ink-muted)" strokeWidth="1.1" />
                            <line x1="-15" y1="-3.5" x2="-11" y2="-3.5" stroke="var(--sc-ink-muted)" strokeWidth="1.1" />
                            <line x1="11" y1="-7.5" x2="15" y2="-7.5" stroke="var(--sc-ink-muted)" strokeWidth="1.1" />
                            <line x1="11" y1="-3.5" x2="15" y2="-3.5" stroke="var(--sc-ink-muted)" strokeWidth="1.1" />
                            <circle cx="0" cy="-4" r="2.2" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} />
                          </>
                        )}

                        {/* Lab 03: DC MOTOR with Spoked Robot Wheel */}
                        {partLabel === 'MOTOR' && (
                          <g ref={motorWheelRef} transform="translate(0 -4)">
                            <circle cx="0" cy="0" r="8.5" fill="var(--sc-surface)" stroke={circuitLive ? '#f05a1a' : 'var(--sc-ink-soft)'} strokeWidth="1.7" />
                            <line x1="-7.5" y1="0" x2="7.5" y2="0" stroke={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} strokeWidth="1.25" />
                            <line x1="0" y1="-7.5" x2="0" y2="7.5" stroke={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} strokeWidth="1.25" />
                            <circle cx="0" cy="0" r="2.2" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink)'} />
                          </g>
                        )}

                        {/* Lab 04: HC-SR04 SONAR */}
                        {partLabel === 'SONAR' && (
                          <>
                            <circle cx="-7.5" cy="-4.5" r="5" fill="var(--sc-surface)" stroke={circuitLive ? '#38bdf8' : 'var(--sc-hairline-strong)'} strokeWidth="1.25" />
                            <circle cx="7.5" cy="-4.5" r="5" fill="var(--sc-surface)" stroke={circuitLive ? '#38bdf8' : 'var(--sc-hairline-strong)'} strokeWidth="1.25" />
                            <circle cx="-7.5" cy="-4.5" r="1.8" fill={circuitLive ? '#38bdf8' : 'var(--sc-ink-muted)'} />
                            <circle cx="7.5" cy="-4.5" r="1.8" fill={circuitLive ? '#38bdf8' : 'var(--sc-ink-muted)'} />
                            {circuitLive && (
                              <>
                                <path ref={(el) => { sonarArcRefs.current[0] = el; }} d="M -9 0 Q 0 -10 9 0" fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round" transform="translate(0 -14)" />
                                <path ref={(el) => { sonarArcRefs.current[1] = el; }} d="M -9 0 Q 0 -10 9 0" fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round" transform="translate(0 -14)" />
                                <path ref={(el) => { sonarArcRefs.current[2] = el; }} d="M -9 0 Q 0 -10 9 0" fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round" transform="translate(0 -14)" />
                              </>
                            )}
                          </>
                        )}

                        {/* Lab 04: Piezo BUZZER */}
                        {partLabel === 'BUZZER' && (
                          <>
                            <circle cx="0" cy="-4.5" r="7" fill="var(--sc-surface)" stroke={circuitLive ? '#38bdf8' : 'var(--sc-hairline-strong)'} strokeWidth="1.35" />
                            <circle cx="0" cy="-4.5" r="2.4" fill={circuitLive ? '#38bdf8' : 'var(--sc-ink-muted)'} />
                            {circuitLive && (
                              <>
                                <circle ref={(el) => { buzzerWaveRefs.current[0] = el; }} cx="0" cy="-4.5" r="9.5" fill="none" stroke="#38bdf8" strokeWidth="1.2" />
                                <circle ref={(el) => { buzzerWaveRefs.current[1] = el; }} cx="0" cy="-4.5" r="12.5" fill="none" stroke="#38bdf8" strokeWidth="1.2" />
                                <circle ref={(el) => { buzzerWaveRefs.current[2] = el; }} cx="0" cy="-4.5" r="15.5" fill="none" stroke="#38bdf8" strokeWidth="1.2" />
                              </>
                            )}
                          </>
                        )}

                        {/* Lab 05: IR ARRAY */}
                        {partLabel === 'IR ARRAY' && (
                          <>
                            <line x1="-15" y1="-1" x2="15" y2="-1" stroke="var(--sc-ink-muted)" strokeWidth="2.2" strokeOpacity="0.45" strokeLinecap="round" />
                            <circle ref={(el) => { irLedRefs.current[0] = el; }} cx="-9.5" cy="-7.5" r="2.6" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} />
                            <circle ref={(el) => { irLedRefs.current[1] = el; }} cx="0" cy="-7.5" r="2.6" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} />
                            <circle ref={(el) => { irLedRefs.current[2] = el; }} cx="9.5" cy="-7.5" r="2.6" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink-muted)'} />
                          </>
                        )}

                        {/* Lab 05: Steering SERVO */}
                        {partLabel === 'SERVO' && (
                          <>
                            <circle cx="0" cy="-4" r="6" fill="var(--sc-surface)" stroke={circuitLive ? '#f05a1a' : 'var(--sc-hairline-strong)'} strokeWidth="1.25" />
                            <g ref={servoHornRef} transform="translate(0 -4)">
                              <rect x="-2" y="-10.5" width="4" height="11.5" rx="1.8" fill={circuitLive ? '#f05a1a' : 'var(--sc-ink-soft)'} />
                              <circle cx="0" cy="0" r="2" fill="var(--sc-ink)" />
                            </g>
                          </>
                        )}

                        {/* Component Label */}
                        <text
                          x="0"
                          y="12"
                          textAnchor="middle"
                          fill={isRgbLed && circuitLive ? rgbHex : circuitLive ? activeLab.liveColor : 'var(--sc-ink)'}
                          fontSize="6.6"
                          fontWeight="500"
                          fontFamily="var(--sc-font-mono)"
                          letterSpacing="0.03em"
                        >
                          {partLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>

                {/* Link 1 (Upper Arm): J1 -> J2 */}
                <g
                  ref={link1GroupRef}
                  transform={`translate(${BASE_X} ${BASE_Y}) rotate(${initLink1Deg.toFixed(2)})`}
                >
                  <path
                    d={`M 0 -17 L ${L1} -12 L ${L1} 12 L 0 17 Z`}
                    fill="var(--sc-raised)"
                    stroke="var(--sc-hairline-strong)"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <rect x="34" y="-6.5" width="44" height="13" rx="4" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1" />
                  <rect x="90" y="-5.5" width="44" height="11" rx="4" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1" />
                  <rect x="146" y="-4.5" width="26" height="9" rx="3" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1" />
                  <line x1="22" y1="-14" x2={L1 - 18} y2="-10" stroke="var(--sc-accent)" strokeWidth="1.5" strokeOpacity="0.85" />
                  <circle cx="0" cy="0" r="8" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="1.75" />
                  <circle cx="0" cy="0" r="2.6" fill="var(--sc-accent)" />
                </g>

                {/* Link 2 (Forearm): J2 -> J3 */}
                <g
                  ref={link2GroupRef}
                  transform={`translate(${INITIAL_IK.elbowX.toFixed(2)} ${INITIAL_IK.elbowY.toFixed(2)}) rotate(${initLink2Deg.toFixed(2)})`}
                >
                  <path
                    d={`M 0 -12.5 L ${L2} -8.5 L ${L2} 8.5 L 0 12.5 Z`}
                    fill="var(--sc-raised)"
                    stroke="var(--sc-hairline-strong)"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <line x1="24" y1="0" x2={L2 - 22} y2="0" stroke="var(--sc-hairline-strong)" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="24" y1="-9.5" x2="82" y2="-8.2" stroke="var(--sc-accent)" strokeWidth="1.5" strokeOpacity="0.85" />
                  <circle cx="0" cy="0" r="16" fill="var(--sc-surface)" stroke="var(--sc-hairline-strong)" strokeWidth="1.6" />
                  <circle cx="0" cy="0" r="9" fill="var(--sc-raised)" stroke="var(--sc-accent)" strokeWidth="1.5" />
                  <circle cx="0" cy="0" r="2.5" fill="var(--sc-ink)" />
                </g>

                {/* Wrist (J3) + Dual Mechanical Servo Gripper */}
                <g
                  ref={wristGroupRef}
                  transform={`translate(${INITIAL_IK.wristX.toFixed(2)} ${INITIAL_IK.wristY.toFixed(2)}) rotate(${INITIAL_IK.wristDeg.toFixed(2)})`}
                >
                  <rect x="-4" y="-12" width="20" height="24" rx="5" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.5" />
                  <circle cx="0" cy="0" r="7.5" fill="var(--sc-surface)" stroke="var(--sc-hairline-strong)" strokeWidth="1.4" />
                  <circle ref={wristLedRef} cx="8" cy="0" r="2.4" fill="var(--sc-ink-muted)" />

                  <g ref={upperJawRef} transform="translate(14 -13) rotate(-9)">
                    <path d="M 0 -3 L 15 -4 L 26 2 L 23 6 L 12 2 L 0 3 Z" fill="var(--sc-raised)" stroke="var(--sc-ink-soft)" strokeWidth="1.35" strokeLinejoin="round" />
                    <line x1="14" y1="2.2" x2="23" y2="5.4" stroke="var(--sc-accent)" strokeWidth="1.8" strokeLinecap="round" />
                  </g>

                  <g ref={lowerJawRef} transform="translate(14 13) rotate(9)">
                    <path d="M 0 3 L 15 4 L 26 -2 L 23 -6 L 12 -2 L 0 -3 Z" fill="var(--sc-raised)" stroke="var(--sc-ink-soft)" strokeWidth="1.35" strokeLinejoin="round" />
                    <line x1="14" y1="-2.2" x2="23" y2="-5.4" stroke="var(--sc-accent)" strokeWidth="1.8" strokeLinecap="round" />
                  </g>
                </g>

                {/* End-effector TCP reticle */}
                <g
                  ref={targetReticleRef}
                  transform={`translate(${INITIAL_IK.tipX.toFixed(2)} ${INITIAL_IK.tipY.toFixed(2)})`}
                >
                  <circle ref={gripRingRef} cx="0" cy="0" r="13" fill="none" stroke="var(--sc-hairline-strong)" strokeWidth="1.2" strokeDasharray="3 3" />
                  <line x1="-4" y1="0" x2="4" y2="0" stroke="var(--sc-accent)" strokeWidth="1.1" />
                  <line x1="0" y1="-4" x2="0" y2="4" stroke="var(--sc-accent)" strokeWidth="1.1" />
                </g>
              </svg>

              {/* Right-side Zoom In / Zoom Out Controls (Mobile Full-Screen Mode) */}
              {isMobileFullscreen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute right-3 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/90 p-1.5 shadow-lg backdrop-blur-md"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFullscreenZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))));
                    }}
                    disabled={fullscreenZoom >= 2}
                    aria-label="Zoom in lab"
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] text-[var(--sc-ink)] transition-colors hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFullscreenZoom(1);
                    }}
                    aria-label="Reset zoom to 100%"
                    className="cursor-pointer px-1 py-0.5 font-mono text-[10px] font-medium tabular-nums text-[var(--sc-ink-soft)] hover:text-[var(--sc-accent)]"
                  >
                    {Math.round(fullscreenZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFullscreenZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
                    }}
                    disabled={fullscreenZoom <= 0.75}
                    aria-label="Zoom out lab"
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] text-[var(--sc-ink)] transition-colors hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

                {/* Bottom-Docked Task Completion Bar (overlaid inside SVG stage so completing a lab never shrinks the rig) */}
                {showSuccessPopup && (
                  <div
                    role="status"
                    aria-live="polite"
                    aria-label={
                      labIndex < LAB_TASKS.length - 1
                        ? `Circuit complete Lab ${activeLab.code}`
                        : 'All 5 labs complete'
                    }
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 border-t border-[var(--sc-accent)]/60 bg-[var(--sc-surface)]/95 px-3 py-2.5 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--sc-accent)]/60 bg-[var(--sc-raised)] text-[var(--sc-accent)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--sc-accent)]">
                          {labIndex < LAB_TASKS.length - 1
                            ? `Circuit complete · Lab ${activeLab.code}`
                            : 'All 5 labs complete'}
                        </p>
                        <p className="truncate text-xs font-medium leading-snug text-[var(--sc-ink)] sm:text-sm">
                          {labIndex < LAB_TASKS.length - 1
                            ? 'Continue to the next task?'
                            : 'Ready for real certifications?'}
                        </p>
                      </div>
                    </div>

                    <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
                      {labIndex < LAB_TASKS.length - 1 ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              resetPartsForLab(labIndex + 1);
                            }}
                            className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center rounded-[8px] bg-[var(--sc-accent)] px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                          >
                            <span className="truncate">Next task</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              popupDismissedRef.current = true;
                              setShowSuccessPopup(false);
                            }}
                            className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-3 text-xs font-medium text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
                          >
                            <span className="truncate">Keep testing</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsMobileFullscreen(false);
                              onStartTrial();
                            }}
                            className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center rounded-[8px] bg-[var(--sc-accent)] px-3 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                          >
                            <span className="truncate">Start free trial</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              resetPartsForLab(0);
                            }}
                            className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-3 text-xs font-medium text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
                          >
                            <span className="truncate">Replay Lab 01</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

              </div>

              {/* Bottom Component Status Boxes + Live Telemetry + 5-Lab Switcher Bar */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`relative z-10 shrink-0 border-t border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/95 px-3 py-2.5 backdrop-blur-sm sm:px-4 ${
                  isMobileFullscreen ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
                }`}
              >
                {/* Row 0: Component Socket Status Boxes (lights up green when placed in correct socket) */}
                <div
                  aria-label="Component placement status"
                  className="pointer-events-none mb-2 flex h-[24px] flex-nowrap items-center gap-1.5 overflow-hidden"
                >
                  {activeLab.parts.map((partLabel, idx) => {
                    const placed = Boolean(placedMask[idx]);
                    return (
                      <div
                        key={`${labIndex}-status-${partLabel}`}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.04em] transition-all duration-200 ${
                          placed
                            ? 'border-[#22c55e]/75 bg-[#22c55e]/15 text-[#4ade80] shadow-[0_0_10px_rgba(34,197,94,0.28)]'
                            : 'border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/80 text-[var(--sc-ink-muted)]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 ${
                            placed
                              ? 'bg-[#22c55e] shadow-[0_0_6px_#22c55e]'
                              : 'bg-[var(--sc-ink-muted)]/50'
                          }`}
                        />
                        <span>{partLabel}</span>
                        {placed && <span className="text-[9px] text-[#4ade80]">✓</span>}
                      </div>
                    );
                  })}
                </div>

                {/* Row 1: Live Mono Telemetry */}
                <div className="pointer-events-none flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums sm:text-[10.5px]">
                  <div className="flex min-w-0 items-center gap-x-2.5 sm:gap-x-3.5">
                    <span className="hidden text-[var(--sc-ink-muted)] sm:inline">
                      J1{' '}
                      <span ref={j1TextRef} className="text-[var(--sc-ink)]">
                        {formatAngle(INITIAL_IK.theta1Deg)}
                      </span>
                    </span>
                    <span className="hidden text-[var(--sc-ink-muted)] sm:inline">
                      J2{' '}
                      <span ref={j2TextRef} className="text-[var(--sc-ink)]">
                        {formatAngle(INITIAL_IK.theta2Deg)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap text-[var(--sc-ink-muted)]">
                      CIRCUIT{' '}
                      <span
                        className="font-medium"
                        style={{
                          color: circuitLive
                            ? activeLab.liveColor
                            : placedCount > 0
                              ? 'var(--sc-accent)'
                              : 'var(--sc-ink)',
                        }}
                      >
                        {placedCount}/{totalParts}
                      </span>
                    </span>
                    <span
                      className="truncate font-medium"
                      style={{
                        color: circuitLive ? activeLab.liveColor : 'var(--sc-ink-soft)',
                      }}
                    >
                      {circuitLive ? activeLab.liveStatus : activeLab.idleStatus}
                    </span>
                  </div>

                  <span className="shrink-0 whitespace-nowrap text-[var(--sc-ink-muted)]">
                    GRIP{' '}
                    <span
                      className="font-medium"
                      style={{
                        color: statusAccent ? 'var(--sc-accent)' : 'var(--sc-ink)',
                      }}
                    >
                      {statusBadge}
                    </span>
                  </span>
                </div>

                {/* Row 2: Previous (<) / LAB XX / 05 · Task Name / 5 Dots / Next (>) */}
                <div className="mt-1.5 flex min-h-[36px] items-center justify-between gap-2 border-t border-[var(--sc-hairline)] pt-1.5">
                  <button
                    type="button"
                    onClick={handlePrevLab}
                    aria-label="Previous lab task"
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:h-8 sm:w-8"
                  >
                    <ChevronLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                    <span className="truncate font-mono text-[10.5px] font-medium tracking-[0.04em] text-[var(--sc-ink)]">
                      LAB {activeLab.code} / 05 · {activeLab.name}
                    </span>
                    <div className="hidden items-center gap-1.5 sm:flex" role="tablist" aria-label="Select lab task">
                      {LAB_TASKS.map((lab, idx) => (
                        <button
                          key={lab.code}
                          type="button"
                          role="tab"
                          aria-selected={idx === labIndex}
                          aria-label={`Lab ${lab.code}: ${lab.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            resetPartsForLab(idx);
                          }}
                          className="h-1.5 cursor-pointer rounded-full transition-[width,background-color] duration-200"
                          style={{
                            width: idx === labIndex ? '16px' : '6px',
                            backgroundColor:
                              idx === labIndex
                                ? 'var(--sc-accent)'
                                : 'var(--sc-hairline-strong)',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextLab}
                    aria-label="Next lab task"
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:h-8 sm:w-8"
                  >
                    <ChevronRight className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
