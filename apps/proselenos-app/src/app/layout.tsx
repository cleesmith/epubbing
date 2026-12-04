import { appPath } from '@/utils/app-path';
// apps/proselenos-app/src/app/layout.tsx

import * as React from 'react';
import { EnvProvider } from '@/context/EnvContext';
import Providers from '@/components/Providers';
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';

import '../styles/globals.css';

const title = 'Writer — Read and Write';
const url = 'https://www.slipthetrap.com/writer/';
const description = 'Write and edit your manuscript in Authors. Read your book and export EPUBs and paperback PDFs from Library.';

export const metadata = {
  title,
  description,
  generator: 'Next.js',
  keywords: ['epub', 'ebook', 'reader', 'writing', 'publishing'],
  authors: [
    {
      name: 'Writer',
      url: 'https://github.com/cleesmith/epubbing',
    },
  ],
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang='en'>
      <head>
        <title>{title}</title>
        <meta
          name='viewport'
          content='minimum-scale=1, initial-scale=1, width=device-width, shrink-to-fit=no, user-scalable=no, viewport-fit=cover'
        />
        <link rel='icon' href={appPath('/favicon.ico')} />
        <link rel="preload" href={appPath('/fonts/EBGaramond-Regular.ttf')} as="font" type="font/ttf" crossOrigin="anonymous" />
        <link rel="preload" href={appPath('/fonts/EBGaramond-Bold.ttf')} as="font" type="font/ttf" crossOrigin="anonymous" />
        <meta name='description' content={description} />
        <meta property='og:url' content={url} />
        <meta property='og:type' content='website' />
        <meta property='og:title' content={title} />
        <meta property='og:description' content={description} />
      </head>
      <body>
        <EnvProvider>
          <Providers>{children}</Providers>
        </EnvProvider>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
