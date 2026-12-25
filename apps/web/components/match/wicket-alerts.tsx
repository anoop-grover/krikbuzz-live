'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing } from 'lucide-react';
import { useApi } from '@/hooks/use-api';
import { useSession } from '@/hooks/use-session';
import { canPush, hasPushSubscription, turnOffPush, turnOnPush } from '@/services/push';

/** Shown only to signed-in fans whose browser and server both support push messages. */
export function WicketAlerts({ matchId }: { matchId: string }) {
  const api = useApi();
  const client = useQueryClient();
  const { token } = useSession();
  const { data } = useQuery({
    queryKey: ['push'],
    queryFn: async ({ signal }) => ({
      publicKey: canPush() ? await api.pushKey(signal) : null,
      isOn: await hasPushSubscription(),
    }),
    enabled: token !== null,
    staleTime: Infinity,
  });
  const toggle = useMutation({
    mutationFn: (turnOn: boolean) =>
      turnOn
        ? turnOnPush(api, matchId, token!, data!.publicKey!)
        : turnOffPush(api, matchId, token!),
    onSettled: () => client.invalidateQueries({ queryKey: ['push'] }),
  });

  if (!token || !data?.publicKey) return null;
  const Icon = data.isOn ? BellRing : Bell;

  return (
    <div>
      <button
        type="button"
        aria-pressed={data.isOn}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(!data.isOn)}
        className="focus-ring -mx-3 flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-night disabled:opacity-60"
      >
        <Icon aria-hidden className={`size-5 ${data.isOn ? 'text-six' : ''}`} />
        {data.isOn ? 'Wicket alerts are on' : 'Get wicket alerts'}
      </button>
      {toggle.error && (
        <p role="alert" className="max-w-60 text-sm text-out">
          {toggle.error.message}
        </p>
      )}
    </div>
  );
}
