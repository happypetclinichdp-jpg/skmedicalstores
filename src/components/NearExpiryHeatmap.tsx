import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Flame,
  ShieldAlert,
} from 'lucide-react';
import { InventoryBatch, Language, PRODUCT_CATEGORIES, ProductCategory } from '../types';
import {
  daysUntilExpiry,
  formatCurrency,
  formatDateShort,
  round2,
  todayISO,
} from '../utils/calculations';
import { InventoryFilterPayload } from './InventoryView';
import {
  defaultFutureToISO,
  EXPIRY_TIMELINE_OPTIONS,
  ExpiryTimeline,
  matchesExpiryTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

type RiskTierId = 'expired' | 'critical' | 'warning' | 'watch' | 'safe';

interface EnrichedBatch {
  batch: InventoryBatch;
  daysLeft: number;
  tier: RiskTierId;
  costValue: number;
  retailValue: number;
}

interface TierConfig {
  id: RiskTierId;
  labelEn: string;
  labelTe: string;
  rangeEn: string;
  fillClass: string;
  cellClass: string;
  badgeClass: string;
  filterActiveClass: string;
  filterIdleClass: string;
  swatchClass: string;
}

const RISK_TIERS: TierConfig[] = [
  {
    id: 'expired',
    labelEn: 'Expired',
    labelTe: 'గడువు ముగిసింది',
    rangeEn: '< 0d',
    fillClass: 'fill-rose-950',
    cellClass:
      'bg-rose-950 text-rose-50 border-rose-900 hover:bg-rose-900 focus-visible:ring-rose-500',
    badgeClass: 'bg-rose-800/90 text-rose-100',
    filterActiveClass: 'bg-rose-950 text-white border-rose-950',
    filterIdleClass: 'bg-white text-rose-950 border-rose-300 hover:bg-rose-50',
    swatchClass: 'bg-rose-950',
  },
  {
    id: 'critical',
    labelEn: '< 30 Days',
    labelTe: '< 30 రోజులు',
    rangeEn: '0–29d',
    fillClass: 'fill-red-600',
    cellClass:
      'bg-red-600 text-white border-red-700 hover:bg-red-700 focus-visible:ring-red-400',
    badgeClass: 'bg-red-800/80 text-white',
    filterActiveClass: 'bg-red-600 text-white border-red-600',
    filterIdleClass: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
    swatchClass: 'bg-red-600',
  },
  {
    id: 'warning',
    labelEn: '< 90 Days',
    labelTe: '< 90 రోజులు',
    rangeEn: '30–89d',
    fillClass: 'fill-orange-500',
    cellClass:
      'bg-orange-500 text-white border-orange-600 hover:bg-orange-600 focus-visible:ring-orange-300',
    badgeClass: 'bg-orange-700/75 text-white',
    filterActiveClass: 'bg-orange-500 text-white border-orange-500',
    filterIdleClass: 'bg-white text-orange-700 border-orange-200 hover:bg-orange-50',
    swatchClass: 'bg-orange-500',
  },
  {
    id: 'watch',
    labelEn: '90–179 Days',
    labelTe: '90–179 రోజులు',
    rangeEn: '90–179d',
    fillClass: 'fill-amber-300',
    cellClass:
      'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200 focus-visible:ring-amber-400',
    badgeClass: 'bg-amber-200/90 text-amber-950',
    filterActiveClass: 'bg-amber-500 text-white border-amber-500',
    filterIdleClass: 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50',
    swatchClass: 'bg-amber-400',
  },
  {
    id: 'safe',
    labelEn: '180+ Days',
    labelTe: '180+ రోజులు',
    rangeEn: '180d+',
    fillClass: 'fill-emerald-500',
    cellClass:
      'bg-emerald-50 text-emerald-950 border-emerald-200 hover:bg-emerald-100 focus-visible:ring-emerald-400',
    badgeClass: 'bg-emerald-200/80 text-emerald-950',
    filterActiveClass: 'bg-emerald-700 text-white border-emerald-700',
    filterIdleClass: 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50',
    swatchClass: 'bg-emerald-500',
  },
];

const TIER_MAP = new Map<RiskTierId, TierConfig>(RISK_TIERS.map((t) => [t.id, t]));

function classifyTier(daysLeft: number): RiskTierId {
  if (daysLeft < 0) return 'expired';
  if (daysLeft < 30) return 'critical';
  if (daysLeft < 90) return 'warning';
  if (daysLeft < 180) return 'watch';
  return 'safe';
}

interface NearExpiryHeatmapProps {
  batches: InventoryBatch[];
  isAdmin: boolean;
  lang: Language;
  onOpenInventory: (opts: InventoryFilterPayload) => void;
}

const DEFAULT_VISIBLE_LIMIT = 24;

export function NearExpiryHeatmap({
  batches,
  isAdmin,
  lang,
  onOpenInventory,
}: NearExpiryHeatmapProps) {
  const [timeline, setTimeline] = useState<ExpiryTimeline>('all');
  const [customFrom, setCustomFrom] = useState<string>(() => todayISO());
  const [customTo, setCustomTo] = useState<string>(() => defaultFutureToISO(90));
  const [selectedTier, setSelectedTier] = useState<'near_expiry' | 'all' | RiskTierId>('all');
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const activeTimelineMeta =
    EXPIRY_TIMELINE_OPTIONS.find((opt) => opt.id === timeline) || EXPIRY_TIMELINE_OPTIONS[6];

  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  const allEnriched = useMemo<EnrichedBatch[]>(() => {
    return batches
      .filter((b) => b.quantity > 0)
      .map((batch) => {
        const daysLeft = daysUntilExpiry(batch.expiryDate);
        return {
          batch,
          daysLeft,
          tier: classifyTier(daysLeft),
          costValue: round2(batch.quantity * (batch.purchaseRate || 0)),
          retailValue: round2(batch.quantity * (batch.sellingPrice || batch.mrp || 0)),
        };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [batches]);

  const timelineCounts = useMemo(() => {
    const counts = {} as Record<ExpiryTimeline, number>;
    for (const opt of EXPIRY_TIMELINE_OPTIONS) {
      counts[opt.id] = allEnriched.filter((item) =>
        matchesExpiryTimeline(item.daysLeft, opt.id, item.batch.expiryDate, customFrom, customTo)
      ).length;
    }
    return counts;
  }, [allEnriched, customFrom, customTo]);

  const enriched = useMemo<EnrichedBatch[]>(() => {
    return allEnriched.filter((item) =>
      matchesExpiryTimeline(item.daysLeft, timeline, item.batch.expiryDate, customFrom, customTo)
    );
  }, [allEnriched, timeline, customFrom, customTo]);

  const tierStats = useMemo(() => {
    const stats: Record<RiskTierId, { count: number; units: number; costValue: number }> = {
      expired: { count: 0, units: 0, costValue: 0 },
      critical: { count: 0, units: 0, costValue: 0 },
      warning: { count: 0, units: 0, costValue: 0 },
      watch: { count: 0, units: 0, costValue: 0 },
      safe: { count: 0, units: 0, costValue: 0 },
    };
    for (const item of enriched) {
      stats[item.tier].count += 1;
      stats[item.tier].units += item.batch.quantity;
      stats[item.tier].costValue = round2(stats[item.tier].costValue + item.costValue);
    }
    return stats;
  }, [enriched]);

  const nearExpirySummary = useMemo(() => {
    const count =
      tierStats.expired.count + tierStats.critical.count + tierStats.warning.count;
    const units =
      tierStats.expired.units + tierStats.critical.units + tierStats.warning.units;
    const costValue = round2(
      tierStats.expired.costValue +
        tierStats.critical.costValue +
        tierStats.warning.costValue
    );
    return { count, units, costValue };
  }, [tierStats]);

  const filteredItems = useMemo(() => {
    if (selectedTier === 'all') return enriched;
    if (selectedTier === 'near_expiry') {
      return enriched.filter(
        (item) =>
          item.tier === 'expired' || item.tier === 'critical' || item.tier === 'warning'
      );
    }
    return enriched.filter((item) => item.tier === selectedTier);
  }, [enriched, selectedTier]);

  const visibleItems = useMemo(
    () => (showAll ? filteredItems : filteredItems.slice(0, DEFAULT_VISIBLE_LIMIT)),
    [filteredItems, showAll]
  );

  const inspectedItem = useMemo(() => {
    if (!activeBatchId) return null;
    return enriched.find((item) => item.batch.id === activeBatchId) || null;
  }, [enriched, activeBatchId]);

  const formatDaysTag = (days: number) => {
    if (days < 0) return `EXP ${Math.abs(days)}d`;
    if (days === 0) return 'TODAY';
    return `${days}d`;
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Flame className="w-4 h-4 text-orange-600 shrink-0" />
            {lang === 'te' ? 'గడువు దగ్గర హీట్‌మ్యాప్' : 'Near Expiry Heatmap'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'te'
              ? 'కాలపరిమితి ఆధారంగా త్వరలో గడువు ముగిసే మరియు గడువు ముగిసిన బ్యాచ్‌ల రంగు-కోడింగ్ రిస్క్ మ్యాప్'
              : 'Color-coded near-expiry & expired batch risk across shelf-life windows — sorted most urgent first'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {nearExpirySummary.count > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-rose-800 whitespace-nowrap">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="font-mono-num tabular-nums font-bold">
                {nearExpirySummary.count}{' '}
                {nearExpirySummary.count === 1 ? 'batch' : 'batches'} (&lt;90d)
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums text-slate-700">
                {nearExpirySummary.units.toLocaleString('en-IN')} units
              </span>
              {isAdmin && (
                <>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums text-slate-700">
                    {formatCurrency(nearExpirySummary.costValue)} at risk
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
                    ? '90 రోజులలోపు గడువు ముగిసే బ్యాచ్‌లు లేవు'
                    : 'No batches expiring within 90 days'}
                </span>
              </div>
            )
          )}

          <button
            type="button"
            onClick={() =>
              onOpenInventory({
                tab: 'near_expiry',
                categoryFilter: 'all',
                search: '',
                lowStockOnly: false,
              })
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'te' ? 'గడువు దగ్గర ట్యాబ్' : 'Open Near Expiry'}
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Uniform Expiry Timeline Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 whitespace-nowrap">
            <CalendarClock className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            {lang === 'te' ? 'కాలపరిమితి:' : 'Timeline:'}
          </span>
          <UniformTimelineBar
            options={EXPIRY_TIMELINE_OPTIONS}
            value={timeline}
            onChange={(next) => {
              setTimeline(next);
              setSelectedTier('all');
              setShowAll(false);
            }}
            counts={timelineCounts}
            lang={lang}
            ariaLabel="Near expiry heatmap timeline"
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
          />
        </div>
        <span className="text-[11px] text-slate-600 font-mono-num tabular-nums whitespace-nowrap">
          {lang === 'te'
            ? `${activeTimelineMeta.longTe} (${enriched.length} బ్యాచ్‌లు)`
            : `${activeTimelineMeta.longEn} · ${enriched.length} ${enriched.length === 1 ? 'batch' : 'batches'}`}
        </span>
      </div>

      {allEnriched.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
          {lang === 'te'
            ? 'సక్రియ స్టాక్ బ్యాచ్‌లు ఏవీ లేవు. హీట్‌మ్యాప్ చూడటానికి ఉత్పత్తులను లేదా కొనుగోలు ఇన్‌వాయిస్‌ను జోడించండి.'
            : 'No active stocked batches to map yet. Record a purchase invoice or add opening batch stock to visualize near-expiry risk.'}
        </div>
      ) : enriched.length === 0 ? (
        <div className="py-6 px-4 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
          {lang === 'te'
            ? `${activeTimelineMeta.longTe} కాలపరిమితిలో బ్యాచ్‌లు ఏవీ లేవు.`
            : `No active batches match the ${activeTimelineMeta.longEn} expiry window.`}
        </div>
      ) : (
        <>
          {/* Proportional Distribution Strip */}
          <div className="space-y-2">
            <div className="h-2.5 w-full rounded-md overflow-hidden bg-slate-100">
              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="w-full h-full block"
                role="img"
                aria-label="Near expiry shelf-life distribution bar"
              >
                {(() => {
                  let offset = 0;
                  return RISK_TIERS.map((tier) => {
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
                        <title>{`${tier.labelEn}: ${count} ${count === 1 ? 'batch' : 'batches'} (${tierStats[tier.id].units} ${tierStats[tier.id].units === 1 ? 'unit' : 'units'})`}</title>
                      </rect>
                    );
                  });
                })()}
              </svg>
            </div>

            {/* Interactive Legend / Risk Tier Filter Buttons */}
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
                  setSelectedTier((prev) => (prev === 'near_expiry' ? 'all' : 'near_expiry'));
                  setShowAll(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedTier === 'near_expiry'
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white text-orange-800 border-orange-200 hover:bg-orange-50'
                }`}
              >
                <span>{lang === 'te' ? 'గడువు దగ్గర (≤90 రోజులు)' : 'Near Expiry (≤90d)'}</span>
                <span className="font-mono-num tabular-nums opacity-85">
                  ({nearExpirySummary.count})
                </span>
              </button>

              {RISK_TIERS.map((tier) => {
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

          {/* Heatmap Cell Grid */}
          {visibleItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              {lang === 'te'
                ? 'ఈ రిస్క్ విభాగంలో బ్యాచ్‌లు ఏవీ లేవు.'
                : 'No active batches in this shelf-life tier.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {visibleItems.map((item) => {
                const cfg = TIER_MAP.get(item.tier)!;
                const isSelected = inspectedItem?.batch.id === item.batch.id;
                return (
                  <button
                    key={item.batch.id}
                    type="button"
                    onClick={() =>
                      setActiveBatchId((prev) =>
                        prev === item.batch.id ? null : item.batch.id
                      )
                    }
                    onMouseEnter={() => setActiveBatchId(item.batch.id)}
                    title={`${item.batch.productName} · Batch ${item.batch.batchNumber} · Exp ${item.batch.expiryDate} · Qty ${item.batch.quantity}`}
                    className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
                      cfg.cellClass
                    } ${isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="text-xs font-semibold leading-tight truncate">
                        {item.batch.productName}
                      </p>
                      {(item.tier === 'expired' || item.tier === 'critical') && (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 opacity-90" />
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1 text-[11px] font-mono-num tabular-nums">
                      <span className="truncate opacity-85">#{item.batch.batchNumber}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${cfg.badgeClass}`}
                      >
                        {formatDaysTag(item.daysLeft)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num tabular-nums">
                      <span>Exp {item.batch.expiryDate.slice(0, 7)}</span>
                      <span className="font-semibold">Qty {item.batch.quantity}</span>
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
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
              >
                {showAll
                  ? lang === 'te'
                    ? `తక్కువ చూపించు (${DEFAULT_VISIBLE_LIMIT})`
                    : `Show top ${DEFAULT_VISIBLE_LIMIT} batches`
                  : lang === 'te'
                  ? `మొత్తం ${filteredItems.length} బ్యాచ్‌లను చూపించు`
                  : `Show all ${filteredItems.length} ${filteredItems.length === 1 ? 'batch' : 'batches'}`}
              </button>
            </div>
          )}

          {/* Inspected Batch Detail Strip */}
          {inspectedItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <CalendarClock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>{inspectedItem.batch.productName}</span>
                </div>
                <span className="text-slate-600">
                  {categoryLabel(inspectedItem.batch.category)}
                </span>
                <span className="font-mono-num tabular-nums text-slate-700">
                  Batch: <strong>{inspectedItem.batch.batchNumber}</strong>
                </span>
                <span className="font-mono-num tabular-nums text-slate-700">
                  Expiry: <strong>{formatDateShort(inspectedItem.batch.expiryDate)}</strong>{' '}
                  (
                  {inspectedItem.daysLeft < 0
                    ? `Expired ${Math.abs(inspectedItem.daysLeft)}d ago`
                    : `${inspectedItem.daysLeft} ${inspectedItem.daysLeft === 1 ? 'day' : 'days'} left`}
                  )
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num tabular-nums">
                <span className="text-slate-700">
                  Stock: <strong>{inspectedItem.batch.quantity}</strong>
                </span>
                <span className="text-emerald-800">
                  Sell: <strong>{formatCurrency(inspectedItem.batch.sellingPrice)}</strong>
                </span>
                {isAdmin && (
                  <span className="text-slate-700">
                    Batch Value: <strong>{formatCurrency(inspectedItem.costValue)}</strong>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOpenInventory({
                      tab: 'near_expiry',
                      categoryFilter: 'all',
                      search: inspectedItem.batch.productName,
                      lowStockOnly: false,
                    })
                  }
                  className="inline-flex items-center gap-1 font-sans font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>{lang === 'te' ? 'గడువు దగ్గరలో చూడండి' : 'Inspect Batch'}</span>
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
