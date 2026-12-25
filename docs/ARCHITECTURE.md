# Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app]
    SW[Service worker]
  end
  subgraph API1[API server 1]
    REST1[REST] --- Hub1[Match hub]
    Sim[Simulator] --> Engine[Match engine] --> Hub1
    Engine --> After[Commentary, highlights, wicket alerts]
  end
  subgraph API2[API server 2]
    REST2[REST] --- Hub2[Match hub]
    Standby[Simulator on standby]
  end
  UI -- HTTP --> REST1
  UI <-- WebSocket --> Hub1
  Engine -- one transaction per ball --> PG[(PostgreSQL)]
  Hub1 <-- Pub/Sub --> Redis[(Redis)]
  Redis <--> Hub2
  Hub2 -- replay --> PG
  After --> LLM[Gemini]
  After --> Push[Push service] --> SW
```

## What happens to a ball

1. The **simulator** asks the engine for a ball every 2.5 seconds. Only the server holding the lease
   on the match does this; the others stand by.
2. The **engine** works out striker, bowler and free hit from the stored balls, invents a delivery,
   and saves it in one transaction with the new totals. If the ball ends an over, the same
   transaction scores that over's predictions.
3. After the commit, the **hub** sends the ball and the full score to every viewer on this server,
   and to the other servers through Redis.
4. Only then does slower work start: AI commentary, highlights, leaderboard and wicket alerts.
   Nothing waits for it, and its results follow as separate messages.

PostgreSQL is the only source of truth. Redis and the AI can both be down, and the score still
arrives.

## Main parts

| Part             | Where                              | Job                                             |
| ---------------- | ---------------------------------- | ----------------------------------------------- |
| Scoring rules    | `modules/innings/innings.rules.ts` | Pure functions: strike, overs, end of innings   |
| Ball recorder    | `modules/balls/ball.recorder.ts`   | The one transaction that changes a score        |
| Match connection | `websocket/match-connection.ts`    | One viewer: replay, then live, in order         |
| Match hub        | `services/match-hub.ts`            | Sends to all viewers, here and on other servers |
| Simulator lease  | `services/simulator-lease.ts`      | One simulator per match, with takeover          |
| Predictions      | `modules/predictions`              | Locking and scoring                             |
| Ask the Match    | `modules/ai/ask.*.ts`              | Question to query to answer                     |
| Grounding        | `modules/ai/grounding.ts`          | Rejects AI text that says more than the data    |
| AI client        | `services/llm.ts`                  | Time limit, one retry, pause after a rate limit |
| Live client      | `apps/web/services/live-match.ts`  | Reconnects and remembers the last ball          |

`services/runtime.ts` builds and connects all of it, for the server and for the tests.
