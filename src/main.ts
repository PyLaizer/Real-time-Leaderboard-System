import { Logger, ValidationPipe, WebSocketAdapter } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { NodeEnv } from './config/env.validation';
import { RedisIoAdapter } from './realtime/redis-io.adapter';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();

  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<NodeEnv>('NODE_ENV', NodeEnv.Development);
  const corsOrigin = configService.get<string>('CORS_ORIGIN', 'http://localhost:5173');
  const port = configService.get<number>('PORT', 3000);

  app.use(
    helmet({
      contentSecurityPolicy: nodeEnv === NodeEnv.Production ? undefined : false,
    }),
  );

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  const redisIoAdapter = new RedisIoAdapter(app, configService);
  await redisIoAdapter.connectToRedis();
  // IoAdapter narrows bindMessageHandlers' parameter under strictFunctionTypes
  app.useWebSocketAdapter(redisIoAdapter as unknown as WebSocketAdapter);

  app.useGlobalFilters(new HttpExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (nodeEnv !== NodeEnv.Production) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Real-Time Coding Quiz Leaderboard API')
      .setDescription('API documentation for the Real-Time Competitive Coding Quiz Leaderboard')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(port);

  logger.log(`Application is running on: http://localhost:${port}`);
  if (nodeEnv !== NodeEnv.Production) {
    logger.log(`Swagger documentation available at: http://localhost:${port}/api/docs`);
  }
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  logger.error(`Failed to bootstrap application: ${message}`);
  process.exit(1);
});
