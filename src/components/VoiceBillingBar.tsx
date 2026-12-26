import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  MicOff,
  Plus,
  QrCode,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { InventoryBatch, Language } from '../types';
import { VoiceProductCandidate } from '../utils/voiceCommandParser';
import { CATEGORY_COLOR_MAP } from '../utils/categoryTheme';
import { formatCurrency } from '../utils/calculations';

export interface VoiceActionLogEntry {
  id: string;
  transcript: string;
  status: 'success' | 'warning' | 'error';
  message: string;
  time: string;
}

export interface PendingVoiceDisambiguation {
  query: string;
  quantity: number;
  candidates: VoiceProductCandidate[];
}

interface Props {
  lang: Language;
  isSupported: boolean;
  isListening: boolean;
  interimTranscript: string;
  lastTranscript: string;
  voiceError: string;
  soundEnabled: boolean;
  recentLogs: VoiceActionLogEntry[];
  pendingPick: PendingVoiceDisambiguation | null;
  onToggleListening: () => void;
  onOpenScanner: () => void;
  onToggleSound: () => void;
  onPickCandidate: (batch: InventoryBatch, qty: number) => void;
  onDismissPick: () => void;
  onManualCommand: (text: string) => void;
  embedded?: boolean;
}

export function VoiceBillingBar({
  lang,
  isSupported,
  isListening,
  interimTranscript,
  lastTranscript,
  voiceError,
  soundEnabled,
  recentLogs,
  pendingPick,
  onToggleListening,
  onOpenScanner,
  onToggleSound,
  onPickCandidate,
  onDismissPick,
  onManualCommand,
  embedded = false,
}: Props) {
  const [typedFallback, setTypedFallback] = useState('');

  const handleFallbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typedFallback.trim();
    if (!text) return;
    onManualCommand(text);
    setTypedFallback('');
  };

  return (
    <div
      className={
        embedded
          ? `space-y-2 ${
              isListening
                ? 'p-2.5 -mx-2.5 rounded-xl bg-rose-50/50 ring-1 ring-rose-200 transition-colors'
                : ''
            }`
          : `bg-white rounded-xl border p-3 space-y-2.5 transition-colors ${
              isListening ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-slate-200/90'
            }`
      }
    >
      {/* Clean Single-Row Action Bar: Start Voice + Scan + Sound */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleListening}
            disabled={!isSupported}
            aria-pressed={isListening}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isListening
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'te' ? 'ఆపు' : 'Stop'}</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'te' ? 'మాట్లాడు' : 'Start Voice'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenScanner}
            title={
              lang === 'te'
                ? 'QR లేదా బార్‌కోడ్ స్కాన్ చేయండి'
                : 'Scan product QR or barcode with camera'
            }
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>{lang === 'te' ? 'స్కాన్' : 'Scan'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundEnabled}
          title={soundEnabled ? 'Mute voice chime' : 'Enable voice chime'}
          className="h-9 w-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg cursor-pointer transition-colors shrink-0"
        >
          {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Live Transcript / Last Heard (only shown while active or after speaking) */}
      {(isListening || lastTranscript) && (
        <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
          {isListening ? (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
                aria-hidden="true"
              />
              <span className="text-rose-700 font-medium truncate">
                {interimTranscript
                  ? `“${interimTranscript}”`
                  : lang === 'te'
                    ? 'వింటోంది — మందు పేరు చెప్పండి...'
                    : 'Listening — speak item name & quantity...'}
              </span>
            </div>
          ) : (
            <span className="truncate">
              <span className="text-slate-600 mr-1.5">
                {lang === 'te' ? 'విన్నది:' : 'Heard:'}
              </span>
              <span className="text-slate-700 font-medium">“{lastTranscript}”</span>
            </span>
          )}
        </div>
      )}

      {/* Voice Error or Browser Unsupported Fallback */}
      {(!isSupported || voiceError) && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              {voiceError ||
                (lang === 'te'
                  ? 'ఈ బ్రౌజర్ వాయిస్‌కు మద్దతు ఇవ్వదు. క్రింద టైప్ చేయండి లేదా స్కాన్ ఉపయోగించండి.'
                  : 'Voice is unavailable in this browser. Type a command below or use Scan.')}
            </span>
          </div>

          {!isSupported && (
            <form onSubmit={handleFallbackSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={typedFallback}
                onChange={(e) => setTypedFallback(e.target.value)}
                placeholder='e.g. "2 Meloxicam"'
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg text-slate-900"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Run
              </button>
            </form>
          )}
        </div>
      )}

      {/* Disambiguation Picker */}
      {pendingPick && pendingPick.candidates.length > 0 && (
        <div className="p-2.5 rounded-lg bg-sky-50/70 border border-sky-200 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="font-semibold text-sky-950">
              {lang === 'te'
                ? `"${pendingPick.query}" ఎంచుకోండి (Qty: ${pendingPick.quantity}):`
                : `Pick match for "${pendingPick.query}" (Qty ${pendingPick.quantity}):`}
            </p>
            <button
              type="button"
              onClick={onDismissPick}
              className="text-sky-700 hover:underline text-[11px] font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pendingPick.candidates.map((cand) => {
              const catText = CATEGORY_COLOR_MAP[cand.product.category]?.text || 'text-slate-600';
              return (
                <button
                  key={cand.product.id}
                  type="button"
                  disabled={!cand.batch}
                  onClick={() => cand.batch && onPickCandidate(cand.batch, pendingPick.quantity)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-white hover:bg-emerald-50 border border-sky-200 hover:border-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer transition-colors text-left"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    <span className="font-semibold text-slate-900">{cand.product.name}</span>
                    {cand.batch ? (
                      <span className="text-slate-500 font-mono-num tabular-nums">
                        {' · '}
                        {formatCurrency(cand.batch.sellingPrice || cand.batch.mrp)} · Stock{' '}
                        {cand.batch.quantity}
                      </span>
                    ) : (
                      <span className={`font-medium ml-1 ${catText}`}>
                        {cand.expiredOnly ? '(Expired)' : '(Out of stock)'}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Voice Actions Log (compact) */}
      {recentLogs.length > 0 && (
        <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1.5 space-y-1">
          {recentLogs.map((log) => (
            <div key={log.id} className="pt-1 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                {log.status === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      log.status === 'warning' ? 'text-amber-600' : 'text-rose-600'
                    }`}
                  />
                )}
                <span
                  className={`font-medium truncate ${
                    log.status === 'success'
                      ? 'text-emerald-800'
                      : log.status === 'warning'
                        ? 'text-amber-800'
                        : 'text-rose-700'
                  }`}
                >
                  {log.message}
                </span>
              </div>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500 shrink-0">
                {log.time}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
