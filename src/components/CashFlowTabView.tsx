import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PieSectorShapeProps,
  ReferenceLine,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Customer,
  ExpenseEntry,
  Language,
  PurchaseInvoice,
  SalesInvoice,
  SalesReturn,
} from '../types';
import { formatCurrency, formatDateShort, round2 } from '../utils/calculations';
import { DailyCashClosingCard } from './DailyCashClosingCard';
import { AnimatedNumber } from './AnimatedNumber';

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

interface CashFlowTabViewProps {
  shopId: string;
  operatorName: string;
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  expenses: ExpenseEntry[];
  customers: Customer[];
  startISO: string;
  endISO: string;
  lang: Language;
}

export function CashFlowTabView({
  shopId,
  operatorName,
  sales,
  salesReturns,
  purchases,
  expenses,
  customers,
  startISO,
  endISO,
  lang,
}: CashFlowTabViewProps) {
  const [hoveredMode, setHoveredMode] = useState<string | null>(null);

  const flow = useMemo(() => {
    const inRange = (raw?: string) => {
      const iso = (raw || '').slice(0, 10);
      return Boolean(iso && iso >= startISO && iso <= endISO);
    };

    let cashSales = 0;
    let upiSales = 0;
    let creditBilled = 0;
    let saleCount = 0;

    for (const s of sales) {
      if (!inRange(s.invoiceDate)) continue;
      saleCount += 1;
      if (s.paymentMode === 'Cash') {
        cashSales = round2(cashSales + (s.cashAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'UPI') {
        upiSales = round2(upiSales + (s.upiAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'Credit') {
        creditBilled = round2(creditBilled + (s.creditAmount || s.grandTotal || 0));
      } else if (s.paymentMode === 'Split') {
        cashSales = round2(cashSales + (s.cashAmount || 0));
        upiSales = round2(upiSales + (s.upiAmount || 0));
        creditBilled = round2(creditBilled + (s.creditAmount || 0));
      }
    }

    let otherCashIn = 0;
    let otherUpiIn = 0;
    let otherBankIn = 0;
    let cashExpenses = 0;
    let digitalExpenses = 0;

    for (const e of expenses) {
      if (!inRange(e.date)) continue;
      const amt = e.amount || 0;
      if (e.entryType === 'other_income') {
        if (e.paymentMode === 'Cash') otherCashIn = round2(otherCashIn + amt);
        else if (e.paymentMode === 'UPI') otherUpiIn = round2(otherUpiIn + amt);
        else otherBankIn = round2(otherBankIn + amt);
      } else {
        if (e.paymentMode === 'Cash') cashExpenses = round2(cashExpenses + amt);
        else digitalExpenses = round2(digitalExpenses + amt);
      }
    }

    let purchasesCash = 0;
    let purchasesDigital = 0;
    let purchasesCredit = 0;
    let purchaseCount = 0;

    for (const p of purchases) {
      if (!inRange(p.invoiceDate) && !inRange(p.entryDate)) continue;
      purchaseCount += 1;
      const amt = p.grandTotal || 0;
      if (p.paymentMode === 'Cash') purchasesCash = round2(purchasesCash + amt);
      else if (p.paymentMode === 'Credit') purchasesCredit = round2(purchasesCredit + amt);
      else purchasesDigital = round2(purchasesDigital + amt);
    }

    const salesRefunds = round2(
      salesReturns
        .filter((r) => inRange(r.returnDate))
        .reduce((acc, r) => acc + (r.totalRefund || 0), 0)
    );

    const totalSalesCollected = round2(cashSales + upiSales);
    const totalOtherIncome = round2(otherCashIn + otherUpiIn + otherBankIn);
    const totalInflows = round2(totalSalesCollected + totalOtherIncome);

    const totalPurchasesPaid = round2(purchasesCash + purchasesDigital);
    const totalExpenses = round2(cashExpenses + digitalExpenses);
    const totalOutflows = round2(totalPurchasesPaid + totalExpenses + salesRefunds);

    const netCashFlow = round2(totalInflows - totalOutflows);
    const totalReceivables = round2(
      customers
        .filter((c) => c.status === 'active')
        .reduce((acc, c) => acc + (c.outstandingBalance || 0), 0)
    );

    const cashInMix = round2(cashSales + otherCashIn);
    const upiInMix = round2(upiSales + otherUpiIn);

    const barData = [
      {
        name: lang === 'te' ? 'అమ్మకాల వసూలు' : 'Sales In',
        amount: totalSalesCollected,
        kind: 'inflow' as const,
        color: '#059669',
      },
      {
        name: lang === 'te' ? 'ఇతర ఆదాయం' : 'Other In',
        amount: totalOtherIncome,
        kind: 'inflow' as const,
        color: '#0D9488',
      },
      {
        name: lang === 'te' ? 'కొనుగోళ్లు' : 'Purchases',
        amount: totalPurchasesPaid,
        kind: 'outflow' as const,
        color: '#D97706',
      },
      {
        name: lang === 'te' ? 'ఖర్చులు' : 'Expenses',
        amount: totalExpenses,
        kind: 'outflow' as const,
        color: '#E11D48',
      },
      {
        name: lang === 'te' ? 'రిఫండ్స్' : 'Refunds',
        amount: salesRefunds,
        kind: 'outflow' as const,
        color: '#F97316',
      },
    ];

    const pieData = [
      {
        mode: lang === 'te' ? 'నగదు' : 'Cash',
        amount: cashInMix,
        color: '#059669',
        swatchClass: 'bg-emerald-600',
      },
      {
        mode: lang === 'te' ? 'UPI / డిజిటల్' : 'UPI / Digital',
        amount: upiInMix,
        color: '#4F46E5',
        swatchClass: 'bg-indigo-600',
      },
      {
        mode: lang === 'te' ? 'బ్యాంక్' : 'Bank Transfer',
        amount: otherBankIn,
        color: '#0284C7',
        swatchClass: 'bg-sky-600',
      },
    ].filter((r) => r.amount > 0);

    return {
      saleCount,
      purchaseCount,
      cashSales,
      upiSales,
      creditBilled,
      otherCashIn,
      otherDigitalIn: round2(otherUpiIn + otherBankIn),
      totalOtherIncome,
      totalSalesCollected,
      totalInflows,
      purchasesCash,
      purchasesDigital,
      purchasesCredit,
      totalPurchasesPaid,
      cashExpenses,
      digitalExpenses,
      totalExpenses,
      salesRefunds,
      totalOutflows,
      netCashFlow,
      totalReceivables,
      barData,
      pieData,
    };
  }, [sales, salesReturns, purchases, expenses, customers, startISO, endISO, lang]);

  const hoveredPie = hoveredMode
    ? flow.pieData.find((d) => d.mode === hoveredMode) || null
    : null;

  return (
    <div className="space-y-4 finance-card-stagger">
      {/* 4 Compact KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 finance-card-stagger">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800">
              {lang === 'te' ? 'మొత్తం క్యాష్ ఇన్' : 'Total Cash In'}
            </span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-emerald-950">
            <AnimatedNumber value={flow.totalInflows} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-emerald-700">
            {flow.saleCount} {flow.saleCount === 1 ? 'bill' : 'bills'} ·{' '}
            {lang === 'te' ? 'నగదు + UPI' : 'Cash + UPI'}
          </p>
        </div>

        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-800">
              {lang === 'te' ? 'మొత్తం క్యాష్ అవుట్' : 'Total Cash Out'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-rose-900">
            <AnimatedNumber value={flow.totalOutflows} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-rose-700">
            {lang === 'te' ? 'కొనుగోలు' : 'Purchases'} {formatCompactINR(flow.totalPurchasesPaid)} ·{' '}
            {lang === 'te' ? 'ఖర్చు' : 'Exp'} {formatCompactINR(flow.totalExpenses)}
          </p>
        </div>

        <div
          className={`border rounded-xl p-3.5 summary-card-hover ${
            flow.netCashFlow >= 0
              ? 'bg-teal-50/80 border-teal-300'
              : 'bg-rose-50/80 border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                flow.netCashFlow >= 0 ? 'text-teal-800' : 'text-rose-800'
              }`}
            >
              {lang === 'te' ? 'నికర క్యాష్ ఫ్లో' : 'Net Cash Flow'}
            </span>
            {flow.netCashFlow >= 0 ? (
              <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
            )}
          </div>
          <p
            className={`mt-1.5 font-mono-num tabular-nums text-xl font-bold ${
              flow.netCashFlow >= 0 ? 'text-teal-950' : 'text-rose-700'
            }`}
          >
            <AnimatedNumber
              value={flow.netCashFlow}
              prefix={flow.netCashFlow > 0 ? '+' : ''}
              format={formatCurrency}
            />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-slate-600">
            {formatDateShort(startISO)} – {formatDateShort(endISO)}
          </p>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-800">
              {lang === 'te' ? 'బాకీ / క్రెడిట్' : 'Credit Pending'}
            </span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-amber-950">
            <AnimatedNumber value={flow.totalReceivables} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-amber-800">
            {lang === 'te' ? 'ఈ కాలం క్రెడిట్' : 'Period credit'} {formatCompactINR(flow.creditBilled)}
          </p>
        </div>
      </div>

      {/* Bar Chart + Pie Chart Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 finance-card-stagger">
        {/* Bar Chart: Cash Inflows vs Outflows */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 chart-card-enter">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {lang === 'te' ? 'క్యాష్ ఇన్ vs క్యాష్ అవుట్' : 'Cash In vs Cash Out'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatDateShort(startISO)} – {formatDateShort(endISO)}
              </p>
            </div>
            <span className="inline-flex items-center gap-3 text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                {lang === 'te' ? 'వచ్చినవి' : 'Inflow'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-600" />
                {lang === 'te' ? 'వెళ్లినవి' : 'Outflow'}
              </span>
            </span>
          </div>

          {flow.totalInflows === 0 && flow.totalOutflows === 0 ? (
            <div className="h-[250px] flex items-center justify-center text-xs text-slate-500">
              {lang === 'te'
                ? 'ఈ కాలంలో క్యాష్ ఫ్లో డేటా లేదు.'
                : 'No cash movement recorded in this period.'}
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flow.barData} margin={{ top: 10, right: 10, left: -8, bottom: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactINR}
                  />
                  <ReferenceLine y={0} stroke="#CBD5E1" />
                  <Tooltip
                    cursor={{ fill: 'rgba(14, 116, 144, 0.06)', radius: 6 }}
                    wrapperStyle={{ zIndex: 30, outline: 'none' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        name: string;
                        amount: number;
                        kind: 'inflow' | 'outflow';
                        color: string;
                      };
                      if (!row) return null;
                      const base = row.kind === 'inflow' ? flow.totalInflows : flow.totalOutflows;
                      const pct = base > 0 ? round2((row.amount / base) * 100) : 0;
                      return (
                        <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-cyan-600 rounded-xl shadow-xl p-3 text-xs min-w-[190px]">
                          <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: row.color }}
                              />
                              {row.name}
                            </span>
                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono-num">
                              {pct}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3 font-mono-num">
                            <span className="font-sans text-slate-500">
                              {row.kind === 'inflow' ? 'Cash In' : 'Cash Out'}
                            </span>
                            <span className="font-bold text-slate-900">
                              {formatCurrency(row.amount)}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="amount"
                    radius={[6, 6, 0, 0]}
                    barSize={38}
                    isAnimationActive={true}
                    animationBegin={80}
                    animationDuration={750}
                    animationEasing="ease-out"
                  >
                    {flow.barData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Pie Chart: Inflow Payment Mix */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
          <div className="mb-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'వసూళ్ల విధానం (పై చార్ట్)' : 'Inflow Payment Mix'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te' ? 'నగదు vs UPI vs బ్యాంక్' : 'Cash vs UPI vs Bank collected'}
            </p>
          </div>

          {flow.pieData.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
              {lang === 'te' ? 'వసూళ్లు నమోదు కాలేదు.' : 'No collected inflows in this period.'}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-3">
              <div className="relative h-[195px] w-full max-w-[230px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart onMouseLeave={() => setHoveredMode(null)}>
                    <Pie
                      data={flow.pieData}
                      dataKey="amount"
                      nameKey="mode"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={78}
                      paddingAngle={2.5}
                      strokeWidth={0}
                      isAnimationActive={true}
                      animationBegin={100}
                      animationDuration={800}
                      animationEasing="ease-out"
                      shape={(props: PieSectorShapeProps) => {
                        const row = flow.pieData[props.index];
                        const isHovered = hoveredMode !== null && row?.mode === hoveredMode;
                        const isDimmed = hoveredMode !== null && !isHovered;
                        return (
                          <g
                            className="pie-slice-smooth cursor-pointer"
                            style={{ opacity: isDimmed ? 0.38 : 1 }}
                            onMouseEnter={() => row && setHoveredMode(row.mode)}
                            onMouseLeave={() => setHoveredMode(null)}
                          >
                            {isHovered && (
                              <Sector
                                cx={props.cx}
                                cy={props.cy}
                                innerRadius={props.innerRadius}
                                outerRadius={Number(props.outerRadius || 78) + 9}
                                startAngle={props.startAngle}
                                endAngle={props.endAngle}
                                fill={row.color}
                                fillOpacity={0.18}
                              />
                            )}
                            <Sector
                              cx={props.cx}
                              cy={props.cy}
                              innerRadius={isHovered ? Number(props.innerRadius || 56) - 2 : props.innerRadius}
                              outerRadius={isHovered ? Number(props.outerRadius || 78) + 5 : props.outerRadius}
                              startAngle={props.startAngle}
                              endAngle={props.endAngle}
                              fill={row?.color || '#059669'}
                            />
                          </g>
                        );
                      }}
                    />
                    <Tooltip
                      wrapperStyle={{ zIndex: 30, outline: 'none' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as {
                          mode: string;
                          amount: number;
                          color: string;
                        };
                        if (!row) return null;
                        const pct =
                          flow.totalInflows > 0
                            ? round2((row.amount / flow.totalInflows) * 100)
                            : 0;
                        return (
                          <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-emerald-600 rounded-xl shadow-xl p-2.5 text-xs min-w-[160px]">
                            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-100">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.mode}
                              </span>
                              <span className="font-mono-num font-bold text-emerald-700">
                                {pct}%
                              </span>
                            </div>
                            <div className="font-mono-num font-bold text-slate-900 text-right">
                              {formatCurrency(row.amount)}
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-2 text-center">
                  <span className="text-[11px] font-medium text-slate-500 truncate max-w-[100px]">
                    {hoveredPie ? hoveredPie.mode : lang === 'te' ? 'మొత్తం' : 'Collected'}
                  </span>
                  <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 mt-0.5">
                    {formatCompactINR(hoveredPie ? hoveredPie.amount : flow.totalInflows)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-1.5" onMouseLeave={() => setHoveredMode(null)}>
                {flow.pieData.map((row) => {
                  const pct =
                    flow.totalInflows > 0 ? round2((row.amount / flow.totalInflows) * 100) : 0;
                  const active = hoveredMode === row.mode;
                  return (
                    <div
                      key={row.mode}
                      onMouseEnter={() => setHoveredMode(row.mode)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                        active ? 'bg-slate-100' : 'hover:bg-slate-50'
                      } ${hoveredMode && !active ? 'opacity-55' : 'opacity-100'}`}
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800 truncate">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.swatchClass}`} />
                        {row.mode}
                      </span>
                      <span className="font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(row.amount)}{' '}
                        <span className="text-slate-500 font-normal">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Concise Cash Flow Statement Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-cyan-700 shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'క్యాష్ ఫ్లో నివేదిక' : 'Cash Flow Statement'}
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-mono-num">
            {formatDateShort(startISO)} – {formatDateShort(endISO)}
          </span>
        </div>

        <div className="px-5 py-2 divide-y divide-slate-100 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-700">
              {lang === 'te' ? 'నగదు అమ్మకాల వసూలు' : 'Cash Sales Collected'}
            </span>
            <span className="font-mono-num tabular-nums font-medium text-emerald-700">
              + {formatCurrency(flow.cashSales)}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-700">
              {lang === 'te' ? 'UPI / డిజిటల్ అమ్మకాల వసూలు' : 'UPI / Digital Sales Collected'}
            </span>
            <span className="font-mono-num tabular-nums font-medium text-emerald-700">
              + {formatCurrency(flow.upiSales)}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-700">
              {lang === 'te' ? 'ఇతర ఆదాయం' : 'Other Income Received'}
            </span>
            <span className="font-mono-num tabular-nums font-medium text-emerald-700">
              + {formatCurrency(flow.totalOtherIncome)}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-600 pl-3">
              {lang === 'te' ? 'తగ్గింపు: కొనుగోళ్ల చెల్లింపు' : 'Less: Supplier Purchases Paid'}
              {flow.purchasesCredit > 0 && (
                <span className="ml-1.5 text-[11px] text-slate-400">
                  ({lang === 'te' ? 'క్రెడిట్ మినహా' : 'excl.'} {formatCompactINR(flow.purchasesCredit)} credit)
                </span>
              )}
            </span>
            <span className="font-mono-num tabular-nums text-rose-600">
              − {formatCurrency(flow.totalPurchasesPaid)}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-600 pl-3">
              {lang === 'te' ? 'తగ్గింపు: నిర్వహణ ఖర్చులు' : 'Less: Operating Expenses'}
            </span>
            <span className="font-mono-num tabular-nums text-rose-600">
              − {formatCurrency(flow.totalExpenses)}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-600 pl-3">
              {lang === 'te' ? 'తగ్గింపు: అమ్మకాల రిఫండ్స్' : 'Less: Sales Return Refunds'}
            </span>
            <span className="font-mono-num tabular-nums text-rose-600">
              − {formatCurrency(flow.salesRefunds)}
            </span>
          </div>
        </div>

        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-4 ${
            flow.netCashFlow >= 0
              ? 'bg-teal-50/80 border-teal-200'
              : 'bg-rose-50/80 border-rose-200'
          }`}
        >
          <span
            className={`text-sm font-bold ${
              flow.netCashFlow >= 0 ? 'text-teal-950' : 'text-rose-950'
            }`}
          >
            {lang === 'te' ? 'నికర క్యాష్ ఫ్లో' : 'Net Cash Flow'}
          </span>
          <span
            className={`font-mono-num tabular-nums text-lg sm:text-xl font-bold ${
              flow.netCashFlow >= 0 ? 'text-teal-800' : 'text-rose-700'
            }`}
          >
            {flow.netCashFlow > 0 ? '+' : ''}
            {formatCurrency(flow.netCashFlow)}
          </span>
        </div>
      </div>

      {/* Daily Cash-in-Hand Closing (moved from Summary tab) */}
      <DailyCashClosingCard
        shopId={shopId}
        operatorName={operatorName}
        sales={sales}
        salesReturns={salesReturns}
        expenses={expenses}
        lang={lang}
      />
    </div>
  );
}
