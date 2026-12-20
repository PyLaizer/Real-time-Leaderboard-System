export const LEADERBOARD_PERIODS = ['all_time', 'daily', 'weekly', 'monthly'] as const;

export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

export interface LeaderboardKeyDescriptor {
  key: string;
  ttlSeconds: number | null;
}

export interface ParsedZRangeEntry {
  userId: string;
  compositeScore: number;
  score: number;
}

const SECONDS_PER_DAY = 86_400;
const DAILY_TTL_SECONDS = 90 * SECONDS_PER_DAY;
const WEEKLY_TTL_SECONDS = 180 * SECONDS_PER_DAY;
const MONTHLY_TTL_SECONDS = 400 * SECONDS_PER_DAY;

// 2025-01-01T00:00:00Z .. 2100-01-01T00:00:00Z
export const EPOCH_START_SEC = 1_735_689_600;
export const EPOCH_END_SEC = 4_102_444_800;
const EPOCH_SPAN_SEC = EPOCH_END_SEC - EPOCH_START_SEC;

/**
 * Atomic Redis Lua script that increments a member's integer score in a ZSET
 * while replacing the fractional tie-breaker with the latest submission's fraction
 * and setting a TTL when ttl > 0.
 *
 * KEYS[1] = leaderboard ZSET key
 * ARGV[1] = member (userId)
 * ARGV[2] = integer score delta (> 0)
 * ARGV[3] = tie-breaker fraction strictly in (0, 1)
 * ARGV[4] = TTL in seconds (0 = no expiration)
 */
export const ATOMIC_LEADERBOARD_INCR_LUA = `
local current = redis.call('ZSCORE', KEYS[1], ARGV[1])
local currentInt = current and math.floor(tonumber(current)) or 0
local newScore = currentInt + tonumber(ARGV[2]) + tonumber(ARGV[3])
redis.call('ZADD', KEYS[1], newScore, ARGV[1])
local ttl = tonumber(ARGV[4])
if ttl and ttl > 0 then
  redis.call('EXPIRE', KEYS[1], ttl)
end
return string.format('%.17g', newScore)
`.trim();

/**
 * Formats a Date into UTC `YYYY-MM-DD`.
 */
export function formatDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date into UTC ISO-8601 week key `YYYY-Www` (handling year-boundary weeks).
 */
export function formatIsoWeekKey(date: Date): string {
  const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utcDate.getUTCDay() || 7; // ISO weekday: Monday = 1 .. Sunday = 7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum); // Nearest Thursday determines ISO week-year
  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Formats a Date into UTC `YYYY-MM`.
 */
export function formatMonthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Builds all 8 global and topic-scoped Redis leaderboard keys with their TTLs
 * for a score submission at `submittedAt`.
 */
export function buildLeaderboardKeys(
  topicSlug: string,
  submittedAt: Date,
): LeaderboardKeyDescriptor[] {
  const dayKey = formatDateKey(submittedAt);
  const weekKey = formatIsoWeekKey(submittedAt);
  const monthKey = formatMonthKey(submittedAt);

  return [
    { key: 'leaderboard:global:all_time', ttlSeconds: null },
    { key: `leaderboard:global:daily:${dayKey}`, ttlSeconds: DAILY_TTL_SECONDS },
    { key: `leaderboard:global:weekly:${weekKey}`, ttlSeconds: WEEKLY_TTL_SECONDS },
    { key: `leaderboard:global:monthly:${monthKey}`, ttlSeconds: MONTHLY_TTL_SECONDS },
    { key: `leaderboard:topic:${topicSlug}:all_time`, ttlSeconds: null },
    { key: `leaderboard:topic:${topicSlug}:daily:${dayKey}`, ttlSeconds: DAILY_TTL_SECONDS },
    { key: `leaderboard:topic:${topicSlug}:weekly:${weekKey}`, ttlSeconds: WEEKLY_TTL_SECONDS },
    { key: `leaderboard:topic:${topicSlug}:monthly:${monthKey}`, ttlSeconds: MONTHLY_TTL_SECONDS },
  ];
}

/**
 * Computes a deterministic tie-breaker fraction strictly in `(0, 1)`.
 * Earlier timestamps produce strictly larger fractions so Redis ZSET descending
 * order ranks earlier achievers ahead of later achievers with the same integer score.
 */
export function computeTieBreakerFraction(submittedAt: Date): number {
  const timestampSec = Math.floor(submittedAt.getTime() / 1000);
  const clampedOffset = Math.min(Math.max(timestampSec - EPOCH_START_SEC, 0), EPOCH_SPAN_SEC);
  return (EPOCH_SPAN_SEC - clampedOffset + 1) / (EPOCH_SPAN_SEC + 2);
}

/**
 * Extracts the integer score component from a composite ZSET score.
 */
export function extractIntegerScore(compositeScore: number): number {
  return Math.floor(compositeScore);
}

/**
 * Builds a single Redis leaderboard key for the requested period, reference date, and optional topic.
 */
export function buildSingleLeaderboardKey(
  period: LeaderboardPeriod,
  referenceDate: Date,
  topicSlug?: string,
): string {
  const prefix = topicSlug ? `topic:${topicSlug}` : 'global';

  switch (period) {
    case 'all_time':
      return `leaderboard:${prefix}:all_time`;
    case 'daily':
      return `leaderboard:${prefix}:daily:${formatDateKey(referenceDate)}`;
    case 'weekly':
      return `leaderboard:${prefix}:weekly:${formatIsoWeekKey(referenceDate)}`;
    case 'monthly':
      return `leaderboard:${prefix}:monthly:${formatMonthKey(referenceDate)}`;
  }
}

/**
 * Parses a flat alternating array returned by Redis `ZREVRANGE ... WITHSCORES`
 * into typed entries with both composite and integer scores.
 */
export function parseZRangeWithScores(raw: string[]): ParsedZRangeEntry[] {
  const entries: ParsedZRangeEntry[] = [];

  for (let i = 0; i + 1 < raw.length; i += 2) {
    const userId = raw[i];
    const compositeScore = Number(raw[i + 1]);
    entries.push({
      userId,
      compositeScore,
      score: extractIntegerScore(compositeScore),
    });
  }

  return entries;
}

/**
 * Computes the 1-based top percentile (0..100, rounded to 2 decimal places).
 * Rank 1 of N returns 100; totalPlayers <= 0 returns 0.
 */
export function computePercentile(rank: number, totalPlayers: number): number {
  if (totalPlayers <= 0) {
    return 0;
  }
  if (totalPlayers === 1) {
    return 100;
  }
  const rawPercentile = Math.round(((totalPlayers - rank + 1) / totalPlayers) * 10000) / 100;
  return Math.min(100, Math.max(0, rawPercentile));
}
