import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Clock,
  Download,
  FilePlus2,
  History,
  Package,
  Search,
} from 'lucide-react';
import {
  InventoryBatch,
  Language,
  Product,
  ProductCategory,
  SalesInvoice,
  StockLedgerEntry,
} from '../types';
import {
  daysUntilExpiry,
  formatCurrency,
  PurchaseLineInput,
  todayISO,
} from '../utils/calculations';
import { exportToCSV } from '../utils/exportUtils';
import { buildRestockPurchaseRow, isAnyPetStoreProduct } from '../utils/petStoreCatalog';
import { InitialLabelSeed } from './BarcodeLabelModal';
import {
  defaultCustomFromISO,
  defaultFutureToISO,
  EXPIRY_TIMELINE_OPTIONS,
  ExpiryTimeline,
  matchesExpiryTimeline,
  resolveCustomDateBounds,
  STOCK_TIMELINE_OPTIONS,
  StockTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

export type NearExpiryTimeframe = ExpiryTimeline;
export type LowStockTimeframe = StockTimeline;

type LowStockStatusFilter = 'all' | 'out_of_stock' | 'below_min' | 'depleting';

interface NearExpiryTabPanelProps {
  lang: Language;
  isAdmin: boolean;
  products: Product[];
  batches: InventoryBatch[];
  categoryLabel: (cat: ProductCategory) => string;
  onInspectHistory: (target: { productId: string; batchNumber?: string }) => void;
  onPrintLabels: (seeds: InitialLabelSeed[]) => void;
  onAdjustBatch?: (batch: InventoryBatch) => void;
  onRestockInPurchases?: (rows: PurchaseLineInput[], sourceLabel: string) => void;
  onNotify?: (msg: string) => void;
}

interface LowStockTabPanelProps {
  lang: Language;
  isAdmin: boolean;
  products: Product[];
  batches: InventoryBatch[];
  sales: SalesInvoice[];
  stockLedger: StockLedgerEntry[];
  categoryLabel: (cat: ProductCategory) => string;
  onInspectHistory: (target: { productId: string; batchNumber?: string }) => void;
  onPrintLabels: (seeds: InitialLabelSeed[]) => void;
  onRestockInPurchases?: (rows: PurchaseLineInput[], sourceLabel: string) => void;
  onNotify?: (msg: string) => void;
}



function parseDateMs(iso: string): number | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const ms = Date.parse(trimmed.length === 10 ? `${trimmed}T00:00:00` : trimmed);
  return Number.isNaN(ms) ? null : ms;
}

function formatRelativeTime(date: Date | null, lang: Language): string {
  if (!date) return lang === 'te' ? 'కదలిక లేదు' : 'No activity';
  const diffMs = Date.now() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) return lang === 'te' ? 'ఇప్పుడే' : 'Just now';
  if (diffHours < 24) {
    return lang === 'te' ? `${diffHours} గం. క్రితం` : `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 30) {
    return lang === 'te' ? `${diffDays} రోజుల క్రితం` : `${diffDays}d ago`;
  }
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function NearExpiryTabPanel({
  lang,
  isAdmin,
  products,
  batches,
  categoryLabel,
  onInspectHistory,
  onPrintLabels,
  onAdjustBatch,
  onRestockInPurchases,
  onNotify,
}: NearExpiryTabPanelProps) {
  const [timeframe, setTimeframe] = useState<NearExpiryTimeframe>('3m');
  const [customFrom, setCustomFrom] = useState<string>(() => todayISO());
  const [customTo, setCustomTo] = useState<string>(() => defaultFutureToISO(90));
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const activeBatchesWithDays = useMemo(() => {
    return batches
      .filter((b) => b.quantity > 0)
      .map((b) => ({
        batch: b,
        days: daysUntilExpiry(b.expiryDate),
      }))
      .sort((a, b) => a.days - b.days);
  }, [batches]);

  const windowCounts = useMemo(() => {
    const counts = {} as Record<NearExpiryTimeframe, number>;
    for (const w of EXPIRY_TIMELINE_OPTIONS) {
      counts[w.id] = activeBatchesWithDays.filter((item) =>
        matchesExpiryTimeline(item.days, w.id, item.batch.expiryDate, customFrom, customTo)
      ).length;
    }
    return counts;
  }, [activeBatchesWithDays, customFrom, customTo]);

  const activeWindowMeta =
    EXPIRY_TIMELINE_OPTIONS.find((w) => w.id === timeframe) || EXPIRY_TIMELINE_OPTIONS[3];

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeBatchesWithDays.filter(({ batch, days }) => {
      if (!matchesExpiryTimeline(days, timeframe, batch.expiryDate, customFrom, customTo)) {
        return false;
      }
      if (categoryFilter === 'pet_store') {
        const prod = productById.get(batch.productId);
        if (prod ? !isAnyPetStoreProduct(prod) : batch.category !== 'pet_accessories') return false;
      } else if (categoryFilter === 'pharmacy') {
        const prod = productById.get(batch.productId);
        if (prod ? isAnyPetStoreProduct(prod) : batch.category === 'pet_accessories') return false;
      }
      if (!q) return true;
      return (
        batch.productName.toLowerCase().includes(q) ||
        batch.batchNumber.toLowerCase().includes(q) ||
        (batch.manufacturer && batch.manufacturer.toLowerCase().includes(q)) ||
        batch.expiryDate.toLowerCase().includes(q)
      );
    });
  }, [activeBatchesWithDays, timeframe, customFrom, customTo, categoryFilter, search, productById]);

  const summary = useMemo(() => {
    let units = 0;
    let expiredCount = 0;
    let critical30Count = 0;
    let valueAtRisk = 0;
    for (const { batch, days } of filteredBatches) {
      units += batch.quantity;
      if (days < 0) expiredCount += 1;
      else if (days <= 30) critical30Count += 1;
      const unitVal = isAdmin ? batch.purchaseRate || batch.mrp : batch.mrp;
      valueAtRisk += batch.quantity * unitVal;
    }
    return {
      batchesCount: filteredBatches.length,
      units,
      expiredCount,
      critical30Count,
      valueAtRisk,
    };
  }, [filteredBatches, isAdmin]);

  const handleExportNearExpiryCSV = () => {
    if (filteredBatches.length === 0) {
      onNotify?.(
        lang === 'te'
          ? 'ఎగుమతి చేయడానికి ఈ కాలపరిమితిలో బ్యాచ్‌లు లేవు.'
          : 'No batches match this expiry time window to export.'
      );
      return;
    }
    const rows = filteredBatches.map(({ batch, days }) => ({
      'Product Name': batch.productName,
      Category: categoryLabel(batch.category),
      Manufacturer: batch.manufacturer || '',
      'Batch Number': batch.batchNumber,
      'Expiry Date': batch.expiryDate,
      'Days Remaining': days,
      Status:
        days < 0
          ? 'Expired'
          : days <= 15
          ? 'Critical (<=15d)'
          : days <= 30
          ? 'Urgent (<=30d)'
          : days <= 90
          ? 'Near Expiry'
          : 'Watchlist',
      'Available Qty': batch.quantity,
      MRP: batch.mrp.toFixed(2),
      ...(isAdmin
        ? {
            'Purchase Rate': batch.purchaseRate.toFixed(2),
            'Cost Value at Risk': (batch.quantity * batch.purchaseRate).toFixed(2),
          }
        : {
            'MRP Value at Risk': (batch.quantity * batch.mrp).toFixed(2),
          }),
    }));
    exportToCSV(rows, `SK_Vet_Near_Expiry_${timeframe}_${todayISO()}`);
    onNotify?.(
      lang === 'te'
        ? `${rows.length} గడువు బ్యాచ్‌లు CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} near-expiry ${rows.length === 1 ? 'batch' : 'batches'} (${activeWindowMeta.longEn}) to CSV.`
    );
  };

  return (
    <div>
      {/* Header & Uniform Expiry Timeline Selector */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 space-y-3 bg-slate-50/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900">
              {lang === 'te' ? 'గడువు దగ్గర ఉన్న బ్యాచ్‌లు' : 'Near Expiry & Expired Batches'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te'
                ? 'వేర్వేరు కాలపరిమితుల వారీగా గడువు ముగిసే మందులను పరిశీలించండి'
                : 'Filter active batches by expiry horizon to prioritize clearance, returns, or disposal'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <UniformTimelineBar
              options={EXPIRY_TIMELINE_OPTIONS}
              value={timeframe}
              onChange={(next) => setTimeframe(next as ExpiryTimeline)}
              counts={windowCounts}
              lang={lang}
              ariaLabel={lang === 'te' ? 'గడువు కాల వ్యవధి' : 'Expiry timeline'}
              customFrom={customFrom}
              customTo={customTo}
              onCustomFromChange={setCustomFrom}
              onCustomToChange={setCustomTo}
            />
            <button
              type="button"
              onClick={handleExportNearExpiryCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              {lang === 'te' ? 'CSV ఎగుమతి' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* Uniform Category Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter near expiry by category"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
          >
            {(
              [
                {
                  id: 'all',
                  label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                  activeCls: 'bg-slate-900 text-white shadow-xs',
                },
                {
                  id: 'pharmacy',
                  label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                  activeCls: 'bg-emerald-600 text-white shadow-xs',
                },
                {
                  id: 'pet_store',
                  label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                  activeCls: 'bg-amber-500 text-white shadow-xs',
                },
              ] as const
            ).map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`w-full min-h-[36px] inline-flex items-center justify-center px-2.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? cat.activeCls
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>
          <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === 'te'
                  ? 'ఉత్పత్తి పేరు, బ్యాచ్ నంబర్ వెతకండి...'
                  : 'Search product, batch number, brand...'
              }
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
            />
          </div>
        </div>
      </div>

      {/* Single-Elevation Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60">
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te' ? 'ఈ కాలపరిమితిలో బ్యాచ్‌లు' : `Batches (${activeWindowMeta.longEn})`}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-slate-900">
            {summary.batchesCount}
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te' ? 'మొత్తం యూనిట్లు' : 'Units in Window'}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-slate-900">
            {summary.units.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te' ? 'గడువు ముగిసిన / ≤30 రోజులు' : 'Expired / Critical ≤30d'}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-rose-700">
            {summary.expiredCount}{' '}
            <span className="text-xs font-normal text-slate-500">/</span>{' '}
            <span className="text-amber-700">{summary.critical30Count}</span>
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {isAdmin
              ? lang === 'te'
                ? 'ప్రమాదంలో ఉన్న స్టాక్ విలువ'
                : 'Stock Value at Risk (Cost)'
              : lang === 'te'
              ? 'MRP విలువ'
              : 'Stock Value at Risk (MRP)'}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-slate-900">
            {formatCurrency(summary.valueAtRisk)}
          </p>
        </div>
      </div>

      {/* Data Table */}
      {filteredBatches.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-2.5">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {lang === 'te'
              ? `${activeWindowMeta.longTe} కాలపరిమితిలో గడువు ముగిసే బ్యాచ్‌లు లేవు.`
              : `No active batches expiring in ${activeWindowMeta.longEn}.`}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'te'
              ? 'ఎక్కువ కాలపరిమితిని ఎంచుకుని రాబోయే గడువు బ్యాచ్‌లను తనిఖీ చేయండి.'
              : 'Switch to a wider horizon to inspect upcoming expiry batches ahead of schedule.'}
          </p>
          {timeframe !== '12m' && windowCounts['12m'] > 0 && (
            <button
              type="button"
              onClick={() => setTimeframe('12m')}
              className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
              {lang === 'te'
                ? `12M విండో చూడండి (${windowCounts['12m']})`
                : `View 12M Window (${windowCounts['12m']})`}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'మందు / ఉత్పత్తి' : 'Medicine / Product'}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'బ్యాచ్ #' : 'Batch #'}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'గడువు తేదీ' : 'Expiry Date'}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'మిగిలిన సమయం' : 'Time Remaining'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'స్టాక్' : 'Avail Qty'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {isAdmin
                    ? lang === 'te'
                      ? 'విలువ (కొనుగోలు)'
                      : 'Cost Value'
                    : lang === 'te'
                    ? 'విలువ (MRP)'
                    : 'MRP Value'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'చర్యలు' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredBatches.map(({ batch, days }) => {
                const prod = productById.get(batch.productId);
                const isExpired = days < 0;
                const isCritical = days >= 0 && days <= 30;
                const isNear = days > 30 && days <= 90;
                const rowValue = batch.quantity * (isAdmin ? batch.purchaseRate || batch.mrp : batch.mrp);

                return (
                  <tr
                    key={batch.id}
                    className={
                      isExpired
                        ? 'bg-rose-50/45 hover:bg-rose-50/75'
                        : isCritical
                        ? 'bg-amber-50/35 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{batch.productName}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        <span className="font-medium text-slate-600">
                          {categoryLabel(batch.category)}
                        </span>
                        {batch.manufacturer ? ` · ${batch.manufacturer}` : ''}
                        {batch.packSize ? ` · ${batch.packSize}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono-num font-semibold text-slate-800 whitespace-nowrap">
                      {batch.batchNumber}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-700 whitespace-nowrap">
                      {batch.expiryDate}
                    </td>
                    <td className="px-4 py-3 font-mono-num whitespace-nowrap">
                      {isExpired ? (
                        <span className="font-bold text-rose-700">
                          {lang === 'te'
                            ? `గడువు ముగిసింది (${Math.abs(days)} రోజుల క్రితం)`
                            : `Expired · ${Math.abs(days)}d ago`}
                        </span>
                      ) : isCritical ? (
                        <span className="font-bold text-rose-600">
                          {lang === 'te'
                            ? `అత్యవసరం · ${days} రోజులు`
                            : `Critical · ${days}d left`}
                        </span>
                      ) : isNear ? (
                        <span className="font-semibold text-amber-700">
                          {lang === 'te'
                            ? `దగ్గరలో · ${days} రోజులు`
                            : `Near Expiry · ${days}d left`}
                        </span>
                      ) : (
                        <span className="font-medium text-slate-700">
                          {lang === 'te' ? `${days} రోజులు మిగిలాయి` : `${days}d left`}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {batch.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num tabular-nums text-slate-700 whitespace-nowrap">
                      {formatCurrency(rowValue)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {isAdmin && onRestockInPurchases && prod && (
                        <button
                          type="button"
                          onClick={() =>
                            onRestockInPurchases(
                              [buildRestockPurchaseRow(prod)],
                              `Replacing expiring batch ${batch.batchNumber} of ${prod.name}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer mr-1 transition-colors"
                          title="Order fresh replacement stock in Purchases"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'te' ? 'రీస్టాక్' : 'Restock'}</span>
                        </button>
                      )}
                      {prod && (
                        <button
                          type="button"
                          onClick={() =>
                            onPrintLabels([
                              {
                                product: prod,
                                batch,
                                copies: Math.min(24, Math.max(1, batch.quantity)),
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer mr-0.5 transition-colors"
                          title="Print batch label"
                        >
                          <Barcode className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onInspectHistory({
                            productId: batch.productId,
                            batchNumber: batch.batchNumber,
                          })
                        }
                        className="inline-flex items-center gap-1 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer mr-1 transition-colors"
                        title="View Batch Movement History"
                      >
                        <History className="w-3.5 h-3.5 shrink-0" />
                      </button>
                      {isAdmin && onAdjustBatch && (
                        <button
                          type="button"
                          onClick={() => onAdjustBatch(batch)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-colors"
                        >
                          {lang === 'te' ? 'సర్దుబాటు' : 'Adjust'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function LowStockTabPanel({
  lang,
  isAdmin,
  products,
  batches,
  sales,
  stockLedger,
  categoryLabel,
  onInspectHistory,
  onPrintLabels,
  onRestockInPurchases,
  onNotify,
}: LowStockTabPanelProps) {
  const [timeframe, setTimeframe] = useState<LowStockTimeframe>('30d');
  const [customFrom, setCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [customTo, setCustomTo] = useState<string>(() => todayISO());
  const [statusFilter, setStatusFilter] = useState<LowStockStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const activeWindowMeta =
    STOCK_TIMELINE_OPTIONS.find((w) => w.id === timeframe) || STOCK_TIMELINE_OPTIONS[2];

  // Map active batch counts & last stock movement timestamp per product
  const productMetaMap = useMemo(() => {
    const batchCount = new Map<string, number>();
    for (const b of batches) {
      if (b.quantity > 0) {
        batchCount.set(b.productId, (batchCount.get(b.productId) || 0) + 1);
      }
    }

    const lastActivity = new Map<string, Date>();
    for (const entry of stockLedger) {
      const dt = entry.createdAt?.toDate?.() || null;
      if (!dt) continue;
      const prev = lastActivity.get(entry.productId);
      if (!prev || dt.getTime() > prev.getTime()) {
        lastActivity.set(entry.productId, dt);
      }
    }

    return { batchCount, lastActivity };
  }, [batches, stockLedger]);

  // Precompute sales consumption for every low-stock timeframe so window badges are accurate
  const salesAnalysis = useMemo(() => {
    const nowMs = Date.now();
    const earliestSaleMs = sales.reduce<number | null>((min, inv) => {
      const ms = parseDateMs(inv.invoiceDate);
      if (ms === null) return min;
      return min === null || ms < min ? ms : min;
    }, null);
    const allSpanDays = earliestSaleMs
      ? Math.max(1, Math.ceil((nowMs - earliestSaleMs) / (1000 * 60 * 60 * 24)))
      : 30;

    const customBounds = resolveCustomDateBounds(customFrom, customTo);

    const computeForWindow = (winId: LowStockTimeframe) => {
      const win = STOCK_TIMELINE_OPTIONS.find((w) => w.id === winId) || STOCK_TIMELINE_OPTIONS[2];
      const isCustom = winId === 'custom';
      const windowDays = isCustom ? customBounds.spanDays : win.days ?? allSpanDays;
      const cutoffMs = isCustom
        ? customBounds.startMs
        : win.days !== null
        ? nowMs - win.days * 24 * 60 * 60 * 1000
        : null;
      const endMs = isCustom ? customBounds.endMs : null;
      const soldByProduct = new Map<string, number>();

      for (const inv of sales) {
        if (inv.status === 'returned') continue;
        const invMs = parseDateMs(inv.invoiceDate);
        if (cutoffMs !== null && (invMs === null || invMs < cutoffMs)) continue;
        if (endMs !== null && (invMs === null || invMs > endMs)) continue;
        for (const item of inv.items || []) {
          const qty = (Number(item.qty) || 0) + (Number(item.freeQty) || 0);
          if (qty <= 0) continue;
          soldByProduct.set(item.productId, (soldByProduct.get(item.productId) || 0) + qty);
        }
      }

      const coverDays = isCustom ? customBounds.spanDays : win.days ?? 30;
      const depletingThresholdDays = isCustom ? customBounds.spanDays : win.days;

      const rows = products
        .filter((p) => p.active)
        .map((p) => {
          const soldQty = soldByProduct.get(p.id) || 0;
          const dailyRate = soldQty / Math.max(1, windowDays);
          const isOut = p.totalStock <= 0;
          const isBelowMin = p.totalStock > 0 && p.totalStock < p.minStockLevel;
          const estDaysLeft = isOut
            ? 0
            : dailyRate > 0
            ? Math.floor(p.totalStock / dailyRate)
            : null;
          const isDepletingInWindow =
            !isOut &&
            !isBelowMin &&
            estDaysLeft !== null &&
            depletingThresholdDays !== null &&
            estDaysLeft <= depletingThresholdDays;

          const minDeficit = Math.max(0, p.minStockLevel - p.totalStock);
          const demandTarget = dailyRate > 0 ? Math.ceil(dailyRate * coverDays) : 0;
          const targetStock = Math.max(p.minStockLevel, demandTarget);
          const suggestedReorder = Math.max(
            minDeficit,
            targetStock - p.totalStock,
            isOut ? Math.max(1, p.minStockLevel || 10) : 0
          );
          const fillPercent =
            p.minStockLevel > 0
              ? Math.min(100, Math.round((p.totalStock / p.minStockLevel) * 100))
              : p.totalStock > 0
              ? 100
              : 0;

          return {
            product: p,
            soldQty,
            dailyRate,
            estDaysLeft,
            isOut,
            isBelowMin,
            isDepletingInWindow,
            shortfall: minDeficit,
            suggestedReorder,
            fillPercent,
            activeBatches: productMetaMap.batchCount.get(p.id) || 0,
            lastActivity: productMetaMap.lastActivity.get(p.id) || null,
          };
        })
        .filter((r) => r.isOut || r.isBelowMin || r.isDepletingInWindow)
        .sort((a, b) => {
          // Out of stock first, then lowest runway days, then largest shortfall
          if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
          const aRunway = a.estDaysLeft ?? 99999;
          const bRunway = b.estDaysLeft ?? 99999;
          if (aRunway !== bRunway) return aRunway - bRunway;
          return b.shortfall - a.shortfall;
        });

      return { rows, windowDays };
    };

    const countsByWindow = {} as Record<LowStockTimeframe, number>;
    for (const w of STOCK_TIMELINE_OPTIONS) {
      countsByWindow[w.id] = computeForWindow(w.id).rows.length;
    }

    return {
      countsByWindow,
      current: computeForWindow(timeframe),
    };
  }, [products, sales, timeframe, customFrom, customTo, productMetaMap]);

  const statusCounts = useMemo(() => {
    let out = 0;
    let below = 0;
    let depleting = 0;
    for (const r of salesAnalysis.current.rows) {
      if (r.isOut) out += 1;
      else if (r.isBelowMin) below += 1;
      else if (r.isDepletingInWindow) depleting += 1;
    }
    return {
      all: salesAnalysis.current.rows.length,
      out_of_stock: out,
      below_min: below,
      depleting,
    };
  }, [salesAnalysis.current.rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return salesAnalysis.current.rows.filter((r) => {
      if (statusFilter === 'out_of_stock' && !r.isOut) return false;
      if (statusFilter === 'below_min' && !r.isBelowMin) return false;
      if (statusFilter === 'depleting' && !r.isDepletingInWindow) return false;
      if (categoryFilter === 'pet_store' && !isAnyPetStoreProduct(r.product)) return false;
      if (categoryFilter === 'pharmacy' && isAnyPetStoreProduct(r.product)) return false;
      if (!q) return true;
      return (
        r.product.name.toLowerCase().includes(q) ||
        r.product.manufacturer.toLowerCase().includes(q) ||
        (r.product.barcode && r.product.barcode.toLowerCase().includes(q))
      );
    });
  }, [salesAnalysis.current.rows, statusFilter, categoryFilter, search]);

  const summary = useMemo(() => {
    let outCount = 0;
    let belowMinCount = 0;
    let soldUnits = 0;
    let totalReorder = 0;
    for (const r of filteredRows) {
      if (r.isOut) outCount += 1;
      else if (r.isBelowMin) belowMinCount += 1;
      soldUnits += r.soldQty;
      totalReorder += r.suggestedReorder;
    }
    return { outCount, belowMinCount, soldUnits, totalReorder };
  }, [filteredRows]);

  const handleExportLowStockCSV = () => {
    if (filteredRows.length === 0) {
      onNotify?.(
        lang === 'te'
          ? 'ఎగుమతి చేయడానికి తక్కువ స్టాక్ మందులు లేవు.'
          : 'No low-stock products match this filter to export.'
      );
      return;
    }
    const rows = filteredRows.map((r) => ({
      'Product Name': r.product.name,
      Category: categoryLabel(r.product.category),
      Manufacturer: r.product.manufacturer,
      'Current Stock': r.product.totalStock,
      'Min Stock Level': r.product.minStockLevel,
      Shortfall: r.shortfall,
      [`Sold (${activeWindowMeta.label})`]: r.soldQty,
      'Avg Daily Sales': r.dailyRate.toFixed(2),
      'Est. Days Left':
        r.isOut ? '0 (Out of Stock)' : r.estDaysLeft !== null ? `${r.estDaysLeft} days` : 'No sales',
      'Suggested Reorder Qty': r.suggestedReorder,
      Status: r.isOut
        ? 'Out of Stock'
        : r.isBelowMin
        ? 'Below Min Level'
        : `Depleting within ${activeWindowMeta.longEn}`,
    }));
    exportToCSV(rows, `SK_Vet_Low_Stock_${timeframe}_${todayISO()}`);
    onNotify?.(
      lang === 'te'
        ? `${rows.length} తక్కువ స్టాక్ ఉత్పత్తులు CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} low-stock ${rows.length === 1 ? 'item' : 'items'} (${activeWindowMeta.longEn} demand) to CSV.`
    );
  };

  const handleRestockAllVisible = () => {
    if (!onRestockInPurchases || filteredRows.length === 0) return;
    const rows = filteredRows
      .filter((r) => r.suggestedReorder > 0)
      .map((r) => buildRestockPurchaseRow(r.product, r.suggestedReorder));
    if (rows.length === 0) return;
    onRestockInPurchases(
      rows,
      `Low Stock Restock (${activeWindowMeta.longEn} forecast · ${rows.length} ${rows.length === 1 ? 'item' : 'items'})`
    );
  };

  return (
    <div>
      {/* Header & Uniform Demand Timeline Selector */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 space-y-3 bg-slate-50/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900">
              {lang === 'te' ? 'తక్కువ స్టాక్ & రీస్టాక్ అంచనా' : 'Low Stock & Reorder Runway'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te'
                ? 'ఎంచుకున్న కాలపరిమితి అమ్మకాల వేగం ఆధారంగా మిగిలిన రోజులు మరియు రీస్టాక్ పరిమాణం చూడండి'
                : 'Analyze stock shortages, sales velocity, and days-of-stock runway across uniform timelines'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <UniformTimelineBar
              options={STOCK_TIMELINE_OPTIONS}
              value={timeframe}
              onChange={(next) => setTimeframe(next as StockTimeline)}
              counts={salesAnalysis.countsByWindow}
              lang={lang}
              ariaLabel={lang === 'te' ? 'డిమాండ్ కాల వ్యవధి' : 'Demand timeline'}
              customFrom={customFrom}
              customTo={customTo}
              onCustomFromChange={setCustomFrom}
              onCustomToChange={setCustomTo}
            />
            {isAdmin && onRestockInPurchases && filteredRows.length > 0 && (
              <button
                type="button"
                onClick={handleRestockAllVisible}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                {lang === 'te'
                  ? `అన్ని రీస్టాక్ (${filteredRows.length})`
                  : `Restock All (${filteredRows.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={handleExportLowStockCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              {lang === 'te' ? 'CSV ఎగుమతి' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* Uniform Category Tabs + Search + Uniform Status Sub-filter */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
            <div
              role="tablist"
              aria-label="Filter low stock by category"
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
            >
              {(
                [
                  {
                    id: 'all',
                    label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                    activeCls: 'bg-slate-900 text-white shadow-xs',
                  },
                  {
                    id: 'pharmacy',
                    label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                    activeCls: 'bg-emerald-600 text-white shadow-xs',
                  },
                  {
                    id: 'pet_store',
                    label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                    activeCls: 'bg-amber-500 text-white shadow-xs',
                  },
                ] as const
              ).map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`w-full min-h-[36px] inline-flex items-center justify-center px-2.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? cat.activeCls
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/80'
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  lang === 'te'
                    ? 'ఉత్పత్తి పేరు, బార్‌కోడ్ వెతకండి...'
                    : 'Search product, brand, barcode...'
                }
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
            {(
              [
                { id: 'all', label: lang === 'te' ? 'అన్నీ' : 'All', count: statusCounts.all },
                {
                  id: 'out_of_stock',
                  label: lang === 'te' ? 'స్టాక్ లేదు' : 'Out of Stock',
                  count: statusCounts.out_of_stock,
                },
                {
                  id: 'below_min',
                  label: lang === 'te' ? 'కనిష్టం కంటే తక్కువ' : 'Below Min',
                  count: statusCounts.below_min,
                },
                ...(timeframe !== 'all'
                  ? [
                      {
                        id: 'depleting' as const,
                        label:
                          lang === 'te'
                            ? `${activeWindowMeta.teLabel}లో అయిపోతాయి`
                            : `≤ ${activeWindowMeta.label}`,
                        count: statusCounts.depleting,
                      },
                    ]
                  : []),
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span className="font-mono-num tabular-nums text-[11px] text-slate-500">
                  ({opt.count})
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Single-Elevation Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60">
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te' ? 'స్టాక్ లేనివి (0)' : 'Out of Stock (0)'}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-rose-700">
            {summary.outCount}
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te' ? 'కనిష్ట స్థాయి కంటే తక్కువ' : 'Below Min Level'}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-amber-700">
            {summary.belowMinCount}
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te'
              ? `${activeWindowMeta.longTe} అమ్మకాలు`
              : `Sold in ${activeWindowMeta.longEn}`}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-slate-900">
            {summary.soldUnits.toLocaleString('en-IN')}{' '}
            <span className="text-xs font-normal text-slate-500">units</span>
          </p>
        </div>
        <div className="px-4 py-3 summary-tile-hover hover:bg-white">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'te'
              ? `సూచించిన రీస్టాక్ (${activeWindowMeta.teLabel})`
              : `Suggested Reorder (${activeWindowMeta.label})`}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-emerald-700">
            +{summary.totalReorder.toLocaleString('en-IN')}{' '}
            <span className="text-xs font-normal text-slate-500">units</span>
          </p>
        </div>
      </div>

      {/* Data Table */}
      {filteredRows.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {lang === 'te'
              ? 'ఈ ఫిల్టర్‌లో తక్కువ స్టాక్ మందులు ఏవీ లేవు.'
              : 'All products are comfortably stocked for this time window.'}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'te'
              ? 'వేరే కాలపరిమితి లేదా వర్గాన్ని ఎంచుకుని తనిఖీ చేయండి.'
              : 'Try switching to a longer demand window (60d / 90d) to spot upcoming reorder needs early.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'మందు / ఉత్పత్తి' : 'Medicine / Product'}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'స్టాక్ / కనిష్టం' : 'Stock / Min'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {lang === 'te'
                    ? `అమ్మకాలు (${activeWindowMeta.teLabel})`
                    : `Sold (${activeWindowMeta.label})`}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'మిగిలిన రోజుల అంచనా' : 'Est. Runway'}
                </th>
                <th className="text-left px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'చివరి కదలిక' : 'Last Activity'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'రీస్టాక్ సూచన' : 'Reorder Qty'}
                </th>
                <th className="text-right px-4 py-2.5 font-semibold">
                  {lang === 'te' ? 'చర్యలు' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.map((row) => {
                const {
                  product: p,
                  soldQty,
                  dailyRate,
                  estDaysLeft,
                  isOut,
                  isBelowMin,
                  shortfall,
                  suggestedReorder,
                  fillPercent,
                  activeBatches,
                  lastActivity,
                } = row;

                return (
                  <tr
                    key={p.id}
                    className={
                      isOut
                        ? 'bg-rose-50/40 hover:bg-rose-50/70'
                        : isBelowMin
                        ? 'bg-amber-50/30 hover:bg-amber-50/60'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <Package className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-medium text-slate-600">
                              {categoryLabel(p.category)}
                            </span>
                            {p.manufacturer ? ` · ${p.manufacturer}` : ''}
                            {` · ${activeBatches} ${activeBatches === 1 ? 'batch' : 'batches'}`}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-mono-num tabular-nums">
                        <span
                          className={`font-bold ${
                            isOut
                              ? 'text-rose-700'
                              : isBelowMin
                              ? 'text-amber-800'
                              : 'text-slate-900'
                          }`}
                        >
                          {p.totalStock}
                        </span>
                        <span className="text-slate-500">/</span>
                        <span className="text-slate-600">
                          {p.minStockLevel} {p.unit}
                        </span>
                        {shortfall > 0 && (
                          <span className="text-[11px] font-semibold text-rose-600">
                            (−{shortfall})
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isOut
                              ? 'bg-rose-600'
                              : isBelowMin
                              ? 'bg-amber-500'
                              : 'bg-slate-400'
                          }`}
                          style={{ width: `${Math.max(isOut ? 0 : 8, fillPercent)}%` }}
                        />
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right font-mono-num tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{soldQty}</p>
                      <p className="text-[11px] text-slate-500">
                        {dailyRate > 0 ? `${dailyRate.toFixed(1)}/day` : '0/day'}
                      </p>
                    </td>

                    <td className="px-4 py-3 font-mono-num whitespace-nowrap">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {lang === 'te' ? 'స్టాక్ అయిపోయింది' : 'Out of Stock'}
                        </span>
                      ) : estDaysLeft !== null ? (
                        <span
                          className={`font-semibold ${
                            estDaysLeft <= 7
                              ? 'text-rose-600'
                              : estDaysLeft <= 30
                              ? 'text-amber-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {lang === 'te'
                            ? `~${estDaysLeft} రోజులు మిగిలాయి`
                            : `~${estDaysLeft}d left`}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          {isBelowMin
                            ? lang === 'te'
                              ? 'కనిష్టం కంటే తక్కువ'
                              : 'Below min · No recent sales'
                            : lang === 'te'
                            ? 'అమ్మకాలు లేవు'
                            : 'No sales in window'}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-slate-600 font-mono-num whitespace-nowrap">
                      {formatRelativeTime(lastActivity, lang)}
                    </td>

                    <td className="px-4 py-3 text-right font-mono-num tabular-nums whitespace-nowrap">
                      <span className="font-bold text-emerald-700">
                        +{suggestedReorder}
                      </span>{' '}
                      <span className="text-[11px] text-slate-500">{p.unit}</span>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {isAdmin && onRestockInPurchases && (
                        <button
                          type="button"
                          onClick={() =>
                            onRestockInPurchases(
                              [buildRestockPurchaseRow(p, Math.max(1, suggestedReorder))],
                              `Restocking ${p.name} (${activeWindowMeta.longEn} demand forecast)`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer mr-1 transition-colors"
                          title="Add to Purchase Invoice"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'te' ? 'రీస్టాక్' : 'Restock'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintLabels([{ product: p, copies: 4 }])}
                        className="inline-flex items-center gap-1 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer mr-0.5 transition-colors"
                        title="Print barcode label"
                      >
                        <Barcode className="w-3.5 h-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectHistory({ productId: p.id })}
                        className="inline-flex items-center gap-1 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors"
                        title="View Stock Movement History"
                      >
                        <History className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
