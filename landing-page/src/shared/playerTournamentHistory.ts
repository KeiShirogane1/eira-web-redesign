export type PersonalHistoryGame = 'mazebot' | 'soccer';

export interface PersonalTournamentHistoryEntry {
  id: string; // e.g. `${game}:${tournamentId}`
  game: PersonalHistoryGame;
  tournamentId: string;
  shortCode?: string;
  eventName: string;
  playedAt: number;
  playerName: string;
  placement?: number | null;
  totalParticipants?: number | null;
  modeLabel: string; // e.g. "Easy · Open Spotlight" or "2v2 · Race to 5"
  resultSummary: string; // e.g. "Cleared 00:14.4" or "Time's Up · 2.40 m left" or "1st Place · 3W-0L"
  details?: Record<string, string | number | boolean | null>;
  standings?: Array<{
    rank: number;
    name: string;
    result: string;
    isMe?: boolean;
  }>;
}

export const PLAYER_HISTORY_STORAGE_KEY = 'erovoutika_player_personal_history_v1';
export const PLAYER_HISTORY_UPDATED_EVENT = 'erovoutika-player-history-updated';

const MAX_HISTORY_ENTRIES = 200;

function isValidGame(value: unknown): value is PersonalHistoryGame {
  return value === 'mazebot' || value === 'soccer';
}

function isValidEntry(raw: unknown): raw is PersonalTournamentHistoryEntry {
  if (!raw || typeof raw !== 'object') return false;
  const e = raw as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    e.id.trim().length > 0 &&
    isValidGame(e.game) &&
    typeof e.tournamentId === 'string' &&
    typeof e.eventName === 'string' &&
    typeof e.playedAt === 'number' &&
    Number.isFinite(e.playedAt) &&
    typeof e.playerName === 'string' &&
    typeof e.modeLabel === 'string' &&
    typeof e.resultSummary === 'string'
  );
}

function readAllEntries(): PersonalTournamentHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PLAYER_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidEntry)
      .sort((a, b) => b.playedAt - a.playedAt);
  } catch {
    return [];
  }
}

function writeAllEntries(entries: PersonalTournamentHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = [...entries]
      .sort((a, b) => b.playedAt - a.playedAt)
      .slice(0, MAX_HISTORY_ENTRIES);
    window.localStorage.setItem(PLAYER_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(PLAYER_HISTORY_UPDATED_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadPlayerTournamentHistory(
  game?: PersonalHistoryGame,
): PersonalTournamentHistoryEntry[] {
  const all = readAllEntries();
  if (!game) return all;
  return all.filter((entry) => entry.game === game);
}

export function savePlayerTournamentHistory(entry: PersonalTournamentHistoryEntry): void {
  if (!isValidEntry(entry)) return;
  const existing = readAllEntries();
  const next = existing.filter((item) => item.id !== entry.id);
  next.unshift({
    ...entry,
    eventName: entry.eventName.trim() || 'Tournament',
    playerName: entry.playerName.trim() || 'Player',
    modeLabel: entry.modeLabel.trim(),
    resultSummary: entry.resultSummary.trim(),
  });
  writeAllEntries(next);
}

export function deletePlayerTournamentHistoryEntry(id: string): void {
  const existing = readAllEntries();
  const next = existing.filter((item) => item.id !== id);
  if (next.length !== existing.length) {
    writeAllEntries(next);
  }
}

export function clearPlayerTournamentHistory(game?: PersonalHistoryGame): void {
  if (!game) {
    writeAllEntries([]);
    return;
  }
  const existing = readAllEntries();
  const next = existing.filter((item) => item.game !== game);
  writeAllEntries(next);
}

function defaultExportDateStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 100);
}

export function exportPlayerHistoryJson(
  entries: PersonalTournamentHistoryEntry[],
  filename?: string,
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    count: entries.length,
    entries,
  };
  const safeName = filename
    ? filename.endsWith('.json')
      ? filename
      : `${filename}.json`
    : `my-tournament-history-${defaultExportDateStamp()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerFileDownload(blob, safeName);
}

function csvEscape(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportPlayerHistoryCsv(
  entries: PersonalTournamentHistoryEntry[],
  filename?: string,
): void {
  const headers = [
    'Game',
    'Event Name',
    'Tournament ID',
    'Short Code',
    'Played At',
    'Player / Team',
    'Placement',
    'Total Participants',
    'Mode',
    'Result Summary',
    'Details',
    'Standings',
  ];

  const rows = entries.map((entry) => {
    const gameLabel = entry.game === 'soccer' ? 'E-Robot Soccer' : 'Ero-MazeBot';
    const playedIso = new Date(entry.playedAt).toISOString();
    const detailsText = entry.details
      ? Object.entries(entry.details)
          .filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join(' | ')
      : '';
    const standingsText = entry.standings?.length
      ? entry.standings
          .map((row) => `#${row.rank} ${row.name}${row.isMe ? ' (You)' : ''} - ${row.result}`)
          .join(' ; ')
      : '';

    return [
      csvEscape(gameLabel),
      csvEscape(entry.eventName),
      csvEscape(entry.tournamentId),
      csvEscape(entry.shortCode ?? ''),
      csvEscape(playedIso),
      csvEscape(entry.playerName),
      csvEscape(entry.placement ?? ''),
      csvEscape(entry.totalParticipants ?? ''),
      csvEscape(entry.modeLabel),
      csvEscape(entry.resultSummary),
      csvEscape(detailsText),
      csvEscape(standingsText),
    ].join(',');
  });

  const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\r\n')}`;
  const safeName = filename
    ? filename.endsWith('.csv')
      ? filename
      : `${filename}.csv`
    : `my-tournament-history-${defaultExportDateStamp()}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerFileDownload(blob, safeName);
}
