import {
  ArgumentsHost,
  BadRequestException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  const jsonMock = jest.fn();
  const statusMock = jest.fn();

  const createHost = (url: string, method = 'GET'): ArgumentsHost =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ originalUrl: url, url, method }),
        getResponse: () => ({ status: statusMock }),
      }),
    }) as unknown as ArgumentsHost;

  beforeEach(() => {
    jest.clearAllMocks();
    statusMock.mockReturnValue({ json: jsonMock });
    filter = new HttpExceptionFilter();
  });

  it('formats standard HttpException with string message', () => {
    filter.catch(new NotFoundException('Quiz not found'), createHost('/quizzes/missing'));

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        message: 'Quiz not found',
        path: '/quizzes/missing',
        timestamp: expect.any(String) as string,
      }),
    );
  });

  it('formats ValidationPipe BadRequestException with message array', () => {
    filter.catch(
      new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: ['email must be an email', 'password must be longer than 8 characters'],
      }),
      createHost('/auth/register', 'POST'),
    );

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: ['email must be an email', 'password must be longer than 8 characters'],
        path: '/auth/register',
      }),
    );
  });

  it('preserves structured degraded payload on /health 503', () => {
    const healthPayload = {
      status: 'degraded',
      timestamp: '2026-06-15T00:00:00.000Z',
      uptime: 12.3,
      services: { database: 'up', redis: 'down' },
    };

    filter.catch(new ServiceUnavailableException(healthPayload), createHost('/health'));

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(jsonMock).toHaveBeenCalledWith(healthPayload);
  });

  it('includes extra custom HttpException fields under details', () => {
    filter.catch(
      new ServiceUnavailableException({
        message: 'Dependency unavailable',
        services: { redis: 'down' },
      }),
      createHost('/leaderboards/global'),
    );

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Dependency unavailable',
        details: { services: { redis: 'down' } },
      }),
    );
  });

  it('returns 500 Internal Server Error for unexpected errors without leaking internal messages', () => {
    const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    filter.catch(new Error('Sensitive DB credentials leaked'), createHost('/scores/me'));

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'Internal server error',
        path: '/scores/me',
      }),
    );
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Sensitive DB credentials leaked'),
    );

    loggerErrorSpy.mockRestore();
  });
});
