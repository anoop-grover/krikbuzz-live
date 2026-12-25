'use client';

import { useEffect } from 'react';

/** Installs the service worker, and hands it the files this page has already loaded. */
export function ServiceWorker() {
  useEffect(() => {
    // In development it would keep serving old code.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
        registration.active?.postMessage({ type: 'cache', urls });
      })
      // The site works without it, only not offline.
      .catch(() => undefined);
  }, []);
  return null;
}
