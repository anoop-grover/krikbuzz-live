import type { BallEvent } from '@krikbuzz/shared';

export type BallTone = 'out' | 'six' | 'four' | 'runs' | 'dot';

export function ballTone(ball: BallEvent): BallTone {
  if (ball.wicket) return 'out';
  if (ball.runsOffBat === 6) return 'six';
  if (ball.runsOffBat === 4) return 'four';
  return ball.totalRuns > 0 ? 'runs' : 'dot';
}

/** Scorebook shorthand: W, 4, 1lb, 2wd, 5nb (runs including the penalty). */
export function ballSymbol(ball: BallEvent): string {
  const { extras, totalRuns, wicket } = ball;
  if (wicket) return 'W';
  if (extras.wides > 0) return totalRuns === 1 ? 'wd' : `${totalRuns}wd`;
  if (extras.noBalls > 0) return totalRuns === 1 ? 'nb' : `${totalRuns}nb`;
  if (extras.byes > 0) return `${extras.byes}b`;
  if (extras.legByes > 0) return `${extras.legByes}lb`;
  return String(totalRuns);
}

/** "4.3" is the third ball of the fifth over. */
export const ballLabel = (ball: BallEvent): string => `${ball.over - 1}.${ball.ball}`;
