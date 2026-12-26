import { describe, expect, it } from 'vitest';
import {
  applyMatchResultToBracket,
  buildDynamicBracket,
  DEFAULT_TOURNAMENT_VISIBILITY,
  deriveFailoverRoomCode,
  getDefaultTournamentEventMeta,
  isPlaceholderTeamName,
  listActiveRejoinableTeams,
  register1v1InstantMatch,
  type SavedTournamentState,
  type SeedRoomConfig,
} from './tournamentTypes';
import {
  archiveCurrentTournament,
  computeTournamentLeaderboard,
  deleteTournamentSlot,
  extractChampionName,
  isGrandFinalMatch,
  upsertTournamentSlot,
} from './tournamentEngine';
import {
  deriveStakesBanner,
  ReplayRingBuffer,
  sampleReplayFrameAt,
} from '../../shared/cinematics';
import {
  createArenaWirelessHost,
  evaluateAuthoritativeRecovery,
  isPlaceholderTeamLabel,
  parseControllerQrUrl,
  resolveFailoverTeamAndVisibility,
  type ArenaWirelessHost,
} from '../wirelessLink';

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

  it('pure single-elimination generates zero consolation/placement matches and finishes an 8-team bracket in exactly 7 matches', () => {
    const seedRooms: SeedRoomConfig[] = Array.from({ length: 4 }, (_, idx) => ({
      roomId: idx + 1,
      mode: '2p-1v1',
      targetScore: 7,
      homeTeam: `TEAM_${idx * 2 + 1}`,
      awayTeam: `TEAM_${idx * 2 + 2}`,
    }));

    const byFlag = buildDynamicBracket(seedRooms, 8, 'single-elimination');
    const byTop2 = buildDynamicBracket(seedRooms, 2);

    for (const bracket of [byFlag, byTop2]) {
      // 8 teams in pure single elimination = 4 QF + 2 SF + 1 Grand Final = 7 matches total
      expect(bracket.length).toBe(7);
      for (const m of bracket) {
        expect(m.loserNextMatchId).toBeNull();
        expect(m.loserNextSide).toBeNull();
        if (m.placementTier) {
          expect(m.placementTier).toBe('grand-final');
        }
      }
    }

    let state: SavedTournamentState = {
      ...makeSavedState(8),
      seedRooms,
      bracket: byFlag,
      topPlacersCount: 2,
      placersAutoMode: false,
    };

    let played = 0;
    while (played < 20) {
      const next = state.bracket.find(
        (m) =>
          !m.isBye &&
          m.status !== 'FINISHED' &&
          m.homeTeam !== 'TBD' &&
          m.awayTeam !== 'TBD',
      );
      if (!next) break;
      const res = applyMatchResultToBracket(state, next.id, 7, 1, 'home');
      expect(res.changed).toBe(true);
      state = res.nextState;
      played += 1;
    }

    expect(played).toBe(7);
    const grandFinal = state.bracket.find((m) => m.placementTier === 'grand-final');
    expect(grandFinal?.status).toBe('FINISHED');
    expect(grandFinal?.winner).toBe('home');
  });

  it('derives FIGHT FOR 5TH PLACE / 3RD PLACE banners ONLY in Placement brackets and ELIMINATION / SEMIFINAL / GRAND FINAL in Single Elimination (Soccer & Sumo)', () => {
    const seedRooms: SeedRoomConfig[] = Array.from({ length: 4 }, (_, idx) => ({
      roomId: idx + 1,
      mode: '2p-1v1',
      targetScore: 7,
      homeTeam: `BOT_${idx * 2 + 1}`,
      awayTeam: `BOT_${idx * 2 + 2}`,
    }));

    const placementBracket = buildDynamicBracket(seedRooms, 8, 'placement');
    const singleElimBracket = buildDynamicBracket(seedRooms, 2, 'single-elimination');

    for (const gameType of ['soccer', 'sumo'] as const) {
      // Placement bracket MUST have 5th-place & 3rd-place deciders that flash exact Tekken stakes banners
      const fifthMatch = placementBracket.find(
        (m) => m.placementTier === '5th-place' || m.winnerPlacement === 5,
      );
      const thirdMatch = placementBracket.find(
        (m) => m.placementTier === '3rd-place' || m.winnerPlacement === 3,
      );
      expect(fifthMatch).toBeDefined();
      expect(thirdMatch).toBeDefined();

      const fifthBanner = deriveStakesBanner({
        gameType,
        placementTier: fifthMatch!.placementTier,
        roundTitle: fifthMatch!.roundTitle,
        matchLabel: fifthMatch!.label,
        winnerPlacement: fifthMatch!.winnerPlacement,
        isTournament: true,
        isSingleElim: false,
      });
      expect(fifthBanner.headline).toBe('FIGHT FOR 5TH PLACE');

      const thirdBanner = deriveStakesBanner({
        gameType,
        placementTier: thirdMatch!.placementTier,
        roundTitle: thirdMatch!.roundTitle,
        matchLabel: thirdMatch!.label,
        winnerPlacement: thirdMatch!.winnerPlacement,
        isTournament: true,
        isSingleElim: false,
      });
      expect(thirdBanner.headline).toBe('FIGHT FOR 3RD PLACE');

      // Single elimination MUST NEVER generate a 5th-place or 3rd-place banner
      const singleElimHeadlines = singleElimBracket.map(
        (m) =>
          deriveStakesBanner({
            gameType,
            placementTier: m.placementTier,
            roundTitle: m.roundTitle,
            matchLabel: m.label,
            winnerPlacement: m.winnerPlacement,
            isTournament: true,
            isSingleElim: true,
          }).headline,
      );
      expect(singleElimHeadlines).not.toContain('FIGHT FOR 5TH PLACE');
      expect(singleElimHeadlines).not.toContain('FIGHT FOR 3RD PLACE');
      expect(singleElimHeadlines).toContain('SEMIFINAL BATTLE');
      expect(singleElimHeadlines).toContain('GRAND FINAL · CHAMPIONSHIP');

      // Generic Round 1 match in Single Elimination announces ELIMINATION MATCH
      const r1SingleElim = deriveStakesBanner({
        gameType,
        roundTitle: 'Round 1',
        matchLabel: 'Room 1',
        isTournament: true,
        isSingleElim: true,
      });
      expect(r1SingleElim.headline).toBe('ELIMINATION MATCH');
    }

    // MazeBot is strictly fastest-time-wins speedrun (never Single Elimination or 5th Place placement)
    const mazeBanner = deriveStakesBanner({
      gameType: 'mazebot',
      roundTitle: 'Round 1',
      matchLabel: 'Maze Heat 1',
      isTournament: true,
      isSingleElim: true,
    });
    expect(mazeBanner.headline).toBe('SPEEDRUN TOURNAMENT');
  });

  it('preserves failover bracket survival invariants across Management close/reopen for Placement and Single Elimination', () => {
    const seedRooms: SeedRoomConfig[] = Array.from({ length: 4 }, (_, idx) => ({
      roomId: idx + 1,
      mode: '2p-1v1',
      targetScore: 5,
      homeTeam: `TEAM_${idx * 2 + 1}`,
      awayTeam: `TEAM_${idx * 2 + 2}`,
    }));

    // 1. Deterministic failover room codes remain unique per match and stable across close/reopen
    const placementBracket = buildDynamicBracket(seedRooms, 8, 'placement');
    const codeSet = new Set<string>();
    for (const m of placementBracket) {
      const c1 = deriveFailoverRoomCode(m.id, 'FAILOVER_SLOT_A');
      const c2 = deriveFailoverRoomCode(m.id, 'FAILOVER_SLOT_A');
      expect(c1).toBe(c2);
      expect(c1).toMatch(/^[A-Z2-9]{6}$/);
      codeSet.add(c1);
    }
    expect(codeSet.size).toBe(placementBracket.length);

    // 2. Placement Bracket: QF losers survive into 5th-place consolation rooms and stay rejoinable
    let placementState: SavedTournamentState = {
      ...makeSavedState(8),
      seedRooms,
      bracket: placementBracket,
      topPlacersCount: 8,
      placersAutoMode: false,
    };
    for (const qf of placementBracket.filter((m) => m.roundIndex === 0)) {
      placementState = applyMatchResultToBracket(placementState, qf.id, 5, 2, 'home').nextState;
    }
    const placementRejoinable = listActiveRejoinableTeams(placementState.bracket).map(
      (t) => t.teamName,
    );
    expect(placementRejoinable).toContain('TEAM_1'); // QF1 winner -> SF
    expect(placementRejoinable).toContain('TEAM_2'); // QF1 loser -> 5th Place SF

    // 3. Single Elimination: QF losers are immediately eliminated (not rejoinable), winners advance
    const seBracket = buildDynamicBracket(seedRooms, 2, 'single-elimination');
    let seState: SavedTournamentState = {
      ...makeSavedState(8),
      seedRooms,
      bracket: seBracket,
      topPlacersCount: 2,
      placersAutoMode: false,
    };
    for (const qf of seBracket.filter((m) => m.roundIndex === 0)) {
      seState = applyMatchResultToBracket(seState, qf.id, 5, 1, 'home').nextState;
    }
    const seRejoinable = listActiveRejoinableTeams(seState.bracket).map((t) => t.teamName);
    expect(seRejoinable).toContain('TEAM_1');
    expect(seRejoinable).not.toContain('TEAM_2');
    expect(seRejoinable.length).toBe(4);

    // 4. 5.0s Highlight Replay ring buffer preserves trailing window cleanly
    const buf = new ReplayRingBuffer<{ x: number }>(160, 33);
    for (let t = 0; t <= 8000; t += 50) {
      buf.record(t, () => ({ x: t }));
    }
    const frozen = buf.freezeForPlayback(5000);
    expect(frozen.length).toBeGreaterThan(50);
    expect(frozen[0].tMs).toBeGreaterThanOrEqual(3000);
    expect(sampleReplayFrameAt(frozen, 0)?.x).toBe(frozen[0].data.x);
    expect(sampleReplayFrameAt(frozen, 1)?.x).toBe(8000);
  });

  it('never registers a 1v1 player under placeholder HOME/AWAY/TBD/BYE so they are never stuck as BYE or Open Slot', () => {
    const emptyState = makeSavedState(2);
    emptyState.seedRooms = [
      { roomId: 1, mode: '2p-1v1', targetScore: 7, homeTeam: 'TBD', awayTeam: 'EROVOUTIKA AI HARD 1' },
      { roomId: 2, mode: '2p-1v1', targetScore: 7, homeTeam: 'EROVOUTIKA AI HARD 2', awayTeam: 'EROVOUTIKA AI HARD 3' },
    ];
    emptyState.bracket = buildDynamicBracket(emptyState.seedRooms, 4, 'placement');

    for (const badName of ['HOME', 'AWAY', 'TBD', 'BYE', '   ']) {
      const res = register1v1InstantMatch({
        homeName: badName,
        targetScore: 7,
        clientId: `cid-${badName.trim() || 'empty'}`,
        currentState: emptyState,
        allowAutoCreateRoom: false,
      });
      expect(isPlaceholderTeamName(res.homeTeam)).toBe(false);
      expect(res.homeTeam).not.toBe('BYE');
      const r1 = res.state.bracket.find((m) => m.roomId === 1);
      expect(r1?.isBye).toBe(false);
      expect(isPlaceholderTeamName(r1?.homeTeam ?? '')).toBe(false);
      // Must appear in Rejoin Existing Team list!
      const rejoinable = listActiveRejoinableTeams(res.state.bracket).map((t) => t.teamName);
      expect(rejoinable).toContain(res.homeTeam);
    }
  });

  it('deleteTournamentSlot populates deletedSlotId, disconnectAllEpoch, and disconnectAllReason in both single-slot and multi-slot deletions', () => {
    const store = new Map<string, string>();
    const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });

    try {
      // Case 1: Single-slot deletion (remaining.length === 0)
      store.clear();
      const soloState: SavedTournamentState = {
        ...makeSavedState(2),
        activeSlotId: 'slot-1',
        eventMeta: {
          ...getDefaultTournamentEventMeta(),
          eventName: 'Solo Cup',
        },
      };
      const soloBundle = upsertTournamentSlot('slot-1', soloState);
      expect(soloBundle.slots.length).toBe(1);
      const soloRes = deleteTournamentSlot('slot-1', 'slot-1', soloState, 'TEST_SOLO');
      expect(soloRes).not.toBeNull();
      expect(soloRes!.slots.length).toBe(0);
      expect(soloRes!.nextState.deletedSlotId).toBe('slot-1');
      expect(typeof soloRes!.nextState.disconnectAllEpoch).toBe('number');
      expect(soloRes!.nextState.disconnectAllEpoch!).toBeGreaterThan(0);
      expect(soloRes!.nextState.disconnectAllReason).toContain('Solo Cup');
      expect(soloRes!.nextState.disconnectAllReason?.toLowerCase()).toContain('deleted');

      // Case 2: Multi-slot deletion of the active slot (remaining.length > 0)
      store.clear();
      const slotAState: SavedTournamentState = {
        ...makeSavedState(2),
        activeSlotId: 'slot-1',
        eventMeta: {
          ...getDefaultTournamentEventMeta(),
          eventName: 'Alpha Open',
        },
      };
      const slotBState: SavedTournamentState = {
        ...makeSavedState(4),
        activeSlotId: 'slot-2',
        eventMeta: {
          ...getDefaultTournamentEventMeta(),
          eventName: 'Beta Masters',
        },
      };
      upsertTournamentSlot('slot-1', slotAState);
      const twoSlotBundle = upsertTournamentSlot('slot-2', slotBState);
      expect(twoSlotBundle.slots.length).toBe(2);
      const multiActiveRes = deleteTournamentSlot('slot-1', 'slot-1', slotAState, 'TEST_MULTI');
      expect(multiActiveRes).not.toBeNull();
      expect(multiActiveRes!.slots.length).toBe(1);
      expect(multiActiveRes!.activeTournamentId).toBe('slot-2');
      expect(multiActiveRes!.nextState.deletedSlotId).toBe('slot-1');
      expect(typeof multiActiveRes!.nextState.disconnectAllEpoch).toBe('number');
      expect(multiActiveRes!.nextState.disconnectAllEpoch!).toBeGreaterThan(0);
      expect(multiActiveRes!.nextState.disconnectAllReason).toContain('Alpha Open');
      expect(multiActiveRes!.nextState.disconnectAllReason?.toLowerCase()).toContain('deleted');

      // Case 3: Multi-slot deletion of an inactive slot (remaining.length > 0, targetSlotId !== currentSlotId)
      const slotCState: SavedTournamentState = {
        ...makeSavedState(2),
        activeSlotId: 'slot-3',
        eventMeta: {
          ...getDefaultTournamentEventMeta(),
          eventName: 'Gamma Cup',
        },
      };
      upsertTournamentSlot('slot-3', slotCState);
      const multiInactiveRes = deleteTournamentSlot(
        'slot-3',
        'slot-2',
        slotBState,
        'TEST_MULTI',
      );
      expect(multiInactiveRes).not.toBeNull();
      expect(multiInactiveRes!.slots.length).toBe(1);
      expect(multiInactiveRes!.activeTournamentId).toBe('slot-2');
      expect(multiInactiveRes!.nextState.deletedSlotId).toBe('slot-3');
      expect(typeof multiInactiveRes!.nextState.disconnectAllEpoch).toBe('number');
      expect(multiInactiveRes!.nextState.disconnectAllEpoch!).toBeGreaterThan(0);
      expect(multiInactiveRes!.nextState.disconnectAllReason).toContain('Gamma Cup');
      expect(multiInactiveRes!.nextState.disconnectAllReason?.toLowerCase()).toContain('deleted');
    } finally {
      if (prevStorage) {
        Object.defineProperty(globalThis, 'localStorage', prevStorage);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });

  it('extractChampionName and archiveCurrentTournament never treat finished 3rd/5th/7th placement matches as Champion while Grand Final is WAITING', () => {
    // 4-team placement bracket: Room 1, Room 2 -> Grand Final + 3rd Place Match
    const seed4: SeedRoomConfig[] = [
      { roomId: 1, mode: '2p-1v1', targetScore: 7, homeTeam: 'ALPHA', awayTeam: 'BRAVO' },
      { roomId: 2, mode: '2p-1v1', targetScore: 7, homeTeam: 'CHARLIE', awayTeam: 'DELTA' },
    ];
    let state4: SavedTournamentState = {
      ...makeSavedState(4),
      seedRooms: seed4,
      bracket: buildDynamicBracket(seed4, 4, 'placement'),
      topPlacersCount: 4,
      placersAutoMode: false,
    };

    // Finish both semifinals so winners advance to Grand Final (WAITING) and losers drop to 3rd Place Match
    state4 = applyMatchResultToBracket(state4, 'r0-m0', 7, 2, 'home').nextState;
    state4 = applyMatchResultToBracket(state4, 'r0-m1', 7, 3, 'home').nextState;

    const thirdPlace = state4.bracket.find((m) => m.placementTier === '3rd-place');
    const grandFinal = state4.bracket.find((m) => m.placementTier === 'grand-final');
    expect(thirdPlace).toBeDefined();
    expect(grandFinal).toBeDefined();
    expect(isGrandFinalMatch(thirdPlace!)).toBe(false);
    expect(isGrandFinalMatch(grandFinal!)).toBe(true);

    // Finish ONLY 3rd Place Match while Grand Final is still WAITING
    state4 = applyMatchResultToBracket(state4, thirdPlace!.id, 7, 4, 'home').nextState;
    const gfStillWaiting = state4.bracket.find((m) => m.id === grandFinal!.id)!;
    expect(gfStillWaiting.status).toBe('WAITING');
    expect(gfStillWaiting.winner).toBeNull();

    // Must NOT crown the 3rd-place winner or archive the tournament!
    expect(extractChampionName(state4.bracket)).toBeNull();
    expect(archiveCurrentTournament(state4).archivedTournaments?.length ?? 0).toBe(0);
    expect(
      computeTournamentLeaderboard(state4.bracket, 'all', 4).some((e) => e.status === 'CHAMPION'),
    ).toBe(false);

    // 8-team placement bracket: finish ALL consolation matches (5th SF, 5th, 7th, 3rd) while Grand Final stays WAITING
    const seed8: SeedRoomConfig[] = Array.from({ length: 4 }, (_, idx) => ({
      roomId: idx + 1,
      mode: '2p-1v1',
      targetScore: 7,
      homeTeam: `T${idx * 2 + 1}`,
      awayTeam: `T${idx * 2 + 2}`,
    }));
    let state8: SavedTournamentState = {
      ...makeSavedState(8),
      seedRooms: seed8,
      bracket: buildDynamicBracket(seed8, 8, 'placement'),
      topPlacersCount: 8,
      placersAutoMode: false,
    };
    let guard = 0;
    while (guard < 32) {
      const playableNonGf = state8.bracket.find(
        (m) =>
          !m.isBye &&
          !isGrandFinalMatch(m) &&
          m.status !== 'FINISHED' &&
          m.homeTeam !== 'TBD' &&
          m.awayTeam !== 'TBD',
      );
      if (!playableNonGf) break;
      state8 = applyMatchResultToBracket(state8, playableNonGf.id, 7, 1, 'home').nextState;
      guard += 1;
    }
    const gf8 = state8.bracket.find((m) => isGrandFinalMatch(m))!;
    expect(gf8.status).toBe('WAITING');
    expect(extractChampionName(state8.bracket)).toBeNull();
    expect(archiveCurrentTournament(state8).archivedTournaments?.length ?? 0).toBe(0);

    // Once Grand Final actually finishes, extractChampionName & archiveCurrentTournament return the true Champion
    const afterGf4 = applyMatchResultToBracket(state4, grandFinal!.id, 7, 5, 'away').nextState;
    expect(extractChampionName(afterGf4.bracket)).toBe('CHARLIE');
    const archived = archiveCurrentTournament(afterGf4);
    expect(archived.archivedTournaments?.length).toBe(1);
    expect(archived.archivedTournaments?.[0].championName).toBe('CHARLIE');
    expect(archived.archivedTournaments?.[0].runnerUpName).toBe('ALPHA');
  });

  it('Bug 1 regression: stale MgmtHubDO snapshot from before Management closed NEVER reverts a Phone from Grand Final back to dead Room 1', () => {
    // 4-team bracket: Room 1 (MARK vs AI 1) -> Grand Final (MARK vs AI 3)
    const seed4: SeedRoomConfig[] = [
      { roomId: 1, mode: '2p-1v1', targetScore: 7, homeTeam: 'MARK', awayTeam: 'Erovoutika AI Hard 1' },
      { roomId: 2, mode: '2p-1v1', targetScore: 7, homeTeam: 'Erovoutika AI Hard 2', awayTeam: 'Erovoutika AI Hard 3' },
    ];
    const staleBeforeMgmtClose: SavedTournamentState = {
      ...makeSavedState(4),
      seedRooms: seed4,
      bracket: buildDynamicBracket(seed4, 4, 'placement'),
      roomCodesByMatchId: { 'r0-m0': 'R1AA', 'r0-m1': 'R2BB' },
    };
    // Simulate Live Host finishing Room 1 + AI sibling room while Management is closed
    let liveAfterWin = applyMatchResultToBracket(staleBeforeMgmtClose, 'r0-m0', 7, 6, 'home').nextState;
    liveAfterWin = applyMatchResultToBracket(liveAfterWin, 'r0-m1', 4, 7, 'away').nextState;
    const gfNode = liveAfterWin.bracket.find((m) => isGrandFinalMatch(m))!;
    const gfCode = deriveFailoverRoomCode(gfNode.id, 'FAILOVER_TEST');
    liveAfterWin.roomCodesByMatchId = {
      ...(liveAfterWin.roomCodesByMatchId ?? {}),
      [gfNode.id]: gfCode,
    };

    const myKnownTeams = new Set(['MARK']);
    const finishedMatchIds = new Set(['r0-m0']);
    const deadRoomCodes = new Set(['R1AA']);

    // 1. Stale MgmtHubDO snapshot still has r0-m0 WAITING/LIVE with roomCode 'R1AA' -> MUST be rejected as stale!
    const staleEval = evaluateAuthoritativeRecovery({
      bracket: staleBeforeMgmtClose.bracket,
      getRoomCode: (m) => staleBeforeMgmtClose.roomCodesByMatchId?.[m.id] ?? null,
      currentRoomCode: gfCode,
      myKnownTeams,
      finishedMatchIds,
      deadRoomCodes,
      currentTarget: { matchId: gfNode.id, roomCode: gfCode },
    });
    expect(staleEval.isStale).toBe(true);
    expect(staleEval.keepRetryingCurrent).toBe(true);
    expect(staleEval.nextActiveMatch).toBeNull();
    expect(staleEval.nextActiveRoomCode).toBe('');

    // 2. While Phone is already connecting to Grand Final (gfCode) during a 0.5-3s failover boot, keep retrying gfCode!
    const liveEvalOnTarget = evaluateAuthoritativeRecovery({
      bracket: liveAfterWin.bracket,
      getRoomCode: (m) => liveAfterWin.roomCodesByMatchId?.[m.id] ?? null,
      currentRoomCode: gfCode,
      myKnownTeams,
      finishedMatchIds,
      deadRoomCodes,
      currentTarget: { matchId: gfNode.id, roomCode: gfCode },
    });
    expect(liveEvalOnTarget.isStale).toBe(false);
    expect(liveEvalOnTarget.keepRetryingCurrent).toBe(true);
    expect(liveEvalOnTarget.nextActiveMatch).toBeNull();

    // 3. If a cross-device Phone is still stuck on dead Room 1 ('R1AA') and receives updated bracket meta with gfCode,
    // it MUST cleanly discover Grand Final (gfCode) and NEVER pick a dead room!
    const recoverFromDeadRoom1 = evaluateAuthoritativeRecovery({
      bracket: liveAfterWin.bracket,
      getRoomCode: (m) => liveAfterWin.roomCodesByMatchId?.[m.id] ?? null,
      currentRoomCode: 'R1AA',
      myKnownTeams,
      finishedMatchIds: new Set(),
      deadRoomCodes: new Set(),
      currentTarget: null,
    });
    expect(recoverFromDeadRoom1.isStale).toBe(false);
    expect(recoverFromDeadRoom1.nextActiveMatch?.id).toBe(gfNode.id);
    expect(recoverFromDeadRoom1.nextActiveSide).toBe('home');
    expect(recoverFromDeadRoom1.nextActiveRoomCode).toBe(gfCode);
  });

  it('Bug 2 regression: scanning Phone QR with ?team=home&teamName=MARK never sets Team Name to HOME and never hides the connected human robot', () => {
    // 1. In-app Phone QR scanner must parse ?team=home as lockedTeam='home' and ?teamName=MARK as teamName='MARK'
    const qrWithTeamName = parseControllerQrUrl(
      'https://eira.erovoutika.ph/?view=controller&room=FGEB&mode=2p-1v1&team=home&teamName=MARK',
    );
    expect(qrWithTeamName).toEqual({
      roomCode: 'FGEB',
      lockedTeam: 'home',
      teamName: 'MARK',
      mode: '2p-1v1',
    });

    // Even when ?teamName is omitted, ?team=home or ?team=away MUST NEVER become teamName='HOME'/'AWAY'!
    const qrSideOnly = parseControllerQrUrl(
      'https://eira.erovoutika.ph/?view=controller&room=FGEB&mode=2p-1v1&team=home',
    );
    expect(qrSideOnly).toEqual({
      roomCode: 'FGEB',
      lockedTeam: 'home',
      teamName: '',
      mode: '2p-1v1',
    });
    expect(isPlaceholderTeamLabel('HOME')).toBe(true);
    expect(isPlaceholderTeamLabel('AWAY')).toBe(true);
    expect(isPlaceholderTeamLabel('MARK')).toBe(false);

    // 2. Failover team & visibility resolver must NEVER overwrite 'MARK' with 'HOME' and NEVER hide P1 when connected or active!
    const resolved = resolveFailoverTeamAndVisibility({
      bracketHome: 'HOME',
      bracketAway: 'Erovoutika AI Hard 3',
      prevHome: 'MARK',
      prevAway: 'Erovoutika AI Hard 3',
      activeTeamName: 'MARK',
      mySide: 'home',
      homeIsCpu: false,
      awayIsCpu: true,
      connectedSlots: { p1: true },
    });
    expect(resolved.homeTeam).toBe('MARK');
    expect(resolved.awayTeam).toBe('Erovoutika AI Hard 3');
    expect(resolved.homeReal).toBe(true);
    expect(resolved.isRobotHidden('p1', 'home')).toBe(false);
    expect(resolved.isRobotHidden('p2', 'away')).toBe(false);

    // Even if both bracketHome & prevHome were temporarily placeholder, connected slot p1 MUST STILL stay visible!
    const resolvedFallback = resolveFailoverTeamAndVisibility({
      bracketHome: 'TBD',
      bracketAway: 'Erovoutika AI Hard 3',
      prevHome: 'HOME',
      prevAway: 'Erovoutika AI Hard 3',
      activeTeamName: '',
      mySide: 'home',
      homeIsCpu: false,
      awayIsCpu: true,
      connectedSlots: { p1: true },
    });
    expect(resolvedFallback.isRobotHidden('p1', 'home')).toBe(false);
    expect(resolvedFallback.isRobotHidden('p2', 'away')).toBe(false);
  });

  it('TDZ regression: createArenaWirelessHost never invokes onStatus synchronously before returning the host handle', async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevWs = (globalThis as { WebSocket?: unknown }).WebSocket;

    class MockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;
      readyState = MockWebSocket.CONNECTING;
      bufferedAmount = 0;
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((ev: { reason?: string }) => void) | null = null;
      send() {}
      close() {
        this.readyState = MockWebSocket.CLOSED;
      }
    }

    (globalThis as { window?: unknown }).window = {
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      location: { protocol: 'https:', hostname: 'eira.erovoutika.ph', search: '' },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    };
    (globalThis as { WebSocket?: unknown }).WebSocket = MockWebSocket;

    try {
      const seenMap = new Map<ArenaWirelessHost, boolean>();
      let statusCalls = 0;
      // Mirrors `const fHost = createArenaWirelessHost({ onStatus: () => map.get(fHost) })`:
      // If createArenaWirelessHost called onStatus synchronously, this would throw ReferenceError (TDZ)!
      const hostHandle: ArenaWirelessHost = createArenaWirelessHost({
        roomCode: 'ZU7N',
        initialMode: '2p-1v1',
        initialTeamNames: { home: 'MARK', away: 'Erovoutika AI Hard 3' },
        initialMatchPhase: 'READY',
        onStatus: () => {
          statusCalls += 1;
          expect(seenMap.get(hostHandle)).toBe(true);
        },
        onProfileChange: () => {},
        onDrive: () => {},
        onAction: () => {},
      });
      seenMap.set(hostHandle, true);
      expect(statusCalls).toBe(0);
      await Promise.resolve();
      expect(statusCalls).toBe(1);
      hostHandle.destroy({ silent: true });
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
      if (prevWs === undefined) {
        delete (globalThis as { WebSocket?: unknown }).WebSocket;
      } else {
        (globalThis as { WebSocket?: unknown }).WebSocket = prevWs;
      }
    }
  });
});
