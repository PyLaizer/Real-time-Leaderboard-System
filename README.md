# Real-Time Leaderboard Backend

Backend service for the **Competitive Coding Quiz Real-Time Leaderboard** platform.

## Tech Stack
- **Framework:** NestJS (TypeScript)
- **Package Manager:** pnpm
- **Primary Database:** PostgreSQL 16 (Prisma ORM)
- **Real-Time Ranking & Pub/Sub:** Redis 7 (`ioredis`)
- **WebSockets:** Socket.IO (`@nestjs/platform-socket.io`)
- **API Documentation:** Swagger / OpenAPI (`/api/docs`)
- **Local Infrastructure:** Docker Compose

## Quick Start

```bash
# 1. Copy environment template
cp .env.example .env

# 2. Start PostgreSQL & Redis
docker compose up -d

# 3. Install dependencies
pnpm install

# 4. Generate Prisma client
pnpm run prisma:generate

# 5. Start development server
pnpm run start:dev
```

- **Health Check:** `GET http://localhost:3000/health`
- **Swagger Docs:** `http://localhost:3000/api/docs`
