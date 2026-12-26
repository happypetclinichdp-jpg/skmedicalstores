import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Package,
  PackageCheck,
  PackageX,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  DispenseUnit,
  DosageDrugClass,
  DRUG_CLASS_LIST,
  FORMULARY_SPECIES_LIST,
  inferClinicSpecies,
  matchInventoryForDrug,
  parsePackSizeCapacity,
  VET_DOSAGE_FORMULARY,
  VetFormularyDrug,
} from '../data/vetDosageFormulary';
import { AnimalPatient, ClinicAnimalSpecies, VetPrescriptionItem } from '../types';
import { formatCurrency, round2, todayISO } from '../utils/calculations';

interface VetDosageCalculatorPanelProps {
  preselectedPatient?: AnimalPatient | null;
  onClearPreselected?: () => void;
  /** Optional initial species/weight when embedded inside a Consultation modal */
  initialSpecies?: string;
  initialWeightKg?: number;
  /** Compact embedded mode inside OPD / Clinical Exam modals */
  compact?: boolean;
  /** Callback to insert generated Rx line directly into Treatment (Box 8) */
  onInsertRx?: (rxLine: string) => void;
  /** Callback to add a structured medicine item directly into Digital Prescription Builder */
  onAddRxItem?: (item: VetPrescriptionItem) => void;
}

function formatQty(val: number, unit: DispenseUnit): string {
  if (!Number.isFinite(val) || val <= 0) return `0 ${unit}`;
  if (unit === 'tab' || unit === 'bolus') {
    const rounded = Math.round(val * 4) / 4; // quarter-tablet precision
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(2).replace(/0$/, '')} ${
      rounded === 1 ? unit : unit === 'bolus' ? 'boluses' : `${unit}s`
    }`;
  }
  if (val < 1) return `${val.toFixed(2)} ${unit}`;
  if (val < 10) return `${val.toFixed(1)} ${unit}`;
  return `${Math.round(val * 10) / 10} ${unit}`;
}

export function VetDosageCalculatorPanel({
  preselectedPatient,
  onClearPreselected,
  initialSpecies,
  initialWeightKg,
  compact = false,
  onInsertRx,
  onAddRxItem,
}: VetDosageCalculatorPanelProps) {
  const { products, batches, animalPatients, animalWeightLogs } = useShop();

  // Mode: curated formulary vs custom inventory medicine
  const [calcMode, setCalcMode] = useState<'formulary' | 'custom_inventory'>('formulary');

  // Patient / Weight inputs
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [species, setSpecies] = useState<ClinicAnimalSpecies>(
    initialSpecies ? inferClinicSpecies(initialSpecies) : 'Cattle'
  );
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lb'>('kg');
  const [weightInput, setWeightInput] = useState<string>(
    initialWeightKg && initialWeightKg > 0 ? String(initialWeightKg) : '350'
  );

  // Formulary filters & selection
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState<'all' | DosageDrugClass>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedDrugId, setSelectedDrugId] = useState<string>(VET_DOSAGE_FORMULARY[0].id);

  // Adjustable dose parameters for selected formulary drug
  const [customMgPerKg, setCustomMgPerKg] = useState<string>('');
  const [customConcentration, setCustomConcentration] = useState<string>('');
  const [durationDays, setDurationDays] = useState<string>('3');

  // Custom Inventory Drug mode states
  const [customProductId, setCustomProductId] = useState<string>('');
  const [customInvMgPerKg, setCustomInvMgPerKg] = useState<string>('10');
  const [customInvConc, setCustomInvConc] = useState<string>('100');
  const [customInvUnit, setCustomInvUnit] = useState<DispenseUnit>('ml');
  const [customInvDosesPerDay, setCustomInvDosesPerDay] = useState<string>('1');
  const [customInvDays, setCustomInvDays] = useState<string>('3');
  const [customInvRoute, setCustomInvRoute] = useState<string>('IM');

  // Copy feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  // Latest logged weight map by patientId
  const latestWeightByPatient = useMemo(() => {
    const map = new Map<string, { weightKg: number; date: string }>();
    for (const log of animalWeightLogs) {
      const existing = map.get(log.patientId);
      if (!existing || log.recordedDate >= existing.date) {
        map.set(log.patientId, { weightKg: log.weightKg, date: log.recordedDate });
      }
    }
    return map;
  }, [animalWeightLogs]);

  // Apply preselectedPatient handoff
  useEffect(() => {
    if (!preselectedPatient) return;
    setSelectedPatientId(preselectedPatient.id);
    setSpecies(preselectedPatient.species);
    setWeightUnit('kg');
    const latest = latestWeightByPatient.get(preselectedPatient.id);
    const w = latest?.weightKg || preselectedPatient.weightKg || 0;
    if (w > 0) setWeightInput(String(w));
    onClearPreselected?.();
  }, [preselectedPatient, latestWeightByPatient, onClearPreselected]);

  // Sync initialSpecies / initialWeightKg when embedded in modal
  useEffect(() => {
    if (initialSpecies) {
      setSpecies(inferClinicSpecies(initialSpecies));
    }
  }, [initialSpecies]);

  useEffect(() => {
    if (initialWeightKg && initialWeightKg > 0) {
      setWeightUnit('kg');
      setWeightInput(String(initialWeightKg));
    }
  }, [initialWeightKg]);

  const selectedPatient = useMemo(
    () => animalPatients.find((p) => p.id === selectedPatientId) || null,
    [animalPatients, selectedPatientId]
  );

  const handlePatientSelect = (pid: string) => {
    setSelectedPatientId(pid);
    const found = animalPatients.find((p) => p.id === pid);
    if (found) {
      setSpecies(found.species);
      setWeightUnit('kg');
      const latest = latestWeightByPatient.get(found.id);
      const w = latest?.weightKg || found.weightKg || 0;
      if (w > 0) {
        setWeightInput(String(w));
      } else {
        // Sensible default by species if EMR weight is 0
        const defaults: Record<ClinicAnimalSpecies, number> = {
          Cattle: 380,
          Buffalo: 460,
          Goat: 28,
          Sheep: 32,
          Dog: 18,
          Cat: 4,
          Horse: 420,
          'Poultry Flock': 2,
          Other: 15,
        };
        setWeightInput(String(defaults[found.species] || 20));
      }
    }
  };

  const weightKg = useMemo(() => {
    const raw = Number(weightInput);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return weightUnit === 'lb' ? round2(raw * 0.45359237) : round2(raw);
  }, [weightInput, weightUnit]);

  // Pre-compute live inventory match for every formulary drug
  const enrichedFormulary = useMemo(() => {
    return VET_DOSAGE_FORMULARY.map((drug) => {
      const speciesDose = drug.speciesDoses[species] || null;
      const inventory = matchInventoryForDrug(drug, products, batches);
      return {
        drug,
        speciesDose,
        inventory,
      };
    });
  }, [species, products, batches]);

  // Filter formulary list for current species + search + class + inStockOnly
  const filteredFormulary = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedFormulary
      .filter(({ drug, speciesDose, inventory }) => {
        if (!speciesDose) return false;
        if (classFilter !== 'all' && drug.drugClass !== classFilter) return false;
        if (inStockOnly && inventory.status !== 'in_stock' && inventory.status !== 'low_stock') {
          return false;
        }
        if (!q) return true;
        return (
          drug.genericName.toLowerCase().includes(q) ||
          drug.drugClass.toLowerCase().includes(q) ||
          drug.commonBrands.some((b) => b.toLowerCase().includes(q)) ||
          inventory.matchedProducts.some((m) => m.product.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        // Surface in-stock drugs first so clinicians see available stock immediately
        const rank = (s: string) =>
          s === 'in_stock' ? 0 : s === 'low_stock' ? 1 : s === 'out_of_stock' ? 2 : 3;
        const diff = rank(a.inventory.status) - rank(b.inventory.status);
        if (diff !== 0) return diff;
        return a.drug.genericName.localeCompare(b.drug.genericName);
      });
  }, [enrichedFormulary, searchTerm, classFilter, inStockOnly]);

  // Keep selectedDrugId valid for the selected species
  const activeEntry = useMemo(() => {
    const direct = filteredFormulary.find((item) => item.drug.id === selectedDrugId);
    if (direct) return direct;
    return filteredFormulary[0] || null;
  }, [filteredFormulary, selectedDrugId]);

  // Sync adjustable inputs whenever active drug or species changes
  useEffect(() => {
    if (!activeEntry || !activeEntry.speciesDose) return;
    setSelectedDrugId(activeEntry.drug.id);
    setCustomMgPerKg(String(activeEntry.speciesDose.defaultMgKg));
    setCustomConcentration(String(activeEntry.drug.concentrationValue));
    setDurationDays(String(activeEntry.drug.defaultDurationDays));
  }, [activeEntry?.drug.id, species]);

  // Calculate exact dosage numbers for active formulary drug
  const dosageCalc = useMemo(() => {
    if (!activeEntry || !activeEntry.speciesDose || weightKg <= 0) return null;
    const { drug, speciesDose } = activeEntry;
    const mgPerKg = Number(customMgPerKg) || speciesDose.defaultMgKg;
    const conc = Number(customConcentration) || drug.concentrationValue;
    const days = Math.max(1, Number(durationDays) || drug.defaultDurationDays);

    let singleDoseMg = weightKg * mgPerKg;
    let capped = false;
    if (speciesDose.maxSingleDoseMg && singleDoseMg > speciesDose.maxSingleDoseMg) {
      singleDoseMg = speciesDose.maxSingleDoseMg;
      capped = true;
    }

    const singleDoseUnits = conc > 0 ? singleDoseMg / conc : 0;

    // Determine total number of administrations across the course
    const totalAdministrations =
      drug.dosesPerDay === 0
        ? 1
        : drug.dosesPerDay < 1
          ? Math.max(1, Math.ceil(days * drug.dosesPerDay))
          : Math.max(1, Math.round(days * drug.dosesPerDay));

    const dailyDoseMg =
      drug.dosesPerDay === 0 ? singleDoseMg : singleDoseMg * Math.max(1, drug.dosesPerDay);
    const dailyDoseUnits =
      drug.dosesPerDay === 0 ? singleDoseUnits : singleDoseUnits * Math.max(1, drug.dosesPerDay);

    const courseTotalUnits = singleDoseUnits * totalAdministrations;
    const courseTotalMg = singleDoseMg * totalAdministrations;

    const outOfRange =
      mgPerKg < speciesDose.minMgKg * 0.99 || mgPerKg > speciesDose.maxMgKg * 1.01;

    // Best matched inventory product & course sufficiency check
    const primaryMatch = activeEntry.inventory.matchedProducts[0] || null;
    let packsRequired: number | null = null;
    let stockSufficient: boolean | null = null;
    if (primaryMatch) {
      if (
        primaryMatch.parsedPackCapacity &&
        primaryMatch.parsedPackUnit === drug.dispenseUnit &&
        primaryMatch.parsedPackCapacity > 0
      ) {
        packsRequired = Math.max(1, Math.ceil(courseTotalUnits / primaryMatch.parsedPackCapacity));
        stockSufficient = primaryMatch.liveStock >= packsRequired;
      } else {
        stockSufficient = primaryMatch.liveStock > 0;
      }
    }

    const rxLine = `${drug.genericName}${primaryMatch ? ` [${primaryMatch.product.name}]` : ''} — ${formatQty(
      singleDoseUnits,
      drug.dispenseUnit
    )} (${round2(singleDoseMg)} mg @ ${mgPerKg} mg/kg for ${weightKg} kg ${species}) ${drug.route} ${
      drug.frequencyLabel
    }${drug.dosesPerDay > 0 ? ` × ${days} ${days === 1 ? 'day' : 'days'}` : ''}`;

    return {
      mgPerKg,
      conc,
      days,
      singleDoseMg: round2(singleDoseMg),
      singleDoseUnits: round2(singleDoseUnits),
      dailyDoseMg: round2(dailyDoseMg),
      dailyDoseUnits: round2(dailyDoseUnits),
      totalAdministrations,
      courseTotalUnits: round2(courseTotalUnits),
      courseTotalMg: round2(courseTotalMg),
      capped,
      outOfRange,
      primaryMatch,
      packsRequired,
      stockSufficient,
      rxLine,
    };
  }, [activeEntry, weightKg, customMgPerKg, customConcentration, durationDays, species]);

  // Inventory catalog list for Custom Inventory Drug mode
  const activeInventoryProducts = useMemo(() => {
    const today = todayISO();
    return products
      .filter((p) => p.active && p.category !== 'dairy_equipment' && p.category !== 'pet_accessories')
      .map((p) => {
        const pBatches = batches
          .filter((b) => b.productId === p.id && b.quantity > 0 && (!b.expiryDate || b.expiryDate >= today))
          .sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'));
        const liveStock = pBatches.length > 0 ? pBatches.reduce((s, b) => s + b.quantity, 0) : Math.max(0, p.totalStock || 0);
        return {
          product: p,
          liveStock,
          nearestBatch: pBatches[0],
          packParsed: parsePackSizeCapacity(p.packSize),
        };
      })
      .sort((a, b) => b.liveStock - a.liveStock);
  }, [products, batches]);

  const selectedCustomInv = useMemo(
    () => activeInventoryProducts.find((item) => item.product.id === customProductId) || activeInventoryProducts[0] || null,
    [activeInventoryProducts, customProductId]
  );

  const customInvCalc = useMemo(() => {
    if (!selectedCustomInv || weightKg <= 0) return null;
    const mgKg = Number(customInvMgPerKg) || 0;
    const conc = Number(customInvConc) || 0;
    const perDay = Math.max(0.5, Number(customInvDosesPerDay) || 1);
    const days = Math.max(1, Number(customInvDays) || 1);
    if (mgKg <= 0 || conc <= 0) return null;

    const singleMg = weightKg * mgKg;
    const singleUnits = singleMg / conc;
    const courseUnits = singleUnits * Math.max(1, Math.round(perDay * days));
    const packsNeeded =
      selectedCustomInv.packParsed &&
      selectedCustomInv.packParsed.unit === customInvUnit &&
      selectedCustomInv.packParsed.value > 0
        ? Math.max(1, Math.ceil(courseUnits / selectedCustomInv.packParsed.value))
        : null;

    const rxLine = `${selectedCustomInv.product.name} (${conc} mg/${customInvUnit}) — ${formatQty(
      singleUnits,
      customInvUnit
    )} (${round2(singleMg)} mg @ ${mgKg} mg/kg for ${weightKg} kg ${species}) ${customInvRoute} × ${perDay}/day × ${days}d`;

    return {
      singleMg: round2(singleMg),
      singleUnits: round2(singleUnits),
      courseUnits: round2(courseUnits),
      packsNeeded,
      sufficient: packsNeeded ? selectedCustomInv.liveStock >= packsNeeded : selectedCustomInv.liveStock > 0,
      rxLine,
    };
  }, [
    selectedCustomInv,
    weightKg,
    customInvMgPerKg,
    customInvConc,
    customInvUnit,
    customInvDosesPerDay,
    customInvDays,
    customInvRoute,
    species,
  ]);

  // Summary KPIs for the clinic formulary matched against live stock
  const stockCoverageStats = useMemo(() => {
    const speciesDrugs = enrichedFormulary.filter((e) => e.speciesDose !== null);
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const item of speciesDrugs) {
      if (item.inventory.status === 'in_stock') inStock++;
      else if (item.inventory.status === 'low_stock') lowStock++;
      else if (item.inventory.status === 'out_of_stock') outOfStock++;
    }
    return {
      totalForSpecies: speciesDrugs.length,
      inStock,
      lowStock,
      outOfStock,
    };
  }, [enrichedFormulary]);

  const handleCopyRx = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in iframe; fallback silent
    }
  };

  const handleInsertRx = (text: string, id: string) => {
    if (!onInsertRx) return;
    onInsertRx(text);
    setInsertedId(id);
    setTimeout(() => setInsertedId(null), 1800);
  };

  const handleAddStructuredRx = (item: VetPrescriptionItem, id: string) => {
    if (!onAddRxItem) return;
    onAddRxItem(item);
    setInsertedId(id);
    setTimeout(() => setInsertedId(null), 1800);
  };

  const renderStockBadge = (status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'not_in_catalog', liveStock: number) => {
    if (status === 'in_stock') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 font-mono-num">
          <PackageCheck className="w-3.5 h-3.5 shrink-0" />
          In Stock ({liveStock})
        </span>
      );
    }
    if (status === 'low_stock') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 font-mono-num">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Low Stock ({liveStock})
        </span>
      );
    }
    if (status === 'out_of_stock') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 font-mono-num">
          <PackageX className="w-3.5 h-3.5 shrink-0" />
          Out of Stock (0)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
        <Package className="w-3.5 h-3.5 shrink-0" />
        Not in Inventory
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Dose Calculator &amp; Stock Check
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Weight-based single dose, daily, and full-course calculation matched against live pharmacy stock
            </p>
          </div>

          <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setCalcMode('formulary')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                calcMode === 'formulary'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Formulary ({stockCoverageStats.totalForSpecies})
            </button>
            <button
              type="button"
              onClick={() => setCalcMode('custom_inventory')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                calcMode === 'custom_inventory'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Inventory Medicine ({activeInventoryProducts.length})
            </button>
          </div>
        </div>

        {/* Patient & Body Weight Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Load Animal Patient (EMR)
            </label>
            <select
              value={selectedPatientId}
              onChange={(e) => handlePatientSelect(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <option value="">— Manual Species &amp; Weight Entry —</option>
              {animalPatients
                .filter((p) => p.status === 'active')
                .map((p) => {
                  const latestW = latestWeightByPatient.get(p.id)?.weightKg || p.weightKg;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.animalName} ({p.species}
                      {latestW > 0 ? ` · ${latestW} kg` : ''}) — {p.ownerName}
                    </option>
                  );
                })}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Species
            </label>
            <select
              value={species}
              onChange={(e) => setSpecies(e.target.value as ClinicAnimalSpecies)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              {FORMULARY_SPECIES_LIST.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Body Weight ({weightUnit})
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0.1}
                max={5000}
                step="0.1"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder="e.g., 350"
                className="w-full px-3 py-2 text-xs font-mono-num font-bold bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
              <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => setWeightUnit('kg')}
                  className={`px-2.5 py-2 text-[11px] font-semibold cursor-pointer ${
                    weightUnit === 'kg' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  kg
                </button>
                <button
                  type="button"
                  onClick={() => setWeightUnit('lb')}
                  className={`px-2.5 py-2 text-[11px] font-semibold cursor-pointer ${
                    weightUnit === 'lb' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  lb
                </button>
              </div>
            </div>
            {weightUnit === 'lb' && weightKg > 0 && (
              <p className="text-[11px] text-slate-600 font-mono-num mt-0.5">
                = {weightKg} kg metric
              </p>
            )}
          </div>

          <div className="md:col-span-2 flex flex-col justify-end">
            <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-center">
              <p className="text-[11px] uppercase text-slate-600 font-semibold">Live Matches</p>
              <p className="text-xs font-mono-num tabular-nums font-bold text-emerald-700">
                {stockCoverageStats.inStock + stockCoverageStats.lowStock} / {stockCoverageStats.totalForSpecies} in stock
              </p>
            </div>
          </div>
        </div>

        {/* Patient Allergy / Chronic Safety Banner */}
        {selectedPatient && (selectedPatient.allergies || selectedPatient.chronicConditions) && (
          <div className="flex flex-wrap items-start gap-3 px-3.5 py-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs">
            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {selectedPatient.allergies && (
                <p className="font-semibold text-rose-900">
                  Recorded Allergy ({selectedPatient.animalName}): {selectedPatient.allergies}
                </p>
              )}
              {selectedPatient.chronicConditions && (
                <p className="text-rose-800">
                  Chronic Conditions: {selectedPatient.chronicConditions}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODE 1: CURATED VETERINARY FORMULARY + LIVE INVENTORY */}
      {calcMode === 'formulary' && (
        <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-12' : 'xl:grid-cols-12'} gap-4`}>
          {/* Left Pane: Drug Formulary Selector */}
          <div
            className={`${
              compact ? 'lg:col-span-5' : 'xl:col-span-5'
            } bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3`}
          >
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search drug, brand (e.g., Enrocin, Melonex, Berenil)..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value as 'all' | DosageDrugClass)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">All Drug Classes</option>
                  {DRUG_CLASS_LIST.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  In-Stock Only
                </label>
              </div>
            </div>

            <div className={`space-y-1.5 overflow-y-auto pr-1 ${compact ? 'max-h-[340px]' : 'max-h-[540px]'}`}>
              {filteredFormulary.length === 0 ? (
                <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50">
                  <p className="text-xs font-semibold text-slate-700">No matching formulary drugs</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {inStockOnly
                      ? 'Uncheck "In-Stock Only" to view all reference drugs for this species.'
                      : 'Try clearing the search term or switch to "Inventory Medicine".'}
                  </p>
                </div>
              ) : (
                filteredFormulary.map(({ drug, speciesDose, inventory }) => {
                  const isSelected = activeEntry?.drug.id === drug.id;
                  const estDoseUnits =
                    speciesDose && weightKg > 0
                      ? Math.min(
                          speciesDose.maxSingleDoseMg || Infinity,
                          weightKg * speciesDose.defaultMgKg
                        ) / drug.concentrationValue
                      : 0;

                  return (
                    <button
                      key={drug.id}
                      type="button"
                      onClick={() => setSelectedDrugId(drug.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-bold truncate ${
                              isSelected ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {drug.genericName}
                          </p>
                          <p
                            className={`text-[11px] truncate mt-0.5 ${
                              isSelected ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {drug.drugClass} · {drug.concentrationLabel}
                          </p>
                        </div>
                        {estDoseUnits > 0 && (
                          <div className="text-right shrink-0">
                            <p
                              className={`font-mono-num text-xs font-bold ${
                                isSelected ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {formatQty(estDoseUnits, drug.dispenseUnit)}
                            </p>
                            <p
                              className={`text-[11px] font-mono-num ${
                                isSelected ? 'text-slate-200' : 'text-slate-600'
                              }`}
                            >
                              @{speciesDose?.defaultMgKg} mg/kg
                            </p>
                          </div>
                        )}
                      </div>

                      <div
                        className={`mt-2 pt-2 border-t flex items-center justify-between gap-2 ${
                          isSelected ? 'border-slate-700/80' : 'border-slate-100'
                        }`}
                      >
                        <span
                          className={`text-[11px] truncate ${
                            isSelected ? 'text-slate-200' : 'text-slate-600'
                          }`}
                        >
                          {drug.commonBrands.slice(0, 3).join(', ')}
                        </span>
                        {isSelected ? (
                          <span className="text-[11px] font-mono-num font-semibold text-emerald-300">
                            {inventory.totalLiveStock > 0
                              ? `In Stock (${inventory.totalLiveStock})`
                              : inventory.status === 'out_of_stock'
                                ? 'Out of Stock'
                                : 'Not in Inventory'}
                          </span>
                        ) : (
                          renderStockBadge(inventory.status, inventory.totalLiveStock)
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Dosage Calculation + Live Stock Panel */}
          <div className={`${compact ? 'lg:col-span-7' : 'xl:col-span-7'} space-y-4`}>
            {activeEntry && activeEntry.speciesDose && dosageCalc ? (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                  {/* Drug Title + Route */}
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <Pill className="w-4 h-4 text-slate-600 shrink-0" />
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {activeEntry.drug.genericName}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {activeEntry.drug.formulation} · Route:{' '}
                        <span className="font-semibold text-slate-800">{activeEntry.drug.route}</span>{' '}
                        · {activeEntry.drug.frequencyLabel}
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Common brands: {activeEntry.drug.commonBrands.join(', ')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyRx(dosageCalc.rxLine, activeEntry.drug.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                      >
                        {copiedId === activeEntry.drug.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <ClipboardCopy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === activeEntry.drug.id ? 'Copied' : 'Copy Rx'}
                      </button>

                      {onAddRxItem && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAddStructuredRx(
                              {
                                medicineName: activeEntry.drug.genericName,
                                genericOrBrand:
                                  dosageCalc.primaryMatch?.product.name ||
                                  `${activeEntry.drug.commonBrands[0] || ''} (${activeEntry.drug.concentrationLabel})`.trim(),
                                dosage: `${formatQty(dosageCalc.singleDoseUnits, activeEntry.drug.dispenseUnit)} (${dosageCalc.singleDoseMg} mg)`,
                                route: activeEntry.drug.route,
                                frequency: activeEntry.drug.frequencyLabel,
                                duration:
                                  activeEntry.drug.dosesPerDay === 0
                                    ? 'Single dose'
                                    : `${dosageCalc.days} ${dosageCalc.days === 1 ? 'day' : 'days'}`,
                                instructions: activeEntry.drug.cautions || '',
                                withdrawalNote: [
                                  activeEntry.drug.withdrawalMilk &&
                                  activeEntry.drug.withdrawalMilk !== 'N/A' &&
                                  activeEntry.drug.withdrawalMilk !== 'None'
                                    ? `Milk: ${activeEntry.drug.withdrawalMilk}`
                                    : '',
                                  activeEntry.drug.withdrawalMeat &&
                                  activeEntry.drug.withdrawalMeat !== 'N/A' &&
                                  activeEntry.drug.withdrawalMeat !== 'None'
                                    ? `Meat: ${activeEntry.drug.withdrawalMeat}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'None',
                              },
                              activeEntry.drug.id
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {insertedId === activeEntry.drug.id ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          {insertedId === activeEntry.drug.id ? 'Added to Rx' : 'Add to Rx'}
                        </button>
                      )}

                      {onInsertRx && (
                        <button
                          type="button"
                          onClick={() => handleInsertRx(dosageCalc.rxLine, activeEntry.drug.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        >
                          {insertedId === activeEntry.drug.id ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          {insertedId === activeEntry.drug.id ? 'Inserted!' : 'Insert into Treatment'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Calculated Dosage KPI Strip */}
                  <div className="border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/40">
                    <div className="p-3.5 bg-white">
                      <p className="text-[11px] font-medium text-slate-500">Single Dose</p>
                      <p className="mt-1 font-mono-num tabular-nums text-2xl font-bold text-slate-900">
                        {formatQty(dosageCalc.singleDoseUnits, activeEntry.drug.dispenseUnit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        {dosageCalc.singleDoseMg} mg ({dosageCalc.mgPerKg} mg/kg)
                      </p>
                    </div>

                    <div className="p-3.5">
                      <p className="text-[11px] font-medium text-slate-500">Daily Requirement</p>
                      <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-slate-900">
                        {formatQty(dosageCalc.dailyDoseUnits, activeEntry.drug.dispenseUnit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        {activeEntry.drug.frequencyLabel} · {dosageCalc.dailyDoseMg} mg/day
                      </p>
                    </div>

                    <div className="p-3.5">
                      <p className="text-[11px] font-medium text-slate-500">
                        Full Course ({dosageCalc.totalAdministrations}{' '}
                        {dosageCalc.totalAdministrations === 1 ? 'dose' : 'doses'})
                      </p>
                      <p className="mt-1 font-mono-num tabular-nums text-xl font-bold text-slate-900">
                        {formatQty(dosageCalc.courseTotalUnits, activeEntry.drug.dispenseUnit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        {dosageCalc.days} {dosageCalc.days === 1 ? 'day' : 'days'} ·{' '}
                        {dosageCalc.courseTotalMg} mg total
                      </p>
                    </div>
                  </div>

                  {/* Fine-Tune Clinical Parameters */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Dose Rate (mg/kg){' '}
                        <span className="text-slate-600 font-normal font-mono-num">
                          [{activeEntry.speciesDose.minMgKg}–{activeEntry.speciesDose.maxMgKg}]
                        </span>
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        min={0.01}
                        value={customMgPerKg}
                        onChange={(e) => setCustomMgPerKg(e.target.value)}
                        className={`w-full px-3 py-2 text-xs font-mono-num font-semibold border rounded-lg focus:outline-none focus:ring-2 ${
                          dosageCalc.outOfRange
                            ? 'border-amber-400 bg-amber-50/40 focus:ring-amber-400/30'
                            : 'border-slate-200 bg-white focus:ring-teal-500/30'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Strength (mg per {activeEntry.drug.dispenseUnit})
                      </label>
                      <input
                        type="number"
                        step="1"
                        min={0.1}
                        value={customConcentration}
                        onChange={(e) => setCustomConcentration(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono-num font-semibold border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Course Duration (Days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={durationDays}
                        onChange={(e) => setDurationDays(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono-num font-semibold border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                      />
                    </div>
                  </div>

                  {/* Dose Safety / Ceiling Warnings */}
                  {(dosageCalc.outOfRange || dosageCalc.capped || activeEntry.speciesDose.note) && (
                    <div className="space-y-1.5">
                      {dosageCalc.outOfRange && (
                        <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Entered dose rate ({dosageCalc.mgPerKg} mg/kg) is outside the standard{' '}
                            {species} reference range ({activeEntry.speciesDose.minMgKg}–
                            {activeEntry.speciesDose.maxMgKg} mg/kg). Verify clinically before administering.
                          </span>
                        </div>
                      )}
                      {dosageCalc.capped && (
                        <div className="flex items-start gap-2 px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900">
                          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>
                            Single dose automatically capped at maximum ceiling of{' '}
                            <strong>{activeEntry.speciesDose.maxSingleDoseMg} mg</strong> for {species}.
                          </span>
                        </div>
                      )}
                      {activeEntry.speciesDose.note && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          <span className="font-semibold text-slate-800">{species} Note:</span>{' '}
                          {activeEntry.speciesDose.note}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Withdrawal Periods & Cautions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Food-Animal Withdrawal Periods
                      </p>
                      <div className="mt-1.5 flex items-center gap-4 font-mono-num">
                        <span>
                          Milk: <strong className="text-slate-900">{activeEntry.drug.withdrawalMilk}</strong>
                        </span>
                        <span>
                          Meat: <strong className="text-slate-900">{activeEntry.drug.withdrawalMeat}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
                        Clinical Precautions
                      </p>
                      <p className="mt-1 text-[11px] text-amber-950 leading-relaxed">
                        {activeEntry.drug.cautions}
                      </p>
                    </div>
                  </div>

                  {/* Generated Prescription Preview */}
                  <div className="bg-slate-900 text-slate-100 rounded-xl p-3 text-xs font-mono-num">
                    <p className="text-[11px] uppercase tracking-wider text-teal-300 font-semibold mb-1">
                      Suggested Rx Line
                    </p>
                    <p className="leading-relaxed">{dosageCalc.rxLine}</p>
                  </div>
                </div>

                {/* Live Pharmacy Inventory Stock Integration Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-emerald-700" />
                      <h4 className="font-display text-sm font-bold text-slate-900">
                        Live Pharmacy Inventory Stock Match
                      </h4>
                    </div>
                    {renderStockBadge(
                      activeEntry.inventory.status,
                      activeEntry.inventory.totalLiveStock
                    )}
                  </div>

                  {activeEntry.inventory.matchedProducts.length === 0 ? (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-600">
                      <p className="font-semibold text-slate-800">
                        No active SKU in your inventory matched "{activeEntry.drug.genericName}".
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Expected keywords: {activeEntry.drug.inventoryKeywords.slice(0, 5).join(', ')}.
                        You can still use the <strong>Any Inventory Medicine</strong> tab above to pick a specific product manually.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeEntry.inventory.matchedProducts.map((match) => {
                        const packUnitsNeeded =
                          match.parsedPackCapacity &&
                          match.parsedPackUnit === activeEntry.drug.dispenseUnit &&
                          match.parsedPackCapacity > 0
                            ? Math.max(1, Math.ceil(dosageCalc.courseTotalUnits / match.parsedPackCapacity))
                            : null;
                        const coversCourse = packUnitsNeeded
                          ? match.liveStock >= packUnitsNeeded
                          : match.liveStock > 0;

                        return (
                          <div
                            key={match.product.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-xs font-bold text-slate-900">
                                  {match.product.name}
                                </p>
                                <span className="text-[11px] text-slate-500 font-mono-num">
                                  {match.product.packSize || match.product.unit}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {match.product.manufacturer || 'Generic'} · Selling{' '}
                                <span className="font-mono-num font-semibold text-slate-800">
                                  {formatCurrency(
                                    match.nearestBatch?.sellingPrice || match.product.sellingPrice
                                  )}
                                </span>
                                {match.nearestBatch ? (
                                  <span className="font-mono-num">
                                    {' '}
                                    · Batch {match.nearestBatch.batchNumber} (Exp{' '}
                                    {match.nearestBatch.expiryDate})
                                  </span>
                                ) : null}
                              </p>
                              {match.expiredStock > 0 && (
                                <p className="text-[11px] text-rose-700 font-medium mt-0.5">
                                  Excludes {match.expiredStock} expired{' '}
                                  {match.expiredStock === 1 ? 'unit' : 'units'} from usable stock.
                                </p>
                              )}
                            </div>

                            <div className="text-left sm:text-right shrink-0 space-y-0.5">
                              {renderStockBadge(match.stockStatus, match.liveStock)}
                              {packUnitsNeeded !== null ? (
                                <p
                                  className={`text-[11px] font-semibold font-mono-num ${
                                    coversCourse ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  Needs ~{packUnitsNeeded}{' '}
                                  {packUnitsNeeded === 1 ? 'pack/vial' : 'packs/vials'} for full course
                                  {coversCourse ? ' ✓' : ' (Shortage)'}
                                </p>
                              ) : (
                                <p className="text-[11px] text-slate-500 font-mono-num">
                                  Course total: {formatQty(dosageCalc.courseTotalUnits, activeEntry.drug.dispenseUnit)}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <p className="text-sm font-semibold text-slate-800">
                  Enter a valid animal weight (&gt; 0) and select a drug from the formulary.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: CUSTOM MEDICINE FROM LIVE INVENTORY */}
      {calcMode === 'custom_inventory' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-600" />
            <h3 className="font-display text-sm font-bold text-slate-900">
              Calculate Dosage for Any Medicine in Your Pharmacy Inventory
            </h3>
          </div>

          {activeInventoryProducts.length === 0 ? (
            <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50">
              <p className="text-xs font-semibold text-slate-700">No medicines found in inventory yet.</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Add products in Inventory or Purchases to compute custom dosages against live stock.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Select Medicine from Live Inventory
                  </label>
                  <select
                    value={selectedCustomInv?.product.id || ''}
                    onChange={(e) => setCustomProductId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  >
                    {activeInventoryProducts.map((item) => (
                      <option key={item.product.id} value={item.product.id}>
                        {item.product.name} ({item.product.packSize || item.product.unit}) — Stock:{' '}
                        {item.liveStock}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCustomInv && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {selectedCustomInv.product.name}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {selectedCustomInv.product.packSize || selectedCustomInv.product.unit} ·{' '}
                        {formatCurrency(selectedCustomInv.product.sellingPrice)}
                        {selectedCustomInv.nearestBatch
                          ? ` · Batch ${selectedCustomInv.nearestBatch.batchNumber} (Exp ${selectedCustomInv.nearestBatch.expiryDate})`
                          : ''}
                      </p>
                    </div>
                    {renderStockBadge(
                      selectedCustomInv.liveStock <= 0
                        ? 'out_of_stock'
                        : selectedCustomInv.liveStock <= Math.max(2, selectedCustomInv.product.minStockLevel || 0)
                          ? 'low_stock'
                          : 'in_stock',
                      selectedCustomInv.liveStock
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Dose (mg/kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0.01}
                    value={customInvMgPerKg}
                    onChange={(e) => setCustomInvMgPerKg(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Strength (mg/unit)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0.1}
                    value={customInvConc}
                    onChange={(e) => setCustomInvConc(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Dispense Unit
                  </label>
                  <select
                    value={customInvUnit}
                    onChange={(e) => setCustomInvUnit(e.target.value as DispenseUnit)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ml">ml</option>
                    <option value="tab">tab</option>
                    <option value="bolus">bolus</option>
                    <option value="g">g</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Route
                  </label>
                  <select
                    value={customInvRoute}
                    onChange={(e) => setCustomInvRoute(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="IM">IM</option>
                    <option value="IV">Slow IV</option>
                    <option value="SC">SC</option>
                    <option value="PO">PO (Oral)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Doses / Day
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={6}
                    value={customInvDosesPerDay}
                    onChange={(e) => setCustomInvDosesPerDay(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={customInvDays}
                    onChange={(e) => setCustomInvDays(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {customInvCalc && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/40">
                    <div className="p-3 bg-white">
                      <p className="text-[11px] font-medium text-slate-500">Single Dose</p>
                      <p className="font-mono-num tabular-nums text-xl font-bold text-slate-900 mt-0.5">
                        {formatQty(customInvCalc.singleUnits, customInvUnit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {customInvCalc.singleMg} mg active
                      </p>
                    </div>
                    <div className="p-3">
                      <p className="text-[11px] font-medium text-slate-500">Full Course Total</p>
                      <p className="font-mono-num tabular-nums text-xl font-bold text-slate-900 mt-0.5">
                        {formatQty(customInvCalc.courseUnits, customInvUnit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {customInvCalc.packsNeeded
                          ? `~${customInvCalc.packsNeeded} pack(s) required`
                          : 'Verify pack capacity'}
                      </p>
                    </div>
                    <div className="p-3 flex flex-col justify-between">
                      <p className="text-[11px] font-medium text-slate-500">Stock Sufficiency</p>
                      <p
                        className={`text-sm font-bold mt-1 ${
                          customInvCalc.sufficient ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {customInvCalc.sufficient
                          ? 'Sufficient Live Stock ✓'
                          : 'Insufficient / Out of Stock'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-xl p-3 text-xs font-mono-num">
                    <span className="flex-1">{customInvCalc.rxLine}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyRx(customInvCalc.rxLine, 'custom_inv')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-lg cursor-pointer"
                      >
                        {copiedId === 'custom_inv' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <ClipboardCopy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === 'custom_inv' ? 'Copied' : 'Copy'}
                      </button>
                      {onAddRxItem && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAddStructuredRx(
                              {
                                medicineName: selectedCustomInv.product.name,
                                genericOrBrand: `${selectedCustomInv.product.manufacturer || ''} (${customInvConc} mg/${customInvUnit})`.trim(),
                                dosage: `${formatQty(customInvCalc.singleUnits, customInvUnit)} (${customInvCalc.singleMg} mg)`,
                                route: customInvRoute,
                                frequency:
                                  Number(customInvDosesPerDay) === 1
                                    ? 'OD (q24h)'
                                    : Number(customInvDosesPerDay) === 2
                                      ? 'BID (q12h)'
                                      : `${customInvDosesPerDay}x/day`,
                                duration: `${customInvDays} ${Number(customInvDays) === 1 ? 'day' : 'days'}`,
                                instructions: '',
                                withdrawalNote: '',
                              },
                              'custom_inv'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          {insertedId === 'custom_inv' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          {insertedId === 'custom_inv' ? 'Added to Rx' : 'Add to Rx'}
                        </button>
                      )}
                      {onInsertRx && (
                        <button
                          type="button"
                          onClick={() => handleInsertRx(customInvCalc.rxLine, 'custom_inv')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Insert Rx
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
