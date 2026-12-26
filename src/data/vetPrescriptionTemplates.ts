import { ClinicAnimalSpecies, Shop, VetPrescription, VetPrescriptionItem } from '../types';
import { VetFormularyDrug } from './vetDosageFormulary';

export interface TemplateDrugRule {
  medicineName: string;
  genericOrBrand: string;
  /** Optional weight-based dosing formula; if omitted, fixedDose is used */
  mgPerKg?: number;
  concentrationMgPerUnit?: number;
  unit?: 'ml' | 'tab' | 'bolus' | 'g' | 'cap' | 'sachet' | 'tube' | 'drops';
  maxSingleDoseUnits?: number;
  fixedDose?: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
  withdrawalNote: string;
}

export interface VetDosageTemplate {
  id: string;
  name: string;
  category:
    | 'Infectious / Pyrexia'
    | 'Udder & Metabolic'
    | 'Parasitic / Hemoprotozoa'
    | 'GI & Digestive'
    | 'Respiratory'
    | 'Dermatology / Wound'
    | 'Preventive / Deworming'
    | 'Custom Clinic';
  species: ClinicAnimalSpecies[];
  defaultWeightKg: number;
  symptomsSummary: string;
  diagnosis: string;
  advice: string;
  followUpDays: number;
  items: TemplateDrugRule[];
  isCustom?: boolean;
}

function formatPracticalUnits(raw: number, unit: string): string {
  if (!Number.isFinite(raw) || raw <= 0) return `1 ${unit}`;
  if (unit === 'tab' || unit === 'bolus' || unit === 'cap') {
    const quartered = Math.max(0.25, Math.round(raw * 4) / 4);
    const label = Number.isInteger(quartered) ? String(quartered) : quartered.toFixed(2).replace(/0$/, '');
    return `${label} ${unit}${quartered > 1 ? (unit === 'bolus' ? 'es' : 's') : ''}`;
  }
  if (unit === 'ml') {
    const rounded = raw >= 10 ? Math.round(raw * 2) / 2 : Math.max(0.1, Math.round(raw * 10) / 10);
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ml`;
  }
  const rounded = Math.max(0.5, Math.round(raw * 10) / 10);
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${unit}`;
}

export function resolveTemplateRuleToRxItem(
  rule: TemplateDrugRule,
  weightKg: number
): VetPrescriptionItem {
  let dosageText = rule.fixedDose || '';

  if (
    rule.mgPerKg &&
    rule.concentrationMgPerUnit &&
    rule.unit &&
    weightKg > 0
  ) {
    const totalMg = rule.mgPerKg * weightKg;
    let rawUnits = totalMg / rule.concentrationMgPerUnit;
    let cappedNote = '';
    if (rule.maxSingleDoseUnits && rawUnits > rule.maxSingleDoseUnits) {
      rawUnits = rule.maxSingleDoseUnits;
      cappedNote = ' (capped)';
    }
    const unitDisplay = formatPracticalUnits(rawUnits, rule.unit);
    dosageText = `${unitDisplay}${cappedNote} (${rule.mgPerKg} mg/kg)`;
  } else if (!dosageText && rule.mgPerKg && rule.unit) {
    dosageText = `${rule.mgPerKg} mg/kg (${rule.unit})`;
  }

  return {
    medicineName: rule.medicineName,
    genericOrBrand: rule.genericOrBrand,
    dosage: dosageText || 'As directed',
    route: rule.route,
    frequency: rule.frequency,
    duration: rule.duration,
    instructions: rule.instructions,
    withdrawalNote: rule.withdrawalNote,
  };
}

export function formularyDrugToRxItem(
  drug: VetFormularyDrug,
  species: ClinicAnimalSpecies,
  weightKg: number
): VetPrescriptionItem {
  const specDose =
    drug.speciesDoses[species] || Object.values(drug.speciesDoses)[0];
  let dosage = drug.concentrationLabel;

  if (specDose && weightKg > 0 && drug.concentrationValue > 0) {
    let totalMg = specDose.defaultMgKg * weightKg;
    if (specDose.maxSingleDoseMg && totalMg > specDose.maxSingleDoseMg) {
      totalMg = specDose.maxSingleDoseMg;
    }
    const rawUnits = totalMg / drug.concentrationValue;
    dosage = `${formatPracticalUnits(rawUnits, drug.dispenseUnit)} (${specDose.defaultMgKg} mg/kg)`;
  }

  const withdrawalParts: string[] = [];
  if (drug.withdrawalMilk && drug.withdrawalMilk !== 'N/A') {
    withdrawalParts.push(`Milk: ${drug.withdrawalMilk}`);
  }
  if (drug.withdrawalMeat && drug.withdrawalMeat !== 'N/A') {
    withdrawalParts.push(`Meat: ${drug.withdrawalMeat}`);
  }

  return {
    medicineName: drug.genericName,
    genericOrBrand: drug.commonBrands.slice(0, 2).join(' / '),
    dosage,
    route: drug.route,
    frequency: drug.frequencyLabel,
    duration:
      drug.defaultDurationDays <= 1
        ? 'Single dose'
        : `${drug.defaultDurationDays} days`,
    instructions: specDose?.note || drug.cautions.slice(0, 120),
    withdrawalNote: withdrawalParts.join(' · ') || 'None',
  };
}

export const PRE_SAVED_VET_DOSAGE_TEMPLATES: VetDosageTemplate[] = [
  {
    id: 'tpl_cattle_mastitis',
    name: 'Acute Clinical Mastitis',
    category: 'Udder & Metabolic',
    species: ['Cattle', 'Buffalo'],
    defaultWeightKg: 420,
    symptomsSummary: 'Hot swollen udder quarter, milk clots/flakes, sudden milk drop, pyrexia.',
    diagnosis: 'Acute Clinical Mastitis (Bacterial — CMT +++ Positive)',
    advice:
      'Strip affected quarter completely every 4–6 hours. Apply cold compress & antiseptic teat dip (0.5% Povidone-Iodine) after every milking. Keep shed floor dry and milk affected cow last.',
    followUpDays: 3,
    items: [
      {
        medicineName: 'Inj. Ceftriaxone + Tazobactam (3.375 g)',
        genericOrBrand: 'Intacef Tazo / M-Cef Tazo (250 mg/ml)',
        mgPerKg: 10,
        concentrationMgPerUnit: 250,
        unit: 'ml',
        maxSingleDoseUnits: 18,
        route: 'Deep IM / Slow IV',
        frequency: 'OD (q24h)',
        duration: '5 days',
        instructions: 'Reconstitute freshly with sterile WFI; split IM site if >10 ml.',
        withdrawalNote: 'Milk: 3d · Meat: 10d',
      },
      {
        medicineName: 'Inj. Meloxicam (5 mg/ml)',
        genericOrBrand: 'Melonex / Metacam',
        mgPerKg: 0.5,
        concentrationMgPerUnit: 5,
        unit: 'ml',
        maxSingleDoseUnits: 45,
        route: 'IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Anti-inflammatory & analgesic support for udder edema.',
        withdrawalNote: 'Milk: 5d · Meat: 15d',
      },
      {
        medicineName: 'Intramammary Infusion (Cefoperazone / Pendistrin-SH)',
        genericOrBrand: 'Mammicef / Pendistrin-SH Syringe',
        fixedDose: '1 tube per affected quarter',
        route: 'Intramammary',
        frequency: 'OD after complete stripping',
        duration: '3 days',
        instructions: 'Clean teat orifice with spirit swab before infusing; massage upward.',
        withdrawalNote: 'Milk: 4d',
      },
      {
        medicineName: 'Trisodium Citrate + Serratiopeptidase Powder',
        genericOrBrand: 'Mamidium / Mastilep Oral Powder',
        fixedDose: '50 g dissolved in water',
        route: 'PO (Oral)',
        frequency: 'BID (q12h)',
        duration: '5 days',
        instructions: 'Restores milk pH and clears udder fibrosis.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_cattle_milk_fever',
    name: 'Milk Fever (Hypocalcaemia)',
    category: 'Udder & Metabolic',
    species: ['Cattle', 'Buffalo'],
    defaultWeightKg: 450,
    symptomsSummary: 'Sternal recumbency 24–72h post-calving, S-shaped neck kink, cold ears, subnormal temp.',
    diagnosis: 'Parturient Paresis (Acute Hypocalcaemia / Milk Fever)',
    advice:
      'Keep animal on deep dry straw bedding and turn side every 4 hours if still recumbent. Do not milk completely for first 48 hours (leave 25% milk in udder).',
    followUpDays: 2,
    items: [
      {
        medicineName: 'Inj. Calcium Borogluconate 25% (CBG)',
        genericOrBrand: 'Mifex / Calborol (250 mg/ml)',
        mgPerKg: 250,
        concentrationMgPerUnit: 250,
        unit: 'ml',
        maxSingleDoseUnits: 450,
        route: '2/3 Very Slow IV + 1/3 SC',
        frequency: 'Single infusion',
        duration: '1 day',
        instructions: 'Warm bottle to body temp; auscultate heart continuously during IV.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Oral Ionic Calcium Gel',
        genericOrBrand: 'Cal-Gel / Anical Gel (300 ml)',
        fixedDose: '300 ml bottle',
        route: 'PO (Drench carefully)',
        frequency: 'At 6 hrs & 18 hrs post-standing',
        duration: '2 doses',
        instructions: 'Give only once swallowing reflex is fully restored.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Inj. Sodium Acid Phosphate (Tonophosphan)',
        genericOrBrand: 'Tonophosphan / Urimin',
        fixedDose: '15 ml',
        route: 'Deep IM',
        frequency: 'OD (q24h)',
        duration: '2 days',
        instructions: 'Corrects concurrent hypophosphataemia.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Inj. Vitamin B-Complex + Liver Extract',
        genericOrBrand: 'Belamyl / Tribivet',
        mgPerKg: 0.25,
        concentrationMgPerUnit: 10,
        unit: 'ml',
        maxSingleDoseUnits: 15,
        route: 'Deep IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Nervine and metabolic recovery support.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_cattle_hemoprotozoa',
    name: 'Tick Fever / Theileriosis & Babesiosis',
    category: 'Parasitic / Hemoprotozoa',
    species: ['Cattle', 'Buffalo'],
    defaultWeightKg: 380,
    symptomsSummary: 'High persistent fever (105–106°F), enlarged prescapular lymph nodes, pale/icteric mucosa, heavy tick load.',
    diagnosis: 'Hemoprotozoan Infection (Theileriosis / Babesiosis)',
    advice:
      'Apply Deltamethrin / Flumethrin pour-on for tick control once fever subsides. Offer green succulent fodder, jaggery water, and keep animal in shade.',
    followUpDays: 3,
    items: [
      {
        medicineName: 'Inj. Buparvaquone (50 mg/ml)',
        genericOrBrand: 'Butalex / Zubion',
        mgPerKg: 2.5,
        concentrationMgPerUnit: 50,
        unit: 'ml',
        maxSingleDoseUnits: 25,
        route: 'Deep IM (Neck muscle only)',
        frequency: 'Single dose (Repeat 48–72h if severe)',
        duration: '1 day',
        instructions: 'Max 10 ml per IM site. Confirm Babesia vs Theileria on blood smear.',
        withdrawalNote: 'Milk: 2d · Meat: 42d',
      },
      {
        medicineName: 'Inj. Oxytetracycline LA 20%',
        genericOrBrand: 'Terramycin LA / Vetox LA (200 mg/ml)',
        mgPerKg: 20,
        concentrationMgPerUnit: 200,
        unit: 'ml',
        maxSingleDoseUnits: 45,
        route: 'Deep IM (Split sites)',
        frequency: 'q48h',
        duration: '2 doses',
        instructions: 'Controls Anaplasma co-infection and secondary bacterial sepsis.',
        withdrawalNote: 'Milk: 7d · Meat: 28d',
      },
      {
        medicineName: 'Inj. Meloxicam (5 mg/ml)',
        genericOrBrand: 'Melonex / Melovet',
        mgPerKg: 0.5,
        concentrationMgPerUnit: 5,
        unit: 'ml',
        maxSingleDoseUnits: 40,
        route: 'IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Antipyretic and pain relief.',
        withdrawalNote: 'Milk: 5d · Meat: 15d',
      },
      {
        medicineName: 'Oral Hematinic (Iron + Cobalt + Copper + B12) Syrup',
        genericOrBrand: 'Sharkoferrol Vet / Feritas / Rbc-Tone',
        fixedDose: '50 ml orally',
        route: 'PO (Oral)',
        frequency: 'OD (q24h)',
        duration: '15 days',
        instructions: 'Restores hemoglobin & PCV after hemolysis.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_cattle_respiratory',
    name: 'Bovine Respiratory / HS & Pyrexia',
    category: 'Respiratory',
    species: ['Cattle', 'Buffalo'],
    defaultWeightKg: 350,
    symptomsSummary: 'High fever, nasal discharge, labored breathing, throat swelling / brisket edema, anorexia.',
    diagnosis: 'Acute Bovine Respiratory Disease / Suspected Haemorrhagic Septicaemia',
    advice:
      'Isolate affected animal immediately. Ensure ventilated draft-free shed, clean drinking water, and vaccinate healthy in-contact herd after outbreak subsides.',
    followUpDays: 3,
    items: [
      {
        medicineName: 'Inj. Enrofloxacin 10%',
        genericOrBrand: 'Baytril / Enrocin / Fortivir (100 mg/ml)',
        mgPerKg: 5,
        concentrationMgPerUnit: 100,
        unit: 'ml',
        maxSingleDoseUnits: 30,
        route: 'Deep IM / Slow IV',
        frequency: 'OD (q24h)',
        duration: '5 days',
        instructions: 'Complete full 5-day course even if fever drops on Day 2.',
        withdrawalNote: 'Milk: 4d · Meat: 14d',
      },
      {
        medicineName: 'Inj. Flunixin Meglumine (50 mg/ml)',
        genericOrBrand: 'Megludyne / Banamine',
        mgPerKg: 2.2,
        concentrationMgPerUnit: 50,
        unit: 'ml',
        maxSingleDoseUnits: 20,
        route: 'Slow IV / Deep IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Reduces endotoxemia and pulmonary inflammation.',
        withdrawalNote: 'Milk: 36h · Meat: 4d',
      },
      {
        medicineName: 'Inj. Chlorpheniramine Maleate (CPM 10 mg/ml)',
        genericOrBrand: 'Anistamin / Avil Vet',
        mgPerKg: 0.4,
        concentrationMgPerUnit: 10,
        unit: 'ml',
        maxSingleDoseUnits: 15,
        route: 'IM',
        frequency: 'OD–BID',
        duration: '3 days',
        instructions: 'Reduces histamine-mediated bronchial edema.',
        withdrawalNote: 'Milk: 1d · Meat: 3d',
      },
    ],
  },
  {
    id: 'tpl_cattle_indigestion',
    name: 'Ruminal Indigestion / Anorexia & Bloat',
    category: 'GI & Digestive',
    species: ['Cattle', 'Buffalo'],
    defaultWeightKg: 400,
    symptomsSummary: 'Off-feed, reduced rumination, sluggish rumen motility, mild tympany, drop in milk yield.',
    diagnosis: 'Simple Ruminal Indigestion / Mild Acidosis',
    advice:
      'Withhold grain/concentrate for 24 hours; feed dry hay/straw and clean water. Gradually reintroduce balanced concentrate after normal cud chewing resumes.',
    followUpDays: 3,
    items: [
      {
        medicineName: 'Rumenotoric + Probiotic Bolus',
        genericOrBrand: 'Ecotas / Rumen-FS / Floraboost Bolus',
        fixedDose: '2 boluses',
        route: 'PO (Oral)',
        frequency: 'BID (q12h)',
        duration: '4 days',
        instructions: 'Restores ruminal microflora and appetite.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Sodium Bicarbonate + Magnesium Hydroxide Powder',
        genericOrBrand: 'Buffzone / Rumbion Buffer Powder',
        fixedDose: '50 g in 500 ml water',
        route: 'PO (Drench)',
        frequency: 'BID (q12h)',
        duration: '3 days',
        instructions: 'Neutralizes ruminal lactic acid and eases mild tympany.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Inj. Vitamin B-Complex + Liver Extract',
        genericOrBrand: 'Belamyl / Conciplex',
        mgPerKg: 0.25,
        concentrationMgPerUnit: 10,
        unit: 'ml',
        maxSingleDoseUnits: 15,
        route: 'Deep IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Stimulates hepatic metabolism and appetite.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_small_ruminant_ppr',
    name: 'Goat & Sheep Pneumonia / PPR Supportive',
    category: 'Respiratory',
    species: ['Goat', 'Sheep'],
    defaultWeightKg: 28,
    symptomsSummary: 'Fever (104.5°F), mucopurulent oculonasal discharge, coughing, mouth lesions, watery diarrhoea.',
    diagnosis: 'Caprine/Ovine Pneumonia (Suspected PPR / Pasteurellosis)',
    advice:
      'Isolate affected animals immediately from flock. Wipe eye/nose crusting with warm boric lotion, provide oral electrolytes, and vaccinate healthy flock.',
    followUpDays: 3,
    items: [
      {
        medicineName: 'Inj. Enrofloxacin 10%',
        genericOrBrand: 'Baytril / Enrocin (100 mg/ml)',
        mgPerKg: 5,
        concentrationMgPerUnit: 100,
        unit: 'ml',
        maxSingleDoseUnits: 4,
        route: 'IM',
        frequency: 'OD (q24h)',
        duration: '5 days',
        instructions: 'Controls secondary bacterial bronchopneumonia.',
        withdrawalNote: 'Milk: 4d · Meat: 14d',
      },
      {
        medicineName: 'Inj. Meloxicam (5 mg/ml)',
        genericOrBrand: 'Melonex / Melovet',
        mgPerKg: 0.5,
        concentrationMgPerUnit: 5,
        unit: 'ml',
        maxSingleDoseUnits: 5,
        route: 'IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Antipyretic and comfort support.',
        withdrawalNote: 'Milk: 5d · Meat: 15d',
      },
      {
        medicineName: 'Inj. Chlorpheniramine Maleate (CPM 10 mg/ml)',
        genericOrBrand: 'Anistamin / Avil Vet',
        mgPerKg: 0.5,
        concentrationMgPerUnit: 10,
        unit: 'ml',
        maxSingleDoseUnits: 3,
        route: 'IM',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Reduces nasal congestion and respiratory distress.',
        withdrawalNote: 'Milk: 1d · Meat: 3d',
      },
      {
        medicineName: 'Oral Rehydration Electrolytes + Dextrose',
        genericOrBrand: 'Electral Vet / Enerlyte',
        fixedDose: '200 ml freshly mixed',
        route: 'PO (Oral)',
        frequency: 'TID (q8h)',
        duration: '5 days',
        instructions: 'Prevents dehydration from diarrhoea and fever.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_small_ruminant_deworm',
    name: 'Sheep & Goat Deworming + Ectoparasite',
    category: 'Preventive / Deworming',
    species: ['Goat', 'Sheep'],
    defaultWeightKg: 30,
    symptomsSummary: 'Bottle jaw, pale conjunctiva (FAMACHA 4–5), rough coat, poor weight gain, tick/mange irritation.',
    diagnosis: 'Gastrointestinal Helminthiasis (Haemonchosis) & Ectoparasitism',
    advice:
      'Drench early morning on light stomach. Avoid Albendazole in first 45 days of pregnancy (substitute Fenbendazole). Rotate pasture and repeat deworming in 90 days.',
    followUpDays: 14,
    items: [
      {
        medicineName: 'Albendazole Oral Suspension 2.5%',
        genericOrBrand: 'Albomar / Valbazen (25 mg/ml)',
        mgPerKg: 7.5,
        concentrationMgPerUnit: 25,
        unit: 'ml',
        maxSingleDoseUnits: 25,
        route: 'PO (Oral Drench)',
        frequency: 'Single dose',
        duration: '1 day',
        instructions: 'Avoid during first 45 days of pregnancy.',
        withdrawalNote: 'Milk: 3d · Meat: 14d',
      },
      {
        medicineName: 'Inj. Ivermectin 1%',
        genericOrBrand: 'Neomec / Hitek (10 mg/ml)',
        mgPerKg: 0.2,
        concentrationMgPerUnit: 10,
        unit: 'ml',
        maxSingleDoseUnits: 2,
        route: 'SC only (Subcutaneous)',
        frequency: 'Single dose (Repeat 14d if mange)',
        duration: '1 day',
        instructions: 'Strictly subcutaneous behind shoulder.',
        withdrawalNote: 'Milk: 28d · Meat: 35d',
      },
      {
        medicineName: 'Liver Tonic + Chelated Mineral Syrup',
        genericOrBrand: 'Liv-52 Vet / Sharkoferrol',
        fixedDose: '15 ml orally',
        route: 'PO (Oral)',
        frequency: 'OD (q24h)',
        duration: '10 days',
        instructions: 'Supports red blood cell regeneration and weight gain.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_dog_parvo_ge',
    name: 'Canine Parvovirus / Acute Gastroenteritis',
    category: 'GI & Digestive',
    species: ['Dog'],
    defaultWeightKg: 12,
    symptomsSummary: 'Persistent vomiting, foul-smelling bloody diarrhoea, lethargy, dehydration, fever or hypothermia.',
    diagnosis: 'Acute Hemorrhagic Gastroenteritis / Suspected Canine Parvovirus',
    advice:
      'Nil Per Os (NPO — withhold food & water orally) until vomiting stops for 12–24 hrs; maintain IV Ringer Lactate + DNS fluid therapy. Disinfect kennel with 1:30 bleach solution.',
    followUpDays: 2,
    items: [
      {
        medicineName: 'Inj. Ceftriaxone + Tazobactam',
        genericOrBrand: 'Intacef Tazo / Monocef-SB (250 mg/ml)',
        mgPerKg: 25,
        concentrationMgPerUnit: 250,
        unit: 'ml',
        route: 'Slow IV / IM',
        frequency: 'OD–BID',
        duration: '5 days',
        instructions: 'Broad-spectrum coverage against enteric Gram-negative sepsis.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Inj. Ondansetron (2 mg/ml)',
        genericOrBrand: 'Emeset / Ondem',
        mgPerKg: 0.5,
        concentrationMgPerUnit: 2,
        unit: 'ml',
        maxSingleDoseUnits: 4,
        route: 'Slow IV / IM',
        frequency: 'BID (q12h)',
        duration: '3 days',
        instructions: 'Controls severe vomiting; switch to oral once emesis resolves.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Inj. Pantoprazole (40 mg reconstituted)',
        genericOrBrand: 'Pantocid IV / Pan-40',
        mgPerKg: 1,
        concentrationMgPerUnit: 4,
        unit: 'ml',
        maxSingleDoseUnits: 10,
        route: 'Slow IV',
        frequency: 'OD (q24h)',
        duration: '3 days',
        instructions: 'Gastric mucosal protection against erosive gastritis.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'IV Fluid: Ringer Lactate + DNS (50–60 ml/kg/day)',
        genericOrBrand: 'RL / DNS 500 ml IV Infusion',
        fixedDose: '50–60 ml/kg/day + ongoing losses',
        route: 'IV Infusion',
        frequency: 'Divided BID slow drip',
        duration: '3–5 days',
        instructions: 'Add B-Complex to drip; monitor hydration, CRT & urine output.',
        withdrawalNote: 'N/A (Companion)',
      },
    ],
  },
  {
    id: 'tpl_dog_tick_fever',
    name: 'Canine Tick Fever (Ehrlichiosis)',
    category: 'Parasitic / Hemoprotozoa',
    species: ['Dog'],
    defaultWeightKg: 20,
    symptomsSummary: 'High fever, epistaxis/petechiae, swollen lymph nodes, lethargy, thrombocytopenia, history of ticks.',
    diagnosis: 'Canine Monocytic Ehrlichiosis (Tick Fever)',
    advice:
      'Give Doxycycline strictly WITH food followed by water. Apply Fipronil / Afoxolaner tick preventive. Repeat CBC & platelet count after 14 days.',
    followUpDays: 14,
    items: [
      {
        medicineName: 'Tab. Doxycycline 100 mg',
        genericOrBrand: 'Doxypet / Doxy-1 / VibraVet',
        mgPerKg: 10,
        concentrationMgPerUnit: 100,
        unit: 'tab',
        maxSingleDoseUnits: 4,
        route: 'PO (With meal)',
        frequency: 'OD (q24h)',
        duration: '21 days',
        instructions: 'Complete full 21–28 day course; avoid milk/calcium within 2 hrs.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Platelet & Hematinic Syrup (Papaya Leaf + Iron + B12)',
        genericOrBrand: 'Platigro / Thrombup / Hemobest Pet',
        fixedDose: '5–10 ml orally',
        route: 'PO (Oral)',
        frequency: 'BID (q12h)',
        duration: '15 days',
        instructions: 'Supports platelet and hemoglobin recovery.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Liver Protectant Syrup (Silymarin + L-Ornithine)',
        genericOrBrand: 'Hepamust / Liv-52 Pet / Samylin',
        fixedDose: '5 ml orally',
        route: 'PO (Oral)',
        frequency: 'BID (q12h)',
        duration: '21 days',
        instructions: 'Protects liver during prolonged Doxycycline therapy.',
        withdrawalNote: 'N/A (Companion)',
      },
    ],
  },
  {
    id: 'tpl_dog_pyoderma',
    name: 'Canine Bacterial Pyoderma / Dermatitis',
    category: 'Dermatology / Wound',
    species: ['Dog'],
    defaultWeightKg: 18,
    symptomsSummary: 'Itching, pustules, hair loss patches, redness, crusts, foul skin odor.',
    diagnosis: 'Superficial Bacterial Pyoderma / Allergic Dermatitis',
    advice:
      'Use Elizabethan collar to prevent licking/scratching. Bathe twice weekly with Chlorhexidine + Miconazole shampoo (10 min contact time). Check for flea/tick allergy.',
    followUpDays: 10,
    items: [
      {
        medicineName: 'Tab. Cephalexin / Amoxicillin-Clavulanate 300 mg',
        genericOrBrand: 'Lixen 300 / Clavamox / Moxikind-CV Pet',
        mgPerKg: 20,
        concentrationMgPerUnit: 300,
        unit: 'tab',
        maxSingleDoseUnits: 3,
        route: 'PO (After food)',
        frequency: 'BID (q12h)',
        duration: '14 days',
        instructions: 'Continue 7 days beyond clinical resolution of skin lesions.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Chlorhexidine 2% + Miconazole 2% Medicated Shampoo',
        genericOrBrand: 'Micodin / Ketochlor / Sebolytic',
        fixedDose: 'Lather & leave 10 min before rinse',
        route: 'Topical Bath',
        frequency: 'Twice weekly',
        duration: '3 weeks',
        instructions: 'Dry coat thoroughly after bath; avoid eyes and inner ears.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Omega-3 & Omega-6 Coat Supplement Syrup',
        genericOrBrand: 'Nutricoat Advance / Velcoat',
        fixedDose: '5 ml mixed in food',
        route: 'PO (Oral)',
        frequency: 'OD (q24h)',
        duration: '30 days',
        instructions: 'Repairs skin barrier and reduces pruritus.',
        withdrawalNote: 'N/A (Companion)',
      },
    ],
  },
  {
    id: 'tpl_cat_uri',
    name: 'Feline Upper Respiratory Infection (URI)',
    category: 'Respiratory',
    species: ['Cat'],
    defaultWeightKg: 3.8,
    symptomsSummary: 'Sneezing, watery/purulent nasal & eye discharge, conjunctivitis, reduced appetite, mild fever.',
    diagnosis: 'Feline Upper Respiratory Tract Complex (FHV-1 / Calicivirus + Secondary Bacteria)',
    advice:
      'Gently clean nasal/ocular discharge with warm saline. Offer warmed aromatic wet food to stimulate appetite. NEVER give Paracetamol or Ibuprofen to cats.',
    followUpDays: 5,
    items: [
      {
        medicineName: 'Tab. Doxycycline 100 mg (or Suspension)',
        genericOrBrand: 'Doxypet / VibraVet',
        mgPerKg: 10,
        concentrationMgPerUnit: 100,
        unit: 'tab',
        maxSingleDoseUnits: 0.5,
        route: 'PO (Follow with 3–5 ml water)',
        frequency: 'OD (q24h)',
        duration: '10 days',
        instructions: 'CRITICAL: Follow tablet with water/food bolus to prevent esophageal stricture.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'Tobramycin / Moxifloxacin Ophthalmic Eye Drops',
        genericOrBrand: 'Tobrex / Vigamox Eye Drops',
        fixedDose: '1 drop in each affected eye',
        route: 'Ophthalmic (Topical)',
        frequency: 'TID (q8h)',
        duration: '7 days',
        instructions: 'Wipe ocular crusting cleanly before instilling drops.',
        withdrawalNote: 'N/A (Companion)',
      },
      {
        medicineName: 'L-Lysine + Multivitamin Feline Gel / Drops',
        genericOrBrand: 'Feli-Lysine / Zipvit Drops',
        fixedDose: '250 mg (or 1 ml)',
        route: 'PO (Oral)',
        frequency: 'BID (q12h)',
        duration: '14 days',
        instructions: 'Immune support for feline herpesvirus recovery.',
        withdrawalNote: 'N/A (Companion)',
      },
    ],
  },
  {
    id: 'tpl_poultry_crd',
    name: 'Poultry Flock CRD / Mycoplasmosis Water Rx',
    category: 'Respiratory',
    species: ['Poultry Flock'],
    defaultWeightKg: 100,
    symptomsSummary: 'Rales/snicking, foamy eyes, nasal discharge, reduced feed intake, drop in weight/egg production.',
    diagnosis: 'Chronic Respiratory Disease (CRD — Mycoplasma gallisepticum + E. coli)',
    advice:
      'Improve poultry house ventilation, reduce ammonia buildup in litter, sanitize water lines, and keep night brooder temperature steady.',
    followUpDays: 5,
    items: [
      {
        medicineName: 'Enrofloxacin 10% Oral Liquid (Water Medication)',
        genericOrBrand: 'Enrocin Oral / Baytril 10% Oral (100 mg/ml)',
        mgPerKg: 10,
        concentrationMgPerUnit: 100,
        unit: 'ml',
        route: 'PO (In drinking water)',
        frequency: 'Continuous fresh water daily',
        duration: '5 days',
        instructions: 'Mix calculated daily dose in 6–8 hr drinking water volume for total flock weight.',
        withdrawalNote: 'Meat: 10d · Eggs: Not for layers in lay',
      },
      {
        medicineName: 'Bromhexine + Menthol Respiratory Expectorant',
        genericOrBrand: 'Respi-Care / Ventri-Plus Liquid',
        fixedDose: '1 ml per 2 litres drinking water',
        route: 'PO (In drinking water)',
        frequency: 'OD (Evening water)',
        duration: '5 days',
        instructions: 'Clears tracheal mucus and eases breathing.',
        withdrawalNote: 'None',
      },
      {
        medicineName: 'Vitamin A, D3, E, C + Electrolytes',
        genericOrBrand: 'Vimeral / Stressvel',
        fixedDose: '5–10 ml per 100 birds',
        route: 'PO (In drinking water)',
        frequency: 'OD (Morning water)',
        duration: '5 days',
        instructions: 'Reduces respiratory stress and restores flock intake.',
        withdrawalNote: 'None',
      },
    ],
  },
  {
    id: 'tpl_horse_colic',
    name: 'Equine Acute Spasmodic Colic Analgesia',
    category: 'GI & Digestive',
    species: ['Horse'],
    defaultWeightKg: 420,
    symptomsSummary: 'Pawing ground, flank watching, repeated lying down/rolling, elevated pulse, hypermotile gut.',
    diagnosis: 'Acute Spasmodic / Gas Colic (Monitor closely for surgical signs)',
    advice:
      'Withhold grain and hay until gut sounds normalize and manure passes. Walk gently for 15–20 min if comfortable. Refer immediately if pain recurs or HR > 60 bpm.',
    followUpDays: 1,
    items: [
      {
        medicineName: 'Inj. Flunixin Meglumine (50 mg/ml)',
        genericOrBrand: 'Banamine / Megludyne',
        mgPerKg: 1.1,
        concentrationMgPerUnit: 50,
        unit: 'ml',
        maxSingleDoseUnits: 12,
        route: 'Slow IV ONLY',
        frequency: 'Single dose (Reassess in 6–8 hrs)',
        duration: '1 day',
        instructions: 'Do not mask surgical strangulating colic; reassess HR and reflux.',
        withdrawalNote: 'N/A (Non-food equine)',
      },
      {
        medicineName: 'Inj. Hyoscine Butylbromide (Buscopan Vet)',
        genericOrBrand: 'Buscopan Compositum',
        mgPerKg: 0.3,
        concentrationMgPerUnit: 20,
        unit: 'ml',
        maxSingleDoseUnits: 10,
        route: 'Slow IV',
        frequency: 'Single dose',
        duration: '1 day',
        instructions: 'Rapid antispasmodic relief; note temporary tachycardia for 20 min.',
        withdrawalNote: 'N/A',
      },
      {
        medicineName: 'Liquid Paraffin + Oral Electrolytes (via NG Tube)',
        genericOrBrand: 'Mineral Oil / Equi-Lyte',
        fixedDose: '2–3 Litres + warm water via nasogastric tube',
        route: 'Nasogastric Intubation',
        frequency: 'Single administration (if no reflux)',
        duration: '1 day',
        instructions: 'Verify zero gastric reflux before pumping mineral oil.',
        withdrawalNote: 'N/A',
      },
    ],
  },
];

// =========================================================================
// Shop-Scoped Custom Clinic Dosage Templates (localStorage)
// =========================================================================
function customTplStorageKey(shopId: string): string {
  return `sk_vet_custom_rx_templates_${shopId}`;
}

export function loadCustomRxTemplates(shopId: string): VetDosageTemplate[] {
  if (typeof window === 'undefined' || !shopId) return [];
  try {
    const raw = localStorage.getItem(customTplStorageKey(shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t) => t && typeof t.id === 'string' && Array.isArray(t.items));
  } catch {
    return [];
  }
}

export function saveCustomRxTemplate(shopId: string, template: VetDosageTemplate): VetDosageTemplate[] {
  const existing = loadCustomRxTemplates(shopId);
  const next = [template, ...existing.filter((t) => t.id !== template.id)].slice(0, 30);
  try {
    localStorage.setItem(customTplStorageKey(shopId), JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export function deleteCustomRxTemplate(shopId: string, templateId: string): VetDosageTemplate[] {
  const existing = loadCustomRxTemplates(shopId);
  const next = existing.filter((t) => t.id !== templateId);
  try {
    localStorage.setItem(customTplStorageKey(shopId), JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

// =========================================================================
// WhatsApp Digital Prescription Summary Builder
// =========================================================================
export function buildDigitalRxWhatsAppText(
  rx: Pick<
    VetPrescription,
    | 'rxCode'
    | 'prescriptionDate'
    | 'patientName'
    | 'species'
    | 'breed'
    | 'weightKg'
    | 'ownerName'
    | 'doctorName'
    | 'doctorQualification'
    | 'diagnosis'
    | 'items'
    | 'advice'
    | 'followUpDate'
  >,
  shop: Shop
): string {
  const lines: string[] = [
    `*${shop.shopName}*`,
    `${shop.address}${shop.pinCode ? ` - ${shop.pinCode}` : ''}`,
    `Ph: ${shop.mobile}`,
    `--------------------------------`,
    `*DIGITAL VETERINARY PRESCRIPTION (Rx)*`,
    `Rx No: ${rx.rxCode} | Date: ${rx.prescriptionDate}`,
    `Patient: ${rx.patientName} (${rx.species}${rx.breed ? ` · ${rx.breed}` : ''}${rx.weightKg > 0 ? ` · ${rx.weightKg} kg` : ''})`,
    `Owner: ${rx.ownerName}`,
    `Doctor: ${rx.doctorName}${rx.doctorQualification ? ` (${rx.doctorQualification})` : ''}`,
  ];

  if (rx.diagnosis.trim()) {
    lines.push(`*Diagnosis:* ${rx.diagnosis.trim()}`);
  }

  lines.push(``, `*Rx — Prescribed Medicines:*`);
  rx.items.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. *${item.medicineName}*${item.genericOrBrand ? ` (${item.genericOrBrand})` : ''}`
    );
    lines.push(`   Dose: ${item.dosage} | Route: ${item.route} | ${item.frequency} x ${item.duration}`);
    if (item.instructions.trim()) {
      lines.push(`   Note: ${item.instructions.trim()}`);
    }
    if (item.withdrawalNote.trim() && item.withdrawalNote.toLowerCase() !== 'none' && !item.withdrawalNote.startsWith('N/A')) {
      lines.push(`   Withdrawal: ${item.withdrawalNote.trim()}`);
    }
  });

  if (rx.advice.trim()) {
    lines.push(``, `*Clinical Advice:* ${rx.advice.trim()}`);
  }
  if (rx.followUpDate.trim()) {
    lines.push(`*Follow-Up Date:* ${rx.followUpDate.trim()}`);
  }

  return lines.join('\n');
}

export function buildDigitalRxWhatsAppUrl(
  rx: Parameters<typeof buildDigitalRxWhatsAppText>[0] & { ownerMobile: string },
  shop: Shop
): string {
  const text = buildDigitalRxWhatsAppText(rx, shop);
  const digits = (rx.ownerMobile || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  return phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
