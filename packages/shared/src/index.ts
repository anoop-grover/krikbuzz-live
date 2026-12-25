/** Types and constants that both the API and the web app rely on. */

export type RoleName = 'FAN' | 'ADMIN';
export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED';
export type InningsStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type WicketType = 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: RoleName;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
}

export interface InningsSummary {
  id: string;
  number: number;
  status: InningsStatus;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  extras: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface MatchSummary {
  id: string;
  title: string;
  venue: string;
  status: MatchStatus;
  oversPerInnings: number;
  startsAt: string;
  lastSeq: number;
  homeTeam: TeamSummary;
  awayTeam: TeamSummary;
  /** The latest innings, or null before one exists. */
  currentInnings: InningsSummary | null;
}

export interface PlayerRef {
  id: string;
  name: string;
}

/** Used by both REST and the WebSocket feed. */
export interface BallEvent {
  type: 'ball';
  id: string;
  matchId: string;
  inningsId: string;
  innings: number;
  seq: number;
  /** 1-based over. */
  over: number;
  /** 1-6. */
  ball: number;
  striker: PlayerRef;
  nonStriker: PlayerRef;
  bowler: PlayerRef;
  runsOffBat: number;
  extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
  totalRuns: number;
  isLegal: boolean;
  wicket: { type: WicketType; player: PlayerRef } | null;
  timestamp: string;
  /** Null until it has been written. Live balls always start without one. */
  commentary: string | null;
}

export interface BallsResponse {
  balls: BallEvent[];
  /** True when more balls are stored after the last one returned. */
  hasMore: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
  totalPredictions: number;
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_CREDENTIALS'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'MATCH_NOT_READY'
  | 'PAYLOAD_TOO_LARGE'
  | 'BAD_REQUEST'
  | 'OVER_LOCKED'
  | 'OVER_NOT_OPEN'
  | 'ALREADY_PREDICTED'
  | 'RATE_LIMITED'
  | 'MESSAGE_BLOCKED'
  | 'NOT_AVAILABLE'
  | 'INTERNAL_ERROR';

export interface ErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export interface BatterLine extends PlayerRef {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

export interface BowlerLine extends PlayerRef {
  overs: string;
  runs: number;
  wickets: number;
}

/** The authoritative score after the ball numbered `seq`. Always calculated by the server. */
export interface ScoreSnapshot {
  type: 'score';
  matchId: string;
  /** 0 before the first ball. */
  seq: number;
  innings: {
    number: number;
    status: InningsStatus;
    battingTeam: TeamSummary;
    bowlingTeam: TeamSummary;
    runs: number;
    wickets: number;
    extras: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
  /** Present in even-numbered innings, which chase the innings before. */
  chase: {
    target: number;
    runsNeeded: number;
    ballsLeft: number;
    /** Null once no balls are left. */
    requiredRunRate: number | null;
  } | null;
  striker: BatterLine | null;
  nonStriker: BatterLine | null;
  /** Bowler of the latest ball. */
  bowler: BowlerLine | null;
  /** The next ball is a free hit. */
  freeHit: boolean;
  /** For example "Mumbai Monsoons won by 4 wickets", once a chase has ended. */
  result: string | null;
  /** The next over to start, and so the next one to predict. */
  nextOver: {
    innings: number;
    over: number;
    /** Legal balls before predictions close, or 0 when the very next ball closes them. */
    ballsLeft: number;
  };
}

export interface MatchDetailResponse {
  match: MatchSummary;
  score: ScoreSnapshot;
  /** The latest balls, oldest first. Open the WebSocket with `since` set to `score.seq`. */
  recentBalls: BallEvent[];
}

export interface PredictionView {
  innings: number;
  over: number;
  bucket: PredictionBucket;
  /** Null until the over has ended. */
  result: { runs: number; bucket: PredictionBucket; points: number } | null;
}

export interface ChatMessageView {
  id: string;
  user: PlayerRef;
  text: string;
  createdAt: string;
}

export interface InningsHighlightsView {
  innings: number;
  /** For example "Mumbai Monsoons 131/4 (18.2 overs)". */
  title: string;
  /** Always three. */
  highlights: string[];
}

/** Everything that is not a ball or a score. Not replayed: after a reconnect, ask the REST API. */
export type MatchEvent =
  | { type: 'commentary'; matchId: string; seq: number; text: string }
  | { type: 'over'; matchId: string; innings: number; over: number; runs: number }
  | { type: 'leaderboard'; matchId: string; leaderboard: LeaderboardEntry[] }
  | { type: 'chat'; matchId: string; message: ChatMessageView }
  | { type: 'highlights'; matchId: string; highlights: InningsHighlightsView };

export type ServerMessage =
  | BallEvent
  | ScoreSnapshot
  | MatchEvent
  /** Every stored ball up to `seq` has been sent; what follows is live. */
  | { type: 'ready'; matchId: string; seq: number }
  | { type: 'heartbeat' };

export const HEARTBEAT_INTERVAL_MS = 15_000;

/** 27 legal balls is "4.3". */
export const formatOvers = (legalBalls: number): string =>
  `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

/** Runs per six legal balls, to two decimals. 0 before the first legal ball. */
export const runRate = (runs: number, legalBalls: number): number =>
  legalBalls === 0 ? 0 : Math.round((runs * 600) / legalBalls) / 100;

const WICKET_TEXT: Record<WicketType, string> = {
  BOWLED: 'bowled',
  CAUGHT: 'caught',
  LBW: 'lbw',
  RUN_OUT: 'run out',
  STUMPED: 'stumped',
  HIT_WICKET: 'hit wicket',
};

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** One plain sentence built only from the ball's own data. */
export function describeBall(ball: BallEvent): string {
  const { extras, runsOffBat, wicket } = ball;
  const parts: string[] = [];

  if (extras.wides > 0) parts.push(extras.wides === 1 ? 'wide' : `${extras.wides} wides`);
  if (extras.noBalls > 0) parts.push('no-ball');
  if (extras.byes > 0) parts.push(count(extras.byes, 'bye'));
  if (extras.legByes > 0) parts.push(count(extras.legByes, 'leg bye'));
  if (runsOffBat === 4) parts.push('four');
  else if (runsOffBat === 6) parts.push('six');
  else if (runsOffBat > 0) parts.push(count(runsOffBat, 'run'));
  if (wicket) {
    const who = wicket.player.id === ball.striker.id ? 'out' : `${wicket.player.name} is out`;
    parts.push(`${who}, ${WICKET_TEXT[wicket.type]}`);
  }
  if (parts.length === 0) parts.push('no run');

  return `${ball.bowler.name} to ${ball.striker.name}: ${parts.join(', ')}.`;
}

export const bucketOf = (runs: number): PredictionBucket =>
  runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';

/** 10 for the right bucket, 3 for the one next to it, otherwise 0. */
export function pointsFor(predicted: PredictionBucket, actual: PredictionBucket): number {
  const distance = Math.abs(
    PREDICTION_BUCKETS.indexOf(predicted) - PREDICTION_BUCKETS.indexOf(actual),
  );
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export const CHAT_MAX_LENGTH = 500;
export const QUESTION_MAX_LENGTH = 300;
