import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Eraser,
  FlaskConical,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Syringe,
  Wand2,
} from 'lucide-react';
import {
  ClinicalCaseSheetData,
  EMPTY_CLINICAL_CASE_SHEET,
  findMatchingClinicalProtocol,
  getProtocolsForCategory,
  PREVENTIVE_QUICK_OPTIONS,
  PROGNOSIS_QUICK_OPTIONS,
  SAMPLE_COLLECTION_QUICK_OPTIONS,
  VET_CLINICAL_PROTOCOLS,
  VetClinicalProtocol,
} from '../data/vetClinicalPresets';
import { ANIMAL_CATEGORIES } from '../types';

interface ClinicalCaseSheetBoxesProps {
  value: ClinicalCaseSheetData;
  onChange: (next: ClinicalCaseSheetData) => void;
  animalCategory: string;
  vitals?: string;
  onVitalsChange?: (nextVitals: string) => void;
  compact?: boolean;
}

export function ClinicalCaseSheetBoxes({
  value,
  onChange,
  animalCategory,
  vitals,
  onVitalsChange,
  compact = false,
}: ClinicalCaseSheetBoxesProps) {
  const activeCategory = animalCategory || ANIMAL_CATEGORIES[0];
  const [selectedProtocolId, setSelectedProtocolId] = useState('');
  const [fillMode, setFillMode] = useState<'empty' | 'auto'>('auto');
  const [autoFeedBanner, setAutoFeedBanner] = useState('');

  useEffect(() => {
    setSelectedProtocolId((prev) => {
      if (!prev) return prev;
      const valid = getProtocolsForCategory(activeCategory).recommended.some((p) => p.id === prev);
      return valid ? prev : '';
    });
  }, [activeCategory]);

  const { recommended } = useMemo(
    () => getProtocolsForCategory(activeCategory),
    [activeCategory]
  );

  // Detect live protocol suggestion when user types in History, Clinical Findings, Differential or Tentative Diagnosis
  const suggestedProtocol = useMemo(() => {
    const query = [
      value.tentativeDiagnosis,
      value.confirmatoryDiagnosis,
      value.clinicalFindings,
      value.clinicalHistory,
    ]
      .filter(Boolean)
      .join(' ');
    const matched = findMatchingClinicalProtocol(query, activeCategory);
    if (!matched || matched.id === selectedProtocolId) return null;
    return matched;
  }, [
    value.tentativeDiagnosis,
    value.confirmatoryDiagnosis,
    value.clinicalFindings,
    value.clinicalHistory,
    activeCategory,
    selectedProtocolId,
  ]);

  const applyProtocol = (
    protocol: VetClinicalProtocol,
    mode: 'overwrite' | 'empty_only' = fillMode === 'empty' ? 'empty_only' : 'overwrite'
  ) => {
    setSelectedProtocolId(protocol.id);

    const pick = (current: string, preset: string) => {
      if (mode === 'empty_only' && current.trim()) return current;
      return preset;
    };

    const peerDifferentials = recommended
      .filter((p) => p.id !== protocol.id)
      .slice(0, 3)
      .map((p) => p.label.split('(')[0].trim())
      .join(', ');
    const differentialPreset = peerDifferentials
      ? `Rule out: ${peerDifferentials}`
      : `Rule out other infectious, metabolic, or nutritional causes`;

    onChange({
      chiefComplaint: '',
      clinicalHistory: pick(value.clinicalHistory, protocol.clinicalHistory),
      symptoms: '',
      clinicalFindings: pick(value.clinicalFindings, protocol.clinicalFindings),
      tentativeDiagnosis: pick(value.tentativeDiagnosis, protocol.tentativeDiagnosis),
      sampleCollection: pick(value.sampleCollection, protocol.sampleCollection),
      confirmatoryDiagnosis: pick(value.confirmatoryDiagnosis, differentialPreset),
      treatment: pick(value.treatment, protocol.treatment),
      prognosis: pick(value.prognosis, protocol.prognosis),
      preventiveMeasures: pick(value.preventiveMeasures, protocol.preventiveMeasures),
    });

    if (onVitalsChange && protocol.defaultVitals) {
      if (mode === 'overwrite' || !(vitals || '').trim()) {
        onVitalsChange(protocol.defaultVitals);
      }
    }

    setAutoFeedBanner(
      mode === 'empty_only'
        ? `Filled empty boxes from "${protocol.label}".`
        : `Applied "${protocol.label}" to Case Sheet.`
    );
  };

  const handleSelectProtocol = (protocolId: string) => {
    setSelectedProtocolId(protocolId);
    if (!protocolId) return;
    const found = VET_CLINICAL_PROTOCOLS.find((p) => p.id === protocolId);
    if (found) {
      applyProtocol(found, fillMode === 'empty' ? 'empty_only' : 'overwrite');
    }
  };

  const handleSwitchFillMode = (nextMode: 'empty' | 'auto') => {
    setFillMode(nextMode);
    if (nextMode === 'auto' && selectedProtocolId) {
      const found = VET_CLINICAL_PROTOCOLS.find((p) => p.id === selectedProtocolId);
      if (found) {
        applyProtocol(found, 'overwrite');
      }
    }
  };

  const handleClearAll = () => {
    setSelectedProtocolId('');
    onChange({ ...EMPTY_CLINICAL_CASE_SHEET });
    setAutoFeedBanner('Cleared Case Sheet.');
  };

  const updateField = <K extends keyof ClinicalCaseSheetData>(key: K, nextVal: string) => {
    onChange({ ...value, [key]: nextVal });
  };

  const appendOrSetField = (key: keyof ClinicalCaseSheetData, snippet: string, maxLen: number) => {
    const existing = value[key].trim();
    if (!existing) {
      updateField(key, snippet.slice(0, maxLen));
      return;
    }
    if (existing.toLowerCase().includes(snippet.toLowerCase())) return;
    const combined = `${existing}; ${snippet}`;
    updateField(key, combined.slice(0, maxLen));
  };

  const filledCount = [
    value.clinicalHistory,
    value.clinicalFindings,
    value.tentativeDiagnosis,
    value.sampleCollection,
    value.confirmatoryDiagnosis,
    value.treatment,
    value.prognosis,
    value.preventiveMeasures,
  ].filter((v) => v.trim().length > 0).length;

  return (
    <div className="space-y-3.5">
      {/* Auto-Feed Clinical Protocol Control Box */}
      <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold text-emerald-950">Case Sheet</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono-num font-semibold text-emerald-900 bg-white border border-emerald-200 px-2 py-1 rounded-md whitespace-nowrap">
              {filledCount}/8
            </span>

            {/* Reordered Empty, Auto tabs in marked header slot */}
            <div
              className="inline-flex p-0.5 bg-white border border-emerald-200 rounded-lg"
              role="tablist"
              aria-label="Case Sheet Fill Mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === 'empty'}
                onClick={() => handleSwitchFillMode('empty')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  fillMode === 'empty'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Empty
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === 'auto'}
                onClick={() => handleSwitchFillMode('auto')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  fillMode === 'auto'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Auto
              </button>
            </div>

            {/* Merged Undo + Clear -> Clear */}
            <button
              type="button"
              onClick={handleClearAll}
              disabled={filledCount === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-rose-700 bg-white hover:bg-rose-50 disabled:text-slate-400 disabled:hover:bg-white disabled:border-slate-200 border border-rose-200 rounded-md cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Eraser className="w-3 h-3" />
              Clear
            </button>
          </div>
        </div>

        <div>
          <select
            value={selectedProtocolId}
            onChange={(e) => handleSelectProtocol(e.target.value)}
            aria-label="Case Sheet Condition Preset"
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="">Condition</option>
            {recommended.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {/* Smart Auto-Match Suggestion when typing complaint/diagnosis (Auto mode) */}
        {fillMode === 'auto' && suggestedProtocol && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <p className="text-[11px] text-amber-950 font-medium flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              Matched condition:{' '}
              <span className="font-bold">{suggestedProtocol.label}</span>
            </p>
            <button
              type="button"
              onClick={() => applyProtocol(suggestedProtocol, 'overwrite')}
              className="px-2.5 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
            >
              Pre-fill Case Sheet
            </button>
          </div>
        )}

        {autoFeedBanner && (
          <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            {autoFeedBanner}
          </p>
        )}
      </div>

      {/* Optional Vitals Bar (when provided by parent modal) */}
      {onVitalsChange && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
            Vitals (Temp / Pulse / Resp / Mucosa)
          </label>
          <input
            type="text"
            value={vitals || ''}
            onChange={(e) => onVitalsChange(e.target.value)}
            maxLength={240}
            placeholder="Temp 103.5°F, Pulse 76/min, Resp 28/min, Mucosa pink, Rumen motility normal"
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>
      )}

      {/* 8 Structured Clinical Boxes */}
      <div className={`grid grid-cols-1 ${compact ? 'gap-2.5' : 'md:grid-cols-2 gap-3'}`}>
        {/* 1. History */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-indigo-100 text-indigo-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                1
              </span>
              History
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.clinicalHistory.length}/800
            </span>
          </div>
          <textarea
            rows={compact ? 2 : 3}
            value={value.clinicalHistory}
            onChange={(e) => updateField('clinicalHistory', e.target.value)}
            maxLength={800}
            placeholder="Duration, vaccination/deworming status, calving/feeding history, prior treatment..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
          />
        </div>

        {/* 2. Clinical Findings */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-sky-100 text-sky-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                2
              </span>
              <Stethoscope className="w-3.5 h-3.5 text-sky-700" />
              Clinical Findings
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.clinicalFindings.length}/800
            </span>
          </div>
          <textarea
            rows={compact ? 2 : 3}
            value={value.clinicalFindings}
            onChange={(e) => updateField('clinicalFindings', e.target.value)}
            maxLength={800}
            placeholder="Physical exam findings: rectal temp, lymph nodes, auscultation, palpation, CMT, dehydration..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25"
          />
        </div>

        {/* 3. Differential Diagnosis */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-teal-100 text-teal-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                3
              </span>
              <ClipboardList className="w-3.5 h-3.5 text-teal-700" />
              Differential Diagnosis
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.confirmatoryDiagnosis.length}/400
            </span>
          </div>
          <textarea
            rows={2}
            value={value.confirmatoryDiagnosis}
            onChange={(e) => updateField('confirmatoryDiagnosis', e.target.value)}
            maxLength={400}
            placeholder="Possible differential diagnoses to rule out based on clinical findings..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25"
          />
        </div>

        {/* 4. Tentative Diagnosis */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-violet-100 text-violet-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                4
              </span>
              <ClipboardList className="w-3.5 h-3.5 text-violet-700" />
              Tentative Diagnosis
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.tentativeDiagnosis.length}/400
            </span>
          </div>
          <textarea
            rows={2}
            value={value.tentativeDiagnosis}
            onChange={(e) => updateField('tentativeDiagnosis', e.target.value)}
            maxLength={400}
            placeholder="Provisional diagnosis based on history and clinical findings..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/25"
          />
        </div>

        {/* 5. Sample Collection */}
        <div className={`bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5 ${compact ? '' : 'md:col-span-2'}`}>
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-cyan-100 text-cyan-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                5
              </span>
              <FlaskConical className="w-3.5 h-3.5 text-cyan-700" />
              Sample Collection
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.sampleCollection.length}/400
            </span>
          </div>
          <textarea
            rows={2}
            value={value.sampleCollection}
            onChange={(e) => updateField('sampleCollection', e.target.value)}
            maxLength={400}
            placeholder="Blood (EDTA), blood smear, milk sample, fecal sample, skin scraping, nasal swab..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/25"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {SAMPLE_COLLECTION_QUICK_OPTIONS.slice(0, compact ? 4 : 6).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => appendOrSetField('sampleCollection', opt, 400)}
                className="px-2 py-0.5 text-[11px] font-medium text-cyan-900 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded cursor-pointer"
              >
                + {opt.split('(')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        {/* 6. Treatment (Full Width for Clear Rx Dosages) */}
        <div className={`bg-emerald-50/40 border border-emerald-200 rounded-xl p-3 flex flex-col gap-1.5 ${compact ? '' : 'md:col-span-2'}`}>
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-emerald-600 text-white font-mono-num text-[11px] font-bold flex items-center justify-center">
                6
              </span>
              <Syringe className="w-3.5 h-3.5 text-emerald-700" />
              Treatment (Rx — Medicines, Dose, Route &amp; Duration)
            </label>
            <span className="text-[11px] font-mono-num text-emerald-900">
              {value.treatment.length}/1200
            </span>
          </div>
          <textarea
            rows={compact ? 3 : 4}
            value={value.treatment}
            onChange={(e) => updateField('treatment', e.target.value)}
            maxLength={1200}
            placeholder="1. Injections / IV fluids (dose, route IM/IV/SC, days)&#10;2. Oral medicines, boluses, tonics & supportive care..."
            className="w-full px-2.5 py-2 text-xs bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 leading-relaxed"
          />
        </div>

        {/* 7. Prognosis */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-orange-100 text-orange-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                7
              </span>
              <HeartPulse className="w-3.5 h-3.5 text-orange-700" />
              Prognosis
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.prognosis.length}/300
            </span>
          </div>
          <textarea
            rows={2}
            value={value.prognosis}
            onChange={(e) => updateField('prognosis', e.target.value)}
            maxLength={300}
            placeholder="Good / Favourable / Fair / Guarded / Grave..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/25"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {PROGNOSIS_QUICK_OPTIONS.slice(0, compact ? 3 : 4).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => updateField('prognosis', opt.slice(0, 300))}
                className="px-2 py-0.5 text-[11px] font-medium text-orange-900 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded cursor-pointer"
              >
                {opt.split('—')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        {/* 8. Owner Advice */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-800 font-mono-num text-[11px] font-bold flex items-center justify-center">
                8
              </span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Owner Advice
            </label>
            <span className="text-[11px] font-mono-num text-slate-600">
              {value.preventiveMeasures.length}/800
            </span>
          </div>
          <textarea
            rows={2}
            value={value.preventiveMeasures}
            onChange={(e) => updateField('preventiveMeasures', e.target.value)}
            maxLength={800}
            placeholder="Owner advice: feeding, rest, shed hygiene, vaccination, deworming & follow-up instructions..."
            className="w-full px-2.5 py-2 text-xs bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {PREVENTIVE_QUICK_OPTIONS.slice(0, compact ? 3 : 4).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => appendOrSetField('preventiveMeasures', opt, 800)}
                className="px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer"
              >
                + {opt}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
