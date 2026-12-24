import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { HEARTBEAT_INTERVAL_MS } from '@krikbuzz/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';
import type { BallsService } from '../modules/balls/balls.service.js';
import { matchIdSchema, seqSchema } from '../modules/matches/matches.schemas.js';
import type { MatchesService } from '../modules/matches/matches.service.js';
import type { MatchHub } from '../services/match-hub.js';
import { MatchConnection } from './match-connection.js';

export interface WebSocketDependencies {
  env: Pick<Env, 'CORS_ORIGINS'>;
  logger: Logger;
  hub: MatchHub;
  matches: Pick<MatchesService, 'findLastSeq' | 'getScore'>;
  balls: BallsService;
}

const HEARTBEAT = JSON.stringify({ type: 'heartbeat' });

const REASONS = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
} as const;

function refuse(socket: Duplex, status: keyof typeof REASONS): void {
  socket.end(`HTTP/1.1 ${status} ${REASONS[status]}\r\nConnection: close\r\n\r\n`);
}

/** Serves /ws?matchId=<id>&since=<seq>. Returns a function that disconnects everyone. */
export function attachWebSockets(server: Server, deps: WebSocketDependencies): () => void {
  // Clients have nothing to say, so anything over 1 KB closes the connection.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const awaitingPong = new WeakSet<WebSocket>();

  async function accept(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    if (!URL.canParse(req.url ?? '', 'http://localhost')) return refuse(socket, 400);
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws') return refuse(socket, 404);

    // Browsers do not apply CORS to WebSockets, so the origin is checked here.
    const { origin } = req.headers;
    if (origin && !deps.env.CORS_ORIGINS.includes(origin)) return refuse(socket, 403);

    const matchId = matchIdSchema.safeParse(url.searchParams.get('matchId'));
    const since = seqSchema.optional().safeParse(url.searchParams.get('since') ?? undefined);
    if (!matchId.success || !since.success) return refuse(socket, 400);

    const lastSeq = await deps.matches.findLastSeq(matchId.data);
    if (lastSeq === null) return refuse(socket, 404);
    if (socket.destroyed) return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', (error) => deps.logger.debug({ err: error }, 'WebSocket error'));
      ws.on('pong', () => awaitingPong.delete(ws));
      // Without `since`, only new balls are sent. A `since` from before a database reset is
      // brought back to the newest ball, or the client would wait for numbers it already has.
      new MatchConnection(ws, matchId.data, Math.min(since.data ?? lastSeq, lastSeq), {
        hub: deps.hub,
        balls: deps.balls,
        loadScore: deps.matches.getScore,
        onError: (error) => deps.logger.error({ err: error }, 'WebSocket replay failed'),
      });
    });
  }

  server.on('upgrade', (req, socket, head) => {
    const onError = () => socket.destroy();
    socket.on('error', onError);
    accept(req, socket, head)
      .catch((error: unknown) => {
        deps.logger.error({ err: error }, 'WebSocket upgrade failed');
        refuse(socket, 500);
      })
      .finally(() => socket.off('error', onError));
  });

  // The ping finds dead connections. The message lets browsers, which cannot see pings, do the same.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (awaitingPong.has(ws)) {
        ws.terminate();
        continue;
      }
      awaitingPong.add(ws);
      ws.ping();
      ws.send(HEARTBEAT);
    }
  }, HEARTBEAT_INTERVAL_MS);

  return () => {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1001, 'Server restarting');
  };
}
