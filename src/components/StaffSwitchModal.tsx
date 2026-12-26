import React, { useState } from 'react';
import { KeyRound, Scissors, ShieldCheck, ShoppingCart, Stethoscope, X } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { ActiveOperator, StaffType } from '../types';
import {
  getStaffRoleLabel,
  resolveStaffType,
  STAFF_ROLE_DEFINITIONS,
} from '../utils/staffRoles';

interface Props {
  onClose: () => void;
  onSwitched: (nextOperator?: ActiveOperator) => void;
}

function getRoleIcon(staffType: StaffType) {
  switch (staffType) {
    case 'vet_doctor':
      return Stethoscope;
    case 'groomer':
      return Scissors;
    case 'billing':
      return ShoppingCart;
    case 'admin':
    default:
      return ShieldCheck;
  }
}

export function StaffSwitchModal({ onClose, onSwitched }: Props) {
  const { operator, employees, lang, isDemoMode, switchOperatorByCredentials } = useShop();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const currentStaffType = operator
    ? resolveStaffType(operator.role, operator.staffType)
    : 'admin';
  const currentRoleDef = STAFF_ROLE_DEFINITIONS[currentStaffType];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await switchOperatorByCredentials(username, password);
      if (!res.ok) {
        setError(res.error || 'Invalid credentials.');
      } else {
        onSwitched(res.operator);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const activeEmployees = employees.filter((e) => e.active);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Staff Role Login
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
          <span className="truncate">
            Active: <strong className="text-slate-900">{operator?.name}</strong>
          </span>
          <span className={`font-semibold whitespace-nowrap shrink-0 ${currentRoleDef.textClass}`}>
            {getStaffRoleLabel(currentStaffType, lang)}
          </span>
        </div>

        {isDemoMode && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
            Testing Mode: click any role below (<strong className="font-mono-num">@admin</strong>,{' '}
            <strong className="font-mono-num">@cashier</strong>,{' '}
            <strong className="font-mono-num">@doctor</strong>, or{' '}
            <strong className="font-mono-num">@groomer</strong> · PIN:{' '}
            <strong className="font-mono-num">1234</strong>).
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Staff Username
            </label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g., admin, cashier, doctor, groomer"
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password / PIN</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password or PIN"
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {activeEmployees.length > 0 && (
          <div className="pt-1 space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500">Quick Select Staff Account:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
              {activeEmployees.map((e) => {
                const sType = resolveStaffType(e.role, e.staffType);
                const def = STAFF_ROLE_DEFINITIONS[sType];
                const Icon = getRoleIcon(sType);
                const isSelected = username.trim().toLowerCase() === e.username.toLowerCase();
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => {
                      setUsername(e.username);
                      if (isDemoMode) setPassword('1234');
                    }}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${def.avatarClass}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-900 truncate">
                        {e.name}
                      </span>
                      <span className="block text-[11px] text-slate-500 truncate">
                        <span className="font-mono-num">@{e.username}</span> ·{' '}
                        <span className={`font-medium ${def.textClass}`}>
                          {def.shortLabel}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {busy ? 'Verifying...' : 'Login as Staff'}
          </button>
        </div>
      </form>
    </div>
  );
}
