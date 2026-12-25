# Phase 3 report: predictions, chat and AI

## Delivered

- **Predictions** for any over that has not started, one per fan and over. Scored when the over ends:
  10 points for the right range, 3 for the one next to it. Live leaderboard.
- **Fan chat**, live and stored, with 5 messages per 10 seconds and moderation (HTTP 422).
- **AI commentary** for every ball, sent after the ball and never holding it up.
- **Ask the Match**: 21 kinds of questions, answered from stored balls; everything else is refused.
- **Highlights**: three sentences when an innings ends.

## Decisions

| Decision                                                     | Reason                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| The AI never writes a number in an answer                    | What it does not write, it cannot invent                                       |
| Plain questions are understood without the AI                | Instant, free, and works when the AI is down                                   |
| One AI request covers all waiting balls                      | 24 balls a minute would use up most rate limits                                |
| No AI commentary while nobody is watching                    | Saves the quota for when it is read                                            |
| Chat stays open when the AI fails                            | The word list still runs; closing the chat would punish everyone               |
| Any future over in this innings or the next can be predicted | Wider than "the next over", so a client that is a little behind is not refused |
| An over never bowled is not scored                           | The innings can end first; the prediction stays without a result               |
| "Top scorer" means this innings                              | The demo match has no end, so a total over all of it would mean little         |

## Tests

`predictions.test.ts`, `chat.test.ts`, `ai.test.ts`, `llm-providers.test.ts`, and browser tests in
`e2e/match.spec.ts`.

The checks were tested too: with the lock, the grounding check, the lease or the echo filter removed,
a test fails.

## Known limitations

- **The connection to Gemini has not been tried with a real key.** The build machine could not reach
  it. The request format is tested against a stand-in; run `npm run ai:check` with your key.
- The grounding check is strict, so some good AI lines are replaced by plain ones.
- An answer is only as good as the choice of question. The AI could choose the wrong kind, and give a
  true answer to a different question. Each answer therefore says what it is about.
