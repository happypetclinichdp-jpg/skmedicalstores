import * as XLSX from 'xlsx';
import { PurchaseInvoice, SalesInvoice, SalesReturn, Shop } from '../types';
import { round2 } from './calculations';
import { exportToCSV } from './exportUtils';

export interface GstSlabRow {
  gstPercent: number;
  qty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  totalGst: number;
  totalValue: number;
}

export interface GstHsnRow {
  hsnCode: string;
  description: string;
  gstPercent: number;
  qty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  totalGst: number;
  totalValue: number;
}

export interface MonthlyGstReportData {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. Dec 2026
  shopName: string;
  shopGstin: string;
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  salesSummary: {
    invoiceCount: number;
    grossSales: number;
    totalDiscounts: number;
    taxableSales: number;
    outputCgst: number;
    outputSgst: number;
    outputGst: number;
    invoiceTotal: number;
  };
  returnsSummary: {
    returnCount: number;
    returnTaxable: number;
    returnCgst: number;
    returnSgst: number;
    returnGst: number;
    totalRefund: number;
  };
  netOutputSummary: {
    netTaxableSales: number;
    netOutputCgst: number;
    netOutputSgst: number;
    netOutputGst: number;
  };
  purchaseSummary: {
    invoiceCount: number;
    grossPurchases: number;
    totalDiscount: number;
    taxablePurchases: number;
    inputCgst: number;
    inputSgst: number;
    inputGst: number;
    invoiceTotal: number;
  };
  netLiability: {
    netCgstPayable: number;
    netSgstPayable: number;
    netGstPayable: number;
  };
  salesSlabs: GstSlabRow[];
  purchaseSlabs: GstSlabRow[];
  salesHsn: GstHsnRow[];
  purchaseHsn: GstHsnRow[];
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getPreviousMonthKey(referenceMonthKey?: string): string {
  const base = referenceMonthKey || getCurrentMonthKey();
  const [yStr, mStr] = base.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(year, month - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return monthKey;
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function getAvailableGstMonths(
  sales: SalesInvoice[],
  purchases: PurchaseInvoice[],
  salesReturns: SalesReturn[]
): string[] {
  const set = new Set<string>();
  const current = getCurrentMonthKey();
  set.add(current);
  set.add(getPreviousMonthKey(current));

  for (const s of sales) {
    const key = (s.invoiceDate || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key)) set.add(key);
  }
  for (const p of purchases) {
    const key = (p.invoiceDate || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key)) set.add(key);
  }
  for (const r of salesReturns) {
    const key = (r.returnDate || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key)) set.add(key);
  }

  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function sanitizeFileSlug(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Shop';
}

export function buildMonthlyGstReport(params: {
  monthKey: string;
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  shop: Shop | null;
}): MonthlyGstReportData {
  const { monthKey, shop } = params;
  const monthSales = params.sales
    .filter((s) => (s.invoiceDate || '').slice(0, 7) === monthKey)
    .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

  const monthReturns = params.salesReturns
    .filter((r) => (r.returnDate || '').slice(0, 7) === monthKey)
    .sort((a, b) => a.returnDate.localeCompare(b.returnDate));

  const monthPurchases = params.purchases
    .filter((p) => (p.invoiceDate || '').slice(0, 7) === monthKey)
    .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

  // Sales totals + slabs + HSN
  let grossSales = 0;
  let totalDiscounts = 0;
  let taxableSales = 0;
  let outputCgst = 0;
  let outputSgst = 0;
  let salesInvoiceTotal = 0;

  const salesSlabMap = new Map<number, GstSlabRow>();
  const salesHsnMap = new Map<string, GstHsnRow>();

  for (const inv of monthSales) {
    grossSales = round2(grossSales + (inv.subtotal || 0));
    totalDiscounts = round2(
      totalDiscounts + (inv.itemDiscountsTotal || 0) + (inv.billDiscountAmount || 0)
    );
    taxableSales = round2(taxableSales + (inv.taxableTotal || 0));
    outputCgst = round2(outputCgst + (inv.totalCgst || 0));
    outputSgst = round2(outputSgst + (inv.totalSgst || 0));
    salesInvoiceTotal = round2(salesInvoiceTotal + (inv.grandTotal || 0));

    for (const item of inv.items || []) {
      const rate = Number(item.gstPercent) || 0;
      const qty = Number(item.qty) || 0;
      const taxable = Number(item.taxableValue) || 0;
      const cgst = Number(item.cgst) || 0;
      const sgst = Number(item.sgst) || 0;
      const totalVal = Number(item.totalAmount) || 0;

      const slab = salesSlabMap.get(rate) || {
        gstPercent: rate,
        qty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        totalGst: 0,
        totalValue: 0,
      };
      slab.qty = round2(slab.qty + qty);
      slab.taxableValue = round2(slab.taxableValue + taxable);
      slab.cgst = round2(slab.cgst + cgst);
      slab.sgst = round2(slab.sgst + sgst);
      slab.totalGst = round2(slab.cgst + slab.sgst);
      slab.totalValue = round2(slab.totalValue + totalVal);
      salesSlabMap.set(rate, slab);

      const hsn = (item.hsnCode || '').trim() || 'UNSPECIFIED';
      const hsnKey = `${hsn}::${rate}`;
      const hsnRow = salesHsnMap.get(hsnKey) || {
        hsnCode: hsn,
        description: item.productName,
        gstPercent: rate,
        qty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        totalGst: 0,
        totalValue: 0,
      };
      hsnRow.qty = round2(hsnRow.qty + qty);
      hsnRow.taxableValue = round2(hsnRow.taxableValue + taxable);
      hsnRow.cgst = round2(hsnRow.cgst + cgst);
      hsnRow.sgst = round2(hsnRow.sgst + sgst);
      hsnRow.totalGst = round2(hsnRow.cgst + hsnRow.sgst);
      hsnRow.totalValue = round2(hsnRow.totalValue + totalVal);
      salesHsnMap.set(hsnKey, hsnRow);
    }
  }

  // Sales Returns / Credit Notes
  let returnTaxable = 0;
  let returnGst = 0;
  let totalRefund = 0;
  for (const r of monthReturns) {
    returnTaxable = round2(returnTaxable + (r.taxableReturn || 0));
    returnGst = round2(returnGst + (r.gstReturn || 0));
    totalRefund = round2(totalRefund + (r.totalRefund || 0));
  }
  const returnCgst = round2(returnGst / 2);
  const returnSgst = round2(returnGst - returnCgst);

  const outputGst = round2(outputCgst + outputSgst);
  const netTaxableSales = round2(taxableSales - returnTaxable);
  const netOutputCgst = round2(outputCgst - returnCgst);
  const netOutputSgst = round2(outputSgst - returnSgst);
  const netOutputGst = round2(outputGst - returnGst);

  // Purchases totals + slabs + HSN
  let grossPurchases = 0;
  let totalPurchaseDiscount = 0;
  let taxablePurchases = 0;
  let inputCgst = 0;
  let inputSgst = 0;
  let purchaseInvoiceTotal = 0;

  const purchaseSlabMap = new Map<number, GstSlabRow>();
  const purchaseHsnMap = new Map<string, GstHsnRow>();

  for (const pur of monthPurchases) {
    grossPurchases = round2(grossPurchases + (pur.grossTotal || 0));
    totalPurchaseDiscount = round2(totalPurchaseDiscount + (pur.totalDiscount || 0));
    taxablePurchases = round2(taxablePurchases + (pur.taxableTotal || 0));
    inputCgst = round2(inputCgst + (pur.totalCgst || 0));
    inputSgst = round2(inputSgst + (pur.totalSgst || 0));
    purchaseInvoiceTotal = round2(purchaseInvoiceTotal + (pur.grandTotal || 0));

    for (const item of pur.items || []) {
      const rate = Number(item.gstPercent) || 0;
      const qty = Number(item.quantity) || 0;
      const taxable = Number(item.taxableValue) || 0;
      const cgst = Number(item.cgst) || 0;
      const sgst = Number(item.sgst) || 0;
      const totalVal = Number(item.amount) || 0;

      const slab = purchaseSlabMap.get(rate) || {
        gstPercent: rate,
        qty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        totalGst: 0,
        totalValue: 0,
      };
      slab.qty = round2(slab.qty + qty);
      slab.taxableValue = round2(slab.taxableValue + taxable);
      slab.cgst = round2(slab.cgst + cgst);
      slab.sgst = round2(slab.sgst + sgst);
      slab.totalGst = round2(slab.cgst + slab.sgst);
      slab.totalValue = round2(slab.totalValue + totalVal);
      purchaseSlabMap.set(rate, slab);

      const hsn = (item.hsnCode || '').trim() || 'UNSPECIFIED';
      const hsnKey = `${hsn}::${rate}`;
      const hsnRow = purchaseHsnMap.get(hsnKey) || {
        hsnCode: hsn,
        description: item.itemName,
        gstPercent: rate,
        qty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        totalGst: 0,
        totalValue: 0,
      };
      hsnRow.qty = round2(hsnRow.qty + qty);
      hsnRow.taxableValue = round2(hsnRow.taxableValue + taxable);
      hsnRow.cgst = round2(hsnRow.cgst + cgst);
      hsnRow.sgst = round2(hsnRow.sgst + sgst);
      hsnRow.totalGst = round2(hsnRow.cgst + hsnRow.sgst);
      hsnRow.totalValue = round2(hsnRow.totalValue + totalVal);
      purchaseHsnMap.set(hsnKey, hsnRow);
    }
  }

  const inputGst = round2(inputCgst + inputSgst);

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    shopName: shop?.shopName || 'Veterinary Clinic & Pharmacy',
    shopGstin: shop?.gstin || '',
    sales: monthSales,
    salesReturns: monthReturns,
    purchases: monthPurchases,
    salesSummary: {
      invoiceCount: monthSales.length,
      grossSales,
      totalDiscounts,
      taxableSales,
      outputCgst,
      outputSgst,
      outputGst,
      invoiceTotal: salesInvoiceTotal,
    },
    returnsSummary: {
      returnCount: monthReturns.length,
      returnTaxable,
      returnCgst,
      returnSgst,
      returnGst,
      totalRefund,
    },
    netOutputSummary: {
      netTaxableSales,
      netOutputCgst,
      netOutputSgst,
      netOutputGst,
    },
    purchaseSummary: {
      invoiceCount: monthPurchases.length,
      grossPurchases,
      totalDiscount: totalPurchaseDiscount,
      taxablePurchases,
      inputCgst,
      inputSgst,
      inputGst,
      invoiceTotal: purchaseInvoiceTotal,
    },
    netLiability: {
      netCgstPayable: round2(netOutputCgst - inputCgst),
      netSgstPayable: round2(netOutputSgst - inputSgst),
      netGstPayable: round2(netOutputGst - inputGst),
    },
    salesSlabs: Array.from(salesSlabMap.values()).sort((a, b) => a.gstPercent - b.gstPercent),
    purchaseSlabs: Array.from(purchaseSlabMap.values()).sort((a, b) => a.gstPercent - b.gstPercent),
    salesHsn: Array.from(salesHsnMap.values()).sort((a, b) =>
      a.hsnCode.localeCompare(b.hsnCode) || a.gstPercent - b.gstPercent
    ),
    purchaseHsn: Array.from(purchaseHsnMap.values()).sort((a, b) =>
      a.hsnCode.localeCompare(b.hsnCode) || a.gstPercent - b.gstPercent
    ),
  };
}

function buildSalesRegisterRows(report: MonthlyGstReportData): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = report.sales.map((inv) => ({
    'Invoice No': inv.invoiceNumber,
    'Invoice Date': (inv.invoiceDate || '').slice(0, 10),
    'Customer Name': inv.customerName,
    Mobile: inv.customerMobile || '',
    'Village / Town': inv.customerVillage || '',
    'Payment Mode': inv.paymentMode,
    Status:
      inv.status === 'returned'
        ? 'Returned'
        : inv.status === 'partial_return'
          ? 'Partial Return'
          : 'Completed',
    Items: inv.items.length,
    'Gross Amount (₹)': round2(inv.subtotal),
    'Discount (₹)': round2((inv.itemDiscountsTotal || 0) + (inv.billDiscountAmount || 0)),
    'Taxable Value (₹)': round2(inv.taxableTotal),
    'CGST (₹)': round2(inv.totalCgst),
    'SGST (₹)': round2(inv.totalSgst),
    'Total GST (₹)': round2(inv.totalCgst + inv.totalSgst),
    'Round Off (₹)': round2(inv.roundOff || 0),
    'Invoice Total (₹)': round2(inv.grandTotal),
    'Amount Received (₹)': round2(inv.amountReceived),
    'Balance Due (₹)': round2(inv.balanceDue),
  }));

  if (rows.length > 0) {
    rows.push({
      'Invoice No': 'TOTAL',
      'Invoice Date': report.monthLabel,
      'Customer Name': `${report.salesSummary.invoiceCount} Invoices`,
      Mobile: '',
      'Village / Town': '',
      'Payment Mode': '',
      Status: '',
      Items: report.sales.reduce((sum, inv) => sum + inv.items.length, 0),
      'Gross Amount (₹)': report.salesSummary.grossSales,
      'Discount (₹)': report.salesSummary.totalDiscounts,
      'Taxable Value (₹)': report.salesSummary.taxableSales,
      'CGST (₹)': report.salesSummary.outputCgst,
      'SGST (₹)': report.salesSummary.outputSgst,
      'Total GST (₹)': report.salesSummary.outputGst,
      'Round Off (₹)': round2(report.sales.reduce((sum, inv) => sum + (inv.roundOff || 0), 0)),
      'Invoice Total (₹)': report.salesSummary.invoiceTotal,
      'Amount Received (₹)': round2(
        report.sales.reduce((sum, inv) => sum + (inv.amountReceived || 0), 0)
      ),
      'Balance Due (₹)': round2(
        report.sales.reduce((sum, inv) => sum + (inv.balanceDue || 0), 0)
      ),
    });
  }

  return rows;
}

function buildPurchaseRegisterRows(report: MonthlyGstReportData): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = report.purchases.map((p) => ({
    'Supplier Invoice No': p.supplierInvoiceNo,
    'Invoice Date': (p.invoiceDate || '').slice(0, 10),
    'Entry Date': (p.entryDate || '').slice(0, 10),
    'Supplier Name': p.supplierName,
    'Supplier GSTIN': p.supplierGstin || '',
    'Payment Mode': p.paymentMode,
    Source: p.source === 'ocr' ? 'OCR Scan' : 'Manual',
    Items: p.items.length,
    'Gross Amount (₹)': round2(p.grossTotal),
    'Discount (₹)': round2(p.totalDiscount),
    'Taxable Value (₹)': round2(p.taxableTotal),
    'Input CGST (₹)': round2(p.totalCgst),
    'Input SGST (₹)': round2(p.totalSgst),
    'Total Input GST (₹)': round2(p.totalCgst + p.totalSgst),
    'Invoice Total (₹)': round2(p.grandTotal),
  }));

  if (rows.length > 0) {
    rows.push({
      'Supplier Invoice No': 'TOTAL',
      'Invoice Date': report.monthLabel,
      'Entry Date': '',
      'Supplier Name': `${report.purchaseSummary.invoiceCount} Bills`,
      'Supplier GSTIN': '',
      'Payment Mode': '',
      Source: '',
      Items: report.purchases.reduce((sum, p) => sum + p.items.length, 0),
      'Gross Amount (₹)': report.purchaseSummary.grossPurchases,
      'Discount (₹)': report.purchaseSummary.totalDiscount,
      'Taxable Value (₹)': report.purchaseSummary.taxablePurchases,
      'Input CGST (₹)': report.purchaseSummary.inputCgst,
      'Input SGST (₹)': report.purchaseSummary.inputSgst,
      'Total Input GST (₹)': report.purchaseSummary.inputGst,
      'Invoice Total (₹)': report.purchaseSummary.invoiceTotal,
    });
  }

  return rows;
}

function buildHsnRows(list: GstHsnRow[]): Record<string, unknown>[] {
  return list.map((r) => ({
    'HSN / SAC': r.hsnCode,
    'Sample Description': r.description,
    'GST Rate (%)': r.gstPercent,
    'Total Qty': r.qty,
    'Taxable Value (₹)': r.taxableValue,
    'CGST (₹)': r.cgst,
    'SGST (₹)': r.sgst,
    'Total GST (₹)': r.totalGst,
    'Total Value (₹)': r.totalValue,
  }));
}

function buildSlabRows(list: GstSlabRow[]): Record<string, unknown>[] {
  return list.map((r) => ({
    'GST Slab (%)': `${r.gstPercent}%`,
    'Total Qty': r.qty,
    'Taxable Value (₹)': r.taxableValue,
    'CGST (₹)': r.cgst,
    'SGST (₹)': r.sgst,
    'Total GST (₹)': r.totalGst,
    'Total Value (₹)': r.totalValue,
  }));
}

function buildReturnsRows(report: MonthlyGstReportData): Record<string, unknown>[] {
  return report.salesReturns.map((r) => ({
    'Credit Note No': r.creditNoteNumber,
    'Original Invoice No': r.originalInvoiceNumber,
    'Return Date': (r.returnDate || '').slice(0, 10),
    Customer: r.customerName,
    Reason: r.reason,
    'Taxable Reversed (₹)': round2(r.taxableReturn),
    'GST Reversed (₹)': round2(r.gstReturn),
    'Total Refund (₹)': round2(r.totalRefund),
  }));
}

function buildSummarySheetRows(report: MonthlyGstReportData): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [
    {
      Section: 'FILING METADATA',
      Particulars: 'Business Name',
      Count: '',
      'Taxable Value (₹)': '',
      'CGST (₹)': '',
      'SGST (₹)': '',
      'Total GST (₹)': '',
      'Total Value (₹)': report.shopName,
    },
    {
      Section: 'FILING METADATA',
      Particulars: 'GSTIN',
      Count: '',
      'Taxable Value (₹)': '',
      'CGST (₹)': '',
      'SGST (₹)': '',
      'Total GST (₹)': '',
      'Total Value (₹)': report.shopGstin || 'Not Configured',
    },
    {
      Section: 'FILING METADATA',
      Particulars: 'Return Period',
      Count: '',
      'Taxable Value (₹)': '',
      'CGST (₹)': '',
      'SGST (₹)': '',
      'Total GST (₹)': '',
      'Total Value (₹)': `${report.monthLabel} (${report.monthKey})`,
    },
    {
      Section: 'OUTWARD SUPPLIES (GSTR-1)',
      Particulars: 'Gross Sales Invoices',
      Count: report.salesSummary.invoiceCount,
      'Taxable Value (₹)': report.salesSummary.taxableSales,
      'CGST (₹)': report.salesSummary.outputCgst,
      'SGST (₹)': report.salesSummary.outputSgst,
      'Total GST (₹)': report.salesSummary.outputGst,
      'Total Value (₹)': report.salesSummary.invoiceTotal,
    },
    {
      Section: 'OUTWARD SUPPLIES (GSTR-1)',
      Particulars: 'Less: Sales Returns / Credit Notes',
      Count: report.returnsSummary.returnCount,
      'Taxable Value (₹)': -report.returnsSummary.returnTaxable,
      'CGST (₹)': -report.returnsSummary.returnCgst,
      'SGST (₹)': -report.returnsSummary.returnSgst,
      'Total GST (₹)': -report.returnsSummary.returnGst,
      'Total Value (₹)': -report.returnsSummary.totalRefund,
    },
    {
      Section: 'OUTWARD SUPPLIES (GSTR-1)',
      Particulars: 'Net Outward Supplies (Output GST)',
      Count: report.salesSummary.invoiceCount,
      'Taxable Value (₹)': report.netOutputSummary.netTaxableSales,
      'CGST (₹)': report.netOutputSummary.netOutputCgst,
      'SGST (₹)': report.netOutputSummary.netOutputSgst,
      'Total GST (₹)': report.netOutputSummary.netOutputGst,
      'Total Value (₹)': round2(
        report.salesSummary.invoiceTotal - report.returnsSummary.totalRefund
      ),
    },
    {
      Section: 'INWARD SUPPLIES (ITC)',
      Particulars: 'Supplier Purchase Invoices (Input Tax Credit)',
      Count: report.purchaseSummary.invoiceCount,
      'Taxable Value (₹)': report.purchaseSummary.taxablePurchases,
      'CGST (₹)': report.purchaseSummary.inputCgst,
      'SGST (₹)': report.purchaseSummary.inputSgst,
      'Total GST (₹)': report.purchaseSummary.inputGst,
      'Total Value (₹)': report.purchaseSummary.invoiceTotal,
    },
    {
      Section: 'NET GST POSITION (GSTR-3B)',
      Particulars:
        report.netLiability.netGstPayable >= 0
          ? 'Net GST Payable (Output - Input)'
          : 'Net ITC Carry Forward (Input Excess)',
      Count: '',
      'Taxable Value (₹)': '',
      'CGST (₹)': report.netLiability.netCgstPayable,
      'SGST (₹)': report.netLiability.netSgstPayable,
      'Total GST (₹)': report.netLiability.netGstPayable,
      'Total Value (₹)': '',
    },
  ];

  for (const s of report.salesSlabs) {
    rows.push({
      Section: 'SALES GST SLABS',
      Particulars: `Sales @ ${s.gstPercent}% GST`,
      Count: s.qty,
      'Taxable Value (₹)': s.taxableValue,
      'CGST (₹)': s.cgst,
      'SGST (₹)': s.sgst,
      'Total GST (₹)': s.totalGst,
      'Total Value (₹)': s.totalValue,
    });
  }

  for (const p of report.purchaseSlabs) {
    rows.push({
      Section: 'PURCHASE GST SLABS',
      Particulars: `Purchases @ ${p.gstPercent}% GST`,
      Count: p.qty,
      'Taxable Value (₹)': p.taxableValue,
      'CGST (₹)': p.cgst,
      'SGST (₹)': p.sgst,
      'Total GST (₹)': p.totalGst,
      'Total Value (₹)': p.totalValue,
    });
  }

  return rows;
}

function appendJsonSheet(
  wb: XLSX.WorkBook,
  rows: Record<string, unknown>[],
  sheetName: string,
  emptyFallbackRow: Record<string, unknown>
) {
  const safeRows = rows.length > 0 ? rows : [emptyFallbackRow];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
}

export function exportMonthlyGstSalesCSV(report: MonthlyGstReportData) {
  const rows = buildSalesRegisterRows(report);
  const slug = sanitizeFileSlug(report.shopName);
  exportToCSV(
    rows.length > 0
      ? rows
      : [
          {
            'Invoice No': 'No sales invoices in this month',
            'Invoice Date': report.monthLabel,
            'Taxable Value (₹)': 0,
            'CGST (₹)': 0,
            'SGST (₹)': 0,
            'Total GST (₹)': 0,
            'Invoice Total (₹)': 0,
          },
        ],
    `${slug}_GST_Sales_${report.monthKey}`
  );
}

export function exportMonthlyGstSalesExcel(report: MonthlyGstReportData) {
  const wb = XLSX.utils.book_new();
  appendJsonSheet(wb, buildSalesRegisterRows(report), 'GST Sales Register', {
    Note: `No sales invoices recorded in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildHsnRows(report.salesHsn), 'Sales HSN Summary', {
    Note: `No sales HSN records in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildSlabRows(report.salesSlabs), 'Sales GST Slabs', {
    Note: `No sales GST slabs in ${report.monthLabel}`,
  });
  if (report.salesReturns.length > 0) {
    appendJsonSheet(wb, buildReturnsRows(report), 'Credit Notes', {
      Note: 'No credit notes',
    });
  }
  const slug = sanitizeFileSlug(report.shopName);
  XLSX.writeFile(wb, `${slug}_GST_Sales_${report.monthKey}.xlsx`);
}

export function exportMonthlyGstPurchasesCSV(report: MonthlyGstReportData) {
  const rows = buildPurchaseRegisterRows(report);
  const slug = sanitizeFileSlug(report.shopName);
  exportToCSV(
    rows.length > 0
      ? rows
      : [
          {
            'Supplier Invoice No': 'No purchase invoices in this month',
            'Invoice Date': report.monthLabel,
            'Supplier Name': '',
            'Supplier GSTIN': '',
            'Taxable Value (₹)': 0,
            'Input CGST (₹)': 0,
            'Input SGST (₹)': 0,
            'Total Input GST (₹)': 0,
            'Invoice Total (₹)': 0,
          },
        ],
    `${slug}_GST_Purchases_${report.monthKey}`
  );
}

export function exportMonthlyGstPurchasesExcel(report: MonthlyGstReportData) {
  const wb = XLSX.utils.book_new();
  appendJsonSheet(wb, buildPurchaseRegisterRows(report), 'GST Purchase Register', {
    Note: `No purchase invoices recorded in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildHsnRows(report.purchaseHsn), 'Purchase HSN Summary', {
    Note: `No purchase HSN records in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildSlabRows(report.purchaseSlabs), 'Purchase GST Slabs', {
    Note: `No purchase GST slabs in ${report.monthLabel}`,
  });
  const slug = sanitizeFileSlug(report.shopName);
  XLSX.writeFile(wb, `${slug}_GST_Purchases_${report.monthKey}.xlsx`);
}

export function exportMonthlyGstCombinedCSV(report: MonthlyGstReportData) {
  const slug = sanitizeFileSlug(report.shopName);
  exportToCSV(buildSummarySheetRows(report), `${slug}_Monthly_GST_Summary_${report.monthKey}`);
}

export function exportMonthlyGstCombinedExcel(report: MonthlyGstReportData) {
  const wb = XLSX.utils.book_new();
  appendJsonSheet(wb, buildSummarySheetRows(report), 'GST Summary (3B)', {
    Note: report.monthLabel,
  });
  appendJsonSheet(wb, buildSalesRegisterRows(report), 'GST Sales (GSTR-1)', {
    Note: `No sales invoices recorded in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildHsnRows(report.salesHsn), 'Sales HSN Summary', {
    Note: `No sales HSN records in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildPurchaseRegisterRows(report), 'GST Purchases (ITC)', {
    Note: `No purchase invoices recorded in ${report.monthLabel}`,
  });
  appendJsonSheet(wb, buildHsnRows(report.purchaseHsn), 'Purchase HSN Summary', {
    Note: `No purchase HSN records in ${report.monthLabel}`,
  });
  if (report.salesReturns.length > 0) {
    appendJsonSheet(wb, buildReturnsRows(report), 'Sales Credit Notes', {
      Note: 'No credit notes',
    });
  }
  const slug = sanitizeFileSlug(report.shopName);
  XLSX.writeFile(wb, `${slug}_Monthly_GST_Report_${report.monthKey}.xlsx`);
}
