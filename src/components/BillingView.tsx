import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  GitMerge,
  History,
  Minus,
  Plus,
  Printer,
  Receipt,
  ScanLine,
  Scissors,
  Search,
  ShoppingCart,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import {
  Customer,
  InventoryBatch,
  PetGroomingAppointment,
  PRODUCT_CATEGORIES,
  ProductCategory,
  SalesInvoice,
  VetConsultation,
} from '../types';
import {
  calculateSalesInvoice,
  CartLineInput,
  daysUntilExpiry,
  formatCurrency,
  formatDateShort,
  isBatchExpired,
  PurchaseLineInput,
  round2,
} from '../utils/calculations';
import {
  completeSalesInvoice,
  createMergedSalesInvoice,
  updatePetGroomingSession,
  updateVetConsultationSession,
} from '../services/shopService';
import { playScanBeep, ScanResolveResult } from './BarcodeScannerModal';
import { InventoryFilterPayload } from './InventoryView';
import { resolvePackagingScan } from '../utils/barcodeParser';
import { CATEGORY_COLOR_MAP, getPaymentModeTextClass } from '../utils/categoryTheme';

import {
  getSalesInvoiceCategories,
  isAnyPetStoreProduct,
  isConsultationServiceItem,
  isGroomingServiceItem,
  SalesInvoiceOrigin,
} from '../utils/petStoreCatalog';
import {
  downloadGroomingReceiptPDF,
  downloadSalesInvoicePDF,
  downloadSalesInvoicesBatchPDF,
} from '../utils/exportUtils';
import {
  buildMonthlyGstReport,
  exportMonthlyGstSalesExcel,
  getCurrentMonthKey,
} from '../utils/gstReportExport';
import { CustomersView } from './CustomersView';
import { CustomerFormModal } from './CustomerFormModal';
import {
  CLINIC_FEES_UPDATED_EVENT,
  ClinicFeePreset,
  getClinicFeePresetDisplayName,
  getClinicFeePresetDisplaySubtitle,
  loadClinicFeePresets,
} from '../utils/clinicFeePresets';

interface PosServicePreset {
  id: string;
  name: string;
  subtitle: string;
  fee: number;
  code: string;
}

const POS_GROOMING_PACKAGES: PosServicePreset[] = [
  {
    id: 'groom_basic_bath',
    name: 'Basic Bath & Brush',
    subtitle: '45 min · Shampoo, blow dry & ear clean',
    fee: 499,
    code: 'GRM-BASIC',
  },
  {
    id: 'groom_full_haircut',
    name: 'Full Grooming & Haircut',
    subtitle: '90 min · Bath, styling, de-shed & nails',
    fee: 1199,
    code: 'GRM-FULL',
  },
  {
    id: 'groom_tick_spa',
    name: 'Medicated Anti-Tick & Flea Spa',
    subtitle: '60 min · Medicated soak & coat check',
    fee: 799,
    code: 'GRM-TICK',
  },
  {
    id: 'groom_puppy_kitten',
    name: 'Puppy & Kitten Gentle Care',
    subtitle: '50 min · Tear-free mild bath & trim',
    fee: 699,
    code: 'GRM-JUNIOR',
  },
  {
    id: 'groom_nail_hygiene',
    name: 'Nail, Ear & Hygiene Express',
    subtitle: '25 min · Nails, ears & sanitary trim',
    fee: 349,
    code: 'GRM-HYG',
  },
  {
    id: 'groom_custom',
    name: 'Custom Grooming Service',
    subtitle: 'Custom bath & styling session',
    fee: 600,
    code: 'GRM-CUSTOM',
  },
];

export type SalesSectionTab =
  | 'pos'
  | 'pet_store'
  | 'grooming'
  | 'invoices'
  | 'customers'
  | 'pet_foods'
  | 'pet_accessories'
  | 'vet_consultation';

type PrimarySalesTab = 'pos' | 'invoices' | 'customers';

export type BillingCatalogFilter =
  | 'all'
  | 'vet_consultation'
  | 'medicines'
  | 'pet_foods'
  | 'pet_accessories'
  | 'pet_grooming'
  | 'pet_store';

export type BillHistoryFilter =
  | 'all'
  | 'vet_pharmacy'
  | 'pet_store'
  | 'grooming'
  | 'consultation';

export interface PendingBillingServiceItem {
  id: string;
  name: string;
  fee: number;
  code: string;
  kind: 'vet_consultation' | 'pet_grooming';
}

export interface PendingBillingPayload {
  sourceLabel: string;
  items: { batch: InventoryBatch; qty: number }[];
  services?: PendingBillingServiceItem[];
  customer?: {
    customerId?: string;
    name?: string;
    mobile?: string;
    villageTown?: string;
  };
}

interface Props {
  onInvoiceCreated: (inv: SalesInvoice) => void;
  onInspectInvoice?: (
    inv: SalesInvoice,
    opts?: { format?: 'a4' | 'thermal'; autoPrint?: boolean }
  ) => void;
  pendingItems?: PendingBillingPayload | null;
  onConsumePendingItems?: () => void;
  initialCatalogFilter?: BillingCatalogFilter | null;
  onConsumeCatalogFilter?: () => void;
  initialHistoryFilter?: BillHistoryFilter | null;
  onConsumeHistoryFilter?: () => void;
  initialSalesTab?: SalesSectionTab | null;
  onConsumeSalesTab?: () => void;
  onOpenPetStores?: (tab?: 'pet_foods' | 'pet_accessories') => void;
  onOpenPetStorePurchases?: () => void;
  onRestockInPurchases?: (rows: PurchaseLineInput[], sourceLabel: string) => void;
  onOpenInventory?: (opts: InventoryFilterPayload) => void;
  onOpenGrooming?: () => void;
}

export function BillingView({
  onInvoiceCreated,
  onInspectInvoice,
  pendingItems,
  onConsumePendingItems,
  initialCatalogFilter,
  onConsumeCatalogFilter,
  initialHistoryFilter,
  onConsumeHistoryFilter,
  initialSalesTab,
  onConsumeSalesTab,
  onOpenInventory,
}: Props) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    products,
    batches,
    customers,
    sales,
    salesReturns,
    petGroomings,
    consultations,
  } = useShop();

  const canCreateSales = isAdmin || Boolean(operator?.permissions?.canCreateSales);
  const canManageCustomers = isAdmin || Boolean(operator?.permissions?.canEditCustomers);

  const [clinicFeePresets, setClinicFeePresets] = useState<ClinicFeePreset[]>(() =>
    loadClinicFeePresets(shop?.id)
  );

  useEffect(() => {
    setClinicFeePresets(loadClinicFeePresets(shop?.id));
    const onFeesUpdated = () => setClinicFeePresets(loadClinicFeePresets(shop?.id));
    window.addEventListener(CLINIC_FEES_UPDATED_EVENT, onFeesUpdated);
    return () => window.removeEventListener(CLINIC_FEES_UPDATED_EVENT, onFeesUpdated);
  }, [shop?.id]);

  const posSectionRef = useRef<HTMLDivElement | null>(null);
  const billsSectionRef = useRef<HTMLDivElement | null>(null);

  const [activeSalesTab, setActiveSalesTab] = useState<PrimarySalesTab>(
    canCreateSales ? 'pos' : 'customers'
  );
  const effectiveSalesTab: PrimarySalesTab = useMemo(() => {
    if (activeSalesTab === 'customers' && canManageCustomers) return 'customers';
    if (activeSalesTab === 'invoices' && canCreateSales) return 'invoices';
    if (activeSalesTab === 'pos' && canCreateSales) return 'pos';
    if (canCreateSales) return 'pos';
    return 'customers';
  }, [activeSalesTab, canCreateSales, canManageCustomers]);
  const [catalogFilter, setCatalogFilter] = useState<BillingCatalogFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<BillHistoryFilter>('all');
  const [activeGroomingReceipt, setActiveGroomingReceipt] =
    useState<PetGroomingAppointment | null>(null);
  const [markingGroomingId, setMarkingGroomingId] = useState<string | null>(null);
  const [activeConsultationReceipt, setActiveConsultationReceipt] =
    useState<VetConsultation | null>(null);
  const [markingConsultationId, setMarkingConsultationId] = useState<string | null>(null);

  // Customer selection
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSearchFocused, setCustomerSearchFocused] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [walkInName, setWalkInName] = useState('');
  const [walkInMobile, setWalkInMobile] = useState('');
  const [walkInVillage, setWalkInVillage] = useState('');
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [showLineExtras, setShowLineExtras] = useState(false);

  // Product / Barcode search
  const [productQuery, setProductQuery] = useState('');
  const [cart, setCart] = useState<CartLineInput[]>([]);
  const [billDiscountPercent, setBillDiscountPercent] = useState<number>(0);

  // Payment
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit' | 'Split'>('Cash');
  const [cashAmount, setCashAmount] = useState<string>('');
  const [upiAmount, setUpiAmount] = useState<string>('');
  const [creditAmount, setCreditAmount] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const cartRef = useRef<CartLineInput[]>(cart);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  // History filter, PDF archive & multi-bill merge selection
  const [historySearch, setHistorySearch] = useState('');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [selectedGroomingIds, setSelectedGroomingIds] = useState<string[]>([]);
  const [selectedConsultationIds, setSelectedConsultationIds] = useState<string[]>([]);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [gstExportMonth, setGstExportMonth] = useState<string>(() => getCurrentMonthKey());

  // Merge selected Sales & Pet Store bills modal state
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeCustomerId, setMergeCustomerId] = useState<string>('');
  const [mergePaymentMode, setMergePaymentMode] = useState<'Cash' | 'UPI' | 'Credit' | 'Split'>('Cash');
  const [mergeCashAmount, setMergeCashAmount] = useState<string>('');
  const [mergeUpiAmount, setMergeUpiAmount] = useState<string>('');
  const [mergingBills, setMergingBills] = useState(false);

  const categoryLabel = (cat: ProductCategory) => {
    const found = PRODUCT_CATEGORIES.find((c) => c.id === cat);
    return found ? (lang === 'te' ? found.te : found.en) : cat;
  };

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status === 'active'),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return activeCustomers.slice(0, 6);
    return activeCustomers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.mobile.includes(q) ||
          c.villageTown.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activeCustomers, customerSearch]);

  // Consume incoming Pet Store / Rx items & consultation fees transferred into Sales Billing POS
  useEffect(() => {
    if (!pendingItems) return;
    const incomingServices = pendingItems.services || [];
    if (pendingItems.items.length === 0 && incomingServices.length === 0 && !pendingItems.customer) {
      return;
    }
    setErrorMsg('');

    if (pendingItems.items.length > 0 || incomingServices.length > 0) {
      setCart((prev) => {
        const next = [...prev];
        for (const incoming of pendingItems.items) {
          if (isBatchExpired(incoming.batch.expiryDate) || incoming.batch.quantity <= 0) continue;
          const idx = next.findIndex((c) => c.batch.id === incoming.batch.id);
          if (idx >= 0) {
            const mergedQty = Math.min(
              incoming.batch.quantity,
              next[idx].qty + incoming.qty
            );
            next[idx] = { ...next[idx], qty: mergedQty };
          } else {
            next.push({
              batch: incoming.batch,
              qty: Math.min(incoming.batch.quantity, Math.max(1, incoming.qty)),
              freeQty: 0,
              sellingPrice: incoming.batch.sellingPrice || incoming.batch.mrp,
              itemDiscountPercent: 0,
            });
          }
        }
        for (const svc of incomingServices) {
          const cleanName = svc.name.trim();
          const cleanFee = round2(Math.max(0, Number(svc.fee) || 0));
          if (!cleanName) continue;
          const svcId = svc.id.startsWith('svc_') ? svc.id : `svc_${svc.id}`;
          const existingIdx = next.findIndex((c) => c.batch.id === svcId);
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              qty: next[existingIdx].qty,
              sellingPrice: cleanFee,
              isService: true,
              batch: {
                ...next[existingIdx].batch,
                productName: cleanName.slice(0, 120),
                mrp: cleanFee,
                sellingPrice: cleanFee,
              },
            };
          } else {
            const syntheticBatch: InventoryBatch = {
              id: svcId,
              shopId: shop?.id || '',
              ownerId: shop?.ownerId || '',
              memberUids: shop?.memberUids || [],
              productId: svcId,
              productName: cleanName.slice(0, 120),
              category: svc.kind === 'pet_grooming' ? 'pet_accessories' : 'dog_cat',
              batchNumber: svc.code.slice(0, 40),
              expiryDate: '',
              mrp: cleanFee,
              purchaseRate: 0,
              sellingPrice: cleanFee,
              gstPercent: 0,
              quantity: 999,
              hsnCode: svc.kind === 'pet_grooming' ? '9997' : '9993',
            };
            next.push({
              batch: syntheticBatch,
              qty: 1,
              freeQty: 0,
              sellingPrice: cleanFee,
              itemDiscountPercent: 0,
              isService: true,
            });
          }
        }
        return next;
      });
    }

    if (pendingItems.customer) {
      const cust = pendingItems.customer;
      const cleanMobile = (cust.mobile || '').replace(/\D/g, '').slice(-10);
      const normName = (cust.name || '').trim().toLowerCase();
      const matchedCustomer =
        (cust.customerId && activeCustomers.find((c) => c.id === cust.customerId)) ||
        (cleanMobile.length === 10 &&
          activeCustomers.find((c) => (c.mobile || '').replace(/\D/g, '').slice(-10) === cleanMobile)) ||
        (normName && activeCustomers.find((c) => c.name.trim().toLowerCase() === normName)) ||
        null;

      if (matchedCustomer) {
        setSelectedCustomer(matchedCustomer);
        setCustomerSearch('');
        setWalkInName('');
        setWalkInMobile('');
        setWalkInVillage('');
      } else {
        setSelectedCustomer(null);
        setCustomerSearch('');
        setWalkInName(cust.name || '');
        setWalkInMobile(cust.mobile || '');
        setWalkInVillage(cust.villageTown || '');
      }
    }

    setInfoMsg(pendingItems.sourceLabel);
    setCatalogFilter('all');
    setActiveSalesTab('pos');
    posSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onConsumePendingItems?.();
  }, [pendingItems, activeCustomers, onConsumePendingItems, shop?.id, shop?.ownerId, shop?.memberUids]);

  useEffect(() => {
    if (!initialCatalogFilter) return;
    if (initialCatalogFilter === 'pet_foods' || initialCatalogFilter === 'pet_accessories') {
      setCatalogFilter('pet_store');
    } else {
      setCatalogFilter(initialCatalogFilter);
    }
    setActiveSalesTab('pos');
    onConsumeCatalogFilter?.();
  }, [initialCatalogFilter, onConsumeCatalogFilter]);

  useEffect(() => {
    if (!initialHistoryFilter) return;
    setHistoryFilter(initialHistoryFilter);
    setActiveSalesTab('invoices');
    onConsumeHistoryFilter?.();
  }, [initialHistoryFilter, onConsumeHistoryFilter]);

  useEffect(() => {
    if (!initialSalesTab) return;
    if (initialSalesTab === 'customers') {
      setActiveSalesTab('customers');
    } else if (initialSalesTab === 'invoices') {
      setActiveSalesTab('invoices');
    } else if (
      initialSalesTab === 'pet_foods' ||
      initialSalesTab === 'pet_accessories' ||
      initialSalesTab === 'pet_store'
    ) {
      setCatalogFilter('pet_store');
      setActiveSalesTab('pos');
    } else if (initialSalesTab === 'grooming') {
      setCatalogFilter('pet_grooming');
      setActiveSalesTab('pos');
    } else if (initialSalesTab === 'vet_consultation') {
      setCatalogFilter('vet_consultation');
      setActiveSalesTab('pos');
    } else {
      setActiveSalesTab('pos');
    }
    onConsumeSalesTab?.();
  }, [initialSalesTab, onConsumeSalesTab]);

  const productByIdMap = useMemo(() => {
    const map = new Map<string, (typeof products)[number]>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  // Search batches directly (FEFO sorted + catalog filter)
  const matchingBatches = useMemo(() => {
    if (catalogFilter === 'vet_consultation' || catalogFilter === 'pet_grooming') {
      return [];
    }
    const q = productQuery.trim().toLowerCase();

    const matchesCatalog = (b: InventoryBatch) => {
      if (catalogFilter === 'all') return true;
      const isPetStoreFilter =
        catalogFilter === 'pet_store' ||
        catalogFilter === 'pet_foods' ||
        catalogFilter === 'pet_accessories';
      const prod = productByIdMap.get(b.productId);
      if (!prod) {
        if (isPetStoreFilter) {
          return b.category === 'pet_accessories';
        }
        if (catalogFilter === 'medicines') return b.category !== 'pet_accessories';
        return false;
      }
      if (isPetStoreFilter) return isAnyPetStoreProduct(prod);
      return !isAnyPetStoreProduct(prod);
    };

    if (!q) {
      return batches
        .filter((b) => b.quantity > 0 && matchesCatalog(b))
        .slice(0, 15);
    }
    const matchingProdIds = new Set(
      products
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.barcode && p.barcode.toLowerCase().includes(q)) ||
            p.manufacturer.toLowerCase().includes(q)
        )
        .map((p) => p.id)
    );
    return batches
      .filter(
        (b) =>
          b.quantity > 0 &&
          matchesCatalog(b) &&
          (matchingProdIds.has(b.productId) ||
            b.productName.toLowerCase().includes(q) ||
            b.batchNumber.toLowerCase().includes(q))
      )
      .slice(0, 15);
  }, [batches, products, productQuery, catalogFilter, productByIdMap]);

  const calc = useMemo(
    () => calculateSalesInvoice(cart, billDiscountPercent),
    [cart, billDiscountPercent]
  );

  // Sync received amounts cleanly per payment mode (Cash/UPI settle full total; Split divides explicitly)
  const effectiveCash =
    paymentMode === 'Cash'
      ? calc.grandTotal
      : paymentMode === 'Split'
        ? Math.max(0, Number(cashAmount) || 0)
        : 0;

  const effectiveUpi =
    paymentMode === 'UPI'
      ? calc.grandTotal
      : paymentMode === 'Split'
        ? Math.max(0, Number(upiAmount) || 0)
        : 0;

  const effectiveCredit =
    paymentMode === 'Credit'
      ? calc.grandTotal
      : paymentMode === 'Split'
      ? Math.max(0, Number(creditAmount) || 0)
      : round2(Math.max(0, calc.grandTotal - (effectiveCash + effectiveUpi)));

  const effectiveReceived =
    paymentMode === 'Credit'
      ? 0
      : round2(Math.min(calc.grandTotal, Math.max(0, effectiveCash + effectiveUpi)));

  const effectiveBalance = round2(Math.max(0, calc.grandTotal - effectiveReceived));

  const splitAllocated = round2(effectiveCash + effectiveUpi + effectiveCredit);
  const splitRemaining = round2(calc.grandTotal - splitAllocated);

  const addBatchToCart = (batch: InventoryBatch) => {
    setErrorMsg('');
    setInfoMsg('');
    if (isBatchExpired(batch.expiryDate)) {
      setErrorMsg(
        `Blocked: "${batch.productName}" (Batch ${batch.batchNumber}) expired on ${formatDateShort(
          batch.expiryDate
        )}. Sale of expired medicine is strictly prevented.`
      );
      return;
    }
    if (batch.quantity <= 0) {
      setErrorMsg(`Batch ${batch.batchNumber} is out of stock.`);
      return;
    }

    const existingIdx = cart.findIndex((c) => c.batch.id === batch.id);
    if (existingIdx >= 0) {
      const current = cart[existingIdx];
      if (current.qty + current.freeQty + 1 > batch.quantity) {
        setErrorMsg(`Only ${batch.quantity} units available in batch ${batch.batchNumber}.`);
        return;
      }
      const next = [...cart];
      next[existingIdx] = { ...current, qty: current.qty + 1 };
      setCart(next);
    } else {
      setCart([
        ...cart,
        {
          batch,
          qty: 1,
          freeQty: 0,
          sellingPrice: batch.sellingPrice || batch.mrp,
          itemDiscountPercent: 0,
        },
      ]);
    }
    setProductQuery('');
  };

  const cartQtyByBatchId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of cart) {
      map[line.batch.id] = (map[line.batch.id] || 0) + line.qty + line.freeQty;
    }
    return map;
  }, [cart]);

  const handleAddScannedBatch = useCallback(
    (targetBatch: InventoryBatch, qtyToAdd: number, rawCode?: string): ScanResolveResult => {
      const displayCode = rawCode || targetBatch.batchNumber;
      const safeQty = Math.max(1, Math.floor(qtyToAdd));

      if (isBatchExpired(targetBatch.expiryDate)) {
        const msg = `Blocked: "${targetBatch.productName}" (Batch ${targetBatch.batchNumber}) expired on ${formatDateShort(
          targetBatch.expiryDate
        )}.`;
        setErrorMsg(msg);
        return { ok: false, code: displayCode, message: msg };
      }

      if (targetBatch.quantity <= 0) {
        const msg = `Out of stock: "${targetBatch.productName}" (Batch ${targetBatch.batchNumber}).`;
        setErrorMsg(msg);
        return { ok: false, code: displayCode, message: msg };
      }

      const latestCart = cartRef.current;
      const existingIdx = latestCart.findIndex((c) => c.batch.id === targetBatch.id);
      if (existingIdx >= 0) {
        const current = latestCart[existingIdx];
        const remaining = targetBatch.quantity - (current.qty + current.freeQty);
        if (remaining <= 0) {
          const msg = `Stock limit reached: only ${targetBatch.quantity} units available in batch ${targetBatch.batchNumber}.`;
          setErrorMsg(msg);
          return { ok: false, code: displayCode, message: msg };
        }
        const added = Math.min(safeQty, remaining);
        const nextQty = current.qty + added;
        const next = [...latestCart];
        next[existingIdx] = { ...current, qty: nextQty };
        cartRef.current = next;
        setCart(next);
        setErrorMsg('');
        const msg = `Added +${added} ${targetBatch.productName} [${targetBatch.batchNumber}] (Bill Qty: ${nextQty})`;
        setInfoMsg(msg);
        return { ok: true, code: displayCode, message: msg, batch: targetBatch, qtyAdded: added };
      }

      const added = Math.min(safeQty, targetBatch.quantity);
      const next: CartLineInput[] = [
        ...latestCart,
        {
          batch: targetBatch,
          qty: added,
          freeQty: 0,
          sellingPrice: targetBatch.sellingPrice || targetBatch.mrp,
          itemDiscountPercent: 0,
        },
      ];
      cartRef.current = next;
      setCart(next);
      setErrorMsg('');
      const msg = `Added ${added} × ${targetBatch.productName} [${targetBatch.batchNumber}] — ${formatCurrency(
        targetBatch.sellingPrice || targetBatch.mrp
      )}`;
      setInfoMsg(msg);
      return { ok: true, code: displayCode, message: msg, batch: targetBatch, qtyAdded: added };
    },
    []
  );

  // Add a non-inventory Vet Consultation or Pet Grooming service directly to the POS bill
  const addServiceToCart = useCallback(
    (opts: {
      id: string;
      name: string;
      fee: number;
      code: string;
      kind: 'vet_consultation' | 'pet_grooming';
      customerId?: string;
      customerName?: string;
      customerMobile?: string;
      customerVillage?: string;
    }) => {
      const cleanName = opts.name.trim();
      const cleanFee = round2(Math.max(0, Number(opts.fee) || 0));
      if (!cleanName) {
        setErrorMsg('Enter a service description before adding to the bill.');
        return;
      }
      const svcId = opts.id.startsWith('svc_') ? opts.id : `svc_${opts.id}`;
      const syntheticBatch: InventoryBatch = {
        id: svcId,
        shopId: shop?.id || '',
        ownerId: shop?.ownerId || '',
        memberUids: shop?.memberUids || [],
        productId: svcId,
        productName: cleanName.slice(0, 120),
        category: opts.kind === 'pet_grooming' ? 'pet_accessories' : 'dog_cat',
        batchNumber: opts.code.slice(0, 40),
        expiryDate: '',
        mrp: cleanFee,
        purchaseRate: 0,
        sellingPrice: cleanFee,
        gstPercent: 0,
        quantity: 999,
        hsnCode: opts.kind === 'pet_grooming' ? '9997' : '9993',
      };

      const latestCart = cartRef.current;
      const existingIdx = latestCart.findIndex((c) => c.batch.id === svcId);
      let next: CartLineInput[];
      if (existingIdx >= 0) {
        next = [...latestCart];
        next[existingIdx] = {
          ...next[existingIdx],
          qty: next[existingIdx].qty + 1,
          sellingPrice: cleanFee,
          isService: true,
        };
      } else {
        next = [
          ...latestCart,
          {
            batch: syntheticBatch,
            qty: 1,
            freeQty: 0,
            sellingPrice: cleanFee,
            itemDiscountPercent: 0,
            isService: true,
          },
        ];
      }
      cartRef.current = next;
      setCart(next);

      if (!selectedCustomer && (opts.customerId || opts.customerName)) {
        const matched =
          (opts.customerId && activeCustomers.find((c) => c.id === opts.customerId)) ||
          (opts.customerMobile &&
            activeCustomers.find((c) => c.mobile === opts.customerMobile)) ||
          null;
        if (matched) {
          setSelectedCustomer(matched);
        } else if (opts.customerName) {
          setWalkInName(opts.customerName);
          if (opts.customerMobile) setWalkInMobile(opts.customerMobile);
          if (opts.customerVillage) setWalkInVillage(opts.customerVillage);
        }
      }

      setErrorMsg('');
      setInfoMsg(`Added ${cleanName} — ${formatCurrency(cleanFee)}`);
    },
    [activeCustomers, selectedCustomer, shop]
  );

  const handleDirectPackagingScan = useCallback(
    (rawCode: string): boolean => {
      const lookup = resolvePackagingScan(rawCode, products, batches);
      if (lookup.expiredOnly) {
        const name = lookup.product?.name || lookup.parsed.code;
        setErrorMsg(`Blocked: "${name}" only has expired batches in stock.`);
        playScanBeep(false);
        return true;
      }
      if (lookup.outOfStock) {
        const name = lookup.product?.name || lookup.parsed.code;
        setErrorMsg(`Out of stock: "${name}" has 0 units available.`);
        playScanBeep(false);
        return true;
      }
      if (lookup.recommendedBatch) {
        const res = handleAddScannedBatch(lookup.recommendedBatch, 1, lookup.parsed.code);
        playScanBeep(res.ok);
        return true;
      }
      return false;
    },
    [batches, handleAddScannedBatch, products]
  );

  // Barcode / QR Enter key instant add inside the POS product search field
  const handleProductKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = productQuery.trim();
    if (!raw) return;

    if (handleDirectPackagingScan(raw)) {
      setProductQuery('');
      return;
    }

    if (matchingBatches.length > 0) {
      addBatchToCart(matchingBatches[0]);
    }
  };

  // Hands-free USB / Bluetooth handheld barcode & QR scanner capture
  useEffect(() => {
    if (activeGroomingReceipt || mergeModalOpen) return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleGlobalScannerKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      if (isEditable || e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (e.key === 'Enter') {
        if (buffer.length >= 5 && now - lastKeyTime < 120) {
          e.preventDefault();
          const scanned = buffer.trim();
          buffer = '';
          if (!handleDirectPackagingScan(scanned)) {
            setProductQuery(scanned);
            setErrorMsg(`Scanned code "${scanned}" not found in catalog.`);
            playScanBeep(false);
          }
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key.length === 1) {
        if (now - lastKeyTime > 75) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
        lastKeyTime = now;
      }
    };

    window.addEventListener('keydown', handleGlobalScannerKey);
    return () => window.removeEventListener('keydown', handleGlobalScannerKey);
  }, [activeGroomingReceipt, handleDirectPackagingScan, mergeModalOpen]);

  const updateCartRow = (idx: number, patch: Partial<CartLineInput>) => {
    setErrorMsg('');
    const next = [...cart];
    const updated = { ...next[idx], ...patch };
    if (updated.qty + updated.freeQty > updated.batch.quantity) {
      setErrorMsg(
        `Exceeds batch stock (${updated.batch.quantity} available in ${updated.batch.batchNumber}).`
      );
      return;
    }
    next[idx] = updated;
    setCart(next);
  };

  const removeCartRow = (idx: number) => {
    setCart(cart.filter((_, i) => i !== idx));
  };

  const handleCompleteSale = async (overrideMode?: 'Cash' | 'UPI' | 'Credit' | 'Split') => {
    if (!shop || !operator) return;
    setErrorMsg('');
    setInfoMsg('');

    const modeToUse = overrideMode || paymentMode;
    const cashToUse =
      modeToUse === 'Cash'
        ? calc.grandTotal
        : modeToUse === 'Split'
          ? Math.max(0, Number(cashAmount) || 0)
          : 0;
    const upiToUse =
      modeToUse === 'UPI'
        ? calc.grandTotal
        : modeToUse === 'Split'
          ? Math.max(0, Number(upiAmount) || 0)
          : 0;
    const creditToUse =
      modeToUse === 'Credit'
        ? calc.grandTotal
        : modeToUse === 'Split'
          ? Math.max(0, Number(creditAmount) || 0)
          : round2(Math.max(0, calc.grandTotal - (cashToUse + upiToUse)));
    const receivedToUse =
      modeToUse === 'Credit'
        ? 0
        : round2(Math.min(calc.grandTotal, Math.max(0, cashToUse + upiToUse)));
    const balanceToUse = round2(Math.max(0, calc.grandTotal - receivedToUse));
    const allocatedToUse = round2(cashToUse + upiToUse + creditToUse);
    const remainingToUse = round2(calc.grandTotal - allocatedToUse);

    if (cart.length === 0) {
      setErrorMsg('Add at least one item or service to generate the invoice.');
      return;
    }
    for (const line of cart) {
      if (!line.isService && isBatchExpired(line.batch.expiryDate)) {
        setErrorMsg(`Remove expired batch ${line.batch.batchNumber} (${line.batch.productName}) before billing.`);
        return;
      }
      if (line.qty <= 0) {
        setErrorMsg(`Quantity must be at least 1 for ${line.batch.productName}.`);
        return;
      }
    }
    if (modeToUse === 'Split') {
      if (round2(cashToUse + upiToUse) > round2(calc.grandTotal)) {
        setErrorMsg(
          `Split Cash + UPI (${formatCurrency(
            cashToUse + upiToUse
          )}) cannot exceed Grand Total (${formatCurrency(calc.grandTotal)}).`
        );
        return;
      }
      if (Math.abs(remainingToUse) > 0.01) {
        setErrorMsg(
          `Split payment (Cash + UPI + Credit = ${formatCurrency(
            allocatedToUse
          )}) must equal Grand Total (${formatCurrency(calc.grandTotal)}).`
        );
        return;
      }
    }
    if ((balanceToUse > 0 || (modeToUse === 'Split' && creditToUse > 0)) && !selectedCustomer) {
      setErrorMsg('Select or register a customer to record a Credit / Balance Due invoice.');
      return;
    }

    setSaving(true);
    try {
      const createdInvoice = await completeSalesInvoice({
        shop,
        operator,
        customer: selectedCustomer,
        walkInName,
        walkInMobile,
        walkInVillage,
        cartLines: cart,
        billDiscountPercent,
        paymentMode: modeToUse,
        cashAmount: cashToUse,
        upiAmount: upiToUse,
        products,
      });

      // Reset POS state cleanly
      setCart([]);
      setBillDiscountPercent(0);
      setSelectedCustomer(null);
      setWalkInName('');
      setWalkInMobile('');
      setWalkInVillage('');
      setPaymentMode('Cash');
      setCashAmount('');
      setUpiAmount('');
      setCreditAmount('');
      setInfoMsg(`Invoice ${createdInvoice.invoiceNumber} saved and stock updated!`);
      onInvoiceCreated(createdInvoice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete sale.');
    } finally {
      setSaving(false);
    }
  };

  type UnifiedBillRow =
    | {
        kind: 'invoice';
        id: string;
        sortKey: string;
        origin: SalesInvoiceOrigin;
        hasVetPharmacy: boolean;
        hasPetStore: boolean;
        hasGrooming: boolean;
        hasConsultation: boolean;
        invoice: SalesInvoice;
      }
    | {
        kind: 'grooming';
        id: string;
        sortKey: string;
        origin: 'grooming';
        grooming: PetGroomingAppointment;
      }
    | {
        kind: 'consultation';
        id: string;
        sortKey: string;
        origin: 'consultation';
        consultation: VetConsultation;
      };

  const allUnifiedBills = useMemo<UnifiedBillRow[]>(() => {
    const invoiceRows: UnifiedBillRow[] = sales.map((inv) => {
      const cats = getSalesInvoiceCategories(inv, productByIdMap);
      return {
        kind: 'invoice',
        id: `inv_${inv.id}`,
        sortKey: `${inv.invoiceDate || ''}_${inv.createdAt?.toMillis?.() || 0}`,
        origin: cats.origin,
        hasVetPharmacy: cats.hasVetPharmacy,
        hasPetStore: cats.hasPetStore,
        hasGrooming: cats.hasGrooming,
        hasConsultation: cats.hasConsultation,
        invoice: inv,
      };
    });

    const groomingRows: UnifiedBillRow[] = petGroomings
      .filter((g) => g.status !== 'cancelled')
      .map((g) => ({
        kind: 'grooming',
        id: `grm_${g.id}`,
        sortKey: `${g.scheduledDate || ''}_${g.createdAt?.toMillis?.() || 0}`,
        origin: 'grooming',
        grooming: g,
      }));

    const consultationRows: UnifiedBillRow[] = consultations
      .filter((c) => c.status !== 'cancelled')
      .map((c) => ({
        kind: 'consultation',
        id: `con_${c.id}`,
        sortKey: `${c.scheduledDate || ''}_${c.createdAt?.toMillis?.() || 0}`,
        origin: 'consultation',
        consultation: c,
      }));

    return [...invoiceRows, ...groomingRows, ...consultationRows].sort((a, b) =>
      b.sortKey.localeCompare(a.sortKey)
    );
  }, [sales, petGroomings, consultations, productByIdMap]);

  const billHistoryCounts = useMemo(() => {
    let vetPharmacy = 0;
    let petStore = 0;
    let grooming = 0;
    let consultation = 0;
    for (const row of allUnifiedBills) {
      if (row.kind === 'grooming') {
        grooming += 1;
      } else if (row.kind === 'consultation') {
        consultation += 1;
      } else {
        if (row.hasVetPharmacy) vetPharmacy += 1;
        if (row.hasPetStore) petStore += 1;
        if (row.hasGrooming) grooming += 1;
        if (row.hasConsultation) consultation += 1;
      }
    }
    return {
      all: allUnifiedBills.length,
      vetPharmacy,
      petStore,
      grooming,
      consultation,
    };
  }, [allUnifiedBills]);

  const filteredUnifiedBills = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return allUnifiedBills.filter((row) => {
      if (historyFilter === 'vet_pharmacy') {
        if (row.kind !== 'invoice' || !row.hasVetPharmacy) return false;
      } else if (historyFilter === 'pet_store') {
        if (row.kind !== 'invoice' || !row.hasPetStore) return false;
      } else if (historyFilter === 'grooming') {
        if (row.kind === 'consultation') return false;
        if (row.kind === 'invoice' && !row.hasGrooming) return false;
      } else if (historyFilter === 'consultation') {
        if (row.kind === 'grooming') return false;
        if (row.kind === 'invoice' && !row.hasConsultation) return false;
      }

      const rowDate =
        row.kind === 'invoice'
          ? (row.invoice.invoiceDate || '').slice(0, 10)
          : row.kind === 'grooming'
            ? (row.grooming.scheduledDate || '').slice(0, 10)
            : (row.consultation.scheduledDate || '').slice(0, 10);
      if (historyDateFrom && rowDate && rowDate < historyDateFrom) return false;
      if (historyDateTo && rowDate && rowDate > historyDateTo) return false;

      if (!q) return true;
      if (row.kind === 'invoice') {
        const s = row.invoice;
        return (
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          (s.customerMobile && s.customerMobile.includes(q)) ||
          s.items.some((it) => it.productName.toLowerCase().includes(q))
        );
      }
      if (row.kind === 'grooming') {
        const g = row.grooming;
        return (
          g.bookingCode.toLowerCase().includes(q) ||
          g.customerName.toLowerCase().includes(q) ||
          (g.customerMobile && g.customerMobile.includes(q)) ||
          g.petName.toLowerCase().includes(q) ||
          g.groomerName.toLowerCase().includes(q)
        );
      }
      const c = row.consultation;
      return (
        c.consultationCode.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        (c.customerMobile && c.customerMobile.includes(q)) ||
        c.animalCategory.toLowerCase().includes(q) ||
        c.doctorName.toLowerCase().includes(q) ||
        (c.villageTown && c.villageTown.toLowerCase().includes(q))
      );
    });
  }, [allUnifiedBills, historyFilter, historySearch, historyDateFrom, historyDateTo]);

  const filteredSalesInvoiceRows = useMemo(
    () =>
      filteredUnifiedBills.filter(
        (row): row is Extract<UnifiedBillRow, { kind: 'invoice' }> => row.kind === 'invoice'
      ),
    [filteredUnifiedBills]
  );

  const filteredGroomingRows = useMemo(
    () =>
      filteredUnifiedBills.filter(
        (row): row is Extract<UnifiedBillRow, { kind: 'grooming' }> => row.kind === 'grooming'
      ),
    [filteredUnifiedBills]
  );

  const filteredConsultationRows = useMemo(
    () =>
      filteredUnifiedBills.filter(
        (row): row is Extract<UnifiedBillRow, { kind: 'consultation' }> =>
          row.kind === 'consultation'
      ),
    [filteredUnifiedBills]
  );

  const selectedInvoiceIdSet = useMemo(() => new Set(selectedInvoiceIds), [selectedInvoiceIds]);
  const selectedGroomingIdSet = useMemo(() => new Set(selectedGroomingIds), [selectedGroomingIds]);
  const selectedConsultationIdSet = useMemo(
    () => new Set(selectedConsultationIds),
    [selectedConsultationIds]
  );

  const selectedVisibleInvoiceRows = useMemo(
    () => filteredSalesInvoiceRows.filter((row) => selectedInvoiceIdSet.has(row.invoice.id)),
    [filteredSalesInvoiceRows, selectedInvoiceIdSet]
  );

  const selectedVisibleGroomingRows = useMemo(
    () => filteredGroomingRows.filter((row) => selectedGroomingIdSet.has(row.grooming.id)),
    [filteredGroomingRows, selectedGroomingIdSet]
  );

  const selectedVisibleConsultationRows = useMemo(
    () =>
      filteredConsultationRows.filter((row) =>
        selectedConsultationIdSet.has(row.consultation.id)
      ),
    [filteredConsultationRows, selectedConsultationIdSet]
  );

  const totalSelectedBillsCount =
    selectedVisibleInvoiceRows.length +
    selectedVisibleGroomingRows.length +
    selectedVisibleConsultationRows.length;

  const allVisibleBillsSelected =
    filteredUnifiedBills.length > 0 &&
    totalSelectedBillsCount === filteredUnifiedBills.length;

  const toggleSelectInvoice = (invoiceId: string) => {
    setSelectedInvoiceIds((prev) =>
      prev.includes(invoiceId) ? prev.filter((id) => id !== invoiceId) : [...prev, invoiceId]
    );
  };

  const toggleSelectGrooming = (groomingId: string) => {
    setSelectedGroomingIds((prev) =>
      prev.includes(groomingId) ? prev.filter((id) => id !== groomingId) : [...prev, groomingId]
    );
  };

  const toggleSelectConsultation = (consultationId: string) => {
    setSelectedConsultationIds((prev) =>
      prev.includes(consultationId)
        ? prev.filter((id) => id !== consultationId)
        : [...prev, consultationId]
    );
  };

  const toggleSelectAllVisibleBills = () => {
    if (allVisibleBillsSelected) {
      const visibleInvIds = new Set(filteredSalesInvoiceRows.map((r) => r.invoice.id));
      const visibleGrmIds = new Set(filteredGroomingRows.map((r) => r.grooming.id));
      const visibleConIds = new Set(filteredConsultationRows.map((r) => r.consultation.id));
      setSelectedInvoiceIds((prev) => prev.filter((id) => !visibleInvIds.has(id)));
      setSelectedGroomingIds((prev) => prev.filter((id) => !visibleGrmIds.has(id)));
      setSelectedConsultationIds((prev) => prev.filter((id) => !visibleConIds.has(id)));
    } else {
      const nextInv = new Set(selectedInvoiceIds);
      for (const row of filteredSalesInvoiceRows) nextInv.add(row.invoice.id);
      setSelectedInvoiceIds(Array.from(nextInv));

      const nextGrm = new Set(selectedGroomingIds);
      for (const row of filteredGroomingRows) nextGrm.add(row.grooming.id);
      setSelectedGroomingIds(Array.from(nextGrm));

      const nextCon = new Set(selectedConsultationIds);
      for (const row of filteredConsultationRows) nextCon.add(row.consultation.id);
      setSelectedConsultationIds(Array.from(nextCon));
    }
  };

  const mergedPreviewSummary = useMemo(() => {
    const invs = selectedVisibleInvoiceRows.map((r) => r.invoice);
    const grms = selectedVisibleGroomingRows.map((r) => r.grooming);
    const cons = selectedVisibleConsultationRows.map((r) => r.consultation);
    const totalAmount = round2(
      invs.reduce((s, i) => s + i.grandTotal, 0) +
        grms.reduce((s, g) => s + g.totalAmount, 0) +
        cons.reduce((s, c) => s + c.consultationFee, 0)
    );
    const totalLineItems =
      invs.reduce((s, i) => s + i.items.length, 0) + grms.length + cons.length;
    return {
      invoices: invs,
      groomings: grms,
      consultations: cons,
      totalAmount: Math.round(totalAmount),
      totalLineItems,
    };
  }, [selectedVisibleInvoiceRows, selectedVisibleGroomingRows, selectedVisibleConsultationRows]);

  const handleOpenMergeModal = () => {
    if (totalSelectedBillsCount === 0) return;
    setErrorMsg('');
    // Auto-select customer from first selected bill if registered
    const firstCustId =
      mergedPreviewSummary.invoices.find((i) => i.customerId)?.customerId ||
      mergedPreviewSummary.groomings.find((g) => g.customerId)?.customerId ||
      mergedPreviewSummary.consultations.find((c) => c.customerId)?.customerId ||
      '';
    setMergeCustomerId(firstCustId);
    setMergePaymentMode('Cash');
    setMergeCashAmount(String(mergedPreviewSummary.totalAmount));
    setMergeUpiAmount('0');
    setMergeModalOpen(true);
  };

  const handleConfirmCreateMergedInvoice = async () => {
    if (!shop || !operator || totalSelectedBillsCount === 0) return;
    setMergingBills(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const matchedCustomer =
        activeCustomers.find((c) => c.id === mergeCustomerId) || null;
      const cashNum = Number(mergeCashAmount) || 0;
      const upiNum = Number(mergeUpiAmount) || 0;

      const created = await createMergedSalesInvoice({
        shop,
        operator,
        customer: matchedCustomer,
        sourceInvoices: mergedPreviewSummary.invoices,
        sourceGroomings: mergedPreviewSummary.groomings,
        sourceConsultations: mergedPreviewSummary.consultations,
        paymentMode: mergePaymentMode,
        cashAmount: mergePaymentMode === 'Cash' || mergePaymentMode === 'Split' ? cashNum : 0,
        upiAmount: mergePaymentMode === 'UPI' || mergePaymentMode === 'Split' ? upiNum : 0,
      });

      setMergeModalOpen(false);
      setSelectedInvoiceIds([]);
      setSelectedGroomingIds([]);
      setSelectedConsultationIds([]);
      setInfoMsg(
        lang === 'te'
          ? `${totalSelectedBillsCount} బిల్లులు కొత్త ఇన్‌వాయిస్ ${created.invoiceNumber} గా విలీనం చేయబడ్డాయి!`
          : `Merged ${totalSelectedBillsCount} ${totalSelectedBillsCount === 1 ? 'bill' : 'bills'} into new Sales Invoice ${created.invoiceNumber}!`
      );
      onInvoiceCreated(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to merge selected bills.');
    } finally {
      setMergingBills(false);
    }
  };

  const handleLoadSelectedBillsIntoPos = () => {
    if (mergedPreviewSummary.invoices.length === 0) {
      setErrorMsg(
        'Selected service-only bills do not have inventory batches — use "Create Merged Sales Invoice" to consolidate them.'
      );
      return;
    }

    const batchById = new Map<string, InventoryBatch>();
    for (const b of batches) batchById.set(b.id, b);

    let addedCount = 0;
    let skippedCount = 0;

    setCart((prev) => {
      const next = [...prev];
      for (const inv of mergedPreviewSummary.invoices) {
        for (const item of inv.items) {
          let targetBatch = batchById.get(item.batchId);
          if (!targetBatch || targetBatch.quantity <= 0 || isBatchExpired(targetBatch.expiryDate)) {
            targetBatch = batches.find(
              (b) =>
                b.productId === item.productId &&
                b.quantity > 0 &&
                !isBatchExpired(b.expiryDate)
            );
          }
          if (!targetBatch) {
            skippedCount += 1;
            continue;
          }
          const idx = next.findIndex((c) => c.batch.id === targetBatch!.id);
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              qty: Math.min(targetBatch.quantity, next[idx].qty + item.qty),
            };
          } else {
            next.push({
              batch: targetBatch,
              qty: Math.min(targetBatch.quantity, Math.max(1, item.qty)),
              freeQty: 0,
              sellingPrice: item.sellingPrice || targetBatch.sellingPrice || targetBatch.mrp,
              itemDiscountPercent: item.itemDiscountPercent || 0,
            });
          }
          addedCount += 1;
        }
      }
      return next;
    });

    const firstCust =
      activeCustomers.find((c) => c.id === mergeCustomerId) ||
      activeCustomers.find((c) => c.id === mergedPreviewSummary.invoices[0]?.customerId) ||
      null;
    if (firstCust) {
      setSelectedCustomer(firstCust);
    }

    setMergeModalOpen(false);
    setSelectedInvoiceIds([]);
    setSelectedGroomingIds([]);
    setSelectedConsultationIds([]);
    setActiveSalesTab('pos');
    setInfoMsg(
      skippedCount > 0
        ? `Loaded ${addedCount} item ${addedCount === 1 ? 'line' : 'lines'} into New Sales Invoice cart (${skippedCount} out-of-stock/expired ${skippedCount === 1 ? 'line' : 'lines'} skipped).`
        : `Loaded ${addedCount} item ${addedCount === 1 ? 'line' : 'lines'} from selected bills into New Sales Invoice cart.`
    );
    posSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const getInvoiceSourceLabel = (origin: SalesInvoiceOrigin): string =>
    origin === 'consultation'
      ? 'Consultation'
      : origin === 'grooming'
        ? 'Grooming'
        : origin === 'pet_store'
          ? 'Pet Store'
          : origin === 'combined'
            ? 'Combined'
            : 'Vet Pharmacy';

  const handleExportSingleInvoicePDF = (inv: SalesInvoice) => {
    if (!shop) return;
    setErrorMsg('');
    downloadSalesInvoicePDF(inv, shop, 'CUSTOMER COPY');
    setInfoMsg(`Exported sales invoice ${inv.invoiceNumber} to PDF.`);
  };

  const handleExportGroomingPDF = (appt: PetGroomingAppointment) => {
    if (!shop) return;
    setErrorMsg('');
    downloadGroomingReceiptPDF(appt, shop);
    setInfoMsg(`Exported grooming receipt ${appt.bookingCode} to PDF.`);
  };

  const handleBatchExportSalesPDF = (mode: 'register' | 'archive') => {
    if (!shop) return;
    const targets =
      selectedVisibleInvoiceRows.length > 0
        ? selectedVisibleInvoiceRows
        : filteredSalesInvoiceRows;

    if (targets.length === 0) {
      setErrorMsg('No sales invoices match the current filter to export as PDF.');
      return;
    }

    setErrorMsg('');
    const filterName =
      selectedVisibleInvoiceRows.length > 0
        ? `Selected (${targets.length} ${targets.length === 1 ? 'invoice' : 'invoices'})`
        : historyFilter === 'vet_pharmacy'
          ? 'Vet Pharmacy Invoices'
          : historyFilter === 'pet_store'
            ? 'Pet Store Invoices'
            : historyFilter === 'grooming'
              ? 'Grooming Invoices'
              : historyFilter === 'consultation'
                ? 'Consultation Invoices'
                : 'All Sales Invoices';

    downloadSalesInvoicesBatchPDF(
      targets.map((row) => ({
        invoice: row.invoice,
        sourceLabel: getInvoiceSourceLabel(row.origin),
      })),
      shop,
      {
        mode,
        filterLabel: filterName,
        dateFrom: historyDateFrom || undefined,
        dateTo: historyDateTo || undefined,
      }
    );

    setInfoMsg(
      mode === 'archive'
        ? `Exported ${targets.length} sales invoice${
            targets.length === 1 ? '' : 's'
          } to a digital archive PDF (summary + full tax invoices).`
        : `Exported sales invoice register PDF (${targets.length} invoice${
            targets.length === 1 ? '' : 's'
          }).`
    );
  };

  const unifiedBillTotals = useMemo(() => {
    let totalBilled = 0;
    let vetPharmacyTotal = 0;
    let petStoreTotal = 0;
    let groomingTotal = 0;
    let consultationTotal = 0;
    let pendingDue = 0;

    for (const row of filteredUnifiedBills) {
      if (row.kind === 'invoice') {
        const inv = row.invoice;
        if (inv.status !== 'returned') {
          totalBilled += inv.grandTotal;
          pendingDue += inv.balanceDue;
          if (row.origin === 'consultation') {
            consultationTotal += inv.grandTotal;
          } else if (row.origin === 'grooming') {
            groomingTotal += inv.grandTotal;
          } else if (row.origin === 'pet_store') {
            petStoreTotal += inv.grandTotal;
          } else if (row.origin === 'vet_pharmacy') {
            vetPharmacyTotal += inv.grandTotal;
          } else {
            // Combined invoice: split item totals accurately across Consultation, Grooming, Pet Store & Vet Pharmacy
            for (const it of inv.items) {
              if (isConsultationServiceItem(it)) {
                consultationTotal += it.totalAmount;
              } else if (isGroomingServiceItem(it)) {
                groomingTotal += it.totalAmount;
              } else {
                const prod = productByIdMap.get(it.productId);
                const isPet = prod
                  ? isAnyPetStoreProduct(prod)
                  : it.category === 'pet_accessories';
                if (isPet) {
                  petStoreTotal += it.totalAmount;
                } else {
                  vetPharmacyTotal += it.totalAmount;
                }
              }
            }
          }
        }
      } else if (row.kind === 'grooming') {
        const g = row.grooming;
        totalBilled += g.totalAmount;
        groomingTotal += g.totalAmount;
        if (g.paymentStatus === 'pending') {
          pendingDue += g.totalAmount;
        }
      } else {
        const c = row.consultation;
        totalBilled += c.consultationFee;
        consultationTotal += c.consultationFee;
        if (c.paymentStatus === 'pending') {
          pendingDue += c.consultationFee;
        }
      }
    }

    return {
      totalBilled: round2(totalBilled),
      vetPharmacyTotal: round2(vetPharmacyTotal),
      petStoreTotal: round2(petStoreTotal),
      groomingTotal: round2(groomingTotal),
      consultationTotal: round2(consultationTotal),
      pendingDue: round2(pendingDue),
    };
  }, [filteredUnifiedBills, productByIdMap]);

  const handleMarkGroomingPaid = async (appt: PetGroomingAppointment) => {
    if (!shop || !operator || markingGroomingId) return;
    setMarkingGroomingId(appt.id);
    setErrorMsg('');
    try {
      await updatePetGroomingSession(shop, operator, appt, {
        paymentStatus: 'paid',
        paymentMode: appt.paymentMode === 'Credit' ? 'UPI' : appt.paymentMode,
      });
      setInfoMsg(
        `Grooming bill ${appt.bookingCode} (${appt.petName}) marked as Paid (${formatCurrency(
          appt.totalAmount
        )}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update grooming bill payment.'
      );
    } finally {
      setMarkingGroomingId(null);
    }
  };

  const handleMarkConsultationPaid = async (c: VetConsultation) => {
    if (!shop || !operator || markingConsultationId) return;
    setMarkingConsultationId(c.id);
    setErrorMsg('');
    try {
      await updateVetConsultationSession(shop, operator, c, {
        paymentStatus: 'paid',
        paymentMode: c.paymentMode === 'Credit' ? 'UPI' : c.paymentMode,
      });
      setInfoMsg(
        `Consultation bill ${c.consultationCode} (${c.customerName}) marked as Paid (${formatCurrency(
          c.consultationFee
        )}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update consultation fee payment.'
      );
    } finally {
      setMarkingConsultationId(null);
    }
  };

  const totalCartUnits = useMemo(
    () => cart.reduce((sum, line) => sum + line.qty + line.freeQty, 0),
    [cart]
  );

  const matchingConsultationBookings = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return consultations
      .filter((c) => c.status !== 'cancelled' && c.paymentStatus !== 'paid')
      .filter((c) => {
        if (!q) return true;
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.consultationCode.toLowerCase().includes(q) ||
          c.animalCategory.toLowerCase().includes(q) ||
          c.doctorName.toLowerCase().includes(q) ||
          (c.customerMobile && c.customerMobile.includes(q))
        );
      })
      .sort((a, b) => (b.scheduledDate || '').localeCompare(a.scheduledDate || ''))
      .slice(0, 8);
  }, [consultations, productQuery]);

  const matchingConsultPresets = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return clinicFeePresets;
    return clinicFeePresets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.nameTe && p.nameTe.toLowerCase().includes(q)) ||
        p.subtitle.toLowerCase().includes(q) ||
        (p.subtitleTe && p.subtitleTe.toLowerCase().includes(q)) ||
        p.code.toLowerCase().includes(q)
    );
  }, [productQuery, clinicFeePresets]);

  const matchingGroomingBookings = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return petGroomings
      .filter((g) => g.status !== 'cancelled' && g.paymentStatus !== 'paid')
      .filter((g) => {
        if (!q) return true;
        return (
          g.petName.toLowerCase().includes(q) ||
          g.customerName.toLowerCase().includes(q) ||
          g.bookingCode.toLowerCase().includes(q) ||
          g.petBreed.toLowerCase().includes(q) ||
          (g.customerMobile && g.customerMobile.includes(q))
        );
      })
      .sort((a, b) => (b.scheduledDate || '').localeCompare(a.scheduledDate || ''))
      .slice(0, 8);
  }, [petGroomings, productQuery]);

  const matchingGroomingPresets = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return POS_GROOMING_PACKAGES;
    return POS_GROOMING_PACKAGES.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
    );
  }, [productQuery]);

  const salesNavItems: {
    id: PrimarySalesTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
    activeCls: string;
    idleIcon: string;
  }[] = [
    ...(canCreateSales
      ? [
          {
            id: 'pos' as const,
            label: lang === 'te' ? 'POS బిల్లింగ్' : 'POS Billing',
            count: totalCartUnits > 0 ? totalCartUnits : undefined,
            icon: ShoppingCart,
            activeCls: 'bg-emerald-600 text-white shadow-xs',
            idleIcon: 'text-emerald-700',
          },
          {
            id: 'invoices' as const,
            label: lang === 'te' ? 'బిల్లులు' : 'Invoices',
            count: billHistoryCounts.all,
            icon: History,
            activeCls: 'bg-sky-600 text-white shadow-xs',
            idleIcon: 'text-sky-700',
          },
        ]
      : []),
    ...(canManageCustomers
      ? [
          {
            id: 'customers' as const,
            label: t(lang, 'navCustomers'),
            count: activeCustomers.length,
            icon: Users,
            activeCls: 'bg-indigo-600 text-white shadow-xs',
            idleIcon: 'text-indigo-700',
          },
        ]
      : []),
  ];

  const hasActiveSearch = productQuery.trim().length > 0;
  const collectedTotal = round2(
    Math.max(0, unifiedBillTotals.totalBilled - unifiedBillTotals.pendingDue)
  );

  const renderConsultationRows = () => (
    <>
      {matchingConsultationBookings.map((c) => {
        const svcKey = `svc_con_${c.id}`;
        const inCartQty = cartQtyByBatchId[svcKey] || 0;
        return (
          <div
            key={`con_${c.id}`}
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
              inCartQty > 0 ? 'bg-teal-50/60' : 'hover:bg-slate-50/90'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-slate-900 truncate">
                  {c.customerName} ({c.animalCategory})
                </span>
                {c.paymentStatus === 'pending' && (
                  <span className="text-[11px] font-semibold shrink-0 text-amber-700">
                    Pending
                  </span>
                )}
                {inCartQty > 0 && (
                  <span className="text-[11px] font-bold text-teal-700 font-mono-num shrink-0">
                    ×{inCartQty}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-mono-num truncate">
                {c.consultationCode} · Dr. {c.doctorName} · {c.scheduledDate}
                {c.customerMobile ? ` · ${c.customerMobile}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-num tabular-nums font-bold text-slate-900">
                {formatCurrency(c.consultationFee)}
              </span>
              <button
                type="button"
                onClick={() =>
                  addServiceToCart({
                    id: `con_${c.id}`,
                    name: `Vet Consultation (${c.animalCategory} · ${c.consultationCode})`,
                    fee: c.consultationFee,
                    code: c.consultationCode,
                    kind: 'vet_consultation',
                    customerId: c.customerId,
                    customerName: c.customerName,
                    customerMobile: c.customerMobile,
                    customerVillage: c.villageTown,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>
        );
      })}
      {matchingConsultPresets.map((preset) => {
        const svcKey = `svc_${preset.id}`;
        const inCartQty = cartQtyByBatchId[svcKey] || 0;
        return (
          <div
            key={`cpreset_${preset.id}`}
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
              inCartQty > 0 ? 'bg-teal-50/50' : 'hover:bg-slate-50/90'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-slate-900 truncate">
                  {getClinicFeePresetDisplayName(preset, lang)}
                </span>
                {inCartQty > 0 && (
                  <span className="text-[11px] font-bold text-teal-700 font-mono-num shrink-0">
                    ×{inCartQty}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {getClinicFeePresetDisplaySubtitle(preset, lang)} · {preset.code} · GST 0%
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-num tabular-nums font-bold text-slate-900">
                {formatCurrency(preset.fee)}
              </span>
              <button
                type="button"
                onClick={() =>
                  addServiceToCart({
                    id: preset.id,
                    name: preset.name,
                    fee: preset.fee,
                    code: preset.code,
                    kind: 'vet_consultation',
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'te' ? 'జోడించు' : 'Add'}
              </button>
            </div>
          </div>
        );
      })}
    </>
  );

  const renderGroomingRows = () => (
    <>
      {matchingGroomingBookings.map((g) => {
        const svcKey = `svc_grm_${g.id}`;
        const inCartQty = cartQtyByBatchId[svcKey] || 0;
        return (
          <div
            key={`grm_${g.id}`}
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
              inCartQty > 0 ? 'bg-rose-50/60' : 'hover:bg-slate-50/90'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-slate-900 truncate">
                  {g.petName} ({g.customerName})
                </span>
                {g.paymentStatus === 'pending' && (
                  <span className="text-[11px] font-semibold shrink-0 text-amber-700">
                    Pending
                  </span>
                )}
                {inCartQty > 0 && (
                  <span className="text-[11px] font-bold text-rose-700 font-mono-num shrink-0">
                    ×{inCartQty}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-mono-num truncate">
                {g.bookingCode} · {g.petSpecies} · {g.scheduledDate}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-num tabular-nums font-bold text-slate-900">
                {formatCurrency(g.totalAmount)}
              </span>
              <button
                type="button"
                onClick={() =>
                  addServiceToCart({
                    id: `grm_${g.id}`,
                    name: `Grooming (${g.petName} · ${g.bookingCode})`,
                    fee: g.totalAmount,
                    code: g.bookingCode,
                    kind: 'pet_grooming',
                    customerId: g.customerId,
                    customerName: g.customerName,
                    customerMobile: g.customerMobile,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>
        );
      })}
      {matchingGroomingPresets.map((pkg) => {
        const svcKey = `svc_${pkg.id}`;
        const inCartQty = cartQtyByBatchId[svcKey] || 0;
        return (
          <div
            key={`gpkg_${pkg.id}`}
            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
              inCartQty > 0 ? 'bg-rose-50/50' : 'hover:bg-slate-50/90'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-slate-900 truncate">{pkg.name}</span>
                {inCartQty > 0 && (
                  <span className="text-[11px] font-bold text-rose-700 font-mono-num shrink-0">
                    ×{inCartQty}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">{pkg.subtitle}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-num tabular-nums font-bold text-slate-900">
                {formatCurrency(pkg.fee)}
              </span>
              <button
                type="button"
                onClick={() =>
                  addServiceToCart({
                    id: pkg.id,
                    name: `Grooming: ${pkg.name}`,
                    fee: pkg.fee,
                    code: pkg.code,
                    kind: 'pet_grooming',
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>
        );
      })}
    </>
  );

  return (
    <section
      aria-label={t(lang, 'navBilling')}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Unified Header + Top-Right Stacked 3-Tab Card (matching Stock Inventory) */}
      <div className="px-4 sm:px-6 pt-4 pb-3.5 border-b border-slate-200 bg-white min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-baseline gap-x-2.5 gap-y-0.5 flex-wrap min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              {t(lang, 'navBilling')}
            </h1>
            {canCreateSales && (
              <span className="text-xs text-slate-500 font-mono-num tabular-nums">
                #{shop?.invoicePrefix}-{shop?.nextInvoiceSeq}
                {totalCartUnits > 0 && (
                  <>
                    {' · '}
                    <strong className="text-emerald-700">
                      {totalCartUnits} {lang === 'te' ? 'వస్తువులు' : 'items'} ·{' '}
                      {formatCurrency(calc.grandTotal)}
                    </strong>
                  </>
                )}
              </span>
            )}
          </div>

          {/* Unified 3-Tab Top-Right Control (single-row on mobile and desktop) */}
          <div
            role="tablist"
            aria-label={lang === 'te' ? 'అమ్మకాల విభాగాలు' : 'Sales workspace sections'}
            className="flex sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0 overflow-x-auto no-scrollbar max-w-full"
          >
            {salesNavItems.map((item) => {
              const Icon = item.icon;
              const active = effectiveSalesTab === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveSalesTab(item.id)}
                  className={`flex-1 sm:flex-none h-9 sm:h-8 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                        active ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified Flat Workspace Canvas */}
      <div className="bg-white">
        {/* Global Status Alerts */}
        {(errorMsg || infoMsg) && (
          <div className="px-4 sm:px-6 pt-3.5 space-y-2">
            {errorMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-2">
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
            {infoMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  {infoMsg}
                </span>
                <button
                  type="button"
                  onClick={() => setInfoMsg('')}
                  className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-TAB 1: POS BILLING ==================== */}
        {effectiveSalesTab === 'pos' && canCreateSales && (
          <div
            ref={posSectionRef}
            className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 items-start"
          >
            {/* LEFT 8 COLS: Customer + Catalog + Cart */}
            <div className="xl:col-span-8 divide-y divide-slate-200">
              {/* Band 1: Customer Selector */}
              <div className="px-4 sm:px-6 py-3.5 space-y-2.5">

                {selectedCustomer ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs sm:text-sm min-w-0">
                      <span className="font-semibold text-slate-900 truncate">
                        {selectedCustomer.name}
                      </span>
                      <span className="text-slate-500 font-mono-num">
                        {selectedCustomer.mobile}
                      </span>
                      {selectedCustomer.outstandingBalance > 0 && (
                        <span className="font-mono-num font-bold text-rose-600">
                          · Due {formatCurrency(selectedCustomer.outstandingBalance)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(null)}
                      className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 shrink-0 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={customerSearch}
                          onFocus={() => setCustomerSearchFocused(true)}
                          onBlur={() => window.setTimeout(() => setCustomerSearchFocused(false), 160)}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          placeholder={
                            lang === 'te'
                              ? 'కస్టమర్ పేరు లేదా మొబైల్ (ఐచ్ఛికం)...'
                              : 'Customer name or mobile (optional)...'
                          }
                          className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15 focus:border-emerald-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddCustomerModal(true)}
                        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" />
                        <span className="sm:hidden">{lang === 'te' ? 'కొత్త' : 'New'}</span>
                        <span className="hidden sm:inline">{t(lang, 'addCustomer')}</span>
                      </button>
                    </div>

                    {(customerSearchFocused || customerSearch.trim().length > 0) &&
                      filteredCustomers.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {filteredCustomers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setSelectedCustomer(c);
                                setCustomerSearch('');
                                setCustomerSearchFocused(false);
                              }}
                              className="px-2.5 py-1 text-xs bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 rounded-lg transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-slate-900">{c.name}</span>
                              <span className="text-slate-500 font-mono-num"> · {c.mobile}</span>
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </div>

              {/* Band 2: Clean Deduplicated Catalog Picker */}
              <div className="px-4 sm:px-6 py-3.5 space-y-2.5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'all', label: lang === 'te' ? 'అన్నీ' : 'All', icon: null },
                      { id: 'medicines', label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy', icon: null },
                      {
                        id: 'pet_store',
                        label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                        icon: null,
                      },
                      {
                        id: 'vet_consultation',
                        label: lang === 'te' ? 'కన్సల్టేషన్' : 'Consultation',
                        icon: Stethoscope,
                      },
                      {
                        id: 'pet_grooming',
                        label: lang === 'te' ? 'గ్రూమింగ్' : 'Grooming',
                        icon: Scissors,
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      catalogFilter === item.id ||
                      ((catalogFilter === 'pet_foods' || catalogFilter === 'pet_accessories') &&
                        item.id === 'pet_store');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCatalogFilter(item.id)}
                        className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] sm:min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      onKeyDown={handleProductKeyDown}
                      aria-label={
                        catalogFilter === 'vet_consultation'
                          ? 'Search consultation bookings or fee types'
                          : catalogFilter === 'pet_grooming'
                            ? 'Search grooming bookings or packages'
                            : t(lang, 'searchProductBarcode')
                      }
                      placeholder={
                        catalogFilter === 'vet_consultation'
                          ? 'Search consultation bookings or fee types...'
                          : catalogFilter === 'pet_grooming'
                            ? 'Search grooming bookings or packages...'
                            : t(lang, 'searchProductBarcode')
                      }
                      className="w-full h-9 pl-9 pr-8 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15 focus:border-emerald-600"
                    />
                    {productQuery && (
                      <button
                        type="button"
                        onClick={() => setProductQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {onOpenInventory &&
                    catalogFilter !== 'vet_consultation' &&
                    catalogFilter !== 'pet_grooming' && (
                      <div
                        role="group"
                        aria-label={
                          lang === 'te' ? 'స్టాక్ స్కాన్ & లేబుల్ సాధనాలు' : 'Stock scan and label tools'
                        }
                        className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenInventory({
                              tab: 'scan',
                              search: productQuery.trim() || undefined,
                            })
                          }
                          title={
                            lang === 'te'
                              ? 'స్టాక్ ఇన్వెంటరీలో బార్‌కోడ్/QR స్కాన్‌కు వెళ్ళండి'
                              : 'Open Scan in Stock Inventory'
                          }
                          className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-teal-800 bg-white hover:bg-teal-50 rounded-md shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <ScanLine className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                          <span>{lang === 'te' ? 'స్కాన్' : 'Scan'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenInventory({
                              tab: 'label',
                              search: productQuery.trim() || undefined,
                            })
                          }
                          title={
                            lang === 'te'
                              ? 'స్టాక్ ఇన్వెంటరీలో లేబుల్ తయారీకి వెళ్ళండి'
                              : 'Open Label in Stock Inventory'
                          }
                          className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-900 hover:text-white rounded-md shadow-2xs transition-colors whitespace-nowrap cursor-pointer group"
                        >
                          <Barcode className="w-3.5 h-3.5 text-slate-700 group-hover:text-white shrink-0 transition-colors" />
                          <span>{lang === 'te' ? 'లేబుల్' : 'Label'}</span>
                        </button>
                      </div>
                    )}
                </div>

                {/* Unified Catalog List (Pharmacy, Pet Store, Consultation Fee, Grooming Fee) */}
                <div className="max-h-56 overflow-y-auto border border-slate-200/80 rounded-xl divide-y divide-slate-100">
                  {catalogFilter === 'vet_consultation' ? (
                    matchingConsultationBookings.length === 0 &&
                    matchingConsultPresets.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No matching consultation fees or bookings.
                      </div>
                    ) : (
                      renderConsultationRows()
                    )
                  ) : catalogFilter === 'pet_grooming' ? (
                    matchingGroomingBookings.length === 0 &&
                    matchingGroomingPresets.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No matching grooming bookings or packages.
                      </div>
                    ) : (
                      renderGroomingRows()
                    )
                  ) : (
                    <>
                      {matchingBatches.map((b) => {
                        const expired = isBatchExpired(b.expiryDate);
                        const daysLeft = daysUntilExpiry(b.expiryDate);
                        const catColor = CATEGORY_COLOR_MAP[b.category]?.text || 'text-slate-600';
                        const inCartQty = cartQtyByBatchId[b.id] || 0;
                        return (
                          <div
                            key={b.id}
                            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                              expired
                                ? 'bg-rose-50/70'
                                : inCartQty > 0
                                  ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                                  : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-slate-900 truncate">
                                  {b.productName}
                                </span>
                                <span className={`text-[11px] font-medium shrink-0 ${catColor}`}>
                                  {categoryLabel(b.category)}
                                </span>
                                {inCartQty > 0 && (
                                  <span className="text-[11px] font-bold text-emerald-700 font-mono-num shrink-0">
                                    ×{inCartQty}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 font-mono-num truncate">
                                {b.batchNumber} · Stock {b.quantity} · Exp {b.expiryDate}
                                {expired && (
                                  <span className="text-rose-700 font-semibold"> — Expired</span>
                                )}
                                {!expired && daysLeft <= 90 && (
                                  <span className="text-amber-700 font-semibold">
                                    {' '}
                                    · {daysLeft}d
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono-num tabular-nums font-bold text-slate-900">
                                {formatCurrency(b.sellingPrice)}
                              </span>
                              <button
                                type="button"
                                disabled={expired}
                                onClick={() => addBatchToCart(b)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-rose-300 disabled:cursor-not-allowed rounded-lg cursor-pointer transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                {expired ? 'Blocked' : 'Add'}
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* In All view, surface matching consultations & grooming ONLY when actively searching */}
                      {catalogFilter === 'all' && hasActiveSearch && renderConsultationRows()}
                      {catalogFilter === 'all' && hasActiveSearch && renderGroomingRows()}

                      {matchingBatches.length === 0 &&
                        (!hasActiveSearch ||
                          catalogFilter !== 'all' ||
                          (matchingConsultationBookings.length === 0 &&
                            matchingConsultPresets.length === 0 &&
                            matchingGroomingBookings.length === 0 &&
                            matchingGroomingPresets.length === 0)) && (
                          <div className="p-4 text-xs text-slate-500 text-center">
                            No matching items in stock.
                          </div>
                        )}
                    </>
                  )}
                </div>
              </div>

              {/* Band 3: Responsive Bill Items (zero horizontal scroll on mobile) */}
              <div>
                <div className="px-4 sm:px-6 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    {lang === 'te' ? 'బిల్లు వస్తువులు' : 'Bill Items'}{' '}
                    <span className="font-mono-num text-emerald-700">({cart.length})</span>
                  </h2>
                  {cart.length > 0 && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShowLineExtras((v) => !v)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {showLineExtras ? 'Hide Free & Disc' : '+ Free / Disc'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCart([])}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="px-6 py-7 text-center space-y-1">
                    <p className="text-sm font-semibold text-slate-700">No items added yet</p>
                    <p className="text-xs text-slate-500">
                      Search and add items above or scan from Stock Inventory.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {cart.map((line, idx) => {
                      const calcLine = calc.items[idx];
                      return (
                        <div
                          key={line.batch.id}
                          className="px-4 sm:px-6 py-2.5 hover:bg-slate-50/60 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {line.batch.productName}
                              </p>
                              <p className="text-[11px] font-mono-num text-slate-500">
                                {line.isService
                                  ? `Service · ${line.batch.batchNumber} · GST ${line.batch.gstPercent}%`
                                  : `${line.batch.batchNumber} · GST ${line.batch.gstPercent}%`}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono-num tabular-nums text-xs sm:text-sm font-bold text-slate-900">
                                {formatCurrency(calcLine?.totalAmount || 0)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeCartRow(idx)}
                                className="p-1 text-slate-500 hover:text-rose-600 rounded cursor-pointer"
                                aria-label="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            {/* Qty Stepper */}
                            <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  line.qty <= 1
                                    ? removeCartRow(idx)
                                    : updateCartRow(idx, { qty: line.qty - 1 })
                                }
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={line.batch.quantity}
                                value={line.qty}
                                onChange={(e) =>
                                  updateCartRow(idx, {
                                    qty: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                aria-label="Quantity"
                                className="w-10 py-1 text-center font-mono-num tabular-nums text-xs font-semibold focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={line.qty + line.freeQty >= line.batch.quantity}
                                onClick={() => updateCartRow(idx, { qty: line.qty + 1 })}
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            {/* Editable Rate */}
                            <label className="inline-flex items-center gap-1 text-slate-500">
                              <span>₹</span>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={line.sellingPrice}
                                onChange={(e) =>
                                  updateCartRow(idx, {
                                    sellingPrice: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label="Rate"
                                className="w-20 px-2 py-1 text-right font-mono-num tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                              />
                            </label>

                            {showLineExtras && (
                              <>
                                <label className="inline-flex items-center gap-1 text-slate-500">
                                  <span>Free</span>
                                  <input
                                    type="number"
                                    min={0}
                                    value={line.freeQty}
                                    onChange={(e) =>
                                      updateCartRow(idx, {
                                        freeQty: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-12 px-1.5 py-1 text-right font-mono-num tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1 text-slate-500">
                                  <span>Disc %</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.5"
                                    value={line.itemDiscountPercent}
                                    onChange={(e) =>
                                      updateCartRow(idx, {
                                        itemDiscountPercent: Math.min(
                                          100,
                                          Math.max(0, Number(e.target.value) || 0)
                                        ),
                                      })
                                    }
                                    className="w-14 px-1.5 py-1 text-right font-mono-num tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg"
                                  />
                                </label>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT 4 COLS: Streamlined Checkout Rail */}
            <div className="xl:col-span-4 px-4 sm:px-6 py-4 bg-slate-50/40 space-y-4 xl:sticky xl:top-0">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <p className="text-xs font-semibold text-slate-600">{t(lang, 'grandTotal')}</p>
                  <p className="text-xs text-slate-600 font-mono-num tabular-nums">
                    {totalCartUnits} {totalCartUnits === 1 ? 'item' : 'items'}
                  </p>
                </div>
                <span className="font-mono-num tabular-nums text-2xl font-bold tracking-tight text-slate-900">
                  {formatCurrency(calc.grandTotal)}
                </span>
              </div>

              {/* 3-Line Bill Breakdown */}
              <div className="space-y-1.5 text-xs font-mono-num tabular-nums border-b border-slate-200/80 pb-3">
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">{t(lang, 'subtotal')}</span>
                  <span>{formatCurrency(calc.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <label className="inline-flex items-center gap-1.5 font-sans">
                    <span>Discount</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={billDiscountPercent}
                      onChange={(e) =>
                        setBillDiscountPercent(
                          Math.min(100, Math.max(0, Number(e.target.value) || 0))
                        )
                      }
                      aria-label="Bill discount percent"
                      className="w-12 px-1.5 py-0.5 text-xs font-mono-num border border-slate-200 rounded text-right bg-white focus:outline-none focus:border-emerald-500"
                    />
                    <span className="text-slate-600">%</span>
                  </label>
                  <span className="text-emerald-700">
                    − {formatCurrency(calc.itemDiscountsTotal + calc.billDiscountAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span className="font-sans">GST (CGST + SGST)</span>
                  <span>{formatCurrency(calc.totalCgst + calc.totalSgst)}</span>
                </div>
              </div>

              {/* Payment Mode Selector */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'paymentMode')}
                </label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['Cash', 'UPI', 'Credit', 'Split'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setPaymentMode(mode);
                        if (mode === 'Split') {
                          const half = Math.floor(calc.grandTotal / 2);
                          setCashAmount(String(half));
                          setUpiAmount(String(round2(calc.grandTotal - half)));
                          setCreditAmount('0');
                        }
                      }}
                      className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        paymentMode === mode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>

                {paymentMode === 'Split' && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Cash (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={cashAmount}
                          onChange={(e) => setCashAmount(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs font-mono-num tabular-nums bg-white border border-slate-200 rounded-lg text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          UPI (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={upiAmount}
                          onChange={(e) => setUpiAmount(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs font-mono-num tabular-nums bg-white border border-slate-200 rounded-lg text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Credit (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={creditAmount}
                          onChange={(e) => setCreditAmount(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs font-mono-num tabular-nums bg-white border border-slate-200 rounded-lg text-right"
                        />
                      </div>
                    </div>

                    {calc.grandTotal > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p
                          className={`text-[11px] font-semibold font-mono-num tabular-nums ${
                            Math.abs(splitRemaining) <= 0.01
                              ? 'text-emerald-700'
                              : splitRemaining > 0
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {Math.abs(splitRemaining) <= 0.01
                            ? `Balanced (${formatCurrency(splitAllocated)})`
                            : splitRemaining > 0
                              ? `Left: ${formatCurrency(splitRemaining)}`
                              : `Over: ${formatCurrency(Math.abs(splitRemaining))}`}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => {
                              const half = Math.floor(calc.grandTotal / 2);
                              setCashAmount(String(half));
                              setUpiAmount(String(round2(calc.grandTotal - half)));
                              setCreditAmount('0');
                            }}
                            className="text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                          >
                            50/50
                          </button>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextUpi = round2(Math.max(0, calc.grandTotal - (Number(cashAmount) || 0) - (Number(creditAmount) || 0)));
                              setUpiAmount(String(nextUpi));
                            }}
                            className="text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                          >
                            Rest UPI
                          </button>
                          {selectedCustomer && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCredit = round2(Math.max(0, calc.grandTotal - (Number(cashAmount) || 0) - (Number(upiAmount) || 0)));
                                  setCreditAmount(String(nextCredit));
                                }}
                                className="text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                              >
                                Rest Due
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(paymentMode === 'Credit' || (paymentMode === 'Split' && effectiveCredit > 0)) &&
                  !selectedCustomer && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Select or add a customer above to bill on Credit.
                    </p>
                  )}

                {effectiveBalance > 0 && (
                  <div className="flex justify-between pt-2 border-t border-slate-200/80 text-xs">
                    <span className="text-slate-500">{t(lang, 'balanceDue')}</span>
                    <span className="font-mono-num tabular-nums font-bold text-rose-600">
                      {formatCurrency(effectiveBalance)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={saving || cart.length === 0}
                  onClick={() => handleCompleteSale()}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>
                    {saving
                      ? lang === 'te'
                        ? 'సేవ్ అవుతోంది...'
                        : 'Saving Invoice...'
                      : `${t(lang, 'completeSale')} · ${paymentMode}`}
                  </span>
                </button>
                {cart.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleCompleteSale('Cash')}
                      className="h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <span>{lang === 'te' ? '1-ట్యాప్ నగదు' : '1-Tap Cash'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleCompleteSale('UPI')}
                      className="h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <span>{lang === 'te' ? '1-ట్యాప్ UPI' : '1-Tap UPI'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 2: INVOICES ==================== */}
        {effectiveSalesTab === 'invoices' && canCreateSales && (
          <div ref={billsSectionRef}>
            {/* Concise Inline Revenue Strip (no repeated category labels) */}
            <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num tabular-nums text-slate-600">
              <span>
                <strong className="text-slate-900">{filteredUnifiedBills.length}</strong>{' '}
                <span className="font-sans text-slate-500">
                  {lang === 'te' ? 'బిల్లులు' : 'bills'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span>
                <span className="font-sans text-slate-600">
                  {lang === 'te' ? 'మొత్తం' : 'Total'}:{' '}
                </span>
                <strong className="text-slate-900">
                  {formatCurrency(unifiedBillTotals.totalBilled)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span>
                <span className="font-sans text-slate-600">
                  {lang === 'te' ? 'వసూలు' : 'Collected'}:{' '}
                </span>
                <strong className="text-emerald-700">{formatCurrency(collectedTotal)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span>
                <span className="font-sans text-slate-500">
                  {lang === 'te' ? 'బాకీ' : 'Due'}:{' '}
                </span>
                <strong
                  className={
                    unifiedBillTotals.pendingDue > 0 ? 'text-rose-700' : 'text-teal-700'
                  }
                >
                  {formatCurrency(unifiedBillTotals.pendingDue)}
                </strong>
              </span>
            </div>

            {/* Streamlined Filter, Date & Consolidated Export Bar */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
                  {(
                    [
                      {
                        id: 'all',
                        label: lang === 'te' ? 'అన్నీ' : 'All',
                        count: billHistoryCounts.all,
                      },
                      {
                        id: 'vet_pharmacy',
                        label: lang === 'te' ? 'ఫార్మసీ' : 'Pharmacy',
                        count: billHistoryCounts.vetPharmacy,
                      },
                      {
                        id: 'pet_store',
                        label: lang === 'te' ? 'పెట్ స్టోర్' : 'Pet Store',
                        count: billHistoryCounts.petStore,
                      },
                      {
                        id: 'grooming',
                        label: lang === 'te' ? 'గ్రూమింగ్' : 'Grooming',
                        count: billHistoryCounts.grooming,
                      },
                      {
                        id: 'consultation',
                        label: lang === 'te' ? 'కన్సల్టేషన్' : 'Consultation',
                        count: billHistoryCounts.consultation,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = historyFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setHistoryFilter(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] sm:min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`font-mono-num tabular-nums text-[11px] ${
                            active ? 'text-white/95' : 'text-slate-600'
                          }`}
                        >
                          ({tab.count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-64 shrink-0">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search bill #, customer, pet, item..."
                    className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15 focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                    <span>From</span>
                    <input
                      type="date"
                      value={historyDateFrom}
                      onChange={(e) => setHistoryDateFrom(e.target.value)}
                      className="px-2 py-1 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-800"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                    <span>To</span>
                    <input
                      type="date"
                      value={historyDateTo}
                      onChange={(e) => setHistoryDateTo(e.target.value)}
                      className="px-2 py-1 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-800"
                    />
                  </label>
                  {(historyDateFrom || historyDateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryDateFrom('');
                        setHistoryDateTo('');
                      }}
                      className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {totalSelectedBillsCount > 0 && (
                    <button
                      type="button"
                      onClick={handleOpenMergeModal}
                      title="Merge checked bills into one consolidated Sales Invoice"
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5 shrink-0" />
                      <span>Merge ({totalSelectedBillsCount})</span>
                    </button>
                  )}

                  {/* Single Consolidated Export Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((v) => !v)}
                      aria-expanded={exportMenuOpen}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{lang === 'te' ? 'ఎగుమతి' : 'Export'}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    </button>

                    {exportMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setExportMenuOpen(false)}
                        />
                        <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-30 space-y-1 text-xs">
                          <button
                            type="button"
                            disabled={filteredSalesInvoiceRows.length === 0}
                            onClick={() => {
                              setExportMenuOpen(false);
                              handleBatchExportSalesPDF('archive');
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-left font-medium text-slate-800 hover:bg-slate-50 rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            <span>Full Invoices PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={filteredSalesInvoiceRows.length === 0}
                            onClick={() => {
                              setExportMenuOpen(false);
                              handleBatchExportSalesPDF('register');
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-left font-medium text-slate-800 hover:bg-slate-50 rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>Register Summary PDF</span>
                          </button>
                          <div className="border-t border-slate-100 pt-1.5 mt-1 px-2 pb-1 space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-500">
                              Monthly GST Report
                            </p>
                            <input
                              type="month"
                              value={gstExportMonth}
                              onChange={(e) => {
                                if (e.target.value) setGstExportMonth(e.target.value);
                              }}
                              className="w-full px-2 py-1 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const rep = buildMonthlyGstReport({
                                  monthKey: gstExportMonth,
                                  sales,
                                  salesReturns,
                                  purchases: [],
                                  shop,
                                });
                                exportMonthlyGstSalesExcel(rep);
                                setInfoMsg(`Exported Monthly GST Sales Excel (${rep.monthLabel}).`);
                                setExportMenuOpen(false);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>GST Sales Excel</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Select All / Selection Strip */}
            {filteredUnifiedBills.length > 0 && (
              <div className="px-4 sm:px-6 py-2 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between gap-2 text-xs text-slate-600">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={allVisibleBillsSelected}
                    onChange={toggleSelectAllVisibleBills}
                    className="w-3.5 h-3.5 rounded border-slate-300 accent-indigo-600 cursor-pointer"
                  />
                  <span>
                    {allVisibleBillsSelected
                      ? 'All visible selected'
                      : `Select all (${filteredUnifiedBills.length})`}
                  </span>
                </label>
                {totalSelectedBillsCount > 0 && (
                  <span className="text-xs">
                    <strong className="font-mono-num tabular-nums text-indigo-700">
                      {totalSelectedBillsCount}
                    </strong>{' '}
                    selected ·{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInvoiceIds([]);
                        setSelectedGroomingIds([]);
                        setSelectedConsultationIds([]);
                      }}
                      className="font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </span>
                )}
              </div>
            )}

            {/* Responsive Divider-Separated Invoices List */}
            {filteredUnifiedBills.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500">
                No matching bills found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredUnifiedBills.map((row) => {
                  if (row.kind === 'invoice') {
                    const inv = row.invoice;
                    const isSelected = selectedInvoiceIdSet.has(inv.id);
                    const sourceLabel = getInvoiceSourceLabel(row.origin);
                    const sourceColor =
                      row.origin === 'consultation'
                        ? 'text-teal-700 font-semibold'
                        : row.origin === 'grooming'
                          ? 'text-rose-700 font-semibold'
                          : row.origin === 'pet_store'
                            ? 'text-amber-700 font-semibold'
                            : row.origin === 'combined'
                              ? 'text-indigo-700 font-semibold'
                              : 'text-emerald-700 font-semibold';

                    return (
                      <div
                        key={row.id}
                        className={`px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                          isSelected
                            ? 'bg-indigo-50/40 hover:bg-indigo-50/60'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectInvoice(inv.id)}
                            aria-label={`Select invoice ${inv.invoiceNumber}`}
                            className="mt-1 w-3.5 h-3.5 rounded border-slate-300 accent-indigo-600 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono-num tabular-nums font-bold text-slate-900 text-xs sm:text-sm">
                                {inv.invoiceNumber}
                              </span>
                              <span className="text-xs font-medium text-slate-800 truncate">
                                {inv.customerName}
                              </span>
                              {inv.customerMobile && (
                                <span className="text-[11px] font-mono-num text-slate-600">
                                  {inv.customerMobile}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 mt-0.5">
                              <span>{formatDateShort(inv.invoiceDate)}</span>
                              <span aria-hidden="true">·</span>
                              <span className={sourceColor}>{sourceLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span className={getPaymentModeTextClass(inv.paymentMode)}>
                                {inv.paymentMode}
                              </span>
                              <span aria-hidden="true">·</span>
                              {(() => {
                                const hasDue = inv.status !== 'returned' && inv.balanceDue > 0.009;
                                const isFullyUnpaid = hasDue && inv.balanceDue >= inv.grandTotal - 0.01;
                                if (inv.status === 'returned') {
                                  return (
                                    <span className="text-rose-600 font-semibold">
                                      {lang === 'te' ? 'రిటర్న్' : 'Returned'}
                                    </span>
                                  );
                                }
                                if (inv.status === 'partial_return') {
                                  return (
                                    <span className="text-amber-700 font-semibold">
                                      {lang === 'te' ? 'పాక్షిక రిటర్న్' : 'Partial Return'}
                                    </span>
                                  );
                                }
                                if (isFullyUnpaid) {
                                  return (
                                    <span className="invoice-badge-pulse-rose inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] font-semibold leading-none">
                                      <span className="invoice-dot-pulse w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
                                      {lang === 'te' ? 'చెల్లించలేదు' : 'Unpaid'}
                                    </span>
                                  );
                                }
                                if (hasDue) {
                                  return (
                                    <span className="invoice-badge-pulse-amber inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-semibold leading-none">
                                      <span className="invoice-dot-pulse w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                      {lang === 'te' ? 'పాక్షికం' : 'Partially Paid'}
                                    </span>
                                  );
                                }
                                return (
                                  <span className="text-emerald-700 font-medium">
                                    {lang === 'te' ? 'చెల్లించారు' : 'Paid'}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0 shrink-0">
                          <div className="text-left sm:text-right font-mono-num tabular-nums">
                            <p className="font-bold text-slate-900 text-sm">
                              {formatCurrency(inv.grandTotal)}
                            </p>
                            {inv.balanceDue > 0 && (
                              <p className="text-[11px] font-semibold text-rose-600">
                                Due {formatCurrency(inv.balanceDue)}
                              </p>
                            )}
                          </div>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleExportSingleInvoicePDF(inv)}
                              title={`Download ${inv.invoiceNumber} PDF`}
                              className="p-1.5 text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectInvoice
                                  ? onInspectInvoice(inv, { format: 'thermal', autoPrint: true })
                                  : onInvoiceCreated(inv)
                              }
                              title={`Print ${inv.invoiceNumber} as 80mm thermal receipt`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              80mm
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectInvoice
                                  ? onInspectInvoice(inv, { format: 'a4' })
                                  : onInvoiceCreated(inv)
                              }
                              title={`View or print ${inv.invoiceNumber} (A4)`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (row.kind === 'grooming') {
                    const g = row.grooming;
                    const isGroomSelected = selectedGroomingIdSet.has(g.id);
                    const dueAmt = g.paymentStatus === 'pending' ? g.totalAmount : 0;
                    return (
                      <div
                        key={row.id}
                        className={`px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                          isGroomSelected
                            ? 'bg-indigo-50/40 hover:bg-indigo-50/60'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isGroomSelected}
                            onChange={() => toggleSelectGrooming(g.id)}
                            aria-label={`Select grooming bill ${g.bookingCode}`}
                            className="mt-1 w-3.5 h-3.5 rounded border-slate-300 accent-indigo-600 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono-num tabular-nums font-bold text-slate-900 text-xs sm:text-sm">
                                {g.bookingCode}
                              </span>
                              <span className="text-xs font-medium text-slate-800 truncate">
                                {g.customerName}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {g.petName} ({g.petSpecies})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 mt-0.5">
                              <span>{formatDateShort(g.scheduledDate)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-rose-700">Grooming</span>
                              <span aria-hidden="true">·</span>
                              <span className={getPaymentModeTextClass(g.paymentMode)}>
                                {g.paymentMode}
                              </span>
                              <span aria-hidden="true">·</span>
                              {g.paymentStatus === 'paid' ? (
                                <span className="text-emerald-700 font-medium">
                                  {lang === 'te' ? 'చెల్లించారు' : 'Paid'}
                                </span>
                              ) : (
                                <span className="invoice-badge-pulse-amber inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-semibold leading-none">
                                  <span className="invoice-dot-pulse w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                  {lang === 'te' ? 'పెండింగ్' : 'Pending'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0 shrink-0">
                          <div className="text-left sm:text-right font-mono-num tabular-nums">
                            <p className="font-bold text-slate-900 text-sm">
                              {formatCurrency(g.totalAmount)}
                            </p>
                            {dueAmt > 0 && (
                              <p className="text-[11px] font-semibold text-rose-600">
                                Due {formatCurrency(dueAmt)}
                              </p>
                            )}
                          </div>
                          <div className="inline-flex items-center gap-1.5">
                            {g.paymentStatus === 'pending' && (
                              <button
                                type="button"
                                disabled={markingGroomingId === g.id}
                                onClick={() => handleMarkGroomingPaid(g)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Paid
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleExportGroomingPDF(g)}
                              title={`Download ${g.bookingCode} PDF`}
                              className="p-1.5 text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveGroomingReceipt(g)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              Receipt
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const c = row.consultation;
                  const isConsultSelected = selectedConsultationIdSet.has(c.id);
                  const consultDueAmt = c.paymentStatus === 'pending' ? c.consultationFee : 0;
                  const consultChannelLabel =
                    c.channel === 'in_clinic'
                      ? 'In-Clinic'
                      : c.channel === 'farm_visit'
                        ? 'Farm Visit'
                        : c.channel === 'audio'
                          ? 'Audio Call'
                          : 'Video Call';
                  return (
                    <div
                      key={row.id}
                      className={`px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                        isConsultSelected
                          ? 'bg-indigo-50/40 hover:bg-indigo-50/60'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isConsultSelected}
                          onChange={() => toggleSelectConsultation(c.id)}
                          aria-label={`Select consultation bill ${c.consultationCode}`}
                          className="mt-1 w-3.5 h-3.5 rounded border-slate-300 accent-indigo-600 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono-num tabular-nums font-bold text-slate-900 text-xs sm:text-sm">
                              {c.consultationCode}
                            </span>
                            <span className="text-xs font-medium text-slate-800 truncate">
                              {c.customerName}
                            </span>
                            {c.customerMobile && (
                              <span className="text-[11px] font-mono-num text-slate-600">
                                {c.customerMobile}
                              </span>
                            )}
                            {c.animalCategory && (
                              <span className="text-[11px] text-slate-500">
                                {c.animalCategory}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 mt-0.5">
                            <span>{formatDateShort(c.scheduledDate)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-teal-700">Consultation</span>
                            <span aria-hidden="true">·</span>
                            <span>{consultChannelLabel}</span>
                            {c.doctorName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{c.doctorName}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className={getPaymentModeTextClass(c.paymentMode)}>
                              {c.paymentMode}
                            </span>
                            <span aria-hidden="true">·</span>
                            {c.paymentStatus === 'paid' ? (
                              <span className="text-emerald-700 font-medium">
                                {lang === 'te' ? 'చెల్లించారు' : 'Paid'}
                              </span>
                            ) : (
                              <span className="invoice-badge-pulse-amber inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-semibold leading-none">
                                <span className="invoice-dot-pulse w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                {lang === 'te' ? 'పెండింగ్' : 'Pending'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0 shrink-0">
                        <div className="text-left sm:text-right font-mono-num tabular-nums">
                          <p className="font-bold text-slate-900 text-sm">
                            {formatCurrency(c.consultationFee)}
                          </p>
                          {consultDueAmt > 0 && (
                            <p className="text-[11px] font-semibold text-rose-600">
                              Due {formatCurrency(consultDueAmt)}
                            </p>
                          )}
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          {c.paymentStatus === 'pending' && (
                            <button
                              type="button"
                              disabled={markingConsultationId === c.id}
                              onClick={() => handleMarkConsultationPaid(c)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveConsultationReceipt(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-TAB 3: CUSTOMERS ==================== */}
        {effectiveSalesTab === 'customers' && canManageCustomers && (
          <div className="p-4 sm:p-6">
            <CustomersView
              embedded
              onInspectInvoice={onInspectInvoice || onInvoiceCreated}
            />
          </div>
        )}
      </div>

      {/* Merge Selected Sales & Pet Store Bills into New Sales Invoice Modal */}
      {mergeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Merge Sales Invoices into New Sales Invoice"
          onClick={(e) => {
            if (e.target === e.currentTarget && !mergingBills) setMergeModalOpen(false);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 text-slate-900 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <GitMerge className="w-5 h-5 text-emerald-700" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {lang === 'te'
                      ? 'బిల్లులను కొత్త సేల్స్ ఇన్‌వాయిస్‌గా విలీనం చేయండి'
                      : 'Merge Bills into New Sales Invoice'}
                  </h3>
                  <p className="text-[11px] text-emerald-900 font-mono-num">
                    Next Invoice #{shop?.invoicePrefix}-{shop?.nextInvoiceSeq} · {totalSelectedBillsCount} {totalSelectedBillsCount === 1 ? 'bill' : 'bills'} · {mergedPreviewSummary.totalLineItems} item {mergedPreviewSummary.totalLineItems === 1 ? 'line' : 'lines'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={mergingBills}
                onClick={() => setMergeModalOpen(false)}
                className="p-2 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100 text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">Selected Bills to Merge</p>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/60">
                  {mergedPreviewSummary.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="px-3 py-2 flex items-center justify-between text-xs gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-slate-900">
                          {inv.invoiceNumber}
                        </span>
                        <span className="text-slate-500"> · {inv.customerName}</span>
                        <span className="text-slate-600"> ({inv.items.length} {inv.items.length === 1 ? 'item' : 'items'})</span>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                        {formatCurrency(inv.grandTotal)}
                      </span>
                    </div>
                  ))}
                  {mergedPreviewSummary.groomings.map((g) => (
                    <div
                      key={g.id}
                      className="px-3 py-2 flex items-center justify-between text-xs gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-amber-800">
                          {g.bookingCode}
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          · {g.customerName} (Grooming: {g.petName})
                        </span>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                        {formatCurrency(g.totalAmount)}
                      </span>
                    </div>
                  ))}
                  {mergedPreviewSummary.consultations.map((c) => (
                    <div
                      key={c.id}
                      className="px-3 py-2 flex items-center justify-between text-xs gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-teal-800">
                          {c.consultationCode}
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          · {c.customerName} (Consultation: {c.animalCategory})
                        </span>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                        {formatCurrency(c.consultationFee)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Customer for Merged Invoice
                  </label>
                  <select
                    value={mergeCustomerId}
                    onChange={(e) => setMergeCustomerId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">
                      Use bill customer (
                      {mergedPreviewSummary.invoices[0]?.customerName ||
                        mergedPreviewSummary.groomings[0]?.customerName ||
                        mergedPreviewSummary.consultations[0]?.customerName ||
                        'Walk-in'}
                      )
                    </option>
                    {activeCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.mobile})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={mergePaymentMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'Cash' | 'UPI' | 'Credit' | 'Split';
                      setMergePaymentMode(nextMode);
                      if (nextMode === 'Cash') {
                        setMergeCashAmount(String(mergedPreviewSummary.totalAmount));
                        setMergeUpiAmount('0');
                      } else if (nextMode === 'UPI') {
                        setMergeCashAmount('0');
                        setMergeUpiAmount(String(mergedPreviewSummary.totalAmount));
                      } else if (nextMode === 'Credit') {
                        setMergeCashAmount('0');
                        setMergeUpiAmount('0');
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Split">Split (Cash + UPI)</option>
                    <option value="Credit">Credit / Due</option>
                  </select>
                </div>
              </div>

              {mergePaymentMode === 'Split' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Cash Received (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={mergeCashAmount}
                      onChange={(e) => setMergeCashAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      UPI Received (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={mergeUpiAmount}
                      onChange={(e) => setMergeUpiAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-emerald-900">Combined Invoice Total</p>
                  <p className="text-[11px] text-emerald-700">
                    Stock will NOT be double-deducted for consolidated bills
                  </p>
                </div>
                <p className="font-mono-num text-xl font-bold text-emerald-800">
                  {formatCurrency(mergedPreviewSummary.totalAmount)}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={mergingBills}
                  onClick={handleConfirmCreateMergedInvoice}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <Printer className="w-4 h-4" />
                  {mergingBills ? 'Creating Merged Invoice...' : 'Create Merged Sales Invoice'}
                </button>
                {mergedPreviewSummary.invoices.length > 0 && (
                  <button
                    type="button"
                    disabled={mergingBills}
                    onClick={handleLoadSelectedBillsIntoPos}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl cursor-pointer"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    Load into POS Cart
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Pet Grooming Bill Receipt Modal */}
      {activeGroomingReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveGroomingReceipt(null);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-semibold text-rose-700">
                  Grooming Bill Slip
                </p>
                <h3 className="text-base font-bold text-slate-900">{shop?.shopName}</h3>
                {shop?.mobile && <p className="text-xs text-slate-500">{shop.mobile}</p>}
              </div>
              <div className="flex items-start gap-2">
                <div className="text-right font-mono-num text-xs">
                  <p className="font-bold text-slate-900">{activeGroomingReceipt.bookingCode}</p>
                  <p className="text-slate-500">
                    {activeGroomingReceipt.scheduledDate} {activeGroomingReceipt.scheduledTime}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveGroomingReceipt(null)}
                  className="p-1 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer no-print"
                  aria-label="Close receipt"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pet</span>
                <span className="font-semibold text-slate-900 text-right">
                  {activeGroomingReceipt.petName} ({activeGroomingReceipt.petSpecies}
                  {activeGroomingReceipt.petBreed ? ` · ${activeGroomingReceipt.petBreed}` : ''})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Owner</span>
                <span className="font-semibold text-slate-900 text-right">
                  {activeGroomingReceipt.customerName}
                  {activeGroomingReceipt.customerMobile
                    ? ` (${activeGroomingReceipt.customerMobile})`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Groomer</span>
                <span className="text-slate-800">{activeGroomingReceipt.groomerName}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <p className="text-[11px] font-semibold text-slate-500 mb-1">Services</p>
              <p className="text-slate-800">{activeGroomingReceipt.services.join(' · ')}</p>
              {activeGroomingReceipt.groomingNotes && (
                <p className="text-slate-500 mt-1.5 pt-1.5 border-t border-slate-200">
                  Notes: {activeGroomingReceipt.groomingNotes}
                </p>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1 text-xs font-mono-num tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Service Fee</span>
                <span>{formatCurrency(activeGroomingReceipt.serviceFee)}</span>
              </div>
              {activeGroomingReceipt.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>− {formatCurrency(activeGroomingReceipt.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1">
                <span>Total ({activeGroomingReceipt.paymentMode})</span>
                <span>
                  {formatCurrency(activeGroomingReceipt.totalAmount)} ·{' '}
                  {activeGroomingReceipt.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => setActiveGroomingReceipt(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleExportGroomingPDF(activeGroomingReceipt)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Save PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                Print Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Veterinary Consultation Fee Slip Modal */}
      {activeConsultationReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveConsultationReceipt(null);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-semibold text-teal-700">
                  Consultation Fee Slip
                </p>
                <h3 className="text-base font-bold text-slate-900">{shop?.shopName}</h3>
                {shop?.mobile && <p className="text-xs text-slate-500">{shop.mobile}</p>}
              </div>
              <div className="flex items-start gap-2">
                <div className="text-right font-mono-num text-xs">
                  <p className="font-bold text-slate-900">
                    {activeConsultationReceipt.consultationCode}
                  </p>
                  <p className="text-slate-500">
                    {activeConsultationReceipt.scheduledDate}{' '}
                    {activeConsultationReceipt.scheduledTime}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConsultationReceipt(null)}
                  className="p-1 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer no-print"
                  aria-label="Close consultation receipt"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Customer / Owner</span>
                <span className="font-semibold text-slate-900 text-right">
                  {activeConsultationReceipt.customerName}
                  {activeConsultationReceipt.customerMobile
                    ? ` (${activeConsultationReceipt.customerMobile})`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Animal / Patient</span>
                <span className="font-semibold text-slate-900 text-right">
                  {activeConsultationReceipt.animalCategory}
                  {activeConsultationReceipt.animalDetails
                    ? ` · ${activeConsultationReceipt.animalDetails}`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Mode & Channel</span>
                <span className="text-slate-800">
                  {activeConsultationReceipt.consultationMode === 'online'
                    ? 'Online'
                    : 'Offline'}{' '}
                  ·{' '}
                  {activeConsultationReceipt.channel === 'in_clinic'
                    ? 'In-Clinic'
                    : activeConsultationReceipt.channel === 'farm_visit'
                      ? 'Farm Visit'
                      : activeConsultationReceipt.channel === 'audio'
                        ? 'Audio Call'
                        : 'Video Call'}
                </span>
              </div>
              {activeConsultationReceipt.doctorName && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Veterinarian</span>
                  <span className="text-slate-800">{activeConsultationReceipt.doctorName}</span>
                </div>
              )}
              {activeConsultationReceipt.villageTown && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Village / Town</span>
                  <span className="text-slate-800">{activeConsultationReceipt.villageTown}</span>
                </div>
              )}
            </div>

            {(activeConsultationReceipt.symptoms || activeConsultationReceipt.diagnosis) && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                {activeConsultationReceipt.symptoms && (
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-500">Symptoms: </span>
                    {activeConsultationReceipt.symptoms}
                  </p>
                )}
                {activeConsultationReceipt.diagnosis && (
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-500">Diagnosis: </span>
                    {activeConsultationReceipt.diagnosis}
                  </p>
                )}
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 space-y-1 text-xs font-mono-num tabular-nums">
              <div className="flex justify-between text-sm font-bold text-slate-900">
                <span>Consultation Fee ({activeConsultationReceipt.paymentMode})</span>
                <span>
                  {formatCurrency(activeConsultationReceipt.consultationFee)} ·{' '}
                  {activeConsultationReceipt.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => setActiveConsultationReceipt(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                Print Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Add Customer Modal (shared with Customers tab) */}
      <CustomerFormModal
        open={showAddCustomerModal}
        initialName={/^\d+$/.test(customerSearch.trim()) ? '' : customerSearch.trim()}
        initialMobile={/^\d+$/.test(customerSearch.trim()) ? customerSearch.trim() : ''}
        onClose={() => setShowAddCustomerModal(false)}
        onSaved={(created, message) => {
          setSelectedCustomer(created);
          setCustomerSearch('');
          setErrorMsg('');
          setInfoMsg(message);
        }}
      />

      {/* Sticky Mobile Express Checkout Bar */}
      {effectiveSalesTab === 'pos' && canCreateSales && cart.length > 0 && (
        <div
          role="region"
          aria-label={lang === 'te' ? 'త్వరిత బిల్లింగ్' : 'Express checkout'}
          className="xl:hidden fixed bottom-[64px] inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 leading-none">
              {totalCartUnits} {totalCartUnits === 1 ? 'item' : 'items'}
              {paymentMode === 'Split' || paymentMode === 'Credit' ? ` · ${paymentMode}` : ''}
            </p>
            <p className="font-mono-num tabular-nums text-base font-bold text-slate-900 leading-tight mt-0.5 truncate">
              {formatCurrency(calc.grandTotal)}
            </p>
          </div>
          {paymentMode === 'Split' || paymentMode === 'Credit' ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleCompleteSale()}
              className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>{saving ? '...' : `${lang === 'te' ? 'బిల్' : 'Bill'} ${paymentMode}`}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleCompleteSale('Cash')}
                className="h-10 px-3.5 inline-flex items-center justify-center text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-45 whitespace-nowrap cursor-pointer transition-colors"
              >
                {lang === 'te' ? 'నగదు' : 'Cash'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleCompleteSale('UPI')}
                className="h-10 px-3.5 inline-flex items-center justify-center text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-45 whitespace-nowrap cursor-pointer transition-colors"
              >
                {saving ? '...' : lang === 'te' ? 'UPI బిల్' : 'UPI Bill'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
