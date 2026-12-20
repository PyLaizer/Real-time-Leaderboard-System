import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  let service: ReportsService;

  const topicFindUniqueMock = jest.fn();
  const topicFindManyMock = jest.fn();
  const userFindUniqueMock = jest.fn();
  const userFindManyMock = jest.fn();
  const submissionGroupByMock = jest.fn();
  const submissionAggregateMock = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        {
          provide: PrismaService,
          useValue: {
            topic: {
              findUnique: topicFindUniqueMock,
              findMany: topicFindManyMock,
            },
            user: {
              findUnique: userFindUniqueMock,
              findMany: userFindManyMock,
            },
            scoreSubmission: {
              groupBy: submissionGroupByMock,
              aggregate: submissionAggregateMock,
            },
          },
        },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  describe('resolveDateRange', () => {
    it('defaults to an inclusive 7-day UTC range when omitted', () => {
      const range = service.resolveDateRange();
      const diffDays = Math.round(
        (range.toDate.getTime() - range.fromDate.getTime() + 1) / 86_400_000,
      );

      expect(diffDays).toBe(7);
      expect(range.fromDate.toISOString().endsWith('T00:00:00.000Z')).toBe(true);
      expect(range.toDate.toISOString().endsWith('T23:59:59.999Z')).toBe(true);
    });

    it('rejects invalid calendar dates like 2026-02-31', () => {
      expect(() => service.resolveDateRange('2026-02-01', '2026-02-31')).toThrow(
        new BadRequestException('Invalid calendar date'),
      );
    });

    it('rejects ranges where from > to', () => {
      expect(() => service.resolveDateRange('2026-06-20', '2026-06-15')).toThrow(
        new BadRequestException('from date cannot be after to date'),
      );
    });

    it('rejects ranges exceeding 366 calendar days', () => {
      expect(() => service.resolveDateRange('2025-01-01', '2026-01-02')).toThrow(
        new BadRequestException('Date range cannot exceed 366 days'),
      );
    });
  });

  describe('getTopPlayersReport', () => {
    it('returns ranked top players for a custom date range and topic filter', async () => {
      const lastSubmittedAt = new Date('2026-06-15T14:30:00.000Z');
      topicFindUniqueMock.mockResolvedValueOnce({ id: 'topic-algo' });
      submissionGroupByMock.mockResolvedValueOnce([
        {
          userId: 'u-1',
          _sum: { scoreDelta: 550, correctCount: 11, totalQuestions: 12 },
          _avg: { score: 295.333 },
          _max: { score: 345, submittedAt: lastSubmittedAt },
          _count: { _all: 3 },
        },
      ]);
      userFindManyMock.mockResolvedValueOnce([
        { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
      ]);

      const result = await service.getTopPlayersReport({
        from: '2026-06-09',
        to: '2026-06-15',
        topic: 'Algorithms',
        limit: 10,
        format: 'json',
      });

      expect(topicFindUniqueMock).toHaveBeenCalledWith({
        where: { slug: 'algorithms' },
        select: { id: true },
      });
      expect(result).toEqual({
        from: '2026-06-09',
        to: '2026-06-15',
        topicSlug: 'algorithms',
        limit: 10,
        entries: [
          {
            rank: 1,
            userId: 'u-1',
            username: 'ada',
            displayName: 'Ada Lovelace',
            totalPointsGained: 550,
            attemptsCount: 3,
            averageScore: 295.33,
            averageAccuracy: 91.67,
            bestScore: 345,
            lastSubmittedAt,
          },
        ],
      });
    });

    it('skips user DB lookup when no submissions exist in range', async () => {
      submissionGroupByMock.mockResolvedValueOnce([]);

      const result = await service.getTopPlayersReport({
        from: '2026-06-09',
        to: '2026-06-15',
        limit: 10,
        format: 'json',
      });

      expect(result.entries).toEqual([]);
      expect(userFindManyMock).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when topic filter does not exist', async () => {
      topicFindUniqueMock.mockResolvedValueOnce(null);

      await expect(
        service.getTopPlayersReport({
          from: '2026-06-09',
          to: '2026-06-15',
          topic: 'nonexistent',
          limit: 10,
          format: 'json',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getTopicsSummaryReport', () => {
    it('computes unique players, top player per topic, and handles zero-activity topics', async () => {
      topicFindManyMock.mockResolvedValueOnce([
        { id: 't-1', slug: 'algorithms', name: 'Algorithms' },
        { id: 't-2', slug: 'sql', name: 'SQL' },
      ]);
      submissionGroupByMock
        .mockResolvedValueOnce([
          {
            topicId: 't-1',
            _sum: { scoreDelta: 900 },
            _avg: { score: 300 },
            _count: { _all: 3 },
          },
        ])
        .mockResolvedValueOnce([
          {
            topicId: 't-1',
            userId: 'u-1',
            _sum: { scoreDelta: 600 },
            _max: { submittedAt: new Date('2026-06-15T10:00:00Z') },
          },
          {
            topicId: 't-1',
            userId: 'u-2',
            _sum: { scoreDelta: 300 },
            _max: { submittedAt: new Date('2026-06-15T11:00:00Z') },
          },
        ]);
      userFindManyMock.mockResolvedValueOnce([
        { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
      ]);

      const result = await service.getTopicsSummaryReport({
        from: '2026-06-09',
        to: '2026-06-15',
      });

      expect(result.topics).toEqual([
        {
          topicId: 't-1',
          topicSlug: 'algorithms',
          topicName: 'Algorithms',
          attemptsCount: 3,
          uniquePlayersCount: 2,
          totalPointsAwarded: 900,
          averageScore: 300,
          topPlayer: {
            userId: 'u-1',
            username: 'ada',
            displayName: 'Ada Lovelace',
            totalPointsGained: 600,
          },
        },
        {
          topicId: 't-2',
          topicSlug: 'sql',
          topicName: 'SQL',
          attemptsCount: 0,
          uniquePlayersCount: 0,
          totalPointsAwarded: 0,
          averageScore: 0,
          topPlayer: null,
        },
      ]);
    });
  });

  describe('getMyStats & getUserStatsByUsername', () => {
    const mockUser = { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' };

    it('returns full lifetime stats and topic breakdown without redundant user DB lookup in getMyStats', async () => {
      submissionAggregateMock.mockResolvedValueOnce({
        _sum: { scoreDelta: 750, correctCount: 9, totalQuestions: 10 },
        _avg: { score: 250.5, completionTimeMs: 42123.6 },
        _max: { score: 345 },
        _count: { _all: 4 },
      });
      submissionGroupByMock
        .mockResolvedValueOnce([{ quizId: 'q-1' }, { quizId: 'q-2' }])
        .mockResolvedValueOnce([
          {
            topicId: 't-1',
            _sum: { scoreDelta: 750, correctCount: 9, totalQuestions: 10 },
            _avg: { score: 250.5 },
            _max: { score: 345 },
            _count: { _all: 4 },
          },
        ]);
      topicFindManyMock.mockResolvedValueOnce([
        { id: 't-1', slug: 'algorithms', name: 'Algorithms' },
      ]);

      const result = await service.getMyStats(mockUser);

      expect(userFindUniqueMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        user: mockUser,
        totalPointsEarned: 750,
        quizzesCompleted: 2,
        totalAttempts: 4,
        overallAccuracyPercent: 90,
        averageScore: 250.5,
        averageCompletionTimeMs: 42124,
        personalBestScore: 345,
        topicBreakdown: [
          {
            topicId: 't-1',
            topicSlug: 'algorithms',
            topicName: 'Algorithms',
            totalPointsEarned: 750,
            attemptsCount: 4,
            averageScore: 250.5,
            bestScore: 345,
            accuracyPercent: 90,
          },
        ],
      });
    });

    it('normalizes username to lowercase in getUserStatsByUsername', async () => {
      userFindUniqueMock.mockResolvedValueOnce(mockUser);
      submissionAggregateMock.mockResolvedValueOnce({
        _sum: { scoreDelta: null, correctCount: null, totalQuestions: null },
        _avg: { score: null, completionTimeMs: null },
        _max: { score: null },
        _count: { _all: 0 },
      });
      submissionGroupByMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      const result = await service.getUserStatsByUsername('  ADA ');

      expect(userFindUniqueMock).toHaveBeenCalledWith({
        where: { username: 'ada' },
        select: { id: true, username: true, displayName: true },
      });
      expect(topicFindManyMock).not.toHaveBeenCalled();
      expect(result.totalAttempts).toBe(0);
      expect(result.topicBreakdown).toEqual([]);
    });

    it('throws NotFoundException when username does not exist', async () => {
      userFindUniqueMock.mockResolvedValueOnce(null);

      await expect(service.getUserStatsByUsername('ghost')).rejects.toThrow(NotFoundException);
    });
  });
});
