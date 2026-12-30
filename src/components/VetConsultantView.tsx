import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Building2,
  Calculator,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  FlaskConical,
  HeartPulse,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Search,
  Share2,
  Stethoscope,
  Trash2,
  Tractor,
  Video,
  X,
} from 'lucide-react';
import type { PendingBillingPayload } from './BillingView';
import { useShop } from '../context/ShopContext';
import {
  deleteVetConsultation,
  saveVetConsultation,
  updateVetConsultationSession,
} from '../services/shopService';
import {
  ANIMAL_CATEGORIES,
  AnimalPatient,
  ClinicAdmission,
  ConsultationChannel,
  ConsultationMode,
  ConsultationStatus,
  Customer,
  Language,
  VetConsultation,
} from '../types';
import { formatCurrency, todayISO } from '../utils/calculations';
import {
  ANIMAL_SEX_OPTIONS,
  AlteredStatus,
  formatAnimalDetails,
  formatSexDisplay,
  getAlteredLabel,
  normalizeSexAndAltered,
  parseAnimalDetails,
} from '../utils/animalDetails';
import { getAnimalCategoryTextClass, getPaymentModeTextClass } from '../utils/categoryTheme';
import { t } from '../i18n/translations';
import {
  buildWhatsAppConsultationInviteUrl,
  buildWhatsAppPrescriptionUrl,
} from '../utils/whatsappConsultation';
import { OnlineConsultationRoomModal } from './OnlineConsultationRoomModal';
import { ClinicalCaseSheetBoxes } from './ClinicalCaseSheetBoxes';
import {
  ClinicalCaseSheetData,
  EMPTY_CLINICAL_CASE_SHEET,
  extractClinicalCaseSheet,
} from '../data/vetClinicalPresets';
import { PatientQuickActionPayload, VetClinicPatientsTab } from './VetClinicPatientsTab';
import { ClinicLabPrefill, VetClinicLabsTab } from './VetClinicLabsTab';
import { VetClinicIpdTab } from './VetClinicIpdTab';
import { VetDosageCalculatorPanel } from './VetDosageCalculatorPanel';
import { VetPrescriptionGeneratorTab } from './VetPrescriptionGeneratorTab';
import { useVetFollowUpReminders } from '../hooks/useVetFollowUpReminders';
import {
  deleteInternalAlertForConsultation,
  FollowUpReminderMode,
  FollowUpReminderPayload,
  scheduleFollowUpInGoogleCalendar,
  upsertInternalFollowUpAlert,
} from '../services/vetFollowUpReminderService';
import { VetFollowUpRemindersBar } from './VetFollowUpRemindersBar';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';

export type ClinicSectionTab = 'opd' | 'online' | 'farm_visit' | 'ipd' | 'patients';

export interface VetClinicPendingAction {
  type: 'new' | 'clinical' | 'edit' | 'rx';
  channel?: ConsultationChannel;
  consultation?: VetConsultation;
}

const CLINIC_SECTION_ORDER: ClinicSectionTab[] = [
  'opd',
  'online',
  'farm_visit',
  'ipd',
  'patients',
];
type OnlineChannelFilter = 'all' | 'video' | 'audio';

function extractWeightFromText(text: string, allowBareNumber = false): number | undefined {
  if (!text) return undefined;
  const structuredMatch = text.match(/Weight\s*:\s*(\d+(?:\.\d+)?)/i);
  if (structuredMatch) {
    const val = Number(structuredMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 5000) return val;
  }
  const unitMatch = text.match(/(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?)\b/i);
  if (unitMatch) {
    const val = Number(unitMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 5000) return val;
  }
  if (allowBareNumber) {
    const bareMatch = text.trim().match(/^(\d+(?:\.\d+)?)$/);
    if (bareMatch) {
      const val = Number(bareMatch[1]);
      if (Number.isFinite(val) && val > 0 && val <= 5000) return val;
    }
  }
  return undefined;
}

function nowTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDurationShort(secs: number): string {
  if (!secs || secs <= 0) return '—';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function channelLabel(channel: ConsultationChannel, lang: Language): string {
  switch (channel) {
    case 'in_clinic':
      return lang === 'te' ? 'ఆఫ్‌లైన్ · క్లినిక్ OPD' : 'Offline · In-Clinic';
    case 'farm_visit':
      return lang === 'te' ? 'హోమ్ / ఫామ్ విజిట్' : 'Home / Farm Visit';
    case 'audio':
      return lang === 'te' ? 'ఆన్‌లైన్ · ఆడియో కాల్' : 'Online · Audio Call';
    case 'video':
      return lang === 'te' ? 'ఆన్‌లైన్ · వీడియో కాల్' : 'Online · Video Call';
  }
}

function statusMeta(status: ConsultationStatus, lang: Language): { label: string; textClass: string } {
  switch (status) {
    case 'scheduled':
      return {
        label: lang === 'te' ? 'షెడ్యూల్ చేయబడింది' : 'Scheduled',
        textClass: 'text-sky-700 font-semibold',
      };
    case 'in_progress':
      return {
        label: lang === 'te' ? 'కొనసాగుతోంది' : 'In Progress',
        textClass: 'text-amber-700 font-semibold',
      };
    case 'completed':
      return {
        label: lang === 'te' ? 'పూర్తయింది' : 'Completed',
        textClass: 'text-emerald-700 font-semibold',
      };
    case 'cancelled':
      return {
        label: lang === 'te' ? 'రద్దు చేయబడింది' : 'Cancelled',
        textClass: 'text-rose-700 font-semibold',
      };
  }
}

interface VetConsultantViewProps {
  initialSection?: ClinicSectionTab | null;
  onConsumeInitialSection?: () => void;
  pendingAction?: VetClinicPendingAction | null;
  onConsumePendingAction?: () => void;
  onOpenDashboardVaccinations?: (patient: AnimalPatient) => void;
  onSendToBilling?: (payload: PendingBillingPayload) => void;
}

export function VetConsultantView({
  initialSection,
  onConsumeInitialSection,
  pendingAction,
  onConsumePendingAction,
  onOpenDashboardVaccinations,
  onSendToBilling,
}: VetConsultantViewProps = {}) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    customers,
    consultations,
    animalPatients,
    clinicLabReports,
    clinicAdmissions,
    vetPrescriptions,
  } = useShop();

  const prefersReducedMotion = useReducedMotion();
  const [clinicSection, setClinicSection] = useState<ClinicSectionTab>(initialSection || 'opd');
  const [careSubMode, setCareSubMode] = useState<'list' | 'lab' | 'rx'>('list');
  const [rxSourceLabel, setRxSourceLabel] = useState<string | null>(null);
  const [labSourceLabel, setLabSourceLabel] = useState<string | null>(null);
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);

  const switchClinicSection = (next: ClinicSectionTab, keepSubMode = false) => {
    if (!keepSubMode) {
      setCareSubMode('list');
      setRxSourceLabel(null);
      setLabSourceLabel(null);
    }
    setClinicSection((prev) => {
      if (prev === next) return prev;
      const prevIdx = CLINIC_SECTION_ORDER.indexOf(prev);
      const nextIdx = CLINIC_SECTION_ORDER.indexOf(next);
      setTabDirection(nextIdx >= prevIdx ? 1 : -1);
      return next;
    });
  };

  useEffect(() => {
    if (initialSection) {
      switchClinicSection(initialSection);
      onConsumeInitialSection?.();
    }
  }, [initialSection, onConsumeInitialSection]);
  const [prefillPatient, setPrefillPatient] = useState<AnimalPatient | null>(null);
  const [prefillConsultation, setPrefillConsultation] = useState<VetConsultation | null>(null);
  const [prefillAdmission, setPrefillAdmission] = useState<ClinicAdmission | null>(null);
  const [prefillLabOrder, setPrefillLabOrder] = useState<ClinicLabPrefill | null>(null);
  const [rxInitialSubView, setRxInitialSubView] = useState<'builder' | 'calculator' | 'history' | null>(null);
  const [showFormDosageHelper, setShowFormDosageHelper] = useState(false);
  const [showClinDosageHelper, setShowClinDosageHelper] = useState(false);
  const [onlineChannelFilter, setOnlineChannelFilter] = useState<OnlineChannelFilter>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ConsultationStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal states
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingItem, setEditingItem] = useState<VetConsultation | null>(null);
  const [liveCallConsultation, setLiveCallConsultation] = useState<VetConsultation | null>(null);
  const [clinicalEditItem, setClinicalEditItem] = useState<VetConsultation | null>(null);
  const [slipItem, setSlipItem] = useState<VetConsultation | null>(null);

  // Form states for creating / editing consultation
  const [channel, setChannel] = useState<ConsultationChannel>('in_clinic');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [villageTown, setVillageTown] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [animalCategory, setAnimalCategory] = useState(ANIMAL_CATEGORIES[0]);
  const [animalName, setAnimalName] = useState('');
  const [animalBreed, setAnimalBreed] = useState('');
  const [animalAge, setAnimalAge] = useState('');
  const [animalSex, setAnimalSex] = useState('');
  const [animalAltered, setAnimalAltered] = useState<AlteredStatus>('');
  const [animalWeight, setAnimalWeight] = useState('');
  const [animalCount, setAnimalCount] = useState('');
  const [animalTag, setAnimalTag] = useState('');
  const [animalNotes, setAnimalNotes] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [scheduledDate, setScheduledDate] = useState(todayISO());
  const [scheduledTime, setScheduledTime] = useState(nowTimeHHMM());
  const [formCaseSheet, setFormCaseSheet] = useState<ClinicalCaseSheetData>({
    ...EMPTY_CLINICAL_CASE_SHEET,
  });
  const [vitals, setVitals] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [consultationFee, setConsultationFee] = useState('200');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('paid');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [formStatus, setFormStatus] = useState<ConsultationStatus>('scheduled');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Clinical modal state (10-box structured case sheet completion)
  const [clinStatus, setClinStatus] = useState<ConsultationStatus>('completed');
  const [clinCaseSheet, setClinCaseSheet] = useState<ClinicalCaseSheetData>({
    ...EMPTY_CLINICAL_CASE_SHEET,
  });
  const [clinVitals, setClinVitals] = useState('');
  const [clinFollowUp, setClinFollowUp] = useState('');
  const [clinPayStatus, setClinPayStatus] = useState<'paid' | 'pending'>('paid');
  const [clinPayMode, setClinPayMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [clinSaving, setClinSaving] = useState(false);
  const [clinError, setClinError] = useState('');

  // Follow-up reminder automation state (Google Calendar or Internal Alert)
  const followUpSnap = useVetFollowUpReminders(shop?.id);
  const [reminderBanner, setReminderBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingSingleCalendarEvent, setPendingSingleCalendarEvent] =
    useState<FollowUpReminderPayload | null>(null);
  const [formScheduleReminder, setFormScheduleReminder] = useState(false);
  const [formReminderMode, setFormReminderMode] =
    useState<FollowUpReminderMode>('internal_alert');
  const [clinScheduleReminder, setClinScheduleReminder] = useState(false);
  const [clinReminderMode, setClinReminderMode] =
    useState<FollowUpReminderMode>('internal_alert');

  const notifyReminder = (kind: 'ok' | 'err', text: string) => {
    setReminderBanner({ kind, text });
    window.setTimeout(() => {
      setReminderBanner((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  const triggerFollowUpReminder = async (
    payload: FollowUpReminderPayload,
    mode: FollowUpReminderMode
  ) => {
    if (!shop || !payload.followUpDate) return;

    if (mode === 'internal_alert') {
      upsertInternalFollowUpAlert(shop.id, payload);
      notifyReminder(
        'ok',
        lang === 'te'
          ? `${payload.customerName} కోసం ${payload.followUpDate} న ఇంటర్నల్ ఫాలో-అప్ అలర్ట్ సెట్ అయింది.`
          : `Internal follow-up alert set for ${payload.customerName} on ${payload.followUpDate}.`
      );
      return;
    }

    // Google Calendar mode: auto-execute only when user already explicitly enabled Calendar auto-schedule and is connected
    if (
      followUpSnap.prefs.autoScheduleEnabled &&
      followUpSnap.prefs.mode === 'google_calendar' &&
      followUpSnap.isGoogleConnected
    ) {
      const res = await scheduleFollowUpInGoogleCalendar(shop.id, payload);
      if (res.ok) {
        notifyReminder(
          'ok',
          res.alreadyScheduled
            ? `Follow-up for ${payload.customerName} on ${payload.followUpDate} is already in Google Calendar.`
            : `Scheduled Google Calendar follow-up for ${payload.customerName} on ${payload.followUpDate}.`
        );
      } else if (res.needsAuth) {
        setPendingSingleCalendarEvent(payload);
        notifyReminder(
          'err',
          res.error || 'Sign in with Google to schedule this follow-up in Google Calendar.'
        );
      } else {
        notifyReminder('err', res.error || 'Unable to schedule Google Calendar follow-up.');
      }
      return;
    }

    // Otherwise present explicit confirmation dialog before mutating Google Calendar
    setPendingSingleCalendarEvent(payload);
  };

  const defaultDoctor = shop ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer';

  const stats = useMemo(() => {
    const today = todayISO();
    let offlineCount = 0;
    let inClinicCount = 0;
    let inClinicTodayCount = 0;
    let inClinicActiveCount = 0;
    let inClinicFeeCollected = 0;
    let farmVisitCount = 0;
    let farmVisitTodayCount = 0;
    let farmVisitActiveCount = 0;
    let farmVisitFeeCollected = 0;
    let audioCount = 0;
    let videoCount = 0;
    let feeCollected = 0;
    let onlineFeeCollected = 0;
    let scheduledCount = 0;
    let inProgressCount = 0;
    let onlineActiveCount = 0;
    let onlineLiveCount = 0;

    for (const c of consultations) {
      const isOnline =
        c.consultationMode === 'online' || c.channel === 'audio' || c.channel === 'video';
      const isToday = (c.scheduledDate || '').slice(0, 10) === today;
      const isPaid = c.paymentStatus === 'paid' && c.status !== 'cancelled';
      const isActive = c.status === 'scheduled' || c.status === 'in_progress';

      if (isOnline) {
        if (c.channel === 'audio') audioCount++;
        if (c.channel === 'video') videoCount++;
        if (isPaid) onlineFeeCollected += c.consultationFee || 0;
        if (isActive) onlineActiveCount++;
        if (c.status === 'in_progress') onlineLiveCount++;
      } else if (c.channel === 'farm_visit') {
        offlineCount++;
        farmVisitCount++;
        if (isToday) farmVisitTodayCount++;
        if (isActive) farmVisitActiveCount++;
        if (isPaid) farmVisitFeeCollected += c.consultationFee || 0;
      } else {
        offlineCount++;
        inClinicCount++;
        if (isToday) inClinicTodayCount++;
        if (isActive) inClinicActiveCount++;
        if (isPaid) inClinicFeeCollected += c.consultationFee || 0;
      }

      if (isPaid) feeCollected += c.consultationFee || 0;
      if (isActive) scheduledCount++;
      if (c.status === 'in_progress') inProgressCount++;
    }

    return {
      total: consultations.length,
      offlineCount,
      inClinicCount,
      inClinicTodayCount,
      inClinicActiveCount,
      inClinicFeeCollected,
      farmVisitCount,
      farmVisitTodayCount,
      farmVisitActiveCount,
      farmVisitFeeCollected,
      onlineCount: audioCount + videoCount,
      audioCount,
      videoCount,
      feeCollected,
      onlineFeeCollected,
      scheduledCount,
      inProgressCount,
      onlineActiveCount,
      onlineLiveCount,
    };
  }, [consultations]);

  const clinicSummary = useMemo(() => {
    const activePatients = animalPatients.filter((p) => p.status === 'active').length;
    const pendingLabs = clinicLabReports.filter((r) => r.status !== 'reported').length;
    const activeIpd = clinicAdmissions.filter(
      (a) => a.status === 'admitted' || a.status === 'in_surgery' || a.status === 'recovering'
    ).length;

    return {
      activePatients,
      pendingLabs,
      activeIpd,
    };
  }, [animalPatients, clinicLabReports, clinicAdmissions]);

  const handlePatientQuickAction = ({ patient, target }: PatientQuickActionPayload) => {
    if (target === 'consultations') {
      switchClinicSection('opd');
      setEditingItem(null);
      setChannel('in_clinic');
      setSelectedCustomerId(patient.customerId || '');
      setCustomerName(patient.ownerName);
      setCustomerMobile(patient.ownerMobile);
      setVillageTown(patient.villageTown);
      setFarmAddress('');
      const matchedCat =
        ANIMAL_CATEGORIES.find((cat) =>
          cat.toLowerCase().includes(patient.species.toLowerCase().split(' ')[0])
        ) || ANIMAL_CATEGORIES[0];
      setAnimalCategory(matchedCat);
      setAnimalName(patient.animalName || '');
      setAnimalBreed(patient.breed || '');
      setAnimalAge(patient.ageText || '');
      const normPatientSex = normalizeSexAndAltered(patient.sex);
      setAnimalSex(normPatientSex.sex === 'Mixed Flock' ? 'Mixed / Herd' : normPatientSex.sex);
      setAnimalAltered(normPatientSex.altered);
      setAnimalNotes(
        [
          patient.weightKg > 0 ? `${patient.weightKg} kg` : '',
          patient.tagOrMicrochip ? `Tag ${patient.tagOrMicrochip}` : '',
        ]
          .filter(Boolean)
          .join(', ')
      );
      setDoctorName(defaultDoctor);
      setScheduledDate(todayISO());
      setScheduledTime(nowTimeHHMM());
      const patientHistoryAutoFeed = [
        patient.chronicConditions ? `Chronic conditions: ${patient.chronicConditions}` : '',
        patient.allergies ? `Known allergies: ${patient.allergies}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      setFormCaseSheet({
        ...EMPTY_CLINICAL_CASE_SHEET,
        clinicalHistory: patientHistoryAutoFeed,
      });
      setVitals('');
      setFollowUpDate('');
      setConsultationFee('200');
      setPaymentStatus('paid');
      setPaymentMode('Cash');
      setFormStatus('scheduled');
      setFormError('');
      setShowFormModal(true);
      return;
    }
    setPrefillConsultation(null);
    setPrefillAdmission(null);
    setPrefillPatient(patient);
    if (target === 'dosage' || target === 'prescriptions') {
      setRxInitialSubView(target === 'dosage' ? 'calculator' : 'builder');
      setRxSourceLabel(`Patient · ${patient.animalName}`);
      setLabSourceLabel(null);
      setCareSubMode('rx');
      switchClinicSection('opd', true);
      return;
    }
    if (target === 'labs') {
      setPrefillLabOrder(null);
      setLabSourceLabel(`Patient · ${patient.animalName}`);
      setRxSourceLabel(null);
      setCareSubMode('lab');
      switchClinicSection('opd', true);
      return;
    }
    if (target === 'vaccinations') {
      onOpenDashboardVaccinations?.(patient);
      return;
    }
    switchClinicSection(target);
  };

  // Integrated Labs & Prescriptions handoff helpers for OPD, Online Consultation, Home/Farm Visit, and IPD
  const openLabFromConsultation = (item: VetConsultation) => {
    const parsed = parseAnimalDetails(item.animalDetails);
    const targetSection: ClinicSectionTab =
      item.consultationMode === 'online' || item.channel === 'audio' || item.channel === 'video'
        ? 'online'
        : item.channel === 'farm_visit'
          ? 'farm_visit'
          : 'opd';
    const sourceKind =
      targetSection === 'online'
        ? 'Online Consultation'
        : targetSection === 'farm_visit'
          ? 'Home/Farm Visit'
          : 'OPD';
    setPrefillPatient(null);
    setPrefillLabOrder({
      patientName: parsed.name || `${item.animalCategory} Patient`,
      species: item.animalCategory,
      customerId: item.customerId || undefined,
      ownerName: item.customerName,
      ownerMobile: item.customerMobile,
      doctorName: item.doctorName,
      suggestedSample: item.sampleCollection || undefined,
      sourceLabel: `${sourceKind} · ${item.consultationCode}`,
    });
    setLabSourceLabel(
      `${sourceKind} · ${item.consultationCode}${parsed.name ? ` · ${parsed.name}` : ''}`
    );
    setRxSourceLabel(null);
    setCareSubMode('lab');
    switchClinicSection(targetSection, true);
  };

  const openRxFromConsultation = (item: VetConsultation) => {
    const parsed = parseAnimalDetails(item.animalDetails);
    const targetSection: ClinicSectionTab =
      item.consultationMode === 'online' || item.channel === 'audio' || item.channel === 'video'
        ? 'online'
        : item.channel === 'farm_visit'
          ? 'farm_visit'
          : 'opd';
    const sectionTag =
      targetSection === 'online'
        ? 'Online'
        : targetSection === 'farm_visit'
          ? 'Home / Farm'
          : 'OPD';
    setPrefillPatient(null);
    setPrefillAdmission(null);
    setPrefillConsultation(item);
    setRxInitialSubView('builder');
    setRxSourceLabel(
      `${sectionTag} · ${item.consultationCode}${parsed.name ? ` · ${parsed.name}` : ''}`
    );
    setLabSourceLabel(null);
    setCareSubMode('rx');
    switchClinicSection(targetSection, true);
  };

  const openLabFromAdmission = (admission: ClinicAdmission) => {
    setPrefillPatient(null);
    setPrefillLabOrder({
      patientId: admission.patientId,
      patientName: admission.patientName,
      species: admission.species,
      customerId: admission.customerId,
      ownerName: admission.ownerName,
      ownerMobile: admission.ownerMobile,
      doctorName: admission.doctorName,
      sourceLabel: `IPD · ${admission.caseCode}`,
    });
    setLabSourceLabel(`IPD · ${admission.caseCode} · ${admission.patientName}`);
    setRxSourceLabel(null);
    setCareSubMode('lab');
    switchClinicSection('ipd', true);
  };

  const openRxFromAdmission = (admission: ClinicAdmission) => {
    setPrefillPatient(null);
    setPrefillConsultation(null);
    setPrefillAdmission(admission);
    setRxInitialSubView('builder');
    setRxSourceLabel(`IPD · ${admission.caseCode} · ${admission.patientName}`);
    setCareSubMode('rx');
    switchClinicSection('ipd', true);
  };

  const getConsultationLabCount = (item: VetConsultation): number => {
    const parsed = parseAnimalDetails(item.animalDetails);
    const pName = (parsed.name || '').trim().toLowerCase();
    const oName = (item.customerName || '').trim().toLowerCase();
    const code = (item.consultationCode || '').trim().toLowerCase();
    return clinicLabReports.filter((r) => {
      if (code && (r.vetRemarks || '').toLowerCase().includes(code)) return true;
      if (item.customerId && r.customerId && item.customerId === r.customerId) {
        return !pName || r.patientName.trim().toLowerCase() === pName;
      }
      return (
        oName.length > 0 &&
        r.ownerName.trim().toLowerCase() === oName &&
        (!pName || r.patientName.trim().toLowerCase() === pName)
      );
    }).length;
  };

  const getConsultationRxCount = (item: VetConsultation): number => {
    const parsed = parseAnimalDetails(item.animalDetails);
    const pName = (parsed.name || '').trim().toLowerCase();
    const oName = (item.customerName || '').trim().toLowerCase();
    return vetPrescriptions.filter((rx) => {
      if (rx.consultationId && rx.consultationId === item.id) return true;
      return (
        oName.length > 0 &&
        rx.ownerName.trim().toLowerCase() === oName &&
        (!pName || rx.patientName.trim().toLowerCase() === pName)
      );
    }).length;
  };

  const filteredConsultations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isOnlineTab = clinicSection === 'online';
    const isFarmVisitTab = clinicSection === 'farm_visit';
    return consultations.filter((c) => {
      const isOnline =
        c.consultationMode === 'online' || c.channel === 'audio' || c.channel === 'video';
      if (isOnlineTab) {
        if (!isOnline) return false;
        if (onlineChannelFilter === 'video' && c.channel !== 'video') return false;
        if (onlineChannelFilter === 'audio' && c.channel !== 'audio') return false;
      } else if (isFarmVisitTab) {
        if (isOnline || c.channel !== 'farm_visit') return false;
      } else {
        if (isOnline || c.channel === 'farm_visit') return false;
      }
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.consultationCode.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerMobile.toLowerCase().includes(q) ||
        c.villageTown.toLowerCase().includes(q) ||
        (c.farmAddress || '').toLowerCase().includes(q) ||
        c.animalCategory.toLowerCase().includes(q) ||
        c.animalDetails.toLowerCase().includes(q) ||
        c.doctorName.toLowerCase().includes(q) ||
        c.symptoms.toLowerCase().includes(q) ||
        (c.chiefComplaint || '').toLowerCase().includes(q) ||
        (c.tentativeDiagnosis || '').toLowerCase().includes(q) ||
        (c.confirmatoryDiagnosis || '').toLowerCase().includes(q) ||
        (c.diagnosis || '').toLowerCase().includes(q)
      );
    });
  }, [
    consultations,
    clinicSection,
    onlineChannelFilter,
    statusFilter,
    searchTerm,
  ]);

  const openNewModal = (presetChannel: ConsultationChannel = 'in_clinic') => {
    setEditingItem(null);
    setChannel(presetChannel);
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setVillageTown('');
    setFarmAddress('');
    setAnimalCategory(ANIMAL_CATEGORIES[0]);
    setAnimalName('');
    setAnimalBreed('');
    setAnimalAge('');
    setAnimalSex('');
    setAnimalAltered('');
    setAnimalWeight('');
    setAnimalCount('');
    setAnimalTag('');
    setAnimalNotes('');
    setDoctorName(defaultDoctor);
    setScheduledDate(todayISO());
    setScheduledTime(nowTimeHHMM());
    setFormCaseSheet({ ...EMPTY_CLINICAL_CASE_SHEET });
    setVitals('');
    setFollowUpDate('');
    setConsultationFee(
      presetChannel === 'farm_visit'
        ? '500'
        : presetChannel === 'video'
          ? '300'
          : presetChannel === 'audio'
            ? '150'
            : '200'
    );
    setPaymentStatus('paid');
    setPaymentMode(presetChannel === 'audio' || presetChannel === 'video' ? 'UPI' : 'Cash');
    setFormStatus('scheduled');
    setFormScheduleReminder(followUpSnap.prefs.autoScheduleEnabled);
    setFormReminderMode(followUpSnap.prefs.mode);
    setFormError('');
    setShowFormModal(true);
  };

  const openEditModal = (item: VetConsultation) => {
    setEditingItem(item);
    setChannel(item.channel);
    setSelectedCustomerId(item.customerId || '');
    setCustomerName(item.customerName);
    setCustomerMobile(item.customerMobile);
    setVillageTown(item.villageTown);
    setFarmAddress(item.farmAddress || '');
    setAnimalCategory(item.animalCategory);
    const parsedAnimal = parseAnimalDetails(item.animalDetails);
    setAnimalName(parsedAnimal.name);
    setAnimalBreed(parsedAnimal.breed);
    setAnimalAge(parsedAnimal.age);
    setAnimalSex(parsedAnimal.sex);
    setAnimalAltered(parsedAnimal.altered);
    setAnimalWeight(parsedAnimal.weight);
    setAnimalCount(parsedAnimal.count);
    setAnimalTag(parsedAnimal.tag);
    setAnimalNotes(parsedAnimal.notes);
    setDoctorName(item.doctorName);
    setScheduledDate(item.scheduledDate);
    setScheduledTime(item.scheduledTime);
    setFormCaseSheet(extractClinicalCaseSheet(item));
    setVitals(item.vitals || '');
    setFollowUpDate(item.followUpDate || '');
    setConsultationFee(String(item.consultationFee));
    setPaymentStatus(item.paymentStatus);
    setPaymentMode(item.paymentMode);
    setFormStatus(item.status);
    setFormScheduleReminder(followUpSnap.prefs.autoScheduleEnabled);
    setFormReminderMode(followUpSnap.prefs.mode);
    setFormError('');
    setShowFormModal(true);
  };

  const handleCustomerPick = (custId: string, customerObj?: Customer) => {
    setSelectedCustomerId(custId);
    const found = customerObj || customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerMobile(found.mobile);
      setVillageTown(found.villageTown);
      setFarmAddress(found.address || '');
      setAnimalCategory(found.animalCategory || ANIMAL_CATEGORIES[0]);
      const parsed = parseAnimalDetails(found.animalDetails);
      setAnimalName(parsed.name);
      setAnimalBreed(parsed.breed);
      setAnimalAge(parsed.age);
      setAnimalSex(parsed.sex);
      setAnimalAltered(parsed.altered);
      setAnimalWeight(parsed.weight);
      setAnimalCount(parsed.count);
      setAnimalTag(parsed.tag);
      setAnimalNotes(parsed.notes);
    } else if (!custId) {
      setCustomerName('');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent, launchCallImmediately = false) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!customerName.trim()) {
      setFormError(
        lang === 'te' ? 'కస్టమర్ పేరు నమోదు చేయండి.' : 'Please enter the customer name.'
      );
      return;
    }
    if (!doctorName.trim()) {
      setFormError(lang === 'te' ? 'డాక్టర్ పేరు నమోదు చేయండి.' : 'Please enter the doctor name.');
      return;
    }

    const mode: ConsultationMode = channel === 'audio' || channel === 'video' ? 'online' : 'offline';
    const effectiveDate = scheduledDate.trim().length >= 8 ? scheduledDate.trim() : todayISO();
    const effectiveTime = scheduledTime.trim().length >= 4 ? scheduledTime.trim() : nowTimeHHMM();
    const effectiveCategory = animalCategory.trim() || ANIMAL_CATEGORIES[0];
    const serializedAnimalDetails = formatAnimalDetails({
      name: animalName,
      breed: animalBreed,
      age: animalAge,
      sex: animalSex,
      altered: animalAltered,
      weight: animalWeight,
      count: animalCount,
      tag: animalTag,
      notes: animalNotes,
    });
    const syncedSymptoms = (formCaseSheet.symptoms.trim() || formCaseSheet.chiefComplaint.trim()).slice(0, 600);
    const syncedDiagnosis = (
      formCaseSheet.tentativeDiagnosis.trim() || formCaseSheet.confirmatoryDiagnosis.trim()
    ).slice(0, 600);
    const syncedPrescription = formCaseSheet.treatment.trim().slice(0, 1000);

    setSaving(true);
    setFormError('');
    try {
      const savedId = await saveVetConsultation(shop, operator, {
        id: editingItem?.id,
        consultationMode: mode,
        channel,
        status: launchCallImmediately ? 'in_progress' : formStatus,
        customerId: selectedCustomerId,
        customerName,
        customerMobile,
        villageTown,
        farmAddress,
        animalCategory: effectiveCategory,
        animalDetails: serializedAnimalDetails,
        doctorName,
        scheduledDate: effectiveDate,
        scheduledTime: effectiveTime,
        symptoms: syncedSymptoms,
        vitals,
        diagnosis: syncedDiagnosis,
        prescription: syncedPrescription,
        chiefComplaint: formCaseSheet.chiefComplaint,
        clinicalHistory: formCaseSheet.clinicalHistory,
        clinicalFindings: formCaseSheet.clinicalFindings,
        tentativeDiagnosis: formCaseSheet.tentativeDiagnosis,
        sampleCollection: formCaseSheet.sampleCollection,
        confirmatoryDiagnosis: formCaseSheet.confirmatoryDiagnosis,
        treatment: formCaseSheet.treatment,
        prognosis: formCaseSheet.prognosis,
        preventiveMeasures: formCaseSheet.preventiveMeasures,
        followUpDate,
        consultationFee: Number(consultationFee) || 0,
        paymentStatus,
        paymentMode,
        roomCode: editingItem?.roomCode,
        callDurationSeconds: editingItem?.callDurationSeconds || 0,
      });

      setShowFormModal(false);

      if (followUpDate && formScheduleReminder) {
        void triggerFollowUpReminder(
          {
            consultationId: savedId,
            consultationCode: editingItem?.consultationCode,
            customerName: customerName.trim(),
            customerMobile: customerMobile.trim(),
            villageTown: villageTown.trim(),
            animalCategory,
            animalDetails: serializedAnimalDetails,
            doctorName: doctorName.trim(),
            diagnosis: syncedDiagnosis,
            treatmentPlan: syncedPrescription,
            followUpDate,
            reminderTime: followUpSnap.prefs.defaultReminderTime,
            shopName: shop.shopName,
          },
          formReminderMode
        );
      }

      if (launchCallImmediately && mode === 'online') {
        const tempDoc: VetConsultation = {
          id: savedId,
          shopId: shop.id,
          ownerId: shop.ownerId,
          memberUids: shop.memberUids,
          consultationCode: editingItem?.consultationCode || 'LIVE-CALL',
          consultationMode: 'online',
          channel,
          status: 'in_progress',
          customerId: selectedCustomerId,
          customerName: customerName.trim(),
          customerMobile: customerMobile.trim(),
          villageTown: villageTown.trim(),
          farmAddress: farmAddress.trim(),
          animalCategory,
          animalDetails: serializedAnimalDetails,
          doctorName: doctorName.trim(),
          scheduledDate,
          scheduledTime,
          symptoms: syncedSymptoms,
          vitals: vitals.trim(),
          diagnosis: syncedDiagnosis,
          prescription: syncedPrescription,
          chiefComplaint: formCaseSheet.chiefComplaint.trim(),
          clinicalHistory: formCaseSheet.clinicalHistory.trim(),
          clinicalFindings: formCaseSheet.clinicalFindings.trim(),
          tentativeDiagnosis: formCaseSheet.tentativeDiagnosis.trim(),
          sampleCollection: formCaseSheet.sampleCollection.trim(),
          confirmatoryDiagnosis: formCaseSheet.confirmatoryDiagnosis.trim(),
          treatment: formCaseSheet.treatment.trim(),
          prognosis: formCaseSheet.prognosis.trim(),
          preventiveMeasures: formCaseSheet.preventiveMeasures.trim(),
          followUpDate,
          consultationFee: Number(consultationFee) || 0,
          paymentStatus,
          paymentMode,
          roomCode:
            editingItem?.roomCode ||
            `${channel === 'video' ? 'SKV-VID' : 'SKV-AUD'}-${Math.floor(100000 + Math.random() * 900000)}`,
          callDurationSeconds: editingItem?.callDurationSeconds || 0,
          createdBy: operator.id,
          createdByName: operator.name,
        };
        setLiveCallConsultation(tempDoc);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save consultation.');
    } finally {
      setSaving(false);
    }
  };

  const openClinicalModal = (item: VetConsultation) => {
    setClinicalEditItem(item);
    setClinStatus(item.status === 'scheduled' ? 'completed' : item.status);
    setClinCaseSheet(extractClinicalCaseSheet(item));
    setClinVitals(item.vitals || '');
    setClinFollowUp(item.followUpDate || '');
    setClinPayStatus(item.paymentStatus);
    setClinPayMode(item.paymentMode);
    setClinScheduleReminder(followUpSnap.prefs.autoScheduleEnabled);
    setClinReminderMode(followUpSnap.prefs.mode);
    setClinError('');
  };

  const handleSaveClinicalNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !clinicalEditItem) return;
    setClinSaving(true);
    setClinError('');
    const targetItem = clinicalEditItem;
    const savedDiagnosis = (
      clinCaseSheet.tentativeDiagnosis.trim() || clinCaseSheet.confirmatoryDiagnosis.trim()
    ).slice(0, 600);
    const savedPrescription = clinCaseSheet.treatment.trim().slice(0, 1000);
    try {
      await updateVetConsultationSession(shop, operator, targetItem, {
        status: clinStatus,
        symptoms: (clinCaseSheet.symptoms.trim() || clinCaseSheet.chiefComplaint.trim()).slice(0, 600),
        vitals: clinVitals,
        diagnosis: savedDiagnosis,
        prescription: savedPrescription,
        chiefComplaint: clinCaseSheet.chiefComplaint,
        clinicalHistory: clinCaseSheet.clinicalHistory,
        clinicalFindings: clinCaseSheet.clinicalFindings,
        tentativeDiagnosis: clinCaseSheet.tentativeDiagnosis,
        sampleCollection: clinCaseSheet.sampleCollection,
        confirmatoryDiagnosis: clinCaseSheet.confirmatoryDiagnosis,
        treatment: clinCaseSheet.treatment,
        prognosis: clinCaseSheet.prognosis,
        preventiveMeasures: clinCaseSheet.preventiveMeasures,
        followUpDate: clinFollowUp,
        paymentStatus: clinPayStatus,
        paymentMode: clinPayMode,
      });
      setClinicalEditItem(null);

      if (clinFollowUp && clinScheduleReminder) {
        void triggerFollowUpReminder(
          {
            consultationId: targetItem.id,
            consultationCode: targetItem.consultationCode,
            customerName: targetItem.customerName,
            customerMobile: targetItem.customerMobile,
            villageTown: targetItem.villageTown,
            animalCategory: targetItem.animalCategory,
            animalDetails: targetItem.animalDetails,
            doctorName: targetItem.doctorName,
            diagnosis: savedDiagnosis,
            treatmentPlan: savedPrescription,
            followUpDate: clinFollowUp,
            reminderTime: followUpSnap.prefs.defaultReminderTime,
            shopName: shop.shopName,
          },
          clinReminderMode
        );
      }
    } catch (err) {
      setClinError(err instanceof Error ? err.message : 'Failed to save clinical notes.');
    } finally {
      setClinSaving(false);
    }
  };

  const handleStartOnlineCall = async (item: VetConsultation) => {
    if (shop && operator && item.status === 'scheduled') {
      updateVetConsultationSession(shop, operator, item, { status: 'in_progress' }).catch(() => {});
    }
    setLiveCallConsultation(item);
  };

  const handleDelete = async (item: VetConsultation) => {
    if (!shop || !operator || !isAdmin) return;
    try {
      await deleteVetConsultation(shop, operator, item);
      deleteInternalAlertForConsultation(shop.id, item.id);
    } catch (err) {
      notifyReminder(
        'err',
        err instanceof Error ? err.message : 'Unable to delete consultation record.'
      );
    }
  };

  useEffect(() => {
    if (!pendingAction) return;
    if (pendingAction.type === 'new') {
      openNewModal(pendingAction.channel || 'in_clinic');
    } else if (pendingAction.type === 'clinical' && pendingAction.consultation) {
      openClinicalModal(pendingAction.consultation);
    } else if (pendingAction.type === 'edit' && pendingAction.consultation) {
      openEditModal(pendingAction.consultation);
    } else if (pendingAction.type === 'rx' && pendingAction.consultation) {
      openRxFromConsultation(pendingAction.consultation);
    }
    onConsumePendingAction?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAction]);

  const buildWhatsAppSlipUrl = (item: VetConsultation): string => {
    if (!shop) return 'https://wa.me/';
    return buildWhatsAppPrescriptionUrl(item, shop);
  };

  const buildWhatsAppCallInviteUrl = (item: VetConsultation): string => {
    if (!shop) return 'https://wa.me/';
    return buildWhatsAppConsultationInviteUrl({ consultation: item, shop, target: 'direct' });
  };

  const buildWhatsAppGroupInviteUrl = (item: VetConsultation): string => {
    if (!shop) return 'https://wa.me/';
    return buildWhatsAppConsultationInviteUrl({ consultation: item, shop, target: 'group' });
  };

  if (!shop || !operator) return null;

  type ClinicNavItem = {
    id: ClinicSectionTab;
    label: string;
    count: number;
    alertCount?: number;
    alertTone?: 'rose' | 'amber';
    icon: typeof Stethoscope;
  };

  const navGroups: { id: string; label: string; items: ClinicNavItem[] }[] = [
    {
      id: 'care',
      label: lang === 'te' ? 'చికిత్స' : 'Care',
      items: [
        {
          id: 'opd',
          label: lang === 'te' ? 'OPD చికిత్స' : 'OPD',
          count: stats.inClinicCount,
          icon: Stethoscope,
        },
        {
          id: 'online',
          label: lang === 'te' ? 'ఆన్‌లైన్ కన్సల్టేషన్' : 'Online Consultation',
          count: stats.onlineCount,
          alertCount: stats.onlineLiveCount > 0 ? stats.onlineLiveCount : undefined,
          alertTone: 'amber',
          icon: Video,
        },
        {
          id: 'farm_visit',
          label: lang === 'te' ? 'హోమ్ / ఫామ్ విజిట్' : 'Home / Farm Visit',
          count: stats.farmVisitCount,
          alertCount: stats.farmVisitActiveCount > 0 ? stats.farmVisitActiveCount : undefined,
          alertTone: 'amber',
          icon: Tractor,
        },
        {
          id: 'ipd',
          label: lang === 'te' ? 'IPD వార్డ్' : 'IPD',
          count: clinicSummary.activeIpd,
          icon: Activity,
        },
      ],
    },
    {
      id: 'clinical',
      label: lang === 'te' ? 'క్లినికల్' : 'Clinical',
      items: [
        {
          id: 'patients',
          label: lang === 'te' ? 'జంతువులు' : 'Patients',
          count: clinicSummary.activePatients,
          icon: HeartPulse,
        },
      ],
    },
  ];

  const careWorkspaceMeta =
    clinicSection === 'online'
      ? {
          listLabel: lang === 'te' ? 'ఆన్‌లైన్ కాల్స్' : 'Online Calls',
          shortLabel: lang === 'te' ? 'ఆన్‌లైన్ కన్సల్టేషన్' : 'Online Consultation',
          listCount: stats.onlineCount,
          icon: Video,
        }
      : clinicSection === 'farm_visit'
        ? {
            listLabel: lang === 'te' ? 'హోమ్ / ఫామ్ విజిట్లు' : 'Home / Farm Visits',
            shortLabel: lang === 'te' ? 'హోమ్ / ఫామ్ విజిట్' : 'Home / Farm Visit',
            listCount: stats.farmVisitCount,
            icon: Tractor,
          }
        : clinicSection === 'ipd'
          ? {
              listLabel: lang === 'te' ? 'IPD వార్డ్ & OT' : 'IPD Ward & OT',
              shortLabel: 'IPD',
              listCount: clinicAdmissions.length,
              icon: Activity,
            }
          : clinicSection === 'patients'
            ? {
                listLabel: lang === 'te' ? 'జంతువులు' : 'Patients',
                shortLabel: lang === 'te' ? 'జంతువులు' : 'Patients',
                listCount: clinicSummary.activePatients,
                icon: HeartPulse,
              }
            : {
                listLabel: lang === 'te' ? 'OPD విజిట్లు' : 'OPD Visits',
                shortLabel: 'OPD',
                listCount: stats.inClinicCount,
                icon: Stethoscope,
              };

  const isOnlineView = clinicSection === 'online';
  const isFarmVisitView = clinicSection === 'farm_visit';
  const hasConsultationFilters =
    (isOnlineView && onlineChannelFilter !== 'all') ||
    statusFilter !== 'all' ||
    searchTerm.trim().length > 0;

  return (
    <>
      <section
        aria-label={t(lang, 'vetConsultantTitle')}
        className="bg-white border border-slate-200 rounded-2xl overflow-x-clip print:border-none print:shadow-none print:rounded-none"
      >
        {/* Unified Header + Top-Right Stacked 3-Tab Card + Care Strip (matching Stock Inventory) */}
        <div className="px-4 sm:px-6 pt-4 pb-3.5 border-b border-slate-200 bg-white space-y-3.5 rounded-t-2xl print:hidden min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-baseline gap-x-2.5 gap-y-0.5 flex-wrap min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                {lang === 'te' ? 'వెట్ క్లినిక్' : 'Vet Clinic'}
              </h1>
              <span className="text-xs text-slate-500 font-mono-num tabular-nums">
                {stats.inClinicCount} {lang === 'te' ? 'OPD' : 'OPD'} · {clinicSummary.activePatients}{' '}
                {lang === 'te' ? 'రోగులు' : 'patients'} · {clinicLabReports.length}{' '}
                {lang === 'te' ? 'ల్యాబ్' : 'labs'}
              </span>
            </div>

            {/* Unified 3-Tab Top-Right Control: Patients, Lab, Rx & Dose (single-row on mobile and desktop) */}
            <div
              role="tablist"
              aria-label={lang === 'te' ? 'క్లినికల్ టూల్స్' : 'Patients, Lab and Rx'}
              className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
            >
              <button
                id="vet-clinic-tab-patients"
                type="button"
                role="tab"
                aria-selected={careSubMode === 'list' && clinicSection === 'patients'}
                aria-controls="vet-clinic-panel-patients"
                onClick={() => switchClinicSection('patients')}
                className={`h-9 sm:h-8 inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                  careSubMode === 'list' && clinicSection === 'patients'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HeartPulse
                  className={`w-3.5 h-3.5 shrink-0 ${
                    careSubMode === 'list' && clinicSection === 'patients'
                      ? 'text-slate-900'
                      : 'text-slate-500'
                  }`}
                />
                <span className="truncate">
                  {lang === 'te' ? 'జంతువులు' : 'Patients'}
                </span>
                <span className="font-mono-num tabular-nums text-[11px] whitespace-nowrap hidden sm:inline text-slate-400">
                  {clinicSummary.activePatients}
                </span>
              </button>

              <button
                id="vet-clinic-tab-lab"
                type="button"
                role="tab"
                aria-selected={careSubMode === 'lab'}
                onClick={() => {
                  setCareSubMode('lab');
                  setLabSourceLabel(null);
                }}
                className={`h-9 sm:h-8 inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                  careSubMode === 'lab'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FlaskConical
                  className={`w-3.5 h-3.5 shrink-0 ${
                    careSubMode === 'lab' ? 'text-slate-900' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{lang === 'te' ? 'ల్యాబ్' : 'Lab'}</span>
                <span
                  className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap hidden sm:inline ${
                    clinicSummary.pendingLabs > 0 ? 'text-amber-700 font-bold' : 'text-slate-400'
                  }`}
                >
                  {clinicLabReports.length}
                </span>
              </button>

              <button
                id="vet-clinic-tab-rx"
                type="button"
                role="tab"
                aria-selected={careSubMode === 'rx'}
                onClick={() => setCareSubMode('rx')}
                className={`h-9 sm:h-8 inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                  careSubMode === 'rx'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText
                  className={`w-3.5 h-3.5 shrink-0 ${
                    careSubMode === 'rx' ? 'text-slate-900' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">
                  {lang === 'te' ? 'Rx & డోస్' : 'Rx & Dose'}
                </span>
              </button>
            </div>
          </div>

          {/* Full-Width Equal-Span Care Strip: OPD, Online Consultation, Home / Farm Visit, IPD */}
          <div
            role="tablist"
            aria-label={lang === 'te' ? 'వెట్ క్లినిక్ విభాగాలు' : 'Vet clinic care sections'}
            className="w-full max-w-full flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto touch-pan-x snap-x snap-mandatory no-scrollbar"
          >
            {(navGroups[0]?.items || []).map((item) => {
              const Icon = item.icon;
              const active = careSubMode === 'list' && clinicSection === item.id;
              return (
                <button
                  key={item.id}
                  id={`vet-clinic-tab-${item.id}`}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`vet-clinic-panel-${item.id}`}
                  type="button"
                  onClick={() => switchClinicSection(item.id)}
                  className={`flex-none xl:flex-1 min-w-max shrink-0 snap-start min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  />
                  <span className="whitespace-nowrap">{item.label}</span>
                  <span
                    className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap shrink-0 ${
                      item.alertCount !== undefined && item.alertCount > 0 && item.alertTone === 'rose'
                        ? 'text-rose-600 font-bold'
                        : active
                          ? 'text-slate-500'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                  {item.alertCount !== undefined && item.alertCount > 0 && (
                    <span
                      className={`font-mono-num tabular-nums text-[11px] font-bold whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-amber-200'
                          : item.alertTone === 'rose'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      · {item.alertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Workspace Canvas */}
        <div className="p-4 sm:p-5 bg-slate-50/50 overflow-x-clip rounded-b-2xl print:p-0 print:bg-white">
          <AnimatePresence mode="wait" custom={tabDirection} initial={false}>
            <motion.div
              key={careSubMode === 'list' ? clinicSection : careSubMode}
              id={`vet-clinic-panel-${careSubMode === 'list' ? clinicSection : careSubMode}`}
              role="tabpanel"
              aria-labelledby={`vet-clinic-tab-${careSubMode === 'list' ? clinicSection : careSubMode}`}
              custom={tabDirection}
              initial={
                prefersReducedMotion
                  ? false
                  : { opacity: 0, x: tabDirection * 12 }
              }
              animate={{ opacity: 1, x: 0 }}
              exit={
                prefersReducedMotion
                  ? undefined
                  : { opacity: 0, x: tabDirection * -10 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
              }
              className="space-y-4"
            >
              {careSubMode === 'lab' && (
                <VetClinicLabsTab
                  preselectedPatient={prefillPatient}
                  prefillOrder={prefillLabOrder}
                  careContextLabel={careWorkspaceMeta.shortLabel}
                  sourceContextLabel={labSourceLabel}
                  onBackToCareList={
                    labSourceLabel
                      ? () => {
                          setCareSubMode('list');
                          setLabSourceLabel(null);
                        }
                      : undefined
                  }
                  onClearPreselected={() => {
                    setPrefillPatient(null);
                    setPrefillLabOrder(null);
                  }}
                />
              )}

              {careSubMode === 'rx' && (
                <VetPrescriptionGeneratorTab
                  preselectedPatient={prefillPatient}
                  preselectedConsultation={prefillConsultation}
                  preselectedAdmission={prefillAdmission}
                  initialSubView={rxInitialSubView}
                  careContextLabel={careWorkspaceMeta.shortLabel}
                  sourceContextLabel={rxSourceLabel}
                  onBackToCareList={
                    rxSourceLabel
                      ? () => {
                          setCareSubMode('list');
                          setRxSourceLabel(null);
                        }
                      : undefined
                  }
                  onConsumeInitialSubView={() => setRxInitialSubView(null)}
                  onClearPreselected={() => {
                    setPrefillPatient(null);
                    setPrefillConsultation(null);
                    setPrefillAdmission(null);
                  }}
                  onSendToBilling={onSendToBilling}
                />
              )}

              {clinicSection === 'patients' && careSubMode === 'list' && (
                <VetClinicPatientsTab onQuickAction={handlePatientQuickAction} />
              )}

              {clinicSection === 'ipd' && careSubMode === 'list' && (
                <VetClinicIpdTab
                  preselectedPatient={prefillPatient}
                  onClearPreselected={() => setPrefillPatient(null)}
                  onOrderLab={openLabFromAdmission}
                  onCreatePrescription={openRxFromAdmission}
                />
              )}

              {(clinicSection === 'opd' ||
                clinicSection === 'online' ||
                clinicSection === 'farm_visit') &&
                careSubMode === 'list' && (
                <>
                  {/* Follow-Up Reminder Feedback Banner */}
                  {reminderBanner && (
                    <div
                      className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                        reminderBanner.kind === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {reminderBanner.kind === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                        )}
                        {reminderBanner.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReminderBanner(null)}
                        className="cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Tailored 4-Column Summary Strip for OPD, Online Consultation & Home / Farm Visit */}
                  {isOnlineView ? (
                    <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'మొత్తం ఆన్‌లైన్' : 'Total Online Calls'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.onlineCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'వీడియో / ఆడియో' : 'Video / Audio'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.videoCount}{' '}
                          <span className="text-[11px] font-sans font-normal text-slate-500">
                            video · {stats.audioCount} audio
                          </span>
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'యాక్టివ్ / లైవ్' : 'Scheduled / Live'}
                        </p>
                        <p
                          className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
                            stats.onlineLiveCount > 0 ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {stats.onlineActiveCount}
                          {stats.onlineLiveCount > 0 && (
                            <span className="ml-1.5 text-[11px] font-sans font-semibold text-amber-700">
                              ({stats.onlineLiveCount} live)
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'ఆన్‌లైన్ ఫీజు' : 'Fees Collected'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
                          {formatCurrency(stats.onlineFeeCollected)}
                        </p>
                      </div>
                    </div>
                  ) : isFarmVisitView ? (
                    <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'మొత్తం హోమ్ / ఫామ్ విజిట్లు' : 'Total Home / Farm Visits'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.farmVisitCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'ఈరోజు షెడ్యూల్' : 'Scheduled Today'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.farmVisitTodayCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'యాక్టివ్ / రాబోయేవి' : 'Active / Upcoming'}
                        </p>
                        <p
                          className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
                            stats.farmVisitActiveCount > 0 ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {stats.farmVisitActiveCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'విజిట్ ఫీజు వసూలు' : 'Visit Fees Collected'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
                          {formatCurrency(stats.farmVisitFeeCollected)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'మొత్తం OPD' : 'Total OPD Visits'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.inClinicCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'ఈరోజు OPD' : "Today's OPD"}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.inClinicTodayCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'యాక్టివ్ కేసులు' : 'Active OPD Queue'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
                          {stats.inClinicActiveCount}
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-[11px] font-medium text-slate-500">
                          {lang === 'te' ? 'OPD ఫీజు' : 'OPD Fees Collected'}
                        </p>
                        <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
                          {formatCurrency(stats.inClinicFeeCollected)}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Treatment Follow-Up Auto-Reminder Bar with Contextual New Action */}
                  <VetFollowUpRemindersBar
                    shopId={shop.id}
                    lang={lang}
                    snapshot={followUpSnap}
                    pendingSingleCalendarEvent={pendingSingleCalendarEvent}
                    onClosePendingSingleCalendarEvent={() =>
                      setPendingSingleCalendarEvent(null)
                    }
                    onNotify={notifyReminder}
                    onOpenConsultationById={(cid) => {
                      const match = consultations.find((c) => c.id === cid);
                      if (match) openClinicalModal(match);
                    }}
                    primaryAction={
                      isOnlineView ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openNewModal('audio')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <Phone className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            <span>{lang === 'te' ? 'ఆడియో' : 'Audio'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openNewModal('video')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5 shrink-0" />
                            <span>{lang === 'te' ? 'వీడియో కాల్' : 'Video Call'}</span>
                          </button>
                        </>
                      ) : isFarmVisitView ? (
                        <button
                          type="button"
                          onClick={() => openNewModal('farm_visit')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          <Tractor className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'te' ? 'కొత్త విజిట్' : 'New Visit'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openNewModal('in_clinic')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'te' ? 'కొత్త OPD' : 'New OPD'}</span>
                        </button>
                      )
                    }
                  />

                  {/* Streamlined Consultation List Surface */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center gap-2">
                        {/* Clean Neutral Segmented Filter */}
                        {isOnlineView ? (
                          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 overflow-x-auto no-scrollbar max-w-full">
                            {(
                              [
                                {
                                  id: 'all' as OnlineChannelFilter,
                                  label: lang === 'te' ? 'అన్నీ' : 'All',
                                  count: stats.onlineCount,
                                },
                                {
                                  id: 'video' as OnlineChannelFilter,
                                  label: lang === 'te' ? 'వీడియో' : 'Video',
                                  count: stats.videoCount,
                                },
                                {
                                  id: 'audio' as OnlineChannelFilter,
                                  label: lang === 'te' ? 'ఆడియో' : 'Audio',
                                  count: stats.audioCount,
                                },
                              ] as const
                            ).map((tab) => {
                              const active = onlineChannelFilter === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => setOnlineChannelFilter(tab.id)}
                                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                    active
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {tab.label}{' '}
                                  <span
                                    className={`font-mono-num tabular-nums text-[11px] ${
                                      active ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                  >
                                    {tab.count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar max-w-full">
                            {(
                              [
                                { id: 'all' as const, label: lang === 'te' ? 'అన్నీ' : 'All' },
                                {
                                  id: 'scheduled' as const,
                                  label: lang === 'te' ? 'షెడ్యూల్' : 'Scheduled',
                                },
                                {
                                  id: 'in_progress' as const,
                                  label: lang === 'te' ? 'కొనసాగుతోంది' : 'In Progress',
                                },
                                {
                                  id: 'completed' as const,
                                  label: lang === 'te' ? 'పూర్తయింది' : 'Completed',
                                },
                              ] as const
                            ).map((tab) => {
                              const active = statusFilter === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => setStatusFilter(tab.id)}
                                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                    active
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="relative flex-1 min-w-[190px] max-w-xs">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder={
                              isFarmVisitView
                                ? lang === 'te'
                                  ? 'రైతు, గ్రామం, ఫామ్ చిరునామా, పశువు...'
                                  : 'Search owner, village, farm address, animal...'
                                : lang === 'te'
                                  ? 'రైతు, మొబైల్, పశువు, కోడ్...'
                                  : 'Search owner, animal, code...'
                            }
                            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                          />
                        </div>

                        {isOnlineView && (
                          <select
                            value={statusFilter}
                            onChange={(e) =>
                              setStatusFilter(e.target.value as 'all' | ConsultationStatus)
                            }
                            className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          >
                            <option value="all">{lang === 'te' ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
                            <option value="scheduled">{lang === 'te' ? 'షెడ్యూల్' : 'Scheduled'}</option>
                            <option value="in_progress">
                              {lang === 'te' ? 'కొనసాగుతోంది' : 'In Progress'}
                            </option>
                            <option value="completed">{lang === 'te' ? 'పూర్తయింది' : 'Completed'}</option>
                            <option value="cancelled">{lang === 'te' ? 'రద్దు' : 'Cancelled'}</option>
                          </select>
                        )}

                        {hasConsultationFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isOnlineView) setOnlineChannelFilter('all');
                              setStatusFilter('all');
                              setSearchTerm('');
                            }}
                            className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                          >
                            {lang === 'te' ? 'క్లియర్' : 'Reset'}
                          </button>
                        )}
                    </div>

                    {/* Consultation List / Empty State */}
                    {filteredConsultations.length === 0 ? (
                      <div className="py-12 px-4 text-center bg-slate-50/40">
                        <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
                          {isOnlineView ? (
                            <Video className="w-5 h-5" />
                          ) : isFarmVisitView ? (
                            <Tractor className="w-5 h-5" />
                          ) : (
                            <Stethoscope className="w-5 h-5" />
                          )}
                        </div>
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          {isOnlineView
                            ? lang === 'te'
                              ? 'ఆన్‌లైన్ కన్సల్టేషన్లు ఇంకా లేవు'
                              : 'No online consultations yet'
                            : isFarmVisitView
                              ? lang === 'te'
                                ? 'హోమ్ / ఫామ్ విజిట్లు ఇంకా నమోదు కాలేదు'
                                : 'No home or farm visits yet'
                              : lang === 'te'
                                ? 'OPD కన్సల్టేషన్లు ఇంకా నమోదు కాలేదు'
                                : 'No OPD consultations yet'}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                          {isOnlineView
                            ? lang === 'te'
                              ? 'ఆడియో లేదా వీడియో కన్సల్టేషన్ ప్రారంభించి ల్యాబ్ మరియు Rx జారీ చేయండి.'
                              : 'Start a live audio or video consultation, share the call link on WhatsApp, and issue labs or prescriptions.'
                            : isFarmVisitView
                              ? lang === 'te'
                                ? 'రైతు ఇంటి వద్ద లేదా ఫామ్ విజిట్ షెడ్యూల్ చేసి క్లినికల్ నోట్స్, ల్యాబ్ & Rx నమోదు చేయండి.'
                                : 'Schedule a doorstep home or farm visit with address details, clinical examination notes, lab orders, and digital prescriptions.'
                              : lang === 'te'
                                ? 'కొత్త క్లినిక్ OPD విజిట్ నమోదు చేయండి.'
                                : 'Log an in-clinic OPD visit with clinical examination notes, lab orders, and digital prescriptions.'}
                        </p>
                        {hasConsultationFilters && (
                          <div className="mt-4 flex justify-center">
                            <button
                              type="button"
                              onClick={() => {
                                if (isOnlineView) setOnlineChannelFilter('all');
                                setStatusFilter('all');
                                setSearchTerm('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                            >
                              {lang === 'te' ? 'ఫిల్టర్లు క్లియర్ చేయండి' : 'Reset Filters'}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              <th className="py-2.5 px-4">Patient &amp; Visit</th>
                              <th className="py-2.5 px-3">Owner</th>
                              <th className="py-2.5 px-3">Fee &amp; Doctor</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 px-4 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {filteredConsultations.map((item) => {
                              const st = statusMeta(item.status, lang);
                              const isAudio = item.channel === 'audio';
                              const isVideo = item.channel === 'video';
                              const isFarm = item.channel === 'farm_visit';
                              const parsed = parseAnimalDetails(item.animalDetails);
                              const signalment = [
                                parsed.breed,
                                parsed.age,
                                formatSexDisplay(parsed.sex, parsed.altered),
                              ]
                                .filter(Boolean)
                                .join(' · ');
                              const labCount = getConsultationLabCount(item);
                              const rxCount = getConsultationRxCount(item);

                              return (
                                <tr
                                  key={item.id}
                                  className="hover:bg-slate-50/80 transition-colors align-middle"
                                >
                                  {/* Patient & Visit */}
                                  <td className="py-3 px-4 max-w-[300px]">
                                    <div className="flex items-start gap-2.5">
                                      <span
                                        title={channelLabel(item.channel, lang)}
                                        className="mt-0.5 w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
                                      >
                                        {isVideo ? (
                                          <Video className="w-4 h-4" />
                                        ) : isAudio ? (
                                          <Phone className="w-4 h-4" />
                                        ) : isFarm ? (
                                          <Tractor className="w-4 h-4" />
                                        ) : (
                                          <Building2 className="w-4 h-4" />
                                        )}
                                      </span>
                                      <div className="min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => openClinicalModal(item)}
                                          className="text-left group cursor-pointer"
                                        >
                                          <p
                                            className={`font-semibold leading-snug group-hover:underline ${getAnimalCategoryTextClass(
                                              item.animalCategory
                                            )}`}
                                          >
                                            {parsed.name ? `${parsed.name} · ` : ''}
                                            {item.animalCategory}
                                          </p>
                                        </button>
                                        {(signalment || item.symptoms) && (
                                          <p className="text-[11px] text-slate-600 truncate mt-0.5">
                                            {signalment}
                                            {signalment && item.symptoms ? ' · ' : ''}
                                            {item.symptoms}
                                          </p>
                                        )}
                                        <p className="text-[11px] text-slate-600 font-mono-num mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                          <span className="text-slate-700 font-medium">
                                            {item.consultationCode}
                                          </span>
                                          <span>·</span>
                                          <span>
                                            {item.scheduledDate} {item.scheduledTime}
                                          </span>
                                          <span>·</span>
                                          <span className="font-sans text-slate-600">
                                            {channelLabel(item.channel, lang)}
                                          </span>
                                          {item.callDurationSeconds > 0 && (
                                            <>
                                              <span>·</span>
                                              <span className="text-slate-600">
                                                {formatDurationShort(item.callDurationSeconds)}
                                              </span>
                                            </>
                                          )}
                                        </p>
                                      </div>
                                    </div>
                                  </td>

                                  {/* Owner */}
                                  <td className="py-3 px-3">
                                    <p className="font-semibold text-slate-900">
                                      {item.customerName}
                                    </p>
                                    <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                                      {item.customerMobile || 'Walk-in'}
                                      {item.villageTown ? ` · ${item.villageTown}` : ''}
                                    </p>
                                    {item.farmAddress && isFarm && (
                                      <p className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1">
                                        <MapPin className="w-3 h-3 shrink-0 text-slate-500" />
                                        <span className="truncate max-w-[160px]">
                                          {item.farmAddress}
                                        </span>
                                      </p>
                                    )}
                                  </td>

                                  {/* Fee & Doctor */}
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <p className="font-mono-num font-semibold text-slate-900">
                                      {formatCurrency(item.consultationFee)}{' '}
                                      <span
                                        className={`text-[11px] font-sans font-semibold ${
                                          item.paymentStatus === 'paid'
                                            ? 'text-emerald-700'
                                            : 'text-amber-700'
                                        }`}
                                      >
                                        · {item.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                                      </span>
                                    </p>
                                    <p className="text-[11px] text-slate-600 mt-0.5">
                                      {item.doctorName} ·{' '}
                                      <span className={getPaymentModeTextClass(item.paymentMode)}>
                                        {item.paymentMode}
                                      </span>
                                    </p>
                                  </td>

                                  {/* Status & Follow-Up */}
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span className={st.textClass}>{st.label}</span>
                                    {item.followUpDate &&
                                      (() => {
                                        const calRec = followUpSnap.calendarRecords[item.id];
                                        const hasCalForDate =
                                          calRec && calRec.followUpDate === item.followUpDate;
                                        const internalRec = followUpSnap.internalAlerts.find(
                                          (a) =>
                                            a.consultationId === item.id &&
                                            a.followUpDate === item.followUpDate &&
                                            a.status === 'active'
                                        );
                                        return (
                                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono-num text-slate-600">
                                            <span>F/U {item.followUpDate}</span>
                                            {hasCalForDate ? (
                                              calRec.htmlLink ? (
                                                <a
                                                  href={calRec.htmlLink}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  title="Open in Google Calendar"
                                                  className="inline-flex items-center gap-0.5 font-sans font-semibold text-sky-700 hover:underline"
                                                >
                                                  <CalendarCheck2 className="w-3 h-3" />
                                                  <ExternalLink className="w-2.5 h-2.5" />
                                                </a>
                                              ) : (
                                                <CalendarCheck2
                                                  className="w-3 h-3 text-sky-700"
                                                  aria-label="In Calendar"
                                                />
                                              )
                                            ) : internalRec ? (
                                              <Bell
                                                className="w-3 h-3 text-slate-600"
                                                aria-label="Alert Active"
                                              />
                                            ) : (
                                              <button
                                                type="button"
                                                title={
                                                  followUpSnap.prefs.mode === 'google_calendar'
                                                    ? 'Add follow-up to Google Calendar'
                                                    : 'Set in-app follow-up alert'
                                                }
                                                onClick={() => {
                                                  if (!shop || !item.followUpDate) return;
                                                  const payload: FollowUpReminderPayload = {
                                                    consultationId: item.id,
                                                    consultationCode: item.consultationCode,
                                                    customerName: item.customerName,
                                                    customerMobile: item.customerMobile,
                                                    villageTown: item.villageTown,
                                                    animalCategory: item.animalCategory,
                                                    animalDetails: item.animalDetails,
                                                    doctorName: item.doctorName,
                                                    diagnosis:
                                                      item.tentativeDiagnosis || item.diagnosis,
                                                    treatmentPlan:
                                                      item.treatment || item.prescription,
                                                    followUpDate: item.followUpDate,
                                                    reminderTime:
                                                      followUpSnap.prefs.defaultReminderTime,
                                                    shopName: shop.shopName,
                                                  };
                                                  if (
                                                    followUpSnap.prefs.mode === 'google_calendar'
                                                  ) {
                                                    setPendingSingleCalendarEvent(payload);
                                                  } else {
                                                    upsertInternalFollowUpAlert(shop.id, payload);
                                                    notifyReminder(
                                                      'ok',
                                                      `Internal follow-up alert set for ${item.customerName} on ${item.followUpDate}.`
                                                    );
                                                  }
                                                }}
                                                className="inline-flex items-center gap-0.5 font-sans font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                                              >
                                                {followUpSnap.prefs.mode === 'google_calendar' ? (
                                                  <Calendar className="w-3 h-3" />
                                                ) : (
                                                  <Bell className="w-3 h-3" />
                                                )}
                                                <span>+Remind</span>
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })()}
                                  </td>

                                  {/* Direct Actions: Call (Online) + Notes + Lab + Rx + Secondary Icons */}
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      {(isAudio || isVideo) && item.status !== 'cancelled' && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartOnlineCall(item)}
                                          title={
                                            isVideo
                                              ? 'Start Live Video Consultation'
                                              : 'Start Live Audio Consultation'
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer"
                                        >
                                          {isVideo ? (
                                            <Video className="w-3 h-3" />
                                          ) : (
                                            <Phone className="w-3 h-3" />
                                          )}
                                          {lang === 'te' ? 'కాల్' : 'Join Call'}
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => openClinicalModal(item)}
                                        title="Clinical Notes & Case Sheet"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                                      >
                                        <ClipboardList className="w-3 h-3 text-slate-600" />
                                        {lang === 'te' ? 'నోట్స్' : 'Notes'}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => openLabFromConsultation(item)}
                                        title="Order Diagnostic Lab Test"
                                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                                      >
                                        <FlaskConical className="w-3 h-3 text-slate-500" />
                                        {lang === 'te' ? 'ల్యాబ్' : 'Lab'}
                                        {labCount > 0 && (
                                          <span className="font-mono-num text-[11px] text-slate-600">
                                            ({labCount})
                                          </span>
                                        )}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => openRxFromConsultation(item)}
                                        title="Write Digital Prescription (Rx)"
                                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50/70 hover:bg-teal-100/80 border border-teal-200 transition-colors cursor-pointer"
                                      >
                                        <FileText className="w-3 h-3 text-teal-700" />
                                        Rx
                                        {rxCount > 0 && (
                                          <span className="font-mono-num text-[11px] text-teal-700">
                                            ({rxCount})
                                          </span>
                                        )}
                                      </button>

                                      {/* Compact Secondary Icon Actions */}
                                      <div className="inline-flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-200">
                                        {item.status !== 'cancelled' && (
                                          <>
                                            {(isAudio || isVideo) &&
                                              item.status !== 'completed' && (
                                                <a
                                                  href={buildWhatsAppGroupInviteUrl(item)}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  title="Share live call link to WhatsApp Group"
                                                  className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                                                >
                                                  <Share2 className="w-3.5 h-3.5" />
                                                </a>
                                              )}
                                            <a
                                              href={
                                                (isAudio || isVideo) &&
                                                item.status !== 'completed'
                                                  ? buildWhatsAppCallInviteUrl(item)
                                                  : buildWhatsAppSlipUrl(item)
                                              }
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              title={
                                                (isAudio || isVideo) &&
                                                item.status !== 'completed'
                                                  ? 'Send live call invite on WhatsApp'
                                                  : 'Send Summary on WhatsApp'
                                              }
                                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                                            >
                                              <MessageCircle className="w-3.5 h-3.5" />
                                            </a>
                                          </>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => setSlipItem(item)}
                                          title="View / Print Case Slip"
                                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                        >
                                          <Printer className="w-3.5 h-3.5" />
                                        </button>

                                        {isAdmin && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => openEditModal(item)}
                                              title="Edit Consultation"
                                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                            >
                                              <Edit3 className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDelete(item)}
                                              title="Delete Consultation"
                                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </>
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
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Book / Edit Consultation Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="consultation-form-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-pink-50 text-pink-700 flex items-center justify-center">
                  <Stethoscope className="w-4 h-4" />
                </span>
                <div>
                  <h2
                    id="consultation-form-title"
                    className="font-display text-base font-bold text-slate-900"
                  >
                    {editingItem
                      ? `Edit Consultation · ${editingItem.consultationCode}`
                      : lang === 'te'
                        ? 'కన్సల్టేషన్లు'
                        : 'Consultations'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => handleFormSubmit(e, false)}
              className="p-5 space-y-4 max-h-[78vh] overflow-y-auto"
            >
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              {/* Consultation Channel Selector (Offline vs Online Audio/Video) */}
              <div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      {
                        id: 'in_clinic' as ConsultationChannel,
                        group: 'Offline',
                        title: 'In-Clinic OPD',
                        icon: Building2,
                        active: 'bg-emerald-600 text-white border-emerald-600',
                        idle: 'bg-emerald-50/60 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70',
                      },
                      {
                        id: 'farm_visit' as ConsultationChannel,
                        group: 'Doorstep',
                        title: 'Home / Farm Visit',
                        icon: Tractor,
                        active: 'bg-amber-600 text-white border-amber-600',
                        idle: 'bg-amber-50/60 text-amber-900 border-amber-200 hover:bg-amber-100/70',
                      },
                      {
                        id: 'audio' as ConsultationChannel,
                        group: 'Online',
                        title: 'Audio Consultant',
                        icon: Phone,
                        active: 'bg-sky-600 text-white border-sky-600',
                        idle: 'bg-sky-50/60 text-sky-900 border-sky-200 hover:bg-sky-100/70',
                      },
                      {
                        id: 'video' as ConsultationChannel,
                        group: 'Online',
                        title: 'Video Consultant',
                        icon: Video,
                        active: 'bg-violet-600 text-white border-violet-600',
                        idle: 'bg-violet-50/60 text-violet-900 border-violet-200 hover:bg-violet-100/70',
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = channel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setChannel(opt.id);
                          if (!editingItem) {
                            setConsultationFee(
                              opt.id === 'farm_visit'
                                ? '500'
                                : opt.id === 'video'
                                  ? '300'
                                  : opt.id === 'audio'
                                    ? '150'
                                    : '200'
                            );
                            if (opt.id === 'audio' || opt.id === 'video') {
                              setPaymentMode('UPI');
                            }
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isSelected ? opt.active : opt.idle
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <Icon className="w-4 h-4" />
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wider ${
                              isSelected ? 'text-white' : 'text-slate-600'
                            }`}
                          >
                            {opt.group}
                          </span>
                        </div>
                        <p className="text-xs font-bold leading-tight">{opt.title}</p>
                      </button>
                    );
                  })}
                </div>

                {(channel === 'audio' || channel === 'video') && (
                  <div className="mt-2.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                    <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <p>
                      {lang === 'te'
                        ? 'వాట్సాప్ కనెక్షన్: కస్టమర్ 10-అంకెల వాట్సాప్ మొబైల్ నంబర్ నమోదు చేసి "Save & Start Call" నొక్కండి. స్టూడియోలో నేరుగా వాట్సాప్ వీడియో/ఆడియో కాల్ & Rx పంపే ఆప్షన్ అందుబాటులో ఉంటుంది.'
                        : 'WhatsApp Connect: Enter the customer\'s 10-digit WhatsApp mobile number and click "Save & Start Call". Inside the studio, tap "Open WhatsApp" to start a WhatsApp Video/Audio call (or share a Google Meet link) while recording live clinical notes & Rx.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Customer (Select / New) + Consulting Veterinarian */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CustomerSelectOrNewField
                  customers={customers}
                  selectedCustomerId={selectedCustomerId}
                  customerName={customerName}
                  onSelectCustomer={handleCustomerPick}
                  onCustomerNameChange={setCustomerName}
                  initialMobile={customerMobile}
                  lang={lang}
                  resetKey={showFormModal ? editingItem?.id || 'new' : 'closed'}
                />

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Consulting Veterinarian *
                  </label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    maxLength={100}
                    placeholder="Dr. Subba Rao (BVSc & AH)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  />
                </div>
              </div>

              {/* Owner Contact Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    maxLength={16}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Village / Town
                  </label>
                  <input
                    type="text"
                    value={villageTown}
                    onChange={(e) => setVillageTown(e.target.value)}
                    maxLength={120}
                    placeholder="Village or Town"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  />
                </div>
              </div>

              {channel === 'farm_visit' && (
                <div>
                  <label className="block text-xs font-semibold text-amber-800 mb-1">
                    Farm Visit Location / Landmark
                  </label>
                  <input
                    type="text"
                    value={farmAddress}
                    onChange={(e) => setFarmAddress(e.target.value)}
                    maxLength={260}
                    placeholder="Dairy shed address, road landmark, or GPS directions"
                    className="w-full px-3 py-2 text-xs border border-amber-200 bg-amber-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              )}

              {/* Animal Signalment: Category + Separate Fields for Name of Animal, Breed, Age, Sex */}
              <div className="space-y-3 bg-slate-50/70 border border-slate-200 rounded-xl p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'జంతువు వర్గం *' : 'Animal Category *'}
                    </label>
                    <select
                      value={animalCategory}
                      onChange={(e) => setAnimalCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    >
                      {ANIMAL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'జంతువు పేరు' : 'Name of Animal'}
                    </label>
                    <input
                      type="text"
                      value={animalName}
                      onChange={(e) => setAnimalName(e.target.value)}
                      maxLength={60}
                      placeholder="e.g., Bruno, Lakshmi, Cow #4"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'జాతి (Breed)' : 'Breed'}
                    </label>
                    <input
                      type="text"
                      value={animalBreed}
                      onChange={(e) => setAnimalBreed(e.target.value)}
                      maxLength={60}
                      placeholder="e.g., Murrah, HF Cross, Labrador"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'వయస్సు (Age)' : 'Age'}
                    </label>
                    <input
                      type="text"
                      value={animalAge}
                      onChange={(e) => setAnimalAge(e.target.value)}
                      maxLength={30}
                      placeholder="e.g., 3 yrs / 8 mos"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'లింగం (Sex)' : 'Sex'}
                    </label>
                    <select
                      value={animalSex}
                      onChange={(e) => {
                        const nextSex = e.target.value;
                        setAnimalSex(nextSex);
                        setAnimalAltered(nextSex === 'Male' || nextSex === 'Female' ? 'No' : '');
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    >
                      <option value="">{lang === 'te' ? 'ఎంచుకోండి' : 'Select Sex'}</option>
                      {ANIMAL_SEX_OPTIONS.filter(Boolean).map((sx) => (
                        <option key={sx} value={sx}>
                          {sx}
                        </option>
                      ))}
                    </select>
                  </div>

                  {getAlteredLabel(animalSex) && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {getAlteredLabel(animalSex)}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['Yes', 'No'] as const).map((choice) => {
                          const active = (animalAltered || 'No') === choice;
                          return (
                            <button
                              key={choice}
                              type="button"
                              onClick={() => setAnimalAltered(choice)}
                              className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? choice === 'Yes'
                                    ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                                    : 'bg-slate-800 text-white border-slate-800 shadow-sm'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {choice}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'బరువు (Weight)' : 'Weight'}
                    </label>
                    <input
                      type="text"
                      value={animalWeight}
                      onChange={(e) => setAnimalWeight(e.target.value)}
                      maxLength={30}
                      placeholder="e.g., 420 kg"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'సంఖ్య (Count)' : 'Count'}
                    </label>
                    <input
                      type="text"
                      value={animalCount}
                      onChange={(e) => setAnimalCount(e.target.value)}
                      maxLength={30}
                      placeholder="e.g., 1, 10 herd"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'te' ? 'ట్యాగ్ నంబర్ (Tag)' : 'Tag'}
                    </label>
                    <input
                      type="text"
                      value={animalTag}
                      onChange={(e) => setAnimalTag(e.target.value)}
                      maxLength={40}
                      placeholder="e.g., #AP-108"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'te' ? 'అదనపు వివరాలు (ఐచ్ఛికం)' : 'Additional Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={animalNotes}
                    onChange={(e) => setAnimalNotes(e.target.value)}
                    maxLength={80}
                    placeholder="e.g., 3 months pregnant, lactation stage"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Time *</label>
                  <input
                    type="time"
                    required
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={consultationFee}
                    onChange={(e) => setConsultationFee(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fee Payment
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    <select
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                      className="px-1.5 py-2 text-[11px] border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="paid">Paid</option>
                      <option value="pending">Pending</option>
                    </select>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                      className="px-1.5 py-2 text-[11px] border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Credit">Credit</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Auto-Fed 10-Box Clinical Case Sheet */}
              <ClinicalCaseSheetBoxes
                value={formCaseSheet}
                onChange={setFormCaseSheet}
                animalCategory={animalCategory}
                vitals={vitals}
                onVitalsChange={setVitals}
              />

              {/* Collapsible Smart Dosage Calculator Helper inside Consultation Modal */}
              <div className="border border-teal-200 rounded-xl bg-teal-50/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowFormDosageHelper((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-teal-900 hover:bg-teal-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-teal-700" />
                    Dose Calculator &amp; Live Inventory Check (Insert Rx into Treatment)
                  </span>
                  {showFormDosageHelper ? (
                    <ChevronUp className="w-4 h-4 text-teal-700" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-teal-700" />
                  )}
                </button>
                {showFormDosageHelper && (
                  <div className="p-3 border-t border-teal-200 bg-white">
                    <VetDosageCalculatorPanel
                      compact
                      initialSpecies={animalCategory}
                      initialWeightKg={
                        extractWeightFromText(animalWeight, true) ?? extractWeightFromText(animalNotes)
                      }
                      onInsertRx={(rxLine) =>
                        setFormCaseSheet((prev) => ({
                          ...prev,
                          treatment: prev.treatment
                            ? `${prev.treatment}\n${rxLine}`.slice(0, 1200)
                            : rxLine.slice(0, 1200),
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {editingItem && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Consultation Status
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as ConsultationStatus)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="scheduled">Scheduled</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                )}
                <div className={editingItem ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Follow-Up Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              {followUpDate && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formScheduleReminder}
                      onChange={(e) => setFormScheduleReminder(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    Schedule follow-up reminder on save
                  </label>

                  {formScheduleReminder && (
                    <div className="inline-flex p-0.5 bg-white border border-slate-200 rounded-lg self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setFormReminderMode('google_calendar')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                          formReminderMode === 'google_calendar'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        Google Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormReminderMode('internal_alert')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                          formReminderMode === 'internal_alert'
                            ? 'bg-sky-700 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Bell className="w-3 h-3" />
                        Internal Alert
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {t(lang, 'cancel')}
                </button>

                {(channel === 'audio' || channel === 'video') && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => handleFormSubmit(e, true)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
                      channel === 'video'
                        ? 'bg-violet-600 hover:bg-violet-700'
                        : 'bg-sky-600 hover:bg-sky-700'
                    }`}
                  >
                    {channel === 'video' ? (
                      <Video className="w-3.5 h-3.5" />
                    ) : (
                      <Phone className="w-3.5 h-3.5" />
                    )}
                    {channel === 'video' ? 'Save & Start Video Call' : 'Save & Start Audio Call'}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {editingItem ? 'Update Consultation' : 'Save Consultation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clinical Notes / Prescription Update Modal (Offline & Online) */}
      {clinicalEditItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clinical-notes-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2
                  id="clinical-notes-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Clinical Examination Case Sheet &amp; Treatment
                </h2>
                <p className="text-xs text-slate-500">
                  {clinicalEditItem.consultationCode} · {clinicalEditItem.customerName} (
                  {clinicalEditItem.animalCategory})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClinicalEditItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClinicalNotes} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {clinError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {clinError}
                </div>
              )}
              <ClinicalCaseSheetBoxes
                value={clinCaseSheet}
                onChange={setClinCaseSheet}
                animalCategory={clinicalEditItem.animalCategory}
                vitals={clinVitals}
                onVitalsChange={setClinVitals}
              />

              {/* Collapsible Smart Dosage Calculator Helper inside Clinical Exam Modal */}
              <div className="border border-teal-200 rounded-xl bg-teal-50/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowClinDosageHelper((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-teal-900 hover:bg-teal-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-teal-700" />
                    Dose Calculator &amp; Live Inventory Check (Insert Rx into Treatment)
                  </span>
                  {showClinDosageHelper ? (
                    <ChevronUp className="w-4 h-4 text-teal-700" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-teal-700" />
                  )}
                </button>
                {showClinDosageHelper && (
                  <div className="p-3 border-t border-teal-200 bg-white">
                    <VetDosageCalculatorPanel
                      compact
                      initialSpecies={clinicalEditItem.animalCategory}
                      initialWeightKg={extractWeightFromText(clinicalEditItem.animalDetails)}
                      onInsertRx={(rxLine) =>
                        setClinCaseSheet((prev) => ({
                          ...prev,
                          treatment: prev.treatment
                            ? `${prev.treatment}\n${rxLine}`.slice(0, 1200)
                            : rxLine.slice(0, 1200),
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={clinStatus}
                    onChange={(e) => setClinStatus(e.target.value as ConsultationStatus)}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Follow-Up
                  </label>
                  <input
                    type="date"
                    value={clinFollowUp}
                    onChange={(e) => setClinFollowUp(e.target.value)}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Fee Status
                  </label>
                  <select
                    value={clinPayStatus}
                    onChange={(e) => setClinPayStatus(e.target.value as 'paid' | 'pending')}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mode
                  </label>
                  <select
                    value={clinPayMode}
                    onChange={(e) => setClinPayMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>

              {clinFollowUp && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clinScheduleReminder}
                      onChange={(e) => setClinScheduleReminder(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    Schedule follow-up reminder for {clinFollowUp}
                  </label>

                  {clinScheduleReminder && (
                    <div className="inline-flex p-0.5 bg-white border border-slate-200 rounded-lg self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setClinReminderMode('google_calendar')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                          clinReminderMode === 'google_calendar'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        Google Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => setClinReminderMode('internal_alert')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                          clinReminderMode === 'internal_alert'
                            ? 'bg-sky-700 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Bell className="w-3 h-3" />
                        Internal Alert
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = clinicalEditItem;
                      setClinicalEditItem(null);
                      openLabFromConsultation(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-slate-600" />
                    {lang === 'te' ? 'ల్యాబ్ ఆర్డర్' : 'Order Lab'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = clinicalEditItem;
                      setClinicalEditItem(null);
                      openRxFromConsultation(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-teal-700" />
                    {lang === 'te' ? 'ప్రిస్క్రిప్షన్ (Rx)' : 'Prescription (Rx)'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setClinicalEditItem(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={clinSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {clinSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Save Clinical Record
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Veterinary Consultation & Prescription Slip Modal */}
      {slipItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vet-slip-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between print:hidden">
              <h2 id="vet-slip-title" className="font-display text-sm font-bold text-slate-900">
                Veterinary Clinical Case Sheet &amp; Prescription Slip
              </h2>
              <div className="flex items-center gap-2">
                <a
                  href={buildWhatsAppSlipUrl(slipItem)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setSlipItem(null)}
                  className="p-1 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs text-slate-800 max-h-[82vh] overflow-y-auto print:max-h-none print:overflow-visible">
              <div className="border-b border-slate-200 pb-3 flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{shop.shopName}</h3>
                  <p className="text-slate-500">{shop.address}</p>
                  <p className="text-slate-500 font-mono-num">Ph: {shop.mobile}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono-num font-bold text-pink-700 text-sm">
                    {slipItem.consultationCode}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">
                    {channelLabel(slipItem.channel, 'en')}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    {slipItem.scheduledDate} · {slipItem.scheduledTime}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-600 font-semibold">
                    Customer
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">{slipItem.customerName}</p>
                  <p className="text-slate-600 font-mono-num">
                    {slipItem.customerMobile || '—'}
                    {slipItem.villageTown ? ` · ${slipItem.villageTown}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-600 font-semibold">
                    Patient / Animal
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">{slipItem.animalCategory}</p>
                  {(() => {
                    const parsed = parseAnimalDetails(slipItem.animalDetails);
                    const hasStructured =
                      parsed.name ||
                      parsed.breed ||
                      parsed.age ||
                      parsed.sex ||
                      parsed.weight ||
                      parsed.count ||
                      parsed.tag ||
                      parsed.notes;
                    if (!hasStructured) {
                      return <p className="text-slate-600">{slipItem.animalDetails || '—'}</p>;
                    }
                    return (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-700 mt-1">
                        <span>
                          <strong className="text-slate-500 font-medium">Name:</strong>{' '}
                          {parsed.name || '—'}
                        </span>
                        <span>
                          <strong className="text-slate-500 font-medium">Breed:</strong>{' '}
                          {parsed.breed || '—'}
                        </span>
                        <span>
                          <strong className="text-slate-500 font-medium">Age:</strong>{' '}
                          {parsed.age || '—'}
                        </span>
                        <span>
                          <strong className="text-slate-500 font-medium">Sex:</strong>{' '}
                          {parsed.sex || '—'}
                        </span>
                        {getAlteredLabel(parsed.sex) && (
                          <span>
                            <strong className="text-slate-500 font-medium">
                              {getAlteredLabel(parsed.sex)}:
                            </strong>{' '}
                            {parsed.altered || 'No'}
                          </span>
                        )}
                        {parsed.weight && (
                          <span>
                            <strong className="text-slate-500 font-medium">Weight:</strong>{' '}
                            {parsed.weight}
                          </span>
                        )}
                        {parsed.count && (
                          <span>
                            <strong className="text-slate-500 font-medium">Count:</strong>{' '}
                            {parsed.count}
                          </span>
                        )}
                        {parsed.tag && (
                          <span>
                            <strong className="text-slate-500 font-medium">Tag:</strong>{' '}
                            {parsed.tag}
                          </span>
                        )}
                        {parsed.notes && (
                          <span className="col-span-2">
                            <strong className="text-slate-500 font-medium">Notes:</strong>{' '}
                            {parsed.notes}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {(() => {
                const cs = extractClinicalCaseSheet(slipItem);
                return (
                  <div className="space-y-2.5">
                    {slipItem.vitals && (
                      <div className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/70">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">Vitals</p>
                        <p className="mt-0.5 text-slate-900">{slipItem.vitals}</p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">1. History</p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.clinicalHistory || '—'}
                        </p>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">2. Clinical Findings</p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.clinicalFindings || '—'}
                        </p>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">
                          3. Differential Diagnosis
                        </p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.confirmatoryDiagnosis || '—'}
                        </p>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">4. Tentative Diagnosis</p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.tentativeDiagnosis || '—'}
                        </p>
                      </div>
                      <div className="sm:col-span-2 border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">
                          5. Sample Collection
                        </p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.sampleCollection || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3">
                      <p className="text-[11px] font-bold text-emerald-900 uppercase">
                        6. Treatment (Rx — Prescribed Medicines &amp; Dosage)
                      </p>
                      <p className="mt-1 text-slate-900 whitespace-pre-wrap leading-relaxed">
                        {cs.treatment || 'No treatment recorded yet.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">7. Prognosis</p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.prognosis || '—'}
                        </p>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-2.5">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">
                          8. Owner Advice
                        </p>
                        <p className="mt-0.5 text-slate-900 whitespace-pre-wrap">
                          {cs.preventiveMeasures || '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px]">
                <div>
                  <p className="font-semibold text-slate-900">{slipItem.doctorName}</p>
                  {slipItem.followUpDate && (
                    <p className="text-slate-500 font-mono-num">
                      Follow-Up: {slipItem.followUpDate}
                    </p>
                  )}
                </div>
                <div className="text-right font-mono-num">
                  <p className="font-bold text-slate-900">
                    Consultation Fee: {formatCurrency(slipItem.consultationFee)}
                  </p>
                  <p className="text-slate-500">
                    {slipItem.paymentStatus.toUpperCase()} · {slipItem.paymentMode}
                    {slipItem.callDurationSeconds > 0
                      ? ` · Duration ${formatDurationShort(slipItem.callDurationSeconds)}`
                      : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Online Audio / Video Consultation Studio Modal */}
      {liveCallConsultation && (
        <OnlineConsultationRoomModal
          consultation={liveCallConsultation}
          shop={shop}
          lang={lang}
          onSaveSession={async (patch) => {
            await updateVetConsultationSession(shop, operator, liveCallConsultation, patch);
          }}
          onOrderLab={(c) => {
            setLiveCallConsultation(null);
            openLabFromConsultation(c);
          }}
          onCreateRx={(c) => {
            setLiveCallConsultation(null);
            openRxFromConsultation(c);
          }}
          onClose={() => setLiveCallConsultation(null)}
        />
      )}
    </>
  );
}
