import React from 'react';
import { Calendar } from 'lucide-react';
import { Language } from '../types';
import { todayISO } from '../utils/calculations';

export type FinancialTimeline = '1d' | '7d' | '30d' | '3m' | '6m' | '12m' | 'custom';

export const TIMELINE_OPTIONS: { id: FinancialTimeline; label: string; teLabel: string }[] = [
  { id: '1d', label: '1D', teLabel: '1D' },
  { id: '7d', label: '7D', teLabel: '7D' },
  { id: '30d', label: '30D', teLabel: '30D' },
  { id: '3m', label: '3M', teLabel: '3M' },
  { id: '6m', label: '6M', teLabel: '6M' },
  { id: '12m', label: '12M', teLabel: '12M' },
  { id: 'custom', label: 'Custom', teLabel: 'తేదీ' },
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function defaultCustomFromISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function defaultFutureToISO(daysAhead = 90): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return toIsoDate(d);
}

export function resolveCustomDateBounds(
  customFrom: string,
  customTo: string,
  fallbackISO = todayISO()
): {
  startISO: string;
  endISO: string;
  startMs: number;
  endMs: number;
  spanDays: number;
} {
  const rawFrom = (customFrom || fallbackISO).slice(0, 10);
  const rawTo = (customTo || fallbackISO).slice(0, 10);
  const startISO = rawFrom <= rawTo ? rawFrom : rawTo;
  const endISO = rawFrom <= rawTo ? rawTo : rawFrom;

  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const startMs = new Date(sy || 2000, (sm || 1) - 1, sd || 1, 0, 0, 0, 0).getTime();
  const endMs = new Date(ey || 2000, (em || 1) - 1, ed || 1, 23, 59, 59, 999).getTime();
  const spanDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);

  return { startISO, endISO, startMs, endMs, spanDays };
}

export function getTimelineDisplayLabel(timeline: FinancialTimeline, lang: Language): string {
  switch (timeline) {
    case '1d':
      return lang === 'te' ? 'ఈరోజు (1D)' : 'Today (1D)';
    case '7d':
      return lang === 'te' ? '7 రోజులు' : 'Last 7 Days';
    case '30d':
      return lang === 'te' ? '30 రోజులు' : 'Last 30 Days';
    case '3m':
      return lang === 'te' ? '3 నెలలు' : '3 Months';
    case '6m':
      return lang === 'te' ? '6 నెలలు' : '6 Months';
    case '12m':
      return lang === 'te' ? '12 నెలలు' : '12 Months';
    case 'custom':
      return lang === 'te' ? 'కస్టమ్ తేదీ' : 'Custom Range';
  }
}

export function getTimelinePdfLabel(timeline: FinancialTimeline): string {
  switch (timeline) {
    case '1d':
      return 'Daily (1D)';
    case '7d':
      return 'Weekly (7D)';
    case '30d':
      return 'Monthly (30D)';
    case '3m':
      return 'Quarterly (3M)';
    case '6m':
      return 'Half-Yearly (6M)';
    case '12m':
      return 'Yearly (12M)';
    case 'custom':
      return 'Custom Range';
  }
}

export function resolveTimelineDates(
  timeline: FinancialTimeline,
  customFrom: string,
  customTo: string,
  anchorISO = todayISO()
): { startISO: string; endISO: string } {
  const [ty, tm, td] = anchorISO.split('-').map(Number);
  const anchor = new Date(ty, (tm || 1) - 1, td || 1);

  if (timeline === '1d') {
    return { startISO: anchorISO, endISO: anchorISO };
  }
  if (timeline === '7d') {
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - 6);
    return { startISO: toIsoDate(start), endISO: anchorISO };
  }
  if (timeline === '30d') {
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - 29);
    return { startISO: toIsoDate(start), endISO: anchorISO };
  }
  if (timeline === '3m') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth() - 2, 1);
    return { startISO: toIsoDate(start), endISO: anchorISO };
  }
  if (timeline === '6m') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth() - 5, 1);
    return { startISO: toIsoDate(start), endISO: anchorISO };
  }
  if (timeline === '12m') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth() - 11, 1);
    return { startISO: toIsoDate(start), endISO: anchorISO };
  }

  const from = customFrom || anchorISO;
  const to = customTo || anchorISO;
  return from <= to ? { startISO: from, endISO: to } : { startISO: to, endISO: from };
}

export type StockTimeline = '1d' | '7d' | '30d' | '3m' | '6m' | '12m' | 'all' | 'custom';
export type ExpiryTimeline = 'expired' | '7d' | '30d' | '3m' | '6m' | '12m' | 'all' | 'custom';

export interface UniformTimelineOption<T extends string> {
  id: T;
  label: string;
  teLabel: string;
  days: number | null;
  longEn: string;
  longTe: string;
}

export const STOCK_TIMELINE_OPTIONS: UniformTimelineOption<StockTimeline>[] = [
  { id: '1d', label: '1D', teLabel: '1D', days: 1, longEn: 'Today (1D)', longTe: 'ఈరోజు (1D)' },
  { id: '7d', label: '7D', teLabel: '7D', days: 7, longEn: '7 Days', longTe: '7 రోజులు' },
  { id: '30d', label: '30D', teLabel: '30D', days: 30, longEn: '30 Days', longTe: '30 రోజులు' },
  { id: '3m', label: '3M', teLabel: '3M', days: 90, longEn: '3 Months', longTe: '3 నెలలు' },
  { id: '6m', label: '6M', teLabel: '6M', days: 180, longEn: '6 Months', longTe: '6 నెలలు' },
  { id: '12m', label: '12M', teLabel: '12M', days: 365, longEn: '12 Months', longTe: '12 నెలలు' },
  { id: 'all', label: 'All', teLabel: 'అన్నీ', days: null, longEn: 'All Time', longTe: 'మొత్తం సమయం' },
  { id: 'custom', label: 'Custom', teLabel: 'తేదీ', days: null, longEn: 'Custom Range', longTe: 'కస్టమ్ తేదీ' },
];

export const EXPIRY_TIMELINE_OPTIONS: UniformTimelineOption<ExpiryTimeline>[] = [
  {
    id: 'expired',
    label: 'Exp',
    teLabel: 'గడువు',
    days: -1,
    longEn: 'Expired',
    longTe: 'గడువు ముగిసినవి',
  },
  { id: '7d', label: '7D', teLabel: '7D', days: 7, longEn: '7 Days', longTe: '7 రోజులు' },
  { id: '30d', label: '30D', teLabel: '30D', days: 30, longEn: '30 Days', longTe: '30 రోజులు' },
  { id: '3m', label: '3M', teLabel: '3M', days: 90, longEn: '3 Months', longTe: '3 నెలలు' },
  { id: '6m', label: '6M', teLabel: '6M', days: 180, longEn: '6 Months', longTe: '6 నెలలు' },
  { id: '12m', label: '12M', teLabel: '12M', days: 365, longEn: '12 Months', longTe: '12 నెలలు' },
  { id: 'all', label: 'All', teLabel: 'అన్నీ', days: null, longEn: 'All Batches', longTe: 'అన్ని బ్యాచ్‌లు' },
  { id: 'custom', label: 'Custom', teLabel: 'తేదీ', days: null, longEn: 'Custom Range', longTe: 'కస్టమ్ తేదీ' },
];

export function matchesExpiryTimeline(
  daysLeft: number,
  timeline: ExpiryTimeline,
  expiryDateISO?: string,
  customFrom?: string,
  customTo?: string
): boolean {
  if (timeline === 'expired') return daysLeft < 0;
  if (timeline === '7d') return daysLeft >= 0 && daysLeft <= 7;
  if (timeline === '30d') return daysLeft >= 0 && daysLeft <= 30;
  if (timeline === '3m') return daysLeft >= 0 && daysLeft <= 90;
  if (timeline === '6m') return daysLeft >= 0 && daysLeft <= 180;
  if (timeline === '12m') return daysLeft >= 0 && daysLeft <= 365;
  if (timeline === 'custom') {
    if (!expiryDateISO) return false;
    const { startISO, endISO } = resolveCustomDateBounds(customFrom || '', customTo || '');
    const exp = expiryDateISO.slice(0, 10);
    return exp >= startISO && exp <= endISO;
  }
  return true;
}

export function matchesStockDateRange(
  entryMs: number | null,
  timeline: StockTimeline,
  customFrom: string,
  customTo: string,
  now = new Date()
): boolean {
  if (timeline === 'all') return true;
  if (entryMs === null) return false;
  if (timeline === 'custom') {
    const { startMs, endMs } = resolveCustomDateBounds(customFrom, customTo);
    return entryMs >= startMs && entryMs <= endMs;
  }
  if (timeline === '1d') {
    const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return entryMs >= startOfTodayMs;
  }
  const win = STOCK_TIMELINE_OPTIONS.find((o) => o.id === timeline);
  if (!win || win.days === null) return true;
  return entryMs >= now.getTime() - win.days * 24 * 60 * 60 * 1000;
}

interface UniformTimelineBarProps<T extends string> {
  options: UniformTimelineOption<T>[];
  value: T;
  onChange: (next: T) => void;
  lang: Language;
  counts?: Partial<Record<T, number>>;
  ariaLabel?: string;
  customFrom?: string;
  customTo?: string;
  onCustomFromChange?: (iso: string) => void;
  onCustomToChange?: (iso: string) => void;
}

export function UniformTimelineBar<T extends string>({
  options,
  value,
  onChange,
  lang,
  counts,
  ariaLabel,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
}: UniformTimelineBarProps<T>) {
  const showCustomRange =
    value === 'custom' &&
    customFrom !== undefined &&
    customTo !== undefined &&
    Boolean(onCustomFromChange) &&
    Boolean(onCustomToChange);

  return (
    <div className="flex flex-col items-start sm:items-end gap-2 max-w-full shrink-0">
      <div
        role="group"
        aria-label={ariaLabel || (lang === 'te' ? 'కాల వ్యవధి' : 'Timeline')}
        className="inline-flex items-center gap-0.5 bg-sky-50/90 border border-sky-200 rounded-xl p-1 overflow-x-auto max-w-full shrink-0"
      >
        {options.map((opt) => {
          const active = value === opt.id;
          const count = counts?.[opt.id];
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={active}
              title={lang === 'te' ? opt.longTe : opt.longEn}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[13px] font-semibold font-mono-num tabular-nums whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                active
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-sky-900/80 hover:text-sky-900 hover:bg-white/85'
              }`}
            >
              <span>{lang === 'te' ? opt.teLabel : opt.label}</span>
              {count !== undefined && (
                <span
                  className={`text-[11px] ${
                    active ? 'text-sky-100' : count > 0 ? 'text-slate-600' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {showCustomRange && (
        <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="date"
            aria-label={lang === 'te' ? 'నుండి' : 'From date'}
            value={customFrom}
            onChange={(e) => onCustomFromChange?.(e.target.value)}
            className="bg-transparent text-xs font-mono-num text-slate-800 focus:outline-none"
          />
          <span className="text-xs text-slate-500">–</span>
          <input
            type="date"
            aria-label={lang === 'te' ? 'వరకు' : 'To date'}
            value={customTo}
            onChange={(e) => onCustomToChange?.(e.target.value)}
            className="bg-transparent text-xs font-mono-num text-slate-800 focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}

interface ControlProps {
  value: FinancialTimeline;
  onChange: (next: FinancialTimeline) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (iso: string) => void;
  onCustomToChange: (iso: string) => void;
  lang: Language;
}

export function FinancialTimelineControl({
  value,
  onChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  lang,
}: ControlProps) {
  return (
    <div className="flex flex-col items-start sm:items-end gap-2 w-full sm:w-auto max-w-full shrink-0">
      <div
        role="group"
        aria-label={lang === 'te' ? 'కాల వ్యవధి' : 'Timeline'}
        className="inline-flex items-center gap-0.5 bg-sky-50/90 border-2 border-sky-400 rounded-xl p-1 overflow-x-auto max-w-full no-scrollbar"
      >
        {TIMELINE_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={active}
              className={`px-2 sm:px-3 py-1.5 rounded-lg text-[12px] sm:text-[13px] font-semibold font-mono-num whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                active
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-sky-900/80 hover:text-sky-900 hover:bg-white/85'
              }`}
            >
              {lang === 'te' ? opt.teLabel : opt.label}
            </button>
          );
        })}
      </div>

      {value === 'custom' && (
        <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="date"
            aria-label={lang === 'te' ? 'నుండి' : 'From date'}
            value={customFrom}
            onChange={(e) => onCustomFromChange(e.target.value)}
            className="bg-transparent text-xs font-mono-num text-slate-800 focus:outline-none"
          />
          <span className="text-xs text-slate-500">–</span>
          <input
            type="date"
            aria-label={lang === 'te' ? 'వరకు' : 'To date'}
            value={customTo}
            onChange={(e) => onCustomToChange(e.target.value)}
            className="bg-transparent text-xs font-mono-num text-slate-800 focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
