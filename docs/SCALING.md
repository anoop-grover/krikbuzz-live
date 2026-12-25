# Scaling

## Measured

`npm run load-test` against the production build. API, PostgreSQL, Redis and all viewers shared one
2-core machine, 25 seconds per step. One viewer in ten lost its connection once and came back.

| Servers          | Viewers | Median delay | 99th percentile | Worst | Balls missing or out of order | Server CPU    | Memory |
| ---------------- | ------- | ------------ | --------------- | ----- | ----------------------------- | ------------- | ------ |
| 1                | 50      | 1 ms         | 3 ms            | 6 ms  | 0                             | 2% of a core  | 208 MB |
| 1                | 500     | 8 ms         | 21 ms           | 22 ms | 0                             | 5% of a core  | 239 MB |
| 1                | 1,000   | 8 ms         | 27 ms           | 28 ms | 0                             | 7% of a core  | 212 MB |
| 1                | 2,000   | 18 ms        | 40 ms           | 46 ms | 0                             | 12% of a core | 259 MB |
| 2, through Redis | 1,000   | 10 ms        | 41 ms           | 59 ms | 0                             | Not measured  |        |

Delay is counted from the first viewer to receive a ball to each of the others. There was no real
network in between: over the internet, add the distance.

The longest gap between balls was 2.57 seconds.

**When a server goes away** while it is the one bowling:

| How                | Longest gap between balls | Balls lost |
| ------------------ | ------------------------- | ---------- |
| Killed (`SIGKILL`) | 6.8 s                     | 0          |
| Stopped normally   | 3.0 s                     | 0          |

We have not tested more than 2,000 viewers, and make no claim beyond that.

## Running several servers

Set the same `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET` on each. No sticky sessions are needed: a
viewer can reconnect to any server.

- **Redis Pub/Sub** carries balls, chat and other events between servers. It keeps nothing, so a
  message can be lost while a server reconnects. The next ball shows the gap, and PostgreSQL fills it.
- **A lease** in PostgreSQL decides who runs the simulator.
- **Rate limits** are shared through Redis. If Redis fails, each server limits on its own.

## Towards 100,000 viewers

What to change, in the order it should start to matter:

| Limit                                                       | Change                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| Outgoing data: about 1.5 KB per ball and viewer, so 60 MB/s | More servers; send only changes to the score; compress once for everyone  |
| Reconnect storms: two or more queries each, 10 connections  | Keep the last few hundred balls in memory; add a pooler such as PgBouncer |
| Loading the match page: four queries for each visitor       | Cache the match for a second, in Redis or a CDN                           |
| Scoring an over inside the ball's transaction               | Move it to a queue; the unique key already makes repeats harmless         |
| Leaderboard added up over all predictions                   | Keep totals per fan, in a table or a Redis sorted set                     |
| Chat: every message to every viewer                         | Rooms, and one combined message every half second                         |
| All matches in one Redis channel                            | One channel per match; subscribe only where there are viewers             |
