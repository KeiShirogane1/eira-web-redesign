import type { GameMode } from '../types';
import {
  computeTournamentLeaderboard,
  DEFAULT_TOP_PLACERS,
  formatEventDate,
  formatScheduleWindow,
  getPlacementVisualStyle,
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

export interface TournamentBracketCard {
  id: string;
  roundIndex: number;
  roundTitle: string;
  label: string;
  formatLabel: string;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  winner: 'home' | 'away' | null;
  status: BracketMatch['status'];
  nextMatchId: string | null;
  nextSide: 'home' | 'away' | null;
}

export interface TournamentBracketRound {
  roundIndex: number;
  roundTitle: string;
  matches: TournamentBracketCard[];
}

export interface TournamentReportData {
  eventName: string;
  eventDateLabel: string;
  scheduleLabel: string;
  generatedAtLabel: string;
  championName: string;
  runnerUpName: string;
  topPlacersCount: number;
  totalTeams: number;
  matchesPlayed: number;
  totalMatches: number;
  totalGoals: number;
  standings: TournamentStandingRow[];
  matches: TournamentMatchRow[];
  bracketRounds: TournamentBracketRound[];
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
  topPlacersCount?: number;
}): TournamentReportData {
  const topPlacersCount = Math.max(2, Math.min(32, input.topPlacersCount ?? DEFAULT_TOP_PLACERS));
  const baseLeaderboard =
    input.leaderboard && input.leaderboard.length > 0
      ? input.leaderboard
      : computeTournamentLeaderboard(input.bracket, undefined, topPlacersCount);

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

  // Group non-BYE matches by roundIndex for the end-page visual bracket
  const roundsMap = new Map<number, TournamentBracketRound>();
  for (const m of nonByeMatches) {
    let bucket = roundsMap.get(m.roundIndex);
    if (!bucket) {
      bucket = {
        roundIndex: m.roundIndex,
        roundTitle: m.roundTitle,
        matches: [],
      };
      roundsMap.set(m.roundIndex, bucket);
    }
    bucket.matches.push({
      id: m.id,
      roundIndex: m.roundIndex,
      roundTitle: m.roundTitle,
      label: m.label,
      formatLabel: formatModeShort(m.mode),
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      scoreHome: m.scoreHome,
      scoreAway: m.scoreAway,
      winner: m.winner,
      status: m.status,
      nextMatchId: m.nextMatchId,
      nextSide: m.nextSide,
    });
  }
  const bracketRounds = Array.from(roundsMap.values()).sort(
    (a, b) => a.roundIndex - b.roundIndex,
  );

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
    topPlacersCount,
    totalTeams: standings.length,
    matchesPlayed,
    totalMatches: nonByeMatches.length,
    totalGoals,
    standings,
    matches,
    bracketRounds,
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
    topPlacersCount: record.topPlacersCount,
  });
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function buildSvgBracketMarkup(report: TournamentReportData): string {
  const rounds = report.bracketRounds;
  if (rounds.length === 0) {
    return `<div style="padding:24px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:8px;">No bracket matches recorded.</div>`;
  }

  const cardW = 196;
  const cardH = 74;
  const colGap = 44;
  const padX = 16;
  const headerH = 32;
  const slotGapY = 20;
  const maxFirstRound = Math.max(...rounds.map((r) => r.matches.length), 1);
  const basePitchH = cardH + slotGapY;
  const totalHeight = headerH + maxFirstRound * basePitchH + 24;
  const showChampionCard = report.championName && report.championName !== '—';
  const champColW = showChampionCard ? 168 : 0;
  const totalWidth =
    padX * 2 +
    rounds.length * cardW +
    Math.max(0, rounds.length - 1) * colGap +
    (showChampionCard ? colGap + champColW : 0);

  // Compute (x, y) center-left coordinates for every match card
  const positions = new Map<
    string,
    { x: number; y: number; cxRight: number; cyMid: number; cxLeft: number }
  >();

  rounds.forEach((round, rIdx) => {
    const x = padX + rIdx * (cardW + colGap);
    const count = Math.max(round.matches.length, 1);
    const colAreaH = totalHeight - headerH - 16;
    const stepY = colAreaH / count;

    round.matches.forEach((m, mIdx) => {
      const cy = headerH + stepY * (mIdx + 0.5);
      const y = cy - cardH / 2;
      positions.set(m.id, {
        x,
        y,
        cxLeft: x,
        cxRight: x + cardW,
        cyMid: cy,
      });
    });
  });

  const parts: string[] = [];

  // Round headers
  rounds.forEach((round, rIdx) => {
    const x = padX + rIdx * (cardW + colGap);
    const isFinal = rIdx === rounds.length - 1;
    parts.push(
      `<text x="${x + cardW / 2}" y="19" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="0.8" fill="${isFinal ? '#b45309' : '#334155'}">${escapeXml(round.roundTitle.toUpperCase())}</text>`,
    );
  });

  if (showChampionCard) {
    const champX = padX + rounds.length * (cardW + colGap);
    parts.push(
      `<text x="${champX + champColW / 2}" y="19" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="0.8" fill="#b45309">CHAMPION</text>`,
    );
  }

  // Orthogonal connector lines between rounds
  rounds.forEach((round) => {
    round.matches.forEach((m) => {
      if (!m.nextMatchId) return;
      const from = positions.get(m.id);
      const to = positions.get(m.nextMatchId);
      if (!from || !to) return;
      const midX = (from.cxRight + to.cxLeft) / 2;
      const stroke = m.winner ? '#047857' : '#94a3b8';
      const strokeW = m.winner ? 2.2 : 1.5;
      parts.push(
        `<path d="M ${from.cxRight} ${from.cyMid} H ${midX} V ${to.cyMid} H ${to.cxLeft}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    });
  });

  // Connector from Grand Final to Champion card
  if (showChampionCard) {
    const lastRound = rounds[rounds.length - 1];
    const finalMatch = lastRound.matches[0];
    const finalPos = finalMatch ? positions.get(finalMatch.id) : null;
    if (finalPos) {
      const champX = padX + rounds.length * (cardW + colGap);
      const champY = finalPos.cyMid - 32;
      parts.push(
        `<line x1="${finalPos.cxRight}" y1="${finalPos.cyMid}" x2="${champX}" y2="${finalPos.cyMid}" stroke="#d97706" stroke-width="2.4" stroke-linecap="round" />`,
      );
      parts.push(`
        <g>
          <rect x="${champX}" y="${champY}" width="${champColW}" height="64" rx="8" fill="#fffbeb" stroke="#d97706" stroke-width="2" />
          <text x="${champX + champColW / 2}" y="${champY + 22}" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="0.9" fill="#b45309">OFFICIAL CHAMPION</text>
          <text x="${champX + champColW / 2}" y="${champY + 44}" text-anchor="middle" font-size="14" font-weight="800" fill="#0f172a">${escapeXml(truncateText(report.championName, 16))}</text>
        </g>
      `);
    }
  }

  // Match cards
  rounds.forEach((round) => {
    round.matches.forEach((m) => {
      const pos = positions.get(m.id);
      if (!pos) return;
      const { x, y } = pos;
      const homeWon = m.winner === 'home';
      const awayWon = m.winner === 'away';
      const borderCol = m.winner ? '#0f172a' : '#cbd5e1';

      parts.push(`
        <g>
          <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="7" fill="#ffffff" stroke="${borderCol}" stroke-width="1.4" />
          <rect x="${x}" y="${y}" width="${cardW}" height="20" rx="7" fill="#0f172a" />
          <rect x="${x}" y="${y + 13}" width="${cardW}" height="7" fill="#0f172a" />
          <text x="${x + 8}" y="${y + 13.5}" font-size="9.5" font-weight="700" fill="#f8fafc">${escapeXml(truncateText(m.label, 18))}</text>
          <text x="${x + cardW - 8}" y="${y + 13.5}" text-anchor="end" font-size="9" font-weight="700" fill="#fbbf24">${escapeXml(m.formatLabel)}</text>

          <rect x="${x + 1}" y="${y + 21}" width="${cardW - 2}" height="26" fill="${homeWon ? '#ecfdf5' : '#ffffff'}" />
          <text x="${x + 9}" y="${y + 38}" font-size="11" font-weight="${homeWon ? '800' : '600'}" fill="${homeWon ? '#047857' : '#0f172a'}">${escapeXml(truncateText(m.homeTeam, 18))}</text>
          <text x="${x + cardW - 10}" y="${y + 38}" text-anchor="end" font-size="12" font-weight="800" fill="${homeWon ? '#047857' : '#475569'}">${m.scoreHome}</text>

          <line x1="${x + 1}" y1="${y + 47}" x2="${x + cardW - 1}" y2="${y + 47}" stroke="#e2e8f0" stroke-width="1" />

          <rect x="${x + 1}" y="${y + 48}" width="${cardW - 2}" height="25" rx="6" fill="${awayWon ? '#ecfdf5' : '#ffffff'}" />
          <text x="${x + 9}" y="${y + 64}" font-size="11" font-weight="${awayWon ? '800' : '600'}" fill="${awayWon ? '#047857' : '#0f172a'}">${escapeXml(truncateText(m.awayTeam, 18))}</text>
          <text x="${x + cardW - 10}" y="${y + 64}" text-anchor="end" font-size="12" font-weight="800" fill="${awayWon ? '#047857' : '#475569'}">${m.scoreAway}</text>
        </g>
      `);
    });
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" style="width:100%;height:auto;max-height:760px;display:block;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">${parts.join('')}</svg>`;
}

function buildWordBracketMarkup(report: TournamentReportData): string {
  const rounds = report.bracketRounds;
  if (rounds.length === 0) {
    return `<p style="color:#64748b;">No bracket matches recorded.</p>`;
  }

  const headerCells = rounds
    .map(
      (r) =>
        `<th style="background:#0f172a;color:#ffffff;padding:7px 8px;border:1px solid #0f172a;text-align:center;font-size:10.5px;text-transform:uppercase;">${escapeHtml(r.roundTitle)}</th>`,
    )
    .join('');

  const bodyCells = rounds
    .map((r) => {
      const cards = r.matches
        .map((m) => {
          const homeStyle =
            m.winner === 'home'
              ? 'background:#ecfdf5;color:#047857;font-weight:700;'
              : 'background:#ffffff;color:#0f172a;';
          const awayStyle =
            m.winner === 'away'
              ? 'background:#ecfdf5;color:#047857;font-weight:700;'
              : 'background:#ffffff;color:#0f172a;';
          return `
            <table style="width:100%;border-collapse:collapse;margin-bottom:10px;border:1px solid #94a3b8;font-size:11px;">
              <tr>
                <td colspan="2" style="background:#0f172a;color:#ffffff;padding:4px 6px;font-weight:700;font-size:10px;">
                  ${escapeHtml(m.label)} (${escapeHtml(m.formatLabel)})
                </td>
              </tr>
              <tr>
                <td style="padding:5px 6px;border-bottom:1px solid #e2e8f0;${homeStyle}">${escapeHtml(m.homeTeam)}</td>
                <td style="padding:5px 6px;border-bottom:1px solid #e2e8f0;text-align:right;width:28px;${homeStyle}">${m.scoreHome}</td>
              </tr>
              <tr>
                <td style="padding:5px 6px;${awayStyle}">${escapeHtml(m.awayTeam)}</td>
                <td style="padding:5px 6px;text-align:right;width:28px;${awayStyle}">${m.scoreAway}</td>
              </tr>
            </table>`;
        })
        .join('');
      return `<td style="vertical-align:middle;padding:8px;border:1px solid #cbd5e1;background:#f8fafc;">${cards}</td>`;
    })
    .join('');

  return `
    <table style="width:100%;border-collapse:collapse;margin-top:8px;">
      <thead>
        <tr>
          ${headerCells}
          <th style="background:#b45309;color:#ffffff;padding:7px 8px;border:1px solid #b45309;text-align:center;font-size:10.5px;text-transform:uppercase;">Champion</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          ${bodyCells}
          <td style="vertical-align:middle;text-align:center;padding:12px;border:1px solid #d97706;background:#fffbeb;">
            <div style="font-size:10px;font-weight:800;color:#b45309;text-transform:uppercase;">Official Champion</div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;margin-top:4px;">${escapeHtml(report.championName)}</div>
          </td>
        </tr>
      </tbody>
    </table>`;
}

function buildPrintableReportHtml(report: TournamentReportData, forWordDoc: boolean): string {
  const standingsRows =
    report.standings.length === 0
      ? `<tr><td colspan="10" style="text-align:center;color:#64748b;padding:14px;">No team standings recorded.</td></tr>`
      : report.standings
          .map((s) => {
            const pStyle = getPlacementVisualStyle(s.rank, report.topPlacersCount);
            const isPlacer = s.rank <= report.topPlacersCount;
            const rowStyle = isPlacer
              ? `style="border-left:5px solid ${pStyle.hexBorder};background:${pStyle.hexBg};"`
              : '';
            const statusText =
              isPlacer && s.placementLabel ? s.placementLabel : s.status;
            return `
          <tr ${rowStyle}>
            <td style="text-align:center;font-weight:800;color:${pStyle.hexText};">#${s.rank}</td>
            <td style="font-weight:700;color:#0f172a;">${escapeHtml(s.teamName)}</td>
            <td style="text-align:center;">${s.played}</td>
            <td style="text-align:center;color:#047857;font-weight:700;">${s.wins}</td>
            <td style="text-align:center;color:#b91c1c;">${s.losses}</td>
            <td style="text-align:center;font-weight:700;color:#b45309;">${s.points}</td>
            <td style="text-align:center;">${s.goalsFor}</td>
            <td style="text-align:center;">${s.goalsAgainst}</td>
            <td style="text-align:center;font-weight:700;color:${s.goalDiff >= 0 ? '#047857' : '#b91c1c'};">${s.goalDiff > 0 ? `+${s.goalDiff}` : s.goalDiff}</td>
            <td style="text-align:center;">${s.winRatePct}%</td>
            <td style="text-align:center;font-weight:800;color:${pStyle.hexText};">${escapeHtml(statusText)}</td>
          </tr>`;
          })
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
    .legend-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 12px;
      margin: -4px 0 16px 0;
      font-size: 10.5px;
      color: #334155;
      line-height: 1.6;
    }
    .legend-box strong {
      color: #0f172a;
    }
    .legend-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #b45309;
      margin-bottom: 3px;
    }
    .bracket-page {
      page-break-before: always;
      break-before: page;
      padding-top: 4px;
    }
    .bracket-frame {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 14px;
      margin-top: 10px;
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

  <div class="legend-box">
    <div class="legend-title">Standings Column Guide</div>
    <strong>PTS / Points</strong> = Tournament Points (Win = 3 pts) &nbsp;·&nbsp;
    <strong>GF</strong> = Goals For (Total goals scored) &nbsp;·&nbsp;
    <strong>GA</strong> = Goals Against (Total goals conceded) &nbsp;·&nbsp;
    <strong>GD</strong> = Goal Difference (GF &minus; GA) &nbsp;·&nbsp;
    <strong>WIN %</strong> = Win Percentage (Wins &divide; Played)
  </div>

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

  <div class="bracket-page">
    <div class="header">
      <div>
        <div class="brand">Erovoutika · Official Tournament Bracket</div>
        <h1>${escapeHtml(report.eventName)}</h1>
        <div class="meta">${escapeHtml(report.eventDateLabel)} · ${escapeHtml(report.scheduleLabel)}</div>
      </div>
      <div class="meta" style="text-align:right;">
        <div><strong>Champion:</strong> ${escapeHtml(report.championName)}</div>
        <div><strong>Runner-Up:</strong> ${escapeHtml(report.runnerUpName)}</div>
      </div>
    </div>

    <h2>Tournament Bracket Tree</h2>
    <div class="bracket-frame">
      ${forWordDoc ? buildWordBracketMarkup(report) : buildSvgBracketMarkup(report)}
    </div>

    <div class="footer">
      <span>Erovoutika International Robotics Academy (EIRA) · Official Bracket Sheet</span>
      <span>Matches Played: ${report.matchesPlayed} / ${report.totalMatches} · Champion: ${escapeHtml(report.championName)}</span>
    </div>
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

  const bracketRowsXml = report.bracketRounds
    .flatMap((round) =>
      round.matches.map(
        (m) =>
          `<Row>${cell(round.roundTitle, 'bold')}${cell(m.label)}${cell(m.formatLabel, 'center')}${cell(m.homeTeam, m.winner === 'home' ? 'pts' : undefined)}${cell(m.scoreHome, 'num')}${cell('vs', 'center')}${cell(m.scoreAway, 'num')}${cell(m.awayTeam, m.winner === 'away' ? 'pts' : undefined)}${cell(m.winner === 'home' ? m.homeTeam : m.winner === 'away' ? m.awayTeam : 'TBD', 'bold')}</Row>`,
      ),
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
      <Row></Row>
      <Row>${cell('COLUMN GUIDE', 'bold')}${cell('PTS = Points (Win = 3 pts) | GF = Goals For (Scored) | GA = Goals Against (Conceded) | GD = Goal Difference (GF - GA) | Win % = Wins / Played', 'meta')}</Row>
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
  <Worksheet ss:Name="Tournament Bracket">
    <Table>
      <Column ss:Width="115"/><Column ss:Width="95"/><Column ss:Width="55"/><Column ss:Width="135"/><Column ss:Width="55"/><Column ss:Width="34"/><Column ss:Width="55"/><Column ss:Width="135"/><Column ss:Width="135"/>
      <Row>${cell(`${report.eventName} — Official Tournament Bracket`, 'title')}</Row>
      <Row>${cell(`Champion: ${report.championName} | Runner-Up: ${report.runnerUpName}`, 'meta')}</Row>
      <Row></Row>
      <Row>${cell('Round', 'hdr')}${cell('Match', 'hdr')}${cell('Format', 'hdr')}${cell('Home Team', 'hdr')}${cell('Score', 'hdr')}${cell('vs', 'hdr')}${cell('Score', 'hdr')}${cell('Away Team', 'hdr')}${cell('Advancing Winner', 'hdr')}</Row>
      ${bracketRowsXml}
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
