import React, { useState } from 'react';
import { Download, Bell, BellOff, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3252] bg-[#0D192E] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] hover:text-[#00E676] transition-colors cursor-pointer whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3252] bg-[#0D192E] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Add to Home Screen
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/80 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#1E3252] bg-[#0D192E] p-6">
              <div className="flex items-start justify-between">
                <h3 className="font-display text-lg font-bold text-[#F4F7FB]">Install Krikbuzz Live</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="text-[#98ABC4] hover:text-[#F4F7FB] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#C7D4E5]">
                Tap the Share button in Safari, then choose <strong className="text-[#F4F7FB]">Add to Home Screen</strong> for offline scorecard access.
              </p>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

interface WicketNotificationToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

export const WicketNotificationToggle: React.FC<WicketNotificationToggleProps> = ({ enabled, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
      enabled
        ? 'border-[#00E676]/50 bg-[#00E676]/15 text-[#00E676]'
        : 'border-[#1E3252] bg-[#0D192E] text-[#C7D4E5] hover:border-[#2F4A73]'
    }`}
  >
    {enabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
    {enabled ? 'Wicket Alerts On' : 'Wicket Alerts Off'}
  </button>
);

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 left-4 right-4 z-50 flex items-center gap-2 rounded-lg border border-[#FBBF24]/50 bg-[#0D192E] px-4 py-2.5 text-xs font-medium text-[#FDE68A] shadow-xl sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-sm">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Offline mode — showing last cached scorecard snapshot.</span>
    </div>
  );
};
