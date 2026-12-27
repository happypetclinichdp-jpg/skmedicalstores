import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BedDouble,
  ClipboardEdit,
  Edit3,
  FileText,
  FlaskConical,
  History,
  Loader2,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  deleteClinicAdmission,
  saveClinicAdmission,
  updateClinicAdmissionProgress,
} from '../services/clinicService';
import {
  AnimalPatient,
  ClinicAdmission,
  ClinicAdmissionStatus,
  ClinicAdmissionType,
  Customer,
} from '../types';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';
import { formatCurrency, todayISO } from '../utils/calculations';
import { getPaymentModeTextClass } from '../utils/categoryTheme';
import {
  AnimalPatientHistoryModal,
  PatientHistoryTarget,
  patientToHistoryTarget,
} from './AnimalPatientHistoryModal';

function caseTypeLabel(type: ClinicAdmissionType): string {
  switch (type) {
    case 'ipd_ward':
      return 'IPD Ward';
    case 'surgery':
      return 'Surgery / OT';
    case 'emergency':
      return 'Emergency';
    case 'obstetrics':
      return 'Obstetrics / Dystocia';
  }
}

function admissionStatusMeta(status: ClinicAdmissionStatus): { label: string; textClass: string } {
  switch (status) {
    case 'admitted':
      return { label: 'Admitted', textClass: 'text-sky-700 font-semibold' };
    case 'in_surgery':
      return { label: 'In Surgery', textClass: 'text-rose-700 font-semibold' };
    case 'recovering':
      return { label: 'Recovering', textClass: 'text-amber-700 font-semibold' };
    case 'discharged':
      return { label: 'Discharged', textClass: 'text-emerald-700 font-semibold' };
    case 'referred':
      return { label: 'Referred', textClass: 'text-slate-600 font-semibold' };
  }
}

interface VetClinicIpdTabProps {
  preselectedPatient?: AnimalPatient | null;
  onClearPreselected?: () => void;
  onOrderLab?: (admission: ClinicAdmission) => void;
  onCreatePrescription?: (admission: ClinicAdmission) => void;
}

export function VetClinicIpdTab({
  preselectedPatient,
  onClearPreselected,
  onOrderLab,
  onCreatePrescription,
}: VetClinicIpdTabProps) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    animalPatients,
    customers,
    clinicAdmissions,
    clinicLabReports,
    vetPrescriptions,
  } = useShop();

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ClinicAdmissionType>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | ClinicAdmissionStatus>('active');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ClinicAdmission | null>(null);
  const [progressItem, setProgressItem] = useState<ClinicAdmission | null>(null);
  const [summaryItem, setSummaryItem] = useState<ClinicAdmission | null>(null);
  const [historyTarget, setHistoryTarget] = useState<PatientHistoryTarget | null>(null);

  const openHistoryFor = (a: ClinicAdmission) => {
    const matched = animalPatients.find((p) => {
      if (a.patientId && p.id === a.patientId) return true;
      const sameName = p.animalName.trim().toLowerCase() === a.patientName.trim().toLowerCase();
      const sameOwner =
        (a.customerId && p.customerId && p.customerId === a.customerId) ||
        p.ownerName.trim().toLowerCase() === a.ownerName.trim().toLowerCase();
      return sameName && sameOwner;
    });
    if (matched) {
      setHistoryTarget(patientToHistoryTarget(matched));
    } else {
      setHistoryTarget({
        id: a.patientId,
        animalName: a.patientName,
        species: a.species,
        customerId: a.customerId,
        ownerName: a.ownerName,
        ownerMobile: a.ownerMobile,
      });
    }
  };

  // Form state
  const [caseType, setCaseType] = useState<ClinicAdmissionType>('ipd_ward');
  const [wardBed, setWardBed] = useState('Stall-1');
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [species, setSpecies] = useState('Cattle');
  const [customerId, setCustomerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [procedureOrReason, setProcedureOrReason] = useState('');
  const [anesthesiaProtocol, setAnesthesiaProtocol] = useState('');
  const [admittedDate, setAdmittedDate] = useState(todayISO());
  const [dischargeDate, setDischargeDate] = useState('');
  const [status, setStatus] = useState<ClinicAdmissionStatus>('admitted');
  const [progressNotes, setProgressNotes] = useState('');
  const [dischargeSummary, setDischargeSummary] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [totalFee, setTotalFee] = useState('1500');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('pending');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Quick ward progress / discharge modal state
  const [progWardBed, setProgWardBed] = useState('');
  const [progAnesthesia, setProgAnesthesia] = useState('');
  const [progStatus, setProgStatus] = useState<ClinicAdmissionStatus>('recovering');
  const [progDischargeDate, setProgDischargeDate] = useState('');
  const [progNotes, setProgNotes] = useState('');
  const [progSummary, setProgSummary] = useState('');
  const [progPayStatus, setProgPayStatus] = useState<'paid' | 'pending'>('paid');
  const [progPayMode, setProgPayMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [progSaving, setProgSaving] = useState(false);
  const [progError, setProgError] = useState('');

  const defaultDoctor = shop ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer';

  useEffect(() => {
    if (preselectedPatient) {
      setEditing(null);
      setCaseType('ipd_ward');
      setWardBed('Stall-1');
      setPatientId(preselectedPatient.id);
      setPatientName(preselectedPatient.animalName);
      setSpecies(preselectedPatient.species);
      setCustomerId(preselectedPatient.customerId || '');
      setOwnerName(preselectedPatient.ownerName);
      setOwnerMobile(preselectedPatient.ownerMobile);
      setProcedureOrReason('');
      setAnesthesiaProtocol('');
      setAdmittedDate(todayISO());
      setDischargeDate('');
      setStatus('admitted');
      setProgressNotes('');
      setDischargeSummary('');
      setDoctorName(defaultDoctor);
      setTotalFee('1500');
      setPaymentStatus('pending');
      setPaymentMode('Cash');
      setFormError('');
      setShowModal(true);
      onClearPreselected?.();
    }
  }, [preselectedPatient]);

  const ipdStats = useMemo(() => {
    let active = 0;
    let inSurgery = 0;
    let recovering = 0;
    let discharged = 0;
    let pendingCharges = 0;
    for (const a of clinicAdmissions) {
      if (a.status === 'admitted' || a.status === 'in_surgery' || a.status === 'recovering') active++;
      if (a.status === 'in_surgery') inSurgery++;
      if (a.status === 'recovering') recovering++;
      if (a.status === 'discharged') discharged++;
      if (a.paymentStatus === 'pending') pendingCharges += a.totalFee || 0;
    }
    return {
      total: clinicAdmissions.length,
      active,
      inSurgery,
      recovering,
      discharged,
      pendingCharges,
    };
  }, [clinicAdmissions]);

  const getLinkedLabCount = (a: ClinicAdmission): number => {
    const pName = (a.patientName || '').trim().toLowerCase();
    const oName = (a.ownerName || '').trim().toLowerCase();
    return clinicLabReports.filter((r) => {
      if (a.patientId && r.patientId && a.patientId === r.patientId) return true;
      return (
        pName.length > 0 &&
        r.patientName.trim().toLowerCase() === pName &&
        (!oName || r.ownerName.trim().toLowerCase() === oName)
      );
    }).length;
  };

  const getLinkedRxCount = (a: ClinicAdmission): number => {
    const pName = (a.patientName || '').trim().toLowerCase();
    const oName = (a.ownerName || '').trim().toLowerCase();
    return vetPrescriptions.filter((rx) => {
      if (a.patientId && rx.patientId && a.patientId === rx.patientId) return true;
      return (
        pName.length > 0 &&
        rx.patientName.trim().toLowerCase() === pName &&
        (!oName || rx.ownerName.trim().toLowerCase() === oName)
      );
    }).length;
  };

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clinicAdmissions.filter((a) => {
      if (typeFilter !== 'all' && a.caseType !== typeFilter) return false;
      if (statusFilter === 'active') {
        if (a.status === 'discharged' || a.status === 'referred') return false;
      } else if (statusFilter !== 'all' && a.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.caseCode.toLowerCase().includes(q) ||
        a.patientName.toLowerCase().includes(q) ||
        a.ownerName.toLowerCase().includes(q) ||
        a.procedureOrReason.toLowerCase().includes(q) ||
        a.wardBed.toLowerCase().includes(q)
      );
    });
  }, [clinicAdmissions, searchTerm, typeFilter, statusFilter]);

  const openNew = (presetType: ClinicAdmissionType = 'ipd_ward') => {
    setEditing(null);
    setCaseType(presetType);
    setWardBed(presetType === 'surgery' ? 'OT-1' : presetType === 'emergency' ? 'ICU-1' : 'Stall-1');
    setPatientId('');
    setPatientName('');
    setSpecies('Cattle');
    setCustomerId('');
    setOwnerName('');
    setOwnerMobile('');
    setProcedureOrReason('');
    setAnesthesiaProtocol('');
    setAdmittedDate(todayISO());
    setDischargeDate('');
    setStatus(presetType === 'surgery' ? 'in_surgery' : 'admitted');
    setProgressNotes('');
    setDischargeSummary('');
    setDoctorName(defaultDoctor);
    setTotalFee(presetType === 'surgery' ? '3500' : '1500');
    setPaymentStatus('pending');
    setPaymentMode('Cash');
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (a: ClinicAdmission) => {
    setEditing(a);
    setCaseType(a.caseType);
    setWardBed(a.wardBed);
    setPatientId(a.patientId || '');
    setPatientName(a.patientName);
    setSpecies(a.species);
    setCustomerId(a.customerId || '');
    setOwnerName(a.ownerName);
    setOwnerMobile(a.ownerMobile);
    setProcedureOrReason(a.procedureOrReason);
    setAnesthesiaProtocol(a.anesthesiaProtocol);
    setAdmittedDate(a.admittedDate);
    setDischargeDate(a.dischargeDate);
    setStatus(a.status);
    setProgressNotes(a.progressNotes);
    setDischargeSummary(a.dischargeSummary);
    setDoctorName(a.doctorName);
    setTotalFee(String(a.totalFee));
    setPaymentStatus(a.paymentStatus);
    setPaymentMode(a.paymentMode);
    setFormError('');
    setShowModal(true);
  };

  const openProgress = (a: ClinicAdmission) => {
    setProgressItem(a);
    setProgWardBed(a.wardBed);
    setProgAnesthesia(a.anesthesiaProtocol);
    setProgStatus(a.status === 'admitted' ? 'recovering' : a.status);
    setProgDischargeDate(a.dischargeDate || '');
    setProgNotes(a.progressNotes);
    setProgSummary(a.dischargeSummary);
    setProgPayStatus(a.paymentStatus);
    setProgPayMode(a.paymentMode);
    setProgError('');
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
    }
  };

  const handleCustomerPick = (id: string, customerObj?: Customer) => {
    setCustomerId(id);
    const c = customerObj || customers.find((x) => x.id === id);
    if (c) {
      setOwnerName(c.name);
      setOwnerMobile(c.mobile);
    } else if (!id) {
      setOwnerName('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!patientName.trim() || !ownerName.trim() || !procedureOrReason.trim()) {
      setFormError('Patient name, owner name, and procedure / admission reason are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await saveClinicAdmission(shop, operator, {
        id: editing?.id,
        caseType,
        wardBed,
        patientId: patientId || undefined,
        patientName,
        species,
        customerId: customerId || undefined,
        ownerName,
        ownerMobile,
        procedureOrReason,
        anesthesiaProtocol,
        admittedDate,
        dischargeDate,
        status,
        progressNotes,
        dischargeSummary,
        doctorName: doctorName || defaultDoctor,
        totalFee: Number(totalFee) || 0,
        paymentStatus,
        paymentMode,
      });
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save admission case.');
    } finally {
      setSaving(false);
    }
  };

  const handleProgressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !progressItem) return;
    setProgSaving(true);
    setProgError('');
    try {
      await updateClinicAdmissionProgress(shop, operator, progressItem, {
        wardBed: progWardBed,
        anesthesiaProtocol: progAnesthesia,
        dischargeDate: progDischargeDate,
        status: progStatus,
        progressNotes: progNotes,
        dischargeSummary: progSummary,
        paymentStatus: progPayStatus,
        paymentMode: progPayMode,
      });
      setProgressItem(null);
    } catch (err) {
      setProgError(err instanceof Error ? err.message : 'Failed to save ward progress.');
    } finally {
      setProgSaving(false);
    }
  };

  const buildWhatsAppDischargeUrl = (a: ClinicAdmission): string => {
    if (!shop) return 'https://wa.me/';
    const cleanPhone = (a.ownerMobile || '').replace(/\D/g, '');
    const phone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const text = [
      `*${shop.shopName} — IPD / Surgery Discharge Summary*`,
      `Case: ${a.caseCode} (${caseTypeLabel(a.caseType)})`,
      `Patient: ${a.patientName} (${a.species}) · Owner: ${a.ownerName}`,
      `Procedure / Reason: ${a.procedureOrReason}`,
      `Admitted: ${a.admittedDate}${a.dischargeDate ? ` · Discharged: ${a.dischargeDate}` : ''}`,
      a.anesthesiaProtocol ? `Anesthesia: ${a.anesthesiaProtocol}` : '',
      a.dischargeSummary ? `Discharge Advice:\n${a.dischargeSummary}` : '',
      `Total Charges: ${formatCurrency(a.totalFee)} (${a.paymentStatus.toUpperCase()} · ${a.paymentMode})`,
      `Attending Vet: ${a.doctorName}`,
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
      {/* Compact IPD & Surgery Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Active Ward &amp; OT</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
            {ipdStats.active}
            <span className="ml-1.5 text-[11px] font-sans font-normal text-slate-500">
              of {ipdStats.total} cases
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">In Surgery / OT</p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
              ipdStats.inSurgery > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {ipdStats.inSurgery}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Recovering / Discharged</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
            {ipdStats.recovering}{' '}
            <span className="text-[11px] font-sans font-normal text-slate-500">
              · {ipdStats.discharged} discharged
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Pending Ward Charges</p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
              ipdStats.pendingCharges > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatCurrency(ipdStats.pendingCharges)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {/* Segmented Status Switcher */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'active' as const, label: 'Active Ward', count: ipdStats.active },
                  { id: 'all' as const, label: 'All Cases', count: ipdStats.total },
                  { id: 'discharged' as const, label: 'Discharged', count: ipdStats.discharged },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="font-mono-num tabular-nums text-[11px] text-slate-600">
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
                placeholder="Search case, patient, stall, procedure..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | ClinicAdmissionType)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="all">All Case Types</option>
              <option value="ipd_ward">IPD Ward</option>
              <option value="surgery">Surgery / OT</option>
              <option value="emergency">Emergency</option>
              <option value="obstetrics">Obstetrics / Dystocia</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNew('surgery')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5 text-slate-600" />
              Schedule Surgery
            </button>
            <button
              type="button"
              onClick={() => openNew('ipd_ward')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'te' ? 'IPD అడ్మిషన్' : 'Admit Patient'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-50/40">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <BedDouble className="w-5 h-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              No IPD ward or surgery cases found
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Admit patients to stalls/kennels, schedule surgeries, order labs, and issue prescriptions.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openNew('ipd_ward')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Admit Patient
              </button>
              <button
                type="button"
                onClick={() => openNew('surgery')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                Schedule Surgery
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Case &amp; Stall/OT</th>
                  <th className="py-2.5 px-3">Patient &amp; Owner</th>
                  <th className="py-2.5 px-3">Procedure / Clinical Reason</th>
                  <th className="py-2.5 px-3">Status &amp; Dates</th>
                  <th className="py-2.5 px-3">Charges</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((a) => {
                  const st = admissionStatusMeta(a.status);
                  const labCount = getLinkedLabCount(a);
                  const rxCount = getLinkedRxCount(a);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-num font-bold text-slate-900">{a.caseCode}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {caseTypeLabel(a.caseType)}
                          {a.wardBed ? ` · ${a.wardBed}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => openHistoryFor(a)}
                          className="font-semibold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                        >
                          {a.patientName}{' '}
                          <span className="font-normal text-slate-600">· {a.species}</span>
                        </button>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {a.ownerName}
                          {a.ownerMobile ? ` · ${a.ownerMobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 max-w-[260px]">
                        <p className="font-semibold text-slate-900">{a.procedureOrReason}</p>
                        {a.anesthesiaProtocol && (
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            Anesthesia: {a.anesthesiaProtocol}
                          </p>
                        )}
                        {a.progressNotes && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                            {a.progressNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={st.textClass}>{st.label}</span>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          In: {a.admittedDate}
                          {a.dischargeDate ? ` → ${a.dischargeDate}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-mono-num text-slate-900 font-semibold">
                          {formatCurrency(a.totalFee)}{' '}
                          <span
                            className={`text-[11px] font-sans font-semibold ${
                              a.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            · {a.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {a.doctorName} ·{' '}
                          <span className={getPaymentModeTextClass(a.paymentMode)}>
                            {a.paymentMode}
                          </span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistoryFor(a)}
                            title="View Full Vaccination & Treatment History"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            History
                          </button>
                          <button
                            type="button"
                            onClick={() => openProgress(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <ClipboardEdit className="w-3 h-3 text-slate-600" />
                            Ward / Discharge
                          </button>
                          {onOrderLab && (
                            <button
                              type="button"
                              onClick={() => onOrderLab(a)}
                              title="Order Diagnostic Lab Test for this IPD patient"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                            >
                              <FlaskConical className="w-3 h-3 text-slate-500" />
                              Lab
                              {labCount > 0 && (
                                <span className="font-mono-num text-[11px] text-slate-600">
                                  ({labCount})
                                </span>
                              )}
                            </button>
                          )}
                          {onCreatePrescription && (
                            <button
                              type="button"
                              onClick={() => onCreatePrescription(a)}
                              title="Write Digital Prescription (Rx) for this IPD patient"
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
                          )}
                          <div className="inline-flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => setSummaryItem(a)}
                              title="Print Discharge Summary"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(a)}
                                  title="Edit Admission"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteClinicAdmission(shop, operator, a)}
                                  title="Delete Case"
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

      {/* Admit / Schedule Surgery Modal */}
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
                  {editing ? `Edit Case · ${editing.caseCode}` : 'Admit Patient / Schedule Surgery'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Assign ward stall or operating theatre, anesthesia protocol, and attending vet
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Case Type</label>
                  <select
                    value={caseType}
                    onChange={(e) => setCaseType(e.target.value as ClinicAdmissionType)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ipd_ward">IPD Ward</option>
                    <option value="surgery">Surgery / OT</option>
                    <option value="emergency">Emergency Stabilization</option>
                    <option value="obstetrics">Obstetrics / Dystocia</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ward Stall / Cage / OT</label>
                  <input
                    type="text"
                    value={wardBed}
                    onChange={(e) => setWardBed(e.target.value)}
                    placeholder="Stall-1, Kennel-2, OT-1"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClinicAdmissionStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="admitted">Admitted</option>
                    <option value="in_surgery">In Surgery</option>
                    <option value="recovering">Recovering</option>
                    <option value="discharged">Discharged</option>
                    <option value="referred">Referred</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pick Animal Patient (EMR)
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Patient Name *</label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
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
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Procedure / Admission Reason *
                </label>
                <input
                  type="text"
                  required
                  value={procedureOrReason}
                  onChange={(e) => setProcedureOrReason(e.target.value)}
                  placeholder="e.g., Rumenotomy, Spay/Ovariohysterectomy, Milk Fever IV Calcium drip, Dystocia traction"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Anesthesia / Sedation Protocol
                  </label>
                  <input
                    type="text"
                    value={anesthesiaProtocol}
                    onChange={(e) => setAnesthesiaProtocol(e.target.value)}
                    placeholder="e.g., Xylazine + Ketamine, Paravertebral Lignocaine 2%"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Attending Vet *</label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Admitted Date</label>
                  <input
                    type="date"
                    required
                    value={admittedDate}
                    onChange={(e) => setAdmittedDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Discharge Date</label>
                  <input
                    type="date"
                    value={dischargeDate}
                    onChange={(e) => setDischargeDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Total Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={totalFee}
                    onChange={(e) => setTotalFee(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment</label>
                  <div className="flex gap-1.5">
                    <select
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                      className="w-1/2 px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ward Progress / Intra-Op Notes
                </label>
                <textarea
                  rows={2}
                  value={progressNotes}
                  onChange={(e) => setProgressNotes(e.target.value)}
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editing ? 'Update Case' : 'Save Admission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Progress & Discharge Modal */}
      {progressItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Ward Progress &amp; Discharge · {progressItem.caseCode}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {progressItem.patientName} ({progressItem.species}) · {progressItem.procedureOrReason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProgressItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProgressSubmit} className="p-5 space-y-3.5">
              {progError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {progError}
                </div>
              )}
              {(() => {
                const locked =
                  (progressItem.status === 'discharged' || progressItem.status === 'referred') &&
                  !isAdmin;
                return (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Case Status</label>
                        <select
                          value={progStatus}
                          disabled={locked}
                          onChange={(e) => setProgStatus(e.target.value as ClinicAdmissionStatus)}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                        >
                          <option value="admitted">Admitted</option>
                          <option value="in_surgery">In Surgery</option>
                          <option value="recovering">Recovering</option>
                          <option value="discharged">Discharged</option>
                          <option value="referred">Referred</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Ward / Stall</label>
                        <input
                          type="text"
                          disabled={locked}
                          value={progWardBed}
                          onChange={(e) => setProgWardBed(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Discharge Date</label>
                        <input
                          type="date"
                          disabled={locked}
                          value={progDischargeDate}
                          onChange={(e) => setProgDischargeDate(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Anesthesia / Fluid Therapy
                      </label>
                      <input
                        type="text"
                        disabled={locked}
                        value={progAnesthesia}
                        onChange={(e) => setProgAnesthesia(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Daily Ward Progress Notes
                      </label>
                      <textarea
                        rows={3}
                        disabled={locked}
                        value={progNotes}
                        onChange={(e) => setProgNotes(e.target.value)}
                        placeholder="Vitals, appetite, suture site status, IV fluids given..."
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Discharge Summary &amp; Post-Op Home Care
                      </label>
                      <textarea
                        rows={3}
                        disabled={locked}
                        value={progSummary}
                        onChange={(e) => setProgSummary(e.target.value)}
                        placeholder="Oral antibiotics for 5 days, daily antiseptic dressing, suture removal after 10 days..."
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Status</label>
                        <select
                          value={progPayStatus}
                          onChange={(e) => setProgPayStatus(e.target.value as 'paid' | 'pending')}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="paid">Paid</option>
                          <option value="pending">Pending</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                        <select
                          value={progPayMode}
                          onChange={(e) => setProgPayMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="Cash">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="Credit">Credit</option>
                        </select>
                      </div>
                    </div>
                  </>
                );
              })()}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  {onOrderLab && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = progressItem;
                        setProgressItem(null);
                        onOrderLab(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    >
                      <FlaskConical className="w-3.5 h-3.5 text-slate-600" />
                      Order Lab
                    </button>
                  )}
                  {onCreatePrescription && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = progressItem;
                        setProgressItem(null);
                        onCreatePrescription(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-600" />
                      Prescription (Rx)
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProgressItem(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={progSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {progSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Update Case
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Discharge Summary Modal */}
      {summaryItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-slate-800">IPD &amp; Surgery Discharge Summary</span>
              <div className="flex items-center gap-2">
                <a
                  href={buildWhatsAppDischargeUrl(summaryItem)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryItem(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="border-b border-slate-200 pb-3 flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">{shop.shopName}</h3>
                  <p className="text-[11px] text-slate-500">{shop.address} · Ph: {shop.mobile}</p>
                </div>
                <div className="text-right font-mono-num">
                  <p className="font-bold text-slate-900">{summaryItem.caseCode}</p>
                  <p className="text-[11px] text-slate-500">
                    {caseTypeLabel(summaryItem.caseType)} · {summaryItem.wardBed}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Patient</p>
                  <p className="font-semibold text-slate-900">
                    {summaryItem.patientName} ({summaryItem.species})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Owner</p>
                  <p className="font-semibold text-slate-900">
                    {summaryItem.ownerName} {summaryItem.ownerMobile ? `· ${summaryItem.ownerMobile}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Admitted / Discharged</p>
                  <p className="font-mono-num text-slate-800">
                    {summaryItem.admittedDate}
                    {summaryItem.dischargeDate ? ` -> ${summaryItem.dischargeDate}` : ' (In Ward)'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Status</p>
                  <p className={admissionStatusMeta(summaryItem.status).textClass}>
                    {admissionStatusMeta(summaryItem.status).label}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <p>
                  <span className="font-bold text-slate-800">Procedure / Reason:</span>{' '}
                  {summaryItem.procedureOrReason}
                </p>
                {summaryItem.anesthesiaProtocol && (
                  <p>
                    <span className="font-bold text-slate-800">Anesthesia / Fluid Protocol:</span>{' '}
                    {summaryItem.anesthesiaProtocol}
                  </p>
                )}
                {summaryItem.progressNotes && (
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500">Clinical Course</p>
                    <p className="mt-1 whitespace-pre-line text-slate-800 bg-white border border-slate-200 rounded-lg p-3">
                      {summaryItem.progressNotes}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-500">
                    Discharge Advice &amp; Medications
                  </p>
                  <p className="mt-1 whitespace-pre-line text-slate-800 bg-white border border-slate-200 rounded-lg p-3">
                    {summaryItem.dischargeSummary || 'Follow up at clinic as advised by attending veterinarian.'}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <span className="font-mono-num text-slate-600">
                  Total Charges: {formatCurrency(summaryItem.totalFee)} ({summaryItem.paymentStatus.toUpperCase()} · {summaryItem.paymentMode})
                </span>
                <span className="font-semibold text-slate-900">Signed by {summaryItem.doctorName}</span>
              </div>
            </div>
          </div>
        </div>
      )}
      {historyTarget && (
        <AnimalPatientHistoryModal
          target={historyTarget}
          initialTab="treatments"
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}
