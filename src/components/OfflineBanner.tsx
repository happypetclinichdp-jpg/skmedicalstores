import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { Language } from '../types';

interface OfflineBannerProps {
  lang?: Language;
}

export function OfflineBanner({ lang = 'en' }: OfflineBannerProps) {
  const { isOnline, justReconnected } = useOnlineStatus();
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSWFn, setUpdateSWFn] = useState<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    if (!import.meta.env.PROD) {
      // Unregister any previously installed dev service worker that could interfere with
      // live Firestore streams or force unexpected iframe reloads in preview mode.
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          regs.forEach((reg) => {
            void reg.unregister();
          });
        })
        .catch(() => {});
      return;
    }

    let intervalId: number | undefined;
    let activeRegistration: ServiceWorkerRegistration | null = null;
    let hasReloaded = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const checkForUpdate = () => {
      if (navigator.onLine && activeRegistration) {
        activeRegistration.update().catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };

    const handleControllerChange = () => {
      if (hadController && !hasReloaded) {
        hasReloaded = true;
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
        updateSW(true).catch(() => {});
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        activeRegistration = registration;
        checkForUpdate();
        // Check for newly developed features every 60 seconds while online
        intervalId = window.setInterval(checkForUpdate, 60 * 1000);
      },
      onRegisterError(error) {
        console.warn('Service worker registration skipped:', error);
      },
    });

    setUpdateSWFn(() => updateSW);

    return () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('focus', checkForUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  if (isOnline && !justReconnected && !needRefresh) {
    return null;
  }

  return (
    <div className="fixed bottom-[76px] lg:bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-40 flex flex-col gap-2 max-w-sm pointer-events-none">
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-600 to-orange-600 px-3.5 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <WifiOff className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-bold truncate">
              {lang === 'te' ? 'ఆఫ్‌లైన్ మోడ్' : 'Offline Mode'}
            </p>
            <p className="text-[11px] text-white/90 truncate">
              {lang === 'te'
                ? 'ఆన్‌లైన్‌కు వచ్చాక డేటా సింక్ అవుతుంది.'
                : 'Changes sync automatically when online.'}
            </p>
          </div>
        </div>
      )}

      {isOnline && justReconnected && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {lang === 'te' ? 'తిరిగి ఆన్‌లైన్ — సింక్ అవుతోంది' : 'Back online · Syncing'}
          </span>
        </div>
      )}

      {needRefresh && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl bg-slate-900 px-3.5 py-2.5 text-xs text-white shadow-lg border border-slate-700"
        >
          <span className="font-medium">
            {lang === 'te' ? 'కొత్త అప్‌డేట్ సిద్ధం' : 'Update ready'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updateSWFn?.(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              {lang === 'te' ? 'అప్‌డేట్' : 'Update'}
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              aria-label="Dismiss update notification"
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
