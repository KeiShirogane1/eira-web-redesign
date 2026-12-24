export type PersonalHistoryGame = 'mazebot' | 'soccer' | 'sumo';

export interface PersonalHistoryBracketNode {
  id: string;
  roundIndex: number;
  roundTitle: string;
  label: string;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  isBye?: boolean;
  status: string;
  winner: 'home' | 'away' | null;
  isPlacementMatch?: boolean;
  placementTitle?: string;
}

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
  bracket?: PersonalHistoryBracketNode[];
}

export const PLAYER_HISTORY_STORAGE_KEY = 'erovoutika_player_personal_history_v1';
export const PLAYER_HISTORY_UPDATED_EVENT = 'erovoutika-player-history-updated';

const MAX_HISTORY_ENTRIES = 200;

function isValidGame(value: unknown): value is PersonalHistoryGame {
  return value === 'mazebot' || value === 'soccer' || value === 'sumo';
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

function normalizeHistoryToken(raw?: string | null): string {
  return (raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function normalizeHistoryName(raw?: string | null): string {
  return (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface PlayerJoinedTournamentTarget {
  id?: string | null;
  tournamentId?: string | null;
  shortCode?: string | null;
  eventName?: string | null;
}

export function findPlayerHistoryEntryForTournament(
  game: PersonalHistoryGame,
  target: PlayerJoinedTournamentTarget,
  entries?: PersonalTournamentHistoryEntry[],
): PersonalTournamentHistoryEntry | null {
  const pool = entries ?? readAllEntries();
  const idTok = normalizeHistoryToken(target.id);
  const tidTok = normalizeHistoryToken(target.tournamentId);
  const shortTok = normalizeHistoryToken(target.shortCode);
  const nameNorm = normalizeHistoryName(target.eventName);

  const matchEntry = (entry: PersonalTournamentHistoryEntry, strictIdOnly: boolean): boolean => {
    const hTid = normalizeHistoryToken(entry.tournamentId);
    const hShort = normalizeHistoryToken(entry.shortCode);
    const hName = normalizeHistoryName(entry.eventName);

    if (hTid && ((idTok && hTid === idTok) || (tidTok && hTid === tidTok))) {
      return true;
    }
    if (
      hShort &&
      ((shortTok && hShort === shortTok) ||
        (idTok && hShort === idTok) ||
        (tidTok && hShort === tidTok))
    ) {
      return true;
    }
    if (!strictIdOnly && nameNorm && hName && hName === nameNorm) {
      return true;
    }
    return false;
  };

  for (const entry of pool) {
    if (entry.game === game && matchEntry(entry, false)) {
      return entry;
    }
  }
  // Backward compatibility: older Sumo records saved before 'sumo' game tag existed
  if (game === 'sumo') {
    for (const entry of pool) {
      if (entry.game === 'soccer' && matchEntry(entry, true)) {
        return entry;
      }
    }
  }
  return null;
}

export function hasPlayerJoinedTournament(
  game: PersonalHistoryGame,
  target: PlayerJoinedTournamentTarget,
  entries?: PersonalTournamentHistoryEntry[],
): boolean {
  return findPlayerHistoryEntryForTournament(game, target, entries) !== null;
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
    const gameLabel =
      entry.game === 'soccer'
        ? 'E-Robot Soccer'
        : entry.game === 'sumo'
          ? 'E-Sumo'
          : 'Ero-MazeBot';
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

function escapePdfHtml(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ordinalRank(n: number): string {
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 13) return `${n}th`;
  const m10 = n % 10;
  if (m10 === 1) return `${n}st`;
  if (m10 === 2) return `${n}nd`;
  if (m10 === 3) return `${n}rd`;
  return `${n}th`;
}

/**
 * Opens an Erovoutika-branded printable PDF report using the exact same official
 * layout & palette as E-Robot Soccer's Official Tournament Report.
 */
export function exportPlayerHistoryPdf(entry: PersonalTournamentHistoryEntry): void {
  if (typeof window === 'undefined') return;
  const gameTitle =
    entry.game === 'mazebot'
      ? 'Ero-MazeBot Arena'
      : entry.game === 'sumo'
        ? 'E-Sumo Arena'
        : 'E-Robot Soccer Arena';
  const playedStr = new Date(entry.playedAt).toLocaleString();
  const generatedStr = new Date().toLocaleString();
  const placementText =
    typeof entry.placement === 'number' && entry.placement > 0
      ? entry.totalParticipants && entry.totalParticipants > 0
        ? `${ordinalRank(entry.placement)} / ${entry.totalParticipants}`
        : ordinalRank(entry.placement)
      : '—';

  const standings = Array.isArray(entry.standings) ? entry.standings : [];
  const standingsRows =
    standings.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:14px;">No standings recorded for this tournament.</td></tr>`
      : standings
          .map((s) => {
            const isGold = s.rank === 1;
            const isSilver = s.rank === 2;
            const isBronze = s.rank === 3;
            const rowBg = s.isMe
              ? 'background:#ecfeff;border-left:5px solid #0891b2;'
              : isGold
                ? 'background:#fffbeb;border-left:5px solid #d97706;'
                : isSilver
                  ? 'background:#f8fafc;border-left:5px solid #64748b;'
                  : isBronze
                    ? 'background:#fff7ed;border-left:5px solid #ea580c;'
                    : '';
            const rankColor = isGold
              ? '#b45309'
              : isSilver
                ? '#475569'
                : isBronze
                  ? '#c2410c'
                  : '#0f172a';
            const statusLabel = isGold ? 'CHAMPION' : `${ordinalRank(s.rank)} PLACE`;
            return `
              <tr style="${rowBg}">
                <td style="text-align:center;font-weight:800;color:${rankColor};">#${s.rank}</td>
                <td style="font-weight:700;color:#0f172a;">
                  ${escapePdfHtml(s.name)}${s.isMe ? ' <span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;background:#0891b2;color:#ffffff;font-size:9px;font-weight:800;letter-spacing:0.06em;">YOU</span>' : ''}
                </td>
                <td style="font-weight:700;color:#047857;">${escapePdfHtml(s.result)}</td>
                <td style="text-align:center;font-weight:800;color:${rankColor};">${escapePdfHtml(statusLabel)}</td>
              </tr>`;
          })
          .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapePdfHtml(entry.eventName)} — Official Tournament Report</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 24px;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.45;
    }
    .header {
      border-bottom: 3px solid #d94a10;
      padding-bottom: 14px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .brand {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #d94a10;
    }
    h1 {
      margin: 4px 0 2px 0;
      font-size: 24px;
      font-weight: 800;
      color: #0f172a;
    }
    .meta {
      color: #475569;
      font-size: 12px;
    }
    .kpi-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 8px 0;
      margin: 0 -8px 20px -8px;
    }
    .kpi-cell {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 12px;
      width: 25%;
      vertical-align: top;
    }
    .kpi-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
    }
    .kpi-value {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 3px;
    }
    h2 {
      font-size: 14px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #0f172a;
      margin: 20px 0 8px 0;
      border-left: 4px solid #f59e0b;
      padding-left: 8px;
    }
    table.data {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 11.5px;
    }
    table.data th {
      background: #0f172a;
      color: #ffffff;
      font-weight: 700;
      text-align: left;
      padding: 7px 8px;
      border: 1px solid #0f172a;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    table.data td {
      padding: 6px 8px;
      border: 1px solid #cbd5e1;
    }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
      font-size: 10.5px;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">EROVOUTIKA · ${escapePdfHtml(gameTitle)} · OFFICIAL TOURNAMENT REPORT</div>
      <h1>${escapePdfHtml(entry.eventName)}</h1>
      <div class="meta">Played ${escapePdfHtml(playedStr)}${entry.shortCode ? ` · Code ${escapePdfHtml(entry.shortCode)}` : ''}</div>
    </div>
    <div class="meta" style="text-align:right;">Generated ${escapePdfHtml(generatedStr)}</div>
  </div>

  <table class="kpi-table">
    <tr>
      <td class="kpi-cell">
        <div class="kpi-label">Placement</div>
        <div class="kpi-value" style="color:#b45309;">${escapePdfHtml(placementText)}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Result</div>
        <div class="kpi-value" style="color:#047857;">${escapePdfHtml(entry.resultSummary)}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Player / Team</div>
        <div class="kpi-value">${escapePdfHtml(entry.playerName)}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Mode</div>
        <div class="kpi-value">${escapePdfHtml(entry.modeLabel)}</div>
      </td>
    </tr>
  </table>

  <h2>Official Standings (${standings.length})</h2>
  <table class="data">
    <thead>
      <tr>
        <th style="width:48px;text-align:center;">#</th>
        <th>Player / Team</th>
        <th>Result</th>
        <th style="width:120px;text-align:center;">Status</th>
      </tr>
    </thead>
    <tbody>${standingsRows}</tbody>
  </table>

  <div class="footer">
    <span>Erovoutika Virtual Arena · Personal Tournament Record</span>
    <span>${escapePdfHtml(entry.eventName)}</span>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=960,height=780');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
