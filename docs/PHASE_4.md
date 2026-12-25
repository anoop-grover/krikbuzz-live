# Phase 4 report: scaling, offline use and delivery

## Delivered

- **Several API servers** through Redis, with takeover of the simulator.
- **Installable app** with an offline scorecard. It catches up by itself afterwards.
- **Push alerts** for wickets, asked for only on a click. **Voice** for Ask the Match.
- Dockerfiles, Docker Compose, GitHub Actions, and a Render blueprint.
- Rate limits, security headers, load test, retention of old balls.

## Fixed along the way

- `GET /balls?since=` returned at most 500 balls. The contract asks for every ball, so now it does.
- Building with `NODE_ENV=production`, as hosts do, failed because of missing packages.

## Tests

- 237 API tests, 11 tests of the browser's live connection, 15 browser scenarios on desktop and mobile
  (30 runs).
- `contract.test.ts` follows the problem statement line by line.
- Browser tests include an accessibility scan of every screen and use by keyboard alone.
- Load test up to 2,000 viewers, and servers killed while bowling: see [SCALING.md](SCALING.md).

## Not tested here

- **Docker images.** Docker Hub was out of reach. Each step of both Dockerfiles was run by hand in an
  empty folder instead. GitHub Actions builds and starts the real containers.
- **`prisma migrate deploy`.** Prisma's download was out of reach, so migrations were applied with its
  official WebAssembly engine of the same version. GitHub Actions runs the command itself.
- **A real push through Google or Mozilla.** Sending and showing are tested separately.
- **Voice with a real microphone.** Chrome, Edge and Safari have speech recognition; Firefox does not,
  and there the button is hidden.
