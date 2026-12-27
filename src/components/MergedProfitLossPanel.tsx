import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Calculator,
  Receipt,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { AppTab } from '../types';
import { t } from '../i18n/translations';
import { todayISO } from '../utils/calculations';
import { DashboardFinancialInventoryGraphs, GraphViewMode } from './DashboardFinancialInventoryGraphs';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
} from './FinancialTimelineControl';
import { InventoryFilterPayload } from './InventoryView';
import { MonthlyGstReportsPanel } from './MonthlyGstReportsPanel';
import { ProfitLossView } from './ProfitLossView';
import { SalesReportsView } from './SalesReportsView';

export type ProfitLossSubTab =
  | 'all'
  | 'sales_reports'
  | 'financials'
  | 'inventory'
  | 'statement'
  | 'gst_reports'
  | 'graphs';

type ConsolidatedReportTab = 'all' | 'sales_reports' | 'gst_reports';

interface Props {
  initialSubTab?: ProfitLossSubTab;
  onNavigate?: (tab: AppTab) => void;
  onOpenInventory?: (opts: InventoryFilterPayload) => void;
  timeline?: FinancialTimeline;
  onTimelineChange?: (next: FinancialTimeline) => void;
  customFrom?: string;
  customTo?: string;
  onCustomFromChange?: (iso: string) => void;
  onCustomToChange?: (iso: string) => void;
  hideTimelineControl?: boolean;
}

function normalizeConsolidatedTab(tab: ProfitLossSubTab): ConsolidatedReportTab {
  if (tab === 'sales_reports') return 'sales_reports';
  if (tab === 'gst_reports') return 'gst_reports';
  return 'all';
}

function resolveInitialGraphView(tab: ProfitLossSubTab): GraphViewMode {
  if (tab === 'financials' || tab === 'graphs') return 'financials';
  if (tab === 'inventory') return 'inventory';
  return 'overview';
}

export function MergedProfitLossPanel({
  initialSubTab = 'all',
  onNavigate,
  onOpenInventory,
  timeline: controlledTimeline,
  onTimelineChange,
  customFrom: controlledCustomFrom,
  customTo: controlledCustomTo,
  onCustomFromChange,
  onCustomToChange,
  hideTimelineControl = false,
}: Props) {
  const {
    lang,
    isAdmin,
    sales,
    salesReturns,
    purchases,
    expenses,
    products,
    batches,
  } = useShop();

  const [subTab, setSubTab] = useState<ConsolidatedReportTab>(() =>
    normalizeConsolidatedTab(initialSubTab)
  );
  const [graphScope, setGraphScope] = useState<GraphViewMode>(() =>
    resolveInitialGraphView(initialSubTab)
  );
  const [localTimeline, setLocalTimeline] = useState<FinancialTimeline>('30d');
  const [localCustomFrom, setLocalCustomFrom] = useState<string>(defaultCustomFromISO);
  const [localCustomTo, setLocalCustomTo] = useState<string>(todayISO);

  const timeline = controlledTimeline ?? localTimeline;
  const setTimeline = onTimelineChange ?? setLocalTimeline;
  const customFrom = controlledCustomFrom ?? localCustomFrom;
  const setCustomFrom = onCustomFromChange ?? setLocalCustomFrom;
  const customTo = controlledCustomTo ?? localCustomTo;
  const setCustomTo = onCustomToChange ?? setLocalCustomTo;

  useEffect(() => {
    setSubTab(normalizeConsolidatedTab(initialSubTab));
    setGraphScope(resolveInitialGraphView(initialSubTab));
  }, [initialSubTab]);

  const navItems: Array<{
    id: ConsolidatedReportTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'all',
      label: lang === 'te' ? 'లాభ నష్టం & విశ్లేషణ' : 'P&L & Analytics',
      icon: BarChart3,
    },
    {
      id: 'sales_reports',
      label: t(lang, 'navSalesReports'),
      icon: Receipt,
    },
    {
      id: 'gst_reports',
      label: lang === 'te' ? 'నెలవారీ GST నివేదికలు' : 'GST Reports',
      icon: Calculator,
    },
  ];

  return (
    <section
      aria-label={lang === 'te' ? 'ఆర్థిక నివేదికలు' : 'Financial Reports'}
      className="bg-white border-2 border-sky-300 rounded-2xl overflow-hidden"
    >
      {/* Unified Financial Report Tabs */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 space-y-3">
        {!hideTimelineControl && subTab !== 'gst_reports' && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">
                {t(lang, 'navProfitLoss')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'te'
                  ? 'అమ్మకాల ఆదాయం, స్టాక్ విలువ, నెలవారీ GST, మరియు నికర లాభ నష్ట విశ్లేషణ'
                  : 'Revenue trends, stock valuation, monthly GST filing exports, and profit & loss'}
              </p>
            </div>
            <FinancialTimelineControl
              value={timeline}
              onChange={setTimeline}
              customFrom={customFrom}
              customTo={customTo}
              onCustomFromChange={setCustomFrom}
              onCustomToChange={setCustomTo}
              lang={lang}
            />
          </div>
        )}

        {/* Colorful Financial Report Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label={lang === 'te' ? 'ఆర్థిక విభాగాలు' : 'Financial report sections'}
            className="inline-flex items-center gap-1 p-1 bg-sky-50/90 border-2 border-sky-300 rounded-xl overflow-x-auto no-scrollbar max-w-full"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              const activeClass =
                item.id === 'all'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : item.id === 'sales_reports'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-amber-600 text-white shadow-xs';
              const idleIconClass =
                item.id === 'all'
                  ? 'text-sky-700'
                  : item.id === 'sales_reports'
                    ? 'text-emerald-600'
                    : 'text-amber-600';
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? activeClass
                      : 'text-slate-700 hover:text-sky-900 hover:bg-white/80'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-white' : idleIconClass
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {subTab === 'all' && (
            <div
              role="group"
              aria-label={lang === 'te' ? 'చార్ట్ ఫిల్టర్' : 'Chart scope filter'}
              className="inline-flex items-center gap-0.5 p-1 bg-indigo-50/70 border border-indigo-200/70 rounded-xl"
            >
              {(
                [
                  { id: 'overview' as const, label: lang === 'te' ? 'అన్నీ' : 'All Charts' },
                  { id: 'financials' as const, label: lang === 'te' ? 'అమ్మకాలు & లాభం' : 'Sales & Profit' },
                  { id: 'inventory' as const, label: lang === 'te' ? 'స్టాక్ విలువ' : 'Stock Value' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGraphScope(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    graphScope === opt.id
                      ? 'bg-white text-indigo-800 shadow-xs ring-1 ring-indigo-200'
                      : 'text-slate-600 hover:text-indigo-900 hover:bg-white/60'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Active Workspace Canvas */}
      <div className="p-4 sm:p-6 space-y-6 bg-slate-50/40">
        {subTab === 'all' && (
          <>
            <DashboardFinancialInventoryGraphs
              sales={sales}
              salesReturns={salesReturns}
              purchases={purchases}
              expenses={expenses}
              products={products}
              batches={batches}
              isAdmin={isAdmin}
              lang={lang}
              onNavigate={onNavigate}
              onOpenInventory={onOpenInventory}
              onOpenProfitLoss={() => setGraphScope('overview')}
              onOpenSalesReports={() => setSubTab('sales_reports')}
              activeView={graphScope}
              range={timeline}
              customFrom={customFrom}
              customTo={customTo}
              onRangeChange={setTimeline}
              embeddedInPanel
            />

            {/* Hairline Divider & Embedded Full Income Statement */}
            <div className="border-t border-slate-200 pt-6">
              <ProfitLossView
                embedded
                timeline={timeline}
                customFrom={customFrom}
                customTo={customTo}
              />
            </div>
          </>
        )}

        {subTab === 'sales_reports' && (
          <SalesReportsView
            embedded
            timeline={timeline}
            customFrom={customFrom}
            customTo={customTo}
          />
        )}

        {subTab === 'gst_reports' && <MonthlyGstReportsPanel />}
      </div>
    </section>
  );
}
