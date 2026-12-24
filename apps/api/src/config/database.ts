import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export function createPrisma(options: { url: string; poolMax: number }): PrismaClient {
  const schema = new URL(options.url).searchParams.get('schema') ?? 'public';
  const adapter = new PrismaPg(
    {
      connectionString: options.url,
      max: options.poolMax,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    },
    { schema },
  );
  return new PrismaClient({ adapter });
}
