import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PieSectorShapeProps } from 'recharts';
import {
  ArrowUpRight,
  CreditCard,
  Layers,
  Package,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  AppTab,
  ExpenseEntry,
  InventoryBatch,
  Language,
  PRODUCT_CATEGORIES,
  Product,
  PurchaseInvoice,
  SalesInvoice,
  SalesReturn,
} from '../types';
import {
  daysUntilExpiry,
  formatCurrency,
  round2,
  todayISO,
} from '../utils/calculations';
import { InventoryFilterPayload } from './InventoryView';
import { StockValueCategoryPieChart } from './StockValueCategoryPieChart';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
  getTimelineDisplayLabel,
  resolveTimelineDates,
} from './FinancialTimelineControl';

export type GraphViewMode = 'overview' | 'financials' | 'inventory';
export type TimeRange = FinancialTimeline;

interface Props {
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  expenses: ExpenseEntry[];
  products: Product[];
  batches: InventoryBatch[];
  isAdmin: boolean;
  lang: Language;
  onNavigate?: (tab: AppTab) => void;
  onOpenInventory?: (opts: InventoryFilterPayload) => void;
  onOpenProfitLoss?: () => void;
  onOpenSalesReports?: () => void;
  activeView?: GraphViewMode;
  range?: TimeRange;
  customFrom?: string;
  customTo?: string;
  onRangeChange?: (next: TimeRange) => void;
  embeddedInPanel?: boolean;
  hideKpiStrip?: boolean;
  overviewLayout?: 'both' | 'sales_profit' | 'stock_value';
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORY_SHORT_LABELS: Record<string, string> = {
  cattle_buffalo: 'Cattle / Buffalo',
  sheep_goat: 'Sheep / Goat',
  poultry: 'Poultry',
  dog_cat: 'Dog / Cat',
  pet_accessories: 'Pet Gear',
  dairy_equipment: 'Dairy Equip.',
};

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DashboardFinancialInventoryGraphs({
  sales,
  salesReturns,
  purchases,
  expenses,
  products,
  batches,
  isAdmin,
  lang,
  onNavigate,
  onOpenInventory,
  onOpenProfitLoss,
  onOpenSalesReports,
  activeView = 'overview',
  range: controlledRange,
  customFrom: controlledCustomFrom,
  customTo: controlledCustomTo,
  onRangeChange,
  embeddedInPanel = false,
  hideKpiStrip = false,
  overviewLayout = 'both',
}: Props) {
  const [internalRange, setInternalRange] = useState<TimeRange>('30d');
  const [internalCustomFrom, setInternalCustomFrom] = useState<string>(defaultCustomFromISO);
  const [internalCustomTo, setInternalCustomTo] = useState<string>(todayISO);
  const [hoveredPaymentMode, setHoveredPaymentMode] = useState<string | null>(null);
  const [hoveredHealthKey, setHoveredHealthKey] = useState<string | null>(null);
  const range = controlledRange ?? internalRange;
  const setRange = onRangeChange ?? setInternalRange;
  const customFrom = controlledCustomFrom ?? internalCustomFrom;
  const customTo = controlledCustomTo ?? internalCustomTo;

  const today = todayISO();

  // =========================================================================
  // 1. Financial Time-Series (Sales, Purchases, Expenses, Gross & Net Profit)
  // =========================================================================
  const financialAnalytics = useMemo(() => {
    const { startISO, endISO } = resolveTimelineDates(range, customFrom, customTo, today);
    const [sy, sm, sd] = startISO.split('-').map(Number);
    const [ey, em, ed] = endISO.split('-').map(Number);
    const startDate = new Date(sy, (sm || 1) - 1, sd || 1);
    const endDate = new Date(ey, (em || 1) - 1, ed || 1);
    const spanDays = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );

    type Bucket = {
      key: string;
      label: string;
      fullLabel: string;
      billedSales: number;
      netSales: number;
      cogs: number;
      purchases: number;
      expenses: number;
      otherIncome: number;
      grossProfit: number;
      netProfit: number;
      invoiceCount: number;
    };

    const buckets: Bucket[] = [];
    const bucketMap = new Map<string, Bucket>();

    const isDaily =
      range === '1d' ||
      range === '7d' ||
      range === '30d' ||
      (range === 'custom' && spanDays <= 45);

    if (isDaily) {
      for (let i = 0; i < spanDays; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const key = toIsoDate(d);
        const label =
          spanDays === 1
            ? range === '1d'
              ? lang === 'te'
                ? 'ఈరోజు'
                : 'Today'
              : `${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`
            : spanDays <= 7
              ? `${DAY_SHORT[d.getDay()]} ${d.getDate()}`
              : `${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
        const dateStr = `${DAY_SHORT[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
        const fullLabel =
          range === '1d' ? `${lang === 'te' ? 'ఈరోజు' : 'Today'} · ${dateStr}` : dateStr;
        const b: Bucket = {
          key,
          label,
          fullLabel,
          billedSales: 0,
          netSales: 0,
          cogs: 0,
          purchases: 0,
          expenses: 0,
          otherIncome: 0,
          grossProfit: 0,
          netProfit: 0,
          invoiceCount: 0,
        };
        buckets.push(b);
        bucketMap.set(key, b);
      }
    } else {
      const monthCursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      const endMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
      while (monthCursor <= endMonth) {
        const key = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`;
        const label = `${MONTH_NAMES[monthCursor.getMonth()]} '${String(monthCursor.getFullYear()).slice(2)}`;
        const fullLabel = `${MONTH_NAMES[monthCursor.getMonth()]} ${monthCursor.getFullYear()}`;
        const b: Bucket = {
          key,
          label,
          fullLabel,
          billedSales: 0,
          netSales: 0,
          cogs: 0,
          purchases: 0,
          expenses: 0,
          otherIncome: 0,
          grossProfit: 0,
          netProfit: 0,
          invoiceCount: 0,
        };
        buckets.push(b);
        bucketMap.set(key, b);
        monthCursor.setMonth(monthCursor.getMonth() + 1);
      }
    }

    const sliceKey = (iso: string) => (isDaily ? iso.slice(0, 10) : iso.slice(0, 7));
    const inRange = (iso: string) => {
      const d = iso.slice(0, 10);
      return d >= startISO && d <= endISO;
    };

    const paymentTotals: Record<string, number> = {
      Cash: 0,
      UPI: 0,
      Credit: 0,
      Split: 0,
    };

    for (const s of sales) {
      if (!inRange(s.invoiceDate)) continue;
      const b = bucketMap.get(sliceKey(s.invoiceDate));
      if (!b) continue;
      b.billedSales = round2(b.billedSales + (s.grandTotal || 0));
      b.netSales = round2(b.netSales + (s.taxableTotal || 0));
      b.cogs = round2(b.cogs + (s.totalCogs || 0));
      b.invoiceCount += 1;

      const mode = s.paymentMode || 'Cash';
      paymentTotals[mode] = round2((paymentTotals[mode] || 0) + (s.grandTotal || 0));
    }

    for (const r of salesReturns) {
      if (!inRange(r.returnDate)) continue;
      const b = bucketMap.get(sliceKey(r.returnDate));
      if (!b) continue;
      b.billedSales = round2(Math.max(0, b.billedSales - (r.totalRefund || 0)));
      b.netSales = round2(Math.max(0, b.netSales - (r.taxableReturn || 0)));
      b.cogs = round2(Math.max(0, b.cogs - (r.cogsReversed || 0)));
    }

    for (const p of purchases) {
      const dateStr = p.invoiceDate || p.entryDate || '';
      if (!inRange(dateStr)) continue;
      const b = bucketMap.get(sliceKey(dateStr));
      if (!b) continue;
      b.purchases = round2(b.purchases + (p.grandTotal || 0));
    }

    for (const e of expenses) {
      if (!inRange(e.date)) continue;
      const b = bucketMap.get(sliceKey(e.date));
      if (!b) continue;
      if (e.entryType === 'expense') {
        b.expenses = round2(b.expenses + (e.amount || 0));
      } else {
        b.otherIncome = round2(b.otherIncome + (e.amount || 0));
      }
    }

    let totalBilledSales = 0;
    let totalNetSales = 0;
    let totalCogs = 0;
    let totalPurchases = 0;
    let totalExpenses = 0;
    let totalOtherIncome = 0;
    let totalInvoices = 0;

    for (const b of buckets) {
      b.grossProfit = round2(b.netSales - b.cogs);
      b.netProfit = round2(b.grossProfit - b.expenses + b.otherIncome);
      totalBilledSales = round2(totalBilledSales + b.billedSales);
      totalNetSales = round2(totalNetSales + b.netSales);
      totalCogs = round2(totalCogs + b.cogs);
      totalPurchases = round2(totalPurchases + b.purchases);
      totalExpenses = round2(totalExpenses + b.expenses);
      totalOtherIncome = round2(totalOtherIncome + b.otherIncome);
      totalInvoices += b.invoiceCount;
    }

    const totalGrossProfit = round2(totalNetSales - totalCogs);
    const totalNetProfit = round2(totalGrossProfit - totalExpenses + totalOtherIncome);
    const grossMarginPct = totalNetSales > 0 ? round2((totalGrossProfit / totalNetSales) * 100) : 0;
    const netMarginPct = totalNetSales > 0 ? round2((totalNetProfit / totalNetSales) * 100) : 0;

    const paymentSeries = [
      { mode: 'Cash', amount: paymentTotals.Cash, color: '#059669', swatchClass: 'bg-emerald-600' },
      { mode: 'UPI', amount: paymentTotals.UPI, color: '#4F46E5', swatchClass: 'bg-indigo-600' },
      { mode: 'Credit', amount: paymentTotals.Credit, color: '#E11D48', swatchClass: 'bg-rose-600' },
      { mode: 'Split', amount: paymentTotals.Split, color: '#D97706', swatchClass: 'bg-amber-600' },
    ].filter((row) => row.amount > 0);

    return {
      buckets,
      totalBilledSales,
      totalNetSales,
      totalCogs,
      totalPurchases,
      totalExpenses,
      totalGrossProfit,
      totalNetProfit,
      grossMarginPct,
      netMarginPct,
      totalInvoices,
      paymentSeries,
    };
  }, [sales, salesReturns, purchases, expenses, range, customFrom, customTo, today, lang]);

  // =========================================================================
  // 2. Inventory Valuation by Category & Stock Health Breakdown
  // =========================================================================
  const inventoryAnalytics = useMemo(() => {
    const activeProducts = products.filter((p) => p.active);
    const productById = new Map<string, Product>();
    for (const p of activeProducts) {
      productById.set(p.id, p);
    }

    const qtyByProduct = new Map<string, number>();
    const hasNearExpiryByProduct = new Set<string>();

    const catMap = new Map<
      string,
      {
        categoryId: string;
        label: string;
        costValue: number;
        retailValue: number;
        projectedMargin: number;
        units: number;
        productCount: number;
      }
    >();

    for (const cat of PRODUCT_CATEGORIES) {
      catMap.set(cat.id, {
        categoryId: cat.id,
        label: CATEGORY_SHORT_LABELS[cat.id] || cat.en,
        costValue: 0,
        retailValue: 0,
        projectedMargin: 0,
        units: 0,
        productCount: 0,
      });
    }

    for (const p of activeProducts) {
      const entry = catMap.get(p.category);
      if (entry) entry.productCount += 1;
    }

    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let nearExpiryBatchesCount = 0;
    let expiredBatchesCount = 0;

    for (const b of batches) {
      const qty = Math.max(0, b.quantity || 0);
      if (qty <= 0) continue;

      const prod = productById.get(b.productId);
      const costVal = qty * (b.purchaseRate || 0);
      const retailVal = qty * (b.sellingPrice || prod?.sellingPrice || 0);

      totalUnits += qty;
      totalCostValue = round2(totalCostValue + costVal);
      totalRetailValue = round2(totalRetailValue + retailVal);

      qtyByProduct.set(b.productId, (qtyByProduct.get(b.productId) || 0) + qty);

      const daysLeft = daysUntilExpiry(b.expiryDate);
      if (daysLeft < 0) {
        expiredBatchesCount += 1;
        hasNearExpiryByProduct.add(b.productId);
      } else if (daysLeft <= 90) {
        nearExpiryBatchesCount += 1;
        hasNearExpiryByProduct.add(b.productId);
      }

      const catKey = prod?.category || 'cattle_buffalo';
      const catEntry = catMap.get(catKey);
      if (catEntry) {
        catEntry.costValue = round2(catEntry.costValue + costVal);
        catEntry.retailValue = round2(catEntry.retailValue + retailVal);
        catEntry.projectedMargin = round2(catEntry.retailValue - catEntry.costValue);
        catEntry.units += qty;
      }
    }

    let healthyCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let nearExpiryOnlyCount = 0;

    for (const p of activeProducts) {
      const qty = qtyByProduct.get(p.id) || 0;
      const minLvl = p.minStockLevel ?? 5;
      if (qty <= 0) {
        outOfStockCount += 1;
      } else if (qty <= minLvl) {
        lowStockCount += 1;
      } else if (hasNearExpiryByProduct.has(p.id)) {
        nearExpiryOnlyCount += 1;
      } else {
        healthyCount += 1;
      }
    }

    const categorySeries = Array.from(catMap.values()).filter(
      (c) => c.productCount > 0 || c.units > 0 || c.costValue > 0
    );

    const healthSeries = [
      { key: 'healthy', name: 'Healthy Stock', value: healthyCount, color: '#059669', swatchClass: 'bg-emerald-600' },
      { key: 'low', name: 'Low Stock', value: lowStockCount, color: '#D97706', swatchClass: 'bg-amber-600' },
      { key: 'expiry', name: 'Near Expiry (≤90d)', value: nearExpiryOnlyCount, color: '#EA580C', swatchClass: 'bg-orange-600' },
      { key: 'out', name: 'Out of Stock', value: outOfStockCount, color: '#E11D48', swatchClass: 'bg-rose-600' },
    ].filter((s) => s.value > 0);

    const projectedStockMargin = round2(totalRetailValue - totalCostValue);

    return {
      categorySeries,
      healthSeries,
      totalProducts: activeProducts.length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      projectedStockMargin,
      healthyCount,
      lowStockCount,
      outOfStockCount,
      nearExpiryBatchesCount,
      expiredBatchesCount,
    };
  }, [products, batches]);

  const activeRangeLabel = getTimelineDisplayLabel(range, lang);

  const hasFinancialData = financialAnalytics.buckets.some(
    (b) => b.billedSales > 0 || b.purchases > 0 || b.expenses > 0
  );

  const WrapperTag = embeddedInPanel ? 'div' : 'section';

  return (
    <WrapperTag
      aria-label={lang === 'te' ? 'ఆర్థిక విశ్లేషణ' : 'Financial Analytics'}
      className={
        embeddedInPanel
          ? 'space-y-5'
          : 'bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-5 shadow-xs'
      }
    >
      {/* Standalone timeframe bar (only rendered if used outside MergedProfitLossPanel) */}
      {!embeddedInPanel && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h3 className="font-display text-base font-bold text-slate-900">
            {lang === 'te' ? 'ఆర్థిక నివేదికలు' : 'Financial Overview'}
          </h3>
          <FinancialTimelineControl
            value={range}
            onChange={setRange}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setInternalCustomFrom}
            onCustomToChange={setInternalCustomTo}
            lang={lang}
          />
        </div>
      )}

      {/* Executive 4-Column Metric Strip (Hairline Divided, Zero Loud Gradients) */}
      {!hideKpiStrip && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200/80 border border-slate-200/90 rounded-xl overflow-hidden">
        {/* Metric 1: Billed Sales */}
        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'మొత్తం అమ్మకాలు' : 'Billed Sales'}
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatCurrency(financialAnalytics.totalBilledSales)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {financialAnalytics.totalInvoices} {lang === 'te' ? 'బిల్లులు' : 'bills'} · {activeRangeLabel}
          </div>
        </div>

        {/* Metric 2: Net Profit / Margin (Admin) or Purchases (Staff) */}
        {isAdmin ? (
          <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {lang === 'te' ? 'నికర లాభం' : 'Net Profit'}
              </span>
              <Wallet
                className={`w-4 h-4 shrink-0 ${
                  financialAnalytics.totalNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              />
            </div>
            <div
              className={`mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight ${
                financialAnalytics.totalNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {formatCurrency(financialAnalytics.totalNetProfit)}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
              {lang === 'te' ? 'స్థూల' : 'Gross'} {financialAnalytics.grossMarginPct}% ·{' '}
              {lang === 'te' ? 'నికర' : 'Net'} {financialAnalytics.netMarginPct}%
            </div>
          </div>
        ) : (
          <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {lang === 'te' ? 'కొనుగోళ్లు' : 'Purchases'}
              </span>
              <CreditCard className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {formatCurrency(financialAnalytics.totalPurchases)}
            </div>
            <div className="mt-1.5 text-xs text-slate-500">
              {activeRangeLabel} · {lang === 'te' ? 'స్టాక్ ఇన్‌వర్డ్' : 'Stock inward'}
            </div>
          </div>
        )}

        {/* Metric 3: Stock Cost Valuation */}
        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'స్టాక్ కొనుగోలు విలువ' : 'Stock Valuation (Cost)'}
            </span>
            <Layers className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatCurrency(inventoryAnalytics.totalCostValue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {inventoryAnalytics.totalUnits.toLocaleString()} {lang === 'te' ? 'యూనిట్లు' : 'units'} ·{' '}
            {inventoryAnalytics.totalProducts} SKUs
          </div>
        </div>

        {/* Metric 4: Stock Retail Value & Margin */}
        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'స్టాక్ రిటైల్ విలువ' : 'Stock Retail Value'}
            </span>
            <Package className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatCurrency(inventoryAnalytics.totalRetailValue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {lang === 'te' ? 'అంచనా మార్జిన్' : 'Est. margin'}{' '}
            <span className="text-emerald-700 font-semibold">
              +{formatCompactINR(inventoryAnalytics.projectedStockMargin)}
            </span>
          </div>
        </div>
      </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: OVERVIEW (Balanced 2-Chart Side-by-Side Row)                  */}
      {/* ===================================================================== */}
      {activeView === 'overview' && (
        <div
          className={
            overviewLayout === 'both'
              ? 'grid grid-cols-1 xl:grid-cols-12 gap-5 finance-card-stagger'
              : 'w-full'
          }
        >
          {/* Primary Chart: Sales, Purchases & Profit Trend (7 cols or full-width) */}
          {(overviewLayout === 'both' || overviewLayout === 'sales_profit') && (
          <div
            className={`${
              overviewLayout === 'both' ? 'xl:col-span-7 ' : ''
            }bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col`}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te'
                    ? `అమ్మకాలు vs కొనుగోళ్లు & లాభం (${activeRangeLabel})`
                    : `Sales, Purchases & Profit (${activeRangeLabel})`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAdmin
                    ? lang === 'te'
                      ? 'నెట్ అమ్మకాలు, కొనుగోళ్లు, మరియు నికర లాభ ధోరణి'
                      : 'Billed revenue vs stock inward and net profit trajectory'
                    : lang === 'te'
                      ? 'రోజువారీ/నెలవారీ అమ్మకాలు మరియు కొనుగోళ్ల పోలిక'
                      : 'Billed revenue compared against stock purchases'}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {onOpenSalesReports && (
                  <button
                    type="button"
                    onClick={onOpenSalesReports}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>{lang === 'te' ? 'అమ్మకాలు' : 'Sales'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {isAdmin && onOpenProfitLoss && (
                  <button
                    type="button"
                    onClick={onOpenProfitLoss}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>{lang === 'te' ? 'పూర్తి P&L' : 'Full P&L'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {hasFinancialData ? (
              <div className="h-[270px] w-full chart-card-enter">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={financialAnalytics.buckets}
                    margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="finOverviewSalesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      interval={range === '30d' ? 4 : 0}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatCompactINR}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 118, 110, 0.06)', radius: 6 }}
                      wrapperStyle={{ zIndex: 30, outline: 'none' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload;
                        if (!row) return null;
                        const netMargin =
                          row.billedSales > 0
                            ? round2((row.netProfit / row.billedSales) * 100)
                            : 0;
                        return (
                          <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 border-t-[3px] border-t-emerald-600 rounded-xl shadow-xl p-3 text-xs min-w-[220px]">
                            <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100 flex items-center justify-between gap-2">
                              <span>{row.fullLabel}</span>
                              <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-mono-num">
                                {row.invoiceCount} {row.invoiceCount === 1 ? 'bill' : 'bills'}
                              </span>
                            </div>
                            <div className="space-y-1.5 font-mono-num tabular-nums">
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                                  Billed Sales
                                </span>
                                <span className="font-semibold text-emerald-700">
                                  {formatCurrency(row.billedSales)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                  Purchases
                                </span>
                                <span className="font-semibold text-amber-700">
                                  {formatCurrency(row.purchases)}
                                </span>
                              </div>
                              {isAdmin && (
                                <>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                                      Gross Profit
                                    </span>
                                    <span className="font-semibold text-slate-800">
                                      {formatCurrency(row.grossProfit)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                                      Expenses
                                    </span>
                                    <span className="font-semibold text-rose-600">
                                      {formatCurrency(row.expenses)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4 pt-1.5 mt-1 border-t border-slate-100">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                                      Net Profit
                                    </span>
                                    <span
                                      className={`font-bold ${
                                        row.netProfit >= 0 ? 'text-indigo-700' : 'text-rose-600'
                                      }`}
                                    >
                                      {formatCurrency(row.netProfit)}
                                    </span>
                                  </div>
                                  {row.billedSales > 0 && (
                                    <div className="flex items-center justify-between gap-4 text-[11px]">
                                      <span className="text-slate-500 font-sans">Net Margin</span>
                                      <span
                                        className={`font-semibold px-1.5 py-0.5 rounded-md ${
                                          netMargin >= 0
                                            ? 'bg-indigo-50 text-indigo-700'
                                            : 'bg-rose-50 text-rose-600'
                                        }`}
                                      >
                                        {netMargin}%
                                      </span>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: '11px', paddingTop: '8px', color: '#475569' }}
                    />
                    <ReferenceLine y={0} stroke="#CBD5E1" />
                    <Area
                      type="monotone"
                      dataKey="billedSales"
                      name="Billed Sales"
                      stroke="#059669"
                      strokeWidth={2.2}
                      fill="url(#finOverviewSalesFill)"
                      activeDot={{ r: 5, fill: '#059669', stroke: '#FFFFFF', strokeWidth: 2 }}
                      isAnimationActive={true}
                      animationBegin={40}
                      animationDuration={820}
                      animationEasing="ease-out"
                    />
                    <Bar
                      dataKey="purchases"
                      name="Purchases"
                      fill="#F59E0B"
                      fillOpacity={0.82}
                      radius={[5, 5, 0, 0]}
                      barSize={range === '30d' ? 6 : range === '1d' ? 36 : 16}
                      isAnimationActive={true}
                      animationBegin={140}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#D97706', fillOpacity: 1 }}
                    />
                    {isAdmin && (
                      <Line
                        type="monotone"
                        dataKey="netProfit"
                        name="Net Profit"
                        stroke="#4F46E5"
                        strokeWidth={2.2}
                        dot={range !== '30d' ? { r: 3, fill: '#4F46E5', strokeWidth: 0 } : false}
                        activeDot={{ r: 5.5, fill: '#4F46E5', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={true}
                        animationBegin={240}
                        animationDuration={860}
                        animationEasing="ease-out"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[270px] flex flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {lang === 'te'
                    ? 'ఈ కాలంలో ఆర్థిక లావాదేవీలు లేవు'
                    : 'No financial activity in this period'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  {lang === 'te'
                    ? 'అమ్మకాల బిల్లులు లేదా కొనుగోలు ఇన్వాయిస్‌లు నమోదు చేసిన తర్వాత గ్రాఫ్ కనిపిస్తుంది.'
                    : 'Create a sales bill or record a purchase invoice to populate this chart.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate?.('billing')}
                  className="mt-3 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap transition-colors"
                >
                  {lang === 'te' ? 'కొత్త బిల్లు సృష్టించండి' : 'New Sales Bill'}
                </button>
              </div>
            )}
          </div>
          )}

          {/* Secondary Chart: Stock Value by Category Pie Chart (5 cols or full-width) */}
          {(overviewLayout === 'both' || overviewLayout === 'stock_value') && (
          <div className={overviewLayout === 'both' ? 'xl:col-span-5 flex flex-col' : 'w-full'}>
            <StockValueCategoryPieChart
              products={products}
              batches={batches}
              isAdmin={isAdmin}
              lang={lang}
              compact={overviewLayout === 'both'}
              onOpenInventory={() =>
                onOpenInventory
                  ? onOpenInventory({ tab: 'stock_value', categoryFilter: 'all' })
                  : onNavigate?.('inventory')
              }
            />
          </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: SALES & PROFIT DEEP DIVE                                      */}
      {/* ===================================================================== */}
      {activeView === 'financials' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 finance-card-stagger">
          {/* Revenue, Costs & Profit Deep-Dive Chart (8 cols) */}
          <div className="xl:col-span-8 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te'
                    ? `ఆదాయం, ఖర్చులు & లాభం (${activeRangeLabel})`
                    : `Revenue, Costs & Profit Breakdown (${activeRangeLabel})`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te'
                    ? 'బిల్లు అమ్మకాలు, కొనుగోళ్లు, నిర్వహణ ఖర్చులు మరియు నికర లాభం'
                    : 'Billed sales, stock purchases, operating expenses, and net profit over time'}
                </p>
              </div>
              {isAdmin && onOpenProfitLoss && (
                <button
                  type="button"
                  onClick={onOpenProfitLoss}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>{lang === 'te' ? 'P&L నివేదిక' : 'Open P&L Statement'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {hasFinancialData ? (
              <div className="h-[310px] w-full chart-card-enter">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={financialAnalytics.buckets}
                    margin={{ top: 8, right: 10, left: -6, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      interval={range === '30d' ? 4 : 0}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatCompactINR}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 118, 110, 0.06)', radius: 6 }}
                      wrapperStyle={{ zIndex: 30, outline: 'none' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload;
                        if (!row) return null;
                        const netMargin =
                          row.billedSales > 0
                            ? round2((row.netProfit / row.billedSales) * 100)
                            : 0;
                        return (
                          <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 border-t-[3px] border-t-emerald-600 rounded-xl shadow-xl p-3 text-xs min-w-[225px]">
                            <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100 flex items-center justify-between gap-2">
                              <span>{row.fullLabel}</span>
                              <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-mono-num">
                                {row.invoiceCount} {row.invoiceCount === 1 ? 'bill' : 'bills'}
                              </span>
                            </div>
                            <div className="space-y-1.5 font-mono-num tabular-nums">
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                                  Billed Sales
                                </span>
                                <span className="font-semibold text-emerald-700">
                                  {formatCurrency(row.billedSales)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                  Purchases
                                </span>
                                <span className="font-semibold text-amber-700">
                                  {formatCurrency(row.purchases)}
                                </span>
                              </div>
                              {isAdmin && (
                                <>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                                      Batch COGS
                                    </span>
                                    <span className="font-semibold text-slate-700">
                                      {formatCurrency(row.cogs)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                                      Expenses
                                    </span>
                                    <span className="font-semibold text-rose-600">
                                      {formatCurrency(row.expenses)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-slate-800 shrink-0" />
                                      Gross Profit
                                    </span>
                                    <span className="font-semibold text-slate-900">
                                      {formatCurrency(row.grossProfit)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4 pt-1.5 mt-1 border-t border-slate-100">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 font-sans">
                                      <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                                      Net Profit
                                    </span>
                                    <span
                                      className={`font-bold ${
                                        row.netProfit >= 0 ? 'text-indigo-700' : 'text-rose-600'
                                      }`}
                                    >
                                      {formatCurrency(row.netProfit)}
                                    </span>
                                  </div>
                                  {row.billedSales > 0 && (
                                    <div className="flex items-center justify-between gap-4 text-[11px]">
                                      <span className="text-slate-500 font-sans">Net Margin</span>
                                      <span
                                        className={`font-semibold px-1.5 py-0.5 rounded-md ${
                                          netMargin >= 0
                                            ? 'bg-indigo-50 text-indigo-700'
                                            : 'bg-rose-50 text-rose-600'
                                        }`}
                                      >
                                        {netMargin}%
                                      </span>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                    />
                    <ReferenceLine y={0} stroke="#CBD5E1" />
                    <Bar
                      dataKey="billedSales"
                      name="Sales"
                      fill="#059669"
                      radius={[5, 5, 0, 0]}
                      barSize={range === '30d' ? 6 : range === '1d' ? 32 : 16}
                      isAnimationActive={true}
                      animationBegin={40}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#047857' }}
                    />
                    <Bar
                      dataKey="purchases"
                      name="Purchases"
                      fill="#F59E0B"
                      radius={[5, 5, 0, 0]}
                      barSize={range === '30d' ? 6 : range === '1d' ? 32 : 16}
                      isAnimationActive={true}
                      animationBegin={130}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#D97706' }}
                    />
                    {isAdmin && (
                      <Bar
                        dataKey="expenses"
                        name="Expenses"
                        fill="#E11D48"
                        radius={[5, 5, 0, 0]}
                        barSize={range === '30d' ? 6 : range === '1d' ? 32 : 16}
                        isAnimationActive={true}
                        animationBegin={220}
                        animationDuration={720}
                        animationEasing="ease-out"
                        activeBar={{ fill: '#BE123C' }}
                      />
                    )}
                    {isAdmin && (
                      <Line
                        type="monotone"
                        dataKey="grossProfit"
                        name="Gross Profit"
                        stroke="#0F172A"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                        dot={false}
                        activeDot={{ r: 4.5, fill: '#0F172A', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={true}
                        animationBegin={280}
                        animationDuration={850}
                        animationEasing="ease-out"
                      />
                    )}
                    {isAdmin && (
                      <Line
                        type="monotone"
                        dataKey="netProfit"
                        name="Net Profit"
                        stroke="#4F46E5"
                        strokeWidth={2.4}
                        dot={range !== '30d' ? { r: 3.5, fill: '#4F46E5', strokeWidth: 0 } : false}
                        activeDot={{ r: 5.5, fill: '#4F46E5', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={true}
                        animationBegin={340}
                        animationDuration={900}
                        animationEasing="ease-out"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[310px] flex flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {lang === 'te' ? 'ఆర్థిక డేటా లేదు' : 'No financial transactions in this window'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'te'
                    ? 'కొత్త అమ్మకం లేదా కొనుగోలు నమోదు చేయండి.'
                    : 'Record sales or purchase entries to populate the chart.'}
                </p>
              </div>
            )}
          </div>

          {/* Payment Mode Mix (4 cols) */}
          <div className="xl:col-span-4 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {lang === 'te' ? 'చెల్లింపు విధానాల విభజన' : 'Payment Mode Split'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cash · UPI · Credit · Split ({activeRangeLabel})
              </p>
            </div>

            {financialAnalytics.paymentSeries.length > 0 ? (() => {
              const paymentTotal = financialAnalytics.paymentSeries.reduce(
                (s, x) => s + x.amount,
                0
              );
              const hoveredPayment = hoveredPaymentMode
                ? financialAnalytics.paymentSeries.find((r) => r.mode === hoveredPaymentMode) || null
                : null;
              const hoveredPaymentPct =
                hoveredPayment && paymentTotal > 0
                  ? Math.round((hoveredPayment.amount / paymentTotal) * 100)
                  : 0;

              return (
              <>
                <div className="relative h-[205px] w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={financialAnalytics.paymentSeries}
                        dataKey="amount"
                        nameKey="mode"
                        innerRadius={56}
                        outerRadius={80}
                        paddingAngle={3}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        isAnimationActive={true}
                        animationBegin={100}
                        animationDuration={820}
                        animationEasing="ease-out"
                        onMouseLeave={() => setHoveredPaymentMode(null)}
                        shape={(props: PieSectorShapeProps) => {
                          const row = financialAnalytics.paymentSeries[props.index];
                          const isHovered =
                            Boolean(props.isActive) ||
                            (hoveredPaymentMode !== null && row?.mode === hoveredPaymentMode);
                          const isDimmed = hoveredPaymentMode !== null && !isHovered;
                          const baseOuter = Number(props.outerRadius) || 0;
                          const baseInner = Number(props.innerRadius) || 0;
                          return (
                            <g
                              className="pie-slice-smooth cursor-pointer"
                              style={{ opacity: isDimmed ? 0.42 : 1 }}
                              onMouseEnter={() => {
                                if (row) setHoveredPaymentMode(row.mode);
                              }}
                              onMouseLeave={() => setHoveredPaymentMode(null)}
                            >
                              {isHovered && (
                                <Sector
                                  cx={props.cx}
                                  cy={props.cy}
                                  innerRadius={baseOuter + 3}
                                  outerRadius={baseOuter + 6}
                                  startAngle={props.startAngle}
                                  endAngle={props.endAngle}
                                  fill={props.fill}
                                  opacity={0.22}
                                />
                              )}
                              <Sector
                                cx={props.cx}
                                cy={props.cy}
                                innerRadius={isHovered ? Math.max(0, baseInner - 2) : baseInner}
                                outerRadius={isHovered ? baseOuter + 5 : baseOuter}
                                startAngle={props.startAngle}
                                endAngle={props.endAngle}
                                fill={props.fill}
                                stroke="#FFFFFF"
                                strokeWidth={2}
                                cornerRadius={3}
                              />
                            </g>
                          );
                        }}
                      >
                        {financialAnalytics.paymentSeries.map((entry) => (
                          <Cell key={entry.mode} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        wrapperStyle={{ zIndex: 30, outline: 'none' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0]?.payload;
                          if (!row) return null;
                          const pct =
                            paymentTotal > 0 ? Math.round((row.amount / paymentTotal) * 100) : 0;
                          return (
                            <div
                              className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xl p-3 text-xs min-w-[180px]"
                              style={{ borderTop: `3px solid ${row.color}` }}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                  <span className={`w-2.5 h-2.5 rounded-full ${row.swatchClass}`} />
                                  {row.mode}
                                </span>
                                <span
                                  className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md"
                                  style={{ backgroundColor: `${row.color}1A`, color: row.color }}
                                >
                                  {pct}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
                                <span className="text-slate-500 font-sans">Amount</span>
                                <span className="font-bold text-slate-900">
                                  {formatCurrency(row.amount)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-1 font-mono-num">
                                of {formatCurrency(paymentTotal)} total
                              </div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* Center Callout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-wide transition-colors duration-200"
                      style={{ color: hoveredPayment ? hoveredPayment.color : '#64748B' }}
                    >
                      {hoveredPayment ? hoveredPayment.mode : lang === 'te' ? 'మొత్తం' : 'Total'}
                    </span>
                    <span className="font-mono-num tabular-nums text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                      {formatCompactINR(hoveredPayment ? hoveredPayment.amount : paymentTotal)}
                    </span>
                    {hoveredPayment && (
                      <span className="text-[10.5px] font-mono-num text-slate-500">
                        {hoveredPaymentPct}%
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="divide-y divide-slate-100 border-t border-slate-100"
                  onMouseLeave={() => setHoveredPaymentMode(null)}
                >
                  {financialAnalytics.paymentSeries.map((row) => {
                    const pct = paymentTotal > 0 ? Math.round((row.amount / paymentTotal) * 100) : 0;
                    const isRowHovered = hoveredPaymentMode === row.mode;
                    return (
                      <div
                        key={row.mode}
                        onMouseEnter={() => setHoveredPaymentMode(row.mode)}
                        className={`flex items-center justify-between text-xs py-2.5 px-1.5 -mx-1.5 rounded-lg transition-all duration-150 ${
                          isRowHovered ? 'bg-slate-50 shadow-2xs' : ''
                        } ${hoveredPaymentMode !== null && !isRowHovered ? 'opacity-60' : 'opacity-100'}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform duration-150 ${row.swatchClass} ${
                              isRowHovered ? 'scale-125' : ''
                            }`}
                          />
                          <span className="font-semibold text-slate-800">{row.mode}</span>
                        </div>
                        <div className="font-mono-num tabular-nums text-right">
                          <span className="font-semibold text-slate-900">
                            {formatCurrency(row.amount)}
                          </span>
                          <span className="text-slate-600 ml-2">{pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
              );
            })() : (
              <div className="h-[240px] flex items-center justify-center text-xs text-slate-600 text-center">
                {lang === 'te'
                  ? 'ఈ కాలంలో చెల్లింపుల డేటా లేదు'
                  : 'No payment data recorded in this timeframe.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: INVENTORY VALUATION & STOCK HEALTH                            */}
      {/* ===================================================================== */}
      {activeView === 'inventory' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 finance-card-stagger">
          {/* Category Stock Valuation & Projected Margin (7 cols) */}
          <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te'
                    ? 'వర్గాల వారీ స్టాక్ విలువ & లాభం'
                    : 'Category Stock Valuation & Est. Margin'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te'
                    ? 'ప్రస్తుత బ్యాచ్ స్టాక్ కొనుగోలు విలువ vs అమ్మకపు విలువ'
                    : 'Current batch inventory at purchase cost vs retail selling value'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenInventory
                    ? onOpenInventory({ tab: 'products', categoryFilter: 'all' })
                    : onNavigate?.('inventory')
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>{lang === 'te' ? 'స్టాక్ నిర్వహణ' : 'Manage Stock'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {inventoryAnalytics.categorySeries.length > 0 ? (
              <div className="h-[310px] w-full chart-card-enter">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={inventoryAnalytics.categorySeries}
                    margin={{ top: 8, right: 10, left: -6, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={-10}
                      textAnchor="end"
                      height={44}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatCompactINR}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(2, 132, 199, 0.06)', radius: 6 }}
                      wrapperStyle={{ zIndex: 30, outline: 'none' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload;
                        if (!row) return null;
                        const marginPct =
                          row.retailValue > 0
                            ? round2((row.projectedMargin / row.retailValue) * 100)
                            : 0;
                        return (
                          <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 border-t-[3px] border-t-sky-600 rounded-xl shadow-xl p-3 text-xs min-w-[220px]">
                            <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100 flex items-center justify-between gap-2">
                              <span>{row.label}</span>
                              <span className="text-[11px] font-medium text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded-md font-mono-num">
                                {marginPct}%
                              </span>
                            </div>
                            <div className="space-y-1.5 font-mono-num tabular-nums">
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0" />
                                  Purchase Cost
                                </span>
                                <span className="font-semibold text-sky-700">
                                  {formatCurrency(row.costValue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 font-sans">
                                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                                  Retail Value
                                </span>
                                <span className="font-semibold text-emerald-700">
                                  {formatCurrency(row.retailValue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                                <span className="inline-flex items-center gap-1.5 text-slate-700 font-sans font-medium">
                                  <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                                  Est. Margin
                                </span>
                                <span className="font-bold text-indigo-700">
                                  {formatCurrency(row.projectedMargin)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 pt-0.5">
                                {row.units.toLocaleString()} {row.units === 1 ? 'unit' : 'units'} · {row.productCount} {row.productCount === 1 ? 'SKU' : 'SKUs'}
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: '11px' }}
                    />
                    <Bar
                      dataKey="costValue"
                      name="Purchase Cost"
                      fill="#0284C7"
                      radius={[5, 5, 0, 0]}
                      barSize={18}
                      isAnimationActive={true}
                      animationBegin={50}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#0369A1' }}
                    />
                    <Bar
                      dataKey="retailValue"
                      name="Retail Value"
                      fill="#059669"
                      radius={[5, 5, 0, 0]}
                      barSize={18}
                      isAnimationActive={true}
                      animationBegin={140}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#047857' }}
                    />
                    <Bar
                      dataKey="projectedMargin"
                      name="Est. Margin"
                      fill="#4F46E5"
                      radius={[5, 5, 0, 0]}
                      barSize={18}
                      isAnimationActive={true}
                      animationBegin={230}
                      animationDuration={720}
                      animationEasing="ease-out"
                      activeBar={{ fill: '#4338CA' }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[310px] flex items-center justify-center text-xs text-slate-600">
                {lang === 'te' ? 'స్టాక్ వివరాలు లేవు' : 'No active inventory valuation data.'}
              </div>
            )}
          </div>

          {/* Stock Health Breakdown Donut + Clickable Drill-Down Rows (5 cols) */}
          <div className="xl:col-span-5 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {lang === 'te' ? 'స్టాక్ ఆరోగ్య స్థితి' : 'Stock Health Breakdown'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                {inventoryAnalytics.totalProducts} {lang === 'te' ? 'మందులు' : 'SKUs'} ·{' '}
                {inventoryAnalytics.nearExpiryBatchesCount}{' '}
                {lang === 'te' ? 'గడువు దగ్గర' : 'near expiry'} ·{' '}
                {inventoryAnalytics.expiredBatchesCount}{' '}
                {lang === 'te' ? 'గడువు ముగిసినవి' : 'expired'}
              </p>
            </div>

            {inventoryAnalytics.healthSeries.length > 0 ? (() => {
              const hoveredHealth = hoveredHealthKey
                ? inventoryAnalytics.healthSeries.find((h) => h.key === hoveredHealthKey) || null
                : null;
              const hoveredHealthPct =
                hoveredHealth && inventoryAnalytics.totalProducts > 0
                  ? Math.round((hoveredHealth.value / inventoryAnalytics.totalProducts) * 100)
                  : 0;

              return (
              <>
                <div className="relative h-[205px] w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={inventoryAnalytics.healthSeries}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={80}
                        paddingAngle={3}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        isAnimationActive={true}
                        animationBegin={90}
                        animationDuration={820}
                        animationEasing="ease-out"
                        onMouseLeave={() => setHoveredHealthKey(null)}
                        shape={(props: PieSectorShapeProps) => {
                          const item = inventoryAnalytics.healthSeries[props.index];
                          const isHovered =
                            Boolean(props.isActive) ||
                            (hoveredHealthKey !== null && item?.key === hoveredHealthKey);
                          const isDimmed = hoveredHealthKey !== null && !isHovered;
                          const baseOuter = Number(props.outerRadius) || 0;
                          const baseInner = Number(props.innerRadius) || 0;
                          return (
                            <g
                              className="pie-slice-smooth cursor-pointer"
                              style={{ opacity: isDimmed ? 0.42 : 1 }}
                              onMouseEnter={() => {
                                if (item) setHoveredHealthKey(item.key);
                              }}
                              onMouseLeave={() => setHoveredHealthKey(null)}
                              onClick={() => {
                                if (!item) return;
                                const targetFilter: InventoryFilterPayload =
                                  item.key === 'low' || item.key === 'out'
                                    ? { tab: 'low_stock' }
                                    : item.key === 'expiry'
                                      ? { tab: 'near_expiry' }
                                      : { tab: 'products', categoryFilter: 'all' };
                                if (onOpenInventory) onOpenInventory(targetFilter);
                                else onNavigate?.('inventory');
                              }}
                            >
                              {isHovered && (
                                <Sector
                                  cx={props.cx}
                                  cy={props.cy}
                                  innerRadius={baseOuter + 3}
                                  outerRadius={baseOuter + 6}
                                  startAngle={props.startAngle}
                                  endAngle={props.endAngle}
                                  fill={props.fill}
                                  opacity={0.22}
                                />
                              )}
                              <Sector
                                cx={props.cx}
                                cy={props.cy}
                                innerRadius={isHovered ? Math.max(0, baseInner - 2) : baseInner}
                                outerRadius={isHovered ? baseOuter + 5 : baseOuter}
                                startAngle={props.startAngle}
                                endAngle={props.endAngle}
                                fill={props.fill}
                                stroke="#FFFFFF"
                                strokeWidth={2}
                                cornerRadius={3}
                              />
                            </g>
                          );
                        }}
                      >
                        {inventoryAnalytics.healthSeries.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        wrapperStyle={{ zIndex: 30, outline: 'none' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const item = payload[0]?.payload;
                          if (!item) return null;
                          const pct =
                            inventoryAnalytics.totalProducts > 0
                              ? Math.round((item.value / inventoryAnalytics.totalProducts) * 100)
                              : 0;
                          return (
                            <div
                              className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xl p-3 text-xs min-w-[180px]"
                              style={{ borderTop: `3px solid ${item.color}` }}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                  <span className={`w-2.5 h-2.5 rounded-full ${item.swatchClass}`} />
                                  {item.name}
                                </span>
                                <span
                                  className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md"
                                  style={{ backgroundColor: `${item.color}1A`, color: item.color }}
                                >
                                  {pct}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
                                <span className="text-slate-500 font-sans">Products</span>
                                <span className="font-bold text-slate-900">
                                  {item.value} {item.value === 1 ? 'SKU' : 'SKUs'}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-sky-700 mt-1 font-medium">
                                {lang === 'te' ? 'వివరాల కోసం క్లిక్ చేయండి' : 'Click slice to inspect items'}
                              </div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* Center Callout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-wide max-w-[100px] truncate transition-colors duration-200"
                      style={{ color: hoveredHealth ? hoveredHealth.color : '#64748B' }}
                    >
                      {hoveredHealth ? hoveredHealth.name : lang === 'te' ? 'మొత్తం SKUs' : 'Total SKUs'}
                    </span>
                    <span className="font-mono-num tabular-nums text-base font-bold text-slate-900 mt-0.5">
                      {hoveredHealth ? hoveredHealth.value : inventoryAnalytics.totalProducts}
                    </span>
                    {hoveredHealth && (
                      <span className="text-[10.5px] font-mono-num text-slate-500">
                        {hoveredHealthPct}%
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="divide-y divide-slate-100 border-t border-slate-100"
                  onMouseLeave={() => setHoveredHealthKey(null)}
                >
                  {inventoryAnalytics.healthSeries.map((item) => {
                    const pct =
                      inventoryAnalytics.totalProducts > 0
                        ? Math.round((item.value / inventoryAnalytics.totalProducts) * 100)
                        : 0;
                    const isRowHovered = hoveredHealthKey === item.key;
                    const targetFilter: InventoryFilterPayload =
                      item.key === 'low' || item.key === 'out'
                        ? { tab: 'low_stock' }
                        : item.key === 'expiry'
                          ? { tab: 'near_expiry' }
                          : { tab: 'products', categoryFilter: 'all' };

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onMouseEnter={() => setHoveredHealthKey(item.key)}
                        onClick={() =>
                          onOpenInventory
                            ? onOpenInventory(targetFilter)
                            : onNavigate?.('inventory')
                        }
                        className={`w-full flex items-center justify-between text-xs py-2.5 px-1.5 -mx-1.5 rounded-lg transition-all duration-150 text-left cursor-pointer ${
                          isRowHovered ? 'bg-slate-50 shadow-2xs' : 'hover:bg-slate-50'
                        } ${hoveredHealthKey !== null && !isRowHovered ? 'opacity-60' : 'opacity-100'}`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform duration-150 ${item.swatchClass} ${
                              isRowHovered ? 'scale-125' : ''
                            }`}
                          />
                          <span className="font-semibold text-slate-800">{item.name}</span>
                        </div>
                        <div className="font-mono-num tabular-nums flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{item.value}</span>
                          <span className="text-slate-600 w-8 text-right">{pct}%</span>
                          <ArrowUpRight
                            className={`w-3.5 h-3.5 transition-all duration-150 ${
                              isRowHovered ? 'text-sky-600 translate-x-0.5 -translate-y-0.5' : 'text-slate-500'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
              );
            })() : (
              <div className="h-[240px] flex items-center justify-center text-xs text-slate-600">
                {lang === 'te' ? 'మందులు నమోదు కాలేదు' : 'No active products found.'}
              </div>
            )}
          </div>
        </div>
      )}
    </WrapperTag>
  );
}
