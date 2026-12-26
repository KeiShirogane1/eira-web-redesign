import { describe, expect, it } from 'vitest';
import {
  ARENA_DIM,
  BOOST_SPEED_LEVEL,
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  getArenaDimForMode,
  resumeCountdownFromPause,
  stepBallInGoalNet,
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

  it('catches, decelerates, and contains a scored ball strictly within goal back-net and side-net bounds', () => {
    const dim = getArenaDimForMode('2p-1v1');
    const r = ARENA_DIM.ballRadius;
    const maxBackNetX = dim.pitchHalfX + dim.goalDepth - r;
    const minGoalPocketX = dim.pitchHalfX + r * 0.35;
    const maxSideNetZ = Math.max(0.05, dim.goalHalfZ - 0.055 - r);

    // 1) Direct unit check on stepBallInGoalNet with high-speed diagonal rocket shot into right goal
    const fastBall = {
      x: dim.pitchHalfX + 0.08,
      z: 0.22,
      vx: 4.4,
      vz: 2.8,
      radius: r,
      spin: 3.5,
    };
    const initialSpeed = Math.hypot(fastBall.vx, fastBall.vz);
    let sawBackNetHit = false;
    let sawSideNetHit = false;

    for (let f = 0; f < 45; f += 1) {
      for (let s = 0; s < 6; s += 1) {
        const res = stepBallInGoalNet(fastBall, (1 / 60) / 6, dim);
        if (res.hitBackNet) sawBackNetHit = true;
        if (res.hitSideNet) sawSideNetHit = true;
        // Must NEVER clip past back net, bounce back onto pitch, or pass outside side nets
        expect(fastBall.x).toBeLessThanOrEqual(maxBackNetX + 1e-6);
        expect(fastBall.x).toBeGreaterThanOrEqual(minGoalPocketX - 1e-6);
        expect(Math.abs(fastBall.z)).toBeLessThanOrEqual(maxSideNetZ + 1e-6);
      }
    }
    expect(sawBackNetHit).toBe(true);
    expect(sawSideNetHit).toBe(true);
    const settledSpeed = Math.hypot(fastBall.vx, fastBall.vz);
    expect(settledSpeed).toBeLessThan(initialSpeed * 0.15);

    // 2) End-to-end live match scoring: ball decelerates and stays inside goal pocket during net-ripple window
    const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    m.phase = 'PLAYING';
    m.targetScore = 5;
    m.robots[0].x = -2.2;
    m.robots[0].z = 0;
    m.robots[1].x = -1.5;
    m.robots[1].z = 1.2;
    // Rocket shot entering the right goal mouth
    m.ball.x = dim.pitchHalfX - 0.05;
    m.ball.z = 0.18;
    m.ball.vx = 4.2;
    m.ball.vz = 1.4;

    const dt = 1 / 60;
    let scoredFrame = -1;
    let speedAfterEntry = 0;
    for (let frame = 0; frame < 40; frame += 1) {
      stepMatchPhysics(
        m,
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        dt,
      );
      if (m.scoreHome === 1 && scoredFrame < 0) {
        scoredFrame = frame;
        speedAfterEntry = Math.hypot(m.ball.vx, m.ball.vz);
        // Immediate net-entry drag applied on goal
        expect(speedAfterEntry).toBeLessThan(4.2);
      }
      if (scoredFrame >= 0 && m.goalRespawnTimer > 0) {
        expect(m.ball.x).toBeLessThanOrEqual(maxBackNetX + 1e-6);
        expect(m.ball.x).toBeGreaterThanOrEqual(minGoalPocketX - 1e-6);
        expect(Math.abs(m.ball.z)).toBeLessThanOrEqual(maxSideNetZ + 1e-6);
      }
    }
    expect(scoredFrame).toBeGreaterThanOrEqual(0);
    expect(m.scoreHome).toBe(1);
    expect(Math.hypot(m.ball.vx, m.ball.vz)).toBeLessThan(speedAfterEntry * 0.35);

    // 3) Match-winning final goal (GAME_OVER): ball continues into back net & settles strictly inside bounds
    const mFinal = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    mFinal.phase = 'PLAYING';
    mFinal.targetScore = 1;
    mFinal.robots[0].x = -2.0;
    mFinal.robots[1].x = -1.2;
    mFinal.ball.x = -(dim.pitchHalfX - 0.05);
    mFinal.ball.z = -0.15;
    mFinal.ball.vx = -4.1;
    mFinal.ball.vz = -1.2;

    for (let frame = 0; frame < 45; frame += 1) {
      stepMatchPhysics(
        mFinal,
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        { throttle: 0, turn: 0, speedLevel: 0, controlMode: 'car' },
        dt,
      );
      if (mFinal.phase === ('GAME_OVER' as string)) {
        expect(mFinal.ball.x).toBeGreaterThanOrEqual(-maxBackNetX - 1e-6);
        expect(mFinal.ball.x).toBeLessThanOrEqual(-minGoalPocketX + 1e-6);
        expect(Math.abs(mFinal.ball.z)).toBeLessThanOrEqual(maxSideNetZ + 1e-6);
      }
    }
    expect(mFinal.phase).toBe('GAME_OVER');
    expect(mFinal.scoreAway).toBe(1);
    expect(Math.hypot(mFinal.ball.vx, mFinal.ball.vz)).toBeLessThan(0.25);
  });

  it('mirrors screen-relative arcade controls cleanly when flippedOverheadSlots is active', () => {
    const dt = 1 / 60;
    // Normal overhead: turn = -1 (screen right) drives +X; Flipped 180°: turn = -1 (screen right) drives -X
    const runArcadeDir = (flipped: boolean, throttle: number, turn: number) => {
      const m = createInitialMatchState('1v1-cpu', DEFAULT_SPEED_LEVEL);
      m.phase = 'PLAYING';
      m.robots[0].x = 0;
      m.robots[0].z = 0;
      m.robots[0].heading = flipped ? Math.PI : 0;
      m.robots[1].x = 2.6;
      m.robots[1].z = 1.4;
      m.ball.x = -2.4;
      m.ball.z = -1.2;
      for (let i = 0; i < 35; i += 1) {
        stepMatchPhysics(
          m,
          { throttle, turn, speedLevel: 8, controlMode: 'arcade' },
          null,
          dt,
          undefined,
          flipped ? { flippedOverheadSlots: { p1: true } } : undefined,
        );
      }
      return { x: m.robots[0].x, z: m.robots[0].z };
    };

    const normRight = runArcadeDir(false, 0, -1);
    const flipRight = runArcadeDir(true, 0, -1);
    expect(normRight.x).toBeGreaterThan(0.35);
    expect(flipRight.x).toBeLessThan(-0.35);

    const normUp = runArcadeDir(false, 1, 0);
    const flipUp = runArcadeDir(true, 1, 0);
    expect(normUp.z).toBeLessThan(-0.2);
    expect(flipUp.z).toBeGreaterThan(0.2);
  });
});
