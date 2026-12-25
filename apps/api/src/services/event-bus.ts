import { Redis } from 'ioredis';
import type { Logger } from '../config/logger.js';

/** Carries messages between API processes. Never delivers a process its own messages. */
export interface EventBus {
  publish(payload: string): void;
  onMessage(listener: (payload: string) => void): void;
}

const CHANNEL = 'krikbuzz:events';

/**
 * Redis Pub/Sub. It forgets a message as soon as it is sent, so one can be lost while a process
 * reconnects. That is safe here: the next ball shows a gap, and the gap is filled from PostgreSQL.
 */
export function createRedisBus(
  redis: Redis,
  processId: string,
  logger: Logger,
): EventBus & { close(): Promise<void> } {
  // A Redis connection that subscribes cannot do anything else, so it needs one of its own.
  const subscriber = redis.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null });
  const listeners: ((payload: string) => void)[] = [];

  subscriber.on('error', (error) => logger.warn({ err: error }, 'Redis subscriber error'));
  subscriber.on('message', (_channel, message) => {
    const split = message.indexOf('|');
    if (message.slice(0, split) === processId) return;
    const payload = message.slice(split + 1);
    for (const listener of listeners) listener(payload);
  });
  subscriber
    .subscribe(CHANNEL)
    .catch((error: unknown) => logger.warn({ err: error }, 'Could not subscribe to Redis'));

  return {
    publish(payload) {
      redis.publish(CHANNEL, `${processId}|${payload}`).catch((error: unknown) => {
        logger.warn({ err: error }, 'Could not publish to Redis');
      });
    },
    onMessage: (listener) => void listeners.push(listener),
    close: async () => void subscriber.disconnect(),
  };
}

export function connectRedis(url: string, logger: Logger): Redis {
  const redis = new Redis(url, {
    // Fail at once instead of waiting for a connection: every caller can carry on without Redis.
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    retryStrategy: (attempt) => Math.min(attempt * 200, 5_000),
  });
  redis.on('error', (error) => logger.warn({ err: error }, 'Redis error'));
  return redis;
}
