import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Receipt,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { PRODUCT_CATEGORIES } from '../types';
import { formatCurrency, formatDateShort, round2, todayISO } from '../utils/calculations';
import { downloadSalesReportAccountingPDF, exportToExcel } from '../utils/exportUtils';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
  getTimelinePdfLabel,
  resolveTimelineDates,
} from './FinancialTimelineControl';

type BreakdownTab = 'product' | 'category' | 'employee' | 'customer';

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

interface SalesReportsProps {
  embedded?: boolean;
  timeline?: FinancialTimeline;
  customFrom?: string;
  customTo?: string;
}

export function SalesReportsView({
  embedded = false,
  timeline: controlledTimeline,
  customFrom: controlledCustomFrom,
  customTo: controlledCustomTo,
}: SalesReportsProps = {}) {
  const { shop, operator, lang, sales, salesReturns } = useShop();

  const [localTimeline, setLocalTimeline] = useState<FinancialTimeline>('30d');
  const [localFromDate, setLocalFromDate] = useState<string>(defaultCustomFromISO);
  const [localToDate, setLocalToDate] = useState<string>(todayISO);
  const [tab, setTab] = useState<BreakdownTab>('product');
  const [searchQuery, setSearchQuery] = useState('');
  const [pdfNotice, setPdfNotice] = useState('');

  const isTimelineControlled = controlledTimeline !== undefined;
  const activeTimeline = controlledTimeline ?? localTimeline;
  const activeFromDate = controlledCustomFrom ?? localFromDate;
  const activeToDate = controlledCustomTo ?? localToDate;

  const { startISO, endISO } = useMemo(
    () => resolveTimelineDates(activeTimeline, activeFromDate, activeToDate),
    [activeTimeline, activeFromDate, activeToDate]
  );

  const scopedSales = useMemo(
    () =>
      sales.filter((s) => {
        const d = s.invoiceDate.slice(0, 10);
        return d >= startISO && d <= endISO;
      }),
    [sales, startISO, endISO]
  );

  const scopedReturns = useMemo(
    () =>
      salesReturns.filter((r) => {
        const d = r.returnDate.slice(0, 10);
        return d >= startISO && d <= endISO;
      }),
    [salesReturns, startISO, endISO]
  );

  const summary = useMemo(() => {
    const grossSales = round2(scopedSales.reduce((a, s) => a + s.grandTotal, 0));
    const totalReturns = round2(scopedReturns.reduce((a, r) => a + r.totalRefund, 0));
    const netSales = round2(Math.max(0, grossSales - totalReturns));
    const totalCollected = round2(scopedSales.reduce((a, s) => a + s.amountReceived, 0));
    const totalDue = round2(scopedSales.reduce((a, s) => a + s.balanceDue, 0));
    const totalGst = round2(scopedSales.reduce((a, s) => a + s.totalCgst + s.totalSgst, 0));
    const totalDiscounts = round2(
      scopedSales.reduce((a, s) => a + s.itemDiscountsTotal + s.billDiscountAmount, 0)
    );
    const totalQty = scopedSales.reduce(
      (a, s) => a + s.items.reduce((q, it) => q + it.qty + it.freeQty, 0),
      0
    );
    const cashColl = round2(scopedSales.reduce((a, s) => a + s.cashAmount, 0));
    const upiColl = round2(scopedSales.reduce((a, s) => a + s.upiAmount, 0));
    const creditSales = round2(scopedSales.reduce((a, s) => a + s.creditAmount, 0));
    const avgBill = scopedSales.length > 0 ? round2(grossSales / scopedSales.length) : 0;
    const collectionRate = grossSales > 0 ? Math.min(100, Math.round((totalCollected / grossSales) * 100)) : 0;

    const paymentModeTotals = {
      Cash: 0,
      UPI: 0,
      Credit: 0,
      Split: 0,
    };

    for (const s of scopedSales) {
      const mode = (s.paymentMode || 'Cash') as keyof typeof paymentModeTotals;
      if (mode in paymentModeTotals) {
        paymentModeTotals[mode] = round2(paymentModeTotals[mode] + (s.grandTotal || 0));
      } else {
        paymentModeTotals.Cash = round2(paymentModeTotals.Cash + (s.grandTotal || 0));
      }
    }

    const paymentModes = [
      { mode: 'Cash', amount: paymentModeTotals.Cash, barClass: 'bg-emerald-600', dotClass: 'bg-emerald-600' },
      { mode: 'UPI', amount: paymentModeTotals.UPI, barClass: 'bg-indigo-600', dotClass: 'bg-indigo-600' },
      { mode: 'Credit', amount: paymentModeTotals.Credit, barClass: 'bg-rose-600', dotClass: 'bg-rose-600' },
      { mode: 'Split', amount: paymentModeTotals.Split, barClass: 'bg-amber-600', dotClass: 'bg-amber-600' },
    ];

    return {
      grossSales,
      totalReturns,
      netSales,
      totalCollected,
      totalDue,
      totalGst,
      totalDiscounts,
      totalQty,
      cashColl,
      upiColl,
      creditSales,
      avgBill,
      collectionRate,
      invoices: scopedSales.length,
      returnsCount: scopedReturns.length,
      paymentModes,
    };
  }, [scopedSales, scopedReturns]);

  // 30-day revenue trend grouped into 5-day / weekly buckets
  const chartData = useMemo(() => {
    const today = new Date();
    const days: { date: string; sales: number; bills: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      days.push({ date: iso, sales: 0, bills: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.date, d]));
    for (const s of sales) {
      const entry = dayMap.get(s.invoiceDate.slice(0, 10));
      if (entry) {
        entry.sales = round2(entry.sales + s.grandTotal);
        entry.bills += 1;
      }
    }

    const weeks: { label: string; rangeLabel: string; sales: number; bills: number }[] = [];
    const fmtDay = (iso: string) => {
      const [, m, d] = iso.split('-');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${Number(d)} ${months[Number(m) - 1]}`;
    };

    for (let i = 0; i < days.length; i += 5) {
      const slice = days.slice(i, i + 5);
      const total = round2(slice.reduce((acc, item) => acc + item.sales, 0));
      const bills = slice.reduce((acc, item) => acc + item.bills, 0);
      const startLbl = fmtDay(slice[0].date);
      const endLbl = fmtDay(slice[slice.length - 1].date);
      weeks.push({
        label: startLbl,
        rangeLabel: `${startLbl} – ${endLbl}`,
        sales: total,
        bills,
      });
    }
    return weeks;
  }, [sales]);

  const breakdowns = useMemo(() => {
    const byProduct = new Map<string, { name: string; qty: number; revenue: number; bills: number }>();
    const byCategory = new Map<string, { name: string; qty: number; revenue: number; bills: number }>();
    const byEmployee = new Map<string, { name: string; qty: number; revenue: number; bills: number }>();
    const byCustomer = new Map<string, { name: string; qty: number; revenue: number; bills: number }>();

    for (const s of scopedSales) {
      const empCur = byEmployee.get(s.createdByName) || {
        name: s.createdByName,
        qty: 0,
        revenue: 0,
        bills: 0,
      };
      empCur.revenue = round2(empCur.revenue + s.grandTotal);
      empCur.bills += 1;
      empCur.qty += s.items.reduce((a, i) => a + i.qty + i.freeQty, 0);
      byEmployee.set(s.createdByName, empCur);

      const custCur = byCustomer.get(s.customerName) || {
        name: s.customerName,
        qty: 0,
        revenue: 0,
        bills: 0,
      };
      custCur.revenue = round2(custCur.revenue + s.grandTotal);
      custCur.bills += 1;
      custCur.qty += s.items.reduce((a, i) => a + i.qty + i.freeQty, 0);
      byCustomer.set(s.customerName, custCur);

      const seenCats = new Set<string>();
      for (const it of s.items) {
        const pCur = byProduct.get(it.productName) || {
          name: it.productName,
          qty: 0,
          revenue: 0,
          bills: 0,
        };
        pCur.qty += it.qty + it.freeQty;
        pCur.revenue = round2(pCur.revenue + it.totalAmount);
        pCur.bills += 1;
        byProduct.set(it.productName, pCur);

        const catObj = PRODUCT_CATEGORIES.find((c) => c.id === it.category);
        const catName = catObj ? (lang === 'te' ? catObj.te : catObj.en) : it.category;
        const cCur = byCategory.get(catName) || {
          name: catName,
          qty: 0,
          revenue: 0,
          bills: 0,
        };
        cCur.qty += it.qty + it.freeQty;
        cCur.revenue = round2(cCur.revenue + it.totalAmount);
        if (!seenCats.has(catName)) {
          cCur.bills += 1;
          seenCats.add(catName);
        }
        byCategory.set(catName, cCur);
      }
    }

    const sortDesc = <T extends { revenue: number }>(m: Map<string, T>) =>
      Array.from(m.values()).sort((a, b) => b.revenue - a.revenue);

    return {
      product: sortDesc(byProduct),
      category: sortDesc(byCategory),
      employee: sortDesc(byEmployee),
      customer: sortDesc(byCustomer),
    };
  }, [scopedSales, lang]);

  const activeRows = breakdowns[tab];

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter((r) => r.name.toLowerCase().includes(q));
  }, [activeRows, searchQuery]);

  const activeTotalRevenue = useMemo(
    () => round2(activeRows.reduce((acc, r) => acc + r.revenue, 0)),
    [activeRows]
  );

  const filteredTotals = useMemo(
    () => ({
      qty: filteredRows.reduce((acc, r) => acc + r.qty, 0),
      bills: filteredRows.reduce((acc, r) => acc + r.bills, 0),
      revenue: round2(filteredRows.reduce((acc, r) => acc + r.revenue, 0)),
    }),
    [filteredRows]
  );

  const topProduct = breakdowns.product[0];
  const topCustomer = breakdowns.customer[0];
  const topEmployee = breakdowns.employee[0];

  const handleExportExcel = () => {
    exportToExcel(
      scopedSales.map((s) => ({
        InvoiceNo: s.invoiceNumber,
        Date: s.invoiceDate.slice(0, 10),
        Customer: s.customerName,
        Phone: s.customerMobile || '',
        PaymentMode: s.paymentMode,
        TaxableAmount: s.taxableTotal,
        GST: round2(s.totalCgst + s.totalSgst),
        GrandTotal: s.grandTotal,
        Paid: s.amountReceived,
        Due: s.balanceDue,
        BilledBy: s.createdByName,
      })),
      'Sales_Report',
      `SK_Vet_Sales_${startISO}_to_${endISO}`
    );
  };

  const handleExportPDF = () => {
    const activeTabLabelMap: Record<BreakdownTab, { title: string; col: string }> = {
      product: { title: 'Product-wise Sales Breakdown', col: 'Product' },
      category: { title: 'Category-wise Sales Breakdown', col: 'Category' },
      employee: { title: 'Employee-wise Sales Breakdown', col: 'Staff Member' },
      customer: { title: 'Customer-wise Sales Breakdown', col: 'Customer' },
    };

    downloadSalesReportAccountingPDF({
      shop,
      preparedBy: operator?.name || shop?.ownerName || 'Staff',
      periodLabel: getTimelinePdfLabel(activeTimeline),
      startISO,
      endISO,
      breakdownTitle: activeTabLabelMap[tab].title,
      breakdownColumnLabel: activeTabLabelMap[tab].col,
      isOutstandingBreakdown: false,
      summary: {
        totalInvoices: summary.invoices,
        totalQty: summary.totalQty,
        grossSales: summary.grossSales,
        totalDiscounts: summary.totalDiscounts,
        gstCollected: summary.totalGst,
        totalReturns: summary.totalReturns,
        netSales: summary.netSales,
        cashColl: summary.cashColl,
        upiColl: summary.upiColl,
        creditSales: summary.creditSales,
        outstandingTotal: summary.totalDue,
      },
      breakdownRows: activeRows.map((r) => ({
        label: r.name,
        count: r.bills,
        qty: r.qty,
        net: r.revenue,
      })),
      invoices: scopedSales,
    });
    setPdfNotice(
      lang === 'te'
        ? `PDF నివేదిక డౌన్‌లోడ్ అయింది (${startISO} నుండి ${endISO})`
        : `PDF report downloaded (${startISO} to ${endISO})`
    );
    window.setTimeout(() => setPdfNotice(''), 4500);
  };

  const breakdownOptions: { id: BreakdownTab; label: string; count: number }[] = [
    { id: 'product', label: lang === 'te' ? 'మందుల వారీ' : 'Products', count: breakdowns.product.length },
    { id: 'category', label: lang === 'te' ? 'వర్గాల వారీ' : 'Categories', count: breakdowns.category.length },
    { id: 'employee', label: lang === 'te' ? 'సిబ్బంది వారీ' : 'Staff', count: breakdowns.employee.length },
    { id: 'customer', label: lang === 'te' ? 'కస్టమర్ వారీ' : 'Customers', count: breakdowns.customer.length },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Export Controls (+ Uniform Timeline when standalone) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900">
            {embedded
              ? lang === 'te'
                ? 'అమ్మకాలు & వివరాలు'
                : 'Sales & Breakdown'
              : t(lang, 'navSalesReports')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
            {formatDateShort(startISO)} – {formatDateShort(endISO)} · {summary.invoices}{' '}
            {lang === 'te' ? 'బిల్లులు' : 'invoices'}
            {summary.returnsCount > 0
              ? ` · ${summary.returnsCount} ${lang === 'te' ? 'రిటర్న్స్' : 'returns'}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isTimelineControlled && (
            <FinancialTimelineControl
              value={activeTimeline}
              onChange={setLocalTimeline}
              customFrom={activeFromDate}
              customTo={activeToDate}
              onCustomFromChange={setLocalFromDate}
              onCustomToChange={setLocalToDate}
              lang={lang}
            />
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>{lang === 'te' ? 'ఎక్సెల్' : 'Export Excel'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'te' ? 'PDF డౌన్‌లోడ్' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* PDF Download Confirmation */}
      {pdfNotice && (
        <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{pdfNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPdfNotice('')}
            className="text-emerald-700 hover:text-emerald-900 p-0.5"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Executive 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200/80 border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'నికర అమ్మకాలు' : 'Net Sales'}
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatCurrency(summary.netSales)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {summary.invoices} {lang === 'te' ? 'బిల్లులు' : 'bills'} · Avg {formatCompactINR(summary.avgBill)}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'వసూలైన మొత్తం' : 'Collected'}
            </span>
            <Wallet className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-emerald-700">
            {formatCurrency(summary.totalCollected)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {summary.collectionRate}% {lang === 'te' ? 'వసూలు రేటు' : 'collection'} · GST{' '}
            {formatCompactINR(summary.totalGst)}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'అమ్మకాల రిటర్న్స్' : 'Sales Returns'}
            </span>
            <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatCurrency(summary.totalReturns)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {summary.returnsCount} {lang === 'te' ? 'రిటర్న్ ఎంట్రీలు' : 'entries'} · Gross{' '}
            {formatCompactINR(summary.grossSales)}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {lang === 'te' ? 'బాకీ మొత్తం' : 'Credit Due'}
            </span>
            <AlertCircle
              className={`w-4 h-4 shrink-0 ${
                summary.totalDue > 0 ? 'text-rose-600' : 'text-slate-500'
              }`}
            />
          </div>
          <div
            className={`mt-2.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight ${
              summary.totalDue > 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatCurrency(summary.totalDue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {summary.totalDue > 0
              ? lang === 'te'
                ? 'కస్టమర్ వసూలు పెండింగ్'
                : 'Pending customer dues'
              : lang === 'te'
                ? 'అన్నీ చెల్లించబడ్డాయి'
                : 'All invoices settled'}
          </div>
        </div>
      </div>

      {/* 30-Day Revenue Trend + Payment Split & Highlights */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* 30-Day Revenue Trend (8 cols) */}
        <div className="xl:col-span-8 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {lang === 'te' ? 'అమ్మకాల ధోరణి (చివరి 30 రోజులు)' : 'Sales Trend (Last 30 Days)'}
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'te'
                  ? '5-రోజుల ఆదాయ వేగం మరియు బిల్లుల సంఖ్య'
                  : '5-day rolling revenue trajectory and bill volume'}
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono-num">
              30d Total:{' '}
              <span className="font-semibold text-slate-900">
                {formatCurrency(round2(chartData.reduce((a, b) => a + b.sales, 0)))}
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesTrendGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactINR}
                />
                <Tooltip
                  cursor={{ stroke: '#94A3B8', strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload;
                    if (!row) return null;
                    return (
                      <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs min-w-[180px]">
                        <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100">
                          {row.rangeLabel}
                        </div>
                        <div className="space-y-1 font-mono-num tabular-nums">
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-600">Revenue</span>
                            <span className="font-bold text-emerald-700">
                              {formatCurrency(row.sales)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-600">Invoices</span>
                            <span className="font-semibold text-slate-900">{row.bills}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#059669"
                  strokeWidth={2.2}
                  fill="url(#salesTrendGradient)"
                  activeDot={{ r: 5, fill: '#059669', strokeWidth: 2, stroke: '#fff' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment Split & Period Highlights (4 cols) */}
        <div className="xl:col-span-4 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div>
            <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'చెల్లింపు విధానాలు' : 'Payment Mode Split'}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te' ? 'ఎంచుకున్న కాలం ఆధారంగా' : 'Share of gross sales in selected period'}
            </p>

            <div className="mt-4 space-y-3">
              {summary.paymentModes.map((pm) => {
                const pct =
                  summary.grossSales > 0 ? Math.round((pm.amount / summary.grossSales) * 100) : 0;
                return (
                  <div key={pm.mode} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                        <span className={`w-2 h-2 rounded-full ${pm.dotClass}`} />
                        {pm.mode}
                      </span>
                      <span className="font-mono-num tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {formatCurrency(pm.amount)}
                        </span>
                        <span className="text-slate-600 ml-2">{pct}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pm.barClass} transition-all duration-300`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top Performers */}
          <div className="border-t border-slate-100 pt-3.5 space-y-2 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              {lang === 'te' ? 'అగ్ర గణాంకాలు' : 'Period Highlights'}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">
                {lang === 'te' ? 'టాప్ మందు' : 'Top Product'}
              </span>
              <span className="font-semibold text-slate-900 truncate text-right">
                {topProduct ? `${topProduct.name} (${formatCompactINR(topProduct.revenue)})` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">
                {lang === 'te' ? 'టాప్ కస్టమర్' : 'Top Customer'}
              </span>
              <span className="font-semibold text-slate-900 truncate text-right">
                {topCustomer ? `${topCustomer.name} (${formatCompactINR(topCustomer.revenue)})` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">
                {lang === 'te' ? 'టాప్ సిబ్బంది' : 'Top Biller'}
              </span>
              <span className="font-semibold text-slate-900 truncate text-right">
                {topEmployee ? `${topEmployee.name} (${topEmployee.bills} ${topEmployee.bills === 1 ? 'bill' : 'bills'})` : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* High-Density Searchable Breakdown Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Sales breakdown tabs"
            className="inline-flex flex-wrap items-center gap-1.5 bg-gradient-to-r from-teal-50 via-emerald-50/70 to-sky-50/70 border border-teal-200 rounded-xl shadow-xs p-1.5 self-start"
          >
            {breakdownOptions.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    setSearchQuery('');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-teal-950/80 hover:text-teal-950 hover:bg-white/85'
                  }`}
                >
                  {item.label}{' '}
                  <span className={`font-mono-num ml-1 ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'te'
                  ? 'పేరుతో వెతకండి...'
                  : `Filter ${tab === 'category' ? 'categories' : `${tab}s`}...`
              }
              className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="text-left px-5 py-3 w-10">#</th>
                <th className="text-left px-3 py-3">
                  {tab === 'product'
                    ? lang === 'te'
                      ? 'మందు పేరు'
                      : 'Product'
                    : tab === 'category'
                      ? lang === 'te'
                        ? 'వర్గం'
                        : 'Category'
                      : tab === 'employee'
                        ? lang === 'te'
                          ? 'సిబ్బంది'
                          : 'Staff Member'
                        : lang === 'te'
                          ? 'కస్టమర్'
                          : 'Customer'}
                </th>
                <th className="text-right px-3 py-3">
                  {lang === 'te' ? 'యూనిట్లు' : 'Units'}
                </th>
                <th className="text-right px-3 py-3">
                  {lang === 'te' ? 'బిల్లులు' : 'Bills'}
                </th>
                <th className="text-right px-3 py-3 hidden sm:table-cell w-40">
                  {lang === 'te' ? 'వాటా' : 'Share'}
                </th>
                <th className="text-right px-5 py-3">
                  {lang === 'te' ? 'ఆదాయం (₹)' : 'Revenue'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 text-slate-500 mb-2">
                      {tab === 'employee' || tab === 'customer' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        <Receipt className="w-4 h-4" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-700">
                      {searchQuery
                        ? lang === 'te'
                          ? 'సరిపోయే ఫలితాలు లేవు'
                          : 'No matching entries found'
                        : lang === 'te'
                          ? 'ఈ కాలంలో అమ్మకాల రికార్డులు లేవు'
                          : 'No sales recorded in this period'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {searchQuery
                        ? lang === 'te'
                          ? 'మరొక పేరుతో ప్రయత్నించండి.'
                          : 'Try clearing or adjusting your search query.'
                        : lang === 'te'
                          ? 'వేరే తేదీ పరిధిని ఎంచుకోండి లేదా కొత్త బిల్లు సృష్టించండి.'
                          : 'Select a wider date range or create a new sales bill.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const sharePct =
                    activeTotalRevenue > 0
                      ? Math.round((row.revenue / activeTotalRevenue) * 100)
                      : 0;
                  return (
                    <tr
                      key={row.name}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-5 py-3 text-xs font-mono-num text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {row.name}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-700">
                        {row.qty.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num tabular-nums text-slate-600">
                        {row.bills.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 hidden sm:table-cell">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-600"
                              style={{ width: `${Math.min(100, sharePct)}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono-num tabular-nums text-slate-500 w-9 text-right">
                            {sharePct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right font-mono-num tabular-nums font-semibold text-slate-900">
                        {formatCurrency(row.revenue)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                <tr>
                  <td colSpan={2} className="px-5 py-3">
                    {lang === 'te' ? 'మొత్తం' : 'Total'}{' '}
                    <span className="font-normal text-slate-500 font-mono-num">
                      ({filteredRows.length})
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num tabular-nums">
                    {filteredTotals.qty.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num tabular-nums">
                    {filteredTotals.bills.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 hidden sm:table-cell text-right font-mono-num text-slate-500">
                    {activeTotalRevenue > 0
                      ? `${Math.round((filteredTotals.revenue / activeTotalRevenue) * 100)}%`
                      : '—'}
                  </td>
                  <td className="px-5 py-3 text-right font-mono-num tabular-nums text-emerald-700 font-bold">
                    {formatCurrency(filteredTotals.revenue)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
