import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HealthCheckResult, HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;
  let checkMock: jest.Mock<Promise<HealthCheckResult>, []>;

  beforeEach(async () => {
    checkMock = jest.fn<Promise<HealthCheckResult>, []>();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: {
            check: checkMock,
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('returns healthy status payload when all services are up', async () => {
    const healthyResult: HealthCheckResult = {
      status: 'ok',
      timestamp: '2026-01-01T00:00:00.000Z',
      uptime: 42.5,
      services: {
        database: 'up',
        redis: 'up',
      },
    };
    checkMock.mockResolvedValueOnce(healthyResult);

    const result = await controller.check();

    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual(healthyResult);
  });

  it('throws ServiceUnavailableException (503) when a dependency is degraded', async () => {
    const degradedResult: HealthCheckResult = {
      status: 'degraded',
      timestamp: '2026-01-01T00:00:00.000Z',
      uptime: 42.5,
      services: {
        database: 'up',
        redis: 'down',
      },
    };
    checkMock.mockResolvedValueOnce(degradedResult);

    let caughtError: unknown;
    try {
      await controller.check();
    } catch (error) {
      caughtError = error;
    }

    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(caughtError).toBeInstanceOf(ServiceUnavailableException);
    const exception = caughtError as ServiceUnavailableException;
    expect(exception.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(exception.getResponse()).toEqual(degradedResult);
  });
});
