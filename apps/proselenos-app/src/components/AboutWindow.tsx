// apps/proselenos-app/src/components/AboutWindow.tsx
// About and help for Library

import React, { useEffect, useState } from 'react';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useTranslation } from '@/hooks/useTranslation';
import { parseWebViewInfo } from '@/utils/ua';
import { getAppVersion } from '@/utils/version';
import SupportLinks from './SupportLinks';
import LegalLinks from './LegalLinks';
import Dialog from './Dialog';
import Link from './Link';
import { AboutTitle, Release } from './AboutHeader';
import AboutHelpContent from './AboutHelpContent';

export const setAboutDialogVisible = (visible: boolean) => {
  const dialog = document.getElementById('about_window');
  if (dialog) {
    const event = new CustomEvent('setDialogVisibility', {
      detail: { visible },
    });
    dialog.dispatchEvent(event);
  }
};

export const AboutWindow = () => {
  const _ = useTranslation();
  const { envConfig, appService } = useEnv();
  const { settings, setSettings, saveSettings } = useSettingsStore();
  const [browserInfo, setBrowserInfo] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setBrowserInfo(parseWebViewInfo(appService));

    const handleCustomEvent = (event: CustomEvent) => {
      setIsOpen(event.detail.visible);
    };

    const el = document.getElementById('about_window');
    if (el) {
      el.addEventListener('setDialogVisibility', handleCustomEvent as EventListener);
    }

    return () => {
      if (el) {
        el.removeEventListener('setDialogVisibility', handleCustomEvent as EventListener);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsOpen(false);
  };

  const showWelcomeAgain = () => {
    const next = { ...settings, hideWelcomeModal: false };
    setSettings(next);
    saveSettings(envConfig, next);
    handleClose();
  };

  return (
    <Dialog
      id='about_window'
      isOpen={isOpen}
      header={
        <div className="flex w-full items-center justify-between gap-3 px-2 py-3">
          <AboutTitle title="Writer" />
          <button type="button" className="btn btn-sm btn-ghost" onClick={handleClose}>
            {_('Close')}
          </button>
        </div>
      }
      onClose={handleClose}
      boxClassName='sm:!w-[720px] sm:!max-w-[90vw] sm:!h-[85vh]'
    >
      {isOpen && (
        <div className='about-content flex flex-col items-center gap-4 pb-10 sm:pb-0'>
          <div className='flex flex-col items-center gap-2 px-8 py-2'>

            <div className='flex select-text flex-col items-center'>
              <p className='mb-2 text-sm italic tracking-wide text-neutral-content'>Write, review, and publish your books</p>
              <p className='text-neutral-content text-center text-sm'>
                {_('Version {{version}}', { version: getAppVersion() })} {`(${browserInfo})`}
              </p>
              {settings.hideWelcomeModal && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost mt-2 text-blue-500"
                  onClick={showWelcomeAgain}
                >
                  {_('Show Welcome again')}
                </button>
              )}
            </div>

          </div>

          <AboutHelpContent page='library' />

          <hr className='border-base-300 my-4 w-full' />

          <div
            className='flex flex-col items-center gap-2 px-4 text-center'
            dir='ltr'
          >
            <p className='text-neutral-content text-sm'>
              © {new Date().getFullYear()}{' '}
              <Link href='https://www.slipthetrap.com/' className='text-blue-500 underline'>
                slipthetrap.com
              </Link>{' '}
              All rights reserved.
            </p>

            <p className='text-neutral-content text-xs'>
              This software is licensed under the{' '}
              <Link
                href='https://www.gnu.org/licenses/agpl-3.0.html'
                className='text-blue-500 underline'
              >
                GNU Affero General Public License v3.0
              </Link>
              . You are free to use, modify, and distribute this software under the terms of the
              AGPL v3 license. Please see the license for more details.
            </p>
            <LegalLinks />
          </div>
          <SupportLinks />
          <Release />
        </div>
      )}
    </Dialog>
  );
};
