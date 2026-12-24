import type { PrismaClient } from '../apps/api/src/generated/prisma/client.js';
import type { PlayerRole } from '../apps/api/src/generated/prisma/enums.js';

export const DEMO_MATCH_ID = 'demo';

type SquadEntry = [name: string, role: PlayerRole];

// Teams and players are invented.
const TEAMS: { id: string; name: string; shortName: string; squad: SquadEntry[] }[] = [
  {
    id: 'demo-team-blr',
    name: 'Bengaluru Banyans',
    shortName: 'BLR',
    squad: [
      ['Aarush Kamath', 'BATTER'],
      ['Nikhil Hegde', 'BATTER'],
      ['Vihaan Shenoy', 'BATTER'],
      ['Rohan Belliappa', 'BATTER'],
      ['Tejas Murthy', 'WICKET_KEEPER'],
      ['Kabir Ponnappa', 'ALL_ROUNDER'],
      ['Ishaan Gowda', 'ALL_ROUNDER'],
      ['Dhruv Acharya', 'BOWLER'],
      ['Samar Nayak', 'BOWLER'],
      ['Yuvan Bhat', 'BOWLER'],
      ['Advait Rao', 'BOWLER'],
    ],
  },
  {
    id: 'demo-team-mum',
    name: 'Mumbai Monsoons',
    shortName: 'MUM',
    squad: [
      ['Arnav Sawant', 'BATTER'],
      ['Kunal Dalvi', 'BATTER'],
      ['Reyansh Parab', 'BATTER'],
      ['Omkar Bhosle', 'BATTER'],
      ['Parth Naik', 'WICKET_KEEPER'],
      ['Soham Kadam', 'ALL_ROUNDER'],
      ['Aditya Mhatre', 'ALL_ROUNDER'],
      ['Zaid Merchant', 'BOWLER'],
      ['Neil Fernandes', 'BOWLER'],
      ['Harsh Gaikwad', 'BOWLER'],
      ['Vedant Joshi', 'BOWLER'],
    ],
  },
];

/**
 * Creates the demo match, or fills in whatever is missing.
 * Never resets existing rows, so re-running it cannot wipe a match in progress.
 */
export async function seedDemoMatch(prisma: PrismaClient): Promise<void> {
  const [home, away] = TEAMS as [(typeof TEAMS)[number], (typeof TEAMS)[number]];

  await prisma.$transaction(async (tx) => {
    for (const { squad, ...team } of TEAMS) {
      await tx.team.upsert({ where: { id: team.id }, create: team, update: {} });
      await tx.player.createMany({
        data: squad.map(([name, role], index) => ({
          id: `${team.id}-${index + 1}`,
          teamId: team.id,
          name,
          role,
          battingOrder: index + 1,
        })),
        skipDuplicates: true,
      });
    }

    await tx.match.upsert({
      where: { id: DEMO_MATCH_ID },
      create: {
        id: DEMO_MATCH_ID,
        title: `${home.name} vs ${away.name}`,
        venue: 'Banyan Oval, Bengaluru',
        // Becomes LIVE when the Phase 2 simulator bowls the first ball.
        status: 'SCHEDULED',
        oversPerInnings: 20,
        homeTeamId: home.id,
        awayTeamId: away.id,
        startsAt: new Date(),
      },
      update: {},
    });

    await tx.innings.upsert({
      where: { matchId_number: { matchId: DEMO_MATCH_ID, number: 1 } },
      create: {
        matchId: DEMO_MATCH_ID,
        number: 1,
        battingTeamId: home.id,
        bowlingTeamId: away.id,
      },
      update: {},
    });
  });
}
