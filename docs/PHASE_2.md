# Phase 2 report: live engine, WebSockets and match centre

> Written when this phase was finished. Later phases have since filled in what it lists as missing.

## Delivered

- **Simulator.** Bowls a ball in the `demo` match every 2.5 seconds, for as long as the API runs. It
  covers every run value, wicket type and extra in the brief, plus free hits.
- **Scoring.** Each ball and the new totals are saved in one transaction. The rules are plain
  functions in `apps/api/src/modules/innings`.
- **WebSocket feed** with replay and reconnection. See [WEBSOCKET.md](WEBSOCKET.md).
- **Web app.** Landing page, login, signup, profile and match centre, for phone and desktop.
- `GET /api/matches/:id` (new), and `POST /api/matches/:id/simulate` now works for admins.

The Predict, Chat and Ask sections say they are not open yet. The leaderboard is connected, and empty
until Phase 3 scores predictions.

No database migration was needed.

## Decisions

| Decision                                        | Reason                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `ws` instead of Socket.IO                       | The contract asks for a plain `/ws?matchId=&since=` address       |
| 2.5 seconds between balls, not 3                | Leaves slack, so "at least one every 3 seconds" holds under load  |
| A full score message after every ball           | The browser never has to add up runs                              |
| No break between innings                        | A pause would break the 3-second promise                          |
| Commentary lines are built from the ball data   | They state facts only, and will be the fallback for AI in Phase 3 |
| The API address is read when the web app starts | One build can be deployed anywhere                                |

## Tests

137 in total, all passing:

- 112 API tests: scoring rules, 1,000 simulated innings, engine, WebSockets, and all of Phase 1.
- 9 tests of the browser's live connection.
- 8 browser scenarios, each on desktop and mobile (16 runs).

| Required test            | File                                                   |
| ------------------------ | ------------------------------------------------------ |
| Ball sequence generation | `engine.test.ts`                                       |
| Legal and illegal balls  | `innings.test.ts`, `database.test.ts`                  |
| Score calculations       | `innings.test.ts`, `engine.test.ts` (recounted in SQL) |
| WebSocket broadcast      | `websocket.test.ts`                                    |
| Replay from a seq        | `websocket.test.ts`                                    |
| Replay to live handover  | `websocket.test.ts` (80 clients joining mid-play)      |
| Reconnection             | `websocket.test.ts`, `e2e/match.spec.ts`               |
| 50 or more clients       | `websocket.test.ts` (100 clients)                      |
| UI updates after a ball  | `e2e/match.spec.ts`                                    |

The handover test was checked by breaking the handover in two ways; it failed both times.

A 150-second run against the built API, with 200 clients and 1,104 dropped connections, all on one
2-core machine: no ball missing or out of order, live delivery 9 ms at the 99th percentile and 11 ms
at worst, longest gap between balls 2.51 seconds. This is not a capacity limit; Phase 4 load tests.

## Known limitations

- **Run one API process.** A second would run its own simulator, and viewers on one would not get the
  other's balls live. Phase 4 adds Redis for this.
- **The match grows by about 34,500 balls a day** and nothing is deleted. Set
  `SIMULATOR_ENABLED=false` when you do not need it.
- The simulator simplifies two laws: wickets fall only on legal balls, and a run out completes no runs.
- The login token is kept in the browser's local storage, so a script injected into the page could
  read it. Moving to an HTTP-only cookie would change the login contract.
- The `pg` library prints one deprecation warning, caused by Prisma's adapter. It is harmless with the
  installed version.
- Still open from Phase 1: no rate limiting on login and signup.
