'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createApi, type Api } from '@/services/api';
import { useAuthStore } from '@/store/auth-store';

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ url, children }: { url: string; children: ReactNode }) {
  const api = useMemo(() => createApi(url, () => useAuthStore.getState().signOut()), [url]);
  return <ApiContext value={api}>{children}</ApiContext>;
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used inside ApiProvider');
  return api;
}
