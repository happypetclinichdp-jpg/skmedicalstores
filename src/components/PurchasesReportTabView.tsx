import React, { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Receipt, ShoppingBag, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  PieSectorShapeProps,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Language, PurchaseInvoice } from '../types';
import { formatCurrency, formatDateShort, round2 } from '../utils/calculations';
import { AnimatedNumber } from './AnimatedNumber';

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

const MODE_COLORS: Record<string, { hex: string; swatchClass: string }> = {
  Cash: { hex: '#059669', swatchClass: 'bg-emerald-600' },
  UPI: { hex: '#4F46E5', swatchClass: 'bg-indigo-600' },
  'Bank Transfer': { hex: '#0284C7', swatchClass: 'bg-sky-600' },
  Credit: { hex: '#D97706', swatchClass: 'bg-amber-600' },
};

interface PurchasesReportTabViewProps {
  purchases: PurchaseInvoice[];
  startISO: string;
  endISO: string;
  lang: Language;
  onOpenPurchases: () => void;
  hideHeader?: boolean;
}

export function PurchasesReportTabView({
  purchases,
  startISO,
  endISO,
  lang,
  onOpenPurchases,
  hideHeader = false,
}: PurchasesReportTabViewProps) {
  const [hoveredMode, setHoveredMode] = useState<string | null>(null);

  const analytics = useMemo(() => {
    const inRange = (raw?: string) => {
      const iso = (raw || '').slice(0, 10);
      return Boolean(iso && iso >= startISO && iso <= endISO);
    };

    const scoped = purchases.filter(
      (p) => inRange(p.entryDate) || inRange(p.invoiceDate)
    );
    const totalAmount = round2(scoped.reduce((a, p) => a + (p.grandTotal || 0), 0));
    const totalTaxable = round2(scoped.reduce((a, p) => a + (p.taxableTotal || 0), 0));
    const totalGst = round2(
      scoped.reduce((a, p) => a + (p.totalCgst || 0) + (p.totalSgst || 0), 0)
    );
    const avgBill = scoped.length > 0 ? round2(totalAmount / scoped.length) : 0;

    const supMap = new Map<string, { name: string; fullName: string; total: number; bills: number }>();
    const modeMap = new Map<string, number>();

    for (const p of scoped) {
      const rawName = (p.supplierName || 'Supplier').trim();
      const shortName = rawName.length > 14 ? `${rawName.slice(0, 13)}…` : rawName;
      const cur = supMap.get(rawName) || { name: shortName, fullName: rawName, total: 0, bills: 0 };
      cur.total = round2(cur.total + (p.grandTotal || 0));
      cur.bills += 1;
      supMap.set(rawName, cur);

      const mode = p.paymentMode || 'Cash';
      modeMap.set(mode, round2((modeMap.get(mode) || 0) + (p.grandTotal || 0)));
    }

    const supplierBars = Array.from(supMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 7);

    const paymentPie = Array.from(modeMap.entries())
      .map(([mode, amount]) => ({
        mode,
        amount,
        color: MODE_COLORS[mode]?.hex || '#64748B',
        swatchClass: MODE_COLORS[mode]?.swatchClass || 'bg-slate-500',
      }))
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    return {
      scoped,
      totalAmount,
      totalTaxable,
      totalGst,
      avgBill,
      supplierBars,
      paymentPie,
    };
  }, [purchases, startISO, endISO]);

  const hoveredPie = hoveredMode
    ? analytics.paymentPie.find((d) => d.mode === hoveredMode) || null
    : null;

  return (
    <div className="space-y-4">
      {/* Header row (optional when wrapped by DashboardView panel header) */}
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Receipt className="w-4 h-4 text-amber-700 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {lang === 'te' ? 'కొనుగోళ్ల రిపోర్ట్' : 'Purchases Report'}
            </h2>
            <span className="text-xs text-slate-500 font-mono-num">
              {formatDateShort(startISO)} – {formatDateShort(endISO)}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPurchases}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 cursor-pointer transition-colors"
          >
            <span>{lang === 'te' ? 'కొనుగోళ్లు తెరవండి' : 'Open Purchases'}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      )}

      {/* 4 Compact KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 finance-card-stagger">
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-800">
              {lang === 'te' ? 'మొత్తం కొనుగోళ్లు' : 'Total Purchases'}
            </span>
            <ShoppingBag className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-amber-950">
            <AnimatedNumber value={analytics.totalAmount} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-amber-700">
            {analytics.scoped.length} {analytics.scoped.length === 1 ? 'bill' : 'bills'}
          </p>
        </div>

        <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {lang === 'te' ? 'ట్యాక్సబుల్ విలువ' : 'Taxable Value'}
            </span>
            <Receipt className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-slate-900">
            <AnimatedNumber value={analytics.totalTaxable} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-slate-500">
            {lang === 'te' ? 'GST మినహా' : 'Excl. GST'}
          </p>
        </div>

        <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-violet-800">
              {lang === 'te' ? 'ఇన్‌పుట్ GST (ITC)' : 'Input GST (ITC)'}
            </span>
            <Calculator className="w-4 h-4 text-violet-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-violet-950">
            <AnimatedNumber value={analytics.totalGst} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-violet-700">
            CGST + SGST
          </p>
        </div>

        <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-sky-800">
              {lang === 'te' ? 'సగటు బిల్లు' : 'Avg Bill Value'}
            </span>
            <TrendingUp className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-sky-950">
            <AnimatedNumber value={analytics.avgBill} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-sky-700">
            {analytics.supplierBars.length} {lang === 'te' ? 'సప్లయర్లు' : 'suppliers'}
          </p>
        </div>
      </div>

      {/* Bar Chart + Pie Chart Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 finance-card-stagger">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 chart-card-enter">
          <div className="mb-3">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'సప్లయర్ల వారీ కొనుగోళ్లు' : 'Top Suppliers'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te' ? 'బిల్లు మొత్తం (₹)' : 'Purchase invoice total by supplier'}
            </p>
          </div>
          {analytics.supplierBars.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              {lang === 'te'
                ? 'ఈ కాలంలో కొనుగోలు బిల్లులు లేవు.'
                : 'No purchase invoices in this period.'}
            </div>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.supplierBars}
                  margin={{ top: 8, right: 10, left: -8, bottom: 10 }}
                >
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
                  <Tooltip
                    cursor={{ fill: 'rgba(217, 119, 6, 0.08)', radius: 6 }}
                    wrapperStyle={{ zIndex: 30, outline: 'none' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        fullName: string;
                        total: number;
                        bills: number;
                      };
                      if (!row) return null;
                      const share =
                        analytics.totalAmount > 0
                          ? round2((row.total / analytics.totalAmount) * 100)
                          : 0;
                      return (
                        <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-amber-500 rounded-xl shadow-xl p-3 text-xs min-w-[190px]">
                          <div className="font-semibold text-slate-900 pb-1.5 mb-1.5 border-b border-slate-100">
                            {row.fullName}
                          </div>
                          <div className="space-y-1 font-mono-num">
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500">Total</span>
                              <span className="font-bold text-amber-800">
                                {formatCurrency(row.total)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500">Share</span>
                              <span className="font-semibold text-slate-800">
                                {share}% · {row.bills} {row.bills === 1 ? 'bill' : 'bills'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="total"
                    fill="#D97706"
                    radius={[6, 6, 0, 0]}
                    barSize={34}
                    isAnimationActive={true}
                    animationBegin={80}
                    animationDuration={750}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#B45309', stroke: '#92400E', strokeWidth: 1 }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
          <div className="mb-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'చెల్లింపు విధానం' : 'Payment Mode Mix'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te' ? 'నగదు · UPI · బ్యాంక్ · క్రెడిట్' : 'Cash · UPI · Bank · Credit'}
            </p>
          </div>
          {analytics.paymentPie.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
              {lang === 'te' ? 'డేటా లేదు.' : 'No payment data in this period.'}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-3">
              <div className="relative h-[190px] w-full max-w-[220px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart onMouseLeave={() => setHoveredMode(null)}>
                    <Pie
                      data={analytics.paymentPie}
                      dataKey="amount"
                      nameKey="mode"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={76}
                      paddingAngle={2.5}
                      strokeWidth={0}
                      isAnimationActive={true}
                      animationBegin={100}
                      animationDuration={800}
                      animationEasing="ease-out"
                      shape={(props: PieSectorShapeProps) => {
                        const row = analytics.paymentPie[props.index];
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
                                outerRadius={Number(props.outerRadius || 76) + 9}
                                startAngle={props.startAngle}
                                endAngle={props.endAngle}
                                fill={row.color}
                                fillOpacity={0.18}
                              />
                            )}
                            <Sector
                              cx={props.cx}
                              cy={props.cy}
                              innerRadius={isHovered ? Number(props.innerRadius || 54) - 2 : props.innerRadius}
                              outerRadius={isHovered ? Number(props.outerRadius || 76) + 5 : props.outerRadius}
                              startAngle={props.startAngle}
                              endAngle={props.endAngle}
                              fill={row?.color || '#D97706'}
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
                          analytics.totalAmount > 0
                            ? round2((row.amount / analytics.totalAmount) * 100)
                            : 0;
                        return (
                          <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-amber-500 rounded-xl shadow-xl p-2.5 text-xs min-w-[155px]">
                            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-100">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.mode}
                              </span>
                              <span className="font-mono-num font-bold text-amber-700">{pct}%</span>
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
                  <span className="text-[11px] font-medium text-slate-500 truncate max-w-[95px]">
                    {hoveredPie ? hoveredPie.mode : 'Total'}
                  </span>
                  <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900 mt-0.5">
                    {formatCompactINR(hoveredPie ? hoveredPie.amount : analytics.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-1.5" onMouseLeave={() => setHoveredMode(null)}>
                {analytics.paymentPie.map((row) => {
                  const pct =
                    analytics.totalAmount > 0
                      ? round2((row.amount / analytics.totalAmount) * 100)
                      : 0;
                  const active = hoveredMode === row.mode;
                  return (
                    <div
                      key={row.mode}
                      onMouseEnter={() => setHoveredMode(row.mode)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                        active ? 'bg-slate-100' : 'hover:bg-slate-50'
                      } ${hoveredMode && !active ? 'opacity-55' : 'opacity-100'}`}
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800">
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

      {/* Recent Purchase Bills Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-amber-50/40 flex items-center justify-between">
          <h3 className="text-xs sm:text-sm font-bold text-amber-950">
            {lang === 'te' ? 'ఇటీవలి కొనుగోలు బిల్లులు' : 'Purchase Bills'}
          </h3>
          <span className="text-xs font-mono-num text-slate-500">
            {analytics.scoped.length} {analytics.scoped.length === 1 ? 'bill' : 'bills'}
          </span>
        </div>
        {analytics.scoped.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No purchase invoices recorded in this period. Create a supplier bill in{' '}
            <strong className="text-slate-700">Purchases</strong>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Supplier Inv #</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Supplier</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Mode</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.scoped.slice(0, 8).map((p) => (
                  <tr key={p.id} className="hover:bg-amber-50/35 transition-colors">
                    <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{p.supplierInvoiceNo}</span>
                      <div className="text-[11px] text-slate-500">
                        {formatDateShort(p.invoiceDate)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 font-medium">
                      {p.supplierName}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                      {p.paymentMode} · {p.items.length} items
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold text-amber-900 whitespace-nowrap">
                      {formatCurrency(p.grandTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
