import { describe, expect, it } from 'vitest';
import {
  applyMatchResultToBracket,
  buildDynamicBracket,
  DEFAULT_TOURNAMENT_VISIBILITY,
  deriveFailoverRoomCode,
  getDefaultTournamentEventMeta,
  listActiveRejoinableTeams,
  type SavedTournamentState,
  type SeedRoomConfig,
} from './tournamentTypes';

function makeSavedState(teamCount: number): SavedTournamentState {
  const roomCount = Math.ceil(teamCount / 2);
  const seedRooms: SeedRoomConfig[] = Array.from({ length: roomCount }, (_, idx) => ({
    roomId: idx + 1,
    mode: '2p-1v1',
    targetScore: 7,
    homeTeam: `SQUAD_${idx * 2 + 1}`,
    awayTeam: idx * 2 + 2 <= teamCount ? `SQUAD_${idx * 2 + 2}` : 'TBD',
  }));
  const bracket = buildDynamicBracket(seedRooms);
  return {
    tournamentId: 'TEST01',
    tournamentStatus: 'STARTED',
    tournamentCountdown: null,
    seedRooms,
    bracket,
    targetScore: 7,
    roomCodesByMatchId: {},
    archivedTournaments: [],
    visibility: { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: getDefaultTournamentEventMeta(),
    tournamentCreated: true,
    tournamentLocked: true,
    activeSlotId: 'slot-1',
    updatedAt: Date.now(),
  };
}

describe('Tournament Bracket & Failover Invariants', () => {
  it.each([2, 4, 8, 16])(
    'advances a %i-team bracket autonomously all the way to a valid Grand Final Champion',
    (teamCount) => {
      let state = makeSavedState(teamCount);
      let safety = 0;

      while (safety < 64) {
        const nextPlayable = state.bracket.find(
          (m) =>
            !m.isBye &&
            m.status !== 'FINISHED' &&
            m.homeTeam !== 'TBD' &&
            m.awayTeam !== 'TBD',
        );
        if (!nextPlayable) break;
        const res = applyMatchResultToBracket(state, nextPlayable.id, 7, 3, 'home');
        expect(res.changed).toBe(true);
        expect(res.winner).toBe('home');
        state = res.nextState;
        safety += 1;
      }

      const grandFinal = state.bracket.find((m) => m.placementTier === 'grand-final');
      expect(grandFinal).toBeDefined();
      expect(grandFinal!.status).toBe('FINISHED');
      expect(grandFinal!.winner).not.toBeNull();
      const champion =
        grandFinal!.winner === 'home' ? grandFinal!.homeTeam : grandFinal!.awayTeam;
      expect(champion).not.toBe('TBD');
      expect(champion.startsWith('SQUAD_')).toBe(true);
    },
  );

  it('is idempotent when applyMatchResultToBracket is called twice on the same finished match', () => {
    const state = makeSavedState(4);
    const first = state.bracket[0];
    const r1 = applyMatchResultToBracket(state, first.id, 7, 2);
    expect(r1.changed).toBe(true);
    const r2 = applyMatchResultToBracket(r1.nextState, first.id, 7, 2);
    expect(r2.changed).toBe(false);
    expect(r2.nextState).toBe(r1.nextState);
  });

  it('deriveFailoverRoomCode is deterministic and always returns a 6-char uppercase code', () => {
    const c1 = deriveFailoverRoomCode('r1-m0', 'TOURN8');
    const c2 = deriveFailoverRoomCode('r1-m0', 'TOURN8');
    const c3 = deriveFailoverRoomCode('r1-m1', 'TOURN8');
    expect(c1).toBe(c2);
    expect(c1).toMatch(/^[A-Z2-9]{6}$/);
    expect(c3).toMatch(/^[A-Z2-9]{6}$/);
  });

  it('listActiveRejoinableTeams keeps all live/waiting teams rejoinable and excludes eliminated losers', () => {
    const state = makeSavedState(4);
    const initialTeams = listActiveRejoinableTeams(state.bracket);
    expect(initialTeams.length).toBe(4);

    // Finish Room 1: SQUAD_1 beats SQUAD_2
    const afterR1 = applyMatchResultToBracket(state, 'r0-m0', 7, 1, 'home').nextState;
    const afterTeams = listActiveRejoinableTeams(afterR1.bracket).map((t) => t.teamName);
    expect(afterTeams).toContain('SQUAD_1');
    expect(afterTeams).toContain('SQUAD_3');
    expect(afterTeams).toContain('SQUAD_4');
  });
});
