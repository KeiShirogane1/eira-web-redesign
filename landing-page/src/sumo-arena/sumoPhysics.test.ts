import { describe, expect, it } from 'vitest';
import { createInitialSumoMatch, resetSumoRound, stepSumoPhysics } from './sumoPhysics';
import { TAWARA_INNER_RADIUS, ROBOT_RADIUS, type SumoInput } from './types';

const NEUTRAL: SumoInput = { throttle: 0, steer: 0, boost: false, speedLevel: 9 };

describe('E-Sumo Physics Invariants', () => {
  it('locks boost at 0% and refuses to activate again until recharged to >= 15%', () => {
    const state = createInitialSumoMatch({ playMode: '1v1-local', difficulty: 'medium', targetWins: 2 });
    state.phase = 'PLAYING';
    const p1 = state.bots[0];
    // Start near empty and drain to 0%
    p1.boostEnergy = 0.08;

    let hitZero = false;
    let t = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 60; i += 1) {
      t += dt;
      stepSumoPhysics(state, { throttle: 1, steer: 0, boost: true, speedLevel: 9 }, NEUTRAL, dt, t);
      if (p1.boostEnergy === 0) {
        hitZero = true;
        expect(p1.boostLockedOut).toBe(true);
        expect(p1.boostActive).toBe(false);
        break;
      }
    }
    expect(hitZero).toBe(true);

    // While holding boost continuously during recharge from 0% -> 14.9%, boost MUST stay OFF
    let unlockedAtEnergy = -1;
    for (let i = 0; i < 120; i += 1) {
      t += dt;
      const beforeEnergy = p1.boostEnergy;
      stepSumoPhysics(state, { throttle: 1, steer: 0, boost: true, speedLevel: 9 }, NEUTRAL, dt, t);
      if (beforeEnergy < 0.145) {
        expect(p1.boostActive).toBe(false);
        expect(p1.boostLockedOut).toBe(true);
      }
      if (!p1.boostLockedOut) {
        unlockedAtEnergy = beforeEnergy;
        break;
      }
    }
    expect(unlockedAtEnergy).toBeGreaterThanOrEqual(0.145);
  });

  it('prevents rapid boost tap-spamming via post-release cooldown', () => {
    const state = createInitialSumoMatch({ playMode: '1v1-local', difficulty: 'medium', targetWins: 2 });
    state.phase = 'PLAYING';
    const p1 = state.bots[0];
    const dt = 1 / 60;
    let t = 0;

    // Trigger boost burst and let its 0.25s commit finish
    stepSumoPhysics(state, { throttle: 1, steer: 0, boost: true, speedLevel: 9 }, NEUTRAL, dt, (t += dt));
    expect(p1.boostActive).toBe(true);
    for (let i = 0; i < 20; i += 1) {
      stepSumoPhysics(state, { throttle: 1, steer: 0, boost: false, speedLevel: 9 }, NEUTRAL, dt, (t += dt));
    }
    expect(p1.boostActive).toBe(false);
    expect(p1.boostCooldownTimer ?? 0).toBeGreaterThan(0);

    // Immediately trying to spam boost again MUST be blocked while cooldown > 0
    stepSumoPhysics(state, { throttle: 1, steer: 0, boost: true, speedLevel: 9 }, NEUTRAL, dt, (t += dt));
    expect(p1.boostActive).toBe(false);
  });

  it('property test: 600 steps of randomized inputs keep robots finite and respect 0%->15% lockout', () => {
    const state = createInitialSumoMatch({ playMode: '1v1-local', difficulty: 'hard', targetWins: 3 });
    state.phase = 'PLAYING';
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const dt = 1 / 60;
    let t = 0;
    for (let i = 0; i < 600; i += 1) {
      t += dt;
      const in1: SumoInput = {
        throttle: rand() * 2 - 1,
        steer: rand() * 2 - 1,
        boost: rand() > 0.35,
        anchor: rand() > 0.85,
        speedLevel: 9,
      };
      const in2: SumoInput = {
        throttle: rand() * 2 - 1,
        steer: rand() * 2 - 1,
        boost: rand() > 0.35,
        anchor: rand() > 0.85,
        speedLevel: 9,
      };
      stepSumoPhysics(state, in1, in2, dt, t);
      for (const b of state.bots) {
        expect(Number.isFinite(b.x)).toBe(true);
        expect(Number.isFinite(b.z)).toBe(true);
        expect(b.boostEnergy).toBeGreaterThanOrEqual(0);
        expect(b.boostEnergy).toBeLessThanOrEqual(1);
        if (b.boostLockedOut) {
          expect(b.boostActive).toBe(false);
        }
      }
      const curPhase: string = state.phase;
      if (curPhase === 'ROUND_OVER' || curPhase === 'MATCH_OVER') {
        resetSumoRound(state, 'PLAYING');
      }
    }
  });

  it('never fires front-edge turbo knockback when either robot is on the outer white Tawara ring', () => {
    const state = createInitialSumoMatch({ playMode: '1v1-local', difficulty: 'medium', targetWins: 2 });
    state.phase = 'PLAYING';
    const [p1, p2] = state.bots;
    const edgeR = TAWARA_INNER_RADIUS - ROBOT_RADIUS + 0.04;
    p1.x = edgeR;
    p1.z = 0;
    p1.yaw = Math.PI * 0.5;
    p1.boostActive = true;
    p1.boostEnergy = 0.8;
    p2.x = edgeR + ROBOT_RADIUS * 1.8;
    p2.z = 0;
    p2.yaw = -Math.PI * 0.5;
    p2.boostActive = true;
    p2.boostEnergy = 0.8;

    const events = stepSumoPhysics(
      state,
      { throttle: 1, steer: 0, boost: true, speedLevel: 9 },
      { throttle: 1, steer: 0, boost: true, speedLevel: 9 },
      1 / 60,
      10,
    );
    expect(events.impactType).not.toBe('clash');
  });
});
