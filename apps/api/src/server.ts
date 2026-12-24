import { createApp } from './app.js';
import { createPrisma } from './config/database.js';
import { loadEnv, type Env } from './config/env.js';
import { createLogger } from './config/logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function readEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const env = readEnvOrExit();
const logger = createLogger(env);
const prisma = createPrisma({ url: env.DATABASE_URL, poolMax: env.DB_POOL_MAX });

try {
  // Fail at startup, not on the first request, if the database is unreachable or not migrated.
  await prisma.role.count();
} catch (error) {
  logger.fatal({ err: error }, 'Database is unreachable or not migrated');
  await prisma.$disconnect();
  process.exit(1);
}

const server = createApp({ env, prisma, logger }).listen(env.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'Could not open the port');
    process.exit(1);
  }
  logger.info({ port: env.PORT }, 'API listening');
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
