import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { Language } from '../types';
import { isAiStudioPreviewHost } from '../services/demoSandbox';

export type ConnectionState = 'checking' | 'connected' | 'forbidden' | 'network_error';

interface ConnectionCheckResult {
  state: ConnectionState;
  httpStatus?: number;
  detail?: string;
  checkedAt: string;
}

interface ConnectionStatusFooterProps {
  lang?: Language;
  className?: string;
}

function formatCheckedTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ConnectionStatusFooter({
  lang = 'en',
  className = '',
}: ConnectionStatusFooterProps) {
  const [result, setResult] = useState<ConnectionCheckResult>(() => ({
    state: typeof navigator !== 'undefined' && !navigator.onLine ? 'network_error' : 'checking',
    detail:
      typeof navigator !== 'undefined' && !navigator.onLine
        ? 'offline'
        : undefined,
    checkedAt: formatCheckedTime(new Date()),
  }));
  const [isRetrying, setIsRetrying] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const isPreviewHost = isAiStudioPreviewHost();

  const checkInitialConnection = useCallback(async (manual = false) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setResult({
        state: 'network_error',
        detail: 'offline',
        checkedAt: formatCheckedTime(new Date()),
      });
      setIsRetrying(false);
      return;
    }

    if (manual) {
      setIsRetrying(true);
    } else {
      setResult((prev) => ({
        ...prev,
        state: prev.state === 'connected' ? 'connected' : 'checking',
      }));
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`/api/health?_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();

      if (response.status === 403 || response.status === 401) {
        setResult({
          state: 'forbidden',
          httpStatus: response.status,
          checkedAt: formatCheckedTime(new Date()),
        });
        return;
      }

      if (!response.ok) {
        setResult({
          state: 'network_error',
          httpStatus: response.status,
          detail: `HTTP ${response.status}`,
          checkedAt: formatCheckedTime(new Date()),
        });
        return;
      }

      // Detect auth proxy / cookie-check redirects returning HTML instead of JSON health response
      if (!contentType.includes('application/json')) {
        setResult({
          state: 'forbidden',
          httpStatus: 403,
          detail: 'auth_proxy',
          checkedAt: formatCheckedTime(new Date()),
        });
        return;
      }

      const payload = (await response.json()) as { ok?: boolean };
      if (payload?.ok === true) {
        setResult({
          state: 'connected',
          httpStatus: response.status,
          checkedAt: formatCheckedTime(new Date()),
        });
      } else {
        setResult({
          state: 'network_error',
          detail: 'unexpected_response',
          checkedAt: formatCheckedTime(new Date()),
        });
      }
    } catch (err) {
      if (controller.signal.aborted && err instanceof DOMException && err.name === 'AbortError') {
        setResult({
          state: 'network_error',
          detail: 'timeout',
          checkedAt: formatCheckedTime(new Date()),
        });
      } else {
        setResult({
          state: 'network_error',
          detail: err instanceof Error ? err.message : 'network_failure',
          checkedAt: formatCheckedTime(new Date()),
        });
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    void checkInitialConnection(false);

    const handleOnline = () => {
      void checkInitialConnection(false);
    };
    const handleOffline = () => {
      setResult({
        state: 'network_error',
        detail: 'offline',
        checkedAt: formatCheckedTime(new Date()),
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      abortRef.current?.abort();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [checkInitialConnection]);

  const isError = result.state === 'forbidden' || result.state === 'network_error';
  const isOffline = result.state === 'network_error' && result.detail === 'offline';

  return (
    <footer
      aria-label={lang === 'te' ? 'కనెక్షన్ స్థితి ఫుటర్' : 'Connection Status Footer'}
      className={`w-full border-t transition-colors ${
        result.state === 'forbidden'
          ? 'bg-red-50/90 border-red-200 text-red-950'
          : result.state === 'network_error'
          ? 'bg-amber-50/90 border-amber-200 text-amber-950'
          : 'bg-white border-slate-200/80 text-slate-600'
      } ${className}`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Left: Compact Connection Status */}
          <div className="flex items-center gap-2 min-w-0">
            {result.state === 'checking' && (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 whitespace-nowrap">
                <Loader2 className="w-3.5 h-3.5 text-slate-500 animate-spin shrink-0" aria-hidden="true" />
                <span>{lang === 'te' ? 'తనిఖీ చేస్తోంది...' : 'Checking...'}</span>
              </span>
            )}

            {result.state === 'connected' && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{lang === 'te' ? 'ఆన్‌లైన్' : 'Online'}</span>
              </span>
            )}

            {result.state === 'forbidden' && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 whitespace-nowrap">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {lang === 'te'
                    ? `యాక్సెస్ లేదు (${result.httpStatus || 403})`
                    : `Access Denied (${result.httpStatus || 403})`}
                </span>
              </span>
            )}

            {result.state === 'network_error' && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 whitespace-nowrap">
                {isOffline ? (
                  <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isOffline
                    ? lang === 'te'
                      ? 'ఆఫ్‌లైన్'
                      : 'Offline'
                    : lang === 'te'
                    ? 'కనెక్షన్ విఫలం'
                    : 'Connection Failed'}
                </span>
              </span>
            )}

            <span aria-hidden="true" className="hidden sm:inline text-slate-400">
              ·
            </span>
            <span className="hidden sm:inline font-mono-num text-[11px] text-slate-600 whitespace-nowrap">
              {result.checkedAt}
            </span>
          </div>

          {/* Right: Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {isError ? (
              <>
                <button
                  type="button"
                  onClick={() => void checkInitialConnection(true)}
                  disabled={isRetrying}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    result.state === 'forbidden'
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-amber-600 hover:bg-amber-700 text-white'
                  }`}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${isRetrying ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isRetrying
                      ? lang === 'te'
                        ? 'ప్రయత్నిస్తోంది...'
                        : 'Retrying...'
                      : lang === 'te'
                      ? 'మళ్లీ ప్రయత్నించు'
                      : 'Retry'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{lang === 'te' ? 'రీలోడ్' : 'Reload'}</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void checkInitialConnection(true)}
                  disabled={isRetrying}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3 h-3 shrink-0 ${isRetrying ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{lang === 'te' ? 'తనిఖీ' : 'Check'}</span>
                </button>
                <span className="hidden md:inline text-[11px] text-slate-600 whitespace-nowrap">
                  SK Vet Clinic &amp; Pharma
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Concise Troubleshooting Prompt on Error */}
        {isError && (
          <div
            role="alert"
            className={`mt-1.5 pt-1.5 border-t text-[11px] leading-snug ${
              result.state === 'forbidden'
                ? 'border-red-200/80 text-red-900'
                : 'border-amber-200/80 text-amber-900'
            }`}
          >
            {result.state === 'forbidden' ? (
              <p>
                {isPreviewHost
                  ? lang === 'te'
                    ? 'ఇది ప్రివ్యూ లింక్. ఇతర పరికరాల కోసం పబ్లిక్ Deploy లింక్ వాడండి.'
                    : 'Private preview link. Use the public Deploy link on other devices.'
                  : lang === 'te'
                  ? 'పబ్లిక్ యాక్సెస్ అనుమతులను తనిఖీ చేసి Retry నొక్కండి.'
                  : 'Verify public deployment access and tap Retry.'}
              </p>
            ) : (
              <p>
                {isOffline
                  ? lang === 'te'
                    ? 'Wi-Fi లేదా మొబైల్ డేటా ఆన్ చేసి Retry నొక్కండి.'
                    : 'Reconnect to Wi-Fi or mobile data, then tap Retry.'
                  : lang === 'te'
                  ? 'సర్వర్ అందుబాటులో లేదు. ఇంటర్నెట్ తనిఖీ చేసి Retry నొక్కండి.'
                  : 'Server unreachable. Check internet and tap Retry.'}
              </p>
            )}
          </div>
        )}
      </div>
    </footer>
  );
}
