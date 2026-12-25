# Krikbuzz Live

A real-time cricket match centre. A demo match runs around the clock, and every ball reaches every
viewer within a second.

- **Live score and ball-by-ball feed** over WebSockets. A fan who loses the connection gets every
  missed ball, in order, before the live ones.
- **Predictions** for the next over, locked by its first ball, with a live leaderboard.
- **Fan chat** with a rate limit and AI moderation.
- **AI commentary** for every ball, and three **highlights** when an innings ends.
- **Ask the Match**, by text or voice. The AI never writes a number.
- **Installable app** that opens the scorecard offline, and **push alerts** for wickets.
- **Several API servers** can share the viewers through Redis.

Built with Next.js, Express, PostgreSQL, Redis and Gemini, all in TypeScript.

## Run it locally

You need Node.js 22.12 or newer, and Docker (or your own PostgreSQL 16).

```bash
npm install
cp .env.example .env     # then set JWT_SECRET; the file shows how
npm run db:up            # PostgreSQL and Redis in Docker
npm run db:migrate
npm run dev
```

Open http://localhost:3000/match/demo. The match starts by itself.

| To get...        | Set in `.env`                                           | Then                                          |
| ---------------- | ------------------------------------------------------- | --------------------------------------------- |
| AI               | `GEMINI_API_KEY`                                        | `npm run ai:check` tests it                   |
| An admin account | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`               | `npm run db:seed`                             |
| Wicket alerts    | The `VAPID_` settings; `npm run push:keys` creates keys | Works in production builds only, not in `dev` |

Everything works without an AI key, with plainer commentary and fewer ways to word a question.

**Without Docker**, create the databases yourself and change the port in `.env` to yours:

```sql
CREATE ROLE krikbuzz LOGIN CREATEDB PASSWORD 'krikbuzz';
CREATE DATABASE krikbuzz OWNER krikbuzz;
CREATE DATABASE krikbuzz_test OWNER krikbuzz;
```

**On a phone in the same network**, replace `localhost` with your computer's address in `API_URL`
(in `apps/web/.env.local`) and `CORS_ORIGINS` (in `.env`).

**Everything in containers**, with two API servers sharing Redis:

```bash
JWT_SECRET=<at least 32 characters> docker compose --profile app up --build
```

## Test it

Tests **wipe** the database in `TEST_DATABASE_URL`, whose name must end in `_test`.

```bash
npm run db:migrate:test          # first time, and after each new migration
npm test                         # set TEST_REDIS_URL to include the two-server tests
npx playwright install chromium  # first time only
npm run test:e2e                 # browser tests, desktop and mobile
npm run load-test -- --clients 50,1000
```

`apps/api/tests/contract.test.ts` checks the required contract from the outside.

## Layout

```
apps/api          Express API and WebSocket server: src/modules/<feature>, src/services, src/websocket
apps/web          Next.js app
packages/shared   Types and scoring rules that both apps use
prisma            Schema, migrations and seed
e2e               Browser tests
scripts           Load test and AI check
docker            Images for the API and the web app
```

## Documentation

- [Walkthrough](docs/WALKTHROUGH.md): the main ideas, and answers to likely questions
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md) and [WebSocket protocol](docs/WEBSOCKET.md)
- [Database](docs/DATABASE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Scaling](docs/SCALING.md), with load test results
- [Security](docs/SECURITY.md)
- Phase reports: [1](docs/PHASE_1.md), [2](docs/PHASE_2.md), [3](docs/PHASE_3.md),
  [4](docs/PHASE_4.md)
