import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Layers,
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
import { useShop } from '../context/ShopContext';
import { formatCurrency, formatDateShort, round2 } from '../utils/calculations';
import { AnimatedNumber } from './AnimatedNumber';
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
  const [hoveredGst, setHoveredGst] = useState<string | null>(null);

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
    <div className="space-y-4 finance-card-stagger">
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 finance-card-stagger">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800">
              {lang === 'te' ? 'అవుట్‌పుట్ GST (అమ్మకాలు)' : 'Output GST (Sales)'}
            </span>
            <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-emerald-950">
            <AnimatedNumber value={report.netOutputSummary.netOutputGst} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-emerald-700/90">
            Taxable {formatCurrency(report.netOutputSummary.netTaxableSales)} ·{' '}
            {report.salesSummary.invoiceCount} bills
          </p>
        </div>

        <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-violet-800">
              {lang === 'te' ? 'ఇన్‌పుట్ GST (కొనుగోళ్లు)' : 'Input GST / ITC (Purchases)'}
            </span>
            <ShoppingBag className="w-4 h-4 text-violet-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-violet-950">
            <AnimatedNumber value={report.purchaseSummary.inputGst} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-violet-700/90">
            Taxable {formatCurrency(report.purchaseSummary.taxablePurchases)} ·{' '}
            {report.purchaseSummary.invoiceCount} bills
          </p>
        </div>

        <div
          className={`border rounded-xl p-3.5 summary-card-hover ${
            netPayable > 0
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-teal-50/80 border-teal-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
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
            </span>
            <Calculator
              className={`w-4 h-4 shrink-0 ${
                netPayable > 0 ? 'text-rose-600' : 'text-teal-700'
              }`}
            />
          </div>
          <p
            className={`mt-1.5 font-mono-num tabular-nums text-xl font-bold ${
              netPayable > 0 ? 'text-rose-800' : 'text-teal-900'
            }`}
          >
            <AnimatedNumber value={Math.abs(netPayable)} format={formatCurrency} />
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

        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 summary-card-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-900">
              {lang === 'te' ? 'రిటర్న్స్ / క్రెడిట్ నోట్లు' : 'Sales Returns (CN)'}
            </span>
            <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="mt-1.5 font-mono-num tabular-nums text-xl font-bold text-amber-950">
            <AnimatedNumber value={report.returnsSummary.returnGst} format={formatCurrency} />
          </p>
          <p className="mt-0.5 text-[11px] font-mono-num text-amber-800/90">
            {report.returnsSummary.returnCount} credit notes · Refund{' '}
            {formatCurrency(report.returnsSummary.totalRefund)}
          </p>
        </div>
      </div>

      {/* GST Bar Chart + Pie Chart Row */}
      {(() => {
        const formatCompact = (v: number) => {
          const abs = Math.abs(v);
          const sign = v < 0 ? '-' : '';
          if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
          if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
          return `${sign}₹${Math.round(abs)}`;
        };
        const outCgst = round2(report.netOutputSummary.netOutputCgst || 0);
        const outSgst = round2(report.netOutputSummary.netOutputSgst || 0);
        const inCgst = round2(report.purchaseSummary.inputCgst || 0);
        const inSgst = round2(report.purchaseSummary.inputSgst || 0);

        const gstBars = [
          {
            name: lang === 'te' ? 'అవుట్‌పుట్ GST' : 'Output GST',
            amount: round2(report.netOutputSummary.netOutputGst),
            color: '#059669',
          },
          {
            name: lang === 'te' ? 'ఇన్‌పుట్ ITC' : 'Input ITC',
            amount: round2(report.purchaseSummary.inputGst),
            color: '#7C3AED',
          },
          {
            name: lang === 'te' ? 'రిటర్న్ GST' : 'Returns GST',
            amount: round2(report.returnsSummary.returnGst),
            color: '#D97706',
          },
          {
            name: netPayable > 0 ? (lang === 'te' ? 'చెల్లించాల్సినది' : 'Net Payable') : (lang === 'te' ? 'ITC మిగులు' : 'ITC Surplus'),
            amount: round2(Math.abs(netPayable)),
            color: netPayable > 0 ? '#E11D48' : '#0D9488',
          },
        ];

        const gstPie = [
          { label: 'Output CGST', amount: Math.max(0, outCgst), color: '#059669', swatchClass: 'bg-emerald-600' },
          { label: 'Output SGST', amount: Math.max(0, outSgst), color: '#14B8A6', swatchClass: 'bg-teal-500' },
          { label: 'Input CGST', amount: Math.max(0, inCgst), color: '#7C3AED', swatchClass: 'bg-violet-600' },
          { label: 'Input SGST', amount: Math.max(0, inSgst), color: '#6366F1', swatchClass: 'bg-indigo-500' },
        ].filter((r) => r.amount > 0);
        const pieTotal = round2(gstPie.reduce((a, b) => a + b.amount, 0));
        const hoveredRow = hoveredGst ? gstPie.find((d) => d.label === hoveredGst) || null : null;

        return (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 chart-card-enter">
              <div className="mb-3">
                <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te' ? 'GST పోలిక (బార్ చార్ట్)' : 'GST Liability Comparison'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {report.monthLabel} · Output vs Input ITC vs Net
                </p>
              </div>
              {report.netOutputSummary.netOutputGst === 0 && report.purchaseSummary.inputGst === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
                  No GST activity in {report.monthLabel}.
                </div>
              ) : (
                <div className="h-[235px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={gstBars} margin={{ top: 8, right: 10, left: -8, bottom: 4 }}>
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
                        tickFormatter={formatCompact}
                      />
                      <ReferenceLine y={0} stroke="#CBD5E1" />
                      <Tooltip
                        cursor={{ fill: 'rgba(124, 58, 237, 0.06)', radius: 6 }}
                        wrapperStyle={{ zIndex: 30, outline: 'none' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0]?.payload as { name: string; amount: number; color: string };
                          if (!row) return null;
                          return (
                            <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-violet-600 rounded-xl shadow-xl p-2.5 text-xs min-w-[165px]">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900 pb-1 mb-1 border-b border-slate-100">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.name}
                              </div>
                              <div className="font-mono-num font-bold text-slate-900 text-right">
                                {formatCurrency(row.amount)}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="amount"
                        radius={[6, 6, 0, 0]}
                        barSize={40}
                        isAnimationActive={true}
                        animationBegin={80}
                        animationDuration={750}
                        animationEasing="ease-out"
                      >
                        {gstBars.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="xl:col-span-5 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between chart-card-enter">
              <div className="mb-2">
                <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te' ? 'GST విభజన (పై చార్ట్)' : 'GST Component Mix'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  CGST &amp; SGST across Sales and Purchases
                </p>
              </div>
              {gstPie.length === 0 ? (
                <div className="h-[210px] flex items-center justify-center text-xs text-slate-500">
                  No CGST/SGST entries in {report.monthLabel}.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-3">
                  <div className="relative h-[175px] w-full max-w-[205px] shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart onMouseLeave={() => setHoveredGst(null)}>
                        <Pie
                          data={gstPie}
                          dataKey="amount"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={70}
                          paddingAngle={2.5}
                          strokeWidth={0}
                          isAnimationActive={true}
                          animationBegin={100}
                          animationDuration={800}
                          animationEasing="ease-out"
                          shape={(props: PieSectorShapeProps) => {
                            const row = gstPie[props.index];
                            const isHovered = hoveredGst !== null && row?.label === hoveredGst;
                            const isDimmed = hoveredGst !== null && !isHovered;
                            return (
                              <g
                                className="pie-slice-smooth cursor-pointer"
                                style={{ opacity: isDimmed ? 0.38 : 1 }}
                                onMouseEnter={() => row && setHoveredGst(row.label)}
                                onMouseLeave={() => setHoveredGst(null)}
                              >
                                {isHovered && (
                                  <Sector
                                    cx={props.cx}
                                    cy={props.cy}
                                    innerRadius={props.innerRadius}
                                    outerRadius={Number(props.outerRadius || 70) + 8}
                                    startAngle={props.startAngle}
                                    endAngle={props.endAngle}
                                    fill={row.color}
                                    fillOpacity={0.18}
                                  />
                                )}
                                <Sector
                                  cx={props.cx}
                                  cy={props.cy}
                                  innerRadius={isHovered ? Number(props.innerRadius || 50) - 2 : props.innerRadius}
                                  outerRadius={isHovered ? Number(props.outerRadius || 70) + 5 : props.outerRadius}
                                  startAngle={props.startAngle}
                                  endAngle={props.endAngle}
                                  fill={row?.color || '#7C3AED'}
                                />
                              </g>
                            );
                          }}
                        />
                        <Tooltip
                          wrapperStyle={{ zIndex: 30, outline: 'none' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as { label: string; amount: number; color: string };
                            if (!row) return null;
                            const pct = pieTotal > 0 ? round2((row.amount / pieTotal) * 100) : 0;
                            return (
                              <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200 border-t-[3px] border-t-violet-600 rounded-xl shadow-xl p-2.5 text-xs min-w-[155px]">
                                <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-100">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                                    {row.label}
                                  </span>
                                  <span className="font-mono-num font-bold text-violet-700">{pct}%</span>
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
                      <span className="text-[11px] font-medium text-slate-500 truncate max-w-[90px]">
                        {hoveredRow ? hoveredRow.label : 'Total Tax'}
                      </span>
                      <span className="font-mono-num tabular-nums text-xs font-bold text-slate-900 mt-0.5">
                        {formatCompact(hoveredRow ? hoveredRow.amount : pieTotal)}
                      </span>
                    </div>
                  </div>
                  <div className="w-full space-y-1" onMouseLeave={() => setHoveredGst(null)}>
                    {gstPie.map((row) => {
                      const pct = pieTotal > 0 ? round2((row.amount / pieTotal) * 100) : 0;
                      const active = hoveredGst === row.label;
                      return (
                        <div
                          key={row.label}
                          onMouseEnter={() => setHoveredGst(row.label)}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                            active ? 'bg-slate-100' : 'hover:bg-slate-50'
                          } ${hoveredGst && !active ? 'opacity-55' : 'opacity-100'}`}
                        >
                          <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.swatchClass}`} />
                            {row.label}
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
        );
      })()}

      {/* Direct Individual CSV & Excel Download Cards for Monthly Sales & Purchases */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 finance-card-stagger">
        <div className="bg-white border border-emerald-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 summary-card-hover">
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

        <div className="bg-white border border-violet-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 summary-card-hover">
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
