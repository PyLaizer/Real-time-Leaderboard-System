import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatDateKey } from '../common/leaderboard-score.util';
import { PrismaService } from '../prisma/prisma.service';
import { DateRangeQueryDto } from './dto/date-range-query.dto';
import {
  PlayerStatsResponseDto,
  PlayerTopicStatDto,
  ReportUserSummaryDto,
  TopicsSummaryReportResponseDto,
  TopicSummaryEntryDto,
  TopicTopPlayerDto,
  TopPlayerReportEntryDto,
  TopPlayersReportResponseDto,
} from './dto/report-response.dto';
import { TopPlayersReportQueryDto } from './dto/top-players-report-query.dto';

const MS_PER_DAY = 86_400_000;
const MAX_REPORT_RANGE_DAYS = 366;
const DEFAULT_LOOKBACK_DAYS = 6; // Inclusive 7-day window
const FALLBACK_USERNAME = 'unknown';
const FALLBACK_DISPLAY_NAME = 'Unknown Player';

export interface ResolvedDateRange {
  from: string;
  to: string;
  fromDate: Date;
  toDate: Date;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  resolveDateRange(fromStr?: string, toStr?: string): ResolvedDateRange {
    const resolvedTo = toStr ?? formatDateKey(new Date());
    const toStart = this.parseUtcDate(resolvedTo);

    const resolvedFrom =
      fromStr ?? formatDateKey(new Date(toStart.getTime() - DEFAULT_LOOKBACK_DAYS * MS_PER_DAY));
    const fromStart = this.parseUtcDate(resolvedFrom);

    if (fromStart.getTime() > toStart.getTime()) {
      throw new BadRequestException('from date cannot be after to date');
    }

    const spanDays = Math.floor((toStart.getTime() - fromStart.getTime()) / MS_PER_DAY) + 1;
    if (spanDays > MAX_REPORT_RANGE_DAYS) {
      throw new BadRequestException(`Date range cannot exceed ${MAX_REPORT_RANGE_DAYS} days`);
    }

    return {
      from: resolvedFrom,
      to: resolvedTo,
      fromDate: fromStart,
      toDate: new Date(toStart.getTime() + MS_PER_DAY - 1),
    };
  }

  async getTopPlayersReport(query: TopPlayersReportQueryDto): Promise<TopPlayersReportResponseDto> {
    const range = this.resolveDateRange(query.from, query.to);
    const limit = query.limit ?? 10;
    const topicSlug = query.topic ? query.topic.trim().toLowerCase() : null;

    let topicId: string | undefined;
    if (topicSlug) {
      const topic = await this.prisma.topic.findUnique({
        where: { slug: topicSlug },
        select: { id: true },
      });
      if (!topic) {
        throw new NotFoundException(`Topic '${topicSlug}' not found`);
      }
      topicId = topic.id;
    }

    const where: Prisma.ScoreSubmissionWhereInput = {
      submittedAt: {
        gte: range.fromDate,
        lte: range.toDate,
      },
      ...(topicId ? { topicId } : {}),
    };

    const grouped = await this.prisma.scoreSubmission.groupBy({
      by: ['userId'],
      where,
      _sum: {
        scoreDelta: true,
        correctCount: true,
        totalQuestions: true,
      },
      _avg: {
        score: true,
      },
      _max: {
        score: true,
        submittedAt: true,
      },
      _count: {
        _all: true,
      },
      orderBy: [{ _sum: { scoreDelta: 'desc' } }, { _max: { submittedAt: 'asc' } }],
      take: limit,
    });

    if (grouped.length === 0) {
      return {
        from: range.from,
        to: range.to,
        topicSlug,
        limit,
        entries: [],
      };
    }

    const userIds = grouped.map((row) => row.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        username: true,
        displayName: true,
      },
    });
    const userById = new Map<string, ReportUserSummaryDto>(users.map((user) => [user.id, user]));

    const entries: TopPlayerReportEntryDto[] = grouped.map((row, index) => {
      const profile = userById.get(row.userId);
      const correctCount = row._sum.correctCount ?? 0;
      const totalQuestions = row._sum.totalQuestions ?? 0;

      return {
        rank: index + 1,
        userId: row.userId,
        username: profile?.username ?? FALLBACK_USERNAME,
        displayName: profile?.displayName ?? FALLBACK_DISPLAY_NAME,
        totalPointsGained: row._sum.scoreDelta ?? 0,
        attemptsCount: row._count._all,
        averageScore: this.round2(row._avg.score ?? 0),
        averageAccuracy:
          totalQuestions > 0 ? this.round2((correctCount / totalQuestions) * 100) : 0,
        bestScore: row._max.score ?? 0,
        lastSubmittedAt: row._max.submittedAt ?? range.toDate,
      };
    });

    return {
      from: range.from,
      to: range.to,
      topicSlug,
      limit,
      entries,
    };
  }

  async getTopicsSummaryReport(query: DateRangeQueryDto): Promise<TopicsSummaryReportResponseDto> {
    const range = this.resolveDateRange(query.from, query.to);
    const where: Prisma.ScoreSubmissionWhereInput = {
      submittedAt: {
        gte: range.fromDate,
        lte: range.toDate,
      },
    };

    const [topics, topicAggregates, topicUserAggregates] = await Promise.all([
      this.prisma.topic.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          slug: true,
          name: true,
        },
      }),
      this.prisma.scoreSubmission.groupBy({
        by: ['topicId'],
        where,
        _sum: {
          scoreDelta: true,
        },
        _avg: {
          score: true,
        },
        _count: {
          _all: true,
        },
      }),
      this.prisma.scoreSubmission.groupBy({
        by: ['topicId', 'userId'],
        where,
        _sum: {
          scoreDelta: true,
        },
        _max: {
          submittedAt: true,
        },
        orderBy: [{ _sum: { scoreDelta: 'desc' } }, { _max: { submittedAt: 'asc' } }],
      }),
    ]);

    const aggregateByTopicId = new Map(topicAggregates.map((row) => [row.topicId, row]));
    const uniquePlayersByTopicId = new Map<string, number>();
    const topPlayerRowByTopicId = new Map<string, { userId: string; totalPointsGained: number }>();

    for (const row of topicUserAggregates) {
      uniquePlayersByTopicId.set(row.topicId, (uniquePlayersByTopicId.get(row.topicId) ?? 0) + 1);
      if (!topPlayerRowByTopicId.has(row.topicId)) {
        topPlayerRowByTopicId.set(row.topicId, {
          userId: row.userId,
          totalPointsGained: row._sum.scoreDelta ?? 0,
        });
      }
    }

    const topPlayerUserIds = Array.from(
      new Set(Array.from(topPlayerRowByTopicId.values()).map((row) => row.userId)),
    );

    const topUsers =
      topPlayerUserIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: topPlayerUserIds } },
            select: {
              id: true,
              username: true,
              displayName: true,
            },
          })
        : [];
    const userById = new Map<string, ReportUserSummaryDto>(topUsers.map((user) => [user.id, user]));

    const summaries: TopicSummaryEntryDto[] = topics.map((topic) => {
      const agg = aggregateByTopicId.get(topic.id);
      const topRow = topPlayerRowByTopicId.get(topic.id);

      let topPlayer: TopicTopPlayerDto | null = null;
      if (topRow) {
        const profile = userById.get(topRow.userId);
        topPlayer = {
          userId: topRow.userId,
          username: profile?.username ?? FALLBACK_USERNAME,
          displayName: profile?.displayName ?? FALLBACK_DISPLAY_NAME,
          totalPointsGained: topRow.totalPointsGained,
        };
      }

      return {
        topicId: topic.id,
        topicSlug: topic.slug,
        topicName: topic.name,
        attemptsCount: agg?._count._all ?? 0,
        uniquePlayersCount: uniquePlayersByTopicId.get(topic.id) ?? 0,
        totalPointsAwarded: agg?._sum.scoreDelta ?? 0,
        averageScore: this.round2(agg?._avg.score ?? 0),
        topPlayer,
      };
    });

    return {
      from: range.from,
      to: range.to,
      topics: summaries,
    };
  }

  getMyStats(currentUser: ReportUserSummaryDto): Promise<PlayerStatsResponseDto> {
    return this.buildPlayerStats(currentUser);
  }

  async getUserStatsByUsername(username: string): Promise<PlayerStatsResponseDto> {
    const normalizedUsername = username.trim().toLowerCase();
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

    return this.buildPlayerStats(user);
  }

  private async buildPlayerStats(user: ReportUserSummaryDto): Promise<PlayerStatsResponseDto> {
    const [overallAgg, distinctQuizzes, topicGroups] = await Promise.all([
      this.prisma.scoreSubmission.aggregate({
        where: { userId: user.id },
        _sum: {
          scoreDelta: true,
          correctCount: true,
          totalQuestions: true,
        },
        _avg: {
          score: true,
          completionTimeMs: true,
        },
        _max: {
          score: true,
        },
        _count: {
          _all: true,
        },
      }),
      this.prisma.scoreSubmission.groupBy({
        by: ['quizId'],
        where: { userId: user.id },
      }),
      this.prisma.scoreSubmission.groupBy({
        by: ['topicId'],
        where: { userId: user.id },
        _sum: {
          scoreDelta: true,
          correctCount: true,
          totalQuestions: true,
        },
        _avg: {
          score: true,
        },
        _max: {
          score: true,
        },
        _count: {
          _all: true,
        },
        orderBy: {
          _sum: {
            scoreDelta: 'desc',
          },
        },
      }),
    ]);

    const topicIds = topicGroups.map((row) => row.topicId);
    const topics =
      topicIds.length > 0
        ? await this.prisma.topic.findMany({
            where: { id: { in: topicIds } },
            select: {
              id: true,
              slug: true,
              name: true,
            },
          })
        : [];
    const topicById = new Map(topics.map((topic) => [topic.id, topic]));

    const topicBreakdown: PlayerTopicStatDto[] = topicGroups.map((row) => {
      const topic = topicById.get(row.topicId);
      const correct = row._sum.correctCount ?? 0;
      const total = row._sum.totalQuestions ?? 0;

      return {
        topicId: row.topicId,
        topicSlug: topic?.slug ?? 'unknown',
        topicName: topic?.name ?? 'Unknown Topic',
        totalPointsEarned: row._sum.scoreDelta ?? 0,
        attemptsCount: row._count._all,
        averageScore: this.round2(row._avg.score ?? 0),
        bestScore: row._max.score ?? 0,
        accuracyPercent: total > 0 ? this.round2((correct / total) * 100) : 0,
      };
    });

    const overallCorrect = overallAgg._sum.correctCount ?? 0;
    const overallQuestions = overallAgg._sum.totalQuestions ?? 0;

    return {
      user,
      totalPointsEarned: overallAgg._sum.scoreDelta ?? 0,
      quizzesCompleted: distinctQuizzes.length,
      totalAttempts: overallAgg._count._all,
      overallAccuracyPercent:
        overallQuestions > 0 ? this.round2((overallCorrect / overallQuestions) * 100) : 0,
      averageScore: this.round2(overallAgg._avg.score ?? 0),
      averageCompletionTimeMs: Math.round(overallAgg._avg.completionTimeMs ?? 0),
      personalBestScore: overallAgg._max.score ?? 0,
      topicBreakdown,
    };
  }

  private parseUtcDate(dateStr: string): Date {
    const parsed = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
      throw new BadRequestException('Invalid calendar date');
    }
    return parsed;
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
