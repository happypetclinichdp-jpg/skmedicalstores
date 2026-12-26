import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Calendar,
  CalendarCheck2,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Stethoscope,
  Trash2,
  Video,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  ConsultationChannel,
  VetConsultation,
  VetPrescription,
} from '../types';
import { formatCurrency, todayISO } from '../utils/calculations';
import { parseAnimalDetails } from '../utils/animalDetails';
import { getPaymentModeTextClass } from '../utils/categoryTheme';
import {
  FollowUpReminderPayload,
  VetFollowUpRemindersSnapshot,
} from '../services/vetFollowUpReminderService';
import { VetFollowUpRemindersBar } from './VetFollowUpRemindersBar';

type ReminderRecordType = 'scheduled' | 'follow_up' | 'rx_follow_up';
type DueState = 'overdue' | 'due_soon' | 'up_to_date';

interface ConsultationReminderRow {
  id: string;
  code: string;
  recordType: ReminderRecordType;
  patientName: string;
  species: string;
  ownerName: string;
  ownerMobile: string;
  doctorName: string;
  clinicalNotes: string;
  visitDate: string;
  visitTime?: string;
  dueDate: string;
  fee?: number;
  paymentStatus?: 'paid' | 'pending';
  paymentMode?: string;
  consultation?: VetConsultation;
  prescription?: VetPrescription;
}

function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getDueState(dueDate: string, today: string): DueState {
  if (!dueDate) return 'up_to_date';
  if (dueDate < today) return 'overdue';
  if (dueDate <= addDaysISO(today, 14)) return 'due_soon';
  return 'up_to_date';
}

function getRecordTypeLabel(type: ReminderRecordType, lang: string): string {
  if (type === 'scheduled') {
    return lang === 'te' ? 'OPD అపాయింట్‌మెంట్' : 'Scheduled Visit';
  }
  if (type === 'rx_follow_up') {
    return lang === 'te' ? 'Rx ఫాలో-అప్' : 'Rx Follow-Up';
  }
  return lang === 'te' ? 'ఫాలో-అప్' : 'Follow-Up';
}

interface Props {
  followUpSnap: VetFollowUpRemindersSnapshot;
  pendingSingleCalendarEvent: FollowUpReminderPayload | null;
  onClosePendingSingleCalendarEvent: () => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
  onNewConsultation: (channel?: ConsultationChannel) => void;
  onOpenClinicalCase: (item: VetConsultation) => void;
  onEditConsultation: (item: VetConsultation) => void;
  onDeleteConsultation: (item: VetConsultation) => void;
  onOpenRx: (item: VetConsultation) => void;
  onScheduleCalendarEvent: (payload: FollowUpReminderPayload) => void;
}

export function VetClinicConsultationRemindersTab({
  followUpSnap,
  pendingSingleCalendarEvent,
  onClosePendingSingleCalendarEvent,
  onNotify,
  onNewConsultation,
  onOpenClinicalCase,
  onEditConsultation,
  onDeleteConsultation,
  onOpenRx,
  onScheduleCalendarEvent,
}: Props) {
  const { shop, operator, isAdmin, lang, consultations, vetPrescriptions } = useShop();

  const [dueFilter, setDueFilter] = useState<'all' | DueState>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ReminderRecordType>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const today = todayISO();

  const reminderRows = useMemo<ConsultationReminderRow[]>(() => {
    const rows: ConsultationReminderRow[] = [];
    const seenOwnerDates = new Set<string>();

    for (const c of consultations) {
      if (c.status === 'cancelled') continue;
      const parsed = parseAnimalDetails(c.animalDetails);
      const patientLabel = parsed.name || c.animalCategory || 'Patient';
      const speciesLabel = c.animalCategory || 'Animal';
      const clinicalSummary =
        c.diagnosis || c.tentativeDiagnosis || c.symptoms || c.treatment || c.prescription || '';

      if ((c.status === 'scheduled' || c.status === 'in_progress') && c.scheduledDate) {
        rows.push({
          id: `sched_${c.id}`,
          code: c.consultationCode,
          recordType: 'scheduled',
          patientName: patientLabel,
          species: speciesLabel,
          ownerName: c.customerName,
          ownerMobile: c.customerMobile || '',
          doctorName: c.doctorName,
          clinicalNotes: clinicalSummary,
          visitDate: c.scheduledDate,
          visitTime: c.scheduledTime || undefined,
          dueDate: c.scheduledDate,
          fee: c.consultationFee,
          paymentStatus: c.paymentStatus,
          paymentMode: c.paymentMode,
          consultation: c,
        });
        seenOwnerDates.add(`${c.customerName.trim().toLowerCase()}|${c.scheduledDate}`);
      } else if (c.followUpDate) {
        rows.push({
          id: `fu_${c.id}`,
          code: c.consultationCode,
          recordType: 'follow_up',
          patientName: patientLabel,
          species: speciesLabel,
          ownerName: c.customerName,
          ownerMobile: c.customerMobile || '',
          doctorName: c.doctorName,
          clinicalNotes: clinicalSummary,
          visitDate: c.scheduledDate,
          visitTime: c.scheduledTime || undefined,
          dueDate: c.followUpDate,
          fee: c.consultationFee,
          paymentStatus: c.paymentStatus,
          paymentMode: c.paymentMode,
          consultation: c,
        });
        seenOwnerDates.add(`${c.customerName.trim().toLowerCase()}|${c.followUpDate}`);
      }
    }

    for (const rx of vetPrescriptions) {
      if (!rx.followUpDate) continue;
      const dedupeKey = `${rx.ownerName.trim().toLowerCase()}|${rx.followUpDate}`;
      if (seenOwnerDates.has(dedupeKey)) continue;
      seenOwnerDates.add(dedupeKey);
      const matchedConsultation = rx.consultationId
        ? consultations.find((c) => c.id === rx.consultationId)
        : undefined;
      rows.push({
        id: `rx_${rx.id}`,
        code: rx.rxCode,
        recordType: 'rx_follow_up',
        patientName: rx.patientName || rx.species || 'Patient',
        species: rx.species || 'Animal',
        ownerName: rx.ownerName,
        ownerMobile: rx.ownerMobile || '',
        doctorName: rx.doctorName,
        clinicalNotes: rx.diagnosis || rx.advice || rx.symptoms || '',
        visitDate: rx.prescriptionDate,
        dueDate: rx.followUpDate,
        consultation: matchedConsultation,
        prescription: rx,
      });
    }

    return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [consultations, vetPrescriptions]);

  const dueCounts = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let scheduled = 0;
    let followUp = 0;
    let rx = 0;
    for (const row of reminderRows) {
      const state = getDueState(row.dueDate, today);
      if (state === 'overdue') overdue++;
      else if (state === 'due_soon') dueSoon++;
      if (row.recordType === 'scheduled') scheduled++;
      else if (row.recordType === 'follow_up') followUp++;
      else rx++;
    }
    return {
      total: reminderRows.length,
      overdue,
      dueSoon,
      upToDate: Math.max(0, reminderRows.length - overdue - dueSoon),
      scheduled,
      followUp,
      rx,
    };
  }, [reminderRows, today]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reminderRows.filter((row) => {
      if (typeFilter !== 'all' && row.recordType !== typeFilter) return false;
      const state = getDueState(row.dueDate, today);
      if (dueFilter !== 'all' && state !== dueFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.patientName.toLowerCase().includes(q) ||
        row.species.toLowerCase().includes(q) ||
        row.ownerName.toLowerCase().includes(q) ||
        row.ownerMobile.includes(q) ||
        row.doctorName.toLowerCase().includes(q) ||
        row.clinicalNotes.toLowerCase().includes(q)
      );
    });
  }, [reminderRows, typeFilter, dueFilter, searchTerm, today]);

  const buildWhatsAppReminderUrl = (row: ConsultationReminderRow): string => {
    if (!shop) return 'https://wa.me/';
    const digits = (row.ownerMobile || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const typeLabel =
      row.recordType === 'scheduled' ? 'Consultation Appointment' : 'Consultation Follow-Up';
    const text = [
      `*${shop.shopName} — ${typeLabel} Reminder*`,
      `Owner: ${row.ownerName}`,
      `Patient: ${row.patientName} (${row.species})`,
      `Doctor: ${row.doctorName}`,
      row.clinicalNotes ? `Notes: ${row.clinicalNotes}` : '',
      `Due Date: *${row.dueDate}*${row.visitTime && row.recordType === 'scheduled' ? ` at ${row.visitTime}` : ''}`,
      `Please visit ${shop.shopName} or reply to reschedule your consultation.`,
    ]
      .filter(Boolean)
      .join('\n');
    return phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  if (!shop || !operator) return null;

  return (
    <div className="space-y-4">
      {/* Compact Consultation Reminder Summary Strip (matches Vaccination & Deworming tab) */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Reminders</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
            {dueCounts.total}
            <span className="ml-1.5 text-[11px] font-sans font-normal text-slate-500">
              ({dueCounts.scheduled} OPD · {dueCounts.followUp + dueCounts.rx} follow-up)
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Overdue</p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
              dueCounts.overdue > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {dueCounts.overdue}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Due Within 14 Days</p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
              dueCounts.dueSoon > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {dueCounts.dueSoon}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Up-to-Date</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
            {dueCounts.upToDate}
          </p>
        </div>
      </div>

      {/* Follow-Up Reminder Automation Strip */}
      <VetFollowUpRemindersBar
        shopId={shop.id}
        lang={lang}
        snapshot={followUpSnap}
        pendingSingleCalendarEvent={pendingSingleCalendarEvent}
        onClosePendingSingleCalendarEvent={onClosePendingSingleCalendarEvent}
        onNotify={onNotify}
        onOpenConsultationById={(cid) => {
          const match = consultations.find((c) => c.id === cid);
          if (match) onOpenClinicalCase(match);
        }}
      />

      {/* Unified Consultation Reminders Register (matches Vaccination & Deworming table) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {/* Segmented Due-State Filter */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all' as const, label: 'All', count: dueCounts.total },
                  { id: 'overdue' as const, label: 'Overdue', count: dueCounts.overdue },
                  { id: 'due_soon' as const, label: 'Due 14d', count: dueCounts.dueSoon },
                  { id: 'up_to_date' as const, label: 'Up-to-Date', count: dueCounts.upToDate },
                ] as const
              ).map((tab) => {
                const active = dueFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDueFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}{' '}
                    <span
                      className={`font-mono-num tabular-nums text-[11px] ${
                        tab.id === 'overdue' && tab.count > 0
                          ? 'text-rose-600'
                          : tab.id === 'due_soon' && tab.count > 0
                            ? 'text-amber-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 min-w-[190px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search case, patient, owner, doctor..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <select
              aria-label="Filter by consultation reminder type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | ReminderRecordType)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="all">All Types</option>
              <option value="scheduled">Scheduled Visits</option>
              <option value="follow_up">Follow-Ups</option>
              <option value="rx_follow_up">Rx Follow-Ups</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNewConsultation('video')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5 text-slate-600" />
              {lang === 'te' ? 'ఆన్‌లైన్ కాల్' : 'Schedule Online'}
            </button>
            <button
              type="button"
              onClick={() => onNewConsultation('in_clinic')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'te' ? 'కొత్త OPD' : 'Book Consultation'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-50/40">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <BellRing className="w-5 h-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              No consultation reminders found
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Book OPD visits, set follow-up dates in case sheets or prescriptions, and send WhatsApp reminders.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onNewConsultation('in_clinic')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                Book Consultation
              </button>
              <button
                type="button"
                onClick={() => onNewConsultation('video')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                Schedule Online
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Code &amp; Type</th>
                  <th className="py-2.5 px-3">Patient &amp; Owner</th>
                  <th className="py-2.5 px-3">Doctor &amp; Notes</th>
                  <th className="py-2.5 px-3">Visit &amp; Next Due</th>
                  <th className="py-2.5 px-3">Fee</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((row) => {
                  const dueState = getDueState(row.dueDate, today);
                  const isTodayDue = row.dueDate === today;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-num font-bold text-slate-900">{row.code}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {getRecordTypeLabel(row.recordType, lang)}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900">
                          {row.patientName} ·{' '}
                          <span className="text-slate-600 font-normal">{row.species}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {row.ownerName}
                          {row.ownerMobile ? ` · ${row.ownerMobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <p className="font-semibold text-slate-900">{row.doctorName}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {row.clinicalNotes || 'General consultation'}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="text-[11px] text-slate-600 font-mono-num flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          Visit: {row.visitDate}
                          {row.visitTime ? ` · ${row.visitTime}` : ''}
                        </p>
                        <p
                          className={`text-[11px] font-mono-num font-semibold mt-0.5 ${
                            dueState === 'overdue'
                              ? 'text-rose-700'
                              : dueState === 'due_soon'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          Due: {row.dueDate}{' '}
                          {dueState === 'overdue'
                            ? '· Overdue'
                            : isTodayDue
                              ? '· Today'
                              : dueState === 'due_soon'
                                ? '· Due Soon'
                                : '· Scheduled'}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {row.fee !== undefined ? (
                          <>
                            <p className="font-mono-num text-slate-900 font-semibold">
                              {formatCurrency(row.fee)}{' '}
                              <span
                                className={`text-[11px] font-sans font-semibold ${
                                  row.paymentStatus === 'paid'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                · {row.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                              </span>
                            </p>
                            {row.paymentMode && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                <span className={getPaymentModeTextClass(row.paymentMode)}>
                                  {row.paymentMode}
                                </span>
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-600">Rx Follow-Up</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {row.consultation && (
                            <button
                              type="button"
                              onClick={() => onOpenClinicalCase(row.consultation!)}
                              title="Open Case Sheet & Follow-Up"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3 text-slate-600" />
                              Follow-Up
                            </button>
                          )}
                          <a
                            href={buildWhatsAppReminderUrl(row)}
                            target="_blank"
                            rel="noreferrer"
                            title="Send WhatsApp Consultation Reminder"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                          >
                            <Share2 className="w-3 h-3" />
                            Remind
                          </a>
                          <div className="inline-flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() =>
                                onScheduleCalendarEvent({
                                  consultationId: row.consultation?.id || row.id,
                                  consultationCode: row.code,
                                  customerName: row.ownerName,
                                  customerMobile: row.ownerMobile,
                                  villageTown: row.consultation?.villageTown || row.prescription?.villageTown || '',
                                  animalCategory: row.species,
                                  animalDetails: row.patientName,
                                  doctorName: row.doctorName,
                                  diagnosis: row.clinicalNotes,
                                  treatmentPlan:
                                    row.consultation?.treatment ||
                                    row.consultation?.prescription ||
                                    row.prescription?.advice ||
                                    '',
                                  followUpDate: row.dueDate,
                                  reminderTime:
                                    row.visitTime || followUpSnap.prefs.defaultReminderTime,
                                  shopName: shop.shopName,
                                })
                              }
                              title="Add to Google Calendar"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
                            >
                              <CalendarCheck2 className="w-3.5 h-3.5" />
                            </button>
                            {row.consultation && (
                              <button
                                type="button"
                                onClick={() => onEditConsultation(row.consultation!)}
                                title="Edit Consultation"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {row.consultation && !row.prescription && (
                              <button
                                type="button"
                                onClick={() => onOpenRx(row.consultation!)}
                                title="Open Prescription"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                              >
                                <Stethoscope className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && row.consultation && (
                              <button
                                type="button"
                                onClick={() => onDeleteConsultation(row.consultation!)}
                                title="Delete Consultation"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
