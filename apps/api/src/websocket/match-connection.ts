import type { ScoreSnapshot, ServerMessage } from '@krikbuzz/shared';
import type { WebSocket } from 'ws';
import type { BallsService } from '../modules/balls/balls.service.js';
import type { LiveUpdate, MatchHub } from '../services/match-hub.js';

const REPLAY_PAGE = 500;
/** A client this far behind is cut off. It reconnects and catches up from the database. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

export interface ConnectionDependencies {
  hub: MatchHub;
  balls: Pick<BallsService, 'listSince'>;
  loadScore: (matchId: string) => Promise<ScoreSnapshot>;
  onError: (error: unknown) => void;
}

/**
 * Sends one client every ball after `cursor`, in order, exactly once.
 *
 * The cursor is the last seq sent. The client subscribes to live balls before the first database
 * read, and until it has caught up a live ball is only noted, not sent. Replay repeats until the
 * cursor reaches the newest seq noted. That check and the switch to live happen in the same
 * synchronous step, so no ball can slip in between. If a live ball ever skips a seq, the same
 * replay fills the gap.
 */
export class MatchConnection {
  #cursor: number;
  #newestSeen: number;
  #live = false;
  #announced = false;
  #scoreSeq = -1;
  readonly #unsubscribe: () => void;

  constructor(
    private readonly socket: WebSocket,
    private readonly matchId: string,
    since: number,
    private readonly deps: ConnectionDependencies,
  ) {
    this.#cursor = since;
    this.#newestSeen = since;
    this.#unsubscribe = deps.hub.subscribe(matchId, (update) => this.#onUpdate(update));
    socket.once('close', this.#unsubscribe);
    this.#startCatchUp();
  }

  #onUpdate(update: LiveUpdate): void {
    if (update.kind === 'event') return this.#send(update.json);

    this.#newestSeen = Math.max(this.#newestSeen, update.seq);
    if (!this.#live) return;

    if (update.seq > this.#cursor + 1) {
      this.#live = false;
      this.#startCatchUp();
      return;
    }
    // Replay may already have sent this ball from the database, but never its score.
    if (update.seq > this.#cursor) {
      this.#send(update.ballJson);
      this.#cursor = update.seq;
    }
    this.#sendScore(update.seq, update.scoreJson);
  }

  #startCatchUp(): void {
    this.#catchUp().catch((error: unknown) => {
      this.deps.onError(error);
      this.socket.close(1011, 'Replay failed');
    });
  }

  async #catchUp(): Promise<void> {
    let hasMore: boolean;
    do {
      const page = await this.deps.balls.listSince(this.matchId, this.#cursor, REPLAY_PAGE);
      for (const ball of page.balls) {
        this.#send(JSON.stringify(ball));
        this.#cursor = ball.seq;
      }
      hasMore = page.hasMore;
      if (hasMore) await this.#drained();
      if (!this.#isOpen()) return;
    } while (hasMore || this.#cursor < this.#newestSeen);

    // Nothing may be awaited between the loop condition and this line.
    this.#live = true;

    if (!this.#announced) {
      this.#announced = true;
      this.#sendMessage({ type: 'ready', matchId: this.matchId, seq: this.#cursor });
    }
    // The published score saves a query, but only if it is the score after the last ball sent.
    const published = this.deps.hub.latestScore(this.matchId);
    if (published?.seq === this.#cursor) {
      this.#sendScore(published.seq, published.json);
    } else {
      const score = await this.deps.loadScore(this.matchId);
      this.#sendScore(score.seq, JSON.stringify(score));
    }
  }

  /** Never repeats a score or goes back to an older one. */
  #sendScore(seq: number, json: string): void {
    if (seq <= this.#scoreSeq) return;
    this.#scoreSeq = seq;
    this.#send(json);
  }

  #sendMessage(message: ServerMessage): void {
    this.#send(JSON.stringify(message));
  }

  #send(json: string): void {
    if (!this.#isOpen()) return;
    if (this.#live && this.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      this.socket.terminate();
      return;
    }
    this.socket.send(json);
  }

  #isOpen(): boolean {
    return this.socket.readyState === this.socket.OPEN;
  }

  /** Lets a long replay go out at the client's speed instead of piling up in memory. */
  async #drained(): Promise<void> {
    while (this.#isOpen() && this.socket.bufferedAmount > MAX_BUFFERED_BYTES / 2) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}
