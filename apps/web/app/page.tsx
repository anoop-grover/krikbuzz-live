import { connection } from 'next/server';
import type { MatchStatus } from '@krikbuzz/shared';
import { fetchMatches } from '@/services/api';

const STATUS_LABEL: Record<MatchStatus, string> = {
  SCHEDULED: 'Not started',
  LIVE: 'Live',
  COMPLETED: 'Finished',
};

/** Phase 1 shell: proves the web app, API and database are connected. Phase 2 builds the real UI. */
export default async function HomePage() {
  await connection();
  const matches = await fetchMatches();

  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <h1 className="text-3xl font-bold tracking-tight">Krikbuzz Live</h1>
      <h2 className="mt-10 text-lg font-semibold">Matches</h2>
      {matches === null && (
        <p role="alert" className="mt-3 text-chalk-dim">
          Scores are unavailable right now. Check that the API is running, then reload.
        </p>
      )}
      {matches?.length === 0 && <p className="mt-3 text-chalk-dim">No matches yet.</p>}
      <ul className="mt-4 space-y-3">
        {matches?.map((match) => (
          <li key={match.id} className="rounded-lg border border-pitch-700 bg-pitch-900 p-5">
            <p className="text-xl font-semibold">{match.title}</p>
            <p className="mt-1 text-chalk-dim">
              {match.venue}, {match.oversPerInnings} overs a side
            </p>
            <p className="mt-3 text-sm font-medium">{STATUS_LABEL[match.status]}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
