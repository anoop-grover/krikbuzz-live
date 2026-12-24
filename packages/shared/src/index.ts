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

/** Used by both REST and, from Phase 2, the WebSocket feed. */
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
  | 'PAYLOAD_TOO_LARGE'
  | 'BAD_REQUEST'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL_ERROR';

export interface ErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}
