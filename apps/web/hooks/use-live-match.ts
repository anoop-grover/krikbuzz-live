'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { LiveMatch } from '@/services/live-match';
import { useMatchStore } from '@/store/match-store';
import { useApi } from './use-api';

/** Loads a match, then keeps the match store up to date for as long as the caller is mounted. */
export function useLiveMatch(matchId: string) {
  const api = useApi();
  const query = useQuery({
    queryKey: ['match', matchId],
    queryFn: ({ signal }) => api.match(matchId, signal),
    // The socket keeps this fresh; a cached copy from an earlier visit would be out of date.
    staleTime: Infinity,
    gcTime: 0,
    // Every load must restart the connection, even when the answer has not changed.
    structuralSharing: false,
  });
  const { data, refetch } = query;

  useEffect(() => {
    if (!data) return;
    const { load, addBalls, setScore, setStatus } = useMatchStore.getState();
    load(data);
    const live = new LiveMatch(api.socketUrl, matchId, data.score.seq, {
      onBalls: addBalls,
      onScore: setScore,
      onStatus: setStatus,
      onStale: () => void refetch({ cancelRefetch: false }),
    });
    return () => live.close();
  }, [api, data, matchId, refetch]);

  return query;
}
