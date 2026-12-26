import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileUp,
  History,
  Loader2,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { Product, PRODUCT_CATEGORIES, ProductCategory, PurchaseInvoice } from '../types';
import {
  calculatePurchaseLine,
  calculatePurchaseTotals,
  formatCurrency,
  formatDateShort,
  PurchaseLineInput,
  todayISO,
} from '../utils/calculations';
import { savePurchaseInvoice, saveSupplier } from '../services/shopService';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { getPaymentModeTextClass } from '../utils/categoryTheme';
import {
  buildBlankPetPurchaseRow,
  buildRestockPurchaseRow,
  classifyPurchaseInvoice,
  isAnyPetStoreProduct,
  PurchaseInvoiceOrigin,
} from '../utils/petStoreCatalog';
import { ProductFormModal } from './ProductFormModal';
import {
  buildMonthlyGstReport,
  exportMonthlyGstPurchasesCSV,
  exportMonthlyGstPurchasesExcel,
  getCurrentMonthKey,
} from '../utils/gstReportExport';

export type PurchaseRegisterCategoryFilter = 'all' | 'vet_pharmacy' | 'pet_store';
type QuickPickerCategory = 'all' | 'pharmacy' | 'pet_store';

const emptyRow = (): PurchaseLineInput => ({
  itemName: '',
  hsnCode: '30049099',
  mfr: '',
  pack: '',
  batchNumber: '',
  expiryDate: '2027-12-31',
  quantity: 1,
  freeQuantity: 0,
  mrp: 0,
  purchaseRate: 0,
  discountPercent: 0,
  gstPercent: 12,
  category: 'cattle_buffalo',
});

function getPurchasePaymentColor(mode: PurchaseInvoice['paymentMode']): string {
  if (mode === 'Bank Transfer') return 'text-sky-700 font-semibold';
  return getPaymentModeTextClass(mode);
}

export interface PurchaseDraftPayload {
  sourceLabel: string;
  rows: PurchaseLineInput[];
}

interface PurchasesViewProps {
  pendingDraft?: PurchaseDraftPayload | null;
  onConsumeDraft?: () => void;
  initialRegisterFilter?: PurchaseRegisterCategoryFilter | null;
  onConsumeRegisterFilter?: () => void;
  onOpenPetStores?: (tab?: 'pet_foods' | 'pet_accessories') => void;
}

export function PurchasesView({
  pendingDraft,
  onConsumeDraft,
  initialRegisterFilter,
  onConsumeRegisterFilter,
  onOpenPetStores,
}: PurchasesViewProps) {
  const { shop, operator, isAdmin, lang, suppliers, purchases, products, batches } = useShop();

  // Unified single-level 3-tab switcher: OCR Invoice | Manual Invoice | Invoices
  const [activeTab, setActiveTab] = useState<'ocr' | 'manual' | 'invoices'>('ocr');
  const [draftNotice, setDraftNotice] = useState<string>('');
  const [showNewProductModal, setShowNewProductModal] = useState(false);

  // ==================== NEW PURCHASE STATE ====================
  const [entrySource, setEntrySource] = useState<'manual' | 'ocr'>('ocr');
  const [showExtraCols, setShowExtraCols] = useState(false);
  const [productSearchFocused, setProductSearchFocused] = useState(false);

  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [supplierSearchFocused, setSupplierSearchFocused] = useState(false);
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [entryDate, setEntryDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>(
    'Credit'
  );

  // Quick Add Supplier inline
  const [showNewSupplier, setShowNewSupplier] = useState(false);
  const [newSupMobile, setNewSupMobile] = useState('');
  const [newSupAddress, setNewSupAddress] = useState('');

  // Quick Product Picker (mirrors Sales POS product search + category filter)
  const [productQuery, setProductQuery] = useState('');
  const [pickerCategory, setPickerCategory] = useState<QuickPickerCategory>('all');

  // Line items
  const [rows, setRows] = useState<PurchaseLineInput[]>([emptyRow()]);

  // Inline AI OCR state
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [ocrPreviewName, setOcrPreviewName] = useState('');
  const [lastOcrFile, setLastOcrFile] = useState<File | null>(null);

  // Save state
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // ==================== PURCHASE INVOICES REGISTER STATE ====================
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'manual' | 'ocr'>('all');
  const [categoryFilter, setCategoryFilter] = useState<PurchaseRegisterCategoryFilter>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null);
  const [showMonthlyGstBar, setShowMonthlyGstBar] = useState(false);
  const [gstExportMonth, setGstExportMonth] = useState<string>(() => getCurrentMonthKey());

  useEffect(() => {
    if (!pendingDraft || pendingDraft.rows.length === 0) return;
    setActiveTab('manual');
    setEntrySource('manual');
    setRows(pendingDraft.rows);
    setDraftNotice(pendingDraft.sourceLabel);
    setErrorMsg('');
    setSuccessMsg('');
    onConsumeDraft?.();
  }, [pendingDraft, onConsumeDraft]);

  useEffect(() => {
    if (!initialRegisterFilter) return;
    setCategoryFilter(initialRegisterFilter);
    setActiveTab('invoices');
    onConsumeRegisterFilter?.();
  }, [initialRegisterFilter, onConsumeRegisterFilter]);

  useEffect(() => {
    if (!selectedInvoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedInvoice(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedInvoice]);

  const computedLines = useMemo(() => rows.map((r) => calculatePurchaseLine(r)), [rows]);
  const totals = useMemo(() => calculatePurchaseTotals(computedLines), [computedLines]);

  const filledRowCount = useMemo(
    () => rows.filter((r) => r.itemName.trim().length > 0).length,
    [rows]
  );

  const isDuplicateInvoice = useMemo(() => {
    const inv = supplierInvoiceNo.trim().toLowerCase();
    if (!inv) return false;
    return purchases.some(
      (p) =>
        p.supplierInvoiceNo.trim().toLowerCase() === inv &&
        (!supplierName.trim() ||
          p.supplierName.trim().toLowerCase() === supplierName.trim().toLowerCase())
    );
  }, [purchases, supplierInvoiceNo, supplierName]);

  const productByIdMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const purchaseOriginMap = useMemo(() => {
    const map = new Map<string, PurchaseInvoiceOrigin>();
    for (const p of purchases) {
      map.set(p.id, classifyPurchaseInvoice(p, productByIdMap));
    }
    return map;
  }, [purchases, productByIdMap]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierName.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 6);
    return suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.mobile && s.mobile.includes(q)) ||
          (s.gstin && s.gstin.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [suppliers, supplierName]);

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products
      .filter((p) => p.active)
      .filter((p) => {
        if (pickerCategory === 'all') return true;
        if (pickerCategory === 'pet_store') return isAnyPetStoreProduct(p);
        return !isAnyPetStoreProduct(p);
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.manufacturer && p.manufacturer.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.hsnCode && p.hsnCode.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.totalStock - b.totalStock)
      .slice(0, 12);
  }, [products, productQuery, pickerCategory]);

  const registerCounts = useMemo(() => {
    let vetPharmacy = 0;
    let petStore = 0;
    for (const p of purchases) {
      const origin = purchaseOriginMap.get(p.id) || 'vet_pharmacy';
      if (origin === 'pet_store') petStore += 1;
      else if (origin === 'vet_pharmacy') vetPharmacy += 1;
      else {
        vetPharmacy += 1;
        petStore += 1;
      }
    }
    return { all: purchases.length, vetPharmacy, petStore };
  }, [purchases, purchaseOriginMap]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (sourceFilter !== 'all' && p.source !== sourceFilter) return false;
      if (categoryFilter !== 'all') {
        const origin = purchaseOriginMap.get(p.id) || 'vet_pharmacy';
        if (categoryFilter === 'vet_pharmacy' && origin === 'pet_store') return false;
        if (categoryFilter === 'pet_store' && origin === 'vet_pharmacy') return false;
      }
      if (!q) return true;
      const matchesHeader =
        p.supplierInvoiceNo.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        (p.supplierGstin && p.supplierGstin.toLowerCase().includes(q));
      if (matchesHeader) return true;
      return p.items.some(
        (it) =>
          it.itemName.toLowerCase().includes(q) ||
          it.batchNumber.toLowerCase().includes(q) ||
          it.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [purchases, search, sourceFilter, categoryFilter, purchaseOriginMap]);

  const registerSummary = useMemo(() => {
    let totalPurchaseValue = 0;
    let vetPharmacyValue = 0;
    let petStoreValue = 0;
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let creditTotal = 0;
    let creditCount = 0;
    let ocrCount = 0;
    let manualCount = 0;

    for (const p of filteredInvoices) {
      totalPurchaseValue += p.grandTotal;
      totalTaxable += p.taxableTotal;
      totalCgst += p.totalCgst;
      totalSgst += p.totalSgst;
      if (p.paymentMode === 'Credit') {
        creditTotal += p.grandTotal;
        creditCount += 1;
      }
      if (p.source === 'ocr') ocrCount += 1;
      else manualCount += 1;

      const origin = purchaseOriginMap.get(p.id) || 'vet_pharmacy';
      if (origin === 'pet_store') {
        petStoreValue += p.grandTotal;
      } else if (origin === 'vet_pharmacy') {
        vetPharmacyValue += p.grandTotal;
      } else {
        for (const it of p.items) {
          const prod = it.productId ? productByIdMap.get(it.productId) : undefined;
          const isPet = prod
            ? isAnyPetStoreProduct(prod)
            : it.category === 'pet_accessories';
          if (isPet) {
            petStoreValue += it.amount;
          } else {
            vetPharmacyValue += it.amount;
          }
        }
      }
    }

    return {
      totalPurchaseValue,
      vetPharmacyValue,
      petStoreValue,
      totalTaxable,
      totalGst: totalCgst + totalSgst,
      totalCgst,
      totalSgst,
      creditTotal,
      creditCount,
      ocrCount,
      manualCount,
    };
  }, [filteredInvoices, purchaseOriginMap, productByIdMap]);

  const hasActiveFilters =
    Boolean(search.trim()) || sourceFilter !== 'all' || categoryFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setCategoryFilter('all');
  };

  const handleSelectSupplier = (id: string) => {
    setSupplierId(id);
    const sup = suppliers.find((s) => s.id === id);
    if (sup) {
      setSupplierName(sup.name);
      setSupplierGstin(sup.gstin || '');
    }
    setSupplierSearchFocused(false);
  };

  const handleSaveNewSupplier = async () => {
    if (!shop || !operator || !supplierName.trim()) {
      setErrorMsg('Enter a supplier name to save.');
      return;
    }
    try {
      const id = await saveSupplier(shop, operator, {
        name: supplierName,
        mobile: newSupMobile,
        gstin: supplierGstin,
        address: newSupAddress,
      });
      setSupplierId(id);
      setShowNewSupplier(false);
      setNewSupMobile('');
      setNewSupAddress('');
      setErrorMsg('');
      setSuccessMsg(`Supplier "${supplierName}" saved and selected.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save supplier.');
    }
  };

  const updateRow = (idx: number, patch: Partial<PurchaseLineInput>) => {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const handleQuickAddProduct = (prod: Product) => {
    const newLine = buildRestockPurchaseRow(prod, 10);
    setRows((prev) => {
      const existingIdx = prev.findIndex(
        (r) =>
          (r.productId && r.productId === prod.id) ||
          r.itemName.trim().toLowerCase() === prod.name.trim().toLowerCase()
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: (next[existingIdx].quantity || 0) + 1,
        };
        return next;
      }
      if (prev.length === 1 && !prev[0].itemName.trim()) {
        return [newLine];
      }
      return [...prev, newLine];
    });
    setErrorMsg('');
    setSuccessMsg(`Added ${prod.name} to purchase items.`);
  };

  const handleAddBlankRow = (kind: 'pharmacy' | 'pet_store') => {
    const row = kind === 'pharmacy' ? emptyRow() : buildBlankPetPurchaseRow('pet_foods');
    setRows((prev) => {
      if (prev.length === 1 && !prev[0].itemName.trim()) return [row];
      return [...prev, row];
    });
  };

  const inferFileMimeType = (file: File): string => {
    const type = (file.type || '').trim().toLowerCase();
    if (type === 'image/jpg' || type === 'image/pjpeg') return 'image/jpeg';
    if (['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(type)) return type;
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.pdf')) return 'application/pdf';
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  };

  const prepareBillForOcr = async (file: File): Promise<{ base64: string; mimeType: string }> => {
    const mimeType = inferFileMimeType(file);
    if (mimeType === 'application/pdf') {
      if (file.size > 16 * 1024 * 1024) {
        throw new Error(
          'PDF file is larger than 16 MB. Please upload a smaller scan or photo of the bill.'
        );
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read selected PDF file.'));
        reader.readAsDataURL(file);
      });
      return { base64, mimeType };
    }

    if (file.size > 1.2 * 1024 * 1024 && mimeType.startsWith('image/')) {
      try {
        const optimized = await new Promise<{ base64: string; mimeType: string }>(
          (resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
              URL.revokeObjectURL(url);
              const maxDim = 1800;
              let { width, height } = img;
              if (width > maxDim || height > maxDim) {
                const ratio = Math.min(maxDim / width, maxDim / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
              }
              const canvas = document.createElement('canvas');
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              if (!ctx) {
                reject(new Error('Canvas unavailable'));
                return;
              }
              ctx.drawImage(img, 0, 0, width, height);
              const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
              const commaIdx = dataUrl.indexOf(',');
              resolve({
                base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
                mimeType: 'image/jpeg',
              });
            };
            img.onerror = () => {
              URL.revokeObjectURL(url);
              reject(new Error('Image decode failed'));
            };
            img.src = url;
          }
        );
        return optimized;
      } catch {
        // Fall through to raw FileReader
      }
    }

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read selected file.'));
      reader.readAsDataURL(file);
    });
    return { base64, mimeType };
  };

  const runOcrExtraction = async (file: File) => {
    setActiveTab('ocr');
    setEntrySource('ocr');
    setLastOcrFile(file);
    setOcrError('');
    setErrorMsg('');
    setSuccessMsg('');
    setOcrPreviewName(file.name);
    setOcrBusy(true);

    try {
      const { base64, mimeType } = await prepareBillForOcr(file);

      const res = await fetch('/api/ocr/purchase-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: base64,
          mimeType,
        }),
      });

      const rawText = await res.text();
      let json: { error?: string; extracted?: Record<string, unknown> } = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        if (!res.ok) {
          throw new Error(
            res.status === 413
              ? 'Uploaded bill file is too large. Please upload a smaller image or PDF.'
              : 'AI OCR service is temporarily busy. Please click Retry Scan in a moment.'
          );
        }
      }

      if (!res.ok) {
        let msg = json.error || 'OCR recognition failed.';
        if (msg.includes('"code":503') || msg.toUpperCase().includes('UNAVAILABLE')) {
          msg =
            'AI OCR service is temporarily busy due to high demand. Please click Retry Scan in a few seconds.';
        }
        throw new Error(msg);
      }

      const ext = (json.extracted || {}) as Record<string, unknown>;
      if (typeof ext.supplierName === 'string' && ext.supplierName) {
        setSupplierName(ext.supplierName);
        const matchSup = suppliers.find(
          (s) => s.name.toLowerCase() === String(ext.supplierName).toLowerCase()
        );
        if (matchSup) setSupplierId(matchSup.id);
      }
      if (typeof ext.supplierGstin === 'string' && ext.supplierGstin) {
        setSupplierGstin(ext.supplierGstin);
      }
      if (typeof ext.supplierInvoiceNo === 'string' && ext.supplierInvoiceNo) {
        setSupplierInvoiceNo(ext.supplierInvoiceNo);
      }
      if (typeof ext.invoiceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ext.invoiceDate)) {
        setInvoiceDate(ext.invoiceDate);
      }

      if (Array.isArray(ext.items) && ext.items.length > 0) {
        const extractedRows: PurchaseLineInput[] = ext.items.map(
          (it: Record<string, unknown>) => ({
            itemName: String(it.itemName || ''),
            hsnCode: String(it.hsnCode || '30049099'),
            mfr: String(it.mfr || ''),
            pack: String(it.pack || ''),
            batchNumber: String(it.batchNumber || `B${Date.now().toString().slice(-4)}`),
            expiryDate:
              typeof it.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.expiryDate)
                ? it.expiryDate
                : '2027-12-31',
            quantity: Number(it.quantity) || 1,
            freeQuantity: Number(it.freeQuantity) || 0,
            mrp: Number(it.mrp) || 0,
            purchaseRate: Number(it.purchaseRate) || 0,
            discountPercent: Number(it.discountPercent) || 0,
            gstPercent: Number(it.gstPercent) || 12,
            category: 'cattle_buffalo',
          })
        );
        setRows(extractedRows);
      } else {
        setOcrError(
          'No line items detected automatically. You can enter them below or retry with a clearer photo.'
        );
      }

      setEntrySource('ocr');
      setActiveTab('ocr');
      setSuccessMsg(
        `Scanned ${Array.isArray(ext.items) ? ext.items.length : 0} item(s) from "${file.name}". Review the rows and save.`
      );
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'OCR processing failed. Please click Retry Scan.'
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const handleOcrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runOcrExtraction(file);
  };

  const handleSavePurchase = async () => {
    if (!shop || !operator) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (!supplierName.trim()) {
      setErrorMsg('Please select or enter a supplier name.');
      return;
    }
    if (!supplierInvoiceNo.trim()) {
      setErrorMsg('Please enter the supplier invoice number.');
      return;
    }
    if (isDuplicateInvoice) {
      setErrorMsg(t(lang, 'duplicateInvoiceWarning'));
      return;
    }
    const validLines = computedLines.filter((l) => l.itemName.trim().length > 0 && l.quantity > 0);
    if (validLines.length === 0) {
      setErrorMsg('Add at least one item with quantity greater than 0.');
      return;
    }
    for (const line of validLines) {
      if (!line.batchNumber.trim()) {
        setErrorMsg(`Batch number is required for "${line.itemName}".`);
        return;
      }
      if (!line.expiryDate) {
        setErrorMsg(`Expiry date is required for "${line.itemName}".`);
        return;
      }
    }

    setSaving(true);
    try {
      await savePurchaseInvoice({
        shop,
        operator,
        supplierId,
        supplierName,
        supplierGstin,
        supplierInvoiceNo,
        invoiceDate,
        entryDate,
        paymentMode,
        source: entrySource,
        lines: validLines,
        existingProducts: products,
        existingBatches: batches,
      });

      setSuccessMsg(
        `Purchase invoice #${supplierInvoiceNo} saved and inventory stock updated!`
      );
      setSupplierInvoiceNo('');
      setRows([emptyRow()]);
      setEntrySource(activeTab === 'ocr' ? 'ocr' : 'manual');
      setOcrPreviewName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save purchase invoice.');
    } finally {
      setSaving(false);
    }
  };

  const buildExportRows = () =>
    filteredInvoices.map((p) => ({
      'Supplier Invoice #': p.supplierInvoiceNo,
      'Invoice Date': p.invoiceDate,
      'Entry Date': p.entryDate,
      Supplier: p.supplierName,
      GSTIN: p.supplierGstin || '',
      'Bill Type':
        (purchaseOriginMap.get(p.id) || 'vet_pharmacy') === 'pet_store'
          ? 'Pet Store'
          : (purchaseOriginMap.get(p.id) || 'vet_pharmacy') === 'combined'
            ? 'Pharmacy + Pet Store'
            : 'Pharmacy',
      'Payment Mode': p.paymentMode,
      Source: p.source === 'ocr' ? 'OCR Scan' : 'Manual',
      Items: p.items.length,
      'Gross Total': Number(p.grossTotal.toFixed(2)),
      Discount: Number(p.totalDiscount.toFixed(2)),
      'Taxable Total': Number(p.taxableTotal.toFixed(2)),
      CGST: Number(p.totalCgst.toFixed(2)),
      SGST: Number(p.totalSgst.toFixed(2)),
      'Grand Total': Number(p.grandTotal.toFixed(2)),
      'Entered By': p.createdByName,
    }));

  const handleExportExcel = () => {
    if (filteredInvoices.length === 0) return;
    exportToExcel(buildExportRows(), 'Purchase_Invoices', `SK_Vet_Purchases_${todayISO()}`);
  };

  const handleExportCSV = () => {
    if (filteredInvoices.length === 0) return;
    exportToCSV(buildExportRows(), `SK_Vet_Purchases_${todayISO()}`);
  };

  const purchaseNavItems = [
    {
      id: 'ocr' as const,
      label: lang === 'te' ? 'OCR ఇన్‌వాయిస్' : 'OCR Invoice',
      count: undefined as number | undefined,
      icon: Camera,
      activeCls: 'bg-teal-700 text-white shadow-xs',
      idleIcon: 'text-teal-700',
    },
    {
      id: 'manual' as const,
      label: lang === 'te' ? 'మాన్యువల్ ఇన్‌వాయిస్' : 'Manual Invoice',
      count: activeTab === 'manual' && filledRowCount > 0 ? filledRowCount : undefined,
      icon: Receipt,
      activeCls: 'bg-slate-900 text-white shadow-xs',
      idleIcon: 'text-slate-700',
    },
    {
      id: 'invoices' as const,
      label: lang === 'te' ? 'ఇన్‌వాయిస్‌లు' : 'Invoices',
      count: purchases.length,
      icon: History,
      activeCls: 'bg-sky-600 text-white shadow-xs',
      idleIcon: 'text-sky-700',
    },
  ];

  const selectedSupplierObj = supplierId ? suppliers.find((s) => s.id === supplierId) || null : null;

  return (
    <section
      aria-label={t(lang, 'purchasesTitle')}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Clean Header + Top-Right Unified 3-Tab Switcher (matching Stock Inventory) */}
      <div className="px-4 sm:px-6 pt-4 pb-3.5 border-b border-slate-200 bg-white min-w-0">
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-x-2.5 gap-y-0.5 flex-wrap min-w-0 pt-0.5 sm:pt-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
              {t(lang, 'purchasesTitle')}
            </h1>
            <span className="text-xs text-slate-500 font-mono-num tabular-nums">
              {purchases.length} {lang === 'te' ? 'బిల్లులు' : 'bills'}
              {filledRowCount > 0 && (
                <>
                  {' · '}
                  <strong className="text-teal-700">
                    {filledRowCount} {lang === 'te' ? 'వస్తువులు' : 'items'} (
                    {formatCurrency(totals.grandTotal)})
                  </strong>
                </>
              )}
            </span>
          </div>

          {/* Unified 3-Tab Top-Right Control: OCR Invoice, Manual Invoice, Invoices */}
          <div
            role="tablist"
            aria-label={lang === 'te' ? 'కొనుగోలు విభాగాలు' : 'Purchase workspace sections'}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl shrink-0"
          >
            {purchaseNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id === 'ocr') setEntrySource('ocr');
                    if (item.id === 'manual' && !ocrPreviewName) setEntrySource('manual');
                  }}
                  className={`h-8 min-w-[96px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? item.activeCls
                      : 'bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : item.idleIcon}`}
                  />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                        active ? 'text-white/90' : 'text-slate-500'
                      }`}
                    >
                      ({item.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Workspace Canvas */}
      <div className="p-4 sm:p-5 space-y-4 bg-slate-50/40">
        {/* Global Status Alerts */}
        {errorMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="text-rose-600 hover:text-rose-900 p-0.5 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {ocrError && (
          <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              {ocrError}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {lastOcrFile && (
                <button
                  type="button"
                  disabled={ocrBusy}
                  onClick={() => runOcrExtraction(lastOcrFile)}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {ocrBusy ? 'Retrying...' : 'Retry Scan'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOcrError('')}
                className="text-amber-700 hover:text-amber-950 p-0.5 cursor-pointer"
                aria-label="Dismiss OCR error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {draftNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-violet-50 border border-violet-200 text-xs sm:text-sm text-violet-900 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-violet-600 shrink-0" />
              {draftNotice} — Enter supplier invoice #, verify batch/qty, and save.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {onOpenPetStores && (
                <button
                  type="button"
                  onClick={() => onOpenPetStores()}
                  className="text-xs font-semibold text-violet-800 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Back to Sales →
                </button>
              )}
              <button
                type="button"
                onClick={() => setDraftNotice('')}
                className="text-violet-600 hover:text-violet-900 cursor-pointer"
                aria-label="Dismiss draft notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {successMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {successMsg}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {activeTab !== 'invoices' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className="text-xs font-semibold text-indigo-800 hover:underline cursor-pointer whitespace-nowrap"
                >
                  View Invoices →
                </button>
              )}
              <button
                type="button"
                onClick={() => setSuccessMsg('')}
                className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ==================== ENTRY WORKSPACE (OCR INVOICE / MANUAL INVOICE) ==================== */}
        {activeTab !== 'invoices' && (
          <div className="space-y-3.5">
            {/* OCR INVOICE: Simplified 2-action bar (Camera OCR | Upload Bill) */}
            {activeTab === 'ocr' && (
              <div className="bg-white border border-slate-200/90 rounded-xl p-2.5 sm:p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-lg border text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      ocrBusy
                        ? 'bg-teal-700 text-white border-teal-700 opacity-85'
                        : 'bg-teal-50/80 hover:bg-teal-100/80 text-teal-950 border-teal-200'
                    }`}
                  >
                    {ocrBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Camera className="w-4 h-4 text-teal-700 shrink-0" />
                    )}
                    <span className="truncate">
                      {ocrBusy
                        ? 'Scanning...'
                        : lang === 'te'
                          ? 'కెమెరా OCR'
                          : 'Camera OCR'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={ocrBusy}
                      onChange={handleOcrFileUpload}
                      className="hidden"
                    />
                  </label>

                  <label
                    className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-lg border text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      ocrBusy
                        ? 'bg-slate-800 text-white border-slate-800 opacity-85'
                        : 'bg-teal-700 hover:bg-teal-800 text-white border-teal-700'
                    }`}
                  >
                    {ocrBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <FileUp className="w-4 h-4 text-white shrink-0" />
                    )}
                    <span className="truncate">
                      {lang === 'te' ? 'బిల్ అప్‌లోడ్' : 'Upload Bill'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      disabled={ocrBusy}
                      onChange={handleOcrFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {ocrPreviewName && (
                  <p className="text-xs font-mono-num text-teal-800 truncate px-1">
                    {ocrBusy ? 'Scanning bill...' : `Scanned: ${ocrPreviewName}`}
                  </p>
                )}
              </div>
            )}

            {/* Invoice Editor: always visible in Manual mode, and shown in OCR mode once scanned or items exist */}
            {(activeTab === 'manual' || Boolean(ocrPreviewName) || filledRowCount > 0) && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* LEFT 8 COLS: Supplier & Bill Details + Purchase Items */}
              <div className="xl:col-span-8 space-y-3.5">
              {/* Compact Supplier & Invoice Header Card */}
              <div className="bg-white border border-slate-200/90 rounded-xl p-3 space-y-2.5">
                {selectedSupplierObj && !showNewSupplier ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-violet-50/70 border border-violet-200/80">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs sm:text-sm min-w-0">
                      <span className="font-bold text-slate-900">{selectedSupplierObj.name}</span>
                      {selectedSupplierObj.mobile && (
                        <span className="text-slate-500 font-mono-num">
                          {selectedSupplierObj.mobile}
                        </span>
                      )}
                      {selectedSupplierObj.gstin && (
                        <span className="text-xs font-mono-num text-violet-800">
                          · GSTIN {selectedSupplierObj.gstin}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierId('');
                        setSupplierName('');
                        setSupplierGstin('');
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-violet-800 bg-white border border-violet-200 rounded-lg hover:bg-violet-50 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                ) : showNewSupplier ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-violet-800">
                        {lang === 'te' ? 'కొత్త సరఫరాదారు' : 'New Supplier'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNewSupplier(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="Supplier name *"
                        className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                      />
                      <input
                        type="tel"
                        value={newSupMobile}
                        onChange={(e) => setNewSupMobile(e.target.value)}
                        placeholder="Mobile"
                        className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={newSupAddress}
                        onChange={(e) => setNewSupAddress(e.target.value)}
                        placeholder="City / Address"
                        className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                      />
                      <button
                        type="button"
                        onClick={handleSaveNewSupplier}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg cursor-pointer"
                      >
                        Save &amp; Select
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={supplierName}
                          onFocus={() => setSupplierSearchFocused(true)}
                          onBlur={() =>
                            window.setTimeout(() => setSupplierSearchFocused(false), 160)
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setSupplierName(val);
                            const match = suppliers.find(
                              (s) => s.name.toLowerCase() === val.trim().toLowerCase()
                            );
                            if (match) {
                              setSupplierId(match.id);
                              setSupplierGstin(match.gstin || '');
                            } else {
                              setSupplierId('');
                            }
                          }}
                          placeholder="Search or type supplier / distributor name *..."
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowNewSupplier(true)}
                        className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'te' ? 'కొత్త సరఫరాదారు' : 'New Supplier'}</span>
                      </button>
                    </div>

                    {(supplierSearchFocused || supplierName.trim().length > 0) &&
                      filteredSuppliers.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {filteredSuppliers.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleSelectSupplier(s.id)}
                              className="px-2.5 py-1 text-xs bg-violet-50/70 hover:bg-violet-100 border border-violet-200/80 rounded-lg transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-slate-900">{s.name}</span>
                              {s.gstin && (
                                <span className="text-slate-500 font-mono-num"> · {s.gstin}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {/* Compact 3-Field Bill Reference Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
                  <div>
                    <input
                      type="text"
                      value={supplierInvoiceNo}
                      onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                      placeholder={`${t(lang, 'supplierInvoiceNo')} * (e.g. INV-2026-4412)`}
                      aria-label={t(lang, 'supplierInvoiceNo')}
                      className={`w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 ${
                        isDuplicateInvoice
                          ? 'border-rose-500 bg-rose-50 text-rose-900'
                          : 'border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-500'
                      }`}
                    />
                    {isDuplicateInvoice && (
                      <p className="text-[11px] text-rose-700 font-semibold mt-0.5">
                        {t(lang, 'duplicateInvoiceWarning')}
                      </p>
                    )}
                  </div>

                  <input
                    type="date"
                    value={invoiceDate}
                    aria-label={t(lang, 'invoiceDate')}
                    onChange={(e) => {
                      setInvoiceDate(e.target.value);
                      setEntryDate(todayISO());
                    }}
                    className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />

                  <input
                    type="text"
                    maxLength={15}
                    value={supplierGstin}
                    aria-label="Supplier GSTIN"
                    onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())}
                    placeholder="Supplier GSTIN (optional)"
                    className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>
              </div>

              {/* Unified Purchase Items Card (Quick-Pick Search + Items Table) */}
              <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-200/80 bg-slate-50/60 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        {lang === 'te' ? 'కొనుగోలు వస్తువులు' : 'Purchase Items'}{' '}
                        <span className="font-mono-num text-violet-700">({rows.length})</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setShowExtraCols((v) => !v)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {showExtraCols ? 'Hide Extra Cols' : '+ HSN / Free / Disc'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setShowNewProductModal(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer whitespace-nowrap shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'te' ? 'కొత్త ఉత్పత్తి' : 'New Product'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleAddBlankRow(pickerCategory === 'pet_store' ? 'pet_store' : 'pharmacy')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-violet-900 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {pickerCategory === 'pet_store'
                            ? lang === 'te'
                              ? 'పెట్ స్టోర్ వరుస'
                              : 'Add Pet Store Row'
                            : lang === 'te'
                              ? 'వరుస జోడించు'
                              : 'Add Row'}
                        </span>
                      </button>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRows([emptyRow()])}
                          className="ml-1 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer whitespace-nowrap"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Unified 3-Tab Category Strip + Quick-Restock Search */}
                  <div className="relative">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                      <div
                        role="tablist"
                        aria-label="Product category filter"
                        className="w-full sm:w-auto flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto touch-pan-x shrink-0"
                      >
                        {(
                          [
                            {
                              id: 'all',
                              label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                              active: 'bg-slate-900 text-white shadow-xs',
                              idle: 'text-slate-700 hover:text-slate-900 hover:bg-white/80',
                            },
                            {
                              id: 'pharmacy',
                              label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                              active: 'bg-emerald-600 text-white shadow-xs',
                              idle: 'text-emerald-900 hover:bg-white/80',
                            },
                            {
                              id: 'pet_store',
                              label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                              active: 'bg-amber-500 text-white shadow-xs',
                              idle: 'text-amber-950 hover:bg-white/80',
                            },
                          ] as const
                        ).map((cat) => (
                          <button
                            key={cat.id}
                            role="tab"
                            aria-selected={pickerCategory === cat.id}
                            type="button"
                            onClick={() => setPickerCategory(cat.id)}
                            className={`flex-none sm:flex-1 min-w-max shrink-0 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              pickerCategory === cat.id ? cat.active : cat.idle
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      <div className="relative flex-1">
                        <Barcode className="w-4 h-4 text-violet-600 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={productQuery}
                          onFocus={() => setProductSearchFocused(true)}
                          onBlur={() =>
                            window.setTimeout(() => setProductSearchFocused(false), 160)
                          }
                          onChange={(e) => setProductQuery(e.target.value)}
                          placeholder="Quick-add existing product to restock (name, MFR, HSN)..."
                          className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                        />
                      </div>
                    </div>

                    {(productSearchFocused || productQuery.trim().length > 0) && (
                      <div className="mt-2 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 shadow-xs">
                        {matchingProducts.length === 0 ? (
                          <div className="p-3 text-xs text-slate-500 text-center">
                            No matching saved products — type directly in the table below or click New Product.
                          </div>
                        ) : (
                          matchingProducts.map((p) => {
                            const low = p.totalStock <= p.minStockLevel;
                            return (
                              <div
                                key={p.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50/90 transition-colors"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-1.5">
                                    <span className="font-semibold text-slate-900 truncate">
                                      {p.name}
                                    </span>
                                    {p.packSize && (
                                      <span className="text-[11px] text-slate-500">{p.packSize}</span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 font-mono-num">
                                    <span className={low ? 'text-rose-700 font-semibold' : ''}>
                                      Stock {p.totalStock}
                                    </span>
                                    {' · '}MRP {formatCurrency(p.mrp)} · GST {p.gstPercent}%
                                  </p>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="font-mono-num tabular-nums font-bold text-slate-900">
                                    {formatCurrency(p.purchaseRate)}
                                  </span>
                                  <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      handleQuickAddProduct(p);
                                      setProductQuery('');
                                      setProductSearchFocused(false);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg cursor-pointer transition-colors"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Add
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table
                    className={`w-full text-xs ${showExtraCols ? 'min-w-[1160px]' : 'min-w-[680px]'}`}
                  >
                    <thead className="bg-slate-50/90 text-[11px] font-semibold text-slate-500 border-b border-slate-200/80">
                      <tr>
                        <th className="text-left px-3 py-2 min-w-[175px]">Item *</th>
                        {showExtraCols && <th className="text-left px-1.5 py-2 w-24">Category</th>}
                        {showExtraCols && <th className="text-left px-1.5 py-2 w-22">HSN</th>}
                        {showExtraCols && <th className="text-left px-1.5 py-2 w-24">MFR / Pack</th>}
                        <th className="text-left px-1.5 py-2 w-32">Batch &amp; Expiry *</th>
                        <th className="text-right px-1.5 py-2 w-16">Qty</th>
                        {showExtraCols && <th className="text-right px-1.5 py-2 w-14">Free</th>}
                        <th className="text-right px-1.5 py-2 w-22">Rate / MRP</th>
                        {showExtraCols && <th className="text-right px-1.5 py-2 w-14">Disc%</th>}
                        <th className="text-right px-1.5 py-2 w-16">GST</th>
                        <th className="text-right px-3 py-2 w-22">Total</th>
                        <th className="w-8 px-1.5 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row, idx) => {
                        const comp = computedLines[idx];
                        return (
                          <tr key={idx} className="hover:bg-slate-50/60 align-top">
                            <td className="px-3 py-2">
                              <input
                                list="vet-products-datalist"
                                type="text"
                                value={row.itemName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const match = products.find(
                                    (p) => p.name.toLowerCase() === val.toLowerCase()
                                  );
                                  if (match) {
                                    updateRow(idx, {
                                      itemName: match.name,
                                      productId: match.id,
                                      category: match.category,
                                      hsnCode: match.hsnCode,
                                      mfr: match.manufacturer,
                                      pack: match.packSize,
                                      mrp: match.mrp,
                                      purchaseRate: match.purchaseRate,
                                      gstPercent: match.gstPercent,
                                    });
                                  } else {
                                    updateRow(idx, { itemName: val, productId: undefined });
                                  }
                                }}
                                placeholder="Item / medicine name"
                                className="w-full px-2 py-1.5 text-xs font-medium border border-slate-200 rounded-md focus:outline-none focus:border-violet-500"
                              />
                            </td>

                            {showExtraCols && (
                              <td className="px-1.5 py-2">
                                <select
                                  value={row.category || 'cattle_buffalo'}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      category: e.target.value as ProductCategory,
                                    })
                                  }
                                  className="w-full px-1.5 py-1.5 border border-slate-200 rounded-md bg-white text-[11px]"
                                >
                                  {PRODUCT_CATEGORIES.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.en.split(' ')[0]}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            )}

                            {showExtraCols && (
                              <td className="px-1.5 py-2">
                                <input
                                  type="text"
                                  value={row.hsnCode}
                                  onChange={(e) => updateRow(idx, { hsnCode: e.target.value })}
                                  className="w-full px-1.5 py-1.5 font-mono-num border border-slate-200 rounded-md"
                                />
                              </td>
                            )}

                            {showExtraCols && (
                              <td className="px-1.5 py-2 space-y-1">
                                <input
                                  type="text"
                                  value={row.mfr}
                                  placeholder="MFR"
                                  onChange={(e) => updateRow(idx, { mfr: e.target.value })}
                                  className="w-full px-1.5 py-1 text-[11px] border border-slate-200 rounded-md"
                                />
                                <input
                                  type="text"
                                  value={row.pack}
                                  placeholder="Pack"
                                  onChange={(e) => updateRow(idx, { pack: e.target.value })}
                                  className="w-full px-1.5 py-1 text-[11px] border border-slate-200 rounded-md"
                                />
                              </td>
                            )}

                            <td className="px-1.5 py-2 space-y-1">
                              <input
                                type="text"
                                value={row.batchNumber}
                                onChange={(e) => updateRow(idx, { batchNumber: e.target.value })}
                                placeholder="Batch # *"
                                className="w-full px-2 py-1 text-[11px] font-mono-num border border-slate-200 rounded-md focus:outline-none focus:border-violet-500"
                              />
                              <input
                                type="date"
                                value={row.expiryDate}
                                onChange={(e) => updateRow(idx, { expiryDate: e.target.value })}
                                className="w-full px-1.5 py-1 text-[11px] font-mono-num border border-slate-200 rounded-md focus:outline-none focus:border-violet-500"
                              />
                            </td>

                            <td className="px-1.5 py-2">
                              <input
                                type="number"
                                min={1}
                                value={row.quantity}
                                onChange={(e) =>
                                  updateRow(idx, { quantity: Number(e.target.value) || 0 })
                                }
                                className="w-full px-1.5 py-1.5 text-right font-mono-num tabular-nums border border-slate-200 rounded-md"
                              />
                            </td>

                            {showExtraCols && (
                              <td className="px-1.5 py-2">
                                <input
                                  type="number"
                                  min={0}
                                  value={row.freeQuantity}
                                  onChange={(e) =>
                                    updateRow(idx, { freeQuantity: Number(e.target.value) || 0 })
                                  }
                                  className="w-full px-1.5 py-1.5 text-right font-mono-num tabular-nums border border-slate-200 rounded-md"
                                />
                              </td>
                            )}

                            <td className="px-1.5 py-2 space-y-1">
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={row.purchaseRate}
                                placeholder="Rate"
                                title="Purchase Rate (₹)"
                                onChange={(e) =>
                                  updateRow(idx, { purchaseRate: Number(e.target.value) || 0 })
                                }
                                className="w-full px-1.5 py-1 text-right text-[11px] font-mono-num tabular-nums font-semibold border border-slate-200 rounded-md"
                              />
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={row.mrp}
                                placeholder="MRP"
                                title="MRP (₹)"
                                onChange={(e) =>
                                  updateRow(idx, { mrp: Number(e.target.value) || 0 })
                                }
                                className="w-full px-1.5 py-1 text-right text-[11px] font-mono-num tabular-nums text-slate-600 border border-slate-200 rounded-md"
                              />
                            </td>

                            {showExtraCols && (
                              <td className="px-1.5 py-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.5"
                                  value={row.discountPercent}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      discountPercent: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="w-full px-1.5 py-1.5 text-right font-mono-num tabular-nums border border-slate-200 rounded-md"
                                />
                              </td>
                            )}

                            <td className="px-1.5 py-2">
                              <select
                                value={row.gstPercent}
                                onChange={(e) =>
                                  updateRow(idx, { gstPercent: Number(e.target.value) })
                                }
                                className="w-full px-1 py-1.5 text-[11px] font-mono-num border border-slate-200 rounded-md bg-white"
                              >
                                <option value={0}>0%</option>
                                <option value={5}>5%</option>
                                <option value={12}>12%</option>
                                <option value={18}>18%</option>
                                <option value={28}>28%</option>
                              </select>
                            </td>

                            <td className="px-3 py-2 text-right font-mono-num tabular-nums font-bold text-slate-900">
                              {formatCurrency(comp.amount)}
                            </td>

                            <td className="px-1.5 py-2 text-right">
                              {rows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                  aria-label="Remove item row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <datalist id="vet-products-datalist">
                    {products.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* RIGHT 4 COLS: Sticky Purchase Summary & Payment Rail (mirrors Sales Checkout Rail) */}
            <div className="xl:col-span-4 xl:sticky xl:top-20 space-y-3.5">
              {/* Vibrant Grand Total Banner */}
              <div className="rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs text-violet-100">
                  <span className="font-semibold">
                    {lang === 'te' ? 'మొత్తం కొనుగోలు' : 'Grand Total'}
                  </span>
                  <span className="font-mono-num tabular-nums">
                    {filledRowCount} {filledRowCount === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <p className="mt-1 font-mono-num tabular-nums text-3xl font-bold tracking-tight">
                  {formatCurrency(totals.grandTotal)}
                </p>
                {ocrPreviewName && (
                  <p className="mt-1 text-[11px] text-violet-100/90 truncate">
                    OCR: {ocrPreviewName}
                  </p>
                )}
              </div>

              {/* Minimal Breakdown + Payment Mode Card */}
              <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-3.5">
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Value</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900">
                      {formatCurrency(totals.taxableTotal)}
                    </span>
                  </div>
                  {totals.totalDiscount > 0 && (
                    <div className="flex justify-between text-rose-700">
                      <span>Discount</span>
                      <span className="font-mono-num tabular-nums font-semibold">
                        -{formatCurrency(totals.totalDiscount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Input GST (CGST + SGST)</span>
                    <span className="font-mono-num tabular-nums font-semibold text-teal-700">
                      {formatCurrency(totals.totalCgst + totals.totalSgst)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 pt-1.5 border-t border-slate-100">
                    <span>Entry Source</span>
                    <span
                      className={`font-semibold ${
                        entrySource === 'ocr' ? 'text-violet-700' : 'text-slate-700'
                      }`}
                    >
                      {entrySource === 'ocr' ? 'AI OCR Scan' : 'Manual Entry'}
                    </span>
                  </div>
                </div>

                {/* Colorful 4-Mode Payment Selector */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700">Payment Mode</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'Credit',
                          label: 'Credit',
                          active: 'bg-rose-600 text-white border-rose-600',
                          idle: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100',
                        },
                        {
                          id: 'Cash',
                          label: 'Cash',
                          active: 'bg-emerald-600 text-white border-emerald-600',
                          idle: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
                        },
                        {
                          id: 'UPI',
                          label: 'UPI',
                          active: 'bg-sky-600 text-white border-sky-600',
                          idle: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
                        },
                        {
                          id: 'Bank Transfer',
                          label: 'Bank Transfer',
                          active: 'bg-sky-700 text-white border-sky-700',
                          idle: 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100',
                        },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setPaymentMode(mode.id)}
                        className={`py-2 px-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          paymentMode === mode.id ? mode.active : mode.idle
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={saving || isDuplicateInvoice}
                onClick={handleSavePurchase}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-45 disabled:cursor-not-allowed rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving Purchase...' : t(lang, 'verifyAndSave')}
              </button>
            </div>
          </div>
            )}
          </div>
        )}

        {/* ==================== PURCHASE INVOICES REGISTER ==================== */}
        {activeTab === 'invoices' && (
          <div className="space-y-4">
            {/* Clean Single-Elevation 4-Cell Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
              <div className="p-3.5">
                <p className="text-xs font-semibold text-slate-600">
                  {lang === 'te' ? 'మొత్తం కొనుగోళ్లు' : 'Total Purchased'}
                </p>
                <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-slate-900">
                  {formatCurrency(registerSummary.totalPurchaseValue)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 font-mono-num">
                  {filteredInvoices.length} bills · {registerSummary.ocrCount} OCR
                </p>
              </div>

              <div className="p-3.5 border-l border-slate-200 lg:border-l-0">
                <p className="text-xs font-semibold text-emerald-700">
                  {lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy'}
                </p>
                <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-emerald-900">
                  {formatCurrency(registerSummary.vetPharmacyValue)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">Pharmacy &amp; clinic</p>
              </div>

              <div className="p-3.5">
                <p className="text-xs font-semibold text-amber-800">
                  {lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store'}
                </p>
                <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-amber-950">
                  {formatCurrency(registerSummary.petStoreValue)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">Pet store purchases</p>
              </div>

              <div className="p-3.5 border-l border-slate-200 lg:border-l-0">
                <p className="text-xs font-semibold text-teal-700">
                  {lang === 'te' ? 'ఇన్‌పుట్ GST క్రెడిట్' : 'Input GST Credit'}
                </p>
                <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-teal-900">
                  {formatCurrency(registerSummary.totalGst)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 font-mono-num">
                  Credit {formatCurrency(registerSummary.creditTotal)}
                </p>
              </div>
            </div>

            {/* Clean Single-Row Filter & Export Bar */}
            <div className="bg-white border border-slate-200/90 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div
                  role="tablist"
                  aria-label="Filter invoices by category"
                  className="w-full sm:w-auto flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto touch-pan-x shrink-0"
                >
                  {(
                    [
                      {
                        id: 'all',
                        label: lang === 'te' ? 'అన్ని ఉత్పత్తులు' : 'All Products',
                        count: registerCounts.all,
                        active: 'bg-slate-900 text-white shadow-xs',
                        idle: 'text-slate-700 hover:text-slate-900 hover:bg-white/80',
                      },
                      {
                        id: 'vet_pharmacy',
                        label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                        count: registerCounts.vetPharmacy,
                        active: 'bg-emerald-600 text-white shadow-xs',
                        idle: 'text-emerald-900 hover:bg-white/80',
                      },
                      {
                        id: 'pet_store',
                        label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                        count: registerCounts.petStore,
                        active: 'bg-amber-500 text-white shadow-xs',
                        idle: 'text-amber-950 hover:bg-white/80',
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={categoryFilter === tab.id}
                      type="button"
                      onClick={() => setCategoryFilter(tab.id)}
                      className={`flex-none sm:flex-1 min-w-max shrink-0 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        categoryFilter === tab.id ? tab.active : tab.idle
                      }`}
                    >
                      <span>{tab.label}</span>{' '}
                      <span className="font-mono-num opacity-80">({tab.count})</span>
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Filter by entry source"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as 'all' | 'manual' | 'ocr')}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shrink-0 cursor-pointer"
                >
                  <option value="all">All Sources</option>
                  <option value="manual">Manual Only</option>
                  <option value="ocr">OCR Only</option>
                </select>

                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search invoice #, supplier, GSTIN, batch, or item..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t(lang, 'reset')}
                  </button>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMonthlyGstBar((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                      showMonthlyGstBar
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Monthly GST
                  </button>
                  <button
                    type="button"
                    disabled={filteredInvoices.length === 0}
                    onClick={handleExportCSV}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-45 border border-indigo-200 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    disabled={filteredInvoices.length === 0}
                    onClick={handleExportExcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel
                  </button>
                </div>
              </div>

              {showMonthlyGstBar && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl bg-teal-50/70 border border-teal-200/80 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-teal-950">
                      Monthly GST Purchase (ITC) Export
                    </span>
                    <input
                      type="month"
                      value={gstExportMonth}
                      onChange={(e) => {
                        if (e.target.value) setGstExportMonth(e.target.value);
                      }}
                      className="px-2.5 py-1 text-xs font-mono-num font-semibold bg-white border border-teal-200 rounded-lg text-slate-900"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const rep = buildMonthlyGstReport({
                          monthKey: gstExportMonth,
                          sales: [],
                          salesReturns: [],
                          purchases,
                          shop,
                        });
                        exportMonthlyGstPurchasesCSV(rep);
                        setSuccessMsg(`Exported Monthly GST Purchases CSV (${rep.monthLabel}).`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      GST Purchases CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const rep = buildMonthlyGstReport({
                          monthKey: gstExportMonth,
                          sales: [],
                          salesReturns: [],
                          purchases,
                          shop,
                        });
                        exportMonthlyGstPurchasesExcel(rep);
                        setSuccessMsg(`Exported Monthly GST Purchases Excel (${rep.monthLabel}).`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      GST Purchases Excel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Streamlined 7-Column Purchase Invoices Table (mirrors Sales Invoices table) */}
            <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50/90 text-[11px] font-semibold text-slate-500 border-b border-slate-200/80">
                    <tr>
                      <th className="text-left px-3.5 py-2.5">Invoice # &amp; Date</th>
                      <th className="text-left px-3 py-2.5">Supplier</th>
                      <th className="text-left px-3 py-2.5">Type &amp; Mode</th>
                      <th className="text-right px-3 py-2.5">Items</th>
                      <th className="text-right px-3 py-2.5">Taxable &amp; GST</th>
                      <th className="text-right px-3 py-2.5">Grand Total</th>
                      <th className="text-right px-3.5 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv) => {
                      const origin = purchaseOriginMap.get(inv.id) || 'vet_pharmacy';
                      const originLabel =
                        origin === 'pet_store'
                          ? 'Pet Store'
                          : origin === 'combined'
                            ? 'Combined'
                            : 'Pharmacy';
                      const originClass =
                        origin === 'pet_store'
                          ? 'text-amber-700 font-semibold'
                          : origin === 'combined'
                            ? 'text-violet-700 font-semibold'
                            : 'text-emerald-700 font-medium';
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <p className="font-mono-num tabular-nums font-bold text-slate-900">
                              {inv.supplierInvoiceNo}
                            </p>
                            <p className="text-[11px] font-mono-num text-slate-500">
                              {formatDateShort(inv.invoiceDate)}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-slate-900">{inv.supplierName}</p>
                            {inv.supplierGstin && (
                              <p className="text-[11px] font-mono-num text-slate-500">
                                {inv.supplierGstin}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                            <p className={originClass}>
                              {originLabel}
                              <span className="text-slate-500 font-normal"> · </span>
                              <span
                                className={
                                  inv.source === 'ocr'
                                    ? 'text-violet-700 font-semibold'
                                    : 'text-slate-600 font-normal'
                                }
                              >
                                {inv.source === 'ocr' ? 'OCR' : 'Manual'}
                              </span>
                            </p>
                            <p className={`text-[11px] ${getPurchasePaymentColor(inv.paymentMode)}`}>
                              {inv.paymentMode}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-700">
                            {inv.items.length}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <p className="font-mono-num tabular-nums text-slate-800">
                              {formatCurrency(inv.taxableTotal)}
                            </p>
                            <p className="text-[11px] font-mono-num tabular-nums text-teal-700">
                              GST {formatCurrency(inv.totalCgst + inv.totalSgst)}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num tabular-nums font-bold text-violet-800 whitespace-nowrap">
                            {formatCurrency(inv.grandTotal)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredInvoices.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center">
                          <div className="max-w-sm mx-auto space-y-3">
                            <p className="text-sm text-slate-600">
                              {purchases.length === 0
                                ? lang === 'te'
                                  ? 'ఇంకా కొనుగోలు ఇన్‌వాయిస్‌లు నమోదు కాలేదు.'
                                  : 'No purchase invoices have been recorded yet.'
                                : lang === 'te'
                                  ? 'ప్రస్తుత ఫిల్టర్‌కు సరిపోయే ఇన్‌వాయిస్‌లు లేవు.'
                                  : 'No purchase invoices match your active filters.'}
                            </p>
                            {purchases.length === 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('ocr');
                                  setEntrySource('ocr');
                                }}
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add First Purchase Invoice
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={resetFilters}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reset Filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Purchase Invoice Detail & Print Modal */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-invoice-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedInvoice(null);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl my-auto overflow-hidden shadow-xl">
            <div className="no-print px-5 py-3.5 bg-violet-50/70 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-violet-700" />
                <h2
                  id="purchase-invoice-modal-title"
                  className="font-display text-sm font-bold text-slate-900"
                >
                  Purchase Invoice #{selectedInvoice.supplierInvoiceNo}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t(lang, 'print')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(null)}
                  aria-label="Close purchase invoice viewer"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="printable-invoice" className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="font-display text-lg font-bold text-slate-900">{shop?.shopName}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{shop?.address}</p>
                  <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                    Ph: {shop?.mobile}
                    {shop?.gstin ? ` · GSTIN: ${shop.gstin}` : ''}
                    {shop?.pharmacyLicense ? ` · DL: ${shop.pharmacyLicense}` : ''}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="font-display text-sm font-bold text-violet-800">
                    PURCHASE INVOICE RECORD
                  </p>
                  <p className="font-mono-num text-base font-bold text-slate-900 mt-0.5">
                    #{selectedInvoice.supplierInvoiceNo}
                  </p>
                  <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                    Invoice Date: {formatDateShort(selectedInvoice.invoiceDate)} · Entry:{' '}
                    {formatDateShort(selectedInvoice.entryDate)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <div>
                  <p className="text-slate-500 font-medium">Supplier / Distributor</p>
                  <p className="font-semibold text-slate-900 text-sm mt-0.5">
                    {selectedInvoice.supplierName}
                  </p>
                  {selectedInvoice.supplierGstin && (
                    <p className="font-mono-num text-slate-600 mt-0.5">
                      GSTIN: {selectedInvoice.supplierGstin}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Payment &amp; Entry Source</p>
                  <p
                    className={`text-sm mt-0.5 ${getPurchasePaymentColor(selectedInvoice.paymentMode)}`}
                  >
                    {selectedInvoice.paymentMode}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Captured via{' '}
                    {selectedInvoice.source === 'ocr' ? 'AI OCR Scanner' : 'Manual Entry'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Recorded By</p>
                  <p className="font-semibold text-slate-900 text-sm mt-0.5">
                    {selectedInvoice.createdByName}
                  </p>
                  <p className="text-slate-600 font-mono-num mt-0.5">
                    {selectedInvoice.items.length} line item(s)
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-3 py-2.5">#</th>
                      <th className="text-left px-3 py-2.5">Item</th>
                      <th className="text-left px-2 py-2.5">HSN</th>
                      <th className="text-left px-2 py-2.5">Batch</th>
                      <th className="text-left px-2 py-2.5">Expiry</th>
                      <th className="text-right px-2 py-2.5">Qty (+Free)</th>
                      <th className="text-right px-2 py-2.5">MRP</th>
                      <th className="text-right px-2 py-2.5">Rate</th>
                      <th className="text-right px-2 py-2.5">Disc%</th>
                      <th className="text-right px-2 py-2.5">GST%</th>
                      <th className="text-right px-2 py-2.5">CGST+SGST</th>
                      <th className="text-right px-3 py-2.5">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedInvoice.items.map((item, idx) => (
                      <tr key={`${item.batchNumber}-${idx}`}>
                        <td className="px-3 py-2 font-mono-num text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900">{item.itemName}</p>
                          {(item.mfr || item.pack) && (
                            <p className="text-[11px] text-slate-500">
                              {[item.mfr, item.pack].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-2 font-mono-num text-slate-600">
                          {item.hsnCode || '-'}
                        </td>
                        <td className="px-2 py-2 font-mono-num text-slate-700">
                          {item.batchNumber}
                        </td>
                        <td className="px-2 py-2 font-mono-num text-slate-700">
                          {item.expiryDate}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num font-medium text-slate-900">
                          {item.quantity}
                          {item.freeQuantity > 0 && (
                            <span className="text-emerald-700"> (+{item.freeQuantity})</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-slate-600">
                          {item.mrp.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-slate-800">
                          {item.purchaseRate.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-slate-600">
                          {item.discountPercent}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-slate-600">
                          {item.gstPercent}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono-num text-teal-800">
                          {(item.cgst + item.sgst).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-900">
                          {item.amount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-80 space-y-1.5 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div className="flex justify-between text-slate-600">
                    <span>Gross Total</span>
                    <span>{formatCurrency(selectedInvoice.grossTotal)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>Discount</span>
                    <span>-{formatCurrency(selectedInvoice.totalDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-800 font-medium pt-1 border-t border-slate-200">
                    <span>Taxable Value</span>
                    <span>{formatCurrency(selectedInvoice.taxableTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST</span>
                    <span>{formatCurrency(selectedInvoice.totalCgst)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST</span>
                    <span>{formatCurrency(selectedInvoice.totalSgst)}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm font-bold text-white bg-gradient-to-r from-violet-600 to-indigo-600 rounded-lg px-3 py-2 mt-2">
                    <span>Grand Total</span>
                    <span className="text-base">
                      {formatCurrency(selectedInvoice.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <ProductFormModal
        open={showNewProductModal}
        onClose={() => setShowNewProductModal(false)}
        onSaved={(message) => setSuccessMsg(message)}
      />
    </section>
  );
}
