'use client';

import type { ChatMessageView, InningsHighlightsView, MatchEvent } from '@krikbuzz/shared';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiError } from '@/services/api';
import { LiveMatch } from '@/services/live-match';
import { readSavedMatch, saveMatch, type SavedMatch } from '@/services/saved-match';
import { useMatchStore } from '@/store/match-store';
import { useApi } from './use-api';

const SAVED_BALLS = 36;
const MAX_CHAT = 200;

export const matchKeys = {
  detail: (id: string) => ['match', id] as const,
  /** Parts that change through events, and are loaded again after a reconnect. */
  parts: (id: string) => ['match-parts', id] as const,
  leaderboard: (id: string) => ['match-parts', id, 'leaderboard'] as const,
  highlights: (id: string) => ['match-parts', id, 'highlights'] as const,
  chat: (id: string) => ['match-parts', id, 'chat'] as const,
  predictions: (id: string) => ['match-parts', id, 'predictions'] as const,
};

/** Adds a message unless it is already there: a sender receives its own message twice. */
export function addChatMessage(client: QueryClient, matchId: string, message: ChatMessageView) {
  client.setQueryData<ChatMessageView[]>(matchKeys.chat(matchId), (messages) =>
    !messages || messages.some(({ id }) => id === message.id)
      ? messages
      : [...messages, message].slice(-MAX_CHAT),
  );
}

function applyEvent(client: QueryClient, event: MatchEvent): void {
  const { matchId } = event;
  switch (event.type) {
    case 'commentary':
      return useMatchStore.getState().addCommentary(event.seq, event.text);
    case 'leaderboard':
      return void client.setQueryData(matchKeys.leaderboard(matchId), event.leaderboard);
    case 'chat':
      return addChatMessage(client, matchId, event.message);
    case 'highlights':
      return void client.setQueryData<InningsHighlightsView[]>(
        matchKeys.highlights(matchId),
        (all) => all && [event.highlights, ...all],
      );
    case 'over':
      return void client.invalidateQueries({ queryKey: matchKeys.predictions(matchId) });
  }
}

/** Loads a match, then keeps the match store up to date for as long as the caller is mounted. */
export function useLiveMatch(matchId: string) {
  const api = useApi();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: matchKeys.detail(matchId),
    queryFn: async ({ signal }): Promise<SavedMatch> => {
      try {
        return { detail: await api.match(matchId, signal), savedAt: Date.now() };
      } catch (error) {
        const saved = readSavedMatch(matchId);
        if (saved && error instanceof ApiError && error.status === 0) return saved;
        throw error;
      }
    },
    // Runs without a connection too, to find the saved copy.
    networkMode: 'always',
    // The socket keeps this fresh; a cached copy from an earlier visit would be out of date.
    staleTime: Infinity,
    gcTime: 0,
    // Every load must restart the connection, even when the answer has not changed.
    structuralSharing: false,
  });
  const { data, refetch } = query;

  useEffect(() => {
    if (!data) return;
    const { detail, savedAt } = data;
    const { load, addBalls, setScore, setStatus } = useMatchStore.getState();
    load(detail);
    let hasBeenLive = false;

    const live = new LiveMatch(
      api.socketUrl,
      matchId,
      detail.score.seq,
      {
        onBalls: addBalls,
        onScore: (score) => {
          setScore(score);
          const { balls } = useMatchStore.getState();
          saveMatch({ match: detail.match, score, recentBalls: balls.slice(-SAVED_BALLS) });
        },
        onEvent: (event) => applyEvent(client, event),
        onStatus: (status) => {
          setStatus(status);
          if (status !== 'live') return;
          // Events are not replayed, so what they would have changed is loaded again.
          if (hasBeenLive) void client.invalidateQueries({ queryKey: matchKeys.parts(matchId) });
          hasBeenLive = true;
        },
        onStale: () => void refetch({ cancelRefetch: false }),
      },
      savedAt,
    );
    return () => live.close();
  }, [api, client, data, matchId, refetch]);

  return query;
}
