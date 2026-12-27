import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Syringe,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  deleteClinicVaccination,
  saveClinicVaccination,
  updateClinicVaccinationQuick,
} from '../services/clinicService';
import { AnimalPatient, ClinicVaccination, Customer, VaccinationRecordType } from '../types';
import { formatCurrency, todayISO } from '../utils/calculations';
import { getPaymentModeTextClass } from '../utils/categoryTheme';
import { VaccinationReminderAutomationPanel } from './VaccinationReminderAutomationPanel';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';
import {
  AnimalPatientHistoryModal,
  PatientHistoryTarget,
  patientToHistoryTarget,
} from './AnimalPatientHistoryModal';
import { VaccinationReminderStickerModal } from './VaccinationReminderStickerModal';

const VACCINE_PRESETS = [
  { name: 'FMD (Foot & Mouth Disease)', type: 'vaccination' as const, dose: '2 ml Deep IM', intervalDays: 180 },
  { name: 'HS + BQ Combined Vaccine', type: 'vaccination' as const, dose: '3 ml SC/IM', intervalDays: 365 },
  { name: 'PPR (Peste des Petits Ruminants)', type: 'vaccination' as const, dose: '1 ml SC', intervalDays: 365 },
  { name: 'Enterotoxaemia (ETV)', type: 'vaccination' as const, dose: '2 ml SC', intervalDays: 180 },
  { name: 'Anti-Rabies Vaccine (ARV)', type: 'vaccination' as const, dose: '1 ml SC/IM', intervalDays: 365 },
  { name: 'DHPPiL (9-in-1 Canine)', type: 'vaccination' as const, dose: '1 ml SC', intervalDays: 365 },
  { name: 'FVRCP (Feline Core)', type: 'vaccination' as const, dose: '1 ml SC', intervalDays: 365 },
  { name: 'Albendazole Oral Suspension', type: 'deworming' as const, dose: '7.5–10 mg/kg PO', intervalDays: 90 },
  { name: 'Fenbendazole + Praziquantel', type: 'deworming' as const, dose: '1 tab / 10 kg PO', intervalDays: 90 },
  { name: 'Ivermectin Injection 1%', type: 'deworming' as const, dose: '1 ml / 50 kg SC', intervalDays: 90 },
];

function addDaysISO(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getDueState(nextDueDate: string, today: string): 'overdue' | 'due_soon' | 'up_to_date' | 'none' {
  if (!nextDueDate) return 'none';
  if (nextDueDate < today) return 'overdue';
  const limit14 = addDaysISO(today, 14);
  if (nextDueDate <= limit14) return 'due_soon';
  return 'up_to_date';
}

interface VetClinicVaccinationsTabProps {
  preselectedPatient?: AnimalPatient | null;
  onClearPreselected?: () => void;
}

export function VetClinicVaccinationsTab({
  preselectedPatient,
  onClearPreselected,
}: VetClinicVaccinationsTabProps) {
  const { shop, operator, isAdmin, lang, animalPatients, customers, clinicVaccinations } = useShop();

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | VaccinationRecordType>('all');
  const [dueFilter, setDueFilter] = useState<'all' | 'overdue' | 'due_soon' | 'up_to_date'>('all');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ClinicVaccination | null>(null);
  const [historyTarget, setHistoryTarget] = useState<PatientHistoryTarget | null>(null);
  const [stickerModal, setStickerModal] = useState<{
    target: PatientHistoryTarget;
    recordId: string;
    patientRecords: ClinicVaccination[];
  } | null>(null);

  // Form state
  const [recordType, setRecordType] = useState<VaccinationRecordType>('vaccination');
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [species, setSpecies] = useState('Cattle');
  const [customerId, setCustomerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [villageTown, setVillageTown] = useState('');
  const [vaccineName, setVaccineName] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [doseAndRoute, setDoseAndRoute] = useState('');
  const [administeredDate, setAdministeredDate] = useState(todayISO());
  const [nextDueDate, setNextDueDate] = useState(addDaysISO(todayISO(), 180));
  const [doctorName, setDoctorName] = useState('');
  const [fee, setFee] = useState('150');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('paid');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const today = todayISO();
  const defaultDoctor = shop ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer';

  useEffect(() => {
    if (preselectedPatient) {
      setEditing(null);
      setRecordType('vaccination');
      setPatientId(preselectedPatient.id);
      setPatientName(preselectedPatient.animalName);
      setSpecies(preselectedPatient.species);
      setCustomerId(preselectedPatient.customerId || '');
      setOwnerName(preselectedPatient.ownerName);
      setOwnerMobile(preselectedPatient.ownerMobile);
      setVillageTown(preselectedPatient.villageTown);
      setVaccineName('');
      setBatchNumber('');
      setDoseAndRoute('');
      setAdministeredDate(todayISO());
      setNextDueDate(addDaysISO(todayISO(), 180));
      setDoctorName(defaultDoctor);
      setFee('150');
      setPaymentStatus('paid');
      setPaymentMode('Cash');
      setNotes('');
      setFormError('');
      setShowModal(true);
      onClearPreselected?.();
    }
  }, [preselectedPatient]);

  const dueCounts = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let vaccines = 0;
    let deworming = 0;
    for (const v of clinicVaccinations) {
      const st = getDueState(v.nextDueDate, today);
      if (st === 'overdue') overdue++;
      if (st === 'due_soon') dueSoon++;
      if (v.recordType === 'deworming') deworming++;
      else vaccines++;
    }
    return { total: clinicVaccinations.length, overdue, dueSoon, vaccines, deworming };
  }, [clinicVaccinations, today]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clinicVaccinations.filter((v) => {
      if (typeFilter !== 'all' && v.recordType !== typeFilter) return false;
      const dState = getDueState(v.nextDueDate, today);
      if (dueFilter === 'overdue' && dState !== 'overdue') return false;
      if (dueFilter === 'due_soon' && dState !== 'due_soon') return false;
      if (dueFilter === 'up_to_date' && dState !== 'up_to_date') return false;
      if (!q) return true;
      return (
        v.recordCode.toLowerCase().includes(q) ||
        v.patientName.toLowerCase().includes(q) ||
        v.ownerName.toLowerCase().includes(q) ||
        v.ownerMobile.toLowerCase().includes(q) ||
        v.vaccineName.toLowerCase().includes(q) ||
        v.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [clinicVaccinations, searchTerm, typeFilter, dueFilter, today]);

  const openNew = (presetType: VaccinationRecordType = 'vaccination') => {
    setEditing(null);
    setRecordType(presetType);
    setPatientId('');
    setPatientName('');
    setSpecies('Cattle');
    setCustomerId('');
    setOwnerName('');
    setOwnerMobile('');
    setVillageTown('');
    setVaccineName('');
    setBatchNumber('');
    setDoseAndRoute('');
    const tDate = todayISO();
    setAdministeredDate(tDate);
    setNextDueDate(addDaysISO(tDate, presetType === 'deworming' ? 90 : 180));
    setDoctorName(defaultDoctor);
    setFee(presetType === 'deworming' ? '100' : '150');
    setPaymentStatus('paid');
    setPaymentMode('Cash');
    setNotes('');
    setFormError('');
    setShowModal(true);
  };

  const openBoosterFrom = (rec: ClinicVaccination) => {
    setEditing(null);
    setRecordType(rec.recordType);
    setPatientId(rec.patientId || '');
    setPatientName(rec.patientName);
    setSpecies(rec.species);
    setCustomerId(rec.customerId || '');
    setOwnerName(rec.ownerName);
    setOwnerMobile(rec.ownerMobile);
    setVillageTown(rec.villageTown);
    setVaccineName(rec.vaccineName);
    setBatchNumber('');
    setDoseAndRoute(rec.doseAndRoute);
    const tDate = todayISO();
    setAdministeredDate(tDate);
    setNextDueDate(addDaysISO(tDate, rec.recordType === 'deworming' ? 90 : 180));
    setDoctorName(rec.doctorName || defaultDoctor);
    setFee(String(rec.fee || 150));
    setPaymentStatus('paid');
    setPaymentMode(rec.paymentMode);
    setNotes(`Booster following ${rec.recordCode}`);
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (rec: ClinicVaccination) => {
    setEditing(rec);
    setRecordType(rec.recordType);
    setPatientId(rec.patientId || '');
    setPatientName(rec.patientName);
    setSpecies(rec.species);
    setCustomerId(rec.customerId || '');
    setOwnerName(rec.ownerName);
    setOwnerMobile(rec.ownerMobile);
    setVillageTown(rec.villageTown);
    setVaccineName(rec.vaccineName);
    setBatchNumber(rec.batchNumber);
    setDoseAndRoute(rec.doseAndRoute);
    setAdministeredDate(rec.administeredDate);
    setNextDueDate(rec.nextDueDate);
    setDoctorName(rec.doctorName);
    setFee(String(rec.fee));
    setPaymentStatus(rec.paymentStatus);
    setPaymentMode(rec.paymentMode);
    setNotes(rec.notes);
    setFormError('');
    setShowModal(true);
  };

  const handlePatientPick = (id: string) => {
    setPatientId(id);
    const p = animalPatients.find((x) => x.id === id);
    if (p) {
      setPatientName(p.animalName);
      setSpecies(p.species);
      setCustomerId(p.customerId || '');
      setOwnerName(p.ownerName);
      setOwnerMobile(p.ownerMobile);
      setVillageTown(p.villageTown);
    }
  };

  const handleCustomerPick = (id: string, customerObj?: Customer) => {
    setCustomerId(id);
    const c = customerObj || customers.find((x) => x.id === id);
    if (c) {
      setOwnerName(c.name);
      setOwnerMobile(c.mobile);
      setVillageTown(c.villageTown);
    } else if (!id) {
      setOwnerName('');
    }
  };

  const applyPreset = (presetName: string) => {
    const preset = VACCINE_PRESETS.find((x) => x.name === presetName);
    if (!preset) return;
    setRecordType(preset.type);
    setVaccineName(preset.name);
    setDoseAndRoute(preset.dose);
    setNextDueDate(addDaysISO(administeredDate || todayISO(), preset.intervalDays));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!patientName.trim() || !ownerName.trim() || !vaccineName.trim()) {
      setFormError('Patient name, owner name, and vaccine/dewormer name are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing && !isAdmin) {
        await updateClinicVaccinationQuick(shop, operator, editing, {
          batchNumber,
          doseAndRoute,
          nextDueDate,
          paymentStatus,
          paymentMode,
          notes,
        });
      } else {
        await saveClinicVaccination(shop, operator, {
          id: editing?.id,
          recordType,
          patientId: patientId || undefined,
          patientName,
          species,
          customerId: customerId || undefined,
          ownerName,
          ownerMobile,
          villageTown,
          vaccineName,
          batchNumber,
          doseAndRoute,
          administeredDate,
          nextDueDate,
          doctorName: doctorName || defaultDoctor,
          fee: Number(fee) || 0,
          paymentStatus,
          paymentMode,
          notes,
        });
      }
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save vaccination record.');
    } finally {
      setSaving(false);
    }
  };

  const buildWhatsAppReminderUrl = (rec: ClinicVaccination): string => {
    if (!shop) return 'https://wa.me/';
    const cleanPhone = (rec.ownerMobile || '').replace(/\D/g, '');
    const phone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const label = rec.recordType === 'deworming' ? 'Deworming' : 'Vaccination';
    const text = [
      `*${shop.shopName} — ${label} Booster Reminder*`,
      `Owner: ${rec.ownerName}`,
      `Patient: ${rec.patientName} (${rec.species})`,
      `${label}: ${rec.vaccineName}`,
      `Last Given: ${rec.administeredDate}`,
      rec.nextDueDate ? `Next Due Date: *${rec.nextDueDate}*` : '',
      `Please bring your animal to ${shop.shopName} or reply to schedule a farm visit.`,
    ]
      .filter(Boolean)
      .join('\n');
    return phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const resolveHistoryTarget = (rec: ClinicVaccination): PatientHistoryTarget => {
    const matched = animalPatients.find((p) => {
      if (rec.patientId && p.id === rec.patientId) return true;
      const sameName = p.animalName.trim().toLowerCase() === rec.patientName.trim().toLowerCase();
      const sameOwner =
        (rec.customerId && p.customerId && p.customerId === rec.customerId) ||
        p.ownerName.trim().toLowerCase() === rec.ownerName.trim().toLowerCase();
      return sameName && sameOwner;
    });
    if (matched) return patientToHistoryTarget(matched);
    return {
      id: rec.patientId,
      animalName: rec.patientName,
      species: rec.species,
      customerId: rec.customerId,
      ownerName: rec.ownerName,
      ownerMobile: rec.ownerMobile,
      villageTown: rec.villageTown,
    };
  };

  const openHistoryFor = (rec: ClinicVaccination) => {
    setHistoryTarget(resolveHistoryTarget(rec));
  };

  const openStickerFor = (rec: ClinicVaccination) => {
    const target = resolveHistoryTarget(rec);
    const normAnimal = rec.patientName.trim().toLowerCase();
    const normOwner = rec.ownerName.trim().toLowerCase();
    const patientRecords = clinicVaccinations
      .filter((v) => {
        if (rec.patientId && v.patientId && v.patientId === rec.patientId) return true;
        const sameName = Boolean(normAnimal) && v.patientName.trim().toLowerCase() === normAnimal;
        const sameOwner =
          Boolean(rec.customerId && v.customerId && v.customerId === rec.customerId) ||
          (Boolean(normOwner) && v.ownerName.trim().toLowerCase() === normOwner);
        return sameName && sameOwner;
      })
      .sort((a, b) => (b.administeredDate || '').localeCompare(a.administeredDate || ''));
    setStickerModal({
      target,
      recordId: rec.id,
      patientRecords,
    });
  };

  if (!shop || !operator) return null;

  return (
    <div className="space-y-4">
      {/* Compact Vaccination Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Records</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
            {dueCounts.total}
            <span className="ml-1.5 text-[11px] font-sans font-normal text-slate-500">
              ({dueCounts.vaccines} vac · {dueCounts.deworming} dew)
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Overdue Boosters</p>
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
            {Math.max(0, dueCounts.total - dueCounts.overdue - dueCounts.dueSoon)}
          </p>
        </div>
      </div>

      <VaccinationReminderAutomationPanel />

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
                  {
                    id: 'up_to_date' as const,
                    label: 'Up-to-Date',
                    count: Math.max(0, dueCounts.total - dueCounts.overdue - dueCounts.dueSoon),
                  },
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
                placeholder="Search vaccine, animal, owner, batch..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | VaccinationRecordType)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="all">All Types</option>
              <option value="vaccination">Vaccinations</option>
              <option value="deworming">Deworming</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNew('deworming')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-slate-600" />
              Log Deworming
            </button>
            <button
              type="button"
              onClick={() => openNew('vaccination')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Syringe className="w-3.5 h-3.5" />
              {lang === 'te' ? 'టీకా నమోదు' : 'Log Vaccination'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-50/40">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <Syringe className="w-5 h-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              No vaccination or deworming records found
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Log vaccinations, schedule booster dates, and send WhatsApp reminders.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openNew('vaccination')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Syringe className="w-3.5 h-3.5" />
                Log Vaccination
              </button>
              <button
                type="button"
                onClick={() => openNew('deworming')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Deworming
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
                  <th className="py-2.5 px-3">Vaccine / Dewormer</th>
                  <th className="py-2.5 px-3">Given &amp; Next Due</th>
                  <th className="py-2.5 px-3">Fee</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((rec) => {
                  const dueState = getDueState(rec.nextDueDate, today);
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-num font-bold text-slate-900">{rec.recordCode}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {rec.recordType === 'deworming' ? 'Deworming' : 'Vaccination'}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => openHistoryFor(rec)}
                          className="font-semibold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                        >
                          {rec.patientName}{' '}
                          <span className="text-slate-600 font-normal">· {rec.species}</span>
                        </button>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {rec.ownerName}
                          {rec.ownerMobile ? ` · ${rec.ownerMobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900">{rec.vaccineName}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {rec.doseAndRoute || 'Standard dose'}
                          {rec.batchNumber ? ` · Batch ${rec.batchNumber}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="text-[11px] text-slate-600 font-mono-num flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          Given: {rec.administeredDate}
                        </p>
                        {rec.nextDueDate ? (
                          <p
                            className={`text-[11px] font-mono-num font-semibold mt-0.5 ${
                              dueState === 'overdue'
                                ? 'text-rose-700'
                                : dueState === 'due_soon'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            Due: {rec.nextDueDate}{' '}
                            {dueState === 'overdue'
                              ? '· Overdue'
                              : dueState === 'due_soon'
                                ? '· Due Soon'
                                : '· Scheduled'}
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-600 mt-0.5">No booster scheduled</p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-mono-num text-slate-900 font-semibold">
                          {formatCurrency(rec.fee)}{' '}
                          <span
                            className={`text-[11px] font-sans font-semibold ${
                              rec.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            · {rec.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          <span className={getPaymentModeTextClass(rec.paymentMode)}>
                            {rec.paymentMode}
                          </span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistoryFor(rec)}
                            title={
                              lang === 'te'
                                ? 'పూర్తి వ్యాక్సినేషన్ & చికిత్స చరిత్ర'
                                : 'View Full Vaccination & Treatment History'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            {lang === 'te' ? 'చరిత్ర' : 'History'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openStickerFor(rec)}
                            title={
                              lang === 'te'
                                ? 'అపాయింట్‌మెంట్ రిమైండర్ స్టికర్ ప్రింట్'
                                : 'Print Adhesive Vaccination Reminder Sticker'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-sky-600 hover:bg-sky-700 transition-colors cursor-pointer"
                          >
                            <Tag className="w-3 h-3" />
                            {lang === 'te' ? 'స్టికర్' : 'Sticker'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openBoosterFrom(rec)}
                            title={lang === 'te' ? 'తదుపరి బూస్టర్ డోస్' : 'Log Next Booster Dose'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3 text-slate-600" />
                            {lang === 'te' ? 'బూస్టర్' : 'Booster'}
                          </button>
                          <a
                            href={buildWhatsAppReminderUrl(rec)}
                            target="_blank"
                            rel="noreferrer"
                            title={
                              lang === 'te'
                                ? 'WhatsApp రిమైండర్ పంపండి'
                                : 'Send WhatsApp Booster Reminder'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                          >
                            <Share2 className="w-3 h-3" />
                            {lang === 'te' ? 'రిమైండ్' : 'Remind'}
                          </a>
                          <div className="inline-flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => openEdit(rec)}
                              title="Edit Record"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => deleteClinicVaccination(shop, operator, rec)}
                                title="Delete Record"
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

      {/* Add / Edit Vaccination Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {editing
                    ? `Edit ${editing.recordCode}`
                    : recordType === 'deworming'
                      ? 'Log Deworming Dose'
                      : 'Log Vaccination & Schedule Booster'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Select a standard protocol preset or enter batch, dose, and next booster due date
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              {(!editing || isAdmin) && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Quick Protocol Preset
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => applyPreset(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">-- Choose standard vaccine / dewormer --</option>
                        {VACCINE_PRESETS.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name} ({p.dose})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Record Type</label>
                      <select
                        value={recordType}
                        onChange={(e) => setRecordType(e.target.value as VaccinationRecordType)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="vaccination">Vaccination</option>
                        <option value="deworming">Deworming</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pick Registered Animal Patient
                      </label>
                      <select
                        value={patientId}
                        onChange={(e) => handlePatientPick(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">-- Optional: pick from EMR --</option>
                        {animalPatients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.animalName} ({p.species}) · {p.ownerName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <CustomerSelectOrNewField
                      customers={customers}
                      selectedCustomerId={customerId}
                      customerName={ownerName}
                      onSelectCustomer={handleCustomerPick}
                      onCustomerNameChange={setOwnerName}
                      initialMobile={ownerMobile}
                      resetKey={showModal ? editing?.id || 'new' : 'closed'}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Animal / Flock Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="e.g., Cow #3, Rocky"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Species *</label>
                      <input
                        type="text"
                        required
                        value={species}
                        onChange={(e) => setSpecies(e.target.value)}
                        placeholder="Cattle / Dog / Goat"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Mobile</label>
                      <input
                        type="tel"
                        value={ownerMobile}
                        onChange={(e) => setOwnerMobile(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Village / Town</label>
                      <input
                        type="text"
                        value={villageTown}
                        onChange={(e) => setVillageTown(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Doctor *</label>
                      <input
                        type="text"
                        required
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Vaccine / Dewormer Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={vaccineName}
                      onChange={(e) => setVaccineName(e.target.value)}
                      placeholder="e.g., FMD Oil Adjuvant Vaccine"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Dose &amp; Route</label>
                  <input
                    type="text"
                    value={doseAndRoute}
                    onChange={(e) => setDoseAndRoute(e.target.value)}
                    placeholder="2 ml Deep IM"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number</label>
                  <input
                    type="text"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    placeholder="Lot / Batch #"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(!editing || isAdmin) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Administered Date</label>
                    <input
                      type="date"
                      required
                      value={administeredDate}
                      onChange={(e) => setAdministeredDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Next Booster Due</label>
                  <input
                    type="date"
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                {(!editing || isAdmin) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Fee (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={fee}
                      onChange={(e) => setFee(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment</label>
                  <div className="flex gap-1.5">
                    <select
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                      className="w-1/2 px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="paid">Paid</option>
                      <option value="pending">Pending</option>
                    </select>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                      className="w-1/2 px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Credit">Credit</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Clinical Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Cold chain verified, no adverse reaction..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editing ? 'Update Record' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {historyTarget && (
        <AnimalPatientHistoryModal
          target={historyTarget}
          initialTab="vaccinations"
          onClose={() => setHistoryTarget(null)}
        />
      )}
      {stickerModal && (
        <VaccinationReminderStickerModal
          open
          lang={lang}
          shop={shop}
          target={stickerModal.target}
          vaccinations={stickerModal.patientRecords}
          initialRecordId={stickerModal.recordId}
          onClose={() => setStickerModal(null)}
        />
      )}
    </div>
  );
}
