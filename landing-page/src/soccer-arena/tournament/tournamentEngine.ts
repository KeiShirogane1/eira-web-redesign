import type { GameMode, TournamentControlPolicy } from '../types';
import {
  DEFAULT_TOP_PLACERS,
  DEFAULT_TOURNAMENT_EVENT_META,
  DEFAULT_TOURNAMENT_VISIBILITY,
  SF_AI_HARD_NAME,
  TOURNAMENTS_LIST_STORAGE_KEY,
  applyMatchResultToBracket,
  buildDynamicBracket,
  computeAutoTopPlacers,
  countJoinedTournamentTeams,
  defaultRaceTargetForMode,
  deriveFailoverRoomCode,
  describeMatchStakes,
  formatNamedCpuTeam,
  formatOrdinalPlacement,
  getDefaultTournamentEventMeta,
  getNextNamedCpuIndex,
  getPlacementVisualStyle,
  getTodayIsoDate,
  isAiOpponentName,
  isNamedAddedCpu,
  isPlaceholderTeamName,
  isSfAutoByeAiName,
  loadSavedTournamentState,
  parseNamedCpuTeam,
  resolveDestinationAfterLoss,
  saveAndBroadcastTournamentState,
  syncPlacementMatchesLive,
  type ArchivedTournamentRecord,
  type BracketMatch,
  type MatchStakesInfo,
  type PlacementVisualStyle,
  type PublicTournamentSummary,
  type SavedTournamentSlot,
  type SavedTournamentState,
  type TournamentEventSchedule,
  type TournamentLeaderboardEntry,
  type TournamentVisibilitySettings,
} from './tournamentTypes';

export {
  DEFAULT_TOP_PLACERS,
  DEFAULT_TOURNAMENT_EVENT_META,
  DEFAULT_TOURNAMENT_VISIBILITY,
  SF_AI_HARD_NAME,
  TOURNAMENTS_LIST_STORAGE_KEY,
  applyMatchResultToBracket,
  computeAutoTopPlacers,
  countJoinedTournamentTeams,
  defaultRaceTargetForMode,
  deriveFailoverRoomCode,
  describeMatchStakes,
  formatNamedCpuTeam,
  formatOrdinalPlacement,
  getDefaultTournamentEventMeta,
  getNextNamedCpuIndex,
  getPlacementVisualStyle,
  getTodayIsoDate,
  isAiOpponentName,
  isNamedAddedCpu,
  isPlaceholderTeamName,
  isSfAutoByeAiName,
  loadSavedTournamentState,
  parseNamedCpuTeam,
  resolveDestinationAfterLoss,
  saveAndBroadcastTournamentState,
  syncPlacementMatchesLive,
  type ArchivedTournamentRecord,
  type BracketMatch,
  type MatchStakesInfo,
  type PlacementVisualStyle,
  type PublicTournamentSummary,
  type SavedTournamentSlot,
  type SavedTournamentState,
  type TournamentEventSchedule,
  type TournamentLeaderboardEntry,
  type TournamentVisibilitySettings,
};

function formatSingleTime12h(hhmm: string | undefined): string {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return '';
  const [hStr, mStr] = hhmm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Formats a 24-hour start/end time pair (e.g. '09:00', '11:00') into '9:00 AM – 11:00 AM'.
 */
export function formatScheduleWindow(startTime?: string, endTime?: string): string {
  const s = formatSingleTime12h(startTime);
  const e = formatSingleTime12h(endTime);
  if (s && e) return `${s} – ${e}`;
  return s || e || 'TBD';
}

/**
 * Formats an ISO date string ('YYYY-MM-DD') into a readable label (e.g. 'Dec 17, 2026').
 */
export function formatEventDate(eventDate?: string): string {
  if (!eventDate || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())) return 'Date TBD';
  const [y, m, d] = eventDate.trim().split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return eventDate;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function isRealCompetitor(name: string | undefined | null): boolean {
  if (!name) return false;
  const upper = name.trim().toUpperCase();
  if (!upper || upper === 'BYE') return false;
  if (isSfAutoByeAiName(upper)) return false;
  return !isPlaceholderTeamName(upper);
}

/**
 * Returns true ONLY for the tournament's Grand Final match.
 * Consolation / placement matches (`3rd-place`, `5th-place`, `7th-place`, `2nd-place`, `5th-sf`, etc.)
 * also terminate with `nextMatchId === null` and MUST NEVER be treated as the Grand Final.
 */
export function isGrandFinalMatch(m: BracketMatch): boolean {
  if (m.isBye) return false;
  if (m.placementTier === 'grand-final') return true;
  if (m.placementTier) return false;
  if (m.nextMatchId !== null) return false;
  if (/^placement-/i.test(m.id || '')) return false;
  if (
    /\b(?:2nd|3rd|4th|5th|6th|7th|8th|9th|\d+th)\s*(?:place|sf|decider|playoff)|placement|consolation/i.test(
      `${m.label || ''} ${m.roundTitle || ''}`,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Computes a sorted tournament leaderboard from bracket matches.
 * Sorting order: Champion -> Wins -> Finalist tiebreak -> Goal Diff -> Goals For -> Alphabetical.
 */
export function computeTournamentLeaderboard(
  matches: BracketMatch[],
  modeFilter?: GameMode | 'all',
  topPlacersCount: number = DEFAULT_TOP_PLACERS,
): TournamentLeaderboardEntry[] {
  const filtered =
    modeFilter && modeFilter !== 'all'
      ? matches.filter((m) => m.mode === modeFilter)
      : matches;

  const statsMap = new Map<
    string,
    {
      teamName: string;
      wins: number;
      losses: number;
      goalsFor: number;
      goalsAgainst: number;
      isChampion: boolean;
      isFinalist: boolean;
      isEliminated: boolean;
      hasPendingMatch: boolean;
      finalPlacement: number | null;
    }
  >();

  const ensureTeam = (rawName: string) => {
    const key = rawName.trim().toUpperCase();
    let entry = statsMap.get(key);
    if (!entry) {
      entry = {
        teamName: rawName.trim().toUpperCase(),
        wins: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        isChampion: false,
        isFinalist: false,
        isEliminated: false,
        hasPendingMatch: false,
        finalPlacement: null,
      };
      statsMap.set(key, entry);
    }
    return entry;
  };

  for (const m of filtered) {
    if (m.isBye) continue;

    const hasHome = isRealCompetitor(m.homeTeam);
    const hasAway = isRealCompetitor(m.awayTeam);
    const homeEntry = hasHome ? ensureTeam(m.homeTeam) : null;
    const awayEntry = hasAway ? ensureTeam(m.awayTeam) : null;

    if (m.status !== 'FINISHED') {
      if (homeEntry) homeEntry.hasPendingMatch = true;
      if (awayEntry) awayEntry.hasPendingMatch = true;
    }

    if (m.status === 'LIVE' || m.status === 'FINISHED') {
      if (homeEntry) {
        homeEntry.goalsFor += m.scoreHome;
        homeEntry.goalsAgainst += m.scoreAway;
      }
      if (awayEntry) {
        awayEntry.goalsFor += m.scoreAway;
        awayEntry.goalsAgainst += m.scoreHome;
      }
    }

    if (m.status === 'FINISHED' && m.winner) {
      const winnerEntry = m.winner === 'home' ? homeEntry : awayEntry;
      const loserEntry = m.winner === 'home' ? awayEntry : homeEntry;

      const isGrandFinal = isGrandFinalMatch(m);

      if (winnerEntry) {
        winnerEntry.wins += 1;
        if (m.winnerPlacement !== undefined) {
          winnerEntry.finalPlacement = m.winnerPlacement;
          if (m.winnerPlacement === 1) winnerEntry.isChampion = true;
          else if (m.winnerPlacement === 2) winnerEntry.isFinalist = true;
        } else if (isGrandFinal) {
          winnerEntry.isChampion = true;
          winnerEntry.finalPlacement = 1;
        } else if (m.placementTier === '2nd-place') {
          winnerEntry.isFinalist = true;
          winnerEntry.finalPlacement = 2;
        } else if (m.placementTier === '3rd-place') {
          winnerEntry.finalPlacement = 3;
        } else if (m.placementTier === '5th-place') {
          winnerEntry.finalPlacement = 5;
        } else if (m.placementTier === '7th-place') {
          winnerEntry.finalPlacement = 7;
        }
      }

      if (loserEntry) {
        loserEntry.losses += 1;
        if (m.loserPlacement !== undefined) {
          loserEntry.finalPlacement = m.loserPlacement;
          if (m.loserPlacement === 2) loserEntry.isFinalist = true;
          if (!m.loserNextMatchId) loserEntry.isEliminated = true;
        } else if (isGrandFinal) {
          loserEntry.isFinalist = true;
          loserEntry.finalPlacement = 2;
        } else if (m.placementTier === '2nd-place') {
          loserEntry.finalPlacement = 3;
          loserEntry.isEliminated = true;
        } else if (m.placementTier === '3rd-place') {
          loserEntry.finalPlacement = 4;
          loserEntry.isEliminated = true;
        } else if (m.placementTier === '5th-place') {
          loserEntry.finalPlacement = 6;
          loserEntry.isEliminated = true;
        } else if (m.placementTier === '7th-place') {
          loserEntry.finalPlacement = 8;
          loserEntry.isEliminated = true;
        } else if (!m.loserNextMatchId) {
          loserEntry.isEliminated = true;
        }
      }
    }
  }

  const list: TournamentLeaderboardEntry[] = Array.from(statsMap.values()).map((s) => ({
    teamName: s.teamName,
    rank: 0,
    wins: s.wins,
    losses: s.losses,
    goalsFor: s.goalsFor,
    goalsAgainst: s.goalsAgainst,
    goalDiff: s.goalsFor - s.goalsAgainst,
    finalPlacement: s.finalPlacement,
    placementLabel:
      s.finalPlacement && s.finalPlacement <= Math.max(2, topPlacersCount)
        ? `${formatOrdinalPlacement(s.finalPlacement)} PLACE`
        : undefined,
    status: s.isChampion
      ? 'CHAMPION'
      : s.isFinalist
        ? 'FINALIST'
        : s.hasPendingMatch
          ? 'ACTIVE'
          : s.isEliminated || s.finalPlacement !== null
            ? 'ELIMINATED'
            : 'ACTIVE',
  }));

  list.sort((a, b) => {
    const aPlace = a.finalPlacement ?? 999;
    const bPlace = b.finalPlacement ?? 999;
    if (aPlace !== bPlace) return aPlace - bPlace;
    const aChamp = a.status === 'CHAMPION' ? 1 : 0;
    const bChamp = b.status === 'CHAMPION' ? 1 : 0;
    if (aChamp !== bChamp) return bChamp - aChamp;
    if (a.wins !== b.wins) return b.wins - a.wins;
    const aPlayed = a.wins + a.losses > 0 ? 1 : 0;
    const bPlayed = b.wins + b.losses > 0 ? 1 : 0;
    if (aPlayed !== bPlayed) return bPlayed - aPlayed;
    const aFinal = a.status === 'FINALIST' ? 1 : 0;
    const bFinal = b.status === 'FINALIST' ? 1 : 0;
    if (aFinal !== bFinal) return bFinal - aFinal;
    if (a.goalDiff !== b.goalDiff) return b.goalDiff - a.goalDiff;
    if (a.goalsFor !== b.goalsFor) return b.goalsFor - a.goalsFor;
    if (a.losses !== b.losses) return a.losses - b.losses;
    return a.teamName.localeCompare(b.teamName);
  });

  return list.map((entry, idx) => {
    const rank = idx + 1;
    const hasPlayed = entry.wins + entry.losses > 0;
    return {
      ...entry,
      rank,
      placementLabel:
        entry.placementLabel ??
        (hasPlayed && rank <= Math.max(2, topPlacersCount)
          ? `${formatOrdinalPlacement(rank)} PLACE`
          : undefined),
    };
  });
}

function buildArchiveSignature(matches: BracketMatch[]): string {
  return matches
    .map((m) => `${m.id}:${m.homeTeam}:${m.awayTeam}:${m.scoreHome}-${m.scoreAway}:${m.winner ?? ''}`)
    .join('|');
}

function formatModeTitle(mode: GameMode): string {
  if (mode === '2p-1v1') return '1v1';
  if (mode === '2v2-cpu') return '2v2';
  if (mode === '3v3-cpu') return '3v3';
  return '1v1 CPU';
}

/**
 * Automatically snapshots a completed tournament (when a Grand Final champion exists)
 * into `state.archivedTournaments` without losing previous tournaments or creating duplicates.
 */
export function archiveCurrentTournament(
  state: SavedTournamentState,
  customLabel?: string,
  allowManualFinish = false,
): SavedTournamentState {
  const grandFinal = state.bracket.find(
    (m) => isGrandFinalMatch(m) && m.status === 'FINISHED' && m.winner !== null,
  );
  const leaderboard = computeTournamentLeaderboard(state.bracket);

  let championName = '—';
  let runnerUpName = '—';
  let formatMode: GameMode = state.bracket[0]?.mode ?? state.seedRooms[0]?.mode ?? '2p-1v1';

  if (grandFinal && grandFinal.winner) {
    championName = grandFinal.winner === 'home' ? grandFinal.homeTeam : grandFinal.awayTeam;
    runnerUpName = grandFinal.winner === 'home' ? grandFinal.awayTeam : grandFinal.homeTeam;
    formatMode = grandFinal.mode;
    if (!isRealCompetitor(championName)) return state;
  } else if (allowManualFinish) {
    if (leaderboard.length === 0 && state.bracket.length === 0) return state;
    championName = leaderboard[0]?.teamName ?? '—';
    runnerUpName = leaderboard[1]?.teamName ?? '—';
  } else {
    return state;
  }

  const existing = Array.isArray(state.archivedTournaments) ? state.archivedTournaments : [];
  const currentSig = buildArchiveSignature(state.bracket);
  const alreadyArchived =
    !allowManualFinish &&
    existing.some((rec) => buildArchiveSignature(rec.matches) === currentSig);
  if (alreadyArchived) return state;

  const completedAt = Date.now();
  const nextNumber = existing.length + 1;
  const meta = state.eventMeta ?? getDefaultTournamentEventMeta();
  const eventName = meta.eventName?.trim() || `Tournament ${nextNumber}`;
  const eventDate = meta.eventDate?.trim() || getTodayIsoDate();
  const startTime = meta.startTime?.trim() || '09:00';
  const endTime = meta.endTime?.trim() || '11:00';
  const label =
    customLabel?.trim() ||
    `${eventName} · ${formatModeTitle(formatMode)}`;

  const record: ArchivedTournamentRecord = {
    id: `tourney-${completedAt}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    eventName,
    eventDate,
    startTime,
    endTime,
    completedAt,
    format: formatMode,
    championName,
    runnerUpName: isRealCompetitor(runnerUpName) ? runnerUpName : '—',
    matches: state.bracket.map((m) => ({
      ...m,
      homePlayers: m.homePlayers ? [...m.homePlayers] : undefined,
      awayPlayers: m.awayPlayers ? [...m.awayPlayers] : undefined,
    })),
    leaderboard,
    visibleToPublic: true,
  };

  return {
    ...state,
    archivedTournaments: [record, ...existing].slice(0, 50),
  };
}

// ============================================================================
// MULTI-TOURNAMENT SWITCHER & CREATOR STORAGE (erovoutika_tournaments_list_v1)
// ============================================================================

interface StoredTournamentsBundle {
  activeTournamentId: string;
  slots: SavedTournamentSlot[];
}

export function extractChampionName(bracket: BracketMatch[]): string | null {
  const gf = bracket.find(
    (m) => isGrandFinalMatch(m) && m.status === 'FINISHED' && m.winner !== null,
  );
  if (!gf || !gf.winner) return null;
  const name = gf.winner === 'home' ? gf.homeTeam : gf.awayTeam;
  return isRealCompetitor(name) ? name : null;
}

function buildSlotFromState(
  id: string,
  state: SavedTournamentState,
  prevSlot?: SavedTournamentSlot,
  championOverride?: string | null,
): SavedTournamentSlot {
  const resolvedGameType = state.eventMeta?.gameType ?? prevSlot?.gameType ?? 'soccer';
  const resolvedMazeConfig = state.eventMeta?.mazeConfig ?? prevSlot?.mazeConfig;
  const bracketChampion = extractChampionName(state.bracket);
  const resolvedChampion =
    (championOverride && championOverride !== '—' ? championOverride : null) ??
    (resolvedGameType !== 'mazebot' &&
    state.bracket.length > 0 &&
    state.tournamentStatus !== 'FINISHED'
      ? bracketChampion
      : (bracketChampion ?? prevSlot?.championName ?? null));
  return {
    id,
    gameType: resolvedGameType,
    mazeConfig: resolvedMazeConfig,
    eventMeta: {
      ...(state.eventMeta ?? getDefaultTournamentEventMeta()),
      gameType: resolvedGameType,
      ...(resolvedMazeConfig ? { mazeConfig: resolvedMazeConfig } : {}),
    },
    seedRooms: state.seedRooms.map((r) => ({ ...r })),
    bracket: state.bracket.map((m) => ({
      ...m,
      homePlayers: m.homePlayers ? [...m.homePlayers] : undefined,
      awayPlayers: m.awayPlayers ? [...m.awayPlayers] : undefined,
    })),
    targetScore: state.targetScore,
    topPlacersCount: state.topPlacersCount,
    placersAutoMode: state.placersAutoMode ?? true,
    breakdownEnabled: state.breakdownEnabled,
    breakdownChancePct: state.breakdownChancePct,
    breakdownRequiredAttackers: state.breakdownRequiredAttackers,
    controlPolicy: state.controlPolicy,
    tournamentStatus: state.tournamentStatus ?? 'STANDBY',
    tournamentLocked: Boolean(state.tournamentLocked),
    playerActive: prevSlot?.playerActive !== undefined ? prevSlot.playerActive : true,
    visibility: state.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    championName: resolvedChampion,
    updatedAt: Date.now(),
  };
}

function persistTournamentsBundle(bundle: StoredTournamentsBundle): void {
  try {
    localStorage.setItem(TOURNAMENTS_LIST_STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // ignore storage errors
  }
}

export function loadAllTournaments(fallbackState?: SavedTournamentState): StoredTournamentsBundle {
  try {
    const raw = localStorage.getItem(TOURNAMENTS_LIST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredTournamentsBundle>;
      if (Array.isArray(parsed.slots)) {
        if (parsed.slots.length === 0) {
          return { activeTournamentId: '', slots: [] };
        }
        const activeId =
          parsed.activeTournamentId &&
          parsed.slots.some((s) => s.id === parsed.activeTournamentId)
            ? parsed.activeTournamentId
            : parsed.slots[0].id;
        return { activeTournamentId: activeId, slots: parsed.slots };
      }
    }
  } catch {
    // ignore storage errors
  }
  const seed = fallbackState ?? loadSavedTournamentState();
  // Do NOT invent a default tournament until Management explicitly creates one (unless legacy rooms exist)
  if (!seed.tournamentCreated && seed.seedRooms.length === 0) {
    return { activeTournamentId: '', slots: [] };
  }
  const initialId = 'slot-1';
  const bundle: StoredTournamentsBundle = {
    activeTournamentId: initialId,
    slots: [buildSlotFromState(initialId, seed)],
  };
  persistTournamentsBundle(bundle);
  return bundle;
}

export function upsertTournamentSlot(
  slotId: string,
  state: SavedTournamentState,
  championOverride?: string | null,
): StoredTournamentsBundle {
  const bundle = loadAllTournaments(state);
  if (!slotId) return bundle;
  const prevSlot = bundle.slots.find((s) => s.id === slotId);
  const updatedSlot = buildSlotFromState(slotId, state, prevSlot, championOverride);
  const exists = Boolean(prevSlot);
  const nextSlots = exists
    ? bundle.slots.map((s) => (s.id === slotId ? updatedSlot : s))
    : [updatedSlot, ...bundle.slots];
  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: slotId,
    slots: nextSlots,
  };
  persistTournamentsBundle(nextBundle);
  return nextBundle;
}

export function buildPublicTournamentSummaries(
  slots: SavedTournamentSlot[],
  activeSlotId: string,
): PublicTournamentSummary[] {
  return slots.map((slot) => ({
    id: slot.id,
    eventMeta: slot.eventMeta,
    format: slot.eventMeta.format ?? slot.seedRooms[0]?.mode ?? '2v2-cpu',
    targetScore: slot.targetScore,
    tournamentLocked: Boolean(slot.tournamentLocked),
    tournamentStatus: slot.tournamentStatus,
    roomCount: slot.seedRooms.length,
    championName: slot.championName,
    isActive: slot.playerActive !== undefined ? Boolean(slot.playerActive) : slot.id === activeSlotId,
  }));
}

export function setTournamentSlotPlayerActive(
  slotId: string,
  playerActive: boolean,
): StoredTournamentsBundle {
  const bundle = loadAllTournaments();
  const nextSlots = bundle.slots.map((s) =>
    s.id === slotId ? { ...s, playerActive, updatedAt: Date.now() } : s,
  );
  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: bundle.activeTournamentId,
    slots: nextSlots,
  };
  persistTournamentsBundle(nextBundle);
  return nextBundle;
}

export function setTournamentSlotLocked(
  slotId: string,
  locked: boolean,
): StoredTournamentsBundle {
  const bundle = loadAllTournaments();
  const nextSlots = bundle.slots.map((s) =>
    s.id === slotId ? { ...s, tournamentLocked: locked, updatedAt: Date.now() } : s,
  );
  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: bundle.activeTournamentId,
    slots: nextSlots,
  };
  persistTournamentsBundle(nextBundle);
  return nextBundle;
}

export function createNewTournamentSlot(
  eventMeta: TournamentEventSchedule,
  currentSlotId: string,
  currentState: SavedTournamentState,
  tournamentId?: string | null,
  options?: {
    targetScore?: number | null;
    topPlacersCount?: number;
    placersAutoMode?: boolean;
    initialRoomCount?: number;
    breakdownEnabled?: boolean;
    breakdownChancePct?: number;
    breakdownRequiredAttackers?: number;
    controlPolicy?: TournamentControlPolicy;
  },
): {
  activeTournamentId: string;
  slots: SavedTournamentSlot[];
  nextState: SavedTournamentState;
} {
  // Archive completed current tournament first if it has a champion
  const archivedCurrent = archiveCurrentTournament(currentState);
  const savedBundle = currentSlotId
    ? upsertTournamentSlot(currentSlotId, archivedCurrent)
    : loadAllTournaments(archivedCurrent);

  const chosenFormat: GameMode = eventMeta.format ?? '2v2-cpu';
  const chosenTarget: number | null =
    options?.targetScore !== undefined
      ? options.targetScore
      : defaultRaceTargetForMode(chosenFormat);
  const roomCount = Math.max(0, Math.min(32, Math.floor(options?.initialRoomCount ?? 4)));

  const initialSeeds = Array.from({ length: roomCount }, (_, idx) => ({
    roomId: idx + 1,
    mode: chosenFormat,
    targetScore: chosenTarget,
    homeTeam: 'TBD',
    awayTeam: 'TBD',
  }));

  const chosenPlacersAutoMode =
    options?.placersAutoMode ?? (options?.topPlacersCount === undefined ? true : false);
  const chosenPlacers = Math.max(
    2,
    Math.min(
      32,
      Math.round(
        options?.topPlacersCount ??
          (chosenPlacersAutoMode
            ? computeAutoTopPlacers(initialSeeds)
            : (currentState.topPlacersCount ?? DEFAULT_TOP_PLACERS)),
      ),
    ),
  );

  const newId = `slot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  const cleanedMeta: TournamentEventSchedule = {
    eventName: eventMeta.eventName.trim().slice(0, 40) || `Tournament ${savedBundle.slots.length + 1}`,
    eventDate: eventMeta.eventDate || getTodayIsoDate(),
    startTime: eventMeta.startTime || '09:00',
    endTime: eventMeta.endTime || '11:00',
    format: chosenFormat,
  };

  const nextState: SavedTournamentState = {
    tournamentId: currentState.tournamentId,
    tournamentStatus: 'STANDBY',
    tournamentCountdown: null,
    seedRooms: initialSeeds,
    bracket: buildDynamicBracket(initialSeeds, chosenPlacers),
    targetScore: chosenTarget,
    topPlacersCount: chosenPlacers,
    placersAutoMode: chosenPlacersAutoMode,
    breakdownEnabled: options?.breakdownEnabled ?? true,
    breakdownChancePct: options?.breakdownChancePct,
    breakdownRequiredAttackers: options?.breakdownRequiredAttackers,
    controlPolicy: options?.controlPolicy ?? 'any',
    roomCodesByMatchId: {},
    archivedTournaments: archivedCurrent.archivedTournaments ?? [],
    visibility: currentState.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: cleanedMeta,
    tournamentCreated: true,
    tournamentLocked: false,
    updatedAt: Date.now(),
  };

  const newSlot = buildSlotFromState(newId, nextState);
  const nextSlots = [newSlot, ...savedBundle.slots];
  nextState.activeSlotId = newId;
  nextState.availableTournaments = buildPublicTournamentSummaries(nextSlots, newId);
  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: newId,
    slots: nextSlots,
  };
  persistTournamentsBundle(nextBundle);
  saveAndBroadcastTournamentState(nextState, tournamentId);
  return { ...nextBundle, nextState };
}

export function switchActiveTournament(
  targetSlotId: string,
  currentSlotId: string,
  currentState: SavedTournamentState,
  tournamentId?: string | null,
): {
  activeTournamentId: string;
  slots: SavedTournamentSlot[];
  nextState: SavedTournamentState;
} | null {
  const savedBundle = upsertTournamentSlot(currentSlotId, currentState);
  const target = savedBundle.slots.find((s) => s.id === targetSlotId);
  if (!target) return null;

  const nextState: SavedTournamentState = {
    tournamentId: currentState.tournamentId,
    tournamentStatus: target.tournamentStatus,
    tournamentCountdown: null,
    seedRooms: target.seedRooms.map((r) => ({ ...r })),
    bracket: target.bracket.map((m) => ({
      ...m,
      homePlayers: m.homePlayers ? [...m.homePlayers] : undefined,
      awayPlayers: m.awayPlayers ? [...m.awayPlayers] : undefined,
    })),
    targetScore: target.targetScore,
    topPlacersCount: Math.max(
      2,
      Math.min(32, Math.round(target.topPlacersCount ?? currentState.topPlacersCount ?? DEFAULT_TOP_PLACERS)),
    ),
    placersAutoMode: target.placersAutoMode ?? currentState.placersAutoMode ?? true,
    roomCodesByMatchId: {},
    archivedTournaments: currentState.archivedTournaments ?? [],
    visibility: target.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: {
      ...target.eventMeta,
      format: target.eventMeta.format ?? target.seedRooms[0]?.mode ?? '2v2-cpu',
    },
    tournamentCreated: true,
    tournamentLocked: target.tournamentLocked,
    updatedAt: Date.now(),
  };

  nextState.activeSlotId = target.id;
  nextState.availableTournaments = buildPublicTournamentSummaries(savedBundle.slots, target.id);

  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: target.id,
    slots: savedBundle.slots,
  };
  persistTournamentsBundle(nextBundle);
  saveAndBroadcastTournamentState(nextState, tournamentId);
  return { ...nextBundle, nextState };
}

export function deleteTournamentSlot(
  targetSlotId: string,
  currentSlotId: string,
  currentState: SavedTournamentState,
  tournamentId?: string | null,
): {
  activeTournamentId: string;
  slots: SavedTournamentSlot[];
  nextState: SavedTournamentState;
} | null {
  const savedBundle = upsertTournamentSlot(currentSlotId, currentState);
  const deletedSlot = savedBundle.slots.find((s) => s.id === targetSlotId);
  if (!deletedSlot) return null;
  const remaining = savedBundle.slots.filter((s) => s.id !== targetSlotId);

  // Also prune matching archived history records for the deleted tournament so it is truly removed everywhere
  const deletedName = (deletedSlot.eventMeta.eventName || '').trim().toUpperCase();
  const deletedDate = (deletedSlot.eventMeta.eventDate || '').trim();
  const deletedStart = (deletedSlot.eventMeta.startTime || '').trim();
  const deletedEnd = (deletedSlot.eventMeta.endTime || '').trim();
  const prunedArchives = (currentState.archivedTournaments ?? []).filter((rec) => {
    const recName = (rec.eventName || rec.label || '').trim().toUpperCase();
    const recDate = (rec.eventDate || '').trim();
    const recStart = (rec.startTime || '').trim();
    const recEnd = (rec.endTime || '').trim();
    const sameEvent =
      recName === deletedName &&
      (!deletedDate || !recDate || recDate === deletedDate) &&
      (!deletedStart || !recStart || recStart === deletedStart) &&
      (!deletedEnd || !recEnd || recEnd === deletedEnd);
    return !sameEvent;
  });

  const deleteReason = `Tournament "${deletedSlot.eventMeta.eventName}" has been deleted by Management.`;

  // If the user deleted the last remaining tournament, return to an empty uncreated state so Management creates a fresh tournament with chosen format
  if (remaining.length === 0) {
    const freshMeta: TournamentEventSchedule = getDefaultTournamentEventMeta();
    const freshState: SavedTournamentState = {
      tournamentId: currentState.tournamentId,
      tournamentStatus: 'STANDBY',
      tournamentCountdown: null,
      seedRooms: [],
      bracket: buildDynamicBracket([]),
      targetScore: defaultRaceTargetForMode(freshMeta.format ?? '2v2-cpu'),
      roomCodesByMatchId: {},
      archivedTournaments: prunedArchives,
      visibility: currentState.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
      eventMeta: freshMeta,
      tournamentCreated: false,
      tournamentLocked: false,
      activeSlotId: '',
      availableTournaments: [],
      disconnectAllEpoch: Date.now(),
      disconnectAllReason: deleteReason,
      deletedSlotId: targetSlotId,
      updatedAt: Date.now(),
    };
    const freshBundle: StoredTournamentsBundle = {
      activeTournamentId: '',
      slots: [],
    };
    persistTournamentsBundle(freshBundle);
    saveAndBroadcastTournamentState(freshState, tournamentId);
    return { ...freshBundle, nextState: freshState };
  }

  if (targetSlotId !== currentSlotId) {
    const nextBundle: StoredTournamentsBundle = {
      activeTournamentId: currentSlotId,
      slots: remaining,
    };
    const updatedCurrent: SavedTournamentState = {
      ...currentState,
      activeSlotId: currentSlotId,
      archivedTournaments: prunedArchives,
      availableTournaments: buildPublicTournamentSummaries(remaining, currentSlotId),
      disconnectAllEpoch: Date.now(),
      disconnectAllReason: deleteReason,
      deletedSlotId: targetSlotId,
      updatedAt: Date.now(),
    };
    persistTournamentsBundle(nextBundle);
    saveAndBroadcastTournamentState(updatedCurrent, tournamentId);
    return { ...nextBundle, nextState: updatedCurrent };
  }

  const nextActive = remaining[0];
  const nextState: SavedTournamentState = {
    tournamentId: currentState.tournamentId,
    tournamentStatus: nextActive.tournamentStatus,
    tournamentCountdown: null,
    seedRooms: nextActive.seedRooms.map((r) => ({ ...r })),
    bracket: nextActive.bracket.map((m) => ({
      ...m,
      homePlayers: m.homePlayers ? [...m.homePlayers] : undefined,
      awayPlayers: m.awayPlayers ? [...m.awayPlayers] : undefined,
    })),
    targetScore: nextActive.targetScore,
    roomCodesByMatchId: {},
    archivedTournaments: prunedArchives,
    visibility: nextActive.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: nextActive.eventMeta,
    tournamentCreated: true,
    tournamentLocked: nextActive.tournamentLocked,
    activeSlotId: nextActive.id,
    availableTournaments: buildPublicTournamentSummaries(remaining, nextActive.id),
    disconnectAllEpoch: Date.now(),
    disconnectAllReason: deleteReason,
    deletedSlotId: targetSlotId,
    updatedAt: Date.now(),
  };

  const nextBundle: StoredTournamentsBundle = {
    activeTournamentId: nextActive.id,
    slots: remaining,
  };
  persistTournamentsBundle(nextBundle);
  saveAndBroadcastTournamentState(nextState, tournamentId);
  return { ...nextBundle, nextState };
}
