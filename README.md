# Krikbuzz Live

A real-time cricket match centre: live scores, ball-by-ball commentary, over predictions, a
leaderboard, fan chat and AI answers about the match.

**Status: Phase 2 of 4.** The demo match runs around the clock, and every ball reaches every viewer
over WebSockets. Predictions, chat and AI come next.

| Phase | Scope                                             | Status  |
| ----- | ------------------------------------------------- | ------- |
| 1     | Database, authentication, REST API                | Done    |
| 2     | Ball simulator, WebSocket feed, match centre UI   | Done    |
| 3     | AI commentary, Ask the Match, predictions, chat   | Planned |
| 4     | Redis scaling, PWA, notifications, CI, deployment | Planned |

## Run it locally

You need Node.js 22.12 or newer, and PostgreSQL 16 (or Docker).

```bash
npm install
cp .env.example .env          # then set JWT_SECRET; the file shows how to generate one
docker compose up -d          # or use your own PostgreSQL, see below
npm run db:migrate
npm run db:seed
npm run dev
```

- Web app: http://localhost:3000
- Live match: http://localhost:3000/match/demo
- API: http://localhost:4000/api/health

To get an admin account, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env` before running
`npm run db:seed`. Public signup only ever creates fans.

**On a phone in the same network**, replace `localhost` with your computer's address in two places:
`API_URL` in `apps/web/.env.local`, and `CORS_ORIGINS` in `.env`. Then open that address on port 3000.

**Without Docker**, create the role and both databases yourself:

```sql
CREATE ROLE krikbuzz LOGIN CREATEDB PASSWORD 'krikbuzz';
CREATE DATABASE krikbuzz OWNER krikbuzz;
CREATE DATABASE krikbuzz_test OWNER krikbuzz;
```

## Test it

Tests run against a real PostgreSQL database and **wipe it**. They refuse to run unless the name of
`TEST_DATABASE_URL` ends in `_test`.

```bash
npm run db:migrate:test       # first time, and after each new migration
npm test                      # unit, API, engine and WebSocket tests
npx playwright install chromium   # first time only
npm run test:e2e              # browser tests, desktop and mobile
```

To use an installed Chrome for the browser tests, set `PLAYWRIGHT_CHANNEL=chrome` and skip the
install step.

## Commands

| Command                  | What it does                                             |
| ------------------------ | -------------------------------------------------------- |
| `npm run dev`            | Run the API and web app with reload                      |
| `npm run build`          | Build everything for production                          |
| `npm run start:api`      | Run the built API (set `NODE_ENV=production`)            |
| `npm run start:web`      | Run the built web app                                    |
| `npm run check`          | Formatting, lint, types and tests                        |
| `npm run db:migrate`     | Apply migrations                                         |
| `npm run db:migrate:dev` | Create a migration after editing the schema              |
| `npm run db:seed`        | Create the demo match and optional admin; safe to repeat |
| `npm run db:studio`      | Browse the database                                      |

## Layout

```
apps/api          Express API: src/modules/<feature>, plus middleware and config
apps/web          Next.js app
packages/shared   Types both apps use for requests and responses
e2e               Browser tests
prisma            Schema, migrations and seed
docs              Reference documentation
```

## Documentation

- [API reference](docs/API.md)
- [Database](docs/DATABASE.md)
- [WebSocket protocol](docs/WEBSOCKET.md)
- Phase reports: [1](docs/PHASE_1.md), [2](docs/PHASE_2.md)
