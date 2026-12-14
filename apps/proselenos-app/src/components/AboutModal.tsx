// apps/proselenos-app/src/components/AboutModal.tsx

// About for Authors page
// Shows on startup until user checks "Don't show me this again"
// User can always open via Menu > About and toggle the setting

'use client';

import { appPath } from '@/utils/app-path';

import { ThemeConfig } from '../app/shared/theme';
import StyledSmallButton from '@/components/StyledSmallButton';
import AboutHeader, { AboutFooter } from './AboutHeader';
import AboutHelpContent from './AboutHelpContent';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  theme: ThemeConfig;
  hideOnStartup: boolean; // current setting value
  onToggleHideOnStartup: (hide: boolean) => void; // called when checkbox toggled
}

export default function AboutModal({
  isOpen,
  onClose,
  isDarkMode,
  theme,
  hideOnStartup,
  onToggleHideOnStartup
}: AboutModalProps) {
  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '20px'
    }}>
      <div style={{
        background: isDarkMode ? '#222' : '#fff',
        color: isDarkMode ? '#fff' : '#333',
        borderRadius: '12px',
        maxWidth: '800px',
        width: '100%',
        maxHeight: '90vh',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: `1px solid ${isDarkMode ? '#333' : '#e5e7eb'}`,
          flexShrink: 0
        }}>
          <AboutHeader title="Writer" checked={hideOnStartup} onChange={onToggleHideOnStartup}>
            <StyledSmallButton onClick={onClose} theme={theme}>
              Close
            </StyledSmallButton>
          </AboutHeader>
        </div>

        {/* Content */}
        <div style={{
          padding: '24px',
          overflow: 'auto',
          flex: 1
        }}>
          <div className="mb-6 flex justify-center">
            <a
              href="https://ko-fi.com/slipthetrap"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-xl px-4 py-2 text-sm font-medium shadow hover:opacity-90 focus:outline-none focus:ring"
              style={{ backgroundColor: '#794bc4', color: '#fff' }}
              aria-label="Donate on Ko-fi"
            >
              Donate
            </a>
          </div>

          {/* Privacy/Terms Links */}
          <div style={{ marginBottom: '24px' }}>
            <p style={{ margin: '0 0 16px 0', color: isDarkMode ? '#9ca3af' : '#6b7280', fontSize: '14px' }}>
              For more information, see our
              <a href={appPath('/privacy.html')} target="_blank" rel="noopener noreferrer" style={{ color: '#4299e1' }}> Privacy Policy</a>
              &nbsp;and&nbsp;
              <a href={appPath('/terms.html')} target="_blank" rel="noopener noreferrer" style={{ color: '#4299e1' }}> Terms of Service</a>.
            </p>
            <div style={{ borderTop: `1px solid ${isDarkMode ? '#333' : '#e5e7eb'}`, marginTop: '16px' }} />
          </div>

          <AboutHelpContent page="authors" />

          <AboutFooter checked={hideOnStartup} onChange={onToggleHideOnStartup} />

        </div>
      </div>
    </div>
  );
}
