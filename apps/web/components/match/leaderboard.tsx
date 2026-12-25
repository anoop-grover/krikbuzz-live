'use client';

import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';
import { matchKeys } from '@/hooks/use-live-match';
import { useSession } from '@/hooks/use-session';

export function Leaderboard({ matchId }: { matchId: string }) {
  const api = useApi();
  const { user } = useSession();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: matchKeys.leaderboard(matchId),
    queryFn: ({ signal }) => api.leaderboard(matchId, signal),
  });

  if (isPending) return <Message title="Loading the leaderboard" />;
  if (error) {
    return (
      <Message
        isError
        title="The leaderboard could not be loaded"
        action={<Button onClick={() => void refetch()}>Try again</Button>}
      >
        {error.message}
      </Message>
    );
  }
  if (data.length === 0) {
    return (
      <Message title="No points scored yet">
        Predict the runs in the next over. Points appear here as soon as that over ends.
      </Message>
    );
  }
  return (
    <table className="mt-3 w-full tabular-nums">
      <thead>
        <tr className="text-sm text-dim">
          <th className="py-2 pr-3 text-left font-medium">Rank</th>
          <th className="text-left font-medium">Fan</th>
          <th className="pl-3 text-right font-medium">Correct</th>
          <th className="pl-3 text-right font-medium">Points</th>
        </tr>
      </thead>
      <tbody>
        {data.map((entry) => (
          <tr key={entry.userId} className="border-t border-rail/60">
            <td className="py-3 pr-3 text-dim">{entry.rank}</td>
            <td className="w-full max-w-0 truncate font-medium">
              {entry.name}
              {entry.userId === user?.id && <span className="text-dim"> (you)</span>}
            </td>
            <td className="pl-3 text-right text-dim">
              {entry.correctPredictions}/{entry.totalPredictions}
            </td>
            <td className="pl-3 text-right text-lg font-bold">{entry.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
