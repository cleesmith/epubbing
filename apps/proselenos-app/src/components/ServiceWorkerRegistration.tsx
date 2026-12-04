'use client';

import { useEffect } from 'react';
import { appPath } from '@/utils/app-path';
import { initializeApp } from '@/services/appUpdate';
import { useThemeStore } from '@/store/themeStore';

export function ServiceWorkerRegistration() {
  useEffect(() => {
    // The landing page immediately leaves for Authors. Start setup in the destination tab.
    if ([appPath('/'), appPath('/index.html')].includes(window.location.pathname)) return;
    void initializeApp(useThemeStore.getState().isDarkMode).catch(error => {
      console.error('App setup failed:', error);
    });
  }, []);

  return null;
}
