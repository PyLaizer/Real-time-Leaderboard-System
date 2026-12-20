import { LeaderboardPeriod } from '../common/leaderboard-score.util';

export const REALTIME_NAMESPACE = '/leaderboard';

export const REALTIME_EVENTS = {
  SUBSCRIBE_LEADERBOARD: 'subscribe.leaderboard',
  UNSUBSCRIBE_LEADERBOARD: 'unsubscribe.leaderboard',
  LEADERBOARD_UPDATED: 'leaderboard.updated',
  RANK_CHANGED: 'rank.changed',
} as const;

export function buildLeaderboardRoom(
  scope: 'global' | 'topic',
  period: LeaderboardPeriod,
  topicSlug?: string,
): string {
  if (scope === 'topic' && topicSlug) {
    return `leaderboard:topic:${topicSlug}:${period}`;
  }
  return `leaderboard:global:${period}`;
}

export function buildUserRoom(userId: string): string {
  return `user:${userId}`;
}
