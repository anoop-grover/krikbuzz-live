import { createServer } from 'node:http';
import { createApp } from './app.js';
import { createPrisma } from './config/database.js';
import { loadEnv, type Env } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createBallsService } from './modules/balls/balls.service.js';
import { createMatchesService } from './modules/matches/matches.service.js';
import { MatchEngine } from './services/match-engine.js';
import { MatchHub } from './services/match-hub.js';
import { Simulator } from './services/simulator.js';
import { attachWebSockets } from './websocket/server.js';

const DEMO_MATCH_ID = 'demo';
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

const matches = createMatchesService(prisma);
const balls = createBallsService(prisma);
const hub = new MatchHub();
const engine = new MatchEngine(prisma, hub);
const simulator = new Simulator(engine, DEMO_MATCH_ID, env.BALL_INTERVAL_MS, logger);

const server = createServer(createApp({ env, prisma, logger, engine, matches, balls }));
const closeWebSockets = attachWebSockets(server, { env, logger, hub, matches, balls });

server.once('error', (error) => {
  logger.fatal({ err: error }, 'Could not open the port');
  process.exit(1);
});
server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'API listening');
  if (env.SIMULATOR_ENABLED) simulator.start();
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();

  await simulator.stop();
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
