export interface ClinicFeePreset {
  id: string;
  name: string;
  nameTe?: string;
  subtitle: string;
  subtitleTe?: string;
  fee: number;
  code: string;
  isCustom?: boolean;
}

export const CLINIC_FEES_UPDATED_EVENT = 'sk-vet-clinic-fees-updated';

export const DEFAULT_CLINIC_FEE_PRESETS: ClinicFeePreset[] = [
  {
    id: 'consult_opd',
    name: 'OPD Vet Consultation',
    nameTe: 'OPD వెట్ కన్సల్టేషన్',
    subtitle: 'In-clinic checkup',
    subtitleTe: 'క్లినిక్‌లో పరీక్ష',
    fee: 200,
    code: 'OPD',
  },
  {
    id: 'consult_followup',
    name: 'Follow-up Checkup',
    nameTe: 'ఫాలో-అప్ పరీక్ష',
    subtitle: 'Review & re-examination',
    subtitleTe: 'పునః పరీక్ష & సమీక్ష',
    fee: 100,
    code: 'FOLLOWUP',
  },
  {
    id: 'consult_vaccination',
    name: 'Vaccination Consultation & Admin',
    nameTe: 'వ్యాక్సినేషన్ & అడ్మిన్ ఫీజు',
    subtitle: 'Preventive care',
    subtitleTe: 'రోగనిరోధక టీకా సేవ',
    fee: 250,
    code: 'VACC',
  },
  {
    id: 'consult_farm_visit',
    name: 'Farm / Home Visit Consultation',
    nameTe: 'ఫామ్ / హోమ్ విజిట్ ఫీజు',
    subtitle: 'On-site livestock / pet visit',
    subtitleTe: 'పశువుల / పెట్ ఇంటి పరీక్ష',
    fee: 400,
    code: 'VISIT',
  },
  {
    id: 'consult_emergency',
    name: 'Emergency / Night Consultation',
    nameTe: 'అత్యవసర / రాత్రి ఫీజు',
    subtitle: 'Urgent clinical care',
    subtitleTe: 'అత్యవసర చికిత్స సేవ',
    fee: 500,
    code: 'EMERG',
  },
  {
    id: 'consult_online',
    name: 'Online Audio / Video Consultation',
    nameTe: 'ఆన్‌లైన్ ఆడియో / వీడియో కన్సల్టేషన్',
    subtitle: 'Tele-vet session',
    subtitleTe: 'టెలి-వెట్ సంప్రదింపు',
    fee: 150,
    code: 'ONLINE',
  },
  {
    id: 'consult_custom',
    name: 'Custom Consultation Fee',
    nameTe: 'కస్టమ్ కన్సల్టేషన్ ఫీజు',
    subtitle: 'Custom clinical exam & advisory fee',
    subtitleTe: 'ఇతర పరీక్ష & సలహా ఫీజు',
    fee: 200,
    code: 'CON-CUSTOM',
  },
];

function storageKey(shopId?: string): string {
  return `sk_vet_clinic_fee_presets_${shopId || 'default'}`;
}

function sanitizePreset(raw: Partial<ClinicFeePreset>, idx: number): ClinicFeePreset | null {
  const name = (raw.name || '').trim().slice(0, 80);
  if (!name) return null;
  const code =
    (raw.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || `FEE${idx + 1}`;
  const feeNum = Number(raw.fee);
  const fee = Number.isFinite(feeNum) ? Math.max(0, Math.min(100000, Math.round(feeNum))) : 0;
  return {
    id: (raw.id || `custom_fee_${idx}_${Date.now()}`).trim().slice(0, 64),
    name,
    nameTe: raw.nameTe?.trim().slice(0, 80) || undefined,
    subtitle: (raw.subtitle || '').trim().slice(0, 120),
    subtitleTe: raw.subtitleTe?.trim().slice(0, 120) || undefined,
    fee,
    code,
    isCustom: Boolean(raw.isCustom),
  };
}

export function loadClinicFeePresets(shopId?: string): ClinicFeePreset[] {
  if (typeof window === 'undefined') return DEFAULT_CLINIC_FEE_PRESETS;
  try {
    const raw = window.localStorage.getItem(storageKey(shopId));
    if (!raw) return DEFAULT_CLINIC_FEE_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_CLINIC_FEE_PRESETS;
    }
    const clean = parsed
      .map((item, idx) => sanitizePreset(item as Partial<ClinicFeePreset>, idx))
      .filter((item): item is ClinicFeePreset => Boolean(item));
    return clean.length > 0 ? clean : DEFAULT_CLINIC_FEE_PRESETS;
  } catch {
    return DEFAULT_CLINIC_FEE_PRESETS;
  }
}

export function saveClinicFeePresets(shopId: string | undefined, presets: ClinicFeePreset[]): ClinicFeePreset[] {
  const clean = presets
    .slice(0, 20)
    .map((item, idx) => sanitizePreset(item, idx))
    .filter((item): item is ClinicFeePreset => Boolean(item));
  const finalList = clean.length > 0 ? clean : DEFAULT_CLINIC_FEE_PRESETS;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(shopId), JSON.stringify(finalList));
      window.dispatchEvent(new CustomEvent(CLINIC_FEES_UPDATED_EVENT, { detail: { shopId } }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return finalList;
}

export function resetClinicFeePresets(shopId?: string): ClinicFeePreset[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(storageKey(shopId));
      window.dispatchEvent(new CustomEvent(CLINIC_FEES_UPDATED_EVENT, { detail: { shopId } }));
    } catch {
      // Ignore storage errors
    }
  }
  return DEFAULT_CLINIC_FEE_PRESETS;
}

export function getClinicFeePresetDisplayName(preset: ClinicFeePreset, lang: string): string {
  return lang === 'te' && preset.nameTe ? preset.nameTe : preset.name;
}

export function getClinicFeePresetDisplaySubtitle(preset: ClinicFeePreset, lang: string): string {
  return lang === 'te' && preset.subtitleTe ? preset.subtitleTe : preset.subtitle;
}
