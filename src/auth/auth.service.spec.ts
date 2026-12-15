import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

const mockedArgon2 = jest.mocked(argon2);

describe('AuthService', () => {
  let service: AuthService;

  const userFindFirstMock = jest.fn();
  const userCreateMock = jest.fn();
  const refreshTokenFindUniqueMock = jest.fn();
  const refreshTokenCreateMock = jest.fn();
  const refreshTokenUpdateManyMock = jest.fn();
  const transactionMock = jest.fn();
  const signAsyncMock = jest.fn<Promise<string>, [Record<string, unknown>]>();

  const mockUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    username: 'coder_42',
    email: 'coder@example.com',
    displayName: 'Ada Lovelace',
    role: Role.USER,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    transactionMock.mockImplementation(
      async (
        callback: (tx: {
          refreshToken: {
            updateMany: typeof refreshTokenUpdateManyMock;
            create: typeof refreshTokenCreateMock;
          };
        }) => Promise<unknown>,
      ) =>
        callback({
          refreshToken: {
            updateMany: refreshTokenUpdateManyMock,
            create: refreshTokenCreateMock,
          },
        }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findFirst: userFindFirstMock,
              create: userCreateMock,
            },
            refreshToken: {
              findUnique: refreshTokenFindUniqueMock,
              create: refreshTokenCreateMock,
              updateMany: refreshTokenUpdateManyMock,
            },
            $transaction: transactionMock,
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync: signAsyncMock,
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: unknown) => {
              if (key === 'JWT_ACCESS_EXPIRES_IN') return '15m';
              if (key === 'JWT_REFRESH_EXPIRES_DAYS') return 7;
              return defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    it('registers a new user, hashes password with argon2id, and issues tokens', async () => {
      userFindFirstMock.mockResolvedValueOnce(null);
      mockedArgon2.hash.mockResolvedValueOnce('hashed-password');
      userCreateMock.mockResolvedValueOnce(mockUser);
      signAsyncMock.mockResolvedValueOnce('signed-access-token');
      refreshTokenCreateMock.mockResolvedValueOnce({ id: 'rt-1' });

      const result = await service.register({
        username: 'coder_42',
        email: 'CODER@EXAMPLE.COM',
        password: 'Str0ngP@ssword!',
        displayName: 'Ada Lovelace',
      });

      expect(mockedArgon2.hash).toHaveBeenCalledWith('Str0ngP@ssword!', {
        type: argon2.argon2id,
      });
      expect(userCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            username: 'coder_42',
            email: 'coder@example.com',
            passwordHash: 'hashed-password',
            displayName: 'Ada Lovelace',
            role: Role.USER,
          }) as Record<string, unknown>,
        }),
      );
      expect(refreshTokenCreateMock).toHaveBeenCalledTimes(1);
      expect(result.accessToken).toBe('signed-access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.tokenType).toBe('Bearer');
      expect(result.expiresIn).toBe('15m');
      expect(result.user).toEqual(mockUser);
    });

    it('throws ConflictException when email or username already exists', async () => {
      userFindFirstMock.mockResolvedValueOnce({
        email: 'coder@example.com',
        username: 'other_user',
      });

      await expect(
        service.register({
          username: 'coder_42',
          email: 'coder@example.com',
          password: 'Str0ngP@ssword!',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when Prisma raises P2002 on concurrent registration', async () => {
      userFindFirstMock.mockResolvedValueOnce(null);
      mockedArgon2.hash.mockResolvedValueOnce('hashed-password');
      userCreateMock.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.5.0',
        }),
      );

      await expect(
        service.register({
          username: 'coder_42',
          email: 'coder@example.com',
          password: 'Str0ngP@ssword!',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('authenticates user with valid credentials and returns tokens', async () => {
      userFindFirstMock.mockResolvedValueOnce({
        ...mockUser,
        passwordHash: 'stored-hash',
      });
      mockedArgon2.verify.mockResolvedValueOnce(true);
      signAsyncMock.mockResolvedValueOnce('signed-access-token');
      refreshTokenCreateMock.mockResolvedValueOnce({ id: 'rt-1' });

      const result = await service.login({
        identifier: 'coder@example.com',
        password: 'Str0ngP@ssword!',
      });

      expect(mockedArgon2.verify).toHaveBeenCalledWith('stored-hash', 'Str0ngP@ssword!');
      expect(result.accessToken).toBe('signed-access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.user).toEqual(mockUser);
    });

    it('throws UnauthorizedException on invalid password', async () => {
      userFindFirstMock.mockResolvedValueOnce({
        ...mockUser,
        passwordHash: 'stored-hash',
      });
      mockedArgon2.verify.mockResolvedValueOnce(false);

      await expect(
        service.login({
          identifier: 'coder_42',
          password: 'wrong-password',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));
    });

    it('performs timing-safe verify and throws UnauthorizedException when user does not exist', async () => {
      userFindFirstMock.mockResolvedValueOnce(null);
      mockedArgon2.verify.mockResolvedValueOnce(false);

      await expect(
        service.login({
          identifier: 'unknown@example.com',
          password: 'Str0ngP@ssword!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(mockedArgon2.verify).toHaveBeenCalledTimes(1);
      expect(mockedArgon2.verify).toHaveBeenCalledWith(expect.any(String), 'Str0ngP@ssword!');
    });
  });

  describe('refresh', () => {
    it('rotates a valid refresh token atomically and returns fresh tokens', async () => {
      const incomingToken = 'valid-refresh-token';
      const expectedHash = createHash('sha256').update(incomingToken).digest('hex');

      refreshTokenFindUniqueMock.mockResolvedValueOnce({
        id: 'rt-old',
        userId: mockUser.id,
        tokenHash: expectedHash,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: mockUser,
      });
      refreshTokenUpdateManyMock.mockResolvedValueOnce({ count: 1 });
      refreshTokenCreateMock.mockResolvedValueOnce({ id: 'rt-new' });
      signAsyncMock.mockResolvedValueOnce('new-access-token');

      const result = await service.refresh({ refreshToken: incomingToken });

      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(refreshTokenUpdateManyMock).toHaveBeenCalledWith({
        where: { id: 'rt-old', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(refreshTokenCreateMock).toHaveBeenCalledTimes(1);
      expect(result.accessToken).toBe('new-access-token');
      expect(result.refreshToken).not.toBe(incomingToken);
      expect(result.user).toEqual(mockUser);
    });

    it('throws UnauthorizedException for an expired refresh token', async () => {
      refreshTokenFindUniqueMock.mockResolvedValueOnce({
        id: 'rt-expired',
        userId: mockUser.id,
        tokenHash: 'hash',
        expiresAt: new Date(Date.now() - 1_000),
        revokedAt: null,
        user: mockUser,
      });

      await expect(service.refresh({ refreshToken: 'expired-token' })).rejects.toThrow(
        UnauthorizedException,
      );
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('revokes all active tokens for the user when a revoked refresh token is reused', async () => {
      refreshTokenFindUniqueMock.mockResolvedValueOnce({
        id: 'rt-reused',
        userId: mockUser.id,
        tokenHash: 'hash',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(Date.now() - 10_000),
        user: mockUser,
      });
      refreshTokenUpdateManyMock.mockResolvedValueOnce({ count: 2 });

      await expect(service.refresh({ refreshToken: 'reused-token' })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(refreshTokenUpdateManyMock).toHaveBeenCalledWith({
        where: { userId: mockUser.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException on concurrent refresh race when updateMany count is 0', async () => {
      refreshTokenFindUniqueMock.mockResolvedValueOnce({
        id: 'rt-raced',
        userId: mockUser.id,
        tokenHash: 'hash',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: mockUser,
      });
      refreshTokenUpdateManyMock.mockResolvedValueOnce({ count: 0 });

      await expect(service.refresh({ refreshToken: 'raced-token' })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(refreshTokenCreateMock).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('hashes the refresh token and marks it revoked', async () => {
      const token = 'session-refresh-token';
      const expectedHash = createHash('sha256').update(token).digest('hex');
      refreshTokenUpdateManyMock.mockResolvedValueOnce({ count: 1 });

      await service.logout({ refreshToken: token });

      expect(refreshTokenUpdateManyMock).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });
  });

  describe('logoutAll', () => {
    it('revokes all active refresh tokens for the user', async () => {
      refreshTokenUpdateManyMock.mockResolvedValueOnce({ count: 3 });

      await service.logoutAll(mockUser.id);

      expect(refreshTokenUpdateManyMock).toHaveBeenCalledWith({
        where: { userId: mockUser.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });
  });
});
