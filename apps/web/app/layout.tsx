import '@fontsource-variable/archivo/wdth.css';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { ServiceWorker } from '@/components/service-worker';
import { SiteHeader } from '@/components/site-header';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Krikbuzz Live', template: '%s | Krikbuzz Live' },
  description: 'Live cricket scores, predictions and fan chat.',
};

export const viewport: Viewport = { themeColor: '#0b1524', colorScheme: 'dark' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Read per request, so one build can be pointed at any API.
  await connection();
  const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <Providers apiUrl={apiUrl}>
          <ServiceWorker />
          <SiteHeader />
          {children}
        </Providers>
      </body>
    </html>
  );
}
