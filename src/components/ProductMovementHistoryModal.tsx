import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Download,
  History,
  MinusCircle,
  Package,
  PlusCircle,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  InventoryBatch,
  Product,
  PRODUCT_CATEGORIES,
  StockLedgerEntry,
} from '../types';
import { adjustBatchStock } from '../services/shopService';
import { todayISO } from '../utils/calculations';
import { exportToCSV } from '../utils/exportUtils';

type MovementFilter = 'all' | 'purchase' | 'sale' | 'adjustment' | 'return';
type DateRangeFilter = 'all' | '7d' | '30d' | '90d';

interface ProductMovementHistoryModalProps {
  product: Product;
  initialBatchNumber?: string;
  onClose: () => void;
}

export function ProductMovementHistoryModal({
  product,
  initialBatchNumber = 'all',
  onClose,
}: ProductMovementHistoryModalProps) {
  const { shop, operator, isAdmin, lang, batches, stockLedger } = useShop();

  const [typeFilter, setTypeFilter] = useState<MovementFilter>('all');
  const [batchFilter, setBatchFilter] = useState<string>(initialBatchNumber || 'all');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [search, setSearch] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Inline manual adjustment form (Admin only)
  const [showQuickAdjust, setShowQuickAdjust] = useState(false);
  const [adjBatchId, setAdjBatchId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'adjustment_in' | 'adjustment_out'>('adjustment_in');
  const [adjQty, setAdjQty] = useState('1');
  const [adjNotes, setAdjNotes] = useState('Physical stock verification');
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjError, setAdjError] = useState('');

  const productBatches = useMemo(
    () =>
      batches
        .filter((b) => b.productId === product.id)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
    [batches, product.id]
  );

  // Sync default selected batch for inline adjustment
  useEffect(() => {
    if (productBatches.length === 0) {
      setAdjBatchId('');
      return;
    }
    const preferred =
      batchFilter !== 'all'
        ? productBatches.find((b) => b.batchNumber === batchFilter)
        : undefined;
    if (preferred) {
      setAdjBatchId(preferred.id);
    } else if (!productBatches.some((b) => b.id === adjBatchId)) {
      setAdjBatchId(productBatches[0].id);
    }
  }, [productBatches, batchFilter, adjBatchId]);

  // Escape key closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // All ledger entries for this product, sorted newest first (with pending local writes at top)
  const productEntries = useMemo(() => {
    return stockLedger
      .filter((entry) => entry.productId === product.id)
      .sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return tb - ta;
      });
  }, [stockLedger, product.id]);

  // Distinct batch numbers across both active batches and historical ledger
  const batchOptions = useMemo(() => {
    const set = new Set<string>();
    productBatches.forEach((b) => set.add(b.batchNumber));
    productEntries.forEach((e) => set.add(e.batchNumber));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [productBatches, productEntries]);

  const batchByNumber = useMemo(() => {
    const map = new Map<string, InventoryBatch>();
    productBatches.forEach((b) => map.set(b.batchNumber, b));
    return map;
  }, [productBatches]);

  // Audit totals across all entries for this product (respecting batch filter when active)
  const auditSummary = useMemo(() => {
    const scoped =
      batchFilter === 'all'
        ? productEntries
        : productEntries.filter((e) => e.batchNumber === batchFilter);

    let purchaseUnits = 0;
    let purchaseCount = 0;
    let saleUnits = 0;
    let saleCount = 0;
    let adjInUnits = 0;
    let adjOutUnits = 0;
    let adjCount = 0;
    let returnUnits = 0;
    let returnCount = 0;

    for (const e of scoped) {
      if (e.type === 'purchase') {
        purchaseUnits += Math.abs(e.qtyChange);
        purchaseCount += 1;
      } else if (e.type === 'sale') {
        saleUnits += Math.abs(e.qtyChange);
        saleCount += 1;
      } else if (e.type === 'adjustment_in') {
        adjInUnits += Math.abs(e.qtyChange);
        adjCount += 1;
      } else if (e.type === 'adjustment_out') {
        adjOutUnits += Math.abs(e.qtyChange);
        adjCount += 1;
      } else if (e.type === 'return') {
        returnUnits += Math.abs(e.qtyChange);
        returnCount += 1;
      }
    }

    return {
      totalEvents: scoped.length,
      purchaseUnits,
      purchaseCount,
      saleUnits,
      saleCount,
      adjInUnits,
      adjOutUnits,
      adjNet: adjInUnits - adjOutUnits,
      adjCount,
      returnUnits,
      returnCount,
    };
  }, [productEntries, batchFilter]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const rangeMs =
      dateRange === '7d'
        ? 7 * 86400000
        : dateRange === '30d'
        ? 30 * 86400000
        : dateRange === '90d'
        ? 90 * 86400000
        : 0;

    return productEntries.filter((entry) => {
      if (batchFilter !== 'all' && entry.batchNumber !== batchFilter) return false;

      if (typeFilter === 'purchase' && entry.type !== 'purchase') return false;
      if (typeFilter === 'sale' && entry.type !== 'sale') return false;
      if (typeFilter === 'return' && entry.type !== 'return') return false;
      if (
        typeFilter === 'adjustment' &&
        entry.type !== 'adjustment_in' &&
        entry.type !== 'adjustment_out'
      ) {
        return false;
      }

      if (rangeMs > 0 && entry.createdAt) {
        if (now - entry.createdAt.toMillis() > rangeMs) return false;
      }

      if (!q) return true;
      const safeRef = !isAdmin && entry.type === 'purchase' ? 'purchase stock-in' : entry.refNumber;
      const safeNotes = !isAdmin && entry.type === 'purchase' ? '' : entry.notes || '';
      return (
        entry.batchNumber.toLowerCase().includes(q) ||
        safeRef.toLowerCase().includes(q) ||
        safeNotes.toLowerCase().includes(q) ||
        entry.performedByName.toLowerCase().includes(q)
      );
    });
  }, [productEntries, batchFilter, typeFilter, dateRange, search, isAdmin]);

  const categoryLabel = useMemo(() => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === product.category);
    return found ? (lang === 'te' ? found.te : found.en) : product.category;
  }, [product.category, lang]);

  const getTypeMeta = (type: StockLedgerEntry['type']) => {
    switch (type) {
      case 'purchase':
        return {
          label: lang === 'te' ? 'కొనుగోలు చేర్పు' : 'Purchase Addition',
          badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          icon: ArrowDownLeft,
        };
      case 'sale':
        return {
          label: lang === 'te' ? 'విక్రయ తగ్గింపు' : 'Sales Deduction',
          badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
          icon: ArrowUpRight,
        };
      case 'adjustment_in':
        return {
          label: lang === 'te' ? 'మాన్యువల్ (+)' : 'Manual Adj (+)',
          badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
          icon: PlusCircle,
        };
      case 'adjustment_out':
        return {
          label: lang === 'te' ? 'మాన్యువల్ (-)' : 'Manual Adj (-)',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
          icon: MinusCircle,
        };
      case 'return':
        return {
          label: lang === 'te' ? 'విక్రయ వాపసు' : 'Sales Return',
          badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
          icon: RotateCcw,
        };
    }
  };

  const formatTimestamp = (entry: StockLedgerEntry) => {
    if (!entry.createdAt) {
      return lang === 'te' ? 'ఇప్పుడే' : 'Just now';
    }
    return entry.createdAt.toDate().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleExportAuditCSV = () => {
    if (filteredEntries.length === 0) {
      setFeedbackMsg(
        lang === 'te'
          ? 'ఎగుమతి చేయడానికి కదలిక రికార్డులు లేవు.'
          : 'No movement records match the current filters to export.'
      );
      return;
    }

    const headers = [
      'Date & Time',
      'Product Name',
      'Batch Number',
      'Movement Type',
      'Quantity Change',
      'Batch Balance After',
      'Reference Number',
      'Notes',
      'Performed By',
    ];

    const rows = filteredEntries.map((entry) => {
      const redactPurchase = !isAdmin && entry.type === 'purchase';
      return {
        'Date & Time': entry.createdAt ? entry.createdAt.toDate().toISOString() : new Date().toISOString(),
        'Product Name': product.name,
        'Batch Number': entry.batchNumber,
        'Movement Type': getTypeMeta(entry.type).label,
        'Quantity Change': entry.qtyChange >= 0 ? `+${entry.qtyChange}` : String(entry.qtyChange),
        'Batch Balance After': entry.balanceAfter,
        'Reference Number': redactPurchase ? 'PURCHASE-STOCK-IN' : entry.refNumber,
        Notes: redactPurchase ? 'Purchase stock addition' : entry.notes || '',
        'Performed By': entry.performedByName,
      };
    });

    const slug = product.name
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);

    exportToCSV(rows, `SK_Vet_Stock_History_${slug || 'Product'}_${todayISO()}`, headers);
    setFeedbackMsg(
      lang === 'te'
        ? `${rows.length} స్టాక్ కదలిక రికార్డులు CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} stock movement records to CSV.`
    );
  };

  const handleQuickAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !isAdmin) return;
    const targetBatch = productBatches.find((b) => b.id === adjBatchId);
    if (!targetBatch) {
      setAdjError(lang === 'te' ? 'దయచేసి బ్యాచ్‌ను ఎంచుకోండి.' : 'Please select a batch.');
      return;
    }

    setAdjBusy(true);
    setAdjError('');
    setFeedbackMsg('');
    try {
      await adjustBatchStock({
        shop,
        operator,
        product,
        batchDoc: targetBatch,
        direction: adjDirection,
        qtyDelta: Number(adjQty) || 0,
        notes: adjNotes,
      });
      setShowQuickAdjust(false);
      setAdjQty('1');
      setAdjNotes('Physical stock verification');
      setFeedbackMsg(
        lang === 'te'
          ? `బ్యాచ్ ${targetBatch.batchNumber} స్టాక్ సర్దుబాటు నమోదు చేయబడింది.`
          : `Logged manual stock adjustment on batch ${targetBatch.batchNumber}.`
      );
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setAdjBusy(false);
    }
  };

  const isLowStock = product.totalStock < product.minStockLevel;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-100 text-blue-700 shrink-0">
                <History className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2
                id="stock-history-modal-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                {lang === 'te' ? 'స్టాక్ కదలికల చరిత్ర' : 'Stock Movement History'} — {product.name}
              </h2>
              {isLowStock && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                  {lang === 'te' ? 'తక్కువ స్టాక్' : 'Low Stock'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{categoryLabel}</span>
              <span>·</span>
              <span>
                {product.manufacturer || 'General'} · {product.packSize} ({product.unit})
              </span>
              {product.barcode && (
                <>
                  <span>·</span>
                  <span className="font-mono-num">Barcode: {product.barcode}</span>
                </>
              )}
              <span>·</span>
              <span className="font-mono-num font-semibold text-slate-700">
                {lang === 'te' ? 'ప్రస్తుత స్టాక్' : 'Current Stock'}: {product.totalStock} / Min{' '}
                {product.minStockLevel}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && productBatches.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowQuickAdjust((prev) => !prev);
                  setAdjError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer transition-colors ${
                  showQuickAdjust
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                {lang === 'te' ? 'మాన్యువల్ సర్దుబాటు' : 'Manual Adjust'}
              </button>
            )}
            <button
              type="button"
              onClick={handleExportAuditCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'te' ? 'ఆడిట్ CSV' : 'Export CSV'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedbackMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-blue-900 flex items-center justify-between gap-2">
              <span>{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg('')}
                className="text-blue-700 hover:text-blue-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Inline Admin Manual Stock Adjustment Drawer */}
          {isAdmin && showQuickAdjust && productBatches.length > 0 && (
            <form
              onSubmit={handleQuickAdjustSubmit}
              className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-blue-950 uppercase tracking-wide">
                  {lang === 'te'
                    ? 'కొత్త మాన్యువల్ స్టాక్ సర్దుబాటు నమోదు చేయండి'
                    : 'Log Manual Stock Adjustment'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowQuickAdjust(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {lang === 'te' ? 'మూసివేయండి' : 'Cancel'}
                </button>
              </div>

              {adjError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {adjError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">
                    {lang === 'te' ? 'బ్యాచ్ ఎంచుకోండి' : 'Select Batch'}
                  </label>
                  <select
                    value={adjBatchId}
                    onChange={(e) => setAdjBatchId(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg font-mono-num"
                  >
                    {productBatches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchNumber} (Qty: {b.quantity}, Exp: {b.expiryDate})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {lang === 'te' ? 'సర్దుబాటు రకం' : 'Direction'}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAdjDirection('adjustment_in')}
                      className={`py-2 font-semibold rounded-lg border cursor-pointer ${
                        adjDirection === 'adjustment_in'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      + Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjDirection('adjustment_out')}
                      className={`py-2 font-semibold rounded-lg border cursor-pointer ${
                        adjDirection === 'adjustment_out'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      - Reduce
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    {lang === 'te' ? 'పరిమాణం' : 'Qty'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    {lang === 'te' ? 'కారణం / గమనికలు' : 'Audit Reason *'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={240}
                    value={adjNotes}
                    onChange={(e) => setAdjNotes(e.target.value)}
                    placeholder="Damage, breakage, recount..."
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={adjBusy}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {adjBusy
                    ? lang === 'te'
                      ? 'నమోదు అవుతోంది...'
                      : 'Logging...'
                    : lang === 'te'
                    ? 'సర్దుబాటు సేవ్ చేయండి'
                    : 'Save & Log Adjustment'}
                </button>
              </div>
            </form>
          )}

          {/* Audit Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center justify-between text-xs text-emerald-800 font-medium">
                <span>{lang === 'te' ? 'కొనుగోలు చేర్పులు' : 'Purchase Additions'}</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="font-mono-num text-xl font-bold text-emerald-900 mt-1">
                +{auditSummary.purchaseUnits}
              </p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                {auditSummary.purchaseCount} {lang === 'te' ? 'నమోదులు' : 'entries'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
              <div className="flex items-center justify-between text-xs text-rose-800 font-medium">
                <span>{lang === 'te' ? 'విక్రయ తగ్గింపులు' : 'Sales Deductions'}</span>
                <ArrowUpRight className="w-4 h-4 text-rose-600" aria-hidden="true" />
              </div>
              <p className="font-mono-num text-xl font-bold text-rose-900 mt-1">
                -{auditSummary.saleUnits}
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5">
                {auditSummary.saleCount} {lang === 'te' ? 'ఇన్‌వాయిస్‌లు' : 'invoices'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
              <div className="flex items-center justify-between text-xs text-blue-800 font-medium">
                <span>{lang === 'te' ? 'మాన్యువల్ సర్దుబాట్లు' : 'Manual Adjustments'}</span>
                <SlidersHorizontal className="w-4 h-4 text-blue-600" aria-hidden="true" />
              </div>
              <p className="font-mono-num text-xl font-bold text-blue-900 mt-1">
                {auditSummary.adjNet >= 0 ? `+${auditSummary.adjNet}` : auditSummary.adjNet}
              </p>
              <p className="text-[11px] text-blue-700 font-mono-num mt-0.5">
                +{auditSummary.adjInUnits} in · -{auditSummary.adjOutUnits} out ({auditSummary.adjCount})
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-700 font-medium">
                <span>{lang === 'te' ? 'వాపసులు & యాక్టివ్ బ్యాచ్‌లు' : 'Returns & Active Stock'}</span>
                <Package className="w-4 h-4 text-slate-500" aria-hidden="true" />
              </div>
              <p className="font-mono-num text-xl font-bold text-slate-900 mt-1">
                {product.totalStock}{' '}
                <span className="text-xs font-normal text-slate-500">{product.unit}</span>
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                +{auditSummary.returnUnits} {lang === 'te' ? 'వాపసు' : 'returned'} ·{' '}
                {productBatches.filter((b) => b.quantity > 0).length}{' '}
                {lang === 'te' ? 'యాక్టివ్ బ్యాచ్‌లు' : 'active batches'}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            {/* Movement Type Tabs */}
            <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 border border-slate-200 rounded-lg gap-0.5">
              {(
                [
                  { id: 'all', label: lang === 'te' ? 'అన్నీ' : 'All', count: auditSummary.totalEvents },
                  {
                    id: 'purchase',
                    label: lang === 'te' ? 'కొనుగోళ్లు' : 'Purchases',
                    count: auditSummary.purchaseCount,
                  },
                  {
                    id: 'sale',
                    label: lang === 'te' ? 'విక్రయాలు' : 'Sales',
                    count: auditSummary.saleCount,
                  },
                  {
                    id: 'adjustment',
                    label: lang === 'te' ? 'సర్దుబాట్లు' : 'Adjustments',
                    count: auditSummary.adjCount,
                  },
                  {
                    id: 'return',
                    label: lang === 'te' ? 'వాపసులు' : 'Returns',
                    count: auditSummary.returnCount,
                  },
                ] as { id: MovementFilter; label: string; count: number }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    typeFilter === item.id
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}{' '}
                  <span className="font-mono-num text-[11px] opacity-75">({item.count})</span>
                </button>
              ))}
            </div>

            {/* Batch, Date Range & Search */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                aria-label="Filter by batch"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono-num"
              >
                <option value="all">
                  {lang === 'te' ? `అన్ని బ్యాచ్‌లు (${batchOptions.length})` : `All Batches (${batchOptions.length})`}
                </option>
                {batchOptions.map((bn) => {
                  const activeBatch = batchByNumber.get(bn);
                  return (
                    <option key={bn} value={bn}>
                      {bn}
                      {activeBatch ? ` (Now: ${activeBatch.quantity})` : ' (Historical)'}
                    </option>
                  );
                })}
              </select>

              <div className="relative inline-flex items-center">
                <Calendar className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
                  aria-label="Filter by date range"
                  className="pl-7 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">{lang === 'te' ? 'అన్ని తేదీలు' : 'All Time'}</option>
                  <option value="7d">{lang === 'te' ? 'గత 7 రోజులు' : 'Last 7 Days'}</option>
                  <option value="30d">{lang === 'te' ? 'గత 30 రోజులు' : 'Last 30 Days'}</option>
                  <option value="90d">{lang === 'te' ? 'గత 90 రోజులు' : 'Last 90 Days'}</option>
                </select>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={lang === 'te' ? 'రిఫరెన్స్, గమనిక, సిబ్బంది...' : 'Ref #, notes, staff...'}
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-44 sm:w-52"
                />
              </div>
            </div>
          </div>

          {/* Audit Movement Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'తేదీ & సమయం' : 'Date & Time'}
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'కదలిక రకం' : 'Movement Type'}
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'బ్యాచ్ #' : 'Batch #'}
                    </th>
                    <th className="text-right px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'మార్పు' : 'Qty Change'}
                    </th>
                    <th className="text-right px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'బ్యాచ్ బ్యాలెన్స్' : 'Batch Balance'}
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-semibold">
                      {lang === 'te' ? 'రిఫరెన్స్ # & ఆడిట్ వివరాలు' : 'Reference # & Audit Notes'}
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'te' ? 'నమోదు చేసినవారు' : 'Performed By'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((entry) => {
                    const meta = getTypeMeta(entry.type);
                    const Icon = meta.icon;
                    const redactPurchase = !isAdmin && entry.type === 'purchase';
                    const matchedBatch = batchByNumber.get(entry.batchNumber);

                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/80">
                        <td className="px-3.5 py-2.5 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatTimestamp(entry)}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${meta.badgeClass}`}
                          >
                            <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span className="font-mono-num font-semibold text-slate-800">
                            {entry.batchNumber}
                          </span>
                          {matchedBatch && (
                            <span className="block text-[11px] font-mono-num text-slate-500">
                              Exp {matchedBatch.expiryDate}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono-num font-bold whitespace-nowrap ${
                            entry.qtyChange >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {entry.qtyChange >= 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                          {entry.balanceAfter}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700 max-w-xs">
                          <span className="font-mono-num font-semibold text-slate-900">
                            {redactPurchase ? 'STOCK-IN' : entry.refNumber}
                          </span>
                          {!redactPurchase && entry.notes && (
                            <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                              {entry.notes}
                            </p>
                          )}
                          {redactPurchase && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {lang === 'te' ? 'కొనుగోలు స్టాక్ చేర్పు' : 'Purchase stock addition'}
                            </p>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                          {entry.performedByName}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredEntries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        <History className="w-7 h-7 text-slate-400 mx-auto mb-2" aria-hidden="true" />
                        <p className="text-xs font-medium text-slate-700">
                          {productEntries.length === 0
                            ? lang === 'te'
                              ? 'ఈ ఉత్పత్తికి ఇంకా స్టాక్ కదలికలు నమోదు కాలేదు.'
                              : 'No stock movements have been recorded for this product yet.'
                            : lang === 'te'
                            ? 'ప్రస్తుత ఫిల్టర్‌లకు సరిపోయే స్టాక్ కదలికలు ఏవీ లేవు.'
                            : 'No stock movements match your active filters.'}
                        </p>
                        {productEntries.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTypeFilter('all');
                              setBatchFilter('all');
                              setDateRange('all');
                              setSearch('');
                            }}
                            className="mt-2 px-3 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                          >
                            {lang === 'te' ? 'ఫిల్టర్‌లను క్లియర్ చేయండి' : 'Reset Filters'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {lang === 'te'
              ? `మొత్తం ${productEntries.length} ఆడిట్ రికార్డులలో ${filteredEntries.length} చూపబడుతున్నాయి (మార్పులేని లెడ్జర్).`
              : `Showing ${filteredEntries.length} of ${productEntries.length} immutable audit records.`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
          >
            {lang === 'te' ? 'మూసివేయండి' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
