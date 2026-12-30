import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Minus,
  Plus,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import {
  ExpenseEntry,
  Language,
  SalesInvoice,
  SalesReturn,
} from '../types';
import {
  formatCurrency,
  formatDateShort,
  round2,
  todayISO,
} from '../utils/calculations';
import { AnimatedNumber } from './AnimatedNumber';

interface SavedCashClosing {
  date: string;
  openingFloat: number;
  expectedCash: number;
  countedCash: number;
  variance: number;
  cashSales: number;
  upiSales: number;
  creditSales: number;
  cashExpenses: number;
  cashRefunds: number;
  note: string;
  savedAt: string;
  savedBy: string;
}

interface DailyCashClosingCardProps {
  shopId: string;
  operatorName: string;
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  expenses: ExpenseEntry[];
  lang: Language;
}

const DENOMINATIONS = [500, 200, 100, 50, 20, 10] as const;

function shiftDateISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y || 2000, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function loadSavedClosings(shopId: string): Record<string, SavedCashClosing> {
  if (!shopId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`sk_vet_cash_closings_${shopId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function DailyCashClosingCard({
  shopId,
  operatorName,
  sales,
  salesReturns,
  expenses,
  lang,
}: DailyCashClosingCardProps) {
  const today = todayISO();
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [savedMap, setSavedMap] = useState<Record<string, SavedCashClosing>>(() =>
    loadSavedClosings(shopId)
  );
  const [openingInput, setOpeningInput] = useState<string>('0');
  const [countedInput, setCountedInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [showDenoms, setShowDenoms] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({
    500: 0,
    200: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
  });
  const [coinsAmount, setCoinsAmount] = useState<string>('');
  const [savedToast, setSavedToast] = useState<string>('');

  useEffect(() => {
    setSavedMap(loadSavedClosings(shopId));
  }, [shopId]);

  useEffect(() => {
    const existing = savedMap[selectedDate];
    if (existing) {
      setOpeningInput(String(existing.openingFloat));
      setCountedInput(String(existing.countedCash));
      setNoteInput(existing.note || '');
    } else {
      const prevClosing = savedMap[shiftDateISO(selectedDate, -1)];
      setOpeningInput(prevClosing ? String(prevClosing.countedCash) : '0');
      setCountedInput('');
      setNoteInput('');
    }
    setSavedToast('');
  }, [selectedDate, savedMap]);

  const totals = useMemo(() => {
    const saleModeById = new Map<string, SalesInvoice['paymentMode']>();
    for (const s of sales) {
      saleModeById.set(s.id, s.paymentMode);
    }

    let cashSales = 0;
    let upiSales = 0;
    let creditSales = 0;
    let billCount = 0;

    for (const s of sales) {
      if ((s.invoiceDate || '').slice(0, 10) !== selectedDate) continue;
      billCount += 1;
      if (s.paymentMode === 'Cash') {
        cashSales = round2(cashSales + (s.cashAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'UPI') {
        upiSales = round2(upiSales + (s.upiAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'Credit') {
        creditSales = round2(creditSales + (s.creditAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'Split') {
        cashSales = round2(cashSales + (s.cashAmount || 0));
        upiSales = round2(upiSales + (s.upiAmount || 0));
        creditSales = round2(creditSales + (s.creditAmount || 0));
      }
    }

    let cashRefunds = 0;
    for (const r of salesReturns) {
      if ((r.returnDate || '').slice(0, 10) !== selectedDate) continue;
      const origMode = saleModeById.get(r.originalSaleId);
      if (!origMode || origMode === 'Cash' || origMode === 'Split') {
        cashRefunds = round2(cashRefunds + (r.totalRefund || 0));
      }
    }

    let cashExpenses = 0;
    let cashOtherIncome = 0;
    let digitalExpenses = 0;
    for (const e of expenses) {
      if ((e.date || '').slice(0, 10) !== selectedDate) continue;
      if (e.entryType === 'expense') {
        if (e.paymentMode === 'Cash') {
          cashExpenses = round2(cashExpenses + (e.amount || 0));
        } else {
          digitalExpenses = round2(digitalExpenses + (e.amount || 0));
        }
      } else if (e.paymentMode === 'Cash') {
        cashOtherIncome = round2(cashOtherIncome + (e.amount || 0));
      }
    }

    return {
      billCount,
      cashSales,
      upiSales,
      creditSales,
      cashRefunds,
      cashExpenses,
      cashOtherIncome,
      digitalExpenses,
    };
  }, [sales, salesReturns, expenses, selectedDate]);

  const openingFloat = Math.max(0, Number(openingInput) || 0);
  const expectedCash = round2(
    openingFloat +
      totals.cashSales +
      totals.cashOtherIncome -
      totals.cashRefunds -
      totals.cashExpenses
  );
  const hasCounted = countedInput.trim() !== '';
  const countedCash = hasCounted ? round2(Math.max(0, Number(countedInput) || 0)) : 0;
  const variance = hasCounted ? round2(countedCash - expectedCash) : 0;

  const denomTotal = useMemo(() => {
    const notes = DENOMINATIONS.reduce(
      (sum, d) => sum + d * Math.max(0, denomCounts[d] || 0),
      0
    );
    const coins = Math.max(0, Number(coinsAmount) || 0);
    return round2(notes + coins);
  }, [denomCounts, coinsAmount]);

  const applyDenomTotal = () => {
    setCountedInput(String(denomTotal));
  };

  const resetDenoms = () => {
    setDenomCounts({ 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 });
    setCoinsAmount('');
  };

  const handleSave = () => {
    if (!hasCounted) return;
    const record: SavedCashClosing = {
      date: selectedDate,
      openingFloat,
      expectedCash,
      countedCash,
      variance,
      cashSales: totals.cashSales,
      upiSales: totals.upiSales,
      creditSales: totals.creditSales,
      cashExpenses: totals.cashExpenses,
      cashRefunds: totals.cashRefunds,
      note: noteInput.trim(),
      savedAt: new Date().toISOString(),
      savedBy: operatorName || 'Staff',
    };
    const next = { ...savedMap, [selectedDate]: record };
    setSavedMap(next);
    try {
      window.localStorage.setItem(`sk_vet_cash_closings_${shopId}`, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
    setSavedToast(
      lang === 'te'
        ? `${formatDateShort(selectedDate)} క్యాష్ క్లోజింగ్ సేవ్ చేయబడింది.`
        : `Cash closing saved for ${formatDateShort(selectedDate)}.`
    );
  };

  const recentClosings = useMemo(
    () =>
      Object.values(savedMap)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6),
    [savedMap]
  );

  const savedForSelected = savedMap[selectedDate];

  const varianceTone = !hasCounted
    ? {
        bg: 'bg-slate-50 border-slate-200',
        text: 'text-slate-600',
        label: lang === 'te' ? 'లెక్కించిన నగదు నమోదు చేయండి' : 'Enter counted cash',
      }
    : Math.abs(variance) < 0.01
      ? {
          bg: 'bg-emerald-50 border-emerald-300',
          text: 'text-emerald-800',
          label: lang === 'te' ? 'సమానంగా ఉంది (Balanced)' : 'Balanced',
        }
      : variance > 0
        ? {
            bg: 'bg-sky-50 border-sky-300',
            text: 'text-sky-800',
            label: lang === 'te' ? 'అదనపు నగదు (Over)' : 'Over',
          }
        : {
            bg: 'bg-rose-50 border-rose-300',
            text: 'text-rose-800',
            label: lang === 'te' ? 'తక్కువ నగదు (Short)' : 'Short',
          };

  return (
    <section
      aria-label={lang === 'te' ? 'రోజువారీ క్యాష్ క్లోజింగ్' : 'Daily Cash-in-Hand Closing'}
      className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Header + Date Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 text-emerald-700" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {lang === 'te' ? 'రోజువారీ క్యాష్ క్లోజింగ్' : 'Daily Cash-in-Hand Closing'}
            </h2>
            <p className="text-xs text-slate-500">
              {totals.billCount} {totals.billCount === 1 ? 'bill' : 'bills'} ·{' '}
              {formatDateShort(selectedDate)}
              {savedForSelected && (
                <span className="ml-1.5 font-semibold text-emerald-700">
                  · {lang === 'te' ? 'సేవ్ చేయబడింది' : 'Closed'}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateISO(d, -1))}
            aria-label="Previous day"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="min-h-[44px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono-num font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateISO(d, 1))}
            disabled={selectedDate >= today}
            aria-label="Next day"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="min-h-[44px] px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              {lang === 'te' ? 'ఈరోజు' : 'Today'}
            </button>
          )}
        </div>
      </div>

      {/* Auto-Computed Drawer Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/45 px-3.5 py-3 summary-card-hover">
          <div className="text-[11px] font-semibold text-emerald-800">
            {lang === 'te' ? 'నగదు అమ్మకాలు' : 'Cash Sales'}
          </div>
          <div className="mt-1 font-mono-num tabular-nums text-base font-bold text-emerald-950">
            <AnimatedNumber value={totals.cashSales} format={formatCurrency} />
          </div>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/45 px-3.5 py-3 summary-card-hover">
          <div className="text-[11px] font-semibold text-indigo-800">
            {lang === 'te' ? 'UPI / డిజిటల్' : 'UPI / Digital'}
          </div>
          <div className="mt-1 font-mono-num tabular-nums text-base font-bold text-indigo-950">
            <AnimatedNumber value={totals.upiSales} format={formatCurrency} />
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/45 px-3.5 py-3 summary-card-hover">
          <div className="text-[11px] font-semibold text-amber-800">
            {lang === 'te' ? 'క్రెడిట్ బిల్లులు' : 'Credit Billed'}
          </div>
          <div className="mt-1 font-mono-num tabular-nums text-base font-bold text-amber-950">
            <AnimatedNumber value={totals.creditSales} format={formatCurrency} />
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/45 px-3.5 py-3 summary-card-hover">
          <div className="text-[11px] font-semibold text-rose-800">
            {lang === 'te' ? 'నగదు ఖర్చులు & రిఫండ్స్' : 'Cash Out (Exp / Ret)'}
          </div>
          <div className="mt-1 font-mono-num tabular-nums text-base font-bold text-rose-900">
            <AnimatedNumber
              value={round2(totals.cashExpenses + totals.cashRefunds)}
              prefix="-"
              format={formatCurrency}
            />
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-xl border-2 border-teal-500 bg-teal-50/90 px-3.5 py-3 text-teal-950 summary-card-hover">
          <div className="text-[11px] font-semibold text-teal-800">
            {lang === 'te' ? 'ఉండవలసిన నగదు' : 'Expected Cash'}
          </div>
          <div className="mt-1 font-mono-num tabular-nums text-base font-bold text-teal-950">
            <AnimatedNumber value={expectedCash} format={formatCurrency} />
          </div>
        </div>
      </div>

      {/* Inputs Row: Opening Float + Counted Cash + Variance */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">
            {lang === 'te' ? 'ప్రారంభ నగదు (Opening Float ₹)' : 'Opening Float (₹)'}
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={openingInput}
            onChange={(e) => setOpeningInput(e.target.value)}
            placeholder="0"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white font-mono-num tabular-nums text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">
            {lang === 'te' ? 'లెక్కించిన నగదు (Counted Cash ₹)' : 'Actual Counted Cash (₹)'}
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={countedInput}
            onChange={(e) => setCountedInput(e.target.value)}
            placeholder={String(expectedCash)}
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white font-mono-num tabular-nums text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </label>

        <div className={`rounded-xl border-2 px-4 py-2.5 flex flex-col justify-center ${varianceTone.bg}`}>
          <span className={`text-xs font-semibold ${varianceTone.text}`}>
            {varianceTone.label}
          </span>
          <span className={`font-mono-num tabular-nums text-xl font-bold mt-0.5 ${varianceTone.text}`}>
            {hasCounted
              ? `${variance > 0 ? '+' : ''}${formatCurrency(variance)}`
              : '—'}
          </span>
        </div>
      </div>

      {/* Collapsible Denomination Counter Helper */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDenoms((v) => !v)}
          className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-100/70 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {lang === 'te' ? 'నోట్ల లెక్కింపు సహాయకం' : 'Cash Note Counter'}
            </span>
          </span>
          <span className="inline-flex items-center gap-2 font-mono-num text-slate-600">
            {denomTotal > 0 && <span>{formatCurrency(denomTotal)}</span>}
            {showDenoms ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showDenoms && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-200 space-y-3 bg-white">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {DENOMINATIONS.map((denom) => {
                const qty = denomCounts[denom] || 0;
                return (
                  <div key={denom} className="rounded-lg border border-slate-200 p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono-num font-bold text-slate-800">
                      <span>₹{denom}</span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {formatCurrency(denom * qty)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setDenomCounts((prev) => ({
                            ...prev,
                            [denom]: Math.max(0, (prev[denom] || 0) - 1),
                          }))
                        }
                        aria-label={`Decrease ₹${denom}`}
                        className="min-h-[38px] min-w-[34px] rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5 text-slate-700" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={qty || ''}
                        placeholder="0"
                        onChange={(e) =>
                          setDenomCounts((prev) => ({
                            ...prev,
                            [denom]: Math.max(0, parseInt(e.target.value, 10) || 0),
                          }))
                        }
                        className="w-full min-h-[38px] text-center font-mono-num text-xs font-semibold border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDenomCounts((prev) => ({
                            ...prev,
                            [denom]: (prev[denom] || 0) + 1,
                          }))
                        }
                        aria-label={`Increase ₹${denom}`}
                        className="min-h-[38px] min-w-[34px] rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-slate-700" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600">
                  {lang === 'te' ? 'నాణేలు (Coins ₹)' : 'Coins (₹)'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={coinsAmount}
                  onChange={(e) => setCoinsAmount(e.target.value)}
                  placeholder="0"
                  className="w-24 min-h-[40px] px-2.5 rounded-lg border border-slate-200 font-mono-num text-xs font-semibold"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetDenoms}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'te' ? 'క్లియర్' : 'Reset'}</span>
                </button>
                <button
                  type="button"
                  onClick={applyDenomTotal}
                  className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'te'
                      ? `మొత్తం వర్తింపజేయి (${formatCurrency(denomTotal)})`
                      : `Use Count (${formatCurrency(denomTotal)})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Note + Save Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <input
          type="text"
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder={
            lang === 'te'
              ? 'క్లోజింగ్ గమనిక (ఉదా: ఓనర్‌కు అప్పగించిన నగదు)...'
              : 'Optional note (e.g., cash handed to owner, change left)...'
          }
          className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        <button
          type="button"
          onClick={handleSave}
          disabled={!hasCounted}
          className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{lang === 'te' ? 'క్లోజింగ్ సేవ్ చేయి' : 'Save Daily Closing'}</span>
        </button>
      </div>

      {savedToast && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {savedToast}
        </div>
      )}

      {/* Recent Closings Toggle */}
      {recentClosings.length > 0 && (
        <div className="border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {lang === 'te'
                ? `గత క్లోజింగ్‌లు (${recentClosings.length})`
                : `Recent Closings (${recentClosings.length})`}
            </span>
            {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2.5 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3.5 py-2 font-semibold">Date</th>
                    <th className="text-right px-3.5 py-2 font-semibold">Expected</th>
                    <th className="text-right px-3.5 py-2 font-semibold">Counted</th>
                    <th className="text-right px-3.5 py-2 font-semibold">Variance</th>
                    <th className="text-left px-3.5 py-2 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentClosings.map((c) => (
                    <tr
                      key={c.date}
                      onClick={() => setSelectedDate(c.date)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-3.5 py-2 font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatDateShort(c.date)}
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono-num tabular-nums text-slate-700 whitespace-nowrap">
                        {formatCurrency(c.expectedCash)}
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(c.countedCash)}
                      </td>
                      <td
                        className={`px-3.5 py-2 text-right font-mono-num tabular-nums font-bold whitespace-nowrap ${
                          Math.abs(c.variance) < 0.01
                            ? 'text-emerald-700'
                            : c.variance > 0
                              ? 'text-sky-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {c.variance > 0 ? '+' : ''}
                        {formatCurrency(c.variance)}
                      </td>
                      <td className="px-3.5 py-2 text-slate-500 truncate max-w-[120px]">
                        {c.savedBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
