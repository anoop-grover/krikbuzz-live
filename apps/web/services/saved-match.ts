import type { MatchDetailResponse } from '@krikbuzz/shared';

/** The last match state seen on this device, so the scorecard still opens without a connection. */
export interface SavedMatch {
  detail: MatchDetailResponse;
  savedAt: number;
}

const keyFor = (matchId: string) => `krikbuzz-match-${matchId}`;

/** Storage can be full, blocked or damaged. Losing the saved copy must never break the live page. */
export function saveMatch(detail: MatchDetailResponse): void {
  try {
    const saved: SavedMatch = { detail, savedAt: Date.now() };
    localStorage.setItem(keyFor(detail.match.id), JSON.stringify(saved));
  } catch {
    // Nothing to do: the page works without it.
  }
}

export function readSavedMatch(matchId: string): SavedMatch | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(matchId)) ?? 'null') as SavedMatch | null;
    // A copy written by an older version of the app may lack fields this one needs.
    return saved?.detail.score.nextOver ? saved : null;
  } catch {
    return null;
  }
}
