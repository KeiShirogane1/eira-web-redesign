import type { GameMode } from '../types';
import {
  computeTournamentLeaderboard,
  formatEventDate,
  formatScheduleWindow,
  type ArchivedTournamentRecord,
  type BracketMatch,
  type TournamentEventSchedule,
  type TournamentLeaderboardEntry,
} from './tournamentEngine';

export interface TournamentStandingRow extends TournamentLeaderboardEntry {
  played: number;
  points: number;
  winRatePct: number;
}

export interface TournamentMatchRow {
  roundTitle: string;
  label: string;
  formatLabel: string;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  winnerName: string;
  status: BracketMatch['status'];
}

export interface TournamentReportData {
  eventName: string;
  eventDateLabel: string;
  scheduleLabel: string;
  generatedAtLabel: string;
  championName: string;
  runnerUpName: string;
  totalTeams: number;
  matchesPlayed: number;
  totalMatches: number;
  totalGoals: number;
  standings: TournamentStandingRow[];
  matches: TournamentMatchRow[];
}

function formatModeShort(mode: GameMode): string {
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  return '1v1';
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugifyFileName(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'erovoutika-tournament';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function buildTournamentReportData(input: {
  eventMeta: TournamentEventSchedule;
  bracket: BracketMatch[];
  leaderboard?: TournamentLeaderboardEntry[];
  championName?: string | null;
  runnerUpName?: string | null;
}): TournamentReportData {
  const baseLeaderboard =
    input.leaderboard && input.leaderboard.length > 0
      ? input.leaderboard
      : computeTournamentLeaderboard(input.bracket);

  const standings: TournamentStandingRow[] = baseLeaderboard.map((entry) => {
    const played = entry.wins + entry.losses;
    const points = entry.wins * 3;
    const winRatePct = played > 0 ? Math.round((entry.wins / played) * 100) : 0;
    return {
      ...entry,
      played,
      points,
      winRatePct,
    };
  });

  const nonByeMatches = input.bracket.filter((m) => !m.isBye);
  const matches: TournamentMatchRow[] = nonByeMatches.map((m) => ({
    roundTitle: m.roundTitle,
    label: m.label,
    formatLabel: formatModeShort(m.mode),
    homeTeam: m.homeTeam,
    awayTeam: m.awayTeam,
    scoreHome: m.scoreHome,
    scoreAway: m.scoreAway,
    winnerName:
      m.winner === 'home' ? m.homeTeam : m.winner === 'away' ? m.awayTeam : '—',
    status: m.status,
  }));

  const matchesPlayed = nonByeMatches.filter(
    (m) => m.status === 'FINISHED' || m.scoreHome > 0 || m.scoreAway > 0,
  ).length;
  const totalGoals = nonByeMatches.reduce((sum, m) => sum + m.scoreHome + m.scoreAway, 0);

  const championName =
    (input.championName && input.championName.trim()) ||
    standings.find((s) => s.status === 'CHAMPION')?.teamName ||
    standings[0]?.teamName ||
    '—';
  const runnerUpName =
    (input.runnerUpName && input.runnerUpName.trim()) ||
    standings.find((s) => s.status === 'FINALIST')?.teamName ||
    standings[1]?.teamName ||
    '—';

  return {
    eventName: input.eventMeta.eventName || 'Tournament 1',
    eventDateLabel: formatEventDate(input.eventMeta.eventDate),
    scheduleLabel: formatScheduleWindow(input.eventMeta.startTime, input.eventMeta.endTime),
    generatedAtLabel: new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
    championName,
    runnerUpName,
    totalTeams: standings.length,
    matchesPlayed,
    totalMatches: nonByeMatches.length,
    totalGoals,
    standings,
    matches,
  };
}

export function buildReportFromArchive(record: ArchivedTournamentRecord): TournamentReportData {
  return buildTournamentReportData({
    eventMeta: {
      eventName: record.eventName || record.label,
      eventDate: record.eventDate || new Date(record.completedAt).toISOString().slice(0, 10),
      startTime: record.startTime || '09:00',
      endTime: record.endTime || '11:00',
    },
    bracket: record.matches,
    leaderboard: record.leaderboard,
    championName: record.championName,
    runnerUpName: record.runnerUpName,
  });
}

function buildPrintableReportHtml(report: TournamentReportData, forWordDoc: boolean): string {
  const standingsRows =
    report.standings.length === 0
      ? `<tr><td colspan="10" style="text-align:center;color:#64748b;padding:14px;">No team standings recorded.</td></tr>`
      : report.standings
          .map(
            (s) => `
          <tr>
            <td style="text-align:center;font-weight:700;">#${s.rank}</td>
            <td style="font-weight:700;color:#0f172a;">${escapeHtml(s.teamName)}</td>
            <td style="text-align:center;">${s.played}</td>
            <td style="text-align:center;color:#047857;font-weight:700;">${s.wins}</td>
            <td style="text-align:center;color:#b91c1c;">${s.losses}</td>
            <td style="text-align:center;font-weight:700;color:#b45309;">${s.points}</td>
            <td style="text-align:center;">${s.goalsFor}</td>
            <td style="text-align:center;">${s.goalsAgainst}</td>
            <td style="text-align:center;font-weight:700;color:${s.goalDiff >= 0 ? '#047857' : '#b91c1c'};">${s.goalDiff > 0 ? `+${s.goalDiff}` : s.goalDiff}</td>
            <td style="text-align:center;">${s.winRatePct}%</td>
            <td style="text-align:center;font-weight:700;">${escapeHtml(s.status)}</td>
          </tr>`,
          )
          .join('');

  const matchRows =
    report.matches.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:14px;">No matches recorded.</td></tr>`
      : report.matches
          .map(
            (m) => `
          <tr>
            <td>${escapeHtml(m.roundTitle)}</td>
            <td style="font-weight:600;">${escapeHtml(m.label)}</td>
            <td style="text-align:center;">${escapeHtml(m.formatLabel)}</td>
            <td>${escapeHtml(m.homeTeam)} vs ${escapeHtml(m.awayTeam)}</td>
            <td style="text-align:center;font-weight:700;">${m.scoreHome} - ${m.scoreAway}</td>
            <td style="font-weight:700;color:#047857;">${escapeHtml(m.winnerName)}</td>
          </tr>`,
          )
          .join('');

  const wordNs = forWordDoc
    ? `xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"`
    : '';

  return `<!DOCTYPE html>
<html ${wordNs}>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.eventName)} — Official Tournament Report</title>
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
      font-size: 17px;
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
    table.data tr:nth-child(even) td {
      background: #f8fafc;
    }
    .footer {
      margin-top: 22px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      font-size: 10.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Erovoutika · E-Robot Soccer Official Tournament Report</div>
      <h1>${escapeHtml(report.eventName)}</h1>
      <div class="meta">${escapeHtml(report.eventDateLabel)} · ${escapeHtml(report.scheduleLabel)}</div>
    </div>
    <div class="meta" style="text-align:right;">
      <div><strong>Generated:</strong> ${escapeHtml(report.generatedAtLabel)}</div>
      <div><strong>Scoring:</strong> Win = 3 PTS · Tiebreaker = GD / GF</div>
    </div>
  </div>

  <table class="kpi-table">
    <tr>
      <td class="kpi-cell">
        <div class="kpi-label">Champion</div>
        <div class="kpi-value" style="color:#b45309;">${escapeHtml(report.championName)}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Runner-Up</div>
        <div class="kpi-value">${escapeHtml(report.runnerUpName)}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Matches Played</div>
        <div class="kpi-value">${report.matchesPlayed} / ${report.totalMatches}</div>
      </td>
      <td class="kpi-cell">
        <div class="kpi-label">Total Goals Scored</div>
        <div class="kpi-value" style="color:#047857;">${report.totalGoals}</div>
      </td>
    </tr>
  </table>

  <h2>Official Standings &amp; Points</h2>
  <table class="data">
    <thead>
      <tr>
        <th style="text-align:center;">Rank</th>
        <th>Team / Player</th>
        <th style="text-align:center;">Played</th>
        <th style="text-align:center;">Wins</th>
        <th style="text-align:center;">Losses</th>
        <th style="text-align:center;">Points</th>
        <th style="text-align:center;">GF</th>
        <th style="text-align:center;">GA</th>
        <th style="text-align:center;">GD</th>
        <th style="text-align:center;">Win %</th>
        <th style="text-align:center;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${standingsRows}
    </tbody>
  </table>

  <h2>Match-by-Match Results</h2>
  <table class="data">
    <thead>
      <tr>
        <th>Round</th>
        <th>Match</th>
        <th style="text-align:center;">Format</th>
        <th>Matchup</th>
        <th style="text-align:center;">Score</th>
        <th>Winner</th>
      </tr>
    </thead>
    <tbody>
      ${matchRows}
    </tbody>
  </table>

  <div class="footer">
    <span>Erovoutika International Robotics Academy (EIRA) · Official Results Sheet</span>
    <span>Total Competitors: ${report.totalTeams} · Total Goals: ${report.totalGoals}</span>
  </div>
</body>
</html>`;
}

/**
 * Opens a clean, print-ready Official Tournament Report and invokes browser Save-as-PDF / Print.
 */
export function exportTournamentPdf(report: TournamentReportData): void {
  const html = buildPrintableReportHtml(report, false);
  const win = window.open('', '_blank', 'width=980,height=760');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      try {
        win.print();
      } catch {
        // ignore print dialog errors
      }
    }, 300);
    return;
  }
  // Fallback if popup blocked: download printable HTML
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFileName(report.eventName)}-official-report.html`);
}

/**
 * Downloads a real 2-sheet Microsoft Excel Workbook (.xls SpreadsheetML XML):
 * Sheet 1 = Official Standings (Rank, Team, Played, Wins, Losses, Points, GF, GA, GD, Win %, Status)
 * Sheet 2 = Match Results (Round, Match, Format, Home, Away, Home Score, Away Score, Winner, Status)
 */
export function exportTournamentExcel(report: TournamentReportData): void {
  const cell = (v: string | number, styleId?: string) => {
    const isNum = typeof v === 'number';
    const type = isNum ? 'Number' : 'String';
    const sAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
    const content = isNum ? String(v) : escapeXml(String(v));
    return `<Cell${sAttr}><Data ss:Type="${type}">${content}</Data></Cell>`;
  };

  const standingsRowsXml = report.standings
    .map(
      (s) =>
        `<Row>${cell(s.rank, 'num')}${cell(s.teamName, 'bold')}${cell(s.played, 'num')}${cell(s.wins, 'num')}${cell(s.losses, 'num')}${cell(s.points, 'pts')}${cell(s.goalsFor, 'num')}${cell(s.goalsAgainst, 'num')}${cell(s.goalDiff, 'num')}${cell(`${s.winRatePct}%`, 'center')}${cell(s.status, 'center')}</Row>`,
    )
    .join('');

  const matchRowsXml = report.matches
    .map(
      (m) =>
        `<Row>${cell(m.roundTitle)}${cell(m.label, 'bold')}${cell(m.formatLabel, 'center')}${cell(m.homeTeam)}${cell(m.awayTeam)}${cell(m.scoreHome, 'num')}${cell(m.scoreAway, 'num')}${cell(m.winnerName, 'bold')}${cell(m.status, 'center')}</Row>`,
    )
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="title"><Font ss:Bold="1" ss:Size="14" ss:Color="#0F172A"/></Style>
    <Style ss:ID="meta"><Font ss:Size="10" ss:Color="#475569"/></Style>
    <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="bold"><Font ss:Bold="1"/></Style>
    <Style ss:ID="num"><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="center"><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="pts"><Font ss:Bold="1" ss:Color="#B45309"/><Alignment ss:Horizontal="Center"/></Style>
  </Styles>
  <Worksheet ss:Name="Standings">
    <Table>
      <Column ss:Width="46"/><Column ss:Width="150"/><Column ss:Width="58"/><Column ss:Width="55"/><Column ss:Width="58"/><Column ss:Width="60"/><Column ss:Width="52"/><Column ss:Width="52"/><Column ss:Width="52"/><Column ss:Width="64"/><Column ss:Width="96"/>
      <Row>${cell(`EROVOUTIKA E-ROBOT SOCCER — ${report.eventName}`, 'title')}</Row>
      <Row>${cell(`Date: ${report.eventDateLabel} | Time: ${report.scheduleLabel} | Champion: ${report.championName} | Total Goals: ${report.totalGoals}`, 'meta')}</Row>
      <Row></Row>
      <Row>${cell('Rank', 'hdr')}${cell('Team / Player', 'hdr')}${cell('Played', 'hdr')}${cell('Wins', 'hdr')}${cell('Losses', 'hdr')}${cell('Points', 'hdr')}${cell('GF', 'hdr')}${cell('GA', 'hdr')}${cell('GD', 'hdr')}${cell('Win %', 'hdr')}${cell('Status', 'hdr')}</Row>
      ${standingsRowsXml}
      <Row></Row>
      <Row>${cell('TOTAL TEAMS', 'bold')}${cell(report.totalTeams, 'num')}${cell('MATCHES', 'bold')}${cell(`${report.matchesPlayed}/${report.totalMatches}`, 'center')}${cell('TOTAL GOALS', 'bold')}${cell(report.totalGoals, 'pts')}</Row>
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Match Results">
    <Table>
      <Column ss:Width="110"/><Column ss:Width="96"/><Column ss:Width="58"/><Column ss:Width="130"/><Column ss:Width="130"/><Column ss:Width="75"/><Column ss:Width="75"/><Column ss:Width="130"/><Column ss:Width="85"/>
      <Row>${cell(`${report.eventName} — Match-by-Match Results`, 'title')}</Row>
      <Row></Row>
      <Row>${cell('Round', 'hdr')}${cell('Match', 'hdr')}${cell('Format', 'hdr')}${cell('Home Team', 'hdr')}${cell('Away Team', 'hdr')}${cell('Home Score', 'hdr')}${cell('Away Score', 'hdr')}${cell('Winner', 'hdr')}${cell('Status', 'hdr')}</Row>
      ${matchRowsXml}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFileName(report.eventName)}-results.xls`);
}

/**
 * Downloads a formatted Word / Google Docs compatible document (.doc) with official standings & match log.
 */
export function exportTournamentDoc(report: TournamentReportData): void {
  const html = buildPrintableReportHtml(report, true);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFileName(report.eventName)}-results.doc`);
}
