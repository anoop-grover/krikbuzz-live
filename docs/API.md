# API reference

Base URL: `http://localhost:4000`. Bodies are JSON, up to 16 KB. Response types are defined in
`packages/shared/src/index.ts`.

## Routes

| Method and path                        | Access    |
| -------------------------------------- | --------- |
| `GET /api/health`                      | Public    |
| `POST /api/auth/signup`                | Public    |
| `POST /api/auth/login`                 | Public    |
| `GET /api/users/me`                    | Signed in |
| `GET /api/matches`                     | Public    |
| `GET /api/matches/:id`                 | Public    |
| `GET /api/matches/:id/balls`           | Public    |
| `GET /api/matches/:id/highlights`      | Public    |
| `GET /api/matches/:id/leaderboard`     | Public    |
| `POST /api/matches/:id/predictions`    | Signed in |
| `GET /api/matches/:id/predictions/me`  | Signed in |
| `GET /api/matches/:id/chat`            | Public    |
| `POST /api/matches/:id/chat`           | Signed in |
| `POST /api/matches/:id/ask`            | Public    |
| `POST /api/matches/:id/simulate`       | Admin     |
| `GET /api/push/key`                    | Public    |
| `POST`, `DELETE /api/matches/:id/push` | Signed in |

## Authentication

Send the token from signup or login on each request:

```
Authorization: Bearer <token>
```

Tokens last for `JWT_EXPIRES_IN` (1 day by default). They hold a user ID and no role: the API reads
the role from the database on every request.

## Errors

Every error has the same shape. `details` is present only for some codes.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "details": [{ "field": "email", "message": "Invalid email address" }]
  }
}
```

| Status | Code                  | Meaning                                               |
| ------ | --------------------- | ----------------------------------------------------- |
| 400    | `VALIDATION_ERROR`    | A field is missing or wrong; `details` lists each one |
| 400    | `BAD_REQUEST`         | The body is not valid JSON                            |
| 401    | `UNAUTHENTICATED`     | The token is missing or invalid                       |
| 401    | `TOKEN_EXPIRED`       | Sign in again                                         |
| 401    | `INVALID_CREDENTIALS` | Wrong email or password                               |
| 403    | `FORBIDDEN`           | Signed in, but not an admin                           |
| 404    | `NOT_FOUND`           | No such match or route                                |
| 409    | `EMAIL_TAKEN`         | An account with this email exists                     |
| 409    | `MATCH_NOT_READY`     | The match lacks players or innings                    |
| 409    | `OVER_LOCKED`         | The over has already started                          |
| 409    | `OVER_NOT_OPEN`       | The innings is too far ahead to predict               |
| 409    | `ALREADY_PREDICTED`   | One prediction per over                               |
| 422    | `MESSAGE_BLOCKED`     | Moderation refused the chat message                   |
| 429    | `RATE_LIMITED`        | Too many requests; wait for the time in `Retry-After` |
| 503    | `NOT_AVAILABLE`       | Wicket alerts are not set up on this server           |
| 413    | `PAYLOAD_TOO_LARGE`   | The body is over 16 KB                                |
| 500    | `INTERNAL_ERROR`      | Unexpected; the cause is in the server log            |

## Details

### `GET /api/health`

`200 {"status":"ok"}` when the database answers, otherwise `503 {"status":"unavailable"}`.

### `POST /api/auth/signup`

```json
{ "email": "asha@example.com", "password": "at-least-8-chars", "name": "Asha" }
```

Password: 8-128 characters. Name: 1-60. Emails are trimmed and lower-cased. Unknown fields,
including `role`, are ignored. Returns `201`:

```json
{
  "token": "...",
  "user": { "id": "...", "name": "Asha", "email": "asha@example.com", "role": "FAN" }
}
```

### `POST /api/auth/login`

Takes `email` and `password`. Returns `200` with the same body as signup. The response is identical
for a wrong password and an unknown email.

### `GET /api/users/me`

`200 {"user": {...}}`, the same `user` object as above.

### `GET /api/matches`

`200 {"matches": [...]}`, newest first, at most 50. Each match has its teams, status, `lastSeq` and
`currentInnings` (or null).

### `GET /api/matches/:id`

Everything needed to draw the match centre, taken at one moment:

- `match`: as in the list above.
- `score`: the full score, in the same format as the WebSocket's [score message](WEBSOCKET.md).
- `recentBalls`: up to 36 balls, oldest first.

To follow the match from there, open the WebSocket with `since` set to `score.seq`.

### `GET /api/matches/:id/balls?since=<seq>&limit=<n>`

Returns balls with a `seq` greater than `since` (default 0), oldest first.

```json
{ "balls": [], "hasMore": false }
```

**Without `limit`, every ball after `since` is returned**, however many there are. With `limit`
(1-1000), you get that many; when `hasMore` is true, ask again with `since` set to the last `seq`.

Each ball has this shape:

```json
{
  "type": "ball",
  "id": "...",
  "matchId": "demo",
  "inningsId": "...",
  "innings": 1,
  "seq": 2,
  "over": 1,
  "ball": 2,
  "striker": { "id": "...", "name": "..." },
  "nonStriker": { "id": "...", "name": "..." },
  "bowler": { "id": "...", "name": "..." },
  "runsOffBat": 0,
  "extras": { "wides": 1, "noBalls": 0, "byes": 0, "legByes": 0, "total": 1 },
  "totalRuns": 1,
  "isLegal": false,
  "wicket": null,
  "timestamp": "2026-12-24T06:00:00.000Z",
  "commentary": null
}
```

`over` starts at 1. `ball` is 1-6; a wide or no-ball has the number of the legal ball still to come.
`wicket` is null or `{ "type": "BOWLED", "player": {...} }`. `commentary` is null until it is written.

### `GET /api/matches/:id/leaderboard`

`200 {"leaderboard": [...]}`, the top 100. Entries have `rank`, `userId`, `name`, `points`,
`correctPredictions` and `totalPredictions`, counting scored predictions only. Ties on points are
split by correct predictions; if those match too, the rank is shared.

### `GET /api/matches/:id/highlights`

`200 {"highlights": [...]}`: the last three finished innings, newest first. Each has `innings`,
`title` and `highlights`, always three sentences.

### `POST /api/matches/:id/predictions`

```json
{ "innings": 1, "over": 5, "bucket": "6-10" }
```

`bucket` is `0-5`, `6-10` or `11+`, for all runs in the over, extras included. `over` starts at 1.
Use the `innings` and `over` of the latest ball: any later over of that innings is open, and so are
all overs of the next one. `score.nextOver` in `GET /api/matches/:id` names the next over to start.

Returns `201`:

```json
{ "prediction": { "innings": 1, "over": 5, "bucket": "6-10", "result": null } }
```

Once the over has ended, `result` is `{ "runs": 8, "bucket": "6-10", "points": 10 }`.

### `GET /api/matches/:id/predictions/me`

`200 {"predictions": [...]}`: your 20 latest, newest first.

### `POST /api/matches/:id/chat`

`{ "text": "..." }`, 1-500 characters. Returns `201 {"message": {...}}` with `id`, `user`, `text` and
`createdAt`. At most 5 messages in any 10 seconds; refused messages count.

### `GET /api/matches/:id/chat`

`200 {"messages": [...]}`: the latest 50, oldest first.

### `POST /api/matches/:id/ask`

`{ "question": "..." }`, 1-300 characters. Returns `200 { "answer": "..." }`. When the stored balls
cannot answer: `I don't have enough match data to answer that question.` At most 60 questions a
minute from one address.

It knows the score, run rate, chase, target, result, teams, top scorer, best bowler, batters and
bowler right now, any one player, wickets, last wicket, last ball, last over, any one over, the best
over, fours, sixes, extras, and overs left; for this innings or the previous one.

### Push alerts

`GET /api/push/key` returns `{"publicKey": "..."}`, or null when alerts are not set up. `POST
/api/matches/:id/push` takes the JSON of a browser's `PushSubscription`; `DELETE` takes
`{"endpoint": "..."}`. Both return `204`.

### `POST /api/matches/:id/simulate`

Admin only. Bowls balls straight away, on top of the simulator's own. Everyone watching receives them.

`{ "balls": 6 }`, 1-30, default 1. Returns `200 { "balls": [...] }`.
