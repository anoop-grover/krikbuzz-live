'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';
import { useSession } from '@/hooks/use-session';
import { ApiError } from '@/services/api';
import { useAuthStore } from '@/store/auth-store';

export function Profile() {
  const api = useApi();
  const { isKnown, token } = useSession();
  const signOut = useAuthStore((state) => state.signOut);
  const { data, error, refetch } = useQuery({
    queryKey: ['me', token],
    queryFn: ({ signal }) => api.me(token!, signal),
    enabled: token !== null,
  });

  const sessionEnded = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (sessionEnded) signOut();
  }, [sessionEnded, signOut]);

  if (isKnown && !token) {
    return (
      <Message
        title="You are not logged in"
        action={
          <Link href="/login" className={buttonClass()}>
            Log in
          </Link>
        }
      >
        Log in to see your profile.
      </Message>
    );
  }
  if (error) {
    return (
      <Message
        isError
        title="Your profile could not be loaded"
        action={<Button onClick={() => void refetch()}>Try again</Button>}
      >
        {error.message}
      </Message>
    );
  }
  if (!data) return <Message title="Loading your profile" />;

  return (
    <>
      <h1 className="type-wide text-3xl font-extrabold break-words">{data.name}</h1>
      <dl className="mt-8 divide-y divide-rail border-y border-rail">
        {[
          ['Email', data.email],
          ['Account type', data.role === 'ADMIN' ? 'Admin' : 'Fan'],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-6 py-4">
            <dt className="text-dim">{label}</dt>
            <dd className="min-w-0 font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Button variant="outline" className="mt-8" onClick={signOut}>
        Log out
      </Button>
    </>
  );
}
