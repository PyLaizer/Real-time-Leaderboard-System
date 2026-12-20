import { escapeCsvCell, formatTopPlayersCsv } from './csv.util';
import { TopPlayersReportResponseDto } from './dto/report-response.dto';

describe('csv.util', () => {
  describe('escapeCsvCell', () => {
    it('returns empty string for null or undefined', () => {
      expect(escapeCsvCell(null)).toBe('');
      expect(escapeCsvCell(undefined)).toBe('');
    });

    it('preserves numeric values without formula-prefix quoting', () => {
      expect(escapeCsvCell(0)).toBe('0');
      expect(escapeCsvCell(345.67)).toBe('345.67');
      expect(escapeCsvCell(-42)).toBe('-42');
    });

    it('neutralizes spreadsheet formula-injection prefixes on string values', () => {
      expect(escapeCsvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
      expect(escapeCsvCell('+1+1')).toBe("'+1+1");
      expect(escapeCsvCell('-cmd| /C calc')).toBe("'-cmd| /C calc");
      expect(escapeCsvCell('@evil()')).toBe("'@evil()");
      expect(escapeCsvCell('\t123')).toBe("'\t123");
      expect(escapeCsvCell('\r=1')).toBe('"\'\r=1"');
      expect(escapeCsvCell(' =SUM(A1:A10)')).toBe("' =SUM(A1:A10)");
    });

    it('applies RFC-4180 quoting for commas, double quotes, and newlines', () => {
      expect(escapeCsvCell('Ada, Lovelace')).toBe('"Ada, Lovelace"');
      expect(escapeCsvCell('The "Coder"')).toBe('"The ""Coder"""');
      expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
      expect(escapeCsvCell('=HYPERLINK("http://evil.com","click")')).toBe(
        '"\'=HYPERLINK(""http://evil.com"",""click"")"',
      );
    });
  });

  describe('formatTopPlayersCsv', () => {
    it('formats header and rows cleanly', () => {
      const report: TopPlayersReportResponseDto = {
        from: '2026-06-09',
        to: '2026-06-15',
        topicSlug: null,
        limit: 10,
        entries: [
          {
            rank: 1,
            userId: 'u-1',
            username: 'ada',
            displayName: 'Ada, "First" Lovelace',
            totalPointsGained: 680,
            attemptsCount: 3,
            averageScore: 295.33,
            averageAccuracy: 91.67,
            bestScore: 350,
            lastSubmittedAt: new Date('2026-06-15T14:30:00.000Z'),
          },
        ],
      };

      const csv = formatTopPlayersCsv(report);
      const lines = csv.split('\n');

      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe(
        'rank,userId,username,displayName,totalPointsGained,attemptsCount,averageScore,averageAccuracy,bestScore,lastSubmittedAt',
      );
      expect(lines[1]).toBe(
        '1,u-1,ada,"Ada, ""First"" Lovelace",680,3,295.33,91.67,350,2026-06-15T14:30:00.000Z',
      );
    });
  });
});
