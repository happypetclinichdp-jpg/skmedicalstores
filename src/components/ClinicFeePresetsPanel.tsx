import React, { useEffect, useState } from 'react';
import { CheckCircle2, IndianRupee, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  ClinicFeePreset,
  loadClinicFeePresets,
  resetClinicFeePresets,
  saveClinicFeePresets,
} from '../utils/clinicFeePresets';

export function ClinicFeePresetsPanel() {
  const { shop, lang } = useShop();
  const isTe = lang === 'te';

  const [presets, setPresets] = useState<ClinicFeePreset[]>(() => loadClinicFeePresets(shop?.id));
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    setPresets(loadClinicFeePresets(shop?.id));
  }, [shop?.id]);

  const handleFieldChange = (id: string, field: keyof ClinicFeePreset, value: string | number) => {
    setSavedNotice('');
    setPresets((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'fee') {
          const parsed = Number(value);
          return {
            ...item,
            fee: Number.isFinite(parsed) ? Math.max(0, Math.min(100000, Math.round(parsed))) : 0,
          };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const handleAddPreset = () => {
    if (presets.length >= 20) return;
    setSavedNotice('');
    const newId = `custom_fee_${Date.now()}`;
    setPresets((prev) => [
      ...prev,
      {
        id: newId,
        name: isTe ? 'కొత్త క్లినిక్ ఫీజు' : 'New Clinic Fee',
        subtitle: isTe ? 'సేవా వివరణ' : 'Service description',
        fee: 200,
        code: `FEE${prev.length + 1}`,
        isCustom: true,
      },
    ]);
  };

  const handleRemovePreset = (id: string) => {
    if (presets.length <= 1) return;
    setSavedNotice('');
    setPresets((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveClinicFeePresets(shop?.id, presets);
    setPresets(saved);
    setSavedNotice(
      isTe
        ? 'క్లినిక్ ఫీజులు సేవ్ అయ్యాయి. బిల్లింగ్ మరియు Rx స్క్రీన్‌లలో వెంటనే అమలవుతాయి.'
        : 'Clinic fees saved and applied immediately to Billing and Prescriptions.'
    );
  };

  const handleReset = () => {
    const defaults = resetClinicFeePresets(shop?.id);
    setPresets(defaults);
    setSavedNotice(
      isTe ? 'డిఫాల్ట్ క్లినిక్ ఫీజులు పునరుద్ధరించబడ్డాయి.' : 'Default clinic fees restored.'
    );
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-sky-600 shrink-0" />
            {isTe ? 'డిఫాల్ట్ క్లినిక్ ఫీజులు' : 'Default Clinic Service Fees'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isTe
              ? 'Rx ను బిల్లింగ్‌కు పంపేటప్పుడు మరియు POS లో ఉపయోగించే కన్సల్టేషన్ ఫీజులను మార్చండి.'
              : 'Customize consultation fees used in POS and when sending prescriptions to Billing.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddPreset}
            disabled={presets.length >= 20}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {isTe ? 'ఫీజు జోడించు' : 'Add Fee'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isTe ? 'డిఫాల్ట్' : 'Reset'}
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
        {presets.map((preset) => (
          <div
            key={preset.id}
            className="p-3 sm:p-3.5 bg-white grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:items-center"
          >
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-500 sm:hidden mb-1">
                {isTe ? 'సేవ పేరు' : 'Service Name'}
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={preset.name}
                onChange={(e) => handleFieldChange(preset.id, 'name', e.target.value)}
                placeholder={isTe ? 'ఫీజు పేరు' : 'Fee name'}
                className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-sky-500"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-500 sm:hidden mb-1">
                {isTe ? 'వివరణ' : 'Subtitle'}
              </label>
              <input
                type="text"
                maxLength={120}
                value={preset.subtitle}
                onChange={(e) => handleFieldChange(preset.id, 'subtitle', e.target.value)}
                placeholder={isTe ? 'చిన్న వివరణ' : 'Short note'}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-sky-500"
              />
            </div>

            <div className="flex items-center gap-2 sm:col-span-3">
              <div className="relative flex-1">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                  ₹
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  required
                  value={preset.fee}
                  onChange={(e) => handleFieldChange(preset.id, 'fee', e.target.value)}
                  aria-label={isTe ? `${preset.name} ఫీజు` : `${preset.name} fee`}
                  className="w-full pl-6 pr-2.5 py-2 text-xs font-mono-num font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <button
                type="button"
                disabled={presets.length <= 1}
                onClick={() => handleRemovePreset(preset.id)}
                title={isTe ? 'తొలగించు' : 'Remove fee'}
                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 rounded-lg cursor-pointer transition-colors shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs cursor-pointer transition-colors"
        >
          <Save className="w-4 h-4" />
          {isTe ? 'క్లినిక్ ఫీజులు సేవ్ చేయండి' : 'Save Clinic Fees'}
        </button>
      </div>
    </form>
  );
}
