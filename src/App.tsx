import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookUser,
  Check,
  Copy,
  DatabaseBackup,
  FilePlus2,
  FlaskConical,
  Keyboard,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  Package,
  Receipt,
  RotateCcw,
  Scissors,
  ShoppingCart,
  Stethoscope,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { getDemoShareUrl, isAiStudioPreviewHost } from './services/demoSandbox';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShopProvider, useShop } from './context/ShopContext';
import { AuthOnboarding } from './components/AuthOnboarding';
import { DashboardSectionTab, DashboardView } from './components/DashboardView';
import { BillingView, PendingBillingPayload, SalesSectionTab } from './components/BillingView';
import {
  ClinicSectionTab,
  VetClinicPendingAction,
  VetConsultantView,
} from './components/VetConsultantView';
import {
  PurchaseDraftPayload,
  PurchaseRegisterCategoryFilter,
  PurchasesView,
} from './components/PurchasesView';
import { InventoryFilterPayload, InventoryView } from './components/InventoryView';
import { AdminSectionTab, AdminView } from './components/AdminView';
import { InvoicePrintModal } from './components/InvoicePrintModal';
import { StaffSwitchModal } from './components/StaffSwitchModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineBanner } from './components/OfflineBanner';
import { ConnectionStatusFooter } from './components/ConnectionStatusFooter';
import { GuestVetCallPage } from './components/GuestVetCallPage';
import { PetGroomingPanel } from './components/PetGroomingPanel';
import {
  InlineIndianLanguagePicker,
  LanguageSelectorMenu,
} from './components/LanguageSelectorMenu';
import { t, TranslationKey } from './i18n/translations';
import { AnimalPatient, AppTab, EmployeePermissions, SalesInvoice } from './types';
import { PurchaseLineInput } from './utils/calculations';
import { MODULE_THEME_MAP } from './utils/categoryTheme';
import {
  getDefaultLandingTab,
  getStaffRoleLabel,
  resolveStaffType,
  STAFF_ROLE_DEFINITIONS,
} from './utils/staffRoles';
import {
  initGoogleContactsSyncForShop,
  subscribeGoogleContactsSyncCompleted,
} from './services/googleContactsSyncService';

const DEFAULT_LOGO_PATH = '/src/assets/images/sk_vet_logo_1795198075347.jpg';

interface NavItem {
  id: AppTab;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  shortcutKey: string;
  adminOnly?: boolean;
  permCheck?: (perms: Required<EmployeePermissions>) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    labelKey: 'navDashboard',
    icon: LayoutDashboard,
    accentClass: 'text-teal-700',
    shortcutKey: 'd',
  },
  {
    id: 'purchases',
    labelKey: 'navPurchases',
    icon: FilePlus2,
    accentClass: 'text-teal-700',
    shortcutKey: 'u',
    adminOnly: true,
  },
  {
    id: 'vet_consultant',
    labelKey: 'navVetConsultant',
    icon: Stethoscope,
    accentClass: 'text-teal-700',
    shortcutKey: 'g',
    permCheck: (p) => p.canAccessVetClinic,
  },
  {
    id: 'grooming',
    labelKey: 'navPetGrooming',
    icon: Scissors,
    accentClass: 'text-teal-700',
    shortcutKey: 'r',
    permCheck: (p) => p.canAccessGrooming,
  },
  {
    id: 'billing',
    labelKey: 'navBilling',
    icon: ShoppingCart,
    accentClass: 'text-teal-700',
    shortcutKey: 'b',
    permCheck: (p) => p.canCreateSales || p.canEditCustomers,
  },
  {
    id: 'inventory',
    labelKey: 'navInventory',
    icon: Package,
    accentClass: 'text-teal-700',
    shortcutKey: 'i',
    permCheck: (p) => p.canViewStock,
  },
  {
    id: 'customers',
    labelKey: 'navCustomers',
    icon: Users,
    accentClass: 'text-teal-700',
    shortcutKey: 'k',
    permCheck: (p) => p.canEditCustomers,
  },
  {
    id: 'admin',
    labelKey: 'navAdmin',
    icon: UserCog,
    accentClass: 'text-teal-700',
    shortcutKey: 'm',
    adminOnly: true,
  },
  {
    id: 'backup',
    labelKey: 'navBackup',
    icon: DatabaseBackup,
    accentClass: 'text-teal-700',
    shortcutKey: 'y',
    adminOnly: true,
  },
];

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

function formatShortcutLabel(key: string, isMac: boolean): string {
  const displayKey = key === ',' ? ',' : key.toUpperCase();
  return isMac ? `⌘${displayKey}` : `Ctrl+${displayKey}`;
}

function WorkspaceShell() {
  const {
    firebaseUser,
    authReady,
    accessChecked,
    accessRevoked,
    shop,
    shopLoading,
    operator,
    isAdmin,
    lang,
    setLang,
    products,
    batches,
    customers,
    isDemoMode,
    exitDemoMode,
    resetDemoData,
    logoutAll,
  } = useShop();

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [pendingAdminTab, setPendingAdminTab] = useState<AdminSectionTab | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<SalesInvoice | null>(null);
  const [activeInvoiceOptions, setActiveInvoiceOptions] = useState<{
    format: 'a4' | 'thermal';
    autoPrint: boolean;
  }>({ format: 'a4', autoPrint: false });

  const openInvoiceModal = useCallback(
    (inv: SalesInvoice, opts?: { format?: 'a4' | 'thermal'; autoPrint?: boolean }) => {
      setActiveInvoiceOptions({
        format: opts?.format ?? 'a4',
        autoPrint: Boolean(opts?.autoPrint),
      });
      setActiveInvoice(inv);
    },
    []
  );
  const [showStaffSwitch, setShowStaffSwitch] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);
  const [contactsSyncToast, setContactsSyncToast] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [demoLinkCopied, setDemoLinkCopied] = useState(false);

  const handleCopyTestLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(getDemoShareUrl());
      setDemoLinkCopied(true);
      if (isAiStudioPreviewHost()) {
        setShortcutToast(
          lang === 'te'
            ? 'ప్రివ్యూ లింక్ కాపీ అయింది — ఇతర డివైస్‌ల కోసం AI Studio Deploy లింక్ ఉపయోగించండి'
            : 'Preview link copied — click Deploy in AI Studio for a public zero-403 link'
        );
      }
      window.setTimeout(() => setDemoLinkCopied(false), 2400);
    } catch {
      setDemoLinkCopied(false);
    }
  }, [lang]);

  const handleResetDemo = useCallback(() => {
    resetDemoData();
    setActiveInvoice(null);
    setShortcutToast(
      lang === 'te'
        ? 'టెస్టింగ్ డేటా మళ్లీ రీసెట్ చేయబడింది'
        : 'Sample testing data restored'
    );
  }, [resetDemoData, lang]);

  // Keep Google Contacts background sync worker initialized across tab navigation (disabled in sandbox)
  useEffect(() => {
    initGoogleContactsSyncForShop(isDemoMode ? null : shop?.id ?? null, shop?.shopName);
  }, [isDemoMode, shop?.id, shop?.shopName]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeGoogleContactsSyncCompleted(({ customerName, status }) => {
      setContactsSyncToast(
        status === 'already_in_google'
          ? `"${customerName}" already exists in Google Contacts`
          : `Added "${customerName}" to Google Contacts`
      );
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setContactsSyncToast(null), 3500);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Cross-module interconnection handoffs (Sales & Pet Stores <-> Purchases / Inventory)
  const [pendingPurchaseDraft, setPendingPurchaseDraft] =
    useState<PurchaseDraftPayload | null>(null);
  const [pendingPurchaseRegisterFilter, setPendingPurchaseRegisterFilter] =
    useState<PurchaseRegisterCategoryFilter | null>(null);
  const [pendingInventoryFilter, setPendingInventoryFilter] =
    useState<InventoryFilterPayload | null>(null);
  const [pendingSalesTab, setPendingSalesTab] = useState<SalesSectionTab | null>(null);
  const [pendingBillingItems, setPendingBillingItems] =
    useState<PendingBillingPayload | null>(null);
  const [pendingVetClinicSection, setPendingVetClinicSection] =
    useState<ClinicSectionTab | null>(null);
  const [pendingVetClinicAction, setPendingVetClinicAction] =
    useState<VetClinicPendingAction | null>(null);
  const [pendingDashboardSection, setPendingDashboardSection] =
    useState<DashboardSectionTab | null>(null);
  const [preselectedVaccinationPatient, setPreselectedVaccinationPatient] =
    useState<AnimalPatient | null>(null);

  const handleNavigateTab = useCallback((tab: AppTab) => {
    if (tab === 'backup') {
      setPendingAdminTab('backup');
      setActiveTab('admin');
    } else if (tab === 'customers') {
      setPendingSalesTab('customers');
      setActiveTab('billing');
    } else {
      setActiveTab(tab);
    }
  }, []);

  const handleOpenDashboardVaccinations = useCallback((_patient?: AnimalPatient) => {
    setActiveTab('vet_consultant');
  }, []);

  const handleVetClinicAction = useCallback((action: VetClinicPendingAction) => {
    const c = action.consultation;
    const section: ClinicSectionTab =
      action.channel === 'audio' ||
      action.channel === 'video' ||
      c?.consultationMode === 'online' ||
      c?.channel === 'audio' ||
      c?.channel === 'video'
        ? 'online'
        : action.channel === 'farm_visit' || c?.channel === 'farm_visit'
          ? 'farm_visit'
          : 'opd';
    setPendingVetClinicSection(section);
    setPendingVetClinicAction(action);
    setActiveTab('vet_consultant');
  }, []);

  const handleOpenPetStores = useCallback(
    (tab?: 'pet_foods' | 'pet_accessories' | 'grooming') => {
      if (tab === 'grooming' && (isAdmin || operator?.permissions.canAccessGrooming)) {
        setActiveTab('grooming');
        return;
      }
      setPendingSalesTab(tab || 'pet_foods');
      setActiveTab('billing');
    },
    [isAdmin, operator]
  );

  const handleRestockInPurchases = useCallback(
    (rows: PurchaseLineInput[], sourceLabel: string) => {
      setPendingPurchaseDraft({ rows, sourceLabel });
      setActiveTab('purchases');
    },
    []
  );

  const handleOpenPetStorePurchases = useCallback(() => {
    setPendingPurchaseRegisterFilter('pet_store');
    setActiveTab('purchases');
  }, []);

  const handleOpenInventory = useCallback((opts: InventoryFilterPayload) => {
    setPendingInventoryFilter(opts);
    setActiveTab('inventory');
  }, []);

  const handleSendScannedToSale = useCallback(
    (items: PendingBillingPayload['items'], sourceLabel: string) => {
      setPendingBillingItems({ items, sourceLabel });
      setPendingSalesTab('pos');
      setActiveTab('billing');
    },
    []
  );

  const handleSendPayloadToBilling = useCallback((payload: PendingBillingPayload) => {
    setPendingBillingItems(payload);
    setPendingSalesTab('pos');
    setActiveTab('billing');
  }, []);

  const consumePurchaseDraft = useCallback(() => setPendingPurchaseDraft(null), []);
  const consumePurchaseRegisterFilter = useCallback(
    () => setPendingPurchaseRegisterFilter(null),
    []
  );
  const consumeInventoryFilter = useCallback(() => setPendingInventoryFilter(null), []);
  const consumeSalesTab = useCallback(() => setPendingSalesTab(null), []);
  const consumePendingBillingItems = useCallback(() => setPendingBillingItems(null), []);
  const consumeVetClinicSection = useCallback(() => setPendingVetClinicSection(null), []);
  const consumeVetClinicAction = useCallback(() => setPendingVetClinicAction(null), []);
  const consumeDashboardSection = useCallback(() => setPendingDashboardSection(null), []);
  const clearPreselectedVaccinationPatient = useCallback(
    () => setPreselectedVaccinationPatient(null),
    []
  );

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const isMac = useMemo(() => isMacPlatform(), []);

  const visibleNavItems = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      if (item.adminOnly && !isAdmin) return false;
      if (!isAdmin && item.permCheck && operator?.permissions) {
        return item.permCheck(operator.permissions);
      }
      return true;
    });
  }, [isAdmin, operator]);

  // Admin is accessed via the logo symbol; Backup lives inside Admin and Customers lives inside Sales
  const sidebarNavItems = useMemo(
    () =>
      visibleNavItems.filter(
        (item) => item.id !== 'admin' && item.id !== 'backup' && item.id !== 'customers'
      ),
    [visibleNavItems]
  );

  // Enforce RBAC route safety if switched from Admin -> Employee
  const safeActiveTab: AppTab = visibleNavItems.some((n) => n.id === activeTab)
    ? activeTab
    : 'dashboard';

  // Auto-dismiss brief keyboard navigation toast
  useEffect(() => {
    if (!shortcutToast) return;
    const timer = window.setTimeout(() => setShortcutToast(null), 1600);
    return () => window.clearTimeout(timer);
  }, [shortcutToast]);

  // Global keyboard shortcut listener for fast module navigation (respects RBAC & active dialogs)
  useEffect(() => {
    if ((!firebaseUser && !isDemoMode) || !shop) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);

      // Escape closes the keyboard shortcuts reference modal
      if (e.key === 'Escape' && showShortcutsModal) {
        e.preventDefault();
        setShowShortcutsModal(false);
        return;
      }

      const hasPrimaryMod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;

      // Toggle shortcuts help dialog with Ctrl+/ (or '?' when not typing in an input)
      if ((hasPrimaryMod && e.key === '/') || (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?' && !isEditableTarget)) {
        if (!activeInvoice && !showStaffSwitch) {
          e.preventDefault();
          setShowShortcutsModal((prev) => !prev);
        }
        return;
      }

      if (!hasPrimaryMod) return;

      // Do not switch modules behind an open modal dialog
      if (
        activeInvoice ||
        showStaffSwitch ||
        showShortcutsModal ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      const matched = visibleNavItems.find((item) => item.shortcutKey === key);
      if (!matched) return;

      e.preventDefault();
      handleNavigateTab(matched.id);
      setMobileMenuOpen(false);
      setShortcutToast(
        `${t(lang, matched.labelKey)} · ${formatShortcutLabel(matched.shortcutKey, isMac)}`
      );
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    firebaseUser,
    isDemoMode,
    shop,
    visibleNavItems,
    activeInvoice,
    showStaffSwitch,
    showShortcutsModal,
    lang,
    isMac,
    handleNavigateTab,
  ]);

  if (!authReady || !accessChecked || shopLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-teal-700 animate-spin" />
        <p className="text-sm font-medium text-slate-600">Loading SK Vet Clinic &amp; Pharma...</p>
      </div>
    );
  }

  if ((!isDemoMode && (!firebaseUser || accessRevoked)) || !shop) {
    return (
      <>
        <AuthOnboarding />
        <OfflineBanner lang={lang} />
      </>
    );
  }

  const currentNavMeta = visibleNavItems.find((n) => n.id === safeActiveTab) || visibleNavItems[0];
  const currentModuleTheme = MODULE_THEME_MAP[safeActiveTab];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {/* Clean Clinical Teal Top Accent Hairline */}
        <div className="h-1 w-full bg-teal-700 shrink-0" />

        {/* Brand Block (Logo opens Admin when signed in as Admin) */}
        <div className="p-3 border-b border-slate-100">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              title={`${t(lang, 'navAdmin')} (${formatShortcutLabel('m', isMac)})`}
              aria-current={safeActiveTab === 'admin' ? 'page' : undefined}
              className={`w-full px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                safeActiveTab === 'admin'
                  ? MODULE_THEME_MAP.admin.activeRow
                  : 'border-transparent hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <img
                  src={shop.logoUrl || DEFAULT_LOGO_PATH}
                  alt={t(lang, 'navAdmin')}
                  referrerPolicy="no-referrer"
                  className={`w-12 h-12 rounded-xl object-cover shrink-0 border transition-colors ${
                    safeActiveTab === 'admin'
                      ? 'border-white/60 bg-white'
                      : 'border-slate-200 bg-white'
                  }`}
                />
                <span className="min-w-0">
                  <span
                    className={`block text-xs font-semibold truncate ${
                      safeActiveTab === 'admin' ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {operator?.name}
                  </span>
                  <span
                    className={`block text-xs font-medium truncate ${
                      safeActiveTab === 'admin' ? 'text-teal-100' : 'text-teal-700'
                    }`}
                  >
                    {t(lang, 'navAdmin')}
                  </span>
                </span>
              </span>
              <kbd
                className={`hidden xl:inline-block font-mono-num text-[11px] px-1.5 py-0.5 rounded border shrink-0 ${
                  safeActiveTab === 'admin'
                    ? MODULE_THEME_MAP.admin.activeKbd
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {formatShortcutLabel('m', isMac)}
              </kbd>
            </button>
          ) : (
            <div className="px-2.5 py-2 flex items-center gap-3">
              <img
                src={shop.logoUrl || DEFAULT_LOGO_PATH}
                alt="Clinic Logo"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-teal-200 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{operator?.name}</p>
                <p className="text-[11px] truncate">
                  {(() => {
                    const st = resolveStaffType(operator?.role, operator?.staffType);
                    return (
                      <span className={`${STAFF_ROLE_DEFINITIONS[st].textClass} font-semibold`}>
                        {getStaffRoleLabel(st, lang)}
                      </span>
                    );
                  })()}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3.5 space-y-1">
          {sidebarNavItems.map((item) => {
            const Icon = item.icon;
            const active = safeActiveTab === item.id;
            const shortcutText = formatShortcutLabel(item.shortcutKey, isMac);
            const theme = MODULE_THEME_MAP[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={`${t(lang, item.labelKey)} (${shortcutText})`}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-sm font-medium rounded-xl border transition-all cursor-pointer ${
                  active ? theme.activeRow : theme.idleRow
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      active ? theme.activeIconTile : theme.idleIconTile
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                  </span>
                  <span className="truncate">{t(lang, item.labelKey)}</span>
                </span>
                <kbd
                  className={`hidden xl:inline-block font-mono-num text-[11px] px-1.5 py-0.5 rounded border shrink-0 ${
                    active ? theme.activeKbd : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {shortcutText}
                </kbd>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Actions */}
        <div className="p-3 border-t border-slate-100 space-y-1.5">
          <button
            type="button"
            onClick={() => setShowStaffSwitch(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-slate-600" />
            {t(lang, 'switchOperator')}
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              title={`${lang === 'te' ? 'కీబోర్డ్ షార్ట్‌కట్‌లు' : 'Keyboard Shortcuts'} (${formatShortcutLabel('/', isMac)})`}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>{lang === 'te' ? 'షార్ట్‌కట్స్' : 'Keys'}</span>
            </button>
            <button
              type="button"
              onClick={logoutAll}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="truncate">
                {isDemoMode
                  ? lang === 'te'
                    ? 'నిష్క్రమించు'
                    : 'Exit Test'
                  : t(lang, 'signOut')}
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col z-10 border-r border-slate-200">
            <div className="px-3 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('admin');
                    setMobileMenuOpen(false);
                  }}
                  aria-current={safeActiveTab === 'admin' ? 'page' : undefined}
                  className={`flex-1 flex items-center gap-2.5 min-w-0 px-2 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    safeActiveTab === 'admin'
                      ? MODULE_THEME_MAP.admin.activeRow
                      : 'border-transparent hover:bg-slate-100'
                  }`}
                >
                  <img
                    src={shop.logoUrl || DEFAULT_LOGO_PATH}
                    alt={t(lang, 'navAdmin')}
                    referrerPolicy="no-referrer"
                    className={`w-12 h-12 rounded-xl object-cover shrink-0 border ${
                      safeActiveTab === 'admin'
                        ? 'border-white/60 bg-white'
                        : 'border-slate-200 bg-white'
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold truncate ${
                        safeActiveTab === 'admin' ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {operator?.name}
                    </p>
                    <p
                      className={`text-xs font-medium truncate ${
                        safeActiveTab === 'admin' ? 'text-teal-100' : 'text-teal-700'
                      }`}
                    >
                      {t(lang, 'navAdmin')}
                    </p>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0 px-1 py-1">
                  <img
                    src={shop.logoUrl || DEFAULT_LOGO_PATH}
                    alt="Clinic Logo"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{operator?.name}</p>
                    <p className="text-[11px] truncate">
                      {(() => {
                        const st = resolveStaffType(operator?.role, operator?.staffType);
                        return (
                          <span className={`${STAFF_ROLE_DEFINITIONS[st].textClass} font-semibold`}>
                            {getStaffRoleLabel(st, lang)}
                          </span>
                        );
                      })()}
                    </p>
                  </div>
                </div>
              )}
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500 shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {sidebarNavItems.map((item) => {
                const Icon = item.icon;
                const active = safeActiveTab === item.id;
                const theme = MODULE_THEME_MAP[item.id];
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-xl border transition-all ${
                      active ? theme.activeRow : theme.idleRow
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? theme.activeIconTile : theme.idleIconTile
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    {t(lang, item.labelKey)}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-100 space-y-2">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowStaffSwitch(true);
                }}
                className="w-full py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg"
              >
                {t(lang, 'switchOperator')}
              </button>
              <button
                onClick={logoutAll}
                className="w-full py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
              >
                {isDemoMode
                  ? lang === 'te'
                    ? 'టెస్ట్ మోడ్ నుండి నిష్క్రమించు'
                    : 'Exit Test Mode'
                  : t(lang, 'signOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {isDemoMode && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span className="font-semibold whitespace-nowrap">
                {lang === 'te' ? 'ఫుల్ టెస్టింగ్ మోడ్' : 'Full Testing Mode'}
              </span>
              <span aria-hidden="true" className="text-amber-400">
                ·
              </span>
              <span className="text-amber-900 truncate">
                {lang === 'te'
                  ? 'లోకల్ శాండ్‌బాక్స్ (రిఫ్రెష్ చేస్తే మార్పులు రీసెట్ అవుతాయి)'
                  : 'Local sandbox (changes reset on refresh)'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyTestLink}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {demoLinkCopied ? (
                  <Check className="w-3 h-3 text-emerald-700 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {demoLinkCopied
                    ? lang === 'te'
                      ? 'లింక్ కాపీ అయింది'
                      : 'Link Copied'
                    : lang === 'te'
                    ? 'టెస్ట్ లింక్ కాపీ'
                    : 'Copy Test Link'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>{lang === 'te' ? 'డేటా రీసెట్' : 'Reset Data'}</span>
              </button>
              <button
                type="button"
                onClick={exitDemoMode}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3 h-3 shrink-0" />
                <span>
                  {firebaseUser
                    ? lang === 'te'
                      ? 'నా క్లినిక్‌కు తిరిగి వెళ్ళు'
                      : 'Exit to Clinic'
                    : lang === 'te'
                    ? 'నిష్క్రమించు / సైన్ ఇన్'
                    : 'Exit & Sign In'}
                </span>
              </button>
            </div>
          </div>
        )}
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        {/* Clean Contextual Top Bar with Active Module Color Accent */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div
            className={`h-1 w-full bg-gradient-to-r ${MODULE_THEME_MAP[safeActiveTab].topBarGradient}`}
            aria-hidden="true"
          />
          <div className="px-3 sm:px-6 py-2.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden h-9 w-9 inline-flex items-center justify-center -ml-1 text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 rounded-lg shrink-0 cursor-pointer transition-colors"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  title={t(lang, 'navAdmin')}
                  aria-label={t(lang, 'navAdmin')}
                  aria-current={safeActiveTab === 'admin' ? 'page' : undefined}
                  className={`lg:hidden rounded-xl p-0.5 border transition-colors shrink-0 cursor-pointer ${
                    safeActiveTab === 'admin'
                      ? 'border-violet-600 ring-2 ring-violet-100 bg-violet-50'
                      : 'border-slate-200 hover:border-violet-400'
                  }`}
                >
                  <img
                    src={shop.logoUrl || DEFAULT_LOGO_PATH}
                    alt={t(lang, 'navAdmin')}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover"
                  />
                </button>
              )}
              <div className="hidden md:block text-sm font-medium text-slate-600 truncate">
                <span>{shop.shopName} / </span>
                <span className={`font-display font-bold ${MODULE_THEME_MAP[safeActiveTab].headerText}`}>
                  {currentNavMeta ? t(lang, currentNavMeta.labelKey) : ''}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton lang={lang} />

              <LanguageSelectorMenu lang={lang} onChange={setLang} />

              {(() => {
                const canBilling = isAdmin || Boolean(operator?.permissions.canCreateSales);
                const canVet = visibleNavItems.some((n) => n.id === 'vet_consultant');
                const canGroom = visibleNavItems.some((n) => n.id === 'grooming');
                if (canBilling && safeActiveTab !== 'billing') {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingSalesTab('pos');
                        setActiveTab('billing');
                      }}
                      title={`${t(lang, 'newBill')} (${formatShortcutLabel('b', isMac)})`}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                      <span>{t(lang, 'newBill')}</span>
                    </button>
                  );
                }
                if (canVet && safeActiveTab !== 'vet_consultant') {
                  return (
                    <button
                      type="button"
                      onClick={() => setActiveTab('vet_consultant')}
                      title={`${t(lang, 'navVetConsultant')} (${formatShortcutLabel('g', isMac)})`}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                      <span>{t(lang, 'navVetConsultant')}</span>
                    </button>
                  );
                }
                if (canGroom && safeActiveTab !== 'grooming') {
                  return (
                    <button
                      type="button"
                      onClick={() => setActiveTab('grooming')}
                      title={`${t(lang, 'navPetGrooming')} (${formatShortcutLabel('r', isMac)})`}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5 shrink-0" />
                      <span>{t(lang, 'navPetGrooming')}</span>
                    </button>
                  );
                }
                return null;
              })()}
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full mx-auto">
          {safeActiveTab === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigateTab}
              onInspectInvoice={(inv) => setActiveInvoice(inv)}
              onOpenInventory={handleOpenInventory}
              onOpenPetStores={handleOpenPetStores}
              initialSection={pendingDashboardSection}
              onConsumeInitialSection={consumeDashboardSection}
            />
          )}
          {safeActiveTab === 'billing' &&
            (isAdmin ||
              operator?.permissions.canCreateSales ||
              operator?.permissions.canEditCustomers) && (
              <BillingView
                onInvoiceCreated={(inv) => openInvoiceModal(inv)}
                onInspectInvoice={openInvoiceModal}
                pendingItems={pendingBillingItems}
                onConsumePendingItems={consumePendingBillingItems}
                initialSalesTab={pendingSalesTab}
                onConsumeSalesTab={consumeSalesTab}
                onOpenPetStorePurchases={isAdmin ? handleOpenPetStorePurchases : undefined}
                onRestockInPurchases={isAdmin ? handleRestockInPurchases : undefined}
                onOpenInventory={
                  isAdmin || operator?.permissions.canViewStock
                    ? handleOpenInventory
                    : undefined
                }
                onOpenGrooming={
                  isAdmin || operator?.permissions.canAccessGrooming
                    ? () => setActiveTab('grooming')
                    : undefined
                }
              />
            )}
          {safeActiveTab === 'vet_consultant' &&
            (isAdmin || operator?.permissions.canAccessVetClinic) && (
              <VetConsultantView
                initialSection={pendingVetClinicSection}
                onConsumeInitialSection={consumeVetClinicSection}
                pendingAction={pendingVetClinicAction}
                onConsumePendingAction={consumeVetClinicAction}
                onOpenDashboardVaccinations={handleOpenDashboardVaccinations}
                onSendToBilling={
                  isAdmin || operator?.permissions.canCreateSales
                    ? handleSendPayloadToBilling
                    : undefined
                }
              />
            )}
          {safeActiveTab === 'grooming' && (isAdmin || operator?.permissions.canAccessGrooming) && (
            <PetGroomingPanel onNotify={(m) => setShortcutToast(m)} />
          )}
          {safeActiveTab === 'purchases' && isAdmin && (
            <PurchasesView
              pendingDraft={pendingPurchaseDraft}
              onConsumeDraft={consumePurchaseDraft}
              initialRegisterFilter={pendingPurchaseRegisterFilter}
              onConsumeRegisterFilter={consumePurchaseRegisterFilter}
              onOpenPetStores={handleOpenPetStores}
            />
          )}
          {safeActiveTab === 'inventory' && (isAdmin || operator?.permissions.canViewStock) && (
            <InventoryView
              pendingFilter={pendingInventoryFilter}
              onConsumePendingFilter={consumeInventoryFilter}
              onRestockInPurchases={isAdmin ? handleRestockInPurchases : undefined}
              onSendToSale={
                isAdmin || operator?.permissions.canCreateSales
                  ? handleSendScannedToSale
                  : undefined
              }
              onOpenPetStores={handleOpenPetStores}
            />
          )}
          {safeActiveTab === 'admin' && isAdmin && (
            <AdminView
              initialTab={pendingAdminTab}
              onConsumeInitialTab={() => setPendingAdminTab(null)}
            />
          )}
        </main>

        {/* Connection Status Footer */}
        <ConnectionStatusFooter lang={lang} />
      </div>

      {/* Mobile Bottom Sheet Prompt for Additional Modules ("More") */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'te' ? 'మరిన్ని మాడ్యూల్స్' : 'More Modules'}
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setMobileMoreOpen(false)}
          />
          <div className="relative w-full bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl px-4 pt-3 pb-20 z-10 space-y-4">
            <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {lang === 'te' ? 'త్వరిత నావిగేషన్' : 'Quick Menu'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {lang === 'te' ? 'ఇతర విభాగాన్ని ఎంచుకోండి' : 'Jump to any clinic tool'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close quick menu"
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const quickMenuItems = visibleNavItems.filter((item) => item.id === 'backup');
              if (quickMenuItems.length === 0) return null;
              return (
                <div
                  className={`grid gap-2.5 ${
                    quickMenuItems.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                  }`}
                >
                  {quickMenuItems.map((item) => {
                    const Icon = item.icon;
                    const theme = MODULE_THEME_MAP[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          handleNavigateTab(item.id);
                          setMobileMoreOpen(false);
                        }}
                        className="flex items-center gap-3 p-3.5 rounded-2xl border-2 border-emerald-200/90 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-950 text-left transition-all active:scale-[0.98] cursor-pointer"
                      >
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${theme.mobileActiveIconTile}`}
                        >
                          <Icon className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <span className="block text-[14px] font-bold truncate">
                            {t(lang, item.labelKey)}
                          </span>
                          <span className="block text-[11px] font-medium text-emerald-800/80 truncate">
                            {lang === 'te' ? 'క్లౌడ్ & ఫోన్ బ్యాకప్ & రిస్టోర్' : 'Cloud & Phone Backup & Restore'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setShowStaffSwitch(true);
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-600" />
                {t(lang, 'switchOperator')}
              </button>

              <InlineIndianLanguagePicker
                lang={lang}
                onSelect={(nextLang) => {
                  setLang(nextLang);
                  setMobileMoreOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Color-Coded Mobile Bottom Navigation Bar */}
      {(() => {
        const visibleIds = new Set(visibleNavItems.map((n) => n.id));
        const candidatePrimaryTabs: Array<{
          id: AppTab;
          label: string;
          icon: React.ComponentType<{ className?: string }>;
        }> = [
          {
            id: 'dashboard',
            label: t(lang, 'navHomeShort'),
            icon: LayoutDashboard,
          },
          {
            id: 'billing',
            label: t(lang, 'navBillShort'),
            icon: Receipt,
          },
          {
            id: 'vet_consultant',
            label: t(lang, 'navVetShort'),
            icon: Stethoscope,
          },
          {
            id: 'grooming',
            label: t(lang, 'navGroomShort'),
            icon: Scissors,
          },
          {
            id: 'inventory',
            label: t(lang, 'navStockShort'),
            icon: Package,
          },
        ];
        const primaryBottomTabs = candidatePrimaryTabs
          .filter((item) => visibleIds.has(item.id))
          .slice(0, 4);
        const totalSlots = primaryBottomTabs.length + 1;
        const gridColsClass =
          totalSlots === 5
            ? 'grid-cols-5'
            : totalSlots === 4
            ? 'grid-cols-4'
            : 'grid-cols-3';

        const isSecondaryTabActive =
          sidebarNavItems.some((item) => item.id === safeActiveTab) &&
          !primaryBottomTabs.some((tItem) => tItem.id === safeActiveTab);
        const moreActive = mobileMoreOpen || isSecondaryTabActive;
        const activeSecondaryMeta = isSecondaryTabActive ? currentNavMeta : null;
        const moreTheme = isSecondaryTabActive
          ? MODULE_THEME_MAP[safeActiveTab]
          : MODULE_THEME_MAP.purchases;
        const MoreIcon = activeSecondaryMeta ? activeSecondaryMeta.icon : LayoutGrid;

        return (
          <nav
            aria-label="Mobile Bottom Navigation"
            className={`lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-6px_20px_rgba(15,23,42,0.08)] grid ${gridColsClass} h-[68px]`}
          >
            {primaryBottomTabs.map((item) => {
              const Icon = item.icon;
              const active = safeActiveTab === item.id && !mobileMoreOpen;
              const theme = MODULE_THEME_MAP[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setActiveTab(item.id);
                  }}
                  className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] transition-all duration-150 active:scale-95 cursor-pointer ${
                    active
                      ? `${theme.mobileActiveBg} ${theme.mobileActive}`
                      : 'text-slate-600 hover:bg-slate-50/70 font-medium'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 inset-x-2.5 h-[3px] rounded-b-full ${theme.mobileTopBar}`}
                    />
                  )}
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-150 ${
                      active ? theme.mobileActiveIconTile : theme.idleIconTile
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  <span className="truncate max-w-full leading-none tracking-tight">
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              aria-expanded={mobileMoreOpen}
              onClick={() => setMobileMoreOpen((v) => !v)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] transition-all duration-150 active:scale-95 cursor-pointer ${
                moreActive
                  ? `${moreTheme.mobileActiveBg} ${moreTheme.mobileActive}`
                  : 'text-slate-600 hover:bg-slate-50/70 font-medium'
              }`}
            >
              {moreActive && (
                <span
                  aria-hidden="true"
                  className={`absolute top-0 inset-x-2.5 h-[3px] rounded-b-full ${moreTheme.mobileTopBar}`}
                />
              )}
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-150 ${
                  moreActive ? moreTheme.mobileActiveIconTile : 'bg-slate-100 text-slate-600'
                }`}
              >
                <MoreIcon className="w-[18px] h-[18px]" />
              </span>
              <span className="truncate max-w-full leading-none tracking-tight">
                {activeSecondaryMeta
                  ? t(lang, activeSecondaryMeta.labelKey)
                  : t(lang, 'navMoreShort')}
              </span>
            </button>
          </nav>
        );
      })()}

      {/* Modals */}
      {activeInvoice && (
        <InvoicePrintModal
          invoice={activeInvoice}
          shop={shop}
          products={products}
          batches={batches}
          customers={customers}
          initialFormat={activeInvoiceOptions.format}
          autoPrint={activeInvoiceOptions.autoPrint}
          onClose={() => {
            setActiveInvoice(null);
            setActiveInvoiceOptions({ format: 'a4', autoPrint: false });
          }}
        />
      )}

      {showStaffSwitch && (
        <StaffSwitchModal
          onClose={() => setShowStaffSwitch(false)}
          onSwitched={(nextOp) => {
            if (nextOp) {
              const targetTab = getDefaultLandingTab(
                nextOp.role,
                nextOp.staffType,
                nextOp.permissions
              );
              setActiveTab(targetTab);
              setShortcutToast(
                `${nextOp.name} · ${getStaffRoleLabel(nextOp.staffType, lang)}`
              );
            } else {
              setActiveTab('dashboard');
            }
          }}
        />
      )}

      {/* Keyboard Shortcuts Reference Modal */}
      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowShortcutsModal(false);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <h2
                  id="shortcuts-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  {lang === 'te' ? 'కీబోర్డ్ షార్ట్‌కట్‌లు' : 'Keyboard Shortcuts'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label="Close shortcuts dialog"
                className="p-1 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2 max-h-[65vh] overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleNavigateTab(item.id);
                      setShowShortcutsModal(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                      <Icon className={`w-4 h-4 ${item.accentClass}`} />
                      {t(lang, item.labelKey)}
                    </span>
                    <kbd className="font-mono-num text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300">
                      {formatShortcutLabel(item.shortcutKey, isMac)}
                    </kbd>
                  </button>
                );
              })}

              <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between px-3 py-1.5 text-xs text-slate-500">
                <span>
                  {lang === 'te' ? 'ఈ షార్ట్‌కట్ గైడ్ చూపించు / దాచు' : 'Toggle this shortcut guide'}
                </span>
                <kbd className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300">
                  {formatShortcutLabel('/', isMac)} / ?
                </kbd>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                {lang === 'te'
                  ? 'మీ పాత్రకు అనుమతించబడిన మాడ్యూల్స్ మాత్రమే చూపబడతాయి.'
                  : 'Only modules permitted for your active role are enabled.'}
              </span>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                {lang === 'te' ? 'మూసివేయండి' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Brief Keyboard Shortcut Navigation Toast */}
      {shortcutToast && (
        <div
          role="status"
          aria-live="polite"
          className="hidden sm:flex fixed bottom-5 right-5 z-40 items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg pointer-events-none"
        >
          <Keyboard className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{shortcutToast}</span>
        </div>
      )}

      {/* Brief Google Contacts Background Sync Completion Toast */}
      {contactsSyncToast && !shortcutToast && (
        <div
          role="status"
          aria-live="polite"
          className="flex fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-40 items-center gap-2 px-3.5 py-2 rounded-lg bg-teal-900 text-white text-xs font-medium shadow-lg pointer-events-none"
        >
          <BookUser className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          <span>{contactsSyncToast}</span>
        </div>
      )}

      {/* Workbox Service Worker & Offline Connectivity Banner */}
      <OfflineBanner lang={lang} />
    </div>
  );
}

function getGuestVetCallParams(): {
  roomCode: string;
  mode: 'video' | 'audio';
  clinicName: string;
  doctorName: string;
  consultationCode: string;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = (params.get('vetCall') || '').trim();
    if (!rawRoom || !/^[a-zA-Z0-9_-]{3,64}$/.test(rawRoom)) return null;
    const rawMode = (params.get('mode') || '').trim().toLowerCase();
    return {
      roomCode: rawRoom,
      mode: rawMode === 'audio' ? 'audio' : 'video',
      clinicName: (params.get('clinic') || 'SK Vet Clinic & Pharma').trim().slice(0, 80),
      doctorName: (params.get('doctor') || 'Veterinary Doctor').trim().slice(0, 60),
      consultationCode: (params.get('code') || '').trim().slice(0, 40),
    };
  } catch {
    return null;
  }
}

export default function App() {
  const guestCall = useMemo(() => getGuestVetCallParams(), []);

  if (guestCall) {
    return (
      <ErrorBoundary>
        <GuestVetCallPage
          roomCode={guestCall.roomCode}
          mode={guestCall.mode}
          clinicName={guestCall.clinicName}
          doctorName={guestCall.doctorName}
          consultationCode={guestCall.consultationCode}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ShopProvider>
        <WorkspaceShell />
      </ShopProvider>
    </ErrorBoundary>
  );
}
