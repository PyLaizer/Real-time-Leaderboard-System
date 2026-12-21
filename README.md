# Real-Time Leaderboard Backend

Backend service for the **Competitive Coding Quiz Real-Time Leaderboard** platform.

## Tech Stack
- **Framework:** NestJS 11 (Strict TypeScript)
- **Package Manager:** pnpm
- **Primary Database:** PostgreSQL 16 (Prisma ORM)
- **Real-Time Ranking & Pub/Sub:** Redis 7 (`ioredis` + atomic Lua ZSET scoring)
- **WebSockets:** Socket.IO (`@nestjs/platform-socket.io` + `@socket.io/redis-adapter`)
- **Security:** Argon2id password hashing, JWT access + rotating SHA-256 refresh tokens, Helmet headers, `@nestjs/throttler` rate limiting, global structured exception filter
- **API Documentation:** Swagger / OpenAPI (`/api/docs`, disabled in production)
- **Local Infrastructure:** Docker Compose

## Quick Start

```bash
# 1. Copy environment template
cp .env.example .env

# 2. Start PostgreSQL & Redis
docker compose up -d

# 3. Install dependencies
pnpm install

# 4. Generate Prisma client, apply migrations, and seed sample topics/quizzes
pnpm run prisma:generate
pnpm run prisma:migrate
pnpm run prisma:seed

# 5. Start development server
pnpm run start:dev
```

- **Health Check:** `GET http://localhost:3000/health`
- **Swagger Docs:** `http://localhost:3000/api/docs`

## API Endpoints

### Health
- `GET /health` — Checks application, PostgreSQL, and Redis health (`200` when healthy, `503` when degraded; exempt from rate limiting).

### Authentication (`/auth`)
- `POST /auth/register` — Register a new user account (`201`, rate-limited: 10 req/min).
- `POST /auth/login` — Login with username or email + password (`200`, rate-limited: 10 req/min).
- `POST /auth/refresh` — Rotate refresh token with reuse detection (`200`, rate-limited: 10 req/min).
- `POST /auth/logout` — Revoke a single refresh session (`204`).
- `POST /auth/logout-all` — Revoke all active sessions for the current user (`204`, Bearer JWT).

### Users (`/users`)
- `GET /users/me` — Get authenticated user's private profile (Bearer JWT).
- `PATCH /users/me` — Update authenticated user's `username` / `displayName` (Bearer JWT).
- `GET /users/:username` — Get public profile by username (excludes email/role/passwordHash).

### Topics & Quizzes (`/topics`, `/quizzes`)
- `GET /topics` — List all topics with published quiz counts.
- `POST /topics` — Create a topic (Bearer JWT, `ADMIN` only).
- `GET /quizzes` — List published quizzes (paginated, filterable by `topic` & `difficulty`).
- `GET /quizzes/:slug` — Get quiz details and ordered questions (`correctOptionIndex` excluded).
- `POST /quizzes` — Create a quiz with questions (Bearer JWT, `ADMIN` only).

### Scores (`/quizzes/:slug/attempts`, `/scores`)
- `POST /quizzes/:slug/attempts` — Submit quiz answers for server-side grading, speed bonus, personal-best delta tracking, and atomic 8-key Redis leaderboard sync (Bearer JWT, rate-limited: 30 req/min).
- `GET /scores/me` — Get paginated submission history for the authenticated user (Bearer JWT).

### Leaderboards (`/leaderboards`)
- `GET /leaderboards/global` — Paginated global leaderboard (`period`: `all_time | daily | weekly | monthly`, optional `date=YYYY-MM-DD`).
- `GET /leaderboards/topics/:slug` — Paginated topic-scoped leaderboard.
- `GET /leaderboards/me` — Authenticated user rank, percentile, and ±`radius` nearby competitors (Bearer JWT).
- `GET /leaderboards/users/:username` — Public standing and percentile by username.

### Reports & Analytics (`/reports`)
- `GET /reports/top-players` — Top players over a UTC date range (`from`, `to`, optional `topic`, `limit`, `format=json|csv` with RFC-4180 + formula-injection protection).
- `GET /reports/topics/summary` — Per-topic participation, unique players, and top player summary.
- `GET /reports/me/stats` — Authenticated player lifetime statistics and topic breakdown (Bearer JWT).
- `GET /reports/users/:username/stats` — Public player lifetime statistics and topic breakdown.

## Real-Time WebSockets

- **Namespace:** `/leaderboard`
- **Handshake Auth (optional):** Pass `auth: { token: '<accessToken>' }` or `Authorization: Bearer <accessToken>` to join your personal `user:<userId>` room for `rank.changed` notifications. Guests may connect anonymously to receive public board broadcasts.
- **Client → Server Events:**
  - `subscribe.leaderboard`: `{ scope: 'global' | 'topic', period?: 'all_time' | 'daily' | 'weekly' | 'monthly', topicSlug?: string }`
  - `unsubscribe.leaderboard`: same payload
- **Server → Client Events:**
  - `leaderboard.updated`: Broadcast to `leaderboard:global:<period>` and `leaderboard:topic:<slug>:<period>` with Top-20 entries and trigger metadata.
  - `rank.changed`: Sent to `user:<userId>` whenever `all_time` global or topic rank changes.

## Rate Limits
- **Global Default:** 100 requests / 60 seconds per IP
- **Auth (`register`, `login`, `refresh`):** 10 requests / 60 seconds per IP
- **Quiz Attempts (`POST /quizzes/:slug/attempts`):** 30 requests / 60 seconds per IP
- **Health (`GET /health`):** Exempt (`@SkipThrottle()`)

## Testing & Quality Checks

```bash
# Lint & build
pnpm run lint
pnpm run build

# Unit tests
pnpm test

# Full E2E integration suite (requires PostgreSQL & Redis running via Docker Compose)
pnpm run test:e2e
```
