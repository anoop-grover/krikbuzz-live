import { once } from 'node:events';
import { Router, type RequestHandler, type Response } from 'express';
import { currentUser, requireAdmin } from '../../middleware/auth.js';
import { limitByAddress } from '../../middleware/rate-limit.js';
import type { Runtime } from '../../services/runtime.js';
import { notFound } from '../../utils/errors.js';
import { validate } from '../../utils/validation.js';
import { askSchema } from '../ai/ask.schemas.js';
import type { BallsService } from '../balls/balls.service.js';
import { chatMessageSchema } from '../chat/chat.schemas.js';
import { predictionSchema } from '../predictions/predictions.schemas.js';
import { pushEndpointSchema, pushSubscriptionSchema } from '../push/push.service.js';
import { ballsQuerySchema, matchIdSchema, simulateSchema } from './matches.schemas.js';

const PAGE = 1000;
const ASK_LIMIT = { limit: 60, windowMs: 60_000 };

export function matchesRoutes(runtime: Runtime, authenticate: RequestHandler): Router {
  const { matches, balls, leaderboard, predictions, chat, ask, engine, highlights, push } = runtime;
  const router = Router();

  const existingMatchId = async (raw: unknown): Promise<string> => {
    const id = validate(matchIdSchema, raw);
    if ((await matches.findLastSeq(id)) === null) throw notFound('Match');
    return id;
  };

  router.get('/', async (_req, res) => {
    res.json({ matches: await matches.list() });
  });

  router.get('/:id', async (req, res) => {
    res.json(await matches.getDetail(validate(matchIdSchema, req.params.id)));
  });

  router.get('/:id/balls', async (req, res) => {
    const { since, limit } = validate(ballsQuerySchema, req.query);
    const matchId = await existingMatchId(req.params.id);
    if (limit === undefined) await streamAllBalls(res, balls, matchId, since);
    else res.json(await balls.listSince(matchId, since, limit));
  });

  router.get('/:id/highlights', async (req, res) => {
    const matchId = await existingMatchId(req.params.id);
    res.json({ highlights: await highlights.recent(matchId) });
  });

  router.get('/:id/leaderboard', async (req, res) => {
    const matchId = await existingMatchId(req.params.id);
    res.json({ leaderboard: await leaderboard.top(matchId) });
  });

  router.get('/:id/predictions/me', authenticate, async (req, res) => {
    const matchId = await existingMatchId(req.params.id);
    res.json({ predictions: await predictions.listMine(matchId, currentUser(res).id) });
  });

  router.post('/:id/predictions', authenticate, async (req, res) => {
    const input = validate(predictionSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.status(201).json(await predictions.submit(matchId, currentUser(res).id, input));
  });

  router.get('/:id/chat', async (req, res) => {
    const matchId = await existingMatchId(req.params.id);
    res.json({ messages: await chat.recent(matchId) });
  });

  router.post('/:id/chat', authenticate, async (req, res) => {
    const input = validate(chatMessageSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.status(201).json(await chat.post(matchId, currentUser(res), input));
  });

  router.post('/:id/ask', limitByAddress(runtime.limiter, 'ask', ASK_LIMIT), async (req, res) => {
    const input = validate(askSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.json(await ask.answer(matchId, input));
  });

  router.post('/:id/push', authenticate, async (req, res) => {
    const subscription = validate(pushSubscriptionSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    await push.subscribe(matchId, currentUser(res).id, subscription);
    res.status(204).end();
  });

  router.delete('/:id/push', authenticate, async (req, res) => {
    const { endpoint } = validate(pushEndpointSchema, req.body);
    await push.unsubscribe(currentUser(res).id, endpoint);
    res.status(204).end();
  });

  router.post('/:id/simulate', authenticate, requireAdmin, async (req, res) => {
    const { balls: count } = validate(simulateSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    const bowled = [];
    for (let i = 0; i < count; i += 1) bowled.push((await engine.bowl(matchId)).ball);
    res.json({ balls: bowled });
  });

  return router;
}

/**
 * Sends every ball after `since`, however many there are. The demo match gains over 30,000 balls a
 * day, so they are read and written page by page instead of being gathered in memory first.
 */
async function streamAllBalls(
  res: Response,
  balls: BallsService,
  matchId: string,
  since: number,
): Promise<void> {
  let page = await balls.listSince(matchId, since, PAGE);
  if (!page.hasMore) return void res.json(page);

  res.type('json').write('{"balls":[');
  for (let separator = ''; ; separator = ',') {
    const text = separator + page.balls.map((ball) => JSON.stringify(ball)).join(',');
    if (!res.write(text)) await Promise.race([once(res, 'drain'), once(res, 'close')]);
    if (res.destroyed) return;
    if (!page.hasMore) break;
    page = await balls.listSince(matchId, page.balls.at(-1)!.seq, PAGE);
  }
  res.end('],"hasMore":false}');
}
