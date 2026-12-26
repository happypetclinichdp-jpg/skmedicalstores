import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Receipt,
  ShoppingBag,
  Layers,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { formatCurrency, formatDateShort, round2 } from '../utils/calculations';
import {
  buildMonthlyGstReport,
  exportMonthlyGstCombinedCSV,
  exportMonthlyGstCombinedExcel,
  exportMonthlyGstPurchasesCSV,
  exportMonthlyGstPurchasesExcel,
  exportMonthlyGstSalesCSV,
  exportMonthlyGstSalesExcel,
  formatMonthLabel,
  getAvailableGstMonths,
  getCurrentMonthKey,
} from '../utils/gstReportExport';

type PreviewTab = 'sales' | 'purchases' | 'slabs';

export function MonthlyGstReportsPanel() {
  const { shop, lang, sales, salesReturns, purchases } = useShop();

  const availableMonths = useMemo(
    () => getAvailableGstMonths(sales, purchases, salesReturns),
    [sales, purchases, salesReturns]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [previewTab, setPreviewTab] = useState<PreviewTab>('sales');
  const [exportNotice, setExportNotice] = useState<string>('');

  const report = useMemo(
    () =>
      buildMonthlyGstReport({
        monthKey: selectedMonth,
        sales,
        salesReturns,
        purchases,
        shop,
      }),
    [selectedMonth, sales, salesReturns, purchases, shop]
  );

  const notifyExport = (msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => setExportNotice(''), 4000);
  };

  const quickMonths = availableMonths.slice(0, 5);
  const netPayable = report.netLiability.netGstPayable;

  return (
    <div className="space-y-4">
      {/* Month Selector & Combined Export Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50/70">
            <Calendar className="w-4 h-4 text-teal-700 shrink-0" />
            <label htmlFor="monthly-gst-picker" className="text-xs font-semibold text-teal-900">
              {lang === 'te' ? 'నెల' : 'Month'}
            </label>
            <input
              id="monthly-gst-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="text-xs sm:text-sm font-mono-num font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {quickMonths.map((mk) => {
              const active = selectedMonth === mk;
              return (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setSelectedMonth(mk)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {formatMonthLabel(mk)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              exportMonthlyGstCombinedCSV(report);
              notifyExport(`Exported Monthly GST Summary CSV (${report.monthLabel}).`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Summary CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportMonthlyGstCombinedExcel(report);
              notifyExport(
                `Exported Complete Monthly GST Workbook (.xlsx) for ${report.monthLabel}.`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Full GST Excel</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{exportNotice}</span>
        </div>
      )}

      {/* 4 Colorful Monthly GST Summary Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3.5">
          <p className="text-xs font-semibold text-emerald-800">
            {lang === 'te' ? 'అవుట్‌పుట్ GST (అమ్మకాలు)' : 'Output GST (Sales)'}
          </p>
          <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-emerald-950">
            {formatCurrency(report.netOutputSummary.netOutputGst)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-emerald-700/90">
            Taxable {formatCurrency(report.netOutputSummary.netTaxableSales)} ·{' '}
            {report.salesSummary.invoiceCount} bills
          </p>
        </div>

        <div className="bg-violet-50/70 border border-violet-200/80 rounded-xl p-3.5">
          <p className="text-xs font-semibold text-violet-800">
            {lang === 'te' ? 'ఇన్‌పుట్ GST (కొనుగోళ్లు)' : 'Input GST / ITC (Purchases)'}
          </p>
          <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-violet-950">
            {formatCurrency(report.purchaseSummary.inputGst)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-violet-700/90">
            Taxable {formatCurrency(report.purchaseSummary.taxablePurchases)} ·{' '}
            {report.purchaseSummary.invoiceCount} bills
          </p>
        </div>

        <div
          className={`border rounded-xl p-3.5 ${
            netPayable > 0
              ? 'bg-rose-50/70 border-rose-200/80'
              : 'bg-teal-50/70 border-teal-200/80'
          }`}
        >
          <p
            className={`text-xs font-semibold ${
              netPayable > 0 ? 'text-rose-800' : 'text-teal-800'
            }`}
          >
            {netPayable > 0
              ? lang === 'te'
                ? 'చెల్లించాల్సిన నికర GST'
                : 'Net GST Payable'
              : lang === 'te'
                ? 'మిగులు ITC క్రెడిట్'
                : 'Net ITC Surplus'}
          </p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-xl font-bold ${
              netPayable > 0 ? 'text-rose-800' : 'text-teal-900'
            }`}
          >
            {formatCurrency(Math.abs(netPayable))}
          </p>
          <p
            className={`mt-0.5 text-[11px] font-mono-num ${
              netPayable > 0 ? 'text-rose-700/90' : 'text-teal-700/90'
            }`}
          >
            CGST {formatCurrency(Math.abs(report.netLiability.netCgstPayable))} · SGST{' '}
            {formatCurrency(Math.abs(report.netLiability.netSgstPayable))}
          </p>
        </div>

        <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5">
          <p className="text-xs font-semibold text-amber-900">
            {lang === 'te' ? 'రిటర్న్స్ / క్రెడిట్ నోట్లు' : 'Sales Returns (CN)'}
          </p>
          <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-amber-950">
            {formatCurrency(report.returnsSummary.returnGst)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-amber-800/90">
            {report.returnsSummary.returnCount} credit notes · Refund{' '}
            {formatCurrency(report.returnsSummary.totalRefund)}
          </p>
        </div>
      </div>

      {/* Direct Individual CSV & Excel Download Cards for Monthly Sales & Purchases */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white border border-emerald-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">
              GST Sales Report (GSTR-1) · {report.monthLabel}
            </p>
            <p className="text-xs text-slate-500 font-mono-num mt-0.5">
              {report.salesSummary.invoiceCount} invoices · Total{' '}
              {formatCurrency(report.salesSummary.invoiceTotal)} · GST{' '}
              {formatCurrency(report.salesSummary.outputGst)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                exportMonthlyGstSalesCSV(report);
                notifyExport(`Exported Monthly GST Sales CSV (${report.monthLabel}).`);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => {
                exportMonthlyGstSalesExcel(report);
                notifyExport(`Exported Monthly GST Sales Excel (${report.monthLabel}).`);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
        </div>

        <div className="bg-white border border-violet-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">
              GST Purchase Report (ITC) · {report.monthLabel}
            </p>
            <p className="text-xs text-slate-500 font-mono-num mt-0.5">
              {report.purchaseSummary.invoiceCount} bills · Total{' '}
              {formatCurrency(report.purchaseSummary.invoiceTotal)} · ITC{' '}
              {formatCurrency(report.purchaseSummary.inputGst)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                exportMonthlyGstPurchasesCSV(report);
                notifyExport(`Exported Monthly GST Purchases CSV (${report.monthLabel}).`);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => {
                exportMonthlyGstPurchasesExcel(report);
                notifyExport(`Exported Monthly GST Purchases Excel (${report.monthLabel}).`);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
        </div>
      </div>

      {/* Live Monthly Preview Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setPreviewTab('sales')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer transition-colors ${
                previewTab === 'sales'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              GST Sales ({report.sales.length})
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('purchases')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer transition-colors ${
                previewTab === 'purchases'
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-white text-violet-800 border-violet-200 hover:bg-violet-50'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              GST Purchases ({report.purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('slabs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer transition-colors ${
                previewTab === 'slabs'
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-white text-teal-800 border-teal-200 hover:bg-teal-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              GST Slabs &amp; HSN
            </button>
          </div>

          <span className="text-xs font-mono-num text-slate-500">
            {shop?.gstin ? `GSTIN: ${shop.gstin}` : 'Configure GSTIN in Clinic Settings'}
          </span>
        </div>

        {previewTab === 'sales' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50/90 text-[11px] font-semibold text-slate-500 border-b border-slate-200/80">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Invoice # &amp; Date</th>
                  <th className="text-left px-3 py-2.5">Customer</th>
                  <th className="text-right px-3 py-2.5">Taxable</th>
                  <th className="text-right px-3 py-2.5">CGST</th>
                  <th className="text-right px-3 py-2.5">SGST</th>
                  <th className="text-right px-3 py-2.5">Total GST</th>
                  <th className="text-right px-3.5 py-2.5">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.sales.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <p className="font-mono-num font-bold text-slate-900">{inv.invoiceNumber}</p>
                      <p className="text-[11px] font-mono-num text-slate-500">
                        {formatDateShort(inv.invoiceDate)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{inv.customerName}</p>
                      <p className="text-[11px] text-slate-500">
                        {inv.paymentMode}
                        {inv.customerMobile ? ` · ${inv.customerMobile}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-700">
                      {formatCurrency(inv.taxableTotal)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-600">
                      {formatCurrency(inv.totalCgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-600">
                      {formatCurrency(inv.totalSgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(round2(inv.totalCgst + inv.totalSgst))}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num tabular-nums font-bold text-slate-900">
                      {formatCurrency(inv.grandTotal)}
                    </td>
                  </tr>
                ))}
                {report.sales.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                      No sales invoices found for {report.monthLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {previewTab === 'purchases' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50/90 text-[11px] font-semibold text-slate-500 border-b border-slate-200/80">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Invoice # &amp; Date</th>
                  <th className="text-left px-3 py-2.5">Supplier &amp; GSTIN</th>
                  <th className="text-right px-3 py-2.5">Taxable</th>
                  <th className="text-right px-3 py-2.5">Input CGST</th>
                  <th className="text-right px-3 py-2.5">Input SGST</th>
                  <th className="text-right px-3 py-2.5">Total ITC</th>
                  <th className="text-right px-3.5 py-2.5">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <p className="font-mono-num font-bold text-slate-900">
                        {p.supplierInvoiceNo}
                      </p>
                      <p className="text-[11px] font-mono-num text-slate-500">
                        {formatDateShort(p.invoiceDate)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{p.supplierName}</p>
                      <p className="text-[11px] font-mono-num text-slate-500">
                        {p.supplierGstin || 'No GSTIN'} · {p.paymentMode}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-700">
                      {formatCurrency(p.taxableTotal)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-600">
                      {formatCurrency(p.totalCgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums text-slate-600">
                      {formatCurrency(p.totalSgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num tabular-nums font-semibold text-violet-700">
                      {formatCurrency(round2(p.totalCgst + p.totalSgst))}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num tabular-nums font-bold text-slate-900">
                      {formatCurrency(p.grandTotal)}
                    </td>
                  </tr>
                ))}
                {report.purchases.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                      No purchase invoices found for {report.monthLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {previewTab === 'slabs' && (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-emerald-200/80 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-emerald-50/70 border-b border-emerald-100 text-xs font-bold text-emerald-950">
                Sales GST Rate Breakdown ({report.monthLabel})
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200/80">
                  <tr>
                    <th className="text-left px-3 py-2">Slab</th>
                    <th className="text-right px-2 py-2">Taxable</th>
                    <th className="text-right px-2 py-2">CGST</th>
                    <th className="text-right px-2 py-2">SGST</th>
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.salesSlabs.map((s) => (
                    <tr key={s.gstPercent}>
                      <td className="px-3 py-2 font-mono-num font-bold text-emerald-800">
                        {s.gstPercent}%
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums">
                        {formatCurrency(s.taxableValue)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums text-slate-600">
                        {formatCurrency(s.cgst)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums text-slate-600">
                        {formatCurrency(s.sgst)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num tabular-nums font-semibold">
                        {formatCurrency(s.totalValue)}
                      </td>
                    </tr>
                  ))}
                  {report.salesSlabs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                        No sales GST slabs in {report.monthLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="border border-violet-200/80 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-violet-50/70 border-b border-violet-100 text-xs font-bold text-violet-950">
                Purchase GST Rate Breakdown ({report.monthLabel})
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200/80">
                  <tr>
                    <th className="text-left px-3 py-2">Slab</th>
                    <th className="text-right px-2 py-2">Taxable</th>
                    <th className="text-right px-2 py-2">CGST</th>
                    <th className="text-right px-2 py-2">SGST</th>
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.purchaseSlabs.map((p) => (
                    <tr key={p.gstPercent}>
                      <td className="px-3 py-2 font-mono-num font-bold text-violet-800">
                        {p.gstPercent}%
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums">
                        {formatCurrency(p.taxableValue)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums text-slate-600">
                        {formatCurrency(p.cgst)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num tabular-nums text-slate-600">
                        {formatCurrency(p.sgst)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num tabular-nums font-semibold">
                        {formatCurrency(p.totalValue)}
                      </td>
                    </tr>
                  ))}
                  {report.purchaseSlabs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                        No purchase GST slabs in {report.monthLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
