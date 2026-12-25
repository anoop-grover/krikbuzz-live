# Phase 1 report: foundation, database and authentication

> Written when this phase was finished. Later phases have since filled in what it lists as missing.

## Delivered

- npm workspaces monorepo: TypeScript (strict), ESLint, Prettier, validated environment variables.
- PostgreSQL schema with 12 models, an initial migration and a demo match seed.
- Signup, login, bearer token checks and admin authorization.
- Every REST route in the contract. See [API.md](API.md) for which ones return 501 for now.
- Central error handling, request logging, CORS, security headers and clean shutdown.
- A one-page Next.js shell that lists matches from the API. The real UI is Phase 2.

## Decisions

| Decision                                  | Reason                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| Tokens carry no role                      | A demoted admin loses access on the next request, not at token expiry      |
| Argon2id for passwords                    | Hashing runs off the main thread, so it will not delay the ball feed       |
| 501 for later features                    | A caller can never mistake a missing feature for a success                 |
| `GET balls` returns up to 1000 at a time  | The demo match grows by at least 28,800 balls a day                        |
| Health check queries the database         | An API without its database cannot serve anything                          |
| Tests use real PostgreSQL                 | Constraints and concurrent signups cannot be tested against a mock         |
| `POST ask` is public                      | The contract does not ask for sign-in; Phase 3 must rate limit it          |
| Prisma 7 and TypeScript 6, not the latest | `@prisma/client` has no stable 8, and typescript-eslint does not support 7 |
| `overrides` for `mysql2` and `effect`     | Patches advisories in Prisma's CLI; remove once Prisma updates them        |

## Tests

60 tests in 5 files, run with `npm test`:

| Required test              | File               |
| -------------------------- | ------------------ |
| Health endpoint            | `health.test.ts`   |
| Signup, duplicate signup   | `auth.test.ts`     |
| Login, invalid credentials | `auth.test.ts`     |
| Protected endpoint         | `auth.test.ts`     |
| Fan blocked, admin allowed | `matches.test.ts`  |
| Match listing              | `matches.test.ts`  |
| Invalid request validation | all API test files |

They also cover forged and expired tokens, simultaneous signups, CORS, database constraints and
environment validation.

## Known limitations

- **No rate limiting on login and signup yet.** Add it before exposing the API publicly; it is
  planned for Phase 4 with Redis.
- No refresh tokens, logout or password reset. A token works until it expires or its user is deleted.
- Email addresses are not verified.
- The demo match is `SCHEDULED` with no balls until the Phase 2 simulator exists.
- Phase 1 was built where Docker and Prisma's binary download were unavailable. The migration was
  applied with Prisma's official WebAssembly engine of the same version. `docker compose up` and
  `npm run db:migrate` themselves still need a first run on a normal machine.
