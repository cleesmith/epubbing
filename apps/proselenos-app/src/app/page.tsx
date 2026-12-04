'use client';

import { useEffect } from 'react';
import { appPath } from '@/utils/app-path';

export default function HomePage() {
  useEffect(() => {
    // Open the cached HTML document directly when an author uses the offline bookmark.
    window.location.replace(appPath('/authors/'));
  }, []);

  return <a href={appPath('/authors/')}>Open Authors</a>;
}
