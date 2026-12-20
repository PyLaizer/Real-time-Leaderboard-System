import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Server } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { REALTIME_EVENTS } from './realtime.constants';
import { RealtimeService } from './realtime.service';
import { ScoreUpdateEventInput } from './realtime.types';

describe('RealtimeService', () => {
  let service: RealtimeService;

  const userFindManyMock = jest.fn();

  const pipelineZrevrangeMock = jest.fn();
  const pipelineZcardMock = jest.fn();
  const pipelineZrevrankMock = jest.fn();
  const pipelineZscoreMock = jest.fn();
  const pipelineExecMock = jest.fn();
  const pipelineFactoryMock = jest.fn();

  const emitMock = jest.fn();
  const toMock = jest.fn();

  const baseInput: ScoreUpdateEventInput = {
    userId: 'u-1',
    topicSlug: 'algorithms',
    quizSlug: 'big-o-and-trees',
    score: 220,
    scoreDelta: 220,
    submittedAt: new Date('2026-06-15T14:30:00.000Z'),
    previousGlobalRank: 5,
    previousTopicRank: null,
  };

  const buildBoardPipelineResults = (overrides?: {
    globalAllTimeRank?: number;
    topicAllTimeRank?: number;
  }): [Error | null, unknown][] => {
    const globalAllTimeRank = overrides?.globalAllTimeRank ?? 1; // 0-based -> rank 2
    const topicAllTimeRank = overrides?.topicAllTimeRank ?? 0; // 0-based -> rank 1

    // 8 boards in order: (global, topic) for all_time, daily, weekly, monthly
    // Each board has 4 commands: zrevrange, zcard, zrevrank, zscore
    const tuples: [Error | null, unknown][] = [
      // global:all_time
      [null, ['u-2', '600.9', 'u-1', '520.9']],
      [null, 10],
      [null, globalAllTimeRank],
      [null, '520.9'],
      // topic:all_time
      [null, ['u-1', '220.9']],
      [null, 4],
      [null, topicAllTimeRank],
      [null, '220.9'],
    ];

    // Remaining 6 boards (daily, weekly, monthly x global/topic)
    for (let i = 0; i < 6; i++) {
      tuples.push([null, ['u-1', '220.9']], [null, 3], [null, 0], [null, '220.9']);
    }

    return tuples;
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    toMock.mockReturnValue({ emit: emitMock });

    pipelineFactoryMock.mockReturnValue({
      zrevrange: pipelineZrevrangeMock,
      zcard: pipelineZcardMock,
      zrevrank: pipelineZrevrankMock,
      zscore: pipelineZscoreMock,
      exec: pipelineExecMock,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RealtimeService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findMany: userFindManyMock,
            },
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
      ],
    }).compile();

    service = module.get<RealtimeService>(RealtimeService);
  });

  it('no-ops cleanly when Socket.IO server is not attached', async () => {
    await service.publishScoreUpdate(baseInput);

    expect(userFindManyMock).not.toHaveBeenCalled();
    expect(pipelineFactoryMock).not.toHaveBeenCalled();
    expect(toMock).not.toHaveBeenCalled();
  });

  it('uses 1 Redis pipeline and 1 DB query to emit leaderboard.updated to all 8 rooms and rank.changed on rank change', async () => {
    service.setServer({ to: toMock } as unknown as Server);

    pipelineExecMock.mockResolvedValueOnce(buildBoardPipelineResults());
    userFindManyMock.mockResolvedValueOnce([
      { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
      { id: 'u-2', username: 'grace', displayName: 'Grace Hopper' },
    ]);

    await service.publishScoreUpdate(baseInput);

    expect(pipelineFactoryMock).toHaveBeenCalledTimes(1);
    expect(pipelineExecMock).toHaveBeenCalledTimes(1);
    expect(pipelineZrevrangeMock).toHaveBeenCalledTimes(8);
    expect(pipelineZcardMock).toHaveBeenCalledTimes(8);
    expect(pipelineZrevrankMock).toHaveBeenCalledTimes(8);
    expect(pipelineZscoreMock).toHaveBeenCalledTimes(8);
    expect(userFindManyMock).toHaveBeenCalledTimes(1);

    expect(toMock).toHaveBeenCalledWith('leaderboard:global:all_time');
    expect(toMock).toHaveBeenCalledWith('leaderboard:global:daily');
    expect(toMock).toHaveBeenCalledWith('leaderboard:global:weekly');
    expect(toMock).toHaveBeenCalledWith('leaderboard:global:monthly');
    expect(toMock).toHaveBeenCalledWith('leaderboard:topic:algorithms:all_time');
    expect(toMock).toHaveBeenCalledWith('leaderboard:topic:algorithms:daily');
    expect(toMock).toHaveBeenCalledWith('leaderboard:topic:algorithms:weekly');
    expect(toMock).toHaveBeenCalledWith('leaderboard:topic:algorithms:monthly');
    expect(toMock).toHaveBeenCalledWith('user:u-1');

    const leaderboardEmitCalls = emitMock.mock.calls.filter(
      ([event]) => event === REALTIME_EVENTS.LEADERBOARD_UPDATED,
    );
    expect(leaderboardEmitCalls).toHaveLength(8);

    const rankChangedCalls = (emitMock.mock.calls as [string, unknown][]).filter(
      ([event]) => event === REALTIME_EVENTS.RANK_CHANGED,
    );
    expect(rankChangedCalls).toHaveLength(2);
    expect(rankChangedCalls[0]?.[1]).toEqual(
      expect.objectContaining({
        scope: 'global',
        topicSlug: null,
        period: 'all_time',
        previousRank: 5,
        newRank: 2,
        score: 520,
        scoreDelta: 220,
        rankDelta: 3,
      }),
    );
    expect(rankChangedCalls[1]?.[1]).toEqual(
      expect.objectContaining({
        scope: 'topic',
        topicSlug: 'algorithms',
        period: 'all_time',
        previousRank: null,
        newRank: 1,
        score: 220,
        scoreDelta: 220,
        rankDelta: null,
      }),
    );
  });

  it('skips rank.changed when previousRank equals newRank', async () => {
    service.setServer({ to: toMock } as unknown as Server);

    pipelineExecMock.mockResolvedValueOnce(
      buildBoardPipelineResults({ globalAllTimeRank: 1, topicAllTimeRank: 0 }),
    );
    userFindManyMock.mockResolvedValueOnce([
      { id: 'u-1', username: 'ada', displayName: 'Ada Lovelace' },
      { id: 'u-2', username: 'grace', displayName: 'Grace Hopper' },
    ]);

    await service.publishScoreUpdate({
      ...baseInput,
      previousGlobalRank: 2,
      previousTopicRank: 1,
    });

    const rankChangedCalls = (emitMock.mock.calls as [string, unknown][]).filter(
      ([event]) => event === REALTIME_EVENTS.RANK_CHANGED,
    );
    expect(rankChangedCalls).toHaveLength(0);
  });

  it('catches and logs errors without throwing to callers', async () => {
    const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    service.setServer({ to: toMock } as unknown as Server);
    pipelineExecMock.mockRejectedValueOnce(new Error('Redis temporarily unavailable'));

    await expect(service.publishScoreUpdate(baseInput)).resolves.toBeUndefined();
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to publish realtime score update'),
    );

    loggerErrorSpy.mockRestore();
  });
});
