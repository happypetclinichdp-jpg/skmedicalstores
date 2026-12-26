import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ShoppingBag,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  AppTab,
  InventoryBatch,
  Language,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
} from '../types';
import { daysUntilExpiry, formatCurrency, formatDateShort, round2 } from '../utils/calculations';

interface PriorityItem {
  product: Product;
  nearExpiryBatches: (InventoryBatch & { daysLeft: number })[];
  nearestBatch: InventoryBatch & { daysLeft: number };
  expiringUnits: number;
  stockDeficit: number;
  expiringCostValue: number;
  isUrgent: boolean; // < 30 days left
}

interface Props {
  products: Product[];
  batches: InventoryBatch[];
  isAdmin: boolean;
  lang: Language;
  onNavigate: (tab: AppTab) => void;
}

export function PriorityActionPanel({
  products,
  batches,
  isAdmin,
  lang,
  onNavigate,
}: Props) {
  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  const priorityItems = useMemo<PriorityItem[]>(() => {
    // Group stocked near-expiry batches (0..90 days remaining) by productId
    const nearByProduct = new Map<string, (InventoryBatch & { daysLeft: number })[]>();
    for (const b of batches) {
      if (b.quantity <= 0) continue;
      const daysLeft = daysUntilExpiry(b.expiryDate);
      if (daysLeft < 0 || daysLeft > 90) continue;
      const list = nearByProduct.get(b.productId);
      const entry = { ...b, daysLeft };
      if (list) list.push(entry);
      else nearByProduct.set(b.productId, [entry]);
    }

    const items: PriorityItem[] = [];
    for (const p of products) {
      if (!p.active) continue;
      // Condition 1: Low Stock (current stock strictly below minimum stock level)
      if (p.totalStock >= p.minStockLevel) continue;
      // Condition 2: Near Expiry (has at least one active batch expiring within 0..90 days)
      const nearBatches = nearByProduct.get(p.id);
      if (!nearBatches || nearBatches.length === 0) continue;

      nearBatches.sort((a, b) => a.daysLeft - b.daysLeft);
      const nearestBatch = nearBatches[0];
      const expiringUnits = nearBatches.reduce((sum, b) => sum + b.quantity, 0);
      const expiringCostValue = round2(
        nearBatches.reduce((sum, b) => sum + b.quantity * (b.purchaseRate || 0), 0)
      );

      items.push({
        product: p,
        nearExpiryBatches: nearBatches,
        nearestBatch,
        expiringUnits,
        stockDeficit: Math.max(1, p.minStockLevel - p.totalStock),
        expiringCostValue,
        isUrgent: nearestBatch.daysLeft < 30,
      });
    }

    // Most urgent expiry first, then largest stock shortfall
    return items.sort(
      (a, b) =>
        a.nearestBatch.daysLeft - b.nearestBatch.daysLeft ||
        b.stockDeficit - a.stockDeficit
    );
  }, [products, batches]);

  const summary = useMemo(() => {
    const urgentCount = priorityItems.filter((i) => i.isUrgent).length;
    const totalExpiringUnits = priorityItems.reduce((acc, i) => acc + i.expiringUnits, 0);
    const totalReorderUnits = priorityItems.reduce((acc, i) => acc + i.stockDeficit, 0);
    const totalCostAtRisk = round2(
      priorityItems.reduce((acc, i) => acc + i.expiringCostValue, 0)
    );
    return { urgentCount, totalExpiringUnits, totalReorderUnits, totalCostAtRisk };
  }, [priorityItems]);

  return (
    <section
      aria-label={lang === 'te' ? 'తక్షణ చర్యలు' : 'Priority Action'}
      className={`rounded-xl border overflow-hidden ${
        priorityItems.length > 0
          ? 'bg-white border-red-200'
          : 'bg-white border-slate-200'
      }`}
    >
      {/* Header */}
      <div
        className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
          priorityItems.length > 0
            ? 'bg-red-50/70 border-red-200'
            : 'bg-slate-50/70 border-slate-100'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              priorityItems.length > 0
                ? 'bg-red-600 text-white'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {priorityItems.length > 0 ? (
              <Sparkles className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                {lang === 'te' ? 'తక్షణ చర్యలు (Priority Action)' : 'Priority Action'}
              </h2>
              {priorityItems.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold text-red-800 bg-red-100 border border-red-200 rounded-md whitespace-nowrap alert-badge-pulse-rose">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
                  </span>
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {priorityItems.length}{' '}
                  {lang === 'te'
                    ? 'ద్వంద్వ రిస్క్ అంశాలు'
                    : priorityItems.length === 1
                    ? 'Dual-Risk Item'
                    : 'Dual-Risk Items'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'te'
                ? 'తక్కువ స్టాక్ మరియు త్వరలో గడువు ముగిసే (≤90 రోజులు) మందులు — వెంటనే రీఆర్డర్ లేదా డిస్కౌంట్ ప్రమోషన్ కోసం ప్రాధాన్యత ఇవ్వండి'
                : 'Medicines that are simultaneously Low Stock and Near Expiry (≤90 days) — prioritize immediate reordering and promotional clearance'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {priorityItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num text-slate-700 mr-1">
              <span className="px-2 py-1 bg-white border border-red-200 rounded-md whitespace-nowrap">
                {summary.totalExpiringUnits} expiring units
              </span>
              <span className="px-2 py-1 bg-white border border-amber-200 rounded-md whitespace-nowrap">
                +{summary.totalReorderUnits} min reorder
              </span>
              {isAdmin && (
                <span className="px-2 py-1 bg-white border border-purple-200 text-purple-900 rounded-md whitespace-nowrap font-semibold">
                  {formatCurrency(summary.totalCostAtRisk)} at risk
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'te' ? 'అలర్ట్‌లు చూడండి' : 'View Inventory'}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {priorityItems.length === 0 ? (
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {lang === 'te'
                ? 'ప్రస్తుతం ఏ ఉత్పత్తి కూడా ఒకేసారి తక్కువ స్టాక్ మరియు త్వరలో గడువు ముగిసే స్థితిలో లేదు.'
                : 'No products currently overlap both Low Stock and Near Expiry — no urgent dual-risk actions required.'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            {lang === 'te' ? 'స్వయంచాలకంగా పర్యవేక్షించబడుతుంది' : 'Monitored automatically'}
          </span>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {priorityItems.map((item) => {
            const { product, nearestBatch, expiringUnits, stockDeficit, expiringCostValue, isUrgent } =
              item;
            return (
              <div
                key={product.id}
                className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-red-50/30 transition-colors"
              >
                {/* Left: Product identity + Dual Risk Badges */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-sm text-slate-900 truncate">
                      {product.name}
                    </p>
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-md whitespace-nowrap shrink-0 alert-badge-pulse-amber">
                      <span className="relative flex h-1.5 w-1.5 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-600" />
                      </span>
                      <AlertTriangle className="w-3 h-3 shrink-0 text-amber-700" />
                      {lang === 'te' ? 'తక్కువ స్టాక్' : 'Low Stock'}: {product.totalStock}/
                      {product.minStockLevel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold border rounded-md whitespace-nowrap shrink-0 ${
                        isUrgent
                          ? 'text-white bg-red-600 border-red-700 alert-badge-pulse-rose'
                          : 'text-orange-800 bg-orange-50 border-orange-200 alert-badge-pulse-orange'
                      }`}
                    >
                      <span className="relative flex h-1.5 w-1.5 shrink-0">
                        <span
                          className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                            isUrgent ? 'bg-white' : 'bg-orange-400'
                          }`}
                        />
                        <span
                          className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                            isUrgent ? 'bg-white' : 'bg-orange-600'
                          }`}
                        />
                      </span>
                      <Clock className="w-3 h-3 shrink-0" />
                      {lang === 'te' ? 'గడువు' : 'Expires in'} {nearestBatch.daysLeft}d (
                      {formatDateShort(nearestBatch.expiryDate)})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>
                      {product.manufacturer} · {categoryLabel(product.category)}
                    </span>
                    <span className="font-mono-num text-slate-700">
                      Batch <strong>{nearestBatch.batchNumber}</strong>
                      {item.nearExpiryBatches.length > 1 &&
                        ` (+${item.nearExpiryBatches.length - 1} more)`}
                    </span>
                    <span className="font-mono-num text-slate-700">
                      Expiring Qty: <strong>{expiringUnits}</strong>
                    </span>
                    <span className="font-mono-num text-slate-700">
                      Shortfall: <strong className="text-red-700">-{stockDeficit}</strong>
                    </span>
                    {isAdmin && (
                      <span className="font-mono-num text-purple-800">
                        Risk Cost: <strong>{formatCurrency(expiringCostValue)}</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Right: Recommended Action + Quick Navigation Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap ${
                      isUrgent
                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {isUrgent
                      ? lang === 'te'
                        ? 'తక్షణ ప్రమోషన్ + రీఆర్డర్'
                        : 'Urgent Promo + Reorder'
                      : lang === 'te'
                      ? 'ప్రమోషన్ & రీఆర్డర్'
                      : 'Promote & Reorder'}
                  </span>

                  <button
                    type="button"
                    onClick={() => onNavigate('billing')}
                    title={
                      lang === 'te'
                        ? 'త్వరలో గడువు ముగిసే బ్యాచ్‌ను డిస్కౌంట్ బిల్లింగ్ ద్వారా క్లియర్ చేయండి'
                        : 'Open Billing to sell or discount expiring stock'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    {lang === 'te' ? 'ప్రమోట్ / బిల్' : 'Promote'}
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onNavigate('purchases')}
                      title={
                        lang === 'te'
                          ? 'కొత్త స్టాక్ రీఆర్డర్ కోసం కొనుగోలు ఇన్‌వాయిస్ తెరవండి'
                          : `Reorder at least ${stockDeficit} fresh units in Purchases`
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                      {lang === 'te' ? 'రీఆర్డర్' : 'Reorder'} (+{stockDeficit})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
