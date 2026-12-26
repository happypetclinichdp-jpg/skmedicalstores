import React, { useEffect, useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Customer, Language } from '../types';
import { CustomerFormModal } from './CustomerFormModal';

interface CustomerSelectOrNewFieldProps {
  customers: Customer[];
  selectedCustomerId: string;
  customerName: string;
  onSelectCustomer: (customerId: string, customer?: Customer) => void;
  onCustomerNameChange: (name: string) => void;
  required?: boolean;
  label?: string;
  lang?: Language;
  initialMobile?: string;
  inputClassName?: string;
  /** Change this token (e.g. when a modal opens or edits a record) to resync initial Select/New tab. */
  resetKey?: string | number | boolean;
  compact?: boolean;
}

export function CustomerSelectOrNewField({
  customers,
  selectedCustomerId,
  customerName,
  onSelectCustomer,
  onCustomerNameChange,
  required = true,
  label,
  lang = 'en',
  initialMobile = '',
  inputClassName,
  resetKey,
  compact = false,
}: CustomerSelectOrNewFieldProps) {
  const [recentCustomer, setRecentCustomer] = useState<Customer | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  const activeCustomers = useMemo(() => {
    const base = customers.filter((c) => c.status !== 'archived');
    if (recentCustomer && !base.some((c) => c.id === recentCustomer.id)) {
      return [recentCustomer, ...base];
    }
    return base;
  }, [customers, recentCustomer]);

  const computePreferredMode = (): 'select' | 'new' => {
    if (selectedCustomerId) return 'select';
    if (customerName.trim().length > 0) return 'new';
    return activeCustomers.length > 0 ? 'select' : 'new';
  };

  const [mode, setMode] = useState<'select' | 'new'>(computePreferredMode);

  useEffect(() => {
    setMode(computePreferredMode());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  useEffect(() => {
    if (selectedCustomerId) {
      setMode('select');
    }
  }, [selectedCustomerId]);

  const displayLabel = label ?? (lang === 'te' ? 'కస్టమర్' : 'Customer');
  const baseFieldCls =
    inputClassName ||
    'w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/30';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className={compact ? 'block text-[11px] font-medium text-slate-600' : 'block text-xs font-semibold text-slate-700'}>
          {displayLabel}
          {required && <span className="text-rose-500"> *</span>}
        </label>

        <div
          role="tablist"
          aria-label="Customer selection mode"
          className="inline-flex items-center rounded-lg bg-slate-100 border border-slate-200 p-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'select'}
            onClick={() => setMode('select')}
            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'select'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'te' ? 'ఎంచుకోండి' : 'Select'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'new'}
            onClick={() => {
              setMode('new');
              if (selectedCustomerId) {
                onSelectCustomer('');
              }
            }}
            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'new'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'te' ? 'కొత్తది' : 'New'}
          </button>
        </div>
      </div>

      {mode === 'select' ? (
        <select
          required={required}
          value={selectedCustomerId}
          onChange={(e) => {
            const id = e.target.value;
            const found = activeCustomers.find((c) => c.id === id);
            onSelectCustomer(id, found);
          }}
          className={baseFieldCls}
        >
          <option value="">{lang === 'te' ? 'కస్టమర్‌ను ఎంచుకోండి' : 'Select Customer'}</option>
          {activeCustomers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.mobile ? ` (${c.mobile})` : ''}
              {c.villageTown ? ` · ${c.villageTown}` : ''}
            </option>
          ))}
        </select>
      ) : (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            required={required}
            value={customerName}
            onChange={(e) => onCustomerNameChange(e.target.value)}
            maxLength={120}
            placeholder={lang === 'te' ? 'కొత్త కస్టమర్ పేరు' : 'Enter the customer name'}
            className={baseFieldCls}
          />
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            title={
              lang === 'te'
                ? 'కస్టమర్ డైరెక్టరీలో సేవ్ చేయండి'
                : 'Add & save to Customer Directory'
            }
            className="px-2.5 py-2 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{lang === 'te' ? 'సేవ్' : 'Add'}</span>
          </button>
        </div>
      )}

      <CustomerFormModal
        open={showNewModal}
        initialName={customerName}
        initialMobile={initialMobile}
        onClose={() => setShowNewModal(false)}
        onSaved={(saved) => {
          setRecentCustomer(saved);
          setShowNewModal(false);
          onSelectCustomer(saved.id, saved);
          setMode('select');
        }}
      />
    </div>
  );
}
