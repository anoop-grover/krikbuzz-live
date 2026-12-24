'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';

const REFRESH_MS = 3_000;

function MatchRow({ match }: { match: MatchSummary }) {
  const { currentInnings: innings, homeTeam, awayTeam } = match;
  const batting = innings?.battingTeamId === homeTeam.id ? homeTeam : awayTeam;
  const isLive = match.status === 'LIVE';

  return (
    <li className="border-y border-rail bg-stand">
      <div className="mx-auto grid w-full max-w-6xl items-end gap-x-12 gap-y-6 px-4 py-8 sm:px-6 md:grid-cols-[1fr_auto] md:py-10">
        <div>
          <p
            className={`flex items-center gap-2 text-sm font-semibold ${isLive ? 'text-live' : 'text-dim'}`}
          >
            {isLive && <span className="size-2.5 rounded-full bg-live" />}
            {{ LIVE: 'Live', SCHEDULED: 'Not started', COMPLETED: 'Finished' }[match.status]}
          </p>
          <h2 className="mt-3 text-xl font-bold text-balance">{match.title}</h2>
          {innings && innings.status !== 'NOT_STARTED' ? (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-4">
              <span className="type-wide text-6xl leading-none font-extrabold tabular-nums sm:text-7xl">
                {innings.runs}/{innings.wickets}
              </span>
              <span className="text-lg font-semibold">
                {batting.name}, <span className="tabular-nums">{innings.overs}</span> overs
              </span>
            </p>
          ) : (
            <p className="mt-2 text-dim">
              {match.venue}, {match.oversPerInnings} overs a side
            </p>
          )}
        </div>
        <Link href={`/match/${match.id}`} className={`${buttonClass()} max-md:w-full`}>
          {isLive ? 'Watch live' : 'Open match'}
        </Link>
      </div>
    </li>
  );
}

export function MatchList() {
  const api = useApi();
  const { data, error, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: ({ signal }) => api.matches(signal),
    refetchInterval: REFRESH_MS,
  });

  if (data?.length) {
    return (
      <ul className="space-y-6">
        {data.map((match) => (
          <MatchRow key={match.id} match={match} />
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      {error ? (
        <Message
          isError
          title="Matches could not be loaded"
          action={<Button onClick={() => void refetch()}>Try again</Button>}
        >
          {error.message}
        </Message>
      ) : data ? (
        <Message title="No matches right now">Matches appear here once they are scheduled.</Message>
      ) : (
        <Message title="Loading matches" />
      )}
    </div>
  );
}
