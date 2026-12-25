'use client';

import type { BatterLine, ScoreSnapshot } from '@krikbuzz/shared';
import { motion } from 'framer-motion';
import { useMatchStore } from '@/store/match-store';
import { ConnectionStatus } from './connection-status';
import { ThisOver } from './this-over';
import { WicketAlerts } from './wicket-alerts';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** One line on where the innings stands. */
function situation({ innings, chase, result }: ScoreSnapshot): string {
  if (result) return result;
  if (innings.status === 'COMPLETED') {
    return `${innings.bowlingTeam.name} need ${innings.runs + 1} to win`;
  }
  if (chase) {
    return `Need ${count(chase.runsNeeded, 'run')} from ${count(chase.ballsLeft, 'ball')} to win`;
  }
  return `${innings.battingTeam.name} batting first`;
}

function Batter({ batter, onStrike }: { batter: BatterLine; onStrike: boolean }) {
  return (
    <tr>
      <th scope="row" className="w-full max-w-0 truncate py-1.5 text-left font-medium">
        {batter.name}
        {onStrike && (
          <>
            <span aria-hidden className="text-six">
              *
            </span>
            <span className="sr-only"> (on strike)</span>
          </>
        )}
      </th>
      <td className="pl-4 text-right text-lg font-bold">{batter.runs}</td>
      <td className="pl-4 text-right text-dim">{batter.balls}</td>
      <td className="pl-4 text-right text-dim">{batter.fours}</td>
      <td className="pl-4 text-right text-dim">{batter.sixes}</td>
    </tr>
  );
}

export function Scoreboard({
  matchId,
  venue,
  isCompactOnPhone,
}: {
  matchId: string;
  venue: string;
  isCompactOnPhone: boolean;
}) {
  const status = useMatchStore((state) => state.status);
  const score = useMatchStore((state) => state.score);
  const balls = useMatchStore((state) => state.balls);
  if (!score) return null;
  const detail = isCompactOnPhone ? 'max-lg:hidden' : '';
  const { innings, chase, striker, nonStriker, bowler } = score;

  return (
    <section aria-label="Scoreboard" className="border-b border-rail bg-stand">
      <div
        className={`mx-auto grid w-full max-w-6xl gap-x-16 gap-y-7 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-9 ${isCompactOnPhone ? 'py-3' : 'py-6'}`}
      >
        <div>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6">
            <ConnectionStatus status={status} />
            <WicketAlerts matchId={matchId} />
          </div>
          <h1
            className={`type-wide font-extrabold text-balance lg:mt-2 lg:text-3xl ${isCompactOnPhone ? 'text-lg' : 'mt-2 text-2xl sm:text-3xl'}`}
          >
            {innings.battingTeam.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-end gap-x-5 gap-y-1">
            <p
              data-testid="score"
              className={`type-wide leading-none font-extrabold tabular-nums lg:text-8xl ${isCompactOnPhone ? 'text-4xl' : 'text-7xl sm:text-8xl'}`}
            >
              {/* A new key replays the animation, which draws the eye only when the score moves. */}
              <motion.span
                key={`${innings.number}-${innings.runs}-${innings.wickets}`}
                initial={{ opacity: 0.35 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4 }}
              >
                {innings.runs}/{innings.wickets}
              </motion.span>
            </p>
            <p
              className={`font-semibold lg:pb-1 lg:text-2xl ${isCompactOnPhone ? 'text-base' : 'pb-1 text-xl sm:text-2xl'}`}
            >
              <span data-testid="overs" className="tabular-nums">
                {innings.overs}
              </span>{' '}
              overs
            </p>
          </div>
          <p
            className={`font-semibold lg:mt-4 lg:text-lg ${isCompactOnPhone ? 'mt-2' : 'mt-4 text-lg'}`}
          >
            {situation(score)}
          </p>
          <dl className={`mt-3 flex flex-wrap gap-x-8 gap-y-2 text-dim ${detail}`}>
            <div className="flex gap-2">
              <dt>Run rate</dt>
              <dd data-testid="run-rate" className="font-semibold text-chalk tabular-nums">
                {innings.runRate.toFixed(2)}
              </dd>
            </div>
            {chase && (
              <>
                {chase.requiredRunRate !== null && innings.status !== 'COMPLETED' && (
                  <div className="flex gap-2">
                    <dt>Required</dt>
                    <dd className="font-semibold text-chalk tabular-nums">
                      {chase.requiredRunRate.toFixed(2)}
                    </dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt>Target</dt>
                  <dd className="font-semibold text-chalk tabular-nums">{chase.target}</dd>
                </div>
              </>
            )}
            <div className="flex gap-2">
              <dt>Extras</dt>
              <dd className="font-semibold text-chalk tabular-nums">{innings.extras}</dd>
            </div>
          </dl>
        </div>

        <div className={`space-y-6 ${detail}`}>
          <ThisOver balls={balls} />
          {score.freeHit && innings.status !== 'COMPLETED' && (
            <p className="font-semibold text-six">Next ball is a free hit</p>
          )}
          <table className="w-full tabular-nums">
            <caption className="sr-only">Batters at the crease</caption>
            <thead>
              <tr className="text-sm text-dim">
                <th scope="col" className="text-left font-medium">
                  Batter
                </th>
                <th scope="col" className="pl-4 text-right font-medium">
                  Runs
                </th>
                <th scope="col" className="pl-4 text-right font-medium">
                  Balls
                </th>
                <th scope="col" className="pl-4 text-right font-medium">
                  4s
                </th>
                <th scope="col" className="pl-4 text-right font-medium">
                  6s
                </th>
              </tr>
            </thead>
            <tbody>
              {striker && <Batter batter={striker} onStrike />}
              {nonStriker && <Batter batter={nonStriker} onStrike={false} />}
            </tbody>
          </table>
          {bowler && (
            <p className="flex justify-between gap-4 border-t border-rail pt-3">
              <span className="truncate font-medium">
                <span className="text-dim">Bowling </span>
                {bowler.name}
              </span>
              <span className="shrink-0 tabular-nums">
                <strong>
                  {bowler.wickets}/{bowler.runs}
                </strong>{' '}
                <span className="text-dim">({bowler.overs})</span>
              </span>
            </p>
          )}
        </div>
      </div>
      <p className={`mx-auto w-full max-w-6xl px-4 pb-4 text-sm text-dim sm:px-6 ${detail}`}>
        Innings {innings.number} at {venue}
      </p>
    </section>
  );
}
