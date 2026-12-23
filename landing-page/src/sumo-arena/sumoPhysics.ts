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
    matchWinner: null,
    bots: [
      createBot('p1', 'P1 · YOU', '#F05A1A', false),
      createBot('p2', p2Label, '#0EA5E9', opts.playMode === '1vcpu'),
    ],
    lastCollision: null,
    shakeIntensity: 0,
  };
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
  state.lastCollision = null;
  state.shakeIntensity = 0;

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

  return { throttle, steer, boost, speedLevel: 9 };
}

const BLADE_FWD = 0.24;
const BLADE_HALF_W = 0.185;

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

function stepBot(bot: SumoBotState, input: SumoInput, dt: number): boolean {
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
    return false;
  }

  const prevBoost = bot.boostActive;
  let throttle = clamp(input.throttle, -1, 1);
  let steer = clamp(input.steer, -1, 1);

  // Soccer-identical screen-relative arcade steering for Overhead / Broadcast views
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

  const wantsBoost = Boolean(input.boost) && Math.abs(throttle) > 0.12 && bot.boostEnergy > 0.04;
  bot.boostActive = wantsBoost;
  if (wantsBoost) {
    bot.boostEnergy = Math.max(0, bot.boostEnergy - 0.40 * dt);
  } else {
    bot.boostEnergy = Math.min(1, bot.boostEnergy + 0.24 * dt);
  }

  // Single fixed high competition speed (no low/mid/high speed gears)
  const maxAccel = wantsBoost ? 6.8 : 4.8;
  const maxSpeed = wantsBoost ? 2.45 : 1.85;
  const turnRate = wantsBoost ? 4.4 : 5.6;

  // Steering (steer > 0 turns right -> decreases yaw)
  const targetOmega = -steer * turnRate;
  bot.omega += (targetOmega - bot.omega) * Math.min(1, dt * 14);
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
  const dampedLat = latVel * Math.exp(-dt * 7.8);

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
  const targetPitch = wantsBoost ? -0.06 : -throttle * 0.025;
  bot.fallPitch += (targetPitch - bot.fallPitch) * Math.min(1, dt * 10);
  bot.fallRoll += (steer * 0.03 - bot.fallRoll) * Math.min(1, dt * 10);

  return !prevBoost && wantsBoost;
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

  state.shakeIntensity *= Math.exp(-dt * 12);
  if (state.shakeIntensity < 0.004) state.shakeIntensity = 0;

  if (state.phase === 'MATCH_OVER') {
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
    bot.edgeDanger = 0;
  };

  // Pre-Tournament READY Warmup: players can drive freely on their own half while waiting for Management to start!
  if (state.phase === 'READY') {
    if (!state.bots[0].hidden) {
      stepBot(state.bots[0], { ...inP1, boost: false }, dt);
      clampToHalf(state.bots[0], 'left');
    }
    if (!state.bots[1].hidden && state.playMode === '1v1-local') {
      stepBot(state.bots[1], { ...inP2, boost: false }, dt);
      clampToHalf(state.bots[1], 'right');
    }
    return events;
  }

  // Hidden-Opponent Pre-Round Positioning Phase:
  // Each player moves freely inside their half of the Dohyo (cannot cross x = 0 center divider or leave black zone)
  if (state.phase === 'POSITIONING') {
    if (!state.p1Ready) {
      stepBot(state.bots[0], { ...inP1, boost: false }, dt);
      clampToHalf(state.bots[0], 'left');
    } else {
      state.bots[0].vx = 0;
      state.bots[0].vz = 0;
      state.bots[0].omega = 0;
    }

    if (state.playMode === '1v1-local') {
      if (!state.p2Ready) {
        stepBot(state.bots[1], { ...inP2, boost: false }, dt);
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
      state.revealTimer = 1.25;
    }
    return events;
  }

  // Reveal Phase: both robots' chosen positions are shown before 3-2-1 countdown starts
  if (state.phase === 'REVEAL') {
    state.revealTimer -= dt;
    if (state.revealTimer <= 0) {
      state.revealTimer = 0;
      state.phase = 'COUNTDOWN';
      state.countdownTimer = 3.0;
      events.countdownTick = 3;
    }
    return events;
  }

  if (state.phase === 'COUNTDOWN') {
    const prevCeil = Math.ceil(state.countdownTimer);
    state.countdownTimer -= dt;
    const nextCeil = Math.ceil(state.countdownTimer);
    if (nextCeil !== prevCeil && nextCeil > 0) {
      events.countdownTick = nextCeil;
    }
    if (state.countdownTimer <= 0) {
      state.countdownTimer = 0;
      state.phase = 'PLAYING';
      events.countdownTick = 0;
    }
    return events;
  }

  if (state.phase === 'ROUND_OVER') {
    // Keep ring-out bot tumbling off the raised Dohyo
    stepBot(state.bots[0], { throttle: 0, steer: 0, boost: false, speedLevel: 5 }, dt);
    stepBot(state.bots[1], { throttle: 0, steer: 0, boost: false, speedLevel: 5 }, dt);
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
    state.phase = 'ROUND_OVER';
    state.roundOverTimer = 1.85;
    events.ringOutWinner = rw;
    return events;
  }

  const b1 = stepBot(state.bots[0], inP1, dt);
  const b2 = stepBot(state.bots[1], inP2, dt);
  if (b1 || b2) events.boostStarted = true;

  // Pure rigid-body steel-plow collision physics (NO HP / NO life bar!)
  const p1 = state.bots[0];
  const p2 = state.bots[1];
  if (!p1.ringOut && !p2.ringOut) {
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const minDist = ROBOT_RADIUS * 2;

    if (dist < minDist) {
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;

      // Front steel plow wedge advantage: hitting opponent's side/rear gives stronger shove!
      const p1FwdDot = Math.sin(p1.yaw) * nx + Math.cos(p1.yaw) * nz;
      const p2FwdDot = Math.sin(p2.yaw) * -nx + Math.cos(p2.yaw) * -nz;

      const p1Power = (p1.boostActive ? 1.5 : 1.0) * (p1FwdDot > 0.45 ? 1.25 : 0.85);
      const p2Power = (p2.boostActive ? 1.5 : 1.0) * (p2FwdDot > 0.45 ? 1.25 : 0.85);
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

      // Check if BOTH robots are clashing on their front left/right blade edges while BOTH have >=10% turbo active
      const bothFrontEdges = p1FwdDot > 0.52 && p2FwdDot > 0.52 && bestEdgeDist < 0.24;
      const bothTurbo10 =
        p1.boostActive && p2.boostActive && p1.boostEnergy >= 0.10 && p2.boostEnergy >= 0.10;
      // 3-second cooldown between knockback clashes
      const clashCooldownReady =
        !state.lastCollision || nowSec - state.lastCollision.time >= 3.0;
      // Knockback disabled if EITHER robot is touching the 2nd layer (white Tawara ring)
      const p1TouchingWhite = Math.hypot(p1.x, p1.z) + ROBOT_RADIUS >= TAWARA_INNER_RADIUS;
      const p2TouchingWhite = Math.hypot(p2.x, p2.z) + ROBOT_RADIUS >= TAWARA_INNER_RADIUS;
      const neitherTouchingWhite = !p1TouchingWhite && !p2TouchingWhite;

      if (relNormal > 0) {
        const impulse = 1.25 * relNormal;
        // Wedge lift & traction break when one robot's front blade catches the opponent's side/rear
        const wedge1 = p1FwdDot > 0.55 && p2FwdDot < 0.42 ? 1.48 : 1.0;
        const wedge2 = p2FwdDot > 0.55 && p1FwdDot < 0.42 ? 1.48 : 1.0;

        p1.vx -= nx * impulse * p1Share * wedge2;
        p1.vz -= nz * impulse * p1Share * wedge2;
        p2.vx += nx * impulse * p2Share * wedge1;
        p2.vz += nz * impulse * p2Share * wedge1;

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
      }

      // ONLY spark & 3x mutual knockback when BOTH SumoBots are >=10% turbo clashing on front left/right blade edges,
      // 3s cooldown is ready, AND neither robot is touching the white outer ring!
      if (bothFrontEdges && bothTurbo10 && clashCooldownReady && neitherTouchingWhite) {
        const intensity = clamp(0.65 + Math.max(0, relNormal) * 0.35, 0.65, 1.0);
        const mutualKnockback = 2.46; // 3x knockback
        p1.vx = -nx * mutualKnockback;
        p1.vz = -nz * mutualKnockback;
        p2.vx = nx * mutualKnockback;
        p2.vz = nz * mutualKnockback;

        events.clashIntensity = intensity;
        state.lastCollision = {
          time: nowSec,
          x: edgeContactX,
          z: edgeContactZ,
          intensity,
        };
        state.shakeIntensity = Math.max(state.shakeIntensity, intensity * 0.11);
      }
    }
  }

  // Ring-Out Detection (center crosses outside the white Tawara ring!)
  const d1 = Math.hypot(p1.x, p1.z);
  const d2 = Math.hypot(p2.x, p2.z);
  const p1Out = d1 > DOHYO_RADIUS;
  const p2Out = d2 > DOHYO_RADIUS;

  if (p1Out || p2Out) {
    let rw: 'p1' | 'p2' = 'p1';
    if (p1Out && p2Out) {
      rw = d1 > d2 ? 'p2' : 'p1';
    } else {
      rw = p1Out ? 'p2' : 'p1';
    }
    if (p1Out) p1.ringOut = true;
    if (p2Out) p2.ringOut = true;

    if (rw === 'p1') state.scoreP1 += 1;
    else state.scoreP2 += 1;

    state.lastRoundWinner = rw;
    state.lastRoundReason = 'RING OUT!';
    state.phase = 'ROUND_OVER';
    state.roundOverTimer = 1.85;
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
    hideOpponentSide?: 'left' | 'right' | null;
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
