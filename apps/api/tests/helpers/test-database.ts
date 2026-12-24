import { createPrisma } from '../../src/config/database.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set. Copy .env.example to .env first.');
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error(
      'Refusing to run: tests wipe TEST_DATABASE_URL, so its name must end in _test.',
    );
  }
  return url;
}

export const connectTestDatabase = (): PrismaClient =>
  createPrisma({ url: testDatabaseUrl(), poolMax: 5 });

/** Empties every table except the roles inserted by the migration. */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`TRUNCATE users, teams, matches CASCADE`;
}
