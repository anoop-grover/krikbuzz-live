import type { Logger } from '../config/logger.js';
import type { MatchEngine } from './match-engine.js';
import type { Lease } from './simulator-lease.js';

const MAX_RETRY_DELAY_MS = 15_000;
const STANDBY_CHECK_MS = 1_000;

/** Bowls a ball at a steady pace until stopped. Stands by while another process does it. */
export class Simulator {
  #timer: NodeJS.Timeout | undefined;
  #current: Promise<void> | undefined;
  #running = false;
  #failures = 0;

  constructor(
    private readonly engine: Pick<MatchEngine, 'bowl'>,
    private readonly lease: Lease,
    private readonly matchId: string,
    private readonly intervalMs: number,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.logger.info({ matchId: this.matchId, intervalMs: this.intervalMs }, 'Simulator started');
    this.#schedule(Date.now());
  }

  /** Resolves once any ball in progress is stored and another process may take over. */
  async stop(): Promise<void> {
    this.#running = false;
    clearTimeout(this.#timer);
    await this.#current;
    await this.lease.release();
  }

  #schedule(dueAt: number): void {
    this.#timer = setTimeout(
      () => {
        this.#current = this.#tick(dueAt);
      },
      Math.max(0, dueAt - Date.now()),
    );
  }

  async #tick(dueAt: number): Promise<void> {
    let nextAt: number;
    try {
      if (!(await this.lease.hold())) {
        if (this.#running) this.#schedule(Date.now() + STANDBY_CHECK_MS);
        return;
      }
      await this.engine.bowl(this.matchId);
      this.#failures = 0;
      // Measured from when this ball was due, so time spent bowling does not slow the pace.
      nextAt = Math.max(dueAt + this.intervalMs, Date.now());
    } catch (error) {
      this.#failures += 1;
      const delay = Math.min(this.intervalMs * 2 ** (this.#failures - 1), MAX_RETRY_DELAY_MS);
      nextAt = Date.now() + delay;
      this.logger.error(
        { err: error, matchId: this.matchId, retryInMs: delay },
        'Could not bowl a ball',
      );
    }
    if (this.#running) this.#schedule(nextAt);
  }
}
