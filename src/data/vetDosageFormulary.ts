import { ClinicAnimalSpecies, InventoryBatch, Product } from '../types';
import { todayISO } from '../utils/calculations';

export type DosageDrugClass =
  | 'Antibiotic'
  | 'NSAID / Analgesic'
  | 'Antiparasitic / Hemoprotozoal'
  | 'Antihistamine / Steroid'
  | 'Metabolic / Supportive'
  | 'GI / Antiemetic';

export type DispenseUnit = 'ml' | 'tab' | 'bolus' | 'g';

export interface SpeciesDoseRange {
  minMgKg: number;
  defaultMgKg: number;
  maxMgKg: number;
  maxSingleDoseMg?: number;
  note?: string;
}

export interface VetFormularyDrug {
  id: string;
  genericName: string;
  commonBrands: string[];
  drugClass: DosageDrugClass;
  formulation: string;
  concentrationValue: number; // mg per 1 dispenseUnit
  concentrationLabel: string; // e.g. '100 mg/ml'
  dispenseUnit: DispenseUnit;
  route: string;
  frequencyLabel: string;
  dosesPerDay: number; // e.g., 1 = OD, 2 = BID, 0.5 = q48h, 0 = Single dose
  defaultDurationDays: number;
  speciesDoses: Partial<Record<ClinicAnimalSpecies, SpeciesDoseRange>>;
  withdrawalMilk: string;
  withdrawalMeat: string;
  cautions: string;
  inventoryKeywords: string[];
}

export interface MatchedInventoryProduct {
  product: Product;
  liveStock: number;
  expiredStock: number;
  nearestBatch?: {
    batchNumber: string;
    expiryDate: string;
    quantity: number;
    sellingPrice: number;
    mrp: number;
  };
  parsedPackCapacity: number | null; // e.g. 100 for "100 ml" or 10 for "10 tabs"
  parsedPackUnit: DispenseUnit | null;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface DrugInventoryMatchResult {
  status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'not_in_catalog';
  totalLiveStock: number;
  matchedProducts: MatchedInventoryProduct[];
}

export const FORMULARY_SPECIES_LIST: ClinicAnimalSpecies[] = [
  'Cattle',
  'Buffalo',
  'Goat',
  'Sheep',
  'Dog',
  'Cat',
  'Horse',
  'Poultry Flock',
];

export const DRUG_CLASS_LIST: DosageDrugClass[] = [
  'Antibiotic',
  'NSAID / Analgesic',
  'Antiparasitic / Hemoprotozoal',
  'Antihistamine / Steroid',
  'Metabolic / Supportive',
  'GI / Antiemetic',
];

export const VET_DOSAGE_FORMULARY: VetFormularyDrug[] = [
  {
    id: 'oxytetracycline_la',
    genericName: 'Oxytetracycline LA 20%',
    commonBrands: ['Terramycin LA', 'Oxytet LA', 'Vetox LA', 'Oxyvet'],
    drugClass: 'Antibiotic',
    formulation: 'Long-Acting Injection',
    concentrationValue: 200,
    concentrationLabel: '200 mg/ml',
    dispenseUnit: 'ml',
    route: 'Deep IM (split if >10 ml/site)',
    frequencyLabel: 'q48–72h (LA)',
    dosesPerDay: 0.5,
    defaultDurationDays: 2,
    speciesDoses: {
      Cattle: { minMgKg: 10, defaultMgKg: 20, maxMgKg: 20, note: 'Max 10 ml per IM injection site' },
      Buffalo: { minMgKg: 10, defaultMgKg: 20, maxMgKg: 20, note: 'Deep IM in neck muscle' },
      Goat: { minMgKg: 10, defaultMgKg: 20, maxMgKg: 20, note: 'Max 5 ml per IM site' },
      Sheep: { minMgKg: 10, defaultMgKg: 20, maxMgKg: 20, note: 'Max 5 ml per IM site' },
    },
    withdrawalMilk: '7 days',
    withdrawalMeat: '28 days',
    cautions: 'Avoid IV bolus (risk of collapse). Avoid in horses (colitis risk) and pregnant/young animals (tooth discoloration).',
    inventoryKeywords: ['oxytetracycline', 'terramycin', 'oxytet', 'oxyvet', 'vetox'],
  },
  {
    id: 'enrofloxacin_10',
    genericName: 'Enrofloxacin 10% Injection',
    commonBrands: ['Baytril', 'Enrocin', 'Floxidin', 'Fortivir', 'Quinintas'],
    drugClass: 'Antibiotic',
    formulation: '10% Injectable Solution',
    concentrationValue: 100,
    concentrationLabel: '100 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / SC / Slow IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 5,
    speciesDoses: {
      Cattle: { minMgKg: 2.5, defaultMgKg: 5, maxMgKg: 7.5 },
      Buffalo: { minMgKg: 2.5, defaultMgKg: 5, maxMgKg: 7.5 },
      Goat: { minMgKg: 2.5, defaultMgKg: 5, maxMgKg: 5 },
      Sheep: { minMgKg: 2.5, defaultMgKg: 5, maxMgKg: 5 },
      Dog: { minMgKg: 5, defaultMgKg: 5, maxMgKg: 10, note: 'Avoid in growing puppies (<8 mos)' },
      Cat: { minMgKg: 2.5, defaultMgKg: 5, maxMgKg: 5, note: 'Do NOT exceed 5 mg/kg/day (retinal toxicity)' },
      'Poultry Flock': { minMgKg: 10, defaultMgKg: 10, maxMgKg: 10, note: 'Usually 10 mg/kg via drinking water' },
    },
    withdrawalMilk: '4 days',
    withdrawalMeat: '14 days',
    cautions: 'Strict ceiling of 5 mg/kg/day in cats due to retinal degeneration. Avoid in young growing dogs (cartilage damage).',
    inventoryKeywords: ['enrofloxacin', 'enrocin', 'baytril', 'floxidin', 'quinintas', 'enro'],
  },
  {
    id: 'ceftriaxone_tazo',
    genericName: 'Ceftriaxone + Tazobactam Injection',
    commonBrands: ['Intacef Tazo', 'M-Cef Tazo', 'Xceft', 'Vetcef'],
    drugClass: 'Antibiotic',
    formulation: 'Reconstituted Powder (3.375 g / 13.5 ml)',
    concentrationValue: 250,
    concentrationLabel: '250 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / Slow IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 5, defaultMgKg: 10, maxMgKg: 15, note: 'Mastitis, HS, respiratory & septicemia' },
      Buffalo: { minMgKg: 5, defaultMgKg: 10, maxMgKg: 15 },
      Goat: { minMgKg: 10, defaultMgKg: 15, maxMgKg: 20 },
      Sheep: { minMgKg: 10, defaultMgKg: 15, maxMgKg: 20 },
      Dog: { minMgKg: 15, defaultMgKg: 25, maxMgKg: 30 },
      Cat: { minMgKg: 15, defaultMgKg: 20, maxMgKg: 25 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '10 days',
    cautions: 'Use reconstituted solution immediately. Check for beta-lactam / cephalosporin hypersensitivity.',
    inventoryKeywords: ['ceftriaxone', 'intacef', 'tazo', 'vetcef', 'xceft', 'monocept'],
  },
  {
    id: 'amoxicillin_sulbactam',
    genericName: 'Amoxicillin + Sulbactam / Cloxacillin',
    commonBrands: ['Amoxirum Forte', 'Moxel', 'Clavamox', 'Vetmox'],
    drugClass: 'Antibiotic',
    formulation: 'Injectable / Reconstituted (150 mg/ml)',
    concentrationValue: 150,
    concentrationLabel: '150 mg/ml',
    dispenseUnit: 'ml',
    route: 'Deep IM / Slow IV',
    frequencyLabel: 'OD–BID (q12–24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 7, defaultMgKg: 10, maxMgKg: 15 },
      Buffalo: { minMgKg: 7, defaultMgKg: 10, maxMgKg: 15 },
      Goat: { minMgKg: 10, defaultMgKg: 12.5, maxMgKg: 15 },
      Sheep: { minMgKg: 10, defaultMgKg: 12.5, maxMgKg: 15 },
      Dog: { minMgKg: 12.5, defaultMgKg: 15, maxMgKg: 20 },
      Cat: { minMgKg: 12.5, defaultMgKg: 15, maxMgKg: 20 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '14 days',
    cautions: 'Contraindicated in penicillin-allergic patients. Shake suspension thoroughly before drawing.',
    inventoryKeywords: ['amoxicillin', 'amoxirum', 'moxel', 'clavamox', 'amoxycillin', 'sulbactam'],
  },
  {
    id: 'gentamicin_4',
    genericName: 'Gentamicin Sulphate 4% Injection',
    commonBrands: ['Gentavet', 'Genta', 'Genticyn', 'Ranbiotic'],
    drugClass: 'Antibiotic',
    formulation: '4% Injectable Solution',
    concentrationValue: 40,
    concentrationLabel: '40 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / Slow IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 2, defaultMgKg: 4, maxMgKg: 5 },
      Buffalo: { minMgKg: 2, defaultMgKg: 4, maxMgKg: 5 },
      Goat: { minMgKg: 2, defaultMgKg: 4, maxMgKg: 5 },
      Sheep: { minMgKg: 2, defaultMgKg: 4, maxMgKg: 5 },
      Dog: { minMgKg: 6, defaultMgKg: 6.6, maxMgKg: 8, note: 'Ensure adequate hydration' },
      Cat: { minMgKg: 5, defaultMgKg: 6, maxMgKg: 6 },
      Horse: { minMgKg: 4, defaultMgKg: 6.6, maxMgKg: 6.6 },
    },
    withdrawalMilk: '5 days',
    withdrawalMeat: '40 days',
    cautions: 'Nephrotoxic and ototoxic—ensure patient is well hydrated; avoid in renal impairment.',
    inventoryKeywords: ['gentamicin', 'gentavet', 'genticyn', 'genta'],
  },
  {
    id: 'sulfa_trimethoprim',
    genericName: 'Sulfadiazine + Trimethoprim (24%)',
    commonBrands: ['Biotrim', 'Oriprim Vet', 'Tribissen', 'Sulpha-TMP'],
    drugClass: 'Antibiotic',
    formulation: '24% Injectable (200+40 mg/ml)',
    concentrationValue: 240,
    concentrationLabel: '240 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / Slow IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 15, defaultMgKg: 16, maxMgKg: 24 },
      Buffalo: { minMgKg: 15, defaultMgKg: 16, maxMgKg: 24 },
      Goat: { minMgKg: 15, defaultMgKg: 16, maxMgKg: 24 },
      Sheep: { minMgKg: 15, defaultMgKg: 16, maxMgKg: 24 },
      Dog: { minMgKg: 15, defaultMgKg: 15, maxMgKg: 30 },
      Horse: { minMgKg: 15, defaultMgKg: 20, maxMgKg: 24 },
    },
    withdrawalMilk: '4 days',
    withdrawalMeat: '14 days',
    cautions: 'Provide ample drinking water to prevent crystalluria. Avoid rapid IV injection in horses.',
    inventoryKeywords: ['biotrim', 'sulfadiazine', 'trimethoprim', 'tribissen', 'oriprim', 'sulpha'],
  },
  {
    id: 'doxycycline_100',
    genericName: 'Doxycycline 100 mg Tablets',
    commonBrands: ['Doxypet', 'Doxy-1', 'VibraVet', 'Doxymust'],
    drugClass: 'Antibiotic',
    formulation: 'Oral Tablet (100 mg)',
    concentrationValue: 100,
    concentrationLabel: '100 mg/tab',
    dispenseUnit: 'tab',
    route: 'PO (with food & water)',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 14,
    speciesDoses: {
      Dog: { minMgKg: 5, defaultMgKg: 10, maxMgKg: 10, note: 'Ehrlichiosis / tick fever: 10 mg/kg q24h for 21–28 days' },
      Cat: { minMgKg: 5, defaultMgKg: 10, maxMgKg: 10, note: 'Always follow with water bolus to prevent esophageal stricture' },
    },
    withdrawalMilk: 'N/A',
    withdrawalMeat: 'N/A',
    cautions: 'Give with food/water in cats to prevent esophagitis. Avoid concurrent dairy/calcium supplements.',
    inventoryKeywords: ['doxycycline', 'doxypet', 'doxymust', 'vibravet', 'doxy'],
  },
  {
    id: 'meloxicam_5',
    genericName: 'Meloxicam Injection (5 mg/ml)',
    commonBrands: ['Melonex', 'Melovet', 'Metacam', 'Melo-Plus'],
    drugClass: 'NSAID / Analgesic',
    formulation: 'Injectable Solution (5 mg/ml)',
    concentrationValue: 5,
    concentrationLabel: '5 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / SC / IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 0.2, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Buffalo: { minMgKg: 0.2, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Goat: { minMgKg: 0.3, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Sheep: { minMgKg: 0.3, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Dog: { minMgKg: 0.1, defaultMgKg: 0.2, maxMgKg: 0.2, note: 'Loading 0.2 mg/kg Day 1, then 0.1 mg/kg q24h' },
      Cat: { minMgKg: 0.05, defaultMgKg: 0.1, maxMgKg: 0.2, note: 'Single dose 0.2 mg/kg max; maintenance 0.05 mg/kg' },
      Horse: { minMgKg: 0.6, defaultMgKg: 0.6, maxMgKg: 0.6 },
    },
    withdrawalMilk: '5 days',
    withdrawalMeat: '15 days',
    cautions: 'Never co-administer with corticosteroids or other NSAIDs. Avoid in dehydrated, renal, or GI ulcer patients.',
    inventoryKeywords: ['meloxicam', 'melonex', 'melovet', 'metacam', 'melopara'],
  },
  {
    id: 'flunixin_50',
    genericName: 'Flunixin Meglumine 50 mg/ml',
    commonBrands: ['Megludyne', 'Banamine', 'Flunimeg', 'Finadyne'],
    drugClass: 'NSAID / Analgesic',
    formulation: 'Injectable Solution (50 mg/ml)',
    concentrationValue: 50,
    concentrationLabel: '50 mg/ml',
    dispenseUnit: 'ml',
    route: 'Slow IV (preferred) / Deep IM',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 1.1, defaultMgKg: 2.2, maxMgKg: 2.2, note: 'Endotoxemia / acute mastitis / pyrexia' },
      Buffalo: { minMgKg: 1.1, defaultMgKg: 2.2, maxMgKg: 2.2 },
      Goat: { minMgKg: 1.1, defaultMgKg: 1.1, maxMgKg: 2.2 },
      Sheep: { minMgKg: 1.1, defaultMgKg: 1.1, maxMgKg: 2.2 },
      Horse: { minMgKg: 0.25, defaultMgKg: 1.1, maxMgKg: 1.1, note: 'Colic analgesia 1.1 mg/kg IV' },
    },
    withdrawalMilk: '36 hours',
    withdrawalMeat: '4 days',
    cautions: 'Avoid intra-arterial injection. Not recommended in dogs/cats due to severe GI ulceration risk.',
    inventoryKeywords: ['flunixin', 'megludyne', 'banamine', 'flunimeg', 'finadyne'],
  },
  {
    id: 'ketoprofen_100',
    genericName: 'Ketoprofen 10% Injection',
    commonBrands: ['Neoprofen', 'Ketofen', 'Ketop', 'Keto-Vet'],
    drugClass: 'NSAID / Analgesic',
    formulation: '10% Injectable Solution',
    concentrationValue: 100,
    concentrationLabel: '100 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 2, defaultMgKg: 3, maxMgKg: 3, note: 'Zero milk withdrawal in many formulations' },
      Buffalo: { minMgKg: 2, defaultMgKg: 3, maxMgKg: 3 },
      Horse: { minMgKg: 2.2, defaultMgKg: 2.2, maxMgKg: 2.2, note: 'IV only in horses' },
      Dog: { minMgKg: 1, defaultMgKg: 2, maxMgKg: 2 },
    },
    withdrawalMilk: '0–1 day',
    withdrawalMeat: '4 days',
    cautions: 'Avoid in animals with renal insufficiency, coagulopathy, or active GI ulceration.',
    inventoryKeywords: ['ketoprofen', 'neoprofen', 'ketofen', 'ketop'],
  },
  {
    id: 'paracetamol_meloxicam_bolus',
    genericName: 'Meloxicam + Paracetamol Bolus',
    commonBrands: ['Melonex Plus Bolus', 'Melo-P Bolus', 'Pyrovet'],
    drugClass: 'NSAID / Analgesic',
    formulation: 'Oral Bolus (100 mg Meloxicam + 1500 mg Paracetamol)',
    concentrationValue: 1500,
    concentrationLabel: '1500 mg/bolus (Para eq.)',
    dispenseUnit: 'bolus',
    route: 'PO (Oral)',
    frequencyLabel: 'BID (q12h)',
    dosesPerDay: 2,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 6, defaultMgKg: 7.5, maxMgKg: 10, note: 'Approx. 1–2 boluses per 300–400 kg animal' },
      Buffalo: { minMgKg: 6, defaultMgKg: 7.5, maxMgKg: 10 },
      Goat: { minMgKg: 7.5, defaultMgKg: 10, maxMgKg: 12 },
      Sheep: { minMgKg: 7.5, defaultMgKg: 10, maxMgKg: 12 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '10 days',
    cautions: 'NEVER administer paracetamol to cats (fatal methemoglobinemia).',
    inventoryKeywords: ['melonex plus', 'paracetamol', 'bolus', 'pyrovet', 'melo-p'],
  },
  {
    id: 'ivermectin_1',
    genericName: 'Ivermectin 1% Injection',
    commonBrands: ['Neomec', 'Hitek', 'Ivomec', 'Ivervet', 'Virbac Hitek'],
    drugClass: 'Antiparasitic / Hemoprotozoal',
    formulation: '1% Sterile Injectable',
    concentrationValue: 10,
    concentrationLabel: '10 mg/ml',
    dispenseUnit: 'ml',
    route: 'SC only (Subcutaneous)',
    frequencyLabel: 'Single Dose (Repeat 14d)',
    dosesPerDay: 0,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 0.2, defaultMgKg: 0.2, maxMgKg: 0.2, note: '1 ml per 50 kg BW SC' },
      Buffalo: { minMgKg: 0.2, defaultMgKg: 0.2, maxMgKg: 0.2, note: '1 ml per 50 kg BW SC' },
      Goat: { minMgKg: 0.2, defaultMgKg: 0.2, maxMgKg: 0.3, note: '1 ml per 50 kg BW SC' },
      Sheep: { minMgKg: 0.2, defaultMgKg: 0.2, maxMgKg: 0.2, note: '1 ml per 50 kg BW SC' },
      Dog: { minMgKg: 0.2, defaultMgKg: 0.3, maxMgKg: 0.4, note: 'CONTRAINDICATED in Collies / MDR1 breeds' },
    },
    withdrawalMilk: '28 days (not for lactating dairy)',
    withdrawalMeat: '35 days',
    cautions: 'Strictly SC only (never IV/IM). Contraindicated in Collie/Sheltie/MDR1 mutant dog breeds.',
    inventoryKeywords: ['ivermectin', 'neomec', 'hitek', 'ivomec', 'ivervet'],
  },
  {
    id: 'albendazole_25',
    genericName: 'Albendazole Oral Suspension 2.5%',
    commonBrands: ['Albomar', 'Valbazen', 'Albendol', 'Zenbend'],
    drugClass: 'Antiparasitic / Hemoprotozoal',
    formulation: '2.5% Oral Drench (25 mg/ml)',
    concentrationValue: 25,
    concentrationLabel: '25 mg/ml',
    dispenseUnit: 'ml',
    route: 'PO (Oral Drench)',
    frequencyLabel: 'Single Dose',
    dosesPerDay: 0,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 7.5, defaultMgKg: 7.5, maxMgKg: 10, note: '10 mg/kg for liver fluke' },
      Buffalo: { minMgKg: 7.5, defaultMgKg: 7.5, maxMgKg: 10 },
      Goat: { minMgKg: 5, defaultMgKg: 7.5, maxMgKg: 10 },
      Sheep: { minMgKg: 5, defaultMgKg: 7.5, maxMgKg: 10 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '14 days',
    cautions: 'Teratogenic—avoid during the first 45 days of pregnancy.',
    inventoryKeywords: ['albendazole', 'albomar', 'valbazen', 'albendol', 'deworm'],
  },
  {
    id: 'fenbendazole_tab',
    genericName: 'Fenbendazole Dewormer (150 mg)',
    commonBrands: ['Panacur', 'Fentas', 'Fenbendol', 'Kiwof'],
    drugClass: 'Antiparasitic / Hemoprotozoal',
    formulation: 'Oral Tablet / Bolus (150 mg)',
    concentrationValue: 150,
    concentrationLabel: '150 mg/tab',
    dispenseUnit: 'tab',
    route: 'PO (Oral)',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Dog: { minMgKg: 50, defaultMgKg: 50, maxMgKg: 50, note: '50 mg/kg once daily for 3 consecutive days' },
      Cat: { minMgKg: 50, defaultMgKg: 50, maxMgKg: 50, note: 'Safe in kittens & pregnant queens' },
      Goat: { minMgKg: 5, defaultMgKg: 7.5, maxMgKg: 10, note: 'Single dose usually sufficient' },
      Sheep: { minMgKg: 5, defaultMgKg: 5, maxMgKg: 7.5 },
      Cattle: { minMgKg: 5, defaultMgKg: 7.5, maxMgKg: 7.5 },
      Buffalo: { minMgKg: 5, defaultMgKg: 7.5, maxMgKg: 7.5 },
    },
    withdrawalMilk: '0–1 day',
    withdrawalMeat: '8 days',
    cautions: 'Wide safety margin; safe during pregnancy in most species.',
    inventoryKeywords: ['fenbendazole', 'panacur', 'fentas', 'kiwof', 'drontal'],
  },
  {
    id: 'diminazene_rtu',
    genericName: 'Diminazene Aceturate RTU (70 mg/ml)',
    commonBrands: ['Berenil RTU', 'Berenil', 'Nilbery', 'Diminavet'],
    drugClass: 'Antiparasitic / Hemoprotozoal',
    formulation: '7% Ready-to-Use Injectable',
    concentrationValue: 70,
    concentrationLabel: '70 mg/ml',
    dispenseUnit: 'ml',
    route: 'Deep IM (split sites if >15 ml)',
    frequencyLabel: 'Single Dose',
    dosesPerDay: 0,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 7, maxSingleDoseMg: 4000, note: '3.5 mg/kg Babesia; 7 mg/kg Trypanosoma (max 4 g)' },
      Buffalo: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 7, maxSingleDoseMg: 4000 },
      Goat: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 5 },
      Sheep: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 5 },
      Dog: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 3.5, note: 'Narrow safety margin in dogs—weigh accurately!' },
      Horse: { minMgKg: 3.5, defaultMgKg: 3.5, maxMgKg: 3.5 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '21 days',
    cautions: 'Neurotoxic if overdosed in dogs/camels. Always confirm body weight before injecting.',
    inventoryKeywords: ['diminazene', 'berenil', 'nilbery', 'diminavet', 'rtu'],
  },
  {
    id: 'buparvaquone_50',
    genericName: 'Buparvaquone Injection (50 mg/ml)',
    commonBrands: ['Butalex', 'Zubion', 'Buparvet', 'Theilovet'],
    drugClass: 'Antiparasitic / Hemoprotozoal',
    formulation: '5% Injectable Solution',
    concentrationValue: 50,
    concentrationLabel: '50 mg/ml',
    dispenseUnit: 'ml',
    route: 'Deep IM (Neck Muscle Only)',
    frequencyLabel: 'Single Dose (Repeat 48–72h if severe)',
    dosesPerDay: 0,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 2.5, defaultMgKg: 2.5, maxMgKg: 2.5, note: '1 ml per 20 kg BW for Theileriosis' },
      Buffalo: { minMgKg: 2.5, defaultMgKg: 2.5, maxMgKg: 2.5, note: '1 ml per 20 kg BW' },
    },
    withdrawalMilk: '2 days',
    withdrawalMeat: '42 days',
    cautions: 'Strictly deep IM in neck—never IV or SC. Max 10 ml per site.',
    inventoryKeywords: ['buparvaquone', 'butalex', 'zubion', 'buparvet'],
  },
  {
    id: 'cpm_10',
    genericName: 'Chlorpheniramine Maleate (CPM 10 mg/ml)',
    commonBrands: ['Anistamin', 'Avil Vet', 'Cadistin', 'Zeet Vet'],
    drugClass: 'Antihistamine / Steroid',
    formulation: 'Injectable Solution (10 mg/ml)',
    concentrationValue: 10,
    concentrationLabel: '10 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / Slow IV',
    frequencyLabel: 'OD–BID (q12–24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 0.25, defaultMgKg: 0.4, maxMgKg: 0.5, note: 'Typically 5–10 ml IM for adult cattle' },
      Buffalo: { minMgKg: 0.25, defaultMgKg: 0.4, maxMgKg: 0.5 },
      Goat: { minMgKg: 0.3, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Sheep: { minMgKg: 0.3, defaultMgKg: 0.5, maxMgKg: 0.5 },
      Dog: { minMgKg: 0.2, defaultMgKg: 0.4, maxMgKg: 0.5, maxSingleDoseMg: 10 },
      Cat: { minMgKg: 0.2, defaultMgKg: 0.4, maxMgKg: 0.5, maxSingleDoseMg: 4 },
      Horse: { minMgKg: 0.25, defaultMgKg: 0.4, maxMgKg: 0.5 },
    },
    withdrawalMilk: '1 day',
    withdrawalMeat: '3 days',
    cautions: 'May cause mild drowsiness. Useful adjunct in allergic reactions, mastitis, and respiratory distress.',
    inventoryKeywords: ['chlorpheniramine', 'anistamin', 'avil', 'cadistin', 'cpm', 'zeet'],
  },
  {
    id: 'dexamethasone_4',
    genericName: 'Dexamethasone Sodium Phosphate (4 mg/ml)',
    commonBrands: ['Dexona Vet', 'Dexavet', 'Vetalog', 'Cortivet'],
    drugClass: 'Antihistamine / Steroid',
    formulation: 'Injectable Solution (4 mg/ml)',
    concentrationValue: 4,
    concentrationLabel: '4 mg/ml',
    dispenseUnit: 'ml',
    route: 'IM / IV',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 0.04, defaultMgKg: 0.06, maxMgKg: 0.1, note: 'Ketosis / shock / inflammatory emergencies' },
      Buffalo: { minMgKg: 0.04, defaultMgKg: 0.06, maxMgKg: 0.1 },
      Goat: { minMgKg: 0.05, defaultMgKg: 0.1, maxMgKg: 0.2 },
      Sheep: { minMgKg: 0.05, defaultMgKg: 0.1, maxMgKg: 0.2 },
      Dog: { minMgKg: 0.1, defaultMgKg: 0.2, maxMgKg: 0.5 },
      Cat: { minMgKg: 0.1, defaultMgKg: 0.2, maxMgKg: 0.5 },
      Horse: { minMgKg: 0.04, defaultMgKg: 0.08, maxMgKg: 0.1 },
    },
    withdrawalMilk: '3 days',
    withdrawalMeat: '8 days',
    cautions: 'CONTRAINDICATED in late pregnancy (induces abortion/parturition). Never combine with NSAIDs.',
    inventoryKeywords: ['dexamethasone', 'dexona', 'dexavet', 'cortivet', 'isoflud'],
  },
  {
    id: 'calcium_borogluconate',
    genericName: 'Calcium Borogluconate 25% (CBG)',
    commonBrands: ['Mifex', 'Calborol', 'Thiacal', 'Cal-D-Mag'],
    drugClass: 'Metabolic / Supportive',
    formulation: '25% IV Infusion (250 mg/ml)',
    concentrationValue: 250,
    concentrationLabel: '250 mg/ml',
    dispenseUnit: 'ml',
    route: 'Very Slow IV (15–20 min) + Half SC',
    frequencyLabel: 'Single Infusion (Monitor Heart)',
    dosesPerDay: 0,
    defaultDurationDays: 1,
    speciesDoses: {
      Cattle: { minMgKg: 200, defaultMgKg: 250, maxMgKg: 300, note: 'Approx. 300–450 ml for milk fever in 400 kg cow' },
      Buffalo: { minMgKg: 200, defaultMgKg: 250, maxMgKg: 300 },
      Goat: { minMgKg: 200, defaultMgKg: 250, maxMgKg: 300 },
      Sheep: { minMgKg: 200, defaultMgKg: 250, maxMgKg: 300 },
    },
    withdrawalMilk: '0 days',
    withdrawalMeat: '0 days',
    cautions: 'Warm bottle to body temp. Auscultate heart continuously during IV infusion; stop immediately if arrhythmia occurs.',
    inventoryKeywords: ['calcium', 'mifex', 'calborol', 'borogluconate', 'cbg', 'cal-d'],
  },
  {
    id: 'b_complex_liver',
    genericName: 'Vitamin B-Complex + Liver Extract',
    commonBrands: ['Belamyl', 'Tribivet', 'Conciplex', 'Livertone Inj'],
    drugClass: 'Metabolic / Supportive',
    formulation: 'Supportive Injection (10 mg B1 eq./ml)',
    concentrationValue: 10,
    concentrationLabel: '10 mg/ml eq.',
    dispenseUnit: 'ml',
    route: 'Deep IM',
    frequencyLabel: 'OD (q24h)',
    dosesPerDay: 1,
    defaultDurationDays: 3,
    speciesDoses: {
      Cattle: { minMgKg: 0.2, defaultMgKg: 0.25, maxMgKg: 0.35, note: 'Approx. 8–12 ml IM for adult dairy cattle' },
      Buffalo: { minMgKg: 0.2, defaultMgKg: 0.25, maxMgKg: 0.35 },
      Goat: { minMgKg: 0.4, defaultMgKg: 0.5, maxMgKg: 0.7 },
      Sheep: { minMgKg: 0.4, defaultMgKg: 0.5, maxMgKg: 0.7 },
      Dog: { minMgKg: 0.5, defaultMgKg: 0.75, maxMgKg: 1.0, maxSingleDoseMg: 30 },
      Cat: { minMgKg: 0.5, defaultMgKg: 0.75, maxMgKg: 1.0, maxSingleDoseMg: 10 },
      Horse: { minMgKg: 0.2, defaultMgKg: 0.25, maxMgKg: 0.3 },
    },
    withdrawalMilk: '0 days',
    withdrawalMeat: '0 days',
    cautions: 'Safe supportive therapy for anorexia, debility, hepatitis, and post-antibiotic recovery.',
    inventoryKeywords: ['belamyl', 'tribivet', 'b-complex', 'b complex', 'conciplex', 'liver', 'neuroxin'],
  },
  {
    id: 'ondansetron_2',
    genericName: 'Ondansetron / Antiemetic Injection',
    commonBrands: ['Emeset', 'Ondem', 'Periset', 'Vomikind'],
    drugClass: 'GI / Antiemetic',
    formulation: 'Injectable Solution (2 mg/ml)',
    concentrationValue: 2,
    concentrationLabel: '2 mg/ml',
    dispenseUnit: 'ml',
    route: 'Slow IV / IM',
    frequencyLabel: 'BID (q12h)',
    dosesPerDay: 2,
    defaultDurationDays: 3,
    speciesDoses: {
      Dog: { minMgKg: 0.2, defaultMgKg: 0.5, maxMgKg: 1.0, note: 'Parvo / acute hemorrhagic gastroenteritis vomiting' },
      Cat: { minMgKg: 0.2, defaultMgKg: 0.5, maxMgKg: 0.5 },
    },
    withdrawalMilk: 'N/A',
    withdrawalMeat: 'N/A',
    cautions: 'Use cautiously in dogs with MDR1 mutation or severe hepatic dysfunction.',
    inventoryKeywords: ['ondansetron', 'emeset', 'ondem', 'vomikind', 'perinorm', 'pantop'],
  },
];

/**
 * Attempt to parse pack capacity (e.g. "100 ml" -> { value: 100, unit: 'ml' }, "10 tabs" -> 10 tab)
 */
export function parsePackSizeCapacity(
  packSize: string
): { value: number; unit: DispenseUnit } | null {
  const clean = (packSize || '').toLowerCase().trim();
  if (!clean) return null;

  const mlMatch = clean.match(/(\d+(?:\.\d+)?)\s*(ml|m\.l\.)/i);
  if (mlMatch) return { value: Number(mlMatch[1]), unit: 'ml' };

  const literMatch = clean.match(/(\d+(?:\.\d+)?)\s*(l|ltr|litre|liter)\b/i);
  if (literMatch) return { value: Number(literMatch[1]) * 1000, unit: 'ml' };

  const bolusMatch = clean.match(/(\d+(?:\.\d+)?)\s*(bolus|boluses|bol)\b/i);
  if (bolusMatch) return { value: Number(bolusMatch[1]), unit: 'bolus' };

  const tabMatch = clean.match(/(\d+(?:\.\d+)?)\s*(tab|tabs|tablet|tablets|cap|caps)\b/i);
  if (tabMatch) return { value: Number(tabMatch[1]), unit: 'tab' };

  const gMatch = clean.match(/(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams)\b/i);
  if (gMatch) return { value: Number(gMatch[1]), unit: 'g' };

  return null;
}

/**
 * Matches a formulary drug against live shop Products and non-expired InventoryBatches.
 */
export function matchInventoryForDrug(
  drug: VetFormularyDrug,
  products: Product[],
  batches: InventoryBatch[]
): DrugInventoryMatchResult {
  const today = todayISO();
  const keywords = [
    ...drug.inventoryKeywords,
    ...drug.commonBrands.map((b) => b.toLowerCase()),
    drug.genericName.toLowerCase().split(' ')[0],
  ]
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 3);

  const uniqueKeywords = Array.from(new Set(keywords));

  const matched = products.filter((p) => {
    if (!p.active) return false;
    const haystack = `${p.name} ${p.medicineType} ${p.manufacturer}`.toLowerCase();
    return uniqueKeywords.some((kw) => haystack.includes(kw));
  });

  if (matched.length === 0) {
    return {
      status: 'not_in_catalog',
      totalLiveStock: 0,
      matchedProducts: [],
    };
  }

  const detailed: MatchedInventoryProduct[] = matched.map((product) => {
    const productBatches = batches.filter((b) => b.productId === product.id && b.quantity > 0);
    const nonExpired = productBatches
      .filter((b) => !b.expiryDate || b.expiryDate >= today)
      .sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'));
    const expired = productBatches.filter((b) => b.expiryDate && b.expiryDate < today);

    const liveBatchQty = nonExpired.reduce((sum, b) => sum + (b.quantity || 0), 0);
    const expiredQty = expired.reduce((sum, b) => sum + (b.quantity || 0), 0);
    // Fall back to product.totalStock if no batch rows exist yet
    const liveStock = productBatches.length > 0 ? liveBatchQty : Math.max(0, product.totalStock || 0);

    const nearest = nonExpired[0];
    const parsedPack = parsePackSizeCapacity(product.packSize);

    const stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock' =
      liveStock <= 0
        ? 'out_of_stock'
        : liveStock <= Math.max(2, product.minStockLevel || 0)
          ? 'low_stock'
          : 'in_stock';

    return {
      product,
      liveStock,
      expiredStock: expiredQty,
      nearestBatch: nearest
        ? {
            batchNumber: nearest.batchNumber,
            expiryDate: nearest.expiryDate,
            quantity: nearest.quantity,
            sellingPrice: nearest.sellingPrice,
            mrp: nearest.mrp,
          }
        : undefined,
      parsedPackCapacity: parsedPack ? parsedPack.value : null,
      parsedPackUnit: parsedPack ? parsedPack.unit : null,
      stockStatus,
    };
  });

  // Sort in-stock highest first
  detailed.sort((a, b) => b.liveStock - a.liveStock);

  const totalLiveStock = detailed.reduce((sum, item) => sum + item.liveStock, 0);
  const hasInStock = detailed.some((d) => d.stockStatus === 'in_stock');
  const hasLowStock = detailed.some((d) => d.stockStatus === 'low_stock');

  return {
    status: hasInStock ? 'in_stock' : hasLowStock ? 'low_stock' : 'out_of_stock',
    totalLiveStock,
    matchedProducts: detailed,
  };
}

/**
 * Map freeform animalCategory strings (from VetConsultation) to ClinicAnimalSpecies
 */
export function inferClinicSpecies(raw: string): ClinicAnimalSpecies {
  const s = (raw || '').toLowerCase();
  if (s.includes('buffalo')) return 'Buffalo';
  if (s.includes('cattle') || s.includes('cow') || s.includes('calf') || s.includes('dairy'))
    return 'Cattle';
  if (s.includes('goat')) return 'Goat';
  if (s.includes('sheep')) return 'Sheep';
  if (s.includes('cat') || s.includes('kitten') || s.includes('feline')) return 'Cat';
  if (s.includes('dog') || s.includes('pup') || s.includes('canine') || s.includes('pet'))
    return 'Dog';
  if (s.includes('horse') || s.includes('equine')) return 'Horse';
  if (s.includes('poultry') || s.includes('chick') || s.includes('broiler') || s.includes('layer'))
    return 'Poultry Flock';
  return 'Cattle';
}

/**
 * Healthy adult weight reference bands (kg) for D3.js growth trend context
 */
export const SPECIES_HEALTHY_WEIGHT_BAND: Record<
  ClinicAnimalSpecies,
  { minKg: number; maxKg: number; label: string }
> = {
  Cattle: { minKg: 320, maxKg: 550, label: 'Adult Dairy Cow Reference (320–550 kg)' },
  Buffalo: { minKg: 400, maxKg: 650, label: 'Adult Murrah/Buffalo Reference (400–650 kg)' },
  Goat: { minKg: 22, maxKg: 45, label: 'Adult Goat Reference (22–45 kg)' },
  Sheep: { minKg: 25, maxKg: 50, label: 'Adult Sheep Reference (25–50 kg)' },
  Dog: { minKg: 8, maxKg: 35, label: 'Adult Medium-Large Dog Reference (8–35 kg)' },
  Cat: { minKg: 3.2, maxKg: 5.5, label: 'Adult Domestic Cat Reference (3.2–5.5 kg)' },
  Horse: { minKg: 350, maxKg: 520, label: 'Adult Horse Reference (350–520 kg)' },
  'Poultry Flock': { minKg: 1.5, maxKg: 2.6, label: 'Broiler/Layer Mean Bird Reference (1.5–2.6 kg)' },
  Other: { minKg: 1, maxKg: 50, label: 'Reference Range (1–50 kg)' },
};
