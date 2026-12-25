import type { InningsHighlightsView } from '@krikbuzz/shared';
import { formatOvers } from '@krikbuzz/shared';
import { z } from 'zod';
import type { Logger } from '../../config/logger.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Llm } from '../../services/llm.js';
import type { MatchHub } from '../../services/match-hub.js';
import { notFound } from '../../utils/errors.js';
import { loadInnings, type LoadedInnings } from '../innings/innings.repository.js';
import { totalsOf } from '../innings/innings.rules.js';
import { battingCard, bowlingCard } from '../innings/innings.score.js';
import { isRewriteGrounded } from './grounding.js';

const TIMEOUT_MS = 15_000;
const SHOWN = 3;

const SYSTEM = `You write the highlights of a cricket innings. The input is JSON with three facts.
Rewrite each fact as one lively sentence of at most 30 words. Keep the order.
Keep every name. Use only numbers that are in that fact, and add no other information: no shots, no crowd, no records, no opinions about form.
Reply only with JSON: {"highlights": ["...", "...", "..."]}.`;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The over that changed the innings most: the one with the most wickets, or else the most runs. */
function turningPoint({ balls, battingTeam, bowlingTeam }: LoadedInnings): string {
  const overs = new Map<number, { runs: number; wickets: number }>();
  for (const ball of balls) {
    const over = overs.get(ball.overNumber) ?? { runs: 0, wickets: 0 };
    over.runs += ball.totalRuns;
    if (ball.isWicket) over.wickets += 1;
    overs.set(ball.overNumber, over);
  }
  const all = [...overs].map(([number, over]) => ({ number, ...over }));
  const collapse = all.toSorted((a, b) => b.wickets - a.wickets)[0]!;
  if (collapse.wickets >= 2) {
    return `Turning point: ${bowlingTeam.name} took ${collapse.wickets} wickets in over ${collapse.number}.`;
  }
  const best = all.toSorted((a, b) => b.runs - a.runs)[0]!;
  return `Turning point: ${battingTeam.name} scored ${count(best.runs, 'run')} in over ${best.number}.`;
}

/** Three sentences worked out from the stored balls alone. */
export function inningsFacts(innings: LoadedInnings): [string, string, string] {
  const top = battingCard(innings)[0]!;
  const best = bowlingCard(innings)[0]!;
  return [
    `${top.name} was the highest scorer for ${innings.battingTeam.name} with ${top.runs} off ${count(top.balls, 'ball')}, including ${count(top.fours, 'four')} and ${top.sixes} ${top.sixes === 1 ? 'six' : 'sixes'}.`,
    `${best.name} had the best bowling for ${innings.bowlingTeam.name}: ${count(best.wickets, 'wicket')} for ${best.runs} in ${best.overs} overs.`,
    turningPoint(innings),
  ];
}

export function createHighlightsService(
  prisma: PrismaClient,
  hub: MatchHub,
  logger: Logger,
  llm: Llm | undefined,
) {
  const view = (innings: LoadedInnings, highlights: string[]): InningsHighlightsView => {
    const { runs, wickets, legalBalls } = totalsOf(innings.balls);
    return {
      innings: innings.innings.number,
      title: `${innings.battingTeam.name} ${runs}/${wickets} (${formatOvers(legalBalls)} overs)`,
      highlights,
    };
  };

  async function rewrite(facts: string[], names: string[]): Promise<string[] | null> {
    if (!llm) return null;
    try {
      const { highlights } = await llm.ask({
        system: SYSTEM,
        data: { facts },
        schema: z.object({ highlights: z.array(z.string()).length(3) }),
        timeoutMs: TIMEOUT_MS,
      });
      return highlights.map((text, i) =>
        isRewriteGrounded(text.trim(), facts[i]!, names) ? text.trim() : facts[i]!,
      );
    } catch (error) {
      logger.warn({ err: error }, 'Highlights written without AI');
      return null;
    }
  }

  return {
    /** Writes, stores and announces the highlights of an innings that has just ended. */
    async write(matchId: string, number: number): Promise<void> {
      const innings = await loadInnings(prisma, matchId, number);
      if (!innings || innings.balls.length === 0) return;
      const facts = inningsFacts(innings);
      const names = [...innings.batters, ...innings.bowlers].map((player) => player.name);
      const rewritten = await rewrite(facts, names);
      const highlights = rewritten ?? facts;
      await prisma.inningsHighlights.createMany({
        data: {
          inningsId: innings.innings.id,
          highlights,
          source: rewritten?.some((text, i) => text !== facts[i]) ? 'AI' : 'FALLBACK',
        },
        skipDuplicates: true,
      });
      hub.publishEvent({ type: 'highlights', matchId, highlights: view(innings, highlights) });
    },

    /** The latest finished innings, newest first. One without stored highlights gets its facts. */
    async recent(matchId: string): Promise<InningsHighlightsView[]> {
      const finished = await prisma.innings.findMany({
        where: { matchId, status: 'COMPLETED' },
        orderBy: { number: 'desc' },
        take: SHOWN,
        select: { number: true, highlights: { select: { highlights: true } } },
      });
      const views = [];
      for (const { number, highlights } of finished) {
        const innings = await loadInnings(prisma, matchId, number);
        if (!innings) throw notFound('Innings');
        if (innings.balls.length === 0) continue;
        views.push(view(innings, highlights?.highlights ?? inningsFacts(innings)));
      }
      return views;
    },
  };
}

export type HighlightsService = ReturnType<typeof createHighlightsService>;
