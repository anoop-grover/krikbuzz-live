import type { BallEvent, ScoreSnapshot } from '@krikbuzz/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/errors.js';
import {
  isFreeHit,
  isInningsOver,
  nextBallPosition,
  nextBatters,
  nextBowler,
  totalsOf,
} from '../innings/innings.rules.js';
import { loadLatestInnings, type LoadedInnings } from '../innings/innings.repository.js';
import { buildScore } from '../innings/innings.score.js';
import { generateDelivery } from './ball.generator.js';
import { ballInclude, toBallEvent } from './balls.service.js';

export interface RecordedBall {
  ball: BallEvent;
  score: ScoreSnapshot;
}

const notReady = (reason: string) => new AppError(409, 'MATCH_NOT_READY', reason);

/**
 * Bowls and stores one ball in a single transaction, so a ball can never be saved without the
 * matching totals. Everything is worked out from stored rows, so a restart loses nothing.
 */
export function recordNextBall(
  prisma: PrismaClient,
  matchId: string,
  random: () => number = Math.random,
): Promise<RecordedBall> {
  return prisma.$transaction(async (tx) => {
    // Updating the match row first locks it: concurrent callers queue here and get consecutive seqs.
    const { lastSeq: seq } = await tx.match.update({
      where: { id: matchId },
      data: { lastSeq: { increment: 1 }, status: 'LIVE' },
      select: { lastSeq: true },
    });

    const innings = await openInnings(tx, matchId);
    const { strikerId, nonStrikerId } = nextBatters(
      innings.balls,
      innings.batters.map((player) => player.id),
    );
    if (!strikerId || !nonStrikerId || innings.batters.length < 11) {
      throw notReady('Both teams need 11 players.');
    }
    if (innings.frontlineBowlerIds.length < 6) {
      throw notReady('Each team needs at least 6 bowlers or all-rounders.');
    }

    const delivery = generateDelivery(
      {
        batters: { strikerId, nonStrikerId },
        bowlerId: nextBowler(
          innings.balls,
          innings.frontlineBowlerIds,
          innings.oversPerInnings,
          random,
        ),
        freeHit: isFreeHit(innings.balls),
      },
      random,
    );

    const row = await tx.ball.create({
      data: {
        ...delivery,
        ...nextBallPosition(totalsOf(innings.balls).legalBalls),
        matchId,
        inningsId: innings.innings.id,
        seq,
      },
      include: ballInclude,
    });

    const balls = [...innings.balls, { ...delivery, seq }];
    const totals = totalsOf(balls);
    const over = isInningsOver(totals, innings);
    const status = over ? 'COMPLETED' : 'IN_PROGRESS';
    await tx.innings.update({
      where: { id: innings.innings.id },
      data: {
        ...totals,
        status,
        ...(innings.balls.length === 0 && { startedAt: row.createdAt }),
        ...(over && { endedAt: row.createdAt }),
      },
    });

    return {
      ball: toBallEvent(row),
      score: buildScore({ ...innings, seq, balls, innings: { ...innings.innings, status } }),
    };
  });
}

/** The innings to bowl in. Teams swap when one ends, and the match simply carries on. */
async function openInnings(tx: Prisma.TransactionClient, matchId: string): Promise<LoadedInnings> {
  const latest = await loadLatestInnings(tx, matchId);
  if (!latest) throw notReady('The match has no innings.');
  if (latest.innings.status !== 'COMPLETED') return latest;

  await tx.innings.create({
    data: {
      matchId,
      number: latest.innings.number + 1,
      battingTeamId: latest.bowlingTeam.id,
      bowlingTeamId: latest.battingTeam.id,
    },
  });
  return (await loadLatestInnings(tx, matchId))!;
}
