import type { GameMode } from '../types';
import {
  DEFAULT_TOURNAMENT_EVENT_META,
  DEFAULT_TOURNAMENT_VISIBILITY,
  defaultRaceTargetForMode,
  getDefaultTournamentEventMeta,
  getTodayIsoDate,
  isPlaceholderTeamName,
  loadSavedTournamentState,
  saveAndBroadcastTournamentState,
  type ArchivedTournamentRecord,
  type BracketMatch,
  type SavedTournamentState,
  type TournamentEventSchedule,
  type TournamentLeaderboardEntry,
  type TournamentVisibilitySettings,
} from './tournamentTypes';

export {
  DEFAULT_TOURNAMENT_EVENT_META,
  DEFAULT_TOURNAMENT_VISIBILITY,
  defaultRaceTargetForMode,
  getDefaultTournamentEventMeta,
  getTodayIsoDate,
  isPlaceholderTeamName,
  loadSavedTournamentState,
  saveAndBroadcastTournamentState,
  type ArchivedTournamentRecord,
  type BracketMatch,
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
  return !isPlaceholderTeamName(upper);
}

/**
 * Computes a sorted tournament leaderboard from bracket matches.
 * Sorting order: Champion -> Wins -> Finalist tiebreak -> Goal Diff -> Goals For -> Alphabetical.
 */
export function computeTournamentLeaderboard(
  matches: BracketMatch[],
  modeFilter?: GameMode | 'all',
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
      const isGrandFinal = m.nextMatchId === null;
      if (m.winner === 'home') {
        if (homeEntry) {
          homeEntry.wins += 1;
          if (isGrandFinal) homeEntry.isChampion = true;
        }
        if (awayEntry) {
          awayEntry.losses += 1;
          if (isGrandFinal) {
            awayEntry.isFinalist = true;
          } else {
            awayEntry.isEliminated = true;
          }
        }
      } else if (m.winner === 'away') {
        if (awayEntry) {
          awayEntry.wins += 1;
          if (isGrandFinal) awayEntry.isChampion = true;
        }
        if (homeEntry) {
          homeEntry.losses += 1;
          if (isGrandFinal) {
            homeEntry.isFinalist = true;
          } else {
            homeEntry.isEliminated = true;
          }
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
    status: s.isChampion
      ? 'CHAMPION'
      : s.isFinalist
        ? 'FINALIST'
        : s.isEliminated
          ? 'ELIMINATED'
          : 'ACTIVE',
  }));

  list.sort((a, b) => {
    const aChamp = a.status === 'CHAMPION' ? 1 : 0;
    const bChamp = b.status === 'CHAMPION' ? 1 : 0;
    if (aChamp !== bChamp) return bChamp - aChamp;
    if (a.wins !== b.wins) return b.wins - a.wins;
    const aFinal = a.status === 'FINALIST' ? 1 : 0;
    const bFinal = b.status === 'FINALIST' ? 1 : 0;
    if (aFinal !== bFinal) return bFinal - aFinal;
    if (a.goalDiff !== b.goalDiff) return b.goalDiff - a.goalDiff;
    if (a.goalsFor !== b.goalsFor) return b.goalsFor - a.goalsFor;
    if (a.losses !== b.losses) return a.losses - b.losses;
    return a.teamName.localeCompare(b.teamName);
  });

  return list.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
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
): SavedTournamentState {
  const grandFinal = state.bracket.find(
    (m) => m.nextMatchId === null && m.status === 'FINISHED' && m.winner !== null && !m.isBye,
  );
  if (!grandFinal || !grandFinal.winner) return state;

  const championName =
    grandFinal.winner === 'home' ? grandFinal.homeTeam : grandFinal.awayTeam;
  const runnerUpName =
    grandFinal.winner === 'home' ? grandFinal.awayTeam : grandFinal.homeTeam;

  if (!isRealCompetitor(championName)) return state;

  const existing = Array.isArray(state.archivedTournaments) ? state.archivedTournaments : [];
  const currentSig = buildArchiveSignature(state.bracket);
  const alreadyArchived = existing.some(
    (rec) => buildArchiveSignature(rec.matches) === currentSig,
  );
  if (alreadyArchived) return state;

  const leaderboard = computeTournamentLeaderboard(state.bracket);
  const completedAt = Date.now();
  const nextNumber = existing.length + 1;
  const meta = state.eventMeta ?? getDefaultTournamentEventMeta();
  const eventName = meta.eventName?.trim() || `Tournament ${nextNumber}`;
  const eventDate = meta.eventDate?.trim() || getTodayIsoDate();
  const startTime = meta.startTime?.trim() || '09:00';
  const endTime = meta.endTime?.trim() || '11:00';
  const label =
    customLabel?.trim() ||
    `${eventName} · ${formatModeTitle(grandFinal.mode)}`;

  const record: ArchivedTournamentRecord = {
    id: `tourney-${completedAt}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    eventName,
    eventDate,
    startTime,
    endTime,
    completedAt,
    format: grandFinal.mode,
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
