import { InventoryBatch, PurchaseItemLine, SalesItemLine } from '../types';

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateSafeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

// =========================================================================
// Expiry Calculations
// =========================================================================
export function daysUntilExpiry(expiryDate: string): number {
  if (!expiryDate) return 9999;
  const exp = new Date(`${expiryDate.slice(0, 10)}T23:59:59`);
  if (Number.isNaN(exp.getTime())) return 9999;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((exp.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

export function isBatchExpired(expiryDate: string): boolean {
  return daysUntilExpiry(expiryDate) < 0;
}

export type ExpiryStatus = 'expired' | 'critical' | 'near' | 'valid';

export function getExpiryStatus(expiryDate: string): ExpiryStatus {
  const days = daysUntilExpiry(expiryDate);
  if (days < 0) return 'expired';
  if (days <= 30) return 'critical';
  if (days <= 90) return 'near';
  return 'valid';
}

// =========================================================================
// Purchase Invoice Calculations (15-column standard veterinary pharmacy)
// =========================================================================
export interface PurchaseLineInput {
  productId?: string;
  category?: PurchaseItemLine['category'];
  itemName: string;
  hsnCode: string;
  mfr: string;
  pack: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  mrp: number;
  purchaseRate: number;
  discountPercent: number;
  gstPercent: number;
}

export function calculatePurchaseLine(input: PurchaseLineInput): PurchaseItemLine {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const freeQty = Math.max(0, Number(input.freeQuantity) || 0);
  const rate = Math.max(0, Number(input.purchaseRate) || 0);
  const mrp = Math.max(0, Number(input.mrp) || 0);
  const discPct = Math.min(100, Math.max(0, Number(input.discountPercent) || 0));
  const gstPct = Math.min(28, Math.max(0, Number(input.gstPercent) || 0));

  const grossAmount = round2(qty * rate);
  const discountAmount = round2(grossAmount * (discPct / 100));
  const taxableValue = round2(grossAmount - discountAmount);
  const cgst = round2(taxableValue * (gstPct / 200));
  const sgst = round2(taxableValue * (gstPct / 200));
  const amount = round2(taxableValue + cgst + sgst);

  return {
    productId: input.productId,
    category: input.category,
    itemName: input.itemName.trim(),
    hsnCode: input.hsnCode.trim(),
    mfr: input.mfr.trim(),
    pack: input.pack.trim(),
    batchNumber: input.batchNumber.trim(),
    expiryDate: input.expiryDate,
    quantity: qty,
    freeQuantity: freeQty,
    mrp,
    purchaseRate: rate,
    discountPercent: discPct,
    gstPercent: gstPct,
    grossAmount,
    discountAmount,
    taxableValue,
    cgst,
    sgst,
    amount,
  };
}

export function calculatePurchaseTotals(lines: PurchaseItemLine[]) {
  const grossTotal = round2(lines.reduce((s, l) => s + l.grossAmount, 0));
  const totalDiscount = round2(lines.reduce((s, l) => s + l.discountAmount, 0));
  const taxableTotal = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
  const totalCgst = round2(lines.reduce((s, l) => s + l.cgst, 0));
  const totalSgst = round2(lines.reduce((s, l) => s + l.sgst, 0));
  const grandTotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  return { grossTotal, totalDiscount, taxableTotal, totalCgst, totalSgst, grandTotal };
}

// =========================================================================
// Sales Invoice & GST Calculation Engine (Zero Double-Discounting!)
// =========================================================================
export interface CartLineInput {
  batch: InventoryBatch;
  qty: number;
  freeQty: number;
  sellingPrice: number;
  itemDiscountPercent: number;
  /** True for non-inventory services (Vet Consultation, Pet Grooming) — skips batch stock deduction */
  isService?: boolean;
}

export interface CalculatedSaleSummary {
  items: SalesItemLine[];
  subtotal: number;
  itemDiscountsTotal: number;
  billDiscountPercent: number;
  billDiscountAmount: number;
  taxableTotal: number;
  totalCgst: number;
  totalSgst: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
  totalCogs: number;
}

/**
 * Correct Indian GST Tax Treatment:
 * 1. Line Gross = qty * sellingPrice (exclusive of GST or base taxable price).
 * 2. Item Discount = Line Gross * (itemDiscountPercent / 100).
 * 3. Net After Item Discount = Line Gross - Item Discount.
 * 4. Bill Discount Share = Net After Item Discount * (billDiscountPercent / 100).
 *    (Proportional distribution guarantees NO double discounting and accurate multi-slab GST!)
 * 5. Taxable Value = Net After Item Discount - Bill Discount Share.
 * 6. CGST = Taxable Value * (gstPercent / 200), SGST = Taxable Value * (gstPercent / 200).
 * 7. Line Total = Taxable Value + CGST + SGST.
 * 8. Batch COGS = (qty + freeQty) * batch.purchaseRate.
 */
export function calculateSalesInvoice(
  cartLines: CartLineInput[],
  billDiscountPercentInput: number
): CalculatedSaleSummary {
  const billDiscountPercent = Math.min(100, Math.max(0, Number(billDiscountPercentInput) || 0));

  let subtotal = 0;
  let itemDiscountsTotal = 0;
  let billDiscountAmount = 0;
  let taxableTotal = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalCogs = 0;

  const items: SalesItemLine[] = cartLines.map((line) => {
    const qty = Math.max(0, Number(line.qty) || 0);
    const freeQty = Math.max(0, Number(line.freeQty) || 0);
    const sellingPrice = Math.max(0, Number(line.sellingPrice) || 0);
    const itemDiscPct = Math.min(100, Math.max(0, Number(line.itemDiscountPercent) || 0));
    const gstPct = Math.min(28, Math.max(0, Number(line.batch.gstPercent) || 0));

    const lineGross = round2(qty * sellingPrice);
    const itemDiscountAmount = round2(lineGross * (itemDiscPct / 100));
    const afterItemDisc = round2(lineGross - itemDiscountAmount);
    const billDiscountShare = round2(afterItemDisc * (billDiscountPercent / 100));
    const taxableValue = round2(Math.max(0, afterItemDisc - billDiscountShare));
    const cgst = round2(taxableValue * (gstPct / 200));
    const sgst = round2(taxableValue * (gstPct / 200));
    const totalAmount = round2(taxableValue + cgst + sgst);
    const cogs = round2((qty + freeQty) * (Number(line.batch.purchaseRate) || 0));

    subtotal = round2(subtotal + lineGross);
    itemDiscountsTotal = round2(itemDiscountsTotal + itemDiscountAmount);
    billDiscountAmount = round2(billDiscountAmount + billDiscountShare);
    taxableTotal = round2(taxableTotal + taxableValue);
    totalCgst = round2(totalCgst + cgst);
    totalSgst = round2(totalSgst + sgst);
    totalCogs = round2(totalCogs + cogs);

    return {
      productId: line.batch.productId,
      batchId: line.batch.id,
      productName: line.batch.productName,
      category: line.batch.category,
      hsnCode: line.batch.hsnCode || '',
      batchNumber: line.batch.batchNumber,
      expiryDate: line.batch.expiryDate,
      qty,
      freeQty,
      mrp: line.batch.mrp,
      sellingPrice,
      purchaseRate: line.batch.purchaseRate,
      itemDiscountPercent: itemDiscPct,
      itemDiscountAmount,
      billDiscountShare,
      taxableValue,
      gstPercent: gstPct,
      cgst,
      sgst,
      totalAmount,
      cogs,
    };
  });

  const rawTotal = round2(taxableTotal + totalCgst + totalSgst);
  const grandTotal = Math.round(rawTotal);
  const roundOff = round2(grandTotal - rawTotal);

  return {
    items,
    subtotal,
    itemDiscountsTotal,
    billDiscountPercent,
    billDiscountAmount,
    taxableTotal,
    totalCgst,
    totalSgst,
    rawTotal,
    roundOff,
    grandTotal,
    totalCogs,
  };
}

// =========================================================================
// Secure Password Hashing (Web Crypto API SHA-256 + per-user salt)
// =========================================================================
export async function hashPassword(password: string, saltInput?: string): Promise<string> {
  const salt = saltInput || generateSafeId('s').slice(0, 14);
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${salt}$${hashHex}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 2) return false;
  const [salt] = parts;
  const computed = await hashPassword(password, salt);
  return computed === storedHash;
}

export async function hashEmailKey(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
