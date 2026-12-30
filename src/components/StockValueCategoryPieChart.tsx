import React, { useMemo, useState } from 'react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
} from 'recharts';
import type { PieSectorShapeProps } from 'recharts';
import { ArrowUpRight, Layers, Package, TrendingUp } from 'lucide-react';
import {
  InventoryBatch,
  Language,
  PRODUCT_CATEGORIES,
  Product,
} from '../types';
import { formatCurrency, round2 } from '../utils/calculations';

const CATEGORY_META: Record<
  string,
  { shortEn: string; te: string; color: string; swatchClass: string }
> = {
  cattle_buffalo: {
    shortEn: 'Cattle / Buffalo',
    te: 'పశువులు / గేదెలు',
    color: '#0284C7',
    swatchClass: 'bg-sky-600',
  },
  sheep_goat: {
    shortEn: 'Sheep / Goat',
    te: 'గొర్రెలు / మేకలు',
    color: '#059669',
    swatchClass: 'bg-emerald-600',
  },
  poultry: {
    shortEn: 'Poultry',
    te: 'కోళ్ల ఫారం',
    color: '#D97706',
    swatchClass: 'bg-amber-600',
  },
  dog_cat: {
    shortEn: 'Dog / Cat',
    te: 'కుక్కలు / పిల్లులు',
    color: '#4F46E5',
    swatchClass: 'bg-indigo-600',
  },
  pet_accessories: {
    shortEn: 'Pet Gear',
    te: 'పెట్ యాక్సెసరీస్',
    color: '#E11D48',
    swatchClass: 'bg-rose-600',
  },
  dairy_equipment: {
    shortEn: 'Dairy Equip.',
    te: 'డైరీ పరికరాలు',
    color: '#0D9488',
    swatchClass: 'bg-teal-600',
  },
};

const FALLBACK_COLORS = [
  { color: '#7C3AED', swatchClass: 'bg-violet-600' },
  { color: '#0891B2', swatchClass: 'bg-cyan-600' },
  { color: '#EA580C', swatchClass: 'bg-orange-600' },
];

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

interface StockValueCategoryPieChartProps {
  products: Product[];
  batches: InventoryBatch[];
  isAdmin: boolean;
  lang: Language;
  /** Optional click handler when a category row is clicked */
  onSelectCategory?: (categoryId: string) => void;
  /** Optional link button rendered in header (e.g. "Inventory" when embedded elsewhere) */
  onOpenInventory?: () => void;
  /** Compact mode hides the 3-card KPI strip */
  compact?: boolean;
  /** Use borderless surface when already inside another bordered card */
  embedded?: boolean;
}

export function StockValueCategoryPieChart({
  products,
  batches,
  isAdmin,
  lang,
  onSelectCategory,
  onOpenInventory,
  compact = false,
  embedded = false,
}: StockValueCategoryPieChartProps) {
  const [metric, setMetric] = useState<'cost' | 'retail'>(isAdmin ? 'cost' : 'retail');
  const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(null);
  const activeMetric: 'cost' | 'retail' = isAdmin ? metric : 'retail';

  const analytics = useMemo(() => {
    const activeProducts = products.filter((p) => p.active);
    const productById = new Map<string, Product>();
    for (const p of activeProducts) {
      productById.set(p.id, p);
    }

    const catMap = new Map<
      string,
      {
        categoryId: string;
        label: string;
        color: string;
        swatchClass: string;
        costValue: number;
        retailValue: number;
        projectedMargin: number;
        units: number;
        productCount: number;
      }
    >();

    PRODUCT_CATEGORIES.forEach((cat, idx) => {
      const meta = CATEGORY_META[cat.id];
      const fb = FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
      catMap.set(cat.id, {
        categoryId: cat.id,
        label: lang === 'te' ? (meta?.te || cat.te) : (meta?.shortEn || cat.en),
        color: meta?.color || fb.color,
        swatchClass: meta?.swatchClass || fb.swatchClass,
        costValue: 0,
        retailValue: 0,
        projectedMargin: 0,
        units: 0,
        productCount: 0,
      });
    });

    for (const p of activeProducts) {
      const entry = catMap.get(p.category);
      if (entry) entry.productCount += 1;
    }

    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;

    for (const b of batches) {
      const qty = Math.max(0, b.quantity || 0);
      if (qty <= 0) continue;

      const prod = productById.get(b.productId);
      const costVal = qty * (b.purchaseRate || 0);
      const retailVal = qty * (b.sellingPrice || prod?.sellingPrice || 0);

      totalUnits += qty;
      totalCostValue = round2(totalCostValue + costVal);
      totalRetailValue = round2(totalRetailValue + retailVal);

      const catKey = prod?.category || b.category || 'cattle_buffalo';
      const catEntry = catMap.get(catKey);
      if (catEntry) {
        catEntry.costValue = round2(catEntry.costValue + costVal);
        catEntry.retailValue = round2(catEntry.retailValue + retailVal);
        catEntry.projectedMargin = round2(catEntry.retailValue - catEntry.costValue);
        catEntry.units += qty;
      }
    }

    const allCategories = Array.from(catMap.values()).filter(
      (c) => c.productCount > 0 || c.units > 0 || c.costValue > 0 || c.retailValue > 0
    );

    const chartSeries = allCategories
      .map((c) => ({
        ...c,
        value: activeMetric === 'cost' ? c.costValue : c.retailValue,
      }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);

    const totalMetricValue = round2(
      activeMetric === 'cost' ? totalCostValue : totalRetailValue
    );

    const listSeries = chartSeries.map((row) => ({
      ...row,
      sharePct: totalMetricValue > 0 ? round2((row.value / totalMetricValue) * 100) : 0,
    }));

    const projectedStockMargin = round2(totalRetailValue - totalCostValue);
    const marginPct =
      totalRetailValue > 0 ? round2((projectedStockMargin / totalRetailValue) * 100) : 0;

    return {
      chartSeries: listSeries,
      totalProducts: activeProducts.length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      totalMetricValue,
      projectedStockMargin,
      marginPct,
      activeCategoryCount: listSeries.length,
    };
  }, [products, batches, lang, activeMetric]);

  return (
    <div
      className={
        embedded
          ? 'space-y-4 chart-card-enter'
          : 'bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 space-y-5 chart-card-enter'
      }
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            {lang === 'te' ? 'వర్గాల వారీ స్టాక్ విలువ' : 'Stock Value by Category'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeMetric === 'cost'
              ? lang === 'te'
                ? 'ప్రస్తుత బ్యాచ్ స్టాక్ కొనుగోలు విలువ విభజన (₹)'
                : 'Share of current inventory value at purchase cost'
              : lang === 'te'
                ? 'ప్రస్తుత బ్యాచ్ స్టాక్ రిటైల్ విలువ విభజన (₹)'
                : 'Share of current inventory value at retail selling price'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <div
              role="group"
              aria-label="Stock value metric"
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
            >
              <button
                type="button"
                onClick={() => setMetric('cost')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                  activeMetric === 'cost'
                    ? 'bg-white text-sky-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'te' ? 'కొనుగోలు' : 'Cost'}
              </button>
              <button
                type="button"
                onClick={() => setMetric('retail')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                  activeMetric === 'retail'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'te' ? 'రిటైల్' : 'Retail'}
              </button>
            </div>
          )}

          {onOpenInventory && (
            <button
              type="button"
              onClick={onOpenInventory}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>{lang === 'te' ? 'స్టాక్' : 'Inventory'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact 3-Card Summary Strip */}
      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {isAdmin ? (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/45 px-4 py-3 summary-card-hover">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-sky-800">
                <span>{lang === 'te' ? 'మొత్తం కొనుగోలు విలువ' : 'Stock Cost Value'}</span>
                <Layers className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              </div>
              <div className="mt-1.5 font-mono-num tabular-nums text-lg font-bold text-sky-950">
                {formatCurrency(analytics.totalCostValue)}
              </div>
              <div className="mt-0.5 text-[11px] text-sky-700 font-mono-num">
                {analytics.totalUnits.toLocaleString()} {lang === 'te' ? 'యూనిట్లు' : 'units'} · {analytics.totalProducts} SKUs
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/45 px-4 py-3 summary-card-hover">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-sky-800">
                <span>{lang === 'te' ? 'మొత్తం యూనిట్లు' : 'Total Stock Units'}</span>
                <Layers className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              </div>
              <div className="mt-1.5 font-mono-num tabular-nums text-lg font-bold text-sky-950">
                {analytics.totalUnits.toLocaleString()}
              </div>
              <div className="mt-0.5 text-[11px] text-sky-700 font-mono-num">
                {analytics.totalProducts} SKUs · {analytics.activeCategoryCount} {lang === 'te' ? 'వర్గాలు' : 'categories'}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-4 py-3 summary-card-hover">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-emerald-800">
              <span>{lang === 'te' ? 'మొత్తం రిటైల్ విలువ' : 'Stock Retail Value'}</span>
              <Package className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-1.5 font-mono-num tabular-nums text-lg font-bold text-emerald-950">
              {formatCurrency(analytics.totalRetailValue)}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-700 font-mono-num">
              {analytics.activeCategoryCount} {lang === 'te' ? 'యాక్టివ్ వర్గాలు' : 'active categories'}
            </div>
          </div>

          {isAdmin ? (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/45 px-4 py-3 summary-card-hover">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-indigo-800">
                <span>{lang === 'te' ? 'అంచనా మార్జిన్' : 'Est. Retail Margin'}</span>
                <TrendingUp className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              </div>
              <div className="mt-1.5 font-mono-num tabular-nums text-lg font-bold text-indigo-950">
                {formatCurrency(analytics.projectedStockMargin)}
              </div>
              <div className="mt-0.5 text-[11px] text-indigo-700 font-mono-num">
                {analytics.marginPct}% {lang === 'te' ? 'రిటైల్‌పై' : 'on retail value'}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/45 px-4 py-3 summary-card-hover">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-indigo-800">
                <span>{lang === 'te' ? 'ప్రధాన వర్గం' : 'Top Category'}</span>
                <TrendingUp className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              </div>
              <div className="mt-1.5 text-base font-bold text-indigo-950 truncate">
                {analytics.chartSeries[0]?.label || '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-indigo-700 font-mono-num">
                {analytics.chartSeries[0] ? `${analytics.chartSeries[0].sharePct}% share` : 'No stock yet'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pie Chart + Interactive Breakdown */}
      {analytics.chartSeries.length > 0 ? (() => {
        const hoveredRow = hoveredCategoryId
          ? analytics.chartSeries.find((r) => r.categoryId === hoveredCategoryId) || null
          : null;

        return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Donut / Pie Chart */}
          <div className="lg:col-span-5 relative h-[280px] sm:h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  key={`stock-pie-${activeMetric}`}
                  data={analytics.chartSeries}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius="56%"
                  outerRadius="84%"
                  paddingAngle={2.5}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  isAnimationActive={true}
                  animationBegin={60}
                  animationDuration={850}
                  animationEasing="ease-out"
                  onMouseLeave={() => setHoveredCategoryId(null)}
                  shape={(props: PieSectorShapeProps) => {
                    const row = analytics.chartSeries[props.index];
                    const isHovered =
                      Boolean(props.isActive) ||
                      (hoveredCategoryId !== null && row?.categoryId === hoveredCategoryId);
                    const isDimmed = hoveredCategoryId !== null && !isHovered;
                    const baseOuter = Number(props.outerRadius) || 0;
                    const baseInner = Number(props.innerRadius) || 0;
                    return (
                      <g
                        className={`pie-slice-smooth ${onSelectCategory ? 'cursor-pointer' : ''}`}
                        style={{ opacity: isDimmed ? 0.42 : 1 }}
                        onMouseEnter={() => {
                          if (row) setHoveredCategoryId(row.categoryId);
                        }}
                        onMouseLeave={() => setHoveredCategoryId(null)}
                        onClick={
                          onSelectCategory && row
                            ? () => onSelectCategory(row.categoryId)
                            : undefined
                        }
                      >
                        {isHovered && (
                          <Sector
                            cx={props.cx}
                            cy={props.cy}
                            innerRadius={baseOuter + 3}
                            outerRadius={baseOuter + 7}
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
                          outerRadius={isHovered ? baseOuter + 6 : baseOuter}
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
                  {analytics.chartSeries.map((entry) => (
                    <Cell key={entry.categoryId} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  wrapperStyle={{ zIndex: 30, outline: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload;
                    if (!row) return null;
                    return (
                      <div
                        className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-xl p-3 text-xs min-w-[215px] overflow-hidden"
                        style={{ borderTop: `3px solid ${row.color}` }}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.swatchClass}`} />
                            <span className="truncate">{row.label}</span>
                          </span>
                          <span
                            className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md shrink-0"
                            style={{ backgroundColor: `${row.color}1A`, color: row.color }}
                          >
                            {row.sharePct}%
                          </span>
                        </div>
                        <div className="space-y-1.5 font-mono-num tabular-nums">
                          {isAdmin && (
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-600">Cost Value</span>
                              <span className="font-semibold text-sky-700">
                                {formatCurrency(row.costValue)}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-600">Retail Value</span>
                            <span className="font-semibold text-emerald-700">
                              {formatCurrency(row.retailValue)}
                            </span>
                          </div>
                          {isAdmin && (
                            <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
                              <span className="text-slate-600">Est. Margin</span>
                              <span className="font-bold text-indigo-700">
                                {formatCurrency(row.projectedMargin)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
                            <span>
                              {row.units.toLocaleString()} {row.units === 1 ? 'unit' : 'units'} · {row.productCount} {row.productCount === 1 ? 'SKU' : 'SKUs'}
                            </span>
                            {onSelectCategory && (
                              <span className="font-sans text-[10px] font-medium text-sky-700">
                                {lang === 'te' ? 'క్లిక్ చేసి చూడండి' : 'Click to view'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Center Callout (updates smoothly on hover) */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6 transition-all duration-200">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide max-w-[130px] truncate transition-colors duration-200"
                style={{ color: hoveredRow ? hoveredRow.color : '#64748B' }}
              >
                {hoveredRow
                  ? hoveredRow.label
                  : activeMetric === 'cost'
                    ? lang === 'te'
                      ? 'కొనుగోలు విలువ'
                      : 'Total Cost'
                    : lang === 'te'
                      ? 'రిటైల్ విలువ'
                      : 'Total Retail'}
              </span>
              <span className="mt-0.5 font-mono-num tabular-nums text-lg sm:text-xl font-bold text-slate-900">
                {formatCompactINR(hoveredRow ? hoveredRow.value : analytics.totalMetricValue)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono-num">
                {hoveredRow
                  ? `${hoveredRow.sharePct}% · ${hoveredRow.units.toLocaleString()} ${lang === 'te' ? 'యూ.' : 'units'}`
                  : `${analytics.totalUnits.toLocaleString()} ${lang === 'te' ? 'యూనిట్లు' : 'units'}`}
              </span>
            </div>
          </div>

          {/* Category Breakdown List */}
          <div
            className="lg:col-span-7 divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden bg-slate-50/30"
            onMouseLeave={() => setHoveredCategoryId(null)}
          >
            {analytics.chartSeries.map((row, idx) => {
              const Wrapper = onSelectCategory ? 'button' : 'div';
              const isRowHovered = hoveredCategoryId === row.categoryId;
              return (
                <Wrapper
                  key={row.categoryId}
                  {...(onSelectCategory
                    ? {
                        type: 'button' as const,
                        onClick: () => onSelectCategory(row.categoryId),
                      }
                    : {})}
                  onMouseEnter={() => setHoveredCategoryId(row.categoryId)}
                  className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-all duration-150 ${
                    isRowHovered
                      ? 'bg-white shadow-xs ring-1 ring-inset ring-slate-200/80'
                      : onSelectCategory
                        ? 'hover:bg-white cursor-pointer'
                        : 'bg-white/70'
                  } ${hoveredCategoryId !== null && !isRowHovered ? 'opacity-65' : 'opacity-100'}`}
                >
                  <span
                    className={`w-3 h-3 rounded-full shrink-0 transition-transform duration-200 ${row.swatchClass} ${
                      isRowHovered ? 'scale-125' : ''
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-[13px] font-semibold text-slate-900 truncate">
                        {row.label}
                      </span>
                      <span className="font-mono-num tabular-nums text-xs sm:text-[13px] font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(row.value)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className="h-full rounded-full chart-row-bar transition-all duration-300"
                          style={{
                            width: `${Math.max(2, row.sharePct)}%`,
                            backgroundColor: row.color,
                            animationDelay: `${idx * 65}ms`,
                          }}
                        />
                      </div>
                      <span className="font-mono-num tabular-nums text-[11px] font-semibold text-slate-700 w-10 text-right shrink-0">
                        {row.sharePct}%
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-num">
                      <span>
                        {row.units.toLocaleString()} {row.units === 1 ? 'unit' : 'units'} · {row.productCount} {row.productCount === 1 ? 'SKU' : 'SKUs'}
                      </span>
                      {isAdmin && (
                        <span className="text-indigo-700 font-medium">
                          {lang === 'te' ? 'మార్జిన్' : 'Est. margin'} {formatCurrency(row.projectedMargin)}
                        </span>
                      )}
                    </div>
                  </div>
                  {onSelectCategory && (
                    <ArrowUpRight
                      className={`w-3.5 h-3.5 shrink-0 transition-all duration-150 ${
                        isRowHovered ? 'text-sky-600 translate-x-0.5 -translate-y-0.5' : 'text-slate-400'
                      }`}
                    />
                  )}
                </Wrapper>
              );
            })}
          </div>
        </div>
        );
      })() : (
        <div className="h-[240px] flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/40">
          <p className="text-sm font-semibold text-slate-700">
            {lang === 'te' ? 'స్టాక్ బ్యాచ్‌లు లేవు' : 'No stock batches yet'}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            {lang === 'te'
              ? 'కొనుగోలు ఇన్వాయిస్ నమోదు చేస్తే వర్గాల వారీ స్టాక్ విలువ పై చార్ట్ కనిపిస్తుంది.'
              : 'Add products or record a purchase invoice to populate the category pie chart.'}
          </p>
        </div>
      )}
    </div>
  );
}
