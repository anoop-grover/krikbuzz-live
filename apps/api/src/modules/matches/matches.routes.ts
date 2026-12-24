import { Router, type RequestHandler } from 'express';
import { currentUser, requireAdmin } from '../../middleware/auth.js';
import type { MatchEngine } from '../../services/match-engine.js';
import { notFound } from '../../utils/errors.js';
import { validate } from '../../utils/validation.js';
import { askSchema } from '../ai/ask.schemas.js';
import type { AskService } from '../ai/ask.service.js';
import type { BallsService } from '../balls/balls.service.js';
import { chatMessageSchema } from '../chat/chat.schemas.js';
import type { ChatService } from '../chat/chat.service.js';
import type { LeaderboardService } from '../leaderboard/leaderboard.service.js';
import { predictionSchema } from '../predictions/predictions.schemas.js';
import type { PredictionsService } from '../predictions/predictions.service.js';
import { ballsQuerySchema, matchIdSchema, simulateSchema } from './matches.schemas.js';
import type { MatchesService } from './matches.service.js';

export interface MatchRouteServices {
  matches: MatchesService;
  balls: BallsService;
  leaderboard: LeaderboardService;
  predictions: PredictionsService;
  chat: ChatService;
  ask: AskService;
  engine: MatchEngine;
}

export function matchesRoutes(services: MatchRouteServices, authenticate: RequestHandler): Router {
  const { matches, balls, leaderboard, predictions, chat, ask, engine } = services;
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
    res.json(await balls.listSince(matchId, since, limit));
  });

  router.get('/:id/leaderboard', async (req, res) => {
    const matchId = await existingMatchId(req.params.id);
    res.json({ leaderboard: await leaderboard.top(matchId) });
  });

  router.post('/:id/predictions', authenticate, async (req, res) => {
    const input = validate(predictionSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.status(201).json(await predictions.submit(matchId, currentUser(res).id, input));
  });

  router.post('/:id/chat', authenticate, async (req, res) => {
    const input = validate(chatMessageSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.status(201).json(await chat.post(matchId, currentUser(res).id, input));
  });

  router.post('/:id/ask', async (req, res) => {
    const input = validate(askSchema, req.body);
    const matchId = await existingMatchId(req.params.id);
    res.json(await ask.answer(matchId, input));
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
