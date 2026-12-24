import type { BallEvent, MatchDetailResponse, ScoreSnapshot } from '@krikbuzz/shared';
import { create } from 'zustand';
import type { ConnectionStatus } from '@/services/live-match';

/** Enough for several innings. Older balls stay on the server. */
const MAX_BALLS = 600;

interface MatchState {
  status: ConnectionStatus;
  score: ScoreSnapshot | null;
  /** Oldest first, with no gaps in seq. */
  balls: BallEvent[];
  load: (detail: MatchDetailResponse) => void;
  setStatus: (status: ConnectionStatus) => void;
  setScore: (score: ScoreSnapshot) => void;
  addBalls: (balls: BallEvent[]) => void;
  addEarlierBalls: (balls: BallEvent[]) => void;
}

/** The match on screen. The score is always the server's; nothing here adds up runs. */
export const useMatchStore = create<MatchState>()((set) => ({
  status: 'connecting',
  score: null,
  balls: [],
  load: ({ score, recentBalls }) => set({ status: 'connecting', score, balls: recentBalls }),
  setStatus: (status) => set({ status }),
  setScore: (score) =>
    set((state) => (state.score && score.seq < state.score.seq ? state : { score })),
  addBalls: (balls) => set((state) => ({ balls: [...state.balls, ...balls].slice(-MAX_BALLS) })),
  addEarlierBalls: (earlier) =>
    set(({ balls }) => {
      const first = balls[0]?.seq ?? Infinity;
      return { balls: [...earlier.filter((ball) => ball.seq < first), ...balls] };
    }),
}));

export const canLoadEarlier = ({ balls }: Pick<MatchState, 'balls'>): boolean =>
  balls.length > 0 && balls.length < MAX_BALLS && balls[0]!.seq > 1;
