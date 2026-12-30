import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUpRight,
  ChevronDown,
  Download,
  History,
  Lock,
  RotateCcw,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { StockLedgerEntry } from '../types';
import { todayISO } from '../utils/calculations';
import { exportToCSV } from '../utils/exportUtils';
import {
  defaultCustomFromISO,
  matchesStockDateRange,
  STOCK_TIMELINE_OPTIONS,
  StockTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

type SourceTab = 'all' | 'activity' | 'stock';
type AllQuickFilter = 'all' | 'activity' | 'in' | 'out';
type StockMovementFilter =
  | 'all'
  | 'purchase'
  | 'sale'
  | 'return'
  | 'adjustment_in'
  | 'adjustment_out';

const MODULE_LABELS: Record<string, string> = {
  sales: 'Billing & Sales',
  billing: 'Billing & Sales',
  inventory: 'Inventory',
  products: 'Inventory',
  purchases: 'Purchases',
  suppliers: 'Suppliers',
  customers: 'Customers',
  employees: 'Staff & Access',
  staff: 'Staff & Access',
  auth: 'Sign-In Access',
  access: 'Sign-In Access',
  clinic: 'Vet Clinic',
  vet: 'Vet Clinic',
  consultations: 'Vet Clinic',
  prescriptions: 'Prescriptions',
  vaccinations: 'Vaccinations',
  grooming: 'Grooming',
  expenses: 'Expenses',
  backup: 'Backup',
  shop: 'Shop Profile',
  settings: 'Shop Profile',
};

const MOVEMENT_LABELS: Record<StockLedgerEntry['type'], { en: string; te: string }> = {
  purchase: { en: 'Purchase', te: 'కొనుగోలు' },
  sale: { en: 'Sale', te: 'అమ్మకం' },
  return: { en: 'Return', te: 'రిటర్న్' },
  adjustment_in: { en: 'Adjust In', te: 'సర్దుబాటు (+)' },
  adjustment_out: { en: 'Adjust Out', te: 'సర్దుబాటు (−)' },
};

function formatModuleLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (!key) return 'General';
  if (MODULE_LABELS[key]) return MODULE_LABELS[key];
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatActionLabel(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Activity';
  return clean.toLowerCase().replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatRoleLabel(role: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'employee') return 'Staff';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function formatShortTime(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFullTime(ms: number | null): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('en-IN');
}

type UnifiedRow =
  | {
      kind: 'activity';
      id: string;
      ms: number;
      summary: string;
      module: string;
      action: string;
      byName: string;
      role: string;
    }
  | {
      kind: 'stock';
      id: string;
      ms: number;
      entry: StockLedgerEntry;
    };

export function AuditView({ embedded = false }: { embedded?: boolean } = {}) {
  const { isAdmin, lang, auditLogs, stockLedger } = useShop();

  const [tab, setTab] = useState<SourceTab>('all');
  const [timeline, setTimeline] = useState<StockTimeline>('all');
  const [customFrom, setCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [customTo, setCustomTo] = useState<string>(() => todayISO());
  const [search, setSearch] = useState('');
  const [allFilter, setAllFilter] = useState<AllQuickFilter>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [movementFilter, setMovementFilter] = useState<StockMovementFilter>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [notice, setNotice] = useState('');

  const isTe = lang === 'te';

  const moduleOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of auditLogs) {
      const key = (log.module || 'general').trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([key, count]) => ({ key, label: formatModuleLabel(key), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [auditLogs]);

  const staffOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    const bump = (rawName: string) => {
      const label = (rawName || 'Unknown').trim();
      const key = label.toLowerCase();
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { label, count: 1 });
    };
    for (const log of auditLogs) bump(log.performedByName);
    for (const entry of stockLedger) bump(entry.performedByName);
    return Array.from(counts.entries())
      .map(([key, val]) => ({ key, label: val.label, count: val.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [auditLogs, stockLedger]);

  // Normalized records with precomputed timestamps
  const activityItems = useMemo(
    () =>
      auditLogs.map((log) => ({
        log,
        ms: log.createdAt?.toDate ? log.createdAt.toDate().getTime() : null,
      })),
    [auditLogs]
  );

  const stockItems = useMemo(
    () =>
      stockLedger.map((entry) => ({
        entry,
        ms: entry.createdAt?.toDate ? entry.createdAt.toDate().getTime() : null,
      })),
    [stockLedger]
  );

  // Filter by search + staff + contextual dropdown (pre-timeline)
  const preTimelineActivity = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activityItems.filter(({ log }) => {
      if (tab === 'all' && (allFilter === 'in' || allFilter === 'out')) return false;
      if (tab === 'activity' && moduleFilter !== 'all') {
        if ((log.module || 'general').trim().toLowerCase() !== moduleFilter) return false;
      }
      if (staffFilter !== 'all') {
        if ((log.performedByName || 'Unknown').trim().toLowerCase() !== staffFilter) return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        formatActionLabel(log.action).toLowerCase().includes(q) ||
        formatModuleLabel(log.module || 'general').toLowerCase().includes(q) ||
        log.performedByName.toLowerCase().includes(q)
      );
    });
  }, [activityItems, search, tab, allFilter, moduleFilter, staffFilter]);

  const preTimelineStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockItems.filter(({ entry }) => {
      if (tab === 'all') {
        if (allFilter === 'activity') return false;
        if (allFilter === 'in' && entry.qtyChange < 0) return false;
        if (allFilter === 'out' && entry.qtyChange >= 0) return false;
      }
      if (tab === 'stock' && movementFilter !== 'all' && entry.type !== movementFilter) {
        return false;
      }
      if (staffFilter !== 'all') {
        if ((entry.performedByName || 'Unknown').trim().toLowerCase() !== staffFilter) return false;
      }
      if (!q) return true;
      return (
        entry.productName.toLowerCase().includes(q) ||
        entry.batchNumber.toLowerCase().includes(q) ||
        entry.type.replace('_', ' ').toLowerCase().includes(q) ||
        (entry.refNumber && entry.refNumber.toLowerCase().includes(q)) ||
        (entry.notes && entry.notes.toLowerCase().includes(q)) ||
        (entry.performedByName && entry.performedByName.toLowerCase().includes(q))
      );
    });
  }, [stockItems, search, tab, allFilter, movementFilter, staffFilter]);

  // Live timeline counts
  const timelineCounts = useMemo(() => {
    const now = new Date();
    const listMs: Array<number | null> =
      tab === 'activity'
        ? preTimelineActivity.map((x) => x.ms)
        : tab === 'stock'
        ? preTimelineStock.map((x) => x.ms)
        : [...preTimelineActivity.map((x) => x.ms), ...preTimelineStock.map((x) => x.ms)];

    const counts: Partial<Record<StockTimeline, number>> = {
      '1d': 0,
      '7d': 0,
      '30d': 0,
      '3m': 0,
      '6m': 0,
      '12m': 0,
      all: listMs.length,
    };
    for (const ms of listMs) {
      if (matchesStockDateRange(ms, '1d', customFrom, customTo, now)) counts['1d']! += 1;
      if (matchesStockDateRange(ms, '7d', customFrom, customTo, now)) counts['7d']! += 1;
      if (matchesStockDateRange(ms, '30d', customFrom, customTo, now)) counts['30d']! += 1;
      if (matchesStockDateRange(ms, '3m', customFrom, customTo, now)) counts['3m']! += 1;
      if (matchesStockDateRange(ms, '6m', customFrom, customTo, now)) counts['6m']! += 1;
      if (matchesStockDateRange(ms, '12m', customFrom, customTo, now)) counts['12m']! += 1;
    }
    return counts;
  }, [tab, preTimelineActivity, preTimelineStock, customFrom, customTo]);

  // Timeline-filtered lists for the current window (also drives summary strip!)
  const windowActivity = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();
    return activityItems.filter(({ log, ms }) => {
      if (timeline !== 'all' && !matchesStockDateRange(ms, timeline, customFrom, customTo, now)) {
        return false;
      }
      if (staffFilter !== 'all') {
        if ((log.performedByName || 'Unknown').trim().toLowerCase() !== staffFilter) return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        formatActionLabel(log.action).toLowerCase().includes(q) ||
        formatModuleLabel(log.module || 'general').toLowerCase().includes(q) ||
        log.performedByName.toLowerCase().includes(q)
      );
    });
  }, [activityItems, timeline, customFrom, customTo, staffFilter, search]);

  const windowStock = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();
    return stockItems.filter(({ entry, ms }) => {
      if (timeline !== 'all' && !matchesStockDateRange(ms, timeline, customFrom, customTo, now)) {
        return false;
      }
      if (staffFilter !== 'all') {
        if ((entry.performedByName || 'Unknown').trim().toLowerCase() !== staffFilter) return false;
      }
      if (!q) return true;
      return (
        entry.productName.toLowerCase().includes(q) ||
        entry.batchNumber.toLowerCase().includes(q) ||
        entry.type.replace('_', ' ').toLowerCase().includes(q) ||
        (entry.refNumber && entry.refNumber.toLowerCase().includes(q)) ||
        (entry.notes && entry.notes.toLowerCase().includes(q)) ||
        (entry.performedByName && entry.performedByName.toLowerCase().includes(q))
      );
    });
  }, [stockItems, timeline, customFrom, customTo, staffFilter, search]);

  const filteredActivity = useMemo(() => {
    if (timeline === 'all') return preTimelineActivity;
    const now = new Date();
    return preTimelineActivity.filter(({ ms }) =>
      matchesStockDateRange(ms, timeline, customFrom, customTo, now)
    );
  }, [preTimelineActivity, timeline, customFrom, customTo]);

  const filteredStock = useMemo(() => {
    if (timeline === 'all') return preTimelineStock;
    const now = new Date();
    return preTimelineStock.filter(({ ms }) =>
      matchesStockDateRange(ms, timeline, customFrom, customTo, now)
    );
  }, [preTimelineStock, timeline, customFrom, customTo]);

  const summary = useMemo(() => {
    let stockIn = 0;
    let stockOut = 0;
    for (const { entry } of windowStock) {
      if (entry.qtyChange >= 0) stockIn += entry.qtyChange;
      else stockOut += Math.abs(entry.qtyChange);
    }
    return {
      activityCount: windowActivity.length,
      stockCount: windowStock.length,
      stockIn,
      stockOut,
      netStock: stockIn - stockOut,
    };
  }, [windowActivity, windowStock]);

  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const list: UnifiedRow[] = [];
    for (const { log, ms } of filteredActivity) {
      list.push({
        kind: 'activity',
        id: `a-${log.id}`,
        ms: ms ?? 0,
        summary: log.summary,
        module: log.module,
        action: log.action,
        byName: log.performedByName,
        role: log.role,
      });
    }
    for (const { entry, ms } of filteredStock) {
      list.push({
        kind: 'stock',
        id: `s-${entry.id}`,
        ms: ms ?? 0,
        entry,
      });
    }
    list.sort((a, b) => b.ms - a.ms);
    return list;
  }, [filteredActivity, filteredStock]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-lg mx-auto text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-lg font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Audit logs and stock ledger history are restricted to clinic administrators.
        </p>
      </div>
    );
  }

  const activeTotal =
    tab === 'activity'
      ? filteredActivity.length
      : tab === 'stock'
      ? filteredStock.length
      : unifiedRows.length;

  const hasActiveFilters =
    timeline !== 'all' ||
    search.trim().length > 0 ||
    allFilter !== 'all' ||
    moduleFilter !== 'all' ||
    movementFilter !== 'all' ||
    staffFilter !== 'all';

  const resetAll = () => {
    setTimeline('all');
    setSearch('');
    setAllFilter('all');
    setModuleFilter('all');
    setMovementFilter('all');
    setStaffFilter('all');
    setVisibleLimit(60);
    setNotice('');
  };

  const handleExportCSV = () => {
    if (tab === 'stock') {
      if (filteredStock.length === 0) {
        setNotice(isTe ? 'ఎగుమతి చేయడానికి స్టాక్ కదలికలు లేవు.' : 'No stock movements match the current filters.');
        return;
      }
      const rows = filteredStock.map(({ entry, ms }) => ({
        'Date & Time': formatFullTime(ms),
        Medicine: entry.productName,
        Batch: entry.batchNumber,
        Movement: MOVEMENT_LABELS[entry.type]?.en || entry.type.replace('_', ' '),
        Change: entry.qtyChange,
        Balance: entry.balanceAfter,
        'Ref #': entry.refNumber || '',
        Notes: entry.notes || '',
        By: entry.performedByName || '',
      }));
      exportToCSV(rows, `SK_Vet_Stock_Ledger_${timeline}_${todayISO()}`);
      setNotice(
        isTe
          ? `${rows.length} స్టాక్ కదలికలు CSV గా ఎగుమతి చేయబడ్డాయి.`
          : `Exported ${rows.length} stock movements to CSV.`
      );
      return;
    }

    if (tab === 'activity') {
      if (filteredActivity.length === 0) {
        setNotice(isTe ? 'ఎగుమతి చేయడానికి ఆడిట్ లాగ్‌లు లేవు.' : 'No activity logs match the current filters.');
        return;
      }
      const rows = filteredActivity.map(({ log, ms }) => ({
        'Date & Time': formatFullTime(ms),
        Module: formatModuleLabel(log.module),
        Action: formatActionLabel(log.action),
        Summary: log.summary,
        Staff: log.performedByName,
        Role: formatRoleLabel(log.role),
      }));
      exportToCSV(rows, `SK_Vet_Activity_Audit_${timeline}_${todayISO()}`);
      setNotice(
        isTe
          ? `${rows.length} ఆడిట్ లాగ్‌లు CSV గా ఎగుమతి చేయబడ్డాయి.`
          : `Exported ${rows.length} activity logs to CSV.`
      );
      return;
    }

    if (unifiedRows.length === 0) {
      setNotice(isTe ? 'ఎగుమతి చేయడానికి రికార్డులు లేవు.' : 'No records match the current filters.');
      return;
    }
    const rows = unifiedRows.map((item) => {
      if (item.kind === 'activity') {
        return {
          'Date & Time': formatFullTime(item.ms || null),
          Source: 'Activity',
          'Module / Movement': formatModuleLabel(item.module),
          Details: item.summary,
          Batch: '',
          'Qty Change': '',
          Balance: '',
          'Ref #': '',
          By: `${item.byName} (${formatRoleLabel(item.role)})`,
        };
      }
      const e = item.entry;
      return {
        'Date & Time': formatFullTime(item.ms || null),
        Source: 'Stock Ledger',
        'Module / Movement': MOVEMENT_LABELS[e.type]?.en || e.type.replace('_', ' '),
        Details: `${e.productName}${e.notes ? ` · ${e.notes}` : ''}`,
        Batch: e.batchNumber,
        'Qty Change': e.qtyChange,
        Balance: e.balanceAfter,
        'Ref #': e.refNumber || '',
        By: e.performedByName || '',
      };
    });
    exportToCSV(rows, `SK_Vet_Audit_Ledger_${timeline}_${todayISO()}`);
    setNotice(
      isTe
        ? `${rows.length} ఎంట్రీలు CSV గా ఎగుమతి చేయబడ్డాయి.`
        : `Exported ${rows.length} entries to CSV.`
    );
  };

  const activeWindowMeta =
    STOCK_TIMELINE_OPTIONS.find((w) => w.id === timeline) || STOCK_TIMELINE_OPTIONS[6];

  const headingTitle = isTe ? 'ఆడిట్ & స్టాక్ లెడ్జర్' : 'Audit & Stock Ledger';
  const visibleUnified = unifiedRows.slice(0, visibleLimit);
  const visibleActivity = filteredActivity.slice(0, visibleLimit);
  const visibleStock = filteredStock.slice(0, visibleLimit);

  const switcherItems: Array<{ id: SourceTab; label: string }> = [
    { id: 'all', label: isTe ? 'అన్నీ' : 'All' },
    { id: 'activity', label: isTe ? 'ఆడిట్' : 'Activity' },
    { id: 'stock', label: isTe ? 'స్టాక్' : 'Stock' },
  ];

  const switchTab = (next: SourceTab) => {
    setTab(next);
    setVisibleLimit(60);
    setNotice('');
  };

  return (
    <section
      aria-label={headingTitle}
      className="w-full bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Top Header: Title left, Export CSV top-right on mobile, clean segmented control */}
      <div className="px-4 sm:px-6 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
        <div className="min-w-0 flex-1 order-1">
          {embedded ? (
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              {headingTitle}
            </h2>
          ) : (
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
              {headingTitle}
            </h1>
          )}
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            <span className="font-semibold text-slate-700">
              {activeTotal.toLocaleString('en-IN')}{' '}
              {tab === 'stock'
                ? isTe
                  ? 'కదలికలు'
                  : 'movements'
                : tab === 'activity'
                ? isTe
                  ? 'లాగ్‌లు'
                  : 'logs'
                : isTe
                ? 'ఎంట్రీలు'
                : 'entries'}
            </span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>{isTe ? activeWindowMeta.longTe : activeWindowMeta.longEn}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="order-2 sm:order-3 h-9 sm:h-10 inline-flex items-center gap-1.5 px-3 sm:px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isTe ? 'CSV' : 'Export CSV'}</span>
        </button>

        <div
          role="tablist"
          aria-label={isTe ? 'రికార్డు రకం' : 'Record view'}
          className="order-3 sm:order-2 w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
        >
          {switcherItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchTab(item.id)}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Export Feedback */}
      {notice && (
        <div className="mx-4 sm:mx-6 mt-3 flex items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-xl">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss notice"
            className="p-0.5 text-teal-700 hover:text-teal-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Flat 4-Tile Interactive Summary Strip (Single Elevation, hairline dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/40">
        <button
          type="button"
          onClick={() => {
            setTab('activity');
            setVisibleLimit(60);
          }}
          className={`text-left px-4 sm:px-6 py-3.5 summary-tile-hover cursor-pointer hover:bg-amber-50/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 ${
            tab === 'activity' ? 'bg-amber-50/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              {isTe ? 'ఆడిట్ లాగ్‌లు' : 'Activity Logs'}
            </span>
            <History className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <p className="mt-1 text-xl font-bold font-mono-num tabular-nums text-slate-900">
            {summary.activityCount.toLocaleString('en-IN')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('all');
            setAllFilter('in');
            setVisibleLimit(60);
          }}
          className={`text-left px-4 sm:px-6 py-3.5 summary-tile-hover cursor-pointer hover:bg-emerald-50/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
            tab === 'all' && allFilter === 'in' ? 'bg-emerald-50/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              {isTe ? 'స్టాక్ రాక' : 'Stock In'}
            </span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="mt-1 text-xl font-bold font-mono-num tabular-nums text-emerald-700">
            +{summary.stockIn.toLocaleString('en-IN')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('all');
            setAllFilter('out');
            setVisibleLimit(60);
          }}
          className={`text-left px-4 sm:px-6 py-3.5 summary-tile-hover cursor-pointer hover:bg-rose-50/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-500 ${
            tab === 'all' && allFilter === 'out' ? 'bg-rose-50/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              {isTe ? 'స్టాక్ బయటకు' : 'Stock Out'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <p className="mt-1 text-xl font-bold font-mono-num tabular-nums text-rose-700">
            −{summary.stockOut.toLocaleString('en-IN')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('stock');
            setMovementFilter('all');
            setVisibleLimit(60);
          }}
          className={`text-left px-4 sm:px-6 py-3.5 summary-tile-hover cursor-pointer hover:bg-sky-50/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 ${
            tab === 'stock' ? 'bg-sky-50/70' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              {isTe ? 'నికర మార్పు' : 'Net Change'}
            </span>
            <TrendingUp className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <p
            className={`mt-1 text-xl font-bold font-mono-num tabular-nums ${
              summary.netStock > 0
                ? 'text-emerald-700'
                : summary.netStock < 0
                ? 'text-rose-700'
                : 'text-slate-900'
            }`}
          >
            {summary.netStock > 0
              ? `+${summary.netStock.toLocaleString('en-IN')}`
              : summary.netStock.toLocaleString('en-IN')}
          </p>
        </button>
      </div>

      {/* Unified Filter Bar (Timeline + Search + 2 concise dropdowns) */}
      <div className="px-4 sm:px-6 py-3.5 space-y-3 border-b border-slate-200 bg-white">
        <div className="w-full overflow-x-auto">
          <UniformTimelineBar
            options={STOCK_TIMELINE_OPTIONS}
            value={timeline}
            onChange={(next) => {
              setTimeline(next);
              setVisibleLimit(60);
            }}
            counts={timelineCounts}
            lang={lang}
            ariaLabel={isTe ? 'ఆడిట్ కాల వ్యవధి' : 'Audit and stock ledger timeline'}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={(iso) => {
              setCustomFrom(iso);
              setVisibleLimit(60);
            }}
            onCustomToChange={(iso) => {
              setCustomTo(iso);
              setVisibleLimit(60);
            }}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleLimit(60);
              }}
              placeholder={
                tab === 'stock'
                  ? isTe
                    ? 'మందు, బ్యాచ్, రిఫరెన్స్ వెతకండి...'
                    : 'Search medicine, batch, or ref #...'
                  : tab === 'activity'
                  ? isTe
                    ? 'చర్య, మాడ్యూల్, సిబ్బంది వెతకండి...'
                    : 'Search action, module, or staff...'
                  : isTe
                  ? 'ఆడిట్, మందు, బ్యాచ్, సిబ్బంది వెతకండి...'
                  : 'Search activity, medicine, batch, or staff...'
              }
              className="w-full h-10 pl-9 pr-9 text-sm bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {tab === 'all' && (
              <select
                aria-label={isTe ? 'రికార్డు రకం ఫిల్టర్' : 'Filter record type'}
                value={allFilter}
                onChange={(e) => {
                  setAllFilter(e.target.value as AllQuickFilter);
                  setVisibleLimit(60);
                }}
                className="h-10 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
              >
                <option value="all">{isTe ? 'అన్ని రికార్డులు' : 'All Types'}</option>
                <option value="activity">{isTe ? 'ఆడిట్ మాత్రమే' : 'Activity Only'}</option>
                <option value="in">{isTe ? 'స్టాక్ రాక (+)' : 'Stock In (+)'}</option>
                <option value="out">{isTe ? 'స్టాక్ బయటకు (−)' : 'Stock Out (−)'}</option>
              </select>
            )}

            {tab === 'activity' && (
              <select
                aria-label={isTe ? 'మాడ్యూల్ ఫిల్టర్' : 'Filter by module'}
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value);
                  setVisibleLimit(60);
                }}
                className="h-10 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 cursor-pointer"
              >
                <option value="all">{isTe ? 'అన్ని మాడ్యూల్స్' : 'All Modules'}</option>
                {moduleOptions.map((mod) => (
                  <option key={mod.key} value={mod.key}>
                    {mod.label} ({mod.count})
                  </option>
                ))}
              </select>
            )}

            {tab === 'stock' && (
              <select
                aria-label={isTe ? 'స్టాక్ కదలిక రకం' : 'Filter by movement'}
                value={movementFilter}
                onChange={(e) => {
                  setMovementFilter(e.target.value as StockMovementFilter);
                  setVisibleLimit(60);
                }}
                className="h-10 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
              >
                <option value="all">{isTe ? 'అన్ని కదలికలు' : 'All Movements'}</option>
                <option value="purchase">{isTe ? 'కొనుగోలు' : 'Purchase'}</option>
                <option value="sale">{isTe ? 'అమ్మకం' : 'Sale'}</option>
                <option value="return">{isTe ? 'రిటర్న్' : 'Return'}</option>
                <option value="adjustment_in">{isTe ? 'సర్దుబాటు (+)' : 'Adjust In'}</option>
                <option value="adjustment_out">{isTe ? 'సర్దుబాటు (−)' : 'Adjust Out'}</option>
              </select>
            )}

            <select
              aria-label={isTe ? 'సిబ్బంది ఫిల్టర్' : 'Filter by staff'}
              value={staffFilter}
              onChange={(e) => {
                setStaffFilter(e.target.value);
                setVisibleLimit(60);
              }}
              className="h-10 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
            >
              <option value="all">{isTe ? 'అన్ని సిబ్బంది' : 'All Staff'}</option>
              {staffOptions.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.label} ({st.count})
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAll}
                className="h-10 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isTe ? 'రీసెట్' : 'Reset'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {activeTotal === 0 ? (
        <div className="px-6 py-14 text-center space-y-2.5">
          <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
            {tab === 'stock' ? (
              <ArrowDownUp className="w-5 h-5" />
            ) : (
              <History className="w-5 h-5" />
            )}
          </div>
          <p className="font-display text-sm font-bold text-slate-900">
            {isTe ? 'రికార్డులు ఏవీ కనుగొనబడలేదు' : 'No matching records found'}
          </p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {hasActiveFilters
              ? isTe
                ? 'మరొక కాలపరిమితిని ఎంచుకోండి లేదా ఫిల్టర్లను రీసెట్ చేయండి.'
                : 'Try selecting a wider timeline or resetting your active filters.'
              : isTe
              ? 'క్లినిక్ కార్యకలాపాలు మరియు స్టాక్ కదలికలు ఇక్కడ స్వయంచాలకంగా కనిపిస్తాయి.'
              : 'Clinic activity and stock movements appear here automatically.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAll}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isTe ? 'ఫిల్టర్లు రీసెట్ చేయండి' : 'Reset Filters'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* ==================== ALL: UNIFIED HIGH-DENSITY LEDGER ==================== */}
          {tab === 'all' && (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సమయం' : 'Time'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'రకం' : 'Type'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold">
                        {isTe ? 'వివరాలు' : 'Details'}
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'మార్పు / బ్యాలెన్స్' : 'Qty / Bal'}
                      </th>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సిబ్బంది' : 'By'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleUnified.map((item) => {
                      if (item.kind === 'activity') {
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="px-6 py-3 font-mono-num tabular-nums text-slate-500 whitespace-nowrap align-top">
                              {formatShortTime(item.ms || null)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap align-top">
                              <span className="font-semibold text-amber-700">
                                {isTe ? 'ఆడిట్' : 'Activity'}
                              </span>
                              <span className="block text-[11px] text-slate-500 mt-0.5">
                                {formatModuleLabel(item.module)}
                              </span>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <p className="text-[13px] font-medium text-slate-900 leading-snug">
                                {item.summary}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {formatActionLabel(item.action)}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num tabular-nums text-slate-300 whitespace-nowrap align-top">
                              —
                            </td>
                            <td className="px-6 py-3 whitespace-nowrap align-top">
                              <span className="text-slate-800 font-medium">{item.byName}</span>
                              <span className="block text-[11px] text-slate-500 mt-0.5">
                                {formatRoleLabel(item.role)}
                              </span>
                            </td>
                          </tr>
                        );
                      }

                      const e = item.entry;
                      const isIn = e.qtyChange >= 0;
                      const moveLabel =
                        MOVEMENT_LABELS[e.type]?.[isTe ? 'te' : 'en'] || e.type.replace('_', ' ');

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-6 py-3 font-mono-num tabular-nums text-slate-500 whitespace-nowrap align-top">
                            {formatShortTime(item.ms || null)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap align-top">
                            <span
                              className={`font-semibold ${
                                isIn ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isIn ? (isTe ? 'స్టాక్ రాక' : 'Stock In') : isTe ? 'స్టాక్ బయటకు' : 'Stock Out'}
                            </span>
                            <span className="block text-[11px] text-slate-500 mt-0.5">
                              {moveLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <p className="text-[13px] font-medium text-slate-900 leading-snug">
                              {e.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                              {e.batchNumber}
                              {e.refNumber ? ` · ${e.refNumber}` : ''}
                              {e.notes ? ` · ${e.notes}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num tabular-nums whitespace-nowrap align-top">
                            <span
                              className={`font-bold ${
                                isIn ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isIn ? `+${e.qtyChange}` : e.qtyChange}
                            </span>
                            <span className="block text-[11px] text-slate-500 mt-0.5">
                              {isTe ? 'బ్యాలెన్స్' : 'Bal'} {e.balanceAfter}
                            </span>
                          </td>
                          <td className="px-6 py-3 text-slate-700 whitespace-nowrap align-top">
                            {e.performedByName}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact List (zero pills, clean hairline separators) */}
              <div className="md:hidden divide-y divide-slate-100">
                {visibleUnified.map((item) => {
                  if (item.kind === 'activity') {
                    return (
                      <div key={item.id} className="px-4 py-3 space-y-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-[13px] font-medium text-slate-900 leading-snug min-w-0">
                            {item.summary}
                          </p>
                          <span className="font-mono-num tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                            {formatShortTime(item.ms || null)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          <span className="font-semibold text-amber-700">
                            {formatModuleLabel(item.module)}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span>{item.byName}</span>
                        </p>
                      </div>
                    );
                  }

                  const e = item.entry;
                  const isIn = e.qtyChange >= 0;
                  const moveLabel =
                    MOVEMENT_LABELS[e.type]?.[isTe ? 'te' : 'en'] || e.type.replace('_', ' ');

                  return (
                    <div key={item.id} className="px-4 py-3 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[13px] font-medium text-slate-900 leading-snug min-w-0">
                          {e.productName}
                        </p>
                        <span
                          className={`font-mono-num tabular-nums text-xs font-bold whitespace-nowrap shrink-0 ${
                            isIn ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isIn ? `+${e.qtyChange}` : e.qtyChange}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span
                          className={`font-semibold ${
                            isIn ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {moveLabel}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono-num">{e.batchNumber}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono-num">
                          {isTe ? 'బ్యాలెన్స్' : 'Bal'} {e.balanceAfter}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>{formatShortTime(item.ms || null)}</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ==================== ACTIVITY AUDIT TABLE ==================== */}
          {tab === 'activity' && (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సమయం' : 'Time'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'మాడ్యూల్' : 'Module'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold">
                        {isTe ? 'వివరణ' : 'Summary'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'చర్య' : 'Action'}
                      </th>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సిబ్బంది' : 'Staff'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleActivity.map(({ log, ms }) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortTime(ms)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-amber-700 whitespace-nowrap">
                          {formatModuleLabel(log.module)}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-medium text-slate-900">
                          {log.summary}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {formatActionLabel(log.action)}
                        </td>
                        <td className="px-6 py-3 whitespace-nowrap">
                          <span className="text-slate-800 font-medium">
                            {log.performedByName}
                          </span>
                          <span className="text-slate-400 ml-1.5">
                            {formatRoleLabel(log.role)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {visibleActivity.map(({ log, ms }) => (
                  <div key={log.id} className="px-4 py-3 space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[13px] font-medium text-slate-900 leading-snug min-w-0">
                        {log.summary}
                      </p>
                      <span className="font-mono-num tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {formatShortTime(ms)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      <span className="font-semibold text-amber-700">
                        {formatModuleLabel(log.module)}
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{formatActionLabel(log.action)}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{log.performedByName}</span>
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ==================== STOCK LEDGER TABLE ==================== */}
          {tab === 'stock' && (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సమయం' : 'Time'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold">
                        {isTe ? 'మందు' : 'Medicine'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'బ్యాచ్' : 'Batch'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'కదలిక' : 'Movement'}
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'మార్పు' : 'Change'}
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'బ్యాలెన్స్' : 'Balance'}
                      </th>
                      <th className="text-left px-4 py-2.5 font-semibold">
                        {isTe ? 'రిఫరెన్స్ / గమనిక' : 'Ref / Notes'}
                      </th>
                      <th className="text-left px-6 py-2.5 font-semibold whitespace-nowrap">
                        {isTe ? 'సిబ్బంది' : 'By'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStock.map(({ entry, ms }) => {
                      const isIn = entry.qtyChange >= 0;
                      const moveLabel =
                        MOVEMENT_LABELS[entry.type]?.[isTe ? 'te' : 'en'] ||
                        entry.type.replace('_', ' ');
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-6 py-3 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">
                            {formatShortTime(ms)}
                          </td>
                          <td className="px-4 py-3 text-[13px] font-medium text-slate-900">
                            {entry.productName}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-slate-600 whitespace-nowrap">
                            {entry.batchNumber}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                            {moveLabel}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono-num tabular-nums font-bold whitespace-nowrap ${
                              isIn ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {isIn ? `+${entry.qtyChange}` : entry.qtyChange}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {entry.balanceAfter}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <span className="font-mono-num text-slate-700">{entry.refNumber}</span>
                            {entry.notes ? ` · ${entry.notes}` : ''}
                          </td>
                          <td className="px-6 py-3 text-slate-600 whitespace-nowrap">
                            {entry.performedByName}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {visibleStock.map(({ entry, ms }) => {
                  const isIn = entry.qtyChange >= 0;
                  const moveLabel =
                    MOVEMENT_LABELS[entry.type]?.[isTe ? 'te' : 'en'] ||
                    entry.type.replace('_', ' ');
                  return (
                    <div key={entry.id} className="px-4 py-3 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[13px] font-medium text-slate-900 leading-snug min-w-0">
                          {entry.productName}
                        </p>
                        <span
                          className={`font-mono-num tabular-nums text-xs font-bold whitespace-nowrap shrink-0 ${
                            isIn ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isIn ? `+${entry.qtyChange}` : entry.qtyChange}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span className="font-semibold text-sky-700">{moveLabel}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono-num">{entry.batchNumber}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono-num">
                          {isTe ? 'బ్యాలెన్స్' : 'Bal'} {entry.balanceAfter}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>{formatShortTime(ms)}</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Quiet Load More Footer */}
          {activeTotal > visibleLimit && (
            <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40">
              <span className="font-mono-num tabular-nums text-xs text-slate-500">
                Showing {Math.min(visibleLimit, activeTotal).toLocaleString('en-IN')} of{' '}
                {activeTotal.toLocaleString('en-IN')}
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 60)}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>{isTe ? 'మరిన్ని చూపించు' : 'Load More'}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
