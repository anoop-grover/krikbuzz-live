import type { WicketType } from '@krikbuzz/shared';

/** The scoring facts of one delivery. Matches the columns of the Ball table. */
export interface Delivery {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsOffBat: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  extras: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
}

export interface InningsTotals {
  runs: number;
  wickets: number;
  extras: number;
  legalBalls: number;
}

export function totalsOf(balls: readonly Delivery[]): InningsTotals {
  const totals = { runs: 0, wickets: 0, extras: 0, legalBalls: 0 };
  for (const ball of balls) {
    totals.runs += ball.totalRuns;
    totals.extras += ball.extras;
    if (ball.isWicket) totals.wickets += 1;
    if (ball.isLegal) totals.legalBalls += 1;
  }
  return totals;
}

export function isInningsOver(
  totals: InningsTotals,
  limits: { oversPerInnings: number; target: number | null },
): boolean {
  return (
    totals.wickets >= 10 ||
    totals.legalBalls >= limits.oversPerInnings * 6 ||
    (limits.target !== null && totals.runs >= limits.target)
  );
}

/** Where the next ball falls. Over and ball are 1-based; an illegal ball does not advance them. */
export const nextBallPosition = (legalBalls: number) => ({
  overNumber: Math.floor(legalBalls / 6) + 1,
  ballNumber: (legalBalls % 6) + 1,
});

/** Runs the batters physically ran. The penalty run of a wide or no-ball is not one of them. */
const runsRan = (ball: Delivery): number =>
  ball.wides > 0 ? ball.wides - 1 : ball.runsOffBat + ball.byes + ball.legByes;

export interface Batters {
  strikerId: string | null;
  nonStrikerId: string | null;
}

/** Who faces the next ball. A slot is null when the side has no batter left to fill it. */
export function nextBatters(balls: readonly Delivery[], battingOrder: readonly string[]): Batters {
  const last = balls.at(-1);
  if (!last) return { strikerId: battingOrder[0] ?? null, nonStrikerId: battingOrder[1] ?? null };

  let striker: string | null = last.strikerId;
  let nonStriker: string | null = last.nonStrikerId;

  if (runsRan(last) % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

  if (last.dismissedPlayerId) {
    const used = new Set(balls.flatMap((ball) => [ball.strikerId, ball.nonStrikerId]));
    const incoming = battingOrder.find((id) => !used.has(id)) ?? null;
    if (striker === last.dismissedPlayerId) striker = incoming;
    else nonStriker = incoming;
  }

  const overEnded = last.isLegal && totalsOf(balls).legalBalls % 6 === 0;
  if (overEnded) [striker, nonStriker] = [nonStriker, striker];

  return { strikerId: striker, nonStrikerId: nonStriker };
}

/** A no-ball earns a free hit, which a following wide or no-ball carries over. */
export function isFreeHit(balls: readonly Delivery[]): boolean {
  for (let i = balls.length - 1; i >= 0; i -= 1) {
    const ball = balls[i]!;
    if (ball.noBalls > 0) return true;
    if (ball.isLegal) return false;
  }
  return false;
}

/**
 * Keeps the same bowler during an over. For a new over, picks whoever has bowled least, never the
 * previous bowler. Spreading overs evenly means the quota cannot leave the side without a bowler.
 */
export function nextBowler(
  balls: readonly Delivery[],
  bowlers: readonly string[],
  oversPerInnings: number,
  random: () => number,
): string {
  const last = balls.at(-1);
  const { legalBalls } = totalsOf(balls);
  const overInProgress = last && !(last.isLegal && legalBalls % 6 === 0);
  if (overInProgress) return last.bowlerId;

  const legalBallsBy = (id: string) => balls.filter((b) => b.isLegal && b.bowlerId === id).length;
  const quota = Math.ceil(oversPerInnings / 5) * 6;
  const available = bowlers
    .filter((id) => id !== last?.bowlerId)
    .map((id) => ({ id, bowled: legalBallsBy(id) }))
    .filter(({ bowled }) => bowled < quota);
  const least = Math.min(...available.map(({ bowled }) => bowled));
  const candidates = available.filter(({ bowled }) => bowled === least);
  const pick = candidates[Math.floor(random() * candidates.length)];
  if (!pick) throw new Error('No bowler is available for the next over');
  return pick.id;
}

/** The first over that has not started, given the innings so far. */
export function nextOver(
  innings: { number: number; isOver: boolean; oversPerInnings: number },
  balls: readonly Delivery[],
): { innings: number; over: number; ballsLeft: number } {
  const inNextInnings = { innings: innings.number + 1, over: 1 };
  if (innings.isOver) return { ...inNextInnings, ballsLeft: 0 };

  const { legalBalls } = totalsOf(balls);
  const last = balls.at(-1);
  const isBetweenOvers = !last || (last.isLegal && legalBalls % 6 === 0);
  if (isBetweenOvers) {
    return { innings: innings.number, over: legalBalls / 6 + 1, ballsLeft: 0 };
  }
  const current = Math.floor(legalBalls / 6) + 1;
  const ballsLeft = 6 - (legalBalls % 6);
  return current === innings.oversPerInnings
    ? { ...inNextInnings, ballsLeft }
    : { innings: innings.number, over: current + 1, ballsLeft };
}
