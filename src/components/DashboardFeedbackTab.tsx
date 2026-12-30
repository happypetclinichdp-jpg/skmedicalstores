import React, { useMemo, useState } from 'react';
import {
  Flag,
  Frown,
  Meh,
  MessageSquarePlus,
  Search,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { CustomerFeedback, SatisfactionLevel } from '../types';
import { deleteCustomerFeedback } from '../services/shopService';
import { QuickFeedbackForm } from './FeedbackModule';

type FeedbackFilter = 'all' | 'follow_up' | SatisfactionLevel;

function formatShortTime(entry: CustomerFeedback): string {
  if (!entry.createdAt) return 'Just now';
  return entry.createdAt.toDate().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SatisfactionText({ level, isTe }: { level: SatisfactionLevel; isTe: boolean }) {
  if (level === 'satisfied') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
        <Smile className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {isTe ? 'సంతృప్తి' : 'Satisfied'}
      </span>
    );
  }
  if (level === 'neutral') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
        <Meh className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {isTe ? 'సాధారణం' : 'Neutral'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
      <Frown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {isTe ? 'అసంతృప్తి' : 'Dissatisfied'}
    </span>
  );
}

export function DashboardFeedbackTab() {
  const { shop, operator, isAdmin, lang, customers, customerFeedback } = useShop();
  const isTe = lang === 'te';

  const [filter, setFilter] = useState<FeedbackFilter>('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const stats = useMemo(() => {
    let satisfied = 0;
    let neutral = 0;
    let dissatisfied = 0;
    let followUp = 0;
    for (const f of customerFeedback) {
      if (f.satisfaction === 'satisfied') satisfied += 1;
      else if (f.satisfaction === 'neutral') neutral += 1;
      else dissatisfied += 1;
      if (f.followUpNeeded) followUp += 1;
    }
    return {
      total: customerFeedback.length,
      satisfied,
      neutral,
      dissatisfied,
      followUp,
    };
  }, [customerFeedback]);

  const sortedCustomers = useMemo(
    () =>
      [...customers]
        .filter((c) => c.status !== 'archived')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [customers]
  );

  const selectedCustomer = useMemo(
    () => sortedCustomers.find((c) => c.id === selectedCustomerId) || sortedCustomers[0] || null,
    [sortedCustomers, selectedCustomerId]
  );

  const filteredFeedback = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customerFeedback]
      .filter((f) => {
        if (filter === 'follow_up' && !f.followUpNeeded) return false;
        if (
          (filter === 'satisfied' || filter === 'neutral' || filter === 'dissatisfied') &&
          f.satisfaction !== filter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          f.customerName.toLowerCase().includes(q) ||
          (f.note || '').toLowerCase().includes(q) ||
          (f.invoiceNumber || '').toLowerCase().includes(q) ||
          (f.loggedByName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const msA = a.createdAt ? a.createdAt.toDate().getTime() : 0;
        const msB = b.createdAt ? b.createdAt.toDate().getTime() : 0;
        return msB - msA;
      });
  }, [customerFeedback, filter, search]);

  const handleDelete = async (entry: CustomerFeedback) => {
    if (!shop || !operator) return;
    setDeletingId(entry.id);
    try {
      await deleteCustomerFeedback(shop, operator, entry);
    } finally {
      setDeletingId(null);
    }
  };

  const filterTabs: Array<{ id: FeedbackFilter; label: string; count: number }> = [
    { id: 'all', label: isTe ? 'అన్నీ' : 'All', count: stats.total },
    { id: 'follow_up', label: isTe ? 'ఫాలో-అప్' : 'Follow-up', count: stats.followUp },
    { id: 'satisfied', label: isTe ? 'సంతృప్తి' : 'Satisfied', count: stats.satisfied },
    { id: 'neutral', label: isTe ? 'సాధారణం' : 'Neutral', count: stats.neutral },
    { id: 'dissatisfied', label: isTe ? 'అసంతృప్తి' : 'Dissatisfied', count: stats.dissatisfied },
  ];

  return (
    <section
      aria-label={isTe ? 'కస్టమర్ ఫీడ్‌బ్యాక్' : 'Customer Feedback'}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden finance-view-enter"
    >
      {/* Clean Flat Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">
            {isTe ? 'ఫీడ్‌బ్యాక్' : 'Feedback'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono-num tabular-nums">
            {stats.total} {isTe ? 'నమోదులు' : 'entries'}
            {stats.followUp > 0 && (
              <>
                {' · '}
                <span className="font-semibold text-amber-700">
                  {stats.followUp} {isTe ? 'ఫాలో-అప్' : 'follow-up'}
                </span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {showForm ? (
            <>
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>{isTe ? 'మూసివేయి' : 'Close'}</span>
            </>
          ) : (
            <>
              <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
              <span>{isTe ? 'ఫీడ్‌బ్యాక్ నమోదు' : 'Log Feedback'}</span>
            </>
          )}
        </button>
      </div>

      {/* Collapsible Quick Log Form */}
      {showForm && shop && operator && (
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/50 space-y-3">
          {sortedCustomers.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isTe
                ? 'ఫీడ్‌బ్యాక్ నమోదు చేయడానికి ముందు కస్టమర్‌ను జోడించండి.'
                : 'Add a customer first before logging feedback.'}
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor="dash-feedback-customer"
                  className="text-xs font-semibold text-slate-700 shrink-0"
                >
                  {isTe ? 'కస్టమర్' : 'Customer'}
                </label>
                <select
                  id="dash-feedback-customer"
                  value={selectedCustomer?.id || ''}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 sm:max-w-xs w-full"
                >
                  {sortedCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.mobile ? `(${c.mobile})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selectedCustomer && (
                <QuickFeedbackForm
                  shop={shop}
                  operator={operator}
                  customerId={selectedCustomer.id}
                  customerName={selectedCustomer.name}
                  lang={lang}
                  compact
                  onSaved={() => setShowForm(false)}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Flat 4-Tile Summary Strip (click to filter) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-200 border-b border-slate-200">
        {(
          [
            {
              id: 'all' as const,
              label: isTe ? 'మొత్తం' : 'Total',
              value: stats.total,
              tone: 'text-slate-900',
            },
            {
              id: 'satisfied' as const,
              label: isTe ? 'సంతృప్తి' : 'Satisfied',
              value: stats.satisfied,
              tone: 'text-emerald-700',
            },
            {
              id: 'follow_up' as const,
              label: isTe ? 'ఫాలో-అప్' : 'Follow-up',
              value: stats.followUp,
              tone: stats.followUp > 0 ? 'text-amber-700' : 'text-slate-900',
            },
            {
              id: 'dissatisfied' as const,
              label: isTe ? 'అసంతృప్తి' : 'Dissatisfied',
              value: stats.dissatisfied,
              tone: stats.dissatisfied > 0 ? 'text-rose-700' : 'text-slate-900',
            },
          ] as const
        ).map((tile) => {
          const active = filter === tile.id;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setFilter(tile.id)}
              className={`px-4 sm:px-5 py-3 text-left transition-colors cursor-pointer summary-tile-hover ${
                active ? 'bg-slate-50' : 'bg-white hover:bg-slate-50/70'
              }`}
            >
              <p className="text-xs text-slate-500 font-medium">{tile.label}</p>
              <p className={`font-mono-num tabular-nums text-xl font-bold mt-0.5 ${tile.tone}`}>
                {tile.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Minimal Filter + Search Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={isTe ? 'ఫీడ్‌బ్యాక్ ఫిల్టర్లు' : 'Feedback filters'}
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar max-w-full"
        >
          {filterTabs.map((tItem) => {
            const active = filter === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tItem.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tItem.label}{' '}
                <span className="font-mono-num tabular-nums text-[11px] text-slate-400">
                  {tItem.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isTe ? 'కస్టమర్ లేదా నోట్ వెతకండి...' : 'Search customer or note...'}
            className="w-full h-9 pl-8 pr-8 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Single Flat Hairline-Divided Feed */}
      {filteredFeedback.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-1">
          <p className="text-sm font-medium text-slate-700">
            {isTe ? 'ఫీడ్‌బ్యాక్ నమోదులు ఏవీ లేవు' : 'No feedback entries found'}
          </p>
          <p className="text-xs text-slate-500">
            {search || filter !== 'all'
              ? isTe
                ? 'మరొక ఫిల్టర్ లేదా సెర్చ్ ప్రయత్నించండి.'
                : 'Try clearing the filter or search.'
              : isTe
                ? 'మొదటి కస్టమర్ నోట్ జోడించడానికి పైన "ఫీడ్‌బ్యాక్ నమోదు" క్లిక్ చేయండి.'
                : 'Use Log Feedback above to add a quick customer note.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredFeedback.map((entry) => (
            <div
              key={entry.id}
              className="px-4 sm:px-6 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/60 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold text-slate-900">{entry.customerName}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <SatisfactionText level={entry.satisfaction} isTe={isTe} />
                  {entry.followUpNeeded && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {isTe ? 'ఫాలో-అప్' : 'Follow-up'}
                      </span>
                    </>
                  )}
                  {entry.invoiceNumber && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-mono-num text-slate-500">{entry.invoiceNumber}</span>
                    </>
                  )}
                </div>

                {entry.note && (
                  <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed break-words">
                    {entry.note}
                  </p>
                )}

                <p className="text-[11px] text-slate-500 font-mono-num">
                  {formatShortTime(entry)} · <span className="font-sans">{entry.loggedByName}</span>
                </p>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  disabled={deletingId === entry.id}
                  onClick={() => void handleDelete(entry)}
                  title={isTe ? 'తొలగించు' : 'Delete entry'}
                  aria-label={isTe ? 'తొలగించు' : 'Delete entry'}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0 disabled:opacity-40 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
