import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  PieSectorShapeProps,
  ReferenceLine,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { PRODUCT_CATEGORIES } from '../types';
import { formatCurrency, formatDateShort, round2, todayISO } from '../utils/calculations';
import { addExpenseOrIncome, deleteExpenseEntry } from '../services/shopService';
import { downloadProfitLossAccountingPDF, exportToExcel } from '../utils/exportUtils';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
  getTimelinePdfLabel,
  resolveTimelineDates,
} from './FinancialTimelineControl';
import { AnimatedNumber } from './AnimatedNumber';

type DetailTab = 'product' | 'category' | 'employee' | 'expenses';

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

interface ProfitLossProps {
  embedded?: boolean;
  section?: 'all' | 'statement' | 'category_chart';
  timeline?: FinancialTimeline;
  customFrom?: string;
  customTo?: string;
}

export function ProfitLossView({
  embedded = false,
  section = 'all',
  timeline: controlledTimeline,
  customFrom: controlledCustomFrom,
  customTo: controlledCustomTo,
}: ProfitLossProps = {}) {
  const showStatement = section === 'all' || section === 'statement';
  const showCategoryChart = section === 'all' || section === 'category_chart';
  const { shop, operator, lang, sales, salesReturns, batches, expenses } = useShop();

  const [localTimeline, setLocalTimeline] = useState<FinancialTimeline>('30d');
  const [localFromDate, setLocalFromDate] = useState<string>(defaultCustomFromISO);
  const [localToDate, setLocalToDate] = useState<string>(todayISO);
  const [detailTab, setDetailTab] = useState<DetailTab>('product');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredAlloc, setHoveredAlloc] = useState<string | null>(null);

  // Add Expense / Other Income form
  const [entryType, setEntryType] = useState<'expense' | 'other_income'>('expense');
  const [expDate, setExpDate] = useState(todayISO());
  const [expCategory, setExpCategory] = useState('Shop Rent');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expPayMode, setExpPayMode] = useState<'Cash' | 'UPI' | 'Bank Transfer'>('Cash');
  const [busy, setBusy] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');

  const isTimelineControlled = controlledTimeline !== undefined;
  const activeTimeline = controlledTimeline ?? localTimeline;
  const activeFromDate = controlledCustomFrom ?? localFromDate;
  const activeToDate = controlledCustomTo ?? localToDate;

  const { startISO, endISO } = useMemo(
    () => resolveTimelineDates(activeTimeline, activeFromDate, activeToDate),
    [activeTimeline, activeFromDate, activeToDate]
  );

  const scopedSales = useMemo(
    () =>
      sales.filter((s) => {
        const d = s.invoiceDate.slice(0, 10);
        return d >= startISO && d <= endISO;
      }),
    [sales, startISO, endISO]
  );

  const scopedReturns = useMemo(
    () =>
      salesReturns.filter((r) => {
        const d = r.returnDate.slice(0, 10);
        return d >= startISO && d <= endISO;
      }),
    [salesReturns, startISO, endISO]
  );

  const scopedExpenses = useMemo(
    () => expenses.filter((e) => e.date >= startISO && e.date <= endISO),
    [expenses, startISO, endISO]
  );

  // True Accounting P&L Statement
  const statement = useMemo(() => {
    const grossTaxableSales = round2(scopedSales.reduce((a, s) => a + s.taxableTotal, 0));
    const taxableReturns = round2(scopedReturns.reduce((a, r) => a + r.taxableReturn, 0));
    const netSales = round2(Math.max(0, grossTaxableSales - taxableReturns));

    const salesCogs = round2(scopedSales.reduce((a, s) => a + s.totalCogs, 0));
    const returnedCogs = round2(scopedReturns.reduce((a, r) => a + r.cogsReversed, 0));
    const netCogs = round2(Math.max(0, salesCogs - returnedCogs));

    const grossProfit = round2(netSales - netCogs);
    const grossMarginPct = netSales > 0 ? round2((grossProfit / netSales) * 100) : 0;

    const totalOperatingExpenses = round2(
      scopedExpenses
        .filter((e) => e.entryType === 'expense')
        .reduce((a, e) => a + e.amount, 0)
    );
    const totalOtherIncome = round2(
      scopedExpenses
        .filter((e) => e.entryType === 'other_income')
        .reduce((a, e) => a + e.amount, 0)
    );

    const netProfit = round2(grossProfit - totalOperatingExpenses + totalOtherIncome);
    const netMarginPct = netSales > 0 ? round2((netProfit / netSales) * 100) : 0;

    const stockValuationCost = round2(
      batches.reduce((a, b) => a + Math.max(0, b.quantity) * b.purchaseRate, 0)
    );
    const stockValuationSelling = round2(
      batches.reduce((a, b) => a + Math.max(0, b.quantity) * b.sellingPrice, 0)
    );

    return {
      grossTaxableSales,
      taxableReturns,
      netSales,
      netCogs,
      grossProfit,
      grossMarginPct,
      totalOperatingExpenses,
      totalOtherIncome,
      netProfit,
      netMarginPct,
      stockValuationCost,
      stockValuationSelling,
    };
  }, [scopedSales, scopedReturns, scopedExpenses, batches]);

  // Product-wise, Category-wise & Employee-wise profitability
  const profitBreakdowns = useMemo(() => {
    const prodMap = new Map<string, { label: string; qty: number; netSales: number; cogs: number; profit: number }>();
    const catMap = new Map<string, { label: string; qty: number; netSales: number; cogs: number; profit: number }>();
    const empMap = new Map<string, { label: string; invoices: number; netSales: number; cogs: number; profit: number }>();

    for (const s of scopedSales) {
      const empCur = empMap.get(s.createdByName) || {
        label: s.createdByName,
        invoices: 0,
        netSales: 0,
        cogs: 0,
        profit: 0,
      };
      empCur.invoices += 1;
      empCur.netSales = round2(empCur.netSales + s.taxableTotal);
      empCur.cogs = round2(empCur.cogs + s.totalCogs);
      empCur.profit = round2(empCur.netSales - empCur.cogs);
      empMap.set(s.createdByName, empCur);

      for (const it of s.items) {
        const pCur = prodMap.get(it.productName) || {
          label: it.productName,
          qty: 0,
          netSales: 0,
          cogs: 0,
          profit: 0,
        };
        pCur.qty += it.qty + it.freeQty;
        pCur.netSales = round2(pCur.netSales + it.taxableValue);
        pCur.cogs = round2(pCur.cogs + it.cogs);
        pCur.profit = round2(pCur.netSales - pCur.cogs);
        prodMap.set(it.productName, pCur);

        const catObj = PRODUCT_CATEGORIES.find((c) => c.id === it.category);
        const catLabel = catObj ? catObj.en : it.category;
        const cCur = catMap.get(catLabel) || {
          label: catLabel,
          qty: 0,
          netSales: 0,
          cogs: 0,
          profit: 0,
        };
        cCur.qty += it.qty + it.freeQty;
        cCur.netSales = round2(cCur.netSales + it.taxableValue);
        cCur.cogs = round2(cCur.cogs + it.cogs);
        cCur.profit = round2(cCur.netSales - cCur.cogs);
        catMap.set(catLabel, cCur);
      }
    }

    return {
      products: Array.from(prodMap.values()).sort((a, b) => b.profit - a.profit),
      categories: Array.from(catMap.values())
        .map((c) => ({
          ...c,
          marginPct: c.netSales > 0 ? round2((c.profit / c.netSales) * 100) : 0,
        }))
        .sort((a, b) => b.netSales - a.netSales),
      employees: Array.from(empMap.values()).sort((a, b) => b.netSales - a.netSales),
    };
  }, [scopedSales]);

  const activeProfitRows = useMemo(() => {
    const raw =
      detailTab === 'product'
        ? profitBreakdowns.products
        : detailTab === 'category'
          ? profitBreakdowns.categories
          : profitBreakdowns.employees;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((r) => r.label.toLowerCase().includes(q));
  }, [detailTab, profitBreakdowns, searchQuery]);

  const profitTableTotals = useMemo(
    () => ({
      count: activeProfitRows.reduce(
        (acc, r) => acc + ('qty' in r ? r.qty : r.invoices),
        0
      ),
      netSales: round2(activeProfitRows.reduce((acc, r) => acc + r.netSales, 0)),
      cogs: round2(activeProfitRows.reduce((acc, r) => acc + r.cogs, 0)),
      profit: round2(activeProfitRows.reduce((acc, r) => acc + r.profit, 0)),
    }),
    [activeProfitRows]
  );

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !expAmt) return;
    setBusy(true);
    try {
      await addExpenseOrIncome(shop, operator, {
        date: expDate,
        entryType,
        category: expCategory,
        description: expDesc || expCategory,
        amount: Number(expAmt) || 0,
        paymentMode: expPayMode,
      });
      setExpDesc('');
      setExpAmt('');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPnLExcel = () => {
    exportToExcel(
      [
        { Line: 'Net Sales (Excl. GST & Returns)', Amount: statement.netSales },
        { Line: 'Less: Cost of Goods Sold (Batch COGS)', Amount: -statement.netCogs },
        { Line: 'Gross Profit', Amount: statement.grossProfit },
        { Line: 'Less: Operating Expenses', Amount: -statement.totalOperatingExpenses },
        { Line: 'Plus: Other Income', Amount: statement.totalOtherIncome },
        { Line: 'Net Profit / Loss', Amount: statement.netProfit },
        { Line: 'Closing Stock Valuation (Purchase Cost)', Amount: statement.stockValuationCost },
      ],
      'Profit_and_Loss',
      `SK_Vet_PnL_${startISO}_to_${endISO}`
    );
  };

  const handleExportPnLPDF = () => {
    downloadProfitLossAccountingPDF({
      shop,
      preparedBy: operator?.name || shop?.ownerName || 'Admin',
      periodLabel: getTimelinePdfLabel(activeTimeline),
      startISO,
      endISO,
      invoiceCount: scopedSales.length,
      statement,
      categories: profitBreakdowns.categories,
      products: profitBreakdowns.products,
      expenses: scopedExpenses,
    });
    setPdfNotice(
      lang === 'te'
        ? `P&L అకౌంటింగ్ PDF డౌన్‌లోడ్ అయింది (${startISO} నుండి ${endISO})`
        : `P&L Accounting PDF downloaded (${startISO} to ${endISO})`
    );
    window.setTimeout(() => setPdfNotice(''), 4500);
  };

  const detailOptions: { id: DetailTab; label: string; count: number }[] = [
    {
      id: 'product',
      label: lang === 'te' ? 'మందుల వారీ' : 'Products',
      count: profitBreakdowns.products.length,
    },
    {
      id: 'category',
      label: lang === 'te' ? 'వర్గాల వారీ' : 'Categories',
      count: profitBreakdowns.categories.length,
    },
    {
      id: 'employee',
      label: lang === 'te' ? 'సిబ్బంది వారీ' : 'Staff',
      count: profitBreakdowns.employees.length,
    },
    {
      id: 'expenses',
      label: lang === 'te' ? 'ఖర్చులు & ఇతర ఆదాయం' : 'Expenses & Income',
      count: scopedExpenses.length,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Standalone Header + Timeline (hidden when embedded to avoid double headers, matching Cash Flow) */}
      {showStatement && !embedded && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900">
              {t(lang, 'navProfitLoss')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
              {formatDateShort(startISO)} – {formatDateShort(endISO)} · {scopedSales.length}{' '}
              {lang === 'te' ? 'బిల్లులు' : 'invoices'} ·{' '}
              {lang === 'te' ? 'బ్యాచ్ COGS ఆధారిత లెక్కింపు' : 'Batch-wise COGS accounting'}
            </p>
          </div>
          {!isTimelineControlled && (
            <FinancialTimelineControl
              value={activeTimeline}
              onChange={setLocalTimeline}
              customFrom={activeFromDate}
              customTo={activeToDate}
              onCustomFromChange={setLocalFromDate}
              onCustomToChange={setLocalToDate}
              lang={lang}
            />
          )}
        </div>
      )}

      {/* 4 Compact KPI Tiles (matching Cash Flow tab design) */}
      {showStatement && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 finance-card-stagger">
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 summary-card-hover">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-800">
                {lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales'}
              </span>
              <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-emerald-950">
              <AnimatedNumber value={statement.netSales} format={formatCurrency} />
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-emerald-700">
              {scopedSales.length} {scopedSales.length === 1 ? 'bill' : 'bills'} ·{' '}
              {lang === 'te' ? 'GST మినహా' : 'Excl. GST'}
            </p>
          </div>

          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 summary-card-hover">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-800">
                {lang === 'te' ? 'మొత్తం ఖర్చులు' : 'Total Costs'}
              </span>
              <ArrowUpRight className="w-4 h-4 text-rose-600 shrink-0" />
            </div>
            <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-rose-900">
              <AnimatedNumber
                value={round2(statement.netCogs + statement.totalOperatingExpenses)}
                format={formatCurrency}
              />
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-rose-700">
              COGS {formatCompactINR(statement.netCogs)} · {lang === 'te' ? 'ఖర్చు' : 'Exp'}{' '}
              {formatCompactINR(statement.totalOperatingExpenses)}
            </p>
          </div>

          <div
            className={`border rounded-xl p-3.5 summary-card-hover ${
              statement.netProfit >= 0
                ? 'bg-teal-50/80 border-teal-300'
                : 'bg-rose-50/80 border-rose-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold ${
                  statement.netProfit >= 0 ? 'text-teal-800' : 'text-rose-800'
                }`}
              >
                {statement.netProfit >= 0
                  ? lang === 'te'
                    ? 'నికర లాభం'
                    : 'Net Profit'
                  : lang === 'te'
                    ? 'నికర నష్టం'
                    : 'Net Loss'}
              </span>
              {statement.netProfit >= 0 ? (
                <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
              )}
            </div>
            <p
              className={`mt-1.5 font-mono-num tabular-nums text-xl font-bold ${
                statement.netProfit >= 0 ? 'text-teal-950' : 'text-rose-700'
              }`}
            >
              <AnimatedNumber
                value={statement.netProfit}
                prefix={statement.netProfit > 0 ? '+' : ''}
                format={formatCurrency}
              />
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-slate-600">
              {lang === 'te' ? 'నికర మార్జిన్' : 'Net margin'} {statement.netMarginPct}%
            </p>
          </div>

          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 summary-card-hover">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-800">
                {lang === 'te' ? 'స్థూల లాభం' : 'Gross Profit'}
              </span>
              <Wallet className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-amber-950">
              <AnimatedNumber value={statement.grossProfit} format={formatCurrency} />
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-amber-800">
              {lang === 'te' ? 'స్థూల మార్జిన్' : 'Gross margin'} {statement.grossMarginPct}%
            </p>
          </div>
        </div>
      )}

      {/* PDF Export Confirmation */}
      {showStatement && pdfNotice && (
        <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{pdfNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPdfNotice('')}
            className="text-emerald-700 hover:text-emerald-900 p-0.5"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Income Statement Bar Chart + Revenue Allocation Pie Chart */}
      {showStatement && (() => {
        const pnlBars = [
          {
            name: lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales',
            amount: statement.netSales,
            color: '#334155',
          },
          {
            name: lang === 'te' ? 'COGS' : 'COGS',
            amount: statement.netCogs,
            color: '#D97706',
          },
          {
            name: lang === 'te' ? 'స్థూల లాభం' : 'Gross Profit',
            amount: statement.grossProfit,
            color: '#0D9488',
          },
          {
            name: lang === 'te' ? 'ఖర్చులు' : 'OpEx',
            amount: statement.totalOperatingExpenses,
            color: '#E11D48',
          },
          {
            name: lang === 'te' ? 'నికర లాభం' : 'Net Profit',
            amount: statement.netProfit,
            color: statement.netProfit >= 0 ? '#059669' : '#BE123C',
          },
        ];
        const allocPie = [
          {
            label: lang === 'te' ? 'COGS ఖర్చు' : 'Batch COGS',
            amount: statement.netCogs,
            color: '#D97706',
            swatchClass: 'bg-amber-600',
          },
          {
            label: lang === 'te' ? 'నిర్వహణ ఖర్చులు' : 'Operating Exp',
            amount: statement.totalOperatingExpenses,
            color: '#E11D48',
            swatchClass: 'bg-rose-600',
          },
          {
            label: lang === 'te' ? 'నికర లాభం' : 'Net Profit',
            amount: Math.max(0, statement.netProfit),
            color: '#059669',
            swatchClass: 'bg-emerald-600',
          },
        ].filter((r) => r.amount > 0);
        const allocTotal = round2(allocPie.reduce((a, b) => a + b.amount, 0));
        const hoveredRow = hoveredAlloc ? allocPie.find((d) => d.label === hoveredAlloc) || null : null;

        return (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Bar Chart */}
            <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 chart-card-enter">
              <div className="mb-3">
                <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te' ? 'ఆదాయ నివేదిక బార్ చార్ట్' : 'Income Statement Overview'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te'
                    ? 'నికర అమ్మకాల నుండి నికర లాభం వరకు'
                    : 'Net Sales through COGS, Expenses, and Net Profit'}
                </p>
              </div>
              {statement.netSales === 0 && statement.totalOperatingExpenses === 0 ? (
                <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
                  {lang === 'te' ? 'ఈ కాలంలో డేటా లేదు.' : 'No income statement data in this period.'}
                </div>
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pnlBars} margin={{ top: 10, right: 10, left: -8, bottom: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={formatCompactINR}
                      />
                      <ReferenceLine y={0} stroke="#CBD5E1" />
                      <Tooltip
                        cursor={{ fill: 'rgba(13, 148, 136, 0.06)', radius: 6 }}
                        wrapperStyle={{ zIndex: 30, outline: 'none' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0]?.payload as { name: string; amount: number; color: string };
                          if (!row) return null;
                          const pct =
                            statement.netSales > 0
                              ? round2((row.amount / statement.netSales) * 100)
                              : 0;
                          return (
                            <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-teal-600 rounded-xl shadow-xl p-3 text-xs min-w-[180px]">
                              <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: row.color }}
                                  />
                                  {row.name}
                                </span>
                                {statement.netSales > 0 && (
                                  <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {pct}%
                                  </span>
                                )}
                              </div>
                              <div className="font-mono-num font-bold text-slate-900 text-right">
                                {formatCurrency(row.amount)}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="amount"
                        radius={[6, 6, 0, 0]}
                        barSize={38}
                        isAnimationActive={true}
                        animationBegin={80}
                        animationDuration={750}
                        animationEasing="ease-out"
                      >
                        {pnlBars.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Pie Chart */}
            <div className="xl:col-span-5 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
              <div className="mb-2">
                <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te' ? 'ఆదాయ విభజన (పై చార్ట్)' : 'Revenue Allocation'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te' ? 'COGS vs ఖర్చులు vs నికర లాభం' : 'COGS vs Expenses vs Net Profit'}
                </p>
              </div>
              {allocPie.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
                  {lang === 'te' ? 'డేటా లేదు.' : 'No allocation data in this period.'}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-3">
                  <div className="relative h-[190px] w-full max-w-[220px] shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart onMouseLeave={() => setHoveredAlloc(null)}>
                        <Pie
                          data={allocPie}
                          dataKey="amount"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={54}
                          outerRadius={76}
                          paddingAngle={2.5}
                          strokeWidth={0}
                          isAnimationActive={true}
                          animationBegin={100}
                          animationDuration={800}
                          animationEasing="ease-out"
                          shape={(props: PieSectorShapeProps) => {
                            const row = allocPie[props.index];
                            const isHovered = hoveredAlloc !== null && row?.label === hoveredAlloc;
                            const isDimmed = hoveredAlloc !== null && !isHovered;
                            return (
                              <g
                                className="pie-slice-smooth cursor-pointer"
                                style={{ opacity: isDimmed ? 0.38 : 1 }}
                                onMouseEnter={() => row && setHoveredAlloc(row.label)}
                                onMouseLeave={() => setHoveredAlloc(null)}
                              >
                                {isHovered && (
                                  <Sector
                                    cx={props.cx}
                                    cy={props.cy}
                                    innerRadius={props.innerRadius}
                                    outerRadius={Number(props.outerRadius || 76) + 9}
                                    startAngle={props.startAngle}
                                    endAngle={props.endAngle}
                                    fill={row.color}
                                    fillOpacity={0.18}
                                  />
                                )}
                                <Sector
                                  cx={props.cx}
                                  cy={props.cy}
                                  innerRadius={isHovered ? Number(props.innerRadius || 54) - 2 : props.innerRadius}
                                  outerRadius={isHovered ? Number(props.outerRadius || 76) + 5 : props.outerRadius}
                                  startAngle={props.startAngle}
                                  endAngle={props.endAngle}
                                  fill={row?.color || '#059669'}
                                />
                              </g>
                            );
                          }}
                        />
                        <Tooltip
                          wrapperStyle={{ zIndex: 30, outline: 'none' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as {
                              label: string;
                              amount: number;
                              color: string;
                            };
                            if (!row) return null;
                            const pct = allocTotal > 0 ? round2((row.amount / allocTotal) * 100) : 0;
                            return (
                              <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-teal-600 rounded-xl shadow-xl p-2.5 text-xs min-w-[160px]">
                                <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-100">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full"
                                      style={{ backgroundColor: row.color }}
                                    />
                                    {row.label}
                                  </span>
                                  <span className="font-mono-num font-bold text-teal-700">{pct}%</span>
                                </div>
                                <div className="font-mono-num font-bold text-slate-900 text-right">
                                  {formatCurrency(row.amount)}
                                </div>
                              </div>
                            );
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-2 text-center">
                      <span className="text-[11px] font-medium text-slate-500 truncate max-w-[95px]">
                        {hoveredRow ? hoveredRow.label : lang === 'te' ? 'మార్జిన్' : 'Margin'}
                      </span>
                      <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 mt-0.5">
                        {hoveredRow ? formatCompactINR(hoveredRow.amount) : `${statement.netMarginPct}%`}
                      </span>
                    </div>
                  </div>
                  <div className="w-full space-y-1.5" onMouseLeave={() => setHoveredAlloc(null)}>
                    {allocPie.map((row) => {
                      const pct = allocTotal > 0 ? round2((row.amount / allocTotal) * 100) : 0;
                      const active = hoveredAlloc === row.label;
                      return (
                        <div
                          key={row.label}
                          onMouseEnter={() => setHoveredAlloc(row.label)}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                            active ? 'bg-slate-100' : 'hover:bg-slate-50'
                          } ${hoveredAlloc && !active ? 'opacity-55' : 'opacity-100'}`}
                        >
                          <span className="inline-flex items-center gap-2 font-medium text-slate-800 truncate">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.swatchClass}`} />
                            {row.label}
                          </span>
                          <span className="font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatCurrency(row.amount)}{' '}
                            <span className="text-slate-500 font-normal">({pct}%)</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Income Statement Ledger + Category Profit Comparison Chart */}
      <div
        className={
          section === 'all' ? 'grid grid-cols-1 xl:grid-cols-12 gap-5' : 'w-full'
        }
      >
        {/* Accounting-Grade Income Statement Waterfall (matching Cash Flow Statement card) */}
        {showStatement && (
        <div
          className={`${
            section === 'all' ? 'xl:col-span-6 ' : ''
          }bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between`}
        >
          <div>
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
                <h4 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  {lang === 'te' ? 'ఆదాయ నివేదిక (P&L Statement)' : 'Income Statement'}
                </h4>
                <span className="text-xs text-slate-500 font-mono-num hidden sm:inline">
                  · {formatDateShort(startISO)} – {formatDateShort(endISO)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleExportPnLExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{lang === 'te' ? 'ఎక్సెల్' : 'Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPnLPDF}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'te' ? 'PDF' : 'PDF'}</span>
                </button>
              </div>
            </div>

            <div className="px-5 py-2 divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-600">
                  {lang === 'te' ? 'స్థూల అమ్మకాలు (GST మినహా)' : 'Gross Taxable Sales (Excl. GST)'}
                </span>
                <span className="font-mono-num tabular-nums font-medium text-slate-900">
                  {formatCurrency(statement.grossTaxableSales)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 pl-3">
                  {lang === 'te' ? 'తగ్గింపు: అమ్మకాల రిటర్న్స్' : 'Less: Sales Returns'}
                </span>
                <span className="font-mono-num tabular-nums text-rose-600">
                  − {formatCurrency(statement.taxableReturns)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4 font-semibold">
                <span className="text-slate-900">
                  {lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales Revenue'}
                </span>
                <span className="font-mono-num tabular-nums text-slate-900">
                  {formatCurrency(statement.netSales)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 pl-3">
                  {lang === 'te' ? 'తగ్గింపు: కొనుగోలు ఖర్చు (Batch COGS)' : 'Less: Cost of Goods Sold (Batch COGS)'}
                </span>
                <span className="font-mono-num tabular-nums text-amber-700">
                  − {formatCurrency(statement.netCogs)}
                </span>
              </div>

              {/* Gross Profit Subtotal */}
              <div className="-mx-5 px-5 py-3 bg-slate-50/90 flex items-center justify-between gap-4">
                <div>
                  <span className="font-semibold text-slate-900">
                    {lang === 'te' ? 'స్థూల లాభం' : 'Gross Profit'}
                  </span>
                  <span className="ml-2 text-xs text-slate-500 font-mono-num">
                    {statement.grossMarginPct}% {lang === 'te' ? 'మార్జిన్' : 'margin'}
                  </span>
                </div>
                <span className="font-mono-num tabular-nums font-bold text-slate-900">
                  {formatCurrency(statement.grossProfit)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 pl-3">
                  {lang === 'te' ? 'తగ్గింపు: నిర్వహణ ఖర్చులు' : 'Less: Operating Expenses'}
                </span>
                <span className="font-mono-num tabular-nums text-rose-600">
                  − {formatCurrency(statement.totalOperatingExpenses)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 pl-3">
                  {lang === 'te' ? 'కూడిక: ఇతర ఆదాయం' : 'Plus: Other Income'}
                </span>
                <span className="font-mono-num tabular-nums text-emerald-700">
                  + {formatCurrency(statement.totalOtherIncome)}
                </span>
              </div>
            </div>
          </div>

          {/* Net Profit / Loss Summary & Stock Valuation Footer */}
          <div>
            <div
              className={`px-5 py-3.5 border-t flex items-center justify-between gap-4 ${
                statement.netProfit >= 0
                  ? 'bg-teal-50/80 border-teal-200'
                  : 'bg-rose-50/80 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {statement.netProfit >= 0 ? (
                  <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
                ) : (
                  <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <div>
                  <div
                    className={`text-sm font-bold ${
                      statement.netProfit >= 0 ? 'text-teal-950' : 'text-rose-950'
                    }`}
                  >
                    {statement.netProfit >= 0
                      ? lang === 'te'
                        ? 'నికర లాభం'
                        : 'Net Profit'
                      : lang === 'te'
                        ? 'నికర నష్టం'
                        : 'Net Loss'}
                  </div>
                  <div
                    className={`text-xs font-mono-num ${
                      statement.netProfit >= 0 ? 'text-teal-700' : 'text-rose-700'
                    }`}
                  >
                    {lang === 'te' ? 'నికర మార్జిన్' : 'Net margin'} {statement.netMarginPct}%
                  </div>
                </div>
              </div>
              <div
                className={`font-mono-num tabular-nums text-lg sm:text-xl font-bold tracking-tight ${
                  statement.netProfit >= 0 ? 'text-teal-800' : 'text-rose-700'
                }`}
              >
                {statement.netProfit > 0 ? '+' : ''}
                {formatCurrency(statement.netProfit)}
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-200/80 border-t border-slate-200/80 bg-slate-50/60 text-xs">
              <div className="px-5 py-3">
                <div className="text-slate-500">
                  {lang === 'te' ? 'స్టాక్ విలువ (కొనుగోలు)' : 'Closing Stock (Cost)'}
                </div>
                <div className="mt-0.5 font-mono-num tabular-nums text-sm font-bold text-slate-900">
                  {formatCurrency(statement.stockValuationCost)}
                </div>
              </div>
              <div className="px-5 py-3">
                <div className="text-slate-500">
                  {lang === 'te' ? 'స్టాక్ విలువ (రిటైల్)' : 'Closing Stock (Retail)'}
                </div>
                <div className="mt-0.5 font-mono-num tabular-nums text-sm font-bold text-emerald-700">
                  {formatCurrency(statement.stockValuationSelling)}
                </div>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Category Sales vs Gross Profit Chart (6 cols or full-width visual analytics) */}
        {showCategoryChart && (
        <div
          className={`${
            section === 'all' ? 'xl:col-span-6 ' : 'space-y-5 '
          }bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col`}
        >
          <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {lang === 'te'
                  ? section === 'category_chart'
                    ? 'వర్గాల వారీ అమ్మకాలు vs స్థూల లాభ మార్జిన్ (%)'
                    : 'వర్గాల వారీ అమ్మకాలు vs స్థూల లాభం'
                  : section === 'category_chart'
                    ? 'Category Sales vs Gross Profit Margin'
                    : 'Category Sales vs Gross Profit'}
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'te'
                  ? section === 'category_chart'
                    ? 'నికర అమ్మకాలు (₹), స్థూల లాభం (₹) మరియు స్థూల లాభ మార్జిన్ (%) పోలిక'
                    : 'నికర అమ్మకాలు (GST మినహా) మరియు బ్యాచ్ లాభ పోలిక'
                  : section === 'category_chart'
                    ? 'Net taxable sales (₹) and gross profit (₹) compared against gross margin (%)'
                    : 'Taxable revenue compared with gross profit by product category'}
              </p>
            </div>
            {section === 'category_chart' && (
              <span className="text-xs text-slate-600 font-mono-num bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1">
                {formatDateShort(startISO)} – {formatDateShort(endISO)} · {scopedSales.length}{' '}
                {lang === 'te' ? 'బిల్లులు' : 'invoices'}
              </span>
            )}
          </div>

          {section === 'category_chart' && profitBreakdowns.categories.length > 0 && (() => {
            const totalCatSales = round2(
              profitBreakdowns.categories.reduce((acc, c) => acc + c.netSales, 0)
            );
            const totalCatCogs = round2(
              profitBreakdowns.categories.reduce((acc, c) => acc + c.cogs, 0)
            );
            const totalCatProfit = round2(
              profitBreakdowns.categories.reduce((acc, c) => acc + c.profit, 0)
            );
            const overallCatMargin =
              totalCatSales > 0 ? round2((totalCatProfit / totalCatSales) * 100) : 0;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 finance-card-stagger">
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 summary-card-hover">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {lang === 'te' ? 'మొత్తం నికర అమ్మకాలు' : 'Category Net Sales'}
                  </p>
                  <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                    <AnimatedNumber value={totalCatSales} format={formatCurrency} />
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    {profitBreakdowns.categories.length}{' '}
                    {profitBreakdowns.categories.length === 1 ? 'category' : 'categories'}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 summary-card-hover">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                    {lang === 'te' ? 'మొత్తం స్థూల లాభం' : 'Total Gross Profit'}
                  </p>
                  <p
                    className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
                      totalCatProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                  >
                    <AnimatedNumber value={totalCatProfit} format={formatCurrency} />
                  </p>
                  <p className="text-[11px] text-slate-600 font-mono-num">
                    {lang === 'te' ? 'బ్యాచ్ ఖర్చు' : 'COGS'} {formatCurrency(totalCatCogs)}
                  </p>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 summary-card-hover">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-800">
                    {lang === 'te' ? 'సగటు స్థూల మార్జిన్' : 'Overall Gross Margin'}
                  </p>
                  <p
                    className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
                      overallCatMargin >= 0 ? 'text-indigo-800' : 'text-rose-700'
                    }`}
                  >
                    <AnimatedNumber
                      value={overallCatMargin}
                      format={(v) => `${round2(v)}%`}
                    />
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {lang === 'te' ? 'బ్యాచ్ COGS ఆధారితం' : 'Based on batch COGS'}
                  </p>
                </div>
              </div>
            );
          })()}

          {profitBreakdowns.categories.length === 0 ? (
            <div
              className={`flex-1 ${
                section === 'category_chart' ? 'min-h-[340px]' : 'min-h-[280px]'
              } flex flex-col items-center justify-center text-center px-4`}
            >
              <p className="text-sm font-semibold text-slate-700">
                {lang === 'te' ? 'ఈ కాలంలో అమ్మకాల డేటా లేదు' : 'No sales data in this period'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'te'
                  ? 'వేరే కాలాన్ని ఎంచుకోండి లేదా అమ్మకపు బిల్లులు నమోదు చేయండి.'
                  : 'Select a different period or create invoices to compare category profitability.'}
              </p>
            </div>
          ) : (
            <div className={`${section === 'category_chart' ? 'h-[360px]' : 'h-[290px]'} w-full chart-card-enter`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={profitBreakdowns.categories}
                  margin={
                    section === 'category_chart'
                      ? { top: 12, right: 12, left: -4, bottom: 14 }
                      : { top: 8, right: 10, left: -8, bottom: 10 }
                  }
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={-10}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis
                    yAxisId="amount"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactINR}
                  />
                  {section === 'category_chart' && (
                    <YAxis
                      yAxisId="margin"
                      orientation="right"
                      tick={{ fontSize: 11, fill: '#4F46E5' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `${Math.round(v)}%`}
                      domain={[
                        (dataMin: number) => Math.min(0, Math.floor(dataMin / 10) * 10),
                        (dataMax: number) => Math.max(40, Math.ceil(dataMax / 10) * 10),
                      ]}
                    />
                  )}
                  <ReferenceLine yAxisId="amount" y={0} stroke="#CBD5E1" />
                  <Tooltip
                    cursor={{ fill: 'rgba(15, 118, 110, 0.06)', radius: 6 }}
                    wrapperStyle={{ zIndex: 30, outline: 'none' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        label: string;
                        qty: number;
                        netSales: number;
                        cogs: number;
                        profit: number;
                        marginPct: number;
                      };
                      if (!row) return null;
                      return (
                        <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 border-t-[3px] border-t-emerald-600 rounded-xl shadow-xl p-3 text-xs min-w-[225px]">
                          <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100 flex items-center justify-between gap-2">
                            <span>{row.label}</span>
                            <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-mono-num">
                              {row.qty.toLocaleString()} {row.qty === 1 ? 'unit' : 'units'}
                            </span>
                          </div>
                          <div className="space-y-1.5 font-mono-num tabular-nums">
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                <span className="w-2 h-2 rounded-full bg-slate-700 shrink-0" />
                                Net Sales
                              </span>
                              <span className="font-semibold text-slate-900">
                                {formatCurrency(row.netSales)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                Batch COGS
                              </span>
                              <span className="font-semibold text-amber-700">
                                {formatCurrency(row.cogs)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-100">
                              <span className="inline-flex items-center gap-1.5 text-slate-700 font-sans font-medium">
                                <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                                Gross Profit
                              </span>
                              <span
                                className={`font-bold ${
                                  row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {formatCurrency(row.profit)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                                Gross Margin
                              </span>
                              <span
                                className={`font-bold px-1.5 py-0.5 rounded-md text-[11px] ${
                                  row.marginPct >= 0
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'bg-rose-50 text-rose-600'
                                }`}
                              >
                                {row.marginPct}%
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                  />
                  <Bar
                    yAxisId="amount"
                    dataKey="netSales"
                    name={lang === 'te' ? 'నికర అమ్మకాలు (₹)' : 'Net Sales (₹)'}
                    fill="#334155"
                    radius={[5, 5, 0, 0]}
                    barSize={section === 'category_chart' ? 24 : 18}
                    isAnimationActive={true}
                    animationBegin={60}
                    animationDuration={750}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#1E293B', stroke: '#0F172A', strokeWidth: 1 }}
                  />
                  <Bar
                    yAxisId="amount"
                    dataKey="profit"
                    name={lang === 'te' ? 'స్థూల లాభం (₹)' : 'Gross Profit (₹)'}
                    fill="#059669"
                    radius={[5, 5, 0, 0]}
                    barSize={section === 'category_chart' ? 24 : 18}
                    isAnimationActive={true}
                    animationBegin={160}
                    animationDuration={750}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#047857', stroke: '#065F46', strokeWidth: 1 }}
                  />
                  {section === 'category_chart' && (
                    <Bar
                      yAxisId="margin"
                      dataKey="marginPct"
                      name={lang === 'te' ? 'స్థూల మార్జిన్ (%)' : 'Gross Margin (%)'}
                      fill="#4F46E5"
                      radius={[5, 5, 0, 0]}
                      barSize={24}
                      isAnimationActive={true}
                      animationBegin={260}
                      animationDuration={750}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#4338CA', stroke: '#3730A3', strokeWidth: 1 }}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {section === 'category_chart' && profitBreakdowns.categories.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200/90">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5">
                      {lang === 'te' ? 'వర్గం' : 'Category'}
                    </th>
                    <th className="text-right px-4 py-2.5">
                      {lang === 'te' ? 'యూనిట్లు' : 'Units'}
                    </th>
                    <th className="text-right px-4 py-2.5">
                      {lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales'}
                    </th>
                    <th className="text-right px-4 py-2.5">
                      {lang === 'te' ? 'COGS' : 'Batch COGS'}
                    </th>
                    <th className="text-right px-4 py-2.5">
                      {lang === 'te' ? 'స్థూల లాభం' : 'Gross Profit'}
                    </th>
                    <th className="text-right px-4 py-2.5">
                      {lang === 'te' ? 'మార్జిన్ %' : 'Gross Margin %'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {profitBreakdowns.categories.map((row) => {
                    const barWidth = Math.max(0, Math.min(100, Math.abs(row.marginPct)));
                    return (
                      <tr key={row.label} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num tabular-nums text-slate-600">
                          {row.qty.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatCurrency(row.netSales)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num tabular-nums text-amber-700 whitespace-nowrap">
                          {formatCurrency(row.cogs)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold whitespace-nowrap ${
                            row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <span className="hidden sm:block w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <span
                                className={`block h-full rounded-full ${
                                  row.marginPct >= 0 ? 'bg-indigo-600' : 'bg-rose-500'
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </span>
                            <span
                              className={`font-mono-num tabular-nums font-bold w-12 text-right ${
                                row.marginPct >= 0 ? 'text-indigo-700' : 'text-rose-600'
                              }`}
                            >
                              {row.marginPct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Profitability Breakdowns & Operating Expenses Ledger */}
      {showStatement && (
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100/90 border border-slate-200/70 rounded-lg p-0.5 self-start">
            {detailOptions.map((item) => {
              const active = detailTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setDetailTab(item.id);
                    setSearchQuery('');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {item.label}{' '}
                  <span className={`font-mono-num ml-1 ${active ? 'text-white/90' : 'text-slate-500'}`}>
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {detailTab !== 'expenses' && (
            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'te'
                    ? 'వెతకండి...'
                    : `Filter ${detailTab === 'category' ? 'categories' : `${detailTab}s`}...`
                }
                className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Product / Category / Employee Profitability Table */}
        {detailTab !== 'expenses' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3">
                    {detailTab === 'product'
                      ? lang === 'te'
                        ? 'మందు పేరు'
                        : 'Product'
                      : detailTab === 'category'
                        ? lang === 'te'
                          ? 'వర్గం'
                          : 'Category'
                        : lang === 'te'
                          ? 'సిబ్బంది'
                          : 'Staff Member'}
                  </th>
                  <th className="text-right px-3 py-3">
                    {detailTab === 'employee'
                      ? lang === 'te'
                        ? 'బిల్లులు'
                        : 'Bills'
                      : lang === 'te'
                        ? 'యూనిట్లు'
                        : 'Units'}
                  </th>
                  <th className="text-right px-3 py-3">
                    {lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales'}
                  </th>
                  <th className="text-right px-3 py-3">
                    {lang === 'te' ? 'ఖర్చు (COGS)' : 'COGS'}
                  </th>
                  <th className="text-right px-3 py-3">
                    {lang === 'te' ? 'స్థూల లాభం' : 'Gross Profit'}
                  </th>
                  <th className="text-right px-5 py-3 w-36">
                    {lang === 'te' ? 'మార్జిన్' : 'Margin'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeProfitRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-600">
                      {searchQuery
                        ? lang === 'te'
                          ? 'సరిపోయే ఫలితాలు లేవు.'
                          : 'No matching records found.'
                        : lang === 'te'
                          ? 'ఈ కాలంలో అమ్మకాల డేటా లేదు.'
                          : 'No sales recorded in this period.'}
                    </td>
                  </tr>
                ) : (
                  activeProfitRows.map((row) => {
                    const margin =
                      row.netSales > 0 ? round2((row.profit / row.netSales) * 100) : 0;
                    const countVal = 'qty' in row ? row.qty : row.invoices;
                    return (
                      <tr
                        key={row.label}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-5 py-3 font-medium text-slate-900">{row.label}</td>
                        <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-600">
                          {countVal.toLocaleString()}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-900">
                          {formatCurrency(row.netSales)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-600">
                          {formatCurrency(row.cogs)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono-num tabular-nums font-semibold ${
                            row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden sm:block w-14 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  margin >= 0 ? 'bg-emerald-600' : 'bg-rose-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, Math.abs(margin)))}%` }}
                              />
                            </div>
                            <span className="text-xs font-mono-num tabular-nums text-slate-700 w-12 text-right">
                              {margin}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {activeProfitRows.length > 0 && (
                <tfoot className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                  <tr>
                    <td className="px-5 py-3">
                      {lang === 'te' ? 'మొత్తం' : 'Total'}{' '}
                      <span className="font-normal text-slate-500 font-mono-num">
                        ({activeProfitRows.length})
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num tabular-nums">
                      {profitTableTotals.count.toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num tabular-nums">
                      {formatCurrency(profitTableTotals.netSales)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-600">
                      {formatCurrency(profitTableTotals.cogs)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono-num tabular-nums font-bold ${
                        profitTableTotals.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(profitTableTotals.profit)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num tabular-nums text-slate-700">
                      {profitTableTotals.netSales > 0
                        ? `${round2((profitTableTotals.profit / profitTableTotals.netSales) * 100)}%`
                        : '—'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ) : (
          /* Operating Expenses & Other Income Ledger */
          <div className="p-4 sm:p-5 space-y-5">
            <form
              onSubmit={handleAddEntry}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 bg-slate-50/90 border border-slate-200/80 rounded-xl p-3.5 items-end"
            >
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'రకం' : 'Type'}
                </label>
                <select
                  value={entryType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'expense' | 'other_income';
                    setEntryType(nextType);
                    setExpCategory(
                      nextType === 'expense' ? 'Shop Rent' : 'Veterinary Consultation Fee'
                    );
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  <option value="expense">Expense</option>
                  <option value="other_income">Other Income</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'తేదీ' : 'Date'}
                </label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono-num text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'వర్గం' : 'Category'}
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  {entryType === 'expense' ? (
                    <>
                      <option>Shop Rent</option>
                      <option>Staff Salaries</option>
                      <option>Electricity & Utilities</option>
                      <option>Transport & Delivery</option>
                      <option>Clinic Supplies</option>
                      <option>Maintenance & Misc</option>
                    </>
                  ) : (
                    <>
                      <option>Veterinary Consultation Fee</option>
                      <option>Vaccination Service Fee</option>
                      <option>Supplier Scheme / Rebate</option>
                      <option>Other Income</option>
                    </>
                  )}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'వివరాలు' : 'Notes'}
                </label>
                <input
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Optional description"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'విధానం' : 'Mode'}
                </label>
                <select
                  value={expPayMode}
                  onChange={(e) =>
                    setExpPayMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer')
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  {lang === 'te' ? 'మొత్తం (₹)' : 'Amount (₹)'}
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={expAmt}
                  onChange={(e) => setExpAmt(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'te' ? 'జోడించు' : 'Add'}</span>
                </button>
              </div>
            </form>

            <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5">Date</th>
                    <th className="text-left px-3 py-2.5">Type</th>
                    <th className="text-left px-3 py-2.5">Category</th>
                    <th className="text-left px-3 py-2.5">Description</th>
                    <th className="text-left px-3 py-2.5">Mode</th>
                    <th className="text-right px-3 py-2.5">Amount</th>
                    <th className="text-right px-4 py-2.5 w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-600">
                        {lang === 'te'
                          ? 'ఈ కాలంలో ఖర్చులు లేదా ఇతర ఆదాయం నమోదు కాలేదు.'
                          : 'No operating expenses or other income recorded in this period.'}
                      </td>
                    </tr>
                  ) : (
                    scopedExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-2.5 text-xs font-mono-num text-slate-600 whitespace-nowrap">
                          {formatDateShort(e.date)}
                        </td>
                        <td className="px-3 py-2.5 text-xs font-semibold">
                          <span
                            className={
                              e.entryType === 'expense' ? 'text-rose-600' : 'text-emerald-700'
                            }
                          >
                            {e.entryType === 'expense' ? 'Expense' : 'Income'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{e.category}</td>
                        <td className="px-3 py-2.5 text-slate-600">{e.description}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-500">{e.paymentMode}</td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono-num tabular-nums font-semibold ${
                            e.entryType === 'expense' ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {e.entryType === 'expense' ? '− ' : '+ '}
                          {formatCurrency(e.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => shop && operator && deleteExpenseEntry(shop, operator, e)}
                            aria-label="Delete entry"
                            className="p-1 text-slate-500 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
