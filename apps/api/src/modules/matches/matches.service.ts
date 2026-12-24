import type { MatchSummary } from '@krikbuzz/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { notFound } from '../../utils/errors.js';

const teamSelect = { select: { id: true, name: true, shortName: true } } as const;

export function createMatchesService(prisma: PrismaClient) {
  return {
    async list(): Promise<MatchSummary[]> {
      const matches = await prisma.match.findMany({
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        take: 50,
        select: {
          id: true,
          title: true,
          venue: true,
          status: true,
          oversPerInnings: true,
          startsAt: true,
          lastSeq: true,
          homeTeam: teamSelect,
          awayTeam: teamSelect,
          innings: {
            orderBy: { number: 'desc' },
            take: 1,
            select: {
              id: true,
              number: true,
              status: true,
              battingTeamId: true,
              bowlingTeamId: true,
              runs: true,
              wickets: true,
              extras: true,
              legalBalls: true,
            },
          },
        },
      });

      return matches.map(({ innings, startsAt, ...match }) => ({
        ...match,
        startsAt: startsAt.toISOString(),
        currentInnings: innings[0] ?? null,
      }));
    },

    async assertExists(id: string): Promise<void> {
      if (!(await prisma.match.findUnique({ where: { id }, select: { id: true } }))) {
        throw notFound('Match');
      }
    },
  };
}

export type MatchesService = ReturnType<typeof createMatchesService>;
