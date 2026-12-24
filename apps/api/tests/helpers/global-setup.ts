import { connectTestDatabase } from './test-database.js';

export default async function setup(): Promise<void> {
  const prisma = connectTestDatabase();
  try {
    await prisma.role.count();
  } catch (error) {
    throw new Error(
      'Test database is not ready. Start PostgreSQL and run: npm run db:migrate:test',
      {
        cause: error,
      },
    );
  } finally {
    await prisma.$disconnect();
  }
}
