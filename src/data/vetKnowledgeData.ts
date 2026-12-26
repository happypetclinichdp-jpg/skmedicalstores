export type KnowledgeSpecies =
  | 'Cattle & Buffalo'
  | 'Sheep & Goat'
  | 'Poultry'
  | 'Dogs & Cats';

export type KnowledgeSeverity = 'Emergency' | 'Urgent' | 'Standard' | 'Preventive';

export interface DrugDosageEntry {
  drugName: string;
  doseText: string;
  mgPerKgMin?: number;
  mgPerKgMax?: number;
  defaultConcMgPerMl?: number;
  route: string;
  frequency: string;
  duration: string;
  notes?: string;
}

export interface VetKnowledgeGuide {
  id: string;
  title: string;
  species: KnowledgeSpecies;
  category: string;
  severity: KnowledgeSeverity;
  defaultWeightKg: number;
  summary: string;
  clinicalSigns: string[];
  dosages: DrugDosageEntry[];
  treatmentProtocol: string[];
  withdrawalPeriod: string;
  precautions: string;
  keywords: string[];
}

export const BUILTIN_VET_GUIDES: VetKnowledgeGuide[] = [
  {
    id: 'cattle-clinical-mastitis',
    title: 'Clinical Mastitis (Acute / Subacute)',
    species: 'Cattle & Buffalo',
    category: 'Udder & Dairy Health',
    severity: 'Urgent',
    defaultWeightKg: 450,
    summary:
      'Bacterial inflammation of mammary gland causing swollen/hot quarter, milk clots or watery discharge, and sudden drop in milk yield.',
    clinicalSigns: [
      'Swollen, painful, warm affected quarter; milk shows flakes, clots, blood, or serum-like fluid',
      'Reduced feed intake, mild to high fever (103–105°F) in acute coliform/Staph mastitis',
      'Positive California Mastitis Test (CMT) score +2 to +3',
    ],
    dosages: [
      {
        drugName: 'Ceftriaxone + Tazobactam',
        doseText: '5–10 mg/kg body weight',
        mgPerKgMin: 5,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 150,
        route: 'IV or Deep IM',
        frequency: 'Once daily (SID)',
        duration: '3–5 days',
        notes: 'Broad-spectrum beta-lactamase resistant coverage for Gram-positive & Gram-negative mastitis',
      },
      {
        drugName: 'Meloxicam',
        doseText: '0.5 mg/kg body weight',
        mgPerKgMin: 0.5,
        mgPerKgMax: 0.5,
        defaultConcMgPerMl: 5,
        route: 'IM or SC',
        frequency: 'Once daily (SID)',
        duration: '2–3 days',
        notes: 'Reduces udder edema, pain, and endotoxemia',
      },
      {
        drugName: 'Intramammary Antibiotic Tube (Cefoperazone / Amoxycillin-Cloxacillin)',
        doseText: '1 tube per affected quarter after complete stripping',
        route: 'Intramammary',
        frequency: 'BID or per label (12–24 hr)',
        duration: '3–5 infusions',
      },
    ],
    treatmentProtocol: [
      'Strip affected quarter completely 3–4 times daily into a strip cup; discard abnormal milk safely.',
      'Clean teat orifice with 70% alcohol swab before infusing intramammary tube; massage upward gently.',
      'Administer systemic broad-spectrum antibiotic + NSAID (Meloxicam) for acute or febrile cases.',
      'Supplement oral trisodium citrate (30 g daily for 5 days) and Vitamin E + Selenium to restore udder pH and epithelial healing.',
      'Apply cold water compress initially for hot swollen udder; maintain clean dry bedding and post-milking iodine teat dip.',
    ],
    withdrawalPeriod: 'Milk: 72–96 hours after last dose (verify product label). Meat: 14–28 days.',
    precautions:
      'Collect a pre-treatment milk sample for culture/sensitivity in recurrent mastitis. Avoid corticosteroids in late-pregnant animals.',
    keywords: ['mastitis', 'udder', 'clots', 'ceftriaxone', 'meloxicam', 'dairy', 'milk'],
  },
  {
    id: 'cattle-milk-fever',
    title: 'Milk Fever (Parturient Paresis / Hypocalcemia)',
    species: 'Cattle & Buffalo',
    category: 'Metabolic Emergency',
    severity: 'Emergency',
    defaultWeightKg: 480,
    summary:
      'Acute periparturient hypocalcemia occurring within 24–72 hours of calving in high-yielding cows and buffaloes.',
    clinicalSigns: [
      'Stage 1: Stiffness, ear twitching, shifting weight, mild excitement',
      'Stage 2: Sternal recumbency, classic S-shaped kink in neck, head tucked to flank, cold ears/extremities, subnormal temperature (<100°F), dilated pupils',
      'Stage 3: Lateral recumbency, bloat, weak rapid pulse, coma — fatal without rapid IV calcium',
    ],
    dosages: [
      {
        drugName: 'Calcium Borogluconate 25% (CBG)',
        doseText: '1 mL/kg (typically 350–450 mL per adult cow/buffalo)',
        mgPerKgMin: 20,
        mgPerKgMax: 25,
        defaultConcMgPerMl: 23,
        route: 'Slow IV (2/3 dose) + SC (1/3 dose divided at 2 sites)',
        frequency: 'Single emergency infusion; repeat after 8–12 hr only if relapsed',
        duration: '1 day',
        notes: 'Warm solution to body temperature; infuse slowly over 15–20 minutes while auscultating heart',
      },
      {
        drugName: 'Oral Ionic Calcium Gel (Follow-up once standing & swallowing)',
        doseText: '300 mL bottle orally',
        route: 'PO (only when swallowing reflex is intact)',
        frequency: 'At 12 hr and 24 hr post-IV',
        duration: '1–2 days',
      },
    ],
    treatmentProtocol: [
      'Keep animal propped upright in sternal recumbency using straw bales to prevent ruminal tympany and aspiration.',
      'Warm 450 mL Calcium Borogluconate (or Calcium-Magnesium-Phosphorus-Dextrose combo) to body temperature (~38°C).',
      'Administer 300 mL VERY SLOWLY IV over 15–20 minutes while monitoring heart rate and rhythm continuously.',
      'Give remaining 100–150 mL subcutaneously split over 2–3 clean sites behind the shoulder to sustain blood calcium.',
      'Do not milk out completely for 24–36 hours after recovery; milk only 50% to avoid hypocalcemic relapse.',
    ],
    withdrawalPeriod: 'Milk: 0 hours. Meat: 0 days.',
    precautions:
      'STOP IV infusion immediately if heart rate drops abruptly, becomes irregular, or exceeds 120 bpm. Never drench recumbent animals orally due to aspiration pneumonia risk.',
    keywords: ['milk fever', 'hypocalcemia', 'calving', 'downer', 'calcium', 'cbg', 'recumbent'],
  },
  {
    id: 'cattle-ruminal-bloat',
    title: 'Ruminal Bloat (Frothy & Free-Gas Tympany)',
    species: 'Cattle & Buffalo',
    category: 'GI Emergency',
    severity: 'Emergency',
    defaultWeightKg: 420,
    summary:
      'Rapid distension of the rumen with free gas or stable foam causing respiratory distress and circulatory collapse.',
    clinicalSigns: [
      'Marked distension of left paralumbar fossa ("drum-like" resonance on percussion)',
      'Open-mouth breathing, extended neck, salivation, kicking at abdomen, reluctance to move',
      'Cyanotic mucous membranes and collapse in severe acute bloat',
    ],
    dosages: [
      {
        drugName: 'Simethicone / Poloxalene / Dimethicone Anti-bloat Emulsion',
        doseText: '100 mL adult cattle/buffalo (20–30 mL sheep/goat)',
        route: 'PO or Intraruminal via stomach tube',
        frequency: 'Single dose; repeat after 4–6 hr if required',
        duration: '1 day',
      },
      {
        drugName: 'Mineral Oil / Edible Vegetable Oil (Alternative defoamer)',
        doseText: '250–500 mL adult cattle',
        route: 'Intraruminal via tube',
        frequency: 'Single dose',
        duration: '1 day',
      },
    ],
    treatmentProtocol: [
      'Assess respiratory distress immediately. Pass a wide-bore stomach tube first to check for free gas vs frothy bloat.',
      'Elevate front legs on a slope and place a smooth wooden gag across mouth to encourage salivation and eructation.',
      'For frothy bloat, administer anti-bloat surfactant (Simethicone/Poloxalene) via stomach tube or intraruminal injection.',
      'In life-threatening respiratory collapse where tube fails, perform emergency trocar & cannula puncture at the center of the left paralumbar fossa.',
      'Follow recovery with oral rumenotoric powder, probiotics, and dry roughage before returning to lush legume pasture.',
    ],
    withdrawalPeriod: 'Milk: 0 hours. Meat: 0 days.',
    precautions:
      'Do not release gas too rapidly during trocarization to avoid splanchnic shock. Rule out esophageal choke before forcing a stomach tube.',
    keywords: ['bloat', 'tympany', 'rumen', 'simethicone', 'frothy', 'gas', 'emergency'],
  },
  {
    id: 'cattle-fmd',
    title: 'Foot & Mouth Disease (FMD) — Supportive Protocol',
    species: 'Cattle & Buffalo',
    category: 'Viral / Infectious',
    severity: 'Urgent',
    defaultWeightKg: 430,
    summary:
      'Highly contagious viral disease causing vesicular lesions in oral cavity, interdigital space, and teats; managed via strict isolation and secondary infection control.',
    clinicalSigns: [
      'High fever (104–106°F), profuse ropy salivation, smacking of lips, anorexia',
      'Painful vesicles/ulcers on tongue, dental pad, gums, interdigital cleft, and teats',
      'Severe lameness, shaking of feet, sharp drop in milk production',
    ],
    dosages: [
      {
        drugName: 'Oxytetracycline LA (200 mg/mL) — Secondary Bacterial Prophylaxis',
        doseText: '20 mg/kg body weight',
        mgPerKgMin: 20,
        mgPerKgMax: 20,
        defaultConcMgPerMl: 200,
        route: 'Deep IM (max 15–20 mL per site)',
        frequency: 'Every 48–72 hours',
        duration: '2 doses',
      },
      {
        drugName: 'Meloxicam + Paracetamol',
        doseText: '0.5 mg/kg Meloxicam',
        mgPerKgMin: 0.5,
        mgPerKgMax: 0.5,
        defaultConcMgPerMl: 5,
        route: 'IM',
        frequency: 'Once daily (SID)',
        duration: '3–5 days',
      },
    ],
    treatmentProtocol: [
      'Isolate affected animals immediately; restrict farm movement and establish 2% sodium carbonate or citric acid footbaths.',
      'Wash mouth lesions gently 2–3 times daily with 1% potassium permanganate (KMnO4) or mild alum/boroglycerine paste.',
      'Wash foot lesions with 2% copper sulfate or KMnO4 solution, dry, and apply zinc oxide + fly-repellent antiseptic spray to prevent maggots.',
      'Administer broad-spectrum antibiotic (Oxytetracycline LA) + NSAID + B-complex to control secondary bacterial infection and pain.',
      'Offer soft gruel (ragi/wheat bran porridge, jaggery water, tender chopped greens) so animals continue eating despite oral ulcers.',
    ],
    withdrawalPeriod: 'Oxytetracycline LA — Milk: 7 days, Meat: 28 days.',
    precautions:
      'Notify local veterinary authorities for outbreak surveillance. Do not vaccinate clinically sick febrile animals; vaccinate healthy in-contact herds per district schedule.',
    keywords: ['fmd', 'foot and mouth', 'salivation', 'vesicles', 'ulcers', 'oxytetracycline', 'lameness'],
  },
  {
    id: 'cattle-hemorrhagic-septicemia',
    title: 'Hemorrhagic Septicemia (HS / Pasteurellosis)',
    species: 'Cattle & Buffalo',
    category: 'Bacterial Emergency',
    severity: 'Emergency',
    defaultWeightKg: 450,
    summary:
      'Peracute, high-mortality Pasteurella multocida septicemia common during monsoon/post-monsoon stress, especially in buffaloes.',
    clinicalSigns: [
      'Sudden high fever (105–107°F), severe depression, profuse nasal discharge and salivation',
      'Hot, painful edematous swelling of throat, brisket, and dewlap',
      'Stertorous ("snoring") respiration and acute dyspnea — rapid progression within 12–24 hours',
    ],
    dosages: [
      {
        drugName: 'Enrofloxacin 10% (100 mg/mL) or Ceftiofur Sodium',
        doseText: '5 mg/kg Enrofloxacin (or 2.2 mg/kg Ceftiofur)',
        mgPerKgMin: 5,
        mgPerKgMax: 5,
        defaultConcMgPerMl: 100,
        route: 'Slow IV (first dose) then Deep IM',
        frequency: 'Once daily (SID)',
        duration: '5 days',
      },
      {
        drugName: 'Flunixin Meglumine',
        doseText: '1.1–2.2 mg/kg body weight',
        mgPerKgMin: 1.1,
        mgPerKgMax: 2.2,
        defaultConcMgPerMl: 50,
        route: 'Slow IV',
        frequency: 'Once daily (SID)',
        duration: '2–3 days',
      },
    ],
    treatmentProtocol: [
      'Treat IMMEDIATELY at the earliest febrile stage — delayed therapy has poor prognosis.',
      'Give first dose of broad-spectrum bactericidal antibiotic (Enrofloxacin, Ceftriaxone, or Oxytetracycline) via slow IV for immediate therapeutic blood levels.',
      'Administer anti-endotoxic NSAID (Flunixin meglumine) and antihistamine (Chlorpheniramine maleate 0.5 mg/kg IM) to reduce throat edema.',
      'Provide IV fluid therapy (Normal Saline / Dextrose Normal Saline) and keep animal in calm shaded shelter to reduce oxygen demand.',
      'Vaccinate healthy animals in the village/herd annually prior to monsoon with Alum-precipitated or Oil-adjuvant HS vaccine.',
    ],
    withdrawalPeriod: 'Enrofloxacin — Milk: 5 days, Meat: 14–28 days (follow regional label).',
    precautions:
      'Avoid stressful handling or forcing dyspneic animals to walk. Disinfect contaminated shed floors and dispose of carcasses safely without opening.',
    keywords: ['hs', 'hemorrhagic septicemia', 'pasteurella', 'throat swelling', 'buffalo', 'enrofloxacin', 'monsoon'],
  },
  {
    id: 'cattle-tick-fever',
    title: 'Bovine Tick Fever (Babesiosis & Theileriosis)',
    species: 'Cattle & Buffalo',
    category: 'Hemoprotozoan',
    severity: 'Urgent',
    defaultWeightKg: 420,
    summary:
      'Tick-borne hemoprotozoan infections causing high fever, anemia, icterus, enlarged prescapular lymph nodes (Theileria), or coffee-colored urine (Babesia).',
    clinicalSigns: [
      'Persistent high fever (105–107°F), pale or icteric mucous membranes, heavy tick infestation',
      'Babesiosis: Red/coffee-colored urine (hemoglobinuria), pipestem diarrhea, severe weakness',
      'Theileriosis: Markedly enlarged prescapular/prefemoral lymph nodes, corneal opacity, lacrimation',
    ],
    dosages: [
      {
        drugName: 'Diminazene Aceturate (for Babesiosis)',
        doseText: '3.5 mg/kg body weight',
        mgPerKgMin: 3.5,
        mgPerKgMax: 3.5,
        defaultConcMgPerMl: 70,
        route: 'Deep IM (split at 2 sites)',
        frequency: 'Single dose',
        duration: '1 day',
      },
      {
        drugName: 'Buparvaquone 50 mg/mL (for Theileriosis)',
        doseText: '2.5 mg/kg body weight',
        mgPerKgMin: 2.5,
        mgPerKgMax: 2.5,
        defaultConcMgPerMl: 50,
        route: 'Deep IM (neck muscles)',
        frequency: 'Single dose; repeat once after 48–72 hr in severe cases',
        duration: '1–2 doses',
      },
      {
        drugName: 'Oxytetracycline LA (Supportive for Theileria/Anaplasma)',
        doseText: '20 mg/kg body weight',
        mgPerKgMin: 20,
        mgPerKgMax: 20,
        defaultConcMgPerMl: 200,
        route: 'Deep IM',
        frequency: 'Every 48 hr',
        duration: '2 doses',
      },
    ],
    treatmentProtocol: [
      'Confirm via thin blood smear / lymph node biopsy smear whenever possible before selecting specific antiprotozoal.',
      'Administer Diminazene aceturate for Babesiosis OR Buparvaquone for confirmed Theileriosis (plus Oxytetracycline LA if Anaplasma co-infection suspected).',
      'Give hematinic support (Iron-Dextran / Vitamin B12 + Liver Extract) and oral rumen/mineral tonics to accelerate RBC regeneration.',
      'Administer antipyretic (Meloxicam/Paracetamol) and IV fluids if dehydrated; consider whole blood transfusion if PCV < 12%.',
      'Treat animal and shed with acaricide spray (Deltamethrin / Amitraz / Flumethrin pour-on) to break tick transmission.',
    ],
    withdrawalPeriod: 'Buparvaquone — Milk: 2 days, Meat: 42 days. Diminazene — Milk: 3 days, Meat: 21 days.',
    precautions:
      'Never overdose Diminazene aceturate (CNS toxicity risk). Avoid stressing severely anemic animals during restraint.',
    keywords: ['babesia', 'theileria', 'tick fever', 'red urine', 'buparvaquone', 'diminazene', 'anemia'],
  },
  {
    id: 'sheep-goat-ppr',
    title: 'PPR (Peste des Petits Ruminants / Goat Plague)',
    species: 'Sheep & Goat',
    category: 'Viral / Infectious',
    severity: 'Emergency',
    defaultWeightKg: 30,
    summary:
      'Highly contagious morbillivirus disease of goats and sheep causing fever, necrotizing stomatitis, oculonasal discharge, pneumonia, and profuse diarrhea.',
    clinicalSigns: [
      'High fever (104–106°F), serous turning to mucopurulent nasal & ocular discharges crusting eyelids/nostrils',
      'Necrotic erosions on gums, inner lips, and tongue with foul breath',
      'Foul-smelling watery diarrhea, severe dehydration, coughing, and broncho-pneumonia',
    ],
    dosages: [
      {
        drugName: 'Enrofloxacin 10% or Oxytetracycline',
        doseText: '5 mg/kg Enrofloxacin (or 10 mg/kg Oxytetracycline)',
        mgPerKgMin: 5,
        mgPerKgMax: 5,
        defaultConcMgPerMl: 100,
        route: 'IM',
        frequency: 'Once daily (SID)',
        duration: '5 days',
        notes: 'Prevents fatal secondary Mannheimia/Pasteurella pneumonia',
      },
      {
        drugName: 'Meloxicam',
        doseText: '0.5 mg/kg body weight',
        mgPerKgMin: 0.5,
        mgPerKgMax: 0.5,
        defaultConcMgPerMl: 5,
        route: 'IM or SC',
        frequency: 'Once daily (SID)',
        duration: '3 days',
      },
    ],
    treatmentProtocol: [
      'Quarantine sick goats/sheep immediately from the rest of the flock; disinfect pens and feeders.',
      'Rehydrate aggressively with Ringer’s Lactate / DNS IV or frequent oral electrolyte solution (ORS) to combat diarrhea losses.',
      'Administer broad-spectrum systemic antibiotic (Enrofloxacin or Ceftiofur) for 5 days to prevent secondary bacterial pneumonia.',
      'Clean eyes and nostrils daily with warm saline; apply soothing boroglycerine to oral ulcers and give B-complex + Vitamin A.',
      'Vaccinate all healthy sheep and goats > 3 months of age with live attenuated PPR vaccine (provides 3-year immunity).',
    ],
    withdrawalPeriod: 'Milk: 5–7 days. Meat: 14–21 days.',
    precautions:
      'High mortality in unvaccinated flocks; early hydration and antibiotic cover dramatically improve survival. Do not buy/introduce unquarantined market animals.',
    keywords: ['ppr', 'goat plague', 'diarrhea', 'nasal discharge', 'sheep', 'goat', 'stomatitis'],
  },
  {
    id: 'sheep-goat-enterotoxemia',
    title: 'Enterotoxemia (Pulpy Kidney Disease)',
    species: 'Sheep & Goat',
    category: 'Bacterial Emergency',
    severity: 'Emergency',
    defaultWeightKg: 28,
    summary:
      'Acute Clostridium perfringens type D toxemia triggered by sudden grain/lush-fodder overload in fast-growing lambs, kids, and adult goats.',
    clinicalSigns: [
      'Sudden onset watery/bloody diarrhea (especially in goats), severe abdominal pain, vocalization',
      'Neurological signs: opisthotonus (head thrown back), paddling, convulsions, recumbency',
      'Peracute sudden death in the best-conditioned young lambs/kids',
    ],
    dosages: [
      {
        drugName: 'Procaine Penicillin / Amoxicillin',
        doseText: '15–20 mg/kg Amoxicillin',
        mgPerKgMin: 15,
        mgPerKgMax: 20,
        defaultConcMgPerMl: 150,
        route: 'IM',
        frequency: 'Once daily (SID)',
        duration: '3–5 days',
      },
      {
        drugName: 'C. perfringens Type C & D Antitoxin (if available)',
        doseText: '15–20 mL adult goat/sheep (5–10 mL kid/lamb)',
        route: 'SC or Slow IV',
        frequency: 'Single emergency dose; repeat in 12 hr if needed',
        duration: '1 day',
      },
    ],
    treatmentProtocol: [
      'Administer C & D antitoxin immediately if available, alongside systemic Penicillin/Amoxicillin and oral activated charcoal (1–2 g/kg) to bind gut toxins.',
      'Provide aggressive IV Ringer’s Lactate fluids, Flunixin meglumine (1.1 mg/kg IV/IM), and Thiamine (Vitamin B1 10 mg/kg IM/SC) to differentiate/support polioencephalomalacia.',
      'Withdraw concentrate/grain feeds immediately and offer only dry hay once stable.',
      'Implement flock prevention: vaccinate kids/lambs at 6–8 weeks with booster 3–4 weeks later, and annual pre-lambing booster in dams.',
    ],
    withdrawalPeriod: 'Amoxicillin — Milk: 3–4 days, Meat: 14–21 days.',
    precautions:
      'Always transition sheep/goats onto grain or lush green fodder gradually over 10–14 days.',
    keywords: ['enterotoxemia', 'pulpy kidney', 'clostridium', 'grain overload', 'goat', 'lamb', 'convulsions'],
  },
  {
    id: 'sheep-goat-haemonchosis',
    title: 'GI Parasitism & Haemonchosis (Bottle Jaw / Anemia)',
    species: 'Sheep & Goat',
    category: 'Parasitology & Deworming',
    severity: 'Urgent',
    defaultWeightKg: 32,
    summary:
      'Severe blood-sucking abomasal worm (Haemonchus contortus) infestation causing profound anemia, submandibular edema (bottle jaw), and emaciation.',
    clinicalSigns: [
      'Pale/porcelain-white conjunctiva (FAMACHA score 4–5), lethargy, lagging behind flock',
      'Soft painless swelling under lower jaw ("bottle jaw") due to hypoproteinemia',
      'Rough coat, poor weight gain, occasional dark diarrhea',
    ],
    dosages: [
      {
        drugName: 'Closantel Oral Solution (5% / 50 mg/mL) — Targeted Haemonchus',
        doseText: '10 mg/kg body weight',
        mgPerKgMin: 10,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 50,
        route: 'PO',
        frequency: 'Single dose',
        duration: '1 day',
        notes: 'Residual activity up to 4 weeks against H. contortus',
      },
      {
        drugName: 'Ivermectin 1% (10 mg/mL) — Broad Nematode & Ectoparasite',
        doseText: '0.2 mg/kg body weight (0.3 mg/kg in goats if resistance suspected)',
        mgPerKgMin: 0.2,
        mgPerKgMax: 0.3,
        defaultConcMgPerMl: 10,
        route: 'SC or PO',
        frequency: 'Single dose',
        duration: '1 day',
      },
      {
        drugName: 'Albendazole 2.5% Suspension (Non-pregnant animals)',
        doseText: '7.5–10 mg/kg body weight',
        mgPerKgMin: 7.5,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 25,
        route: 'PO',
        frequency: 'Single dose',
        duration: '1 day',
      },
    ],
    treatmentProtocol: [
      'Score conjunctiva with FAMACHA card and weigh animal accurately — underdosing drives anthelmintic resistance (goats metabolize drugs faster than sheep).',
      'Administer an effective narrow/broad-spectrum dewormer (Closantel, Levamisole, or Ivermectin based on local resistance profile).',
      'Provide injectable Iron + Vitamin B12 + Cobalt hematinic and high-protein nutrition for 2–3 weeks to rebuild packed cell volume.',
      'Rotate pastures and practice targeted selective treatment rather than blind monthly drenching.',
    ],
    withdrawalPeriod: 'Closantel — Meat: 28–42 days (do not use in lactating dairy ewes/does). Ivermectin — Meat: 28 days.',
    precautions:
      'AVOID Albendazole during the first 45 days of pregnancy (teratogenic risk). Check fecal egg count reduction 14 days post-treatment if poor response.',
    keywords: ['haemonchus', 'bottle jaw', 'deworming', 'anemia', 'ivermectin', 'closantel', 'albendazole', 'famacha'],
  },
  {
    id: 'sheep-goat-pregnancy-toxemia',
    title: 'Pregnancy Toxemia (Twin Lamb / Ketosis Disease)',
    species: 'Sheep & Goat',
    category: 'Metabolic',
    severity: 'Emergency',
    defaultWeightKg: 45,
    summary:
      'Negative energy balance and ketoacidosis in late-pregnant ewes/does carrying multiple fetuses during the last 4–6 weeks of gestation.',
    clinicalSigns: [
      'Separation from flock, anorexia, apparent blindness ("star gazing"), teeth grinding',
      'Sweet/acetone odor on breath, urine positive for ketones, trembling, sternal recumbency',
      'Progresses rapidly to coma and fetal/maternal death if untreated',
    ],
    dosages: [
      {
        drugName: 'Propylene Glycol (Oral Gluconeogenic Precursor)',
        doseText: '60 mL orally',
        route: 'PO (slowly to avoid aspiration)',
        frequency: 'Twice daily (BID)',
        duration: '3–5 days',
      },
      {
        drugName: 'Dextrose 25% IV (Acute Recumbent / Hypoglycemic Cases)',
        doseText: '100–150 mL diluted in isotonic fluids',
        route: 'Slow IV',
        frequency: 'Every 6–8 hours until eating',
        duration: '1–2 days',
      },
    ],
    treatmentProtocol: [
      'Confirm ketonuria with urine ketone strip and rule out hypocalcemia (often concurrent — give 50 mL Calcium Borogluconate SC/slow IV).',
      'Administer oral Propylene Glycol (60 mL BID) + B-complex vitamins + oral electrolyte/potassium supplementation.',
      'For recumbent cases, give slow IV Dextrose 25% + Ringer’s Lactate and evaluate whether inducing parturition (Dexamethasone 10–16 mg IM if within 7–10 days of due date) or C-section is needed to save the dam.',
      'Improve late-gestation energy nutrition for the remaining pregnant flock immediately.',
    ],
    withdrawalPeriod: 'Propylene Glycol: 0 days.',
    precautions:
      'Do not administer corticosteroids if trying to preserve an immature pregnancy unless dam survival is at immediate risk.',
    keywords: ['pregnancy toxemia', 'ketosis', 'twin lamb', 'propylene glycol', 'recumbent', 'ewe', 'doe'],
  },
  {
    id: 'poultry-ranikhet',
    title: 'Ranikhet / Newcastle Disease (ND) — Flock Management',
    species: 'Poultry',
    category: 'Viral / Biosecurity',
    severity: 'Emergency',
    defaultWeightKg: 2,
    summary:
      'Highly contagious paramyxovirus affecting broilers and layers causing respiratory gasping, greenish watery diarrhea, drop in egg production, and torticollis.',
    clinicalSigns: [
      'Gasping, coughing, tracheal rales, swelling around eyes/head, cyanotic comb',
      'Profuse bright-green watery diarrhea, sudden sharp mortality spike in unvaccinated flocks',
      'CNS signs in survivors: twisted neck (torticollis), wing/leg paralysis, soft-shelled eggs',
    ],
    dosages: [
      {
        drugName: 'Enrofloxacin 10% Oral Liquid (Secondary E. coli Control)',
        doseText: '10 mg/kg body weight (approx. 1 mL per 1–2 L drinking water)',
        mgPerKgMin: 10,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 100,
        route: 'Oral in drinking water',
        frequency: 'Daily medicated water',
        duration: '3–5 days',
      },
      {
        drugName: 'Electrolytes + Vitamin C + Vitamin E-Selenium',
        doseText: '1 g/L drinking water (per product label)',
        route: 'Oral in drinking water',
        frequency: 'Daily',
        duration: '5–7 days',
      },
    ],
    treatmentProtocol: [
      'Enforce strict shed biosecurity immediately: restrict visitors, sanitize footwear/equipment with Virkon or quaternary ammonium disinfectants.',
      'No specific antiviral exists — cull severely paralyzed/moribund birds humanely and dispose by deep burial or incineration.',
      'Provide supportive Vitamin A, D3, E, C + electrolytes in drinking water and broad-spectrum oral antibiotic cover to limit secondary E. coli airsacculitis.',
      'Verify and enforce flock vaccination program: Lasota/F1 at Day 5–7, booster at Day 21–28, and R2B / Killed ND booster for layers.',
    ],
    withdrawalPeriod: 'Enrofloxacin — Meat: 7–10 days (do not use in table-egg layers producing eggs for human consumption).',
    precautions:
      'Report suspected velogenic outbreaks to poultry disease diagnostic laboratory. Avoid vaccinating actively clinical sheds with hot strains.',
    keywords: ['ranikhet', 'newcastle', 'poultry', 'green diarrhea', 'torticollis', 'lasota', 'broiler', 'layer'],
  },
  {
    id: 'poultry-coccidiosis',
    title: 'Avian Coccidiosis (Cecal & Intestinal)',
    species: 'Poultry',
    category: 'Protozoan / GI',
    severity: 'Urgent',
    defaultWeightKg: 1.5,
    summary:
      'Eimeria spp. intestinal infection common in 3–8 week old deep-litter birds causing bloody droppings, huddling, ruffled feathers, and poor FCR.',
    clinicalSigns: [
      'Blood-tinged or mucoid brownish-red droppings on litter',
      'Huddling near heat sources, drooping wings, pale comb/wattles, sudden drop in feed intake',
      'Post-mortem: ballooned ceca filled with clotted blood (E. tenella) or petechiae in mid-intestine',
    ],
    dosages: [
      {
        drugName: 'Amprolium 20% Soluble Powder',
        doseText: '1 g per 1 L drinking water (240 ppm therapeutic level)',
        route: 'Oral in drinking water',
        frequency: 'Continuous medicated water',
        duration: '5–7 days',
        notes: 'Safe in layers and broilers; follow with Vitamin K & A after course',
      },
      {
        drugName: 'Toltrazuril 2.5% Oral Solution (Severe Outbreaks)',
        doseText: '7 mg/kg body weight (1 mL per L water for 48 hr)',
        mgPerKgMin: 7,
        mgPerKgMax: 7,
        defaultConcMgPerMl: 25,
        route: 'Oral in drinking water',
        frequency: 'Continuous for 48 hours',
        duration: '2 days',
      },
    ],
    treatmentProtocol: [
      'Confirm via post-mortem scraping or fecal oocyst check; start anticoccidial therapy immediately in drinking water.',
      'Administer Amprolium (5–7 days) OR Toltrazuril 2.5% (2 days) OR Sulfaquinoxaline (3-2-3 day schedule if indicated).',
      'Supplement Vitamin K3 (to control intestinal hemorrhage) and Vitamin A (for gut mucosal repair) during/after therapy.',
      'Fix leaking drinkers immediately, rake or replace wet caked litter, and reduce stocking density to halt oocyst sporulation.',
    ],
    withdrawalPeriod: 'Toltrazuril — Meat: 16–21 days (avoid in active layers). Amprolium — 0–3 days per label.',
    precautions:
      'Do NOT give high-dose Vitamin B1 (Thiamine) concurrently with Amprolium because Amprolium acts as a thiamine antagonist.',
    keywords: ['coccidiosis', 'bloody droppings', 'amprolium', 'toltrazuril', 'eimeria', 'poultry', 'litter'],
  },
  {
    id: 'poultry-crd',
    title: 'Chronic Respiratory Disease (CRD / Mycoplasmosis)',
    species: 'Poultry',
    category: 'Respiratory',
    severity: 'Standard',
    defaultWeightKg: 2,
    summary:
      'Mycoplasma gallisepticum respiratory infection often complicated by E. coli causing nasal discharge, rales, facial swelling, and reduced weight gain.',
    clinicalSigns: [
      'Coughing, sneezing, tracheal rales (loudest at night), frothy conjunctivitis',
      'Infraorbital sinus swelling, poor uniformity, reduced egg production in layers',
      'Necropsy: cloudy air sacs with cheesy yellow exudate (especially with E. coli)',
    ],
    dosages: [
      {
        drugName: 'Tylosin Tartrate Soluble Powder',
        doseText: '0.5 g per L drinking water (approx. 50–100 mg/kg/day)',
        mgPerKgMin: 50,
        mgPerKgMax: 100,
        defaultConcMgPerMl: 100,
        route: 'Oral in drinking water',
        frequency: 'Daily medicated water',
        duration: '3–5 days',
      },
      {
        drugName: 'Tiamulin Hydrogen Fumarate 45% (Alternative)',
        doseText: '25 mg/kg body weight',
        mgPerKgMin: 25,
        mgPerKgMax: 25,
        defaultConcMgPerMl: 45,
        route: 'Oral in drinking water',
        frequency: 'Daily',
        duration: '3–5 days',
      },
    ],
    treatmentProtocol: [
      'Administer anti-mycoplasma macrolide/pleuromutilin (Tylosin, Tilmicosin, or Tiamulin) for 3–5 days in drinking water.',
      'Add Doxycycline or Colistin/Enrofloxacin ONLY if complicated CRD with severe E. coli pericarditis/perihepatitis is confirmed.',
      'Improve shed ventilation immediately to lower ammonia levels (<20 ppm) and reduce dust.',
      'Support with eucalyptus/menthol respiratory tonic and multivitamins.',
    ],
    withdrawalPeriod: 'Tylosin — Meat: 1–5 days (check label). Tiamulin — Meat: 5–7 days.',
    precautions:
      'CRITICAL: NEVER administer Tiamulin concurrently with ionophore coccidiostats (Monensin, Salinomycin, Narasin) — causes severe fatal toxicity!',
    keywords: ['crd', 'mycoplasma', 'tylosin', 'tiamulin', 'respiratory', 'rales', 'poultry'],
  },
  {
    id: 'dog-parvovirus',
    title: 'Canine Parvovirus Gastroenteritis (CPV)',
    species: 'Dogs & Cats',
    category: 'Viral Emergency',
    severity: 'Emergency',
    defaultWeightKg: 10,
    summary:
      'Life-threatening viral enteritis in unvaccinated puppies causing acute projectile vomiting, foul hemorrhagic diarrhea, severe dehydration, and sepsis.',
    clinicalSigns: [
      'Sudden lethargy, anorexia, persistent vomiting, and foul-smelling bloody watery diarrhea',
      'Severe dehydration (sunken eyes, skin tent >3 sec, tacky gums), fever or hypothermia',
      'Leukopenia / neutropenia on CBC; positive fecal CPV antigen snap test',
    ],
    dosages: [
      {
        drugName: 'Ondansetron (Antiemetic)',
        doseText: '0.2–0.5 mg/kg body weight',
        mgPerKgMin: 0.2,
        mgPerKgMax: 0.5,
        defaultConcMgPerMl: 2,
        route: 'Slow IV',
        frequency: 'Every 8–12 hours (BID–TID)',
        duration: '3–5 days until vomiting stops',
      },
      {
        drugName: 'Ceftriaxone (Broad-Spectrum Sepsis Prophylaxis)',
        doseText: '25–30 mg/kg body weight',
        mgPerKgMin: 25,
        mgPerKgMax: 30,
        defaultConcMgPerMl: 100,
        route: 'Slow IV',
        frequency: 'Every 12–24 hours',
        duration: '5–7 days',
      },
      {
        drugName: 'Metronidazole IV (Anaerobic GI Coverage)',
        doseText: '10–15 mg/kg body weight',
        mgPerKgMin: 10,
        mgPerKgMax: 15,
        defaultConcMgPerMl: 5,
        route: 'Slow IV infusion over 20–30 min',
        frequency: 'Every 12 hours (BID)',
        duration: '5 days',
      },
      {
        drugName: 'Pantoprazole (Gastroprotectant)',
        doseText: '1 mg/kg body weight',
        mgPerKgMin: 1,
        mgPerKgMax: 1,
        defaultConcMgPerMl: 4,
        route: 'Slow IV',
        frequency: 'Once daily (SID)',
        duration: '5 days',
      },
    ],
    treatmentProtocol: [
      'Isolate puppy strictly in infectious ward; disinfect floors/tables with 1:30 diluted sodium hypochlorite (bleach) for 10+ minutes.',
      'Establish IV catheter and initiate aggressive crystalloid fluid resuscitation (Ringer’s Lactate): replace % dehydration + maintenance (60 mL/kg/day) + ongoing GI losses.',
      'Monitor blood glucose every 6–8 hours in small puppies; supplement 2.5–5% Dextrose and Potassium Chloride (KCl) in IV fluids as needed.',
      'Administer IV antiemetic (Ondansetron or Maropitant 1 mg/kg SC), IV Pantoprazole, and broad-spectrum IV antibiotics (Ceftriaxone + Metronidazole).',
      'Begin early enteral micro-feeding (small bland recovery diet/electrolyte meals) as soon as vomiting has been controlled for 12–24 hours.',
    ],
    withdrawalPeriod: 'Not applicable (companion animal).',
    precautions:
      'Avoid NSAIDs completely (high risk of GI ulceration and renal injury in dehydrated puppies). Avoid oral drugs while actively vomiting.',
    keywords: ['parvo', 'cpv', 'puppy', 'bloody diarrhea', 'vomiting', 'ondansetron', 'ceftriaxone', 'metronidazole'],
  },
  {
    id: 'dog-tick-fever',
    title: 'Canine Tick Fever (Ehrlichiosis / Babesiosis)',
    species: 'Dogs & Cats',
    category: 'Vector-Borne',
    severity: 'Urgent',
    defaultWeightKg: 22,
    summary:
      'Rhipicephalus tick-transmitted rickettsial/protozoan infection causing fever, thrombocytopenia, epistaxis (nosebleed), pale gums, and splenomegaly.',
    clinicalSigns: [
      'Intermittent fever, depression, anorexia, swollen lymph nodes, tick presence',
      'Petechiae on gums/abdomen, nosebleed (epistaxis), melena due to low platelets',
      'Pale/icteric mucous membranes, elevated ALP/ALT, low platelet count (<100,000/µL) on CBC',
    ],
    dosages: [
      {
        drugName: 'Doxycycline (First-line for Ehrlichia / Anaplasma)',
        doseText: '10 mg/kg body weight',
        mgPerKgMin: 10,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 100,
        route: 'PO (with food & water bolus)',
        frequency: 'Once daily (SID) or 5 mg/kg BID',
        duration: '21–28 days (complete full course)',
      },
      {
        drugName: 'Imidocarb Dipropionate (if Babesia canis confirmed)',
        doseText: '5–6.6 mg/kg body weight',
        mgPerKgMin: 5,
        mgPerKgMax: 6.6,
        defaultConcMgPerMl: 120,
        route: 'Deep IM or SC (pre-medicate with Atropine 0.02 mg/kg SC)',
        frequency: 'Single dose; repeat once after 14 days',
        duration: '2 doses',
      },
    ],
    treatmentProtocol: [
      'Perform CBC + blood smear / 4Dx snap test to differentiate Ehrlichia, Anaplasma, and Babesia.',
      'Start full 28-day Doxycycline therapy for Ehrlichiosis (give with food and chase with water to prevent esophageal stricture).',
      'Add Imidocarb dipropionate (or Diminazene only with extreme caution) if Babesia organisms are identified on smear.',
      'Provide platelet/hematinic support (Carica papaya extract, Vitamin B-complex, Iron/Folate once stable) and hepatoprotectant (Silymarin / SAMe).',
      'Apply modern systemic ectoparasiticide (Fluralaner / Afoxolaner / Sarolaner chewable or Fipronil spot-on) to eliminate ticks.',
    ],
    withdrawalPeriod: 'Not applicable (companion animal).',
    precautions:
      'Do not discontinue Doxycycline early when fever resolves at day 4–5 — incomplete courses cause chronic bone-marrow suppression relapse. Consider blood transfusion if PCV < 15%.',
    keywords: ['ehrlichia', 'tick fever', 'doxycycline', 'platelets', 'epistaxis', 'babesia', 'dog'],
  },
  {
    id: 'dog-vaccination-schedule',
    title: 'Canine Core Vaccination & Deworming Schedule',
    species: 'Dogs & Cats',
    category: 'Preventive Medicine',
    severity: 'Preventive',
    defaultWeightKg: 12,
    summary:
      'Standard immunization and deworming timeline for puppies and adult dogs against Distemper, Parvo, Hepatitis, Parainfluenza, Leptospirosis, and Rabies.',
    clinicalSigns: [
      'Pre-vaccination check: normal rectal temperature (100.5–102.5°F), pink gums, bright attitude',
      'No active diarrhea, vomiting, nasal discharge, or heavy parasite burden',
    ],
    dosages: [
      {
        drugName: 'DHPPi + L (7-in-1 / 9-in-1 Core Vaccine)',
        doseText: '1 mL per dog (irrespective of body weight)',
        route: 'SC (between shoulder blades or lateral thorax)',
        frequency: '6–8 wks, 10–12 wks, 14–16 wks, then Annual booster',
        duration: '3 puppy doses + yearly',
      },
      {
        drugName: 'Anti-Rabies Vaccine (Inactivated Cell Culture)',
        doseText: '1 mL per dog',
        route: 'SC or IM',
        frequency: 'First dose at 12–16 weeks, booster at 1 year, then Annual',
        duration: 'Yearly',
      },
      {
        drugName: 'Pyrantel + Praziquantel + Febantel Dewormer',
        doseText: '1 tablet per 10 kg body weight (puppies: suspension 1 mL/kg)',
        route: 'PO',
        frequency: 'Every 2 wks (2–12 wks age), monthly (3–6 mo), every 3 mo (adults)',
        duration: 'Ongoing preventive',
      },
    ],
    treatmentProtocol: [
      'Deworm puppy 5–7 days prior to scheduled vaccination for optimal immune response.',
      'Perform full physical exam (temperature, hydration, auscultation) before administering any vaccine.',
      'Maintain strict 2–8°C cold chain for vaccines; administer immediately after reconstitution.',
      'Observe pet in clinic for 15–20 minutes post-vaccination for rare acute hypersensitivity (facial edema, urticaria).',
      'Record batch number, manufacturer, date, and next due date clearly in vaccination booklet and clinic CRM.',
    ],
    withdrawalPeriod: 'Not applicable (companion animal).',
    precautions:
      'Postpone vaccination in febrile, severely malnourished, or recently rescued incubating puppies. Keep Epinephrine and Dexamethasone/Chlorpheniramine ready for anaphylaxis.',
    keywords: ['vaccine', 'vaccination', 'rabies', 'dhppi', 'puppy', 'deworming', 'schedule'],
  },
  {
    id: 'dog-acute-gastroenteritis',
    title: 'Acute Non-Specific Gastroenteritis & Fluid Therapy',
    species: 'Dogs & Cats',
    category: 'GI & Fluid Therapy',
    severity: 'Standard',
    defaultWeightKg: 15,
    summary:
      'Dietary indiscretion or mild bacterial gastroenteritis in dogs/cats causing acute vomiting and soft/watery stools without systemic sepsis.',
    clinicalSigns: [
      'Acute onset vomiting and/or diarrhea following garbage/spoiled food ingestion',
      'Mild dehydration (5–7%), borborygmi (gut sounds), mild abdominal discomfort, normal/slightly elevated temperature',
    ],
    dosages: [
      {
        drugName: 'Maropitant Citrate (or Ondansetron)',
        doseText: '1 mg/kg Maropitant (or 0.2–0.5 mg/kg Ondansetron)',
        mgPerKgMin: 1,
        mgPerKgMax: 1,
        defaultConcMgPerMl: 10,
        route: 'SC (Maropitant) or Slow IV',
        frequency: 'Once daily (SID)',
        duration: '1–3 days',
      },
      {
        drugName: 'Sucralfate Suspension',
        doseText: '0.5 g (<15 kg) to 1 g (>15 kg) per dose',
        route: 'PO (on empty stomach, 1–2 hr apart from other oral meds)',
        frequency: 'Every 8–12 hours',
        duration: '3–5 days',
      },
    ],
    treatmentProtocol: [
      'Rule out Parvovirus (in young/unvaccinated dogs), GI foreign body (palpation/X-ray), and pancreatitis before symptomatic treatment.',
      'Calculate fluid deficit: Deficit (mL) = Weight (kg) × % Dehydration × 10; administer Ringer’s Lactate IV/SC as indicated.',
      'Control vomiting with Maropitant or Ondansetron + gastroprotectant (Pantoprazole/Famotidine).',
      'Administer veterinary probiotic/prebiotic paste and transition to small frequent bland meals (boiled chicken breast & white rice or GI recovery diet) for 3–5 days.',
    ],
    withdrawalPeriod: 'Not applicable (companion animal).',
    precautions:
      'Do not use Metoclopramide if GI obstruction/foreign body is suspected. Reserve antibiotics for hemorrhagic/febrile cases.',
    keywords: ['gastroenteritis', 'vomiting', 'diarrhea', 'dehydration', 'fluids', 'maropitant', 'sucralfate', 'dog', 'cat'],
  },
  {
    id: 'cat-uri',
    title: 'Feline Upper Respiratory Tract Infection (FHV-1 / FCV)',
    species: 'Dogs & Cats',
    category: 'Feline Medicine',
    severity: 'Standard',
    defaultWeightKg: 4,
    summary:
      'Common viral-bacterial respiratory complex in cats/kittens causing sneezing, conjunctivitis, nasal crusting, oral ulcers, and anorexia.',
    clinicalSigns: [
      'Paroxysmal sneezing, serous to mucopurulent nasal and ocular discharge',
      'Conjunctivitis, squinting, fever, tongue/palate ulcers (Calicivirus), refusal to eat due to loss of smell',
    ],
    dosages: [
      {
        drugName: 'Doxycycline (Chlamydia / Mycoplasma / Secondary Bacteria)',
        doseText: '10 mg/kg body weight',
        mgPerKgMin: 10,
        mgPerKgMax: 10,
        defaultConcMgPerMl: 10,
        route: 'PO (liquid suspension or tablet followed by 5 mL water)',
        frequency: 'Once daily (SID)',
        duration: '7–14 days',
      },
      {
        drugName: 'Amoxicillin-Clavulanate (Alternative for young kittens)',
        doseText: '12.5–20 mg/kg body weight',
        mgPerKgMin: 12.5,
        mgPerKgMax: 20,
        defaultConcMgPerMl: 50,
        route: 'PO',
        frequency: 'Twice daily (BID)',
        duration: '7–10 days',
      },
    ],
    treatmentProtocol: [
      'Gently clean nasal and eye discharges 2–3 times daily with warm sterile saline swabs.',
      'Provide steam nebulization (10–15 min BID) to loosen thick nasal congestion.',
      'Start Doxycycline (or Amoxicillin-Clavulanate in very young kittens) for mucopurulent secondary bacterial infection.',
      'Apply ophthalmic lubricant or Tobramycin/Ofloxacin eye drops if purulent conjunctivitis is present (check cornea with fluorescein if squinting).',
      'Warm smelly wet food to encourage appetite; prevent hepatic lipidosis in anorexic adult cats via assisted feeding and SC fluids.',
    ],
    withdrawalPeriod: 'Not applicable (companion animal).',
    precautions:
      'CRITICAL: NEVER administer Paracetamol (Acetaminophen) to cats (fatal methemoglobinemia). Always chase oral Doxycycline tablets with water/food in cats.',
    keywords: ['cat', 'feline', 'uri', 'sneezing', 'calicivirus', 'herpesvirus', 'doxycycline', 'kitten'],
  },
];
