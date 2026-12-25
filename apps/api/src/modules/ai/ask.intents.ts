/** Every question the app can answer. The AI may only choose from this list. */
export const INTENTS = {
  score: 'the current score, total or overs bowled',
  run_rate: 'the current run rate',
  required: 'runs needed, balls left in a chase, or the required run rate',
  target: 'the target of the chase',
  situation: 'who is winning or who won',
  teams: 'which team is batting or bowling, or who is playing',
  top_scorer: 'the batter with the most runs',
  best_bowler: 'the bowler with the most wickets or best figures',
  current_batters: 'the batters at the crease now and their runs',
  current_bowler: 'the bowler bowling now and their figures',
  player: 'the runs, wickets or figures of one named player',
  wickets: 'how many wickets have fallen',
  last_wicket: 'who got out last',
  last_ball: 'what happened on the last ball',
  last_over: 'the runs scored in the last completed over',
  over: 'the runs scored in one numbered over',
  best_over: 'the over with the most runs',
  fours: 'how many fours have been hit',
  sixes: 'how many sixes have been hit',
  extras: 'how many extras have been given',
  overs_left: 'how many overs or balls remain in the innings',
} as const;

export type Intent = keyof typeof INTENTS;

export interface Query {
  intent: Intent;
  /** For `player`. */
  playerId?: string;
  /** For `over`. */
  over?: number;
  /** The innings before the current one, instead of the current one. */
  previousInnings: boolean;
}
