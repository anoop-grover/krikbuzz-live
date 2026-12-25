import type { PrismaClient } from '../generated/prisma/client.js';
import { recordNextBall, type RecordedBall } from '../modules/balls/ball.recorder.js';
import type { MatchHub } from './match-hub.js';

/** Work that follows a ball. It must not throw, and nothing waits for it. */
export type AfterBall = (recorded: RecordedBall) => void;

/** The only way balls enter a match: stores each one, then publishes it. */
export class MatchEngine {
  readonly #queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly hub: MatchHub,
    private readonly afterBall: AfterBall = () => undefined,
    private readonly random: () => number = Math.random,
  ) {}

  /** Calls for one match run one at a time, so balls are published in the order they were stored. */
  bowl(matchId: string): Promise<RecordedBall> {
    const previous = this.#queues.get(matchId) ?? Promise.resolve();
    const result = previous.then(async () => {
      const recorded = await recordNextBall(this.prisma, matchId, this.random);
      this.hub.publishBall(recorded);
      this.afterBall(recorded);
      return recorded;
    });
    // A failed ball must not block the ones behind it.
    this.#queues.set(
      matchId,
      result.catch(() => undefined),
    );
    return result;
  }
}
