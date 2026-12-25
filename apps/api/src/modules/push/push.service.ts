import type { BallEvent, ScoreSnapshot } from '@krikbuzz/shared';
import { sendNotification } from 'web-push';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import type { Logger } from '../../config/logger.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/errors.js';

const PARALLEL = 50;
const TTL_SECONDS = 60;

// The server sends a request to whatever address a browser gives it, so only the push services of
// real browsers are accepted. Anything else could be aimed at the server's own network.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/;

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .url({ protocol: /^https$/ })
    .max(1000)
    .refine((url) => PUSH_HOSTS.test(new URL(url).host), 'is not a known push service'),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export const pushEndpointSchema = z.object({ endpoint: z.string().min(1).max(1000) });

type Subscription = z.infer<typeof pushSubscriptionSchema>;

export interface PushSender {
  publicKey: string;
  send: (subscription: Subscription, payload: string) => Promise<unknown>;
}

/** Undefined when no VAPID keys are set. */
export function pushFromEnv(env: Env): PushSender | undefined {
  const publicKey = env.VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return undefined;
  const vapidDetails = { subject: env.VAPID_SUBJECT, publicKey, privateKey };
  return {
    publicKey,
    send: (subscription, payload) =>
      sendNotification(subscription, payload, {
        TTL: TTL_SECONDS,
        timeout: 5_000,
        vapidDetails,
      }),
  };
}

export function createPushService(prisma: PrismaClient, logger: Logger, push?: PushSender) {
  return {
    publicKey: push?.publicKey ?? null,

    async subscribe(
      matchId: string,
      userId: string,
      { endpoint, keys }: Subscription,
    ): Promise<void> {
      if (!push) throw new AppError(503, 'NOT_AVAILABLE', 'Wicket alerts are not set up.');
      const data = { userId, matchId, ...keys };
      await prisma.pushSubscription.upsert({
        where: { endpoint },
        create: { endpoint, ...data },
        update: data,
      });
    },

    /** Only the owner can remove a subscription. */
    async unsubscribe(userId: string, endpoint: string): Promise<void> {
      await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
    },

    /** Tells every subscriber of the match about a wicket. */
    async announceWicket(ball: BallEvent, { innings }: ScoreSnapshot): Promise<void> {
      if (!push || !ball.wicket) return;
      const payload = JSON.stringify({
        title: `Wicket! ${ball.wicket.player.name} is out`,
        body: `${innings.battingTeam.name} ${innings.runs}/${innings.wickets} after ${innings.overs} overs`,
        matchId: ball.matchId,
      });
      const subscriptions = await prisma.pushSubscription.findMany({
        where: { matchId: ball.matchId },
      });
      const deliver = async ({ endpoint, p256dh, auth }: (typeof subscriptions)[number]) => {
        try {
          await push.send({ endpoint, keys: { p256dh, auth } }, payload);
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            // The browser has withdrawn it.
            await prisma.pushSubscription.deleteMany({ where: { endpoint } });
          } else {
            logger.warn({ err: error }, 'Could not send a wicket alert');
          }
        }
      };
      for (let i = 0; i < subscriptions.length; i += PARALLEL) {
        await Promise.all(subscriptions.slice(i, i + PARALLEL).map(deliver));
      }
    },
  };
}

export type PushService = ReturnType<typeof createPushService>;
