import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../types/jwt-payload.type';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  const getAllAndOverrideMock = jest.fn<Role[] | undefined, unknown[]>();

  const createMockContext = (user?: AuthenticatedUser): ExecutionContext =>
    ({
      getHandler: () => jest.fn(),
      getClass: () => class TestController {},
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  const baseUser: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    username: 'coder_42',
    email: 'coder@example.com',
    displayName: 'Ada Lovelace',
    role: Role.USER,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    const reflector = {
      getAllAndOverride: getAllAndOverrideMock,
    } as unknown as Reflector;
    guard = new RolesGuard(reflector);
  });

  it('allows access when no roles metadata is defined', () => {
    getAllAndOverrideMock.mockReturnValueOnce(undefined);

    expect(guard.canActivate(createMockContext(baseUser))).toBe(true);
  });

  it('allows access when required roles array is empty', () => {
    getAllAndOverrideMock.mockReturnValueOnce([]);

    expect(guard.canActivate(createMockContext(baseUser))).toBe(true);
  });

  it('allows access when user role matches required roles', () => {
    getAllAndOverrideMock.mockReturnValueOnce([Role.ADMIN, Role.USER]);

    expect(guard.canActivate(createMockContext(baseUser))).toBe(true);
  });

  it('denies access when user role does not match required roles', () => {
    getAllAndOverrideMock.mockReturnValueOnce([Role.ADMIN]);

    expect(guard.canActivate(createMockContext(baseUser))).toBe(false);
  });

  it('denies access when request.user is missing', () => {
    getAllAndOverrideMock.mockReturnValueOnce([Role.USER]);

    expect(guard.canActivate(createMockContext(undefined))).toBe(false);
  });
});
