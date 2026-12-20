import { Injectable, Logger } from '@nestjs/common';
import { Server } from 'socket.io';
import {
  buildSingleLeaderboardKey,
  extractIntegerScore,
  LEADERBOARD_PERIODS,
  LeaderboardPeriod,
  ParsedZRangeEntry,
  parseZRangeWithScores,
} from '../common/leaderboard-score.util';
import {
  LeaderboardEntryDto,
  LeaderboardScope,
  RankedUserSummaryDto,
} from '../leaderboards/dto/leaderboard-response.dto';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { buildLeaderboardRoom, buildUserRoom, REALTIME_EVENTS } from './realtime.constants';
import {
  LeaderboardUpdatedPayload,
  RankChangedPayload,
  ScoreUpdateEventInput,
} from './realtime.types';

const TOP_BROADCAST_LIMIT = 20;
const FALLBACK_USERNAME = 'unknown';
const FALLBACK_DISPLAY_NAME = 'Unknown Player';

interface BoardDescriptor {
  scope: LeaderboardScope;
  topicSlug: string | null;
  period: LeaderboardPeriod;
  redisKey: string;
  room: string;
}

interface ParsedBoardSnapshot {
  descriptor: BoardDescriptor;
  topEntries: ParsedZRangeEntry[];
  totalPlayers: number;
  userRank: number | null;
  userScore: number | null;
}

@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  setServer(server: Server): void {
    this.server = server;
  }

  async publishScoreUpdate(input: ScoreUpdateEventInput): Promise<void> {
    if (!this.server) {
      return;
    }

    try {
      const boards = this.buildBoardDescriptors(input.topicSlug, input.submittedAt);
      const pipeline = this.redis.getClient().pipeline();

      for (const board of boards) {
        pipeline.zrevrange(board.redisKey, 0, TOP_BROADCAST_LIMIT - 1, 'WITHSCORES');
        pipeline.zcard(board.redisKey);
        pipeline.zrevrank(board.redisKey, input.userId);
        pipeline.zscore(board.redisKey, input.userId);
      }

      const results = await pipeline.exec();
      if (!results) {
        this.logger.error(
          `Redis realtime broadcast pipeline returned null for user=${input.userId} quiz=${input.quizSlug}`,
        );
        return;
      }

      const snapshots: ParsedBoardSnapshot[] = [];
      const userIds = new Set<string>([input.userId]);

      for (const [index, descriptor] of boards.entries()) {
        const base = index * 4;
        const rawRange = this.extractTuple<string[]>(results, base, []);
        const totalPlayers = this.extractTuple<number>(results, base + 1, 0);
        const rawRank = this.extractTuple<number | null>(results, base + 2, null);
        const rawScore = this.extractTuple<string | null>(results, base + 3, null);

        const topEntries = parseZRangeWithScores(rawRange);
        for (const entry of topEntries) {
          userIds.add(entry.userId);
        }

        const userRank = rawRank !== null ? rawRank + 1 : null;
        const userScore = rawScore !== null ? extractIntegerScore(Number(rawScore)) : null;

        snapshots.push({
          descriptor,
          topEntries,
          totalPlayers,
          userRank,
          userScore,
        });
      }

      const users = await this.prisma.user.findMany({
        where: { id: { in: Array.from(userIds) } },
        select: {
          id: true,
          username: true,
          displayName: true,
        },
      });
      const userById = new Map<string, RankedUserSummaryDto>(users.map((user) => [user.id, user]));

      const triggerProfile = userById.get(input.userId);
      const triggerUsername = triggerProfile?.username ?? FALLBACK_USERNAME;
      const triggerDisplayName = triggerProfile?.displayName ?? FALLBACK_DISPLAY_NAME;
      const updatedAt = input.submittedAt.toISOString();

      for (const snapshot of snapshots) {
        const { descriptor, topEntries, totalPlayers, userRank, userScore } = snapshot;

        const entries: LeaderboardEntryDto[] = topEntries.map((entry, idx) => {
          const profile = userById.get(entry.userId);
          return {
            rank: idx + 1,
            userId: entry.userId,
            username: profile?.username ?? FALLBACK_USERNAME,
            displayName: profile?.displayName ?? FALLBACK_DISPLAY_NAME,
            score: entry.score,
          };
        });

        const previousRank =
          descriptor.period === 'all_time'
            ? descriptor.scope === 'global'
              ? input.previousGlobalRank
              : input.previousTopicRank
            : null;

        const payload: LeaderboardUpdatedPayload = {
          scope: descriptor.scope,
          topicSlug: descriptor.topicSlug,
          period: descriptor.period,
          updatedAt,
          trigger: {
            userId: input.userId,
            username: triggerUsername,
            displayName: triggerDisplayName,
            quizSlug: input.quizSlug,
            scoreDelta: input.scoreDelta,
            newScore: userScore,
            previousRank,
            newRank: userRank,
          },
          totalPlayers,
          entries,
        };

        this.server.to(descriptor.room).emit(REALTIME_EVENTS.LEADERBOARD_UPDATED, payload);

        if (descriptor.period === 'all_time') {
          this.emitRankChangedIfNeeded(
            descriptor.scope,
            descriptor.topicSlug,
            previousRank,
            userRank,
            userScore,
            input.userId,
            input.scoreDelta,
            updatedAt,
          );
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to publish realtime score update for user=${input.userId} quiz=${input.quizSlug}: ${message}`,
      );
    }
  }

  private buildBoardDescriptors(topicSlug: string, submittedAt: Date): BoardDescriptor[] {
    const descriptors: BoardDescriptor[] = [];

    for (const period of LEADERBOARD_PERIODS) {
      descriptors.push({
        scope: 'global',
        topicSlug: null,
        period,
        redisKey: buildSingleLeaderboardKey(period, submittedAt),
        room: buildLeaderboardRoom('global', period),
      });
      descriptors.push({
        scope: 'topic',
        topicSlug,
        period,
        redisKey: buildSingleLeaderboardKey(period, submittedAt, topicSlug),
        room: buildLeaderboardRoom('topic', period, topicSlug),
      });
    }

    return descriptors;
  }

  private emitRankChangedIfNeeded(
    scope: LeaderboardScope,
    topicSlug: string | null,
    previousRank: number | null,
    newRank: number | null,
    newScore: number | null,
    userId: string,
    scoreDelta: number,
    updatedAt: string,
  ): void {
    if (!this.server || newRank === null || newScore === null) {
      return;
    }

    if (previousRank !== null && newRank === previousRank) {
      return;
    }

    const payload: RankChangedPayload = {
      scope,
      topicSlug,
      period: 'all_time',
      previousRank,
      newRank,
      score: newScore,
      scoreDelta,
      rankDelta: previousRank !== null ? previousRank - newRank : null,
      updatedAt,
    };

    this.server.to(buildUserRoom(userId)).emit(REALTIME_EVENTS.RANK_CHANGED, payload);
  }

  private extractTuple<T>(results: [Error | null, unknown][], index: number, fallback: T): T {
    const tuple = results[index];
    if (!tuple || tuple[0] !== null) {
      return fallback;
    }
    return tuple[1] as T;
  }
}
