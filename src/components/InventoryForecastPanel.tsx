import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CalendarRange,
  Download,
  Loader2,
  Minus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  AppTab,
  InventoryBatch,
  Language,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
  SalesInvoice,
  SalesReturn,
} from '../types';
import { daysUntilExpiry, formatCurrency, round2, todayISO } from '../utils/calculations';
import { exportToCSV } from '../utils/exportUtils';

interface ProductVelocityMetric {
  product: Product;
  nearExpiryUnits: number;
  soldLast7d: number;
  soldLast30d: number;
  soldPrior30d: number;
  soldLast90d: number;
  soldTotal: number;
  invoiceCount30d: number;
  avgDailyVelocity: number;
  trendPercent: number;
}

interface ForecastRecommendation {
  productId: string;
  productName: string;
  velocityTier: 'high' | 'medium' | 'steady';
  trendDirection: 'rising' | 'stable' | 'declining';
  projectedDemandUnits: number;
  estimatedDaysOfCover: number;
  suggestedReorderQty: number;
  urgency: 'critical' | 'soon' | 'plan';
  rationale: string;
}

interface ForecastPayload {
  executiveSummary: string;
  seasonalNote: string;
  recommendations: ForecastRecommendation[];
}

interface Props {
  shopName: string;
  products: Product[];
  batches: InventoryBatch[];
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  isAdmin: boolean;
  lang: Language;
  onNavigate: (tab: AppTab) => void;
}

function normalizeUrgency(val: string): 'critical' | 'soon' | 'plan' {
  const v = (val || '').toLowerCase();
  if (v === 'critical') return 'critical';
  if (v === 'soon') return 'soon';
  return 'plan';
}

function normalizeVelocity(val: string): 'high' | 'medium' | 'steady' {
  const v = (val || '').toLowerCase();
  if (v === 'high') return 'high';
  if (v === 'medium') return 'medium';
  return 'steady';
}

function normalizeTrend(val: string): 'rising' | 'stable' | 'declining' {
  const v = (val || '').toLowerCase();
  if (v === 'rising') return 'rising';
  if (v === 'declining') return 'declining';
  return 'stable';
}

export function InventoryForecastPanel({
  shopName,
  products,
  batches,
  sales,
  salesReturns,
  isAdmin,
  lang,
  onNavigate,
}: Props) {
  const [horizonDays, setHorizonDays] = useState<14 | 30 | 60>(30);
  const [leadTimeDays, setLeadTimeDays] = useState<3 | 7 | 14>(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [forecast, setForecast] = useState<ForecastPayload | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [lastHorizon, setLastHorizon] = useState<number>(30);

  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  // Compute real historical sales velocity per active product (net of sales returns)
  const velocityMetrics = useMemo<ProductVelocityMetric[]>(() => {
    const nowMs = Date.now();
    const DAY_MS = 86_400_000;

    // Determine effective observation span (at least 7 days, max 30 days for daily rate)
    let earliestSaleMs = nowMs;
    for (const s of sales) {
      const ms = Date.parse(s.invoiceDate);
      if (!Number.isNaN(ms) && ms < earliestSaleMs) earliestSaleMs = ms;
    }
    const observedSpanDays = Math.min(30, Math.max(7, Math.ceil((nowMs - earliestSaleMs) / DAY_MS)));

    const statsMap = new Map<
      string,
      {
        sold7: number;
        sold30: number;
        soldPrior30: number;
        sold90: number;
        soldTotal: number;
        invoices30: Set<string>;
      }
    >();

    const ensure = (pid: string) => {
      let entry = statsMap.get(pid);
      if (!entry) {
        entry = {
          sold7: 0,
          sold30: 0,
          soldPrior30: 0,
          sold90: 0,
          soldTotal: 0,
          invoices30: new Set<string>(),
        };
        statsMap.set(pid, entry);
      }
      return entry;
    };

    for (const inv of sales) {
      const ms = Date.parse(inv.invoiceDate);
      const ageDays = Number.isNaN(ms) ? 0 : (nowMs - ms) / DAY_MS;
      for (const line of inv.items) {
        const units = (line.qty || 0) + (line.freeQty || 0);
        if (units <= 0) continue;
        const st = ensure(line.productId);
        st.soldTotal += units;
        if (ageDays <= 90) st.sold90 += units;
        if (ageDays <= 30) {
          st.sold30 += units;
          st.invoices30.add(inv.id);
        } else if (ageDays <= 60) {
          st.soldPrior30 += units;
        }
        if (ageDays <= 7) st.sold7 += units;
      }
    }

    // Subtract returned quantities so velocity reflects net actual demand
    for (const ret of salesReturns) {
      const ms = Date.parse(ret.returnDate);
      const ageDays = Number.isNaN(ms) ? 0 : (nowMs - ms) / DAY_MS;
      for (const line of ret.items) {
        const st = statsMap.get(line.productId);
        if (!st) continue;
        const rq = line.returnQty || 0;
        st.soldTotal = Math.max(0, st.soldTotal - rq);
        if (ageDays <= 90) st.sold90 = Math.max(0, st.sold90 - rq);
        if (ageDays <= 30) st.sold30 = Math.max(0, st.sold30 - rq);
        else if (ageDays <= 60) st.soldPrior30 = Math.max(0, st.soldPrior30 - rq);
        if (ageDays <= 7) st.sold7 = Math.max(0, st.sold7 - rq);
      }
    }

    // Near-expiry units (expiring within 60 days — unsafe as long-term buffer)
    const nearExpiryMap = new Map<string, number>();
    for (const b of batches) {
      if (b.quantity <= 0) continue;
      if (daysUntilExpiry(b.expiryDate) <= 60) {
        nearExpiryMap.set(b.productId, (nearExpiryMap.get(b.productId) || 0) + b.quantity);
      }
    }

    return products
      .filter((p) => p.active)
      .map((product) => {
        const st = statsMap.get(product.id);
        const soldLast7d = st?.sold7 || 0;
        const soldLast30d = st?.sold30 || 0;
        const soldPrior30d = st?.soldPrior30 || 0;
        const soldLast90d = st?.sold90 || 0;
        const soldTotal = st?.soldTotal || 0;
        const invoiceCount30d = st?.invoices30.size || 0;

        const avgDailyVelocity =
          soldLast30d > 0
            ? round2(soldLast30d / observedSpanDays)
            : soldLast90d > 0
            ? round2(soldLast90d / 90)
            : 0;

        let trendPercent = 0;
        if (soldPrior30d > 0) {
          trendPercent = Math.round(((soldLast30d - soldPrior30d) / soldPrior30d) * 100);
        } else if (soldLast7d > 0 && soldLast30d > 0) {
          const weeklyAvg = soldLast30d / 4.28;
          trendPercent = weeklyAvg > 0 ? Math.round(((soldLast7d - weeklyAvg) / weeklyAvg) * 100) : 0;
        }

        return {
          product,
          nearExpiryUnits: nearExpiryMap.get(product.id) || 0,
          soldLast7d,
          soldLast30d,
          soldPrior30d,
          soldLast90d,
          soldTotal,
          invoiceCount30d,
          avgDailyVelocity,
          trendPercent,
        };
      })
      .sort((a, b) => {
        // Prioritize highest 30d velocity, then low-stock deficit
        const scoreA = a.soldLast30d * 3 + a.soldLast90d + (a.product.totalStock < a.product.minStockLevel ? 20 : 0);
        const scoreB = b.soldLast30d * 3 + b.soldLast90d + (b.product.totalStock < b.product.minStockLevel ? 20 : 0);
        return scoreB - scoreA;
      });
  }, [products, batches, sales, salesReturns]);

  const productLookup = useMemo(
    () => new Map(velocityMetrics.map((m) => [m.product.id, m])),
    [velocityMetrics]
  );

  const handleRunForecast = async () => {
    if (velocityMetrics.length === 0) return;
    setLoading(true);
    setError('');

    try {
      const payloadProducts = velocityMetrics.slice(0, 35).map((m) => ({
        productId: m.product.id,
        name: m.product.name,
        category: categoryLabel(m.product.category),
        medicineType: m.product.medicineType,
        manufacturer: m.product.manufacturer,
        packSize: m.product.packSize,
        unit: m.product.unit,
        currentStock: m.product.totalStock,
        minStockLevel: m.product.minStockLevel,
        nearExpiryUnits: m.nearExpiryUnits,
        soldLast7d: m.soldLast7d,
        soldLast30d: m.soldLast30d,
        soldLast90d: m.soldLast90d,
        soldTotal: m.soldTotal,
        invoiceCount30d: m.invoiceCount30d,
        avgDailyVelocity: m.avgDailyVelocity,
        trendPercent: m.trendPercent,
      }));

      const res = await fetch('/api/forecast/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName,
          today: todayISO(),
          horizonDays,
          leadTimeDays,
          language: lang,
          totalInvoicesAnalyzed: sales.length,
          products: payloadProducts,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        generatedAt?: string;
        horizonDays?: number;
        forecast?: ForecastPayload;
      };

      if (!res.ok || !data.ok || !data.forecast) {
        throw new Error(data.error || 'Failed to generate AI inventory forecast.');
      }

      const validRecommendations = (data.forecast.recommendations || [])
        .filter((r) => r && r.productId && productLookup.has(r.productId))
        .map((r) => ({
          ...r,
          urgency: normalizeUrgency(r.urgency),
          velocityTier: normalizeVelocity(r.velocityTier),
          trendDirection: normalizeTrend(r.trendDirection),
          projectedDemandUnits: Math.max(0, Math.round(Number(r.projectedDemandUnits) || 0)),
          estimatedDaysOfCover: Math.max(0, Math.round(Number(r.estimatedDaysOfCover) || 0)),
          suggestedReorderQty: Math.max(0, Math.round(Number(r.suggestedReorderQty) || 0)),
        }));

      setForecast({
        executiveSummary: data.forecast.executiveSummary || '',
        seasonalNote: data.forecast.seasonalNote || '',
        recommendations: validRecommendations,
      });
      setGeneratedAt(data.generatedAt || new Date().toISOString());
      setLastHorizon(data.horizonDays || horizonDays);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI forecast service.');
    } finally {
      setLoading(false);
    }
  };

  const totalSuggestedUnits = useMemo(
    () =>
      forecast
        ? forecast.recommendations.reduce((sum, r) => sum + r.suggestedReorderQty, 0)
        : 0,
    [forecast]
  );

  const totalEstimatedReorderCost = useMemo(() => {
    if (!forecast || !isAdmin) return 0;
    return round2(
      forecast.recommendations.reduce((sum, r) => {
        const meta = productLookup.get(r.productId);
        return sum + r.suggestedReorderQty * (meta?.product.purchaseRate || 0);
      }, 0)
    );
  }, [forecast, isAdmin, productLookup]);

  const handleExportForecastCSV = () => {
    if (!forecast || forecast.recommendations.length === 0) return;
    const headers = [
      'Product Name',
      'Category',
      'Manufacturer',
      'Pack Size',
      'Urgency',
      'Velocity Tier',
      'Trend',
      'Current Stock',
      'Min Stock Level',
      'Sold Last 30d',
      `Projected Demand (${lastHorizon}d)`,
      'Est. Days of Cover',
      'Suggested Reorder Qty',
      ...(isAdmin ? ['Est. Purchase Cost (INR)'] : []),
      'AI Rationale',
    ];
    const rows = forecast.recommendations.map((r) => {
      const meta = productLookup.get(r.productId);
      const estCost = round2(r.suggestedReorderQty * (meta?.product.purchaseRate || 0));
      return {
        'Product Name': meta?.product.name || r.productName,
        Category: meta ? categoryLabel(meta.product.category) : '',
        Manufacturer: meta?.product.manufacturer || '',
        'Pack Size': meta?.product.packSize || '',
        Urgency: r.urgency.toUpperCase(),
        'Velocity Tier': r.velocityTier,
        Trend: r.trendDirection,
        'Current Stock': meta?.product.totalStock ?? 0,
        'Min Stock Level': meta?.product.minStockLevel ?? 0,
        'Sold Last 30d': meta?.soldLast30d ?? 0,
        [`Projected Demand (${lastHorizon}d)`]: r.projectedDemandUnits,
        'Est. Days of Cover': r.estimatedDaysOfCover,
        'Suggested Reorder Qty': r.suggestedReorderQty,
        ...(isAdmin ? { 'Est. Purchase Cost (INR)': estCost.toFixed(2) } : {}),
        'AI Rationale': r.rationale,
      };
    });
    exportToCSV(rows, `SK_Vet_AI_Reorder_Forecast_${todayISO()}`, headers);
  };

  const topFastMovers = useMemo(() => velocityMetrics.slice(0, 6), [velocityMetrics]);

  return (
    <section className="bg-white border border-purple-200/90 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-purple-100 bg-purple-50/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-purple-700 text-white flex items-center justify-center shrink-0">
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                {lang === 'te' ? 'AI ఇన్వెంటరీ డిమాండ్ అంచనా' : 'AI Inventory Forecasting'}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-purple-800 bg-purple-100 border border-purple-200 rounded-md whitespace-nowrap">
                <Sparkles className="w-3 h-3 shrink-0" />
                {lang === 'te' ? 'అమ్మకాల ధోరణి విశ్లేషణ' : 'Sales Velocity AI'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'te'
                ? 'గత అమ్మకాల వేగం, స్టాక్ కవర్ మరియు గడువు ఆధారంగా అధిక-వేగ మందులకు రీఆర్డర్ పరిమాణాలను సూచిస్తుంది'
                : `Analyzes ${sales.length} historical invoices across ${velocityMetrics.length} active veterinary products to recommend smart reorder quantities`}
            </p>
          </div>
        </div>

        {/* Forecast Parameters + Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
            <CalendarRange className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <label htmlFor="forecast-horizon" className="text-slate-500 font-medium">
              {lang === 'te' ? 'వ్యవధి:' : 'Horizon:'}
            </label>
            <select
              id="forecast-horizon"
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value) as 14 | 30 | 60)}
              className="font-mono-num font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value={14}>14d</option>
              <option value={30}>30d</option>
              <option value={60}>60d</option>
            </select>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
            <label htmlFor="forecast-lead" className="text-slate-500 font-medium">
              {lang === 'te' ? 'లీడ్ టైమ్:' : 'Lead:'}
            </label>
            <select
              id="forecast-lead"
              value={leadTimeDays}
              onChange={(e) => setLeadTimeDays(Number(e.target.value) as 3 | 7 | 14)}
              className="font-mono-num font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value={3}>3d</option>
              <option value={7}>7d</option>
              <option value={14}>14d</option>
            </select>
          </div>

          <button
            type="button"
            disabled={loading || velocityMetrics.length === 0}
            onClick={() => void handleRunForecast()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                {lang === 'te' ? 'విశ్లేషిస్తోంది...' : 'Analyzing Trends...'}
              </>
            ) : forecast ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                {lang === 'te' ? 'మళ్ళీ అంచనా వేయండి' : 'Refresh Forecast'}
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {lang === 'te' ? 'AI అంచనా రూపొందించు' : 'Generate AI Forecast'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRunForecast()}
            className="px-2.5 py-1 font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Body */}
      <div className="p-5 space-y-4">
        {velocityMetrics.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            {lang === 'te'
              ? 'ఇన్వెంటరీ అంచనా కోసం ముందుగా ఉత్పత్తులను మరియు అమ్మకాలను జోడించండి.'
              : 'Add products and record sales invoices to enable AI demand forecasting.'}
          </div>
        ) : !forecast ? (
          /* Pre-Forecast Live High-Velocity Snapshot */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-purple-700" />
                {lang === 'te'
                  ? 'ప్రస్తుత టాప్-మూవింగ్ వెటర్నరీ ఉత్పత్తులు (గత 30 రోజులు)'
                  : 'Top High-Velocity Products Detected (Last 30 Days)'}
              </p>
              <span className="text-[11px] text-slate-500">
                {lang === 'te'
                  ? 'వివరణాత్మక రీఆర్డర్ సూచనల కోసం పైన "AI అంచనా రూపొందించు" క్లిక్ చేయండి'
                  : 'Click "Generate AI Forecast" above for tailored reorder quantities & seasonality notes'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {topFastMovers.map((m) => {
                const isLow = m.product.totalStock < m.product.minStockLevel;
                return (
                  <div
                    key={m.product.id}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      isLow ? 'bg-red-50/40 border-red-200' : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{m.product.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {categoryLabel(m.product.category)}
                      </p>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <p className="font-bold text-purple-800">
                        {m.soldLast30d} sold/30d
                      </p>
                      <p className={`text-[11px] ${isLow ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                        Stock: {m.product.totalStock} · {m.avgDailyVelocity}/day
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* AI Forecast Results */
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-8 p-3.5 rounded-lg bg-purple-50/60 border border-purple-200/80 space-y-1.5">
                <p className="text-xs font-semibold text-purple-950 leading-relaxed">
                  {forecast.executiveSummary}
                </p>
                {forecast.seasonalNote && (
                  <p className="text-xs text-purple-800/90">
                    <span className="font-semibold">
                      {lang === 'te' ? 'సీజనల్ గమనిక:' : 'Seasonal Outlook:'}
                    </span>{' '}
                    {forecast.seasonalNote}
                  </p>
                )}
              </div>

              <div className="lg:col-span-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    {lang === 'te' ? 'మొత్తం రీఆర్డర్ యూనిట్లు' : 'Total Suggested Reorder'}
                  </span>
                  <span className="font-mono-num text-base font-bold text-purple-800">
                    +{totalSuggestedUnits} units
                  </span>
                </div>
                {isAdmin && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {lang === 'te' ? 'అంచనా కొనుగోలు ఖర్చు' : 'Est. Restock Budget'}
                    </span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatCurrency(totalEstimatedReorderCost)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleExportForecastCSV}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3 h-3 shrink-0" />
                    {lang === 'te' ? 'CSV డౌన్‌లోడ్' : 'Export Reorder CSV'}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onNavigate('purchases')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-purple-700 hover:bg-purple-800 rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3 shrink-0" />
                      {lang === 'te' ? 'కొనుగోలు తెరవండి' : 'Open Purchases'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Recommendations Table */}
            {forecast.recommendations.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                {lang === 'te'
                  ? 'ప్రస్తుతం తక్షణ రీఆర్డర్ అవసరమైన ఉత్పత్తులు ఏవీ లేవు.'
                  : 'Current stock levels comfortably cover projected demand for the selected horizon.'}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-3.5 py-2.5 font-semibold">Product &amp; AI Rationale</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Velocity / Trend</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Stock / Cover</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lastHorizon}d Demand</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Suggested Reorder</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Urgency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {forecast.recommendations.map((rec) => {
                      const meta = productLookup.get(rec.productId);
                      const estCost = round2(
                        rec.suggestedReorderQty * (meta?.product.purchaseRate || 0)
                      );
                      return (
                        <tr key={rec.productId} className="hover:bg-purple-50/25 align-top">
                          <td className="px-3.5 py-3 max-w-md">
                            <p className="font-semibold text-slate-900">
                              {meta?.product.name || rec.productName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {meta ? `${meta.product.manufacturer} · ${categoryLabel(meta.product.category)}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-700 mt-1 leading-snug">
                              {rec.rationale}
                            </p>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="flex flex-col gap-1 items-start">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 text-[11px] font-semibold rounded border uppercase ${
                                  rec.velocityTier === 'high'
                                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                                    : rec.velocityTier === 'medium'
                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {rec.velocityTier} velocity
                              </span>
                              <span
                                className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                                  rec.trendDirection === 'rising'
                                    ? 'text-emerald-700'
                                    : rec.trendDirection === 'declining'
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                                }`}
                              >
                                {rec.trendDirection === 'rising' && <ArrowUpRight className="w-3 h-3" />}
                                {rec.trendDirection === 'declining' && <ArrowDownRight className="w-3 h-3" />}
                                {rec.trendDirection === 'stable' && <Minus className="w-3 h-3" />}
                                {rec.trendDirection}
                                {meta ? ` (${meta.soldLast30d}/30d)` : ''}
                              </span>
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap">
                            <p className="font-semibold text-slate-900">
                              {meta?.product.totalStock ?? 0} {meta?.product.unit || 'units'}
                            </p>
                            <p
                              className={`text-[11px] font-semibold ${
                                rec.estimatedDaysOfCover <= leadTimeDays
                                  ? 'text-red-700'
                                  : rec.estimatedDaysOfCover <= 14
                                  ? 'text-orange-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              ~{rec.estimatedDaysOfCover}d cover
                            </p>
                          </td>

                          <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-800 whitespace-nowrap">
                            {rec.projectedDemandUnits}
                          </td>

                          <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                              +{rec.suggestedReorderQty}
                            </span>
                            {isAdmin && rec.suggestedReorderQty > 0 && (
                              <p className="text-[11px] text-purple-800 mt-0.5">
                                {formatCurrency(estCost)}
                              </p>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            {rec.urgency === 'critical' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 rounded-md">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Critical
                              </span>
                            )}
                            {rec.urgency === 'soon' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-orange-800 bg-orange-50 border border-orange-200 rounded-md">
                                <ArrowRight className="w-3 h-3 shrink-0" />
                                Reorder Soon
                              </span>
                            )}
                            {rec.urgency === 'plan' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-md">
                                Plan Ahead
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {generatedAt && (
              <p className="text-[11px] text-slate-500 text-right font-mono-num">
                Forecast generated at{' '}
                {new Date(generatedAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                · {lastHorizon}d horizon · {leadTimeDays}d supplier lead time
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
