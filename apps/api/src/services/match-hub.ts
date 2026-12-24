import type { ScoreSnapshot } from '@krikbuzz/shared';
import type { RecordedBall } from '../modules/balls/ball.recorder.js';

/** Serialized once, however many clients receive it. */
export interface LiveUpdate {
  seq: number;
  ballJson: string;
  scoreJson: string;
}

export type LiveListener = (update: LiveUpdate) => void;

/** Passes new balls to whoever is watching a match. Phase 4 puts Redis Pub/Sub behind it. */
export class MatchHub {
  readonly #listeners = new Map<string, Set<LiveListener>>();
  readonly #latestScore = new Map<string, ScoreSnapshot>();

  subscribe(matchId: string, listener: LiveListener): () => void {
    const listeners = this.#listeners.get(matchId) ?? new Set();
    this.#listeners.set(matchId, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.#listeners.get(matchId) === listeners) {
        this.#listeners.delete(matchId);
      }
    };
  }

  publish({ ball, score }: RecordedBall): void {
    this.#latestScore.set(ball.matchId, score);
    const listeners = this.#listeners.get(ball.matchId);
    if (!listeners) return;
    const update = {
      seq: ball.seq,
      ballJson: JSON.stringify(ball),
      scoreJson: JSON.stringify(score),
    };
    for (const listener of listeners) listener(update);
  }

  /** The last score published by this process, if any. */
  latestScore(matchId: string): ScoreSnapshot | undefined {
    return this.#latestScore.get(matchId);
  }
}
