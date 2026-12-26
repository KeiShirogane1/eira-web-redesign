import { describe, expect, it } from 'vitest';
import {
  ARENA_DIM,
  BOOST_SPEED_LEVEL,
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  getArenaDimForMode,
  resumeCountdownFromPause,
  stepMatchPhysics,
} from './physics';

describe('E-Robot Soccer Physics Invariants', () => {
  it('resumeCountdownFromPause preserves live scores and match clock on resume', () => {
    const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    m.phase = 'PAUSED';
    m.scoreHome = 4;
    m.scoreAway = 3;
    m.matchTimeRemaining = 72.5;

    resumeCountdownFromPause(m);

    expect(m.phase).toBe('COUNTDOWN');
    expect(m.scoreHome).toBe(4);
    expect(m.scoreAway).toBe(3);
    expect(m.matchTimeRemaining).toBe(72.5);
  });

  it.each(['2p-1v1', '2v2-cpu', '3v3-cpu'] as const)(
    'keeps all robot & ball coordinates finite over 300 frames in %s',
    (mode) => {
      const m = createInitialMatchState(mode, DEFAULT_SPEED_LEVEL);
      m.phase = 'PLAYING';
      const dt = 1 / 60;
      for (let i = 0; i < 300; i += 1) {
        stepMatchPhysics(
          m,
          { throttle: Math.sin(i * 0.1), turn: Math.cos(i * 0.07), speedLevel: 9, controlMode: 'car' },
          { throttle: Math.cos(i * 0.08), turn: Math.sin(i * 0.05), speedLevel: 9, controlMode: 'car' },
          dt,
        );
        expect(Number.isFinite(m.ball.x)).toBe(true);
        expect(Number.isFinite(m.ball.z)).toBe(true);
        for (const r of m.robots) {
          expect(Number.isFinite(r.x)).toBe(true);
          expect(Number.isFinite(r.z)).toBe(true);
          expect(Number.isFinite(r.heading)).toBe(true);
        }
      }
    },
  );

  it('prevents wall-run goalpost glitch when a max-boost robot pins the ball against the upper goalpost', () => {
    const scenarios = [
      // 1) Robot hugging the right end wall driving straight down (-Z) into upper goalpost (pitchHalfX, goalHalfZ)
      (pitchHalfX: number, goalHalfZ: number, ballR: number) => ({
        rx: pitchHalfX - ARENA_DIM.robotRadius,
        rz: goalHalfZ + 0.52,
        heading: Math.PI / 2, // faces -Z along right end wall
        turn: 0,
        bx: pitchHalfX - ballR,
        bz: goalHalfZ + 0.16,
      }),
      // 2) Robot hugging the right end wall steering into the wall to crush ball into upper goalpost
      (pitchHalfX: number, goalHalfZ: number, ballR: number) => ({
        rx: pitchHalfX - ARENA_DIM.robotRadius,
        rz: goalHalfZ + 0.55,
        heading: Math.PI / 2 - 0.18,
        turn: -0.08,
        bx: pitchHalfX - ballR,
        bz: goalHalfZ + 0.18,
      }),
      // 3) Robot driving straight +X at max boost pinning ball dead-on against upper goalpost (pitchHalfX, goalHalfZ)
      (pitchHalfX: number, goalHalfZ: number) => ({
        rx: pitchHalfX - 0.7,
        rz: goalHalfZ,
        heading: 0,
        turn: 0,
        bx: pitchHalfX - 0.35,
        bz: goalHalfZ,
      }),
    ];

    const dim = getArenaDimForMode('2p-1v1');
    const dt = 1 / 60;

    for (const makeSetup of scenarios) {
      const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
      m.phase = 'PLAYING';
      const setup = makeSetup(dim.pitchHalfX, dim.goalHalfZ, m.ball.radius);

      const attacker = m.robots[0];
      const idleAway = m.robots[1];
      attacker.x = setup.rx;
      attacker.z = setup.rz;
      attacker.heading = setup.heading;
      attacker.vx = 0;
      attacker.vz = 0;
      attacker.omega = 0;

      idleAway.x = -2.2;
      idleAway.z = 0;
      idleAway.heading = Math.PI;

      m.ball.x = setup.bx;
      m.ball.z = setup.bz;
      m.ball.vx = 0;
      m.ball.vz = 0;

      for (let frame = 0; frame < 150; frame += 1) {
        attacker.boostEnergy = 100; // sustain full 340 PWM boost across all 150 frames
        stepMatchPhysics(
          m,
          { throttle: 1, turn: setup.turn, speedLevel: BOOST_SPEED_LEVEL, controlMode: 'car' },
          { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
          dt,
        );

        expect(Number.isFinite(m.ball.x)).toBe(true);
        expect(Number.isFinite(m.ball.z)).toBe(true);
        // Ball must never tunnel behind the goalpost outside the clear mouth
        expect(m.ball.x > dim.pitchHalfX && Math.abs(m.ball.z) > dim.goalHalfZ - 0.14).toBe(false);
        for (const r of m.robots) {
          expect(Number.isFinite(r.x)).toBe(true);
          expect(Number.isFinite(r.z)).toBe(true);
          expect(Number.isFinite(r.heading)).toBe(true);
        }
      }

      expect(m.scoreHome).toBe(0);
      expect(m.scoreAway).toBe(0);
    }
  });

  it('scores cleanly when shooting straight along z = 0 into the open goal mouth', () => {
    const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    m.phase = 'PLAYING';

    const shooter = m.robots[0];
    const away = m.robots[1];
    shooter.x = 1.25;
    shooter.z = 0;
    shooter.heading = 0; // faces +X toward away goal

    away.x = -2.1;
    away.z = -1.2;
    away.heading = Math.PI;

    m.ball.x = 1.5;
    m.ball.z = 0;
    m.ball.vx = 0;
    m.ball.vz = 0;

    const dt = 1 / 60;
    for (let frame = 0; frame < 180 && m.scoreHome === 0; frame += 1) {
      shooter.boostEnergy = 100;
      stepMatchPhysics(
        m,
        { throttle: 1, turn: 0, speedLevel: BOOST_SPEED_LEVEL, controlMode: 'car' },
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        dt,
      );
    }

    expect(m.scoreHome).toBe(1);
    expect(m.scoreAway).toBe(0);
  });

  it('carries the ball smoothly inside the front C-arm during boost driving and turns without lagging/tunneling through chassis', () => {
    const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    m.phase = 'PLAYING';

    const carrier = m.robots[0];
    const away = m.robots[1];
    carrier.x = -2.2;
    carrier.z = 0;
    carrier.heading = 0;

    away.x = 2.4;
    away.z = 1.4;
    away.heading = Math.PI;

    // Cradle ball cleanly inside front C-arm mouth in front of back-plate (localX = 0.22)
    m.ball.x = carrier.x + 0.22;
    m.ball.z = 0;
    m.ball.vx = 0;
    m.ball.vz = 0;

    const dt = 1 / 60;
    const minValidBodyDist = 0.165 + m.ball.radius - 0.015; // BODY_BALL_RADIUS + ballRadius - tiny solver tolerance
    let minInArmLocalX = Infinity;

    for (let frame = 0; frame < 80; frame += 1) {
      carrier.boostEnergy = 100;
      const turn = frame < 25 ? 0 : frame < 55 ? 0.35 : -0.35;
      const speedLevel = frame < 40 ? BOOST_SPEED_LEVEL : 7;
      stepMatchPhysics(
        m,
        { throttle: 1, turn, speedLevel, controlMode: 'car' },
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        dt,
      );

      expect(Number.isFinite(m.ball.x)).toBe(true);
      expect(Number.isFinite(m.ball.z)).toBe(true);
      expect(Number.isFinite(m.ball.vx)).toBe(true);
      expect(Number.isFinite(m.ball.vz)).toBe(true);
      expect(Number.isFinite(carrier.x)).toBe(true);
      expect(Number.isFinite(carrier.z)).toBe(true);
      expect(Number.isFinite(carrier.heading)).toBe(true);

      const fx = Math.cos(carrier.heading);
      const fz = -Math.sin(carrier.heading);
      const rx = -fz;
      const rz = fx;
      const bodyCx = carrier.x + fx * -0.08;
      const bodyCz = carrier.z + fz * -0.08;
      const bodyDist = Math.hypot(m.ball.x - bodyCx, m.ball.z - bodyCz);
      // Ball must NEVER clip/tunnel through the recessed chassis back-plate
      expect(bodyDist).toBeGreaterThanOrEqual(minValidBodyDist);

      const localX = (m.ball.x - carrier.x) * fx + (m.ball.z - carrier.z) * fz;
      const localZ = (m.ball.x - carrier.x) * rx + (m.ball.z - carrier.z) * rz;
      if (Math.abs(localZ) < 0.22 && localX > -0.2) {
        if (localX < minInArmLocalX) minInArmLocalX = localX;
        expect(localX).toBeGreaterThanOrEqual(0.2);
      }
    }

    // Confirm boost drove robot & ball cleanly forward downfield with zero lag
    expect(m.ball.x).toBeGreaterThan(1.0);
    expect(minInArmLocalX).toBeGreaterThanOrEqual(0.2);
  });
});
