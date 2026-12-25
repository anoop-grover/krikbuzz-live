import {
  formatOvers,
  runRate,
  type BatterLine,
  type BowlerLine,
  type InningsStatus,
  type PlayerRef,
  type ScoreSnapshot,
  type TeamSummary,
} from '@krikbuzz/shared';
import { isFreeHit, nextBatters, nextOver, totalsOf, type Delivery } from './innings.rules.js';

export interface ScoreInput {
  matchId: string;
  seq: number;
  oversPerInnings: number;
  innings: { number: number; status: InningsStatus };
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  /** In batting order. */
  batters: readonly PlayerRef[];
  bowlers: readonly PlayerRef[];
  balls: readonly Delivery[];
  target: number | null;
}

function batterLine(player: PlayerRef, balls: readonly Delivery[]): BatterLine {
  // A wide does not count as a ball faced; a no-ball does.
  const faced = balls.filter((ball) => ball.strikerId === player.id && ball.wides === 0);
  return {
    id: player.id,
    name: player.name,
    runs: faced.reduce((sum, ball) => sum + ball.runsOffBat, 0),
    balls: faced.length,
    fours: faced.filter((ball) => ball.runsOffBat === 4).length,
    sixes: faced.filter((ball) => ball.runsOffBat === 6).length,
  };
}

function bowlerLine(player: PlayerRef, balls: readonly Delivery[]): BowlerLine {
  const bowled = balls.filter((ball) => ball.bowlerId === player.id);
  return {
    id: player.id,
    name: player.name,
    overs: formatOvers(bowled.filter((ball) => ball.isLegal).length),
    // Byes and leg byes are not charged to the bowler.
    runs: bowled.reduce((sum, ball) => sum + ball.runsOffBat + ball.wides + ball.noBalls, 0),
    // Nor is a run out credited to them.
    wickets: bowled.filter((ball) => ball.isWicket && ball.wicketType !== 'RUN_OUT').length,
  };
}

type Card = Pick<ScoreInput, 'batters' | 'bowlers' | 'balls'>;

/** Everyone who has batted, best score first. Equal scores go to whoever faced fewer balls. */
export function battingCard({ batters, balls }: Card): BatterLine[] {
  const seen = new Set(balls.flatMap((ball) => [ball.strikerId, ball.nonStrikerId]));
  return batters
    .filter((player) => seen.has(player.id))
    .map((player) => batterLine(player, balls))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);
}

/** Everyone who has bowled, best figures first: most wickets, then fewest runs. */
export function bowlingCard({ bowlers, balls }: Card): BowlerLine[] {
  const seen = new Set(balls.map((ball) => ball.bowlerId));
  return bowlers
    .filter((player) => seen.has(player.id))
    .map((player) => bowlerLine(player, balls))
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
}

function resultOf(input: ScoreInput, runs: number, wickets: number): string | null {
  if (input.target === null || input.innings.status !== 'COMPLETED') return null;
  if (runs >= input.target) {
    const left = 10 - wickets;
    return `${input.battingTeam.name} won by ${left} wicket${left === 1 ? '' : 's'}`;
  }
  const margin = input.target - 1 - runs;
  if (margin === 0) return 'Scores level: a tie';
  return `${input.bowlingTeam.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

export function buildScore(input: ScoreInput): ScoreSnapshot {
  const { balls, target } = input;
  const totals = totalsOf(balls);
  const { strikerId, nonStrikerId } = nextBatters(
    balls,
    input.batters.map((player) => player.id),
  );
  const batter = (id: string | null) => {
    const player = input.batters.find((candidate) => candidate.id === id);
    return player ? batterLine(player, balls) : null;
  };
  const bowler = input.bowlers.find((player) => player.id === balls.at(-1)?.bowlerId);
  const ballsLeft = input.oversPerInnings * 6 - totals.legalBalls;
  const runsNeeded = target === null ? 0 : Math.max(0, target - totals.runs);

  return {
    type: 'score',
    matchId: input.matchId,
    seq: input.seq,
    innings: {
      number: input.innings.number,
      status: input.innings.status,
      battingTeam: input.battingTeam,
      bowlingTeam: input.bowlingTeam,
      ...totals,
      overs: formatOvers(totals.legalBalls),
      runRate: runRate(totals.runs, totals.legalBalls),
    },
    chase:
      target === null
        ? null
        : {
            target,
            runsNeeded,
            ballsLeft,
            requiredRunRate: ballsLeft === 0 ? null : runRate(runsNeeded, ballsLeft),
          },
    striker: batter(strikerId),
    nonStriker: batter(nonStrikerId),
    bowler: bowler ? bowlerLine(bowler, balls) : null,
    freeHit: isFreeHit(balls),
    result: resultOf(input, totals.runs, totals.wickets),
    nextOver: nextOver(
      {
        number: input.innings.number,
        isOver: input.innings.status === 'COMPLETED',
        oversPerInnings: input.oversPerInnings,
      },
      balls,
    ),
  };
}
