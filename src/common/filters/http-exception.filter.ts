import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ErrorResponsePayload {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const path = request.originalUrl || request.url;
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();

      // Preserve the structured health probe payload for /health 503 responses
      const routePath = request.path || path.split('?')[0];
      if (
        routePath === '/health' &&
        typeof rawResponse === 'object' &&
        rawResponse !== null &&
        'services' in rawResponse
      ) {
        response.status(statusCode).json(rawResponse);
        return;
      }

      const payload = this.buildHttpErrorPayload(
        statusCode,
        exception.name,
        rawResponse,
        path,
        timestamp,
      );
      response.status(statusCode).json(payload);
      return;
    }

    const errorDetails =
      exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
    this.logger.error(`Unhandled exception on ${request.method} ${path}: ${errorDetails}`);

    const payload: ErrorResponsePayload = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
      path,
      timestamp,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(payload);
  }

  private buildHttpErrorPayload(
    statusCode: number,
    fallbackError: string,
    rawResponse: string | object,
    path: string,
    timestamp: string,
  ): ErrorResponsePayload {
    if (typeof rawResponse === 'string') {
      return {
        statusCode,
        error: fallbackError,
        message: rawResponse,
        path,
        timestamp,
      };
    }

    const record = rawResponse as Record<string, unknown>;
    const error = typeof record.error === 'string' ? record.error : fallbackError;

    let message: string | string[] = fallbackError;
    if (typeof record.message === 'string') {
      message = record.message;
    } else if (
      Array.isArray(record.message) &&
      record.message.every((item) => typeof item === 'string')
    ) {
      message = record.message;
    }

    const extraEntries = Object.entries(record).filter(
      ([key]) => key !== 'statusCode' && key !== 'error' && key !== 'message',
    );

    const payload: ErrorResponsePayload = {
      statusCode,
      error,
      message,
      path,
      timestamp,
    };

    if (extraEntries.length > 0) {
      payload.details = Object.fromEntries(extraEntries);
    }

    return payload;
  }
}
