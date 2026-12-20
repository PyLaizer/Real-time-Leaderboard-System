import {
  ATOMIC_LEADERBOARD_INCR_LUA,
  buildLeaderboardKeys,
  computeTieBreakerFraction,
  EPOCH_END_SEC,
  EPOCH_START_SEC,
  extractIntegerScore,
  formatDateKey,
  formatIsoWeekKey,
  formatMonthKey,
} from './leaderboard-score.util';

describe('leaderboard-score.util', () => {
  describe('formatDateKey', () => {
    it('formats UTC date as YYYY-MM-DD', () => {
      expect(formatDateKey(new Date('2026-03-05T23:59:59Z'))).toBe('2026-03-05');
      expect(formatDateKey(new Date('2026-12-31T00:00:00Z'))).toBe('2026-12-31');
    });
  });

  describe('formatIsoWeekKey', () => {
    it('formats standard dates into ISO-8601 week keys', () => {
      expect(formatIsoWeekKey(new Date('2026-01-05T12:00:00Z'))).toBe('2026-W02');
      expect(formatIsoWeekKey(new Date('2026-06-15T00:00:00Z'))).toBe('2026-W25');
    });

    it('handles year-boundary ISO weeks properly', () => {
      // 2026-12-31 is Thursday -> 2026-W53
      expect(formatIsoWeekKey(new Date('2026-12-31T18:00:00Z'))).toBe('2026-W53');
      // 2027-01-01 is Friday -> belongs to 2026-W53
      expect(formatIsoWeekKey(new Date('2027-01-01T08:00:00Z'))).toBe('2026-W53');
      // 2027-01-04 is Monday -> 2027-W01
      expect(formatIsoWeekKey(new Date('2027-01-04T00:00:00Z'))).toBe('2027-W01');
      // 2025-12-29 is Monday -> belongs to 2026-W01
      expect(formatIsoWeekKey(new Date('2025-12-29T12:00:00Z'))).toBe('2026-W01');
    });
  });

  describe('formatMonthKey', () => {
    it('formats UTC month as YYYY-MM', () => {
      expect(formatMonthKey(new Date('2026-01-15T00:00:00Z'))).toBe('2026-01');
      expect(formatMonthKey(new Date('2026-11-30T23:59:59Z'))).toBe('2026-11');
    });
  });

  describe('buildLeaderboardKeys', () => {
    it('builds all 8 global and topic keys with expected TTLs', () => {
      const submittedAt = new Date('2026-06-15T14:30:00Z');
      const keys = buildLeaderboardKeys('typescript', submittedAt);

      expect(keys).toEqual([
        { key: 'leaderboard:global:all_time', ttlSeconds: null },
        { key: 'leaderboard:global:daily:2026-06-15', ttlSeconds: 90 * 86_400 },
        { key: 'leaderboard:global:weekly:2026-W25', ttlSeconds: 180 * 86_400 },
        { key: 'leaderboard:global:monthly:2026-06', ttlSeconds: 400 * 86_400 },
        { key: 'leaderboard:topic:typescript:all_time', ttlSeconds: null },
        { key: 'leaderboard:topic:typescript:daily:2026-06-15', ttlSeconds: 90 * 86_400 },
        { key: 'leaderboard:topic:typescript:weekly:2026-W25', ttlSeconds: 180 * 86_400 },
        { key: 'leaderboard:topic:typescript:monthly:2026-06', ttlSeconds: 400 * 86_400 },
      ]);
    });
  });

  describe('computeTieBreakerFraction & extractIntegerScore', () => {
    it('produces strictly larger fraction for earlier timestamps', () => {
      const earlier = new Date('2026-06-15T10:00:00Z');
      const later = new Date('2026-06-15T10:00:01Z');

      const earlierFraction = computeTieBreakerFraction(earlier);
      const laterFraction = computeTieBreakerFraction(later);

      expect(earlierFraction).toBeGreaterThan(laterFraction);
      expect(earlierFraction).toBeGreaterThan(0);
      expect(earlierFraction).toBeLessThan(1);
      expect(laterFraction).toBeGreaterThan(0);
      expect(laterFraction).toBeLessThan(1);
    });

    it('clamps boundary timestamps strictly inside (0, 1)', () => {
      const beforeEpoch = computeTieBreakerFraction(new Date((EPOCH_START_SEC - 10_000) * 1000));
      const atEpochStart = computeTieBreakerFraction(new Date(EPOCH_START_SEC * 1000));
      const atEpochEnd = computeTieBreakerFraction(new Date(EPOCH_END_SEC * 1000));
      const afterEpoch = computeTieBreakerFraction(new Date((EPOCH_END_SEC + 10_000) * 1000));

      expect(beforeEpoch).toBe(atEpochStart);
      expect(atEpochStart).toBeLessThan(1);
      expect(atEpochStart).toBeGreaterThan(0);
      expect(afterEpoch).toBe(atEpochEnd);
      expect(atEpochEnd).toBeGreaterThan(0);
      expect(atEpochEnd).toBeLessThan(1);
    });

    it('preserves exact integer score without carry when combined', () => {
      const fraction = computeTieBreakerFraction(new Date('2026-06-15T10:00:00Z'));
      for (const score of [0, 100, 360, 12500, 999999]) {
        expect(extractIntegerScore(score + fraction)).toBe(score);
      }
    });
  });

  describe('ATOMIC_LEADERBOARD_INCR_LUA', () => {
    it('contains ZSCORE, ZADD, and EXPIRE commands', () => {
      expect(ATOMIC_LEADERBOARD_INCR_LUA).toContain("redis.call('ZSCORE'");
      expect(ATOMIC_LEADERBOARD_INCR_LUA).toContain("redis.call('ZADD'");
      expect(ATOMIC_LEADERBOARD_INCR_LUA).toContain("redis.call('EXPIRE'");
    });
  });
});
