import { describeBall, formatOvers, runRate, type BallEvent } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { generateDelivery } from '../src/modules/balls/ball.generator.js';
import {
  isFreeHit,
  isInningsOver,
  nextBallPosition,
  nextBatters,
  nextBowler,
  totalsOf,
  type Delivery,
} from '../src/modules/innings/innings.rules.js';
import { buildScore, type ScoreInput } from '../src/modules/innings/innings.score.js';
import { seededRandom } from './helpers/random.js';

const ORDER = Array.from({ length: 11 }, (_, i) => `bat${i + 1}`);
const BOWLERS = Array.from({ length: 6 }, (_, i) => `bowl${i + 1}`);

/** Fills in the derived fields, so a test only states what happened. */
function ball(change: Partial<Delivery> = {}): Delivery {
  const base = { runsOffBat: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, ...change };
  const extras = base.wides + base.noBalls + base.byes + base.legByes;
  return {
    strikerId: 'bat1',
    nonStrikerId: 'bat2',
    bowlerId: 'bowl1',
    ...base,
    extras,
    totalRuns: base.runsOffBat + extras,
    isLegal: base.wides === 0 && base.noBalls === 0,
    wicketType: null,
    dismissedPlayerId: null,
    ...change,
    isWicket: change.wicketType != null,
  };
}
const times = (n: number, make: () => Delivery) => Array.from({ length: n }, make);

describe('overs and run rate', () => {
  it.each([
    [0, '0.0'],
    [5, '0.5'],
    [6, '1.0'],
    [27, '4.3'],
    [120, '20.0'],
  ])('%i legal balls is %s overs', (balls, overs) => expect(formatOvers(balls)).toBe(overs));

  it('divides runs by legal balls over six', () => {
    expect(runRate(45, 27)).toBe(10);
    expect(runRate(7, 9)).toBe(4.67);
    expect(runRate(5, 0)).toBe(0);
  });
});

describe('totals', () => {
  it('counts wides and no-balls as runs but not as balls of the over', () => {
    const balls = [
      ball({ runsOffBat: 4 }),
      ball({ wides: 1 }),
      ball({ noBalls: 1, runsOffBat: 6 }),
      ball({ byes: 2 }),
      ball({ legByes: 1 }),
      ball({ wicketType: 'BOWLED', dismissedPlayerId: 'bat1' }),
    ];
    expect(totalsOf(balls)).toEqual({ runs: 15, wickets: 1, extras: 5, legalBalls: 4 });
  });

  it('numbers balls by legal deliveries', () => {
    expect(nextBallPosition(0)).toEqual({ overNumber: 1, ballNumber: 1 });
    expect(nextBallPosition(5)).toEqual({ overNumber: 1, ballNumber: 6 });
    expect(nextBallPosition(6)).toEqual({ overNumber: 2, ballNumber: 1 });
  });

  it('ends an innings on ten wickets, on overs, or on reaching the target', () => {
    const totals = { runs: 100, wickets: 9, extras: 0, legalBalls: 119 };
    const limits = { oversPerInnings: 20, target: null };
    expect(isInningsOver(totals, limits)).toBe(false);
    expect(isInningsOver({ ...totals, wickets: 10 }, limits)).toBe(true);
    expect(isInningsOver({ ...totals, legalBalls: 120 }, limits)).toBe(true);
    expect(isInningsOver(totals, { ...limits, target: 101 })).toBe(false);
    expect(isInningsOver(totals, { ...limits, target: 100 })).toBe(true);
  });
});

describe('strike rotation', () => {
  const next = (...balls: Delivery[]) => {
    const { strikerId, nonStrikerId } = nextBatters(balls, ORDER);
    return [strikerId, nonStrikerId];
  };

  it.each<[string, Partial<Delivery>, string]>([
    ['a dot', {}, 'bat1'],
    ['a single', { runsOffBat: 1 }, 'bat2'],
    ['two', { runsOffBat: 2 }, 'bat1'],
    ['a plain wide', { wides: 1 }, 'bat1'],
    ['a wide they ran on', { wides: 2 }, 'bat2'],
    ['a plain no-ball', { noBalls: 1 }, 'bat1'],
    ['a single off a no-ball', { noBalls: 1, runsOffBat: 1 }, 'bat2'],
    ['a leg bye', { legByes: 1 }, 'bat2'],
  ])('after %s', (_name, change, striker) => expect(next(ball(change))[0]).toBe(striker));

  it('changes ends after the sixth legal ball, not after a wide', () => {
    expect(next(...times(6, ball))).toEqual(['bat2', 'bat1']);
    expect(next(...times(5, ball), ball({ wides: 1 }))).toEqual(['bat1', 'bat2']);
    expect(next(...times(5, ball), ball({ runsOffBat: 1 }))).toEqual(['bat1', 'bat2']);
  });

  it('brings in the next batter at the end of the one who is out', () => {
    expect(next(ball({ wicketType: 'CAUGHT', dismissedPlayerId: 'bat1' }))).toEqual([
      'bat3',
      'bat2',
    ]);
    expect(next(ball({ wicketType: 'RUN_OUT', dismissedPlayerId: 'bat2' }))).toEqual([
      'bat1',
      'bat3',
    ]);
    const lastBall = ball({ wicketType: 'BOWLED', dismissedPlayerId: 'bat1' });
    expect(next(...times(5, ball), lastBall)).toEqual(['bat2', 'bat3']);
  });
});

describe('free hits', () => {
  it('follow a no-ball and survive a wide, but not a legal ball', () => {
    const noBall = ball({ noBalls: 1 });
    expect(isFreeHit([noBall])).toBe(true);
    expect(isFreeHit([noBall, ball({ wides: 1 })])).toBe(true);
    expect(isFreeHit([noBall, ball()])).toBe(false);
    expect(isFreeHit([])).toBe(false);
  });

  it('never cost a wicket other than a run out', () => {
    const random = seededRandom(1);
    const context = {
      batters: { strikerId: 'bat1', nonStrikerId: 'bat2' },
      bowlerId: 'bowl1',
      freeHit: true,
    };
    const types = new Set(
      times(20_000, () => generateDelivery(context, random)).map((b) => b.wicketType),
    );
    expect(types).toEqual(new Set([null, 'RUN_OUT']));
  });
});

describe('buildScore', () => {
  const team = (id: string) => ({ id, name: `Team ${id}`, shortName: id });
  const players = (ids: string[]) => ids.map((id) => ({ id, name: id }));
  const input = (change: Partial<ScoreInput>): ScoreInput => ({
    matchId: 'm',
    seq: 1,
    oversPerInnings: 20,
    innings: { number: 1, status: 'IN_PROGRESS' },
    battingTeam: team('A'),
    bowlingTeam: team('B'),
    batters: players(ORDER),
    bowlers: players(BOWLERS),
    balls: [],
    target: null,
    ...change,
  });

  it('credits batters and bowlers correctly', () => {
    const score = buildScore(
      input({
        balls: [
          ball({ runsOffBat: 4 }),
          ball({ wides: 1 }),
          ball({ noBalls: 1, runsOffBat: 6 }),
          ball({ byes: 2 }),
          ball({ wicketType: 'RUN_OUT', dismissedPlayerId: 'bat2' }),
        ],
      }),
    );
    expect(score.striker).toMatchObject({ id: 'bat1', runs: 10, balls: 4, fours: 1, sixes: 1 });
    expect(score.nonStriker).toMatchObject({ id: 'bat3', runs: 0, balls: 0 });
    // 4 + 1 wide + 7 off the no-ball. The byes and the run out are not the bowler's.
    expect(score.bowler).toMatchObject({ overs: '0.3', runs: 12, wickets: 0 });
    expect(score.innings).toMatchObject({ runs: 14, wickets: 1, extras: 4, overs: '0.3' });
  });

  it('describes a chase', () => {
    const score = buildScore(input({ target: 31, balls: times(60, () => ball()) }));
    expect(score.chase).toEqual({
      target: 31,
      runsNeeded: 31,
      ballsLeft: 60,
      requiredRunRate: 3.1,
    });
    expect(score.result).toBeNull();
  });

  it.each([
    [3, 'Team A won by 10 wickets'],
    [5, 'Scores level: a tie'],
    [7, 'Team B won by 2 runs'],
  ])('announces the result of chasing %i with 4 scored', (target, result) => {
    const score = buildScore(
      input({
        innings: { number: 2, status: 'COMPLETED' },
        target,
        balls: [ball({ runsOffBat: 4 })],
      }),
    );
    expect(score.result).toBe(result);
  });
});

describe('a thousand simulated innings', () => {
  it('always finish legally and produce every kind of event', () => {
    const random = seededRandom(2026);
    const seen = new Set<string>();
    let runs = 0;

    for (let n = 0; n < 1000; n += 1) {
      const balls: Delivery[] = [];
      while (!isInningsOver(totalsOf(balls), { oversPerInnings: 20, target: null })) {
        const { strikerId, nonStrikerId } = nextBatters(balls, ORDER);
        if (!strikerId || !nonStrikerId) throw new Error('Ran out of batters');
        const delivery = generateDelivery(
          {
            batters: { strikerId, nonStrikerId },
            bowlerId: nextBowler(balls, BOWLERS, 20, random),
            freeHit: isFreeHit(balls),
          },
          random,
        );
        balls.push(delivery);
        if (delivery.isLegal && !delivery.isWicket && delivery.extras === 0) {
          seen.add(`bat ${delivery.runsOffBat}`);
        }
        for (const extra of ['wides', 'noBalls', 'byes', 'legByes'] as const) {
          if (delivery[extra] > 0) seen.add(extra);
        }
        if (delivery.wicketType) seen.add(delivery.wicketType);
      }

      const totals = totalsOf(balls);
      runs += totals.runs;
      expect(totals.wickets === 10 || totals.legalBalls === 120).toBe(true);
      const legal = balls.filter((b) => b.isLegal);
      for (const id of BOWLERS) {
        expect(legal.filter((b) => b.bowlerId === id).length).toBeLessThanOrEqual(24);
      }
      for (let i = 6; i < legal.length; i += 6) {
        expect(legal[i]!.bowlerId).not.toBe(legal[i - 1]!.bowlerId);
      }
    }

    expect([...seen].sort()).toEqual(
      [
        ...[0, 1, 2, 3, 4, 6].map((r) => `bat ${r}`),
        ...['wides', 'noBalls', 'byes', 'legByes'],
        ...['BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET'],
      ].sort(),
    );
    // An average T20 innings.
    expect(runs / 1000).toBeGreaterThan(130);
    expect(runs / 1000).toBeLessThan(190);
  });
});

describe('describeBall', () => {
  const event: BallEvent = {
    type: 'ball',
    id: 'x',
    matchId: 'm',
    inningsId: 'i',
    innings: 1,
    seq: 1,
    over: 1,
    ball: 1,
    striker: { id: 's', name: 'Asha' },
    nonStriker: { id: 'n', name: 'Noor' },
    bowler: { id: 'b', name: 'Bela' },
    runsOffBat: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
    totalRuns: 0,
    isLegal: true,
    wicket: null,
    timestamp: '',
    commentary: null,
  };
  it('states only what happened', () => {
    expect(describeBall(event)).toBe('Bela to Asha: no run.');
    expect(describeBall({ ...event, runsOffBat: 4 })).toBe('Bela to Asha: four.');
    expect(
      describeBall({ ...event, runsOffBat: 1, extras: { ...event.extras, noBalls: 1, total: 1 } }),
    ).toBe('Bela to Asha: no-ball, 1 run.');
    expect(describeBall({ ...event, wicket: { type: 'RUN_OUT', player: event.nonStriker } })).toBe(
      'Bela to Asha: Noor is out, run out.',
    );
  });
});
