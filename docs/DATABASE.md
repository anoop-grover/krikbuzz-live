# Database

PostgreSQL 16 through Prisma 7. The schema is `prisma/schema.prisma`; migrations are in
`prisma/migrations`.

## Relationships

```mermaid
erDiagram
  Role ||--o{ User : "has"
  User ||--o{ Prediction : "makes"
  User ||--o{ ChatMessage : "writes"
  User ||--o{ Notification : "receives"
  Team ||--o{ Player : "has"
  Team ||--o{ Match : "plays home or away"
  Match ||--o{ Innings : "has"
  Match ||--o{ Prediction : "receives"
  Match ||--o{ ChatMessage : "has"
  Match |o--o{ Notification : "is about"
  Innings ||--o| InningsHighlights : "summed up by"
  User ||--o{ PushSubscription : "owns"
  Match ||--o{ PushSubscription : "is watched by"
  Innings ||--o{ Ball : "has"
  Player ||--o{ Ball : "bats, bowls or is out"
  Ball ||--o| Commentary : "described by"
  Prediction ||--o| PredictionResult : "scored as"
```

## Tables

| Model               | Purpose                                    | Key uniqueness                         |
| ------------------- | ------------------------------------------ | -------------------------------------- |
| `Role`              | `FAN` and `ADMIN`                          | name                                   |
| `User`              | Accounts                                   | email                                  |
| `Team`, `Player`    | Squads                                     | team name; batting order within a team |
| `Match`             | A fixture; `lastSeq` numbers its balls     | id (`demo` for the demo match)         |
| `Innings`           | Running totals                             | match + number                         |
| `Ball`              | Every delivery                             | match + seq                            |
| `Commentary`        | One line per ball                          | match + seq                            |
| `Prediction`        | A fan's guess for an over                  | user + match + innings + over          |
| `PredictionResult`  | Points for a guess                         | prediction                             |
| `ChatMessage`       | Fan chat                                   | -                                      |
| `Notification`      | Reserved for an in-app inbox; not used yet | -                                      |
| `InningsHighlights` | Three highlights                           | innings                                |
| `PushSubscription`  | A browser that wants wicket alerts         | endpoint                               |

## Rules the database enforces

These are `CHECK` constraints and data at the end of the first migration, because Prisma's schema
language cannot express them. Keep them if you ever regenerate that migration.

- A ball's extras equal wides + no-balls + byes + leg-byes, and its total equals bat runs + extras.
- A ball is legal exactly when it has no wides and no no-balls.
- A wicket always has a type and a dismissed player; other balls have neither.
- A ball's innings must belong to the ball's match (composite foreign key).
- A match and an innings need two different teams.
- Emails are stored trimmed and lower-cased.
- Prediction points are 0, 3 or 10.
- An innings has exactly three highlights.

The two roles are inserted by the migration, so signup works on a database that was never seeded.

## Design notes

- **Locks.** Storing a ball locks its match row. Saving a prediction takes a shared lock on the same
  row, so an over cannot start between the check and the save.
- **`Match.simulatorId` and `simulatorUntil`** are the lease that lets one server at a time bowl.
- **Ball order.** `seq` increases across a whole match, not per innings. The transaction that
  inserts a ball first increments `Match.lastSeq`; that row lock keeps numbers consecutive.
- **No separate game state.** Who is batting, who bowls next and free hits are all worked out from
  stored balls, so a restart continues exactly where the match was.
- **Endless demo match.** Innings numbers are not limited to 2, so `demo` can keep going under one ID.
  Even-numbered innings chase the total of the innings before.
- **Predictions store an innings number**, not a foreign key, so a fan can predict the first over of
  an innings that has not been created yet.

## Commands

```bash
npm run db:migrate         # apply migrations
npm run db:migrate:dev     # create one after editing the schema (needs CREATEDB)
npm run db:migrate:test    # apply migrations to TEST_DATABASE_URL
npm run db:seed            # demo match, plus an admin if configured
```

The seed only adds what is missing. It never resets a match in progress. The one thing it overwrites
is the configured admin's password and role.
