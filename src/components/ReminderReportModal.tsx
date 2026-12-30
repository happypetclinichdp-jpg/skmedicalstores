import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  Download,
  MessageCircle,
  Phone,
  Printer,
  Scissors,
  Search,
  Stethoscope,
  Syringe,
  X,
} from 'lucide-react';
import {
  AppTab,
  ClinicVaccination,
  Customer,
  InventoryBatch,
  Language,
  PetGroomingAppointment,
  PRODUCT_CATEGORIES,
  Product,
  VaccinationReminderLog,
  VaccinationReminderSettings,
  VetConsultation,
  VetPrescription,
} from '../types';
import {
  daysUntilExpiry,
  formatCurrency,
  formatDateShort,
  round2,
  todayISO,
} from '../utils/calculations';
import { InventoryFilterPayload } from './InventoryView';
import {
  computeDueVaccinationQueue,
  DEFAULT_REMINDER_SETTINGS,
  normalizeDigits10,
} from '../services/vaccinationNotificationService';

export type ReminderReportTabId =
  | 'low_stock'
  | 'near_expiry'
  | 'consultation_reminders'
  | 'vaccinations'
  | 'grooming';

type StatusFilter = 'all' | 'urgent' | 'today' | 'upcoming';

interface ReminderReportModalProps {
  open: boolean;
  initialTab: ReminderReportTabId;
  onClose: () => void;
  lang: Language;
  canStock: boolean;
  canVet: boolean;
  canGrooming: boolean;
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  consultations: VetConsultation[];
  vetPrescriptions: VetPrescription[];
  petGroomings: PetGroomingAppointment[];
  clinicVaccinations: ClinicVaccination[];
  vaccinationReminderLogs: VaccinationReminderLog[];
  vaccinationReminderSettings: VaccinationReminderSettings | null;
  onNavigate: (tab: AppTab) => void;
  onOpenInventory?: (opts: InventoryFilterPayload) => void;
}

interface ReportRow {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  badgeText: string;
  status: 'urgent' | 'today' | 'upcoming';
  dateOrMetric: string;
  secondaryMetric?: string;
  phone?: string;
  csvCols: string[];
}

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y || 2000, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getCategoryLabel(categoryId: string, lang: Language): string {
  const found = PRODUCT_CATEGORIES.find((c) => c.id === categoryId);
  if (!found) return categoryId;
  return lang === 'te' ? found.te : found.en;
}

const TAB_STYLE: Record<
  ReminderReportTabId,
  {
    activeBtn: string;
    headerBg: string;
    accentText: string;
    iconBg: string;
    ctaBtn: string;
  }
> = {
  low_stock: {
    activeBtn: 'bg-amber-600 text-white shadow-xs',
    headerBg: 'bg-amber-50/75 border-amber-200',
    accentText: 'text-amber-800',
    iconBg: 'bg-amber-100 text-amber-700 border-amber-300',
    ctaBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  near_expiry: {
    activeBtn: 'bg-rose-600 text-white shadow-xs',
    headerBg: 'bg-rose-50/75 border-rose-200',
    accentText: 'text-rose-800',
    iconBg: 'bg-rose-100 text-rose-700 border-rose-300',
    ctaBtn: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  consultation_reminders: {
    activeBtn: 'bg-teal-600 text-white shadow-xs',
    headerBg: 'bg-teal-50/75 border-teal-200',
    accentText: 'text-teal-800',
    iconBg: 'bg-teal-100 text-teal-700 border-teal-300',
    ctaBtn: 'bg-teal-600 hover:bg-teal-700 text-white',
  },
  vaccinations: {
    activeBtn: 'bg-sky-600 text-white shadow-xs',
    headerBg: 'bg-sky-50/75 border-sky-200',
    accentText: 'text-sky-800',
    iconBg: 'bg-sky-100 text-sky-700 border-sky-300',
    ctaBtn: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  grooming: {
    activeBtn: 'bg-violet-600 text-white shadow-xs',
    headerBg: 'bg-violet-50/75 border-violet-200',
    accentText: 'text-violet-800',
    iconBg: 'bg-violet-100 text-violet-700 border-violet-300',
    ctaBtn: 'bg-violet-600 hover:bg-violet-700 text-white',
  },
};

const CELEBRATION_SPARKS: ReadonlyArray<{ angle: string; color: string; size: string }> = [
  { angle: '0deg', color: 'bg-emerald-400', size: 'w-1.5 h-1.5' },
  { angle: '60deg', color: 'bg-amber-400', size: 'w-1 h-1' },
  { angle: '120deg', color: 'bg-teal-400', size: 'w-1.5 h-1.5' },
  { angle: '180deg', color: 'bg-emerald-500', size: 'w-1 h-1' },
  { angle: '240deg', color: 'bg-sky-400', size: 'w-1.5 h-1.5' },
  { angle: '300deg', color: 'bg-amber-400', size: 'w-1 h-1' },
];

export function ReminderReportModal({
  open,
  initialTab,
  onClose,
  lang,
  canStock,
  canVet,
  canGrooming,
  products,
  batches,
  customers,
  consultations,
  vetPrescriptions,
  petGroomings,
  clinicVaccinations,
  vaccinationReminderLogs,
  vaccinationReminderSettings,
  onNavigate,
  onOpenInventory,
}: ReminderReportModalProps) {
  const isTe = lang === 'te';
  const [activeTab, setActiveTab] = useState<ReminderReportTabId>(initialTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sentWaCounts, setSentWaCounts] = useState<Record<string, number>>({});
  const [celebratingWaRows, setCelebratingWaRows] = useState<Record<string, number>>({});
  const celebrateTimersRef = useRef<Record<string, number>>({});

  const clearCelebrateTimers = () => {
    Object.values(celebrateTimersRef.current).forEach((id) => window.clearTimeout(id));
    celebrateTimersRef.current = {};
  };

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSearch('');
      setStatusFilter('all');
      setSentWaCounts({});
      setCelebratingWaRows({});
      clearCelebrateTimers();
    }
  }, [open, initialTab]);

  useEffect(() => () => clearCelebrateTimers(), []);

  const handleWhatsAppClick = (rowId: string) => {
    const nextBurst = Date.now();
    setSentWaCounts((prev) => ({ ...prev, [rowId]: (prev[rowId] || 0) + 1 }));
    setCelebratingWaRows((prev) => ({ ...prev, [rowId]: nextBurst }));
    if (celebrateTimersRef.current[rowId]) {
      window.clearTimeout(celebrateTimersRef.current[rowId]);
    }
    celebrateTimersRef.current[rowId] = window.setTimeout(() => {
      setCelebratingWaRows((prev) => {
        if (prev[rowId] !== nextBurst) return prev;
        const copy = { ...prev };
        delete copy[rowId];
        return copy;
      });
      delete celebrateTimersRef.current[rowId];
    }, 750);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const today = todayISO();
  const upcomingCutoff = addDaysISO(today, 14);

  const reportData = useMemo(() => {
    // 1. Low Stock Report
    const lowStockRows: ReportRow[] = products
      .filter((p) => p.active && p.totalStock < p.minStockLevel)
      .sort((a, b) => a.totalStock - a.minStockLevel - (b.totalStock - b.minStockLevel))
      .map((p) => {
        const deficit = Math.max(0, p.minStockLevel - p.totalStock);
        const estCost = round2(deficit * (p.purchaseRate || 0));
        const isOut = p.totalStock <= 0;
        const isCritical = !isOut && p.totalStock <= Math.max(1, Math.floor(p.minStockLevel * 0.4));
        const status: ReportRow['status'] = isOut
          ? 'urgent'
          : isCritical
            ? 'today'
            : 'upcoming';
        return {
          id: p.id,
          title: p.name,
          subtitle: [getCategoryLabel(p.category, lang), p.manufacturer, p.packSize]
            .filter(Boolean)
            .join(' · '),
          meta: isTe
            ? `కనిష్ట స్థాయి: ${p.minStockLevel} ${p.unit || ''}`
            : `Min: ${p.minStockLevel} ${p.unit || 'units'}`,
          badgeText: isOut
            ? isTe
              ? 'స్టాక్ లేదు'
              : 'Out of Stock'
            : isCritical
              ? isTe
                ? 'చాలా తక్కువ'
                : 'Critical'
              : isTe
                ? 'తక్కువ స్టాక్'
                : 'Low Stock',
          status,
          dateOrMetric: `${p.totalStock} / ${p.minStockLevel}`,
          secondaryMetric:
            estCost > 0
              ? isTe
                ? `ఆర్డర్: ${deficit} (${formatCurrency(estCost)})`
                : `Reorder ${deficit} · ${formatCurrency(estCost)}`
              : isTe
                ? `ఆర్డర్: ${deficit}`
                : `Reorder ${deficit}`,
          csvCols: [
            p.name,
            getCategoryLabel(p.category, lang),
            String(p.totalStock),
            String(p.minStockLevel),
            String(deficit),
            formatCurrency(estCost),
            isOut ? 'Out of Stock' : isCritical ? 'Critical' : 'Low Stock',
          ],
        };
      });

    // 2. Near Expiry Report
    const nearExpiryRows: ReportRow[] = batches
      .filter((b) => b.quantity > 0 && daysUntilExpiry(b.expiryDate) <= 90)
      .sort((a, b) => daysUntilExpiry(a.expiryDate) - daysUntilExpiry(b.expiryDate))
      .map((b) => {
        const dLeft = daysUntilExpiry(b.expiryDate);
        const valAtRisk = round2(b.quantity * (b.purchaseRate || 0));
        const status: ReportRow['status'] =
          dLeft < 0 ? 'urgent' : dLeft <= 30 ? 'today' : 'upcoming';
        const badgeText =
          dLeft < 0
            ? isTe
              ? `${Math.abs(dLeft)} రోజులు ముగిసింది`
              : `Expired ${Math.abs(dLeft)}d ago`
            : dLeft === 0
              ? isTe
                ? 'ఈరోజే గడువు'
                : 'Expires Today'
              : isTe
                ? `${dLeft} రోజుల్లో`
                : `${dLeft}d left`;
        return {
          id: b.id,
          title: b.productName,
          subtitle: `${isTe ? 'బ్యాచ్' : 'Batch'}: ${b.batchNumber} · ${getCategoryLabel(b.category, lang)}`,
          meta: isTe ? `గడువు: ${formatDateShort(b.expiryDate)}` : `Expiry: ${formatDateShort(b.expiryDate)}`,
          badgeText,
          status,
          dateOrMetric: `${b.quantity} ${isTe ? 'యూ.' : 'units'}`,
          secondaryMetric:
            valAtRisk > 0
              ? isTe
                ? `విలువ: ${formatCurrency(valAtRisk)}`
                : `At risk: ${formatCurrency(valAtRisk)}`
              : undefined,
          csvCols: [
            b.productName,
            b.batchNumber,
            b.expiryDate,
            String(dLeft),
            String(b.quantity),
            formatCurrency(valAtRisk),
            dLeft < 0 ? 'Expired' : dLeft <= 30 ? 'Within 30d' : 'Within 90d',
          ],
        };
      });

    // 3. Consultation Reminders Report
    const consultRows: ReportRow[] = [];
    const seenConsult = new Set<string>();
    for (const c of consultations) {
      if (c.status === 'cancelled') continue;
      if (
        (c.status === 'scheduled' || c.status === 'in_progress') &&
        c.scheduledDate &&
        c.scheduledDate <= upcomingCutoff
      ) {
        const isOverdue = c.scheduledDate < today;
        const isToday = c.scheduledDate === today;
        consultRows.push({
          id: `cs_${c.id}`,
          title: c.customerName,
          subtitle: [c.animalCategory, c.animalDetails, c.doctorName].filter(Boolean).join(' · '),
          meta: [
            c.scheduledTime ? `${formatDateShort(c.scheduledDate)} · ${c.scheduledTime}` : formatDateShort(c.scheduledDate),
            isTe ? 'OPD అపాయింట్‌మెంట్' : 'Scheduled OPD',
          ].join(' · '),
          badgeText: isOverdue
            ? isTe
              ? 'గడువు దాటింది'
              : 'Overdue'
            : isToday
              ? isTe
                ? 'ఈరోజు'
                : 'Today'
              : isTe
                ? 'రాబోయేది'
                : 'Upcoming',
          status: isOverdue ? 'urgent' : isToday ? 'today' : 'upcoming',
          dateOrMetric: formatDateShort(c.scheduledDate),
          secondaryMetric: c.scheduledTime || c.villageTown || undefined,
          phone: c.customerMobile || undefined,
          csvCols: [
            c.customerName,
            c.customerMobile || '',
            c.animalCategory || '',
            'Scheduled OPD',
            c.scheduledDate,
            c.scheduledTime || '',
            isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
          ],
        });
        seenConsult.add(`${c.customerName.trim().toLowerCase()}|${c.scheduledDate}`);
      } else if (c.followUpDate && c.followUpDate <= upcomingCutoff) {
        const isOverdue = c.followUpDate < today;
        const isToday = c.followUpDate === today;
        consultRows.push({
          id: `cf_${c.id}`,
          title: c.customerName,
          subtitle: [c.animalCategory, c.diagnosis || c.doctorName].filter(Boolean).join(' · '),
          meta: `${formatDateShort(c.followUpDate)} · ${isTe ? 'ఫాలో-అప్' : 'Follow-Up'}`,
          badgeText: isOverdue
            ? isTe
              ? 'గడువు దాటింది'
              : 'Overdue'
            : isToday
              ? isTe
                ? 'ఈరోజు'
                : 'Today'
              : isTe
                ? 'రాబోయేది'
                : 'Upcoming',
          status: isOverdue ? 'urgent' : isToday ? 'today' : 'upcoming',
          dateOrMetric: formatDateShort(c.followUpDate),
          secondaryMetric: c.villageTown || undefined,
          phone: c.customerMobile || undefined,
          csvCols: [
            c.customerName,
            c.customerMobile || '',
            c.animalCategory || '',
            'Follow-Up',
            c.followUpDate,
            '',
            isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
          ],
        });
        seenConsult.add(`${c.customerName.trim().toLowerCase()}|${c.followUpDate}`);
      }
    }
    for (const rx of vetPrescriptions) {
      if (!rx.followUpDate || rx.followUpDate > upcomingCutoff) continue;
      const key = `${rx.ownerName.trim().toLowerCase()}|${rx.followUpDate}`;
      if (seenConsult.has(key)) continue;
      seenConsult.add(key);
      const isOverdue = rx.followUpDate < today;
      const isToday = rx.followUpDate === today;
      consultRows.push({
        id: `rx_${rx.id}`,
        title: rx.patientName ? `${rx.patientName} (${rx.ownerName})` : rx.ownerName,
        subtitle: [rx.species, rx.diagnosis || rx.doctorName].filter(Boolean).join(' · '),
        meta: `${formatDateShort(rx.followUpDate)} · ${isTe ? 'Rx ఫాలో-అప్' : 'Rx Follow-Up'}`,
        badgeText: isOverdue
          ? isTe
            ? 'గడువు దాటింది'
            : 'Overdue'
          : isToday
            ? isTe
              ? 'ఈరోజు'
              : 'Today'
            : isTe
              ? 'రాబోయేది'
              : 'Upcoming',
        status: isOverdue ? 'urgent' : isToday ? 'today' : 'upcoming',
        dateOrMetric: formatDateShort(rx.followUpDate),
        secondaryMetric: rx.villageTown || rx.rxCode || undefined,
        phone: rx.ownerMobile || undefined,
        csvCols: [
          rx.patientName ? `${rx.patientName} (${rx.ownerName})` : rx.ownerName,
          rx.ownerMobile || '',
          rx.species || '',
          'Rx Follow-Up',
          rx.followUpDate,
          '',
          isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
        ],
      });
    }
    consultRows.sort((a, b) => {
      const rank = { urgent: 0, today: 1, upcoming: 2 };
      return rank[a.status] - rank[b.status] || a.csvCols[4].localeCompare(b.csvCols[4]);
    });

    // 4. Vaccination Reminders Report
    const dueVacs = computeDueVaccinationQueue({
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
    const vacRows: ReportRow[] = dueVacs.map((item) => {
      const v = item.vaccination;
      const isToday = item.daysUntilDue === 0;
      const status: ReportRow['status'] = item.isOverdue
        ? 'urgent'
        : isToday
          ? 'today'
          : 'upcoming';
      const badgeText = item.isOverdue
        ? isTe
          ? `${Math.abs(item.daysUntilDue)} రో. ఆలస్యం`
          : `${Math.abs(item.daysUntilDue)}d overdue`
        : isToday
          ? isTe
            ? 'ఈరోజు'
            : 'Due Today'
          : isTe
            ? `${item.daysUntilDue} రోజుల్లో`
            : `In ${item.daysUntilDue}d`;
      return {
        id: v.id,
        title: v.patientName ? `${v.patientName} (${v.ownerName})` : v.ownerName,
        subtitle: [v.vaccineName, v.species, v.doseAndRoute].filter(Boolean).join(' · '),
        meta: [
          isTe ? `గడువు: ${formatDateShort(v.nextDueDate)}` : `Due: ${formatDateShort(v.nextDueDate)}`,
          v.doctorName,
        ]
          .filter(Boolean)
          .join(' · '),
        badgeText,
        status,
        dateOrMetric: formatDateShort(v.nextDueDate),
        secondaryMetric: v.villageTown || undefined,
        phone: item.customerMobile || v.ownerMobile || undefined,
        csvCols: [
          v.patientName || v.ownerName,
          v.ownerName,
          item.customerMobile || v.ownerMobile || '',
          v.vaccineName,
          v.nextDueDate,
          String(item.daysUntilDue),
          item.isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
        ],
      };
    });

    // 5. Grooming Reminders Report
    const latestBookingByPet = new Map<string, string>();
    for (const g of petGroomings) {
      if (g.status === 'cancelled' || !g.scheduledDate) continue;
      const k = `${g.customerName.trim().toLowerCase()}|${g.petName.trim().toLowerCase()}`;
      const prev = latestBookingByPet.get(k);
      if (!prev || g.scheduledDate > prev) latestBookingByPet.set(k, g.scheduledDate);
    }
    const groomingRows: ReportRow[] = [];
    for (const g of petGroomings) {
      if (g.status === 'cancelled') continue;
      if (g.status !== 'completed' && g.scheduledDate && g.scheduledDate <= upcomingCutoff) {
        const isOverdue = g.scheduledDate < today;
        const isToday = g.scheduledDate === today;
        groomingRows.push({
          id: `gs_${g.id}`,
          title: `${g.petName} (${g.customerName})`,
          subtitle: [g.petSpecies, g.packageType, g.groomerName].filter(Boolean).join(' · '),
          meta: `${formatDateShort(g.scheduledDate)}${g.scheduledTime ? ` · ${g.scheduledTime}` : ''} · ${isTe ? 'బుకింగ్' : 'Scheduled Booking'}`,
          badgeText: isOverdue
            ? isTe
              ? 'గడువు దాటింది'
              : 'Overdue'
            : isToday
              ? isTe
                ? 'ఈరోజు'
                : 'Today'
              : isTe
                ? 'రాబోయేది'
                : 'Upcoming',
          status: isOverdue ? 'urgent' : isToday ? 'today' : 'upcoming',
          dateOrMetric: formatDateShort(g.scheduledDate),
          secondaryMetric: g.scheduledTime || g.packageType || undefined,
          phone: g.customerMobile || undefined,
          csvCols: [
            g.petName,
            g.customerName,
            g.customerMobile || '',
            'Scheduled Grooming',
            g.scheduledDate,
            g.scheduledTime || '',
            isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
          ],
        });
      } else if (
        g.status === 'completed' &&
        g.nextGroomingDate &&
        g.nextGroomingDate <= upcomingCutoff
      ) {
        const k = `${g.customerName.trim().toLowerCase()}|${g.petName.trim().toLowerCase()}`;
        const latest = latestBookingByPet.get(k);
        if (latest && latest > g.scheduledDate && latest >= g.nextGroomingDate) continue;
        const isOverdue = g.nextGroomingDate < today;
        const isToday = g.nextGroomingDate === today;
        groomingRows.push({
          id: `gn_${g.id}`,
          title: `${g.petName} (${g.customerName})`,
          subtitle: [g.petSpecies, g.packageType, g.groomerName].filter(Boolean).join(' · '),
          meta: `${formatDateShort(g.nextGroomingDate)} · ${isTe ? 'తదుపరి గ్రూమింగ్' : 'Next Grooming Due'}`,
          badgeText: isOverdue
            ? isTe
              ? 'గడువు దాటింది'
              : 'Overdue'
            : isToday
              ? isTe
                ? 'ఈరోజు'
                : 'Today'
              : isTe
                ? 'రాబోయేది'
                : 'Upcoming',
          status: isOverdue ? 'urgent' : isToday ? 'today' : 'upcoming',
          dateOrMetric: formatDateShort(g.nextGroomingDate),
          secondaryMetric: g.packageType || undefined,
          phone: g.customerMobile || undefined,
          csvCols: [
            g.petName,
            g.customerName,
            g.customerMobile || '',
            'Next Grooming Due',
            g.nextGroomingDate,
            '',
            isOverdue ? 'Overdue' : isToday ? 'Today' : 'Upcoming',
          ],
        });
      }
    }
    groomingRows.sort((a, b) => {
      const rank = { urgent: 0, today: 1, upcoming: 2 };
      return rank[a.status] - rank[b.status] || a.csvCols[4].localeCompare(b.csvCols[4]);
    });

    return {
      low_stock: lowStockRows,
      near_expiry: nearExpiryRows,
      consultation_reminders: consultRows,
      vaccinations: vacRows,
      grooming: groomingRows,
    };
  }, [
    products,
    batches,
    customers,
    consultations,
    vetPrescriptions,
    petGroomings,
    clinicVaccinations,
    vaccinationReminderLogs,
    vaccinationReminderSettings,
    today,
    upcomingCutoff,
    lang,
    isTe,
  ]);

  const availableTabs = useMemo(() => {
    const list: Array<{
      id: ReminderReportTabId;
      label: string;
      shortLabel: string;
      desc: string;
      icon: React.ComponentType<{ className?: string }>;
      count: number;
      csvHeaders: string[];
      openLabel: string;
      urgentLabel: string;
      todayLabel: string;
      upcomingLabel: string;
    }> = [];

    if (canStock) {
      list.push({
        id: 'low_stock',
        label: isTe ? 'తక్కువ స్టాక్ నివేదిక' : 'Low Stock Report',
        shortLabel: isTe ? 'తక్కువ స్టాక్' : 'Low Stock',
        desc: isTe ? 'కనిష్ట స్థాయి కంటే తక్కువగా ఉన్న ఉత్పత్తులు' : 'Active products below minimum stock level',
        icon: AlertCircle,
        count: reportData.low_stock.length,
        csvHeaders: ['Product', 'Category', 'Current Stock', 'Min Stock', 'Shortfall', 'Est. Reorder Cost', 'Status'],
        openLabel: isTe ? 'ఇన్వెంటరీ తెరవండి' : 'Open Inventory',
        urgentLabel: isTe ? 'స్టాక్ లేదు' : 'Out of Stock',
        todayLabel: isTe ? 'చాలా తక్కువ' : 'Critical',
        upcomingLabel: isTe ? 'తక్కువ స్టాక్' : 'Low',
      });
      list.push({
        id: 'near_expiry',
        label: isTe ? 'గడువు ముగిసే స్టాక్ నివేదిక' : 'Near Expiry Report',
        shortLabel: isTe ? 'గడువు దగ్గర' : 'Near Expiry',
        desc: isTe ? '90 రోజుల్లో గడువు ముగిసే లేదా ముగిసిన బ్యాచ్‌లు' : 'Batches expired or expiring within 90 days',
        icon: Clock,
        count: reportData.near_expiry.length,
        csvHeaders: ['Product', 'Batch', 'Expiry Date', 'Days Left', 'Qty', 'Cost Value at Risk', 'Status'],
        openLabel: isTe ? 'గడువు బ్యాచ్‌లు' : 'Open Expiry List',
        urgentLabel: isTe ? 'ముగిసినవి' : 'Expired',
        todayLabel: isTe ? '≤ 30 రోజులు' : '≤ 30 Days',
        upcomingLabel: isTe ? '31–90 రోజులు' : '31–90 Days',
      });
    }

    if (canVet) {
      list.push({
        id: 'consultation_reminders',
        label: isTe ? 'కన్సల్టేషన్ రిమైండర్ల నివేదిక' : 'Consultation Reminders Report',
        shortLabel: isTe ? 'కన్సల్టేషన్లు' : 'Consultations',
        desc: isTe ? 'OPD అపాయింట్‌మెంట్లు & ఫాలో-అప్ నివేదిక (14 రోజులు)' : 'Scheduled OPD visits & follow-ups (overdue + 14 days)',
        icon: Stethoscope,
        count: reportData.consultation_reminders.length,
        csvHeaders: ['Patient / Owner', 'Mobile', 'Species', 'Type', 'Due Date', 'Time', 'Status'],
        openLabel: isTe ? 'వెట్ క్లినిక్ తెరవండి' : 'Open Vet Clinic',
        urgentLabel: isTe ? 'గడువు దాటినవి' : 'Overdue',
        todayLabel: isTe ? 'ఈరోజు' : 'Today',
        upcomingLabel: isTe ? 'రాబోయేవి' : 'Upcoming',
      });
      list.push({
        id: 'vaccinations',
        label: isTe ? 'టీకా రిమైండర్ల నివేదిక' : 'Vaccination Reminders Report',
        shortLabel: isTe ? 'టీకాలు' : 'Vaccinations',
        desc: isTe ? 'గడువు దాటిన & 14 రోజుల్లో వేయాల్సిన టీకాలు' : 'Vaccines overdue or due within the next 14 days',
        icon: Syringe,
        count: reportData.vaccinations.length,
        csvHeaders: ['Patient', 'Owner', 'Mobile', 'Vaccine', 'Due Date', 'Days Until Due', 'Status'],
        openLabel: isTe ? 'టీకాలు తెరవండి' : 'Open Vet Clinic',
        urgentLabel: isTe ? 'గడువు దాటినవి' : 'Overdue',
        todayLabel: isTe ? 'ఈరోజు' : 'Today',
        upcomingLabel: isTe ? 'రాబోయేవి' : 'Upcoming',
      });
    }

    if (canGrooming) {
      list.push({
        id: 'grooming',
        label: isTe ? 'గ్రూమింగ్ రిమైండర్ల నివేదిక' : 'Grooming Reminders Report',
        shortLabel: isTe ? 'గ్రూమింగ్' : 'Grooming',
        desc: isTe ? 'బుకింగ్‌లు & తదుపరి గ్రూమింగ్ ఫాలో-అప్‌లు (14 రోజులు)' : 'Active bookings & next grooming due (overdue + 14 days)',
        icon: Scissors,
        count: reportData.grooming.length,
        csvHeaders: ['Pet', 'Owner', 'Mobile', 'Type', 'Due Date', 'Time', 'Status'],
        openLabel: isTe ? 'గ్రూమింగ్ తెరవండి' : 'Open Grooming',
        urgentLabel: isTe ? 'గడువు దాటినవి' : 'Overdue',
        todayLabel: isTe ? 'ఈరోజు' : 'Today',
        upcomingLabel: isTe ? 'రాబోయేవి' : 'Upcoming',
      });
    }

    return list;
  }, [canStock, canVet, canGrooming, isTe, reportData]);

  const currentTabMeta =
    availableTabs.find((t) => t.id === activeTab) || availableTabs[0] || null;
  const effectiveTabId = currentTabMeta?.id || 'low_stock';
  const rows = reportData[effectiveTabId] || [];
  const style = TAB_STYLE[effectiveTabId];

  const stats = useMemo(() => {
    let urgent = 0;
    let todayCount = 0;
    let upcoming = 0;
    for (const r of rows) {
      if (r.status === 'urgent') urgent += 1;
      else if (r.status === 'today') todayCount += 1;
      else upcoming += 1;
    }
    return { total: rows.length, urgent, todayCount, upcoming };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.meta.toLowerCase().includes(q) ||
        (r.phone || '').includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  if (!open || !currentTabMeta) return null;

  const CurrentIcon = currentTabMeta.icon;

  const handleOpenModule = () => {
    onClose();
    if (effectiveTabId === 'low_stock') {
      if (onOpenInventory) onOpenInventory({ tab: 'low_stock', categoryFilter: 'all', search: '' });
      else onNavigate('inventory');
    } else if (effectiveTabId === 'near_expiry') {
      if (onOpenInventory) onOpenInventory({ tab: 'near_expiry', categoryFilter: 'all', search: '' });
      else onNavigate('inventory');
    } else if (effectiveTabId === 'grooming') {
      onNavigate('grooming');
    } else {
      onNavigate('vet_consultant');
    }
  };

  const handleExportCsv = () => {
    const lines = [
      currentTabMeta.csvHeaders.map(escapeCsvCell).join(','),
      ...filteredRows.map((r) => r.csvCols.map(escapeCsvCell).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sk-vet-${effectiveTabId}-report-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={currentTabMeta.label}
      onClick={onClose}
    >
      <div
        id="printable-reminder-report"
        className="chart-tooltip-pop w-full sm:max-w-4xl max-h-[92vh] sm:max-h-[86vh] bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-4 sm:px-5 py-3.5 border-b ${style.headerBg} flex items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-3 min-w-0">
            <span className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${style.iconBg}`}>
              <CurrentIcon className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                {currentTabMeta.label}
              </h2>
              <p className="text-xs text-slate-600 truncate">
                {currentTabMeta.desc}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 no-print">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-45 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredRows.length === 0}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-45 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isTe ? 'ప్రింట్' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isTe ? 'మూసివేయండి' : 'Close'}
              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* All Reminders Switcher Tabs */}
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-slate-100 bg-slate-50/70 shrink-0 no-print">
          <div
            role="tablist"
            aria-label={isTe ? 'రిమైండర్ నివేదిక ట్యాబ్‌లు' : 'Reminder report tabs'}
            className="flex items-center gap-1.5 overflow-x-auto touch-pan-x no-scrollbar pb-0.5"
          >
            {availableTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === effectiveTabId;
              const tabStyle = TAB_STYLE[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setStatusFilter('all');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    isActive
                      ? tabStyle.activeBtn
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.shortLabel}</span>
                  <span
                    className={`font-mono-num tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Summary KPI Strip + Filter Controls */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 space-y-2.5 shrink-0 bg-white">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                {isTe ? 'మొత్తం' : 'Total Items'}
              </div>
              <div className="font-mono-num tabular-nums text-base font-bold text-slate-900">
                {stats.total}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/55 px-3 py-2">
              <div className="text-[11px] font-medium text-rose-700 truncate">
                {currentTabMeta.urgentLabel}
              </div>
              <div className="font-mono-num tabular-nums text-base font-bold text-rose-700">
                {stats.urgent}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/55 px-3 py-2">
              <div className="text-[11px] font-medium text-amber-800 truncate">
                {currentTabMeta.todayLabel}
              </div>
              <div className="font-mono-num tabular-nums text-base font-bold text-amber-800">
                {stats.todayCount}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/55 px-3 py-2">
              <div className="text-[11px] font-medium text-emerald-800 truncate">
                {currentTabMeta.upcomingLabel}
              </div>
              <div className="font-mono-num tabular-nums text-base font-bold text-emerald-800">
                {stats.upcoming}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 no-print">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isTe ? 'పేరు, మొబైల్ లేదా బ్యాచ్ వెతకండి...' : 'Search name, mobile, batch or category...'}
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-teal-500 transition-colors"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: 'all', label: isTe ? 'అన్నీ' : 'All', count: stats.total },
                  { id: 'urgent', label: currentTabMeta.urgentLabel, count: stats.urgent },
                  { id: 'today', label: currentTabMeta.todayLabel, count: stats.todayCount },
                  { id: 'upcoming', label: currentTabMeta.upcomingLabel, count: stats.upcoming },
                ] as const
              ).map((chip) => {
                const active = statusFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatusFilter(chip.id)}
                    className={`px-2.5 h-8 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {chip.label} ({chip.count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scrollable Report List */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 bg-slate-50/40">
          {filteredRows.length === 0 ? (
            <div className="py-14 text-center">
              <p className="text-sm font-semibold text-slate-700">
                {search || statusFilter !== 'all'
                  ? isTe
                    ? 'ఫిల్టర్‌కు సరిపోలే రికార్డులు లేవు'
                    : 'No items match your search or filter'
                  : isTe
                    ? 'ప్రస్తుతం పెండింగ్ రిమైండర్లు లేవు'
                    : 'All clear — no pending reminders here'}
              </p>
              {(search || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                  className="mt-2.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 hover:bg-teal-100 cursor-pointer"
                >
                  {isTe ? 'ఫిల్టర్ క్లియర్ చేయండి' : 'Clear filters'}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 border border-slate-200 rounded-xl overflow-hidden bg-white">
              {filteredRows.map((row) => {
                const badgeCls =
                  row.status === 'urgent'
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : row.status === 'today'
                      ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                const cleanPhone = normalizeDigits10(row.phone);
                return (
                  <div
                    key={row.id}
                    className="px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {row.title}
                        </span>
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${badgeCls}`}
                        >
                          {row.badgeText}
                        </span>
                      </div>
                      {row.subtitle && (
                        <p className="text-xs text-slate-600 mt-0.5 truncate">
                          {row.subtitle}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                        {row.meta}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="sm:text-right font-mono-num tabular-nums">
                        <div className="text-xs sm:text-sm font-bold text-slate-900">
                          {row.dateOrMetric}
                        </div>
                        {row.secondaryMetric && (
                          <div className="text-[11px] text-slate-500">
                            {row.secondaryMetric}
                          </div>
                        )}
                      </div>
                      {cleanPhone.length === 10 && (() => {
                        const isSent = Boolean(sentWaCounts[row.id]);
                        const burstKey = celebratingWaRows[row.id];
                        return (
                          <div className="flex items-center gap-1.5 shrink-0 no-print">
                            <span className="relative inline-flex shrink-0">
                              {burstKey && (
                                <span
                                  key={`burst-${burstKey}`}
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                                >
                                  <span className="wa-celebrate-ring absolute inset-0 rounded-lg border-2 border-emerald-500" />
                                  {CELEBRATION_SPARKS.map((spark) => (
                                    <span
                                      key={spark.angle}
                                      style={{ '--spark-angle': spark.angle } as React.CSSProperties}
                                      className={`wa-spark-dot absolute rounded-full ${spark.size} ${spark.color}`}
                                    />
                                  ))}
                                </span>
                              )}
                              <a
                                href={`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(
                                  isTe
                                    ? `నమస్కారం, ఇది SK వెటర్నరీ క్లినిక్ నుండి రిమైండర్: ${row.title} (${row.badgeText}) · ${row.dateOrMetric}${row.subtitle ? ` — ${row.subtitle}` : ''}. దయచేసి అవసరమైతే మమ్మల్ని సంప్రదించండి.`
                                    : `Hello, reminder from SK Vet Clinic: ${row.title} (${row.badgeText}) · ${row.dateOrMetric}${row.subtitle ? ` — ${row.subtitle}` : ''}. Please contact us if you would like to confirm or reschedule.`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => handleWhatsAppClick(row.id)}
                                title={
                                  isSent
                                    ? isTe
                                      ? `WhatsApp తెరవబడింది (${cleanPhone}) — మళ్ళీ పంపండి`
                                      : `WhatsApp opened (${cleanPhone}) — click to resend`
                                    : isTe
                                      ? `WhatsApp రిమైండర్ (${cleanPhone})`
                                      : `Send WhatsApp reminder (${cleanPhone})`
                                }
                                aria-label={
                                  isSent
                                    ? isTe
                                      ? `WhatsApp రిమైండర్ పంపబడింది ${row.title}`
                                      : `WhatsApp reminder sent for ${row.title}`
                                    : isTe
                                      ? `WhatsApp రిమైండర్ ${row.title}`
                                      : `Send WhatsApp reminder for ${row.title}`
                                }
                                className={`relative w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                  isSent
                                    ? 'border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                                    : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                } ${burstKey ? 'wa-btn-celebrate' : ''}`}
                              >
                                {isSent ? (
                                  <svg
                                    key={`check-${sentWaCounts[row.id]}`}
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="3"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                    className="w-4 h-4"
                                  >
                                    <path className={burstKey ? 'wa-check-path' : undefined} d="M5 13l4 4L19 7" />
                                  </svg>
                                ) : (
                                  <MessageCircle className="w-3.5 h-3.5" />
                                )}
                              </a>
                            </span>
                            <a
                              href={`tel:+91${cleanPhone}`}
                              title={`Call ${cleanPhone}`}
                              aria-label={`Call ${cleanPhone}`}
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 transition-colors"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono-num">
              {isTe
                ? `${filteredRows.length} / ${stats.total} చూపబడుతున్నాయి`
                : `Showing ${filteredRows.length} of ${stats.total}`}
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="sm:hidden inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              {isTe ? 'మూసివేయండి' : 'Close'}
            </button>
            <button
              type="button"
              onClick={handleOpenModule}
              className={`inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${style.ctaBtn}`}
            >
              <span>{currentTabMeta.openLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
