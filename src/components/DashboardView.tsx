import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Calculator,
  Clock,
  Database,
  FileText,
  LayoutGrid,
  Printer,
  Receipt,
  Scissors,
  Stethoscope,
  Syringe,
  TrendingUp,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import {
  AppTab,
  SalesInvoice,
} from '../types';
import { getStaffRoleLabel, resolveStaffType } from '../utils/staffRoles';
import {
  daysUntilExpiry,
  formatCurrency,
  formatDateShort,
  round2,
  todayISO,
} from '../utils/calculations';
import {
  seedVeterinarySampleData,
} from '../services/shopService';
import { DashboardFinancialInventoryGraphs } from './DashboardFinancialInventoryGraphs';
import { MonthlyGstReportsPanel } from './MonthlyGstReportsPanel';
import { ProfitLossView } from './ProfitLossView';
import { SalesReportsView } from './SalesReportsView';
import { DashboardWeeklyRevenueChart } from './DashboardWeeklyRevenueChart';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
  getTimelineDisplayLabel,
  resolveTimelineDates,
} from './FinancialTimelineControl';
import { InventoryFilterPayload } from './InventoryView';
import {
  computeDueVaccinationQueue,
  DEFAULT_REMINDER_SETTINGS,
} from '../services/vaccinationNotificationService';

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y || 2000, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

interface DashboardReminderItem {
  id: string;
  dueDate: string;
  dueTime?: string;
  title: string;
  detail: string;
  kindLabel: string;
  isOverdue: boolean;
  isToday: boolean;
}

export type DashboardSectionTab =
  | 'overview'
  | 'sales_reports'
  | 'profit_loss'
  | 'income_statement';

interface Props {
  onNavigate: (tab: AppTab) => void;
  onInspectInvoice: (inv: SalesInvoice) => void;
  onOpenInventory?: (opts: InventoryFilterPayload) => void;
  onOpenPetStores?: (tab?: 'pet_foods' | 'pet_accessories' | 'grooming') => void;
  initialSection?: DashboardSectionTab | null;
  onConsumeInitialSection?: () => void;
}

export function DashboardView({
  onNavigate,
  onInspectInvoice,
  onOpenInventory,
  initialSection,
  onConsumeInitialSection,
}: Props) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    products,
    batches,
    customers,
    sales,
    salesReturns,
    purchases,
    expenses,
    consultations,
    vetPrescriptions,
    petGroomings,
    clinicVaccinations,
    vaccinationReminderLogs,
    vaccinationReminderSettings,
  } = useShop();

  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState('');
  const [dashSection, setDashSection] = useState<DashboardSectionTab>(initialSection || 'overview');
  const [financeTab, setFinanceTab] = useState<'summary' | 'pnl' | 'sales' | 'gst'>('summary');
  const [timeline, setTimeline] = useState<FinancialTimeline>('1d');
  const [customFrom, setCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [customTo, setCustomTo] = useState<string>(() => todayISO());

  useEffect(() => {
    if (initialSection) {
      setDashSection(initialSection);
      onConsumeInitialSection?.();
    }
  }, [initialSection, onConsumeInitialSection]);

  const canSales = isAdmin || Boolean(operator?.permissions.canCreateSales);
  const canVet = isAdmin || Boolean(operator?.permissions.canAccessVetClinic);
  const canGrooming = isAdmin || Boolean(operator?.permissions.canAccessGrooming);
  const canStock = isAdmin || Boolean(operator?.permissions.canViewStock);
  const canCustomers = isAdmin || Boolean(operator?.permissions.canEditCustomers);
  const canReports = isAdmin || Boolean(operator?.permissions.canViewOwnSalesReports);
  const activeStaffType = resolveStaffType(operator?.role, operator?.staffType);

  const activeDashSection: DashboardSectionTab =
    !isAdmin &&
    (dashSection === 'profit_loss' || dashSection === 'income_statement')
      ? 'overview'
      : isAdmin && dashSection === 'sales_reports'
        ? 'profit_loss'
        : !canReports && dashSection === 'sales_reports'
          ? 'overview'
          : dashSection;

  const today = todayISO();
  const dateBounds = useMemo(
    () => resolveTimelineDates(timeline, customFrom, customTo, today),
    [timeline, customFrom, customTo, today]
  );

  const metrics = useMemo(() => {
    const inRange = (raw?: string) => {
      const iso = (raw || '').slice(0, 10);
      return Boolean(iso && iso >= dateBounds.startISO && iso <= dateBounds.endISO);
    };

    const periodSalesList = sales.filter((s) => inRange(s.invoiceDate));
    const periodSalesTotal = periodSalesList.reduce((acc, s) => acc + s.grandTotal, 0);

    const periodPurchasesList = purchases.filter(
      (p) => inRange(p.entryDate) || inRange(p.invoiceDate)
    );
    const periodPurchasesTotal = periodPurchasesList.reduce((acc, p) => acc + p.grandTotal, 0);

    const periodSalesReturnsList = salesReturns.filter((r) => inRange(r.returnDate));
    const periodExpensesList = expenses.filter((e) => inRange(e.date));

    const periodGrossNetSales = periodSalesList.reduce((acc, s) => acc + (s.taxableTotal || 0), 0);
    const periodReturnTaxable = periodSalesReturnsList.reduce(
      (acc, r) => acc + (r.taxableReturn || 0),
      0
    );
    const periodNetSales = round2(Math.max(0, periodGrossNetSales - periodReturnTaxable));

    const periodGrossCogs = periodSalesList.reduce((acc, s) => acc + (s.totalCogs || 0), 0);
    const periodReturnCogs = periodSalesReturnsList.reduce(
      (acc, r) => acc + (r.cogsReversed || 0),
      0
    );
    const periodCogs = round2(Math.max(0, periodGrossCogs - periodReturnCogs));

    const periodGrossProfit = round2(periodNetSales - periodCogs);
    let periodExpenses = 0;
    let periodOtherIncome = 0;
    for (const e of periodExpensesList) {
      if (e.entryType === 'expense') {
        periodExpenses = round2(periodExpenses + (e.amount || 0));
      } else {
        periodOtherIncome = round2(periodOtherIncome + (e.amount || 0));
      }
    }
    const periodNetProfit = round2(periodGrossProfit - periodExpenses + periodOtherIncome);
    const netMarginPct = periodNetSales > 0 ? round2((periodNetProfit / periodNetSales) * 100) : 0;

    const periodOutputGst = round2(
      periodSalesList.reduce((acc, s) => acc + (s.totalCgst || 0) + (s.totalSgst || 0), 0)
    );
    const periodInputGst = round2(
      periodPurchasesList.reduce((acc, p) => acc + (p.totalCgst || 0) + (p.totalSgst || 0), 0)
    );

    const activeCustomers = customers.filter((c) => c.status === 'active');
    const outstandingTotal = activeCustomers.reduce((acc, c) => acc + (c.outstandingBalance || 0), 0);

    const stockValueCost = batches.reduce(
      (acc, b) => acc + Math.max(0, b.quantity) * (b.purchaseRate || 0),
      0
    );

    const lowStockList = products.filter((p) => p.active && p.totalStock < p.minStockLevel);
    const nearExpiryBatches = batches.filter(
      (b) => b.quantity > 0 && daysUntilExpiry(b.expiryDate) <= 90
    );

    const dueVaccinationItems = computeDueVaccinationQueue({
      vaccinations: clinicVaccinations,
      customers,
      logs: vaccinationReminderLogs,
      settings: vaccinationReminderSettings
        ? {
            autoEnabled: vaccinationReminderSettings.autoEnabled,
            enableEmail: vaccinationReminderSettings.enableEmail,
            enableSms: vaccinationReminderSettings.enableSms,
            leadDays: Math.max(vaccinationReminderSettings.leadDays, 14),
            includeOverdue: true,
            cooldownDays: vaccinationReminderSettings.cooldownDays,
            customFooter: vaccinationReminderSettings.customFooter || '',
          }
        : {
            ...DEFAULT_REMINDER_SETTINGS,
            leadDays: 14,
            includeOverdue: true,
          },
      today,
    });
    const overdueVaccinationsCount = dueVaccinationItems.filter((v) => v.isOverdue).length;

    const upcomingCutoff = addDaysISO(today, 14);

    // Consultation Reminders: scheduled/in-progress OPD appointments + consultation & Rx follow-ups due within 14 days or overdue
    const consultationReminderItems: DashboardReminderItem[] = [];
    const seenConsultFollowUps = new Set<string>();

    for (const c of consultations) {
      if (c.status === 'cancelled') continue;
      if (
        (c.status === 'scheduled' || c.status === 'in_progress') &&
        c.scheduledDate &&
        c.scheduledDate <= upcomingCutoff
      ) {
        consultationReminderItems.push({
          id: `consult_sched_${c.id}`,
          dueDate: c.scheduledDate,
          dueTime: c.scheduledTime || undefined,
          title: c.customerName,
          detail: [c.animalCategory, c.doctorName].filter(Boolean).join(' · '),
          kindLabel: lang === 'te' ? 'OPD అపాయింట్‌మెంట్' : 'Scheduled OPD',
          isOverdue: c.scheduledDate < today,
          isToday: c.scheduledDate === today,
        });
        seenConsultFollowUps.add(`${c.customerName.trim().toLowerCase()}|${c.scheduledDate}`);
      } else if (c.followUpDate && c.followUpDate <= upcomingCutoff) {
        consultationReminderItems.push({
          id: `consult_fu_${c.id}`,
          dueDate: c.followUpDate,
          title: c.customerName,
          detail: [c.animalCategory, c.diagnosis || c.doctorName].filter(Boolean).join(' · '),
          kindLabel: lang === 'te' ? 'ఫాలో-అప్' : 'Follow-Up',
          isOverdue: c.followUpDate < today,
          isToday: c.followUpDate === today,
        });
        seenConsultFollowUps.add(`${c.customerName.trim().toLowerCase()}|${c.followUpDate}`);
      }
    }

    for (const rx of vetPrescriptions) {
      if (!rx.followUpDate || rx.followUpDate > upcomingCutoff) continue;
      const dedupeKey = `${rx.ownerName.trim().toLowerCase()}|${rx.followUpDate}`;
      if (seenConsultFollowUps.has(dedupeKey)) continue;
      seenConsultFollowUps.add(dedupeKey);
      consultationReminderItems.push({
        id: `rx_fu_${rx.id}`,
        dueDate: rx.followUpDate,
        title: rx.patientName ? `${rx.patientName} (${rx.ownerName})` : rx.ownerName,
        detail: [rx.species, rx.diagnosis || rx.doctorName].filter(Boolean).join(' · '),
        kindLabel: lang === 'te' ? 'Rx ఫాలో-అప్' : 'Rx Follow-Up',
        isOverdue: rx.followUpDate < today,
        isToday: rx.followUpDate === today,
      });
    }

    consultationReminderItems.sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '').localeCompare(b.dueTime || '')
    );

    const overdueConsultationsCount = consultationReminderItems.filter((i) => i.isOverdue).length;
    const todayConsultationsDueCount = consultationReminderItems.filter((i) => i.isToday).length;

    // Total active consultation reminders across all future & overdue dates (matches Consultation Reminders register)
    let allConsultationsRemindersCount = 0;
    let allOverdueConsultationsCount = 0;
    const allSeenConsultKeys = new Set<string>();
    for (const c of consultations) {
      if (c.status === 'cancelled') continue;
      if ((c.status === 'scheduled' || c.status === 'in_progress') && c.scheduledDate) {
        allConsultationsRemindersCount++;
        if (c.scheduledDate < today) allOverdueConsultationsCount++;
        allSeenConsultKeys.add(`${c.customerName.trim().toLowerCase()}|${c.scheduledDate}`);
      } else if (c.followUpDate) {
        allConsultationsRemindersCount++;
        if (c.followUpDate < today) allOverdueConsultationsCount++;
        allSeenConsultKeys.add(`${c.customerName.trim().toLowerCase()}|${c.followUpDate}`);
      }
    }
    for (const rx of vetPrescriptions) {
      if (!rx.followUpDate) continue;
      const key = `${rx.ownerName.trim().toLowerCase()}|${rx.followUpDate}`;
      if (allSeenConsultKeys.has(key)) continue;
      allSeenConsultKeys.add(key);
      allConsultationsRemindersCount++;
      if (rx.followUpDate < today) allOverdueConsultationsCount++;
    }

    let allOverdueVaccinationsCount = 0;
    for (const v of clinicVaccinations) {
      if (v.nextDueDate && v.nextDueDate < today) {
        allOverdueVaccinationsCount++;
      }
    }

    // Grooming Reminders: active scheduled bookings + next grooming due dates within 14 days or overdue
    const latestBookingDateByPet = new Map<string, string>();
    for (const g of petGroomings) {
      if (g.status === 'cancelled' || !g.scheduledDate) continue;
      const petKey = `${g.customerName.trim().toLowerCase()}|${g.petName.trim().toLowerCase()}`;
      const prev = latestBookingDateByPet.get(petKey);
      if (!prev || g.scheduledDate > prev) {
        latestBookingDateByPet.set(petKey, g.scheduledDate);
      }
    }

    const groomingReminderItems: DashboardReminderItem[] = [];
    for (const g of petGroomings) {
      if (g.status === 'cancelled') continue;
      if (g.status !== 'completed' && g.scheduledDate && g.scheduledDate <= upcomingCutoff) {
        groomingReminderItems.push({
          id: `groom_sched_${g.id}`,
          dueDate: g.scheduledDate,
          dueTime: g.scheduledTime || undefined,
          title: `${g.petName} (${g.customerName})`,
          detail: [g.petSpecies, g.groomerName].filter(Boolean).join(' · '),
          kindLabel: lang === 'te' ? 'గ్రూమింగ్ బుకింగ్' : 'Scheduled Grooming',
          isOverdue: g.scheduledDate < today,
          isToday: g.scheduledDate === today,
        });
      } else if (
        g.status === 'completed' &&
        g.nextGroomingDate &&
        g.nextGroomingDate <= upcomingCutoff
      ) {
        const petKey = `${g.customerName.trim().toLowerCase()}|${g.petName.trim().toLowerCase()}`;
        const latestScheduled = latestBookingDateByPet.get(petKey);
        // Skip if the pet already has a newer booking on or after this next grooming due date
        if (latestScheduled && latestScheduled > g.scheduledDate && latestScheduled >= g.nextGroomingDate) {
          continue;
        }
        groomingReminderItems.push({
          id: `groom_next_${g.id}`,
          dueDate: g.nextGroomingDate,
          title: `${g.petName} (${g.customerName})`,
          detail: [g.petSpecies, g.groomerName].filter(Boolean).join(' · '),
          kindLabel: lang === 'te' ? 'తదుపరి గ్రూమింగ్' : 'Next Grooming Due',
          isOverdue: g.nextGroomingDate < today,
          isToday: g.nextGroomingDate === today,
        });
      }
    }

    groomingReminderItems.sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '').localeCompare(b.dueTime || '')
    );

    const overdueGroomingCount = groomingReminderItems.filter((i) => i.isOverdue).length;
    const todayGroomingDueCount = groomingReminderItems.filter((i) => i.isToday).length;

    const periodConsultationsCount = consultations.filter((c) => inRange(c.scheduledDate)).length;
    const activeConsultationsCount = consultations.filter(
      (c) => c.status === 'scheduled' || c.status === 'in_progress'
    ).length;

    const periodGroomingCount = petGroomings.filter((g) => inRange(g.scheduledDate)).length;
    const activeGroomingCount = petGroomings.filter(
      (g) => g.status !== 'completed' && g.status !== 'cancelled'
    ).length;

    return {
      todaySalesTotal: round2(periodSalesTotal),
      todaySalesCount: periodSalesList.length,
      todayPurchasesTotal: round2(periodPurchasesTotal),
      todayPurchasesCount: periodPurchasesList.length,
      todayProfitTotal: periodNetProfit,
      todayGrossProfit: periodGrossProfit,
      netMarginPct,
      periodOutputGst,
      periodInputGst,
      totalCustomers: activeCustomers.length,
      totalProducts: products.length,
      stockValueCost: round2(stockValueCost),
      lowStockCount: lowStockList.length,
      nearExpiryCount: nearExpiryBatches.length,
      outstandingTotal: round2(outstandingTotal),
      dueVaccinationsCount: dueVaccinationItems.length,
      overdueVaccinationsCount,
      allOverdueVaccinationsCount,
      consultationReminderItems,
      dueConsultationsCount: consultationReminderItems.length,
      allConsultationsRemindersCount,
      allOverdueConsultationsCount,
      overdueConsultationsCount,
      todayConsultationsDueCount,
      groomingReminderItems,
      dueGroomingCount: groomingReminderItems.length,
      overdueGroomingCount,
      todayGroomingDueCount,
      todayConsultationsCount: periodConsultationsCount,
      activeConsultationsCount,
      todayGroomingCount: periodGroomingCount,
      activeGroomingCount,
    };
  }, [
    sales,
    salesReturns,
    purchases,
    expenses,
    customers,
    batches,
    products,
    consultations,
    vetPrescriptions,
    petGroomings,
    clinicVaccinations,
    vaccinationReminderLogs,
    vaccinationReminderSettings,
    today,
    dateBounds.startISO,
    dateBounds.endISO,
    lang,
  ]);

  const handleSeed = async () => {
    if (!shop || !operator) return;
    setSeeding(true);
    setSeedMsg('');
    try {
      await seedVeterinarySampleData(shop, operator);
      setSeedMsg('Sample veterinary medicines, suppliers, and farmers loaded successfully.');
    } catch (err) {
      setSeedMsg(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  // Build clean role-scoped primary KPI cells (max 5 in one unified strip)
  const primaryKpis = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      value: string;
      sub: string;
      valueClass?: string;
      onClick?: () => void;
    }> = [];

    const isSingleToday = timeline === '1d';
    const rangeTag = getTimelineDisplayLabel(timeline, lang);

    if (canSales || canReports) {
      const canOpenMergedReport = isAdmin || canReports;
      items.push({
        id: 'today_sales',
        label: isSingleToday ? t(lang, 'todaySales') : lang === 'te' ? 'అమ్మకాలు' : 'Sales',
        value: formatCurrency(metrics.todaySalesTotal),
        sub: canOpenMergedReport
          ? isSingleToday
            ? `${metrics.todaySalesCount} ${metrics.todaySalesCount === 1 ? 'bill' : 'bills'} · ${lang === 'te' ? 'రిపోర్ట్' : 'Report'}`
            : `${metrics.todaySalesCount} ${metrics.todaySalesCount === 1 ? 'bill' : 'bills'} · ${rangeTag} · ${lang === 'te' ? 'రిపోర్ట్' : 'Report'}`
          : isSingleToday
            ? `${metrics.todaySalesCount} ${metrics.todaySalesCount === 1 ? 'bill' : 'bills'} today`
            : `${metrics.todaySalesCount} ${metrics.todaySalesCount === 1 ? 'bill' : 'bills'} · ${rangeTag}`,
        valueClass: 'text-emerald-700',
        onClick: canOpenMergedReport
          ? () => {
              setDashSection(isAdmin ? 'profit_loss' : 'sales_reports');
              setFinanceTab((prev) => (prev === 'sales' ? 'summary' : 'sales'));
            }
          : canSales
            ? () => onNavigate('billing')
            : undefined,
      });
    }

    if (isAdmin) {
      items.push({
        id: 'today_purchases',
        label: isSingleToday
          ? t(lang, 'todayPurchases')
          : lang === 'te'
            ? 'కొనుగోళ్లు'
            : 'Purchases',
        value: formatCurrency(metrics.todayPurchasesTotal),
        sub: isSingleToday
          ? `${purchases.length} total ${purchases.length === 1 ? 'bill' : 'bills'}`
          : `${metrics.todayPurchasesCount} ${metrics.todayPurchasesCount === 1 ? 'bill' : 'bills'} · ${rangeTag}`,
        onClick: () => onNavigate('purchases'),
      });
      items.push({
        id: 'today_profit',
        label: isSingleToday
          ? lang === 'te'
            ? 'నేటి లాభం'
            : "Today's Profit"
          : lang === 'te'
            ? 'నికర లాభం'
            : 'Net Profit',
        value: formatCurrency(metrics.todayProfitTotal),
        sub: isSingleToday
          ? `${lang === 'te' ? 'మార్జిన్' : 'Margin'} ${metrics.netMarginPct}%`
          : `${lang === 'te' ? 'మార్జిన్' : 'Margin'} ${metrics.netMarginPct}% · ${rangeTag}`,
        valueClass: metrics.todayProfitTotal < 0 ? 'text-rose-700' : 'text-teal-800',
        onClick: () => {
          setDashSection('profit_loss');
          setFinanceTab((prev) => (prev === 'pnl' ? 'summary' : 'pnl'));
        },
      });
      items.push({
        id: 'stock_value',
        label: t(lang, 'totalStockValue'),
        value: formatCurrency(metrics.stockValueCost),
        sub: `${metrics.totalProducts} ${metrics.totalProducts === 1 ? 'product' : 'products'} · ${batches.length} ${batches.length === 1 ? 'batch' : 'batches'}`,
        onClick: () => onNavigate('inventory'),
      });
    } else {
      if (canVet) {
        items.push({
          id: 'opd_today',
          label: isSingleToday
            ? lang === 'te'
              ? 'నేటి OPD కేసులు'
              : 'OPD Today'
            : lang === 'te'
              ? 'OPD కేసులు'
              : 'OPD Cases',
          value: String(metrics.todayConsultationsCount),
          sub: `${metrics.activeConsultationsCount} active ${metrics.activeConsultationsCount === 1 ? 'case' : 'cases'}`,
          onClick: () => onNavigate('vet_consultant'),
        });
      }
      if (canGrooming) {
        items.push({
          id: 'grooming_today',
          label: t(lang, 'navPetGrooming'),
          value: String(metrics.todayGroomingCount),
          sub: `${metrics.activeGroomingCount} active ${metrics.activeGroomingCount === 1 ? 'booking' : 'bookings'}`,
          onClick: () => onNavigate('grooming'),
        });
      }
      if (canStock && items.length < 3) {
        items.push({
          id: 'total_products',
          label: t(lang, 'totalProducts'),
          value: String(metrics.totalProducts),
          sub: `${batches.length} ${batches.length === 1 ? 'batch' : 'batches'}`,
          onClick: () => onNavigate('inventory'),
        });
      }
    }

    if (canSales || canCustomers) {
      items.push({
        id: 'credit_due',
        label: t(lang, 'outstandingPayments'),
        value: formatCurrency(metrics.outstandingTotal),
        sub: `${metrics.totalCustomers} active ${metrics.totalCustomers === 1 ? 'client' : 'clients'}`,
        valueClass: metrics.outstandingTotal > 0 ? 'text-rose-700' : 'text-slate-900',
        onClick: canCustomers ? () => onNavigate('customers') : undefined,
      });
    } else if (canCustomers && items.length < 4) {
      items.push({
        id: 'customers',
        label: t(lang, 'totalCustomers'),
        value: String(metrics.totalCustomers),
        sub: 'Active directory',
        onClick: () => onNavigate('customers'),
      });
    }

    if (isAdmin) {
      items.push({
        id: 'gst_reports',
        label: lang === 'te' ? 'GST రిపోర్ట్‌లు' : 'GST Reports',
        value: formatCurrency(metrics.periodOutputGst),
        sub: `${lang === 'te' ? 'ఇన్‌పుట్' : 'Input'} ${formatCurrency(metrics.periodInputGst)}`,
        valueClass: 'text-violet-900',
        onClick: () => {
          setDashSection('profit_loss');
          setFinanceTab((prev) => (prev === 'gst' ? 'summary' : 'gst'));
        },
      });
    }

    return items.slice(0, 6);
  }, [
    canSales,
    canReports,
    isAdmin,
    canVet,
    canGrooming,
    canStock,
    canCustomers,
    lang,
    timeline,
    metrics,
    purchases.length,
    batches.length,
    onNavigate,
  ]);

  // Build concise Stock Alerts row
  const stockAttentionItems = useMemo(() => {
    const list: Array<{
      id: string;
      label: string;
      count: number;
      sub: string;
      tone: 'neutral' | 'amber' | 'rose' | 'teal' | 'violet';
      icon: React.ComponentType<{ className?: string }>;
      onClick: () => void;
    }> = [];

    if (canStock) {
      list.push({
        id: 'low_stock',
        label: t(lang, 'lowStockProducts'),
        count: metrics.lowStockCount,
        sub: lang === 'te' ? 'కనిష్ట స్థాయి కంటే తక్కువ' : 'Below minimum stock',
        tone: metrics.lowStockCount > 0 ? 'amber' : 'neutral',
        icon: AlertCircle,
        onClick: () =>
          onOpenInventory
            ? onOpenInventory({ tab: 'low_stock', categoryFilter: 'all', search: '' })
            : onNavigate('inventory'),
      });

      list.push({
        id: 'near_expiry',
        label: t(lang, 'nearExpiryProducts'),
        count: metrics.nearExpiryCount,
        sub: lang === 'te' ? '90 రోజుల్లో గడువు ముగిసేవి' : 'Expiring within 90 days',
        tone: metrics.nearExpiryCount > 0 ? 'rose' : 'neutral',
        icon: Clock,
        onClick: () =>
          onOpenInventory
            ? onOpenInventory({ tab: 'near_expiry', categoryFilter: 'all', search: '' })
            : onNavigate('inventory'),
      });
    }

    return list;
  }, [canStock, lang, metrics.lowStockCount, metrics.nearExpiryCount, onOpenInventory, onNavigate]);

  // Build concise Clinic Reminders row (Consultations, Grooming, Vaccinations)
  const reminderAttentionItems = useMemo(() => {
    const list: Array<{
      id: string;
      label: string;
      count: number;
      sub: string;
      tone: 'neutral' | 'amber' | 'rose' | 'teal' | 'violet';
      icon: React.ComponentType<{ className?: string }>;
      onClick: () => void;
    }> = [];

    if (canVet) {
      list.push({
        id: 'consultation_reminders',
        label: lang === 'te' ? 'కన్సల్టేషన్ రిమైండర్లు' : 'Consultation Reminders',
        count: metrics.dueConsultationsCount,
        sub:
          metrics.overdueConsultationsCount > 0
            ? `${metrics.overdueConsultationsCount} overdue`
            : metrics.todayConsultationsDueCount > 0
              ? `${metrics.todayConsultationsDueCount} today`
              : lang === 'te'
                ? '14 రోజుల్లో గడువు'
                : 'Due in 14 days',
        tone:
          metrics.overdueConsultationsCount > 0
            ? 'rose'
            : metrics.todayConsultationsDueCount > 0
              ? 'amber'
              : 'teal',
        icon: Stethoscope,
        onClick: () => onNavigate('vet_consultant'),
      });
    }

    if (canGrooming) {
      list.push({
        id: 'grooming_reminders',
        label: lang === 'te' ? 'గ్రూమింగ్ రిమైండర్లు' : 'Grooming Reminders',
        count: metrics.dueGroomingCount,
        sub:
          metrics.overdueGroomingCount > 0
            ? `${metrics.overdueGroomingCount} overdue`
            : metrics.todayGroomingDueCount > 0
              ? `${metrics.todayGroomingDueCount} today`
              : lang === 'te'
                ? '14 రోజుల్లో గడువు'
                : 'Due in 14 days',
        tone:
          metrics.overdueGroomingCount > 0
            ? 'rose'
            : metrics.todayGroomingDueCount > 0
              ? 'amber'
              : 'violet',
        icon: Scissors,
        onClick: () => onNavigate('grooming'),
      });
    }

    if (canVet) {
      list.push({
        id: 'vaccinations',
        label: lang === 'te' ? 'టీకా రిమైండర్లు' : 'Vaccination Reminders',
        count: metrics.dueVaccinationsCount,
        sub:
          metrics.overdueVaccinationsCount > 0
            ? `${metrics.overdueVaccinationsCount} overdue`
            : lang === 'te'
              ? '14 రోజుల్లో గడువు'
              : 'Due in 14 days',
        tone: metrics.overdueVaccinationsCount > 0 ? 'rose' : 'neutral',
        icon: Syringe,
        onClick: () => onNavigate('vet_consultant'),
      });
    }

    return list;
  }, [
    canVet,
    canStock,
    canGrooming,
    lang,
    metrics.dueConsultationsCount,
    metrics.overdueConsultationsCount,
    metrics.todayConsultationsDueCount,
    metrics.dueGroomingCount,
    metrics.overdueGroomingCount,
    metrics.todayGroomingDueCount,
    metrics.dueVaccinationsCount,
    metrics.overdueVaccinationsCount,
    onOpenInventory,
    onNavigate,
  ]);

  const stockAlertsTotal = useMemo(
    () => stockAttentionItems.reduce((sum, item) => sum + item.count, 0),
    [stockAttentionItems]
  );

  const remindersTotal = useMemo(
    () => reminderAttentionItems.reduce((sum, item) => sum + item.count, 0),
    [reminderAttentionItems]
  );

  const sectionTabs = useMemo(() => {
    const tabs: Array<{
      id: DashboardSectionTab;
      label: string;
      count?: number;
      icon: React.ComponentType<{ className?: string }>;
      alertTone?: boolean;
    }> = [
      {
        id: 'overview',
        label: lang === 'te' ? 'సారాంశం' : 'Overview',
        icon: LayoutGrid,
      },
    ];

    if (!isAdmin && canReports) {
      tabs.push({
        id: 'sales_reports',
        label: lang === 'te' ? 'ఆర్థిక రిపోర్ట్‌లు' : 'Financial reports',
        count: sales.length,
        icon: BarChart3,
      });
    }

    if (isAdmin) {
      tabs.push({
        id: 'profit_loss',
        label: lang === 'te' ? 'ఆర్థిక రిపోర్ట్‌లు' : 'Financial reports',
        icon: TrendingUp,
      });
      tabs.push({
        id: 'income_statement',
        label: lang === 'te' ? 'ఆదాయ నివేదిక' : 'Income Statement',
        icon: FileText,
      });
    }

    return tabs;
  }, [lang, isAdmin, canReports, sales.length]);

  const hasFinancialsTab = isAdmin || canReports;

  const financialsBoard = (
    <section
      aria-label={lang === 'te' ? 'ఆర్థిక రిపోర్ట్‌లు' : 'Financial reports'}
      className="bg-emerald-50/20 border-2 border-emerald-400 rounded-2xl p-3 sm:p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-xs font-bold uppercase tracking-wide text-emerald-900">
          {lang === 'te' ? 'ఆర్థిక రిపోర్ట్‌లు' : 'Financial reports'}
        </span>
        <span className="text-[11px] font-mono-num font-semibold text-emerald-700">
          {getTimelineDisplayLabel(timeline, lang)}
        </span>
      </div>

      <div className="flex items-center justify-start sm:justify-between gap-2 overflow-x-auto no-scrollbar">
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

      {primaryKpis.length > 0 && (
        <div
          className={`grid grid-cols-2 ${
            primaryKpis.length >= 6
              ? 'sm:grid-cols-3 lg:grid-cols-6'
              : primaryKpis.length === 5
                ? 'lg:grid-cols-5'
                : primaryKpis.length === 4
                  ? 'lg:grid-cols-4'
                  : primaryKpis.length === 3
                    ? 'lg:grid-cols-3'
                    : 'lg:grid-cols-2'
          } gap-2.5`}
        >
          {primaryKpis.map((kpi) => {
            const Wrapper = kpi.onClick ? 'button' : 'div';
            const kpiTheme =
              kpi.id === 'today_sales'
                ? {
                    card: 'bg-gradient-to-br from-emerald-50/90 via-white to-white border-emerald-400 hover:border-emerald-600',
                    label: 'text-emerald-800',
                    value: 'text-emerald-800',
                    arrow: 'text-emerald-500 group-hover:text-emerald-700',
                  }
                : kpi.id === 'today_purchases'
                  ? {
                      card: 'bg-gradient-to-br from-amber-50/90 via-white to-white border-amber-400 hover:border-amber-600',
                      label: 'text-amber-800',
                      value: 'text-amber-900',
                      arrow: 'text-amber-500 group-hover:text-amber-700',
                    }
                  : kpi.id === 'today_profit'
                    ? metrics.todayProfitTotal < 0
                      ? {
                          card: 'bg-gradient-to-br from-rose-50/90 via-white to-white border-rose-400 hover:border-rose-600',
                          label: 'text-rose-800',
                          value: 'text-rose-700',
                          arrow: 'text-rose-500 group-hover:text-rose-700',
                        }
                      : {
                          card: 'bg-gradient-to-br from-teal-50/90 via-white to-white border-teal-400 hover:border-teal-600',
                          label: 'text-teal-800',
                          value: 'text-teal-800',
                          arrow: 'text-teal-500 group-hover:text-teal-700',
                        }
                    : kpi.id === 'stock_value' || kpi.id === 'total_products'
                      ? {
                          card: 'bg-gradient-to-br from-sky-50/90 via-white to-white border-sky-400 hover:border-sky-600',
                          label: 'text-sky-800',
                          value: 'text-sky-900',
                          arrow: 'text-sky-500 group-hover:text-sky-700',
                        }
                      : kpi.id === 'opd_today'
                        ? {
                            card: 'bg-gradient-to-br from-teal-50/90 via-white to-white border-teal-400 hover:border-teal-600',
                            label: 'text-teal-800',
                            value: 'text-teal-900',
                            arrow: 'text-teal-500 group-hover:text-teal-700',
                          }
                        : kpi.id === 'grooming_today'
                          ? {
                              card: 'bg-gradient-to-br from-rose-50/90 via-white to-white border-rose-400 hover:border-rose-600',
                              label: 'text-rose-800',
                              value: 'text-rose-900',
                              arrow: 'text-rose-500 group-hover:text-rose-700',
                            }
                          : kpi.id === 'gst_reports'
                            ? {
                                card: 'bg-gradient-to-br from-violet-50/90 via-white to-white border-violet-400 hover:border-violet-600',
                                label: 'text-violet-800',
                                value: 'text-violet-900',
                                arrow: 'text-violet-500 group-hover:text-violet-700',
                              }
                            : kpi.id === 'credit_due'
                            ? {
                                card:
                                  metrics.outstandingTotal > 0
                                    ? 'bg-gradient-to-br from-rose-50/90 via-white to-white border-rose-400 hover:border-rose-600'
                                    : 'bg-gradient-to-br from-indigo-50/90 via-white to-white border-indigo-400 hover:border-indigo-600',
                                label: metrics.outstandingTotal > 0 ? 'text-rose-800' : 'text-indigo-800',
                                value: metrics.outstandingTotal > 0 ? 'text-rose-700' : 'text-indigo-900',
                                arrow:
                                  metrics.outstandingTotal > 0
                                    ? 'text-rose-500 group-hover:text-rose-700'
                                    : 'text-indigo-500 group-hover:text-indigo-700',
                              }
                            : {
                                card: 'bg-gradient-to-br from-indigo-50/90 via-white to-white border-indigo-400 hover:border-indigo-600',
                                label: 'text-indigo-800',
                                value: 'text-indigo-900',
                                arrow: 'text-indigo-500 group-hover:text-indigo-700',
                              };

            const isCardActive =
              (kpi.id === 'today_sales' &&
                hasFinancialsTab &&
                activeDashSection !== 'overview' &&
                financeTab === 'sales') ||
              (kpi.id === 'today_profit' &&
                isAdmin &&
                activeDashSection === 'profit_loss' &&
                financeTab === 'pnl') ||
              (kpi.id === 'gst_reports' &&
                isAdmin &&
                activeDashSection === 'profit_loss' &&
                financeTab === 'gst');
            const activeRingClass =
              kpi.id === 'today_profit'
                ? metrics.todayProfitTotal < 0
                  ? 'ring-2 ring-rose-500 ring-offset-1'
                  : 'ring-2 ring-teal-500 ring-offset-1'
                : kpi.id === 'gst_reports'
                  ? 'ring-2 ring-violet-500 ring-offset-1'
                  : 'ring-2 ring-emerald-500 ring-offset-1';

            return (
              <Wrapper
                key={kpi.id}
                {...(kpi.onClick ? { type: 'button' as const, onClick: kpi.onClick } : {})}
                className={`group text-left px-3.5 sm:px-4 py-4 rounded-xl border-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all ${
                  kpiTheme.card
                } ${isCardActive ? activeRingClass : ''} ${
                  primaryKpis.length === 5 ? 'last:col-span-2 lg:last:col-span-1' : ''
                } ${kpi.onClick ? 'cursor-pointer' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold truncate ${kpiTheme.label}`}>
                    {kpi.label}
                  </span>
                  {kpi.onClick && (
                    <ArrowRight className={`w-3.5 h-3.5 transition-colors shrink-0 ${kpiTheme.arrow}`} />
                  )}
                </div>
                <p
                  className={`mt-1.5 font-mono-num tabular-nums text-xl sm:text-2xl font-bold tracking-tight truncate ${
                    kpi.valueClass || kpiTheme.value
                  }`}
                >
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-600 font-mono-num tabular-nums truncate">
                  {kpi.sub}
                </p>
              </Wrapper>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Clean Header: Clinic Title + First-Run Sample Data Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight truncate">
            {shop?.shopName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
            {lang === 'te' ? 'క్లినిక్ సారాంశం' : 'Clinic Overview'} ·{' '}
            {timeline === '1d'
              ? formatDateShort(today)
              : `${formatDateShort(dateBounds.startISO)} – ${formatDateShort(dateBounds.endISO)}`}
            {!isAdmin && operator && (
              <span className="font-sans font-medium text-slate-700">
                {' · '}
                {getStaffRoleLabel(activeStaffType, lang)}
              </span>
            )}
          </p>
        </div>

        {isAdmin && products.length === 0 && (
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            {seeding ? 'Loading...' : t(lang, 'loadSampleData')}
          </button>
        )}
      </div>

      {seedMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {seedMsg}
        </div>
      )}

      {/* Clean Single-Row Workspace Section Tabs */}
      {sectionTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="flex items-center gap-1.5 p-1.5 bg-sky-50/90 border-2 border-sky-400 rounded-xl shadow-xs overflow-x-auto touch-pan-x no-scrollbar"
        >
          {sectionTabs.map((item) => {
            const Icon = item.icon;
            const active = activeDashSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDashSection(item.id)}
                className={`flex-none sm:flex-1 min-w-max inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[13px] sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  active
                    ? 'bg-sky-600 text-white border-2 border-sky-800 shadow-xs'
                    : 'bg-white/70 text-sky-900/90 border-2 border-sky-300 hover:border-sky-500 hover:text-sky-950 hover:bg-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active
                      ? 'text-white'
                      : item.alertTone
                        ? 'text-rose-600'
                        : 'text-sky-700'
                  }`}
                />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono-num tabular-nums text-xs ${
                      active
                        ? 'text-sky-100'
                        : item.alertTone
                          ? 'text-rose-700 font-bold'
                          : 'text-slate-500'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== SECTION 1: OVERVIEW ==================== */}
      {activeDashSection === 'overview' && (
        <div className="space-y-5">
          {/* Show role KPIs on Overview only when user has no separate Financials tab */}
          {!hasFinancialsTab && financialsBoard}

          {/* Layer 2A: Stock Alerts Board (Low-Stock & Near-Expiry) */}
          {stockAttentionItems.length > 0 && (
            <section
              aria-label={lang === 'te' ? 'స్టాక్ అలర్ట్‌లు' : 'Stock Alerts'}
              className="bg-amber-50/25 border-2 border-amber-400 rounded-2xl p-3 sm:p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5"
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wide text-amber-900">
                  {lang === 'te' ? 'స్టాక్ అలర్ట్‌లు' : 'Stock Alerts'}
                </span>
                <span
                  className={`font-mono-num tabular-nums text-xs font-bold ${
                    stockAlertsTotal > 0 ? 'text-rose-700' : 'text-slate-600'
                  }`}
                >
                  {stockAlertsTotal}
                </span>
              </div>
              <div
                className={`grid grid-cols-1 ${
                  stockAttentionItems.length === 2 ? 'sm:grid-cols-2' : ''
                } gap-2.5`}
              >
                {stockAttentionItems.map((item) => {
                  const Icon = item.icon;
                  const countClass =
                    item.tone === 'rose'
                      ? 'text-rose-700'
                      : item.tone === 'amber'
                        ? 'text-amber-700'
                        : 'text-sky-800';
                  const cardClass =
                    item.tone === 'rose'
                      ? 'bg-rose-50/65 border-rose-400 hover:border-rose-600 hover:bg-rose-50'
                      : item.tone === 'amber'
                        ? 'bg-amber-50/65 border-amber-400 hover:border-amber-600 hover:bg-amber-50'
                        : 'bg-sky-50/60 border-sky-400 hover:border-sky-600 hover:bg-sky-50';
                  const iconTileClass =
                    item.tone === 'rose'
                      ? 'bg-rose-100 text-rose-700 border-rose-300'
                      : item.tone === 'amber'
                        ? 'bg-amber-100 text-amber-700 border-amber-300'
                        : 'bg-sky-100 text-sky-700 border-sky-300';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`group border-2 rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${cardClass}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${iconTileClass}`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-600 truncate mt-0.5">{item.sub}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono-num tabular-nums text-lg font-bold ${countClass}`}
                        >
                          {item.count}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-slate-800 transition-colors" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Layer 2B: Clinic Reminders Board (Consultations, Grooming & Vaccinations) */}
          {reminderAttentionItems.length > 0 && (
            <section
              aria-label={lang === 'te' ? 'క్లినిక్ రిమైండర్లు' : 'Clinic Reminders'}
              className="bg-sky-50/25 border-2 border-sky-400 rounded-2xl p-3 sm:p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5"
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wide text-sky-900">
                  {lang === 'te' ? 'క్లినిక్ రిమైండర్లు' : 'Clinic Reminders'}
                </span>
                <span
                  className={`font-mono-num tabular-nums text-xs font-bold ${
                    remindersTotal > 0 ? 'text-rose-700' : 'text-slate-600'
                  }`}
                >
                  {remindersTotal}
                </span>
              </div>
              <div
                className={`grid grid-cols-1 ${
                  reminderAttentionItems.length === 3
                    ? 'sm:grid-cols-3'
                    : reminderAttentionItems.length === 2
                      ? 'sm:grid-cols-2'
                      : ''
                } gap-2.5`}
              >
                {reminderAttentionItems.map((item) => {
                  const Icon = item.icon;
                  const countClass =
                    item.tone === 'rose'
                      ? 'text-rose-700'
                      : item.tone === 'amber'
                        ? 'text-amber-700'
                        : item.tone === 'teal'
                          ? 'text-teal-800'
                          : item.tone === 'violet'
                            ? 'text-violet-800'
                            : 'text-sky-800';
                  const cardClass =
                    item.tone === 'rose'
                      ? 'bg-rose-50/65 border-rose-400 hover:border-rose-600 hover:bg-rose-50'
                      : item.tone === 'amber'
                        ? 'bg-amber-50/65 border-amber-400 hover:border-amber-600 hover:bg-amber-50'
                        : item.tone === 'teal'
                          ? 'bg-teal-50/60 border-teal-400 hover:border-teal-600 hover:bg-teal-50'
                          : item.tone === 'violet'
                            ? 'bg-violet-50/60 border-violet-400 hover:border-violet-600 hover:bg-violet-50'
                            : 'bg-sky-50/60 border-sky-400 hover:border-sky-600 hover:bg-sky-50';
                  const iconTileClass =
                    item.tone === 'rose'
                      ? 'bg-rose-100 text-rose-700 border-rose-300'
                      : item.tone === 'amber'
                        ? 'bg-amber-100 text-amber-700 border-amber-300'
                        : item.tone === 'teal'
                          ? 'bg-teal-100 text-teal-700 border-teal-300'
                          : item.tone === 'violet'
                            ? 'bg-violet-100 text-violet-700 border-violet-300'
                            : 'bg-sky-100 text-sky-700 border-sky-300';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`group border-2 rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${cardClass}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${iconTileClass}`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-600 truncate mt-0.5">{item.sub}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono-num tabular-nums text-lg font-bold ${countClass}`}
                        >
                          {item.count}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-slate-800 transition-colors" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Non-admin role tables & chart on Overview when user has no separate Financials tab */}
          {!hasFinancialsTab && (canVet || canGrooming) && (
            <div className="space-y-5">
              <DashboardWeeklyRevenueChart
                sales={sales}
                products={products}
                vetPrescriptions={vetPrescriptions}
                consultations={consultations}
                petGroomings={petGroomings}
                lang={lang}
                timeline={timeline}
                onTimelineChange={setTimeline}
                customFrom={customFrom}
                customTo={customTo}
                onCustomFromChange={setCustomFrom}
                onCustomToChange={setCustomTo}
                hideTimelineControl
              />

              <div className="grid grid-cols-1 gap-5">
                {canVet && !canSales && (
                  <div className="bg-white border-2 border-slate-300 rounded-xl overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        Recent OPD Consultations
                      </h2>
                      <button
                        type="button"
                        onClick={() => onNavigate('vet_consultant')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors"
                      >
                        <span>Open Vet Clinic</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    {consultations.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No consultations recorded yet. Open <strong className="text-slate-700">Vet Clinic</strong> to log an OPD case.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="text-left px-4 py-2.5 font-semibold">Case #</th>
                              <th className="text-left px-4 py-2.5 font-semibold">Owner &amp; Animal</th>
                              <th className="text-left px-4 py-2.5 font-semibold">Doctor</th>
                              <th className="text-right px-4 py-2.5 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {consultations.slice(0, 6).map((c) => (
                              <tr key={c.id} className="hover:bg-slate-50/80">
                                <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                                  <span className="font-semibold text-slate-900">
                                    {c.consultationCode}
                                  </span>
                                  <div className="text-[11px] text-slate-600">
                                    {c.scheduledDate} · {c.scheduledTime}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-800 font-medium">
                                  {c.customerName}
                                  <div className="text-[11px] font-normal text-slate-500">
                                    {c.animalCategory}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-600">{c.doctorName}</td>
                                <td className="px-4 py-2.5 text-right font-semibold capitalize text-slate-700 whitespace-nowrap">
                                  {c.status.replace('_', ' ')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {canGrooming && !canSales && (
                  <div className="bg-white border-2 border-slate-300 rounded-xl overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        Upcoming Grooming Bookings
                      </h2>
                      <button
                        type="button"
                        onClick={() => onNavigate('grooming')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors"
                      >
                        <span>Open Grooming</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    {petGroomings.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No grooming bookings scheduled yet. Open <strong className="text-slate-700">Grooming</strong> to add a session.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="text-left px-4 py-2.5 font-semibold">Booking #</th>
                              <th className="text-left px-4 py-2.5 font-semibold">Pet &amp; Owner</th>
                              <th className="text-left px-4 py-2.5 font-semibold">Groomer</th>
                              <th className="text-right px-4 py-2.5 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {petGroomings.slice(0, 6).map((g) => (
                              <tr key={g.id} className="hover:bg-slate-50/80">
                                <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                                  <span className="font-semibold text-slate-900">
                                    {g.bookingCode}
                                  </span>
                                  <div className="text-[11px] text-slate-600">
                                    {g.scheduledDate} · {g.scheduledTime}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-800 font-medium">
                                  {g.petName} ({g.petSpecies})
                                  <div className="text-[11px] font-normal text-slate-500">
                                    {g.customerName}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-600">{g.groomerName}</td>
                                <td className="px-4 py-2.5 text-right font-semibold capitalize text-slate-700 whitespace-nowrap">
                                  {g.status.replace(/_/g, ' ')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTION 2: FINANCIAL REPORTS (STAFF) ==================== */}
      {activeDashSection === 'sales_reports' && (
        <div className="space-y-4">
          {financialsBoard}

          {financeTab !== 'sales' ? (
            <div className="space-y-5">
              {(canSales || canReports) && (
                <div className="bg-white border-2 border-emerald-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-emerald-200/70 bg-emerald-50/55 flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-emerald-950">
                      {t(lang, 'recentInvoices')}
                    </h2>
                    {canSales && (
                      <button
                        type="button"
                        onClick={() => onNavigate('billing')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer transition-colors"
                      >
                        <span>{lang === 'te' ? 'అమ్మకాలు' : 'Open Sales'}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {sales.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No sales invoices yet. Click <strong className="text-slate-700">New Bill</strong> to create your first invoice.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-semibold">Invoice</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Customer</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Mode</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                            <th className="text-right px-4 py-2.5 font-semibold">View</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sales.slice(0, 6).map((inv) => (
                            <tr key={inv.id} className="hover:bg-emerald-50/35 transition-colors">
                              <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-slate-900">
                                  {inv.invoiceNumber}
                                </span>
                                <div className="text-[11px] text-slate-500">
                                  {formatDateShort(inv.invoiceDate)}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-slate-800 font-medium">
                                {inv.customerName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                                {inv.paymentMode}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold text-emerald-800 whitespace-nowrap">
                                {formatCurrency(inv.grandTotal)}
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onInspectInvoice(inv)}
                                  className="inline-flex items-center gap-1 p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-md cursor-pointer transition-colors"
                                  title="View / Print Invoice"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border-2 border-emerald-300 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <Receipt className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                    {t(lang, 'navSalesReports')}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {canSales && (
                    <button
                      type="button"
                      onClick={() => onNavigate('billing')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer transition-colors"
                    >
                      <span>{lang === 'te' ? 'కొత్త బిల్లు' : 'New Bill'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFinanceTab('summary')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'te' ? 'సారాంశం' : 'Summary'}</span>
                  </button>
                </div>
              </div>
              <DashboardWeeklyRevenueChart
                sales={sales}
                products={products}
                vetPrescriptions={vetPrescriptions}
                consultations={consultations}
                petGroomings={petGroomings}
                lang={lang}
                timeline={timeline}
                onTimelineChange={setTimeline}
                customFrom={customFrom}
                customTo={customTo}
                onCustomFromChange={setCustomFrom}
                onCustomToChange={setCustomTo}
                hideTimelineControl
              />
              <SalesReportsView
                embedded
                timeline={timeline}
                customFrom={customFrom}
                customTo={customTo}
              />
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTION 3: FINANCIAL REPORTS (ADMIN — CARD-DRIVEN) ==================== */}
      {activeDashSection === 'profit_loss' && isAdmin && (
        <div className="space-y-4">
          {financialsBoard}

          {financeTab === 'summary' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border-2 border-emerald-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-emerald-200/70 bg-emerald-50/55 flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-emerald-950">
                      {t(lang, 'recentInvoices')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('billing')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer transition-colors"
                    >
                      <span>{lang === 'te' ? 'అమ్మకాలు' : 'Open Sales'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                  {sales.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No sales invoices yet. Click <strong className="text-slate-700">New Bill</strong> to create your first invoice.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-semibold">Invoice</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Customer</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Mode</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                            <th className="text-right px-4 py-2.5 font-semibold">View</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sales.slice(0, 6).map((inv) => (
                            <tr key={inv.id} className="hover:bg-emerald-50/35 transition-colors">
                              <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-slate-900">
                                  {inv.invoiceNumber}
                                </span>
                                <div className="text-[11px] text-slate-500">
                                  {formatDateShort(inv.invoiceDate)}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-slate-800 font-medium">
                                {inv.customerName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                                {inv.paymentMode}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold text-emerald-800 whitespace-nowrap">
                                {formatCurrency(inv.grandTotal)}
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onInspectInvoice(inv)}
                                  className="inline-flex items-center gap-1 p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-md cursor-pointer transition-colors"
                                  title="View / Print Invoice"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white border-2 border-slate-300 rounded-xl overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      {t(lang, 'recentPurchases')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('purchases')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors"
                    >
                      <span>{lang === 'te' ? 'కొనుగోళ్లు' : 'View Purchases'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                  {purchases.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No purchase invoices recorded yet. Create a supplier bill in <strong className="text-slate-700">Purchases</strong>.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-semibold">Supplier Inv #</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Supplier</th>
                            <th className="text-left px-4 py-2.5 font-semibold">Items</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {purchases.slice(0, 6).map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/80">
                              <td className="px-4 py-2.5 font-mono-num tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-slate-900">
                                  {p.supplierInvoiceNo}
                                </span>
                                <div className="text-[11px] text-slate-600">
                                  {formatDateShort(p.invoiceDate)}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-slate-800 font-medium">
                                {p.supplierName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                                {p.source === 'ocr' ? 'OCR' : 'Manual'} · {p.items.length}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {formatCurrency(p.grandTotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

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
                activeView="overview"
                overviewLayout="stock_value"
                range={timeline}
                customFrom={customFrom}
                customTo={customTo}
                onRangeChange={setTimeline}
                embeddedInPanel
                hideKpiStrip
              />
            </div>
          )}

          {financeTab === 'pnl' && (
            <div className="bg-white border-2 border-teal-300 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                    {timeline === '1d'
                      ? lang === 'te'
                        ? 'నేటి లాభం — అమ్మకాలు, కొనుగోళ్లు & లాభం'
                        : "Today's Profit — Sales, Purchases & Profit"
                      : lang === 'te'
                        ? 'నికర లాభం — అమ్మకాలు, కొనుగోళ్లు & లాభం'
                        : 'Net Profit — Sales, Purchases & Profit'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDashSection('income_statement')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'te' ? 'ఆదాయ నివేదిక' : 'Income Statement'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceTab('summary')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'te' ? 'సారాంశం' : 'Summary'}</span>
                  </button>
                </div>
              </div>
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
                onOpenSalesReports={() => setFinanceTab('sales')}
                onOpenProfitLoss={() => setDashSection('income_statement')}
                activeView="overview"
                overviewLayout="sales_profit"
                range={timeline}
                customFrom={customFrom}
                customTo={customTo}
                onRangeChange={setTimeline}
                embeddedInPanel
                hideKpiStrip
              />
              <ProfitLossView
                embedded
                section="category_chart"
                timeline={timeline}
                customFrom={customFrom}
                customTo={customTo}
              />
            </div>
          )}

          {financeTab === 'sales' && (
            <div className="bg-white border-2 border-emerald-300 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <Receipt className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                    {lang === 'te' ? 'అమ్మకాల రిపోర్ట్' : 'Sales Reports'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('billing')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer transition-colors"
                  >
                    <span>{lang === 'te' ? 'కొత్త బిల్లు' : 'New Bill'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceTab('summary')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'te' ? 'సారాంశం' : 'Summary'}</span>
                  </button>
                </div>
              </div>
              <DashboardWeeklyRevenueChart
                sales={sales}
                products={products}
                vetPrescriptions={vetPrescriptions}
                consultations={consultations}
                petGroomings={petGroomings}
                lang={lang}
                timeline={timeline}
                onTimelineChange={setTimeline}
                customFrom={customFrom}
                customTo={customTo}
                onCustomFromChange={setCustomFrom}
                onCustomToChange={setCustomTo}
                hideTimelineControl
              />
              <SalesReportsView
                embedded
                timeline={timeline}
                customFrom={customFrom}
                customTo={customTo}
              />
            </div>
          )}

          {financeTab === 'gst' && (
            <div className="bg-white border-2 border-violet-300 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <Calculator className="w-4 h-4 text-violet-700 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                    {lang === 'te' ? 'GST రిపోర్ట్‌లు' : 'GST Reports'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setFinanceTab('summary')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'te' ? 'సారాంశం' : 'Summary'}</span>
                </button>
              </div>
              <MonthlyGstReportsPanel />
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTION 4: INCOME STATEMENT & PROFITABILITY LEDGER ==================== */}
      {activeDashSection === 'income_statement' && isAdmin && (
        <div className="space-y-4">
          <div className="flex items-center justify-start sm:justify-between gap-2 overflow-x-auto no-scrollbar">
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
          <div className="bg-white border-2 border-indigo-300 rounded-2xl p-4 sm:p-5">
            <ProfitLossView
              embedded
              section="statement"
              timeline={timeline}
              customFrom={customFrom}
              customTo={customTo}
            />
          </div>
        </div>
      )}
    </div>
  );
}
