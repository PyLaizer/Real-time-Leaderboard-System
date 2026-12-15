import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;

  const findUniqueMock = jest.fn();
  const updateMock = jest.fn();

  const privateProfile = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    username: 'coder_42',
    email: 'coder@example.com',
    displayName: 'Ada Lovelace',
    role: Role.USER,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: findUniqueMock,
              update: updateMock,
            },
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('getMe', () => {
    it('returns the private profile for an existing user', async () => {
      findUniqueMock.mockResolvedValueOnce(privateProfile);

      const result = await service.getMe(privateProfile.id);

      expect(result).toEqual(privateProfile);
      expect(findUniqueMock).toHaveBeenCalledWith({
        where: { id: privateProfile.id },
        select: {
          id: true,
          username: true,
          email: true,
          displayName: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });

    it('throws NotFoundException when the user does not exist', async () => {
      findUniqueMock.mockResolvedValueOnce(null);

      await expect(service.getMe('missing-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateMe', () => {
    it('updates username and displayName and returns the updated private profile', async () => {
      const updated = {
        ...privateProfile,
        username: 'coder_99',
        displayName: 'Grace Hopper',
      };
      updateMock.mockResolvedValueOnce(updated);

      const result = await service.updateMe(privateProfile.id, {
        username: 'coder_99',
        displayName: 'Grace Hopper',
      });

      expect(updateMock).toHaveBeenCalledWith({
        where: { id: privateProfile.id },
        data: { username: 'coder_99', displayName: 'Grace Hopper' },
        select: {
          id: true,
          username: true,
          email: true,
          displayName: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      expect(result).toEqual(updated);
    });

    it('returns current profile without calling prisma.user.update when payload is empty', async () => {
      findUniqueMock.mockResolvedValueOnce(privateProfile);

      const result = await service.updateMe(privateProfile.id, {});

      expect(updateMock).not.toHaveBeenCalled();
      expect(findUniqueMock).toHaveBeenCalledTimes(1);
      expect(result).toEqual(privateProfile);
    });

    it('throws ConflictException when updating to an already taken username', async () => {
      updateMock.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.5.0',
        }),
      );

      await expect(service.updateMe(privateProfile.id, { username: 'taken_name' })).rejects.toThrow(
        new ConflictException('Username is already taken'),
      );
    });
  });

  describe('getPublicProfile', () => {
    it('returns safe public fields only and excludes email, passwordHash, and role', async () => {
      const publicProfile = {
        id: privateProfile.id,
        username: privateProfile.username,
        displayName: privateProfile.displayName,
        createdAt: privateProfile.createdAt,
      };
      findUniqueMock.mockResolvedValueOnce(publicProfile);

      const result = await service.getPublicProfile('coder_42');

      expect(findUniqueMock).toHaveBeenCalledWith({
        where: { username: 'coder_42' },
        select: {
          id: true,
          username: true,
          displayName: true,
          createdAt: true,
        },
      });
      expect(result).toEqual(publicProfile);
      expect(result).not.toHaveProperty('email');
      expect(result).not.toHaveProperty('passwordHash');
      expect(result).not.toHaveProperty('role');
    });

    it('throws NotFoundException when username is not found', async () => {
      findUniqueMock.mockResolvedValueOnce(null);

      await expect(service.getPublicProfile('ghost_user')).rejects.toThrow(NotFoundException);
    });
  });
});
