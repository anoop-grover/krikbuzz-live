import {
  HEARTBEAT_INTERVAL_MS,
  type BallEvent,
  type MatchEvent,
  type ScoreSnapshot,
  type ServerMessage,
} from '@krikbuzz/shared';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface LiveMatchHandlers {
  /** Balls not seen before, in order. A replay arrives as one batch. */
  onBalls: (balls: BallEvent[]) => void;
  onScore: (score: ScoreSnapshot) => void;
  /** Commentary, chat and so on. Events sent while disconnected are not repeated. */
  onEvent: (event: MatchEvent) => void;
  onStatus: (status: ConnectionStatus) => void;
  /** Away so long that loading the match again beats replaying every missed ball. */
  onStale: () => void;
}

const SILENCE_LIMIT_MS = HEARTBEAT_INTERVAL_MS * 2.5;
const STALE_AFTER_MS = 10 * 60_000;
const MAX_RETRY_DELAY_MS = 15_000;

/** Follows one match. Reconnects by itself, asking only for the balls it has not seen. */
export class LiveMatch {
  #cursor: number;
  #socket: WebSocket | null = null;
  #ready = false;
  #replayed: BallEvent[] = [];
  #attempts = 0;
  /** When the server last spoke. Decides whether replaying is still worthwhile. */
  #lastMessageAt: number;
  /** Restarts with each connection, so a new one gets its full time to answer. */
  #quietSince = Date.now();
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #watchdog: ReturnType<typeof setInterval>;
  #closed = false;

  constructor(
    private readonly url: string,
    private readonly matchId: string,
    since: number,
    private readonly handlers: LiveMatchHandlers,
    /** When `since` was true. Earlier than now if the match was loaded from this device. */
    loadedAt: number = Date.now(),
  ) {
    this.#cursor = since;
    this.#lastMessageAt = loadedAt;
    window.addEventListener('online', this.#onOnline);
    window.addEventListener('offline', this.#onOffline);
    this.#watchdog = setInterval(() => {
      const silent = Date.now() - this.#quietSince > SILENCE_LIMIT_MS;
      if (this.#socket && silent) this.#drop();
    }, 5_000);
    this.#connect();
  }

  close(): void {
    this.#closed = true;
    clearInterval(this.#watchdog);
    clearTimeout(this.#retryTimer);
    window.removeEventListener('online', this.#onOnline);
    window.removeEventListener('offline', this.#onOffline);
    this.#detach();
  }

  #onOnline = () => {
    this.#attempts = 0;
    this.#drop();
  };

  #onOffline = () => {
    this.#detach();
    clearTimeout(this.#retryTimer);
    this.handlers.onStatus('offline');
  };

  #connect(): void {
    if (this.#closed) return;
    clearTimeout(this.#retryTimer);
    // The `online` event starts the next attempt.
    if (!navigator.onLine) return this.#onOffline();
    if (Date.now() - this.#lastMessageAt > STALE_AFTER_MS) {
      this.handlers.onStale();
      // Reloading may fail too, so keep asking until the owner replaces this instance.
      this.#retryLater();
      return;
    }

    const query = new URLSearchParams({ matchId: this.matchId, since: String(this.#cursor) });
    const socket = new WebSocket(`${this.url}/ws?${query}`);
    this.#socket = socket;
    this.#ready = false;
    this.#quietSince = Date.now();
    socket.onmessage = (event) => this.#receive(JSON.parse(String(event.data)) as ServerMessage);
    // Browsers fire `close` after every `error`, so one handler covers both.
    socket.onclose = () => this.#drop();
  }

  #receive(message: ServerMessage): void {
    this.#lastMessageAt = this.#quietSince = Date.now();
    switch (message.type) {
      case 'ball':
        if (message.seq <= this.#cursor) return;
        if (message.seq > this.#cursor + 1) return this.#drop();
        this.#cursor = message.seq;
        if (this.#ready) this.handlers.onBalls([message]);
        else this.#replayed.push(message);
        return;
      case 'score':
        return this.handlers.onScore(message);
      case 'ready':
        this.#ready = true;
        this.#attempts = 0;
        this.#flush();
        return this.handlers.onStatus('live');
      case 'heartbeat':
        return;
      default:
        return this.handlers.onEvent(message);
    }
  }

  #flush(): void {
    if (this.#replayed.length === 0) return;
    const balls = this.#replayed;
    this.#replayed = [];
    this.handlers.onBalls(balls);
  }

  /** Lets go of the current socket and tries again after a growing, randomized delay. */
  #drop(): void {
    this.#detach();
    this.handlers.onStatus('reconnecting');
    this.#retryLater();
  }

  #retryLater(): void {
    clearTimeout(this.#retryTimer);
    // The first retry is quick. Randomness stops a crowd from returning at the same instant.
    const ceiling = Math.min(500 * 2 ** this.#attempts, MAX_RETRY_DELAY_MS);
    this.#attempts += 1;
    this.#retryTimer = setTimeout(() => this.#connect(), ceiling * (0.5 + Math.random() / 2));
  }

  #detach(): void {
    // The cursor already counts these, so they must not be lost with the socket.
    this.#flush();
    const socket = this.#socket;
    this.#socket = null;
    if (!socket) return;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
  }
}
