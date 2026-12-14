// apps/proselenos-app/src/components/WelcomeModal.tsx
// Library welcome guide; also available through Library About.

'use client';

import { useState } from 'react';
import { ThemeConfig } from '../app/shared/theme';
import StyledSmallButton from '@/components/StyledSmallButton';
import AboutHeader, { AboutFooter } from './AboutHeader';
import AboutHelpContent from './AboutHelpContent';

interface WelcomeModalProps {
  isDarkMode: boolean;
  theme: ThemeConfig;
  onHideForever?: () => void;
}

export default function WelcomeModal({
  isDarkMode,
  theme,
  onHideForever
}: WelcomeModalProps) {
  const [dismissed, setDismissed] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const handleDismiss = () => {
    if (dontShowAgain && onHideForever) {
      onHideForever();
    }
    setDismissed(true);
  };

  if (dismissed) return null;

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
        maxWidth: '750px',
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
          <AboutHeader title="Welcome to Writer" checked={dontShowAgain} onChange={setDontShowAgain}>
            <StyledSmallButton onClick={handleDismiss} theme={theme}>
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

          <AboutHelpContent page="library" />
          <AboutFooter checked={dontShowAgain} onChange={setDontShowAgain} />
        </div>
      </div>
    </div>
  );
}
