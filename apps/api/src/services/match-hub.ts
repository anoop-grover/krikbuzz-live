import type { MatchEvent } from '@krikbuzz/shared';
import type { RecordedBall } from '../modules/balls/ball.recorder.js';
import type { EventBus } from './event-bus.js';

/** Serialized once, however many clients receive it. */
export type LiveUpdate =
  | { kind: 'ball'; seq: number; ballJson: string; scoreJson: string }
  | { kind: 'event'; json: string };

export type LiveListener = (update: LiveUpdate) => void;

type BusMessage = { matchId: string; update: LiveUpdate } | { watching: string[] };

const PRESENCE_INTERVAL_MS = 10_000;

/** Passes balls and events to whoever is watching a match, in this process and in all others. */
export class MatchHub {
  readonly #listeners = new Map<string, Set<LiveListener>>();
  readonly #latestScore = new Map<string, { seq: number; json: string }>();
  readonly #watchedElsewhereAt = new Map<string, number>();
  readonly #presence: NodeJS.Timeout | undefined;

  constructor(private readonly bus?: EventBus) {
    if (!bus) return;
    bus.onMessage((payload) => {
      const message = JSON.parse(payload) as BusMessage;
      if ('watching' in message) {
        for (const matchId of message.watching) this.#watchedElsewhereAt.set(matchId, Date.now());
      } else {
        this.#deliver(message.matchId, message.update);
      }
    });
    this.#presence = setInterval(() => {
      const watching = [...this.#listeners.keys()];
      if (watching.length > 0) this.#broadcast({ watching });
    }, PRESENCE_INTERVAL_MS);
    this.#presence.unref();
  }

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

  publishBall({ ball, score }: RecordedBall): void {
    this.#publish(ball.matchId, {
      kind: 'ball',
      seq: ball.seq,
      ballJson: JSON.stringify(ball),
      scoreJson: JSON.stringify(score),
    });
  }

  publishEvent(event: MatchEvent): void {
    this.#publish(event.matchId, { kind: 'event', json: JSON.stringify(event) });
  }

  /** The last score published by any process, if one has been. */
  latestScore(matchId: string): { seq: number; json: string } | undefined {
    return this.#latestScore.get(matchId);
  }

  /** Whether anyone is following the match, in this process or another. */
  isWatched(matchId: string): boolean {
    const elsewhere = this.#watchedElsewhereAt.get(matchId) ?? 0;
    return this.#listeners.has(matchId) || Date.now() - elsewhere < PRESENCE_INTERVAL_MS * 2.5;
  }

  close(): void {
    clearInterval(this.#presence);
  }

  /** Viewers here are served directly, so they do not depend on Redis. */
  #publish(matchId: string, update: LiveUpdate): void {
    this.#deliver(matchId, update);
    this.#broadcast({ matchId, update });
  }

  #broadcast(message: BusMessage): void {
    this.bus?.publish(JSON.stringify(message));
  }

  #deliver(matchId: string, update: LiveUpdate): void {
    if (update.kind === 'ball') {
      this.#latestScore.set(matchId, { seq: update.seq, json: update.scoreJson });
    }
    for (const listener of this.#listeners.get(matchId) ?? []) listener(update);
  }
}
