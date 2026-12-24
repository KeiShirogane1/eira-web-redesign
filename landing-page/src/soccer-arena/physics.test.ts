import { describe, expect, it } from 'vitest';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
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
});
