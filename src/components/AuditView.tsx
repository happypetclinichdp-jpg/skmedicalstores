import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  History,
  Layers,
  Lock,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { todayISO } from '../utils/calculations';
import {
  defaultCustomFromISO,
  matchesStockDateRange,
  STOCK_TIMELINE_OPTIONS,
  StockTimeline,
  UniformTimelineBar,
} from './FinancialTimelineControl';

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

function formatModuleLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (!key) return 'General';
  if (MODULE_LABELS[key]) return MODULE_LABELS[key];
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatActionLabel(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Activity';
  return clean
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatRoleLabel(role: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'employee') return 'Staff';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function formatLogTime(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AuditView({ embedded = false }: { embedded?: boolean } = {}) {
  const { isAdmin, lang, auditLogs } = useShop();
  const [auditSearch, setAuditSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [timeline, setTimeline] = useState<StockTimeline>('all');
  const [customFrom, setCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [customTo, setCustomTo] = useState<string>(() => todayISO());
  const [visibleLimit, setVisibleLimit] = useState(50);

  const moduleOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of auditLogs) {
      const key = (log.module || 'general').trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([key, count]) => ({
        key,
        label: formatModuleLabel(key),
        count,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [auditLogs]);

  const staffOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const log of auditLogs) {
      const label = (log.performedByName || 'Unknown').trim();
      const key = label.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { label, count: 1 });
      }
    }
    return Array.from(counts.entries())
      .map(([key, val]) => ({ key, label: val.label, count: val.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [auditLogs]);

  // Base logs filtered by Module + Staff + Search (used to compute live timeline window counts)
  const preTimelineLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      const modKey = (log.module || 'general').trim().toLowerCase();
      if (moduleFilter !== 'all' && modKey !== moduleFilter) return false;
      const staffKey = (log.performedByName || 'Unknown').trim().toLowerCase();
      if (staffFilter !== 'all' && staffKey !== staffFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        formatActionLabel(log.action).toLowerCase().includes(q) ||
        modKey.includes(q) ||
        formatModuleLabel(modKey).toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.performedByName.toLowerCase().includes(q) ||
        log.role.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, moduleFilter, staffFilter]);

  const timelineCounts = useMemo(() => {
    const now = new Date();
    const counts: Partial<Record<StockTimeline, number>> = {
      '1d': 0,
      '7d': 0,
      '30d': 0,
      '3m': 0,
      '6m': 0,
      '12m': 0,
      all: preTimelineLogs.length,
    };
    for (const log of preTimelineLogs) {
      const ms = log.createdAt ? log.createdAt.toDate().getTime() : null;
      if (matchesStockDateRange(ms, '1d', customFrom, customTo, now)) counts['1d']! += 1;
      if (matchesStockDateRange(ms, '7d', customFrom, customTo, now)) counts['7d']! += 1;
      if (matchesStockDateRange(ms, '30d', customFrom, customTo, now)) counts['30d']! += 1;
      if (matchesStockDateRange(ms, '3m', customFrom, customTo, now)) counts['3m']! += 1;
      if (matchesStockDateRange(ms, '6m', customFrom, customTo, now)) counts['6m']! += 1;
      if (matchesStockDateRange(ms, '12m', customFrom, customTo, now)) counts['12m']! += 1;
    }
    return counts;
  }, [preTimelineLogs, customFrom, customTo]);

  const filteredLogs = useMemo(() => {
    if (timeline === 'all') return preTimelineLogs;
    const now = new Date();
    return preTimelineLogs.filter((log) => {
      const ms = log.createdAt ? log.createdAt.toDate().getTime() : null;
      return matchesStockDateRange(ms, timeline, customFrom, customTo, now);
    });
  }, [preTimelineLogs, timeline, customFrom, customTo]);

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
          Clinic audit logs are restricted to clinic administrators.
        </p>
      </div>
    );
  }

  const activeModuleLabel =
    moduleFilter === 'all'
      ? lang === 'te'
        ? 'అన్ని మాడ్యూల్స్'
        : 'All Modules'
      : formatModuleLabel(moduleFilter);

  const activeModuleCount =
    moduleFilter === 'all'
      ? auditLogs.length
      : moduleOptions.find((m) => m.key === moduleFilter)?.count ?? 0;

  const activeStaffObj = staffOptions.find((s) => s.key === staffFilter);
  const activeStaffLabel =
    staffFilter === 'all'
      ? lang === 'te'
        ? 'అన్ని సిబ్బంది'
        : 'All Staff'
      : activeStaffObj?.label || staffFilter;

  const activeStaffCount =
    staffFilter === 'all' ? auditLogs.length : activeStaffObj?.count ?? 0;

  const hasActiveFilters =
    moduleFilter !== 'all' ||
    staffFilter !== 'all' ||
    timeline !== 'all' ||
    auditSearch.trim().length > 0;

  const resetFilters = () => {
    setModuleFilter('all');
    setStaffFilter('all');
    setTimeline('all');
    setAuditSearch('');
    setVisibleLimit(50);
  };

  const visibleLogs = filteredLogs.slice(0, visibleLimit);

  return (
    <section aria-label={t(lang, 'auditTitle')} className="space-y-4 max-w-3xl">
      {/* Unified 2-Slot Scrollable Filter Bar (matches Backup & Employees tabs) */}
      <div
        role="region"
        aria-label="Audit filters"
        className="grid grid-cols-2 gap-1.5 p-1.5 bg-gradient-to-r from-amber-50 via-orange-50/70 to-yellow-50/70 border border-amber-200 rounded-xl shadow-xs"
      >
        {/* Module Scrollable Selector */}
        <div className="relative w-full min-w-0">
          <div
            aria-hidden="true"
            className="w-full min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-[13px] sm:text-sm font-semibold transition-all pointer-events-none bg-amber-600 text-white shadow-xs"
          >
            <Layers className="w-4 h-4 shrink-0 text-white" />
            <span className="truncate">
              {activeModuleLabel} ({activeModuleCount.toLocaleString('en-IN')})
            </span>
            <ChevronDown className="w-4 h-4 shrink-0 text-white/90" />
          </div>

          <select
            aria-label={lang === 'te' ? 'మాడ్యూల్ ఎంచుకోండి' : 'Filter audit logs by module'}
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setVisibleLimit(50);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            <option value="all">
              {lang === 'te' ? 'అన్ని మాడ్యూల్స్' : 'All Modules'} (
              {auditLogs.length.toLocaleString('en-IN')})
            </option>
            {moduleOptions.map((mod) => (
              <option key={mod.key} value={mod.key}>
                {mod.label} ({mod.count.toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        </div>

        {/* Staff Scrollable Selector */}
        <div className="relative w-full min-w-0">
          <div
            aria-hidden="true"
            className={`w-full min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-[13px] sm:text-sm font-semibold transition-all pointer-events-none ${
              staffFilter !== 'all'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-white/75 text-slate-800'
            }`}
          >
            <Users
              className={`w-4 h-4 shrink-0 ${
                staffFilter !== 'all' ? 'text-white' : 'text-amber-600'
              }`}
            />
            <span className="truncate">
              {activeStaffLabel} ({activeStaffCount.toLocaleString('en-IN')})
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 ${
                staffFilter !== 'all' ? 'text-white/90' : 'text-amber-600'
              }`}
            />
          </div>

          <select
            aria-label={lang === 'te' ? 'సిబ్బంది ఎంచుకోండి' : 'Filter audit logs by staff'}
            value={staffFilter}
            onChange={(e) => {
              setStaffFilter(e.target.value);
              setVisibleLimit(50);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            <option value="all">
              {lang === 'te' ? 'అన్ని సిబ్బంది' : 'All Staff'} (
              {auditLogs.length.toLocaleString('en-IN')})
            </option>
            {staffOptions.map((st) => (
              <option key={st.key} value={st.key}>
                {st.label} ({st.count.toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Single Clean Audit Card */}
      <div className="border border-amber-200/90 bg-gradient-to-b from-amber-50/40 via-white to-white rounded-2xl p-4 sm:p-5 space-y-4">
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            {embedded ? (
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {t(lang, 'auditTitle')}
              </h2>
            ) : (
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                {t(lang, 'auditTitle')}
              </h1>
            )}
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              <span className="font-mono-num font-semibold text-amber-800">
                {filteredLogs.length.toLocaleString('en-IN')} logs
              </span>
            </p>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-amber-900 bg-white hover:bg-amber-50 border border-amber-200 rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Uniform Timeline Control (1D · 7D · 30D · 3M · 6M · 12M · All · Custom) */}
        <div className="w-full overflow-x-auto">
          <UniformTimelineBar
            options={STOCK_TIMELINE_OPTIONS}
            value={timeline}
            onChange={(next) => {
              setTimeline(next);
              setVisibleLimit(50);
            }}
            counts={timelineCounts}
            lang={lang}
            ariaLabel={lang === 'te' ? 'ఆడిట్ కాల వ్యవధి' : 'Audit timeline'}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={(iso) => {
              setCustomFrom(iso);
              setVisibleLimit(50);
            }}
            onCustomToChange={(iso) => {
              setCustomTo(iso);
              setVisibleLimit(50);
            }}
          />
        </div>

        {/* Clean Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={auditSearch}
            onChange={(e) => {
              setAuditSearch(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder={
              lang === 'te'
                ? 'సిబ్బంది, చర్య లేదా వివరాలు వెతకండి...'
                : 'Search staff, action, or details...'
            }
            className="w-full h-10 pl-10 pr-9 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
          />
          {auditSearch && (
            <button
              type="button"
              onClick={() => setAuditSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Clean Responsive Audit List */}
        {visibleLogs.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2.5">
            <div className="w-10 h-10 mx-auto rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <p className="font-display text-sm font-bold text-slate-900">
              No audit logs found
            </p>
            <p className="text-xs text-slate-500">
              {hasActiveFilters
                ? 'Try clearing your filters or selecting another timeline window.'
                : 'Clinic activity will be recorded here automatically.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            {visibleLogs.map((log) => {
              const dt = log.createdAt ? log.createdAt.toDate() : null;
              return (
                <div
                  key={log.id}
                  className="p-3.5 sm:px-4 hover:bg-slate-50/70 transition-colors space-y-1"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900 leading-snug break-words min-w-0">
                      {log.summary}
                    </p>
                    <span className="font-mono-num tabular-nums text-[11px] sm:text-xs text-slate-500 whitespace-nowrap shrink-0 pt-0.5">
                      {formatLogTime(dt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                    <span className="font-semibold text-amber-800">
                      {formatModuleLabel(log.module)}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-slate-700 font-medium">
                      {formatActionLabel(log.action)}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-slate-600">
                      {log.performedByName} ({formatRoleLabel(log.role)})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quiet Footer / Load More */}
        {filteredLogs.length > visibleLimit && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="font-mono-num tabular-nums text-xs text-slate-500">
              Showing {visibleLogs.length.toLocaleString('en-IN')} of{' '}
              {filteredLogs.length.toLocaleString('en-IN')}
            </span>
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 50)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-amber-900 bg-white hover:bg-amber-50 border border-amber-200 rounded-xl transition-colors cursor-pointer"
            >
              <span>Load More</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
