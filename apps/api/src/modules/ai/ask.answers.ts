import { describeBall, type BallEvent } from '@krikbuzz/shared';
import type { LoadedInnings } from '../innings/innings.repository.js';
import { battingCard, bowlingCard, buildScore } from '../innings/innings.score.js';
import type { Query } from './ask.intents.js';

const count = (n: number, noun: string, plural = `${noun}s`) => `${n} ${n === 1 ? noun : plural}`;

export interface AnswerInput {
  query: Query;
  innings: LoadedInnings;
  lastBall: BallEvent | null;
}

/**
 * Answers one kind of question from stored balls. Every number in every answer is calculated here;
 * the AI is never shown an answer and never writes one. Null means the data cannot answer.
 */
export function answerFromData({ query, innings, lastBall }: AnswerInput): string | null {
  const { balls, battingTeam, bowlingTeam, oversPerInnings } = innings;
  const score = buildScore(innings);
  const { runs, wickets, overs, legalBalls, runRate, extras } = score.innings;
  const total = `${runs}/${wickets} after ${overs} overs`;
  const where = query.previousInnings ? 'in the previous innings' : 'in this innings';
  const hasStarted = balls.length > 0;

  switch (query.intent) {
    case 'score':
      return `${battingTeam.name} ${query.previousInnings ? 'made' : 'are'} ${total}.`;

    case 'run_rate':
      return hasStarted
        ? `The run rate is ${runRate.toFixed(2)}: ${count(runs, 'run')} in ${overs} overs.`
        : null;

    case 'required': {
      if (!score.chase) {
        return `${battingTeam.name} are batting first in this game, so there is no chase yet. They are ${total}.`;
      }
      if (score.result) return `${score.result}.`;
      const { runsNeeded, ballsLeft, requiredRunRate } = score.chase;
      return `${battingTeam.name} need ${count(runsNeeded, 'run')} from ${count(ballsLeft, 'ball')}, a required run rate of ${requiredRunRate?.toFixed(2)}.`;
    }

    case 'target':
      return score.chase
        ? `The target is ${score.chase.target}. ${battingTeam.name} are ${total}.`
        : `There is no target yet: ${battingTeam.name} are batting first in this game.`;

    case 'situation': {
      if (score.result) return `${score.result}.`;
      if (!score.chase) {
        return `Nobody has won yet. ${battingTeam.name} are batting first and are ${total}.`;
      }
      const { runsNeeded, ballsLeft } = score.chase;
      return `Nobody has won yet. ${battingTeam.name} need ${count(runsNeeded, 'run')} from ${count(ballsLeft, 'ball')}.`;
    }

    case 'teams':
      return `${battingTeam.name} are batting and ${bowlingTeam.name} are bowling.`;

    case 'top_scorer': {
      const [top, ...others] = battingCard(innings);
      if (!hasStarted || !top || top.runs === 0) return null;
      const tied = others.filter((batter) => batter.runs === top.runs);
      const line = `${top.name} is the top scorer ${where} with ${count(top.runs, 'run')} from ${count(top.balls, 'ball')}`;
      return tied.length > 0
        ? `${line}, level on runs with ${tied.map((batter) => batter.name).join(' and ')}.`
        : `${line}.`;
    }

    case 'best_bowler': {
      const [best, ...others] = bowlingCard(innings);
      if (!best || best.wickets === 0) {
        return hasStarted ? `No bowler has taken a wicket ${where}.` : null;
      }
      const tied = others.filter((bowler) => bowler.wickets === best.wickets);
      const line = `${best.name} has the most wickets ${where}: ${best.wickets} for ${best.runs} in ${best.overs} overs`;
      return tied.length > 0
        ? `${line}, level on wickets with ${tied.map((bowler) => bowler.name).join(' and ')}.`
        : `${line}.`;
    }

    case 'current_batters': {
      const { striker, nonStriker } = score;
      const both = [striker, nonStriker].flatMap((batter) =>
        batter ? [`${batter.name} on ${batter.runs} from ${count(batter.balls, 'ball')}`] : [],
      );
      if (query.previousInnings || score.innings.status === 'COMPLETED' || !striker) {
        return `Nobody is batting right now: the innings is over at ${total}.`;
      }
      return `${both.join(' and ')}. ${striker.name} is on strike.`;
    }

    case 'current_bowler':
      return score.bowler && !query.previousInnings
        ? `${score.bowler.name} bowled the last ball. Figures: ${score.bowler.wickets} for ${score.bowler.runs} in ${score.bowler.overs} overs.`
        : null;

    case 'player': {
      const player = [...innings.batters, ...innings.bowlers].find((p) => p.id === query.playerId);
      if (!player) return null;
      const batting = battingCard(innings).find((line) => line.id === player.id);
      if (batting) {
        const isOut = balls.some((ball) => ball.dismissedPlayerId === player.id);
        return `${player.name} has ${count(batting.runs, 'run')} from ${count(batting.balls, 'ball')} ${where}, with ${count(batting.fours, 'four')} and ${count(batting.sixes, 'six', 'sixes')}, and is ${isOut ? 'out' : 'not out'}.`;
      }
      const bowling = bowlingCard(innings).find((line) => line.id === player.id);
      if (bowling) {
        return `${player.name} has bowled ${bowling.overs} overs ${where}, taking ${count(bowling.wickets, 'wicket')} for ${count(bowling.runs, 'run')}.`;
      }
      const isBatting = innings.batters.some((p) => p.id === player.id);
      return `${player.name} has not ${isBatting ? 'batted' : 'bowled'} ${where}.`;
    }

    case 'wickets':
      return `${battingTeam.name} have lost ${count(wickets, 'wicket')} ${where}.`;

    case 'last_wicket': {
      const fall = balls.findLast((ball) => ball.isWicket);
      const player = innings.batters.find((p) => p.id === fall?.dismissedPlayerId);
      if (!fall || !player) return hasStarted ? `No wicket has fallen ${where}.` : null;
      const line = battingCard(innings).find((batter) => batter.id === player.id)!;
      const how = fall.wicketType!.toLowerCase().replace('_', ' ').replace('lbw', 'LBW');
      return `${player.name} was the last to get out: ${how} for ${line.runs} from ${count(line.balls, 'ball')}, in over ${fall.overNumber}.`;
    }

    case 'last_ball':
      return lastBall && `${describeBall(lastBall)} ${battingTeam.name} are ${total}.`;

    case 'last_over': {
      const completed = Math.floor(legalBalls / 6);
      if (completed === 0) return null;
      return overLine(innings, completed, 'The last completed over');
    }

    case 'over': {
      const number = query.over ?? 0;
      return number >= 1 && number <= oversPerInnings
        ? overLine(innings, number, `Over ${number}`)
        : null;
    }

    case 'best_over': {
      const numbers = [...new Set(balls.map((ball) => ball.overNumber))];
      const best = numbers
        .map((number) => ({ number, runs: runsInOver(innings, number) }))
        .sort((a, b) => b.runs - a.runs)[0];
      return best
        ? `Over ${best.number} is the most expensive ${where}, with ${count(best.runs, 'run')}.`
        : null;
    }

    case 'fours':
      return `${battingTeam.name} have hit ${count(balls.filter((b) => b.runsOffBat === 4).length, 'four')} ${where}.`;

    case 'sixes':
      return `${battingTeam.name} have hit ${count(balls.filter((b) => b.runsOffBat === 6).length, 'six', 'sixes')} ${where}.`;

    case 'extras':
      return `${bowlingTeam.name} have given ${count(extras, 'extra')} ${where}.`;

    case 'overs_left': {
      if (score.innings.status === 'COMPLETED') return `The innings is over at ${total}.`;
      const left = oversPerInnings * 6 - legalBalls;
      return `${count(left, 'ball')} are left in the innings, which is ${Math.floor(left / 6)}.${left % 6} overs.`;
    }
  }
}

const runsInOver = ({ balls }: LoadedInnings, over: number) =>
  balls.filter((ball) => ball.overNumber === over).reduce((sum, ball) => sum + ball.totalRuns, 0);

function overLine(innings: LoadedInnings, over: number, label: string): string {
  const inOver = innings.balls.filter((ball) => ball.overNumber === over);
  if (inOver.length === 0) return `Over ${over} has not been bowled in this innings.`;
  const wickets = inOver.filter((ball) => ball.isWicket).length;
  const isRunning = inOver.filter((ball) => ball.isLegal).length < 6;
  const soFar = isRunning && innings.innings.status !== 'COMPLETED' ? ' so far' : '';
  const name = label.startsWith('The') ? `${label} (over ${over})` : label;
  return `${name} brought ${count(runsInOver(innings, over), 'run')} and ${count(wickets, 'wicket')}${soFar}.`;
}
