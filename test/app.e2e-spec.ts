import { INestApplication, ValidationPipe, WebSocketAdapter } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Difficulty, Role } from '@prisma/client';
import helmet from 'helmet';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { REALTIME_EVENTS, REALTIME_NAMESPACE } from '../src/realtime/realtime.constants';
import { LeaderboardUpdatedPayload, RankChangedPayload } from '../src/realtime/realtime.types';
import { RedisIoAdapter } from '../src/realtime/redis-io.adapter';
import { RedisService } from '../src/redis/redis.service';

interface AuthTokensBody {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: string;
  user: {
    id: string;
    username: string;
    email: string;
    displayName: string;
    role: Role;
  };
}

interface QuizDetailBody {
  slug: string;
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
    points: number;
    orderIndex: number;
  }>;
}

describe('Real-Time Leaderboard API (E2E)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: RedisService;
  let baseUrl: string;
  let activeSocket: Socket | null = null;

  let aliceAccessToken = '';
  let aliceRefreshToken = '';
  let bobAccessToken = '';
  let bobRefreshToken = '';
  let quizQuestions: QuizDetailBody['questions'] = [];

  const isSafeTestEnvironment = (): boolean => {
    const dbUrl = process.env.DATABASE_URL ?? '';
    return (
      process.env.NODE_ENV === 'test' || dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1')
    );
  };

  beforeAll(async () => {
    if (!isSafeTestEnvironment()) {
      throw new Error('Refusing to run destructive E2E cleanup against a non-local/non-test DB');
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    const configService = app.get(ConfigService);

    app.use(helmet({ contentSecurityPolicy: false }));
    app.enableCors({
      origin: configService.get<string>('CORS_ORIGIN', 'http://localhost:5173'),
      credentials: true,
    });

    const redisIoAdapter = new RedisIoAdapter(app, configService);
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter as unknown as WebSocketAdapter);

    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.listen(0, '127.0.0.1');
    const httpServer = app.getHttpServer() as { address: () => AddressInfo };
    const address = httpServer.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);

    // Clean PostgreSQL tables in FK-safe order and flush Redis test DB
    await prisma.scoreSubmission.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.question.deleteMany();
    await prisma.quiz.deleteMany();
    await prisma.topic.deleteMany();
    await prisma.user.deleteMany();
    await redis.getClient().flushdb();
  });

  afterAll(async () => {
    if (activeSocket) {
      activeSocket.disconnect();
      activeSocket = null;
    }
    if (app) {
      await app.close();
    }
  });

  describe('1. Health & Security Headers', () => {
    it('GET /health returns 200 with PostgreSQL and Redis up and Helmet headers', async () => {
      const res = await request(app.getHttpServer()).get('/health').expect(200);

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.body).toEqual(
        expect.objectContaining({
          status: 'ok',
          services: {
            database: 'up',
            redis: 'up',
          },
        }),
      );
    });
  });

  describe('2. Auth Lifecycle', () => {
    it('registers alice and bob, rotates refresh tokens, detects replay, and logs out', async () => {
      const aliceReg = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          username: 'alice',
          email: 'alice@example.com',
          password: 'Password123!',
          displayName: 'Alice Coder',
        })
        .expect(201);

      const aliceBody = aliceReg.body as AuthTokensBody;
      expect(aliceBody.user.username).toBe('alice');
      expect(aliceBody.tokenType).toBe('Bearer');
      aliceAccessToken = aliceBody.accessToken;
      aliceRefreshToken = aliceBody.refreshToken;

      const bobReg = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          username: 'bob',
          email: 'bob@example.com',
          password: 'Password123!',
          displayName: 'Bob Builder',
        })
        .expect(201);

      const bobBody = bobReg.body as AuthTokensBody;
      bobAccessToken = bobBody.accessToken;
      bobRefreshToken = bobBody.refreshToken;

      // Rotate alice's refresh token
      const oldRefreshToken = aliceRefreshToken;
      const rotatedRes = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(200);
      const rotatedBody = rotatedRes.body as AuthTokensBody;
      expect(rotatedBody.refreshToken).not.toBe(oldRefreshToken);
      const latestRefreshToken = rotatedBody.refreshToken;

      // Replay old refresh token -> 401 and revokes active tokens
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(401);

      // Previously active token should now also be revoked due to reuse detection
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: latestRefreshToken })
        .expect(401);

      // Re-login alice
      const loginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          identifier: 'alice@example.com',
          password: 'Password123!',
        })
        .expect(200);
      const loginBody = loginRes.body as AuthTokensBody;
      aliceAccessToken = loginBody.accessToken;
      aliceRefreshToken = loginBody.refreshToken;

      // Logout revokes a refresh session
      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken: bobRefreshToken })
        .expect(204);

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: bobRefreshToken })
        .expect(401);

      // Re-login bob for subsequent tests
      const bobLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'bob', password: 'Password123!' })
        .expect(200);
      const bobLoginBody = bobLogin.body as AuthTokensBody;
      bobAccessToken = bobLoginBody.accessToken;
      bobRefreshToken = bobLoginBody.refreshToken;
    });
  });

  describe('3. Users', () => {
    it('supports GET /users/me, PATCH /users/me, and public GET /users/:username without private fields', async () => {
      const meRes = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .expect(200);
      expect(meRes.body).toEqual(
        expect.objectContaining({
          username: 'alice',
          email: 'alice@example.com',
          displayName: 'Alice Coder',
        }),
      );

      const patchRes = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .send({ displayName: 'Alice Supreme' })
        .expect(200);
      expect(patchRes.body).toEqual(expect.objectContaining({ displayName: 'Alice Supreme' }));

      const publicRes = await request(app.getHttpServer()).get('/users/alice').expect(200);
      expect(publicRes.body).toEqual(
        expect.objectContaining({
          username: 'alice',
          displayName: 'Alice Supreme',
        }),
      );
      expect(publicRes.body).not.toHaveProperty('email');
      expect(publicRes.body).not.toHaveProperty('passwordHash');
      expect(publicRes.body).not.toHaveProperty('role');
    });
  });

  describe('4. Quizzes & RBAC', () => {
    it('enforces ADMIN RBAC on creation and hides correctOptionIndex on public GET', async () => {
      await prisma.user.update({
        where: { username: 'alice' },
        data: { role: Role.ADMIN },
      });

      // Bob (USER) is forbidden from creating topics
      await request(app.getHttpServer())
        .post('/topics')
        .set('Authorization', `Bearer ${bobAccessToken}`)
        .send({
          slug: 'algorithms',
          name: 'Algorithms',
        })
        .expect(403);

      // Alice (ADMIN) creates topic + quiz
      await request(app.getHttpServer())
        .post('/topics')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .send({
          slug: 'algorithms',
          name: 'Algorithms & Data Structures',
          description: 'Core algorithms',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/quizzes')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .send({
          topicSlug: 'algorithms',
          slug: 'big-o-basics',
          title: 'Big-O Basics',
          description: 'Complexity fundamentals',
          difficulty: Difficulty.EASY,
          timeLimitSeconds: 120,
          questions: [
            {
              prompt: 'What is the time complexity of binary search?',
              options: ['O(1)', 'O(log N)', 'O(N)', 'O(N^2)'],
              correctOptionIndex: 1,
              points: 100,
            },
            {
              prompt: 'What is the average time complexity of hash map lookup?',
              options: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'],
              correctOptionIndex: 0,
              points: 100,
            },
          ],
        })
        .expect(201);

      const topicsRes = await request(app.getHttpServer()).get('/topics').expect(200);
      expect(topicsRes.body).toHaveLength(1);

      const quizzesRes = await request(app.getHttpServer()).get('/quizzes').expect(200);
      expect((quizzesRes.body as { total: number }).total).toBe(1);

      const quizDetailRes = await request(app.getHttpServer())
        .get('/quizzes/big-o-basics')
        .expect(200);
      const quizBody = quizDetailRes.body as QuizDetailBody;
      expect(quizBody.questions).toHaveLength(2);
      for (const question of quizBody.questions) {
        expect(question).not.toHaveProperty('correctOptionIndex');
      }
      quizQuestions = quizBody.questions;
    });
  });

  describe('5. Scores, Real-Time WebSockets & Leaderboards', () => {
    it('grades attempts, emits leaderboard.updated & rank.changed over Socket.IO, and updates leaderboards', async () => {
      const socket = io(`${baseUrl}${REALTIME_NAMESPACE}`, {
        transports: ['websocket'],
        auth: { token: bobAccessToken },
      });
      activeSocket = socket;

      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', (err) => reject(err));
      });

      const subAck = await new Promise<{ status: string; room?: string }>((resolve) => {
        socket.emit(
          REALTIME_EVENTS.SUBSCRIBE_LEADERBOARD,
          { scope: 'global', period: 'all_time' },
          (ack: { status: string; room?: string }) => resolve(ack),
        );
      });
      expect(subAck).toEqual({
        status: 'subscribed',
        room: 'leaderboard:global:all_time',
      });

      const leaderboardUpdatedPromise = new Promise<LeaderboardUpdatedPayload>((resolve) => {
        socket.once(REALTIME_EVENTS.LEADERBOARD_UPDATED, (payload: LeaderboardUpdatedPayload) => {
          resolve(payload);
        });
      });

      const rankChangedPromise = new Promise<RankChangedPayload>((resolve) => {
        socket.once(REALTIME_EVENTS.RANK_CHANGED, (payload: RankChangedPayload) => {
          resolve(payload);
        });
      });

      // Bob submits 2/2 correct in 60s (half of 120s limit -> speed bonus = 20 -> score = 220)
      const bobAttemptRes = await request(app.getHttpServer())
        .post('/quizzes/big-o-basics/attempts')
        .set('Authorization', `Bearer ${bobAccessToken}`)
        .send({
          answers: [
            { questionId: quizQuestions[0].id, selectedOptionIndex: 1 },
            { questionId: quizQuestions[1].id, selectedOptionIndex: 0 },
          ],
          completionTimeMs: 60_000,
        })
        .expect(201);

      const bobAttempt = bobAttemptRes.body as {
        score: number;
        scoreDelta: number;
        isNewPersonalBest: boolean;
      };
      expect(bobAttempt.score).toBe(220);
      expect(bobAttempt.scoreDelta).toBe(220);
      expect(bobAttempt.isNewPersonalBest).toBe(true);

      const [updatedPayload, rankPayload] = await Promise.all([
        leaderboardUpdatedPromise,
        rankChangedPromise,
      ]);

      expect(updatedPayload.scope).toBe('global');
      expect(updatedPayload.period).toBe('all_time');
      expect(updatedPayload.entries.some((entry) => entry.username === 'bob')).toBe(true);
      expect(rankPayload.newRank).toBe(1);
      expect(rankPayload.score).toBe(220);

      // Bob retakes with 1/2 correct -> scoreDelta === 0, isNewPersonalBest === false
      const bobRetakeRes = await request(app.getHttpServer())
        .post('/quizzes/big-o-basics/attempts')
        .set('Authorization', `Bearer ${bobAccessToken}`)
        .send({
          answers: [
            { questionId: quizQuestions[0].id, selectedOptionIndex: 1 },
            { questionId: quizQuestions[1].id, selectedOptionIndex: 2 },
          ],
          completionTimeMs: 90_000,
        })
        .expect(201);

      expect(bobRetakeRes.body).toEqual(
        expect.objectContaining({
          scoreDelta: 0,
          isNewPersonalBest: false,
        }),
      );

      // Alice submits 2/2 correct faster (30s -> speed bonus = 30 -> score = 230, overtakes Bob!)
      await request(app.getHttpServer())
        .post('/quizzes/big-o-basics/attempts')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .send({
          answers: [
            { questionId: quizQuestions[0].id, selectedOptionIndex: 1 },
            { questionId: quizQuestions[1].id, selectedOptionIndex: 0 },
          ],
          completionTimeMs: 30_000,
        })
        .expect(201);

      // Verify leaderboard endpoints
      const globalBoard = await request(app.getHttpServer())
        .get('/leaderboards/global?period=all_time')
        .expect(200);
      const globalEntries = (
        globalBoard.body as { entries: Array<{ rank: number; username: string; score: number }> }
      ).entries;
      expect(globalEntries[0]).toEqual(
        expect.objectContaining({ rank: 1, username: 'alice', score: 230 }),
      );
      expect(globalEntries[1]).toEqual(
        expect.objectContaining({ rank: 2, username: 'bob', score: 220 }),
      );

      const topicBoard = await request(app.getHttpServer())
        .get('/leaderboards/topics/algorithms?period=all_time')
        .expect(200);
      expect((topicBoard.body as { totalPlayers: number }).totalPlayers).toBe(2);

      const myRank = await request(app.getHttpServer())
        .get('/leaderboards/me?period=all_time')
        .set('Authorization', `Bearer ${bobAccessToken}`)
        .expect(200);
      expect(myRank.body).toEqual(
        expect.objectContaining({
          ranked: true,
          rank: 2,
          score: 220,
          nearby: expect.any(Array) as unknown[],
        }),
      );

      const bobPublicRank = await request(app.getHttpServer())
        .get('/leaderboards/users/bob?period=all_time')
        .expect(200);
      expect(bobPublicRank.body).toEqual(
        expect.objectContaining({
          ranked: true,
          rank: 2,
          score: 220,
        }),
      );

      socket.disconnect();
      activeSocket = null;
    });
  });

  describe('6. Reports & Analytics', () => {
    it('serves JSON and CSV top-players reports, topic summary, and player stats', async () => {
      const topJson = await request(app.getHttpServer()).get('/reports/top-players').expect(200);
      expect((topJson.body as { entries: Array<{ username: string }> }).entries[0]?.username).toBe(
        'alice',
      );

      const topCsv = await request(app.getHttpServer())
        .get('/reports/top-players?format=csv')
        .expect(200);
      expect(topCsv.headers['content-type']).toContain('text/csv');
      expect(topCsv.text).toContain(
        'rank,userId,username,displayName,totalPointsGained,attemptsCount',
      );
      expect(topCsv.text).toContain('alice');
      expect(topCsv.text).toContain('bob');

      const summary = await request(app.getHttpServer()).get('/reports/topics/summary').expect(200);
      expect((summary.body as { topics: Array<{ topicSlug: string }> }).topics[0]?.topicSlug).toBe(
        'algorithms',
      );

      const myStats = await request(app.getHttpServer())
        .get('/reports/me/stats')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .expect(200);
      expect(myStats.body).toEqual(
        expect.objectContaining({
          totalPointsEarned: 230,
          quizzesCompleted: 1,
          totalAttempts: 1,
        }),
      );

      const bobStats = await request(app.getHttpServer())
        .get('/reports/users/bob/stats')
        .expect(200);
      expect(bobStats.body).toEqual(
        expect.objectContaining({
          totalPointsEarned: 220,
          quizzesCompleted: 1,
          totalAttempts: 2,
        }),
      );
    });
  });

  describe('7. Rate Limiting & Structured Error Format', () => {
    it('returns 429 with structured error body after exceeding auth login throttle limit', async () => {
      let throttledResponse: request.Response | null = null;

      for (let i = 0; i < 15; i++) {
        const res = await request(app.getHttpServer()).post('/auth/login').send({
          identifier: 'bob@example.com',
          password: 'WrongPassword!',
        });
        if (res.status === 429) {
          throttledResponse = res;
          break;
        }
      }

      expect(throttledResponse).not.toBeNull();
      expect(throttledResponse?.body).toEqual(
        expect.objectContaining({
          statusCode: 429,
          error: expect.any(String) as string,
          message: expect.any(String) as string,
          path: '/auth/login',
          timestamp: expect.any(String) as string,
        }),
      );
    });
  });
});
