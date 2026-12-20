import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ATOMIC_LEADERBOARD_INCR_LUA,
  buildLeaderboardKeys,
  computeTieBreakerFraction,
} from '../common/leaderboard-score.util';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ScoreHistoryQueryDto } from './dto/score-history-query.dto';
import { AttemptResultDto, PaginatedScoreHistoryDto } from './dto/score-response.dto';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

const SPEED_BONUS_RATE = 0.2;

@Injectable()
export class ScoresService {
  private readonly logger = new Logger(ScoresService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async submitQuizAttempt(
    userId: string,
    quizSlug: string,
    dto: SubmitAttemptDto,
  ): Promise<AttemptResultDto> {
    const normalizedSlug = quizSlug.trim().toLowerCase();

    const quiz = await this.prisma.quiz.findFirst({
      where: {
        slug: normalizedSlug,
        isPublished: true,
      },
      select: {
        id: true,
        slug: true,
        timeLimitSeconds: true,
        topic: {
          select: {
            id: true,
            slug: true,
          },
        },
        questions: {
          select: {
            id: true,
            correctOptionIndex: true,
            points: true,
            options: true,
          },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz '${normalizedSlug}' not found`);
    }

    const questionById = new Map(quiz.questions.map((question) => [question.id, question]));
    const seenQuestionIds = new Set<string>();

    let correctCount = 0;
    let baseScore = 0;

    for (const answer of dto.answers) {
      if (seenQuestionIds.has(answer.questionId)) {
        throw new BadRequestException(`Duplicate questionId in answers: ${answer.questionId}`);
      }
      seenQuestionIds.add(answer.questionId);

      const question = questionById.get(answer.questionId);
      if (!question) {
        throw new BadRequestException(
          `Question '${answer.questionId}' does not belong to quiz '${quiz.slug}'`,
        );
      }

      if (answer.selectedOptionIndex >= question.options.length) {
        throw new BadRequestException(
          `selectedOptionIndex (${answer.selectedOptionIndex}) is out of bounds for question '${answer.questionId}'`,
        );
      }

      if (answer.selectedOptionIndex === question.correctOptionIndex) {
        correctCount += 1;
        baseScore += question.points;
      }
    }

    const timeLimitMs = quiz.timeLimitSeconds * 1000;
    const speedBonus =
      correctCount > 0 && dto.completionTimeMs < timeLimitMs
        ? Math.round(baseScore * SPEED_BONUS_RATE * (1 - dto.completionTimeMs / timeLimitMs))
        : 0;
    const score = baseScore + speedBonus;
    const totalQuestions = quiz.questions.length;

    const { submission, previousBestScore, scoreDelta, isNewPersonalBest } =
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}), hashtext(${quiz.id}))`;

        const previousBest = await tx.scoreSubmission.aggregate({
          where: {
            userId,
            quizId: quiz.id,
          },
          _max: {
            score: true,
          },
        });

        const prevMax = previousBest._max.score;
        const prevBestScore = prevMax ?? 0;
        const delta = Math.max(0, score - prevBestScore);
        const isPersonalBest = prevMax === null || score > prevBestScore;

        const created = await tx.scoreSubmission.create({
          data: {
            userId,
            quizId: quiz.id,
            topicId: quiz.topic.id,
            score,
            baseScore,
            speedBonus,
            scoreDelta: delta,
            correctCount,
            totalQuestions,
            completionTimeMs: dto.completionTimeMs,
          },
          select: {
            id: true,
            submittedAt: true,
          },
        });

        return {
          submission: created,
          previousBestScore: prevBestScore,
          scoreDelta: delta,
          isNewPersonalBest: isPersonalBest,
        };
      });

    if (scoreDelta > 0) {
      await this.syncLeaderboard(
        userId,
        quiz.topic.slug,
        scoreDelta,
        submission.submittedAt,
        submission.id,
      );
    }

    return {
      submissionId: submission.id,
      quizSlug: quiz.slug,
      topicSlug: quiz.topic.slug,
      score,
      baseScore,
      speedBonus,
      previousBestScore,
      scoreDelta,
      isNewPersonalBest,
      correctCount,
      totalQuestions,
      completionTimeMs: dto.completionTimeMs,
      submittedAt: submission.submittedAt,
    };
  }

  async getMyScoreHistory(
    userId: string,
    query: ScoreHistoryQueryDto,
  ): Promise<PaginatedScoreHistoryDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ScoreSubmissionWhereInput = {
      userId,
      ...(query.topic ? { topic: { slug: query.topic.trim().toLowerCase() } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.scoreSubmission.findMany({
        where,
        skip,
        take: limit,
        orderBy: { submittedAt: 'desc' },
        select: {
          id: true,
          score: true,
          baseScore: true,
          speedBonus: true,
          scoreDelta: true,
          correctCount: true,
          totalQuestions: true,
          completionTimeMs: true,
          submittedAt: true,
          quiz: {
            select: {
              slug: true,
              title: true,
              difficulty: true,
            },
          },
          topic: {
            select: {
              slug: true,
              name: true,
            },
          },
        },
      }),
      this.prisma.scoreSubmission.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
    };
  }

  private async syncLeaderboard(
    userId: string,
    topicSlug: string,
    scoreDelta: number,
    submittedAt: Date,
    submissionId: string,
  ): Promise<void> {
    const tieFraction = computeTieBreakerFraction(submittedAt);
    const keys = buildLeaderboardKeys(topicSlug, submittedAt);

    try {
      const pipeline = this.redis.getClient().pipeline();

      for (const entry of keys) {
        pipeline.eval(
          ATOMIC_LEADERBOARD_INCR_LUA,
          1,
          entry.key,
          userId,
          String(scoreDelta),
          String(tieFraction),
          String(entry.ttlSeconds ?? 0),
        );
      }

      const results = await pipeline.exec();
      if (!results) {
        this.logger.error(
          `Redis leaderboard pipeline returned null for submission=${submissionId} user=${userId}`,
        );
        return;
      }

      const failedCommands = results.filter(([error]) => error !== null);
      if (failedCommands.length > 0) {
        this.logger.error(
          `Redis leaderboard sync had ${failedCommands.length}/${keys.length} command errors for submission=${submissionId} user=${userId}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to sync leaderboard in Redis for submission=${submissionId} user=${userId}: ${message}`,
      );
    }
  }
}
