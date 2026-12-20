import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  buildSingleLeaderboardKey,
  computePercentile,
  extractIntegerScore,
  LeaderboardPeriod,
  parseZRangeWithScores,
} from '../common/leaderboard-score.util';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { LeaderboardQueryDto } from './dto/leaderboard-query.dto';
import {
  LeaderboardEntryDto,
  LeaderboardPageResponseDto,
  LeaderboardScope,
  MyRankResponseDto,
  RankedUserSummaryDto,
  UserRankResponseDto,
} from './dto/leaderboard-response.dto';
import { MyRankQueryDto } from './dto/my-rank-query.dto';
import { UserRankQueryDto } from './dto/user-rank-query.dto';

const FALLBACK_USERNAME = 'unknown';
const FALLBACK_DISPLAY_NAME = 'Unknown Player';

@Injectable()
export class LeaderboardsService {
  private readonly logger = new Logger(LeaderboardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getGlobalLeaderboard(query: LeaderboardQueryDto): Promise<LeaderboardPageResponseDto> {
    const period = query.period ?? 'all_time';
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const referenceDate = this.parseReferenceDate(query.date);
    const key = buildSingleLeaderboardKey(period, referenceDate);

    return this.fetchLeaderboardPage(key, 'global', null, period, page, limit);
  }

  async getTopicLeaderboard(
    topicSlug: string,
    query: LeaderboardQueryDto,
  ): Promise<LeaderboardPageResponseDto> {
    const normalizedSlug = topicSlug.trim().toLowerCase();
    const referenceDate = this.parseReferenceDate(query.date);
    await this.ensureTopicExists(normalizedSlug);

    const period = query.period ?? 'all_time';
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const key = buildSingleLeaderboardKey(period, referenceDate, normalizedSlug);

    return this.fetchLeaderboardPage(key, 'topic', normalizedSlug, period, page, limit);
  }

  async getMyRank(
    currentUser: RankedUserSummaryDto,
    query: MyRankQueryDto,
  ): Promise<MyRankResponseDto> {
    const period = query.period ?? 'all_time';
    const radius = query.radius ?? 5;
    const topicSlug = query.topic ? query.topic.trim().toLowerCase() : null;
    const referenceDate = this.parseReferenceDate(query.date);

    if (topicSlug) {
      await this.ensureTopicExists(topicSlug);
    }

    const scope: LeaderboardScope = topicSlug ? 'topic' : 'global';
    const key = buildSingleLeaderboardKey(period, referenceDate, topicSlug ?? undefined);

    const { rankIndex, scoreStr, totalPlayers } = await this.fetchUserStanding(key, currentUser.id);

    if (rankIndex === null || scoreStr === null) {
      return {
        scope,
        topicSlug,
        period,
        leaderboardKey: key,
        user: currentUser,
        ranked: false,
        rank: null,
        score: null,
        percentile: null,
        totalPlayers,
        nearby: [],
      };
    }

    const rank = rankIndex + 1;
    const score = extractIntegerScore(Number(scoreStr));
    const percentile = computePercentile(rank, totalPlayers);

    const start = Math.max(0, rankIndex - radius);
    const stop = rankIndex + radius;
    let rawNearby: string[];
    try {
      rawNearby = await this.redis.getClient().zrevrange(key, start, stop, 'WITHSCORES');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Redis zrevrange failed for key=${key}: ${message}`);
      throw new ServiceUnavailableException('Leaderboard service is temporarily unavailable');
    }
    const nearby = await this.enrichEntries(
      parseZRangeWithScores(rawNearby),
      start,
      currentUser.id,
    );

    return {
      scope,
      topicSlug,
      period,
      leaderboardKey: key,
      user: currentUser,
      ranked: true,
      rank,
      score,
      percentile,
      totalPlayers,
      nearby,
    };
  }

  async getUserRankByUsername(
    username: string,
    query: UserRankQueryDto,
  ): Promise<UserRankResponseDto> {
    const normalizedUsername = username.trim().toLowerCase();
    const period = query.period ?? 'all_time';
    const topicSlug = query.topic ? query.topic.trim().toLowerCase() : null;
    const referenceDate = this.parseReferenceDate(query.date);

    const user = await this.prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: {
        id: true,
        username: true,
        displayName: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`User '${normalizedUsername}' not found`);
    }

    if (topicSlug) {
      await this.ensureTopicExists(topicSlug);
    }

    const scope: LeaderboardScope = topicSlug ? 'topic' : 'global';
    const key = buildSingleLeaderboardKey(period, referenceDate, topicSlug ?? undefined);

    const { rankIndex, scoreStr, totalPlayers } = await this.fetchUserStanding(key, user.id);

    if (rankIndex === null || scoreStr === null) {
      return {
        scope,
        topicSlug,
        period,
        leaderboardKey: key,
        user,
        ranked: false,
        rank: null,
        score: null,
        percentile: null,
        totalPlayers,
      };
    }

    const rank = rankIndex + 1;
    const score = extractIntegerScore(Number(scoreStr));
    const percentile = computePercentile(rank, totalPlayers);

    return {
      scope,
      topicSlug,
      period,
      leaderboardKey: key,
      user,
      ranked: true,
      rank,
      score,
      percentile,
      totalPlayers,
    };
  }

  private parseReferenceDate(dateStr?: string): Date {
    if (!dateStr) {
      return new Date();
    }

    const parsed = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
      throw new BadRequestException('Invalid calendar date');
    }

    return parsed;
  }

  private async ensureTopicExists(slug: string): Promise<void> {
    const topic = await this.prisma.topic.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!topic) {
      throw new NotFoundException(`Topic '${slug}' not found`);
    }
  }

  private async fetchLeaderboardPage(
    key: string,
    scope: LeaderboardScope,
    topicSlug: string | null,
    period: LeaderboardPeriod,
    page: number,
    limit: number,
  ): Promise<LeaderboardPageResponseDto> {
    const start = (page - 1) * limit;
    const stop = start + limit - 1;

    const pipeline = this.redis.getClient().pipeline();
    pipeline.zrevrange(key, start, stop, 'WITHSCORES');
    pipeline.zcard(key);

    let results: [Error | null, unknown][] | null;
    try {
      results = await pipeline.exec();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Redis pipeline failed for key=${key}: ${message}`);
      throw new ServiceUnavailableException('Leaderboard service is temporarily unavailable');
    }

    const rawRange = this.extractPipelineResult<string[]>(results, 0, key);
    const totalPlayers = this.extractPipelineResult<number>(results, 1, key);

    const parsed = parseZRangeWithScores(rawRange);
    const entries = await this.enrichEntries(parsed, start);

    return {
      scope,
      topicSlug,
      period,
      leaderboardKey: key,
      totalPlayers,
      page,
      limit,
      entries,
    };
  }

  private async fetchUserStanding(
    key: string,
    userId: string,
  ): Promise<{ rankIndex: number | null; scoreStr: string | null; totalPlayers: number }> {
    const pipeline = this.redis.getClient().pipeline();
    pipeline.zrevrank(key, userId);
    pipeline.zscore(key, userId);
    pipeline.zcard(key);

    let results: [Error | null, unknown][] | null;
    try {
      results = await pipeline.exec();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Redis standing pipeline failed for key=${key} user=${userId}: ${message}`);
      throw new ServiceUnavailableException('Leaderboard service is temporarily unavailable');
    }

    const rankIndex = this.extractPipelineResult<number | null>(results, 0, key);
    const scoreStr = this.extractPipelineResult<string | null>(results, 1, key);
    const totalPlayers = this.extractPipelineResult<number>(results, 2, key);

    return { rankIndex, scoreStr, totalPlayers };
  }

  private async enrichEntries(
    parsed: Array<{ userId: string; score: number }>,
    startIndex: number,
    currentUserId?: string,
  ): Promise<LeaderboardEntryDto[]> {
    if (parsed.length === 0) {
      return [];
    }

    const userIds = parsed.map((entry) => entry.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        username: true,
        displayName: true,
      },
    });

    const userById = new Map<string, RankedUserSummaryDto>(users.map((user) => [user.id, user]));

    return parsed.map((entry, index) => {
      const profile = userById.get(entry.userId);
      const result: LeaderboardEntryDto = {
        rank: startIndex + index + 1,
        userId: entry.userId,
        username: profile?.username ?? FALLBACK_USERNAME,
        displayName: profile?.displayName ?? FALLBACK_DISPLAY_NAME,
        score: entry.score,
      };

      if (currentUserId !== undefined) {
        result.isCurrentUser = entry.userId === currentUserId;
      }

      return result;
    });
  }

  private extractPipelineResult<T>(
    results: [Error | null, unknown][] | null,
    index: number,
    key: string,
  ): T {
    if (!results || !results[index]) {
      this.logger.error(`Redis pipeline returned empty result at index=${index} for key=${key}`);
      throw new ServiceUnavailableException('Leaderboard service is temporarily unavailable');
    }

    const [error, value] = results[index];
    if (error) {
      this.logger.error(
        `Redis pipeline command failed at index=${index} for key=${key}: ${error.message}`,
      );
      throw new ServiceUnavailableException('Leaderboard service is temporarily unavailable');
    }

    return value as T;
  }
}
