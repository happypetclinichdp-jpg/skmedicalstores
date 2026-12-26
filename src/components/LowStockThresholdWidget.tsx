import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Flame,
  Package,
  ShieldAlert,
} from 'lucide-react';
import {
  InventoryBatch,
  Language,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
  SalesInvoice,
} from '../types';
import { formatCurrency, todayISO } from '../utils/calculations';
import { InventoryFilterPayload } from './InventoryView';
import {
  defaultCustomFromISO,
  resolveCustomDateBounds,
  STOCK_TIMELINE_OPTIONS,
  StockTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

type HeatTierId = 'out_of_stock' | 'critical' | 'below_min' | 'watch' | 'healthy';
type HeatmapTimelineId = StockTimeline;

interface EnrichedStockItem {
  product: Product;
  tier: HeatTierId;
  shortfall: number;
  fillPercent: number;
  activeBatchCount: number;
  soldInWindow: number;
  dailyRate: number;
  estDaysLeft: number | null;
  suggestedReorder: number;
  reorderCost: number;
}

interface HeatTierConfig {
  id: HeatTierId;
  labelEn: string;
  labelTe: string;
  fillClass: string;
  cellClass: string;
  tagClass: string;
  filterActiveClass: string;
  filterIdleClass: string;
  swatchClass: string;
}

const HEAT_TIERS: HeatTierConfig[] = [
  {
    id: 'out_of_stock',
    labelEn: 'Out of Stock',
    labelTe: 'స్టాక్ లేదు',
    fillClass: 'fill-rose-950',
    cellClass:
      'bg-rose-950 text-rose-50 border-rose-900 hover:bg-rose-900 focus-visible:ring-rose-500',
    tagClass: 'bg-rose-800/90 text-rose-100',
    filterActiveClass: 'bg-rose-950 text-white border-rose-950',
    filterIdleClass: 'bg-white text-rose-950 border-rose-300 hover:bg-rose-50',
    swatchClass: 'bg-rose-950',
  },
  {
    id: 'critical',
    labelEn: 'Critical',
    labelTe: 'అత్యవసరం',
    fillClass: 'fill-red-600',
    cellClass:
      'bg-red-600 text-white border-red-700 hover:bg-red-700 focus-visible:ring-red-400',
    tagClass: 'bg-red-800/80 text-white',
    filterActiveClass: 'bg-red-600 text-white border-red-600',
    filterIdleClass: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
    swatchClass: 'bg-red-600',
  },
  {
    id: 'below_min',
    labelEn: 'Low / Depleting',
    labelTe: 'తక్కువ స్టాక్',
    fillClass: 'fill-orange-500',
    cellClass:
      'bg-orange-500 text-white border-orange-600 hover:bg-orange-600 focus-visible:ring-orange-300',
    tagClass: 'bg-orange-700/75 text-white',
    filterActiveClass: 'bg-orange-500 text-white border-orange-500',
    filterIdleClass: 'bg-white text-orange-700 border-orange-200 hover:bg-orange-50',
    swatchClass: 'bg-orange-500',
  },
  {
    id: 'watch',
    labelEn: 'At Threshold',
    labelTe: 'సరిహద్దు',
    fillClass: 'fill-amber-300',
    cellClass:
      'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200 focus-visible:ring-amber-400',
    tagClass: 'bg-amber-200/90 text-amber-950',
    filterActiveClass: 'bg-amber-500 text-white border-amber-500',
    filterIdleClass: 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50',
    swatchClass: 'bg-amber-400',
  },
  {
    id: 'healthy',
    labelEn: 'Healthy',
    labelTe: 'సురక్షితం',
    fillClass: 'fill-emerald-500',
    cellClass:
      'bg-emerald-50 text-emerald-950 border-emerald-200 hover:bg-emerald-100 focus-visible:ring-emerald-400',
    tagClass: 'bg-emerald-200/80 text-emerald-950',
    filterActiveClass: 'bg-emerald-700 text-white border-emerald-700',
    filterIdleClass: 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50',
    swatchClass: 'bg-emerald-500',
  },
];

const TIER_MAP = new Map<HeatTierId, HeatTierConfig>(HEAT_TIERS.map((t) => [t.id, t]));



function parseInvoiceDateMs(iso: string): number | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const ms = Date.parse(trimmed.length === 10 ? `${trimmed}T00:00:00` : trimmed);
  return Number.isNaN(ms) ? null : ms;
}

function classifyStockTier(
  product: Product,
  fillPercent: number,
  estDaysLeft: number | null,
  windowDays: number | null
): HeatTierId {
  if (product.totalStock <= 0) return 'out_of_stock';

  const criticalRunwayDays = windowDays !== null ? Math.max(3, Math.round(windowDays * 0.25)) : 7;
  const lowRunwayDays = windowDays !== null ? windowDays : 30;
  const watchRunwayDays = windowDays !== null ? Math.round(windowDays * 1.5) : 45;

  if (
    (product.minStockLevel > 0 && fillPercent < 50) ||
    (estDaysLeft !== null && estDaysLeft <= criticalRunwayDays)
  ) {
    return 'critical';
  }
  if (
    product.totalStock < product.minStockLevel ||
    (estDaysLeft !== null && estDaysLeft <= lowRunwayDays)
  ) {
    return 'below_min';
  }
  if (
    product.totalStock === product.minStockLevel ||
    (estDaysLeft !== null && estDaysLeft <= watchRunwayDays)
  ) {
    return 'watch';
  }
  return 'healthy';
}

interface LowStockThresholdWidgetProps {
  products: Product[];
  batches: InventoryBatch[];
  sales?: SalesInvoice[];
  isAdmin?: boolean;
  lang: Language;
  onOpenInventory: (opts: InventoryFilterPayload) => void;
}

const DEFAULT_VISIBLE_LIMIT = 24;

export function LowStockThresholdWidget({
  products,
  batches,
  sales = [],
  isAdmin = false,
  lang,
  onOpenInventory,
}: LowStockThresholdWidgetProps) {
  const [timeline, setTimeline] = useState<HeatmapTimelineId>('30d');
  const [customFrom, setCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [customTo, setCustomTo] = useState<string>(() => todayISO());
  const [selectedTier, setSelectedTier] = useState<'at_risk' | 'all' | HeatTierId>('all');
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const activeTimelineMeta =
    STOCK_TIMELINE_OPTIONS.find((opt) => opt.id === timeline) || STOCK_TIMELINE_OPTIONS[2];

  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  const batchCountByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of batches) {
      if (b.quantity > 0) {
        map.set(b.productId, (map.get(b.productId) || 0) + 1);
      }
    }
    return map;
  }, [batches]);

  // Compute sales velocity and heat tiers across the active timeline
  const enriched = useMemo<EnrichedStockItem[]>(() => {
    const nowMs = Date.now();
    const earliestSaleMs = sales.reduce<number | null>((min, inv) => {
      const ms = parseInvoiceDateMs(inv.invoiceDate);
      if (ms === null) return min;
      return min === null || ms < min ? ms : min;
    }, null);
    const allSpanDays = earliestSaleMs
      ? Math.max(1, Math.ceil((nowMs - earliestSaleMs) / (1000 * 60 * 60 * 24)))
      : 30;

    const isCustom = timeline === 'custom';
    const customBounds = resolveCustomDateBounds(customFrom, customTo);
    const effectiveWindowDays = isCustom
      ? customBounds.spanDays
      : activeTimelineMeta.days ?? allSpanDays;
    const cutoffMs = isCustom
      ? customBounds.startMs
      : activeTimelineMeta.days !== null
      ? nowMs - activeTimelineMeta.days * 24 * 60 * 60 * 1000
      : null;
    const endMs = isCustom ? customBounds.endMs : null;

    const soldByProduct = new Map<string, number>();
    for (const inv of sales) {
      if (inv.status === 'returned') continue;
      const invMs = parseInvoiceDateMs(inv.invoiceDate);
      if (cutoffMs !== null && (invMs === null || invMs < cutoffMs)) continue;
      if (endMs !== null && (invMs === null || invMs > endMs)) continue;
      for (const item of inv.items || []) {
        const qty = (Number(item.qty) || 0) + (Number(item.freeQty) || 0);
        if (qty <= 0) continue;
        soldByProduct.set(item.productId, (soldByProduct.get(item.productId) || 0) + qty);
      }
    }

    const coverDays = isCustom ? customBounds.spanDays : activeTimelineMeta.days ?? 30;
    const tierWindowDays = isCustom ? customBounds.spanDays : activeTimelineMeta.days;
    const tierRank: Record<HeatTierId, number> = {
      out_of_stock: 0,
      critical: 1,
      below_min: 2,
      watch: 3,
      healthy: 4,
    };

    const list: EnrichedStockItem[] = [];
    for (const p of products) {
      if (!p.active) continue;
      const soldInWindow = soldByProduct.get(p.id) || 0;
      const dailyRate = soldInWindow / Math.max(1, effectiveWindowDays);
      const estDaysLeft =
        p.totalStock <= 0
          ? 0
          : dailyRate > 0
          ? Math.floor(p.totalStock / dailyRate)
          : null;
      const fillPercent =
        p.minStockLevel > 0
          ? Math.min(100, Math.max(0, Math.round((p.totalStock / p.minStockLevel) * 100)))
          : p.totalStock > 0
          ? 100
          : 0;
      const tier = classifyStockTier(p, fillPercent, estDaysLeft, tierWindowDays);
      const shortfall = Math.max(0, p.minStockLevel - p.totalStock);
      const demandTarget = dailyRate > 0 ? Math.ceil(dailyRate * coverDays) : 0;
      const targetStock = Math.max(p.minStockLevel, demandTarget);
      const suggestedReorder =
        tier === 'healthy'
          ? 0
          : Math.max(
              shortfall,
              targetStock - p.totalStock,
              p.totalStock <= 0 ? Math.max(1, p.minStockLevel || 10) : 0
            );
      const reorderCost = suggestedReorder * (p.purchaseRate || p.mrp || 0);

      list.push({
        product: p,
        tier,
        shortfall,
        fillPercent,
        activeBatchCount: batchCountByProduct.get(p.id) || 0,
        soldInWindow,
        dailyRate,
        estDaysLeft,
        suggestedReorder,
        reorderCost,
      });
    }

    return list.sort((a, b) => {
      if (tierRank[a.tier] !== tierRank[b.tier]) return tierRank[a.tier] - tierRank[b.tier];
      const aRunway = a.estDaysLeft ?? 99999;
      const bRunway = b.estDaysLeft ?? 99999;
      if (aRunway !== bRunway) return aRunway - bRunway;
      if (a.fillPercent !== b.fillPercent) return a.fillPercent - b.fillPercent;
      return b.shortfall - a.shortfall || a.product.name.localeCompare(b.product.name);
    });
  }, [products, sales, timeline, customFrom, customTo, activeTimelineMeta, batchCountByProduct]);

  const tierStats = useMemo(() => {
    const stats: Record<HeatTierId, { count: number; reorderUnits: number; reorderCost: number }> = {
      out_of_stock: { count: 0, reorderUnits: 0, reorderCost: 0 },
      critical: { count: 0, reorderUnits: 0, reorderCost: 0 },
      below_min: { count: 0, reorderUnits: 0, reorderCost: 0 },
      watch: { count: 0, reorderUnits: 0, reorderCost: 0 },
      healthy: { count: 0, reorderUnits: 0, reorderCost: 0 },
    };
    for (const item of enriched) {
      stats[item.tier].count += 1;
      stats[item.tier].reorderUnits += item.suggestedReorder;
      stats[item.tier].reorderCost += item.reorderCost;
    }
    return stats;
  }, [enriched]);

  const atRiskSummary = useMemo(() => {
    const count =
      tierStats.out_of_stock.count +
      tierStats.critical.count +
      tierStats.below_min.count +
      tierStats.watch.count;
    const urgentCount =
      tierStats.out_of_stock.count + tierStats.critical.count + tierStats.below_min.count;
    const reorderUnits =
      tierStats.out_of_stock.reorderUnits +
      tierStats.critical.reorderUnits +
      tierStats.below_min.reorderUnits +
      tierStats.watch.reorderUnits;
    const reorderCost =
      tierStats.out_of_stock.reorderCost +
      tierStats.critical.reorderCost +
      tierStats.below_min.reorderCost +
      tierStats.watch.reorderCost;
    return { count, urgentCount, reorderUnits, reorderCost };
  }, [tierStats]);

  const filteredItems = useMemo(() => {
    if (selectedTier === 'all') return enriched;
    if (selectedTier === 'at_risk') {
      return enriched.filter((item) => item.tier !== 'healthy');
    }
    return enriched.filter((item) => item.tier === selectedTier);
  }, [enriched, selectedTier]);

  const visibleItems = showAll ? filteredItems : filteredItems.slice(0, DEFAULT_VISIBLE_LIMIT);

  const inspectedItem = useMemo(() => {
    if (!activeProductId) return null;
    return enriched.find((item) => item.product.id === activeProductId) || null;
  }, [enriched, activeProductId]);

  const formatTileTag = (item: EnrichedStockItem) => {
    if (item.tier === 'out_of_stock') return 'OUT';
    if (item.estDaysLeft !== null) return `${item.estDaysLeft}d`;
    if (item.tier === 'critical') return `${item.fillPercent}%`;
    if (item.tier === 'below_min') return `-${item.shortfall}`;
    if (item.tier === 'watch') return 'MIN';
    return 'OK';
  };

  return (
    <section
      aria-label={lang === 'te' ? 'తక్కువ స్టాక్ హీట్‌మ్యాప్' : 'Low Stock Heatmap'}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-600 shrink-0" />
            {lang === 'te' ? 'తక్కువ స్టాక్ హీట్‌మ్యాప్' : 'Low Stock Heatmap'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'te'
              ? 'వివిధ కాలపరిమితుల్లో అమ్మకాల వేగం & కనిష్ట స్టాక్ స్థాయి ఆధారంగా స్టాక్ కొరత హీట్‌మ్యాప్'
              : 'Color-coded stock depletion & threshold intensity across timelines — sorted most urgent first'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {atRiskSummary.urgentCount > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-rose-800 whitespace-nowrap">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="font-mono-num tabular-nums font-bold">
                {atRiskSummary.urgentCount}{' '}
                {atRiskSummary.urgentCount === 1 ? 'item' : 'items'} low ({activeTimelineMeta.label})
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums text-slate-700">
                +{atRiskSummary.reorderUnits.toLocaleString('en-IN')} reorder
              </span>
              {isAdmin && atRiskSummary.reorderCost > 0 && (
                <>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums text-slate-700">
                    {formatCurrency(atRiskSummary.reorderCost)} est.
                  </span>
                </>
              )}
            </div>
          ) : (
            enriched.length > 0 && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'te'
                    ? 'అన్ని ఉత్పత్తులు సురక్షిత స్టాక్ స్థాయిలో ఉన్నాయి'
                    : `All active items stocked safely for ${activeTimelineMeta.longEn}`}
                </span>
              </div>
            )
          )}

          <button
            type="button"
            onClick={() =>
              onOpenInventory({
                tab: atRiskSummary.urgentCount > 0 ? 'low_stock' : 'products',
                categoryFilter: 'all',
                search: '',
                lowStockOnly: false,
              })
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'te' ? 'తక్కువ స్టాక్ ట్యాబ్' : 'Open Low Stock'}
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Uniform Multi-Timeline Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 whitespace-nowrap">
            <CalendarClock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            {lang === 'te' ? 'కాలపరిమితి:' : 'Timeline:'}
          </span>
          <UniformTimelineBar
            options={STOCK_TIMELINE_OPTIONS}
            value={timeline}
            onChange={(next) => {
              setTimeline(next);
              setShowAll(false);
            }}
            lang={lang}
            ariaLabel="Low stock heatmap timeline"
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
          />
        </div>

        <span className="text-[11px] text-slate-500 font-mono-num tabular-nums whitespace-nowrap">
          {lang === 'te'
            ? `${activeTimelineMeta.longTe} అమ్మకాల వేగం ఆధారంగా`
            : `Runway & demand based on ${activeTimelineMeta.longEn} sales`}
        </span>
      </div>

      {enriched.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
          {lang === 'te'
            ? 'సక్రియ ఇన్వెంటరీ ఉత్పత్తులు ఏవీ లేవు. హీట్‌మ్యాప్ చూడటానికి ఉత్పత్తులను జోడించండి.'
            : 'No active inventory products to map yet. Add products or record a purchase invoice to visualize low-stock risk.'}
        </div>
      ) : (
        <>
          {/* Proportional Distribution Strip + Interactive Tier Filter Bar */}
          <div className="space-y-2">
            <div className="h-2.5 w-full rounded-md overflow-hidden bg-slate-100">
              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="w-full h-full block"
                role="img"
                aria-label="Low stock severity distribution bar"
              >
                {(() => {
                  let offset = 0;
                  return HEAT_TIERS.map((tier) => {
                    const count = tierStats[tier.id].count;
                    if (count === 0) return null;
                    const width = (count / enriched.length) * 100;
                    const x = offset;
                    offset += width;
                    return (
                      <rect
                        key={tier.id}
                        x={x}
                        y={0}
                        width={width}
                        height={4}
                        onClick={() =>
                          setSelectedTier((prev) => (prev === tier.id ? 'all' : tier.id))
                        }
                        className={`${tier.fillClass} cursor-pointer transition-opacity hover:opacity-85`}
                      >
                        <title>{`${tier.labelEn}: ${count} ${count === 1 ? 'product' : 'products'}`}</title>
                      </rect>
                    );
                  });
                })()}
              </svg>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedTier('all');
                  setShowAll(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedTier === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{lang === 'te' ? 'అన్నీ' : 'All'}</span>
                <span className="font-mono-num tabular-nums opacity-80">({enriched.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedTier((prev) => (prev === 'at_risk' ? 'all' : 'at_risk'));
                  setShowAll(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedTier === 'at_risk'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                }`}
              >
                <span>{lang === 'te' ? 'అలర్ట్‌లు మాత్రమే' : 'At Risk'}</span>
                <span className="font-mono-num tabular-nums opacity-85">
                  ({atRiskSummary.count})
                </span>
              </button>

              {HEAT_TIERS.map((tier) => {
                const stat = tierStats[tier.id];
                const isActive = selectedTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setSelectedTier((prev) => (prev === tier.id ? 'all' : tier.id));
                      setShowAll(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive ? tier.filterActiveClass : tier.filterIdleClass
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-xs shrink-0 ${
                        isActive ? 'bg-white/90' : tier.swatchClass
                      }`}
                    />
                    <span>{lang === 'te' ? tier.labelTe : tier.labelEn}</span>
                    <span className="font-mono-num tabular-nums opacity-85">({stat.count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Heatmap Tile Grid */}
          {visibleItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              {lang === 'te'
                ? 'ఈ విభాగంలో ఉత్పత్తులు ఏవీ లేవు.'
                : 'No inventory items match this risk tier in the selected timeline.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {visibleItems.map((item) => {
                const cfg = TIER_MAP.get(item.tier)!;
                const isSelected = inspectedItem?.product.id === item.product.id;
                return (
                  <button
                    key={item.product.id}
                    type="button"
                    onClick={() =>
                      setActiveProductId((prev) =>
                        prev === item.product.id ? null : item.product.id
                      )
                    }
                    onMouseEnter={() => setActiveProductId(item.product.id)}
                    title={`${item.product.name} · Stock ${item.product.totalStock}/${item.product.minStockLevel} · Sold ${item.soldInWindow} (${activeTimelineMeta.longEn})`}
                    className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
                      cfg.cellClass
                    } ${isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="text-xs font-semibold leading-tight truncate">
                        {item.product.name}
                      </p>
                      {(item.tier === 'out_of_stock' || item.tier === 'critical') && (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 opacity-90" />
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1 text-[11px] font-mono-num tabular-nums">
                      <span className="truncate opacity-90">
                        {item.product.totalStock}/{item.product.minStockLevel}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${cfg.tagClass}`}
                      >
                        {formatTileTag(item)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num tabular-nums">
                      <span>
                        Sold {item.soldInWindow} ({activeTimelineMeta.label})
                      </span>
                      <span className="font-semibold">
                        {item.suggestedReorder > 0 ? `+${item.suggestedReorder}` : `${item.fillPercent}%`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Show More / Less Control */}
          {filteredItems.length > DEFAULT_VISIBLE_LIMIT && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {showAll
                  ? lang === 'te'
                    ? 'తక్కువ చూపించు (24)'
                    : 'Show top 24 items'
                  : lang === 'te'
                  ? `మొత్తం ${filteredItems.length} ఉత్పత్తులను చూపించు`
                  : `Show all ${filteredItems.length} ${filteredItems.length === 1 ? 'item' : 'items'}`}
              </button>
            </div>
          )}

          {/* Inspected Product Detail Strip */}
          {inspectedItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>{inspectedItem.product.name}</span>
                </div>
                <span className="text-slate-500">
                  {categoryLabel(inspectedItem.product.category)}
                </span>
                <span className="font-mono-num tabular-nums text-slate-700">
                  Stock:{' '}
                  <strong>
                    {inspectedItem.product.totalStock} / {inspectedItem.product.minStockLevel}{' '}
                    {inspectedItem.product.unit}
                  </strong>
                </span>
                <span className="font-mono-num tabular-nums text-slate-700">
                  Sold ({activeTimelineMeta.label}):{' '}
                  <strong>{inspectedItem.soldInWindow}</strong>{' '}
                  ({inspectedItem.dailyRate.toFixed(1)}/d)
                </span>
                <span className="font-mono-num tabular-nums text-slate-700">
                  Runway:{' '}
                  <strong>
                    {inspectedItem.product.totalStock <= 0
                      ? 'Out of Stock'
                      : inspectedItem.estDaysLeft !== null
                      ? `~${inspectedItem.estDaysLeft}d left`
                      : 'Stable'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono-num tabular-nums">
                {inspectedItem.suggestedReorder > 0 && (
                  <span className="text-emerald-800">
                    Reorder: <strong>+{inspectedItem.suggestedReorder} {inspectedItem.product.unit}</strong>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOpenInventory({
                      tab: 'products',
                      categoryFilter: 'all',
                      search: inspectedItem.product.name,
                      lowStockOnly: false,
                    })
                  }
                  className="inline-flex items-center gap-1 font-sans font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>{lang === 'te' ? 'ఇన్వెంటరీలో చూడండి' : 'Inspect Item'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
