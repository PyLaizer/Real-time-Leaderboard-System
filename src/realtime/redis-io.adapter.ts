import { INestApplicationContext, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Server, ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  constructor(
    app: INestApplicationContext,
    private readonly configService: ConfigService,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    const host = this.configService.get<string>('REDIS_HOST', 'localhost');
    const port = this.configService.get<number>('REDIS_PORT', 6379);
    const password = this.configService.get<string>('REDIS_PASSWORD');

    const pubClient = new Redis({
      host,
      port,
      password: password || undefined,
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    const subClient = pubClient.duplicate();

    pubClient.on('error', (error: Error) => {
      this.logger.error(`Socket.IO Redis pubClient error: ${error.message}`);
    });
    subClient.on('error', (error: Error) => {
      this.logger.error(`Socket.IO Redis subClient error: ${error.message}`);
    });

    try {
      await Promise.all([pubClient.connect(), subClient.connect()]);
      this.pubClient = pubClient;
      this.subClient = subClient;
      this.adapterConstructor = createAdapter(pubClient, subClient);
      this.logger.log(`Connected Socket.IO Redis adapter at ${host}:${port}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to connect Socket.IO Redis adapter (${message}); falling back to in-memory adapter`,
      );
      pubClient.disconnect();
      subClient.disconnect();
      this.pubClient = null;
      this.subClient = null;
      this.adapterConstructor = null;
    }
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const corsOrigin = this.configService.get<string>('CORS_ORIGIN', 'http://localhost:5173');
    const serverOptions: Partial<ServerOptions> = {
      ...options,
      cors: {
        origin: corsOrigin,
        credentials: true,
      },
    };

    const server = super.createIOServer(port, serverOptions) as Server;
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }

    return server;
  }

  override async close(server?: Server): Promise<void> {
    if (server) {
      await super.close(server);
    }

    await Promise.all([
      this.closeRedisClient(this.pubClient, 'pubClient'),
      this.closeRedisClient(this.subClient, 'subClient'),
    ]);

    this.pubClient = null;
    this.subClient = null;
    this.adapterConstructor = null;
  }

  private async closeRedisClient(client: Redis | null, label: string): Promise<void> {
    if (!client) {
      return;
    }

    if (client.status === 'ready' || client.status === 'connect') {
      try {
        await client.quit();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Graceful quit failed for Socket.IO Redis ${label}: ${message}`);
        client.disconnect();
      }
    } else {
      client.disconnect();
    }
  }
}
