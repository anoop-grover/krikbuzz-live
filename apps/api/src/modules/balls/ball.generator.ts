import type { WicketType } from '@krikbuzz/shared';
import type { Batters, Delivery } from '../innings/innings.rules.js';

type Weighted<T> = readonly (readonly [value: T, weight: number])[];

function pick<T>(options: Weighted<T>, random: () => number): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let remaining = random() * total;
  for (const [value, weight] of options) {
    remaining -= weight;
    if (remaining < 0) return value;
  }
  return options.at(-1)![0];
}

// Roughly how often each happens per 100 balls of T20 cricket.
const EVENTS: Weighted<'bat' | 'wicket' | 'wide' | 'noBall' | 'byes' | 'legByes'> = [
  ['bat', 88.5],
  ['wicket', 5],
  ['wide', 3.5],
  ['noBall', 0.7],
  ['byes', 0.7],
  ['legByes', 1.6],
];
const BAT_RUNS: Weighted<number> = [
  [0, 36],
  [1, 39],
  [2, 7.5],
  [3, 0.6],
  [4, 11.5],
  [6, 5.4],
];
const WIDES: Weighted<number> = [
  [1, 90],
  [2, 6],
  [5, 4],
];
const BYES: Weighted<number> = [
  [1, 75],
  [2, 12],
  [4, 13],
];
const DISMISSALS: Weighted<WicketType> = [
  ['CAUGHT', 62],
  ['BOWLED', 18],
  ['LBW', 9],
  ['RUN_OUT', 7],
  ['STUMPED', 3],
  ['HIT_WICKET', 1],
];

export interface DeliveryContext {
  batters: { [K in keyof Batters]: string };
  bowlerId: string;
  freeHit: boolean;
}

/**
 * Invents one plausible delivery.
 *
 * Wickets fall only on legal balls, and a run out completes no runs. Both are simplifications of
 * the laws, but neither ever produces an illegal scorecard.
 */
export function generateDelivery(context: DeliveryContext, random: () => number): Delivery {
  let runsOffBat = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let wicketType: WicketType | null = null;

  switch (pick(EVENTS, random)) {
    case 'bat':
      runsOffBat = pick(BAT_RUNS, random);
      break;
    case 'wicket': {
      const dismissal = pick(DISMISSALS, random);
      // On a free hit a batter can only be run out, so anything else becomes a dot ball.
      if (!context.freeHit || dismissal === 'RUN_OUT') wicketType = dismissal;
      break;
    }
    case 'wide':
      wides = pick(WIDES, random);
      break;
    case 'noBall':
      noBalls = 1;
      runsOffBat = pick(BAT_RUNS, random);
      break;
    case 'byes':
      byes = pick(BYES, random);
      break;
    case 'legByes':
      legByes = pick(BYES, random);
      break;
  }

  const { strikerId, nonStrikerId } = context.batters;
  const nonStrikerOut = wicketType === 'RUN_OUT' && random() < 0.5;
  const extras = wides + noBalls + byes + legByes;

  return {
    strikerId,
    nonStrikerId,
    bowlerId: context.bowlerId,
    runsOffBat,
    wides,
    noBalls,
    byes,
    legByes,
    extras,
    totalRuns: runsOffBat + extras,
    isLegal: wides === 0 && noBalls === 0,
    isWicket: wicketType !== null,
    wicketType,
    dismissedPlayerId: wicketType === null ? null : nonStrikerOut ? nonStrikerId : strikerId,
  };
}
