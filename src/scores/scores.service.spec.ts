import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Difficulty } from '@prisma/client';
import { ATOMIC_LEADERBOARD_INCR_LUA } from '../common/leaderboard-score.util';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RedisService } from '../redis/redis.service';
import { ScoresService } from './scores.service';

describe('ScoresService', () => {
  let service: ScoresService;

  const quizFindFirstMock = jest.fn();
  const submissionAggregateMock = jest.fn();
  const submissionCreateMock = jest.fn();
  const submissionFindManyMock = jest.fn();
  const submissionCountMock = jest.fn();
  const executeRawMock = jest.fn();
  const transactionMock = jest.fn();

  const pipelineEvalMock = jest.fn();
  const pipelineZrevrankMock = jest.fn();
  const pipelineExecMock = jest.fn();
  const pipelineFactoryMock = jest.fn();
  const publishScoreUpdateMock = jest.fn();

  const userId = '550e8400-e29b-41d4-a716-446655440099';
  const q1Id = '550e8400-e29b-41d4-a716-446655440001';
  const q2Id = '550e8400-e29b-41d4-a716-446655440002';

  const mockQuiz = {
    id: '550e8400-e29b-41d4-a716-446655440010',
    slug: 'big-o-and-trees',
    timeLimitSeconds: 100, // 100_000 ms
    topic: {
      id: '550e8400-e29b-41d4-a716-446655440020',
      slug: 'algorithms',
    },
    questions: [
      {
        id: q1Id,
        correctOptionIndex: 1,
        points: 100,
        options: ['A', 'B', 'C', 'D'],
      },
      {
        id: q2Id,
        correctOptionIndex: 2,
        points: 100,
        options: ['A', 'B', 'C', 'D'],
      },
    ],
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    pipelineFactoryMock.mockReturnValue({
      eval: pipelineEvalMock,
      zrevrank: pipelineZrevrankMock,
      exec: pipelineExecMock,
    });
    publishScoreUpdateMock.mockResolvedValue(undefined);

    executeRawMock.mockResolvedValue(1);

    transactionMock.mockImplementation(
      async (
        callback: (tx: {
          $executeRaw: typeof executeRawMock;
          scoreSubmission: {
            aggregate: typeof submissionAggregateMock;
            create: typeof submissionCreateMock;
          };
        }) => Promise<unknown>,
      ) =>
        callback({
          $executeRaw: executeRawMock,
          scoreSubmission: {
            aggregate: submissionAggregateMock,
            create: submissionCreateMock,
          },
        }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoresService,
        {
          provide: PrismaService,
          useValue: {
            quiz: {
              findFirst: quizFindFirstMock,
            },
            scoreSubmission: {
              aggregate: submissionAggregateMock,
              create: submissionCreateMock,
              findMany: submissionFindManyMock,
              count: submissionCountMock,
            },
            $transaction: transactionMock,
          },
        },
        {
          provide: RedisService,
          useValue: {
            getClient: () => ({
              pipeline: pipelineFactoryMock,
            }),
          },
        },
        {
          provide: RealtimeService,
          useValue: {
            publishScoreUpdate: publishScoreUpdateMock,
          },
        },
      ],
    }).compile();

    service = module.get<ScoresService>(ScoresService);
  });

  describe('submitQuizAttempt', () => {
    it('grades first attempt with speed bonus and syncs all 8 Redis leaderboard keys', async () => {
      const submittedAt = new Date('2026-06-15T14:30:00.000Z');
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);
      submissionAggregateMock.mockResolvedValueOnce({ _max: { score: null } });
      submissionCreateMock.mockResolvedValueOnce({
        id: 'sub-1',
        submittedAt,
      });
      pipelineExecMock.mockResolvedValueOnce([
        [null, null],
        [null, null],
        ...Array.from({ length: 8 }, () => [null, '220.5'] as [null, string]),
      ]);

      // 2/2 correct -> baseScore = 200; completionTimeMs = 50_000 / 100_000 -> speedBonus = round(200 * 0.2 * 0.5) = 20 -> total = 220
      const result = await service.submitQuizAttempt(userId, 'big-o-and-trees', {
        answers: [
          { questionId: q1Id, selectedOptionIndex: 1 },
          { questionId: q2Id, selectedOptionIndex: 2 },
        ],
        completionTimeMs: 50_000,
      });

      expect(result).toEqual({
        submissionId: 'sub-1',
        quizSlug: 'big-o-and-trees',
        topicSlug: 'algorithms',
        score: 220,
        baseScore: 200,
        speedBonus: 20,
        previousBestScore: 0,
        scoreDelta: 220,
        isNewPersonalBest: true,
        correctCount: 2,
        totalQuestions: 2,
        completionTimeMs: 50_000,
        submittedAt,
      });

      expect(executeRawMock).toHaveBeenCalledTimes(1);
      expect(pipelineFactoryMock).toHaveBeenCalledTimes(1);
      expect(pipelineZrevrankMock).toHaveBeenCalledTimes(2);
      expect(pipelineEvalMock).toHaveBeenCalledTimes(8);
      expect(pipelineEvalMock).toHaveBeenCalledWith(
        ATOMIC_LEADERBOARD_INCR_LUA,
        1,
        'leaderboard:global:all_time',
        userId,
        '220',
        expect.any(String),
        '0',
      );
      expect(pipelineEvalMock).toHaveBeenCalledWith(
        ATOMIC_LEADERBOARD_INCR_LUA,
        1,
        'leaderboard:topic:algorithms:daily:2026-06-15',
        userId,
        '220',
        expect.any(String),
        String(90 * 86_400),
      );
      expect(pipelineExecMock).toHaveBeenCalledTimes(1);
      expect(publishScoreUpdateMock).toHaveBeenCalledWith({
        userId,
        topicSlug: 'algorithms',
        quizSlug: 'big-o-and-trees',
        score: 220,
        scoreDelta: 220,
        submittedAt,
        previousGlobalRank: null,
        previousTopicRank: null,
      });
    });

    it('records scoreDelta = 0 and skips Redis sync on a lower-scoring retake', async () => {
      const submittedAt = new Date('2026-06-15T15:00:00.000Z');
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);
      submissionAggregateMock.mockResolvedValueOnce({ _max: { score: 220 } });
      submissionCreateMock.mockResolvedValueOnce({
        id: 'sub-2',
        submittedAt,
      });

      // 1/2 correct -> baseScore = 100, completionTimeMs = 100_000 -> speedBonus = 0 -> score = 100 (< 220)
      const result = await service.submitQuizAttempt(userId, 'big-o-and-trees', {
        answers: [
          { questionId: q1Id, selectedOptionIndex: 1 },
          { questionId: q2Id, selectedOptionIndex: 0 },
        ],
        completionTimeMs: 100_000,
      });

      expect(result.score).toBe(100);
      expect(result.previousBestScore).toBe(220);
      expect(result.scoreDelta).toBe(0);
      expect(result.isNewPersonalBest).toBe(false);
      expect(pipelineFactoryMock).not.toHaveBeenCalled();
      expect(pipelineEvalMock).not.toHaveBeenCalled();
      expect(publishScoreUpdateMock).not.toHaveBeenCalled();
    });

    it('syncs only the positive score delta to Redis on a higher-scoring retake', async () => {
      const submittedAt = new Date('2026-06-15T16:00:00.000Z');
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);
      submissionAggregateMock.mockResolvedValueOnce({ _max: { score: 200 } });
      submissionCreateMock.mockResolvedValueOnce({
        id: 'sub-3',
        submittedAt,
      });
      pipelineExecMock.mockResolvedValueOnce([
        [null, 3],
        [null, 1],
        ...Array.from({ length: 8 }, () => [null, '230.5'] as [null, string]),
      ]);

      // 2/2 correct -> baseScore = 200; completionTimeMs = 25_000 -> speedBonus = round(200 * 0.2 * 0.75) = 30 -> score = 230, delta = 30
      const result = await service.submitQuizAttempt(userId, 'big-o-and-trees', {
        answers: [
          { questionId: q1Id, selectedOptionIndex: 1 },
          { questionId: q2Id, selectedOptionIndex: 2 },
        ],
        completionTimeMs: 25_000,
      });

      expect(result.score).toBe(230);
      expect(result.previousBestScore).toBe(200);
      expect(result.scoreDelta).toBe(30);
      expect(result.isNewPersonalBest).toBe(true);
      expect(pipelineEvalMock).toHaveBeenCalledTimes(8);
      expect(pipelineEvalMock).toHaveBeenCalledWith(
        ATOMIC_LEADERBOARD_INCR_LUA,
        1,
        'leaderboard:global:all_time',
        userId,
        '30',
        expect.any(String),
        '0',
      );
      expect(publishScoreUpdateMock).toHaveBeenCalledWith({
        userId,
        topicSlug: 'algorithms',
        quizSlug: 'big-o-and-trees',
        score: 230,
        scoreDelta: 30,
        submittedAt,
        previousGlobalRank: 4,
        previousTopicRank: 2,
      });
    });

    it('throws BadRequestException when answers contain duplicate questionId', async () => {
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);

      await expect(
        service.submitQuizAttempt(userId, 'big-o-and-trees', {
          answers: [
            { questionId: q1Id, selectedOptionIndex: 1 },
            { questionId: q1Id, selectedOptionIndex: 1 },
          ],
          completionTimeMs: 20_000,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when a questionId does not belong to the quiz', async () => {
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);

      await expect(
        service.submitQuizAttempt(userId, 'big-o-and-trees', {
          answers: [{ questionId: '550e8400-e29b-41d4-a716-446655449999', selectedOptionIndex: 0 }],
          completionTimeMs: 20_000,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when selectedOptionIndex is out of bounds', async () => {
      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);

      await expect(
        service.submitQuizAttempt(userId, 'big-o-and-trees', {
          answers: [{ questionId: q1Id, selectedOptionIndex: 4 }],
          completionTimeMs: 20_000,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('logs an error and still returns persisted AttemptResultDto when Redis pipeline fails', async () => {
      const submittedAt = new Date('2026-06-15T14:30:00.000Z');
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

      quizFindFirstMock.mockResolvedValueOnce(mockQuiz);
      submissionAggregateMock.mockResolvedValueOnce({ _max: { score: null } });
      submissionCreateMock.mockResolvedValueOnce({
        id: 'sub-redis-fail',
        submittedAt,
      });
      pipelineExecMock.mockRejectedValueOnce(new Error('Redis connection refused'));

      const result = await service.submitQuizAttempt(userId, 'big-o-and-trees', {
        answers: [{ questionId: q1Id, selectedOptionIndex: 1 }],
        completionTimeMs: 100_000,
      });

      expect(result.submissionId).toBe('sub-redis-fail');
      expect(result.score).toBe(100);
      expect(result.scoreDelta).toBe(100);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to sync leaderboard in Redis'),
      );
      expect(publishScoreUpdateMock).not.toHaveBeenCalled();

      loggerErrorSpy.mockRestore();
    });

    it('throws NotFoundException when quiz is missing or unpublished', async () => {
      quizFindFirstMock.mockResolvedValueOnce(null);

      await expect(
        service.submitQuizAttempt(userId, 'non-existent', {
          answers: [{ questionId: q1Id, selectedOptionIndex: 1 }],
          completionTimeMs: 20_000,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getMyScoreHistory', () => {
    it('returns paginated score submission history filtered by optional topic', async () => {
      const submittedAt = new Date('2026-06-15T14:30:00.000Z');
      submissionFindManyMock.mockResolvedValueOnce([
        {
          id: 'sub-1',
          score: 220,
          baseScore: 200,
          speedBonus: 20,
          scoreDelta: 220,
          correctCount: 2,
          totalQuestions: 2,
          completionTimeMs: 50_000,
          submittedAt,
          quiz: {
            slug: 'big-o-and-trees',
            title: 'Big-O & Trees',
            difficulty: Difficulty.EASY,
          },
          topic: {
            slug: 'algorithms',
            name: 'Algorithms & Data Structures',
          },
        },
      ]);
      submissionCountMock.mockResolvedValueOnce(1);

      const result = await service.getMyScoreHistory(userId, {
        topic: 'algorithms',
        page: 1,
        limit: 10,
      });

      expect(submissionFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId,
            topic: { slug: 'algorithms' },
          },
          skip: 0,
          take: 10,
          orderBy: { submittedAt: 'desc' },
        }),
      );
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.score).toBe(220);
    });
  });
});
