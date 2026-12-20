import { TopPlayersReportResponseDto } from './dto/report-response.dto';

const FORMULA_PREFIX_REGEX = /^(?:[=+\-@\t\r]|\s+[=+\-@])/;

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes spreadsheet formula injection
 * for string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text = typeof value === 'number' ? String(value) : value;

  if (typeof value === 'string' && FORMULA_PREFIX_REGEX.test(text)) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

const TOP_PLAYERS_CSV_HEADER = [
  'rank',
  'userId',
  'username',
  'displayName',
  'totalPointsGained',
  'attemptsCount',
  'averageScore',
  'averageAccuracy',
  'bestScore',
  'lastSubmittedAt',
].join(',');

/**
 * Formats a TopPlayersReportResponseDto into RFC-4180 CSV text.
 */
export function formatTopPlayersCsv(report: TopPlayersReportResponseDto): string {
  const lines = [TOP_PLAYERS_CSV_HEADER];

  for (const entry of report.entries) {
    const row = [
      escapeCsvCell(entry.rank),
      escapeCsvCell(entry.userId),
      escapeCsvCell(entry.username),
      escapeCsvCell(entry.displayName),
      escapeCsvCell(entry.totalPointsGained),
      escapeCsvCell(entry.attemptsCount),
      escapeCsvCell(entry.averageScore),
      escapeCsvCell(entry.averageAccuracy),
      escapeCsvCell(entry.bestScore),
      escapeCsvCell(entry.lastSubmittedAt.toISOString()),
    ].join(',');
    lines.push(row);
  }

  return lines.join('\n');
}
