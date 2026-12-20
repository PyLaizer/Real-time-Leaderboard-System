import {
  BadRequestException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { LeaderboardsService } from './leaderboards.service';

describe('LeaderboardsService', () => {
  let service: LeaderboardsService;

  const userFindUniqueMock = jest.fn();
  const userFindManyMock = jest.fn();
  const topicFindUniqueMock = jest.fn();

  const pipelineZrevrangeMock = jest.fn();
  const pipelineZrevrankMock = jest.fn();
  const pipelineZscoreMock = jest.fn();
  const pipelineZcardMock = jest.fn();
  const pipelineExecMock = jest.fn();
  const pipelineFactoryMock = jest.fn();
  const directZrevrangeMock = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();

    pipelineFactoryMock.mockReturnValue({
      zrevrange: pipelineZrevrangeMock,
      zrevrank: pipelineZrevrankMock,
      zscore: pipelineZscoreMock,
      zcard: pipelineZcardMock,
      exec: pipelineExecMock,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaderboardsService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: userFindUniqueMock,
              findMany: userFindManyMock,
            },
            topic: {
              findUnique: topicFindUniqueMock,
            },
          },
        },
        {
          provide: RedisService,
          useValue: {
            getClient: () => ({
              pipeline: pipelineFactoryMock,
              zrevrange: directZrevrangeMock,
            }),
          },
        },
      ],
    }).compile();

    service = module.get<LeaderboardsService>(LeaderboardsService);
  });

  describe('getGlobalLeaderboard', () => {
    it('returns paginated entries enriched with user profiles and 1-based ranks', async () => {
      pipelineExecMock.mockResolvedValueOnce([
        [null, ['u-1', '500.91234', 'u-2', '420.51234']],
        [null, 25],
      ]);
      userFindManyMock.mockResolvedValueOnce([
        { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
        { id: 'u-2', username: 'grace', displayName: 'Grace Hopper' },
      ]);

      const result = await service.getGlobalLeaderboard({
        period: 'daily',
        date: '2026-06-15',
        page: 2,
        limit: 2,
      });

      expect(pipelineZrevrangeMock).toHaveBeenCalledWith(
        'leaderboard:global:daily:2026-06-15',
        2,
        3,
        'WITHSCORES',
      );
      expect(pipelineZcardMock).toHaveBeenCalledWith('leaderboard:global:daily:2026-06-15');
      expect(result).toEqual({
        scope: 'global',
        topicSlug: null,
        period: 'daily',
        leaderboardKey: 'leaderboard:global:daily:2026-06-15',
        totalPlayers: 25,
        page: 2,
        limit: 2,
        entries: [
          {
            rank: 3,
            userId: 'u-1',
            username: 'ada',
            displayName: 'Ada Lovelace',
            score: 500,
          },
          {
            rank: 4,
            userId: 'u-2',
            username: 'grace',
            displayName: 'Grace Hopper',
            score: 420,
          },
        ],
      });
    });

    it('returns empty entries without querying PostgreSQL when leaderboard is empty', async () => {
      pipelineExecMock.mockResolvedValueOnce([
        [null, []],
        [null, 0],
      ]);

      const result = await service.getGlobalLeaderboard({
        period: 'all_time',
        page: 1,
        limit: 20,
      });

      expect(result.entries).toEqual([]);
      expect(result.totalPlayers).toBe(0);
      expect(userFindManyMock).not.toHaveBeenCalled();
    });

    it('throws BadRequestException for an invalid calendar date such as 2026-02-31', async () => {
      await expect(
        service.getGlobalLeaderboard({
          period: 'daily',
          date: '2026-02-31',
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(new BadRequestException('Invalid calendar date'));

      expect(pipelineFactoryMock).not.toHaveBeenCalled();
    });

    it('uses fallback profile values when a ranked user row no longer exists', async () => {
      pipelineExecMock.mockResolvedValueOnce([
        [null, ['deleted-user', '300.5']],
        [null, 1],
      ]);
      userFindManyMock.mockResolvedValueOnce([]);

      const result = await service.getGlobalLeaderboard({
        period: 'all_time',
        page: 1,
        limit: 10,
      });

      expect(result.entries).toEqual([
        {
          rank: 1,
          userId: 'deleted-user',
          username: 'unknown',
          displayName: 'Unknown Player',
          score: 300,
        },
      ]);
    });

    it('throws ServiceUnavailableException when Redis pipeline rejects', async () => {
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      pipelineExecMock.mockRejectedValueOnce(new Error('Redis connection refused'));

      await expect(
        service.getGlobalLeaderboard({
          period: 'all_time',
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(loggerErrorSpy).toHaveBeenCalled();
      loggerErrorSpy.mockRestore();
    });

    it('throws ServiceUnavailableException when Redis pipeline returns a command error', async () => {
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      pipelineExecMock.mockResolvedValueOnce([
        [new Error('WRONGTYPE Operation against a key holding the wrong kind of value'), null],
        [null, 0],
      ]);

      await expect(
        service.getGlobalLeaderboard({
          period: 'all_time',
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(loggerErrorSpy).toHaveBeenCalled();
      loggerErrorSpy.mockRestore();
    });
  });

  describe('getTopicLeaderboard', () => {
    it('returns topic-scoped leaderboard when topic exists', async () => {
      topicFindUniqueMock.mockResolvedValueOnce({ id: 'topic-1' });
      pipelineExecMock.mockResolvedValueOnce([
        [null, ['u-1', '340.8']],
        [null, 1],
      ]);
      userFindManyMock.mockResolvedValueOnce([
        { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
      ]);

      const result = await service.getTopicLeaderboard('Algorithms', {
        period: 'monthly',
        date: '2026-06-15',
        page: 1,
        limit: 10,
      });

      expect(topicFindUniqueMock).toHaveBeenCalledWith({
        where: { slug: 'algorithms' },
        select: { id: true },
      });
      expect(result.scope).toBe('topic');
      expect(result.topicSlug).toBe('algorithms');
      expect(result.leaderboardKey).toBe('leaderboard:topic:algorithms:monthly:2026-06');
      expect(result.entries).toHaveLength(1);
    });

    it('throws NotFoundException when topic slug does not exist', async () => {
      topicFindUniqueMock.mockResolvedValueOnce(null);

      await expect(
        service.getTopicLeaderboard('unknown-topic', {
          period: 'all_time',
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(pipelineFactoryMock).not.toHaveBeenCalled();
    });
  });

  describe('getMyRank', () => {
    const currentUser = { id: 'u-2', username: 'grace', displayName: 'Grace Hopper' };

    it('returns ranked standing with ±radius nearby window clamped at 0 and isCurrentUser flagged', async () => {
      pipelineExecMock.mockResolvedValueOnce([
        [null, 1], // 0-based rankIndex = 1 -> rank 2
        [null, '420.77'],
        [null, 10],
      ]);
      directZrevrangeMock.mockResolvedValueOnce(['u-1', '500.9', 'u-2', '420.77', 'u-3', '300.2']);
      userFindManyMock.mockResolvedValueOnce([
        { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
        currentUser,
        { id: 'u-3', username: 'linus', displayName: 'Linus Torvalds' },
      ]);

      const result = await service.getMyRank(currentUser, {
        period: 'all_time',
        radius: 5,
      });

      expect(userFindUniqueMock).not.toHaveBeenCalled();
      // start = max(0, 1 - 5) = 0, stop = 1 + 5 = 6
      expect(directZrevrangeMock).toHaveBeenCalledWith(
        'leaderboard:global:all_time',
        0,
        6,
        'WITHSCORES',
      );
      expect(result.ranked).toBe(true);
      expect(result.rank).toBe(2);
      expect(result.score).toBe(420);
      expect(result.percentile).toBe(90);
      expect(result.totalPlayers).toBe(10);
      expect(result.nearby).toEqual([
        {
          rank: 1,
          userId: 'u-1',
          username: 'ada',
          displayName: 'Ada Lovelace',
          score: 500,
          isCurrentUser: false,
        },
        {
          rank: 2,
          userId: 'u-2',
          username: 'grace',
          displayName: 'Grace Hopper',
          score: 420,
          isCurrentUser: true,
        },
        {
          rank: 3,
          userId: 'u-3',
          username: 'linus',
          displayName: 'Linus Torvalds',
          score: 300,
          isCurrentUser: false,
        },
      ]);
    });

    it('returns unranked response with empty nearby array when user has no score yet', async () => {
      pipelineExecMock.mockResolvedValueOnce([
        [null, null],
        [null, null],
        [null, 10],
      ]);

      const result = await service.getMyRank(currentUser, {
        period: 'all_time',
        radius: 5,
      });

      expect(result).toEqual({
        scope: 'global',
        topicSlug: null,
        period: 'all_time',
        leaderboardKey: 'leaderboard:global:all_time',
        user: currentUser,
        ranked: false,
        rank: null,
        score: null,
        percentile: null,
        totalPlayers: 10,
        nearby: [],
      });
      expect(directZrevrangeMock).not.toHaveBeenCalled();
    });

    it('supports topic-scoped rank query', async () => {
      topicFindUniqueMock.mockResolvedValueOnce({ id: 'topic-sql' });
      pipelineExecMock.mockResolvedValueOnce([
        [null, 0],
        [null, '310.5'],
        [null, 1],
      ]);
      directZrevrangeMock.mockResolvedValueOnce([currentUser.id, '310.5']);
      userFindManyMock.mockResolvedValueOnce([currentUser]);

      const result = await service.getMyRank(currentUser, {
        period: 'weekly',
        date: '2026-06-15',
        topic: 'sql',
        radius: 3,
      });

      expect(result.scope).toBe('topic');
      expect(result.topicSlug).toBe('sql');
      expect(result.leaderboardKey).toBe('leaderboard:topic:sql:weekly:2026-W25');
      expect(result.rank).toBe(1);
      expect(result.percentile).toBe(100);
    });

    it('throws NotFoundException when topic filter does not exist', async () => {
      topicFindUniqueMock.mockResolvedValueOnce(null);

      await expect(
        service.getMyRank(currentUser, {
          period: 'all_time',
          topic: 'missing-topic',
          radius: 5,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getUserRankByUsername', () => {
    const targetUser = { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' };

    it('normalizes username to lowercase and returns ranked standing', async () => {
      userFindUniqueMock.mockResolvedValueOnce(targetUser);
      pipelineExecMock.mockResolvedValueOnce([
        [null, 0],
        [null, '600.9'],
        [null, 4],
      ]);

      const result = await service.getUserRankByUsername('  ADA ', {
        period: 'all_time',
      });

      expect(userFindUniqueMock).toHaveBeenCalledWith({
        where: { username: 'ada' },
        select: { id: true, username: true, displayName: true },
      });
      expect(result).toEqual({
        scope: 'global',
        topicSlug: null,
        period: 'all_time',
        leaderboardKey: 'leaderboard:global:all_time',
        user: targetUser,
        ranked: true,
        rank: 1,
        score: 600,
        percentile: 100,
        totalPlayers: 4,
      });
    });

    it('returns unranked standing when user has not scored on the requested board', async () => {
      userFindUniqueMock.mockResolvedValueOnce(targetUser);
      pipelineExecMock.mockResolvedValueOnce([
        [null, null],
        [null, null],
        [null, 4],
      ]);

      const result = await service.getUserRankByUsername('ada', {
        period: 'daily',
        date: '2026-06-15',
      });

      expect(result.ranked).toBe(false);
      expect(result.rank).toBeNull();
      expect(result.score).toBeNull();
      expect(result.percentile).toBeNull();
      expect(result.totalPlayers).toBe(4);
    });

    it('throws NotFoundException when username does not exist', async () => {
      userFindUniqueMock.mockResolvedValueOnce(null);

      await expect(
        service.getUserRankByUsername('ghost_user', {
          period: 'all_time',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
