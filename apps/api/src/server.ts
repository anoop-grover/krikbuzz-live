import { createServer } from 'node:http';
import { createApp } from './app.js';
import { createPrisma } from './config/database.js';
import { loadEnv, type Env } from './config/env.js';
import { createLogger } from './config/logger.js';
import { DEMO_MATCH_ID, seedDemoMatch } from './modules/matches/demo-match.js';
import { pushFromEnv } from './modules/push/push.service.js';
import { connectRedis } from './services/event-bus.js';
import { llmFromEnv } from './services/llm.js';
import { startRetention } from './services/retention.js';
import { createRuntime } from './services/runtime.js';
import { createSimulatorLease } from './services/simulator-lease.js';
import { Simulator } from './services/simulator.js';
import { attachWebSockets } from './websocket/server.js';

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
const processId = crypto.randomUUID();
const logger = createLogger(env);
const prisma = createPrisma({ url: env.DATABASE_URL, poolMax: env.DB_POOL_MAX });

try {
  // Fails at startup, not on the first request, if the database is unreachable or not migrated.
  // Also means a new deployment has its demo match without a separate seeding step.
  await seedDemoMatch(prisma);
  await prisma.pushSubscription.count();
} catch (error) {
  logger.fatal({ err: error }, 'Database is unreachable or not migrated');
  await prisma.$disconnect();
  process.exit(1);
}

const redis = env.REDIS_URL ? connectRedis(env.REDIS_URL, logger) : undefined;
const llm = llmFromEnv(env, logger);
const push = pushFromEnv(env);
const runtime = createRuntime({ env, prisma, logger, processId, redis, llm, push });
const simulator = new Simulator(
  runtime.engine,
  createSimulatorLease(prisma, DEMO_MATCH_ID, processId),
  DEMO_MATCH_ID,
  env.BALL_INTERVAL_MS,
  logger,
);
const stopRetention = startRetention(prisma, env.BALL_RETENTION_DAYS, logger);

const server = createServer(createApp(runtime));
const closeWebSockets = attachWebSockets(server, runtime);

server.once('error', (error) => {
  logger.fatal({ err: error }, 'Could not open the port');
  process.exit(1);
});
server.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, ai: Boolean(llm), redis: Boolean(redis), wicketAlerts: Boolean(push) },
    'API listening',
  );
  if (env.SIMULATOR_ENABLED) simulator.start();
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();

  stopRetention();
  await simulator.stop();
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await runtime.close();
  redis?.disconnect();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
