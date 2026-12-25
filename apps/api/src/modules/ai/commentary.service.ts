import { describeBall, type BallEvent } from '@krikbuzz/shared';
import { z } from 'zod';
import type { Logger } from '../../config/logger.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Llm } from '../../services/llm.js';
import type { MatchHub } from '../../services/match-hub.js';
import { isCommentaryGrounded } from './grounding.js';

const TIMEOUT_MS = 12_000;
const MAX_BATCH = 10;
/** Beyond this the AI has fallen behind for good, and late commentary helps nobody. */
const MAX_WAITING = 30;

const SYSTEM = `You write live cricket commentary. The input is JSON: a list of balls, each with its seq, bowler, striker and what happened.
Write one lively sentence of at most 20 words for each ball.
Use only the facts given for that ball. Name the striker or the bowler. Say what happened: the runs, the extra or the wicket.
Never mention shots, fielding positions, speed, swing, spin, the crowd, the score, records, or anything else that is not in the input.
Vary the wording from ball to ball. No emojis.
Reply only with JSON: {"lines": [{"seq": 1, "text": "..."}]}, with one entry for each ball.`;

const answerSchema = z.object({
  lines: z.array(z.object({ seq: z.number().int(), text: z.string() })),
});

/**
 * Gives every ball one line of commentary, away from the live feed: `add` returns at once.
 *
 * Balls wait in a queue and one request covers all that are waiting, which keeps within the rate
 * limits of an AI service at 24 balls a minute. A ball the AI cannot describe, or describes with
 * anything that is not in its data, gets a plain sentence built from that data.
 */
export class CommentaryWriter {
  #waiting: BallEvent[] = [];
  #timer: NodeJS.Timeout | undefined;
  #nextRequestAt = 0;
  #work: Promise<void> = Promise.resolve();
  #request: Promise<void> | undefined;
  #stopped = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly hub: MatchHub,
    private readonly logger: Logger,
    private readonly llm: Llm | undefined,
    private readonly requestsPerMinute: number,
  ) {}

  add(ball: BallEvent): void {
    // Nobody is there to read it, so the request is saved for when somebody is.
    if (!this.llm || !this.hub.isWatched(ball.matchId)) {
      this.#enqueueSave([ball], new Map());
      return;
    }
    this.#waiting.push(ball);
    if (this.#waiting.length > MAX_WAITING) {
      this.#enqueueSave(this.#waiting.splice(0, MAX_BATCH), new Map());
    }
    this.#plan();
  }

  /** Lets a request in progress finish, then writes a plain line for every ball still waiting. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#request;
    this.#enqueueSave(this.#waiting.splice(0), new Map());
    await this.idle();
  }

  /** Resolves when everything handed over so far has been stored. */
  async idle(): Promise<void> {
    await this.#work;
  }

  #plan(): void {
    if (this.#stopped || this.#timer || this.#waiting.length === 0) return;
    this.#timer = setTimeout(
      () => {
        this.#request = this.#describeWaiting().finally(() => {
          this.#timer = undefined;
          this.#plan();
        });
      },
      Math.max(0, this.#nextRequestAt - Date.now()),
    );
  }

  async #describeWaiting(): Promise<void> {
    this.#nextRequestAt = Date.now() + 60_000 / this.requestsPerMinute;
    const batch = this.#waiting.splice(0, MAX_BATCH);
    const lines = new Map<number, string>();
    try {
      const answer = await this.llm!.ask({
        system: SYSTEM,
        data: {
          balls: batch.map((ball) => ({
            seq: ball.seq,
            bowler: ball.bowler.name,
            striker: ball.striker.name,
            whatHappened: describeBall(ball),
          })),
        },
        schema: answerSchema,
        timeoutMs: TIMEOUT_MS,
      });
      for (const { seq, text } of answer.lines) lines.set(seq, text.trim());
    } catch (error) {
      this.logger.warn({ err: error, balls: batch.length }, 'Commentary written without AI');
    }
    this.#enqueueSave(batch, lines);
  }

  #enqueueSave(balls: BallEvent[], aiLines: Map<number, string>): void {
    if (balls.length === 0) return;
    this.#work = this.#work.then(() => this.#save(balls, aiLines));
  }

  async #save(balls: BallEvent[], aiLines: Map<number, string>): Promise<void> {
    const rows = balls.map((ball) => {
      const line = aiLines.get(ball.seq);
      const useAi = line !== undefined && isCommentaryGrounded(line, ball);
      return {
        matchId: ball.matchId,
        seq: ball.seq,
        text: useAi ? line : describeBall(ball),
        source: useAi ? ('AI' as const) : ('FALLBACK' as const),
      };
    });
    try {
      await this.prisma.commentary.createMany({ data: rows, skipDuplicates: true });
      for (const { matchId, seq, text } of rows) {
        this.hub.publishEvent({ type: 'commentary', matchId, seq, text });
      }
    } catch (error) {
      this.logger.error({ err: error }, 'Could not store commentary');
    }
  }
}
