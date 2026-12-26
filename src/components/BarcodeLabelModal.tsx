import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  Download,
  Minus,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { InventoryBatch, Language, Product, Shop } from '../types';
import { formatCurrency, isBatchExpired } from '../utils/calculations';
import {
  BarcodeSymbology,
  buildQrLabelPayload,
  exportBarcodeLabelsPDF,
  generateEan13Barcode,
  LABEL_PRESETS,
  LabelPrintConfig,
  LabelSheetPreset,
  render1DBarcodeDataUrl,
  renderQrCodeDataUrl,
} from '../utils/barcodeLabelPdf';

export interface InitialLabelSeed {
  product: Product;
  batch?: InventoryBatch | null;
  copies?: number;
}

interface QueueRow {
  rowId: string;
  productId: string;
  batchId: string; // '' means product-level label (no batch)
  barcodeValue: string;
  copies: number;
}

interface RenderedPreviewAssets {
  barcodeUrl?: string;
  qrUrl?: string;
}

interface Props {
  open: boolean;
  inline?: boolean;
  lang: Language;
  shop: Shop;
  products: Product[];
  batches: InventoryBatch[];
  initialSeeds: InitialLabelSeed[];
  isAdmin: boolean;
  onSaveBarcode?: (product: Product, barcode: string) => Promise<void>;
  onClose: () => void;
}

export function BarcodeLabelModal({
  open,
  inline = false,
  lang,
  shop,
  products,
  batches,
  initialSeeds,
  isAdmin,
  onSaveBarcode,
  onClose,
}: Props) {
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [addSearch, setAddSearch] = useState('');
  const [config, setConfig] = useState<LabelPrintConfig>({
    preset: 'a4_24',
    symbology: 'HYBRID',
    showShopName: true,
    showPrice: true,
    showMrp: true,
    showBatchExpiry: true,
  });

  const [previewMap, setPreviewMap] = useState<Record<string, RenderedPreviewAssets>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const batchesByProductId = useMemo(() => {
    const m = new Map<string, InventoryBatch[]>();
    for (const b of batches) {
      if (b.quantity <= 0) continue;
      const list = m.get(b.productId) || [];
      list.push(b);
      m.set(b.productId, list);
    }
    for (const list of m.values()) {
      list.sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
    }
    return m;
  }, [batches]);

  const allKnownBarcodes = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.barcode) set.add(p.barcode.trim());
    }
    for (const row of queue) {
      if (row.barcodeValue) set.add(row.barcodeValue.trim());
    }
    return set;
  }, [products, queue]);

  // Initialize queue whenever modal opens with initialSeeds
  useEffect(() => {
    if (!open) {
      setQueue([]);
      setAddSearch('');
      setStatusMsg('');
      setErrorMsg('');
      return;
    }

    const usedCodes = new Set<string>();
    for (const p of products) {
      if (p.barcode) usedCodes.add(p.barcode.trim());
    }

    const nextRows: QueueRow[] = initialSeeds.map((seed, idx) => {
      const prodBatches = batchesByProductId.get(seed.product.id) || [];
      const validFefo =
        prodBatches.find((b) => !isBatchExpired(b.expiryDate)) || prodBatches[0] || null;
      const chosenBatch = seed.batch !== undefined ? seed.batch : validFefo;

      let code = (seed.product.barcode || '').trim();
      if (!code) {
        code = generateEan13Barcode(usedCodes);
        usedCodes.add(code);
      }

      return {
        rowId: `lbl_${seed.product.id}_${chosenBatch?.id || 'none'}_${idx}`,
        productId: seed.product.id,
        batchId: chosenBatch?.id || '',
        barcodeValue: code,
        copies: Math.max(1, Math.min(200, seed.copies ?? 4)),
      };
    });

    setQueue(nextRows);
    setStatusMsg('');
    setErrorMsg('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSeeds]);

  // Generate live high-DPI barcode & QR data URLs whenever queue or symbology changes
  useEffect(() => {
    if (!open || queue.length === 0) {
      setPreviewMap({});
      return;
    }

    let cancelled = false;

    const buildAssets = async () => {
      const next: Record<string, RenderedPreviewAssets> = {};
      for (const row of queue) {
        const cleanCode = row.barcodeValue.trim();
        if (!cleanCode) continue;
        const prodBatches = batchesByProductId.get(row.productId) || [];
        const batch = prodBatches.find((b) => b.id === row.batchId) || null;
        const assets: RenderedPreviewAssets = {};

        if (
          config.symbology === 'CODE128' ||
          config.symbology === 'EAN13' ||
          config.symbology === 'HYBRID'
        ) {
          assets.barcodeUrl = render1DBarcodeDataUrl(
            cleanCode,
            config.symbology === 'EAN13' ? 'EAN13' : 'CODE128'
          );
        }

        if (config.symbology === 'QR' || config.symbology === 'HYBRID') {
          const qrPayload = buildQrLabelPayload(cleanCode, batch?.batchNumber);
          assets.qrUrl = await renderQrCodeDataUrl(qrPayload);
        }

        next[row.rowId] = assets;
      }
      if (!cancelled) {
        setPreviewMap(next);
      }
    };

    void buildAssets();
    return () => {
      cancelled = true;
    };
  }, [open, queue, config.symbology, batchesByProductId]);

  // Close on Escape (modal mode only)
  useEffect(() => {
    if (!open || inline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, inline, onClose]);

  const searchResults = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.manufacturer.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [addSearch, products]);

  const handleAddProductToQueue = (product: Product) => {
    const existing = queue.find((r) => r.productId === product.id);
    if (existing) {
      setQueue((prev) =>
        prev.map((r) =>
          r.rowId === existing.rowId ? { ...r, copies: Math.min(200, r.copies + 2) } : r
        )
      );
      setAddSearch('');
      return;
    }

    const prodBatches = batchesByProductId.get(product.id) || [];
    const validFefo =
      prodBatches.find((b) => !isBatchExpired(b.expiryDate)) || prodBatches[0] || null;
    const code = (product.barcode || '').trim() || generateEan13Barcode(allKnownBarcodes);

    setQueue((prev) => [
      ...prev,
      {
        rowId: `lbl_${product.id}_${Date.now()}`,
        productId: product.id,
        batchId: validFefo?.id || '',
        barcodeValue: code,
        copies: 4,
      },
    ]);
    setAddSearch('');
  };

  const updateRow = (rowId: string, patch: Partial<QueueRow>) => {
    setQueue((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const removeRow = (rowId: string) => {
    setQueue((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const unsavedBarcodeRows = useMemo(() => {
    if (!isAdmin || !onSaveBarcode) return [];
    return queue.filter((row) => {
      const prod = productById.get(row.productId);
      const val = row.barcodeValue.trim();
      return Boolean(prod && val && (prod.barcode || '').trim() !== val);
    });
  }, [isAdmin, onSaveBarcode, productById, queue]);

  const handleSaveSingleRowBarcode = async (row: QueueRow) => {
    if (!onSaveBarcode) return;
    const prod = productById.get(row.productId);
    const val = row.barcodeValue.trim();
    if (!prod || !val) return;
    setSavingRowId(row.rowId);
    setErrorMsg('');
    try {
      await onSaveBarcode(prod, val);
      setStatusMsg(`Saved barcode ${val} to ${prod.name}. Ready to scan in Sales.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save barcode.');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleSaveAllBarcodes = async () => {
    if (!onSaveBarcode || unsavedBarcodeRows.length === 0) return;
    setSavingAll(true);
    setErrorMsg('');
    try {
      let savedCount = 0;
      for (const row of unsavedBarcodeRows) {
        const prod = productById.get(row.productId);
        const val = row.barcodeValue.trim();
        if (!prod || !val) continue;
        await onSaveBarcode(prod, val);
        savedCount += 1;
      }
      setStatusMsg(
        `Saved ${savedCount} product barcode${savedCount === 1 ? '' : 's'} to catalog — ready for instant scanning in Sales.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save barcodes.');
    } finally {
      setSavingAll(false);
    }
  };

  const totalLabels = useMemo(
    () => queue.reduce((sum, r) => sum + Math.max(0, r.copies), 0),
    [queue]
  );

  // Expanded labels for the printable sheet
  const expandedPrintableLabels = useMemo(() => {
    const result: {
      key: string;
      product: Product;
      batch: InventoryBatch | null;
      barcodeValue: string;
      assets?: RenderedPreviewAssets;
    }[] = [];

    for (const row of queue) {
      const product = productById.get(row.productId);
      if (!product || !row.barcodeValue.trim() || row.copies <= 0) continue;
      const prodBatches = batchesByProductId.get(row.productId) || [];
      const batch = prodBatches.find((b) => b.id === row.batchId) || null;
      const assets = previewMap[row.rowId];
      const count = Math.min(200, Math.max(1, Math.floor(row.copies)));
      for (let i = 0; i < count; i++) {
        result.push({
          key: `${row.rowId}_${i}`,
          product,
          batch,
          barcodeValue: row.barcodeValue.trim(),
          assets,
        });
      }
    }
    return result;
  }, [queue, productById, batchesByProductId, previewMap]);

  const handleDownloadPDF = async () => {
    if (queue.length === 0 || totalLabels === 0) return;
    setExportingPdf(true);
    setErrorMsg('');
    try {
      const entries = queue
        .map((row) => {
          const product = productById.get(row.productId);
          if (!product) return null;
          const prodBatches = batchesByProductId.get(row.productId) || [];
          const batch = prodBatches.find((b) => b.id === row.batchId) || null;
          return {
            product,
            batch,
            barcodeValue: row.barcodeValue.trim(),
            copies: row.copies,
          };
        })
        .filter((e): e is NonNullable<typeof e> => Boolean(e && e.barcodeValue));

      const count = await exportBarcodeLabelsPDF(entries, shop, config);
      setStatusMsg(
        `Downloaded PDF with ${count} barcode label${count === 1 ? '' : 's'} (${LABEL_PRESETS[config.preset].label}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate barcode label PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  if (!open) return null;

  const activePreset = LABEL_PRESETS[config.preset];

  const studioContent = (
    <div
      className={
        inline
          ? 'bg-white flex flex-col'
          : 'bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl my-auto'
      }
    >
      {/* Header (no-print) */}
      <div className="no-print px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
        <div className="flex items-center gap-2.5 min-w-0">
          {!inline && (
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
              <Barcode className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {lang === 'te' ? 'కస్టమ్ బార్‌కోడ్ & QR లేబుల్ జనరేటర్' : 'Barcode & QR Label Generator'}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              Generate scannable packaging stickers for A4 sheets or thermal roll printers ·{' '}
              <span className="font-mono-num tabular-nums font-semibold text-teal-800">
                {totalLabels} {totalLabels === 1 ? 'label' : 'labels'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={totalLabels === 0 || exportingPdf}
            onClick={() => void handleDownloadPDF()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            {exportingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            disabled={totalLabels === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 transition-colors"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            Print Labels
          </button>
          {!inline && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg cursor-pointer shrink-0"
              aria-label="Close barcode label generator"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

        {/* Status Banners (no-print) */}
        {(statusMsg || errorMsg || unsavedBarcodeRows.length > 0) && (
          <div className="no-print px-5 pt-3 space-y-2">
            {errorMsg && (
              <div className="px-3.5 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {statusMsg && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}
            {unsavedBarcodeRows.length > 0 && (
              <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="font-mono-num tabular-nums">{unsavedBarcodeRows.length}</strong>{' '}
                  {unsavedBarcodeRows.length === 1 ? 'product has' : 'products have'} a new or edited
                  barcode not yet saved to the Product Master. Save so Sales scans it immediately.
                </span>
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={() => void handleSaveAllBarcodes()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {savingAll ? 'Saving...' : `Save All to Catalog (${unsavedBarcodeRows.length})`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main 2-Column Studio Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* LEFT (7 cols): Product Queue & Label Settings (no-print) */}
          <div className="no-print lg:col-span-7 p-5 space-y-5 overflow-y-auto">
            {/* Quick Add Product to Label Queue */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Add Product to Print Queue
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="Search product by name, manufacturer, or barcode..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                />
                {searchResults.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddProductToQueue(p)}
                        className="w-full px-3 py-2 text-left hover:bg-teal-50/70 flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{p.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {p.manufacturer} · {p.barcode ? `Code: ${p.barcode}` : 'Auto-generate EAN-13'}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-teal-700 font-semibold whitespace-nowrap shrink-0">
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Label Settings Grid */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Barcode Format
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'HYBRID', label: 'Barcode + QR' },
                        { id: 'CODE128', label: 'Code 128' },
                        { id: 'EAN13', label: 'EAN-13' },
                        { id: 'QR', label: 'QR Only' },
                      ] as { id: BarcodeSymbology; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, symbology: opt.id }))}
                        className={`px-2 py-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          config.symbology === opt.id
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Printer / Sticker Sheet Size
                  </label>
                  <select
                    value={config.preset}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        preset: e.target.value as LabelSheetPreset,
                      }))
                    }
                    className="w-full px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                  >
                    {Object.values(LABEL_PRESETS).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.description})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-200/80 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showShopName}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showShopName: e.target.checked }))
                    }
                    className="rounded accent-teal-700"
                  />
                  Shop Name
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showPrice}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showPrice: e.target.checked }))
                    }
                    className="rounded accent-teal-700"
                  />
                  Selling Price
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showMrp}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showMrp: e.target.checked }))
                    }
                    className="rounded accent-teal-700"
                  />
                  MRP
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showBatchExpiry}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showBatchExpiry: e.target.checked }))
                    }
                    className="rounded accent-teal-700"
                  />
                  Batch &amp; Expiry
                </label>
              </div>
            </div>

            {/* Queued Products List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Label Queue ({queue.length} {queue.length === 1 ? 'item' : 'items'})
                </span>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-rose-600 hover:underline font-medium cursor-pointer"
                  >
                    Clear queue
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl text-xs text-slate-500">
                  Search and add one or more products above to generate printable barcode stickers.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {queue.map((row) => {
                    const product = productById.get(row.productId);
                    if (!product) return null;
                    const prodBatches = batchesByProductId.get(row.productId) || [];
                    const selectedBatch =
                      prodBatches.find((b) => b.id === row.batchId) || null;
                    const isModified =
                      row.barcodeValue.trim().length > 0 &&
                      (product.barcode || '').trim() !== row.barcodeValue.trim();

                    return (
                      <div
                        key={row.rowId}
                        className="p-3 rounded-xl border border-slate-200 bg-white space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {product.manufacturer}
                              {product.packSize ? ` · ${product.packSize}` : ''} · Sell{' '}
                              <span className="font-mono-num tabular-nums font-semibold text-emerald-700">
                                {formatCurrency(selectedBatch?.sellingPrice || product.sellingPrice)}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeRow(row.rowId)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                            aria-label={`Remove ${product.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          {/* Barcode Value + Auto EAN-13 + Save */}
                          <div className="sm:col-span-6 flex items-center gap-1">
                            <input
                              type="text"
                              value={row.barcodeValue}
                              onChange={(e) =>
                                updateRow(row.rowId, { barcodeValue: e.target.value })
                              }
                              aria-label={`Barcode for ${product.name}`}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.rowId, {
                                  barcodeValue: generateEan13Barcode(allKnownBarcodes),
                                })
                              }
                              title="Generate fresh valid EAN-13 barcode"
                              className="p-1.5 text-slate-600 hover:text-teal-800 bg-slate-50 hover:bg-teal-50 border border-slate-200 rounded-lg cursor-pointer shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && onSaveBarcode && isModified && (
                              <button
                                type="button"
                                disabled={savingRowId === row.rowId}
                                onClick={() => void handleSaveSingleRowBarcode(row)}
                                title="Save barcode to Product Master"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-3 h-3 shrink-0" />
                                {savingRowId === row.rowId ? '...' : 'Save'}
                              </button>
                            )}
                            {!isModified && product.barcode && (
                              <span
                                title="Barcode saved in catalog"
                                className="p-1 text-emerald-600 shrink-0"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>

                          {/* Batch Selector */}
                          <div className="sm:col-span-3">
                            <select
                              value={row.batchId}
                              onChange={(e) =>
                                updateRow(row.rowId, { batchId: e.target.value })
                              }
                              aria-label={`Batch for ${product.name}`}
                              className="w-full px-2 py-1.5 text-[11px] font-mono-num bg-white border border-slate-300 rounded-lg"
                            >
                              <option value="">No batch</option>
                              {prodBatches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.batchNumber} (Qty {b.quantity})
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Copies Stepper */}
                          <div className="sm:col-span-3 flex items-center justify-end gap-1">
                            <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.rowId, { copies: Math.max(1, row.copies - 1) })
                                }
                                className="px-1.5 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                aria-label="Decrease copies"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={row.copies}
                                onChange={(e) =>
                                  updateRow(row.rowId, {
                                    copies: Math.min(
                                      200,
                                      Math.max(1, Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                                aria-label={`Label copies for ${product.name}`}
                                className="w-10 text-center text-xs font-mono-num tabular-nums font-semibold py-1 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.rowId, { copies: Math.min(200, row.copies + 1) })
                                }
                                className="px-1.5 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                aria-label="Increase copies"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            {selectedBatch && selectedBatch.quantity > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.rowId, {
                                    copies: Math.min(200, selectedBatch.quantity),
                                  })
                                }
                                title={`Set copies equal to batch stock (${selectedBatch.quantity})`}
                                className="px-1.5 py-1 text-[10px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded whitespace-nowrap cursor-pointer"
                              >
                                ={Math.min(200, selectedBatch.quantity)}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT (5 cols): Live Sticker Preview & Printable Label Sheet */}
          <div className="lg:col-span-5 p-5 bg-slate-50/70 space-y-4 overflow-y-auto">
            <div className="no-print flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-teal-700" />
                  Live Sticker Preview
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activePreset.label} · {activePreset.description}
                </p>
              </div>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500">
                {totalLabels} total
              </span>
            </div>

            {queue.length === 0 ? (
              <div className="no-print p-10 text-center bg-white border border-slate-200 rounded-xl text-xs text-slate-400">
                Label preview appears here once a product is queued.
              </div>
            ) : (
              <>
                {/* Interactive Screen Preview (1 crisp sample sticker per queued item) */}
                <div className="no-print space-y-3">
                  {queue.map((row) => {
                    const product = productById.get(row.productId);
                    if (!product) return null;
                    const prodBatches = batchesByProductId.get(row.productId) || [];
                    const batch = prodBatches.find((b) => b.id === row.batchId) || null;
                    const assets = previewMap[row.rowId];
                    const sellPrice = batch?.sellingPrice || product.sellingPrice || product.mrp;
                    const mrp = batch?.mrp || product.mrp;

                    return (
                      <div key={row.rowId} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="truncate font-medium text-slate-700">
                            {product.name}
                          </span>
                          <span className="font-mono-num tabular-nums shrink-0">
                            × {row.copies} {row.copies === 1 ? 'copy' : 'copies'}
                          </span>
                        </div>

                        <div className="bg-white border border-slate-300 rounded-lg p-3 shadow-xs text-center space-y-1">
                          {config.showShopName && shop.shopName && (
                            <p className="text-[10px] font-bold tracking-wide uppercase text-teal-800 truncate">
                              {shop.shopName}
                            </p>
                          )}
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {product.name}
                            {product.packSize ? ` (${product.packSize})` : ''}
                          </p>

                          <div className="py-1 flex items-center justify-center gap-2.5 min-h-[54px]">
                            {(config.symbology === 'CODE128' ||
                              config.symbology === 'EAN13' ||
                              config.symbology === 'HYBRID') &&
                              assets?.barcodeUrl && (
                                <img
                                  src={assets.barcodeUrl}
                                  alt={`Barcode ${row.barcodeValue}`}
                                  className={
                                    config.symbology === 'HYBRID'
                                      ? 'h-12 max-w-[68%] object-contain'
                                      : 'h-13 max-w-[92%] object-contain'
                                  }
                                />
                              )}
                            {(config.symbology === 'QR' || config.symbology === 'HYBRID') &&
                              assets?.qrUrl && (
                                <img
                                  src={assets.qrUrl}
                                  alt={`QR code ${row.barcodeValue}`}
                                  className={
                                    config.symbology === 'QR'
                                      ? 'w-16 h-16 object-contain'
                                      : 'w-12 h-12 object-contain shrink-0'
                                  }
                                />
                              )}
                          </div>

                          <p className="font-mono-num text-[11px] font-bold text-slate-800 tracking-wider">
                            {row.barcodeValue}
                          </p>

                          {config.showBatchExpiry && batch && (
                            <p className="font-mono-num text-[10px] text-slate-600">
                              B: {batch.batchNumber} · Exp: {batch.expiryDate.slice(0, 7)}
                            </p>
                          )}

                          {(config.showPrice || config.showMrp) && (
                            <p className="font-mono-num tabular-nums text-xs font-bold text-slate-900">
                              {config.showPrice && `₹${sellPrice.toFixed(2)}`}
                              {config.showPrice &&
                                config.showMrp &&
                                Math.abs(mrp - sellPrice) > 0.01 &&
                                '  ·  '}
                              {config.showMrp &&
                                (!config.showPrice || Math.abs(mrp - sellPrice) > 0.01) &&
                                `MRP ₹${mrp.toFixed(2)}`}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                    Tip: Choosing <strong>Barcode + QR</strong> encodes both the product barcode and
                    batch number so Sales automatically selects the right batch on scan.
                  </p>
                </div>

                {/* Hidden On-Screen / Visible-On-Print Full Expanded Label Grid */}
                <div
                  id="printable-barcode-labels"
                  className="hidden print:block bg-white text-slate-900"
                >
                  <div
                    className={
                      config.preset === 'a4_40'
                        ? 'grid grid-cols-4 gap-1.5'
                        : config.preset === 'a4_24'
                        ? 'grid grid-cols-3 gap-2'
                        : 'flex flex-col gap-2 items-start'
                    }
                  >
                    {expandedPrintableLabels.map((item) => {
                      const sellPrice =
                        item.batch?.sellingPrice || item.product.sellingPrice || item.product.mrp;
                      const mrp = item.batch?.mrp || item.product.mrp;
                      return (
                        <div
                          key={item.key}
                          className="barcode-label-card border border-slate-300 rounded p-2 text-center bg-white flex flex-col justify-between"
                          style={{
                            width: activePreset.isThermal
                              ? `${activePreset.labelWidthMm}mm`
                              : '100%',
                            minHeight: `${activePreset.labelHeightMm}mm`,
                          }}
                        >
                          <div>
                            {config.showShopName && shop.shopName && (
                              <p className="text-[8px] font-bold uppercase text-teal-800 truncate">
                                {shop.shopName}
                              </p>
                            )}
                            <p className="text-[9.5px] font-bold text-slate-900 truncate">
                              {item.product.name}
                              {item.product.packSize ? ` (${item.product.packSize})` : ''}
                            </p>
                          </div>

                          <div className="my-0.5 flex items-center justify-center gap-1.5">
                            {(config.symbology === 'CODE128' ||
                              config.symbology === 'EAN13' ||
                              config.symbology === 'HYBRID') &&
                              item.assets?.barcodeUrl && (
                                <img
                                  src={item.assets.barcodeUrl}
                                  alt={item.barcodeValue}
                                  className={
                                    config.symbology === 'HYBRID'
                                      ? 'h-8 max-w-[66%] object-contain'
                                      : 'h-9 max-w-[92%] object-contain'
                                  }
                                />
                              )}
                            {(config.symbology === 'QR' || config.symbology === 'HYBRID') &&
                              item.assets?.qrUrl && (
                                <img
                                  src={item.assets.qrUrl}
                                  alt={item.barcodeValue}
                                  className={
                                    config.symbology === 'QR'
                                      ? 'w-11 h-11 object-contain'
                                      : 'w-8 h-8 object-contain shrink-0'
                                  }
                                />
                              )}
                          </div>

                          <div className="space-y-0.5">
                            <p className="font-mono-num text-[8.5px] font-bold text-slate-800">
                              {item.barcodeValue}
                            </p>
                            {config.showBatchExpiry && item.batch && (
                              <p className="font-mono-num text-[7.5px] text-slate-600">
                                B: {item.batch.batchNumber} · Exp:{' '}
                                {item.batch.expiryDate.slice(0, 7)}
                              </p>
                            )}
                            {(config.showPrice || config.showMrp) && (
                              <p className="font-mono-num text-[9px] font-bold text-slate-900">
                                {config.showPrice && `Rs. ${sellPrice.toFixed(2)}`}
                                {config.showPrice &&
                                  config.showMrp &&
                                  Math.abs(mrp - sellPrice) > 0.01 &&
                                  ' · '}
                                {config.showMrp &&
                                  (!config.showPrice || Math.abs(mrp - sellPrice) > 0.01) &&
                                  `MRP Rs. ${mrp.toFixed(2)}`}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
  );

  if (inline) return studioContent;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Custom Barcode Label Generator"
    >
      {studioContent}
    </div>
  );
}
