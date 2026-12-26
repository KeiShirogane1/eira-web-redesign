import { describe, expect, it } from 'vitest';
import {
  deriveStakesBanner,
  lerpAngle,
  ReplayRingBuffer,
  sampleReplayFrameAt,
  sampleReplayFramePair,
  type ReplayFrame,
  type ReplayFramePair,
} from './matchBroadcastTypes';
import {
  announceFight,
  announceMatchOutcome,
  announceNextBattle,
  announceReady,
  announceStakes,
  playTekkenImpactSfx,
  preloadRobotAnnouncerClips,
  resolveAnnouncerClipKey,
  speakRobotLine,
  stopRobotAnnouncer,
  unlockRobotAnnouncer,
} from './robotAnnouncer';

describe('deriveStakesBanner', () => {
  it('maps Grand Final via placementTier or roundTitle to gold championship banner', () => {
    const byTier = deriveStakesBanner({
      gameType: 'soccer',
      placementTier: 'grand-final',
      isTournament: true,
    });
    expect(byTier.headline).toBe('GRAND FINAL · CHAMPIONSHIP');
    expect(byTier.tone).toBe('gold');
    expect(byTier.voiceLine).toBe('Grand final. Championship battle.');
    expect(byTier.clipKey).toBe('grand-final');

    const byTitle = deriveStakesBanner({
      gameType: 'sumo',
      roundTitle: 'Grand Final',
      isTournament: true,
      isSingleElim: true,
    });
    expect(byTitle.headline).toBe('GRAND FINAL · CHAMPIONSHIP');
    expect(byTitle.tone).toBe('gold');
  });

  it('maps 3rd, 5th, and 7th place deciders cleanly', () => {
    const third = deriveStakesBanner({
      gameType: 'soccer',
      placementTier: '3rd-place',
      isTournament: true,
    });
    expect(third.headline).toBe('FIGHT FOR 3RD PLACE');
    expect(third.tone).toBe('amber');
    expect(third.voiceLine).toBe('Fight for third place.');

    const fifth = deriveStakesBanner({
      gameType: 'sumo',
      placementTier: '5th-place',
      isTournament: true,
    });
    expect(fifth.headline).toBe('FIGHT FOR 5TH PLACE');
    expect(fifth.tone).toBe('crimson');
    expect(fifth.voiceLine).toBe('Fight for fifth place.');

    const seventh = deriveStakesBanner({
      gameType: 'soccer',
      matchLabel: '7th Place Decider',
      isTournament: true,
    });
    expect(seventh.headline).toBe('FIGHT FOR 7TH PLACE');
    expect(seventh.tone).toBe('crimson');
    expect(seventh.voiceLine).toBe('Fight for seventh place.');
  });

  it('maps deeper placement tiers (9th..31st) with proper ordinals and voice lines', () => {
    const ninth = deriveStakesBanner({
      gameType: 'soccer',
      placementTier: '9th-place',
      isTournament: true,
    });
    expect(ninth.headline).toBe('FIGHT FOR 9TH PLACE');
    expect(ninth.voiceLine).toBe('Fight for ninth place.');

    const twentyFirst = deriveStakesBanner({
      gameType: 'sumo',
      placementTier: '21st-place',
      isTournament: true,
    });
    expect(twentyFirst.headline).toBe('FIGHT FOR 21ST PLACE');
    expect(twentyFirst.voiceLine).toBe('Fight for twenty-first place.');

    const thirtyFirst = deriveStakesBanner({
      gameType: 'soccer',
      placementTier: '31st-place',
      isTournament: true,
    });
    expect(thirtyFirst.headline).toBe('FIGHT FOR 31ST PLACE');
    expect(thirtyFirst.voiceLine).toBe('Fight for thirty-first place.');
  });

  it('maps Semifinals and Quarterfinals without being tricked by matchStakes text', () => {
    const sf = deriveStakesBanner({
      gameType: 'soccer',
      roundTitle: 'Semifinals',
      matchLabel: 'SF 1',
      matchStakes: 'Winner advances to Grand Final · Loser finishes 3rd Place',
      isTournament: true,
      isSingleElim: true,
    });
    expect(sf.headline).toBe('SEMIFINAL BATTLE');
    expect(sf.tone).toBe('crimson');
    expect(sf.voiceLine).toBe('Semifinal battle.');

    const qf = deriveStakesBanner({
      gameType: 'sumo',
      matchLabel: 'QF 2',
      isTournament: true,
    });
    expect(qf.headline).toBe('QUARTERFINAL BATTLE');
    expect(qf.tone).toBe('crimson');
    expect(qf.voiceLine).toBe('Quarterfinal battle.');
  });

  it('maps generic Single Elimination matches and default Soccer/Sumo rounds', () => {
    const singleElim = deriveStakesBanner({
      gameType: 'soccer',
      roundTitle: 'Round 1',
      isTournament: true,
      isSingleElim: true,
    });
    expect(singleElim.headline).toBe('ELIMINATION MATCH');
    expect(singleElim.tone).toBe('crimson');
    expect(singleElim.voiceLine).toBe('Elimination match.');

    const round2 = deriveStakesBanner({
      gameType: 'sumo',
      roundNumber: 2,
      isTournament: false,
    });
    expect(round2.headline).toBe('ROUND 2');
    expect(round2.voiceLine).toBe('Get ready for the next battle.');

    const exhibition = deriveStakesBanner({
      gameType: 'soccer',
    });
    expect(exhibition.headline).toBe('EXHIBITION BATTLE');
    expect(exhibition.tone).toBe('crimson');
    expect(exhibition.voiceLine).toBe('Get ready for the next battle.');
  });

  it('maps MazeBot speedrun tournament and time trial banners to sky tone', () => {
    const tourney = deriveStakesBanner({
      gameType: 'mazebot',
      isTournament: true,
    });
    expect(tourney.headline).toBe('SPEEDRUN TOURNAMENT');
    expect(tourney.tone).toBe('sky');
    expect(tourney.voiceLine).toBe('Maze speedrun. Ready to navigate.');

    const trial = deriveStakesBanner({
      gameType: 'mazebot',
      isTournament: false,
    });
    expect(trial.headline).toBe('MAZE TIME TRIAL');
    expect(trial.tone).toBe('sky');
    expect(trial.voiceLine).toBe('Maze speedrun. Ready to navigate.');
  });
});

describe('ReplayRingBuffer', () => {
  it('throttles by sampleIntervalMs and preserves chronological oldest->newest ordering', () => {
    const ring = new ReplayRingBuffer<{ id: number }>(5, 33);
    ring.record(0, () => ({ id: 1 }));
    ring.record(10, () => ({ id: 99 })); // skipped (< 33ms)
    ring.record(33, () => ({ id: 2 }));
    ring.record(70, () => ({ id: 3 }));

    expect(ring.size).toBe(3);
    const frozen = ring.freezeForPlayback(5000);
    expect(frozen.map((f) => f.data.id)).toEqual([1, 2, 3]);
    expect(frozen.map((f) => f.tMs)).toEqual([0, 33, 70]);
  });

  it('overwrites oldest frames cleanly in circular fashion without exceeding capacity', () => {
    const ring = new ReplayRingBuffer<number>(4, 10);
    for (let i = 1; i <= 7; i += 1) {
      ring.record(i * 100, () => i);
    }

    expect(ring.size).toBe(4);
    const frozen = ring.freezeForPlayback(10_000);
    expect(frozen.map((f) => f.data)).toEqual([4, 5, 6, 7]);
    expect(frozen.map((f) => f.tMs)).toEqual([400, 500, 600, 700]);
  });

  it('slices freezeForPlayback accurately to the requested duration window', () => {
    const ring = new ReplayRingBuffer<number>(200, 50);
    for (let t = 0; t <= 10_000; t += 1000) {
      ring.record(t, () => t);
    }

    const last5s = ring.freezeForPlayback(5000);
    expect(last5s.map((f) => f.tMs)).toEqual([5000, 6000, 7000, 8000, 9000, 10_000]);
    expect(sampleReplayFrameAt(last5s, 0)).toBe(5000);
    expect(sampleReplayFrameAt(last5s, 0.5)).toBe(7000);
    expect(sampleReplayFrameAt(last5s, 1)).toBe(10_000);
  });

  it('isolates frozen snapshots from later clears/overwrites and recovers from clock resets', () => {
    const ring = new ReplayRingBuffer<number>(3, 10);
    ring.record(1000, () => 1);
    ring.record(2000, () => 2);
    const snapshot = ring.freezeForPlayback(5000);

    ring.clear();
    expect(ring.size).toBe(0);
    expect(ring.freezeForPlayback(5000)).toEqual([]);
    expect(snapshot.map((f) => f.data)).toEqual([1, 2]);

    // Clock reset mid-session should auto-clear instead of deadlocking
    ring.record(500, () => 10);
    ring.record(100, () => 20);
    expect(ring.size).toBe(1);
    expect(ring.freezeForPlayback(5000).map((f) => f.data)).toEqual([20]);
  });
});

describe('sampleReplayFramePair & lerpAngle (60fps replay interpolation)', () => {
  it('handles empty, single-frame, and boundary progress values safely', () => {
    expect(sampleReplayFramePair([], 0.5)).toBeNull();

    const single: ReplayFrame<number>[] = [{ tMs: 1000, data: 42 }];
    expect(sampleReplayFramePair(single, 0)).toEqual({ a: 42, b: 42, alpha: 0 });
    expect(sampleReplayFramePair(single, 0.5)).toEqual({ a: 42, b: 42, alpha: 0 });
    expect(sampleReplayFramePair(single, 1)).toEqual({ a: 42, b: 42, alpha: 0 });

    const frames: ReplayFrame<number>[] = [
      { tMs: 0, data: 10 },
      { tMs: 100, data: 20 },
      { tMs: 200, data: 30 },
    ];
    expect(sampleReplayFramePair(frames, 0)).toEqual({ a: 10, b: 20, alpha: 0 });
    expect(sampleReplayFramePair(frames, -0.5)).toEqual({ a: 10, b: 20, alpha: 0 });
    expect(sampleReplayFramePair(frames, Number.NaN)).toEqual({ a: 10, b: 20, alpha: 0 });
    expect(sampleReplayFramePair(frames, 1)).toEqual({ a: 30, b: 30, alpha: 0 });
    expect(sampleReplayFramePair(frames, 1.5)).toEqual({ a: 30, b: 30, alpha: 0 });
  });

  it('computes accurate midpoint and uneven-timestamp alphas with optional zero-GC scratch reuse', () => {
    const frames: ReplayFrame<number>[] = [
      { tMs: 1000, data: 0 },
      { tMs: 1200, data: 20 },
      { tMs: 2000, data: 100 },
    ];

    // progress = 0.1 -> targetMs = 1100 (exact midpoint of [1000, 1200])
    const mid1 = sampleReplayFramePair(frames, 0.1);
    expect(mid1).not.toBeNull();
    expect(mid1!.a).toBe(0);
    expect(mid1!.b).toBe(20);
    expect(mid1!.alpha).toBeCloseTo(0.5, 6);

    // progress = 0.5 -> targetMs = 1500 (300/800 = 0.375 across [1200, 2000])
    const scratch: ReplayFramePair<number> = { a: -1, b: -1, alpha: -1 };
    const mid2 = sampleReplayFramePair(frames, 0.5, scratch);
    expect(mid2).toBe(scratch);
    expect(scratch.a).toBe(20);
    expect(scratch.b).toBe(100);
    expect(scratch.alpha).toBeCloseTo(0.375, 6);

    // Degenerate identical timestamps still interpolate without NaN
    const flat: ReplayFrame<number>[] = [
      { tMs: 500, data: 1 },
      { tMs: 500, data: 2 },
    ];
    const flatMid = sampleReplayFramePair(flat, 0.5);
    expect(flatMid).toEqual({ a: 1, b: 2, alpha: 0.5 });
  });

  it('lerpAngle interpolates along the shortest arc including wraparound across +/-PI', () => {
    expect(lerpAngle(0, Math.PI * 0.5, 0)).toBeCloseTo(0, 6);
    expect(lerpAngle(0, Math.PI * 0.5, 0.5)).toBeCloseTo(Math.PI * 0.25, 6);
    expect(lerpAngle(0, Math.PI * 0.5, 1)).toBeCloseTo(Math.PI * 0.5, 6);

    // Wraparound across +PI -> -PI: shortest arc is +0.2 rad through PI (NOT -6.08 rad through 0!)
    const wrapPosMid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(wrapPosMid)).toBeCloseTo(Math.PI, 6);
    expect(Math.cos(wrapPosMid)).toBeCloseTo(-1, 6);
    expect(Math.sin(wrapPosMid)).toBeCloseTo(0, 6);

    // Reverse wraparound -PI -> +PI: shortest arc is -0.2 rad through -PI
    const wrapNegMid = lerpAngle(-Math.PI + 0.1, Math.PI - 0.1, 0.5);
    expect(Math.abs(wrapNegMid)).toBeCloseTo(Math.PI, 6);
    expect(Math.cos(wrapNegMid)).toBeCloseTo(-1, 6);

    // Asymmetric wraparound across +/-PI: +3.0 -> -2.8 (shortest delta = +0.4832 rad)
    const asymEnd = lerpAngle(3.0, -2.8, 1);
    expect(asymEnd).toBeCloseTo(-2.8, 6);
    const asymMid = lerpAngle(3.0, -2.8, 0.5);
    expect(Math.cos(asymMid)).toBeLessThan(-0.99);

    // Clamps t outside [0, 1] and handles NaN safely
    expect(lerpAngle(0.4, 1.2, -1)).toBeCloseTo(0.4, 6);
    expect(lerpAngle(0.4, 1.2, 2)).toBeCloseTo(1.2, 6);
    expect(Number.isFinite(lerpAngle(Number.NaN, 0.5, 0.5))).toBe(true);
  });
});

describe('robotAnnouncer clip resolution & headless/SSR safety', () => {
  it('resolves all core Tekken-Ultron voice lines to exact B2 MP3 clip keys', () => {
    expect(resolveAnnouncerClipKey('Get ready for the next battle.')).toBe('get-ready');
    expect(resolveAnnouncerClipKey('Ready.')).toBe('ready');
    expect(resolveAnnouncerClipKey('Fight!')).toBe('fight');
    expect(resolveAnnouncerClipKey('You win.')).toBe('you-win');
    expect(resolveAnnouncerClipKey('You lose.')).toBe('you-lose');
    expect(resolveAnnouncerClipKey('Next battle.')).toBe('next-battle');
    expect(resolveAnnouncerClipKey('Elimination match.')).toBe('elimination');
    expect(resolveAnnouncerClipKey('Quarterfinal battle.')).toBe('quarterfinal');
    expect(resolveAnnouncerClipKey('Semifinal battle.')).toBe('semifinal');
    expect(resolveAnnouncerClipKey('Grand final. Championship battle.')).toBe('grand-final');
    expect(resolveAnnouncerClipKey('Fight for third place.')).toBe('fight-3rd');
    expect(resolveAnnouncerClipKey('Fight for fifth place.')).toBe('fight-5th');
    expect(resolveAnnouncerClipKey('Fight for seventh place.')).toBe('fight-7th');
    expect(resolveAnnouncerClipKey('Round 1')).toBe('round-1');
    expect(resolveAnnouncerClipKey('Final round.')).toBe('final-round');
    expect(resolveAnnouncerClipKey('Go!')).toBe('go');
    expect(resolveAnnouncerClipKey('Maze speedrun. Systems online.')).toBe('maze-start');
    expect(resolveAnnouncerClipKey('Mission complete.')).toBe('finish');
    expect(resolveAnnouncerClipKey('Tournament champion.')).toBe('champion');
  });

  it('safely executes all announcer & Tekken SFX calls when window/AudioContext are absent', () => {
    const stakes = deriveStakesBanner({ gameType: 'soccer', placementTier: '5th-place' });
    expect(stakes.clipKey).toBe('fight-5th');
    expect(() => {
      preloadRobotAnnouncerClips();
      unlockRobotAnnouncer();
      announceStakes(stakes);
      announceReady('soccer');
      announceFight('soccer');
      announceFight('mazebot');
      announceMatchOutcome('win');
      announceMatchOutcome('lose');
      announceMatchOutcome('finish');
      announceNextBattle();
      speakRobotLine('Grand final. Championship battle.');
      playTekkenImpactSfx('whoosh');
      playTekkenImpactSfx('ready');
      playTekkenImpactSfx('fight_slash');
      playTekkenImpactSfx('win_drop');
      playTekkenImpactSfx('lose_drop');
      playTekkenImpactSfx('replay_chime');
      stopRobotAnnouncer();
    }).not.toThrow();
  });
});
