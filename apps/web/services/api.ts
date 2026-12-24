import 'server-only';
import type { MatchSummary } from '@krikbuzz/shared';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/** Null means the API could not be reached or did not answer properly. */
export async function fetchMatches(): Promise<MatchSummary[] | null> {
  try {
    const response = await fetch(`${API_URL}/api/matches`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    return ((await response.json()) as { matches: MatchSummary[] }).matches;
  } catch {
    return null;
  }
}
