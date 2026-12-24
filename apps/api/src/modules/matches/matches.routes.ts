import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { currentUser, requireAdmin } from '../../middleware/auth.js';
import { MAX_INT, validate } from '../../utils/validation.js';
import type { SimulationService } from '../admin/simulation.service.js';
import { askSchema } from '../ai/ask.schemas.js';
import type { AskService } from '../ai/ask.service.js';
import type { BallsService } from '../balls/balls.service.js';
import { chatMessageSchema } from '../chat/chat.schemas.js';
import type { ChatService } from '../chat/chat.service.js';
import type { LeaderboardService } from '../leaderboard/leaderboard.service.js';
import { predictionSchema } from '../predictions/predictions.schemas.js';
import type { PredictionsService } from '../predictions/predictions.service.js';
import type { MatchesService } from './matches.service.js';

const matchIdSchema = z.string().regex(/^[\w-]{1,64}$/, 'is not a valid match ID');

const wholeNumber = z.string().regex(/^\d+$/, 'must be a whole number').transform(Number);
const ballsQuerySchema = z.object({
  since: wholeNumber.pipe(z.number().max(MAX_INT)).default(0),
  limit: wholeNumber.pipe(z.number().min(1).max(1000)).default(500),
});

export interface MatchRouteServices {
  matches: MatchesService;
  balls: BallsService;
  leaderboard: LeaderboardService;
  predictions: PredictionsService;
  chat: ChatService;
  ask: AskService;
  simulation: SimulationService;
}

export function matchesRoutes(services: MatchRouteServices, authenticate: RequestHandler): Router {
  const { matches, balls, leaderboard, predictions, chat, ask, simulation } = services;
  const router = Router();

  const existingMatchId = async (raw: unknown): Promise<string> => {
    const id = validate(matchIdSchema, raw);
    await matches.assertExists(id);
    return id;
  };

  router.get('/', async (_req, res) => {
    res.json({ matches: await matches.list() });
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
    const matchId = await existingMatchId(req.params.id);
    res.json(await simulation.simulate(matchId));
  });

  return router;
}
