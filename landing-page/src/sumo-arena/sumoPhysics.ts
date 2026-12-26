import {
  DOHYO_RADIUS,
  ROBOT_RADIUS,
  ROUND_DURATION_S,
  SHIKIRI_OFFSET_X,
  TAWARA_INNER_RADIUS,
  type SumoAiArchetype,
  type SumoAiBrain,
  type SumoAiTactic,
  type SumoBotState,
  type SumoCollisionFX,
  type SumoDifficulty,
  type SumoInput,
  type SumoMatchPhase,
  type SumoMatchState,
  type SumoPlayMode,
  type SumoStepEvents,
} from './types';

const AI_ARCHETYPES: readonly SumoAiArchetype[] = [
  'bull',
  'flanker',
  'matador',
  'tactician',
  'wildcard',
];

function createSumoAiBrain(existingArchetype?: SumoAiArchetype): SumoAiBrain {
  const archetype =
    existingArchetype ?? AI_ARCHETYPES[Math.floor(Math.random() * AI_ARCHETYPES.length)];
  const preferredSide: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  return {
    archetype,
    preferredSide,
    aggression: 0.45 + Math.random() * 0.5,
    flankRadius: 0.26 + Math.random() * 0.26,
    leadFactor: 0.1 + Math.random() * 0.24,
    phaseOffset: Math.random() * Math.PI * 2,
    tactic:
      archetype === 'bull'
        ? 'charge'
        : archetype === 'flanker'
          ? 'flank'
          : archetype === 'matador'
            ? 'bait'
            : archetype === 'tactician'
              ? 'center_claim'
              : 'feint',
    tacticUntil: 0,
    tacticSide: preferredSide,
    sidestepUntil: 0,
    sidestepDir: preferredSide,
    boostCooldownUntil: 0,
  };
}

function pickNextAiTactic(brain: SumoAiBrain, nowSec: number): void {
  const r = Math.random();
  let next: SumoAiTactic;
  switch (brain.archetype) {
    case 'bull':
      next = r < 0.58 ? 'charge' : r < 0.8 ? 'flank' : 'center_claim';
      break;
    case 'flanker':
      next = r < 0.52 ? 'flank' : r < 0.76 ? 'feint' : 'charge';
      break;
    case 'matador':
      next = r < 0.42 ? 'bait' : r < 0.74 ? 'feint' : 'flank';
      break;
    case 'tactician':
      next = r < 0.36 ? 'center_claim' : r < 0.66 ? 'flank' : r < 0.86 ? 'charge' : 'feint';
      break;
    default: {
      const pool: SumoAiTactic[] = ['charge', 'flank', 'feint', 'bait', 'center_claim'];
      next = pool[Math.floor(Math.random() * pool.length)];
      break;
    }
  }
  brain.tactic = next;
  if (Math.random() < 0.45) {
    brain.tacticSide = (brain.tacticSide === 1 ? -1 : 1) as 1 | -1;
  } else if (Math.random() < 0.35) {
    brain.tacticSide = brain.preferredSide;
  }
  brain.tacticUntil = nowSec + 1.05 + Math.random() * 1.75;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function createBot(
  id: 'p1' | 'p2',
  name: string,
  colorHex: string,
  isCpu: boolean,
): SumoBotState {
  const isP1 = id === 'p1';
  return {
    id,
    name,
    colorHex,
    isCpu,
    x: isP1 ? -SHIKIRI_OFFSET_X : SHIKIRI_OFFSET_X,
    z: 0,
    vx: 0,
    vz: 0,
    // yaw = +PI/2 faces +X (right), -PI/2 faces -X (left)
    yaw: isP1 ? Math.PI * 0.5 : -Math.PI * 0.5,
    omega: 0,
    boostEnergy: 1.0,
    boostActive: false,
    anchorActive: false,
    anchorHoldTime: 0,
    scoopedTimer: 0,
    staggerTimer: 0,
    overheatTimer: 0,
    boostLockedOut: false,
    boostCooldownTimer: 0,
    boostCommitTimer: 0,
    snapPivotTimer: 0,
    snapPivotCooldown: 0,
    snapPivotDir: 0,
    edgeClingTimer: 0,
    launchSurgeTimer: 0,
    launchPenaltyTimer: 0,
    wheelDist: 0,
    edgeDanger: 0,
    ringOut: false,
    fallY: 0,
    fallVy: 0,
    fallPitch: 0,
    fallRoll: 0,
    aiBrain: isCpu ? createSumoAiBrain() : undefined,
  };
}

export function createInitialSumoMatch(opts: {
  playMode: SumoPlayMode;
  difficulty: SumoDifficulty;
  targetWins: number;
}): SumoMatchState {
  const p2Label =
    opts.playMode === '1vcpu' ? `CPU (${opts.difficulty.toUpperCase()})` : 'P2';
  return {
    playMode: opts.playMode,
    difficulty: opts.difficulty,
    phase: 'READY',
    targetWins: opts.targetWins,
    roundNumber: 1,
    scoreP1: 0,
    scoreP2: 0,
    roundTimeLeft: ROUND_DURATION_S,
    countdownTimer: 3.0,
    revealTimer: 0,
    roundOverTimer: 0,
    p1Ready: false,
    p2Ready: opts.playMode === '1vcpu',
    lastRoundWinner: null,
    lastRoundReason: '',
    firstOutSlot: null,
    bothOut: false,
    matchWinner: null,
    bots: [
      createBot('p1', 'P1 · YOU', '#F05A1A', false),
      createBot('p2', p2Label, '#0EA5E9', opts.playMode === '1vcpu'),
    ],
    lastCollision: null,
    shakeIntensity: 0,
    hitstopTimer: 0,
    clinchActive: false,
    clinchAdvantage: 0,
  };
}

interface SumoInternalMeta {
  lastTurboClashTime: number;
  lastImpactEmitTime: number;
  countdownEarlyBoostP1: boolean;
  countdownEarlyBoostP2: boolean;
  playingStartTime: number;
  p1LaunchChecked: boolean;
  p2LaunchChecked: boolean;
}

const matchMetaMap = new WeakMap<SumoMatchState, SumoInternalMeta>();

function getMatchMeta(state: SumoMatchState): SumoInternalMeta {
  let meta = matchMetaMap.get(state);
  if (!meta) {
    meta = {
      lastTurboClashTime: -10,
      lastImpactEmitTime: -10,
      countdownEarlyBoostP1: false,
      countdownEarlyBoostP2: false,
      playingStartTime: -10,
      p1LaunchChecked: true,
      p2LaunchChecked: true,
    };
    matchMetaMap.set(state, meta);
  }
  return meta;
}

export function resetSumoRound(
  state: SumoMatchState,
  nextPhase: SumoMatchPhase = 'COUNTDOWN',
): void {
  const reset = (bot: SumoBotState, isP1: boolean) => {
    bot.x = isP1 ? -SHIKIRI_OFFSET_X : SHIKIRI_OFFSET_X;
    bot.z = 0;
    bot.vx = 0;
    bot.vz = 0;
    bot.yaw = isP1 ? Math.PI * 0.5 : -Math.PI * 0.5;
    bot.omega = 0;
    bot.boostEnergy = 1.0;
    bot.boostActive = false;
    bot.anchorActive = false;
    bot.anchorHoldTime = 0;
    bot.scoopedTimer = 0;
    bot.staggerTimer = 0;
    bot.overheatTimer = 0;
    bot.boostLockedOut = false;
    bot.boostCooldownTimer = 0;
    bot.boostCommitTimer = 0;
    bot.snapPivotTimer = 0;
    bot.snapPivotCooldown = 0;
    bot.snapPivotDir = 0;
    bot.edgeClingTimer = 0;
    bot.launchSurgeTimer = 0;
    bot.launchPenaltyTimer = 0;
    bot.edgeDanger = 0;
    bot.ringOut = false;
    bot.fallY = 0;
    bot.fallVy = 0;
    bot.fallPitch = 0;
    bot.fallRoll = 0;
  };
  reset(state.bots[0], true);
  reset(state.bots[1], false);
  state.phase = nextPhase;
  state.roundTimeLeft = ROUND_DURATION_S;
  state.countdownTimer = nextPhase === 'COUNTDOWN' ? 3.0 : 0;
  state.revealTimer = 0;
  state.roundOverTimer = 0;
  state.p1Ready = false;
  state.p2Ready = state.playMode === '1vcpu';
  state.firstOutSlot = null;
  state.bothOut = false;
  state.lastCollision = null;
  state.shakeIntensity = 0;
  state.hitstopTimer = 0;
  state.clinchActive = false;
  state.clinchAdvantage = 0;
  const meta = getMatchMeta(state);
  meta.lastTurboClashTime = -10;
  meta.lastImpactEmitTime = -10;
  meta.countdownEarlyBoostP1 = false;
  meta.countdownEarlyBoostP2 = false;
  meta.playingStartTime = -10;
  meta.p1LaunchChecked = true;
  meta.p2LaunchChecked = true;

  // Randomize starting position & opening brain tactic on each CPU bot's own half
  // so every round and every tournament room plays out differently!
  if (nextPhase === 'POSITIONING') {
    const maxR = TAWARA_INNER_RADIUS - ROBOT_RADIUS - 0.14;
    const randomizeCpuStart = (bot: SumoBotState, isP1: boolean) => {
      const sign = isP1 ? -1 : 1;
      const absX = 0.32 + Math.random() * 0.56;
      const cpuX = sign * absX;
      const maxZ = Math.sqrt(Math.max(0.04, maxR * maxR - absX * absX));
      const cpuZ = (Math.random() * 2 - 1) * maxZ * 0.84;
      const aimYaw = Math.atan2(-cpuX, -cpuZ * 0.45) + (Math.random() - 0.5) * 0.42;
      bot.x = cpuX;
      bot.z = cpuZ;
      bot.yaw = wrapAngle(aimYaw);
      bot.aiBrain = createSumoAiBrain(
        bot.aiBrain && Math.random() > 0.3 ? bot.aiBrain.archetype : undefined,
      );
    };
    if (state.bots[0].isCpu) randomizeCpuStart(state.bots[0], true);
    if (state.bots[1].isCpu || state.playMode === '1vcpu') randomizeCpuStart(state.bots[1], false);
  }
}

export function computeSumoCpuInput(
  cpu: SumoBotState,
  opp: SumoBotState,
  difficulty: SumoDifficulty,
  nowSec: number,
): SumoInput {
  if (cpu.ringOut) {
    return { throttle: 0, steer: 0, boost: false, speedLevel: 9 };
  }

  // Lazily initialize a unique randomized tactical brain for this bot
  if (!cpu.aiBrain) {
    cpu.aiBrain = createSumoAiBrain();
  }
  const brain = cpu.aiBrain;

  // Periodically re-evaluate tactical plan with per-bot randomized timers
  if (nowSec >= brain.tacticUntil) {
    pickNextAiTactic(brain, nowSec);
  }

  const distCenter = Math.hypot(cpu.x, cpu.z);
  const oppEdge = Math.hypot(opp.x, opp.z);
  const dx = opp.x - cpu.x;
  const dz = opp.z - cpu.z;
  const distOpp = Math.hypot(dx, dz) || 0.001;
  const ux = dx / distOpp;
  const uz = dz / distOpp;
  const px = -uz;
  const pz = ux;

  // Reactive Interrupt: Detect incoming enemy Turbo charge -> Matador / Flanker sidestep!
  const oppFwdX = Math.sin(opp.yaw);
  const oppFwdZ = Math.cos(opp.yaw);
  const oppAimDot = oppFwdX * -ux + oppFwdZ * -uz;
  const evadeSkill = difficulty === 'easy' ? 0.18 : difficulty === 'medium' ? 0.52 : 0.85;
  if (
    opp.boostActive &&
    oppAimDot > 0.86 &&
    distOpp > 0.38 &&
    distOpp < 1.25 &&
    nowSec > brain.sidestepUntil + 0.9 &&
    (brain.archetype === 'matador' || brain.archetype === 'flanker' || brain.archetype === 'wildcard') &&
    Math.random() < evadeSkill * 0.16
  ) {
    const leftTestR = Math.hypot(cpu.x + px * 0.45, cpu.z + pz * 0.45);
    const rightTestR = Math.hypot(cpu.x - px * 0.45, cpu.z - pz * 0.45);
    brain.sidestepDir = leftTestR < rightTestR ? 1 : -1;
    brain.sidestepUntil = nowSec + 0.52 + Math.random() * 0.35;
  }

  // Velocity-predicted intercept point (scaled by difficulty & bot's leadFactor)
  const leadScale = difficulty === 'easy' ? 0.2 : difficulty === 'medium' ? 0.65 : 1.0;
  const leadT = clamp(distOpp * 0.22, 0.05, 0.32) * brain.leadFactor * 3.0 * leadScale;
  const predOppX = opp.x + opp.vx * leadT;
  const predOppZ = opp.z + opp.vz * leadT;

  let targetX = predOppX;
  let targetZ = predOppZ;
  let wantsReverse = false;
  const edgeLimit = difficulty === 'easy' ? 1.22 : difficulty === 'medium' ? 1.13 : 1.05;

  // 1. Reactive Priority: Curved Edge Escape when close to white Tawara border
  if (distCenter > edgeLimit) {
    const w = clamp((distCenter - edgeLimit) / 0.24, 0, 1);
    const escapeSide =
      Math.hypot(cpu.x + px * 0.35, cpu.z + pz * 0.35) <
      Math.hypot(cpu.x - px * 0.35, cpu.z - pz * 0.35)
        ? 1
        : -1;
    const safeX = -cpu.x * 0.55 + px * escapeSide * 0.42;
    const safeZ = -cpu.z * 0.55 + pz * escapeSide * 0.42;
    targetX = predOppX * (1 - w) + safeX * w;
    targetZ = predOppZ * (1 - w) + safeZ * w;
  }
  // 2. Reactive Priority: Active Matador Sidestep Dodge
  else if (nowSec < brain.sidestepUntil) {
    targetX = cpu.x + px * brain.sidestepDir * 0.65 + ux * 0.15;
    targetZ = cpu.z + pz * brain.sidestepDir * 0.65 + uz * 0.15;
  }
  // 3. Reactive Priority: Decisive Ring-Out Finisher when opponent is on the edge
  else if (oppEdge > 0.96 && distCenter < oppEdge + 0.08) {
    const outX = opp.x / (oppEdge || 1);
    const outZ = opp.z / (oppEdge || 1);
    targetX = opp.x + outX * 0.18;
    targetZ = opp.z + outZ * 0.18;
  }
  // 4. Planned Tactical Brain Moves (unique per bot!)
  else {
    const flankScale = difficulty === 'easy' ? 0.55 : difficulty === 'medium' ? 0.85 : 1.1;
    if (brain.tactic === 'flank' && distOpp > 0.44) {
      const offset = brain.flankRadius * flankScale * brain.tacticSide;
      targetX = predOppX + px * offset;
      targetZ = predOppZ + pz * offset;
    } else if (brain.tactic === 'feint' && distOpp > 0.48) {
      const feintFlip = Math.sin(nowSec * 3.1 + brain.phaseOffset) >= 0 ? 1 : -1;
      const offset = 0.36 * flankScale * feintFlip;
      targetX = predOppX + px * offset;
      targetZ = predOppZ + pz * offset;
    } else if (brain.tactic === 'bait' && distOpp > 0.52 && distOpp < 1.15 && distCenter < 0.85) {
      targetX = predOppX + px * 0.42 * brain.tacticSide;
      targetZ = predOppZ + pz * 0.42 * brain.tacticSide;
      wantsReverse = distOpp < 0.72 && Math.sin(nowSec * 2.2 + brain.phaseOffset) > 0.25;
    } else if (brain.tactic === 'center_claim' && distOpp > 0.65) {
      targetX = predOppX * 0.55 + px * 0.18 * brain.tacticSide;
      targetZ = predOppZ * 0.55 + pz * 0.18 * brain.tacticSide;
    }
  }

  // Forward vector for yaw is (sin(yaw), cos(yaw))
  const desiredYaw = Math.atan2(targetX - cpu.x, targetZ - cpu.z);
  const err = wrapAngle(desiredYaw - cpu.yaw);
  const turnGain = difficulty === 'easy' ? 2.2 : difficulty === 'medium' ? 3.2 : 4.3;
  const steer = clamp(-err * turnGain, -1, 1);
  const align = Math.cos(err);

  const throttle = wantsReverse
    ? -0.58
    : align > -0.15
      ? clamp(0.48 + align * 0.52, 0.28, 1)
      : -0.35;

  const alignedCharge = Math.abs(err) < 0.26 && distOpp < 0.78 && !wantsReverse;
  const edgeFinish = Math.abs(err) < 0.38 && distOpp < 0.62 && oppEdge > 0.96;

  // Hysteresis + per-bot randomized tactical burst windows (NEVER spams boost!)
  const baseStart = difficulty === 'easy' ? 0.84 : difficulty === 'medium' ? 0.70 : 0.58;
  const startThreshold = clamp(baseStart + (0.7 - brain.aggression) * 0.16, 0.52, 0.92);
  const stopThreshold = 0.26;
  const waveFreq = 0.58 + brain.aggression * 0.34;
  const waveGate = difficulty === 'easy' ? 0.64 : difficulty === 'medium' ? 0.42 : 0.22;
  const tacticalWindow =
    Math.sin(nowSec * waveFreq + brain.phaseOffset) > waveGate &&
    nowSec >= brain.boostCooldownUntil;

  let boost = false;
  if (cpu.boostActive) {
    boost = cpu.boostEnergy > stopThreshold && (alignedCharge || edgeFinish);
    if (!boost) {
      brain.boostCooldownUntil = nowSec + 1.1 + Math.random() * 1.4;
    }
  } else {
    boost =
      cpu.boostEnergy >= startThreshold &&
      (edgeFinish || (alignedCharge && tacticalWindow));
  }

  // Fair-play Anchor-Lock & Snap-Pivot decisions with human-like reaction windows
  const cpuFacingOpp = Math.sin(cpu.yaw) * ux + Math.cos(cpu.yaw) * uz;
  const incomingCharge = opp.boostActive && oppAimDot > 0.78 && distOpp < 0.78 && distOpp > 0.34;
  const braceArchetype =
    brain.archetype === 'tactician' || brain.archetype === 'bull' || brain.archetype === 'wildcard';
  const braceThreshold = difficulty === 'easy' ? 0.18 : difficulty === 'medium' ? 0.52 : 0.82;
  const wantsBraceCharge =
    incomingCharge &&
    braceArchetype &&
    cpuFacingOpp > 0.65 &&
    cpu.boostEnergy > 0.25 &&
    (cpu.overheatTimer ?? 0) <= 0 &&
    (cpu.anchorActive || Math.sin(nowSec * 6.0 + brain.phaseOffset) < braceThreshold * 2 - 1);
  const wantsEdgeBrace =
    distCenter > 1.16 &&
    distOpp < 0.58 &&
    oppAimDot > 0.72 &&
    cpuFacingOpp > 0.62 &&
    cpu.boostEnergy > 0.22 &&
    (cpu.overheatTimer ?? 0) <= 0;
  const anchor = (wantsBraceCharge || wantsEdgeBrace) && (cpu.anchorHoldTime ?? 0) < 1.05;
  if (anchor) {
    boost = false;
  }

  let snapPivot: -1 | 0 | 1 = 0;
  const dodgeArchetype =
    brain.archetype === 'matador' || brain.archetype === 'flanker' || brain.archetype === 'wildcard';
  if (
    !anchor &&
    dodgeArchetype &&
    opp.boostActive &&
    oppAimDot > 0.84 &&
    distOpp < 0.86 &&
    distOpp > 0.38 &&
    (cpu.snapPivotCooldown ?? 0) <= 0 &&
    (cpu.overheatTimer ?? 0) <= 0 &&
    cpu.boostEnergy >= 0.35 &&
    nowSec < brain.sidestepUntil
  ) {
    snapPivot = brain.sidestepDir;
    boost = false;
  }

  return { throttle, steer, boost, anchor, snapPivot, speedLevel: 9 };
}

const BLADE_FWD = 0.24;
const BLADE_HALF_W = 0.185;
const CLINCH_BREAK_RAD = (32 * Math.PI) / 180;

function getFrontBladeEdges(bot: SumoBotState) {
  const fx = Math.sin(bot.yaw);
  const fz = Math.cos(bot.yaw);
  const rx = fz;
  const rz = -fx;
  const cx = bot.x + fx * BLADE_FWD;
  const cz = bot.z + fz * BLADE_FWD;
  return {
    left: { x: cx - rx * BLADE_HALF_W, z: cz - rz * BLADE_HALF_W },
    right: { x: cx + rx * BLADE_HALF_W, z: cz + rz * BLADE_HALF_W },
  };
}

function resolveControlAxes(bot: SumoBotState, input: SumoInput): { throttle: number; steer: number } {
  let throttle = clamp(input.throttle, -1, 1);
  let steer = clamp(input.steer, -1, 1);
  if (input.controlMode === 'arcade') {
    const sx = steer; // +1 = screen right (+X)
    const sz = -throttle; // +1 throttle = screen up (-Z)
    const mag = Math.hypot(sx, sz);
    if (mag > 0.08) {
      const desiredYaw = Math.atan2(sx, sz);
      const err = wrapAngle(desiredYaw - bot.yaw);
      steer = clamp(-err * 3.4, -1, 1);
      throttle = clamp(Math.cos(err) * Math.min(1, mag), -0.55, 1);
    } else {
      throttle = 0;
      steer = 0;
    }
  }
  return { throttle, steer };
}

function stepBot(
  bot: SumoBotState,
  input: SumoInput,
  dt: number,
): { boostStarted: boolean; tireSlip: number } {
  if (bot.ringOut) {
    // Gravity tumble off the raised circular Dohyo
    bot.fallVy -= 13.5 * dt;
    bot.fallY += bot.fallVy * dt;
    bot.x += bot.vx * dt;
    bot.z += bot.vz * dt;
    bot.vx *= Math.exp(-dt * 1.1);
    bot.vz *= Math.exp(-dt * 1.1);
    const outYaw = Math.atan2(bot.x, bot.z);
    const rel = wrapAngle(outYaw - bot.yaw);
    bot.fallPitch = clamp(bot.fallPitch + Math.cos(rel) * 3.2 * dt, -1.2, 1.2);
    bot.fallRoll = clamp(bot.fallRoll + Math.sin(rel) * 3.2 * dt, -1.2, 1.2);
    bot.boostActive = false;
    bot.anchorActive = false;
    return { boostStarted: false, tireSlip: 0 };
  }

  // Decrement combat state timers
  bot.overheatTimer = Math.max(0, (bot.overheatTimer ?? 0) - dt);
  bot.boostCooldownTimer = Math.max(0, (bot.boostCooldownTimer ?? 0) - dt);
  bot.boostCommitTimer = Math.max(0, (bot.boostCommitTimer ?? 0) - dt);
  bot.scoopedTimer = Math.max(0, (bot.scoopedTimer ?? 0) - dt);
  bot.staggerTimer = Math.max(0, (bot.staggerTimer ?? 0) - dt);
  bot.snapPivotTimer = Math.max(0, (bot.snapPivotTimer ?? 0) - dt);
  bot.snapPivotCooldown = Math.max(0, (bot.snapPivotCooldown ?? 0) - dt);
  bot.launchSurgeTimer = Math.max(0, (bot.launchSurgeTimer ?? 0) - dt);
  bot.launchPenaltyTimer = Math.max(0, (bot.launchPenaltyTimer ?? 0) - dt);

  // Unlock 0%-depleted boost once energy recharges to 15%
  const BOOST_RECHARGE_MIN = 0.15;
  const BOOST_SPAM_COOLDOWN_S = 0.45;
  if (bot.boostLockedOut && bot.boostEnergy >= BOOST_RECHARGE_MIN) {
    bot.boostLockedOut = false;
  }

  const prevBoost = bot.boostActive;
  const resolved = resolveControlAxes(bot, input);
  let throttle = resolved.throttle;
  let steer = resolved.steer;

  const isOverheated = bot.overheatTimer > 0;
  const isBoostLocked = Boolean(bot.boostLockedOut) || isOverheated;
  const isStaggered = bot.staggerTimer > 0;
  const isScooped = bot.scoopedTimer > 0;

  // Snap-Pivot / Matador Sidestep trigger (costs 0.25 energy, 0.85s cooldown -> 0.22s yaw whip + 0.22m lateral juke)
  const reqPivot = input.snapPivot ?? 0;
  if (
    reqPivot !== 0 &&
    bot.snapPivotCooldown <= 0 &&
    !isBoostLocked &&
    !isStaggered &&
    !isScooped &&
    !input.anchor &&
    bot.boostEnergy >= 0.25
  ) {
    bot.boostEnergy = Math.max(0, bot.boostEnergy - 0.25);
    if (bot.boostEnergy <= 0) {
      bot.boostEnergy = 0;
      bot.boostLockedOut = true;
    }
    bot.snapPivotTimer = 0.22;
    bot.snapPivotCooldown = 0.85;
    bot.snapPivotDir = reqPivot;
    bot.boostCommitTimer = 0;
    bot.boostActive = false;
    const fx0 = Math.sin(bot.yaw);
    const fz0 = Math.cos(bot.yaw);
    const rx0 = fz0;
    const rz0 = -fx0;
    // Initial lateral juke burst calibrated with latDamp during pivot to travel ~0.22m over 0.22s
    bot.vx += rx0 * reqPivot * 1.25;
    bot.vz += rz0 * reqPivot * 1.25;
  }

  const inSnapPivot = bot.snapPivotTimer > 0;

  // Magnetic Anchor-Lock (max 1.4s hold, drains shared boostEnergy at 0.35/s)
  const wantsAnchor =
    Boolean(input.anchor) &&
    !isBoostLocked &&
    !isStaggered &&
    !isScooped &&
    !inSnapPivot &&
    bot.boostEnergy > 0.01 &&
    (bot.anchorHoldTime ?? 0) < 1.4;

  if (wantsAnchor) {
    bot.anchorActive = true;
    bot.anchorHoldTime = (bot.anchorHoldTime ?? 0) + dt;
    bot.boostEnergy = Math.max(0, bot.boostEnergy - 0.35 * dt);
    bot.boostActive = false;
    bot.boostCommitTimer = 0;
    if (bot.boostEnergy <= 0) {
      bot.boostEnergy = 0;
      bot.boostLockedOut = true;
      bot.anchorActive = false;
    }
  } else {
    bot.anchorActive = false;
    if (!input.anchor) {
      bot.anchorHoldTime = 0;
    }
  }

  // Anti-spam Turbo Boost: 0.45s cooldown after release + hitting 0% locks boost until 15% recharged
  const canStartBoost =
    !bot.anchorActive &&
    !isBoostLocked &&
    !isStaggered &&
    !inSnapPivot &&
    (bot.boostCooldownTimer ?? 0) <= 0 &&
    Boolean(input.boost) &&
    Math.abs(throttle) > 0.12 &&
    bot.boostEnergy > 0.04;

  const canContinueBoost =
    prevBoost &&
    !bot.anchorActive &&
    !isBoostLocked &&
    !isStaggered &&
    !inSnapPivot &&
    Boolean(input.boost) &&
    Math.abs(throttle) > 0.12 &&
    bot.boostEnergy > 0;

  if (!prevBoost && canStartBoost) {
    bot.boostCommitTimer = 0.25;
  }

  const committedBoost =
    bot.boostCommitTimer > 0 &&
    !bot.anchorActive &&
    !isBoostLocked &&
    !isStaggered &&
    !inSnapPivot &&
    bot.boostEnergy > 0;

  const wantsBoost = committedBoost || canContinueBoost || canStartBoost;
  if (committedBoost && Math.abs(throttle) < 0.25) {
    throttle = throttle < 0 ? -0.75 : 0.85;
  }

  bot.boostActive = wantsBoost;
  if (wantsBoost) {
    bot.boostEnergy = Math.max(0, bot.boostEnergy - 0.40 * dt);
    if (bot.boostEnergy <= 0) {
      bot.boostEnergy = 0;
      bot.boostActive = false;
      bot.boostCommitTimer = 0;
      bot.boostLockedOut = true;
      bot.boostCooldownTimer = BOOST_SPAM_COOLDOWN_S;
    }
  } else {
    if (prevBoost) {
      bot.boostCooldownTimer = Math.max(bot.boostCooldownTimer ?? 0, BOOST_SPAM_COOLDOWN_S);
    }
    if (!bot.anchorActive) {
      bot.boostEnergy = Math.min(1, bot.boostEnergy + 0.24 * dt);
      if (bot.boostLockedOut && bot.boostEnergy >= BOOST_RECHARGE_MIN) {
        bot.boostLockedOut = false;
      }
    }
  }

  // Base competition kinematics + fair-play combat modifiers
  let maxAccel = bot.boostActive ? 6.8 : 4.8;
  let maxSpeed = bot.boostActive ? 2.45 : 1.85;
  let turnRate = bot.boostActive ? 3.4 : 5.6;
  let latDamp = bot.boostActive ? 5.4 : 7.8;

  // Tachiai Launch Timing modifiers
  if (bot.launchSurgeTimer > 0) {
    maxAccel *= 1.15;
    maxSpeed *= 1.15;
  } else if (bot.launchPenaltyTimer > 0) {
    maxAccel *= 0.85;
    maxSpeed *= 0.85;
  }

  // Anchor-Lock traction & speed lock
  if (bot.anchorActive) {
    maxSpeed = 0.35;
    turnRate *= 0.5;
    latDamp = 15.0;
  }

  // Scooped lift penalty (wheels partially off Dohyo)
  if (isScooped) {
    maxAccel *= 0.35;
    latDamp = 2.6;
  }

  // Staggered after Perfect Brace reflection
  if (isStaggered) {
    maxAccel *= 0.25;
    turnRate *= 0.4;
  }

  // Snap-Pivot lateral glide freedom
  if (inSnapPivot) {
    latDamp = 2.0;
  }

  // Tawara white-ring friction drop (30% grip loss outside black zone)
  const distBefore = Math.hypot(bot.x, bot.z);
  if (distBefore > TAWARA_INNER_RADIUS) {
    maxAccel *= 0.70;
    latDamp *= 0.70;
  }

  // Steering (steer > 0 turns right -> decreases yaw)
  if (inSnapPivot) {
    bot.omega = -(bot.snapPivotDir ?? 0) * 11.0;
  } else {
    const targetOmega = -steer * turnRate;
    bot.omega += (targetOmega - bot.omega) * Math.min(1, dt * 14);
  }
  bot.yaw = wrapAngle(bot.yaw + bot.omega * dt);

  const fx = Math.sin(bot.yaw);
  const fz = Math.cos(bot.yaw);
  const rx = fz;
  const rz = -fx;

  bot.vx += fx * throttle * maxAccel * dt;
  bot.vz += fz * throttle * maxAccel * dt;

  // High rubber traction resists sideways sliding unless shoved hard by opponent's plow;
  // allow knockback impulses above maxSpeed to bleed off smoothly instead of clamping instantly
  const fwdVel = bot.vx * fx + bot.vz * fz;
  const latVel = bot.vx * rx + bot.vz * rz;
  let dampedFwd: number;
  if (Math.abs(fwdVel) > maxSpeed * 1.05) {
    dampedFwd = fwdVel * Math.exp(-dt * 4.2);
  } else if (Math.abs(throttle) > 0.05) {
    dampedFwd = clamp(fwdVel, -maxSpeed * 0.78, maxSpeed);
  } else {
    dampedFwd = fwdVel * Math.exp(-dt * 5.2);
  }
  const dampedLat = latVel * Math.exp(-dt * latDamp);

  bot.vx = fx * dampedFwd + rx * dampedLat;
  bot.vz = fz * dampedFwd + rz * dampedLat;

  bot.x += bot.vx * dt;
  bot.z += bot.vz * dt;
  bot.wheelDist += dampedFwd * dt;

  const distCenter = Math.hypot(bot.x, bot.z);
  bot.edgeDanger = clamp(
    (distCenter - (TAWARA_INNER_RADIUS - 0.35)) / (DOHYO_RADIUS - (TAWARA_INNER_RADIUS - 0.35)),
    0,
    1,
  );

  // Subtle acceleration pitch & steering lean
  const targetPitch = bot.boostActive ? -0.06 : -throttle * 0.025;
  bot.fallPitch += (targetPitch - bot.fallPitch) * Math.min(1, dt * 10);
  bot.fallRoll += (steer * 0.03 - bot.fallRoll) * Math.min(1, dt * 10);

  const tireSlip = inSnapPivot
    ? 0.85
    : clamp((Math.abs(latVel) - 0.65) / 1.4, 0, 1);

  return { boostStarted: !prevBoost && bot.boostActive, tireSlip };
}

export function stepSumoPhysics(
  state: SumoMatchState,
  inP1: SumoInput,
  inP2: SumoInput,
  dtRaw: number,
  nowSec: number,
): SumoStepEvents {
  const dt = Math.min(0.033, Math.max(0.001, dtRaw));
  const events: SumoStepEvents = {};
  const meta = getMatchMeta(state);

  state.shakeIntensity *= Math.exp(-dt * 12);
  if (state.shakeIntensity < 0.004) state.shakeIntensity = 0;

  if (state.phase === 'MATCH_OVER') {
    return events;
  }

  // Hitstop freeze frame (35-55ms on heavy impacts, Perfect Braces, and Ring-Outs)
  if ((state.hitstopTimer ?? 0) > 0) {
    state.hitstopTimer = Math.max(0, (state.hitstopTimer ?? 0) - dt);
    return events;
  }

  // Helper to keep robots on their own half of the Dohyo during READY warmup & POSITIONING
  const maxHalfR = TAWARA_INNER_RADIUS - ROBOT_RADIUS - 0.03;
  const minCenterGap = ROBOT_RADIUS + 0.04;
  const clampToHalf = (bot: SumoBotState, side: 'left' | 'right') => {
    if (side === 'left') {
      if (bot.x > -minCenterGap) {
        bot.x = -minCenterGap;
        if (bot.vx > 0) bot.vx = 0;
      }
    } else {
      if (bot.x < minCenterGap) {
        bot.x = minCenterGap;
        if (bot.vx < 0) bot.vx = 0;
      }
    }
    const r = Math.hypot(bot.x, bot.z);
    if (r > maxHalfR) {
      const s = maxHalfR / r;
      bot.x *= s;
      bot.z *= s;
      bot.vx *= 0.2;
      bot.vz *= 0.2;
    }
    bot.boostEnergy = 1.0;
    bot.boostActive = false;
    bot.anchorActive = false;
    bot.overheatTimer = 0;
    bot.boostLockedOut = false;
    bot.boostCooldownTimer = 0;
    bot.edgeDanger = 0;
  };

  // Pre-Tournament READY Warmup: players can drive freely on their own half while waiting for Management to start!
  if (state.phase === 'READY') {
    if (!state.bots[0].hidden) {
      stepBot(state.bots[0], { ...inP1, boost: false, anchor: false, snapPivot: 0 }, dt);
      clampToHalf(state.bots[0], 'left');
    }
    if (!state.bots[1].hidden && state.playMode === '1v1-local') {
      stepBot(state.bots[1], { ...inP2, boost: false, anchor: false, snapPivot: 0 }, dt);
      clampToHalf(state.bots[1], 'right');
    }
    return events;
  }

  // Hidden-Opponent Pre-Round Positioning Phase:
  // Each player moves freely inside their half of the Dohyo (cannot cross x = 0 center divider or leave black zone)
  if (state.phase === 'POSITIONING') {
    if (!state.p1Ready) {
      stepBot(state.bots[0], { ...inP1, boost: false, anchor: false, snapPivot: 0 }, dt);
      clampToHalf(state.bots[0], 'left');
    } else {
      state.bots[0].vx = 0;
      state.bots[0].vz = 0;
      state.bots[0].omega = 0;
    }

    if (state.playMode === '1v1-local') {
      if (!state.p2Ready) {
        stepBot(state.bots[1], { ...inP2, boost: false, anchor: false, snapPivot: 0 }, dt);
        clampToHalf(state.bots[1], 'right');
      } else {
        state.bots[1].vx = 0;
        state.bots[1].vz = 0;
        state.bots[1].omega = 0;
      }
    }

    if (state.p1Ready && state.p2Ready) {
      state.bots[0].vx = 0;
      state.bots[0].vz = 0;
      state.bots[0].omega = 0;
      state.bots[1].vx = 0;
      state.bots[1].vz = 0;
      state.bots[1].omega = 0;
      state.phase = 'REVEAL';
      // Synced directly to paced broadcast intro unlock (Round 1: 5.25s full face-off, Rounds 2+: 3.90s fast round)
      state.revealTimer = state.roundNumber > 1 ? 3.90 : 5.25;
      meta.countdownEarlyBoostP1 = false;
      meta.countdownEarlyBoostP2 = false;
    }
    return events;
  }

  // Reveal Phase: Tekken broadcast intro plays, then unlocks straight to PLAYING on FIGHT! (no 3-2-1)
  if (state.phase === 'REVEAL') {
    state.revealTimer -= dt;
    if (state.revealTimer <= 0.22) {
      meta.countdownEarlyBoostP1 = Boolean(inP1.boost);
      meta.countdownEarlyBoostP2 = Boolean(inP2.boost);
    }
    if (state.revealTimer <= 0) {
      state.revealTimer = 0;
      state.countdownTimer = 0;
      state.phase = 'PLAYING';
      events.countdownTick = 0;
      meta.playingStartTime = nowSec;
      meta.p1LaunchChecked = false;
      meta.p2LaunchChecked = false;
      if (meta.countdownEarlyBoostP1) {
        state.bots[0].launchPenaltyTimer = 0.25;
        meta.p1LaunchChecked = true;
        if (!state.bots[0].isCpu) events.launchCue = 'early';
      }
      if (meta.countdownEarlyBoostP2) {
        state.bots[1].launchPenaltyTimer = 0.25;
        meta.p2LaunchChecked = true;
        if (!state.bots[1].isCpu && !events.launchCue) events.launchCue = 'early';
      }
    }
    return events;
  }

  if (state.phase === 'COUNTDOWN') {
    const prevCeil = Math.ceil(state.countdownTimer);
    state.countdownTimer -= dt;
    // Track holding boost early right before GO! for Tachiai false-start check
    if (state.countdownTimer <= 0.22) {
      meta.countdownEarlyBoostP1 = Boolean(inP1.boost);
      meta.countdownEarlyBoostP2 = Boolean(inP2.boost);
    }
    const nextCeil = Math.ceil(state.countdownTimer);
    if (nextCeil !== prevCeil && nextCeil > 0) {
      events.countdownTick = nextCeil;
    }
    if (state.countdownTimer <= 0) {
      state.countdownTimer = 0;
      state.phase = 'PLAYING';
      events.countdownTick = 0;
      meta.playingStartTime = nowSec;
      meta.p1LaunchChecked = false;
      meta.p2LaunchChecked = false;

      // Penalize holding boost early through the GO! signal
      if (meta.countdownEarlyBoostP1) {
        state.bots[0].launchPenaltyTimer = 0.25;
        meta.p1LaunchChecked = true;
        if (!state.bots[0].isCpu) events.launchCue = 'early';
      }
      if (meta.countdownEarlyBoostP2) {
        state.bots[1].launchPenaltyTimer = 0.25;
        meta.p2LaunchChecked = true;
        if (!state.bots[1].isCpu && !events.launchCue) events.launchCue = 'early';
      }
    }
    return events;
  }

  // Ring-Out Detection with Edge-Cling claw-back save window (scales cleanly with DOHYO_RADIUS)
  const clingStartR = DOHYO_RADIUS - 0.06;
  const clingMaxR = DOHYO_RADIUS + 0.03;
  const clingHoldR = DOHYO_RADIUS + 0.025;
  const evaluateRingOut = (bot: SumoBotState): boolean => {
    const d = Math.hypot(bot.x, bot.z);
    if (d < clingStartR) {
      bot.edgeClingTimer = Math.max(0, (bot.edgeClingTimer ?? 0) - dt * 1.5);
      return false;
    }
    const outVel = (bot.vx * bot.x + bot.vz * bot.z) / (d || 1);
    if (d <= DOHYO_RADIUS) {
      if (outVel > 0.05 && outVel < 0.55) {
        bot.edgeClingTimer = Math.min(0.35, (bot.edgeClingTimer ?? 0) + dt * 0.35);
      }
      return false;
    }
    const canCling =
      d <= clingMaxR &&
      outVel < 0.55 &&
      (bot.edgeClingTimer ?? 0) < 0.35 &&
      (bot.scoopedTimer ?? 0) <= 0 &&
      (bot.staggerTimer ?? 0) <= 0;
    if (canCling) {
      bot.edgeClingTimer = (bot.edgeClingTimer ?? 0) + dt;
      if (d > clingHoldR) {
        const s = clingHoldR / d;
        bot.x *= s;
        bot.z *= s;
      }
      return false;
    }
    return true;
  };

  if (state.phase === 'ROUND_OVER') {
    // Keep ring-out bot(s) tumbling off the raised Dohyo, and let any surviving bot
    // whose follow-through momentum carries it off the edge also fall into the void
    // without flipping the 1st-out-loses / 2nd-out-wins winner or double-scoring.
    stepBot(state.bots[0], { throttle: 0, steer: 0, boost: false, speedLevel: 5 }, dt);
    stepBot(state.bots[1], { throttle: 0, steer: 0, boost: false, speedLevel: 5 }, dt);
    for (const bot of state.bots) {
      if (!bot.ringOut && evaluateRingOut(bot)) {
        bot.ringOut = true;
      }
    }
    if (
      state.firstOutSlot &&
      !state.bothOut &&
      state.bots[0].ringOut &&
      state.bots[1].ringOut
    ) {
      state.bothOut = true;
      state.lastRoundReason =
        state.firstOutSlot === 'p1'
          ? 'BOTH OUT · P1 FELL FIRST'
          : 'BOTH OUT · P2 FELL FIRST';
    }
    state.clinchActive = false;
    state.clinchAdvantage = 0;
    state.roundOverTimer -= dt;
    if (state.roundOverTimer <= 0) {
      if (state.scoreP1 >= state.targetWins || state.scoreP2 >= state.targetWins) {
        state.phase = 'MATCH_OVER';
        state.matchWinner = state.scoreP1 >= state.targetWins ? 'p1' : 'p2';
      } else {
        state.roundNumber += 1;
        resetSumoRound(state, 'POSITIONING');
      }
    }
    return events;
  }

  // PLAYING
  // Tachiai fresh launch window (within 0.18s of GO! transition -> 0.30s +15% surge)
  const sinceGo = nowSec - meta.playingStartTime;
  if (sinceGo >= 0 && sinceGo <= 0.18) {
    const checkFreshLaunch = (bot: SumoBotState, inp: SumoInput, checked: boolean): boolean => {
      if (checked) return true;
      const engaged = Math.abs(inp.throttle) > 0.35 || Math.abs(inp.steer) > 0.35 || Boolean(inp.boost);
      if (engaged) {
        bot.launchSurgeTimer = 0.30;
        if (!bot.isCpu && !events.launchCue) events.launchCue = 'perfect';
        return true;
      }
      return false;
    };
    meta.p1LaunchChecked = checkFreshLaunch(state.bots[0], inP1, meta.p1LaunchChecked);
    meta.p2LaunchChecked = checkFreshLaunch(state.bots[1], inP2, meta.p2LaunchChecked);
  } else if (sinceGo > 0.18) {
    meta.p1LaunchChecked = true;
    meta.p2LaunchChecked = true;
  }

  state.roundTimeLeft = Math.max(0, state.roundTimeLeft - dt);
  if (state.roundTimeLeft <= 0) {
    // Time expired: closer to center wins the round!
    const d1 = Math.hypot(state.bots[0].x, state.bots[0].z);
    const d2 = Math.hypot(state.bots[1].x, state.bots[1].z);
    const rw: 'p1' | 'p2' | 'draw' = Math.abs(d1 - d2) < 0.03 ? 'draw' : d1 < d2 ? 'p1' : 'p2';
    if (rw === 'p1') state.scoreP1 += 1;
    else if (rw === 'p2') state.scoreP2 += 1;
    state.lastRoundWinner = rw;
    state.lastRoundReason = rw === 'draw' ? 'Time Up · Draw' : 'Time Up · Center Control';
    state.firstOutSlot = null;
    state.bothOut = false;
    state.phase = 'ROUND_OVER';
    state.roundOverTimer = 1.85;
    state.clinchActive = false;
    state.clinchAdvantage = 0;
    events.ringOutWinner = rw;
    return events;
  }

  // Capture pre-step radial distances so same-tick double ring-outs resolve exact crossing order
  const prevDistP1 = Math.hypot(state.bots[0].x, state.bots[0].z);
  const prevDistP2 = Math.hypot(state.bots[1].x, state.bots[1].z);

  const r1 = stepBot(state.bots[0], inP1, dt);
  const r2 = stepBot(state.bots[1], inP2, dt);
  if (r1.boostStarted || r2.boostStarted) events.boostStarted = true;
  const maxSlip = Math.max(r1.tireSlip, r2.tireSlip);
  if (maxSlip > 0.15) events.tireSlip = maxSlip;

  // Pure rigid-body steel-plow collision physics (NO HP / NO life bar!)
  const p1 = state.bots[0];
  const p2 = state.bots[1];
  state.clinchActive = false;
  state.clinchAdvantage = 0;

  if (!p1.ringOut && !p2.ringOut) {
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const minDist = ROBOT_RADIUS * 2;
    const nx = dx / dist;
    const nz = dz / dist;

    // Front steel plow wedge alignment
    const p1FwdDot = Math.sin(p1.yaw) * nx + Math.cos(p1.yaw) * nz;
    const p2FwdDot = Math.sin(p2.yaw) * -nx + Math.cos(p2.yaw) * -nz;

    if (dist < minDist) {
      const overlap = minDist - dist;

      // Magnetic Anchor-Lock grants 1.85x frontal mass resistance ONLY when facing attacker (fwdDot > 0.60); zero bonus on flank/rear!
      const p1AnchorBonus = p1.anchorActive && p1FwdDot > 0.60 ? 1.85 : 1.0;
      const p2AnchorBonus = p2.anchorActive && p2FwdDot > 0.60 ? 1.85 : 1.0;

      const p1Power =
        (p1.boostActive ? 1.5 : 1.0) *
        (p1FwdDot > 0.45 ? 1.25 : 0.85) *
        p1AnchorBonus *
        ((p1.staggerTimer ?? 0) > 0 ? 0.55 : 1.0);
      const p2Power =
        (p2.boostActive ? 1.5 : 1.0) *
        (p2FwdDot > 0.45 ? 1.25 : 0.85) *
        p2AnchorBonus *
        ((p2.staggerTimer ?? 0) > 0 ? 0.55 : 1.0);
      const totalPower = p1Power + p2Power;
      const p1Share = p2Power / totalPower;
      const p2Share = p1Power / totalPower;

      p1.x -= nx * overlap * p1Share;
      p1.z -= nz * overlap * p1Share;
      p2.x += nx * overlap * p2Share;
      p2.z += nz * overlap * p2Share;

      const rvx = p1.vx - p2.vx;
      const rvz = p1.vz - p2.vz;
      const relNormal = rvx * nx + rvz * nz;

      // Scientific Front Blade Geometry: Left & Right Front Leading Edges
      const e1 = getFrontBladeEdges(p1);
      const e2 = getFrontBladeEdges(p2);
      const edgePairs = [
        [e1.left, e2.left],
        [e1.left, e2.right],
        [e1.right, e2.left],
        [e1.right, e2.right],
      ] as const;
      let bestEdgeDist = Infinity;
      let edgeContactX = (p1.x + p2.x) * 0.5;
      let edgeContactZ = (p1.z + p2.z) * 0.5;
      for (const [a, b] of edgePairs) {
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < bestEdgeDist) {
          bestEdgeDist = d;
          edgeContactX = (a.x + b.x) * 0.5;
          edgeContactZ = (a.z + b.z) * 0.5;
        }
      }

      // Check Perfect Brace first: absorbing a boosting head-on ram within anchorHoldTime <= 0.28s
      const p1PerfectBrace =
        Boolean(p1.anchorActive) &&
        (p1.anchorHoldTime ?? 99) <= 0.28 &&
        p1FwdDot > 0.60 &&
        p2.boostActive &&
        p2FwdDot > 0.55 &&
        relNormal > 0.5;
      const p2PerfectBrace =
        Boolean(p2.anchorActive) &&
        (p2.anchorHoldTime ?? 99) <= 0.28 &&
        p2FwdDot > 0.60 &&
        p1.boostActive &&
        p1FwdDot > 0.55 &&
        relNormal > 0.5;

      // Check if BOTH robots are clashing on their front left/right blade edges while BOTH have >=10% turbo active
      const bothFrontEdges = p1FwdDot > 0.52 && p2FwdDot > 0.52 && bestEdgeDist < 0.24;
      const bothTurbo10 =
        p1.boostActive && p2.boostActive && p1.boostEnergy >= 0.10 && p2.boostEnergy >= 0.10;
      const clashCooldownReady = nowSec - meta.lastTurboClashTime >= 3.0;
      // Strict edge lockout: NO knockback when either robot is near the white Tawara edge
      // so knockback can NEVER yeet a bot off the cliff into an unfair instant ring-out!
      const knockbackSafeRadius = TAWARA_INNER_RADIUS - 0.38;
      const p1DistCenter = Math.hypot(p1.x, p1.z);
      const p2DistCenter = Math.hypot(p2.x, p2.z);
      const neitherNearEdge =
        p1DistCenter < knockbackSafeRadius && p2DistCenter < knockbackSafeRadius;

      let handledSpecialImpact = false;

      if ((p1PerfectBrace || p2PerfectBrace) && neitherNearEdge) {
        handledSpecialImpact = true;
        const attacker = p1PerfectBrace ? p2 : p1;
        const defender = p1PerfectBrace ? p1 : p2;
        const outX = p1PerfectBrace ? nx : -nx;
        const outZ = p1PerfectBrace ? nz : -nz;
        const incomingSpeed = Math.hypot(attacker.vx, attacker.vz);
        // -15% knockback power & capped so deflection resets neutral without launching off the cliff
        const reflectSpeed = Math.min(2.15, (incomingSpeed * 0.65 + 0.85) * 0.85);
        attacker.vx = outX * reflectSpeed;
        attacker.vz = outZ * reflectSpeed;
        attacker.staggerTimer = 0.30;
        attacker.boostActive = false;
        attacker.boostCommitTimer = 0;
        defender.vx *= 0.2;
        defender.vz *= 0.2;

        const intensity = clamp(0.75 + relNormal * 0.15, 0.75, 1.0);
        state.hitstopTimer = 0.045;
        state.shakeIntensity = Math.max(state.shakeIntensity, 0.10);
        state.lastCollision = {
          time: nowSec,
          x: edgeContactX,
          z: edgeContactZ,
          intensity,
          type: 'brace',
        };
        meta.lastImpactEmitTime = nowSec;
        events.perfectBrace = true;
        events.clashIntensity = intensity;
        events.impactType = 'brace';
      } else if (bothFrontEdges && bothTurbo10 && clashCooldownReady && neitherNearEdge) {
        // Double-Turbo front-edge welding clash (-15% knockback power + strict near-edge lockout)
        handledSpecialImpact = true;
        meta.lastTurboClashTime = nowSec;
        meta.lastImpactEmitTime = nowSec;
        const intensity = clamp(0.65 + Math.max(0, relNormal) * 0.35, 0.65, 1.0);
        const mutualKnockback = 2.09; // 2.46 * 0.85 (-15% knockback)
        p1.vx = -nx * mutualKnockback;
        p1.vz = -nz * mutualKnockback;
        p2.vx = nx * mutualKnockback;
        p2.vz = nz * mutualKnockback;

        state.hitstopTimer = 0.052;
        events.clashIntensity = intensity;
        events.impactType = 'clash';
        state.lastCollision = {
          time: nowSec,
          x: edgeContactX,
          z: edgeContactZ,
          intensity,
          type: 'clash',
        };
        state.shakeIntensity = Math.max(state.shakeIntensity, intensity * 0.11);
      }

      if (!handledSpecialImpact && relNormal > 0) {
        // -15% base collision knockback + smooth edge taper so near-edge collisions push fairly without cliff-yeeting
        const impulse = 1.06 * relNormal; // 1.25 * 0.85
        const p1EdgeDamp =
          p1DistCenter > knockbackSafeRadius
            ? clamp((TAWARA_INNER_RADIUS - p1DistCenter) / 0.38, 0.28, 1.0)
            : 1.0;
        const p2EdgeDamp =
          p2DistCenter > knockbackSafeRadius
            ? clamp((TAWARA_INNER_RADIUS - p2DistCenter) / 0.38, 0.28, 1.0)
            : 1.0;
        // Continuous Wedge Under-Scoop when attacker front blade catches defender flank/rear
        const p1Scoops = p1FwdDot > 0.65 && p2FwdDot < 0.35 && relNormal > 0.6;
        const p2Scoops = p2FwdDot > 0.65 && p1FwdDot < 0.35 && relNormal > 0.6;
        if (p1Scoops) {
          const scoopDur = clamp(0.35 + (relNormal - 0.6) * 0.12, 0.35, 0.55);
          p2.scoopedTimer = Math.max(p2.scoopedTimer ?? 0, scoopDur);
          p2.anchorActive = false;
        }
        if (p2Scoops) {
          const scoopDur = clamp(0.35 + (relNormal - 0.6) * 0.12, 0.35, 0.55);
          p1.scoopedTimer = Math.max(p1.scoopedTimer ?? 0, scoopDur);
          p1.anchorActive = false;
        }

        const wedge1 = p1FwdDot > 0.55 && p2FwdDot < 0.42 ? 1.48 : 1.0;
        const wedge2 = p2FwdDot > 0.55 && p1FwdDot < 0.42 ? 1.48 : 1.0;

        p1.vx -= nx * impulse * p1Share * wedge2 * p1EdgeDamp;
        p1.vz -= nz * impulse * p1Share * wedge2 * p1EdgeDamp;
        p2.vx += nx * impulse * p2Share * wedge1 * p2EdgeDamp;
        p2.vz += nz * impulse * p2Share * wedge1 * p2EdgeDamp;

        // Corner/edge hook rotational torque (r x F from off-center blade edge contact)
        const c1 = Math.sin(p1.yaw) * nz - Math.cos(p1.yaw) * nx;
        const c2 = Math.sin(p2.yaw) * -nz - Math.cos(p2.yaw) * -nx;
        p1.omega += c1 * impulse * (wedge2 > 1 ? 1.85 : 1.35);
        p2.omega += c2 * impulse * (wedge1 > 1 ? 1.85 : 1.35);

        // Sustained steel-to-steel pushing torque while locked together
        const pushForce = 1.85 * dt;
        p2.vx += nx * (p1Power - p2Power * 0.42) * pushForce;
        p2.vz += nz * (p1Power - p2Power * 0.42) * pushForce;
        p1.vx -= nx * (p2Power - p1Power * 0.42) * pushForce;
        p1.vz -= nz * (p2Power - p1Power * 0.42) * pushForce;

        // Tiered Impacts on ALL solid contacts (relNormal > 0.45)
        if (relNormal > 0.45 && nowSec - meta.lastImpactEmitTime >= 0.12) {
          meta.lastImpactEmitTime = nowSec;
          const impactType: SumoCollisionFX['type'] =
            p1Scoops || p2Scoops
              ? 'scoop'
              : p1FwdDot > 0.65 && p2FwdDot > 0.65
                ? 'clinch'
                : 'bump';
          const intensity = clamp((relNormal - 0.30) / 2.2, 0.25, 0.92);
          events.clashIntensity = intensity;
          events.impactType = impactType;
          state.lastCollision = {
            time: nowSec,
            x: edgeContactX,
            z: edgeContactZ,
            intensity,
            type: impactType,
          };
          state.shakeIntensity = Math.max(state.shakeIntensity, intensity * 0.065);
          if (relNormal > 2.2) {
            state.hitstopTimer = Math.max(state.hitstopTimer ?? 0, 0.038);
          }
        }
      }
    }

    // Blade-Lock Clinch & Rotational Pry-Off (resolves continuous front-to-front pushing even when relNormal <= 0!)
    if (dist < minDist + 0.03 && p1FwdDot > 0.65 && p2FwdDot > 0.65) {
      const a1 = resolveControlAxes(p1, inP1);
      const a2 = resolveControlAxes(p2, inP2);
      const drive1 =
        (0.35 + Math.max(0, a1.throttle) * 0.85) *
        (p1.boostActive ? 1.45 : 1.0) *
        (p1.anchorActive ? 1.45 : 1.0) *
        (0.7 + 0.3 * p1FwdDot) *
        ((p1.staggerTimer ?? 0) > 0 ? 0.35 : 1.0);
      const drive2 =
        (0.35 + Math.max(0, a2.throttle) * 0.85) *
        (p2.boostActive ? 1.45 : 1.0) *
        (p2.anchorActive ? 1.45 : 1.0) *
        (0.7 + 0.3 * p2FwdDot) *
        ((p2.staggerTimer ?? 0) > 0 ? 0.35 : 1.0);

      const advantage = clamp((drive1 - drive2) / (drive1 + drive2 + 0.001), -1, 1);
      state.clinchActive = true;
      state.clinchAdvantage = advantage;

      // Continuous shove along collision normal so head-to-head lock never stalls at relNormal <= 0
      const shove = advantage * 3.4 * dt;
      p1.vx += nx * shove;
      p1.vz += nz * shove;
      p2.vx += nx * shove;
      p2.vz += nz * shove;

      // Steering pry-off torque twists opponent off-axis
      p2.omega += -a1.steer * 3.8 * dt;
      p1.omega += -a2.steer * 3.8 * dt;

      // Twisting opponent > 32° off the head-on axis breaks clinch cleanly
      const axisMisalign = Math.abs(wrapAngle(p2.yaw - (p1.yaw + Math.PI)));
      if (axisMisalign > CLINCH_BREAK_RAD) {
        const px = -nz;
        const pz = nx;
        const prySign = wrapAngle(p2.yaw - (p1.yaw + Math.PI)) >= 0 ? 1 : -1;
        if (p1FwdDot >= p2FwdDot) {
          p2.vx += px * prySign * 0.95 + nx * 0.45;
          p2.vz += pz * prySign * 0.95 + nz * 0.45;
          p1.vx += nx * 0.35;
          p1.vz += nz * 0.35;
        } else {
          p1.vx -= px * prySign * 0.95 + nx * 0.45;
          p1.vz -= pz * prySign * 0.95 + nz * 0.45;
          p2.vx -= nx * 0.35;
          p2.vz -= nz * 0.35;
        }
        state.clinchActive = false;
        state.clinchAdvantage = 0;
      }
    }
  }

  const d1 = Math.hypot(p1.x, p1.z);
  const d2 = Math.hypot(p2.x, p2.z);
  const p1Out = evaluateRingOut(p1);
  const p2Out = evaluateRingOut(p2);

  if (p1Out || p2Out) {
    // Rule: 1st car out LOSES, 2nd car WINS (never a draw when both go out).
    let firstOut: 'p1' | 'p2';
    if (p1Out && p2Out) {
      const t1 = (DOHYO_RADIUS - prevDistP1) / Math.max(1e-6, d1 - prevDistP1);
      const t2 = (DOHYO_RADIUS - prevDistP2) / Math.max(1e-6, d2 - prevDistP2);
      if (Math.abs(t1 - t2) > 1e-6) {
        firstOut = t1 < t2 ? 'p1' : 'p2';
      } else {
        firstOut = d1 >= d2 ? 'p1' : 'p2';
      }
    } else {
      firstOut = p1Out ? 'p1' : 'p2';
    }
    const rw: 'p1' | 'p2' = firstOut === 'p1' ? 'p2' : 'p1';
    const bothOutNow = p1Out && p2Out;

    if (p1Out) p1.ringOut = true;
    if (p2Out) p2.ringOut = true;

    if (rw === 'p1') state.scoreP1 += 1;
    else state.scoreP2 += 1;

    state.firstOutSlot = firstOut;
    state.bothOut = bothOutNow;
    state.lastRoundWinner = rw;
    state.lastRoundReason = bothOutNow
      ? firstOut === 'p1'
        ? 'BOTH OUT · P1 FELL FIRST'
        : 'BOTH OUT · P2 FELL FIRST'
      : 'RING OUT!';
    state.phase = 'ROUND_OVER';
    state.roundOverTimer = 1.85;
    state.hitstopTimer = 0.050;
    state.clinchActive = false;
    state.clinchAdvantage = 0;
    state.shakeIntensity = Math.max(state.shakeIntensity, 0.08);
    events.ringOutWinner = rw;
  }

  return events;
}

/**
 * Mirror an interpolated tournament/spectator MatchState (from TournamentHubPage snapshots)
 * into a SumoMatchState so TournamentTeamPortal and SpectatorPage render the real 3D Dohyo.
 */
export function syncMatchStateToSumoView(
  src: {
    phase: string;
    scoreHome: number;
    scoreAway: number;
    matchTimeRemaining: number;
    countdownTimer: number;
    sumoPhase?: SumoMatchPhase;
    hideOpponentSide?: 'left' | 'right' | 'both' | null;
    sumoP1Ready?: boolean;
    sumoP2Ready?: boolean;
    sumoRoundNumber?: number;
    robots: Array<{
      x: number;
      z: number;
      heading: number;
      wheelAngleLeft?: number;
      hidden?: boolean;
      playerName?: string;
    }>;
  },
  dst: SumoMatchState,
): void {
  dst.scoreP1 = src.scoreHome;
  dst.scoreP2 = src.scoreAway;
  dst.roundTimeLeft = src.matchTimeRemaining;
  dst.countdownTimer = src.countdownTimer;
  dst.hideOpponentSide = src.hideOpponentSide ?? null;
  if (typeof src.sumoP1Ready === 'boolean') dst.p1Ready = src.sumoP1Ready;
  if (typeof src.sumoP2Ready === 'boolean') dst.p2Ready = src.sumoP2Ready;
  if (typeof src.sumoRoundNumber === 'number') dst.roundNumber = src.sumoRoundNumber;
  dst.phase =
    src.sumoPhase ??
    (src.phase === 'GAME_OVER'
      ? 'MATCH_OVER'
      : src.phase === 'COUNTDOWN'
        ? 'COUNTDOWN'
        : src.phase === 'READY'
          ? 'READY'
          : 'PLAYING');
  const r0 = src.robots[0];
  if (r0 && !r0.hidden) {
    dst.bots[0].hidden = false;
    dst.bots[0].x = r0.x;
    dst.bots[0].z = r0.z;
    dst.bots[0].yaw = r0.heading;
    dst.bots[0].wheelDist = (r0.wheelAngleLeft ?? 0) / 8;
    dst.bots[0].ringOut = Math.hypot(r0.x, r0.z) > DOHYO_RADIUS + 0.05;
    dst.bots[0].fallY = dst.bots[0].ringOut ? -0.25 : 0;
    if (r0.playerName) dst.bots[0].name = r0.playerName;
  } else {
    dst.bots[0].hidden = true;
    dst.bots[0].ringOut = false;
    dst.bots[0].fallY = 0;
  }
  const r1 = src.robots[1];
  if (r1 && !r1.hidden) {
    dst.bots[1].hidden = false;
    dst.bots[1].x = r1.x;
    dst.bots[1].z = r1.z;
    dst.bots[1].yaw = r1.heading;
    dst.bots[1].wheelDist = (r1.wheelAngleLeft ?? 0) / 8;
    dst.bots[1].ringOut = Math.hypot(r1.x, r1.z) > DOHYO_RADIUS + 0.05;
    dst.bots[1].fallY = dst.bots[1].ringOut ? -0.25 : 0;
    if (r1.playerName) dst.bots[1].name = r1.playerName;
  } else {
    dst.bots[1].hidden = true;
    dst.bots[1].ringOut = false;
    dst.bots[1].fallY = 0;
  }
}
