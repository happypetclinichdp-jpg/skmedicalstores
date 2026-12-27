import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ClipboardCheck,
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
  deleteClinicLabReport,
  saveClinicLabReport,
  updateClinicLabResult,
} from '../services/clinicService';
import {
  AnimalPatient,
  ClinicLabCategory,
  ClinicLabFlag,
  ClinicLabReport,
  ClinicLabStatus,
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

const LAB_CATEGORIES: {
  category: ClinicLabCategory;
  defaultSample: string;
  defaultRef: string;
  defaultFee: string;
}[] = [
  {
    category: 'CBC / Hematology',
    defaultSample: 'EDTA Whole Blood',
    defaultRef: 'Hb 8-15 g/dL · WBC 4-12k/µL',
    defaultFee: '350',
  },
  {
    category: 'Blood Smear / Hemoprotozoa',
    defaultSample: 'Peripheral Ear Vein Smear',
    defaultRef: 'No Babesia / Theileria / Trypanosoma seen',
    defaultFee: '250',
  },
  {
    category: 'Fecal Examination',
    defaultSample: 'Fresh Fecal Sample',
    defaultRef: 'No ova / cysts / Strongyle eggs',
    defaultFee: '150',
  },
  {
    category: 'Milk CMT / Mastitis',
    defaultSample: 'Quarter Milk Samples (LF/RF/LH/RH)',
    defaultRef: 'CMT Negative · pH 6.5–6.7',
    defaultFee: '150',
  },
  {
    category: 'Biochemistry (LFT/KFT)',
    defaultSample: 'Serum (Clot Activator)',
    defaultRef: 'ALT 10-80 U/L · Creatinine 0.5-1.8 mg/dL',
    defaultFee: '650',
  },
  {
    category: 'Urinalysis',
    defaultSample: 'Midstream / Cystocentesis Urine',
    defaultRef: 'SG 1.015–1.045 · Protein/Glucose Negative',
    defaultFee: '200',
  },
  {
    category: 'Skin Scraping',
    defaultSample: 'Deep Skin Scraping (KOH)',
    defaultRef: 'No Sarcoptes / Demodex mites or fungal hyphae',
    defaultFee: '200',
  },
  {
    category: 'X-Ray / Ultrasound',
    defaultSample: 'Diagnostic Imaging',
    defaultRef: 'Normal radiographic / sonographic architecture',
    defaultFee: '800',
  },
  {
    category: 'Pregnancy Diagnosis',
    defaultSample: 'Rectal Palpation / USG / Milk Progesterone',
    defaultRef: 'Gestation stage & fetal viability noted',
    defaultFee: '300',
  },
  {
    category: 'Other',
    defaultSample: 'Clinical Swab / Tissue',
    defaultRef: 'Standard reference',
    defaultFee: '250',
  },
];

export interface ClinicLabPrefill {
  patientId?: string;
  patientName: string;
  species: string;
  customerId?: string;
  ownerName: string;
  ownerMobile?: string;
  doctorName?: string;
  suggestedSample?: string;
  sourceLabel?: string;
}

interface VetClinicLabsTabProps {
  preselectedPatient?: AnimalPatient | null;
  prefillOrder?: ClinicLabPrefill | null;
  careContextLabel?: string;
  sourceContextLabel?: string | null;
  onBackToCareList?: () => void;
  onClearPreselected?: () => void;
}

function formatLabStatusLabel(status: ClinicLabStatus, flag: ClinicLabFlag): string {
  if (status === 'sample_collected') return 'Collected';
  if (status === 'processing') return 'Processing';
  return `Reported · ${flag.toUpperCase()}`;
}

function getLabStatusTextClass(status: ClinicLabStatus, flag: ClinicLabFlag): string {
  if (status === 'reported') {
    if (flag === 'critical') return 'text-rose-700';
    if (flag === 'abnormal') return 'text-amber-700';
    return 'text-emerald-700';
  }
  if (status === 'processing') return 'text-sky-700';
  return 'text-slate-700';
}

export function VetClinicLabsTab({
  preselectedPatient,
  prefillOrder,
  careContextLabel,
  sourceContextLabel,
  onBackToCareList,
  onClearPreselected,
}: VetClinicLabsTabProps) {
  const { shop, operator, isAdmin, lang, animalPatients, customers, clinicLabReports } = useShop();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClinicLabStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClinicLabCategory>('all');
  const [orderSourceLabel, setOrderSourceLabel] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ClinicLabReport | null>(null);
  const [resultModalItem, setResultModalItem] = useState<ClinicLabReport | null>(null);
  const [slipItem, setSlipItem] = useState<ClinicLabReport | null>(null);
  const [historyTarget, setHistoryTarget] = useState<PatientHistoryTarget | null>(null);

  const openHistoryFor = (r: ClinicLabReport) => {
    const matched = animalPatients.find((p) => {
      if (r.patientId && p.id === r.patientId) return true;
      const sameName = p.animalName.trim().toLowerCase() === r.patientName.trim().toLowerCase();
      const sameOwner =
        (r.customerId && p.customerId && p.customerId === r.customerId) ||
        p.ownerName.trim().toLowerCase() === r.ownerName.trim().toLowerCase();
      return sameName && sameOwner;
    });
    if (matched) {
      setHistoryTarget(patientToHistoryTarget(matched));
    } else {
      setHistoryTarget({
        id: r.patientId,
        animalName: r.patientName,
        species: r.species,
        customerId: r.customerId,
        ownerName: r.ownerName,
        ownerMobile: r.ownerMobile,
      });
    }
  };

  // Order form state
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [species, setSpecies] = useState('Cattle');
  const [customerId, setCustomerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [testCategory, setTestCategory] = useState<ClinicLabCategory>('CBC / Hematology');
  const [testName, setTestName] = useState('Complete Blood Count (CBC)');
  const [sampleType, setSampleType] = useState('EDTA Whole Blood');
  const [collectedDate, setCollectedDate] = useState(todayISO());
  const [reportedDate, setReportedDate] = useState('');
  const [status, setStatus] = useState<ClinicLabStatus>('sample_collected');
  const [resultFlag, setResultFlag] = useState<ClinicLabFlag>('normal');
  const [findings, setFindings] = useState('');
  const [referenceRange, setReferenceRange] = useState('Hb 8-15 g/dL · WBC 4-12k/µL');
  const [vetRemarks, setVetRemarks] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [fee, setFee] = useState('350');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('paid');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Quick result entry state
  const [resStatus, setResStatus] = useState<ClinicLabStatus>('reported');
  const [resFlag, setResFlag] = useState<ClinicLabFlag>('normal');
  const [resDate, setResDate] = useState(todayISO());
  const [resFindings, setResFindings] = useState('');
  const [resRefRange, setResRefRange] = useState('');
  const [resRemarks, setResRemarks] = useState('');
  const [resPayStatus, setResPayStatus] = useState<'paid' | 'pending'>('paid');
  const [resPayMode, setResPayMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [resSaving, setResSaving] = useState(false);
  const [resError, setResError] = useState('');
  const [listError, setListError] = useState('');

  const defaultDoctor = shop ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer';

  useEffect(() => {
    if (preselectedPatient) {
      setEditingOrder(null);
      setOrderSourceLabel('Patient EMR');
      setPatientId(preselectedPatient.id);
      setPatientName(preselectedPatient.animalName);
      setSpecies(preselectedPatient.species);
      setCustomerId(preselectedPatient.customerId || '');
      setOwnerName(preselectedPatient.ownerName);
      setOwnerMobile(preselectedPatient.ownerMobile);
      setTestCategory('CBC / Hematology');
      setTestName('Complete Blood Count (CBC)');
      setSampleType('EDTA Whole Blood');
      setCollectedDate(todayISO());
      setReportedDate('');
      setStatus('sample_collected');
      setResultFlag('normal');
      setFindings('');
      setReferenceRange('Hb 8-15 g/dL · WBC 4-12k/µL');
      setVetRemarks('');
      setDoctorName(defaultDoctor);
      setFee('350');
      setPaymentStatus('paid');
      setPaymentMode('Cash');
      setFormError('');
      setShowOrderModal(true);
      onClearPreselected?.();
    }
  }, [preselectedPatient, defaultDoctor, onClearPreselected]);

  useEffect(() => {
    if (!prefillOrder) return;
    setEditingOrder(null);
    setOrderSourceLabel(prefillOrder.sourceLabel || '');
    setPatientId(prefillOrder.patientId || '');
    setPatientName(prefillOrder.patientName || '');
    setSpecies(prefillOrder.species || 'Cattle');
    setCustomerId(prefillOrder.customerId || '');
    setOwnerName(prefillOrder.ownerName || '');
    setOwnerMobile(prefillOrder.ownerMobile || '');
    setTestCategory('CBC / Hematology');
    setTestName('Complete Blood Count (CBC)');
    setSampleType(prefillOrder.suggestedSample || 'EDTA Whole Blood');
    setCollectedDate(todayISO());
    setReportedDate('');
    setStatus('sample_collected');
    setResultFlag('normal');
    setFindings('');
    setReferenceRange('Hb 8-15 g/dL · WBC 4-12k/µL');
    setVetRemarks(prefillOrder.sourceLabel ? `Ordered from ${prefillOrder.sourceLabel}` : '');
    setDoctorName(prefillOrder.doctorName || defaultDoctor);
    setFee('350');
    setPaymentStatus('pending');
    setPaymentMode('Cash');
    setFormError('');
    setShowOrderModal(true);
    onClearPreselected?.();
  }, [prefillOrder, defaultDoctor, onClearPreselected]);

  const labStats = useMemo(() => {
    let collected = 0;
    let processing = 0;
    let reported = 0;
    let abnormalOrCritical = 0;
    for (const r of clinicLabReports) {
      if (r.status === 'sample_collected') collected++;
      else if (r.status === 'processing') processing++;
      else if (r.status === 'reported') {
        reported++;
        if (r.resultFlag === 'abnormal' || r.resultFlag === 'critical') abnormalOrCritical++;
      }
    }
    return {
      total: clinicLabReports.length,
      collected,
      processing,
      reported,
      abnormalOrCritical,
    };
  }, [clinicLabReports]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clinicLabReports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.testCategory !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.reportCode.toLowerCase().includes(q) ||
        r.patientName.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.testName.toLowerCase().includes(q) ||
        r.testCategory.toLowerCase().includes(q) ||
        r.findings.toLowerCase().includes(q)
      );
    });
  }, [clinicLabReports, searchTerm, statusFilter, categoryFilter]);

  const openNewOrder = () => {
    setEditingOrder(null);
    setOrderSourceLabel('');
    setPatientId('');
    setPatientName('');
    setSpecies('Cattle');
    setCustomerId('');
    setOwnerName('');
    setOwnerMobile('');
    setTestCategory('CBC / Hematology');
    setTestName('Complete Blood Count (CBC)');
    setSampleType('EDTA Whole Blood');
    setCollectedDate(todayISO());
    setReportedDate('');
    setStatus('sample_collected');
    setResultFlag('normal');
    setFindings('');
    setReferenceRange('Hb 8-15 g/dL · WBC 4-12k/µL');
    setVetRemarks('');
    setDoctorName(defaultDoctor);
    setFee('350');
    setPaymentStatus('paid');
    setPaymentMode('Cash');
    setFormError('');
    setShowOrderModal(true);
  };

  const openEditOrder = (r: ClinicLabReport) => {
    setEditingOrder(r);
    setOrderSourceLabel('');
    setPatientId(r.patientId || '');
    setPatientName(r.patientName);
    setSpecies(r.species);
    setCustomerId(r.customerId || '');
    setOwnerName(r.ownerName);
    setOwnerMobile(r.ownerMobile);
    setTestCategory(r.testCategory);
    setTestName(r.testName);
    setSampleType(r.sampleType);
    setCollectedDate(r.collectedDate);
    setReportedDate(r.reportedDate);
    setStatus(r.status);
    setResultFlag(r.resultFlag);
    setFindings(r.findings);
    setReferenceRange(r.referenceRange);
    setVetRemarks(r.vetRemarks);
    setDoctorName(r.doctorName);
    setFee(String(r.fee));
    setPaymentStatus(r.paymentStatus);
    setPaymentMode(r.paymentMode);
    setFormError('');
    setShowOrderModal(true);
  };

  const openResultModal = (r: ClinicLabReport) => {
    setResultModalItem(r);
    setResStatus(r.status === 'sample_collected' ? 'reported' : r.status);
    setResFlag(r.resultFlag);
    setResDate(r.reportedDate || todayISO());
    setResFindings(r.findings);
    setResRefRange(r.referenceRange);
    setResRemarks(r.vetRemarks);
    setResPayStatus(r.paymentStatus);
    setResPayMode(r.paymentMode);
    setResError('');
  };

  const handleCategoryChange = (cat: ClinicLabCategory) => {
    setTestCategory(cat);
    const meta = LAB_CATEGORIES.find((x) => x.category === cat);
    if (meta && !editingOrder) {
      setTestName(cat);
      setSampleType(meta.defaultSample);
      setReferenceRange(meta.defaultRef);
      setFee(meta.defaultFee);
    }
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

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!patientName.trim() || !ownerName.trim() || !testName.trim()) {
      setFormError('Patient name, owner name, and test name are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await saveClinicLabReport(shop, operator, {
        id: editingOrder?.id,
        patientId: patientId || undefined,
        patientName,
        species,
        customerId: customerId || undefined,
        ownerName,
        ownerMobile,
        testCategory,
        testName,
        sampleType,
        collectedDate,
        reportedDate,
        status,
        resultFlag,
        findings,
        referenceRange,
        vetRemarks,
        doctorName: doctorName || defaultDoctor,
        fee: Number(fee) || 0,
        paymentStatus,
        paymentMode,
      });
      setShowOrderModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save lab report.');
    } finally {
      setSaving(false);
    }
  };

  const handleResultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !resultModalItem) return;
    setResSaving(true);
    setResError('');
    try {
      await updateClinicLabResult(shop, operator, resultModalItem, {
        reportedDate: resDate,
        status: resStatus,
        resultFlag: resFlag,
        findings: resFindings,
        referenceRange: resRefRange,
        vetRemarks: resRemarks,
        paymentStatus: resPayStatus,
        paymentMode: resPayMode,
      });
      setResultModalItem(null);
    } catch (err) {
      setResError(err instanceof Error ? err.message : 'Failed to save lab report.');
    } finally {
      setResSaving(false);
    }
  };

  const handleDeleteLabOrder = async (r: ClinicLabReport) => {
    if (!shop || !operator || !isAdmin) return;
    setListError('');
    try {
      await deleteClinicLabReport(shop, operator, r);
      setConfirmDeleteId(null);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to delete lab report.');
      setConfirmDeleteId(null);
    }
  };

  const buildWhatsAppLabUrl = (r: ClinicLabReport): string => {
    if (!shop) return 'https://wa.me/';
    const cleanPhone = (r.ownerMobile || '').replace(/\D/g, '');
    const phone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const text = [
      `*${shop.shopName} — Diagnostic Lab Report*`,
      `Report: ${r.reportCode} · ${r.testName}`,
      `Patient: ${r.patientName} (${r.species}) · Owner: ${r.ownerName}`,
      `Sample: ${r.sampleType || r.testCategory} (${r.collectedDate})`,
      `Status: ${r.status.toUpperCase()} · Result: *${r.resultFlag.toUpperCase()}*`,
      r.findings ? `Findings:\n${r.findings}` : '',
      r.referenceRange ? `Reference: ${r.referenceRange}` : '',
      r.vetRemarks ? `Vet Remarks: ${r.vetRemarks}` : '',
      `Doctor: ${r.doctorName}`,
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
      {/* Compact Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {onBackToCareList && sourceContextLabel && (
            <button
              type="button"
              onClick={onBackToCareList}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {careContextLabel || 'Back'}
            </button>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {lang === 'te' ? 'డయాగ్నోస్టిక్ ల్యాబ్' : 'Diagnostic Lab'}
            </h2>
            {sourceContextLabel && (
              <p className="text-[11px] text-teal-800 font-medium truncate">
                {sourceContextLabel}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={openNewOrder}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          {lang === 'te' ? 'కొత్త ల్యాబ్ టెస్ట్' : 'Order Lab Test'}
        </button>
      </div>

      {/* Hairline 4-Metric Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Lab Orders</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-slate-900">
            {labStats.total}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Pending / In Lab</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-amber-700">
            {labStats.collected + labStats.processing}
            <span className="ml-1.5 text-[11px] font-sans font-normal text-slate-500">
              ({labStats.collected} collected · {labStats.processing} in lab)
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Reported</p>
          <p className="mt-1 font-mono-num tabular-nums text-lg font-bold text-emerald-700">
            {labStats.reported}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Abnormal / Critical</p>
          <p
            className={`mt-1 font-mono-num tabular-nums text-lg font-bold ${
              labStats.abnormalOrCritical > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {labStats.abnormalOrCritical}
          </p>
        </div>
      </div>

      {listError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center justify-between gap-2">
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => setListError('')}
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Single-Surface Filter + Register */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Segmented Status Filter */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 overflow-x-auto no-scrollbar self-start">
            {(
              [
                { id: 'all' as const, label: 'All', count: labStats.total },
                { id: 'sample_collected' as const, label: 'Collected', count: labStats.collected },
                { id: 'processing' as const, label: 'Processing', count: labStats.processing },
                { id: 'reported' as const, label: 'Reported', count: labStats.reported },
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

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search report, test, patient..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ClinicLabCategory)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="all">All Categories</option>
              {LAB_CATEGORIES.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-50/40">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <FlaskConical className="w-5 h-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              No diagnostic lab orders found
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Order hematology, milk CMT, fecal, biochemistry, or imaging tests and track results.
            </p>
            <button
              type="button"
              onClick={openNewOrder}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Order Lab Test
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Card Feed (no horizontal scroll) */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((r) => (
                <div key={r.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-xs text-slate-900 truncate">
                        {r.testName}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {r.patientName} ({r.species}) · {r.ownerName}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${getLabStatusTextClass(
                        r.status,
                        r.resultFlag
                      )}`}
                    >
                      {formatLabStatusLabel(r.status, r.resultFlag)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 font-mono-num">
                    <span className="font-semibold text-slate-700">{r.reportCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{r.collectedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-800">{formatCurrency(r.fee)}</span>
                    <span
                      className={`font-sans font-semibold ${
                        r.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {r.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                    </span>
                  </div>

                  {r.findings && (
                    <p className="text-[11px] text-slate-600 line-clamp-2">{r.findings}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openResultModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3 h-3 text-teal-700" />
                        {r.status === 'reported' ? 'Edit Result' : 'Enter Result'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlipItem(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="w-3 h-3" />
                        Slip
                      </button>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditOrder(r)}
                          title="Edit Lab Order"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === r.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void handleDeleteLabOrder(r);
                              }}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded-md cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[11px] text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(r.id)}
                            title="Delete Report"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Crisp Hairline Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 px-4">Report &amp; Date</th>
                    <th className="py-2.5 px-3">Patient &amp; Owner</th>
                    <th className="py-2.5 px-3">Diagnostic Test</th>
                    <th className="py-2.5 px-3">Status &amp; Findings</th>
                    <th className="py-2.5 px-3">Fee</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-num font-bold text-slate-900">{r.reportCode}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {r.collectedDate}
                          {r.reportedDate ? ` → ${r.reportedDate}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => openHistoryFor(r)}
                          className="font-semibold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                        >
                          {r.patientName}{' '}
                          <span className="font-normal text-slate-600">· {r.species}</span>
                        </button>
                        <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {r.ownerName}
                          {r.ownerMobile ? ` · ${r.ownerMobile}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900">{r.testName}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {r.testCategory}
                          {r.sampleType ? ` · ${r.sampleType}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 max-w-[260px]">
                        <p className={`font-semibold ${getLabStatusTextClass(r.status, r.resultFlag)}`}>
                          {formatLabStatusLabel(r.status, r.resultFlag)}
                        </p>
                        {r.findings && (
                          <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{r.findings}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-mono-num text-slate-900 font-semibold">
                          {formatCurrency(r.fee)}{' '}
                          <span
                            className={`text-[11px] font-sans font-semibold ${
                              r.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            · {r.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {r.doctorName} ·{' '}
                          <span className={getPaymentModeTextClass(r.paymentMode)}>
                            {r.paymentMode}
                          </span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistoryFor(r)}
                            title="View Full Vaccination & Treatment History"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            History
                          </button>
                          <button
                            type="button"
                            onClick={() => openResultModal(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <ClipboardCheck className="w-3 h-3 text-teal-700" />
                            {r.status === 'reported' ? 'Edit Result' : 'Enter Result'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSlipItem(r)}
                            title="Print / Share Lab Report"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditOrder(r)}
                                title="Edit Lab Order"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === r.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void handleDeleteLabOrder(r);
                                    }}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(r.id)}
                                  title="Delete Report"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Order / Edit Lab Test Modal */}
      {showOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {editingOrder
                    ? `Edit Lab Order · ${editingOrder.reportCode}`
                    : orderSourceLabel
                      ? `Order Diagnostic Lab · ${orderSourceLabel}`
                      : 'Order Diagnostic Lab Test'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Record pathology, microscopy, milk mastitis, or imaging workup
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleOrderSubmit} className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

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
                  resetKey={showOrderModal ? editingOrder?.id || 'new' : 'closed'}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Patient Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Species *
                  </label>
                  <input
                    type="text"
                    required
                    value={species}
                    onChange={(e) => setSpecies(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Test Category *
                  </label>
                  <select
                    value={testCategory}
                    onChange={(e) => handleCategoryChange(e.target.value as ClinicLabCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {LAB_CATEGORIES.map((c) => (
                      <option key={c.category} value={c.category}>
                        {c.category}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Test Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={testName}
                    onChange={(e) => setTestName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sample Type
                  </label>
                  <input
                    type="text"
                    value={sampleType}
                    onChange={(e) => setSampleType(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Collected Date
                  </label>
                  <input
                    type="date"
                    required
                    value={collectedDate}
                    onChange={(e) => setCollectedDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClinicLabStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="sample_collected">Sample Collected</option>
                    <option value="processing">Processing</option>
                    <option value="reported">Reported</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Result Flag
                  </label>
                  <select
                    value={resultFlag}
                    onChange={(e) => setResultFlag(e.target.value as ClinicLabFlag)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="abnormal">Abnormal</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ordering Vet *
                  </label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Findings / Values
                </label>
                <textarea
                  rows={2}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder="Enter microscopic / hematology / CMT observations..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reference Range
                  </label>
                  <input
                    type="text"
                    value={referenceRange}
                    onChange={(e) => setReferenceRange(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vet Interpretation
                  </label>
                  <input
                    type="text"
                    value={vetRemarks}
                    onChange={(e) => setVetRemarks(e.target.value)}
                    placeholder="Recommended clinical action..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowOrderModal(false)}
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
                  {editingOrder ? 'Update Lab Order' : 'Save Lab Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Enter Result Modal */}
      {resultModalItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Lab Result · {resultModalItem.reportCode}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {resultModalItem.testName} · {resultModalItem.patientName} ({resultModalItem.ownerName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResultModalItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResultSubmit} className="p-5 space-y-3.5">
              {resError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {resError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={resStatus}
                    disabled={resultModalItem.status === 'reported' && !isAdmin}
                    onChange={(e) => setResStatus(e.target.value as ClinicLabStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    <option value="sample_collected">Sample Collected</option>
                    <option value="processing">Processing</option>
                    <option value="reported">Reported</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Result Flag
                  </label>
                  <select
                    value={resFlag}
                    disabled={resultModalItem.status === 'reported' && !isAdmin}
                    onChange={(e) => setResFlag(e.target.value as ClinicLabFlag)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    <option value="normal">Normal</option>
                    <option value="abnormal">Abnormal</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reported Date
                  </label>
                  <input
                    type="date"
                    disabled={resultModalItem.status === 'reported' && !isAdmin}
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lab Findings
                </label>
                <textarea
                  rows={3}
                  disabled={resultModalItem.status === 'reported' && !isAdmin}
                  value={resFindings}
                  onChange={(e) => setResFindings(e.target.value)}
                  placeholder="Measured values, microscopy findings, quarter CMT scores..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference Range
                </label>
                <input
                  type="text"
                  disabled={resultModalItem.status === 'reported' && !isAdmin}
                  value={resRefRange}
                  onChange={(e) => setResRefRange(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Veterinary Remarks
                </label>
                <textarea
                  rows={2}
                  disabled={resultModalItem.status === 'reported' && !isAdmin}
                  value={resRemarks}
                  onChange={(e) => setResRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={resPayStatus}
                    onChange={(e) => setResPayStatus(e.target.value as 'paid' | 'pending')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={resPayMode}
                    onChange={(e) => setResPayMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResultModalItem(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {resSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Lab Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Diagnostic Report Slip Modal */}
      {slipItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-slate-800">Diagnostic Lab Report Slip</span>
              <div className="flex items-center gap-2">
                <a
                  href={buildWhatsAppLabUrl(slipItem)}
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setSlipItem(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                  aria-label="Close slip"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="border-b border-slate-200 pb-3 flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">{shop.shopName}</h3>
                  <p className="text-[11px] text-slate-500">
                    {shop.address} · Ph: {shop.mobile}
                  </p>
                </div>
                <div className="text-right font-mono-num">
                  <p className="font-bold text-slate-900">{slipItem.reportCode}</p>
                  <p className="text-[11px] text-slate-500">Collected: {slipItem.collectedDate}</p>
                  {slipItem.reportedDate && (
                    <p className="text-[11px] text-slate-500">Reported: {slipItem.reportedDate}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Patient</p>
                  <p className="font-semibold text-slate-900">
                    {slipItem.patientName} ({slipItem.species})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Owner</p>
                  <p className="font-semibold text-slate-900">
                    {slipItem.ownerName} {slipItem.ownerMobile ? `· ${slipItem.ownerMobile}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">
                    Test &amp; Sample
                  </p>
                  <p className="font-medium text-slate-800">
                    {slipItem.testName} ({slipItem.sampleType || slipItem.testCategory})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-600 font-semibold">Result Flag</p>
                  <p
                    className={`font-bold uppercase ${
                      slipItem.resultFlag === 'critical'
                        ? 'text-rose-700'
                        : slipItem.resultFlag === 'abnormal'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {slipItem.resultFlag}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-500">Findings</p>
                  <p className="mt-1 whitespace-pre-line text-slate-800 bg-white border border-slate-200 rounded-lg p-3">
                    {slipItem.findings || 'Pending analysis.'}
                  </p>
                </div>
                {slipItem.referenceRange && (
                  <p className="text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Reference Range:</span>{' '}
                    {slipItem.referenceRange}
                  </p>
                )}
                {slipItem.vetRemarks && (
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500">
                      Veterinary Interpretation
                    </p>
                    <p className="mt-1 text-slate-800">{slipItem.vetRemarks}</p>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <span className="font-mono-num text-slate-600">
                  Lab Fee: {formatCurrency(slipItem.fee)} ({slipItem.paymentStatus.toUpperCase()} ·{' '}
                  {slipItem.paymentMode})
                </span>
                <span className="font-semibold text-slate-900">
                  Verified by {slipItem.doctorName}
                </span>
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
