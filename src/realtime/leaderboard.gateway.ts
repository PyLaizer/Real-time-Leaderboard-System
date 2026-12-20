import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Server, Socket } from 'socket.io';
import { JwtPayload } from '../auth/types/jwt-payload.type';
import { SubscribeLeaderboardDto } from './dto/subscribe-leaderboard.dto';
import {
  buildLeaderboardRoom,
  buildUserRoom,
  REALTIME_EVENTS,
  REALTIME_NAMESPACE,
} from './realtime.constants';
import { RealtimeService } from './realtime.service';

interface SubscriptionAck {
  status: 'subscribed' | 'unsubscribed' | 'error';
  room?: string;
  message?: string;
}

const MAX_ROOMS_PER_SOCKET = 30;

@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class LeaderboardGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(LeaderboardGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  afterInit(server: Server): void {
    this.realtimeService.setServer(server);
    this.logger.log(`Leaderboard WebSocket gateway initialized on namespace ${REALTIME_NAMESPACE}`);
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractHandshakeToken(client);
    if (!token) {
      this.logger.debug(`Guest client connected: ${client.id}`);
      return;
    }

    try {
      const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, { secret });
      (client.data as { userId?: string }).userId = payload.sub;
      await client.join(buildUserRoom(payload.sub));
      this.logger.debug(`Authenticated client connected: ${client.id} (user=${payload.sub})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Invalid WebSocket handshake token for client ${client.id} (${message}); continuing as guest`,
      );
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = (client.data as { userId?: string }).userId;
    this.logger.debug(
      userId
        ? `Authenticated client disconnected: ${client.id} (user=${userId})`
        : `Guest client disconnected: ${client.id}`,
    );
  }

  @SubscribeMessage(REALTIME_EVENTS.SUBSCRIBE_LEADERBOARD)
  async handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<SubscriptionAck> {
    const validation = await this.validatePayload(payload);
    if (!validation.dto) {
      return { status: 'error', message: validation.error };
    }

    const room = buildLeaderboardRoom(
      validation.dto.scope,
      validation.dto.period ?? 'all_time',
      validation.dto.topicSlug,
    );

    if (!client.rooms.has(room) && client.rooms.size >= MAX_ROOMS_PER_SOCKET) {
      return { status: 'error', message: 'Maximum room subscription limit reached' };
    }

    await client.join(room);
    return { status: 'subscribed', room };
  }

  @SubscribeMessage(REALTIME_EVENTS.UNSUBSCRIBE_LEADERBOARD)
  async handleUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<SubscriptionAck> {
    const validation = await this.validatePayload(payload);
    if (!validation.dto) {
      return { status: 'error', message: validation.error };
    }

    const room = buildLeaderboardRoom(
      validation.dto.scope,
      validation.dto.period ?? 'all_time',
      validation.dto.topicSlug,
    );
    await client.leave(room);
    return { status: 'unsubscribed', room };
  }

  private extractHandshakeToken(client: Socket): string | null {
    const authToken = (client.handshake.auth as Record<string, unknown> | undefined)?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      const trimmed = authToken.trim();
      return trimmed.toLowerCase().startsWith('bearer ') ? trimmed.slice(7).trim() : trimmed;
    }

    const authHeader = client.handshake.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.slice(7).trim();
      return token.length > 0 ? token : null;
    }

    return null;
  }

  private async validatePayload(
    payload: unknown,
  ): Promise<{ dto?: SubscribeLeaderboardDto; error?: string }> {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { error: 'Payload must be a JSON object' };
    }

    const dto = plainToInstance(SubscribeLeaderboardDto, payload, {
      exposeDefaultValues: true,
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      const message = errors
        .map((err) =>
          err.constraints
            ? Object.values(err.constraints).join(', ')
            : `${err.property} is invalid`,
        )
        .join('; ');
      return { error: message };
    }

    return { dto };
  }
}
