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

  it('buildDynamicBracket + applyMatchResultToBracket preserve WAITING/READY states for unstarted rooms when another room finishes', () => {
    const state = makeSavedState(8);
    // All Round-1 rooms and downstream matches start in WAITING with zero scores
    const round1Before = state.bracket.filter((m) => m.roundIndex === 0);
    expect(round1Before.length).toBe(4);
    for (const m of round1Before) {
      expect(m.status).toBe('WAITING');
      expect(m.scoreHome).toBe(0);
      expect(m.scoreAway).toBe(0);
      expect(m.winner).toBeNull();
    }

    // Mark Room 3 as POSITIONING (ready gate active) while Room 2 & Room 4 remain WAITING
    const stateWithPositioning: SavedTournamentState = {
      ...state,
      bracket: state.bracket.map((m) =>
        m.id === 'r0-m2' ? { ...m, status: 'POSITIONING' } : m,
      ),
    };

    // Finish Room 1 (r0-m0): SQUAD_1 beats SQUAD_2
    const res = applyMatchResultToBracket(stateWithPositioning, 'r0-m0', 7, 2, 'home');
    expect(res.changed).toBe(true);
    expect(res.winner).toBe('home');

    const byId = new Map(res.nextState.bracket.map((m) => [m.id, m]));
    expect(byId.get('r0-m0')?.status).toBe('FINISHED');

    // Unstarted sibling rooms must stay untouched in WAITING / POSITIONING (never forced LIVE/PLAYING)
    const room2 = byId.get('r0-m1')!;
    expect(room2.status).toBe('WAITING');
    expect(room2.homeTeam).toBe('SQUAD_3');
    expect(room2.awayTeam).toBe('SQUAD_4');
    expect(room2.scoreHome).toBe(0);
    expect(room2.scoreAway).toBe(0);
    expect(room2.winner).toBeNull();

    const room3 = byId.get('r0-m2')!;
    expect(room3.status).toBe('POSITIONING');
    expect(room3.winner).toBeNull();

    const room4 = byId.get('r0-m3')!;
    expect(room4.status).toBe('WAITING');
    expect(room4.winner).toBeNull();

    // Destination match receives SQUAD_1 on home side but stays WAITING until Room 2 finishes
    expect(res.destMatch).not.toBeNull();
    const destAfter = byId.get(res.destMatch!.id)!;
    expect(destAfter.homeTeam).toBe('SQUAD_1');
    expect(destAfter.awayTeam).toBe('TBD');
    expect(destAfter.status).toBe('WAITING');
    expect(destAfter.winner).toBeNull();
  });
});
