'use client';

import { useSyncExternalStore } from 'react';
import { useAuthStore } from '@/store/auth-store';

const neverChanges = () => () => undefined;

/**
 * The signed-in user. `isKnown` is false during server rendering, which cannot see the browser's
 * storage; showing "Log in" to someone who is signed in would be a flash of the wrong state.
 */
export function useSession() {
  const isKnown = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  return isKnown ? { isKnown, token, user } : { isKnown, token: null, user: null };
}
