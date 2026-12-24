import type { ConnectionStatus as Status } from '@/services/live-match';

const LABEL: Record<Status, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting, score may be behind',
  offline: 'You are offline, score may be behind',
};

export function ConnectionStatus({ status }: { status: Status }) {
  const isLive = status === 'live';
  return (
    <p
      role="status"
      className={`flex items-center gap-2 text-sm font-semibold ${isLive ? 'text-live' : 'text-six'}`}
    >
      <span className="relative flex size-2.5">
        {isLive && (
          <span className="absolute inset-0 rounded-full bg-live opacity-60 motion-safe:animate-ping" />
        )}
        <span className={`relative size-2.5 rounded-full ${isLive ? 'bg-live' : 'bg-six'}`} />
      </span>
      {LABEL[status]}
    </p>
  );
}
