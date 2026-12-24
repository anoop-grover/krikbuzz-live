# API reference

Base URL: `http://localhost:4000`. Bodies are JSON, up to 16 KB. Response types are defined in
`packages/shared/src/index.ts`.

## Routes

| Method and path                     | Access    | Status                       |
| ----------------------------------- | --------- | ---------------------------- |
| `GET /api/health`                   | Public    | Works                        |
| `POST /api/auth/signup`             | Public    | Works                        |
| `POST /api/auth/login`              | Public    | Works                        |
| `GET /api/users/me`                 | Signed in | Works                        |
| `GET /api/matches`                  | Public    | Works                        |
| `GET /api/matches/:id`              | Public    | Works                        |
| `GET /api/matches/:id/balls`        | Public    | Works                        |
| `GET /api/matches/:id/leaderboard`  | Public    | Works; empty until Phase 3   |
| `POST /api/matches/:id/predictions` | Signed in | Checks the request, then 501 |
| `POST /api/matches/:id/chat`        | Signed in | Checks the request, then 501 |
| `POST /api/matches/:id/ask`         | Public    | Checks the request, then 501 |
| `POST /api/matches/:id/simulate`    | Admin     | Works                        |

The 501 routes already enforce sign-in, role, input and match existence. They store nothing.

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
| 413    | `PAYLOAD_TOO_LARGE`   | The body is over 16 KB                                |
| 500    | `INTERNAL_ERROR`      | Unexpected; the cause is in the server log            |
| 501    | `NOT_IMPLEMENTED`     | Ships in the phase given by `details.phase`           |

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

`limit` is 1-1000, default 500. The demo match never ends, so one response cannot hold every ball.
When `hasMore` is true, call again with `since` set to the last `seq` you received.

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
  "timestamp": "2026-12-24T06:00:00.000Z"
}
```

`over` starts at 1. `ball` is 1-6; a wide or no-ball has the number of the legal ball still to come.
`wicket` is null or `{ "type": "BOWLED", "player": {...} }`.

### `GET /api/matches/:id/leaderboard`

`200 {"leaderboard": [...]}`, the top 100. Entries have `rank`, `userId`, `name`, `points`,
`correctPredictions` and `totalPredictions`, counting scored predictions only. Ties on points are
split by correct predictions; if those match too, the rank is shared.

### `POST /api/matches/:id/predictions`

```json
{ "innings": 1, "over": 5, "bucket": "6-10" }
```

`bucket` is `0-5`, `6-10` or `11+`. `over` starts at 1.

### `POST /api/matches/:id/chat`

`{ "text": "..." }`, 1-500 characters.

### `POST /api/matches/:id/ask`

`{ "question": "..." }`, 1-300 characters. Will return `{ "answer": "..." }`.

### `POST /api/matches/:id/simulate`

Admin only. Bowls balls straight away, on top of the simulator's own. Everyone watching receives them.

`{ "balls": 6 }`, 1-30, default 1. Returns `200 { "balls": [...] }`.
