import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            install();
          } else {
            setShowGuideModal(true);
          }
        }}
        className="flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-md border border-[#CF641F]/40 bg-[#FBEFE6] dark:bg-[#CF641F]/15 text-[#CF641F] text-xs font-semibold hover:bg-[#CF641F] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install Graphite SnagTrack for offline site inspections"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install Field App</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-700 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-700">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#CF641F]" />
                <h3 className="text-lg font-bold text-[#2B2E33] dark:text-white">
                  Install Graphite SnagTrack (Offline PWA)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-800 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
              <p>
                Graphite SnagTrack is pre-cached via a Service Worker and IndexedDB (Dexie.js) so site inspectors and contractors can work in basement plant rooms and tower levels with zero mobile signal.
              </p>
              {isIOS ? (
                <div className="p-3.5 rounded-md bg-[#F4F3F1] dark:bg-[#181A1D] space-y-1.5">
                  <p className="font-semibold text-[#2B2E33] dark:text-white">iPhone / iPad (Safari):</p>
                  <p>1. Tap the <strong>Share</strong> icon in the Safari toolbar.</p>
                  <p>2. Select <strong>Add to Home Screen</strong> and tap <strong>Add</strong>.</p>
                </div>
              ) : (
                <div className="p-3.5 rounded-md bg-[#F4F3F1] dark:bg-[#181A1D] space-y-1.5">
                  <p className="font-semibold text-[#2B2E33] dark:text-white">Android / Desktop Chrome & Edge:</p>
                  <p>1. Open this application in a top-level browser tab.</p>
                  <p>2. Click the <strong>Install Graphite SnagTrack</strong> icon in the address bar or browser menu.</p>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2 rounded-md bg-[#2B2E33] text-white text-xs font-semibold hover:bg-neutral-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const GraphiteLogo: React.FC<{ customLogoUrl?: string; compact?: boolean }> = ({
  customLogoUrl,
  compact = false,
}) => {
  if (customLogoUrl) {
    return (
      <div className="flex items-center gap-2.5 shrink-0">
        <img
          src={customLogoUrl}
          alt="Graphite Project Logo"
          referrerPolicy="no-referrer"
          className="h-8 w-auto object-contain rounded"
        />
        {!compact && (
          <span className="font-heading text-base font-bold tracking-wider text-white whitespace-nowrap">
            SNAGTRACK
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={compact ? 116 : 132}
        height="32"
        viewBox="0 0 132 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="GRAPHITE"
      >
        <rect width="132" height="32" rx="4" fill="#CF641F" />
        <text
          x="66"
          y="21"
          fill="#FFFFFF"
          fontFamily="'Barlow Semi Condensed', sans-serif"
          fontWeight="700"
          fontSize="15"
          letterSpacing="4.5"
          textAnchor="middle"
        >
          GRAPHITE
        </text>
      </svg>
      {!compact && (
        <span className="font-heading text-sm font-semibold tracking-wider text-neutral-300 whitespace-nowrap">
          SNAGTRACK
        </span>
      )}
    </div>
  );
};
