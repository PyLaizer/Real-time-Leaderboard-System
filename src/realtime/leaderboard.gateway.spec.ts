import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { Socket } from 'socket.io';
import { LeaderboardGateway } from './leaderboard.gateway';
import { RealtimeService } from './realtime.service';

describe('LeaderboardGateway', () => {
  let gateway: LeaderboardGateway;

  const setServerMock = jest.fn();
  const verifyAsyncMock = jest.fn();

  const createMockSocket = (overrides?: {
    auth?: Record<string, unknown>;
    headers?: Record<string, string>;
    rooms?: Set<string>;
  }): {
    socket: Socket;
    joinMock: jest.Mock;
    leaveMock: jest.Mock;
    data: Record<string, unknown>;
    rooms: Set<string>;
  } => {
    const joinMock = jest.fn().mockResolvedValue(undefined);
    const leaveMock = jest.fn().mockResolvedValue(undefined);
    const data: Record<string, unknown> = {};
    const rooms = overrides?.rooms ?? new Set<string>(['sock-1']);

    const socket = {
      id: 'sock-1',
      data,
      rooms,
      handshake: {
        auth: overrides?.auth ?? {},
        headers: overrides?.headers ?? {},
      },
      join: joinMock,
      leave: leaveMock,
    } as unknown as Socket;

    return { socket, joinMock, leaveMock, data, rooms };
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaderboardGateway,
        {
          provide: RealtimeService,
          useValue: {
            setServer: setServerMock,
          },
        },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: verifyAsyncMock,
          },
        },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: jest.fn(() => 'test-secret-key-at-least-32-characters-long'),
          },
        },
      ],
    }).compile();

    gateway = module.get<LeaderboardGateway>(LeaderboardGateway);
  });

  describe('handleConnection', () => {
    it('joins user room when a valid JWT is provided in handshake auth', async () => {
      verifyAsyncMock.mockResolvedValueOnce({
        sub: 'u-42',
        username: 'ada',
        role: Role.USER,
      });
      const { socket, joinMock, data } = createMockSocket({
        auth: { token: 'Bearer valid-jwt-token' },
      });

      await gateway.handleConnection(socket);

      expect(verifyAsyncMock).toHaveBeenCalledWith('valid-jwt-token', {
        secret: 'test-secret-key-at-least-32-characters-long',
      });
      expect(data.userId).toBe('u-42');
      expect(joinMock).toHaveBeenCalledWith('user:u-42');
    });

    it('continues as guest without joining user room when JWT is invalid', async () => {
      const loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
      verifyAsyncMock.mockRejectedValueOnce(new Error('jwt expired'));
      const { socket, joinMock, data } = createMockSocket({
        headers: { authorization: 'Bearer expired-token' },
      });

      await gateway.handleConnection(socket);

      expect(data.userId).toBeUndefined();
      expect(joinMock).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalled();
      loggerWarnSpy.mockRestore();
    });

    it('connects cleanly as guest when no token is provided', async () => {
      const { socket, joinMock } = createMockSocket();

      await gateway.handleConnection(socket);

      expect(verifyAsyncMock).not.toHaveBeenCalled();
      expect(joinMock).not.toHaveBeenCalled();
    });
  });

  describe('handleSubscribe', () => {
    it('subscribes client to global leaderboard room with default all_time period', async () => {
      const { socket, joinMock } = createMockSocket();

      const ack = await gateway.handleSubscribe(socket, { scope: 'global' });

      expect(joinMock).toHaveBeenCalledWith('leaderboard:global:all_time');
      expect(ack).toEqual({ status: 'subscribed', room: 'leaderboard:global:all_time' });
    });

    it('subscribes client to topic leaderboard room when valid topicSlug is provided', async () => {
      const { socket, joinMock } = createMockSocket();

      const ack = await gateway.handleSubscribe(socket, {
        scope: 'topic',
        period: 'daily',
        topicSlug: 'Algorithms',
      });

      expect(joinMock).toHaveBeenCalledWith('leaderboard:topic:algorithms:daily');
      expect(ack).toEqual({ status: 'subscribed', room: 'leaderboard:topic:algorithms:daily' });
    });

    it('returns error without joining when scope is topic and topicSlug is missing', async () => {
      const { socket, joinMock } = createMockSocket();

      const ack = await gateway.handleSubscribe(socket, {
        scope: 'topic',
        period: 'weekly',
      });

      expect(joinMock).not.toHaveBeenCalled();
      expect(ack.status).toBe('error');
      expect(ack.message).toBeDefined();
    });

    it('rejects array payloads with error status', async () => {
      const { socket, joinMock } = createMockSocket();

      const ack = await gateway.handleSubscribe(socket, []);

      expect(joinMock).not.toHaveBeenCalled();
      expect(ack).toEqual({ status: 'error', message: 'Payload must be a JSON object' });
    });

    it('rejects subscription when socket reaches maximum room limit', async () => {
      const fullRooms = new Set<string>(Array.from({ length: 30 }, (_, i) => `room:${i}`));
      const { socket, joinMock } = createMockSocket({ rooms: fullRooms });

      const ack = await gateway.handleSubscribe(socket, { scope: 'global', period: 'daily' });

      expect(joinMock).not.toHaveBeenCalled();
      expect(ack).toEqual({
        status: 'error',
        message: 'Maximum room subscription limit reached',
      });
    });
  });

  describe('handleUnsubscribe', () => {
    it('leaves the requested leaderboard room', async () => {
      const { socket, leaveMock } = createMockSocket();

      const ack = await gateway.handleUnsubscribe(socket, {
        scope: 'global',
        period: 'monthly',
      });

      expect(leaveMock).toHaveBeenCalledWith('leaderboard:global:monthly');
      expect(ack).toEqual({ status: 'unsubscribed', room: 'leaderboard:global:monthly' });
    });
  });
});
