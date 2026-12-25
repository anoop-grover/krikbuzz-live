# WebSocket protocol

```
ws://localhost:4000/ws?matchId=<id>&since=<seq>
```

The feed is public and one-way: the server ignores anything a client sends.

- `matchId` is required.
- `since` is the last ball you have. You get every later ball, then live ones. Use `0` for the whole
  match. Without it, you get only new balls.

## Messages

Each message is one JSON object with a `type`.

| Type          | When                                 | Content                                                |
| ------------- | ------------------------------------ | ------------------------------------------------------ |
| `ball`        | Replay, then every new ball          | See [the ball format](API.md)                          |
| `ready`       | Once, when the replay is complete    | `matchId`, `seq` of the last ball sent                 |
| `score`       | After `ready`, then after every ball | Full score after ball `seq`                            |
| `heartbeat`   | Every 15 seconds                     | Nothing. Lets a browser notice a connection that died. |
| `commentary`  | Soon after a ball                    | `seq` of the ball and its `text`                       |
| `over`        | When an over ends                    | `innings`, `over`, `runs`                              |
| `leaderboard` | When predictions were scored         | `leaderboard`, as in the REST API                      |
| `chat`        | For each new message                 | `message`                                              |
| `highlights`  | When an innings ends                 | `highlights`, as in the REST API                       |

The last five are not replayed. After a reconnect, load what you need of them from the REST API.

Balls arrive in `seq` order with no gaps and no repeats. A score never goes back to an older `seq`.

```json
{
  "type": "score",
  "matchId": "demo",
  "seq": 148,
  "innings": {
    "number": 2,
    "status": "IN_PROGRESS",
    "battingTeam": { "id": "...", "name": "Mumbai Monsoons", "shortName": "MUM" },
    "bowlingTeam": { "id": "...", "name": "Bengaluru Banyans", "shortName": "BLR" },
    "runs": 45,
    "wickets": 1,
    "extras": 2,
    "legalBalls": 27,
    "overs": "4.3",
    "runRate": 10
  },
  "chase": { "target": 131, "runsNeeded": 86, "ballsLeft": 93, "requiredRunRate": 5.55 },
  "striker": { "id": "...", "name": "...", "runs": 20, "balls": 12, "fours": 3, "sixes": 0 },
  "nonStriker": { "id": "...", "name": "...", "runs": 14, "balls": 9, "fours": 1, "sixes": 1 },
  "bowler": { "id": "...", "name": "...", "overs": "0.3", "runs": 6, "wickets": 0 },
  "freeHit": false,
  "result": null,
  "nextOver": { "innings": 2, "over": 6, "ballsLeft": 3 }
}
```

`chase` is null in odd-numbered innings. `result` is set when a chase ends.
`nextOver` is the next over to start, with the legal balls left before it does.

## Refused connections

The server answers with an HTTP status instead of upgrading: 400 for bad parameters, 403 for a
browser origin not in `CORS_ORIGINS`, 404 for an unknown match.

## Reconnecting

Remember the `seq` of the last ball and pass it as `since`. Wait a little longer after each failed
attempt, with some randomness. The web app's client is `apps/web/services/live-match.ts`; after more
than ten minutes away it loads the match again instead of replaying.

## How replay hands over to live

A simple "read the database, then subscribe" loses any ball bowled in between. Each connection
(`apps/api/src/websocket/match-connection.ts`) avoids that:

1. It subscribes to live balls first. Until it has caught up, a live ball is only noted, not sent.
2. It reads stored balls after its cursor and sends them, moving the cursor along.
3. It repeats step 2 until the cursor reaches the newest ball noted.
4. That check and the switch to live run without a pause in between, so nothing can slip through.

If a live ball ever skips a number, the connection goes back to step 2 and fills the gap.

A client that reads too slowly (over 1 MB waiting) is disconnected. It catches up when it returns.

With several servers, a ball bowled on one reaches the others through Redis. The rule is the same: a
live ball is sent only if it is exactly the next number.
