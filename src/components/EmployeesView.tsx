import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  Edit3,
  KeyRound,
  Loader2,
  MailX,
  RotateCcw,
  Scissors,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { AppUser, Employee, EmployeePermissions, RevokedEmailEntry, StaffType } from '../types';
import {
  deleteEmployee,
  restoreAppUserAccess,
  revokeAppUserAccess,
  revokeEmailAccess,
  saveEmployee,
  SUPER_ADMIN_EMAIL,
  toggleEmployeeActive,
  unblockEmailAccess,
} from '../services/shopService';
import { formatCurrency } from '../utils/calculations';
import {
  getDefaultPermissionsForStaffType,
  getStaffRoleLabel,
  normalizeEmployeePermissions,
  resolveStaffType,
  STAFF_ROLE_DEFINITIONS,
  STAFF_TYPE_ORDER,
  summarizeEmployeePermissions,
} from '../utils/staffRoles';

function formatTimestampShort(ts?: { toDate?: () => Date }): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  const d = ts.toDate();
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStaffRoleIcon(staffType: StaffType) {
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

const PERMISSION_ITEMS: {
  key: keyof Required<EmployeePermissions>;
  label: string;
  hint: string;
}[] = [
  {
    key: 'canCreateSales',
    label: 'Sales Billing & Invoices',
    hint: 'Create POS bills & print receipts',
  },
  {
    key: 'canAccessVetClinic',
    label: 'Vet Clinic (Doctor)',
    hint: 'OPD, Rx generator, patients, vaccines, labs & IPD',
  },
  {
    key: 'canAccessGrooming',
    label: 'Grooming',
    hint: 'Manage grooming bookings, packages & status',
  },
  {
    key: 'canViewStock',
    label: 'View Stock Inventory',
    hint: 'Check medicine stock & batch expiry',
  },
  {
    key: 'canEditCustomers',
    label: 'Customers',
    hint: 'Add, search & update customer profiles',
  },
  {
    key: 'canViewOwnSalesReports',
    label: 'Sales Reports',
    hint: 'View shift & daily billing reports',
  },
  {
    key: 'canProcessReturns',
    label: 'Returns & Credit Notes',
    hint: 'Process customer medicine returns',
  },
];

export function EmployeesView({ embedded = false }: { embedded?: boolean } = {}) {
  const {
    firebaseUser,
    isSuperAdmin,
    shop,
    operator,
    lang,
    employees,
    sales,
    consultations,
    vetPrescriptions,
    petGroomings,
    appUsers,
    revokedEmails,
  } = useShop();

  const [activeTab, setActiveTab] = useState<'desk_staff' | 'signin_access'>('desk_staff');

  // Desk Staff State
  const [staffSearch, setStaffSearch] = useState('');
  const [staffTypeFilter, setStaffTypeFilter] = useState<'all' | StaffType>('all');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [staffType, setStaffType] = useState<StaffType>('billing');
  const [active, setActive] = useState(true);
  const [perms, setPerms] = useState<Required<EmployeePermissions>>(
    getDefaultPermissionsForStaffType('billing')
  );

  // Sign-In Access Control State (Super Admin)
  const [userSearch, setUserSearch] = useState('');
  const [showBlockEmailForm, setShowBlockEmailForm] = useState(false);
  const [blockEmailInput, setBlockEmailInput] = useState('');
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<AppUser | null>(null);
  const [revokeReasonModal, setRevokeReasonModal] = useState('');
  const [actionUserId, setActionUserId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const activeStaffCount = useMemo(
    () => employees.filter((e) => e.active).length,
    [employees]
  );

  const roleCounts = useMemo(() => {
    const counts: Record<StaffType, number> = {
      admin: 0,
      billing: 0,
      vet_doctor: 0,
      groomer: 0,
    };
    for (const emp of employees) {
      const resolved = resolveStaffType(emp.role, emp.staffType);
      counts[resolved] += 1;
    }
    return counts;
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return employees.filter((emp) => {
      const resolved = resolveStaffType(emp.role, emp.staffType);
      if (staffTypeFilter !== 'all' && resolved !== staffTypeFilter) return false;
      if (!q) return true;
      const roleLabel = getStaffRoleLabel(resolved, lang).toLowerCase();
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.username.toLowerCase().includes(q) ||
        (emp.mobile || '').toLowerCase().includes(q) ||
        (emp.email || '').toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        resolved.includes(q)
      );
    });
  }, [employees, staffSearch, staffTypeFilter, lang]);

  const filteredAppUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return appUsers;
    return appUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.status.toLowerCase().includes(q)
    );
  }, [appUsers, userSearch]);

  const accessSummary = useMemo(() => {
    const activeCount = appUsers.filter((u) => u.status === 'active').length;
    const revokedUsersCount = appUsers.filter((u) => u.status === 'revoked').length;
    return {
      totalUsers: appUsers.length,
      activeCount,
      revokedUsersCount,
      blockedEmailsCount: revokedEmails.length,
    };
  }, [appUsers, revokedEmails]);

  const preBlockedOnlyEmails = useMemo(() => {
    const knownEmails = new Set(appUsers.map((u) => u.email.trim().toLowerCase()));
    return revokedEmails.filter((r) => !knownEmails.has(r.email.trim().toLowerCase()));
  }, [appUsers, revokedEmails]);

  // =========================================================================
  // Sign-In Access Control Handlers (Super Admin)
  // =========================================================================
  const handleConfirmRevokeUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operator || !revokeTarget) return;
    setErrMsg('');
    setMsg('');
    setBusy(true);
    setActionUserId(revokeTarget.uid);
    try {
      await revokeAppUserAccess(shop, operator, revokeTarget, revokeReasonModal);
      setMsg(
        `Removed app sign-in access for ${revokeTarget.displayName} (${revokeTarget.email}).`
      );
      setRevokeTarget(null);
      setRevokeReasonModal('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove access.');
    } finally {
      setBusy(false);
      setActionUserId(null);
    }
  };

  const handleRestoreUser = async (target: AppUser) => {
    if (!operator) return;
    setErrMsg('');
    setMsg('');
    setActionUserId(target.uid);
    try {
      await restoreAppUserAccess(shop, operator, target);
      setMsg(`Restored app sign-in access for ${target.displayName} (${target.email}).`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to restore access.');
    } finally {
      setActionUserId(null);
    }
  };

  const handleBlockByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operator) return;
    setErrMsg('');
    setMsg('');
    const cleanEmail = blockEmailInput.trim().toLowerCase();
    if (!cleanEmail) {
      setErrMsg('Enter an email address to remove access.');
      return;
    }
    setBusy(true);
    try {
      await revokeEmailAccess(shop, operator, cleanEmail, blockReasonInput, appUsers);
      setBlockEmailInput('');
      setBlockReasonInput('');
      setShowBlockEmailForm(false);
      setMsg(`Removed sign-in access for ${cleanEmail}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to block email.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnblockEmail = async (entry: RevokedEmailEntry) => {
    if (!operator) return;
    setErrMsg('');
    setMsg('');
    setActionUserId(entry.emailKey);
    try {
      await unblockEmailAccess(shop, operator, entry, appUsers);
      setMsg(`Restored sign-in access for ${entry.email}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove block.');
    } finally {
      setActionUserId(null);
    }
  };

  // =========================================================================
  // Desk Staff (Employee Username/PIN + Role-Based Permissions) Handlers
  // =========================================================================
  const handleSelectStaffType = (nextType: StaffType) => {
    setStaffType(nextType);
    setPerms(getDefaultPermissionsForStaffType(nextType));
  };

  const openAdd = (presetType: StaffType = 'billing') => {
    setEditing(null);
    setName('');
    setUsername('');
    setEmail('');
    setMobile('');
    setPassword('');
    setStaffType(presetType);
    setActive(true);
    setPerms(getDefaultPermissionsForStaffType(presetType));
    setErrMsg('');
    setShowModal(true);
  };

  const openEdit = (emp: Employee) => {
    const resolved = resolveStaffType(emp.role, emp.staffType);
    setEditing(emp);
    setName(emp.name);
    setUsername(emp.username);
    setEmail(emp.email || '');
    setMobile(emp.mobile || '');
    setPassword('');
    setStaffType(resolved);
    setActive(emp.active);
    setPerms(normalizeEmployeePermissions(emp.permissions, emp.role, resolved));
    setErrMsg('');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    setErrMsg('');
    setMsg('');

    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      setErrMsg('Username must be at least 3 characters.');
      return;
    }
    if (!/^[a-z0-9._-]+$/.test(cleanUser)) {
      setErrMsg('Username can only contain letters, numbers, dots, hyphens, or underscores.');
      return;
    }
    const duplicateUser = employees.find(
      (emp) => emp.username.toLowerCase() === cleanUser && emp.id !== editing?.id
    );
    if (duplicateUser) {
      setErrMsg('That employee username already exists.');
      return;
    }
    if (!editing && password.trim().length < 4) {
      setErrMsg('Password / PIN must be at least 4 characters.');
      return;
    }

    const isPrimaryAdminEdit = editing?.username === 'admin';
    const finalStaffType: StaffType = isPrimaryAdminEdit ? 'admin' : staffType;
    const finalRole: 'admin' | 'employee' = finalStaffType === 'admin' ? 'admin' : 'employee';

    setBusy(true);
    try {
      await saveEmployee(shop, operator, {
        id: editing?.id,
        name,
        username: isPrimaryAdminEdit ? 'admin' : cleanUser,
        email,
        mobile,
        password: password.trim() || undefined,
        existingPasswordHash: editing?.passwordHash,
        role: finalRole,
        staffType: finalStaffType,
        permissions: perms,
        active: isPrimaryAdminEdit ? true : active,
      });
      setShowModal(false);
      setMsg(
        editing
          ? `Updated ${getStaffRoleLabel(finalStaffType)} account for ${name}.`
          : `Created ${getStaffRoleLabel(finalStaffType)} login "@${cleanUser}" for ${name}.`
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEmployeeAccess = async (emp: Employee) => {
    if (!shop || !operator) return;
    if (emp.username === 'admin') {
      setErrMsg('Primary Admin account cannot have access removed.');
      return;
    }
    setErrMsg('');
    setMsg('');
    setActionUserId(emp.id);
    try {
      const nextActive = !emp.active;
      await toggleEmployeeActive(shop, operator, emp, nextActive);
      setMsg(
        nextActive
          ? `Restored login access for ${emp.name} (@${emp.username}).`
          : `Disabled login access for ${emp.name} (@${emp.username}).`
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update employee status.');
    } finally {
      setActionUserId(null);
    }
  };

  const handleDelete = async (emp: Employee) => {
    if (!shop || !operator) return;
    if (emp.username === 'admin') {
      setErrMsg('Primary Admin account cannot be deleted.');
      return;
    }
    setErrMsg('');
    setMsg('');
    await deleteEmployee(shop, operator, emp);
    setMsg(`Deleted staff account "${emp.name}".`);
  };

  const isEditingPrimaryAdmin = editing?.username === 'admin';
  const activeRoleLabel =
    staffTypeFilter === 'all'
      ? lang === 'te'
        ? 'అన్ని సిబ్బంది'
        : 'All Staff'
      : getStaffRoleLabel(staffTypeFilter, lang);
  const ActiveRoleIcon =
    staffTypeFilter === 'all' ? KeyRound : getStaffRoleIcon(staffTypeFilter);

  return (
    <>
      <section
        aria-label={t(lang, 'employeesTitle')}
        className="space-y-4 max-w-5xl"
      >
        {/* Unified Segmented Top Bar (Staff Role Scrollable Selector + App Access Tab) */}
        <div
          role="tablist"
          aria-label="Employee access views"
          className={`grid gap-1 p-1 bg-slate-100 rounded-xl ${
            isSuperAdmin ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {/* Staff Logins Tab — Language-Tab Style Scrollable Role Filter */}
          <div className="relative w-full min-w-0">
            <div
              aria-hidden="true"
              className={`w-full min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all pointer-events-none ${
                activeTab === 'desk_staff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <ActiveRoleIcon
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'desk_staff' ? 'text-slate-900' : 'text-slate-500'
                }`}
              />
              <span className="truncate">
                {activeTab === 'desk_staff'
                  ? `${activeRoleLabel} (${filteredEmployees.length})`
                  : `${lang === 'te' ? 'సిబ్బంది' : 'Staff'} (${employees.length})`}
              </span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'desk_staff' ? 'text-slate-600' : 'text-slate-400'
                }`}
              />
            </div>

            <select
              aria-label={lang === 'te' ? 'సిబ్బంది పాత్ర ఎంచుకోండి' : 'Filter Staff by Role'}
              value={staffTypeFilter}
              onPointerDown={() => {
                if (activeTab !== 'desk_staff') {
                  setActiveTab('desk_staff');
                  setErrMsg('');
                  setMsg('');
                }
              }}
              onChange={(e) => {
                setActiveTab('desk_staff');
                setStaffTypeFilter(e.target.value as 'all' | StaffType);
                setErrMsg('');
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            >
              <option value="all">
                {lang === 'te' ? 'అన్ని సిబ్బంది' : 'All Staff'} ({employees.length})
              </option>
              {STAFF_TYPE_ORDER.map((typeId) => (
                <option key={typeId} value={typeId}>
                  {getStaffRoleLabel(typeId, lang)} ({roleCounts[typeId]})
                </option>
              ))}
            </select>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signin_access'}
              onClick={() => {
                setActiveTab('signin_access');
                setErrMsg('');
                setMsg('');
              }}
              className={`w-full min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'signin_access'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'signin_access' ? 'text-slate-900' : 'text-slate-500'
                }`}
              />
              <span className="truncate">
                {lang === 'te' ? 'యాప్ యాక్సెస్' : 'App Access'} ({accessSummary.totalUsers})
              </span>
            </button>
          )}
        </div>

        {/* Status Alerts */}
        {errMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-900 flex items-center justify-between gap-2">
            <span>{errMsg}</span>
            <button
              type="button"
              onClick={() => setErrMsg('')}
              className="text-rose-500 hover:text-rose-800 cursor-pointer shrink-0"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {msg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {msg}
            </span>
            <button
              type="button"
              onClick={() => setMsg('')}
              className="text-emerald-600 hover:text-emerald-900 cursor-pointer shrink-0"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* SIMPLIFIED TAB 1: DESK STAFF LOGINS                               */}
        {/* ================================================================= */}
        {activeTab === 'desk_staff' && (
          <div className="border border-slate-200 bg-white rounded-2xl p-4 sm:p-5 space-y-4">
            {/* Compact Header + Primary CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                {embedded ? (
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                    {activeRoleLabel}
                  </h2>
                ) : (
                  <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                    {t(lang, 'employeesTitle')}
                  </h1>
                )}
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {activeStaffCount} {lang === 'te' ? 'యాక్టివ్' : 'active'} · {employees.length}{' '}
                  {lang === 'te' ? 'మొత్తం' : 'total'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => openAdd(staffTypeFilter === 'all' ? 'billing' : staffTypeFilter)}
                className="w-full sm:w-auto h-11 inline-flex items-center justify-center gap-2 px-5 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>{t(lang, 'addEmployee')}</span>
              </button>
            </div>

            {/* Clean Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={
                  lang === 'te' ? 'పేరు, యూజర్‌నేమ్ వెతకండి...' : 'Search staff name or username...'
                }
                className="w-full h-11 pl-10 pr-3.5 text-sm bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-slate-400"
              />
            </div>

            {/* Clean Responsive Staff List */}
            {filteredEmployees.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5">
                <div className="w-10 h-10 mx-auto rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <p className="font-display text-sm font-bold text-slate-900">
                  {staffTypeFilter === 'all'
                    ? 'No staff accounts found'
                    : `No ${getStaffRoleLabel(staffTypeFilter, lang)} accounts yet`}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    openAdd(staffTypeFilter === 'all' ? 'billing' : staffTypeFilter)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {staffTypeFilter === 'all'
                    ? t(lang, 'addEmployee')
                    : `Add ${getStaffRoleLabel(staffTypeFilter, lang)}`}
                </button>
              </div>
            ) : (
              <>
                {/* Desktop Clean Table */}
                <div className="hidden md:block border border-slate-200 rounded-xl overflow-x-auto bg-white">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold">Staff</th>
                        <th className="text-left px-4 py-3 font-semibold">Role &amp; Status</th>
                        <th className="text-left px-4 py-3 font-semibold">Activity</th>
                        <th className="text-left px-4 py-3 font-semibold">Permissions</th>
                        <th className="text-right px-4 py-3 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredEmployees.map((emp) => {
                        const resolvedType = resolveStaffType(emp.role, emp.staffType);
                        const roleDef = STAFF_ROLE_DEFINITIONS[resolvedType];
                        const RoleIcon = getStaffRoleIcon(resolvedType);
                        const rowBusy = actionUserId === emp.id;
                        const isPrimaryAdmin = emp.username === 'admin';
                        const permList = summarizeEmployeePermissions(emp);

                        const empSales = sales.filter(
                          (s) => s.createdBy === emp.id || s.createdByName === emp.name
                        );
                        const empSalesTotal = empSales.reduce((a, s) => a + s.grandTotal, 0);
                        const empConsults = consultations.filter(
                          (c) =>
                            c.createdBy === emp.id ||
                            c.doctorName.toLowerCase() === emp.name.toLowerCase()
                        );
                        const empRx = vetPrescriptions.filter(
                          (rx) =>
                            rx.createdBy === emp.id ||
                            rx.doctorName.toLowerCase() === emp.name.toLowerCase()
                        );
                        const empGroomings = petGroomings.filter(
                          (g) =>
                            g.createdBy === emp.id ||
                            g.groomerName.toLowerCase() === emp.name.toLowerCase()
                        );

                        const activityLabel =
                          resolvedType === 'vet_doctor'
                            ? `${empConsults.length} OPD · ${empRx.length} Rx`
                            : resolvedType === 'groomer'
                              ? `${empGroomings.length} ${empGroomings.length === 1 ? 'booking' : 'bookings'} · ${formatCurrency(
                                  empGroomings.reduce((sum, g) => sum + g.totalAmount, 0)
                                )}`
                              : `${empSales.length} ${empSales.length === 1 ? 'bill' : 'bills'} · ${formatCurrency(empSalesTotal)}`;

                        return (
                          <tr key={emp.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    emp.active ? 'bg-slate-100 text-slate-700' : 'bg-slate-100 text-slate-400'
                                  }`}
                                >
                                  <RoleIcon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900">{emp.name}</p>
                                  <p className="font-mono-num text-[11px] text-slate-500">
                                    @{emp.username}
                                    {emp.mobile ? ` · ${emp.mobile}` : ''}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <p className={`font-semibold ${roleDef.textClass}`}>
                                {getStaffRoleLabel(resolvedType, lang)}
                              </p>
                              <p
                                className={`text-[11px] font-semibold ${
                                  emp.active ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {emp.active ? 'Active' : 'Disabled'}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-num tabular-nums text-slate-700 whitespace-nowrap">
                              {activityLabel}
                            </td>
                            <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate">
                              {permList}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {!isPrimaryAdmin && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => handleToggleEmployeeAccess(emp)}
                                    className={`h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                                      emp.active
                                        ? 'text-rose-700 bg-white hover:bg-rose-50 border-rose-200'
                                        : 'text-emerald-800 bg-white hover:bg-emerald-50 border-emerald-200'
                                    }`}
                                  >
                                    {rowBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : emp.active ? (
                                      <UserX className="w-3.5 h-3.5" />
                                    ) : (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    )}
                                    <span>{emp.active ? 'Disable' : 'Restore'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEdit(emp)}
                                  className="h-9 inline-flex items-center gap-1 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                                  title="Edit Staff & Permissions"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                {!isPrimaryAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(emp)}
                                    className="h-9 w-9 inline-flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                                    title="Delete Staff Account"
                                    aria-label={`Delete ${emp.name}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Simple Cards */}
                <div className="md:hidden space-y-2.5">
                  {filteredEmployees.map((emp) => {
                    const resolvedType = resolveStaffType(emp.role, emp.staffType);
                    const roleDef = STAFF_ROLE_DEFINITIONS[resolvedType];
                    const RoleIcon = getStaffRoleIcon(resolvedType);
                    const rowBusy = actionUserId === emp.id;
                    const isPrimaryAdmin = emp.username === 'admin';
                    const permList = summarizeEmployeePermissions(emp);

                    const empSales = sales.filter(
                      (s) => s.createdBy === emp.id || s.createdByName === emp.name
                    );
                    const empSalesTotal = empSales.reduce((a, s) => a + s.grandTotal, 0);
                    const empConsults = consultations.filter(
                      (c) =>
                        c.createdBy === emp.id ||
                        c.doctorName.toLowerCase() === emp.name.toLowerCase()
                    );
                    const empRx = vetPrescriptions.filter(
                      (rx) =>
                        rx.createdBy === emp.id ||
                        rx.doctorName.toLowerCase() === emp.name.toLowerCase()
                    );
                    const empGroomings = petGroomings.filter(
                      (g) =>
                        g.createdBy === emp.id ||
                        g.groomerName.toLowerCase() === emp.name.toLowerCase()
                    );

                    const activityLabel =
                      resolvedType === 'vet_doctor'
                        ? `${empConsults.length} OPD · ${empRx.length} Rx`
                        : resolvedType === 'groomer'
                          ? `${empGroomings.length} ${empGroomings.length === 1 ? 'booking' : 'bookings'} · ${formatCurrency(
                              empGroomings.reduce((sum, g) => sum + g.totalAmount, 0)
                            )}`
                          : `${empSales.length} ${empSales.length === 1 ? 'bill' : 'bills'} · ${formatCurrency(empSalesTotal)}`;

                    return (
                      <div
                        key={emp.id}
                        className="p-4 bg-white border border-slate-200 rounded-xl space-y-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                            <RoleIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900 truncate">
                                {emp.name}
                              </span>
                              <span
                                className={`text-xs font-semibold shrink-0 ${
                                  emp.active ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {emp.active ? 'Active' : 'Disabled'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              <span className={`font-semibold ${roleDef.textClass}`}>
                                {getStaffRoleLabel(resolvedType, lang)}
                              </span>{' '}
                              · <span className="font-mono-num">@{emp.username}</span>
                            </p>
                            <p className="text-xs font-mono-num tabular-nums text-slate-600 mt-1">
                              {activityLabel}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {permList}
                              {emp.mobile ? ` · ${emp.mobile}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100">
                          {!isPrimaryAdmin && (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => handleToggleEmployeeAccess(emp)}
                              className={`flex-1 h-11 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                                emp.active
                                  ? 'text-rose-700 bg-white hover:bg-rose-50 border-rose-200'
                                  : 'text-emerald-800 bg-white hover:bg-emerald-50 border-emerald-200'
                              }`}
                            >
                              {rowBusy ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : emp.active ? (
                                <UserX className="w-4 h-4" />
                              ) : (
                                <UserCheck className="w-4 h-4" />
                              )}
                              <span>{emp.active ? 'Disable' : 'Restore'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(emp)}
                            className="flex-1 h-11 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                            title="Edit Staff & Permissions"
                          >
                            <Edit3 className="w-4 h-4" />
                            <span>Edit</span>
                          </button>
                          {!isPrimaryAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(emp)}
                              className="h-11 w-11 inline-flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-xl transition-colors cursor-pointer shrink-0"
                              title="Delete Staff Account"
                              aria-label={`Delete ${emp.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* SIMPLIFIED TAB 2: APP SIGN-IN ACCESS CONTROL (SUPER ADMIN)        */}
        {/* ================================================================= */}
        {activeTab === 'signin_access' && isSuperAdmin && (
          <div className="border border-slate-200 bg-white rounded-2xl p-4 sm:p-5 space-y-4">
            {/* Compact Header + Block Email Action */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                  {lang === 'te' ? 'యాప్ సైన్-ఇన్ యాక్సెస్' : 'App Sign-In Access'}
                </h2>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  <span className="text-emerald-700 font-semibold">
                    {accessSummary.activeCount} active
                  </span>
                  {' · '}
                  <span
                    className={
                      accessSummary.revokedUsersCount > 0
                        ? 'text-rose-700 font-semibold'
                        : 'text-slate-600'
                    }
                  >
                    {accessSummary.revokedUsersCount} removed
                  </span>
                  {accessSummary.blockedEmailsCount > 0 && (
                    <>
                      {' · '}
                      <span className="text-rose-700 font-semibold">
                        {accessSummary.blockedEmailsCount} blocked
                      </span>
                    </>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowBlockEmailForm((v) => !v);
                  setErrMsg('');
                }}
                className={`h-10 inline-flex items-center justify-center gap-1.5 px-3.5 text-[13px] font-semibold rounded-xl border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  showBlockEmailForm
                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                    : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                }`}
              >
                {showBlockEmailForm ? (
                  <>
                    <X className="w-4 h-4 shrink-0" />
                    <span>Close</span>
                  </>
                ) : (
                  <>
                    <MailX className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Block Email</span>
                  </>
                )}
              </button>
            </div>

            {/* Collapsible Block Email Form */}
            {showBlockEmailForm && (
              <form
                onSubmit={handleBlockByEmail}
                className="bg-rose-50/60 border border-rose-200 rounded-xl p-3.5 space-y-2.5"
              >
                <p className="text-xs font-bold text-rose-950">Block Google Account by Email</p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <input
                      type="email"
                      required
                      value={blockEmailInput}
                      onChange={(e) => setBlockEmailInput(e.target.value)}
                      placeholder="person@gmail.com"
                      className="w-full h-10 px-3 text-sm bg-white border border-rose-200 rounded-lg focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      maxLength={240}
                      value={blockReasonInput}
                      onChange={(e) => setBlockReasonInput(e.target.value)}
                      placeholder="Reason (optional)"
                      className="w-full h-10 px-3 text-sm bg-white border border-rose-200 rounded-lg focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Ban className="w-4 h-4" />
                      )}
                      <span>Block</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Clean Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name or email..."
                className="w-full h-10 pl-10 pr-3.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>

            {/* Clean Responsive Google Accounts List */}
            {filteredAppUsers.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No signed-in user accounts match your filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 bg-white border border-slate-200/80 rounded-xl overflow-hidden">
                {filteredAppUsers.map((u) => {
                  const isPrimaryOwner =
                    u.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL ||
                    u.uid === firebaseUser?.uid;
                  const isRevoked = u.status === 'revoked';
                  const rowBusy = actionUserId === u.uid;

                  return (
                    <div
                      key={u.uid}
                      className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {u.photoUrl ? (
                          <img
                            src={u.photoUrl}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                            {(u.displayName || u.email).charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {u.displayName}
                            </span>
                            {isPrimaryOwner && (
                              <span className="text-xs font-semibold text-emerald-700">
                                · Owner
                              </span>
                            )}
                          </div>
                          <p className="font-mono-num text-xs text-slate-500 truncate mt-0.5">
                            {u.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs mt-0.5">
                            <span
                              className={
                                isRevoked
                                  ? 'font-semibold text-rose-700'
                                  : 'font-semibold text-emerald-700'
                              }
                            >
                              {isRevoked ? 'Access Removed' : 'Active'}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-mono-num text-slate-600">
                              {formatTimestampShort(u.lastLoginAt || u.createdAt)}
                            </span>
                            {isRevoked && u.revokedReason && (
                              <>
                                <span aria-hidden="true" className="text-slate-400">
                                  ·
                                </span>
                                <span className="text-slate-600 truncate">{u.revokedReason}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        {isPrimaryOwner ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            Protected
                          </span>
                        ) : isRevoked ? (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => handleRestoreUser(u)}
                            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {rowBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => {
                              setRevokeTarget(u);
                              setRevokeReasonModal('');
                              setErrMsg('');
                            }}
                            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Remove Access
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pre-Blocked Emails List */}
            {preBlockedOnlyEmails.length > 0 && (
              <div className="pt-3 border-t border-indigo-100 space-y-2">
                <p className="text-xs font-bold text-slate-800">
                  Pre-Blocked Emails ({preBlockedOnlyEmails.length})
                </p>
                <div className="divide-y divide-slate-100 bg-white border border-slate-200/80 rounded-xl overflow-hidden">
                  {preBlockedOnlyEmails.map((entry) => {
                    const rowBusy = actionUserId === entry.emailKey;
                    return (
                      <div
                        key={entry.emailKey}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-semibold text-slate-900">
                            {entry.email}
                          </span>
                          {entry.reason && (
                            <span className="text-slate-500"> · {entry.reason}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() => handleUnblockEmail(entry)}
                          className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {rowBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}
                          Unblock
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Confirm Remove Sign-In Access Modal */}
      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-access-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setRevokeTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmRevokeUser}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <UserX className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="revoke-access-modal-title"
                    className="font-display text-base font-bold text-slate-900"
                  >
                    Remove App Access
                  </h2>
                  <p className="text-xs text-slate-500">Immediate lockout across active sessions</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                disabled={busy}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5">
              <p className="font-semibold text-slate-900">{revokeTarget.displayName}</p>
              <p className="font-mono-num text-slate-600">{revokeTarget.email}</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={revokeReasonModal}
                onChange={(e) => setRevokeReasonModal(e.target.value)}
                placeholder="e.g., Access no longer required"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busy}
                onClick={() => setRevokeTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Ban className="w-3.5 h-3.5" />
                )}
                Remove Access
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Role-Based Staff Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowModal(false);
          }}
        >
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl p-5 sm:p-6 space-y-4 shadow-xl my-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-cyan-600" />
                {editing ? 'Edit Staff Account & Role' : 'Add Staff Account'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {errMsg}
              </div>
            )}

            {/* Staff Role Type Selector Cards */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-800">
                Staff Role Type *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {STAFF_TYPE_ORDER.map((typeId) => {
                  const def = STAFF_ROLE_DEFINITIONS[typeId];
                  const Icon = getStaffRoleIcon(typeId);
                  const selected = staffType === typeId;
                  const disabled = isEditingPrimaryAdmin && typeId !== 'admin';
                  return (
                    <button
                      key={typeId}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectStaffType(typeId)}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        selected
                          ? 'border-cyan-600 bg-cyan-50/70 ring-1 ring-cyan-500/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${def.avatarClass}`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-slate-900">
                          {getStaffRoleLabel(typeId, lang)}
                        </span>
                        <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">
                          {def.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Staff Credentials */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    staffType === 'vet_doctor'
                      ? 'Dr. Kavya Nair'
                      : staffType === 'groomer'
                        ? 'Rahul Verma'
                        : 'Anitha Reddy'
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  disabled={isEditingPrimaryAdmin}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    staffType === 'vet_doctor'
                      ? 'dr_kavya'
                      : staffType === 'groomer'
                        ? 'rahul_groomer'
                        : 'anitha_billing'
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-cyan-500 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editing ? 'New Password / PIN (optional)' : 'Password / PIN *'}
                </label>
                <input
                  type="password"
                  required={!editing}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 4 chars"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {!isEditingPrimaryAdmin && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Account Active (can log in on clinic workstation)
              </label>
            )}

            {/* Granular Role-Based Permissions */}
            {staffType !== 'admin' ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">
                    Login Permissions ({getStaffRoleLabel(staffType, lang)})
                  </p>
                  <button
                    type="button"
                    onClick={() => setPerms(getDefaultPermissionsForStaffType(staffType))}
                    className="text-[11px] font-semibold text-cyan-700 hover:underline cursor-pointer"
                  >
                    Reset role defaults
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  {PERMISSION_ITEMS.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-start gap-2 p-2 rounded-lg bg-white border border-slate-200/80 hover:border-cyan-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={perms[item.key]}
                        onChange={(e) =>
                          setPerms({ ...perms, [item.key]: e.target.checked })
                        }
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-800 leading-tight">
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                          {item.hint}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Purchases, P&amp;L financials, Admin settings, Audit logs, and Backups stay restricted to Admin accounts.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900">
                <strong>Admin role</strong> grants full access to all clinic, pharmacy, grooming, purchases, financial reports, and staff management modules.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
