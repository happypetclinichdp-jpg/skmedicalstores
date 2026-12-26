import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Barcode,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  History,
  Layers,
  Package,
  ScanLine,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import {
  InventoryBatch,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
} from '../types';
import {
  daysUntilExpiry,
  formatCurrency,
  getExpiryStatus,
  isBatchExpired,
  PurchaseLineInput,
  todayISO,
} from '../utils/calculations';
import {
  adjustBatchStock,
  deleteProductAndBatches,
  linkBarcodeToProduct,
} from '../services/shopService';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { ProductMovementHistoryModal } from './ProductMovementHistoryModal';
import { BarcodeLabelModal, InitialLabelSeed } from './BarcodeLabelModal';
import { BarcodeScannerModal, ScanResolveResult } from './BarcodeScannerModal';
import { ProductFormModal } from './ProductFormModal';
import {
  buildRestockPurchaseRow,
  isAnyPetStoreProduct,
} from '../utils/petStoreCatalog';
import { LowStockTabPanel, NearExpiryTabPanel } from './InventoryAlertsTabs';
import {
  defaultCustomFromISO,
  matchesStockDateRange,
  STOCK_TIMELINE_OPTIONS,
  StockTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

export interface InventoryFilterPayload {
  categoryFilter?: string;
  search?: string;
  lowStockOnly?: boolean;
  tab?:
    | 'products'
    | 'batches'
    | 'near_expiry'
    | 'low_stock'
    | 'alerts'
    | 'ledger'
    | 'scan'
    | 'label';
}

interface InventoryViewProps {
  pendingFilter?: InventoryFilterPayload | null;
  onConsumePendingFilter?: () => void;
  onRestockInPurchases?: (rows: PurchaseLineInput[], sourceLabel: string) => void;
  onSendToSale?: (items: { batch: InventoryBatch; qty: number }[], sourceLabel: string) => void;
  onOpenPetStores?: (tab?: 'pet_foods' | 'pet_accessories') => void;
}

export function InventoryView({
  pendingFilter,
  onConsumePendingFilter,
  onRestockInPurchases,
  onSendToSale,
  onOpenPetStores,
}: InventoryViewProps) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    products,
    batches,
    sales,
    stockLedger,
  } = useShop();

  const [tab, setTab] = useState<
    | 'products'
    | 'near_expiry'
    | 'low_stock'
    | 'ledger'
    | 'scan'
    | 'label'
  >('products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedProductIds, setExpandedProductIds] = useState<Record<string, boolean>>({});
  const [showAllBatches, setShowAllBatches] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [ledgerTimeline, setLedgerTimeline] = useState<StockTimeline>('30d');
  const [ledgerCustomFrom, setLedgerCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [ledgerCustomTo, setLedgerCustomTo] = useState<string>(() => todayISO());
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<
    'all' | 'purchase' | 'sale' | 'return' | 'adjustment_in' | 'adjustment_out'
  >('all');

  useEffect(() => {
    if (!pendingFilter) return;
    if (pendingFilter.tab === 'ledger') {
      setTab('ledger');
    } else if (pendingFilter.tab === 'near_expiry' || pendingFilter.tab === 'alerts') {
      setTab('near_expiry');
    } else if (pendingFilter.tab === 'low_stock' || pendingFilter.lowStockOnly) {
      setTab('low_stock');
    } else if (pendingFilter.tab === 'scan') {
      setTab('scan');
    } else if (pendingFilter.tab === 'label') {
      const q = (pendingFilter.search || '').trim().toLowerCase();
      let matchedProduct: Product | undefined;
      if (q) {
        matchedProduct = products.find((p) => {
          const prodBatches = batches.filter((b) => b.productId === p.id);
          return (
            p.name.toLowerCase().includes(q) ||
            p.manufacturer.toLowerCase().includes(q) ||
            (p.barcode && p.barcode.toLowerCase().includes(q)) ||
            p.hsnCode.toLowerCase().includes(q) ||
            prodBatches.some((b) => b.batchNumber.toLowerCase().includes(q))
          );
        });
      }
      const targetProduct = matchedProduct || products[0];
      setLabelSeeds(targetProduct ? [{ product: targetProduct, copies: 4 }] : []);
      setTab('label');
    } else {
      setTab('products');
      if (pendingFilter.tab === 'batches') {
        setShowAllBatches(true);
      }
    }
    if (pendingFilter.categoryFilter !== undefined) {
      const incoming = pendingFilter.categoryFilter;
      if (incoming === 'all') {
        setCategoryFilter('all');
      } else if (
        incoming === 'pet_store' ||
        incoming === 'pet_foods' ||
        incoming === 'pet_accessories' ||
        incoming === 'pet_accessories_only'
      ) {
        setCategoryFilter('pet_store');
      } else {
        setCategoryFilter('pharmacy');
      }
    }
    if (pendingFilter.search !== undefined) {
      setSearch(pendingFilter.search);
    } else {
      setSearch('');
    }
    onConsumePendingFilter?.();
  }, [batches, pendingFilter, products, onConsumePendingFilter]);

  // Edit product modal
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // Stock adjustment modal
  const [adjustTarget, setAdjustTarget] = useState<InventoryBatch | null>(null);
  const [adjDirection, setAdjDirection] = useState<'adjustment_in' | 'adjustment_out'>('adjustment_in');
  const [adjQty, setAdjQty] = useState('1');
  const [adjNotes, setAdjNotes] = useState('Physical stock count adjustment');

  // Stock Movement History modal
  const [historyTarget, setHistoryTarget] = useState<{
    productId: string;
    batchNumber?: string;
  } | null>(null);

  // Barcode & QR Label Generator seeds + multi-select
  const [labelSeeds, setLabelSeeds] = useState<InitialLabelSeed[]>([]);
  const [selectedLabelProductIds, setSelectedLabelProductIds] = useState<string[]>([]);

  // Scan-to-sale queue
  const [scannedSaleQueue, setScannedSaleQueue] = useState<
    { batch: InventoryBatch; qty: number }[]
  >([]);

  const activeHistoryProduct = useMemo(
    () => (historyTarget ? products.find((p) => p.id === historyTarget.productId) || null : null),
    [historyTarget, products]
  );

  const ledgerCountByProduct = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of stockLedger) {
      counts.set(entry.productId, (counts.get(entry.productId) || 0) + 1);
    }
    return counts;
  }, [stockLedger]);

  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  const batchesByProductMap = useMemo(() => {
    const map = new Map<string, InventoryBatch[]>();
    for (const b of batches) {
      const existing = map.get(b.productId);
      if (existing) existing.push(b);
      else map.set(b.productId, [b]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    }
    return map;
  }, [batches]);

  const toggleProductBatches = (productId: string) => {
    setExpandedProductIds((prev) => ({
      ...prev,
      [productId]: !(showAllBatches ? prev[productId] ?? true : prev[productId] ?? false),
    }));
  };

  const toggleShowAllBatches = () => {
    const next = !showAllBatches;
    setShowAllBatches(next);
    setExpandedProductIds({});
  };

  const categoryCounts = useMemo(() => {
    let pharmacy = 0;
    let petStore = 0;
    for (const p of products) {
      if (isAnyPetStoreProduct(p)) petStore += 1;
      else pharmacy += 1;
    }
    return { all: products.length, pharmacy, petStore };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        categoryFilter === 'pet_store' ||
        categoryFilter === 'pet_foods' ||
        categoryFilter === 'pet_accessories' ||
        categoryFilter === 'pet_accessories_only'
      ) {
        if (!isAnyPetStoreProduct(p)) return false;
      } else if (categoryFilter === 'pharmacy') {
        if (isAnyPetStoreProduct(p)) return false;
      } else if (categoryFilter !== 'all' && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const prodBatches = batchesByProductMap.get(p.id) || [];
      return (
        p.name.toLowerCase().includes(q) ||
        p.manufacturer.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.hsnCode.toLowerCase().includes(q) ||
        prodBatches.some((b) => b.batchNumber.toLowerCase().includes(q))
      );
    });
  }, [products, batchesByProductMap, search, categoryFilter]);

  const selectedLabelProductSet = useMemo(
    () => new Set(selectedLabelProductIds),
    [selectedLabelProductIds]
  );

  const selectedVisibleLabelProducts = useMemo(
    () => filteredProducts.filter((p) => selectedLabelProductSet.has(p.id)),
    [filteredProducts, selectedLabelProductSet]
  );

  const allVisibleLabelProductsSelected =
    filteredProducts.length > 0 &&
    selectedVisibleLabelProducts.length === filteredProducts.length;

  const toggleSelectLabelProduct = (productId: string) => {
    setSelectedLabelProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const toggleSelectAllLabelProducts = () => {
    if (allVisibleLabelProductsSelected) {
      const visibleIds = new Set(filteredProducts.map((p) => p.id));
      setSelectedLabelProductIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const next = new Set(selectedLabelProductIds);
      for (const p of filteredProducts) next.add(p.id);
      setSelectedLabelProductIds(Array.from(next));
    }
  };

  const seedLabelStudio = (seeds?: InitialLabelSeed[]) => {
    if (seeds && seeds.length > 0) {
      setLabelSeeds(seeds);
    } else if (selectedVisibleLabelProducts.length > 0) {
      setLabelSeeds(selectedVisibleLabelProducts.map((p) => ({ product: p, copies: 4 })));
    } else if (filteredProducts.length > 0) {
      setLabelSeeds([{ product: filteredProducts[0], copies: 4 }]);
    } else {
      setLabelSeeds([]);
    }
  };

  const openBarcodeLabelStudio = (seeds?: InitialLabelSeed[]) => {
    seedLabelStudio(seeds);
    setTab('label');
  };

  const handleSaveBarcodeFromLabelStudio = async (product: Product, barcode: string) => {
    if (!shop || !operator) return;
    await linkBarcodeToProduct(shop, operator, product, barcode);
    setMsg(`Saved barcode ${barcode} to ${product.name}.`);
  };

  const scannedCartQtyByBatchId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of scannedSaleQueue) {
      map[item.batch.id] = (map[item.batch.id] || 0) + item.qty;
    }
    return map;
  }, [scannedSaleQueue]);

  const scannedQueueUnits = useMemo(
    () => scannedSaleQueue.reduce((sum, item) => sum + item.qty, 0),
    [scannedSaleQueue]
  );

  const handleInventoryScanBatch = (
    batch: InventoryBatch,
    qty: number,
    rawCode?: string
  ): ScanResolveResult => {
    const code = rawCode || batch.batchNumber;
    if (isBatchExpired(batch.expiryDate)) {
      return {
        ok: false,
        code,
        message: `${batch.productName} (${batch.batchNumber}) expired on ${batch.expiryDate}.`,
      };
    }
    if (batch.quantity <= 0) {
      return {
        ok: false,
        code,
        message: `${batch.productName} (${batch.batchNumber}) is out of stock.`,
      };
    }
    const existingQty = scannedCartQtyByBatchId[batch.id] || 0;
    const addable = Math.min(qty, batch.quantity - existingQty);
    if (addable <= 0) {
      return {
        ok: false,
        code,
        message: `All ${batch.quantity} available units of ${batch.productName} are already queued.`,
      };
    }
    setScannedSaleQueue((prev) => {
      const idx = prev.findIndex((x) => x.batch.id === batch.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + addable };
        return next;
      }
      return [...prev, { batch, qty: addable }];
    });
    return {
      ok: true,
      code,
      batch,
      qtyAdded: addable,
      message: `${batch.productName} (${batch.batchNumber}) queued for Sale (+${addable}).`,
    };
  };

  const handleSendScannedQueueToSale = () => {
    if (!onSendToSale || scannedSaleQueue.length === 0) return;
    const itemsToSend = scannedSaleQueue;
    const unitCount = itemsToSend.reduce((s, it) => s + it.qty, 0);
    setScannedSaleQueue([]);
    setTab('products');
    onSendToSale(
      itemsToSend,
      `Added ${unitCount} scanned item${unitCount === 1 ? '' : 's'} from Inventory Sale Scan.`
    );
  };

  const alertData = useMemo(() => {
    const expired = batches.filter((b) => b.quantity > 0 && daysUntilExpiry(b.expiryDate) < 0);
    const nearExpiry = batches.filter((b) => {
      const d = daysUntilExpiry(b.expiryDate);
      return b.quantity > 0 && d >= 0 && d <= 90;
    });
    const lowStock = products.filter((p) => p.active && p.totalStock < p.minStockLevel);
    return { expired, nearExpiry, lowStock };
  }, [batches, products]);

  // Stock Ledger timeline filtering & summary
  const ledgerAnalysis = useMemo(() => {
    const now = new Date();

    const withMs = stockLedger.map((entry) => ({
      entry,
      ms: entry.createdAt?.toDate ? entry.createdAt.toDate().getTime() : null,
    }));

    const countsByWindow = {} as Record<StockTimeline, number>;
    for (const opt of STOCK_TIMELINE_OPTIONS) {
      countsByWindow[opt.id] = withMs.filter((item) =>
        matchesStockDateRange(item.ms, opt.id, ledgerCustomFrom, ledgerCustomTo, now)
      ).length;
    }

    const q = ledgerSearch.trim().toLowerCase();
    const filtered = withMs
      .filter(({ entry, ms }) => {
        if (!matchesStockDateRange(ms, ledgerTimeline, ledgerCustomFrom, ledgerCustomTo, now)) {
          return false;
        }
        if (ledgerTypeFilter !== 'all' && entry.type !== ledgerTypeFilter) return false;
        if (!q) return true;
        return (
          entry.productName.toLowerCase().includes(q) ||
          entry.batchNumber.toLowerCase().includes(q) ||
          (entry.refNumber && entry.refNumber.toLowerCase().includes(q)) ||
          (entry.notes && entry.notes.toLowerCase().includes(q)) ||
          (entry.performedByName && entry.performedByName.toLowerCase().includes(q))
        );
      })
      .map((item) => item.entry);

    let stockIn = 0;
    let stockOut = 0;
    for (const e of filtered) {
      if (e.qtyChange >= 0) stockIn += e.qtyChange;
      else stockOut += Math.abs(e.qtyChange);
    }

    return {
      countsByWindow,
      filtered,
      summary: {
        count: filtered.length,
        stockIn,
        stockOut,
        netChange: stockIn - stockOut,
      },
    };
  }, [stockLedger, ledgerTimeline, ledgerCustomFrom, ledgerCustomTo, ledgerTypeFilter, ledgerSearch]);

  const activeLedgerWindowMeta =
    STOCK_TIMELINE_OPTIONS.find((w) => w.id === ledgerTimeline) || STOCK_TIMELINE_OPTIONS[2];

  const handleExportLedgerCSV = () => {
    if (ledgerAnalysis.filtered.length === 0) {
      setMsg(
        lang === 'te'
          ? 'ఎగుమతి చేయడానికి ఈ కాలపరిమితిలో స్టాక్ కదలికలు లేవు.'
          : 'No stock ledger movements match this timeline to export.'
      );
      return;
    }
    const rows = ledgerAnalysis.filtered.map((entry) => ({
      'Date & Time': entry.createdAt ? entry.createdAt.toDate().toLocaleString('en-IN') : '-',
      Medicine: entry.productName,
      Batch: entry.batchNumber,
      Movement: entry.type.replace('_', ' '),
      Change: entry.qtyChange,
      Balance: entry.balanceAfter,
      'Ref #': entry.refNumber || '',
      Notes: entry.notes || '',
      By: entry.performedByName || '',
    }));
    exportToCSV(rows, `SK_Vet_Stock_Ledger_${ledgerTimeline}_${todayISO()}`);
    setMsg(
      lang === 'te'
        ? `${rows.length} స్టాక్ లెడ్జర్ ఎంట్రీలు CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} stock ledger movements (${activeLedgerWindowMeta.longEn}) to CSV.`
    );
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setShowProdModal(true);
  };

  const handleDeleteProduct = async (p: Product) => {
    if (!shop || !operator) return;
    const linkedBatches = batches.filter((b) => b.productId === p.id);
    await deleteProductAndBatches(shop, operator, p, linkedBatches);
    setMsg(`Deleted ${p.name}.`);
  };

  const handleConfirmAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !adjustTarget) return;
    const prod = products.find((p) => p.id === adjustTarget.productId);
    if (!prod) return;
    setBusy(true);
    try {
      await adjustBatchStock({
        shop,
        operator,
        product: prod,
        batchDoc: adjustTarget,
        direction: adjDirection,
        qtyDelta: Number(adjQty) || 0,
        notes: adjNotes,
      });
      setAdjustTarget(null);
      setMsg(`Adjusted stock for ${prod.name} [${adjustTarget.batchNumber}].`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Adjustment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportInventoryExcel = () => {
    const rows = batches.map((b) => ({
      Product: b.productName,
      Category: categoryLabel(b.category),
      'Batch Number': b.batchNumber,
      'Expiry Date': b.expiryDate,
      'Available Qty': b.quantity,
      MRP: b.mrp,
      'Selling Price': b.sellingPrice,
      ...(isAdmin ? { 'Purchase Rate': b.purchaseRate, 'Stock Value (Cost)': b.quantity * b.purchaseRate } : {}),
      'GST %': b.gstPercent,
    }));
    exportToExcel(rows, 'Batch_Inventory', `SK_Vet_Inventory_${todayISO()}`);
  };

  const handleExportInventoryCSV = () => {
    const listToExport =
      tab === 'low_stock' ? alertData.lowStock : filteredProducts;
    if (listToExport.length === 0) {
      setMsg(
        lang === 'te'
          ? 'CSV ఎగుమతి చేయడానికి సరిపోయే ఉత్పత్తులు లేవు.'
          : 'No inventory products match the current filter to export.'
      );
      return;
    }

    const batchesByProduct = new Map<string, InventoryBatch[]>();
    for (const b of batches) {
      const existing = batchesByProduct.get(b.productId);
      if (existing) existing.push(b);
      else batchesByProduct.set(b.productId, [b]);
    }

    const headers = [
      'Product Name',
      'Barcode',
      'Category',
      'Medicine Type',
      'Manufacturer',
      'HSN Code',
      'Pack Size',
      'Unit',
      'Active Batches',
      'Nearest Expiry',
      'Available Stock',
      'Min Stock Level',
      'Stock Status',
      'Physical Count',
      'MRP',
      'Selling Price',
      ...(isAdmin ? ['Purchase Rate'] : []),
      'GST %',
    ];

    const rows = listToExport.map((p) => {
      const prodBatches = (batchesByProduct.get(p.id) || [])
        .filter((b) => b.quantity > 0)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      const activeBatches = prodBatches.map((b) => `${b.batchNumber} (${b.quantity})`).join('; ');
      const nearestExpiry = prodBatches[0]?.expiryDate || '';

      return {
        'Product Name': p.name,
        Barcode: p.barcode || '',
        Category: categoryLabel(p.category),
        'Medicine Type': p.medicineType,
        Manufacturer: p.manufacturer,
        'HSN Code': p.hsnCode || '',
        'Pack Size': p.packSize || '',
        Unit: p.unit || '',
        'Active Batches': activeBatches,
        'Nearest Expiry': nearestExpiry,
        'Available Stock': p.totalStock,
        'Min Stock Level': p.minStockLevel,
        'Stock Status': p.totalStock < p.minStockLevel ? 'Low Stock' : 'In Stock',
        'Physical Count': '',
        MRP: p.mrp.toFixed(2),
        'Selling Price': p.sellingPrice.toFixed(2),
        ...(isAdmin ? { 'Purchase Rate': p.purchaseRate.toFixed(2) } : {}),
        'GST %': p.gstPercent,
      };
    });

    exportToCSV(rows, `SK_Vet_Inventory_Barcodes_${todayISO()}`, headers);
    setMsg(
      lang === 'te'
        ? `${rows.length} ఉత్పత్తులు (బార్‌కోడ్‌లతో) CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} products (with barcodes) to CSV.`
    );
  };

  return (
    <section
      aria-label={t(lang, 'inventoryTitle')}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Unified Header + Simplified Scrollable Tab Panel */}
      <div className="px-4 sm:px-6 pt-4 pb-3.5 border-b border-slate-200 bg-white space-y-3.5 min-w-0">
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-x-2.5 gap-y-0.5 flex-wrap min-w-0 pt-0.5 sm:pt-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
              {t(lang, 'inventoryTitle')}
            </h1>
            <span className="text-xs text-slate-500 font-mono-num tabular-nums">
              {products.length} {lang === 'te' ? 'ఉత్పత్తులు' : 'products'} · {batches.length}{' '}
              {lang === 'te' ? 'బ్యాచ్‌లు' : 'batches'}
            </span>
          </div>

          {/* Unified 3-Tab Top-Right Control: Scan, Label, Export */}
          <div
            role="tablist"
            aria-label={lang === 'te' ? 'స్కాన్, లేబుల్ & ఎగుమతి' : 'Scan, Label and Export'}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'scan'}
              onClick={() => setTab('scan')}
              className={`h-8 min-w-[96px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === 'scan'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white text-slate-800 hover:bg-teal-50/70'
              }`}
            >
              <ScanLine
                className={`w-3.5 h-3.5 shrink-0 ${
                  tab === 'scan' ? 'text-white' : 'text-teal-700'
                }`}
              />
              <span className="whitespace-nowrap">{lang === 'te' ? 'స్కాన్' : 'Scan'}</span>
              {scannedQueueUnits > 0 && (
                <span
                  className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                    tab === 'scan' ? 'text-white/90' : 'text-teal-700 font-bold'
                  }`}
                >
                  ({scannedQueueUnits})
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === 'label'}
              onClick={() => openBarcodeLabelStudio()}
              className={`h-8 min-w-[96px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === 'label'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Barcode
                className={`w-3.5 h-3.5 shrink-0 ${
                  tab === 'label' ? 'text-white' : 'text-slate-700'
                }`}
              />
              <span className="whitespace-nowrap">{lang === 'te' ? 'లేబుల్' : 'Label'}</span>
              {selectedVisibleLabelProducts.length > 0 && (
                <span
                  className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                    tab === 'label' ? 'text-white/90' : 'text-slate-600 font-bold'
                  }`}
                >
                  ({selectedVisibleLabelProducts.length})
                </span>
              )}
            </button>

            {/* Export Tab inside Unified 3-Tab Strip (under Label on mobile, 3rd tab on desktop) */}
            <div className="relative flex">
              <button
                type="button"
                role="tab"
                aria-selected={exportMenuOpen}
                onClick={() => setExportMenuOpen((prev) => !prev)}
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                className={`w-full h-8 min-w-[96px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  exportMenuOpen
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Download
                  className={`w-3.5 h-3.5 shrink-0 ${
                    exportMenuOpen ? 'text-white' : 'text-slate-600'
                  }`}
                />
                <span className="whitespace-nowrap">{lang === 'te' ? 'ఎగుమతి' : 'Export'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 ${
                    exportMenuOpen ? 'text-white/90' : 'text-slate-500'
                  }`}
                />
              </button>
              {exportMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setExportMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportInventoryExcel();
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>{lang === 'te' ? 'Excel (.xlsx) — బ్యాచ్ స్టాక్' : 'Excel (.xlsx) — Batch Stock'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportInventoryCSV();
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>{lang === 'te' ? 'CSV — ఉత్పత్తులు & బార్‌కోడ్‌లు' : 'CSV — Products & Barcodes'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Clean Horizontally Scrollable Full-Width Tab Strip */}
        <div
          role="tablist"
          aria-label="Inventory sections"
          className="w-full max-w-full flex items-center gap-1.5 p-1.5 bg-slate-100/90 border border-slate-200/90 rounded-xl overflow-x-auto touch-pan-x snap-x snap-mandatory no-scrollbar"
        >
          {(
            [
              {
                id: 'products' as const,
                label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                count: products.length,
                icon: Package,
                alertTone: false,
                activeCls: 'bg-sky-600 text-white shadow-xs',
                idleIcon: 'text-sky-700',
              },
              {
                id: 'near_expiry' as const,
                label: t(lang, 'nearExpiryTab'),
                count: alertData.expired.length + alertData.nearExpiry.length,
                icon: Clock,
                alertTone: alertData.expired.length + alertData.nearExpiry.length > 0,
                activeCls: 'bg-rose-600 text-white shadow-xs',
                idleIcon: 'text-rose-700',
              },
              {
                id: 'low_stock' as const,
                label: t(lang, 'lowStockTab'),
                count: alertData.lowStock.length,
                icon: AlertTriangle,
                alertTone: alertData.lowStock.length > 0,
                activeCls: 'bg-amber-600 text-white shadow-xs',
                idleIcon: 'text-amber-700',
              },
              {
                id: 'ledger' as const,
                label: t(lang, 'stockLedger'),
                count: stockLedger.length,
                icon: ArrowDownUp,
                alertTone: false,
                activeCls: 'bg-sky-700 text-white shadow-xs',
                idleIcon: 'text-sky-800',
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`flex-none xl:flex-1 min-w-max shrink-0 snap-start min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs sm:text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? item.activeCls
                    : 'bg-white/90 hover:bg-white text-slate-800 border border-slate-200/75'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-white' : item.idleIcon
                  }`}
                />
                <span className="whitespace-nowrap">{item.label}</span>
                <span
                  className={`font-mono-num tabular-nums text-[11px] sm:text-xs whitespace-nowrap ${
                    active
                      ? 'text-white/90'
                      : item.alertTone
                      ? 'text-rose-700 font-bold'
                      : 'text-slate-500'
                  }`}
                >
                  ({item.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className="mx-4 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg('')}
            aria-label="Dismiss message"
            className="text-sky-600 hover:text-sky-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {scannedSaleQueue.length > 0 && tab !== 'scan' && (
        <div className="mx-4 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">
            <strong className="font-mono-num tabular-nums">{scannedQueueUnits}</strong>{' '}
            {lang === 'te'
              ? 'స్కాన్ చేసిన వస్తువులు బిల్లింగ్‌కు సిద్ధంగా ఉన్నాయి'
              : `scanned ${scannedQueueUnits === 1 ? 'unit' : 'units'} ready for Sale Bill`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {onSendToSale && (
              <button
                type="button"
                onClick={handleSendScannedQueueToSale}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {lang === 'te' ? 'సేల్ బిల్ తెరువు →' : 'Open Sale Bill →'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setScannedSaleQueue([])}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB 1: ALL PRODUCTS & BATCH-WISE STOCK ==================== */}
      {tab === 'products' && (
        <div>
          {/* Unified Toolbar inside Inventory Card */}
          <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-slate-50/50">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
              {/* Scrollable 3-Tab Category Filter: All Products, Pharmacy, Pet Store */}
              <div
                role="tablist"
                aria-label="Filter products by category"
                className="w-full sm:w-auto flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto touch-pan-x shrink-0"
              >
                {(
                  [
                    {
                      id: 'all',
                      label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                      count: categoryCounts.all,
                      activeCls: 'bg-slate-900 text-white shadow-xs',
                    },
                    {
                      id: 'pharmacy',
                      label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                      count: categoryCounts.pharmacy,
                      activeCls: 'bg-emerald-600 text-white shadow-xs',
                    },
                    {
                      id: 'pet_store',
                      label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                      count: categoryCounts.petStore,
                      activeCls: 'bg-amber-500 text-white shadow-xs',
                    },
                  ] as const
                ).map((cat) => {
                  const active =
                    categoryFilter === cat.id ||
                    ((categoryFilter === 'pet_foods' ||
                      categoryFilter === 'pet_accessories' ||
                      categoryFilter === 'pet_accessories_only') &&
                      cat.id === 'pet_store');
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`flex-none sm:flex-1 min-w-max shrink-0 min-h-[36px] inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? cat.activeCls
                          : 'text-slate-700 hover:text-slate-900 hover:bg-white/80'
                      }`}
                    >
                      <span className="whitespace-nowrap">{cat.label}</span>
                      <span
                        className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                          active ? 'text-white/85' : 'text-slate-500'
                        }`}
                      >
                        ({cat.count})
                      </span>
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
                      ? 'ఉత్పత్తి, బ్యాచ్, బార్‌కోడ్ వెతకండి...'
                      : 'Search product, batch, barcode...'
                  }
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2.5 text-xs shrink-0">
              <button
                type="button"
                onClick={toggleShowAllBatches}
                aria-pressed={showAllBatches}
                className={`h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  showAllBatches
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {showAllBatches
                  ? lang === 'te'
                    ? 'బ్యాచ్‌లు దాచు'
                    : 'Collapse Batches'
                  : lang === 'te'
                  ? 'బ్యాచ్‌లు చూపు'
                  : 'Expand Batches'}
              </button>

              {onOpenPetStores && categoryFilter === 'pet_store' && (
                <button
                  type="button"
                  onClick={() => onOpenPetStores()}
                  className="font-semibold text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  {lang === 'te' ? 'పెట్ స్టోర్‌లో తెరవండి →' : 'Open Pet Store →'}
                </button>
              )}

              <span className="font-mono-num tabular-nums text-slate-500 whitespace-nowrap">
                {filteredProducts.length} / {products.length}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleLabelProductsSelected}
                      disabled={filteredProducts.length === 0}
                      onChange={toggleSelectAllLabelProducts}
                      aria-label="Select all visible products for barcode label printing"
                      className="w-3.5 h-3.5 rounded border-slate-300 accent-slate-900 cursor-pointer disabled:opacity-40"
                    />
                  </th>
                  <th className="text-left px-4 py-2.5 font-semibold">
                    {lang === 'te' ? 'మందు / ఉత్పత్తి' : 'Product'}
                  </th>
                  <th className="text-left px-4 py-2.5 font-semibold">
                    {lang === 'te' ? 'బ్యాచ్‌లు · గడువు' : 'Batches · Expiry'}
                  </th>
                  <th className="text-right px-4 py-2.5 font-semibold">
                    {lang === 'te' ? 'ధర / MRP' : 'Sell / MRP'}
                  </th>
                  {isAdmin && (
                    <th className="text-right px-4 py-2.5 font-semibold">
                      {lang === 'te' ? 'కొనుగోలు ధర' : 'Buy Rate'}
                    </th>
                  )}
                  <th className="text-right px-4 py-2.5 font-semibold">
                    {lang === 'te' ? 'స్టాక్ / కనిష్టం' : 'Stock / Min'}
                  </th>
                  <th className="text-right px-4 py-2.5 font-semibold">
                    {lang === 'te' ? 'చర్యలు' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isOut = p.totalStock <= 0;
                  const isLow = p.totalStock < p.minStockLevel;
                  const isCheckedForLabel = selectedLabelProductSet.has(p.id);
                  const prodBatches = batchesByProductMap.get(p.id) || [];
                  const activeBatches = prodBatches.filter((b) => b.quantity > 0);
                  const nearestBatch = activeBatches[0] || prodBatches[0];
                  const nearestStatus = nearestBatch ? getExpiryStatus(nearestBatch.expiryDate) : null;
                  const nearestDays = nearestBatch ? daysUntilExpiry(nearestBatch.expiryDate) : null;
                  const q = search.trim().toLowerCase();
                  const hasBatchSearchHit =
                    Boolean(q) &&
                    prodBatches.some((b) => b.batchNumber.toLowerCase().includes(q));
                  const isExpanded =
                    prodBatches.length > 0 &&
                    (hasBatchSearchHit ||
                      (expandedProductIds[p.id] !== undefined
                        ? expandedProductIds[p.id]
                        : showAllBatches));
                  const colCount = isAdmin ? 7 : 6;
                  const histCount = ledgerCountByProduct.get(p.id) || 0;

                  return (
                    <React.Fragment key={p.id}>
                      <tr
                        className={
                          isCheckedForLabel
                            ? 'bg-slate-100/70 hover:bg-slate-100'
                            : isOut
                            ? 'bg-rose-50/30 hover:bg-rose-50/50'
                            : 'hover:bg-slate-50/80'
                        }
                      >
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isCheckedForLabel}
                            onChange={() => toggleSelectLabelProduct(p.id)}
                            aria-label={`Select ${p.name} for barcode labels`}
                            className="w-3.5 h-3.5 rounded border-slate-300 accent-slate-900 cursor-pointer"
                          />
                        </td>

                        {/* Consolidated Product Info (Name + Category · Manufacturer · Pack + Barcode/HSN) */}
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2">
                            {prodBatches.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => toggleProductBatches(p.id)}
                                aria-expanded={isExpanded}
                                aria-label={
                                  isExpanded
                                    ? `Collapse batches for ${p.name}`
                                    : `Expand batches for ${p.name}`
                                }
                                className="mt-0.5 p-0.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </button>
                            ) : (
                              <span className="w-5 shrink-0" aria-hidden="true" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 text-sm leading-snug">
                                {p.name}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                <span className="font-medium text-slate-600">
                                  {categoryLabel(p.category)}
                                </span>
                                {p.manufacturer ? ` · ${p.manufacturer}` : ''}
                                {p.packSize ? ` · ${p.packSize}` : ''}
                                {p.unit ? ` (${p.unit})` : ''}
                              </p>
                              {(p.barcode || p.hsnCode) && (
                                <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                                  {[
                                    p.barcode ? `EAN ${p.barcode}` : '',
                                    p.hsnCode ? `HSN ${p.hsnCode}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Batches & Nearest Expiry */}
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {prodBatches.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => toggleProductBatches(p.id)}
                              className="text-left group cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-800 group-hover:text-slate-950">
                                <Layers className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-700 shrink-0" />
                                {prodBatches.length}{' '}
                                {prodBatches.length === 1 ? 'Batch' : 'Batches'}
                              </span>
                              {nearestBatch && (
                                <div className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                                  {nearestBatch.batchNumber} ·{' '}
                                  <span
                                    className={
                                      nearestStatus === 'expired' || nearestStatus === 'critical'
                                        ? 'text-rose-700 font-semibold'
                                        : nearestStatus === 'near'
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-emerald-700 font-medium'
                                    }
                                  >
                                    {nearestBatch.expiryDate}
                                    {nearestStatus === 'expired' && nearestDays !== null
                                      ? ` (Exp ${Math.abs(nearestDays)}d)`
                                      : nearestStatus === 'critical' || nearestStatus === 'near'
                                      ? ` (${nearestDays}d)`
                                      : ''}
                                  </span>
                                </div>
                              )}
                            </button>
                          ) : (
                            <span className="text-slate-600">No batches</span>
                          )}
                        </td>

                        {/* Merged Sell Price + MRP + GST */}
                        <td className="px-4 py-3 text-right font-mono-num tabular-nums whitespace-nowrap">
                          <p className="font-semibold text-slate-900">
                            ₹{p.sellingPrice.toFixed(2)}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            MRP ₹{p.mrp.toFixed(2)} · GST {p.gstPercent}%
                          </p>
                        </td>

                        {isAdmin && (
                          <td className="px-4 py-3 text-right font-mono-num tabular-nums text-xs text-slate-700 whitespace-nowrap">
                            ₹{p.purchaseRate.toFixed(2)}
                          </td>
                        )}

                        {/* Clean Single Stock / Min Status */}
                        <td className="px-4 py-3 text-right font-mono-num tabular-nums whitespace-nowrap">
                          <p>
                            <span
                              className={`font-bold ${
                                isOut
                                  ? 'text-rose-700'
                                  : isLow
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {p.totalStock}
                            </span>
                            <span className="text-xs text-slate-600"> / {p.minStockLevel}</span>
                          </p>
                          {isLow && (
                            <p
                              className={`text-[11px] font-sans font-semibold ${
                                isOut ? 'text-rose-700' : 'text-amber-700'
                              }`}
                            >
                              {isOut
                                ? lang === 'te'
                                  ? 'స్టాక్ లేదు'
                                  : 'Out of stock'
                                : lang === 'te'
                                ? 'తక్కువ స్టాక్'
                                : 'Low stock'}
                            </p>
                          )}
                        </td>

                        {/* Streamlined Uniform Ghost Icon Actions */}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {isAdmin && onRestockInPurchases && (
                              <button
                                type="button"
                                onClick={() =>
                                  onRestockInPurchases(
                                    [buildRestockPurchaseRow(p)],
                                    `Restocking ${p.name} from Inventory`
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                                  isLow
                                    ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 mr-1'
                                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                                title={lang === 'te' ? 'కొనుగోళ్లలో రీస్టాక్ చేయండి' : 'Restock in Purchases'}
                              >
                                <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                                {isLow && <span>{lang === 'te' ? 'రీస్టాక్' : 'Restock'}</span>}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openBarcodeLabelStudio([{ product: p, copies: 4 }])}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                              title={lang === 'te' ? 'బార్‌కోడ్ లేబుల్ ప్రింట్' : 'Print barcode label'}
                            >
                              <Barcode className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryTarget({ productId: p.id })}
                              className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                              title={
                                lang === 'te'
                                  ? 'స్టాక్ కదలికల చరిత్ర'
                                  : `Stock Movement History (${histCount})`
                              }
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditProduct(p)}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                                  title="Edit Product"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(p)}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                  title="Delete Product"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Clean Inline Expandable Batch-Wise Stock Rows */}
                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={colCount} className="px-4 py-2.5 sm:pl-11">
                            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                    <tr>
                                      <th className="text-left px-3 py-2 font-medium">Batch #</th>
                                      <th className="text-left px-3 py-2 font-medium">Expiry Date</th>
                                      <th className="text-left px-3 py-2 font-medium">Status</th>
                                      <th className="text-right px-3 py-2 font-medium">Qty</th>
                                      {isAdmin && (
                                        <th className="text-right px-3 py-2 font-medium">Cost</th>
                                      )}
                                      <th className="text-right px-3 py-2 font-medium">Sell</th>
                                      <th className="text-right px-3 py-2 font-medium">Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {prodBatches.map((b) => {
                                      const status = getExpiryStatus(b.expiryDate);
                                      const days = daysUntilExpiry(b.expiryDate);
                                      const isBatchHighlighted =
                                        Boolean(q) && b.batchNumber.toLowerCase().includes(q);
                                      return (
                                        <tr
                                          key={b.id}
                                          className={
                                            isBatchHighlighted
                                              ? 'bg-slate-100/80'
                                              : status === 'expired'
                                              ? 'bg-rose-50/35'
                                              : 'hover:bg-slate-50'
                                          }
                                        >
                                          <td className="px-3 py-2 font-mono-num font-semibold text-slate-800">
                                            {b.batchNumber}
                                          </td>
                                          <td className="px-3 py-2 font-mono-num text-slate-700">
                                            {b.expiryDate}
                                          </td>
                                          <td className="px-3 py-2 font-semibold whitespace-nowrap">
                                            {status === 'expired' && (
                                              <span className="text-rose-700">
                                                Expired ({Math.abs(days)}d ago)
                                              </span>
                                            )}
                                            {status === 'critical' && (
                                              <span className="text-rose-700">
                                                Critical ({days}d left)
                                              </span>
                                            )}
                                            {status === 'near' && (
                                              <span className="text-amber-700">
                                                Near Expiry ({days}d left)
                                              </span>
                                            )}
                                            {status === 'valid' && (
                                              <span className="text-emerald-700">
                                                Valid ({days}d left)
                                              </span>
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-right font-mono-num tabular-nums font-bold text-slate-900">
                                            {b.quantity}
                                          </td>
                                          {isAdmin && (
                                            <td className="px-3 py-2 text-right font-mono-num tabular-nums text-slate-700">
                                              {formatCurrency(b.purchaseRate)}
                                            </td>
                                          )}
                                          <td className="px-3 py-2 text-right font-mono-num tabular-nums text-slate-900">
                                            {formatCurrency(b.sellingPrice)}
                                          </td>
                                          <td className="px-3 py-2 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end gap-1">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openBarcodeLabelStudio([
                                                    {
                                                      product: p,
                                                      batch: b,
                                                      copies: Math.min(24, Math.max(1, b.quantity)),
                                                    },
                                                  ])
                                                }
                                                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                                                title="Print batch label"
                                              >
                                                <Barcode className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setHistoryTarget({
                                                    productId: b.productId,
                                                    batchNumber: b.batchNumber,
                                                  })
                                                }
                                                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                                                title="View batch history"
                                              >
                                                <History className="w-3.5 h-3.5" />
                                              </button>
                                              {isAdmin && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setAdjustTarget(b);
                                                    setAdjQty('1');
                                                    setAdjNotes('Physical stock verification');
                                                  }}
                                                  className="px-2 py-0.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded cursor-pointer transition-colors"
                                                >
                                                  Adjust
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="px-4 py-10 text-center text-sm text-slate-500">
                      {lang === 'te'
                        ? 'సరిపోయే ఉత్పత్తులు ఏవీ లేవు.'
                        : 'No products match this filter. Add products manually or record a Purchase Invoice.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: NEAR EXPIRY ==================== */}
      {tab === 'near_expiry' && (
        <NearExpiryTabPanel
          lang={lang}
          isAdmin={isAdmin}
          products={products}
          batches={batches}
          categoryLabel={categoryLabel}
          onInspectHistory={(target) => setHistoryTarget(target)}
          onPrintLabels={(seeds) => openBarcodeLabelStudio(seeds)}
          onAdjustBatch={
            isAdmin
              ? (b) => {
                  setAdjustTarget(b);
                  setAdjQty('1');
                  setAdjNotes('Expiry review stock adjustment');
                }
              : undefined
          }
          onRestockInPurchases={onRestockInPurchases}
          onNotify={(m) => setMsg(m)}
        />
      )}

      {/* ==================== TAB 3: LOW STOCK ==================== */}
      {tab === 'low_stock' && (
        <LowStockTabPanel
          lang={lang}
          isAdmin={isAdmin}
          products={products}
          batches={batches}
          sales={sales}
          stockLedger={stockLedger}
          categoryLabel={categoryLabel}
          onInspectHistory={(target) => setHistoryTarget(target)}
          onPrintLabels={(seeds) => openBarcodeLabelStudio(seeds)}
          onRestockInPurchases={onRestockInPurchases}
          onNotify={(m) => setMsg(m)}
        />
      )}

      {/* ==================== TAB 4: STOCK LEDGER (TIME-WINDOWED) ==================== */}
      {tab === 'ledger' && (
        <div>
          {/* Header & Uniform Timeline Bar */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 space-y-3 bg-slate-50/40">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {t(lang, 'stockLedger')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te'
                    ? 'కాలపరిమితి వారీగా స్టాక్ రాక, అమ్మకాలు మరియు సర్దుబాట్లను పరిశీలించండి'
                    : 'Track stock purchases, sales, returns, and adjustments across timelines'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <UniformTimelineBar
                  options={STOCK_TIMELINE_OPTIONS}
                  value={ledgerTimeline}
                  onChange={(next) => setLedgerTimeline(next as StockTimeline)}
                  counts={ledgerAnalysis.countsByWindow}
                  lang={lang}
                  ariaLabel={lang === 'te' ? 'స్టాక్ లెడ్జర్ కాల వ్యవధి' : 'Stock ledger timeline'}
                  customFrom={ledgerCustomFrom}
                  customTo={ledgerCustomTo}
                  onCustomFromChange={setLedgerCustomFrom}
                  onCustomToChange={setLedgerCustomTo}
                />
                <button
                  type="button"
                  onClick={handleExportLedgerCSV}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  {lang === 'te' ? 'CSV ఎగుమతి' : 'Export CSV'}
                </button>
              </div>
            </div>

            {/* Search + Movement Type Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder={
                    lang === 'te'
                      ? 'ఉత్పత్తి, బ్యాచ్, రిఫరెన్స్ వెతకండి...'
                      : 'Search product, batch, ref #, notes...'
                  }
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
              <select
                value={ledgerTypeFilter}
                onChange={(e) =>
                  setLedgerTypeFilter(
                    e.target.value as
                      | 'all'
                      | 'purchase'
                      | 'sale'
                      | 'return'
                      | 'adjustment_in'
                      | 'adjustment_out'
                  )
                }
                aria-label="Filter stock ledger by movement type"
                className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 cursor-pointer"
              >
                <option value="all">{lang === 'te' ? 'అన్ని కదలికలు' : 'All Movements'}</option>
                <option value="purchase">{lang === 'te' ? 'కొనుగోలు' : 'Purchase'}</option>
                <option value="sale">{lang === 'te' ? 'అమ్మకం' : 'Sale'}</option>
                <option value="return">{lang === 'te' ? 'రిటర్న్' : 'Return'}</option>
                <option value="adjustment_in">
                  {lang === 'te' ? 'సర్దుబాటు (+)' : 'Adjustment In'}
                </option>
                <option value="adjustment_out">
                  {lang === 'te' ? 'సర్దుబాటు (−)' : 'Adjustment Out'}
                </option>
              </select>
            </div>
          </div>

          {/* Single-Elevation Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60">
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'te'
                  ? `కదలికలు (${activeLedgerWindowMeta.longTe})`
                  : `Movements (${activeLedgerWindowMeta.longEn})`}
              </p>
              <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-slate-900">
                {ledgerAnalysis.summary.count}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'te' ? 'స్టాక్ రాక' : 'Stock In'}
              </p>
              <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-emerald-700">
                +{ledgerAnalysis.summary.stockIn.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'te' ? 'స్టాక్ బయటకు' : 'Stock Out'}
              </p>
              <p className="mt-0.5 text-lg font-bold font-mono-num tabular-nums text-rose-700">
                −{ledgerAnalysis.summary.stockOut.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'te' ? 'నికర మార్పు' : 'Net Change'}
              </p>
              <p
                className={`mt-0.5 text-lg font-bold font-mono-num tabular-nums ${
                  ledgerAnalysis.summary.netChange > 0
                    ? 'text-emerald-700'
                    : ledgerAnalysis.summary.netChange < 0
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {ledgerAnalysis.summary.netChange > 0
                  ? `+${ledgerAnalysis.summary.netChange.toLocaleString('en-IN')}`
                  : ledgerAnalysis.summary.netChange.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Clean Simple-Color Ledger Table */}
          {ledgerAnalysis.filtered.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-800">
                {lang === 'te'
                  ? `${activeLedgerWindowMeta.longTe} కాలపరిమితిలో స్టాక్ కదలికలు లేవు.`
                  : `No stock movements recorded in ${activeLedgerWindowMeta.longEn}.`}
              </p>
              <p className="text-xs text-slate-500">
                {lang === 'te'
                  ? 'ఎక్కువ కాలపరిమితిని ఎంచుకుని పాత కదలికలను చూడండి.'
                  : 'Select a wider timeline to inspect earlier stock movements.'}
              </p>
              {ledgerTimeline !== 'all' && ledgerAnalysis.countsByWindow.all > 0 && (
                <button
                  type="button"
                  onClick={() => setLedgerTimeline('all')}
                  className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer transition-colors"
                >
                  {lang === 'te'
                    ? `అన్ని కదలికలు చూడండి (${ledgerAnalysis.countsByWindow.all})`
                    : `View All Time (${ledgerAnalysis.countsByWindow.all})`}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Date &amp; Time</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Medicine</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Batch</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Movement</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Change</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Balance</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Ref # / Notes</th>
                    <th className="text-left px-4 py-2.5 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerAnalysis.filtered.slice(0, 150).map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">
                        {entry.createdAt
                          ? entry.createdAt.toDate().toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {entry.productName}
                      </td>
                      <td className="px-4 py-2.5 font-mono-num text-slate-600 whitespace-nowrap">
                        {entry.batchNumber}
                      </td>
                      <td className="px-4 py-2.5 capitalize font-medium text-slate-700 whitespace-nowrap">
                        {entry.type.replace('_', ' ')}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono-num tabular-nums font-bold whitespace-nowrap ${
                          entry.qtyChange >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {entry.qtyChange >= 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {entry.balanceAfter}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <span className="font-mono-num font-medium text-slate-700">
                          {entry.refNumber}
                        </span>
                        {entry.notes ? ` · ${entry.notes}` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {entry.performedByName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 5: SCAN WORKSPACE ==================== */}
      {tab === 'scan' && (
        <BarcodeScannerModal
          open
          inline
          lang={lang}
          products={products}
          batches={batches}
          cartQtyByBatchId={scannedCartQtyByBatchId}
          canLinkBarcode={isAdmin}
          onClose={() => setTab('products')}
          onAddBatch={handleInventoryScanBatch}
          onLinkBarcodeToProduct={isAdmin ? handleSaveBarcodeFromLabelStudio : undefined}
          onSearchInPos={(query) => {
            setTab('products');
            setSearch(query);
          }}
          primaryActionLabel={
            onSendToSale && scannedQueueUnits > 0
              ? lang === 'te'
                ? `సేల్ బిల్ తెరువు (${scannedQueueUnits}) →`
                : `Open Sale Bill (${scannedQueueUnits}) →`
              : undefined
          }
          onPrimaryAction={
            onSendToSale && scannedQueueUnits > 0 ? handleSendScannedQueueToSale : undefined
          }
        />
      )}

      {/* ==================== TAB 6: LABEL STUDIO ==================== */}
      {tab === 'label' && shop && (
        <BarcodeLabelModal
          open
          inline
          lang={lang}
          shop={shop}
          products={products}
          batches={batches}
          initialSeeds={labelSeeds}
          isAdmin={isAdmin}
          onSaveBarcode={isAdmin ? handleSaveBarcodeFromLabelStudio : undefined}
          onClose={() => setTab('products')}
        />
      )}

      {/* ==================== EDIT PRODUCT MODAL (ADMIN) ==================== */}
      <ProductFormModal
        open={showProdModal}
        editingProduct={editingProduct}
        onClose={() => {
          setShowProdModal(false);
          setEditingProduct(null);
        }}
        onSaved={(message) => setMsg(message)}
      />

      {/* ==================== STOCK ADJUSTMENT MODAL ==================== */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAdjustment}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900">
              Stock Adjustment — {adjustTarget.productName}
            </h2>
            <p className="text-xs text-slate-500 font-mono-num">
              Batch: {adjustTarget.batchNumber} · Current Qty: {adjustTarget.quantity}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjDirection('adjustment_in')}
                className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  adjDirection === 'adjustment_in'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                + Add Stock
              </button>
              <button
                type="button"
                onClick={() => setAdjDirection('adjustment_out')}
                className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  adjDirection === 'adjustment_out'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                - Reduce / Damage
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason / Notes</label>
              <input
                type="text"
                required
                value={adjNotes}
                onChange={(e) => setAdjNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Confirm Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== PRODUCT STOCK MOVEMENT HISTORY MODAL ==================== */}
      {activeHistoryProduct && (
        <ProductMovementHistoryModal
          product={activeHistoryProduct}
          initialBatchNumber={historyTarget?.batchNumber}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </section>
  );
}
