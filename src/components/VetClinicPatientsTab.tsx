import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Edit3,
  FileText,
  HeartPulse,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { deleteAnimalPatient, saveAnimalPatient } from '../services/clinicService';
import { AnimalPatient, ClinicAnimalSpecies, Customer } from '../types';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';
import {
  AnimalPatientHistoryModal,
  patientToHistoryTarget,
} from './AnimalPatientHistoryModal';
import {
  AlteredStatus,
  CLINIC_BASE_SEX_OPTIONS,
  ClinicBaseSex,
  formatSexDisplay,
  getAlteredLabel,
  normalizeSexAndAltered,
  toClinicAnimalSex,
} from '../utils/animalDetails';

const SPECIES_OPTIONS: ClinicAnimalSpecies[] = [
  'Cattle',
  'Buffalo',
  'Goat',
  'Sheep',
  'Dog',
  'Cat',
  'Poultry Flock',
  'Horse',
  'Other',
];

export interface PatientQuickActionPayload {
  patient: AnimalPatient;
  target: 'consultations' | 'prescriptions' | 'vaccinations' | 'labs' | 'ipd' | 'dosage';
}

interface VetClinicPatientsTabProps {
  onQuickAction: (payload: PatientQuickActionPayload) => void;
}

export function VetClinicPatientsTab({ onQuickAction }: VetClinicPatientsTabProps) {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    customers,
    animalPatients,
    clinicVaccinations,
    consultations,
    vetPrescriptions,
    clinicLabReports,
    clinicAdmissions,
    animalWeightLogs,
  } = useShop();

  const [searchTerm, setSearchTerm] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState<'all' | ClinicAnimalSpecies>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deceased' | 'archived'>('active');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<AnimalPatient | null>(null);
  const [timelinePatient, setTimelinePatient] = useState<AnimalPatient | null>(null);

  // Form state
  const [animalName, setAnimalName] = useState('');
  const [species, setSpecies] = useState<ClinicAnimalSpecies>('Cattle');
  const [breed, setBreed] = useState('');
  const [sex, setSex] = useState<ClinicBaseSex>('Female');
  const [altered, setAltered] = useState<AlteredStatus>('No');
  const [ageText, setAgeText] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [tagOrMicrochip, setTagOrMicrochip] = useState('');
  const [coatColor, setCoatColor] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [villageTown, setVillageTown] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [status, setStatus] = useState<'active' | 'deceased' | 'archived'>('active');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return animalPatients.filter((p) => {
      if (speciesFilter !== 'all' && p.species !== speciesFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.patientCode.toLowerCase().includes(q) ||
        p.animalName.toLowerCase().includes(q) ||
        p.species.toLowerCase().includes(q) ||
        p.breed.toLowerCase().includes(q) ||
        p.tagOrMicrochip.toLowerCase().includes(q) ||
        p.ownerName.toLowerCase().includes(q) ||
        p.ownerMobile.toLowerCase().includes(q) ||
        p.villageTown.toLowerCase().includes(q)
      );
    });
  }, [animalPatients, searchTerm, speciesFilter, statusFilter]);

  const patientMetaMap = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const map = new Map<string, { total: number; overdueVaccines: number; latestWeight: number }>();

    for (const p of animalPatients) {
      const normName = p.animalName.trim().toLowerCase();
      const normOwner = p.ownerName.trim().toLowerCase();
      const normTag = (p.tagOrMicrochip || '').trim().toLowerCase();

      const matches = (
        pid: string | undefined,
        pName: string,
        cId: string | undefined,
        oName: string
      ) => {
        if (pid && pid === p.id) return true;
        const sameName = Boolean(normName) && pName.trim().toLowerCase() === normName;
        const sameOwner =
          Boolean(p.customerId && cId && cId === p.customerId) ||
          (Boolean(normOwner) && oName.trim().toLowerCase() === normOwner);
        return sameName && sameOwner;
      };

      const vacs = clinicVaccinations.filter((v) =>
        matches(v.patientId, v.patientName, v.customerId, v.ownerName)
      );
      const overdueVaccines = vacs.filter(
        (v) => Boolean(v.nextDueDate) && v.nextDueDate < today
      ).length;

      const consultCount = consultations.filter((c) => {
        const sameOwner =
          Boolean(p.customerId && c.customerId && c.customerId === p.customerId) ||
          (Boolean(normOwner) &&
            c.customerName.trim().toLowerCase() === normOwner &&
            (!c.customerMobile || !p.ownerMobile || c.customerMobile === p.ownerMobile));
        const details = (c.animalDetails || '').toLowerCase();
        const mentions =
          (Boolean(normName) && details.includes(normName)) ||
          (Boolean(normTag) && details.includes(normTag));
        return sameOwner && (mentions || !c.animalDetails);
      }).length;

      const rxCount = vetPrescriptions.filter((rx) =>
        matches(rx.patientId, rx.patientName, rx.customerId, rx.ownerName)
      ).length;
      const labCount = clinicLabReports.filter((l) =>
        matches(l.patientId, l.patientName, l.customerId, l.ownerName)
      ).length;
      const ipdCount = clinicAdmissions.filter((a) =>
        matches(a.patientId, a.patientName, a.customerId, a.ownerName)
      ).length;
      const weights = animalWeightLogs
        .filter(
          (w) =>
            (w.patientId && w.patientId === p.id) ||
            (!w.patientId && Boolean(normName) && w.patientName.trim().toLowerCase() === normName)
        )
        .sort((a, b) => (b.recordedDate || '').localeCompare(a.recordedDate || ''));

      map.set(p.id, {
        total: vacs.length + consultCount + rxCount + labCount + ipdCount + weights.length,
        overdueVaccines,
        latestWeight: weights[0]?.weightKg || p.weightKg || 0,
      });
    }

    return map;
  }, [
    animalPatients,
    clinicVaccinations,
    consultations,
    vetPrescriptions,
    clinicLabReports,
    clinicAdmissions,
    animalWeightLogs,
  ]);

  const openNew = () => {
    setEditing(null);
    setAnimalName('');
    setSpecies('Cattle');
    setBreed('');
    setSex('Female');
    setAltered('No');
    setAgeText('');
    setWeightKg('');
    setTagOrMicrochip('');
    setCoatColor('');
    setCustomerId('');
    setOwnerName('');
    setOwnerMobile('');
    setVillageTown('');
    setAllergies('');
    setChronicConditions('');
    setStatus('active');
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (p: AnimalPatient) => {
    setEditing(p);
    setAnimalName(p.animalName);
    setSpecies(p.species);
    setBreed(p.breed);
    const normSex = normalizeSexAndAltered(p.sex);
    setSex((normSex.sex === 'Male' || normSex.sex === 'Female' ? normSex.sex : 'Mixed Flock') as ClinicBaseSex);
    setAltered(normSex.altered);
    setAgeText(p.ageText);
    setWeightKg(p.weightKg > 0 ? String(p.weightKg) : '');
    setTagOrMicrochip(p.tagOrMicrochip);
    setCoatColor(p.coatColor);
    setCustomerId(p.customerId || '');
    setOwnerName(p.ownerName);
    setOwnerMobile(p.ownerMobile);
    setVillageTown(p.villageTown);
    setAllergies(p.allergies);
    setChronicConditions(p.chronicConditions);
    setStatus(p.status);
    setFormError('');
    setShowModal(true);
  };

  const handleCustomerPick = (id: string, customerObj?: Customer) => {
    setCustomerId(id);
    const found = customerObj || customers.find((c) => c.id === id);
    if (found) {
      setOwnerName(found.name);
      setOwnerMobile(found.mobile);
      setVillageTown(found.villageTown);
    } else if (!id) {
      setOwnerName('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!animalName.trim()) {
      setFormError('Please enter animal name or flock identifier.');
      return;
    }
    if (!ownerName.trim()) {
      setFormError('Please enter farmer / pet owner name.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await saveAnimalPatient(shop, operator, {
        id: editing?.id,
        animalName,
        species,
        breed,
        sex: toClinicAnimalSex(sex, altered),
        ageText,
        weightKg: Number(weightKg) || 0,
        tagOrMicrochip,
        coatColor,
        customerId: customerId || undefined,
        ownerName,
        ownerMobile,
        villageTown,
        allergies,
        chronicConditions,
        status,
      });
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save patient profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: AnimalPatient) => {
    if (!shop || !operator || !isAdmin) return;
    await deleteAnimalPatient(shop, operator, p);
  };

  if (!shop || !operator) return null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  lang === 'te'
                    ? 'పశువు పేరు, ట్యాగ్ నం., రైతు, గ్రామం వెతకండి...'
                    : 'Search patient, tag/microchip, owner, village...'
                }
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <select
              value={speciesFilter}
              onChange={(e) => setSpeciesFilter(e.target.value as 'all' | ClinicAnimalSpecies)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">{lang === 'te' ? 'అన్ని జాతులు' : 'All Species'}</option>
              {SPECIES_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'deceased' | 'archived')
              }
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="active">Active Patients</option>
              <option value="all">All Statuses</option>
              <option value="deceased">Deceased</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {lang === 'te' ? 'కొత్త పశువు EMR నమోదు' : 'Register Animal Patient'}
          </button>
        </div>

        {filteredPatients.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
            <div className="w-11 h-11 mx-auto rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-3">
              <HeartPulse className="w-5 h-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              {lang === 'te' ? 'పశువు EMR ప్రొఫైల్స్ ఇంకా నమోదు కాలేదు' : 'No animal patient profiles found'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add animals to track medical history and visits.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register First Patient
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-3">Name of Animal</th>
                  <th className="py-2.5 px-3">Species &amp; Breed</th>
                  <th className="py-2.5 px-3">Age</th>
                  <th className="py-2.5 px-3">Sex</th>
                  <th className="py-2.5 px-3">Owner &amp; Village</th>
                  <th className="py-2.5 px-3">Clinical Alerts</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredPatients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors align-top">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setTimelinePatient(p)}
                        className="font-semibold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                      >
                        {p.animalName}
                      </button>
                      <p className="text-[11px] text-slate-500 font-mono-num tabular-nums mt-0.5">
                        {p.patientCode}
                        {p.tagOrMicrochip ? ` · Tag: ${p.tagOrMicrochip}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{p.breed || '—'}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {p.species}
                        {(patientMetaMap.get(p.id)?.latestWeight || p.weightKg) > 0
                          ? ` · ${patientMetaMap.get(p.id)?.latestWeight || p.weightKg} kg`
                          : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap font-mono-num tabular-nums text-slate-800">
                      {p.ageText || '—'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-800 font-medium">
                      {formatSexDisplay(p.sex) || '—'}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{p.ownerName}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        {p.ownerMobile || 'No phone'}
                        {p.villageTown ? ` · ${p.villageTown}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      {p.allergies ? (
                        <p className="text-[11px] text-rose-700 font-medium flex items-start gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span className="line-clamp-1">Allergy: {p.allergies}</span>
                        </p>
                      ) : null}
                      {p.chronicConditions ? (
                        <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                          {p.chronicConditions}
                        </p>
                      ) : null}
                      {!p.allergies && !p.chronicConditions && (patientMetaMap.get(p.id)?.overdueVaccines || 0) === 0 && (
                        <span className="text-[11px] text-slate-600">No alerts recorded</span>
                      )}
                      {(patientMetaMap.get(p.id)?.overdueVaccines || 0) > 0 && (
                        <p className="text-[11px] text-amber-800 font-semibold mt-0.5">
                          {patientMetaMap.get(p.id)?.overdueVaccines} booster
                          {(patientMetaMap.get(p.id)?.overdueVaccines || 0) === 1 ? '' : 's'} overdue
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          p.status === 'active'
                            ? 'text-emerald-700'
                            : p.status === 'deceased'
                              ? 'text-rose-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {p.status === 'active'
                          ? 'Active'
                          : p.status === 'deceased'
                            ? 'Deceased'
                            : 'Archived'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickAction({ patient: p, target: 'dosage' })}
                          title="Dose Calculator"
                          className="p-1.5 rounded-lg text-teal-700 hover:bg-teal-50 border border-teal-200 transition-colors cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickAction({ patient: p, target: 'prescriptions' })}
                          title="Generate Digital Prescription (Rx)"
                          className="p-1.5 rounded-lg text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTimelinePatient(p)}
                          title="View Full Vaccination & Treatment History"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          History
                          {(patientMetaMap.get(p.id)?.total || 0) > 0 && (
                            <span className="font-mono-num text-[11px] text-sky-700">
                              ({patientMetaMap.get(p.id)?.total})
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit Patient"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-amber-700 hover:bg-amber-50 border border-slate-200 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            title="Delete Patient"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register / Edit Patient Modal */}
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
                  {editing ? `Edit Patient · ${editing.patientCode}` : 'Register Animal Patient (EMR)'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Link livestock or pet profile to an owner for longitudinal clinic records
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Name of Animal *
                  </label>
                  <input
                    type="text"
                    required
                    value={animalName}
                    onChange={(e) => setAnimalName(e.target.value)}
                    placeholder="e.g., Lakshmi (HF Cow #4), Bruno, Broiler Batch A"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Species *</label>
                  <select
                    value={species}
                    onChange={(e) => setSpecies(e.target.value as ClinicAnimalSpecies)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {SPECIES_OPTIONS.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Breed</label>
                  <input
                    type="text"
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    placeholder="Murrah, HF, Lab"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                  <input
                    type="text"
                    value={ageText}
                    onChange={(e) => setAgeText(e.target.value)}
                    placeholder="3 yrs / 8 mos"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sex</label>
                  <select
                    value={sex}
                    onChange={(e) => {
                      const nextSex = e.target.value as ClinicBaseSex;
                      setSex(nextSex);
                      setAltered(nextSex === 'Male' || nextSex === 'Female' ? 'No' : '');
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {CLINIC_BASE_SEX_OPTIONS.map((sx) => (
                      <option key={sx} value={sx}>
                        {sx}
                      </option>
                    ))}
                  </select>
                </div>
                {getAlteredLabel(sex) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                            className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5000"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="420"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ear Tag / Pashu Aadhaar / Microchip
                  </label>
                  <input
                    type="text"
                    value={tagOrMicrochip}
                    onChange={(e) => setTagOrMicrochip(e.target.value)}
                    placeholder="12-digit tag or chip ID"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Coat / Markings</label>
                  <input
                    type="text"
                    value={coatColor}
                    onChange={(e) => setCoatColor(e.target.value)}
                    placeholder="Black & White, Golden"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'deceased' | 'archived')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="deceased">Deceased</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-3">
                <CustomerSelectOrNewField
                  customers={customers}
                  selectedCustomerId={customerId}
                  customerName={ownerName}
                  onSelectCustomer={handleCustomerPick}
                  onCustomerNameChange={setOwnerName}
                  initialMobile={ownerMobile}
                  resetKey={showModal ? editing?.id || 'new' : 'closed'}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile</label>
                    <input
                      type="tel"
                      value={ownerMobile}
                      onChange={(e) => setOwnerMobile(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Village / Town</label>
                    <input
                      type="text"
                      value={villageTown}
                      onChange={(e) => setVillageTown(e.target.value)}
                      placeholder="Village or locality"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Known Drug / Food Allergies
                  </label>
                  <input
                    type="text"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder="e.g., Penicillin hypersensitivity"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chronic Conditions / Reproduction Notes
                  </label>
                  <input
                    type="text"
                    value={chronicConditions}
                    onChange={(e) => setChronicConditions(e.target.value)}
                    placeholder="e.g., 3rd lactation, recurrent mastitis, hip dysplasia"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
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
                  {editing ? 'Update Patient EMR' : 'Save Patient EMR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Full Vaccination & Treatment History Modal */}
      {timelinePatient && (
        <AnimalPatientHistoryModal
          target={patientToHistoryTarget(timelinePatient)}
          onClose={() => setTimelinePatient(null)}
          onQuickAction={(actionTarget) => {
            const p = timelinePatient;
            setTimelinePatient(null);
            onQuickAction({ patient: p, target: actionTarget });
          }}
        />
      )}
    </div>
  );
}
