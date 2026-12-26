import { ClinicAnimalSex } from '../types';

export type AlteredStatus = '' | 'Yes' | 'No';

export interface AnimalSignalment {
  name: string;
  breed: string;
  age: string;
  sex: string;
  altered: AlteredStatus;
  weight: string;
  count: string;
  tag: string;
  notes: string;
}

export const ANIMAL_SEX_OPTIONS = [
  '',
  'Male',
  'Female',
  'Mixed / Herd',
] as const;

export const CLINIC_BASE_SEX_OPTIONS = ['Male', 'Female', 'Mixed Flock'] as const;
export type ClinicBaseSex = (typeof CLINIC_BASE_SEX_OPTIONS)[number];

export const RX_BASE_SEX_OPTIONS = ['Female', 'Male', 'Flock'] as const;

export function emptyAnimalSignalment(): AnimalSignalment {
  return {
    name: '',
    breed: '',
    age: '',
    sex: '',
    altered: '',
    weight: '',
    count: '',
    tag: '',
    notes: '',
  };
}

/**
 * Returns 'Neutered' when sex is Male, 'Spayed' when sex is Female, or null otherwise.
 */
export function getAlteredLabel(sex?: string): 'Neutered' | 'Spayed' | null {
  const s = (sex || '').trim().toLowerCase();
  if (s === 'male' || s.startsWith('male ') || s.startsWith('male(') || s === 'neutered' || s === 'castrated') {
    return 'Neutered';
  }
  if (s === 'female' || s.startsWith('female ') || s.startsWith('female(') || s === 'spayed') {
    return 'Spayed';
  }
  return null;
}

/**
 * Splits any legacy or structured sex string (e.g., 'Neutered', 'Spayed', 'Castrated',
 * 'Male (Neutered: Yes)', 'Female', 'Mixed Flock') into clean base sex + Yes/No altered status.
 */
export function normalizeSexAndAltered(
  rawSex?: string,
  rawAltered?: string
): { sex: string; altered: AlteredStatus } {
  const s = (rawSex || '').trim();
  const low = s.toLowerCase();
  const altLow = (rawAltered || '').trim().toLowerCase();
  const explicitAltered: AlteredStatus =
    altLow === 'yes' ? 'Yes' : altLow === 'no' ? 'No' : '';

  if (!s) {
    return { sex: '', altered: '' };
  }

  if (
    low === 'neutered' ||
    low === 'castrated' ||
    low === 'male (neutered)' ||
    low === 'male (neutered: yes)' ||
    low === 'male · neutered: yes'
  ) {
    return { sex: 'Male', altered: 'Yes' };
  }

  if (low === 'male (neutered: no)' || low === 'male · neutered: no') {
    return { sex: 'Male', altered: 'No' };
  }

  if (
    low === 'spayed' ||
    low === 'female (spayed)' ||
    low === 'female (spayed: yes)' ||
    low === 'female · spayed: yes'
  ) {
    return { sex: 'Female', altered: 'Yes' };
  }

  if (low === 'female (spayed: no)' || low === 'female · spayed: no') {
    return { sex: 'Female', altered: 'No' };
  }

  if (low === 'male') {
    return { sex: 'Male', altered: explicitAltered || 'No' };
  }

  if (low === 'female') {
    return { sex: 'Female', altered: explicitAltered || 'No' };
  }

  return { sex: s, altered: '' };
}

/**
 * Maps separated Sex + Neutered/Spayed Yes/No back to the Firestore-validated
 * ClinicAnimalSex enum ('Male' | 'Female' | 'Neutered' | 'Spayed' | 'Mixed Flock').
 */
export function toClinicAnimalSex(baseSex: string, altered: AlteredStatus): ClinicAnimalSex {
  const low = (baseSex || '').trim().toLowerCase();
  if (low === 'male') {
    return altered === 'Yes' ? 'Neutered' : 'Male';
  }
  if (low === 'female') {
    return altered === 'Yes' ? 'Spayed' : 'Female';
  }
  return 'Mixed Flock';
}

/**
 * Formats separated Sex + Neutered/Spayed Yes/No into a concise string (<= 40 chars)
 * for veterinary prescriptions and compact records.
 */
export function formatSexForRx(baseSex: string, altered: AlteredStatus): string {
  const low = (baseSex || '').trim().toLowerCase();
  if (low === 'male') {
    return altered === 'Yes' ? 'Male (Neutered: Yes)' : 'Male (Neutered: No)';
  }
  if (low === 'female') {
    return altered === 'Yes' ? 'Female (Spayed: Yes)' : 'Female (Spayed: No)';
  }
  return (baseSex || '').trim();
}

/**
 * Formats any stored sex value (plus optional altered status) for clean display in tables,
 * timelines, headers, and printable slips.
 */
export function formatSexDisplay(rawSex?: string, rawAltered?: string): string {
  const { sex, altered } = normalizeSexAndAltered(rawSex, rawAltered);
  if (!sex) return '';
  if (sex === 'Male') {
    return altered === 'Yes' ? 'Male · Neutered: Yes' : 'Male · Neutered: No';
  }
  if (sex === 'Female') {
    return altered === 'Yes' ? 'Female · Spayed: Yes' : 'Female · Spayed: No';
  }
  return sex;
}

/**
 * Serializes separate Name of Animal, Breed, Age, Sex, Neutered/Spayed (and optional notes)
 * into the Firestore-validated `animalDetails` string (<= maxLen chars).
 */
export function formatAnimalDetails(
  signalment: Partial<AnimalSignalment>,
  maxLen = 240
): string {
  const parts: string[] = [];
  const name = (signalment.name || '').trim();
  const breed = (signalment.breed || '').trim();
  const age = (signalment.age || '').trim();
  const normalized = normalizeSexAndAltered(signalment.sex, signalment.altered);
  const weight = (signalment.weight || '').trim();
  const count = (signalment.count || '').trim();
  const tag = (signalment.tag || '').trim();
  const notes = (signalment.notes || '').trim();

  if (name) parts.push(`Name: ${name}`);
  if (breed) parts.push(`Breed: ${breed}`);
  if (age) parts.push(`Age: ${age}`);
  if (normalized.sex) parts.push(`Sex: ${normalized.sex}`);
  const alteredLabel = getAlteredLabel(normalized.sex);
  if (alteredLabel && (normalized.altered === 'Yes' || normalized.altered === 'No')) {
    parts.push(`${alteredLabel}: ${normalized.altered}`);
  }
  if (weight) parts.push(`Weight: ${weight}`);
  if (count) parts.push(`Count: ${count}`);
  if (tag) parts.push(`Tag: ${tag}`);
  if (notes) parts.push(`Notes: ${notes}`);

  return parts.join(' | ').slice(0, maxLen);
}

/**
 * Parses either structured `Name: ... | Breed: ... | Age: ... | Sex: ... | Neutered/Spayed: Yes/No | Weight: ... | Count: ... | Tag: ...`
 * or legacy free-text `animalDetails` strings cleanly without losing data.
 */
export function parseAnimalDetails(raw?: string): AnimalSignalment {
  const result = emptyAnimalSignalment();
  const text = (raw || '').trim();
  if (!text) return result;

  const hasStructuredKeys = /(?:^|\||·)\s*(?:Name|Breed|Age|Sex|Neutered|Spayed|Weight|Count|Tag|Notes)\s*:/i.test(
    text
  );
  if (!hasStructuredKeys) {
    // Legacy free-text entry: keep in breed cleanly
    result.breed = text;
    return result;
  }

  const segments = text.split(/\s*(?:\||·)\s*/);
  const leftover: string[] = [];

  for (const seg of segments) {
    const match = seg.match(
      /^(Name|Breed|Age|Sex|Neutered|Spayed|Weight|Count|Tag|Notes)\s*:\s*(.*)$/i
    );
    if (!match) {
      if (seg.trim()) leftover.push(seg.trim());
      continue;
    }
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    if (key === 'name') result.name = val;
    else if (key === 'breed') result.breed = val;
    else if (key === 'age') result.age = val;
    else if (key === 'sex') result.sex = val;
    else if (key === 'neutered') {
      if (!result.sex) result.sex = 'Male';
      result.altered = val.toLowerCase() === 'yes' ? 'Yes' : val.toLowerCase() === 'no' ? 'No' : '';
    } else if (key === 'spayed') {
      if (!result.sex) result.sex = 'Female';
      result.altered = val.toLowerCase() === 'yes' ? 'Yes' : val.toLowerCase() === 'no' ? 'No' : '';
    } else if (key === 'weight') result.weight = val;
    else if (key === 'count') result.count = val;
    else if (key === 'tag') result.tag = val;
    else if (key === 'notes') result.notes = val;
  }

  const normalized = normalizeSexAndAltered(result.sex, result.altered);
  result.sex = normalized.sex;
  result.altered = normalized.altered;

  if (leftover.length > 0) {
    result.notes = [result.notes, leftover.join(' · ')].filter(Boolean).join(' · ');
  }

  return result;
}
