import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calculator,
  Calendar,
  Download,
  FileText,
  FlaskConical,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Scale,
  Search,
  Stethoscope,
  Syringe,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { VaccinationReminderStickerModal } from './VaccinationReminderStickerModal';
import { useShop } from '../context/ShopContext';
import { deleteAnimalWeightLog, saveAnimalWeightLog } from '../services/clinicService';
import {
  AnimalPatient,
  AnimalWeightLog,
  ClinicAdmission,
  ClinicLabReport,
  ClinicVaccination,
  VetConsultation,
  VetPrescription,
} from '../types';
import { formatCurrency, todayISO } from '../utils/calculations';
import { formatSexDisplay } from '../utils/animalDetails';

export interface PatientHistoryTarget {
  id?: string;
  patientCode?: string;
  animalName: string;
  species: string;
  breed?: string;
  sex?: string;
  ageText?: string;
  weightKg?: number;
  tagOrMicrochip?: string;
  coatColor?: string;
  status?: 'active' | 'deceased' | 'archived';
  customerId?: string;
  ownerName: string;
  ownerMobile?: string;
  villageTown?: string;
  allergies?: string;
  chronicConditions?: string;
}

export type HistoryQuickActionTarget =
  | 'consultations'
  | 'prescriptions'
  | 'vaccinations'
  | 'labs'
  | 'ipd'
  | 'dosage';

export type HistoryTabId = 'all' | 'vaccinations' | 'treatments' | 'weights';
type DateRangeFilter = 'all' | '30d' | '180d' | '365d';
type VaccinationSubFilter = 'all' | 'vaccination' | 'deworming' | 'due';
type TreatmentSubFilter = 'all' | 'consultations' | 'prescriptions' | 'labs' | 'ipd';

interface AnimalPatientHistoryModalProps {
  target: PatientHistoryTarget;
  onClose: () => void;
  onQuickAction?: (target: HistoryQuickActionTarget) => void;
  initialTab?: HistoryTabId;
}

type TimelineItem =
  | { id: string; date: string; kind: 'vaccination'; record: ClinicVaccination }
  | { id: string; date: string; kind: 'deworming'; record: ClinicVaccination }
  | { id: string; date: string; kind: 'consultation'; record: VetConsultation }
  | { id: string; date: string; kind: 'prescription'; record: VetPrescription }
  | { id: string; date: string; kind: 'lab'; record: ClinicLabReport }
  | { id: string; date: string; kind: 'admission'; record: ClinicAdmission }
  | { id: string; date: string; kind: 'weight'; record: AnimalWeightLog };

function addDaysISO(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getDueState(
  nextDueDate: string,
  today: string
): 'overdue' | 'due_soon' | 'scheduled' | 'none' {
  if (!nextDueDate) return 'none';
  if (nextDueDate < today) return 'overdue';
  if (nextDueDate <= addDaysISO(today, 14)) return 'due_soon';
  return 'scheduled';
}

function getCutoffISO(range: DateRangeFilter, today: string): string {
  if (range === '30d') return addDaysISO(today, -30);
  if (range === '180d') return addDaysISO(today, -180);
  if (range === '365d') return addDaysISO(today, -365);
  return '';
}

function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function escapeCsvCell(value: unknown): string {
  const text = String(value ?? '').replace(/\r?\n/g, ' | ');
  if (/[",]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function patientToHistoryTarget(patient: AnimalPatient): PatientHistoryTarget {
  return {
    id: patient.id,
    patientCode: patient.patientCode,
    animalName: patient.animalName,
    species: patient.species,
    breed: patient.breed,
    sex: patient.sex,
    ageText: patient.ageText,
    weightKg: patient.weightKg,
    tagOrMicrochip: patient.tagOrMicrochip,
    coatColor: patient.coatColor,
    status: patient.status,
    customerId: patient.customerId,
    ownerName: patient.ownerName,
    ownerMobile: patient.ownerMobile,
    villageTown: patient.villageTown,
    allergies: patient.allergies,
    chronicConditions: patient.chronicConditions,
  };
}

export function AnimalPatientHistoryModal({
  target,
  onClose,
  onQuickAction,
  initialTab = 'all',
}: AnimalPatientHistoryModalProps) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    animalPatients,
    consultations,
    clinicVaccinations,
    clinicLabReports,
    clinicAdmissions,
    animalWeightLogs,
    vetPrescriptions,
  } = useShop();

  const [activeTab, setActiveTab] = useState<HistoryTabId>(initialTab);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [vacFilter, setVacFilter] = useState<VaccinationSubFilter>('all');
  const [txFilter, setTxFilter] = useState<TreatmentSubFilter>('all');

  // Inline weight logging state
  const today = todayISO();
  const [wtDate, setWtDate] = useState(today);
  const [wtKg, setWtKg] = useState('');
  const [wtBcs, setWtBcs] = useState('');
  const [wtNotes, setWtNotes] = useState('');
  const [wtSaving, setWtSaving] = useState(false);
  const [wtError, setWtError] = useState('');
  const [wtSuccess, setWtSuccess] = useState('');
  const [confirmDeleteWeightId, setConfirmDeleteWeightId] = useState<string | null>(null);
  const [deletingWeightId, setDeletingWeightId] = useState<string | null>(null);
  const [stickerModal, setStickerModal] = useState<{
    open: boolean;
    initialRecordId?: string;
  } | null>(null);

  const cutoffDate = useMemo(() => getCutoffISO(dateRange, today), [dateRange, today]);

  const linkedPatient = useMemo(() => {
    const normAnimal = target.animalName.trim().toLowerCase();
    const normOwner = target.ownerName.trim().toLowerCase();
    return (
      animalPatients.find((p) => {
        if (target.id && p.id === target.id) return true;
        const sameName = Boolean(normAnimal) && p.animalName.trim().toLowerCase() === normAnimal;
        const sameOwner =
          Boolean(target.customerId && p.customerId && p.customerId === target.customerId) ||
          (Boolean(normOwner) && p.ownerName.trim().toLowerCase() === normOwner);
        return sameName && sameOwner;
      }) || null
    );
  }, [animalPatients, target]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, target.id, target.animalName]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !stickerModal?.open) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, stickerModal?.open]);

  const rawRecords = useMemo(() => {
    const normAnimal = target.animalName.trim().toLowerCase();
    const normOwner = target.ownerName.trim().toLowerCase();
    const normTag = (target.tagOrMicrochip || '').trim().toLowerCase();

    const matchByPatientOrOwner = (
      patientId: string | undefined,
      patientName: string,
      custId: string | undefined,
      ownName: string
    ) => {
      if (target.id && patientId && patientId === target.id) return true;
      const sameName = Boolean(normAnimal) && patientName.trim().toLowerCase() === normAnimal;
      const sameOwner =
        Boolean(target.customerId && custId && custId === target.customerId) ||
        (Boolean(normOwner) && ownName.trim().toLowerCase() === normOwner);
      return sameName && sameOwner;
    };

    const vaccList = clinicVaccinations
      .filter((v) => matchByPatientOrOwner(v.patientId, v.patientName, v.customerId, v.ownerName))
      .sort((a, b) => (b.administeredDate || '').localeCompare(a.administeredDate || ''));

    const consultList = consultations
      .filter((c) => {
        const sameOwner =
          Boolean(target.customerId && c.customerId && c.customerId === target.customerId) ||
          (Boolean(normOwner) &&
            c.customerName.trim().toLowerCase() === normOwner &&
            (!c.customerMobile || !target.ownerMobile || c.customerMobile === target.ownerMobile));
        const details = (c.animalDetails || '').toLowerCase();
        const mentionsAnimal =
          (Boolean(normAnimal) && details.includes(normAnimal)) ||
          (Boolean(normTag) && details.includes(normTag));
        return sameOwner && (mentionsAnimal || !c.animalDetails);
      })
      .sort((a, b) =>
        `${b.scheduledDate || ''} ${b.scheduledTime || ''}`.localeCompare(
          `${a.scheduledDate || ''} ${a.scheduledTime || ''}`
        )
      );

    const rxList = vetPrescriptions
      .filter((rx) =>
        matchByPatientOrOwner(rx.patientId, rx.patientName, rx.customerId, rx.ownerName)
      )
      .sort((a, b) => (b.prescriptionDate || '').localeCompare(a.prescriptionDate || ''));

    const labList = clinicLabReports
      .filter((l) => matchByPatientOrOwner(l.patientId, l.patientName, l.customerId, l.ownerName))
      .sort((a, b) => (b.collectedDate || '').localeCompare(a.collectedDate || ''));

    const admissionList = clinicAdmissions
      .filter((a) => matchByPatientOrOwner(a.patientId, a.patientName, a.customerId, a.ownerName))
      .sort((a, b) => (b.admittedDate || '').localeCompare(a.admittedDate || ''));

    const weightList = animalWeightLogs
      .filter((w) => {
        const effectiveId = target.id || linkedPatient?.id;
        if (effectiveId && w.patientId && w.patientId === effectiveId) return true;
        return !w.patientId && Boolean(normAnimal) && w.patientName.trim().toLowerCase() === normAnimal;
      })
      .sort((a, b) => (b.recordedDate || '').localeCompare(a.recordedDate || ''));

    return {
      vaccinations: vaccList,
      consultations: consultList,
      prescriptions: rxList,
      labs: labList,
      admissions: admissionList,
      weights: weightList,
    };
  }, [
    target,
    linkedPatient,
    consultations,
    clinicVaccinations,
    clinicLabReports,
    clinicAdmissions,
    animalWeightLogs,
    vetPrescriptions,
  ]);

  const latestWeightKg =
    rawRecords.weights[0]?.weightKg ||
    linkedPatient?.weightKg ||
    target.weightKg ||
    0;

  const handleAddWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !linkedPatient) return;
    const numericWeight = Number(wtKg);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0 || numericWeight > 5000) {
      setWtError('Enter a valid weight between 0.05 and 5000 kg.');
      return;
    }
    const parsedBcs = wtBcs.trim() ? Number(wtBcs) : undefined;
    if (
      parsedBcs !== undefined &&
      (!Number.isFinite(parsedBcs) || parsedBcs < 1 || parsedBcs > 9)
    ) {
      setWtError('Body Condition Score (BCS) must be between 1 and 9.');
      return;
    }
    setWtSaving(true);
    setWtError('');
    setWtSuccess('');
    try {
      const latestDate = rawRecords.weights[0]?.recordedDate || '';
      const shouldSyncProfile = !latestDate || wtDate >= latestDate;
      await saveAnimalWeightLog(shop, operator, {
        patient: linkedPatient,
        recordedDate: wtDate || today,
        weightKg: numericWeight,
        bodyConditionScore: parsedBcs,
        notes: wtNotes,
        syncPatientWeight: shouldSyncProfile,
      });
      setWtKg('');
      setWtBcs('');
      setWtNotes('');
      setWtSuccess(`Saved ${numericWeight} kg for ${linkedPatient.animalName}.`);
    } catch (err) {
      setWtError(err instanceof Error ? err.message : 'Failed to save weight log.');
    } finally {
      setWtSaving(false);
    }
  };

  const handleDeleteWeight = async (log: AnimalWeightLog) => {
    if (!shop || !operator || !isAdmin) return;
    setDeletingWeightId(log.id);
    setWtError('');
    try {
      await deleteAnimalWeightLog(shop, operator, log);
      setConfirmDeleteWeightId(null);
    } catch (err) {
      setWtError(err instanceof Error ? err.message : 'Failed to delete weight log.');
    } finally {
      setDeletingWeightId(null);
    }
  };

  const weightDeltas = useMemo(() => {
    const map = new Map<string, number | null>();
    const asc = [...rawRecords.weights].sort((a, b) =>
      (a.recordedDate || '').localeCompare(b.recordedDate || '')
    );
    asc.forEach((entry, idx) => {
      if (idx === 0) {
        map.set(entry.id, null);
      } else {
        map.set(entry.id, Number((entry.weightKg - asc[idx - 1].weightKg).toFixed(2)));
      }
    });
    return map;
  }, [rawRecords.weights]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const inDateRange = (dateStr: string) => {
      if (!cutoffDate) return true;
      if (!dateStr) return false;
      return dateStr >= cutoffDate;
    };
    const matchesQuery = (...fields: Array<string | number | undefined | null>) => {
      if (!q) return true;
      return fields.some((f) =>
        String(f ?? '')
          .toLowerCase()
          .includes(q)
      );
    };

    const vaccinations = rawRecords.vaccinations.filter(
      (v) =>
        inDateRange(v.administeredDate) &&
        matchesQuery(
          v.recordCode,
          v.recordType,
          v.vaccineName,
          v.batchNumber,
          v.doseAndRoute,
          v.doctorName,
          v.notes,
          v.administeredDate,
          v.nextDueDate
        )
    );

    const consultationsList = rawRecords.consultations.filter(
      (c) =>
        inDateRange(c.scheduledDate) &&
        matchesQuery(
          c.consultationCode,
          c.channel,
          c.consultationMode,
          c.doctorName,
          c.chiefComplaint,
          c.clinicalHistory,
          c.symptoms,
          c.vitals,
          c.clinicalFindings,
          c.tentativeDiagnosis,
          c.confirmatoryDiagnosis,
          c.diagnosis,
          c.treatment,
          c.prescription,
          c.sampleCollection,
          c.prognosis,
          c.preventiveMeasures,
          c.scheduledDate
        )
    );

    const prescriptions = rawRecords.prescriptions.filter(
      (rx) =>
        inDateRange(rx.prescriptionDate) &&
        matchesQuery(
          rx.rxCode,
          rx.doctorName,
          rx.symptoms,
          rx.diagnosis,
          rx.advice,
          rx.templateName,
          rx.prescriptionDate,
          rx.items
            .map(
              (item) =>
                `${item.medicineName} ${item.genericOrBrand} ${item.dosage} ${item.route} ${item.instructions} ${item.withdrawalNote}`
            )
            .join(' ')
        )
    );

    const labs = rawRecords.labs.filter(
      (l) =>
        inDateRange(l.collectedDate) &&
        matchesQuery(
          l.reportCode,
          l.testCategory,
          l.testName,
          l.sampleType,
          l.resultFlag,
          l.findings,
          l.referenceRange,
          l.vetRemarks,
          l.doctorName,
          l.collectedDate,
          l.reportedDate
        )
    );

    const admissions = rawRecords.admissions.filter(
      (a) =>
        inDateRange(a.admittedDate) &&
        matchesQuery(
          a.caseCode,
          a.caseType,
          a.wardBed,
          a.procedureOrReason,
          a.anesthesiaProtocol,
          a.progressNotes,
          a.dischargeSummary,
          a.doctorName,
          a.status,
          a.admittedDate,
          a.dischargeDate
        )
    );

    const weights = rawRecords.weights.filter(
      (w) =>
        inDateRange(w.recordedDate) &&
        matchesQuery(w.recordedDate, w.weightKg, w.bodyConditionScore, w.notes, w.recordedByName)
    );

    const timeline: TimelineItem[] = [
      ...vaccinations.map((record): TimelineItem =>
        record.recordType === 'deworming'
          ? {
              id: `vac-${record.id}`,
              date: record.administeredDate || '',
              kind: 'deworming',
              record,
            }
          : {
              id: `vac-${record.id}`,
              date: record.administeredDate || '',
              kind: 'vaccination',
              record,
            }
      ),
      ...consultationsList.map((record) => ({
        id: `con-${record.id}`,
        date: record.scheduledDate || '',
        kind: 'consultation' as const,
        record,
      })),
      ...prescriptions.map((record) => ({
        id: `rx-${record.id}`,
        date: record.prescriptionDate || '',
        kind: 'prescription' as const,
        record,
      })),
      ...labs.map((record) => ({
        id: `lab-${record.id}`,
        date: record.collectedDate || '',
        kind: 'lab' as const,
        record,
      })),
      ...admissions.map((record) => ({
        id: `ipd-${record.id}`,
        date: record.admittedDate || '',
        kind: 'admission' as const,
        record,
      })),
      ...weights.map((record) => ({
        id: `wt-${record.id}`,
        date: record.recordedDate || '',
        kind: 'weight' as const,
        record,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return {
      vaccinations,
      consultations: consultationsList,
      prescriptions,
      labs,
      admissions,
      weights,
      timeline,
    };
  }, [rawRecords, searchTerm, cutoffDate]);

  const kpi = useMemo(() => {
    const overdueCount = rawRecords.vaccinations.filter(
      (v) => getDueState(v.nextDueDate, today) === 'overdue'
    ).length;
    const dueSoonCount = rawRecords.vaccinations.filter(
      (v) => getDueState(v.nextDueDate, today) === 'due_soon'
    ).length;
    const nextUpcoming = rawRecords.vaccinations
      .filter((v) => v.nextDueDate && v.nextDueDate >= today)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))[0];

    const totalAll =
      rawRecords.vaccinations.length +
      rawRecords.consultations.length +
      rawRecords.prescriptions.length +
      rawRecords.labs.length +
      rawRecords.admissions.length +
      rawRecords.weights.length;

    const totalTreatments =
      rawRecords.consultations.length +
      rawRecords.prescriptions.length +
      rawRecords.labs.length +
      rawRecords.admissions.length;

    return {
      totalAll,
      overdueCount,
      dueSoonCount,
      nextUpcomingDate: nextUpcoming?.nextDueDate || '',
      totalTreatments,
    };
  }, [rawRecords, today]);

  const visibleVaccinations = useMemo(() => {
    if (vacFilter === 'vaccination') {
      return filtered.vaccinations.filter((v) => v.recordType === 'vaccination');
    }
    if (vacFilter === 'deworming') {
      return filtered.vaccinations.filter((v) => v.recordType === 'deworming');
    }
    if (vacFilter === 'due') {
      return filtered.vaccinations.filter((v) => {
        const st = getDueState(v.nextDueDate, today);
        return st === 'overdue' || st === 'due_soon';
      });
    }
    return filtered.vaccinations;
  }, [filtered.vaccinations, vacFilter, today]);

  const visibleTreatments = useMemo(() => {
    return filtered.timeline.filter((item) => {
      if (txFilter === 'all') {
        return (
          item.kind === 'consultation' ||
          item.kind === 'prescription' ||
          item.kind === 'lab' ||
          item.kind === 'admission'
        );
      }
      if (txFilter === 'consultations') return item.kind === 'consultation';
      if (txFilter === 'prescriptions') return item.kind === 'prescription';
      if (txFilter === 'labs') return item.kind === 'lab';
      if (txFilter === 'ipd') return item.kind === 'admission';
      return false;
    });
  }, [filtered.timeline, txFilter]);

  const cleanPhone = (target.ownerMobile || '').replace(/\D/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const whatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(
        `Hello ${target.ownerName}, sharing medical history update for ${target.animalName} (${target.species}) from ${shop?.shopName || 'our clinic'}.`
      )}`
    : '';

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Category',
      'Code',
      'Title / Vaccine / Diagnosis',
      'Details / Medicines / Findings',
      'Next Due / Follow-Up',
      'Doctor / Recorded By',
      'Fee',
      'Payment Status',
    ];

    const rows: string[][] = [];
    for (const item of filtered.timeline) {
      if (item.kind === 'vaccination' || item.kind === 'deworming') {
        const v = item.record;
        rows.push([
          v.administeredDate,
          v.recordType === 'deworming' ? 'Deworming' : 'Vaccination',
          v.recordCode,
          v.vaccineName,
          [
            v.doseAndRoute ? `Dose: ${v.doseAndRoute}` : '',
            v.batchNumber ? `Batch: ${v.batchNumber}` : '',
            v.notes,
          ]
            .filter(Boolean)
            .join('; '),
          v.nextDueDate || '',
          v.doctorName,
          String(v.fee ?? 0),
          `${v.paymentStatus} (${v.paymentMode})`,
        ]);
      } else if (item.kind === 'consultation') {
        const c = item.record;
        rows.push([
          c.scheduledDate,
          `Consultation (${formatLabel(c.channel)})`,
          c.consultationCode,
          c.confirmatoryDiagnosis || c.diagnosis || c.tentativeDiagnosis || c.chiefComplaint || 'Visit',
          [
            c.symptoms ? `Symptoms: ${c.symptoms}` : '',
            c.vitals ? `Vitals: ${c.vitals}` : '',
            c.clinicalFindings ? `Findings: ${c.clinicalFindings}` : '',
            c.treatment ? `Treatment: ${c.treatment}` : '',
            c.prescription ? `Rx: ${c.prescription}` : '',
          ]
            .filter(Boolean)
            .join('; '),
          c.followUpDate || '',
          c.doctorName,
          String(c.consultationFee ?? 0),
          `${c.paymentStatus} (${c.paymentMode})`,
        ]);
      } else if (item.kind === 'prescription') {
        const rx = item.record;
        const medsSummary = rx.items
          .map((m) =>
            [
              m.medicineName,
              m.dosage,
              m.route,
              m.frequency,
              m.duration,
              m.withdrawalNote ? `Withdrawal: ${m.withdrawalNote}` : '',
            ]
              .filter(Boolean)
              .join(' ')
          )
          .join(' | ');
        rows.push([
          rx.prescriptionDate,
          `Prescription (${formatLabel(rx.status)})`,
          rx.rxCode,
          rx.diagnosis || 'Digital Prescription',
          [medsSummary, rx.advice ? `Advice: ${rx.advice}` : ''].filter(Boolean).join('; '),
          rx.followUpDate || '',
          rx.doctorName,
          '',
          '',
        ]);
      } else if (item.kind === 'lab') {
        const l = item.record;
        rows.push([
          l.collectedDate,
          `Lab Report (${l.testCategory})`,
          l.reportCode,
          `${l.testName} [${l.status === 'reported' ? l.resultFlag.toUpperCase() : formatLabel(l.status)}]`,
          [
            l.sampleType ? `Sample: ${l.sampleType}` : '',
            l.findings ? `Findings: ${l.findings}` : '',
            l.referenceRange ? `Ref: ${l.referenceRange}` : '',
            l.vetRemarks ? `Remarks: ${l.vetRemarks}` : '',
          ]
            .filter(Boolean)
            .join('; '),
          l.reportedDate || '',
          l.doctorName,
          String(l.fee ?? 0),
          `${l.paymentStatus} (${l.paymentMode})`,
        ]);
      } else if (item.kind === 'admission') {
        const a = item.record;
        rows.push([
          a.admittedDate,
          `IPD / ${formatLabel(a.caseType)} (${formatLabel(a.status)})`,
          a.caseCode,
          a.procedureOrReason,
          [
            a.wardBed ? `Ward/Bed: ${a.wardBed}` : '',
            a.anesthesiaProtocol ? `Anesthesia: ${a.anesthesiaProtocol}` : '',
            a.progressNotes ? `Progress: ${a.progressNotes}` : '',
            a.dischargeSummary ? `Discharge: ${a.dischargeSummary}` : '',
          ]
            .filter(Boolean)
            .join('; '),
          a.dischargeDate || '',
          a.doctorName,
          String(a.totalFee ?? 0),
          `${a.paymentStatus} (${a.paymentMode})`,
        ]);
      } else if (item.kind === 'weight') {
        const w = item.record;
        rows.push([
          w.recordedDate,
          'Weight Log',
          '',
          `${w.weightKg} kg`,
          [
            w.bodyConditionScore ? `BCS: ${w.bodyConditionScore}/9` : '',
            w.notes,
          ]
            .filter(Boolean)
            .join('; '),
          '',
          w.recordedByName,
          '',
          '',
        ]);
      }
    }

    const csvContent = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = target.animalName.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'patient';
    link.href = url;
    link.download = `${safeName}_medical_history_${today}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderVaccinationCard = (v: ClinicVaccination) => {
    const dueState = getDueState(v.nextDueDate, today);
    const isDeworm = v.recordType === 'deworming';

    return (
      <div
        key={`vac-card-${v.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-4 bg-white space-y-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                isDeworm ? 'bg-teal-50 text-teal-700' : 'bg-sky-50 text-sky-700'
              }`}
            >
              <Syringe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">{v.vaccineName}</h4>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                    isDeworm
                      ? 'bg-teal-50 text-teal-800 border-teal-200'
                      : 'bg-sky-50 text-sky-800 border-sky-200'
                  }`}
                >
                  {isDeworm ? 'Deworming' : 'Vaccination'}
                </span>
              </div>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                {v.recordCode}
                {v.doseAndRoute ? ` · ${v.doseAndRoute}` : ''}
                {v.batchNumber ? ` · Batch ${v.batchNumber}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-mono-num font-semibold text-slate-900 flex items-center justify-end gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              Given: {v.administeredDate || '—'}
            </p>
            {v.nextDueDate ? (
              <p
                className={`text-[11px] font-mono-num font-semibold mt-0.5 ${
                  dueState === 'overdue'
                    ? 'text-rose-700'
                    : dueState === 'due_soon'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                Next Due: {v.nextDueDate}
                {dueState === 'overdue'
                  ? ' · Overdue'
                  : dueState === 'due_soon'
                    ? ' · Due Soon'
                    : ' · Scheduled'}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 mt-0.5">No booster date</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              Doctor: <strong className="text-slate-800 font-semibold">{v.doctorName || '—'}</strong>
            </span>
            <span className="font-mono-num">
              Fee: <strong className="text-slate-800 font-semibold">{formatCurrency(v.fee || 0)}</strong>{' '}
              <span className={v.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
                ({v.paymentStatus === 'paid' ? 'Paid' : 'Pending'} · {v.paymentMode})
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStickerModal({ open: true, initialRecordId: v.id })}
            className="no-print inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title={
              lang === 'te'
                ? 'వ్యాక్సినేషన్ రిమైండర్ స్టికర్ ప్రింట్'
                : 'Print adhesive vaccination reminder sticker'
            }
          >
            <Tag className="w-3 h-3" />
            {lang === 'te' ? 'స్టికర్' : 'Sticker'}
          </button>
        </div>

        {v.notes && (
          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 whitespace-pre-wrap">
            {v.notes}
          </p>
        )}
      </div>
    );
  };

  const renderConsultationCard = (c: VetConsultation) => {
    const statusClass =
      c.status === 'completed'
        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
        : c.status === 'cancelled'
          ? 'text-rose-800 bg-rose-50 border-rose-200'
          : 'text-amber-800 bg-amber-50 border-amber-200';

    const detailRows = [
      { label: 'Chief Complaint', value: c.chiefComplaint },
      { label: 'Clinical History', value: c.clinicalHistory },
      { label: 'Symptoms', value: c.symptoms },
      { label: 'Vitals', value: c.vitals },
      { label: 'Clinical Findings', value: c.clinicalFindings },
      { label: 'Tentative Diagnosis', value: c.tentativeDiagnosis },
      { label: 'Sample Collection', value: c.sampleCollection },
      { label: 'Confirmatory Diagnosis', value: c.confirmatoryDiagnosis },
      { label: 'Diagnosis', value: c.diagnosis },
      { label: 'Treatment', value: c.treatment },
      { label: 'Prescription / Advice', value: c.prescription },
      { label: 'Prognosis', value: c.prognosis },
      { label: 'Preventive Measures', value: c.preventiveMeasures },
    ].filter((r) => r.value && r.value.trim());

    return (
      <div
        key={`con-card-${c.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-4 bg-white space-y-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  {c.confirmatoryDiagnosis || c.diagnosis || c.tentativeDiagnosis || 'Clinical Consultation'}
                </h4>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusClass}`}>
                  {formatLabel(c.status)}
                </span>
              </div>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                {c.consultationCode} · {formatLabel(c.channel)} ({formatLabel(c.consultationMode)})
                {c.animalDetails ? ` · ${c.animalDetails}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-mono-num font-semibold text-slate-900">
              {c.scheduledDate}
              {c.scheduledTime ? ` · ${c.scheduledTime}` : ''}
            </p>
            {c.followUpDate && (
              <p className="text-[11px] font-mono-num text-sky-700 font-semibold mt-0.5">
                Follow-up: {c.followUpDate}
              </p>
            )}
          </div>
        </div>

        {detailRows.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            {detailRows.map((row) => (
              <div key={row.label} className="bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-slate-500">{row.label}</p>
                <p className="text-xs text-slate-800 whitespace-pre-wrap mt-0.5">{row.value}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
          <span>
            Doctor: <strong className="text-slate-800 font-semibold">{c.doctorName || '—'}</strong>
          </span>
          <span className="font-mono-num">
            Fee:{' '}
            <strong className="text-slate-800 font-semibold">
              {formatCurrency(c.consultationFee || 0)}
            </strong>{' '}
            <span className={c.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
              ({c.paymentStatus === 'paid' ? 'Paid' : 'Pending'} · {c.paymentMode})
            </span>
          </span>
        </div>
      </div>
    );
  };

  const renderPrescriptionCard = (rx: VetPrescription) => {
    const statusClass =
      rx.status === 'dispensed'
        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
        : rx.status === 'cancelled'
          ? 'text-rose-800 bg-rose-50 border-rose-200'
          : 'text-sky-800 bg-sky-50 border-sky-200';

    return (
      <div
        key={`rx-card-${rx.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-4 bg-white space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  {rx.diagnosis || 'Digital Prescription (Rx)'}
                </h4>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusClass}`}>
                  {formatLabel(rx.status)}
                </span>
              </div>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                {rx.rxCode}
                {rx.temperature ? ` · Temp: ${rx.temperature}` : ''}
                {rx.pulseResp ? ` · P/R: ${rx.pulseResp}` : ''}
                {rx.templateName ? ` · Template: ${rx.templateName}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-mono-num font-semibold text-slate-900">{rx.prescriptionDate}</p>
            {rx.followUpDate && (
              <p className="text-[11px] font-mono-num text-sky-700 font-semibold mt-0.5">
                Review: {rx.followUpDate}
              </p>
            )}
          </div>
        </div>

        {rx.symptoms && (
          <p className="text-xs text-slate-700">
            <span className="font-semibold text-slate-600">Symptoms: </span>
            {rx.symptoms}
          </p>
        )}

        {rx.items && rx.items.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2 px-3">Medicine</th>
                  <th className="py-2 px-3">Dosage &amp; Route</th>
                  <th className="py-2 px-3">Frequency &amp; Duration</th>
                  <th className="py-2 px-3">Instructions / Withdrawal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rx.items.map((item, idx) => (
                  <tr key={`${rx.id}-med-${idx}`} className="align-top">
                    <td className="py-2 px-3">
                      <p className="font-semibold text-slate-900">{item.medicineName}</p>
                      {item.genericOrBrand && (
                        <p className="text-[11px] text-slate-500">{item.genericOrBrand}</p>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-700 font-mono-num">
                      {[item.dosage, item.route].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-700">
                      {[item.frequency, item.duration].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-700 space-y-0.5">
                      {item.instructions && <p>{item.instructions}</p>}
                      {item.withdrawalNote && (
                        <p className="text-[11px] font-semibold text-amber-800">
                          Withdrawal: {item.withdrawalNote}
                        </p>
                      )}
                      {!item.instructions && !item.withdrawalNote && '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rx.advice && (
          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 whitespace-pre-wrap">
            <span className="font-semibold text-slate-600">Advice: </span>
            {rx.advice}
          </p>
        )}

        <p className="text-xs text-slate-600 pt-1 border-t border-slate-100">
          Prescribed by:{' '}
          <strong className="text-slate-800 font-semibold">{rx.doctorName || '—'}</strong>
          {rx.doctorQualification ? ` (${rx.doctorQualification})` : ''}
          {rx.doctorRegNo ? ` · Reg: ${rx.doctorRegNo}` : ''}
        </p>
      </div>
    );
  };

  const renderLabCard = (l: ClinicLabReport) => {
    const flagClass =
      l.resultFlag === 'critical'
        ? 'text-rose-800 bg-rose-50 border-rose-200'
        : l.resultFlag === 'abnormal'
          ? 'text-amber-800 bg-amber-50 border-amber-200'
          : 'text-emerald-800 bg-emerald-50 border-emerald-200';

    return (
      <div
        key={`lab-card-${l.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-4 bg-white space-y-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-50 text-violet-700 flex items-center justify-center shrink-0 mt-0.5">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">{l.testName}</h4>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${flagClass}`}>
                  {l.status === 'reported' ? l.resultFlag.toUpperCase() : formatLabel(l.status)}
                </span>
              </div>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                {l.reportCode} · {l.testCategory}
                {l.sampleType ? ` · Sample: ${l.sampleType}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-mono-num font-semibold text-slate-900">
              Collected: {l.collectedDate || '—'}
            </p>
            {l.reportedDate && (
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                Reported: {l.reportedDate}
              </p>
            )}
          </div>
        </div>

        {(l.findings || l.referenceRange || l.vetRemarks) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            {l.findings && (
              <div className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-slate-500">Findings</p>
                <p className="text-xs text-slate-800 whitespace-pre-wrap mt-0.5">{l.findings}</p>
              </div>
            )}
            {l.referenceRange && (
              <div className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-slate-500">Reference Range</p>
                <p className="text-xs text-slate-800 font-mono-num mt-0.5">{l.referenceRange}</p>
              </div>
            )}
            {l.vetRemarks && (
              <div className="sm:col-span-2 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-slate-500">Veterinary Remarks</p>
                <p className="text-xs text-slate-800 whitespace-pre-wrap mt-0.5">{l.vetRemarks}</p>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
          <span>
            Doctor: <strong className="text-slate-800 font-semibold">{l.doctorName || '—'}</strong>
          </span>
          <span className="font-mono-num">
            Fee: <strong className="text-slate-800 font-semibold">{formatCurrency(l.fee || 0)}</strong>{' '}
            <span className={l.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
              ({l.paymentStatus === 'paid' ? 'Paid' : 'Pending'} · {l.paymentMode})
            </span>
          </span>
        </div>
      </div>
    );
  };

  const renderAdmissionCard = (a: ClinicAdmission) => {
    const statusClass =
      a.status === 'discharged'
        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
        : a.status === 'in_surgery'
          ? 'text-rose-800 bg-rose-50 border-rose-200'
          : 'text-amber-800 bg-amber-50 border-amber-200';

    return (
      <div
        key={`ipd-card-${a.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-4 bg-white space-y-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">{a.procedureOrReason}</h4>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusClass}`}>
                  {formatLabel(a.status)}
                </span>
              </div>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">
                {a.caseCode} · {formatLabel(a.caseType)}
                {a.wardBed ? ` · Ward/Bed: ${a.wardBed}` : ''}
                {a.anesthesiaProtocol ? ` · Anesthesia: ${a.anesthesiaProtocol}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-mono-num font-semibold text-slate-900">
              {a.admittedDate}
              {a.dischargeDate ? ` → ${a.dischargeDate}` : ' → Ongoing'}
            </p>
          </div>
        </div>

        {(a.progressNotes || a.dischargeSummary) && (
          <div className="grid grid-cols-1 gap-2 pt-2 border-t border-slate-100">
            {a.progressNotes && (
              <div className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-slate-500">Progress Notes</p>
                <p className="text-xs text-slate-800 whitespace-pre-wrap mt-0.5">{a.progressNotes}</p>
              </div>
            )}
            {a.dischargeSummary && (
              <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg px-3 py-2">
                <p className="text-[11px] font-semibold text-emerald-800">Discharge Summary</p>
                <p className="text-xs text-slate-800 whitespace-pre-wrap mt-0.5">
                  {a.dischargeSummary}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
          <span>
            Doctor: <strong className="text-slate-800 font-semibold">{a.doctorName || '—'}</strong>
          </span>
          <span className="font-mono-num">
            Total Fee:{' '}
            <strong className="text-slate-800 font-semibold">{formatCurrency(a.totalFee || 0)}</strong>{' '}
            <span className={a.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
              ({a.paymentStatus === 'paid' ? 'Paid' : 'Pending'} · {a.paymentMode})
            </span>
          </span>
        </div>
      </div>
    );
  };

  const renderWeightCard = (w: AnimalWeightLog) => {
    const delta = weightDeltas.get(w.id);
    return (
      <div
        key={`wt-card-${w.id}`}
        className="history-print-avoid-break border border-slate-200 rounded-xl p-3.5 bg-white flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold font-mono-num text-slate-900">
              {w.weightKg} kg
              {delta !== null && delta !== undefined && (
                <span
                  className={`ml-2 text-xs font-semibold ${
                    delta > 0 ? 'text-emerald-700' : delta < 0 ? 'text-rose-700' : 'text-slate-500'
                  }`}
                >
                  {delta > 0 ? `+${delta}` : delta} kg
                </span>
              )}
              {w.bodyConditionScore ? (
                <span className="ml-2 text-xs font-sans font-semibold text-slate-600">
                  BCS {w.bodyConditionScore}/9
                </span>
              ) : null}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Recorded by {w.recordedByName || 'Clinic Staff'}
              {w.notes ? ` · ${w.notes}` : ''}
            </p>
          </div>
        </div>
        <span className="text-xs font-mono-num font-semibold text-slate-700">{w.recordedDate}</span>
      </div>
    );
  };

  const renderTimelineItem = (item: TimelineItem) => {
    if (item.kind === 'vaccination' || item.kind === 'deworming') {
      return renderVaccinationCard(item.record);
    }
    if (item.kind === 'consultation') return renderConsultationCard(item.record);
    if (item.kind === 'prescription') return renderPrescriptionCard(item.record);
    if (item.kind === 'lab') return renderLabCard(item.record);
    if (item.kind === 'admission') return renderAdmissionCard(item.record);
    return renderWeightCard(item.record);
  };

  const tabs: Array<{ id: HistoryTabId; label: string; count: number }> = [
    { id: 'all', label: 'All History', count: filtered.timeline.length },
    { id: 'vaccinations', label: 'Vaccinations & Deworming', count: filtered.vaccinations.length },
    {
      id: 'treatments',
      label: 'Treatments & Visits',
      count:
        filtered.consultations.length +
        filtered.prescriptions.length +
        filtered.labs.length +
        filtered.admissions.length,
    },
    { id: 'weights', label: 'Weight Log', count: filtered.weights.length },
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Full history for ${target.animalName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="printable-patient-history"
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]"
      >
        {/* Print-only Clinic Letterhead */}
        <div className="hidden print:block px-6 pt-5 pb-3 border-b-2 border-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {shop?.shopName || 'Veterinary Clinic'}
              </h1>
              <p className="text-xs text-slate-700 mt-0.5">
                {[shop?.address, shop?.mobile ? `Ph: ${shop.mobile}` : ''].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-900">
                Patient Vaccination &amp; Treatment History
              </p>
              <p className="text-[11px] font-mono-num text-slate-600 mt-0.5">Printed: {today}</p>
            </div>
          </div>
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {target.animalName}
              </h2>
              <span className="text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                {target.species}
                {target.breed ? ` · ${target.breed}` : ''}
              </span>
              {target.status && (
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                    target.status === 'active'
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : target.status === 'deceased'
                        ? 'text-rose-800 bg-rose-50 border-rose-200'
                        : 'text-slate-700 bg-slate-100 border-slate-200'
                  }`}
                >
                  {formatLabel(target.status)}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 font-mono-num">
              {[
                target.patientCode || linkedPatient?.patientCode,
                target.sex || linkedPatient?.sex ? formatSexDisplay(target.sex || linkedPatient?.sex || '') : '',
                target.ageText || linkedPatient?.ageText,
                latestWeightKg > 0 ? `${latestWeightKg} kg` : '',
                target.tagOrMicrochip || linkedPatient?.tagOrMicrochip
                  ? `Tag: ${target.tagOrMicrochip || linkedPatient?.tagOrMicrochip}`
                  : '',
                target.coatColor || linkedPatient?.coatColor,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
              <span>
                Owner: <strong className="font-semibold text-slate-900">{target.ownerName}</strong>
                {target.villageTown ? ` · ${target.villageTown}` : ''}
              </span>
              {target.ownerMobile && (
                <a
                  href={`tel:${target.ownerMobile}`}
                  className="inline-flex items-center gap-1 font-mono-num font-semibold text-sky-700 hover:text-sky-900 no-print"
                >
                  <Phone className="w-3 h-3" />
                  {target.ownerMobile}
                </a>
              )}
              {target.ownerMobile && (
                <span className="hidden print:inline font-mono-num">Ph: {target.ownerMobile}</span>
              )}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 no-print"
                >
                  <MessageCircle className="w-3 h-3" />
                  WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            <button
              type="button"
              onClick={() => setStickerModal({ open: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer"
              title={
                lang === 'te'
                  ? 'వ్యాక్సినేషన్ రిమైండర్ స్టికర్లు ప్రింట్'
                  : 'Print adhesive vaccination reminder stickers'
              }
            >
              <Tag className="w-3.5 h-3.5" />
              {lang === 'te' ? 'స్టికర్లు' : 'Stickers'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history modal"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto print:overflow-visible flex-1">
          {/* Allergies & Chronic Conditions Banner */}
          {(target.allergies || target.chronicConditions) && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {target.allergies && (
                  <p className="text-rose-800 font-semibold">Allergies: {target.allergies}</p>
                )}
                {target.chronicConditions && (
                  <p className="text-slate-800">
                    <span className="font-semibold">Chronic / History: </span>
                    {target.chronicConditions}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Quick Clinical Actions */}
          {onQuickAction && (
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 no-print">
              <button
                type="button"
                onClick={() => onQuickAction('consultations')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                Book Consultation
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('prescriptions')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Write Rx
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('vaccinations')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
              >
                <Syringe className="w-3.5 h-3.5" />
                Log Vaccine / Deworming
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('labs')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Order Lab
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('ipd')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                Admit IPD
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('dosage')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                Dose Calculator
              </button>
            </div>
          )}

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">Total Records</p>
              <p className="mt-0.5 font-mono-num text-lg font-bold text-slate-900">
                {kpi.totalAll}
              </p>
              <p className="text-[11px] text-slate-600">
                {formatCount(rawRecords.weights.length, 'weight log')}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">Vaccines &amp; Deworming</p>
              <p className="mt-0.5 font-mono-num text-lg font-bold text-sky-700">
                {rawRecords.vaccinations.length}
              </p>
              <p
                className={`text-[11px] font-medium ${
                  kpi.overdueCount > 0
                    ? 'text-rose-700'
                    : kpi.dueSoonCount > 0
                      ? 'text-amber-700'
                      : 'text-slate-600'
                }`}
              >
                {kpi.overdueCount > 0
                  ? `${formatCount(kpi.overdueCount, 'booster')} overdue`
                  : kpi.dueSoonCount > 0
                    ? `${formatCount(kpi.dueSoonCount, 'booster')} due soon`
                    : kpi.nextUpcomingDate
                      ? `Next due ${kpi.nextUpcomingDate}`
                      : 'No upcoming booster'}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">Treatments &amp; Visits</p>
              <p className="mt-0.5 font-mono-num text-lg font-bold text-emerald-700">
                {kpi.totalTreatments}
              </p>
              <p className="text-[11px] text-slate-600">
                {formatCount(rawRecords.consultations.length, 'visit')} ·{' '}
                {formatCount(rawRecords.labs.length, 'lab')} ·{' '}
                {formatCount(rawRecords.admissions.length, 'IPD case')}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500">Prescriptions (Rx)</p>
              <p className="mt-0.5 font-mono-num text-lg font-bold text-slate-900">
                {rawRecords.prescriptions.length}
              </p>
              <p className="text-[11px] text-slate-600">
                {rawRecords.prescriptions[0]?.prescriptionDate
                  ? `Latest ${rawRecords.prescriptions[0].prescriptionDate}`
                  : 'No Rx recorded'}
              </p>
            </div>
          </div>

          {/* Tabs + Filters */}
          <div className="space-y-3 no-print">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl overflow-x-auto no-scrollbar">
                {tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-sky-800 hover:bg-sky-50'
                      }`}
                    >
                      {tab.label}{' '}
                      <span
                        className={`ml-1 font-mono-num text-[11px] ${
                          active ? 'text-sky-100' : 'text-slate-500'
                        }`}
                      >
                        ({tab.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search vaccine, batch, diagnosis, Rx..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
                  />
                </div>
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="all">All Dates</option>
                  <option value="30d">Last 30 Days</option>
                  <option value="180d">Last 6 Months</option>
                  <option value="365d">Last 1 Year</option>
                </select>
              </div>
            </div>

            {activeTab === 'vaccinations' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'vaccination', label: 'Vaccines' },
                    { id: 'deworming', label: 'Deworming' },
                    { id: 'due', label: 'Due / Overdue' },
                  ] as const
                ).map((sub) => {
                  const active = vacFilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setVacFilter(sub.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:text-sky-800'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'treatments' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Treatments' },
                    { id: 'consultations', label: `Consultations (${filtered.consultations.length})` },
                    { id: 'prescriptions', label: `Prescriptions (${filtered.prescriptions.length})` },
                    { id: 'labs', label: `Lab Reports (${filtered.labs.length})` },
                    { id: 'ipd', label: `IPD & Surgery (${filtered.admissions.length})` },
                  ] as const
                ).map((sub) => {
                  const active = txFilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setTxFilter(sub.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:text-sky-800'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Content Area */}
          <div className="space-y-3">
            {activeTab === 'all' &&
              (filtered.timeline.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                  <p className="text-sm font-semibold text-slate-800">No history records match</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try clearing the search term or date filter, or log a new visit or vaccine.
                  </p>
                </div>
              ) : (
                filtered.timeline.map(renderTimelineItem)
              ))}

            {activeTab === 'vaccinations' &&
              (visibleVaccinations.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                  <p className="text-sm font-semibold text-slate-800">
                    No vaccination or deworming records found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Adjust your filters or log a vaccination dose for this patient.
                  </p>
                </div>
              ) : (
                visibleVaccinations.map(renderVaccinationCard)
              ))}

            {activeTab === 'treatments' &&
              (visibleTreatments.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                  <p className="text-sm font-semibold text-slate-800">
                    No treatment or visit records found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Consultations, prescriptions, lab reports, and IPD cases will appear here.
                  </p>
                </div>
              ) : (
                visibleTreatments.map(renderTimelineItem)
              ))}

            {activeTab === 'weights' && (
              <div className="space-y-3">
                {linkedPatient ? (
                  <form
                    onSubmit={handleAddWeight}
                    className="no-print border border-sky-200 bg-sky-50/50 rounded-xl p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-sky-700" />
                        Log New Weight &amp; Body Condition
                      </p>
                      <span className="text-[11px] text-slate-600">
                        Automatically updates the patient&apos;s current dosing weight
                      </span>
                    </div>

                    {wtError && (
                      <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                        {wtError}
                      </p>
                    )}
                    {wtSuccess && (
                      <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                        {wtSuccess}
                      </p>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                      <div className="col-span-1 sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Date
                        </label>
                        <input
                          type="date"
                          required
                          value={wtDate}
                          onChange={(e) => setWtDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Weight (kg) *
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          max="5000"
                          required
                          value={wtKg}
                          onChange={(e) => setWtKg(e.target.value)}
                          placeholder={latestWeightKg > 0 ? String(latestWeightKg) : 'e.g. 24.5'}
                          className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          BCS (1–9)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          max="9"
                          value={wtBcs}
                          onChange={(e) => setWtBcs(e.target.value)}
                          placeholder="Optional"
                          className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Notes
                        </label>
                        <input
                          type="text"
                          value={wtNotes}
                          onChange={(e) => setWtNotes(e.target.value)}
                          placeholder="e.g., Post-deworming check"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-2">
                        <button
                          type="submit"
                          disabled={wtSaving}
                          className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg cursor-pointer"
                        >
                          {wtSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          Save
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <p className="no-print text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    Register this animal in the Patients tab to log weight measurements and sync dosing weight.
                  </p>
                )}

                {filtered.weights.length === 0 ? (
                  <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                    <p className="text-sm font-semibold text-slate-800">No weight logs found</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Recorded weight and body condition measurements will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Weight (kg)</th>
                          <th className="py-2.5 px-4">Change</th>
                          <th className="py-2.5 px-4">BCS</th>
                          <th className="py-2.5 px-4">Recorded By</th>
                          <th className="py-2.5 px-4">Notes</th>
                          {isAdmin && (
                            <th className="py-2.5 px-4 text-right no-print">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filtered.weights.map((w) => {
                          const delta = weightDeltas.get(w.id);
                          return (
                            <tr key={w.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                                {w.recordedDate}
                              </td>
                              <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                                {w.weightKg} kg
                              </td>
                              <td className="py-2.5 px-4 font-mono-num font-semibold whitespace-nowrap">
                                {delta === null || delta === undefined ? (
                                  <span className="text-slate-500">Baseline</span>
                                ) : (
                                  <span
                                    className={
                                      delta > 0
                                        ? 'text-emerald-700'
                                        : delta < 0
                                          ? 'text-rose-700'
                                          : 'text-slate-600'
                                    }
                                  >
                                    {delta > 0 ? `+${delta}` : delta} kg
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                                {w.bodyConditionScore ? `${w.bodyConditionScore}/9` : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                                {w.recordedByName || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-slate-700">{w.notes || '—'}</td>
                              {isAdmin && (
                                <td className="py-2.5 px-4 text-right whitespace-nowrap no-print">
                                  {confirmDeleteWeightId === w.id ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={deletingWeightId === w.id}
                                        onClick={() => void handleDeleteWeight(w)}
                                        className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-md cursor-pointer"
                                      >
                                        Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteWeightId(null)}
                                        className="px-1.5 py-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteWeightId(w.id)}
                                      title="Delete weight log"
                                      className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>

      {stickerModal?.open && (
        <VaccinationReminderStickerModal
          open={stickerModal.open}
          lang={lang}
          shop={shop}
          target={target}
          vaccinations={rawRecords.vaccinations}
          initialRecordId={stickerModal.initialRecordId}
          onClose={() => setStickerModal(null)}
        />
      )}
    </>
  );
}
