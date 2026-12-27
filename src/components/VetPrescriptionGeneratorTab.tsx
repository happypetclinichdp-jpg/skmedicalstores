import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Copy,
  Edit3,
  Eye,
  FileText,
  History,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import type { PendingBillingPayload } from './BillingView';
import { buildPendingBillingFromRx } from '../utils/rxToBilling';
import {
  CLINIC_FEES_UPDATED_EVENT,
  ClinicFeePreset,
  getClinicFeePresetDisplayName,
  loadClinicFeePresets,
} from '../utils/clinicFeePresets';
import { useShop } from '../context/ShopContext';
import {
  deleteVetPrescription,
  saveVetPrescription,
  updateVetPrescriptionStatus,
} from '../services/clinicService';
import {
  AnimalPatient,
  ClinicAdmission,
  ClinicAnimalSpecies,
  Customer,
  VetConsultation,
  VetPrescription,
  VetPrescriptionItem,
  VetPrescriptionStatus,
} from '../types';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';
import {
  AnimalPatientHistoryModal,
  PatientHistoryTarget,
  patientToHistoryTarget,
} from './AnimalPatientHistoryModal';
import { todayISO } from '../utils/calculations';
import {
  AlteredStatus,
  RX_BASE_SEX_OPTIONS,
  formatSexDisplay,
  formatSexForRx,
  getAlteredLabel,
  normalizeSexAndAltered,
  parseAnimalDetails,
} from '../utils/animalDetails';
import {
  inferClinicSpecies,
  matchInventoryForDrug,
  VET_DOSAGE_FORMULARY,
} from '../data/vetDosageFormulary';
import {
  buildDigitalRxWhatsAppText,
  buildDigitalRxWhatsAppUrl,
  deleteCustomRxTemplate,
  formularyDrugToRxItem,
  loadCustomRxTemplates,
  PRE_SAVED_VET_DOSAGE_TEMPLATES,
  resolveTemplateRuleToRxItem,
  saveCustomRxTemplate,
  VetDosageTemplate,
} from '../data/vetPrescriptionTemplates';
import { VetDosageCalculatorPanel } from './VetDosageCalculatorPanel';

const DEFAULT_LOGO_PATH = '/src/assets/images/sk_vet_logo_1795198075347.jpg';

const SPECIES_OPTIONS: ClinicAnimalSpecies[] = [
  'Cattle',
  'Buffalo',
  'Goat',
  'Sheep',
  'Dog',
  'Cat',
  'Horse',
  'Poultry Flock',
  'Other',
];

const ROUTE_SUGGESTIONS = [
  'Deep IM',
  'IM / Slow IV',
  'Slow IV',
  'SC only',
  'PO (Oral)',
  'PO (With food)',
  'PO (In drinking water)',
  'Intramammary',
  'Topical',
  'Ophthalmic',
];

const FREQUENCY_SUGGESTIONS = [
  'OD (q24h)',
  'BID (q12h)',
  'TID (q8h)',
  'q48h',
  'Single dose',
  'Twice weekly',
];

type LetterheadMode = 'full' | 'preprinted';
type LetterheadTheme = 'teal' | 'navy' | 'monochrome';
type RxWorkspaceView = 'builder' | 'history';
type RxInitialViewProp = 'builder' | 'calculator' | 'history';

interface VetPrescriptionGeneratorTabProps {
  preselectedPatient?: AnimalPatient | null;
  preselectedConsultation?: VetConsultation | null;
  preselectedAdmission?: ClinicAdmission | null;
  initialSubView?: RxInitialViewProp | null;
  careContextLabel?: string;
  sourceContextLabel?: string | null;
  onBackToCareList?: () => void;
  onConsumeInitialSubView?: () => void;
  onClearPreselected?: () => void;
  onSendToBilling?: (payload: PendingBillingPayload) => void;
}

function addDaysISO(baseISO: string, days: number): string {
  if (!days || days <= 0) return '';
  const dt = new Date(`${baseISO || todayISO()}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyMedicineItem(): VetPrescriptionItem {
  return {
    medicineName: '',
    genericOrBrand: '',
    dosage: '',
    route: 'Deep IM',
    frequency: 'OD (q24h)',
    duration: '3 days',
    instructions: '',
    withdrawalNote: '',
  };
}

function doctorPrefsKey(shopId: string): string {
  return `sk_vet_rx_doctor_prefs_${shopId}`;
}

function loadDoctorPrefs(shopId: string): { qualification: string; regNo: string } {
  if (typeof window === 'undefined' || !shopId) {
    return { qualification: 'B.V.Sc. & A.H., M.V.Sc.', regNo: '' };
  }
  try {
    const raw = localStorage.getItem(doctorPrefsKey(shopId));
    if (!raw) return { qualification: 'B.V.Sc. & A.H., M.V.Sc.', regNo: '' };
    const parsed = JSON.parse(raw);
    return {
      qualification:
        typeof parsed.qualification === 'string'
          ? parsed.qualification
          : 'B.V.Sc. & A.H., M.V.Sc.',
      regNo: typeof parsed.regNo === 'string' ? parsed.regNo : '',
    };
  } catch {
    return { qualification: 'B.V.Sc. & A.H., M.V.Sc.', regNo: '' };
  }
}

function persistDoctorPrefs(shopId: string, qualification: string, regNo: string): void {
  if (typeof window === 'undefined' || !shopId) return;
  try {
    localStorage.setItem(doctorPrefsKey(shopId), JSON.stringify({ qualification, regNo }));
  } catch {
    // Ignore storage errors
  }
}

export function VetPrescriptionGeneratorTab({
  preselectedPatient,
  preselectedConsultation,
  preselectedAdmission,
  initialSubView,
  careContextLabel,
  sourceContextLabel,
  onBackToCareList,
  onConsumeInitialSubView,
  onClearPreselected,
  onSendToBilling,
}: VetPrescriptionGeneratorTabProps) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    customers,
    animalPatients,
    vetPrescriptions,
    products,
    batches,
  } = useShop();

  const [activeSubView, setActiveSubView] = useState<RxWorkspaceView>(
    initialSubView === 'history' ? 'history' : 'builder'
  );
  const [mobileView, setMobileView] = useState<'edit' | 'preview'>('edit');
  const [clinicFeePresets, setClinicFeePresets] = useState<ClinicFeePreset[]>(() =>
    loadClinicFeePresets(shop?.id)
  );
  const [selectedFeePresetId, setSelectedFeePresetId] = useState<string>(
    () => loadClinicFeePresets(shop?.id)[0]?.id || 'none'
  );

  useEffect(() => {
    const syncPresets = () => {
      const next = loadClinicFeePresets(shop?.id);
      setClinicFeePresets(next);
      setSelectedFeePresetId((prev) =>
        prev === 'none' || next.some((p) => p.id === prev) ? prev : next[0]?.id || 'none'
      );
    };
    syncPresets();
    window.addEventListener(CLINIC_FEES_UPDATED_EVENT, syncPresets);
    return () => window.removeEventListener(CLINIC_FEES_UPDATED_EVENT, syncPresets);
  }, [shop?.id]);

  const activeFeePreset = useMemo(
    () =>
      selectedFeePresetId === 'none'
        ? null
        : clinicFeePresets.find((p) => p.id === selectedFeePresetId) || null,
    [clinicFeePresets, selectedFeePresetId]
  );

  const [showDoseCalculatorModal, setShowDoseCalculatorModal] = useState(
    initialSubView === 'calculator'
  );
  const [historyTarget, setHistoryTarget] = useState<PatientHistoryTarget | null>(null);

  const openHistoryForRx = (rx: VetPrescription) => {
    const matched = animalPatients.find((p) => {
      if (rx.patientId && p.id === rx.patientId) return true;
      const sameName = p.animalName.trim().toLowerCase() === rx.patientName.trim().toLowerCase();
      const sameOwner =
        (rx.customerId && p.customerId && p.customerId === rx.customerId) ||
        p.ownerName.trim().toLowerCase() === rx.ownerName.trim().toLowerCase();
      return sameName && sameOwner;
    });
    if (matched) {
      setHistoryTarget(patientToHistoryTarget(matched));
    } else {
      setHistoryTarget({
        id: rx.patientId,
        animalName: rx.patientName,
        species: rx.species,
        breed: rx.breed,
        sex: rx.sex,
        ageText: rx.ageText,
        weightKg: rx.weightKg,
        tagOrMicrochip: rx.tagOrMicrochip,
        customerId: rx.customerId,
        ownerName: rx.ownerName,
        ownerMobile: rx.ownerMobile,
        villageTown: rx.villageTown,
      });
    }
  };

  const [letterheadMode, setLetterheadMode] = useState<LetterheadMode>('full');
  const [letterheadTheme, setLetterheadTheme] = useState<LetterheadTheme>('navy');
  const [logoError, setLogoError] = useState(false);

  // Progressive disclosure toggles
  const [showMorePatientDetails, setShowMorePatientDetails] = useState(false);
  const [showTemplateDrawer, setShowTemplateDrawer] = useState(false);

  // Template browser state
  const [templateSpeciesFilter, setTemplateSpeciesFilter] = useState<'all' | ClinicAnimalSpecies>('all');
  const [templateSearch, setTemplateSearch] = useState('');
  const [customTemplates, setCustomTemplates] = useState<VetDosageTemplate[]>(() =>
    shop ? loadCustomRxTemplates(shop.id) : []
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [showSaveTemplateBox, setShowSaveTemplateBox] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [formularyDrugId, setFormularyDrugId] = useState(VET_DOSAGE_FORMULARY[0].id);

  // Prescription builder state
  const [editingRxId, setEditingRxId] = useState<string | null>(null);
  const [editingRxCode, setEditingRxCode] = useState<string>('');
  const [prescriptionDate, setPrescriptionDate] = useState(todayISO());
  const [status, setStatus] = useState<VetPrescriptionStatus>('active');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [consultationId, setConsultationId] = useState('');

  const [patientName, setPatientName] = useState('');
  const [species, setSpecies] = useState<ClinicAnimalSpecies>('Cattle');
  const [breed, setBreed] = useState('');
  const [sex, setSex] = useState('Female');
  const [altered, setAltered] = useState<AlteredStatus>('No');
  const [ageText, setAgeText] = useState('');
  const [weightKg, setWeightKg] = useState('420');
  const [tagOrMicrochip, setTagOrMicrochip] = useState('');

  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [villageTown, setVillageTown] = useState('');

  const defaultDoctor = shop ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer';
  const [doctorName, setDoctorName] = useState(defaultDoctor);
  const [doctorQualification, setDoctorQualification] = useState(() =>
    shop ? loadDoctorPrefs(shop.id).qualification : 'B.V.Sc. & A.H., M.V.Sc.'
  );
  const [doctorRegNo, setDoctorRegNo] = useState(() =>
    shop ? loadDoctorPrefs(shop.id).regNo : ''
  );

  const [temperature, setTemperature] = useState('');
  const [pulseResp, setPulseResp] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [items, setItems] = useState<VetPrescriptionItem[]>([createEmptyMedicineItem()]);
  const [advice, setAdvice] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [templateName, setTemplateName] = useState('');

  // UI feedback states
  const [saving, setSaving] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    kind: 'ok' | 'err';
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // History filter & confirm states
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | VetPrescriptionStatus>('all');
  const [historySpeciesFilter, setHistorySpeciesFilter] = useState<'all' | ClinicAnimalSpecies>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialSubView) return;
    if (initialSubView === 'calculator') {
      setActiveSubView('builder');
      setMobileView('edit');
      setShowDoseCalculatorModal(true);
    } else if (initialSubView === 'history') {
      setActiveSubView('history');
      setShowDoseCalculatorModal(false);
    } else {
      setActiveSubView('builder');
      setShowDoseCalculatorModal(false);
    }
    onConsumeInitialSubView?.();
  }, [initialSubView, onConsumeInitialSubView]);

  useEffect(() => {
    if (!shop) return;
    setCustomTemplates(loadCustomRxTemplates(shop.id));
    const prefs = loadDoctorPrefs(shop.id);
    setDoctorQualification(prefs.qualification);
    setDoctorRegNo(prefs.regNo);
    setDoctorName((prev) => prev || `Dr. ${shop.ownerName}`);
  }, [shop?.id, shop?.ownerName]);

  const showToast = (
    kind: 'ok' | 'err',
    text: string,
    action?: { label: string; onClick: () => void }
  ) => {
    setFeedbackBanner({
      kind,
      text,
      actionLabel: action?.label,
      onAction: action?.onClick,
    });
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  // Pre-fill from Patient EMR quick action
  useEffect(() => {
    if (!preselectedPatient) return;
    setActiveSubView('builder');
    if (initialSubView === 'calculator') {
      setShowDoseCalculatorModal(true);
    }
    setEditingRxId(null);
    setEditingRxCode('');
    setSelectedPatientId(preselectedPatient.id);
    setSelectedCustomerId(preselectedPatient.customerId || '');
    setConsultationId('');
    setPatientName(preselectedPatient.animalName);
    setSpecies(preselectedPatient.species);
    setBreed(preselectedPatient.breed || '');
    const normPatientSex = normalizeSexAndAltered(preselectedPatient.sex);
    setSex(
      normPatientSex.sex === 'Male' || normPatientSex.sex === 'Female'
        ? normPatientSex.sex
        : normPatientSex.sex
          ? 'Flock'
          : 'Female'
    );
    setAltered(normPatientSex.sex === 'Male' || normPatientSex.sex === 'Female' ? normPatientSex.altered : '');
    setAgeText(preselectedPatient.ageText || '');
    setWeightKg(preselectedPatient.weightKg > 0 ? String(preselectedPatient.weightKg) : '');
    setTagOrMicrochip(preselectedPatient.tagOrMicrochip || '');
    setOwnerName(preselectedPatient.ownerName);
    setOwnerMobile(preselectedPatient.ownerMobile);
    setVillageTown(preselectedPatient.villageTown);
    setTemplateSpeciesFilter(preselectedPatient.species);
    onClearPreselected?.();
  }, [preselectedPatient, initialSubView, onClearPreselected]);

  // Pre-fill from OPD / Online / Home Visit Consultation row
  useEffect(() => {
    if (!preselectedConsultation) return;
    setActiveSubView('builder');
    setMobileView('edit');
    setEditingRxId(null);
    setEditingRxCode('');
    setConsultationId(preselectedConsultation.id);
    setSelectedCustomerId(preselectedConsultation.customerId || '');
    setSelectedPatientId('');
    const parsed = parseAnimalDetails(preselectedConsultation.animalDetails);
    const inferredSpecies = inferClinicSpecies(preselectedConsultation.animalCategory);
    setPatientName(parsed.name || `${inferredSpecies} Patient`);
    setSpecies(inferredSpecies);
    setBreed(parsed.breed || '');
    setSex(
      parsed.sex === 'Male' || parsed.sex === 'Female'
        ? parsed.sex
        : parsed.sex
          ? 'Flock'
          : 'Female'
    );
    setAltered(parsed.sex === 'Male' || parsed.sex === 'Female' ? parsed.altered : '');
    setAgeText(parsed.age || '');
    const parsedWtMatch = (parsed.weight || '').match(/(\d+(?:\.\d+)?)/);
    const wtMatch =
      parsedWtMatch || (preselectedConsultation.animalDetails || '').match(/(\d+(?:\.\d+)?)\s*kg/i);
    if (wtMatch) {
      setWeightKg(wtMatch[1]);
    }
    setTagOrMicrochip(parsed.tag || '');
    setOwnerName(preselectedConsultation.customerName || '');
    setOwnerMobile(preselectedConsultation.customerMobile || '');
    setVillageTown(preselectedConsultation.villageTown || '');
    setDoctorName(preselectedConsultation.doctorName || defaultDoctor);
    setSymptoms(preselectedConsultation.symptoms || preselectedConsultation.chiefComplaint || '');
    setDiagnosis(
      preselectedConsultation.tentativeDiagnosis ||
        preselectedConsultation.diagnosis ||
        preselectedConsultation.confirmatoryDiagnosis ||
        ''
    );
    setTemperature(preselectedConsultation.vitals || '');
    setAdvice(preselectedConsultation.preventiveMeasures || '');
    setFollowUpDate(preselectedConsultation.followUpDate || '');
    setTemplateSpeciesFilter(inferredSpecies);
    onClearPreselected?.();
  }, [preselectedConsultation, defaultDoctor, onClearPreselected]);

  // Pre-fill from IPD / Surgery Admission row
  useEffect(() => {
    if (!preselectedAdmission) return;
    setActiveSubView('builder');
    setMobileView('edit');
    setEditingRxId(null);
    setEditingRxCode('');
    setConsultationId('');
    setSelectedPatientId(preselectedAdmission.patientId || '');
    setSelectedCustomerId(preselectedAdmission.customerId || '');
    const inferredSpecies = inferClinicSpecies(preselectedAdmission.species);
    setPatientName(preselectedAdmission.patientName || `${inferredSpecies} Patient`);
    setSpecies(inferredSpecies);
    setBreed('');
    setSex('Female');
    setAltered('No');
    setAgeText('');
    setTagOrMicrochip('');
    setOwnerName(preselectedAdmission.ownerName || '');
    setOwnerMobile(preselectedAdmission.ownerMobile || '');
    setVillageTown('');
    setDoctorName(preselectedAdmission.doctorName || defaultDoctor);
    setSymptoms(preselectedAdmission.progressNotes || '');
    setDiagnosis(preselectedAdmission.procedureOrReason || '');
    setTemperature('');
    setAdvice(preselectedAdmission.dischargeSummary || '');
    setFollowUpDate('');
    setTemplateSpeciesFilter(inferredSpecies);
    onClearPreselected?.();
  }, [preselectedAdmission, defaultDoctor, onClearPreselected]);

  const numericWeightKg = useMemo(() => {
    const n = Number(weightKg);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [weightKg]);

  const selectedPatientObj = useMemo(
    () => (selectedPatientId ? animalPatients.find((p) => p.id === selectedPatientId) || null : null),
    [animalPatients, selectedPatientId]
  );

  const allTemplates = useMemo(
    () => [...customTemplates, ...PRE_SAVED_VET_DOSAGE_TEMPLATES],
    [customTemplates]
  );

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return allTemplates.filter((tpl) => {
      if (templateSpeciesFilter !== 'all' && !tpl.species.includes(templateSpeciesFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.diagnosis.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.species.some((s) => s.toLowerCase().includes(q)) ||
        tpl.items.some((i) => i.medicineName.toLowerCase().includes(q))
      );
    });
  }, [allTemplates, templateSpeciesFilter, templateSearch]);

  const activeTemplateObj = useMemo(
    () => (activeTemplateId ? allTemplates.find((t) => t.id === activeTemplateId) || null : null),
    [allTemplates, activeTemplateId]
  );

  const selectedFormularyDrug = useMemo(
    () =>
      VET_DOSAGE_FORMULARY.find((d) => d.id === formularyDrugId) || VET_DOSAGE_FORMULARY[0],
    [formularyDrugId]
  );

  const selectedFormularyStock = useMemo(
    () => matchInventoryForDrug(selectedFormularyDrug, products, batches),
    [selectedFormularyDrug, products, batches]
  );

  const historySummary = useMemo(() => {
    const today = todayISO();
    let active = 0;
    let dispensed = 0;
    let todayCount = 0;
    for (const rx of vetPrescriptions) {
      if (rx.status === 'active') active += 1;
      if (rx.status === 'dispensed') dispensed += 1;
      if (rx.prescriptionDate === today) todayCount += 1;
    }
    return {
      total: vetPrescriptions.length,
      active,
      dispensed,
      todayCount,
    };
  }, [vetPrescriptions]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return vetPrescriptions.filter((rx) => {
      if (historyStatusFilter !== 'all' && rx.status !== historyStatusFilter) return false;
      if (historySpeciesFilter !== 'all' && rx.species !== historySpeciesFilter) return false;
      if (!q) return true;
      return (
        (rx.rxCode || '').toLowerCase().includes(q) ||
        (rx.patientName || '').toLowerCase().includes(q) ||
        (rx.ownerName || '').toLowerCase().includes(q) ||
        (rx.ownerMobile || '').toLowerCase().includes(q) ||
        (rx.species || '').toLowerCase().includes(q) ||
        (rx.diagnosis || '').toLowerCase().includes(q) ||
        (rx.items || []).some((i) => (i.medicineName || '').toLowerCase().includes(q))
      );
    });
  }, [vetPrescriptions, historySearch, historyStatusFilter, historySpeciesFilter]);

  const handlePickPatient = (patId: string) => {
    setSelectedPatientId(patId);
    const pat = animalPatients.find((p) => p.id === patId);
    if (!pat) return;
    setPatientName(pat.animalName);
    setSpecies(pat.species);
    setBreed(pat.breed || '');
    const normPatSex = normalizeSexAndAltered(pat.sex);
    setSex(
      normPatSex.sex === 'Male' || normPatSex.sex === 'Female'
        ? normPatSex.sex
        : normPatSex.sex
          ? 'Flock'
          : 'Female'
    );
    setAltered(normPatSex.sex === 'Male' || normPatSex.sex === 'Female' ? normPatSex.altered : '');
    setAgeText(pat.ageText || '');
    setWeightKg(pat.weightKg > 0 ? String(pat.weightKg) : '');
    setTagOrMicrochip(pat.tagOrMicrochip || '');
    setSelectedCustomerId(pat.customerId || '');
    setOwnerName(pat.ownerName);
    setOwnerMobile(pat.ownerMobile);
    setVillageTown(pat.villageTown);
    setTemplateSpeciesFilter(pat.species);
  };

  const handlePickCustomer = (custId: string, customerObj?: Customer) => {
    setSelectedCustomerId(custId);
    const cust = customerObj || customers.find((c) => c.id === custId);
    if (!cust) {
      if (!custId) setOwnerName('');
      return;
    }
    setOwnerName(cust.name);
    setOwnerMobile(cust.mobile);
    setVillageTown(cust.villageTown);
    if (!patientName.trim()) {
      const parsed = parseAnimalDetails(cust.animalDetails);
      const inferred = inferClinicSpecies(cust.animalCategory);
      setSpecies(inferred);
      setPatientName(parsed.name || `${inferred} Patient`);
      setBreed(parsed.breed || '');
      setAgeText(parsed.age || '');
      if (parsed.sex) {
        setSex(parsed.sex === 'Male' || parsed.sex === 'Female' ? parsed.sex : 'Flock');
        setAltered(parsed.sex === 'Male' || parsed.sex === 'Female' ? parsed.altered : '');
      }
      setTemplateSpeciesFilter(inferred);
    }
  };

  const handleApplyTemplate = (tpl: VetDosageTemplate) => {
    const effectiveWeight = numericWeightKg > 0 ? numericWeightKg : tpl.defaultWeightKg;
    if (numericWeightKg <= 0 && tpl.defaultWeightKg > 0) {
      setWeightKg(String(tpl.defaultWeightKg));
    }
    if (!tpl.species.includes(species) && tpl.species.length > 0) {
      setSpecies(tpl.species[0]);
    }
    const computedItems = tpl.items.map((rule) =>
      resolveTemplateRuleToRxItem(rule, effectiveWeight)
    );
    setItems(computedItems.length > 0 ? computedItems : [createEmptyMedicineItem()]);
    setSymptoms(tpl.symptomsSummary);
    setDiagnosis(tpl.diagnosis);
    setAdvice(tpl.advice);
    if (tpl.followUpDays > 0) {
      setFollowUpDate(addDaysISO(prescriptionDate, tpl.followUpDays));
    }
    setActiveTemplateId(tpl.id);
    setTemplateName(tpl.name);
    setShowTemplateDrawer(false);
    showToast(
      'ok',
      `Applied "${tpl.name}" (${computedItems.length} ${computedItems.length === 1 ? 'medicine' : 'medicines'} auto-dosed for ${effectiveWeight} kg).`
    );
  };

  const handleRecalculateForWeight = () => {
    if (!activeTemplateObj) return;
    const effectiveWeight = numericWeightKg > 0 ? numericWeightKg : activeTemplateObj.defaultWeightKg;
    const recalculated = activeTemplateObj.items.map((rule) =>
      resolveTemplateRuleToRxItem(rule, effectiveWeight)
    );
    setItems(recalculated);
    showToast('ok', `Recalculated "${activeTemplateObj.name}" doses for ${effectiveWeight} kg.`);
  };

  const handleAddFormularyDrug = () => {
    const effectiveWeight = numericWeightKg > 0 ? numericWeightKg : 25;
    const rxItem = formularyDrugToRxItem(selectedFormularyDrug, species, effectiveWeight);
    setItems((prev) => {
      const cleaned = prev.filter((it) => it.medicineName.trim().length > 0);
      return [...cleaned, rxItem];
    });
    showToast(
      'ok',
      `Added ${selectedFormularyDrug.genericName} (${rxItem.dosage}) to prescription.`
    );
  };

  const handleAddFromCalculator = (rxItem: VetPrescriptionItem) => {
    setItems((prev) => {
      const cleaned = prev.filter((it) => it.medicineName.trim().length > 0);
      return [...cleaned, rxItem];
    });
    setShowDoseCalculatorModal(false);
    setActiveSubView('builder');
    showToast('ok', `Added ${rxItem.medicineName} (${rxItem.dosage}) to prescription.`);
  };

  const handleSaveAsCustomTemplate = () => {
    if (!shop) return;
    const cleanName = newTemplateName.trim();
    const validItems = items.filter((it) => it.medicineName.trim().length > 0);
    if (!cleanName) {
      showToast('err', 'Enter a template name first.');
      return;
    }
    if (validItems.length === 0) {
      showToast('err', 'Add at least one medicine line before saving a template.');
      return;
    }

    const customTpl: VetDosageTemplate = {
      id: `custom_tpl_${Date.now()}`,
      name: cleanName.slice(0, 80),
      category: 'Custom Clinic',
      species: [species],
      defaultWeightKg: numericWeightKg > 0 ? numericWeightKg : 100,
      symptomsSummary: symptoms.trim(),
      diagnosis: diagnosis.trim(),
      advice: advice.trim(),
      followUpDays: 3,
      isCustom: true,
      items: validItems.map((it) => ({
        medicineName: it.medicineName.trim(),
        genericOrBrand: it.genericOrBrand.trim(),
        fixedDose: it.dosage.trim() || 'As directed',
        route: it.route.trim() || 'PO (Oral)',
        frequency: it.frequency.trim() || 'OD (q24h)',
        duration: it.duration.trim() || '3 days',
        instructions: it.instructions.trim(),
        withdrawalNote: it.withdrawalNote.trim() || 'None',
      })),
    };

    const next = saveCustomRxTemplate(shop.id, customTpl);
    setCustomTemplates(next);
    setNewTemplateName('');
    setShowSaveTemplateBox(false);
    setActiveTemplateId(customTpl.id);
    setTemplateName(customTpl.name);
    showToast('ok', `Saved custom template "${customTpl.name}".`);
  };

  const handleDeleteCustomTemplate = (tplId: string) => {
    if (!shop) return;
    const next = deleteCustomRxTemplate(shop.id, tplId);
    setCustomTemplates(next);
    if (activeTemplateId === tplId) {
      setActiveTemplateId(null);
    }
    showToast('ok', 'Removed custom template.');
  };

  const handleUpdateItem = (index: number, field: keyof VetPrescriptionItem, value: string) => {
    setItems((prev) =>
      prev.map((it, idx) => (idx === index ? { ...it, [field]: value } : it))
    );
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => {
      if (prev.length <= 1) return [createEmptyMedicineItem()];
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleResetBlank = () => {
    setEditingRxId(null);
    setEditingRxCode('');
    setPrescriptionDate(todayISO());
    setStatus('active');
    setSelectedPatientId('');
    setSelectedCustomerId('');
    setConsultationId('');
    setPatientName('');
    setBreed('');
    setAgeText('');
    setTagOrMicrochip('');
    setOwnerName('');
    setOwnerMobile('');
    setVillageTown('');
    setTemperature('');
    setPulseResp('');
    setSymptoms('');
    setDiagnosis('');
    setItems([createEmptyMedicineItem()]);
    setAdvice('');
    setFollowUpDate('');
    setActiveTemplateId(null);
    setTemplateName('');
  };

  const handleSendCurrentToBilling = () => {
    if (!onSendToBilling) return;
    const payload = buildPendingBillingFromRx({
      rxCode: editingRxCode || undefined,
      patientName,
      customerId: selectedCustomerId || undefined,
      ownerName,
      ownerMobile,
      villageTown,
      items,
      products,
      batches,
      consultationFeePreset: activeFeePreset,
    });
    onSendToBilling(payload);
  };

  const handleSendSavedRxToBilling = (rx: VetPrescription) => {
    if (!onSendToBilling) return;
    const payload = buildPendingBillingFromRx({
      rxCode: rx.rxCode,
      patientName: rx.patientName,
      customerId: rx.customerId,
      ownerName: rx.ownerName,
      ownerMobile: rx.ownerMobile,
      villageTown: rx.villageTown,
      items: rx.items,
      products,
      batches,
      consultationFeePreset: activeFeePreset,
    });
    onSendToBilling(payload);
  };

  const handleLoadPrescription = (rx: VetPrescription, mode: 'edit' | 'duplicate' | 'print') => {
    setActiveSubView('builder');
    if (mode === 'print') {
      setMobileView('preview');
    } else {
      setMobileView('edit');
    }
    if (mode === 'duplicate') {
      setEditingRxId(null);
      setEditingRxCode('');
      setPrescriptionDate(todayISO());
      setStatus('active');
    } else {
      setEditingRxId(rx.id);
      setEditingRxCode(rx.rxCode);
      setPrescriptionDate(rx.prescriptionDate);
      setStatus(rx.status);
    }
    setSelectedPatientId(rx.patientId || '');
    setSelectedCustomerId(rx.customerId || '');
    setConsultationId(rx.consultationId || '');
    setPatientName(rx.patientName);
    setSpecies(rx.species);
    setBreed(rx.breed || '');
    const normRxSex = normalizeSexAndAltered(rx.sex);
    setSex(
      normRxSex.sex === 'Male' || normRxSex.sex === 'Female'
        ? normRxSex.sex
        : normRxSex.sex
          ? 'Flock'
          : 'Female'
    );
    setAltered(normRxSex.sex === 'Male' || normRxSex.sex === 'Female' ? normRxSex.altered : '');
    setAgeText(rx.ageText || '');
    setWeightKg(rx.weightKg > 0 ? String(rx.weightKg) : '');
    setTagOrMicrochip(rx.tagOrMicrochip || '');
    setOwnerName(rx.ownerName);
    setOwnerMobile(rx.ownerMobile);
    setVillageTown(rx.villageTown);
    setDoctorName(rx.doctorName || defaultDoctor);
    setDoctorQualification(rx.doctorQualification || '');
    setDoctorRegNo(rx.doctorRegNo || '');
    setTemperature(rx.temperature || '');
    setPulseResp(rx.pulseResp || '');
    setSymptoms(rx.symptoms || '');
    setDiagnosis(rx.diagnosis || '');
    setItems(
      rx.items.length > 0 ? rx.items.map((it) => ({ ...it })) : [createEmptyMedicineItem()]
    );
    setAdvice(rx.advice || '');
    setFollowUpDate(rx.followUpDate || '');
    setTemplateName(rx.templateName || '');
    setActiveTemplateId(null);

    if (mode === 'print') {
      window.setTimeout(() => {
        window.print();
      }, 180);
    }
  };

  const handleSavePrescription = async (andPrint = false) => {
    if (!shop || !operator) return;
    const validItems = items.filter((it) => it.medicineName.trim().length > 0);
    if (!patientName.trim()) {
      showToast('err', 'Please enter the Patient / Animal Name.');
      return;
    }
    if (!ownerName.trim()) {
      showToast('err', 'Please enter the Customer Name.');
      return;
    }
    if (validItems.length === 0) {
      showToast('err', 'Please add at least one prescribed medicine.');
      return;
    }

    persistDoctorPrefs(shop.id, doctorQualification.trim(), doctorRegNo.trim());

    setSaving(true);
    try {
      const result = await saveVetPrescription(shop, operator, {
        id: editingRxId || undefined,
        prescriptionDate,
        status,
        patientId: selectedPatientId || undefined,
        customerId: selectedCustomerId || undefined,
        consultationId: consultationId || undefined,
        patientName,
        species,
        breed,
        sex: formatSexForRx(sex, altered),
        ageText,
        weightKg: numericWeightKg,
        tagOrMicrochip,
        ownerName,
        ownerMobile,
        villageTown,
        doctorName,
        doctorQualification,
        doctorRegNo,
        temperature,
        pulseResp,
        symptoms,
        diagnosis,
        items: validItems,
        advice,
        followUpDate,
        templateName,
      });

      setEditingRxId(result.id);
      if (!editingRxCode) {
        setEditingRxCode(result.rxCode);
      }

      showToast(
        'ok',
        editingRxId
          ? `Updated prescription ${editingRxCode || result.rxCode}.`
          : `Saved prescription ${result.rxCode} to clinic records.`
      );

      if (andPrint) {
        window.setTimeout(() => {
          window.print();
        }, 160);
      }
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save prescription.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (rx: VetPrescription, nextStatus: VetPrescriptionStatus) => {
    if (!shop || !operator) return;
    setBusyId(rx.id);
    try {
      await updateVetPrescriptionStatus(shop, operator, rx, nextStatus);
      showToast('ok', `Rx ${rx.rxCode} marked as ${nextStatus}.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePrescription = async (rx: VetPrescription) => {
    if (!shop || !operator || !isAdmin) return;
    setBusyId(rx.id);
    try {
      await deleteVetPrescription(shop, operator, rx);
      if (editingRxId === rx.id) {
        handleResetBlank();
      }
      setConfirmDeleteId(null);
      showToast('ok', `Deleted prescription ${rx.rxCode}.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to delete prescription.');
    } finally {
      setBusyId(null);
    }
  };

  if (!shop || !operator) return null;

  const validPreviewItems = items.filter((it) => it.medicineName.trim().length > 0);
  const withdrawalAlerts = validPreviewItems
    .map((it) => ({ med: it.medicineName, note: (it.withdrawalNote || '').trim() }))
    .filter(
      (w) =>
        w.note.length > 0 &&
        w.note.toLowerCase() !== 'none' &&
        !w.note.toLowerCase().startsWith('n/a')
    );

  const previewRxPayload = {
    rxCode: editingRxCode || 'DRAFT-RX',
    prescriptionDate,
    patientName: patientName.trim() || 'Patient Name',
    species,
    breed: breed.trim(),
    weightKg: numericWeightKg,
    ownerName: ownerName.trim() || 'Owner Name',
    ownerMobile: ownerMobile.trim(),
    doctorName: doctorName.trim() || defaultDoctor,
    doctorQualification: doctorQualification.trim(),
    diagnosis: diagnosis.trim(),
    items: validPreviewItems,
    advice: advice.trim(),
    followUpDate: followUpDate.trim(),
  };

  const handleCopyRxText = async () => {
    const text = buildDigitalRxWhatsAppText(previewRxPayload, shop);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      showToast('err', 'Clipboard permission unavailable.');
    }
  };

  const themeStyles =
    letterheadTheme === 'navy'
      ? {
          headerBg: 'bg-slate-900 text-white',
          accentText: 'text-slate-900',
          accentBorder: 'border-slate-900',
          rxSymbol: 'text-slate-900',
          softPanel: 'bg-slate-50 border-slate-200',
        }
      : letterheadTheme === 'monochrome'
        ? {
            headerBg: 'bg-white text-slate-950 border-b-2 border-slate-900',
            accentText: 'text-slate-950',
            accentBorder: 'border-slate-900',
            rxSymbol: 'text-slate-950',
            softPanel: 'bg-white border-slate-300',
          }
        : {
            headerBg: 'bg-teal-800 text-white',
            accentText: 'text-teal-800',
            accentBorder: 'border-teal-700',
            rxSymbol: 'text-teal-800',
            softPanel: 'bg-teal-50/40 border-teal-200',
          };

  const extraDetailsSummary = [
    doctorName.trim() || defaultDoctor,
    prescriptionDate,
    breed.trim() || null,
    temperature.trim() ? `Temp ${temperature.trim()}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-4">
      {/* Unified 2-Tab Workspace Bar (No-Print) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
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

          {/* Merged 2-Tab Bar: Write Rx (with built-in Dose Calculator) + Saved Rx */}
          <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubView('builder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeSubView === 'builder'
                  ? 'bg-white text-teal-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText
                className={`w-3.5 h-3.5 ${
                  activeSubView === 'builder' ? 'text-teal-700' : 'text-slate-500'
                }`}
              />
              {lang === 'te' ? 'ప్రిస్క్రిప్షన్ రాయండి' : 'Write Rx'}
              {validPreviewItems.length > 0 && (
                <span className="font-mono-num tabular-nums text-[11px] opacity-75">
                  ({validPreviewItems.length})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeSubView === 'history'
                  ? 'bg-white text-teal-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History
                className={`w-3.5 h-3.5 ${
                  activeSubView === 'history' ? 'text-teal-700' : 'text-slate-500'
                }`}
              />
              {lang === 'te' ? 'సేవ్ చేసిన Rx' : 'Saved Rx'}
              <span className="font-mono-num tabular-nums text-[11px] opacity-75">
                ({vetPrescriptions.length})
              </span>
            </button>
          </div>

          {activeSubView === 'builder' && (editingRxCode || sourceContextLabel) && (
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 min-w-0">
              {sourceContextLabel && (
                <span className="font-medium text-teal-800 truncate">{sourceContextLabel}</span>
              )}
              {sourceContextLabel && editingRxCode && <span aria-hidden="true">·</span>}
              {editingRxCode && (
                <span className="font-mono-num font-semibold text-slate-900">{editingRxCode}</span>
              )}
            </div>
          )}
        </div>

        {/* Right Action Controls */}
        {activeSubView === 'builder' ? (
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
            {/* Mobile/Tablet Edit vs Preview Toggle (< xl only) */}
            <div className="xl:hidden inline-flex p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg">
              <button
                type="button"
                onClick={() => setMobileView('edit')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  mobileView === 'edit' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Edit3 className="w-3 h-3" />
                {lang === 'te' ? 'సవరించు' : 'Edit'}
              </button>
              <button
                type="button"
                onClick={() => setMobileView('preview')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  mobileView === 'preview' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Eye className="w-3 h-3" />
                {lang === 'te' ? 'ప్రివ్యూ' : 'Preview'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetBlank}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'te' ? 'కొత్తది' : 'New'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePrescription(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {editingRxId
                  ? lang === 'te'
                    ? 'అప్‌డేట్'
                    : 'Update'
                  : lang === 'te'
                    ? 'సేవ్'
                    : 'Save'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePrescription(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 sm:py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                {lang === 'te' ? 'సేవ్ & ప్రింట్' : 'Save & Print'}
              </button>
              {onSendToBilling && (
                <div className="inline-flex items-center gap-1.5 w-full sm:w-auto">
                  <select
                    value={selectedFeePresetId}
                    onChange={(e) => setSelectedFeePresetId(e.target.value)}
                    aria-label={lang === 'te' ? 'కన్సల్టేషన్ ఫీజు' : 'Consultation fee to include'}
                    className="min-w-0 flex-1 sm:flex-initial max-w-[190px] px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-800 bg-sky-50 border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 cursor-pointer"
                  >
                    {clinicFeePresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {getClinicFeePresetDisplayName(preset, lang)} (₹{preset.fee})
                      </option>
                    ))}
                    <option value="none">
                      {lang === 'te' ? 'ఫీజు వద్దు (మందులు మాత్రమే)' : 'No fee (meds only)'}
                    </option>
                  </select>
                  <button
                    type="button"
                    disabled={
                      !items.some((it) => it.medicineName.trim()) &&
                      !ownerName.trim() &&
                      !activeFeePreset
                    }
                    onClick={handleSendCurrentToBilling}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title={
                      lang === 'te'
                        ? 'ఫీజు & మందులను బిల్లింగ్ కార్ట్‌లోకి పంపండి'
                        : 'Add consultation fee and matched medicines to Billing cart'
                    }
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    {lang === 'te' ? 'బిల్లింగ్‌కు పంపండి' : 'Send to Billing'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              handleResetBlank();
              setActiveSubView('builder');
              setMobileView('edit');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            {lang === 'te' ? 'కొత్త Rx' : 'New Rx'}
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`no-print px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedbackBanner.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {feedbackBanner.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="truncate">{feedbackBanner.text}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {feedbackBanner.actionLabel && feedbackBanner.onAction && (
              <button
                type="button"
                onClick={feedbackBanner.onAction}
                className="px-2.5 py-1 text-xs font-semibold text-emerald-950 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {feedbackBanner.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 1: WRITE RX + INTEGRATED DOSE CALCULATOR + LIVE A4 PREVIEW   */}
      {/* ================================================================= */}
      {activeSubView === 'builder' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLS: Streamlined Clinical Editor */}
          <div
            className={`no-print xl:col-span-7 space-y-4 ${
              mobileView === 'edit' ? 'block' : 'hidden xl:block'
            }`}
          >
            {/* Card 1: Patient & Owner */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Patient &amp; Customer</h2>

                <div className="flex flex-wrap items-center gap-2">
                  {animalPatients.length > 0 && (
                    <select
                      value={selectedPatientId}
                      onChange={(e) => handlePickPatient(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 text-slate-800 rounded-lg max-w-[190px]"
                    >
                      <option value="">Pull patient...</option>
                      {animalPatients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.animalName} ({p.species} · {p.weightKg}kg)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* 6 Essential Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Animal / Patient Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="e.g., Lakshmi, Bruno"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Species <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={species}
                    onChange={(e) => {
                      const nextSp = e.target.value as ClinicAnimalSpecies;
                      setSpecies(nextSp);
                      setTemplateSpeciesFilter(nextSp);
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  >
                    {SPECIES_OPTIONS.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-slate-600">Weight (kg)</label>
                    {activeTemplateObj && (
                      <button
                        type="button"
                        onClick={handleRecalculateForWeight}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                        title="Recalculate template doses for updated weight"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Recalc
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="420"
                    className="w-full px-3 py-2 text-xs font-mono-num tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>

                <CustomerSelectOrNewField
                  customers={customers}
                  selectedCustomerId={selectedCustomerId}
                  customerName={ownerName}
                  onSelectCustomer={handlePickCustomer}
                  onCustomerNameChange={setOwnerName}
                  initialMobile={ownerMobile}
                  compact
                  resetKey={editingRxId || consultationId || selectedPatientId || 'new'}
                  inputClassName="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                />

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mobile
                  </label>
                  <input
                    type="tel"
                    value={ownerMobile}
                    onChange={(e) => setOwnerMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Village / Town
                  </label>
                  <input
                    type="text"
                    value={villageTown}
                    onChange={(e) => setVillageTown(e.target.value)}
                    placeholder="Location"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              {/* Progressive Disclosure: Breed, Vitals, Doctor & Date */}
              <div className="pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowMorePatientDetails((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    {showMorePatientDetails ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    Vitals, Breed, Doctor &amp; Date
                  </span>
                  <span className="text-[11px] text-slate-500 truncate max-w-[260px] hidden sm:inline">
                    {extraDetailsSummary}
                  </span>
                </button>

                {showMorePatientDetails && (
                  <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Breed
                      </label>
                      <input
                        type="text"
                        value={breed}
                        onChange={(e) => setBreed(e.target.value)}
                        placeholder="HF Cross, Murrah, Lab"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Age
                        </label>
                        <input
                          type="text"
                          value={ageText}
                          onChange={(e) => setAgeText(e.target.value)}
                          placeholder="4 yrs"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Sex
                        </label>
                        <select
                          value={sex}
                          onChange={(e) => {
                            const nextSex = e.target.value;
                            setSex(nextSex);
                            setAltered(nextSex === 'Male' || nextSex === 'Female' ? 'No' : '');
                          }}
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                        >
                          {RX_BASE_SEX_OPTIONS.map((sx) => (
                            <option key={sx} value={sx}>
                              {sx}
                            </option>
                          ))}
                        </select>
                      </div>
                      {getAlteredLabel(sex) && (
                        <div className="col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            {getAlteredLabel(sex)}
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['Yes', 'No'] as const).map((choice) => {
                              const active = (altered || 'No') === choice;
                              return (
                                <button
                                  key={choice}
                                  type="button"
                                  onClick={() => setAltered(choice)}
                                  className={`py-1.5 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                    active
                                      ? choice === 'Yes'
                                        ? 'bg-teal-600 text-white border-teal-600'
                                        : 'bg-slate-800 text-white border-slate-800'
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
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Ear Tag / Microchip
                      </label>
                      <input
                        type="text"
                        value={tagOrMicrochip}
                        onChange={(e) => setTagOrMicrochip(e.target.value)}
                        placeholder="Optional ID"
                        className="w-full px-3 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Rectal Temp
                      </label>
                      <input
                        type="text"
                        value={temperature}
                        onChange={(e) => setTemperature(e.target.value)}
                        placeholder="e.g., 103.4 °F"
                        className="w-full px-3 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Pulse / Resp
                      </label>
                      <input
                        type="text"
                        value={pulseResp}
                        onChange={(e) => setPulseResp(e.target.value)}
                        placeholder="e.g., HR 78 · RR 28"
                        className="w-full px-3 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Prescription Date
                      </label>
                      <input
                        type="date"
                        value={prescriptionDate}
                        onChange={(e) => setPrescriptionDate(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Prescribing Doctor
                      </label>
                      <input
                        type="text"
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Qualification
                      </label>
                      <input
                        type="text"
                        value={doctorQualification}
                        onChange={(e) => setDoctorQualification(e.target.value)}
                        placeholder="B.V.Sc. & A.H."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Council Reg. No.
                      </label>
                      <input
                        type="text"
                        value={doctorRegNo}
                        onChange={(e) => setDoctorRegNo(e.target.value)}
                        placeholder="VCI / SVC Reg No"
                        className="w-full px-3 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Card 2: Diagnosis & Prescribed Medicines */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Diagnosis
                  </label>
                  <input
                    type="text"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="e.g., Acute Clinical Mastitis, Pyrexia"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Clinical Signs
                  </label>
                  <input
                    type="text"
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="Fever, anorexia, swollen quarter..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              {/* Medicines Header + Tools */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">℞ Medicines</h2>
                    <span className="text-xs font-mono-num tabular-nums text-slate-500">
                      ({validPreviewItems.length})
                    </span>
                    {templateName && (
                      <span className="text-[11px] text-slate-500 truncate max-w-[160px] hidden sm:inline">
                        · {templateName}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowTemplateDrawer((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        showTemplateDrawer
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Templates
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDoseCalculatorModal(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50/80 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      Dose Calculator
                    </button>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => [...prev, createEmptyMedicineItem()])}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Line
                    </button>
                  </div>
                </div>

                {/* Collapsible Template Drawer */}
                {showTemplateDrawer && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 flex-1">
                        <div className="relative flex-1 min-w-[160px]">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={templateSearch}
                            onChange={(e) => setTemplateSearch(e.target.value)}
                            placeholder="Search protocol or drug..."
                            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </div>
                        <select
                          value={templateSpeciesFilter}
                          onChange={(e) =>
                            setTemplateSpeciesFilter(
                              e.target.value as 'all' | ClinicAnimalSpecies
                            )
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="all">All Species ({allTemplates.length})</option>
                          {SPECIES_OPTIONS.filter((s) => s !== 'Other').map((sp) => (
                            <option key={sp} value={sp}>
                              {sp}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setNewTemplateName(
                              diagnosis.trim().slice(0, 60) || `${species} Regimen`
                            );
                            setShowSaveTemplateBox((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          Save Current
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowTemplateDrawer(false)}
                          className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                          aria-label="Close templates"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {showSaveTemplateBox && (
                      <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          value={newTemplateName}
                          onChange={(e) => setNewTemplateName(e.target.value)}
                          placeholder="Template name (e.g., Post-Calving Metritis)"
                          className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleSaveAsCustomTemplate}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowSaveTemplateBox(false)}
                            className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                      {filteredTemplates.map((tpl) => {
                        const isApplied = activeTemplateId === tpl.id;
                        return (
                          <div
                            key={tpl.id}
                            className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                              isApplied
                                ? 'bg-white border-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {tpl.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {tpl.species.join('/')} · {tpl.items.length} drugs
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {tpl.isCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomTemplate(tpl.id)}
                                  className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                                  title="Delete custom template"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleApplyTemplate(tpl)}
                                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
                                  isApplied
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-800 hover:bg-slate-900 hover:text-white'
                                }`}
                              >
                                {isApplied ? 'Applied' : 'Load'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {filteredTemplates.length === 0 && (
                        <p className="col-span-full text-xs text-slate-500 py-3 text-center">
                          No templates match this species or search query.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Compact Single-Row Formulary Quick-Add */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex flex-col sm:flex-row sm:items-center gap-2">
                  <select
                    value={formularyDrugId}
                    onChange={(e) => setFormularyDrugId(e.target.value)}
                    aria-label="Quick-add formulary drug"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {VET_DOSAGE_FORMULARY.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.genericName} ({d.concentrationLabel}) — {d.commonBrands[0]}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        selectedFormularyStock.status === 'in_stock'
                          ? 'text-emerald-700'
                          : selectedFormularyStock.status === 'low_stock'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {selectedFormularyStock.status === 'in_stock'
                        ? `In stock (${selectedFormularyStock.totalLiveStock})`
                        : selectedFormularyStock.status === 'low_stock'
                          ? `Low (${selectedFormularyStock.totalLiveStock})`
                          : 'Not in stock'}
                    </span>
                    <button
                      type="button"
                      onClick={handleAddFormularyDrug}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>

                {/* Datalists for Route & Frequency */}
                <datalist id="vet-rx-routes">
                  {ROUTE_SUGGESTIONS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                <datalist id="vet-rx-frequencies">
                  {FREQUENCY_SUGGESTIONS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>

                {/* Streamlined Medicine Lines */}
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                  {items.map((med, idx) => (
                    <div key={idx} className="p-3 bg-white space-y-2">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-12 sm:col-span-4 flex items-center gap-2">
                          <span className="text-[11px] font-mono-num font-semibold text-slate-500 w-4 shrink-0">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={med.medicineName}
                            onChange={(e) => handleUpdateItem(idx, 'medicineName', e.target.value)}
                            placeholder="Medicine name *"
                            className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                          />
                        </div>

                        <div className="col-span-6 sm:col-span-2">
                          <input
                            type="text"
                            value={med.dosage}
                            onChange={(e) => handleUpdateItem(idx, 'dosage', e.target.value)}
                            placeholder="Dose (15 mL)"
                            className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                          />
                        </div>

                        <div className="col-span-6 sm:col-span-2">
                          <input
                            type="text"
                            list="vet-rx-routes"
                            value={med.route}
                            onChange={(e) => handleUpdateItem(idx, 'route', e.target.value)}
                            placeholder="Route"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                          />
                        </div>

                        <div className="col-span-5 sm:col-span-2">
                          <input
                            type="text"
                            list="vet-rx-frequencies"
                            value={med.frequency}
                            onChange={(e) => handleUpdateItem(idx, 'frequency', e.target.value)}
                            placeholder="Frequency"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                          />
                        </div>

                        <div className="col-span-5 sm:col-span-1">
                          <input
                            type="text"
                            value={med.duration}
                            onChange={(e) => handleUpdateItem(idx, 'duration', e.target.value)}
                            placeholder="3d"
                            className="w-full px-2 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Remove medicine line"
                            aria-label="Remove medicine line"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pl-0 sm:pl-6">
                        <input
                          type="text"
                          value={med.genericOrBrand}
                          onChange={(e) => handleUpdateItem(idx, 'genericOrBrand', e.target.value)}
                          placeholder="Brand / strength (optional)"
                          className="w-full px-2.5 py-1 text-[11px] text-slate-700 bg-slate-50/70 border border-slate-200/80 rounded-lg focus:bg-white focus:outline-none focus:border-slate-400"
                        />
                        <input
                          type="text"
                          value={med.instructions}
                          onChange={(e) => handleUpdateItem(idx, 'instructions', e.target.value)}
                          placeholder="Instructions (e.g., After feed)"
                          className="w-full px-2.5 py-1 text-[11px] text-slate-700 bg-slate-50/70 border border-slate-200/80 rounded-lg focus:bg-white focus:outline-none focus:border-slate-400"
                        />
                        <input
                          type="text"
                          value={med.withdrawalNote}
                          onChange={(e) => handleUpdateItem(idx, 'withdrawalNote', e.target.value)}
                          placeholder="Withdrawal (Milk / Meat)"
                          className="w-full px-2.5 py-1 text-[11px] text-slate-700 bg-slate-50/70 border border-slate-200/80 rounded-lg focus:bg-white focus:outline-none focus:border-slate-400"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Owner Advice & Follow-Up */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Clinical Advice &amp; Nursing Care
                  </label>
                  <textarea
                    rows={2}
                    value={advice}
                    onChange={(e) => setAdvice(e.target.value)}
                    placeholder="Diet, hydration, isolation, or udder hygiene instructions..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 resize-none"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Follow-Up Date
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                  />
                  <div className="flex flex-wrap items-center gap-1">
                    {[2, 3, 7, 14].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setFollowUpDate(addDaysISO(prescriptionDate, d))}
                        className="px-2 py-0.5 text-[11px] font-mono-num font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        +{d}d
                      </button>
                    ))}
                    {followUpDate && (
                      <button
                        type="button"
                        onClick={() => setFollowUpDate('')}
                        className="px-1.5 py-0.5 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT 5 COLS: Sticky Live Clinic Letterhead Preview */}
          <div
            className={`xl:col-span-5 space-y-3 xl:sticky xl:top-4 ${
              mobileView === 'preview' ? 'block' : 'hidden xl:block print:block'
            }`}
          >
            {/* Compact Print & Share Bar (No-Print) */}
            <div className="no-print bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLetterheadMode('full')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      letterheadMode === 'full'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Full Letterhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setLetterheadMode('preprinted')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      letterheadMode === 'preprinted'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Pre-Printed Pad
                  </button>
                </div>

                {letterheadMode === 'full' && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'navy' as LetterheadTheme, label: 'Slate' },
                        { id: 'teal' as LetterheadTheme, label: 'Teal' },
                        { id: 'monochrome' as LetterheadTheme, label: 'B&W' },
                      ] as const
                    ).map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => setLetterheadTheme(th.id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                          letterheadTheme === th.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {th.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print A4
                </button>
                <a
                  href={buildDigitalRxWhatsAppUrl(previewRxPayload, shop)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyRxText()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  {copiedText ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <ClipboardCopy className="w-3.5 h-3.5" />
                  )}
                  {copiedText ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* PRINTABLE CLINIC LETTERHEAD SHEET */}
            <div
              id="printable-prescription"
              className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs text-slate-900"
            >
              {/* Letterhead Header */}
              {letterheadMode === 'full' ? (
                <div className={`px-6 py-5 ${themeStyles.headerBg}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-white/95 border border-white/40 flex items-center justify-center overflow-hidden shrink-0">
                        {!logoError ? (
                          <img
                            src={shop.logoUrl || DEFAULT_LOGO_PATH}
                            alt={`${shop.shopName} clinic emblem`}
                            referrerPolicy="no-referrer"
                            onError={() => setLogoError(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Stethoscope className="w-5 h-5 text-slate-800" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold leading-tight">
                          {shop.shopName}
                        </h3>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            letterheadTheme === 'monochrome'
                              ? 'text-slate-600'
                              : 'text-white/85'
                          }`}
                        >
                          Veterinary Clinic, Diagnostics &amp; Pharmacy
                        </p>
                        <p
                          className={`text-[10.5px] mt-1 leading-snug ${
                            letterheadTheme === 'monochrome'
                              ? 'text-slate-600'
                              : 'text-white/80'
                          }`}
                        >
                          {shop.address}
                          {shop.pinCode ? ` - ${shop.pinCode}` : ''}
                        </p>
                        <p
                          className={`text-[10.5px] font-mono-num mt-0.5 ${
                            letterheadTheme === 'monochrome'
                              ? 'text-slate-700'
                              : 'text-white/90'
                          }`}
                        >
                          Ph: {shop.mobile}
                          {shop.pharmacyLicense ? ` · Lic: ${shop.pharmacyLicense}` : ''}
                          {shop.gstin ? ` · GSTIN: ${shop.gstin}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold leading-tight">
                        {doctorName.trim() || defaultDoctor}
                      </p>
                      {doctorQualification.trim() && (
                        <p
                          className={`text-[10.5px] mt-0.5 ${
                            letterheadTheme === 'monochrome'
                              ? 'text-slate-600'
                              : 'text-white/85'
                          }`}
                        >
                          {doctorQualification.trim()}
                        </p>
                      )}
                      {doctorRegNo.trim() && (
                        <p
                          className={`text-[10.5px] font-mono-num mt-0.5 ${
                            letterheadTheme === 'monochrome'
                              ? 'text-slate-700'
                              : 'text-white/90'
                          }`}
                        >
                          Reg. No: {doctorRegNo.trim()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="px-6 pt-10 pb-4 border-b border-dashed border-slate-300 print:border-none print:pt-[34mm] print:pb-2">
                  <p className="no-print text-[11px] text-center text-slate-500">
                    Reserved Blank Header Zone (34 mm) for Pre-Printed Clinic Letterhead Pad
                  </p>
                </div>
              )}

              {/* Letterhead Document Body */}
              <div className="p-6 space-y-4 text-xs">
                <div
                  className={`flex items-center justify-between pb-2.5 border-b-2 ${themeStyles.accentBorder}`}
                >
                  <div>
                    <p className={`text-xs font-bold tracking-wide ${themeStyles.accentText}`}>
                      VETERINARY PRESCRIPTION
                    </p>
                    {templateName && (
                      <p className="text-[10.5px] text-slate-500 mt-0.5">
                        Protocol: {templateName}
                      </p>
                    )}
                  </div>
                  <div className="text-right font-mono-num">
                    <p className="text-xs font-bold text-slate-900">
                      Rx No: {editingRxCode || 'DRAFT'}
                    </p>
                    <p className="text-[11px] text-slate-600">Date: {prescriptionDate}</p>
                  </div>
                </div>

                {/* Patient & Owner Demography Grid */}
                <div className={`rounded-xl border p-3 ${themeStyles.softPanel}`}>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
                    <div>
                      <span className="text-slate-500">Patient: </span>
                      <span className="font-bold text-slate-900">
                        {patientName.trim() || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Species / Breed: </span>
                      <span className="font-semibold text-slate-900">
                        {species}
                        {breed.trim() ? ` (${breed.trim()})` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Weight: </span>
                      <span className="font-mono-num font-bold text-slate-900">
                        {numericWeightKg > 0 ? `${numericWeightKg} kg` : '—'}
                      </span>
                      <span className="text-slate-500"> · </span>
                      <span className="text-slate-700">
                        {ageText.trim() || 'Age —'} / {formatSexDisplay(sex, altered)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Tag / ID: </span>
                      <span className="font-mono-num text-slate-900">
                        {tagOrMicrochip.trim() || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Owner: </span>
                      <span className="font-semibold text-slate-900">
                        {ownerName.trim() || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Contact: </span>
                      <span className="font-mono-num text-slate-800">
                        {ownerMobile.trim() || '—'}
                        {villageTown.trim() ? ` · ${villageTown.trim()}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Vitals & Diagnosis */}
                {(temperature.trim() || pulseResp.trim() || symptoms.trim() || diagnosis.trim()) && (
                  <div className="space-y-1.5 text-[11.5px] pb-2 border-b border-slate-200">
                    {(temperature.trim() || pulseResp.trim()) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700 font-mono-num">
                        {temperature.trim() && (
                          <span>
                            <strong className="font-sans text-slate-500">Temp:</strong>{' '}
                            {temperature.trim()}
                          </span>
                        )}
                        {pulseResp.trim() && (
                          <span>
                            <strong className="font-sans text-slate-500">Vitals:</strong>{' '}
                            {pulseResp.trim()}
                          </span>
                        )}
                      </div>
                    )}
                    {symptoms.trim() && (
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-slate-900">Clinical Signs: </strong>
                        {symptoms.trim()}
                      </p>
                    )}
                    {diagnosis.trim() && (
                      <p className="text-slate-900 leading-relaxed">
                        <strong className={themeStyles.accentText}>Diagnosis: </strong>
                        <span className="font-semibold">{diagnosis.trim()}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Classic Bold Rx Section */}
                <div className="space-y-2.5">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`font-display text-2xl font-extrabold leading-none ${themeStyles.rxSymbol}`}
                    >
                      ℞
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Prescribed Medications &amp; Administration Schedule
                    </span>
                  </div>

                  {validPreviewItems.length === 0 ? (
                    <div className="py-6 text-center text-slate-600 border border-dashed border-slate-300 rounded-xl">
                      Add medicines, load a template, or calculate doses to populate the Rx.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-200">
                            <th className="py-2 px-2.5 font-bold w-6">#</th>
                            <th className="py-2 px-2.5 font-bold">Medicine</th>
                            <th className="py-2 px-2.5 font-bold">Dose &amp; Route</th>
                            <th className="py-2 px-2.5 font-bold">Schedule</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {validPreviewItems.map((med, idx) => (
                            <tr key={idx} className="align-top">
                              <td className="py-2.5 px-2.5 font-mono-num font-bold text-slate-500">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-2.5">
                                <p className="font-bold text-slate-900 leading-snug">
                                  {med.medicineName}
                                </p>
                                {med.genericOrBrand.trim() && (
                                  <p className="text-[10.5px] text-slate-500">
                                    {med.genericOrBrand}
                                  </p>
                                )}
                                {med.instructions.trim() && (
                                  <p className="text-[10.5px] text-slate-700 mt-1 italic">
                                    Note: {med.instructions}
                                  </p>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5">
                                <p className="font-mono-num font-bold text-slate-900">
                                  {med.dosage || 'As directed'}
                                </p>
                                <p className="text-[10.5px] text-slate-600">{med.route}</p>
                              </td>
                              <td className="py-2.5 px-2.5">
                                <p className="font-semibold text-slate-900">{med.frequency}</p>
                                <p className="text-[10.5px] font-mono-num text-slate-600">
                                  {med.duration}
                                </p>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Milk / Meat Withdrawal Warning Box */}
                {withdrawalAlerts.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      Mandatory Milk / Meat Withdrawal Notice
                    </p>
                    <ul className="mt-1 space-y-0.5 pl-5 list-disc">
                      {withdrawalAlerts.map((w, i) => (
                        <li key={i}>
                          <span className="font-semibold">{w.med}:</span>{' '}
                          <span className="font-mono-num">{w.note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Advice & Follow-Up */}
                {(advice.trim() || followUpDate.trim()) && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 text-[11.5px]">
                    {advice.trim() && (
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-slate-900">Clinical Advice: </strong>
                        {advice.trim()}
                      </p>
                    )}
                    {followUpDate.trim() && (
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-700" />
                        Next Review / Follow-Up:{' '}
                        <span className="font-mono-num">{followUpDate.trim()}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Signature & Clinic Stamp Footer */}
                <div className="pt-8 mt-4 border-t border-slate-200 flex items-end justify-between gap-4">
                  <div className="text-[10px] text-slate-500 max-w-[230px] leading-snug">
                    <p className="font-semibold text-slate-700">For Veterinary Use Only</p>
                    <p>
                      Complete full antibiotic course as prescribed. Contact clinic immediately on{' '}
                      <span className="font-mono-num">{shop.mobile}</span> if symptoms worsen.
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="w-40 border-b border-slate-400 mb-1.5 ml-auto" />
                    <p className="text-xs font-bold text-slate-900">
                      {doctorName.trim() || defaultDoctor}
                    </p>
                    {doctorQualification.trim() && (
                      <p className="text-[10px] text-slate-600">{doctorQualification.trim()}</p>
                    )}
                    {doctorRegNo.trim() && (
                      <p className="text-[10px] font-mono-num text-slate-600">
                        Reg. No: {doctorRegNo.trim()}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: SAVED DIGITAL PRESCRIPTIONS REGISTER                      */}
      {/* ================================================================= */}
      {activeSubView === 'history' && (
        <div className="no-print space-y-4">
          {/* Clean 4-Column Hairline KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
            <div className="p-4">
              <p className="text-[11px] text-slate-500 font-medium">Total Saved Rx</p>
              <p className="text-lg font-bold text-slate-900 font-mono-num tabular-nums mt-1">
                {historySummary.total}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500 font-medium">Active</p>
              <p className="text-lg font-bold text-slate-900 font-mono-num tabular-nums mt-1">
                {historySummary.active}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500 font-medium">Dispensed</p>
              <p className="text-lg font-bold text-emerald-700 font-mono-num tabular-nums mt-1">
                {historySummary.dispensed}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500 font-medium">Issued Today</p>
              <p className="text-lg font-bold text-slate-900 font-mono-num tabular-nums mt-1">
                {historySummary.todayCount}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg">
                  {(
                    [
                      { id: 'all', label: lang === 'te' ? 'అన్నీ' : 'All' },
                      { id: 'active', label: lang === 'te' ? 'సక్రియం' : 'Active' },
                      { id: 'dispensed', label: lang === 'te' ? 'అందించినవి' : 'Dispensed' },
                      { id: 'cancelled', label: lang === 'te' ? 'రద్దు' : 'Cancelled' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setHistoryStatusFilter(st.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        historyStatusFilter === st.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <select
                  value={historySpeciesFilter}
                  onChange={(e) =>
                    setHistorySpeciesFilter(e.target.value as 'all' | ClinicAnimalSpecies)
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="all">{lang === 'te' ? 'అన్ని జాతులు' : 'All Species'}</option>
                  {SPECIES_OPTIONS.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>

                {onSendToBilling && (
                  <select
                    value={selectedFeePresetId}
                    onChange={(e) => setSelectedFeePresetId(e.target.value)}
                    aria-label={lang === 'te' ? 'బిల్లింగ్ ఫీజు' : 'Consultation fee for billing'}
                    className="px-2.5 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg cursor-pointer max-w-[210px]"
                  >
                    {clinicFeePresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {lang === 'te' ? 'ఫీజు: ' : 'Fee: '}
                        {getClinicFeePresetDisplayName(preset, lang)} (₹{preset.fee})
                      </option>
                    ))}
                    <option value="none">
                      {lang === 'te' ? 'ఫీజు వద్దు (మందులు మాత్రమే)' : 'No fee (meds only)'}
                    </option>
                  </select>
                )}
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder={
                    lang === 'te'
                      ? 'Rx కోడ్, జంతువు, యజమాని, మందు...'
                      : 'Search Rx code, patient, owner, drug...'
                  }
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-10 text-center space-y-2 bg-slate-50/40">
                <FileText className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">No saved prescriptions found</p>
                <p className="text-xs text-slate-500">
                  Write a prescription or calculate a weight-based dose to generate a printable clinic
                  letterhead.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubView('builder');
                    setMobileView('edit');
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Write New Rx
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-slate-200">
                  {filteredHistory.map((rx) => (
                    <div key={rx.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openHistoryForRx(rx)}
                            className="font-semibold text-xs text-slate-900 hover:text-sky-700 hover:underline truncate text-left cursor-pointer"
                          >
                            {rx.patientName} · <span className="font-normal text-slate-600">{rx.species}</span>
                          </button>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {rx.ownerName}
                            {rx.ownerMobile ? ` · ${rx.ownerMobile}` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            rx.status === 'dispensed'
                              ? 'text-emerald-700'
                              : rx.status === 'cancelled'
                                ? 'text-rose-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {rx.status === 'dispensed'
                            ? 'Dispensed'
                            : rx.status === 'cancelled'
                              ? 'Cancelled'
                              : 'Active'}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        <p className="font-mono-num text-slate-500">
                          <span className="font-semibold text-slate-800">{rx.rxCode}</span> ·{' '}
                          {rx.prescriptionDate} · {rx.items.length} med
                          {rx.items.length === 1 ? '' : 's'}
                        </p>
                        <p className="truncate text-slate-800 font-medium">
                          {rx.diagnosis || 'General Veterinary Rx'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistoryForRx(rx)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            {lang === 'te' ? 'చరిత్ర' : 'History'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadPrescription(rx, 'print')}
                            className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            {lang === 'te' ? 'ప్రింట్' : 'Print'}
                          </button>
                          {onSendToBilling && rx.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleSendSavedRxToBilling(rx)}
                              className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 text-[11px] font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                            >
                              <ShoppingCart className="w-3 h-3" />
                              {lang === 'te' ? 'బిల్' : 'Bill'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleLoadPrescription(rx, 'edit')}
                            className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            {lang === 'te' ? 'మార్చు' : 'Edit'}
                          </button>
                          <a
                            href={buildDigitalRxWhatsAppUrl(rx, shop)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                        </div>

                        <div className="flex items-center gap-1">
                          {rx.status === 'active' && (
                            <button
                              type="button"
                              disabled={busyId === rx.id}
                              onClick={() => void handleStatusChange(rx, 'dispensed')}
                              className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
                            >
                              Dispense
                            </button>
                          )}
                          {isAdmin &&
                            (confirmDeleteId === rx.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyId === rx.id}
                                  onClick={() => void handleDeletePrescription(rx)}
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
                                onClick={() => setConfirmDeleteId(rx.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg cursor-pointer"
                                title="Delete prescription"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="py-2.5 px-4">Rx Code &amp; Date</th>
                        <th className="py-2.5 px-4">Patient</th>
                        <th className="py-2.5 px-4">Owner</th>
                        <th className="py-2.5 px-4">Diagnosis &amp; Drugs</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredHistory.map((rx) => (
                        <tr key={rx.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono-num font-semibold text-slate-900">{rx.rxCode}</p>
                            <p className="text-[11px] font-mono-num text-slate-500">
                              {rx.prescriptionDate}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => openHistoryForRx(rx)}
                              className="font-semibold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                            >
                              {rx.patientName}
                            </button>
                            <p className="text-[11px] text-slate-500">
                              {rx.species}
                              {rx.breed ? ` · ${rx.breed}` : ''}
                              {rx.weightKg > 0 ? ` · ${rx.weightKg} kg` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-800">{rx.ownerName}</p>
                            <p className="text-[11px] text-slate-500 font-mono-num">
                              {rx.ownerMobile || '—'}
                              {rx.villageTown ? ` · ${rx.villageTown}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <p className="font-medium text-slate-800 truncate">
                              {rx.diagnosis || 'General Veterinary Rx'}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {rx.items.length} med{rx.items.length === 1 ? '' : 's'} ·{' '}
                              {rx.items
                                .slice(0, 2)
                                .map((m) => m.medicineName)
                                .join(', ')}
                            </p>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                rx.status === 'dispensed'
                                  ? 'text-emerald-700'
                                  : rx.status === 'cancelled'
                                    ? 'text-rose-700'
                                    : 'text-slate-700'
                              }`}
                            >
                              {rx.status === 'dispensed'
                                ? 'Dispensed'
                                : rx.status === 'cancelled'
                                  ? 'Cancelled'
                                  : 'Active'}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openHistoryForRx(rx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
                                title="View full patient history"
                              >
                                <History className="w-3 h-3" />
                                History
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLoadPrescription(rx, 'print')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                                title={lang === 'te' ? 'ప్రింట్ ప్రిస్క్రిప్షన్' : 'Print clinic letterhead'}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                {lang === 'te' ? 'ప్రింట్' : 'Print'}
                              </button>
                              {onSendToBilling && rx.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => handleSendSavedRxToBilling(rx)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                                  title={
                                    lang === 'te'
                                      ? 'ఫీజు & మందులను బిల్లింగ్ కార్ట్‌లోకి పంపండి'
                                      : 'Add consultation fee and matched medicines to Billing cart'
                                  }
                                >
                                  <ShoppingCart className="w-3 h-3" />
                                  {lang === 'te' ? 'బిల్' : 'Bill'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleLoadPrescription(rx, 'edit')}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                                title="Edit prescription"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLoadPrescription(rx, 'duplicate')}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                                title="Duplicate as new prescription"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={buildDigitalRxWhatsAppUrl(rx, shop)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                                title="Share via WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                              {rx.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={busyId === rx.id}
                                  onClick={() => void handleStatusChange(rx, 'dispensed')}
                                  className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                                >
                                  Dispense
                                </button>
                              )}
                              {isAdmin &&
                                (confirmDeleteId === rx.id ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyId === rx.id}
                                      onClick={() => void handleDeletePrescription(rx)}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1.5 py-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(rx.id)}
                                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                    title="Delete prescription"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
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
        </div>
      )}

      {/* INTEGRATED DOSE CALCULATOR MODAL (Merged from Duplicate Sub-Tab) */}
      {showDoseCalculatorModal && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-50 border border-slate-200 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden my-auto">
            <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {lang === 'te' ? 'డోస్ కాలిక్యులేటర్ & స్టాక్ చెక్' : 'Dose Calculator & Stock Check'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Active Rx: {patientName.trim() || species}
                  {numericWeightKg > 0 ? ` · ${numericWeightKg} kg` : ''} ·{' '}
                  {validPreviewItems.length} med{validPreviewItems.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDoseCalculatorModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer"
                aria-label="Close dose calculator"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-[82vh] overflow-y-auto">
              <VetDosageCalculatorPanel
                preselectedPatient={selectedPatientObj}
                initialSpecies={species}
                initialWeightKg={numericWeightKg > 0 ? numericWeightKg : undefined}
                onAddRxItem={handleAddFromCalculator}
              />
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
