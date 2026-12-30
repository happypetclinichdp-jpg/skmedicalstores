import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cloud,
  CloudOff,
  Contact,
  Edit3,
  FileSpreadsheet,
  Flag,
  History,
  IndianRupee,
  Link2,
  Loader2,
  MessageSquareHeart,
  MessageSquarePlus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { connectGoogleWorkspaceWithPopup } from '../firebase';
import { useGoogleContactsSync } from '../hooks/useGoogleContactsSync';
import { t } from '../i18n/translations';
import { Customer, CustomerFeedback, SalesInvoice } from '../types';
import { formatCurrency, formatDateShort, todayISO } from '../utils/calculations';
import {
  archiveOrDeleteCustomer,
  collectCustomerPayment,
} from '../services/shopService';
import {
  clearGoogleContactsSyncAuthError,
  processGoogleContactsSyncQueue,
  retryFailedCustomerGoogleSync,
  setGoogleContactsAutoSyncEnabled,
} from '../services/googleContactsSyncService';
import { exportToExcel } from '../utils/exportUtils';
import {
  CustomerFeedbackList,
  QuickFeedbackForm,
  SatisfactionBadge,
} from './FeedbackModule';
import { getAnimalCategoryTextClass } from '../utils/categoryTheme';
import { formatSexDisplay, parseAnimalDetails } from '../utils/animalDetails';
import { CustomerMedicalHistoryTab } from './CustomerMedicalHistoryTab';
import { GoogleContactsView } from './GoogleContactsView';
import { CustomerFormModal } from './CustomerFormModal';

interface Props {
  onInspectInvoice: (inv: SalesInvoice) => void;
  embedded?: boolean;
}

export function CustomersView({ onInspectInvoice, embedded = false }: Props) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    customers,
    sales,
    customerFeedback,
    animalPatients,
    consultations,
    clinicVaccinations,
    clinicLabReports,
    clinicAdmissions,
    petMedicalLinks,
  } = useShop();
  const googleSync = useGoogleContactsSync(shop?.id, shop?.shopName);

  const [activeSection, setActiveSection] = useState<'directory' | 'google_contacts'>('directory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'dues'>('active');

  // Google Contacts background auto-sync UI state
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [showEnableAutoSyncModal, setShowEnableAutoSyncModal] = useState(false);
  const [showSyncPendingModal, setShowSyncPendingModal] = useState(false);

  // Add / Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  // History & Due Collection modal
  const [historyCust, setHistoryCust] = useState<Customer | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'medical_history'>('overview');
  const [preselectedSaleIdForLink, setPreselectedSaleIdForLink] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'Cash' | 'UPI'>('Cash');
  const [showAddFeedbackInProfile, setShowAddFeedbackInProfile] = useState(false);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'active' && c.status !== 'active') return false;
      if (statusFilter === 'archived' && c.status !== 'archived') return false;
      if (statusFilter === 'dues' && (c.status !== 'active' || c.outstandingBalance <= 0)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        c.villageTown.toLowerCase().includes(q) ||
        (c.farmerId && c.farmerId.toLowerCase().includes(q))
      );
    });
  }, [customers, search, statusFilter]);

  const customerCounts = useMemo(() => {
    let active = 0;
    let dues = 0;
    let archived = 0;
    let outstanding = 0;
    for (const c of customers) {
      if (c.status === 'active') {
        active += 1;
        if (c.outstandingBalance > 0) {
          dues += 1;
          outstanding += c.outstandingBalance;
        }
      } else if (c.status === 'archived') {
        archived += 1;
      }
    }
    return { active, dues, archived, outstanding };
  }, [customers]);

  const totalOutstanding = customerCounts.outstanding;

  const openAdd = () => {
    setEditing(null);
    setShowModal(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setShowModal(true);
  };

  const handleConnectGoogleForSync = async () => {
    setConnectingGoogle(true);
    setErrMsg('');
    clearGoogleContactsSyncAuthError();
    try {
      await connectGoogleWorkspaceWithPopup();
      setMsg(
        lang === 'te'
          ? 'Google Contacts కనెక్ట్ అయింది. కొత్త కస్టమర్ల బ్యాక్‌గ్రౌండ్ సింక్ సిద్ధంగా ఉంది.'
          : 'Google Contacts connected. Background sync for new customers is ready.'
      );
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or failed. Please try again.'
      );
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleToggleAutoSyncClick = () => {
    if (!shop) return;
    if (googleSync.autoSyncEnabled) {
      setGoogleContactsAutoSyncEnabled(shop.id, false);
      setMsg(
        lang === 'te'
          ? 'Google Contacts ఆటో-సింక్ నిలిపివేయబడింది.'
          : 'Google Contacts auto-sync paused.'
      );
    } else {
      setShowEnableAutoSyncModal(true);
    }
  };

  const handleConfirmEnableAutoSync = async () => {
    if (!shop) return;
    setShowEnableAutoSyncModal(false);
    setGoogleContactsAutoSyncEnabled(shop.id, true);
    if (!googleSync.isConnected) {
      await handleConnectGoogleForSync();
    } else {
      setMsg(
        lang === 'te'
          ? 'కొత్త కస్టమర్లకు Google Contacts ఆటో-సింక్ ప్రారంభమైంది.'
          : 'Google Contacts Auto-Sync is now enabled for new customers.'
      );
    }
  };

  const handleConfirmSyncPending = () => {
    setShowSyncPendingModal(false);
    void processGoogleContactsSyncQueue();
  };

  const handleArchiveOrDelete = async (c: Customer, action: 'archive' | 'restore' | 'delete') => {
    if (!shop || !operator) return;
    setErrMsg('');
    setMsg('');
    try {
      await archiveOrDeleteCustomer(shop, operator, c, action);
      const verb = action === 'archive' ? 'archived' : action === 'restore' ? 'restored' : 'deleted';
      setMsg(`Customer "${c.name}" ${verb} successfully.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleCollectDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !historyCust) return;
    setBusy(true);
    setErrMsg('');
    try {
      await collectCustomerPayment(shop, operator, historyCust, Number(payAmount) || 0, payMode);
      setMsg(`Payment of ${formatCurrency(Number(payAmount) || 0)} recorded for ${historyCust.name}.`);
      setPayAmount('');
      setHistoryCust(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Payment collection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = () => {
    const rows = customers.map((c) => ({
      Name: c.name,
      Mobile: c.mobile,
      'Village / Town': c.villageTown,
      Address: c.address || '',
      'Animal Category': c.animalCategory,
      'Animal Details': c.animalDetails || '',
      'Farmer ID': c.farmerId || '',
      'Total Purchases': c.totalPurchases,
      'Outstanding Balance': c.outstandingBalance,
      Invoices: c.invoiceCount,
      Status: c.status,
    }));
    exportToExcel(rows, 'Customers', `SK_Vet_Customers_${todayISO()}`);
  };

  const feedbackByCustomer = useMemo(() => {
    const map = new Map<string, CustomerFeedback[]>();
    for (const f of customerFeedback) {
      const list = map.get(f.customerId);
      if (list) list.push(f);
      else map.set(f.customerId, [f]);
    }
    return map;
  }, [customerFeedback]);

  const linkedHistorySales = useMemo(() => {
    if (!historyCust) return [];
    return sales.filter((s) => s.customerId === historyCust.id);
  }, [sales, historyCust]);

  const linkedFeedback = useMemo(() => {
    if (!historyCust) return [];
    return feedbackByCustomer.get(historyCust.id) || [];
  }, [feedbackByCustomer, historyCust]);

  const linkedMedicalCountByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of petMedicalLinks) {
      map.set(l.customerId, (map.get(l.customerId) || 0) + 1);
    }
    return map;
  }, [petMedicalLinks]);

  const linkedSaleIdsForHistoryCust = useMemo(() => {
    if (!historyCust) return new Set<string>();
    return new Set(
      petMedicalLinks.filter((l) => l.customerId === historyCust.id).map((l) => l.saleId)
    );
  }, [petMedicalLinks, historyCust]);

  const openCustomerProfile = (c: Customer, tab: 'overview' | 'medical_history' = 'overview') => {
    setHistoryCust(c);
    setProfileTab(tab);
    setPreselectedSaleIdForLink(null);
    setShowAddFeedbackInProfile(false);
    setPayAmount(c.outstandingBalance > 0 ? String(c.outstandingBalance) : '');
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Title + Unified Stacked Top-Right Card (matching Stock Inventory) */}
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0 pt-0.5 sm:pt-0">
          {!embedded && (
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              {t(lang, 'customersTitle')}
            </h1>
          )}
          <span className="text-xs text-slate-500 font-mono-num tabular-nums">
            {customerCounts.active} {lang === 'te' ? 'కస్టమర్లు' : 'active'}
            {customerCounts.dues > 0 && (
              <>
                {' · '}
                <strong className="text-rose-700">
                  {customerCounts.dues} {lang === 'te' ? 'బాకీ' : 'dues'}
                </strong>
              </>
            )}
          </span>
        </div>

        {/* Unified Top-Right Control Card (stacked on mobile, horizontal on desktop) */}
        <div
          role="tablist"
          aria-label={lang === 'te' ? 'కస్టమర్ విభాగాలు' : 'Customer sections'}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'directory'}
            onClick={() => setActiveSection('directory')}
            className={`h-9 sm:h-8 min-w-[132px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeSection === 'directory'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-white text-slate-800 hover:bg-cyan-50/70'
            }`}
          >
            <Users
              className={`w-3.5 h-3.5 shrink-0 ${
                activeSection === 'directory' ? 'text-white' : 'text-cyan-700'
              }`}
            />
            <span>{lang === 'te' ? 'కస్టమర్లు' : 'Directory'}</span>
            <span
              className={`font-mono-num tabular-nums text-[11px] ${
                activeSection === 'directory' ? 'text-white/90' : 'text-slate-500 font-bold'
              }`}
            >
              ({customerCounts.active})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'google_contacts'}
            onClick={() => setActiveSection('google_contacts')}
            className={`h-9 sm:h-8 min-w-[132px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeSection === 'google_contacts'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-white text-slate-800 hover:bg-sky-50/70'
            }`}
          >
            <Contact
              className={`w-3.5 h-3.5 shrink-0 ${
                activeSection === 'google_contacts' ? 'text-white' : 'text-sky-700'
              }`}
            />
            <span>{t(lang, 'navGoogleContacts')}</span>
          </button>

          <button
            type="button"
            onClick={openAdd}
            className="h-9 sm:h-8 min-w-[132px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors bg-teal-700 hover:bg-teal-800 text-white shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{t(lang, 'addCustomer')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="h-9 sm:h-8 min-w-[132px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors bg-white text-slate-800 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {errMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-700 flex items-center justify-between gap-2">
          <span>{errMsg}</span>
          <button
            type="button"
            onClick={() => setErrMsg('')}
            aria-label="Dismiss error"
            className="p-0.5 text-rose-500 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {msg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {msg}
          </span>
          <button
            type="button"
            onClick={() => setMsg('')}
            aria-label="Dismiss notice"
            className="p-0.5 text-emerald-600 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeSection === 'google_contacts' ? (
        <GoogleContactsView embedded />
      ) : (
        <>
          {/* Compact 3-Column Summary Strip (Customers · Dues · Google Sync) */}
          <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className="px-4 py-3.5 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-slate-500">
                {lang === 'te' ? 'యాక్టివ్ కస్టమర్లు' : 'Active Customers'}
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-num tabular-nums text-xl font-bold text-slate-900">
                  {customerCounts.active}
                </span>
                {customerCounts.archived > 0 && (
                  <span className="text-xs text-slate-600">
                    · {customerCounts.archived} archived
                  </span>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('dues')}
              className="px-4 py-3.5 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-slate-500">
                {lang === 'te' ? 'బాకీ మొత్తం' : 'Outstanding Dues'}
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`font-mono-num tabular-nums text-xl font-bold ${
                    totalOutstanding > 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {formatCurrency(totalOutstanding)}
                </span>
                <span className="text-xs text-slate-500 font-mono-num tabular-nums">
                  · {customerCounts.dues} {customerCounts.dues === 1 ? 'account' : 'accounts'}
                </span>
              </div>
            </button>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  {googleSync.isProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                  ) : googleSync.isConnected ? (
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <CloudOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <span className="truncate">Google Contacts</span>
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-800 truncate">
                  {googleSync.isProcessing
                    ? lang === 'te'
                      ? 'సింక్ అవుతోంది...'
                      : 'Syncing...'
                    : googleSync.autoSyncEnabled
                      ? googleSync.isConnected
                        ? lang === 'te'
                          ? 'ఆటో-సింక్ ఆన్'
                          : 'Auto-Sync On'
                        : lang === 'te'
                          ? 'కనెక్ట్ అవసరం'
                          : 'Sign in to sync'
                      : lang === 'te'
                        ? 'ఆటో-సింక్ ఆఫ్'
                        : 'Auto-Sync Off'}
                  {googleSync.queuedCount > 0 && (
                    <span className="font-normal text-amber-700">
                      {' '}· {googleSync.queuedCount} queued
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {googleSync.queuedCount > 0 &&
                  googleSync.isConnected &&
                  !googleSync.isProcessing && (
                    <button
                      type="button"
                      onClick={() => setShowSyncPendingModal(true)}
                      title={`Sync ${googleSync.queuedCount} queued ${googleSync.queuedCount === 1 ? 'customer' : 'customers'}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Sync ({googleSync.queuedCount})
                    </button>
                  )}

                {googleSync.failedCount > 0 && shop && (
                  <button
                    type="button"
                    onClick={() => retryFailedCustomerGoogleSync(shop.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry ({googleSync.failedCount})
                  </button>
                )}

                {!googleSync.isConnected && (
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogleForSync()}
                    disabled={connectingGoogle}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md disabled:opacity-60 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {connectingGoogle && <Loader2 className="w-3 h-3 animate-spin" />}
                    Connect
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleAutoSyncClick}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                    googleSync.autoSyncEnabled
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {googleSync.autoSyncEnabled ? 'Auto On' : 'Auto Off'}
                </button>
              </div>
            </div>
          </div>

          {googleSync.lastAuthError && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {googleSync.lastAuthError}
            </div>
          )}

          {/* Customer Directory Card (Toolbar + Clean Table) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Toolbar: Status Filter + Search */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1">
                <button
                  type="button"
                  onClick={() => setStatusFilter('active')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    statusFilter === 'active'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Active <span className="font-mono-num tabular-nums text-slate-600 ml-0.5">{customerCounts.active}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('dues')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    statusFilter === 'dues'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  With Dues{' '}
                  <span
                    className={`font-mono-num tabular-nums ml-0.5 ${
                      customerCounts.dues > 0 ? 'text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    {customerCounts.dues}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('archived')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                    statusFilter === 'archived'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Archived <span className="font-mono-num tabular-nums text-slate-600 ml-0.5">{customerCounts.archived}</span>
                </button>
              </div>

              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, mobile, village, or ID..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-colors"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Clean Scannable Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5">Customer</th>
                    <th className="text-left px-4 py-2.5">Contact</th>
                    <th className="text-left px-4 py-2.5">Animal / Livestock</th>
                    <th className="text-right px-4 py-2.5">Purchases</th>
                    <th className="text-right px-4 py-2.5">Due</th>
                    <th className="text-right px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => {
                    const custFb = feedbackByCustomer.get(c.id) || [];
                    const latestFb = custFb[0];
                    const syncRec = googleSync.records[c.id];
                    const medCount = linkedMedicalCountByCustomer.get(c.id) || 0;
                    const parsedAnimal = c.animalDetails ? parseAnimalDetails(c.animalDetails) : null;
                    const animalSummary = parsedAnimal
                      ? [
                          parsedAnimal.name,
                          parsedAnimal.breed,
                          parsedAnimal.age,
                          formatSexDisplay(parsedAnimal.sex, parsedAnimal.altered),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : '';

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => openCustomerProfile(c, 'overview')}
                              className="font-semibold text-slate-900 hover:text-slate-700 hover:underline text-left truncate cursor-pointer"
                            >
                              {c.name}
                            </button>
                            {latestFb && (
                              <SatisfactionBadge level={latestFb.satisfaction} lang={lang} compact />
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                            {c.farmerId && (
                              <span className="font-mono-num">ID {c.farmerId}</span>
                            )}
                            {(syncRec?.status === 'synced' || syncRec?.status === 'already_in_google') && (
                              <>
                                {c.farmerId && <span aria-hidden="true">·</span>}
                                <span className="text-emerald-700">Google synced</span>
                              </>
                            )}
                            {syncRec?.status === 'syncing' && (
                              <>
                                {c.farmerId && <span aria-hidden="true">·</span>}
                                <span className="text-slate-500">Syncing…</span>
                              </>
                            )}
                            {syncRec?.status === 'queued' && (
                              <>
                                {c.farmerId && <span aria-hidden="true">·</span>}
                                <span className="text-amber-700">Sync queued</span>
                              </>
                            )}
                            {syncRec?.status === 'failed' && shop && (
                              <>
                                {c.farmerId && <span aria-hidden="true">·</span>}
                                <button
                                  type="button"
                                  onClick={() => retryFailedCustomerGoogleSync(shop.id, c.id)}
                                  className="text-rose-700 hover:underline font-medium cursor-pointer"
                                >
                                  Retry Google sync
                                </button>
                              </>
                            )}
                            {latestFb?.followUpNeeded && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium">
                                  <Flag className="w-2.5 h-2.5" />
                                  {lang === 'te' ? 'ఫాలో-అప్' : 'Follow-up'}
                                </span>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-xs">
                          <p className="font-mono-num tabular-nums font-medium text-slate-900">
                            {c.mobile}
                          </p>
                          <p className="text-slate-500 truncate max-w-[190px]" title={c.email ? `${c.villageTown} · ${c.email}` : c.villageTown}>
                            {c.villageTown}
                            {c.email ? ` · ${c.email}` : ''}
                          </p>
                        </td>

                        <td className="px-4 py-3 text-xs">
                          <p className={`font-medium ${getAnimalCategoryTextClass(c.animalCategory)}`}>
                            {c.animalCategory}
                          </p>
                          {(animalSummary || c.animalDetails) && (
                            <p className="text-slate-500 mt-0.5 truncate max-w-[200px]">
                              {animalSummary || c.animalDetails}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <p className="font-mono-num tabular-nums text-xs font-semibold text-slate-900">
                            {formatCurrency(c.totalPurchases)}
                          </p>
                          <p className="text-[11px] font-mono-num tabular-nums text-slate-600">
                            {c.invoiceCount} {c.invoiceCount === 1 ? 'bill' : 'bills'}
                          </p>
                        </td>

                        <td className="px-4 py-3 text-right font-mono-num tabular-nums text-xs font-semibold whitespace-nowrap">
                          {c.outstandingBalance > 0 ? (
                            <button
                              type="button"
                              onClick={() => openCustomerProfile(c, 'overview')}
                              title="Collect due payment"
                              className="text-rose-700 hover:underline cursor-pointer"
                            >
                              {formatCurrency(c.outstandingBalance)}
                            </button>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openCustomerProfile(c, 'overview')}
                              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-colors"
                              title="Profile, Invoices, Feedback & Collect Due"
                            >
                              {lang === 'te' ? 'ప్రొఫైల్' : 'Profile'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openCustomerProfile(c, 'medical_history')}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors"
                              title="Medical History"
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              {medCount > 0 && (
                                <span className="font-mono-num tabular-nums text-[11px]">
                                  {medCount}
                                </span>
                              )}
                            </button>
                            {(isAdmin || operator?.permissions.canEditCustomers) && (
                              <button
                                type="button"
                                onClick={() => openEdit(c)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors"
                                title="Edit Customer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && c.status === 'active' && c.invoiceCount > 0 && (
                              <button
                                type="button"
                                onClick={() => handleArchiveOrDelete(c, 'archive')}
                                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-md cursor-pointer transition-colors"
                                title="Archive Customer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && c.status === 'active' && c.invoiceCount === 0 && (
                              <button
                                type="button"
                                onClick={() => handleArchiveOrDelete(c, 'delete')}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer transition-colors"
                                title="Delete Customer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && c.status === 'archived' && (
                              <button
                                type="button"
                                onClick={() => handleArchiveOrDelete(c, 'restore')}
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer transition-colors"
                                title="Restore Customer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center">
                        <p className="text-sm font-medium text-slate-700">
                          {search
                            ? 'No customers match your search.'
                            : statusFilter === 'dues'
                              ? 'No customers with pending dues.'
                              : statusFilter === 'archived'
                                ? 'No archived customers.'
                                : 'No customers added yet.'}
                        </p>
                        <div className="mt-3 flex items-center justify-center gap-2">
                          {search ? (
                            <button
                              type="button"
                              onClick={() => setSearch('')}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              Clear search
                            </button>
                          ) : (
                            statusFilter === 'active' && (
                              <button
                                type="button"
                                onClick={openAdd}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                {t(lang, 'addCustomer')}
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== ADD / EDIT CUSTOMER MODAL ==================== */}
      <CustomerFormModal
        open={showModal}
        editingCustomer={editing}
        onClose={() => setShowModal(false)}
        onSaved={(_saved, message) => {
          setErrMsg('');
          setMsg(message);
        }}
      />

      {/* ==================== CUSTOMER LEDGER & PAYMENT MODAL ==================== */}
      {historyCust && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl p-6 space-y-5 my-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">{historyCust.name}</h2>
                <p className="text-xs text-slate-500">
                  {historyCust.mobile} · {historyCust.villageTown} ·{' '}
                  <span className={`font-semibold ${getAnimalCategoryTextClass(historyCust.animalCategory)}`}>
                    {historyCust.animalCategory}
                  </span>
                  {historyCust.animalDetails ? ` (${historyCust.animalDetails})` : ''}
                </p>
              </div>
              <button onClick={() => setHistoryCust(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Profile Modal Tabs */}
            <div className="flex items-center gap-1 border-b border-slate-200 -mt-2">
              <button
                type="button"
                onClick={() => setProfileTab('overview')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  profileTab === 'overview'
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                {lang === 'te' ? 'అవలోకనం & బిల్లులు' : 'Overview & Invoices'}
                <span className="font-mono-num text-[11px] opacity-75">({linkedHistorySales.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setProfileTab('medical_history')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  profileTab === 'medical_history'
                    ? 'border-teal-600 text-teal-800'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5" />
                {lang === 'te' ? 'మెడికల్ హిస్టరీ (టైమ్‌లైన్)' : 'Medical History'}
                {(linkedMedicalCountByCustomer.get(historyCust.id) || 0) > 0 && (
                  <span className="font-mono-num text-[11px] opacity-75">
                    ({linkedMedicalCountByCustomer.get(historyCust.id)})
                  </span>
                )}
              </button>
            </div>

            {profileTab === 'medical_history' && shop && operator ? (
              <CustomerMedicalHistoryTab
                shop={shop}
                operator={operator}
                isAdmin={isAdmin}
                lang={lang}
                customer={historyCust}
                customerSales={linkedHistorySales}
                animalPatients={animalPatients}
                consultations={consultations}
                clinicVaccinations={clinicVaccinations}
                clinicLabReports={clinicLabReports}
                clinicAdmissions={clinicAdmissions}
                petMedicalLinks={petMedicalLinks}
                preselectedSaleId={preselectedSaleIdForLink}
                onClearPreselectedSale={() => setPreselectedSaleIdForLink(null)}
                onInspectInvoice={(inv) => {
                  setHistoryCust(null);
                  onInspectInvoice(inv);
                }}
              />
            ) : (
              <>
                {/* Balance & Receive Payment */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Outstanding Credit Balance</p>
                    <p className={`font-mono-num text-2xl font-bold ${historyCust.outstandingBalance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {formatCurrency(historyCust.outstandingBalance)}
                    </p>
                  </div>

                  {historyCust.outstandingBalance > 0 && (
                    <form onSubmit={handleCollectDue} className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={historyCust.outstandingBalance}
                        step="0.01"
                        required
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="w-28 px-3 py-2 text-xs font-mono-num bg-white border border-slate-300 rounded-lg"
                        placeholder="Amount"
                      />
                      <select
                        value={payMode}
                        onChange={(e) => setPayMode(e.target.value as 'Cash' | 'UPI')}
                        className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                      </select>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer transition-colors"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        {t(lang, 'collectDue')}
                      </button>
                    </form>
                  )}
                </div>

                {/* Interaction Feedback & Staff Notes Section */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                        <MessageSquareHeart className="w-4 h-4 text-indigo-600 shrink-0" />
                        {lang === 'te' ? 'ఇంటరాక్షన్ ఫీడ్‌బ్యాక్ & నోట్స్' : 'Interaction Feedback & Notes'} (
                        {linkedFeedback.length})
                      </h3>
                      {linkedFeedback[0] && (
                        <SatisfactionBadge level={linkedFeedback[0].satisfaction} lang={lang} compact />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddFeedbackInProfile((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                      {showAddFeedbackInProfile
                        ? lang === 'te'
                          ? 'మూసివేయి'
                          : 'Hide Form'
                        : lang === 'te'
                        ? '+ నోట్ జోడించు'
                        : '+ Log Feedback'}
                    </button>
                  </div>

                  {showAddFeedbackInProfile && shop && operator && (
                    <QuickFeedbackForm
                      shop={shop}
                      operator={operator}
                      customerId={historyCust.id}
                      customerName={historyCust.name}
                      lang={lang}
                      compact
                      onSaved={() => setShowAddFeedbackInProfile(false)}
                    />
                  )}

                  {shop && operator && (
                    <CustomerFeedbackList
                      entries={linkedFeedback}
                      shop={shop}
                      operator={operator}
                      isAdmin={isAdmin}
                      lang={lang}
                    />
                  )}
                </div>

                {/* Purchase History Table */}
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
                    {t(lang, 'customerHistory')} ({linkedHistorySales.length})
                  </h3>
                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-3 py-2">Invoice #</th>
                          <th className="text-left px-3 py-2">Date</th>
                          <th className="text-right px-3 py-2">Total</th>
                          <th className="text-right px-3 py-2">Paid</th>
                          <th className="text-right px-3 py-2">Due</th>
                          <th className="text-right px-3 py-2">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {linkedHistorySales.map((inv) => {
                          const isLinked = linkedSaleIdsForHistoryCust.has(inv.id);
                          return (
                            <tr key={inv.id}>
                              <td className="px-3 py-2 font-mono-num font-semibold">{inv.invoiceNumber}</td>
                              <td className="px-3 py-2 text-slate-600">{formatDateShort(inv.invoiceDate)}</td>
                              <td className="px-3 py-2 text-right font-mono-num">{formatCurrency(inv.grandTotal)}</td>
                              <td className="px-3 py-2 text-right font-mono-num text-emerald-700">
                                {formatCurrency(inv.amountReceived)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-num text-red-700">
                                {inv.balanceDue > 0 ? formatCurrency(inv.balanceDue) : '-'}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreselectedSaleIdForLink(inv.id);
                                    setProfileTab('medical_history');
                                  }}
                                  className={`inline-flex items-center gap-1 mr-3 cursor-pointer ${
                                    isLinked
                                      ? 'text-emerald-700 font-semibold hover:underline'
                                      : 'text-teal-700 hover:underline'
                                  }`}
                                  title="Link this invoice to a pet's Medical History timeline"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                  {isLinked ? 'Linked' : 'Link Note'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHistoryCust(null);
                                    onInspectInvoice(inv);
                                  }}
                                  className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {linkedHistorySales.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                              No invoices linked to this customer yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== ENABLE GOOGLE CONTACTS AUTO-SYNC CONFIRMATION ==================== */}
      {showEnableAutoSyncModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Contact className="w-4 h-4 text-teal-600" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Enable Google Contacts Auto-Sync?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEnableAutoSyncModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                When enabled, every new customer added in the Customers module (or quick-added during
                billing) will be automatically created in your connected{' '}
                <span className="font-semibold text-slate-900">Google Contacts</span> in the
                background with their name, mobile number, village/address, and animal category.
              </p>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">Duplicate &amp; offline protection:</p>
                <p>• Existing Google Contacts with the same 10-digit mobile number are skipped automatically.</p>
                <p>• If offline or disconnected, new customers queue safely until reconnected.</p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEnableAutoSyncModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmEnableAutoSync()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {googleSync.isConnected ? 'Enable Auto-Sync' : 'Enable & Connect Google'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM SYNC PENDING QUEUE MODAL ==================== */}
      {showSyncPendingModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-teal-600" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Sync Queued Customers to Google Contacts?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSyncPendingModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Add <span className="font-semibold text-slate-900">{googleSync.queuedCount}</span>{' '}
                queued clinic customer{googleSync.queuedCount === 1 ? '' : 's'} to your connected
                Google Contacts in the background? Any phone numbers already in your Google Contacts
                will be skipped.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowSyncPendingModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSyncPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
