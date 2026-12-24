'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { ApiProvider } from '@/hooks/use-api';
import { ApiError } from '@/services/api';

export function Providers({ apiUrl, children }: { apiUrl: string; children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Asking again cannot fix a request the API has refused.
            retry: (failures, error) =>
              failures < 2 && !(error instanceof ApiError && error.status < 500),
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider url={apiUrl}>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </ApiProvider>
    </QueryClientProvider>
  );
}
