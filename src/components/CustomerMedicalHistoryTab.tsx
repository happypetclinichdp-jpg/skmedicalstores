import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileText,
  FlaskConical,
  Link2,
  PawPrint,
  Plus,
  Printer,
  Stethoscope,
  Syringe,
  Unlink,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  ActiveOperator,
  AnimalPatient,
  ClinicAdmission,
  ClinicAnimalSpecies,
  ClinicLabReport,
  ClinicVaccination,
  Customer,
  Language,
  PetMedicalLink,
  PetMedicalLinkType,
  SalesInvoice,
  Shop,
  VetConsultation,
} from '../types';
import { formatCurrency, formatDateShort, todayISO } from '../utils/calculations';
import {
  AlteredStatus,
  CLINIC_BASE_SEX_OPTIONS,
  ClinicBaseSex,
  formatSexDisplay,
  getAlteredLabel,
  parseAnimalDetails,
  toClinicAnimalSex,
} from '../utils/animalDetails';
import {
  deletePetMedicalLink,
  saveAnimalPatient,
  savePetMedicalLink,
} from '../services/clinicService';

export interface CustomerPetProfile {
  petKey: string;
  patientId?: string;
  name: string;
  species: string;
  breed: string;
  ageText: string;
  sex: string;
  weightKg?: number;
  patientCode?: string;
  allergies?: string;
  chronicConditions?: string;
  isRegisteredEmr: boolean;
}

type TimelineFilter = 'all' | 'consultation_note' | 'vaccination_record' | 'other';

interface TimelineEntry {
  id: string;
  sortDate: string;
  displayDate: string;
  category: 'consultation_note' | 'vaccination_record' | 'lab_report' | 'admission';
  source: 'linked_invoice' | 'emr';
  title: string;
  subtitle?: string;
  notes?: string;
  doctorName?: string;
  nextDueDate?: string;
  amount?: number;
  invoiceNumber?: string;
  invoiceItemsSummary?: string;
  sale?: SalesInvoice;
  linkRecord?: PetMedicalLink;
  badgeText?: string;
}

interface Props {
  shop: Shop;
  operator: ActiveOperator;
  isAdmin: boolean;
  lang: Language;
  customer: Customer;
  customerSales: SalesInvoice[];
  animalPatients: AnimalPatient[];
  consultations: VetConsultation[];
  clinicVaccinations: ClinicVaccination[];
  clinicLabReports: ClinicLabReport[];
  clinicAdmissions: ClinicAdmission[];
  petMedicalLinks: PetMedicalLink[];
  preselectedSaleId?: string | null;
  onClearPreselectedSale?: () => void;
  onInspectInvoice: (inv: SalesInvoice) => void;
}

function normalizePhone(phone?: string): string {
  return (phone || '').replace(/\D/g, '').slice(-10);
}

const SPECIES_OPTIONS: ClinicAnimalSpecies[] = [
  'Dog',
  'Cat',
  'Cattle',
  'Buffalo',
  'Goat',
  'Sheep',
  'Poultry Flock',
  'Horse',
  'Other',
];

function mapCategoryToSpecies(animalCategory: string): ClinicAnimalSpecies {
  const lower = (animalCategory || '').toLowerCase();
  if (lower.includes('buffalo')) return 'Buffalo';
  if (lower.includes('cattle') || lower.includes('dairy')) return 'Cattle';
  if (lower.includes('goat')) return 'Goat';
  if (lower.includes('sheep')) return 'Sheep';
  if (lower.includes('poultry')) return 'Poultry Flock';
  if (lower.includes('cat')) return 'Cat';
  if (lower.includes('dog') || lower.includes('pet')) return 'Dog';
  if (lower.includes('horse')) return 'Horse';
  return 'Other';
}

function defaultTitleForSale(sale: SalesInvoice, linkType: PetMedicalLinkType): string {
  const leadItem = sale.items[0]?.productName || '';
  if (linkType === 'vaccination_record') {
    return leadItem
      ? `Vaccination — ${leadItem}`.slice(0, 120)
      : `Vaccination Record (${sale.invoiceNumber})`;
  }
  return leadItem
    ? `Consultation & Rx — ${leadItem}`.slice(0, 120)
    : `Consultation Note (${sale.invoiceNumber})`;
}

export function CustomerMedicalHistoryTab({
  shop,
  operator,
  isAdmin,
  lang,
  customer,
  customerSales,
  animalPatients,
  consultations,
  clinicVaccinations,
  clinicLabReports,
  clinicAdmissions,
  petMedicalLinks,
  preselectedSaleId,
  onClearPreselectedSale,
  onInspectInvoice,
}: Props) {
  const custPhone = normalizePhone(customer.mobile);

  // Build unified list of pets belonging to this customer
  const customerPets = useMemo<CustomerPetProfile[]>(() => {
    const matchedPatients = animalPatients.filter((p) => {
      if (p.customerId && p.customerId === customer.id) return true;
      if (!p.customerId && custPhone && normalizePhone(p.ownerMobile) === custPhone) return true;
      return false;
    });

    const list: CustomerPetProfile[] = matchedPatients.map((p) => ({
      petKey: p.id,
      patientId: p.id,
      name: p.animalName,
      species: p.species,
      breed: p.breed || '',
      ageText: p.ageText || '',
      sex: p.sex || '',
      weightKg: p.weightKg > 0 ? p.weightKg : undefined,
      patientCode: p.patientCode,
      allergies: p.allergies,
      chronicConditions: p.chronicConditions,
      isRegisteredEmr: true,
    }));

    // Always include a fallback primary pet from customer.animalDetails if no EMR patient is registered
    // OR if existing links reference the synthetic primary key
    const primaryKey = `pet_${customer.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_primary`;
    const hasPrimaryLinks = petMedicalLinks.some(
      (l) => l.customerId === customer.id && l.petKey === primaryKey
    );

    if (list.length === 0 || hasPrimaryLinks) {
      const parsed = parseAnimalDetails(customer.animalDetails);
      const fallbackName =
        parsed.name ||
        (customer.animalCategory === 'Dog / Cat (Pet)'
          ? 'Primary Pet'
          : customer.animalCategory || 'Primary Animal');

      list.push({
        petKey: primaryKey,
        name: fallbackName,
        species: customer.animalCategory || 'Pet / Animal',
        breed: parsed.breed || '',
        ageText: parsed.age || '',
        sex: formatSexDisplay(parsed.sex, parsed.altered),
        isRegisteredEmr: false,
      });
    }

    return list;
  }, [animalPatients, customer, custPhone, petMedicalLinks]);

  const [selectedPetKey, setSelectedPetKey] = useState<string>('');
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>('all');

  // Link Past Invoice form state
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [editingLink, setEditingLink] = useState<PetMedicalLink | null>(null);
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [linkType, setLinkType] = useState<PetMedicalLinkType>('consultation_note');
  const [clinicalTitle, setClinicalTitle] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [doctorName, setDoctorName] = useState(shop.ownerName || operator.name || '');
  const [nextDueDate, setNextDueDate] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Quick-add pet inline form
  const [showAddPetForm, setShowAddPetForm] = useState(false);
  const [newPetName, setNewPetName] = useState('');
  const [newPetSpecies, setNewPetSpecies] = useState<ClinicAnimalSpecies>(
    mapCategoryToSpecies(customer.animalCategory)
  );
  const [newPetBreed, setNewPetBreed] = useState('');
  const [newPetAge, setNewPetAge] = useState('');
  const [newPetSex, setNewPetSex] = useState<ClinicBaseSex>('Male');
  const [newPetAltered, setNewPetAltered] = useState<AlteredStatus>('No');
  const [savingPet, setSavingPet] = useState(false);

  // Keep selectedPetKey valid when customer or pets change
  useEffect(() => {
    if (customerPets.length === 0) return;
    if (!selectedPetKey || !customerPets.some((p) => p.petKey === selectedPetKey)) {
      setSelectedPetKey(customerPets[0].petKey);
    }
  }, [customerPets, selectedPetKey]);

  const activePet = useMemo(
    () => customerPets.find((p) => p.petKey === selectedPetKey) || customerPets[0],
    [customerPets, selectedPetKey]
  );

  const salesById = useMemo(() => new Map(customerSales.map((s) => [s.id, s])), [customerSales]);

  const customerLinks = useMemo(
    () => petMedicalLinks.filter((l) => l.customerId === customer.id),
    [petMedicalLinks, customer.id]
  );

  // When a parent row clicks "Link to Timeline" for a specific invoice, open the link form pre-populated
  useEffect(() => {
    if (!preselectedSaleId) return;
    const sale = salesById.get(preselectedSaleId);
    if (!sale) return;
    setEditingLink(null);
    setSelectedSaleId(sale.id);
    const guessedType: PetMedicalLinkType = sale.items.some((it) =>
      /vaccin|rabies|fmd|dhpp|booster|deworm/i.test(it.productName)
    )
      ? 'vaccination_record'
      : 'consultation_note';
    setLinkType(guessedType);
    setClinicalTitle(defaultTitleForSale(sale, guessedType));
    setClinicalNotes('');
    setDoctorName(shop.ownerName || operator.name || '');
    setNextDueDate('');
    setShowLinkForm(true);
    setErrorMsg('');
    setStatusMsg('');
    onClearPreselectedSale?.();
  }, [preselectedSaleId, salesById, shop.ownerName, operator.name, onClearPreselectedSale]);

  // Helper to determine whether an EMR record belongs to a specific pet profile
  const buildTimelineForPet = (pet: CustomerPetProfile): TimelineEntry[] => {
    const entries: TimelineEntry[] = [];
    const petNameLower = pet.name.trim().toLowerCase();
    const isSinglePet = customerPets.length === 1;

    // 1. Linked Past Invoices (Consultation Notes & Vaccination Records)
    const petLinks = customerLinks.filter(
      (l) =>
        l.petKey === pet.petKey ||
        (pet.patientId && l.patientId === pet.patientId) ||
        (!pet.patientId && l.petName.trim().toLowerCase() === petNameLower)
    );

    for (const link of petLinks) {
      const matchedSale = salesById.get(link.saleId);
      entries.push({
        id: `link_${link.id}`,
        sortDate: link.invoiceDate || todayISO(),
        displayDate: link.invoiceDate || todayISO(),
        category: link.linkType,
        source: 'linked_invoice',
        title: link.clinicalTitle,
        subtitle: `${link.invoiceNumber} · ${formatCurrency(link.invoiceTotal)}`,
        notes: link.clinicalNotes,
        doctorName: link.doctorName,
        nextDueDate: link.nextDueDate || undefined,
        amount: link.invoiceTotal,
        invoiceNumber: link.invoiceNumber,
        invoiceItemsSummary: link.invoiceItemsSummary,
        sale: matchedSale,
        linkRecord: link,
      });
    }

    // 2. Direct EMR Consultations for this customer/pet
    const petConsultations = consultations.filter((c) => {
      const matchesCust =
        c.customerId === customer.id ||
        (!c.customerId && custPhone && normalizePhone(c.customerMobile) === custPhone);
      if (!matchesCust) return false;
      if (isSinglePet) return true;
      const detailsLower = `${c.animalDetails || ''} ${c.animalCategory || ''}`.toLowerCase();
      return (
        (petNameLower.length >= 2 && detailsLower.includes(petNameLower)) ||
        detailsLower.includes(pet.species.toLowerCase())
      );
    });

    for (const c of petConsultations) {
      const noteParts = [
        c.chiefComplaint ? `Complaint: ${c.chiefComplaint}` : '',
        c.diagnosis ? `Diagnosis: ${c.diagnosis}` : '',
        c.prescription ? `Rx: ${c.prescription}` : '',
      ].filter(Boolean);
      entries.push({
        id: `cons_${c.id}`,
        sortDate: `${c.scheduledDate}T${c.scheduledTime || '00:00'}`,
        displayDate: c.scheduledDate,
        category: 'consultation_note',
        source: 'emr',
        title: c.diagnosis || c.chiefComplaint || `Clinic Consultation (${c.consultationCode})`,
        subtitle: `${c.consultationCode} · ${c.consultationMode === 'online' ? 'Online' : 'In-Clinic'} · ${c.status}`,
        notes: noteParts.join(' — '),
        doctorName: c.doctorName,
        amount: c.consultationFee,
        badgeText: c.consultationCode,
      });
    }

    // 3. Direct EMR Vaccinations & Deworming
    const petVaccinations = clinicVaccinations.filter((v) => {
      if (pet.patientId && v.patientId) return v.patientId === pet.patientId;
      const matchesCust =
        v.customerId === customer.id ||
        (!v.customerId && custPhone && normalizePhone(v.ownerMobile) === custPhone);
      if (!matchesCust) return false;
      if (isSinglePet) return true;
      return v.patientName.trim().toLowerCase() === petNameLower;
    });

    for (const v of petVaccinations) {
      const detailParts = [
        v.doseAndRoute ? `Dose: ${v.doseAndRoute}` : '',
        v.batchNumber ? `Batch: ${v.batchNumber}` : '',
        v.notes || '',
      ].filter(Boolean);
      entries.push({
        id: `vac_${v.id}`,
        sortDate: `${v.administeredDate}T09:00`,
        displayDate: v.administeredDate,
        category: 'vaccination_record',
        source: 'emr',
        title: v.vaccineName,
        subtitle: `${v.recordCode} · ${v.recordType === 'deworming' ? 'Deworming' : 'Vaccination'}`,
        notes: detailParts.join(' · '),
        doctorName: v.doctorName,
        nextDueDate: v.nextDueDate || undefined,
        amount: v.fee,
        badgeText: v.recordCode,
      });
    }

    // 4. Direct Lab Reports
    const petLabs = clinicLabReports.filter((r) => {
      if (pet.patientId && r.patientId) return r.patientId === pet.patientId;
      const matchesCust =
        r.customerId === customer.id ||
        (!r.customerId && custPhone && normalizePhone(r.ownerMobile) === custPhone);
      if (!matchesCust) return false;
      if (isSinglePet) return true;
      return r.patientName.trim().toLowerCase() === petNameLower;
    });

    for (const r of petLabs) {
      entries.push({
        id: `lab_${r.id}`,
        sortDate: `${r.collectedDate}T10:00`,
        displayDate: r.collectedDate,
        category: 'lab_report',
        source: 'emr',
        title: `${r.testName} (${r.testCategory})`,
        subtitle: `${r.reportCode} · ${r.status} · ${r.resultFlag}`,
        notes: [r.findings, r.vetRemarks].filter(Boolean).join(' — '),
        doctorName: r.doctorName,
        amount: r.fee,
        badgeText: r.reportCode,
      });
    }

    // 5. Direct IPD / Surgery Admissions
    const petAdmissions = clinicAdmissions.filter((a) => {
      if (pet.patientId && a.patientId) return a.patientId === pet.patientId;
      const matchesCust =
        a.customerId === customer.id ||
        (!a.customerId && custPhone && normalizePhone(a.ownerMobile) === custPhone);
      if (!matchesCust) return false;
      if (isSinglePet) return true;
      return a.patientName.trim().toLowerCase() === petNameLower;
    });

    for (const a of petAdmissions) {
      entries.push({
        id: `ipd_${a.id}`,
        sortDate: `${a.admittedDate}T11:00`,
        displayDate: a.admittedDate,
        category: 'admission',
        source: 'emr',
        title: a.procedureOrReason,
        subtitle: `${a.caseCode} · ${a.caseType.replace('_', ' ')} · ${a.status}`,
        notes: [a.progressNotes, a.dischargeSummary].filter(Boolean).join(' — '),
        doctorName: a.doctorName,
        amount: a.totalFee,
        badgeText: a.caseCode,
      });
    }

    entries.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
    return entries;
  };

  const timelineByPetKey = useMemo(() => {
    const map = new Map<string, TimelineEntry[]>();
    for (const pet of customerPets) {
      map.set(pet.petKey, buildTimelineForPet(pet));
    }
    return map;
  }, [
    customerPets,
    customerLinks,
    consultations,
    clinicVaccinations,
    clinicLabReports,
    clinicAdmissions,
    salesById,
    customer.id,
    custPhone,
  ]);

  const activeTimeline = useMemo(
    () => (activePet ? timelineByPetKey.get(activePet.petKey) || [] : []),
    [activePet, timelineByPetKey]
  );

  const filteredTimeline = useMemo(() => {
    if (timelineFilter === 'all') return activeTimeline;
    if (timelineFilter === 'other') {
      return activeTimeline.filter(
        (e) => e.category === 'lab_report' || e.category === 'admission'
      );
    }
    return activeTimeline.filter((e) => e.category === timelineFilter);
  }, [activeTimeline, timelineFilter]);

  const counts = useMemo(() => {
    let consult = 0;
    let vaccine = 0;
    let other = 0;
    let linkedInvoices = 0;
    for (const e of activeTimeline) {
      if (e.category === 'consultation_note') consult += 1;
      else if (e.category === 'vaccination_record') vaccine += 1;
      else other += 1;
      if (e.source === 'linked_invoice') linkedInvoices += 1;
    }
    return {
      total: activeTimeline.length,
      consult,
      vaccine,
      other,
      linkedInvoices,
    };
  }, [activeTimeline]);

  // Map of saleId -> existing links for this pet so staff can see which invoices are already linked
  const linkedSaleIdsForActivePet = useMemo(() => {
    if (!activePet) return new Set<string>();
    return new Set(
      customerLinks
        .filter((l) => l.petKey === activePet.petKey)
        .map((l) => l.saleId)
    );
  }, [customerLinks, activePet]);

  const openNewLinkForm = () => {
    setEditingLink(null);
    const firstUnlinked =
      customerSales.find((s) => !linkedSaleIdsForActivePet.has(s.id)) || customerSales[0];
    if (firstUnlinked) {
      setSelectedSaleId(firstUnlinked.id);
      const guessedType: PetMedicalLinkType = firstUnlinked.items.some((it) =>
        /vaccin|rabies|fmd|dhpp|booster|deworm/i.test(it.productName)
      )
        ? 'vaccination_record'
        : 'consultation_note';
      setLinkType(guessedType);
      setClinicalTitle(defaultTitleForSale(firstUnlinked, guessedType));
    } else {
      setSelectedSaleId('');
      setLinkType('consultation_note');
      setClinicalTitle('');
    }
    setClinicalNotes('');
    setDoctorName(shop.ownerName || operator.name || '');
    setNextDueDate('');
    setErrorMsg('');
    setStatusMsg('');
    setShowLinkForm(true);
  };

  const openEditLinkForm = (link: PetMedicalLink) => {
    setEditingLink(link);
    setSelectedSaleId(link.saleId);
    setLinkType(link.linkType);
    setClinicalTitle(link.clinicalTitle);
    setClinicalNotes(link.clinicalNotes || '');
    setDoctorName(link.doctorName || '');
    setNextDueDate(link.nextDueDate || '');
    setErrorMsg('');
    setStatusMsg('');
    setShowLinkForm(true);
  };

  const handleInvoiceChange = (nextSaleId: string) => {
    setSelectedSaleId(nextSaleId);
    const sale = salesById.get(nextSaleId);
    if (sale && !editingLink) {
      setClinicalTitle(defaultTitleForSale(sale, linkType));
    }
  };

  const handleLinkTypeChange = (nextType: PetMedicalLinkType) => {
    setLinkType(nextType);
    if (!editingLink) {
      const sale = salesById.get(selectedSaleId);
      if (sale) {
        const prevDefault = defaultTitleForSale(sale, linkType);
        if (!clinicalTitle.trim() || clinicalTitle.trim() === prevDefault) {
          setClinicalTitle(defaultTitleForSale(sale, nextType));
        }
      }
    }
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePet) return;
    setErrorMsg('');
    setStatusMsg('');

    const sale =
      salesById.get(selectedSaleId) ||
      (editingLink
        ? ({
            id: editingLink.saleId,
            invoiceNumber: editingLink.invoiceNumber,
            invoiceDate: editingLink.invoiceDate,
            grandTotal: editingLink.invoiceTotal,
            items: [],
          } as unknown as SalesInvoice)
        : undefined);

    if (!sale) {
      setErrorMsg(
        lang === 'te'
          ? 'దయచేసి లింక్ చేయడానికి గత బిల్లును ఎంచుకోండి.'
          : 'Please select a past invoice to link.'
      );
      return;
    }

    if (!clinicalTitle.trim()) {
      setErrorMsg(
        lang === 'te'
          ? 'క్లినికల్ శీర్షికను నమోదు చేయండి.'
          : 'Please enter a short clinical summary title.'
      );
      return;
    }

    setSavingLink(true);
    try {
      await savePetMedicalLink(shop, operator, {
        id: editingLink?.id,
        customerId: customer.id,
        patientId: activePet.patientId,
        petKey: activePet.petKey,
        petName: activePet.name,
        species: activePet.species,
        sale,
        linkType,
        clinicalTitle,
        clinicalNotes,
        doctorName,
        nextDueDate: linkType === 'vaccination_record' ? nextDueDate : '',
      });
      setShowLinkForm(false);
      setEditingLink(null);
      setStatusMsg(
        editingLink
          ? lang === 'te'
            ? 'మెడికల్ హిస్టరీ ఎంట్రీ అప్‌డేట్ చేయబడింది.'
            : 'Clinical timeline entry updated.'
          : lang === 'te'
            ? `బిల్లు ${sale.invoiceNumber} ${activePet.name} మెడికల్ హిస్టరీకి లింక్ చేయబడింది.`
            : `Linked ${sale.invoiceNumber} to ${activePet.name}'s medical history.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save medical history link.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleUnlink = async (link: PetMedicalLink) => {
    setErrorMsg('');
    setStatusMsg('');
    setSavingLink(true);
    try {
      await deletePetMedicalLink(shop, operator, link);
      setConfirmUnlinkId(null);
      setStatusMsg(
        lang === 'te'
          ? `బిల్లు ${link.invoiceNumber} టైమ్‌లైన్ నుండి తొలగించబడింది.`
          : `Unlinked ${link.invoiceNumber} from ${link.petName}'s timeline.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to unlink invoice.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleAddPet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPetName.trim()) return;
    setSavingPet(true);
    setErrorMsg('');
    try {
      const newPatientId = await saveAnimalPatient(shop, operator, {
        animalName: newPetName.trim(),
        species: newPetSpecies,
        breed: newPetBreed.trim(),
        sex: toClinicAnimalSex(newPetSex, newPetAltered),
        ageText: newPetAge.trim(),
        weightKg: 0,
        tagOrMicrochip: '',
        coatColor: '',
        customerId: customer.id,
        ownerName: customer.name,
        ownerMobile: customer.mobile,
        villageTown: customer.villageTown,
        allergies: '',
        chronicConditions: '',
        status: 'active',
      });
      setSelectedPetKey(newPatientId);
      setShowAddPetForm(false);
      setNewPetName('');
      setNewPetBreed('');
      setNewPetAge('');
      setNewPetSex('Male');
      setNewPetAltered('No');
      setStatusMsg(
        lang === 'te'
          ? `${newPetName.trim()} ప్రొఫైల్ జోడించబడింది.`
          : `Added ${newPetName.trim()} to ${customer.name}'s pets.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add pet profile.');
    } finally {
      setSavingPet(false);
    }
  };

  const selectedSaleObj = salesById.get(selectedSaleId);

  return (
    <div className="space-y-4">
      {/* Status / Error Alerts */}
      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {statusMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            {statusMsg}
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Per-Pet Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          {customerPets.map((pet) => {
            const isSelected = activePet?.petKey === pet.petKey;
            const petCount = (timelineByPetKey.get(pet.petKey) || []).length;
            return (
              <button
                key={pet.petKey}
                type="button"
                onClick={() => {
                  setSelectedPetKey(pet.petKey);
                  setShowLinkForm(false);
                  setEditingLink(null);
                  setConfirmUnlinkId(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <PawPrint className="w-3.5 h-3.5 shrink-0" />
                <span>{pet.name}</span>
                <span className={`text-[11px] font-normal ${isSelected ? 'text-slate-200' : 'text-slate-600'}`}>
                  · {pet.species}
                </span>
                <span
                  className={`font-mono-num text-[11px] ml-0.5 ${
                    isSelected ? 'text-teal-300' : 'text-slate-600'
                  }`}
                >
                  ({petCount})
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddPetForm((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {lang === 'te' ? 'మరో పెంపుడు జంతువు' : 'Add Pet'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (showLinkForm && !editingLink) {
              setShowLinkForm(false);
            } else {
              openNewLinkForm();
            }
          }}
          disabled={customerSales.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap cursor-pointer transition-colors"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          {lang === 'te' ? 'గత బిల్లును లింక్ చేయి' : 'Link Past Invoice'}
        </button>
      </div>

      {/* Inline Quick-Add Pet Form */}
      {showAddPetForm && (
        <form
          onSubmit={handleAddPet}
          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">
              {lang === 'te' ? 'కొత్త పెంపుడు జంతువును నమోదు చేయండి' : 'Register Additional Pet for Timeline'}
            </h4>
            <button
              type="button"
              onClick={() => setShowAddPetForm(false)}
              className="p-0.5 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Pet Name *</label>
              <input
                type="text"
                required
                value={newPetName}
                onChange={(e) => setNewPetName(e.target.value)}
                placeholder="e.g. Milo, Rocky"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Species</label>
              <select
                value={newPetSpecies}
                onChange={(e) => setNewPetSpecies(e.target.value as ClinicAnimalSpecies)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
              >
                {SPECIES_OPTIONS.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Breed</label>
              <input
                type="text"
                value={newPetBreed}
                onChange={(e) => setNewPetBreed(e.target.value)}
                placeholder="e.g. Persian, Murrah"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Age</label>
                <input
                  type="text"
                  value={newPetAge}
                  onChange={(e) => setNewPetAge(e.target.value)}
                  placeholder="2 yrs"
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Sex</label>
                <select
                  value={newPetSex}
                  onChange={(e) => {
                    const nextSex = e.target.value as ClinicBaseSex;
                    setNewPetSex(nextSex);
                    setNewPetAltered(nextSex === 'Male' || nextSex === 'Female' ? 'No' : '');
                  }}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg"
                >
                  {CLINIC_BASE_SEX_OPTIONS.map((sx) => (
                    <option key={sx} value={sx}>
                      {sx}
                    </option>
                  ))}
                </select>
              </div>
              {getAlteredLabel(newPetSex) && (
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {getAlteredLabel(newPetSex)}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Yes', 'No'] as const).map((choice) => {
                      const active = (newPetAltered || 'No') === choice;
                      return (
                        <button
                          key={choice}
                          type="button"
                          onClick={() => setNewPetAltered(choice)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? choice === 'Yes'
                                ? 'bg-teal-600 text-white border-teal-600'
                                : 'bg-slate-800 text-white border-slate-800'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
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
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddPetForm(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPet || !newPetName.trim()}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg cursor-pointer"
            >
              {savingPet ? 'Saving...' : 'Save Pet Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Active Pet Clinical Summary Strip */}
      {activePet && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">{activePet.name}</h3>
              {activePet.patientCode && (
                <span className="font-mono-num text-[11px] font-semibold text-teal-800">
                  {activePet.patientCode}
                </span>
              )}
              <span className="text-xs text-slate-500">
                {[
                  activePet.species,
                  activePet.breed,
                  activePet.ageText,
                  activePet.sex && activePet.sex !== 'Unknown'
                    ? formatSexDisplay(activePet.sex)
                    : '',
                  activePet.weightKg ? `${activePet.weightKg} kg` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            {(activePet.allergies || activePet.chronicConditions) && (
              <p className="text-[11px] text-amber-800 mt-1">
                {activePet.allergies ? `Allergies: ${activePet.allergies}` : ''}
                {activePet.allergies && activePet.chronicConditions ? ' · ' : ''}
                {activePet.chronicConditions ? `Chronic: ${activePet.chronicConditions}` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs">
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Consultations</p>
              <p className="font-mono-num font-bold text-slate-900">{counts.consult}</p>
            </div>
            <div className="h-6 w-px bg-slate-200" />
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Vaccinations</p>
              <p className="font-mono-num font-bold text-emerald-700">{counts.vaccine}</p>
            </div>
            <div className="h-6 w-px bg-slate-200" />
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Linked Bills</p>
              <p className="font-mono-num font-bold text-teal-800">
                {counts.linkedInvoices}/{customerSales.length}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Link Past Invoice Form Panel */}
      {showLinkForm && activePet && (
        <form
          onSubmit={handleSaveLink}
          className="p-4 rounded-xl bg-teal-50/40 border border-teal-200 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900">
                {editingLink
                  ? lang === 'te'
                    ? `లింక్ చేసిన బిల్లును సవరించండి (${editingLink.invoiceNumber})`
                    : `Edit Linked Invoice (${editingLink.invoiceNumber})`
                  : lang === 'te'
                    ? `${activePet.name} కోసం గత బిల్లును లింక్ చేయండి`
                    : `Link Past Invoice to ${activePet.name}`}
              </h4>
              <p className="text-[11px] text-slate-600">
                {lang === 'te'
                  ? 'బిల్లును కన్సల్టేషన్ నోట్ లేదా వ్యాక్సినేషన్ రికార్డ్‌గా వర్గీకరించండి.'
                  : 'Classify a past pharmacy invoice as a Consultation Note or Vaccination Record on the clinical timeline.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowLinkForm(false);
                setEditingLink(null);
              }}
              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Past Invoice Selector */}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {lang === 'te' ? 'గత బిల్లు (ఇన్‌వాయిస్) *' : 'Past Customer Invoice *'}
              </label>
              {editingLink ? (
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-800 font-mono-num">
                  {editingLink.invoiceNumber} · {formatDateShort(editingLink.invoiceDate)} ·{' '}
                  {formatCurrency(editingLink.invoiceTotal)}
                  {editingLink.invoiceItemsSummary ? (
                    <span className="font-sans text-slate-500 ml-1.5">
                      ({editingLink.invoiceItemsSummary})
                    </span>
                  ) : null}
                </div>
              ) : (
                <select
                  required
                  value={selectedSaleId}
                  onChange={(e) => handleInvoiceChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                >
                  <option value="">-- Select an invoice --</option>
                  {customerSales.map((inv) => {
                    const alreadyLinked = linkedSaleIdsForActivePet.has(inv.id);
                    const previewItems = inv.items
                      .slice(0, 2)
                      .map((it) => it.productName)
                      .join(', ');
                    return (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} · {formatDateShort(inv.invoiceDate)} ·{' '}
                        {formatCurrency(inv.grandTotal)}
                        {previewItems ? ` — ${previewItems}` : ''}
                        {alreadyLinked ? ' [Already Linked]' : ''}
                      </option>
                    );
                  })}
                </select>
              )}
              {selectedSaleObj && !editingLink && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Items:{' '}
                  {selectedSaleObj.items
                    .map((it) => `${it.productName} ×${it.qty}`)
                    .join(', ')}
                </p>
              )}
            </div>

            {/* Record Category Segmented Selector */}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {lang === 'te' ? 'రికార్డ్ రకం *' : 'Link Invoice As *'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleLinkTypeChange('consultation_note')}
                  className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    linkType === 'consultation_note'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                  {lang === 'te' ? 'కన్సల్టేషన్ నోట్స్' : 'Consultation Notes'}
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkTypeChange('vaccination_record')}
                  className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    linkType === 'vaccination_record'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Syringe className="w-3.5 h-3.5 shrink-0" />
                  {lang === 'te' ? 'వ్యాక్సినేషన్ రికార్డ్స్' : 'Vaccination Records'}
                </button>
              </div>
            </div>

            {/* Clinical Summary Title */}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {linkType === 'vaccination_record'
                  ? lang === 'te'
                    ? 'వ్యాక్సిన్ / డోస్ శీర్షిక *'
                    : 'Vaccine / Protocol Title *'
                  : lang === 'te'
                    ? 'కన్సల్టేషన్ సారాంశం *'
                    : 'Consultation Summary Title *'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={clinicalTitle}
                onChange={(e) => setClinicalTitle(e.target.value)}
                placeholder={
                  linkType === 'vaccination_record'
                    ? 'e.g. Nobivac Rabies Annual Booster'
                    : 'e.g. Skin Allergy & Tick Control Follow-up'
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            {/* Veterinarian */}
            <div className={linkType === 'vaccination_record' ? '' : 'sm:col-span-2'}>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {lang === 'te' ? 'డాక్టర్ / వెటర్నరీ నిపుణుడు' : 'Attending Veterinarian'}
              </label>
              <input
                type="text"
                maxLength={100}
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="Dr. Subba Rao"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            {/* Next Booster Due Date (Vaccination Records only) */}
            {linkType === 'vaccination_record' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {lang === 'te' ? 'తదుపరి బూస్టర్ తేదీ (ఐచ్ఛికం)' : 'Next Booster Due Date (Optional)'}
                </label>
                <input
                  type="date"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            )}

            {/* Clinical Notes */}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {lang === 'te' ? 'క్లినికల్ నోట్స్ / సూచనలు' : 'Clinical Notes / Observations'}
              </label>
              <textarea
                rows={2}
                maxLength={600}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder={
                  linkType === 'vaccination_record'
                    ? 'Dose, route (SC/IM), batch details, post-vaccination reaction...'
                    : 'Symptoms, vitals, diagnosis, follow-up instructions...'
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg resize-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-teal-200/70">
            <button
              type="button"
              onClick={() => {
                setShowLinkForm(false);
                setEditingLink(null);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingLink}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              {savingLink
                ? 'Saving...'
                : editingLink
                  ? 'Save Changes'
                  : 'Link to Clinical Timeline'}
            </button>
          </div>
        </form>
      )}

      {/* Timeline Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setTimelineFilter('all')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              timelineFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setTimelineFilter('consultation_note')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              timelineFilter === 'consultation_note'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Consultations ({counts.consult})
          </button>
          <button
            type="button"
            onClick={() => setTimelineFilter('vaccination_record')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              timelineFilter === 'vaccination_record'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vaccinations ({counts.vaccine})
          </button>
          {counts.other > 0 && (
            <button
              type="button"
              onClick={() => setTimelineFilter('other')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                timelineFilter === 'other'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lab &amp; IPD ({counts.other})
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500">
          {lang === 'te' ? 'కొత్తవి ముందుగా' : 'Chronological · Newest first'}
        </span>
      </div>

      {/* Clinical Timeline Feed */}
      {filteredTimeline.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2.5">
          <ClipboardList className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-800">
              {activeTimeline.length === 0
                ? lang === 'te'
                  ? `${activePet?.name || 'ఈ జంతువు'} కోసం ఇంకా క్లినికల్ టైమ్‌లైన్ రికార్డులు లేవు`
                  : `No clinical timeline records for ${activePet?.name || 'this pet'} yet`
                : 'No records match this filter'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {customerSales.length > 0
                ? 'Link any past invoice from this customer as a Consultation Note or Vaccination Record to build a quick clinical history.'
                : 'Once invoices, consultations, or vaccinations are recorded for this customer, they will appear in this timeline.'}
            </p>
          </div>
          {customerSales.length > 0 && activeTimeline.length === 0 && (
            <button
              type="button"
              onClick={openNewLinkForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              Link First Past Invoice
            </button>
          )}
        </div>
      ) : (
        <div className="relative pl-5 space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {/* Vertical Timeline Rail */}
          <div className="absolute left-2 top-3 bottom-3 w-px bg-slate-200" aria-hidden="true" />

          {filteredTimeline.map((entry) => {
            const isVaccination = entry.category === 'vaccination_record';
            const isConsultation = entry.category === 'consultation_note';
            const isLab = entry.category === 'lab_report';

            const dotBg = isVaccination
              ? 'bg-emerald-600 text-white'
              : isConsultation
                ? 'bg-indigo-600 text-white'
                : isLab
                  ? 'bg-amber-600 text-white'
                  : 'bg-rose-600 text-white';

            const categoryLabel = isVaccination
              ? entry.source === 'linked_invoice'
                ? 'Vaccination Record · Linked Invoice'
                : 'Vaccination / Deworming Record'
              : isConsultation
                ? entry.source === 'linked_invoice'
                  ? 'Consultation Note · Linked Invoice'
                  : 'Clinic Consultation'
                : isLab
                  ? 'Lab / Diagnostic Report'
                  : 'IPD / Surgery Admission';

            const categoryTextClass = isVaccination
              ? 'text-emerald-700'
              : isConsultation
                ? 'text-indigo-700'
                : isLab
                  ? 'text-amber-700'
                  : 'text-rose-700';

            const canDeleteLink =
              entry.linkRecord &&
              (isAdmin ||
                operator.isOwnerAccount ||
                entry.linkRecord.linkedBy === operator.id ||
                (auth.currentUser?.uid && entry.linkRecord.linkedBy === auth.currentUser.uid));

            return (
              <div
                key={entry.id}
                className="relative bg-white border border-slate-200 rounded-xl p-3.5 hover:border-slate-300 transition-colors"
              >
                {/* Timeline Node Icon */}
                <span
                  className={`absolute -left-5 top-4 w-4 h-4 rounded-full flex items-center justify-center ring-4 ring-white ${dotBg}`}
                >
                  {isVaccination ? (
                    <Syringe className="w-2.5 h-2.5" />
                  ) : isConsultation ? (
                    <Stethoscope className="w-2.5 h-2.5" />
                  ) : isLab ? (
                    <FlaskConical className="w-2.5 h-2.5" />
                  ) : (
                    <Activity className="w-2.5 h-2.5" />
                  )}
                </span>

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={`font-semibold ${categoryTextClass}`}>
                        {categoryLabel}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-num text-slate-600 inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        {formatDateShort(entry.displayDate)}
                      </span>
                      {entry.doctorName && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{entry.doctorName}</span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                      {entry.title}
                    </h4>
                  </div>

                  {/* Right Actions for Linked Invoices */}
                  {entry.linkRecord && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditLinkForm(entry.linkRecord!)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        title="Edit clinical note or classification"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {canDeleteLink &&
                        (confirmUnlinkId === entry.linkRecord.id ? (
                          <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-md px-1.5 py-0.5">
                            <button
                              type="button"
                              disabled={savingLink}
                              onClick={() => void handleUnlink(entry.linkRecord!)}
                              className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                            >
                              Unlink
                            </button>
                            <span className="text-slate-400">|</span>
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkId(null)}
                              className="text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmUnlinkId(entry.linkRecord!.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                            title="Unlink invoice from medical history"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {/* Clinical Notes */}
                {entry.notes && (
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{entry.notes}</p>
                )}

                {/* Next Booster Due Date */}
                {entry.nextDueDate && (
                  <p className="text-xs text-emerald-800 font-medium mt-1.5 inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    Next Booster Due:{' '}
                    <span className="font-mono-num font-semibold">
                      {formatDateShort(entry.nextDueDate)}
                    </span>
                  </p>
                )}

                {/* Linked Invoice Metadata & View Button */}
                {entry.source === 'linked_invoice' ? (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex flex-wrap items-center gap-1.5 text-slate-600">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="font-mono-num font-semibold text-slate-800">
                        {entry.invoiceNumber}
                      </span>
                      {typeof entry.amount === 'number' && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono-num font-medium text-slate-800">
                            {formatCurrency(entry.amount)}
                          </span>
                        </>
                      )}
                      {entry.invoiceItemsSummary && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="truncate max-w-xs text-slate-600">
                            {entry.invoiceItemsSummary}
                          </span>
                        </>
                      )}
                    </div>
                    {entry.sale && (
                      <button
                        type="button"
                        onClick={() => onInspectInvoice(entry.sale!)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        View Invoice
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>{entry.subtitle}</span>
                    {typeof entry.amount === 'number' && entry.amount > 0 && (
                      <span className="font-mono-num font-semibold text-slate-700">
                        {formatCurrency(entry.amount)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
