export interface ClinicalCaseSheetData {
  chiefComplaint: string;
  clinicalHistory: string;
  symptoms: string;
  clinicalFindings: string;
  tentativeDiagnosis: string;
  sampleCollection: string;
  confirmatoryDiagnosis: string;
  treatment: string;
  prognosis: string;
  preventiveMeasures: string;
}

export const EMPTY_CLINICAL_CASE_SHEET: ClinicalCaseSheetData = {
  chiefComplaint: '',
  clinicalHistory: '',
  symptoms: '',
  clinicalFindings: '',
  tentativeDiagnosis: '',
  sampleCollection: '',
  confirmatoryDiagnosis: '',
  treatment: '',
  prognosis: '',
  preventiveMeasures: '',
};

export interface VetClinicalProtocol extends ClinicalCaseSheetData {
  id: string;
  label: string;
  speciesGroup: 'Cattle / Buffalo' | 'Sheep / Goat' | 'Dog / Cat' | 'Poultry' | 'Other Livestock';
  keywords: string[];
  defaultVitals?: string;
}

export const SAMPLE_COLLECTION_QUICK_OPTIONS: string[] = [
  'Whole Blood (EDTA) for CBC',
  'Peripheral Blood Smear (Giemsa)',
  'Serum (Clot Activator) for Biochemistry / ELISA',
  'Milk Sample (CMT & Culture Sensitivity)',
  'Fecal Sample (Flotation / Sedimentation / EPG)',
  'Deep Skin Scraping (KOH Mount)',
  'Nasal / Ocular Swab (Rapid Ag / PCR)',
  'Urine Sample (Urinalysis / Ketones / C&S)',
  'Ruminal Fluid (pH & Protozoa Motility)',
  'Uterine / Vaginal Swab (C&S)',
  'Cloacal / Tracheal Swab & Post-Mortem Carcass',
  'No Laboratory Sample Required (Clinical Diagnosis)',
];

export const PROGNOSIS_QUICK_OPTIONS: string[] = [
  'Good — Full recovery expected with standard therapy',
  'Favourable with early & complete treatment course',
  'Fair to Good — Monitor appetite & vitals for 48 hrs',
  'Guarded — Depends on response in first 24–48 hrs',
  'Fair — Chronic course; needs follow-up management',
  'Grave / Poor — High risk; guarded counselling given to owner',
];

export const PREVENTIVE_QUICK_OPTIONS: string[] = [
  'Follow scheduled booster vaccination protocol',
  'Regular quarterly broad-spectrum deworming',
  'Routine ectoparasite (tick / fly / mite) control',
  'Isolate affected animal & disinfect shed/equipment',
  'Provide clean drinking water & chelated mineral mixture',
  'Maintain dry bedding, proper ventilation & milking hygiene',
];

export const VET_CLINICAL_PROTOCOLS: VetClinicalProtocol[] = [
  // =========================================================================
  // Cattle & Buffalo
  // =========================================================================
  {
    id: 'cattle_mastitis',
    label: 'Clinical Mastitis (Acute / Sub-acute)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['mastitis', 'udder', 'teat', 'milk clot', 'flakes', 'blood in milk', 'swollen udder', 'milk drop'],
    defaultVitals: 'Temp 103.8°F, Pulse 76/min, Udder quarter hot & painful',
    chiefComplaint: 'Swollen, hard, painful udder quarter with sudden drop in milk yield and flakes/clots in milk.',
    clinicalHistory: 'High-yielding lactating animal, 2–8 weeks post-calving; irregular teat hygiene or wet shed floor; owner noticed watery/clotted milk since last 2 milkings.',
    symptoms: 'Hot, painful swelling of affected quarter(s), watery or yellowish milk with fibrin clots/blood streaks, reduced appetite, mild to moderate pyrexia.',
    clinicalFindings: 'Rectal temp 103.5–104.5°F; affected quarter firm, edematous, hyperemic and tender on palpation; supramammary lymph node enlarged; California Mastitis Test (CMT) +++ gel formation.',
    tentativeDiagnosis: 'Acute Clinical Mastitis (Suspected Bacterial — Staphylococcus / Streptococcus / E. coli)',
    sampleCollection: 'Aseptic mid-stream Milk Sample from affected quarter in sterile vial for CMT, Bacterial Culture & Antibiotic Sensitivity Test (ABST).',
    confirmatoryDiagnosis: 'Bacterial Mastitis confirmed by positive CMT (+++), elevated Somatic Cell Count (SCC), and Milk Culture & Sensitivity (ABST).',
    treatment: '1. Inj. Ceftriaxone-Tazobactam (or Enrofloxacin) 10 mg/kg IM/IV once daily x 3–5 days.\n2. Intramammary infusion (Cefoperazone / Pendistrin-SH) after complete stripping x 3 days.\n3. Inj. Meloxicam + Paracetamol 15 ml IM x 3 days.\n4. Oral Serratiopeptidase + Trisodium citrate (Mastitis powder) 50 g BD x 5 days.',
    prognosis: 'Favourable with early & complete treatment course (guarded for quarter fibrosis if delayed).',
    preventiveMeasures: 'Practice pre- and post-milking antiseptic teat dipping (0.5% Povidone-iodine), milk infected animal last, keep dairy floor clean & dry, and supplement Vitamin E + Selenium & chelated minerals.',
  },
  {
    id: 'cattle_milk_fever',
    label: 'Milk Fever (Parturient Paresis / Hypocalcaemia)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['milk fever', 'downer', 'recumbent', 'calving', 'hypocalcaemia', 'calcium', 's shape neck', 'cannot stand'],
    defaultVitals: 'Temp 99.2°F (subnormal), Cold extremities, Weak ruminal motility',
    chiefComplaint: 'Animal unable to stand (sternal recumbency) within 24–72 hours after calving.',
    clinicalHistory: 'High-producing multiparous cow/buffalo (3rd–5th lactation), calved 18–48 hours ago; initially unsteady gait followed by sitting down and turning head toward flank.',
    symptoms: 'Sternal recumbency with characteristic S-shaped kink in neck, cold ears and limbs, dry muzzle, dilated pupils, mild bloat, reduced consciousness.',
    clinicalFindings: 'Subnormal rectal temperature (98.8–100.0°F), muffled/weak heart sounds with tachycardia (85–100 bpm), ruminal stasis, sluggish pupillary light reflex, pale dry mucous membranes.',
    tentativeDiagnosis: 'Parturient Paresis (Milk Fever / Acute Hypocalcaemia)',
    sampleCollection: 'Serum (Clot Activator vial) collected prior to calcium therapy for Serum Calcium, Phosphorus & Magnesium estimation.',
    confirmatoryDiagnosis: 'Hypocalcaemia confirmed by Serum Calcium < 6.0 mg/dL and rapid clinical response to slow IV Calcium therapy.',
    treatment: '1. Inj. Calcium Borogluconate 25% (450 ml — 300 ml slow IV over 15–20 min monitoring heart + 150 ml SC).\n2. Oral Ionic Calcium Gel (300 ml) at 6 & 18 hours post-recovery.\n3. Inj. Sodium Acid Phosphate (Tonophosphan) 15 ml IM.\n4. Inj. Vitamin B-Complex 10 ml IM & soft bedding to prevent pressure sores.',
    prognosis: 'Good — Rapid standing response expected within 30–60 minutes if treated early before downer cow syndrome.',
    preventiveMeasures: 'Feed low-calcium / anionic (DCAD) ration during last 3 weeks of dry period, administer oral calcium gel at calving & 12 hrs post-calving, and supplement Vitamin D3 + Phosphorus.',
  },
  {
    id: 'cattle_hemoprotozoa',
    label: 'Hemoprotozoan Infection (Theileriosis / Babesiosis / Surra)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['theileria', 'babesia', 'surra', 'trypanosoma', 'tick fever', 'high fever', 'coffee urine', 'red urine', 'lymph node'],
    defaultVitals: 'Temp 105.4°F, Conjunctiva pale/icteric, Enlarged prescapular LN',
    chiefComplaint: 'Persistent high fever (105–106°F), off-feed, weakness, and sharp drop in milk yield with tick infestation.',
    clinicalHistory: 'Crossbred cow/buffalo exposed to heavy tick burden during warm/humid weather; poor response to routine antipyretics/antibiotics over 2–3 days.',
    symptoms: 'High persistent fever, anorexia, rapid breathing, pale or icteric mucous membranes, lacrimation, coffee-coloured urine (in Babesiosis) or circling/weakness (in Surra).',
    clinicalFindings: 'Rectal temp 105–106.5°F, markedly enlarged prescapular & prefemoral lymph nodes, pale/petechiated conjunctiva, tachycardia, heavy tick load around ears/dewlap/udder.',
    tentativeDiagnosis: 'Hemoprotozoan Infection (Suspected Theileriosis / Babesiosis / Trypanosomiasis)',
    sampleCollection: 'Peripheral Ear-Vein Blood Smear (air-dried for Giemsa staining) + Whole Blood (EDTA) for CBC & Hb/PCV estimation.',
    confirmatoryDiagnosis: 'Confirmed on Giemsa-stained peripheral blood smear demonstrating Koch’s blue bodies / intra-erythrocytic piroplasms (Theileria / Babesia) or Trypanosoma flagellates, with severe anaemia.',
    treatment: '1. Inj. Buparvaquone 2.5 mg/kg deep IM (for Theileriosis) OR Inj. Diminazene Aceturate 3.5 mg/kg deep IM (for Babesiosis/Surra).\n2. Inj. Oxytetracycline LA 20 mg/kg IM.\n3. Inj. Meloxicam 15 ml IM + Inj. B-Complex with Liver Extract 10 ml IM x 5 days.\n4. Oral Hematinic (Iron + Copper + Cobalt + Vit B12) syrup 50 ml OD x 15 days.',
    prognosis: 'Guarded to Fair — Favourable if treated before severe anaemia (PCV < 15%) or pulmonary edema sets in.',
    preventiveMeasures: 'Implement strict fortnightly tick control (Amitraz/Flumethrin pour-on or Ivermectin), treat shed crevices for ticks, and vaccinate crossbred calves against Theileriosis.',
  },
  {
    id: 'cattle_fmd',
    label: 'Foot and Mouth Disease (FMD)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['fmd', 'foot and mouth', 'salivation', 'mouth blister', 'vesicle', 'lameness', 'hoof', 'smacking lips'],
    defaultVitals: 'Temp 104.6°F, Profuse ropy salivation, Interdigital lesions',
    chiefComplaint: 'Profuse ropy salivation, refusal to eat fodder, and severe lameness in multiple hooves.',
    clinicalHistory: 'Unvaccinated or overdue dairy animal; similar cases reported in neighbouring farms/village during seasonal transition.',
    symptoms: 'Strings of thick ropy saliva hanging from mouth, characteristic smacking of lips, painful blisters/ulcers on tongue & gums, interdigital foot lesions, severe drop in milk.',
    clinicalFindings: 'Rectal temp 104–105.5°F, ruptured vesicles & raw epithelial erosions on dorsal tongue, dental pad, and coronary band/interdigital cleft; reluctant to bear weight.',
    tentativeDiagnosis: 'Foot and Mouth Disease (FMD — Aphthovirus)',
    sampleCollection: 'Vesicular fluid & ruptured tongue/foot epithelial tissue in 50% Glycerol-PBS transport medium (for ELISA / RT-PCR serotyping if outbreak reporting needed).',
    confirmatoryDiagnosis: 'FMD confirmed by characteristic pathognomonic oral-pedal vesicular lesions and/or FMDV Antigen ELISA / RT-PCR.',
    treatment: '1. Mouth wash with 1% Potassium Permanganate (KMnO4) lotion followed by Boroglycerine + Honey application TID.\n2. Foot bath with 2% Copper Sulphate / KMnO4 + antiseptic fly-repellent spray on hooves.\n3. Inj. Enrofloxacin or Strepto-Penicillin IM x 5 days (secondary bacterial control).\n4. Inj. Meloxicam + Paracetamol 15 ml IM x 3 days + soft gruel/mashed bran feeding.',
    prognosis: 'Good for survival in adults (milk yield recovers gradually); guarded in young calves due to myocarditis.',
    preventiveMeasures: 'Mandatory bi-annual FMD vaccination (every 6 months), immediate isolation of affected stock, foot-dip disinfection at farm gate, and restrict movement of visitors/fodder.',
  },
  {
    id: 'cattle_hs',
    label: 'Haemorrhagic Septicaemia (HS)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['hs', 'haemorrhagic septicaemia', 'throat swelling', 'brisket edema', 'dyspnoea', 'pasteurella', 'galghotu'],
    defaultVitals: 'Temp 106.0°F, Severe dyspnoea, Hot painful throat/brisket edema',
    chiefComplaint: 'Sudden very high fever, painful swelling around throat/neck/brisket, and loud laboured breathing.',
    clinicalHistory: 'Acute onset following onset of monsoon rains, transport stress, or heavy work; unvaccinated buffalo/cattle.',
    symptoms: 'High fever (105–107°F), profuse salivation, serous to mucopurulent nasal discharge, rapid painful edematous swelling of submandibular/throat/brisket region, open-mouth breathing.',
    clinicalFindings: 'Rectal temp 106°F, hot tense pitting edema at throat & brisket, congested/cyanotic mucous membranes, harsh inspiratory stridor, rapid thready pulse.',
    tentativeDiagnosis: 'Haemorrhagic Septicaemia (HS — Suspected Pasteurella multocida)',
    sampleCollection: 'Jugular Whole Blood (EDTA) & Peripheral Blood Smear (Leishman/Methylene blue for bipolar rods) + Nasal Swab for Culture.',
    confirmatoryDiagnosis: 'Confirmed by demonstration of characteristic bipolar Gram-negative coccobacilli (Pasteurella multocida) on blood smear / bacterial isolation.',
    treatment: '1. Emergency high-dose Inj. Ceftiofur Sodium 2.2 mg/kg IV/IM OR Inj. Oxytetracycline 10 mg/kg slow IV (diluted in DNS) BID.\n2. Inj. Flunixin Meglumine 2.2 mg/kg IV + Inj. Chlorpheniramine Maleate 10 ml IM.\n3. Inj. Furosemide 10 ml IV/IM (to reduce pharyngeal edema) + IV Fluids (RL/DNS).',
    prognosis: 'Guarded to Grave — Survival depends entirely on aggressive IV antibiotic therapy started in the very early stage.',
    preventiveMeasures: 'Annual pre-monsoon HS (Oil-adjuvant / Alum-precipitated) vaccination in May–June, avoid overcrowding and rain stress, and isolate febrile animals immediately.',
  },
  {
    id: 'cattle_bloat',
    label: 'Ruminal Tympany / Frothy Bloat',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['bloat', 'tympany', 'gas', 'swollen stomach', 'left flank', 'distended abdomen', 'frothy'],
    defaultVitals: 'Temp 101.8°F, Distended resonant left flank, Shallow tachypnoea',
    chiefComplaint: 'Severe swelling of left side of abdomen with restlessness, kicking at belly, and difficulty breathing.',
    clinicalHistory: 'Animal grazed on lush green legumes (berseem/lucerne) or consumed excess fermentable kitchen waste/grain 2–4 hours earlier.',
    symptoms: 'Marked distension of left paralumbar fossa, arching of back, frequent lying down and getting up, grunting, open-mouth breathing, protrusion of tongue.',
    clinicalFindings: 'Left flank tightly distended above spine level with drum-like tympanic sound on percussion; ruminal motility hyperactive initially then atonic; dyspnoea & elevated pulse.',
    tentativeDiagnosis: 'Acute Ruminal Tympany (Frothy / Free-Gas Bloat)',
    sampleCollection: 'Ruminal Fluid sample via stomach tube (for pH & frothy vs free-gas assessment) — No external lab sample required.',
    confirmatoryDiagnosis: 'Confirmed clinically by passage of stomach tube / trocarization differentiating free gas release vs persistent stable foam.',
    treatment: '1. Relieve acute gas pressure via stomach tube (or emergency Trocar & Cannula at left paralumbar fossa if asphyxiating).\n2. Oral Anti-bloat emulsion (Simethicone / Poloxalene / Turpentine oil + Linseed oil) 100–200 ml drenched carefully.\n3. Rumenotoric & digestive powder (Yeast + Ginger + Nux vomica) 2 boli BD x 3 days.\n4. Inj. Chlorpheniramine Maleate 10 ml IM + Inj. B-Complex 10 ml IM.',
    prognosis: 'Good — Immediate relief after decompression & anti-frothing therapy if treated before respiratory failure.',
    preventiveMeasures: 'Feed dry roughage/straw before turning animals onto lush green legume pasture, avoid sudden ration shifts, and avoid feeding spoiled kitchen scraps.',
  },
  {
    id: 'cattle_acidosis',
    label: 'Ruminal Acidosis (Grain Overload / Lactic Acidosis)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['acidosis', 'grain overload', 'rice', 'flour', 'watery diarrhoea', 'staggering', 'off feed', 'rumen'],
    defaultVitals: 'Temp 100.5°F, Sunken eyes, Sloshing rumen fluid, Pulse 96/min',
    chiefComplaint: 'Complete off-feed, dullness, watery foul-smelling diarrhoea, and inability to walk properly after eating excess grain.',
    clinicalHistory: 'Accidental access to stored rice/wheat/maize flour, bakery waste, or sudden high concentrate feeding 12–24 hours ago.',
    symptoms: 'Anorexia, depression, grinding of teeth, abdominal pain, profuse grey-yellowish sour-smelling diarrhoea, dehydration, staggering gait or recumbency.',
    clinicalFindings: 'Normal to subnormal temp (100–101°F), doughy/fluid-filled rumen with splashing sounds on ballottement, complete ruminal atony, sunken eyes (8–10% dehydration), tachycardia.',
    tentativeDiagnosis: 'Acute Ruminal Lactic Acidosis (Carbohydrate Engorgement)',
    sampleCollection: 'Ruminal Fluid aspiration (for pH strip testing < 5.5 & absence of live ciliate protozoa under microscope).',
    confirmatoryDiagnosis: 'Ruminal Acidosis confirmed by Ruminal fluid pH < 5.5, milky-grey sour odor, and dead/absent ruminal protozoa.',
    treatment: '1. Oral Magnesium Hydroxide / Sodium Bicarbonate (250–500 g in warm water) + Activated Charcoal 200 g.\n2. Aggressive IV Ringer’s Lactate (3–5 L) + IV Sodium Bicarbonate 7.5% (200–300 ml).\n3. Inj. Thiamine (Vitamin B1) 10 mg/kg IV/IM x 3 days + Inj. Chlorpheniramine Maleate 10 ml IM.\n4. Oral Rumen microflora / Probiotic yeast bolus after pH stabilizes; withhold grain for 3 days.',
    prognosis: 'Guarded — Favourable if rumen pH > 5.0 and treated promptly with alkalinizers & IV fluids.',
    preventiveMeasures: 'Keep grain stores securely locked, introduce concentrate feeds gradually over 10–14 days, and maintain adequate coarse roughage (minimum 40% dry matter) with dietary buffers.',
  },
  {
    id: 'cattle_ketosis',
    label: 'Bovine Ketosis (Acetonemia)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['ketosis', 'acetonemia', 'selective appetite', 'sweet breath', 'milk drop', 'post calving', 'refuses grain'],
    defaultVitals: 'Temp 101.4°F, Sweet fruity breath odor, Reduced ruminal contractions',
    chiefComplaint: 'Gradual drop in milk yield and refusal to eat concentrate/grain while still nibbling dry straw.',
    clinicalHistory: 'High-yielding dairy cow/buffalo 2–6 weeks post-calving; rapid loss of body condition score.',
    symptoms: 'Selective appetite (refuses concentrates, eats hay), progressive milk yield decline, weight loss, dry firm feces, sweet/acetone odor in breath & milk, dullness.',
    clinicalFindings: 'Normal temp (101.2–101.8°F), sluggish rumination, gaunt flank, characteristic fruity smell on breath; Urine/Milk Rothera’s test deep purple (+ + +).',
    tentativeDiagnosis: 'Clinical Bovine Ketosis (Acetonemia / Negative Energy Balance)',
    sampleCollection: 'Urine & Milk Sample for Rothera’s Test / Ketostix strips + Blood Glucose / BHB check.',
    confirmatoryDiagnosis: 'Ketosis confirmed by strongly positive Urine/Milk Rothera’s test (purple ring) and hypoglycaemia.',
    treatment: '1. IV Dextrose 25% (500 ml slow IV) once daily x 2–3 days.\n2. Oral Propylene Glycol / Glycerol (Gluconeogenic booster) 200 ml BD x 4–5 days.\n3. Inj. Dexamethasone 10–20 mg IM (single dose, only in non-pregnant animals) + Inj. Vitamin B12 + B-Complex 10 ml IM.\n4. Oral Liver tonic + Rumenotoric powder x 7 days.',
    prognosis: 'Good — Rapid return of appetite and milk production within 3–5 days.',
    preventiveMeasures: 'Avoid over-conditioning dry cows, provide balanced energy-dense transition ration 3 weeks pre-calving, and supplement oral glucogenic booster in early lactation.',
  },
  {
    id: 'cattle_indigestion',
    label: 'Simple Indigestion / Anorexia',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['indigestion', 'anorexia', 'off feed', 'not eating', 'rumination stopped', 'dull', 'low appetite'],
    defaultVitals: 'Temp 101.6°F, Reduced rumen motility (1/2 min), Normal mucosae',
    chiefComplaint: 'Animal off-feed / reduced appetite, stopped chewing cud, and mild drop in milk yield for 1–2 days.',
    clinicalHistory: 'Recent abrupt change in fodder quality, moldy straw, or irregular feeding/watering timings.',
    symptoms: 'Partial or complete anorexia, reduced rumination, mild dullness, slightly firm or pasty dung, slight decrease in milk output.',
    clinicalFindings: 'Normal rectal temperature (101.2–102.0°F), normal pink conjunctiva, reduced ruminal contractions (weak & infrequent), no severe pain or bloat.',
    tentativeDiagnosis: 'Simple Indigestion (Primary Ruminal Atony)',
    sampleCollection: 'Fecal Sample (optional, to rule out GI helminths if recurrent) — Clinical diagnosis.',
    confirmatoryDiagnosis: 'Primary Simple Indigestion confirmed after ruling out fever, ketosis, acidosis, and traumatic reticulitis.',
    treatment: '1. Oral Rumenotoric & Digestive Bolus (Live Yeast + Cobalt + Nux vomica + Ginger) 2 boli BD x 4 days.\n2. Inj. Vitamin B-Complex with Liver Extract 10 ml IM x 3 days.\n3. Oral Liver Tonic & Appetite Stimulant 50 ml BD x 5 days.\n4. Provide fresh palatable green fodder and plenty of lukewarm water with jaggery/salt.',
    prognosis: 'Good — Normal appetite and cud chewing typically return within 24–48 hours.',
    preventiveMeasures: 'Maintain consistent feeding times, avoid sudden fodder changes or spoiled feed, ensure ad-lib clean water, and deworm every 3–4 months.',
  },
  {
    id: 'cattle_metritis',
    label: 'Metritis / Endometritis / Repeat Breeding',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['metritis', 'endometritis', 'repeat breeding', 'uterine discharge', 'pus', 'retained placenta', 'rop', 'not conceiving'],
    defaultVitals: 'Temp 102.8°F, Mucopurulent vulvar discharge',
    chiefComplaint: 'Foul-smelling whitish/purulent vaginal discharge or failure to conceive despite 3+ inseminations.',
    clinicalHistory: 'History of difficult calving, retained fetal membranes (ROP), or unhygienic AI; estrus cycles regular or slightly prolonged.',
    symptoms: 'Cloudy/mucopurulent or reddish-brown discharge at vulva/tail, arched back, mild fever (in acute metritis), repeated returns to heat.',
    clinicalFindings: 'Rectal palpation reveals thickened/enlarged uterine horns with doughy tone; mucopurulent flakes in estrual mucus (White side test positive).',
    tentativeDiagnosis: 'Endometritis / Post-partum Metritis causing Repeat Breeding',
    sampleCollection: 'Cervico-uterine Mucus Swab for White Side Test, Bacterial Culture & Antibiotic Sensitivity (ABST).',
    confirmatoryDiagnosis: 'Infectious Endometritis confirmed by positive White Side Test / Purulent mucus cytology & Culture Sensitivity.',
    treatment: '1. Intrauterine infusion of Cephalexin / Levofloxacin-Ornidazole-Alpha Tocopherol (60 ml IU) x 3 alternate days.\n2. Systemic Inj. Ceftiofur / Oxytetracycline IM x 3–5 days (if febrile/toxic).\n3. Oral Uterine Cleansing / Ecbolic Tonic 100 ml BD x 5 days + Chelated Mineral Mixture 50 g daily x 30 days.\n4. Skip current heat and perform hygienic AI on next clear estrus.',
    prognosis: 'Fair to Good — Conception rate improves significantly after clearing uterine infection & correcting mineral deficiency.',
    preventiveMeasures: 'Ensure aseptic calving assistance, never manually rip retained placenta forcefully, use clean AI sheaths, and provide daily area-specific chelated mineral mixture.',
  },
  {
    id: 'cattle_lsd',
    label: 'Lumpy Skin Disease (LSD)',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['lsd', 'lumpy skin', 'nodules', 'skin lumps', 'pox', 'swollen legs', 'fever nodules'],
    defaultVitals: 'Temp 104.8°F, Multiple firm cutaneous nodules (2–5 cm)',
    chiefComplaint: 'Multiple firm round skin lumps/nodules over neck, back, and legs with fever and swollen limbs.',
    clinicalHistory: 'Unvaccinated cattle during peak biting-fly/mosquito season; started with high fever 2 days before nodules appeared.',
    symptoms: 'High fever, watery eye & nasal discharge, firm painful raised skin nodules (1–5 cm) across body, limb edema, sharp milk drop, reluctance to move.',
    clinicalFindings: 'Rectal temp 104.5–105.5°F, generalized firm circumscribed dermal nodules (some ulcerating/sit-fasts), enlarged superficial lymph nodes, ventral & limb edema.',
    tentativeDiagnosis: 'Lumpy Skin Disease (LSD — Capripoxvirus)',
    sampleCollection: 'Skin Nodule Scab / Biopsy Swab & Nasal Swab in VTM (for Capripoxvirus PCR if required).',
    confirmatoryDiagnosis: 'LSD confirmed clinically by characteristic generalized dermal nodules + lymphadenopathy (or PCR confirmation).',
    treatment: '1. Inj. Meloxicam + Paracetamol 15 ml IM x 4–5 days + Inj. Chlorpheniramine Maleate 10 ml IM.\n2. Inj. Enrofloxacin or Ceftriaxone IM x 5 days (to prevent secondary bacterial skin sepsis).\n3. Topical antiseptic & fly-repellent ointment/spray on ruptured nodules + Ethnovet immune paste / Vitamin A-D3-E injection.\n4. Soft nutritious feed & Vitamin B-complex support.',
    prognosis: 'Good for recovery in 2–4 weeks with supportive care; temporary drop in milk production.',
    preventiveMeasures: 'Annual Goat Pox / Homologous LSD vaccination, strict mosquito/biting-fly control around shed, immediate isolation of affected cattle, and disinfect premises.',
  },
  {
    id: 'cattle_calf_scours',
    label: 'Calf Scours / Neonatal Diarrhoea',
    speciesGroup: 'Cattle / Buffalo',
    keywords: ['calf scour', 'calf diarrhoea', 'white scour', 'loose motion calf', 'dehydration calf', 'watery dung'],
    defaultVitals: 'Temp 102.6°F, Sunken eyes, Skin tent > 4 sec (Moderate-Severe dehydration)',
    chiefComplaint: 'Young calf passing profuse watery yellowish/whitish foul-smelling diarrhoea with weakness.',
    clinicalHistory: 'Calf aged 3 days to 4 weeks; delayed or inadequate colostrum intake, wet floor, or sudden milk overfeeding.',
    symptoms: 'Profuse watery diarrhoea soiling hindquarters, refusal to suckle, sunken eyes, dry gums, weakness, inability to stand in advanced cases.',
    clinicalFindings: 'Rectal temp 101.5–103.5°F (subnormal if shock), 8–10% dehydration (prolonged skin tent > 4 sec), cold extremities, hyperactive gut sounds.',
    tentativeDiagnosis: 'Neonatal Calf Diarrhoea / Calf Scours (Suspected Colibacillosis / Rotavirus / Cryptosporidiosis)',
    sampleCollection: 'Fresh Fecal Sample in sterile container for Bacterial Culture, Gram Smear & Cryptosporidium / Coccidia flotation.',
    confirmatoryDiagnosis: 'Confirmed via Fecal microscopy/culture differentiating bacterial (E. coli) vs protozoal/viral enteritis.',
    treatment: '1. Oral Rehydration Solution (Electrolytes + Glycine + Dextrose) 1–2 L in divided doses + IV Ringer’s Lactate / DNS if unable to suckle.\n2. Inj. Enrofloxacin or Trimethoprim-Sulfadiazine IM x 3–5 days.\n3. Oral Kaolin-Pectin + Probiotic suspension 30 ml BD x 3 days.\n4. Inj. Vitamin B-Complex 2 ml IM & warm dry bedding.',
    prognosis: 'Favourable if aggressive fluid & electrolyte replacement is started before metabolic acidosis/shock.',
    preventiveMeasures: 'Feed colostrum (10% body weight) within 2 hours of birth, disinfect umbilical cord with 7% tincture iodine, keep calf pens clean/dry, and feed milk at body temperature.',
  },

  // =========================================================================
  // Sheep & Goat
  // =========================================================================
  {
    id: 'sg_ppr',
    label: 'PPR (Peste des Petits Ruminants / Goat Plague)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['ppr', 'goat plague', 'mouth ulcer goat', 'nasal discharge goat', 'shooting diarrhoea', 'sheep fever'],
    defaultVitals: 'Temp 105.6°F, Crusty oculonasal discharge, Oral necrotizing lesions',
    chiefComplaint: 'High fever, thick eye/nose discharge, mouth sores, and severe shooting diarrhoea in goat/sheep.',
    clinicalHistory: 'Unvaccinated flock or newly purchased animals added to herd 5–10 days ago; spreading rapidly among kids/adults.',
    symptoms: 'High fever (105–106°F), dullness, profuse mucopurulent discharge matting eyes & nostrils, foul breath, necrotic sores on gums/tongue, coughing, profuse watery diarrhoea.',
    clinicalFindings: 'Rectal temp 105.5°F, bran-like necrotic stomatitis on dental pad & inner lips, severe dehydration, harsh lung crackles, soiled perineum.',
    tentativeDiagnosis: 'Peste des Petits Ruminants (PPR — Morbillivirus)',
    sampleCollection: 'Ocular & Nasal Swabs + Whole Blood (EDTA) for PPR c-ELISA / RT-PCR.',
    confirmatoryDiagnosis: 'PPR confirmed by characteristic erosive stomatitis-pneumonia-enteritis triad and PPR Antigen ELISA / RT-PCR.',
    treatment: '1. IV Fluids (Ringer’s Lactate / DNS 200–500 ml) + Oral Electrolytes.\n2. Inj. Enrofloxacin or Oxytetracycline IM x 5 days (control secondary Pasteurella pneumonia).\n3. Inj. Meloxicam 1–2 ml IM + Inj. B-Complex 2 ml IM.\n4. Mouth wash with 1% KMnO4 + Boroglycerine + Oral Antidiarrhoeal (Kaolin/Sulfadimidine).',
    prognosis: 'Guarded — Early fluid and antibiotic support improves recovery; mortality high in young kids.',
    preventiveMeasures: 'Vaccinate all sheep & goats against PPR from 3–4 months of age (valid 3 years / annual booster in endemic zones), quarantine new stock for 21 days, and isolate sick animals.',
  },
  {
    id: 'sg_enterotoxaemia',
    label: 'Enterotoxaemia (Pulpy Kidney Disease)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['enterotoxaemia', 'pulpy kidney', 'sudden death goat', 'convulsions lamb', 'clostridium', 'bloody diarrhoea goat'],
    defaultVitals: 'Temp 103.5°F, Acute abdominal pain, Opisthotonus / convulsions',
    chiefComplaint: 'Sudden severe dullness, colic, convulsions, or bloody diarrhoea in well-fed fast-growing kid/lamb.',
    clinicalHistory: 'Unvaccinated healthy flock recently shifted to lush green pasture or heavy grain feeding.',
    symptoms: 'Sudden onset abdominal pain, bleating, staggering, recumbency, paddling/convulsions, frothy salivation, dark watery or bloody diarrhoea.',
    clinicalFindings: 'Hyperaesthesia, opisthotonus, rapid weak pulse, glucosuria on urine strip (characteristic), rapid clinical deterioration.',
    tentativeDiagnosis: 'Enterotoxaemia (Clostridium perfringens Type D / Pulpy Kidney)',
    sampleCollection: 'Urine sample (Glucosuria check) + Fresh Fecal / Ileal content smear (Gram stain for large Gram-positive rods & Epsilon toxin test).',
    confirmatoryDiagnosis: 'Confirmed by Glucosuria + Gram-positive bacilli in ileal contents / Epsilon toxin ELISA (or pulpy kidneys on PM).',
    treatment: '1. Emergency Inj. Penicillin G or Oxytetracycline IV/IM + Oral Sulfadimidine.\n2. IV Ringer’s Lactate + Inj. Dexamethasone + Inj. Vitamin B1 (Thiamine) IM.\n3. Oral Activated Charcoal + Antacid/Kaolin suspension.\n4. Immediately remove flock from lush/grain-rich diet and feed dry hay.',
    prognosis: 'Grave / Poor in peracute convulsive cases; Fair in subacute caprine enterocolitis treated early.',
    preventiveMeasures: 'Mandatory pre-monsoon Enterotoxaemia (ET) vaccination with booster after 21 days (and annually), avoid sudden lush grazing or grain overload.',
  },
  {
    id: 'sg_haemonchosis',
    label: 'Parasitic Gastroenteritis / Haemonchosis (Bottle Jaw)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['bottle jaw', 'worm', 'deworming', 'pale eye', 'anaemia goat', 'haemonchus', 'diarrhoea sheep', 'weight loss'],
    defaultVitals: 'Temp 101.8°F, Severe conjunctival pallor (FAMACHA 5), Submandibular edema',
    chiefComplaint: 'Swelling under lower jaw (bottle jaw), extreme weakness, pale eyes, and poor weight gain.',
    clinicalHistory: 'Flock grazing continuously on damp/monsoon pastures; not dewormed for over 4–6 months.',
    symptoms: 'Soft painless swelling under jaw (bottle jaw), chalky-white conjunctiva, lethargy, rough staring coat, chronic dark diarrhoea, emaciation.',
    clinicalFindings: 'Normal rectal temp (101.5–102.2°F), FAMACHA anaemia score 4–5 (porcelain-white conjunctiva), pitting submandibular edema, weak rapid pulse.',
    tentativeDiagnosis: 'Severe Haemonchosis / Parasitic Gastroenteritis (GI Nematodosis)',
    sampleCollection: 'Fresh Fecal Sample for McMaster Egg Per Gram (EPG) Count & Flotation + EDTA Blood for Hb/PCV.',
    confirmatoryDiagnosis: 'Confirmed by high Strongyle / Haemonchus egg count (EPG > 1000) on fecal examination and severe anaemia (PCV < 15%).',
    treatment: '1. Targeted Anthelmintic: Oral Closantel 10 mg/kg OR Inj. Ivermectin 0.2 mg/kg SC (or Fenbendazole 7.5 mg/kg PO — rotate classes).\n2. Inj. Iron Dextran + Vitamin B12 / B-Complex 2 ml IM alternate days x 3 doses.\n3. Oral Hematinic + Liver Tonic + Mineral supplement 10 ml BD x 15 days.\n4. High-protein nutrition (concentrate + dry legume hay).',
    prognosis: 'Good if dewormed and supported with hematinics before terminal hypoproteinaemia.',
    preventiveMeasures: 'Follow strategic quarterly deworming (rotate anthelmintic groups to prevent resistance), practice rotational grazing, avoid early morning wet grass grazing, and use FAMACHA eye-scoring.',
  },
  {
    id: 'sg_pneumonia',
    label: 'Caprine / Ovine Pneumonia (CCPP / Pasteurellosis)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['pneumonia', 'cough', 'breathing problem', 'nasal discharge', 'ccpp', 'respiratory', 'goat cough'],
    defaultVitals: 'Temp 104.8°F, Tachypnoea, Harsh lung crackles & moist cough',
    chiefComplaint: 'Persistent coughing, thick nasal discharge, fever, and fast abdominal breathing.',
    clinicalHistory: 'Sudden cold draft, monsoon dampness, transport stress, or overcrowded poorly ventilated shed.',
    symptoms: 'High fever, frequent painful moist cough, mucopurulent nasal discharge, extended neck, laboured breathing, off-feed.',
    clinicalFindings: 'Rectal temp 104–105.5°F, bilateral mucopurulent nasal crusting, auscultation reveals moist rales, crackles, and pleuritic friction sounds over anterior lung lobes.',
    tentativeDiagnosis: 'Infectious Caprine/Ovine Pneumonia (Suspected Pasteurellosis / CCPP — Mycoplasma)',
    sampleCollection: 'Deep Nasal / Tracheal Swab for Culture Sensitivity + Whole Blood (EDTA) for CBC.',
    confirmatoryDiagnosis: 'Confirmed by clinical auscultation, leukocytosis on CBC, and bacterial/Mycoplasma culture or PCR.',
    treatment: '1. Inj. Tylosin 10 mg/kg IM OR Inj. Enrofloxacin 5 mg/kg IM x 5 days (or Oxytetracycline LA).\n2. Inj. Meloxicam 1–2 ml IM x 3 days + Oral Bromhexine / Expectorant syrup.\n3. Inj. Chlorpheniramine Maleate 1–2 ml IM + Inj. B-Complex 2 ml IM.\n4. Keep in warm, dry, draft-free pen with lukewarm water.',
    prognosis: 'Favourable with early 5-day macrolide/fluoroquinolone therapy.',
    preventiveMeasures: 'Provide dry elevated flooring, eliminate cold drafts and overcrowding, vaccinate against HS/CCPP where endemic, and deworm regularly.',
  },
  {
    id: 'sg_pox',
    label: 'Sheep & Goat Pox (Capripoxvirus)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['goat pox', 'sheep pox', 'skin papules', 'scabs', 'capripox', 'nodules goat', 'maggot scab'],
    defaultVitals: 'Temp 105.0°F, Papules/pustules on hairless skin, Oculonasal discharge',
    chiefComplaint: 'High fever, raised red skin papules/scabs around face, udder, perineum, and underarms.',
    clinicalHistory: 'Unvaccinated flock during seasonal outbreak or after introducing new goats/sheep without quarantine.',
    symptoms: 'High fever (104.5–106°F), dullness, watery eye/nose discharge, painful firm papules progressing to vesicles, pustules and thick dark scabs on hairless skin regions.',
    clinicalFindings: 'Rectal temp 105°F, generalized cutaneous papules/crusts over muzzle, eyelids, udder, inner thighs & tail base; regional lymphadenopathy.',
    tentativeDiagnosis: 'Sheep & Goat Pox (Capripoxvirus)',
    sampleCollection: 'Skin Scab / Biopsy Swab & Nasal Swab in sterile VTM (for Capripoxvirus PCR).',
    confirmatoryDiagnosis: 'Confirmed clinically by characteristic pox lesions across hairless zones and/or Capripoxvirus PCR.',
    treatment: '1. Broad-spectrum antibiotic (Inj. Oxytetracycline LA or Enrofloxacin IM x 5 days) to prevent secondary sepsis.\n2. Inj. Meloxicam 1–2 ml IM + Inj. Chlorpheniramine Maleate 1–2 ml IM + Inj. Vitamin A-D3-E.\n3. Topical antiseptic & fly-repellent ointment/spray on scabs to prevent myiasis (maggots).\n4. Soft palatable feed, clean water & strict pen isolation.',
    prognosis: 'Fair in adults with supportive care; guarded in young lambs/kids with systemic lung/GI lesions.',
    preventiveMeasures: 'Annual Sheep/Goat Pox vaccination, strict 21-day quarantine of new stock, immediate isolation of sick animals, and fly/mosquito control.',
  },
  {
    id: 'sg_orf',
    label: 'Contagious Ecthyma (Orf / Sore Mouth)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['orf', 'sore mouth', 'ecthyma', 'lip scab', 'mouth crust', 'crusty lips', 'teat scab'],
    defaultVitals: 'Temp 102.6°F, Proliferative crusty scabs on lips & muzzle',
    chiefComplaint: 'Thick painful crusty scabs on lips, muzzle, and mouth corners preventing feeding/suckling.',
    clinicalHistory: 'Kids/lambs or grazing adults exposed to prickly thorny scrub or infected flockmates.',
    symptoms: 'Painful papules & thick brownish-grey cauliflower-like scabs on lips, gums, nostrils (and ewes’ teats), refusal to suckle or eat hard fodder, salivation.',
    clinicalFindings: 'Normal to mildly raised temp (102.4–103.5°F), proliferative verrucous crusts around mucocutaneous junction of lips that bleed easily if dislodged.',
    tentativeDiagnosis: 'Contagious Ecthyma (Orf — Parapoxvirus; Zoonotic caution)',
    sampleCollection: 'Scab scraping for clinical/EM/PCR confirmation if needed (handle with gloves — zoonotic).',
    confirmatoryDiagnosis: 'Confirmed clinically by pathognomonic proliferative lip/muzzle scabs (or PCR).',
    treatment: '1. Do NOT forcefully peel scabs; gently apply antiseptic Boroglycerine + Povidone-Iodine or Zinc oxide ointment.\n2. Broad-spectrum antibiotic spray/injection (Oxytetracycline / Amoxicillin) only if secondary bacterial infection or deep mastitis on teats.\n3. Inj. Meloxicam 1 ml IM for oral pain relief + Vitamin B-Complex.\n4. Provide soft gruel/mashed feed & assist kids with bottle/hand feeding.',
    prognosis: 'Good — Self-limiting condition resolving over 3–5 weeks with supportive soft feeding.',
    preventiveMeasures: 'Wear disposable gloves when handling lesions (zoonotic to humans), isolate affected animals, clear thorny pasture scrub, and disinfect feeders.',
  },
  {
    id: 'sg_foot_rot',
    label: 'Foot Rot (Infectious Pododermatitis)',
    speciesGroup: 'Sheep / Goat',
    keywords: ['foot rot', 'hoof rot', 'foul smell hoof', 'lameness goat', 'lameness sheep', 'interdigital', 'limping'],
    defaultVitals: 'Temp 103.0°F, Foul-smelling necrotic interdigital hoof lesions, Lameness',
    chiefComplaint: 'Severe limping/lameness, swollen warm hooves, and foul-smelling discharge between claws.',
    clinicalHistory: 'Flock kept on wet muddy bedding or damp monsoon pasture for prolonged periods.',
    symptoms: 'Sudden severe lameness in one or more legs, grazing on knees, heat & redness between hoof claws, characteristic foul necrotic odor, underrunning of hoof horn.',
    clinicalFindings: 'Interdigital skin hyperemic, ulcerated, and covered with grey foul-smelling exudate; separation of sole/wall horn in advanced cases.',
    tentativeDiagnosis: 'Infectious Foot Rot (Dichelobacter nodosus + Fusobacterium necrophorum)',
    sampleCollection: 'Interdigital exudate swab for Gram stain & anaerobic culture (clinical diagnosis).',
    confirmatoryDiagnosis: 'Confirmed by characteristic foul necrotic interdigital lesions and hoof horn underrunning.',
    treatment: '1. Clean hooves and carefully pare/trim away detached necrotic horn tissue.\n2. Footbath / soak in 10% Zinc Sulphate or 5% Copper Sulphate (or 3% Formalin) for 10–15 min.\n3. Inj. Oxytetracycline LA 20 mg/kg deep IM (repeat after 72 hrs) OR Penicillin-Streptomycin IM.\n4. Inj. Meloxicam 1–2 ml IM + move flock immediately to clean, dry elevated ground.',
    prognosis: 'Good — Rapid improvement within 5–7 days after hoof paring, footbath, and systemic antibiotics.',
    preventiveMeasures: 'Keep pens dry and clean, conduct routine hoof trimming, run regular Zinc Sulphate footbaths during monsoon, and cull chronic non-responders.',
  },

  // =========================================================================
  // Dogs & Cats
  // =========================================================================
  {
    id: 'pet_parvo',
    label: 'Canine Parvovirus (CPV) Gastroenteritis',
    speciesGroup: 'Dog / Cat',
    keywords: ['parvo', 'cpv', 'bloody diarrhoea dog', 'vomiting puppy', 'foul smell', 'unvaccinated pup', 'haemorrhagic'],
    defaultVitals: 'Temp 104.0°F, Capillary refill > 3 sec, Tachycardia, Severe dehydration',
    chiefComplaint: 'Severe projectile vomiting, foul-smelling bloody diarrhoea, and extreme dullness in puppy.',
    clinicalHistory: 'Puppy aged 2–6 months, unvaccinated or incomplete DHPPiL series; off-feed for 24–48 hours with rapid worsening.',
    symptoms: 'Repeated bilious/frothy vomiting, profuse tomato-soup-like haemorrhagic diarrhoea with distinct metallic fetid odor, extreme lethargy, rapid dehydration.',
    clinicalFindings: 'Rectal temp 103.5–104.8°F (or hypothermic in shock), pale sticky gums, CRT > 3 sec, sunken eyes, tucked painful abdomen with fluid-filled intestinal loops.',
    tentativeDiagnosis: 'Canine Parvovirus (CPV-2) Haemorrhagic Gastroenteritis',
    sampleCollection: 'Fresh Fecal Swab for CPV Rapid Antigen Test Kit + Whole Blood (EDTA) for CBC (Leukopenia/Neutropenia).',
    confirmatoryDiagnosis: 'Confirmed positive on CPV-2 Rapid Fecal Antigen Test with marked Leukopenia on CBC.',
    treatment: '1. Strict NPO (Nothing by mouth) until vomiting stops for 24 hrs.\n2. Aggressive IV Fluid Therapy: Ringer’s Lactate + DNS (with KCl/B-Complex supplementation) BID.\n3. Inj. Ondansetron 0.5 mg/kg IV/IM BID + Inj. Pantoprazole 1 mg/kg IV OD.\n4. Inj. Ceftriaxone 25 mg/kg IV BID + Inj. Metronidazole 15 mg/kg slow IV BID x 5 days.\n5. Gradual re-feeding with GI recovery diet + Probiotics once emesis ceases.',
    prognosis: 'Guarded — 75–85% survival rate with immediate intensive IV fluid & antiemetic therapy.',
    preventiveMeasures: 'Complete core puppy DHPPiL vaccination at 6, 9, and 12 weeks (+ annual boosters), isolate puppy from stray dogs/public ground until vaccinated, and disinfect home with 1:30 bleach solution.',
  },
  {
    id: 'pet_tick_fever',
    label: 'Canine Tick Fever (Ehrlichiosis / Babesiosis)',
    speciesGroup: 'Dog / Cat',
    keywords: ['tick fever', 'ehrlichia', 'babesia dog', 'nose bleed', 'epistaxis', 'low platelets', 'ticks', 'lethargy dog'],
    defaultVitals: 'Temp 104.2°F, Pale gums, Petechiae, Ticks present on coat',
    chiefComplaint: 'Recurrent high fever, loss of appetite, lethargy, pale gums, or nosebleeding with history of ticks.',
    clinicalHistory: 'Dog with recent or current brown dog tick infestation; intermittent dullness and weight loss over 4–10 days.',
    symptoms: 'High fluctuating fever, anorexia, weakness, pale or jaundiced gums, epistaxis (nosebleed) or skin petechiae, swollen lymph nodes, dark yellow/orange urine.',
    clinicalFindings: 'Rectal temp 103.8–105.0°F, pale mucosae, generalized lymphadenopathy, splenomegaly on abdominal palpation, ticks found between toes & ears.',
    tentativeDiagnosis: 'Canine Tick-Borne Hemoprotozoan / Rickettsial Fever (Ehrlichiosis / Babesiosis)',
    sampleCollection: 'Whole Blood (EDTA) for CBC (Platelet count & Hb) + Peripheral Blood Smear (Giemsa) + Rapid Snap 4Dx / Ehrlichia-Babesia Kit.',
    confirmatoryDiagnosis: 'Confirmed by severe Thrombocytopenia & Anaemia on CBC + Positive Ehrlichia canis / Babesia gibsoni-canis smear or Rapid Antibody/PCR test.',
    treatment: '1. Tab. Doxycycline 10 mg/kg PO once daily (after food) x 21–28 days.\n2. Inj. Imidocarb Dipropionate 6.6 mg/kg SC/IM (repeat after 14 days if Babesia positive) OR Diminazene (per weight).\n3. Oral Platelet & Liver Support (Papaya leaf extract + Silymarin + Hematinic) BD x 15 days.\n4. Inj. Meloxicam/Paracetamol if febrile + IV fluids if dehydrated + Spot-on/Oral tick controller.',
    prognosis: 'Good to Fair — Excellent recovery when Doxycycline course is completed for full 21–28 days.',
    preventiveMeasures: 'Maintain year-round monthly/quarterly tick prevention (Fluralaner / Afoxolaner / Fipronil spot-on), inspect ears/paws after walks, and treat kennel environment.',
  },
  {
    id: 'pet_dermatitis',
    label: 'Dermatitis / Mange / Fungal Skin Infection',
    speciesGroup: 'Dog / Cat',
    keywords: ['skin', 'itching', 'pruritus', 'mange', 'hair loss', 'alopecia', 'fungal', 'rash', 'dandruff', 'allergy'],
    defaultVitals: 'Temp 101.6°F, Erythema, Crusts & Alopecia on ears/paws/ventrum',
    chiefComplaint: 'Intense scratching/itching, hair loss patches, red skin rashes, and foul skin odor.',
    clinicalHistory: 'Gradual or sudden skin lesions starting on ear margins, elbows, paws, or belly; occasional wet coat or contact with stray animals.',
    symptoms: 'Persistent scratching/biting at skin, patchy alopecia, erythematous papules/pustules, dandruff/crusts, thickened hyperpigmented skin, ear shaking.',
    clinicalFindings: 'Normal rectal temp (101–102°F), pinnal-pedal reflex positive (if Sarcoptic), circular scaling plaques (if dermatophytosis) or greasy seborrhoea with secondary pyoderma.',
    tentativeDiagnosis: 'Infectious / Parasitic Dermatitis (Suspected Sarcoptic / Demodectic Mange, Pyoderma, or Dermatophytosis)',
    sampleCollection: 'Deep Skin Scraping (in 10% KOH / liquid paraffin for mite microscopy) + Acetate Tape Impression Smear + Wood’s Lamp / Fungal Culture.',
    confirmatoryDiagnosis: 'Confirmed via skin scraping microscopy identifying Sarcoptes/Demodex mites, Malassezia yeast, fungal hyphae, or bacterial cocci.',
    treatment: '1. Oral Isoxazoline chew (Fluralaner / Sarolaner / Afoxolaner) as per body weight (for mites/fleas).\n2. Medicated Bath with Ketoconazole 2% + Chlorhexidine 2% shampoo twice weekly (10-min contact time) x 4 weeks.\n3. Tab. Cephalexin 20 mg/kg PO BID x 14 days (if secondary bacterial pyoderma) + Tab. Cetirizine / Oclacitinib for itch relief.\n4. Oral Omega-3 & Omega-6 Fatty Acid + Zinc coat supplement daily x 30 days.',
    prognosis: 'Good — Skin and hair regrowth typically visible within 3–4 weeks of consistent therapy.',
    preventiveMeasures: 'Keep coat completely dry after baths/rain, wash pet bedding weekly in hot water, maintain monthly ectoparasite prevention, and avoid known food allergens.',
  },
  {
    id: 'pet_distemper',
    label: 'Canine Distemper (CDV)',
    speciesGroup: 'Dog / Cat',
    keywords: ['distemper', 'cdv', 'seizure', 'twitching', 'myoclonus', 'hardpad', 'eye discharge dog', 'coughing dog'],
    defaultVitals: 'Temp 104.0°F, Mucopurulent oculonasal discharge, Mild myoclonus',
    chiefComplaint: 'Thick greenish eye & nose discharge, coughing, fever, and rhythmic muscle twitching/fits.',
    clinicalHistory: 'Unvaccinated young dog with history of respiratory/GI illness 1–2 weeks earlier that briefly improved and relapsed.',
    symptoms: 'Biphasic fever, thick greenish-yellow ocular & nasal discharge, harsh dry cough, diarrhoea, thickened cracked footpads (hardpad), chewing-gum fits or limb twitching (myoclonus).',
    clinicalFindings: 'Rectal temp 103.5–104.5°F, purulent conjunctivitis & rhinitis, harsh lung sounds, hyperkeratosis of nose/footpads, neurological tremors/ataxia.',
    tentativeDiagnosis: 'Canine Distemper (CDV — Morbillivirus)',
    sampleCollection: 'Conjunctival & Nasal Swab for CDV Rapid Antigen Test / RT-PCR + EDTA Blood for CBC (Lymphopenia).',
    confirmatoryDiagnosis: 'Confirmed by positive Conjunctival Swab CDV Rapid Antigen Test / RT-PCR alongside characteristic systemic/neurological signs.',
    treatment: '1. No specific antiviral; intensive supportive therapy: IV Ringer’s Lactate + Multivitamins.\n2. Broad-spectrum antibiotic (Ceftriaxone / Amoxicillin-Clavulanate) x 7–10 days for secondary pneumonia.\n3. Neuro-support: Inj./Tab. Vitamin B1, B6, B12 (Methylcobalamin) + Vitamin C + Immune modulator.\n4. Anticonvulsants (Phenobarbital / Levetiracetam / Diazepam SOS) if seizures present + Antiseptic eye drops.',
    prognosis: 'Guarded to Grave — Fair if limited to early respiratory phase; guarded once neurological myoclonus/seizures develop.',
    preventiveMeasures: 'Strict core DHPPiL puppy vaccination (6, 9, 12 weeks) and annual boosters; isolate affected dogs strictly from unvaccinated pets.',
  },
  {
    id: 'pet_uti',
    label: 'Urinary Tract Infection / FLUTD (Dog & Cat)',
    speciesGroup: 'Dog / Cat',
    keywords: ['uti', 'urine', 'straining', 'blood in urine', 'hematuria', 'flutd', 'blocked cat', 'cystitis', 'stone'],
    defaultVitals: 'Temp 102.0°F, Firm tender urinary bladder on palpation',
    chiefComplaint: 'Straining to urinate, passing drops of blood-tinged urine, or frequent trips to litter box/outdoors.',
    clinicalHistory: 'Indoor cat on dry kibble with low water intake OR adult dog with recurrent urinary accidents & excessive genital licking.',
    symptoms: 'Stranguria (painful straining), pollakiuria (frequent small drops), hematuria (pink/red urine), vocalizing during urination, licking perineum.',
    clinicalFindings: 'Normal temp (or slightly raised); abdominal palpation checks whether bladder is small/thickened (cystitis) vs large/tense/distended (urethral obstruction — emergency!).',
    tentativeDiagnosis: 'Lower Urinary Tract Disease (Bacterial Cystitis / Urolithiasis / FLUTD)',
    sampleCollection: 'Mid-stream / Cystocentesis Urine Sample for Urinalysis (pH, Specific Gravity, Crystals/Struvite, RBC/WBC) & Culture Sensitivity + Abdominal USG/X-Ray.',
    confirmatoryDiagnosis: 'Confirmed via Urinalysis (bacteriuria, pyuria, struvite/oxalate crystals) & Bladder Ultrasonography.',
    treatment: '1. Relieve obstruction immediately via sterile urethral catheterization if bladder is blocked (emergency).\n2. Tab. Amoxicillin-Clavulanate 15 mg/kg PO BID (or Enrofloxacin) x 7–10 days.\n3. Oral Urinary Alkalinizer/Acidifier (per crystal type) + Cystone/Cranberry urinary support + Meloxicam/Prazosin for urethral spasm.\n4. Transition to prescription urinary wet diet & encourage high water intake.',
    prognosis: 'Good for uncomplicated bacterial UTI; Fair with strict dietary management for urolithiasis/FLUTD.',
    preventiveMeasures: 'Ensure constant fresh water (fountain for cats), feed wet/urinary-support diet, keep litter boxes clean & stress-free, and monitor daily urination.',
  },
  {
    id: 'pet_gastro',
    label: 'Acute Gastroenteritis / Indigestion (Dog & Cat)',
    speciesGroup: 'Dog / Cat',
    keywords: ['vomiting', 'loose stool', 'gastroenteritis', 'food poisoning', 'diarrhoea dog', 'cat vomiting', 'indigestion pet'],
    defaultVitals: 'Temp 102.2°F, Mild cranial abdominal discomfort, Mild dehydration',
    chiefComplaint: 'Sudden vomiting and loose stools after dietary indiscretion or table scraps.',
    clinicalHistory: 'Vaccinated adult dog/cat that scavenged garbage, spicy/oily human food, or underwent abrupt pet food brand change.',
    symptoms: '2–5 episodes of vomiting, soft to watery non-haemorrhagic stools, mild lethargy, reduced appetite, borborygmi (stomach gurgling).',
    clinicalFindings: 'Rectal temp 101.5–102.8°F, pink moist gums, mild abdominal tension, dehydration < 5%, active and responsive.',
    tentativeDiagnosis: 'Acute Dietary / Non-Specific Gastroenteritis',
    sampleCollection: 'Fecal Sample for Direct Smear & Flotation (to rule out Giardia / hookworms / coccidia if persistent > 48 hrs).',
    confirmatoryDiagnosis: 'Clinical Acute Gastroenteritis after ruling out viral enteritis (CPV) and intestinal parasitism.',
    treatment: '1. Short fasting (8–12 hrs food rest with small sips of pet ORS).\n2. Inj. Ondansetron 0.5 mg/kg IM/SC + Inj. Pantoprazole 1 mg/kg IV/SC.\n3. Oral Metronidazole 15 mg/kg PO BID x 5 days + Veterinary Probiotic sachet OD x 5 days.\n4. Bland diet (boiled rice + curd / boiled lean chicken or GI diet) in small frequent meals for 3 days.',
    prognosis: 'Good — Full recovery within 48–72 hours.',
    preventiveMeasures: 'Avoid spicy/oily table scraps, bones, and garbage scavenging; transition diets gradually over 7 days; deworm every 3 months.',
  },
  {
    id: 'pet_fpl',
    label: 'Feline Panleukopenia (FPL / Cat Distemper)',
    speciesGroup: 'Dog / Cat',
    keywords: ['panleukopenia', 'fpl', 'cat vomiting', 'cat diarrhoea', 'kitten fever', 'unvaccinated cat', 'feline parvo'],
    defaultVitals: 'Temp 104.2°F (or subnormal), Dehydration, Painful abdomen',
    chiefComplaint: 'Severe lethargy, repeated vomiting, watery/bloody diarrhoea, and refusal to eat in cat/kitten.',
    clinicalHistory: 'Unvaccinated kitten or young cat exposed to other cats/outdoor environment.',
    symptoms: 'Sudden high fever, hunching over water bowl without drinking, repeated frothy bile vomiting, foul watery or blood-streaked diarrhoea, extreme prostration.',
    clinicalFindings: 'Temp 104–105°F (hypothermic in late shock), sunken eyes, thickened fluid-filled painful bowel loops, marked leukopenia on CBC.',
    tentativeDiagnosis: 'Feline Panleukopenia (Feline Parvovirus)',
    sampleCollection: 'Fresh Fecal Swab for FPV/CPV Rapid Antigen Test + Whole Blood (EDTA) for CBC (severe Leukopenia).',
    confirmatoryDiagnosis: 'Confirmed positive on Fecal Parvo Antigen test alongside severe Panleukopenia on CBC.',
    treatment: '1. Aggressive IV Fluid Therapy (Ringer’s Lactate + Dextrose/KCl supplementation).\n2. Inj. Ondansetron / Maropitant SC/IV + Inj. Pantoprazole IV.\n3. Broad-spectrum IV antibiotic (Ceftriaxone / Amoxicillin-Clavulanate) to prevent bacterial sepsis.\n4. Inj. Vitamin B-Complex + careful enteral nutritional support once vomiting resolves.',
    prognosis: 'Guarded — Survival improves significantly with early intensive IV fluid & anti-emetic support.',
    preventiveMeasures: 'Complete core FVRCP kitten vaccination at 8, 12, and 16 weeks (+ annual/triennial boosters) and disinfect litter/surfaces with 1:30 bleach.',
  },
  {
    id: 'pet_otitis',
    label: 'Otitis Externa (Ear Infection / Ear Mites)',
    speciesGroup: 'Dog / Cat',
    keywords: ['ear', 'otitis', 'head shaking', 'ear scratching', 'ear discharge', 'ear smell', 'ear mite'],
    defaultVitals: 'Temp 101.6°F, Erythematous painful ear canal with dark/purulent exudate',
    chiefComplaint: 'Constant head shaking, scratching at ears, foul ear odor, and dark/yellow ear discharge.',
    clinicalHistory: 'Floppy-eared dog or outdoor cat; recent bath/swim moisture in ear or recurrent allergy.',
    symptoms: 'Frequent head tilting/shaking, pawing at ear pinna, pain when ear base is touched, brownish waxy (coffee-ground) or purulent discharge.',
    clinicalFindings: 'Normal temp; otoscopy shows inflamed, swollen external ear canal with dark ceruminous or foul purulent exudate; intact or inflamed tympanic membrane.',
    tentativeDiagnosis: 'Otitis Externa (Bacterial / Malassezia Yeast / Otodectes Ear Mites)',
    sampleCollection: 'Ear Swab Smear for Cytology (Gram/Diff-Quik for cocci/rods/yeast) & Mineral Oil mount for Otodectes mites.',
    confirmatoryDiagnosis: 'Confirmed on ear swab cytology identifying Malassezia yeast, bacterial rods/cocci, or ear mites.',
    treatment: '1. Gentle ear canal flush with Veterinary Ceruminolytic Ear Cleanser.\n2. Topical Ear Drops (Antibiotic + Antifungal + Steroid, e.g., Gentamicin-Clotrimazole-Betamethasone) 4–5 drops BID x 10–14 days.\n3. Spot-on Selamectin/Moxidectin or Isoxazoline chew if ear mites confirmed.\n4. Short oral anti-inflammatory/antihistamine + E-collar if scratching causes aural hematoma.',
    prognosis: 'Good — Resolves in 10–14 days with thorough ear cleaning and full drop course.',
    preventiveMeasures: 'Dry ears thoroughly after baths/swimming, avoid cotton swabs deep in ear canal, and manage underlying skin/food allergies.',
  },

  // =========================================================================
  // Poultry
  // =========================================================================
  {
    id: 'poultry_coccidiosis',
    label: 'Poultry Coccidiosis',
    speciesGroup: 'Poultry',
    keywords: ['coccidiosis', 'bloody droppings', 'poultry', 'broiler', 'chicks', 'huddled', 'wet litter', 'chicken'],
    defaultVitals: 'Flock huddled under brooder, Pale combs, Blood-tinged droppings',
    chiefComplaint: 'Bloody/mucoid droppings, ruffled feathers, huddled chicks, and sudden spike in flock mortality.',
    clinicalHistory: 'Broiler or grower flock aged 2–6 weeks; damp/caked litter around leaky drinkers; poor anticoccidial coverage.',
    symptoms: 'Reddish-brown or bloody droppings, drooping wings, ruffled feathers, pale combs/wattles, huddling together, reduced feed intake, sudden deaths.',
    clinicalFindings: 'Flock morbidity 20–40%; pale dehydrated carcasses; post-mortem shows ballooned ceca filled with dark blood (E. tenella) or pinpoint white/red petechiae in intestinal mucosa.',
    tentativeDiagnosis: 'Avian Coccidiosis (Eimeria spp. — Caecal / Intestinal)',
    sampleCollection: 'Fresh Fecal Droppings & Intestinal Mucosal Scraping (for Oocyst Microscopy) + 2–3 Moribund/Dead Birds for Post-Mortem.',
    confirmatoryDiagnosis: 'Confirmed by abundant Eimeria oocysts on mucosal scraping microscopy and pathognomonic haemorrhagic caecal lesions on PM.',
    treatment: '1. Amprolium 20% soluble powder (1 g/L drinking water) OR Toltrazuril 2.5% (1 ml/L water) x 3–5 days.\n2. Vitamin K3 + Vitamin A & B-Complex in drinking water x 5 days (controls mucosal bleeding & promotes gut healing).\n3. Oral Electrolytes & Probiotic/Liver tonic post-treatment.\n4. Immediately replace wet caked litter with dry bedding.',
    prognosis: 'Good if medicated promptly across entire flock water supply and litter is dried.',
    preventiveMeasures: 'Maintain dry friable litter (< 25% moisture), fix leaking drinkers, include coccidiostat in starter/grower feed, and practice all-in/all-out disinfection with ammonia/lime.',
  },
  {
    id: 'poultry_ranikhet_crd',
    label: 'Ranikhet Disease (ND) / Respiratory CRD',
    speciesGroup: 'Poultry',
    keywords: ['ranikhet', 'newcastle', 'crd', 'gasping', 'greenish diarrhoea', 'twisted neck', 'torticollis', 'egg drop', 'poultry cough'],
    defaultVitals: 'Flock gasping/rales, Greenish watery droppings, Drop in egg yield',
    chiefComplaint: 'Gasping, sneezing, greenish watery diarrhoea, twisted neck, and sharp drop in egg production.',
    clinicalHistory: 'Backyard or commercial layer/broiler flock with missed Lasota/R2B booster or recent cold stress & biosecurity breach.',
    symptoms: 'Laboured open-mouth gasping, tracheal rales, swollen eyes/sinuses, bright greenish watery diarrhoea, wing paralysis or twisted neck (torticollis), soft-shelled eggs.',
    clinicalFindings: 'High flock morbidity/mortality; PM shows pinpoint haemorrhages on proventriculus papillae, cecal tonsil ulcers (ND), or cheesy airsacculitis & fibrinous pericarditis (CRD/E. coli).',
    tentativeDiagnosis: 'Suspected Newcastle (Ranikhet) Disease and/or Chronic Respiratory Disease (Mycoplasma / E. coli)',
    sampleCollection: 'Cloacal & Tracheal Swabs + Serum (for ND HI Titre / RT-PCR) + 2–3 Fresh Carcasses for Post-Mortem.',
    confirmatoryDiagnosis: 'Confirmed by characteristic proventricular haemorrhages on PM, elevated HI Titre / RT-PCR, and bacterial sensitivity for CRD.',
    treatment: '1. No specific antiviral for ND; immediate Tylosin Tartrate or Enrofloxacin 10% in drinking water x 5 days (controls secondary CRD/E. coli).\n2. Electrolytes + Vitamin C + Vitamin E-Selenium immunomodulator in water x 5 days.\n3. Fogging/aerial disinfection with safe Virucidal disinfectant (Glutaraldehyde/QAC) & strict culling of severely paralysed birds.',
    prognosis: 'Guarded in virulent Ranikhet outbreaks; Favourable in uncomplicated CRD with early macrolide/fluoroquinolone therapy.',
    preventiveMeasures: 'Strictly follow poultry vaccination calendar (F1/Lasota at Day 5–7, Booster Day 21–28, R2B at Week 8), enforce footbaths, restrict wild birds/visitors, and sanitize water lines.',
  },
  {
    id: 'poultry_ibd',
    label: 'Infectious Bursal Disease (IBD / Gumboro)',
    speciesGroup: 'Poultry',
    keywords: ['gumboro', 'ibd', 'bursal', 'white diarrhoea poultry', 'vent pecking', 'chicks 3 weeks', 'bursa'],
    defaultVitals: 'Shivering huddled chicks, Whitish watery droppings, Vent pecking',
    chiefComplaint: 'Sudden dullness, shivering, white watery droppings, and vent pecking in 3–6 week old chicks.',
    clinicalHistory: 'Broiler or pullet flock aged 2–6 weeks with missed or poorly timed IBD intermediate/hot vaccine.',
    symptoms: 'Acute depression, ruffled feathers, trembling/prostration, chalky white watery diarrhoea soiling vent feathers, vent pecking, sudden spike in mortality.',
    clinicalFindings: 'High flock morbidity; post-mortem shows swollen/edematous/haemorrhagic Bursa of Fabricius, pectoral/thigh muscle ecchymoses, and urate nephrosis in kidneys.',
    tentativeDiagnosis: 'Infectious Bursal Disease (IBD / Gumboro — Birnavirus)',
    sampleCollection: 'Bursa of Fabricius tissue & Serum from affected/dead birds (for AGID / ELISA / RT-PCR & PM evaluation).',
    confirmatoryDiagnosis: 'Confirmed by pathognomonic bursal edema/haemorrhage + thigh muscle haemorrhages on PM and IBD ELISA/PCR.',
    treatment: '1. No specific antiviral; minimize stress and avoid harsh antibiotics unless secondary E. coli sepsis occurs.\n2. Oral Electrolytes + Vitamin C + Vitamin E-Selenium + Amino acid immune booster in drinking water x 5 days.\n3. Kidney flush (Sodium bicarbonate / Nephro-tonic) if urate deposits seen on PM + gentle Vitamin AD3E support.',
    prognosis: 'Fair to Guarded — Flock mortality typically peaks in 3–5 days and subsides; survivors may have immunosuppression.',
    preventiveMeasures: 'Strict IBD vaccination schedule (Day 14 & Day 21–24 based on maternal antibody titre), thorough all-in/all-out Virucidal shed sanitization, and dry litter.',
  },
  {
    id: 'poultry_colibacillosis',
    label: 'Avian Colibacillosis / Fowl Cholera',
    speciesGroup: 'Poultry',
    keywords: ['colibacillosis', 'e coli poultry', 'fowl cholera', 'pasteurella poultry', 'swollen wattle', 'airsacculitis', 'yolk sac'],
    defaultVitals: 'Ruffled birds, Mucopurulent nasal/oral discharge, Drop in feed intake',
    chiefComplaint: 'Increased flock mortality, dull birds, respiratory signs, swollen wattles/joints, or chick navel infection.',
    clinicalHistory: 'Poor ventilation/ammonia buildup, contaminated drinking water, or concurrent stress in broilers/layers.',
    symptoms: 'Lethargy, drooping wings, yellowish/greenish diarrhoea, swollen hot wattles/face (Fowl Cholera), laboured breathing, yolk-sac omphalitis in young chicks.',
    clinicalFindings: 'Post-mortem shows characteristic fibrinous pericarditis, perihepatitis (white film over liver & heart), cheesy airsacculitis, or pinpoint necrotic foci on liver.',
    tentativeDiagnosis: 'Avian Colibacillosis (E. coli) / Fowl Cholera (Pasteurella multocida)',
    sampleCollection: 'Liver / Heart Blood / Air-sac Swabs from fresh carcasses for Bacterial Culture & Antibiotic Sensitivity (ABST).',
    confirmatoryDiagnosis: 'Confirmed by fibrinous polyserositis on PM and bacterial isolation with ABST.',
    treatment: '1. Enrofloxacin 10% OR Amoxicillin / Doxycycline-Colistin in drinking water (guided by ABST) x 5 days.\n2. Water acidification & sanitization (Chlorine dioxide / Organic acids) + Oral Liver & Kidney tonic.\n3. Vitamin C + Electrolytes in water & immediate correction of shed ventilation/ammonia.',
    prognosis: 'Good with prompt ABST-guided water medication and water hygiene correction.',
    preventiveMeasures: 'Maintain clean sanitized drinking lines, optimal shed ventilation (< 20 ppm ammonia), strict rodent control (for Fowl Cholera), and biosecurity.',
  },

  // =========================================================================
  // Other Livestock (Equine, Swine, Rabbit)
  // =========================================================================
  {
    id: 'other_equine_colic',
    label: 'Equine Colic (Abdominal Pain / Impaction)',
    speciesGroup: 'Other Livestock',
    keywords: ['colic', 'horse pain', 'equine', 'rolling', 'pawing', 'flank biting', 'impaction', 'constipation horse'],
    defaultVitals: 'Pulse 68/min, Sweating, Pawing & looking at flanks, Reduced gut sounds',
    chiefComplaint: 'Horse/pony pawing ground, looking at flanks, rolling repeatedly, sweating, and refusing feed/water.',
    clinicalHistory: 'Abrupt feed change, coarse dry straw with low water intake, heavy work, or missed deworming.',
    symptoms: 'Restlessness, pawing, stretching out, curling upper lip (Flehmen), rolling violently, patchy sweating, absence of fresh dung piles.',
    clinicalFindings: 'Elevated heart rate (60–80+ bpm — key severity indicator), dark/congested gums if toxic, reduced/absent borborygmi on abdominal auscultation, rectal exam checks impaction.',
    tentativeDiagnosis: 'Acute Equine Colic (Spasmodic / Gas / Impaction Colic)',
    sampleCollection: 'Nasogastric intubation (check gastric reflux) + PCV/Total Protein (hydration status) + Fecal egg check.',
    confirmatoryDiagnosis: 'Confirmed by clinical pain assessment, abdominal auscultation, nasogastric check & rectal palpation.',
    treatment: '1. Emergency analgesic: Inj. Flunixin Meglumine 1.1 mg/kg IV (avoid masking surgical strangulation; assess HR/gums first).\n2. Pass Nasogastric (NG) tube to relieve gas/reflux and administer Liquid Paraffin (2–4 L) + Warm Water/Electrolytes if no reflux.\n3. IV Ringer’s Lactate (10–20 L) for dehydration/impaction softening + gentle hand-walking if safe.\n4. Refer immediately for colic surgery if persistent uncontrollable pain or HR > 80/min.',
    prognosis: 'Good for simple spasmodic/mild impaction colic; Guarded if strangulating lesion suspected.',
    preventiveMeasures: 'Provide constant clean drinking water, feed small frequent forage meals, avoid sudden grain changes, maintain regular dental floating & strongyle deworming.',
  },
  {
    id: 'other_equine_strangles',
    label: 'Equine Strangles (Streptococcus equi)',
    speciesGroup: 'Other Livestock',
    keywords: ['strangles', 'horse fever', 'nasal pus horse', 'throat abscess horse', 'equine cough', 'swollen jaw horse'],
    defaultVitals: 'Temp 104.5°F, Thick yellow nasal discharge, Submandibular lymph node abscess',
    chiefComplaint: 'High fever, thick creamy yellow nasal discharge, difficulty swallowing, and swollen throat glands in horse/donkey.',
    clinicalHistory: 'Recent travel, fair/market exposure, or new equine arrival 5–14 days prior.',
    symptoms: 'High fever (104–106°F), lethargy, anorexia, extended head/neck posture, thick mucopurulent bilateral nasal discharge, hot painful swelling under jaw/throat.',
    clinicalFindings: 'Rectal temp 104–105.5°F, markedly enlarged fluctuant submandibular & retropharyngeal lymph nodes (abscessation), pharyngeal stridor.',
    tentativeDiagnosis: 'Equine Strangles (Streptococcus equi subsp. equi)',
    sampleCollection: 'Nasal / Abscess Pus Swab for Bacterial Culture & PCR.',
    confirmatoryDiagnosis: 'Confirmed by isolation/PCR of beta-haemolytic Streptococcus equi from nasal discharge or lymph node exudate.',
    treatment: '1. Strict isolation; warm compresses/poultice on maturing submandibular abscesses until ready to lance & flush with dilute Povidone-iodine.\n2. Inj. Flunixin Meglumine / Phenylbutazone for fever & swallowing comfort + wet mashes/soft grass at chest height.\n3. Inj. Procaine Penicillin G (indicated in severe systemic cases, respiratory distress, or pre-abscess fever; consult carefully during abscess maturation).\n4. Disinfect all buckets, halters & grooming gear strictly.',
    prognosis: 'Good — Most horses recover fully in 3–4 weeks with isolation and abscess drainage.',
    preventiveMeasures: 'Quarantine new horses for 21 days, isolate sick equines immediately with dedicated handlers/gear, and disinfect stables thoroughly.',
  },
  {
    id: 'other_swine_erysipelas',
    label: 'Swine Erysipelas / Acute Septicemia (Pig)',
    speciesGroup: 'Other Livestock',
    keywords: ['pig', 'swine', 'erysipelas', 'diamond skin', 'red patches pig', 'pig fever', 'swollen joints pig'],
    defaultVitals: 'Temp 106.0°F, Raised diamond-shaped red skin plaques, Stiff gait',
    chiefComplaint: 'High fever, refusal to eat, stiff painful walking, and characteristic red/purple diamond-shaped skin blotches in pig.',
    clinicalHistory: 'Unvaccinated grower/finisher pig during warm humid weather or sudden temperature fluctuation.',
    symptoms: 'Acute high fever (105–107°F), squealing when touched, stiff stilted gait, swollen joints, raised pink-to-purple rhomboid ("diamond skin") plaques on back/flanks.',
    clinicalFindings: 'Rectal temp 105.5–106.5°F, pathognomonic rhomboid erythematous dermal lesions, warm swollen carpal/tarsal joints in subacute/chronic phase.',
    tentativeDiagnosis: 'Swine Erysipelas (Erysipelothrix rhusiopathiae)',
    sampleCollection: 'Whole Blood (EDTA) & Skin/Joint Aspirate for Culture + Rule out Classical/African Swine Fever.',
    confirmatoryDiagnosis: 'Confirmed by characteristic diamond skin lesions, rapid response to Penicillin, and bacterial isolation.',
    treatment: '1. Drug of choice: Inj. Penicillin G (Procaine/Benzathine Penicillin) 20,000–40,000 IU/kg IM once/twice daily x 3–5 days.\n2. Inj. Meloxicam 0.4 mg/kg IM for fever & joint pain.\n3. Herd water medication (Amoxicillin) if multiple growers affected + strict biosecurity.',
    prognosis: 'Good — Dramatic improvement within 24–48 hours of early Penicillin therapy.',
    preventiveMeasures: 'Routine Swine Erysipelas vaccination of breeding stock & growers, quarantine new pigs, and maintain dry sanitized sties.',
  },
  {
    id: 'other_rabbit_mange_snuffles',
    label: 'Rabbit Ear Mange & Snuffles (Pasteurellosis)',
    speciesGroup: 'Other Livestock',
    keywords: ['rabbit', 'ear crust rabbit', 'snuffles', 'rabbit sneeze', 'mange rabbit', 'head tilt rabbit'],
    defaultVitals: 'Thick crusty exudate inside ear pinnae / White nasal discharge',
    chiefComplaint: 'Thick crusty scabs inside rabbit ears, head shaking, or sneezing with white nasal discharge.',
    clinicalHistory: 'Caged/hutch rabbit with damp bedding or contact with affected rabbits.',
    symptoms: 'Heavy yellowish-brown crusts filling ear canal (Psoroptes cuniculi), intense ear scratching, OR sneezing, matted wet front paws & thick white nasal discharge (Pasteurella).',
    clinicalFindings: 'Proliferative ear canal crusts bleeding if scraped (Ear Canker); moist rales & purulent rhinitis in Snuffles.',
    tentativeDiagnosis: 'Rabbit Ear Canker (Psoroptes Mange) / Pasteurellosis (Snuffles)',
    sampleCollection: 'Ear Crust Scraping in mineral oil (mite microscopy) or Nasal Swab for Culture & Sensitivity (avoid oral penicillins in rabbits!).',
    confirmatoryDiagnosis: 'Confirmed by Psoroptes mites on ear scraping microscopy or Pasteurella multocida nasal culture.',
    treatment: '1. For Ear Mange: Inj. Ivermectin 0.4 mg/kg SC (repeat at Day 14) or Selamectin spot-on + mineral oil to soften crusts gently.\n2. For Snuffles: Rabbit-safe antibiotic ONLY — Enrofloxacin 10 mg/kg PO/SC BID or Trimethoprim-Sulfa x 10–14 days (NEVER give oral Amoxicillin/Lincomycin/Clindamycin to rabbits — fatal dysbiosis!).\n3. Meloxicam 0.3 mg/kg PO/SC + clean well-ventilated cage.',
    prognosis: 'Good for Ear Mange; Fair to Guarded for chronic Pasteurella Snuffles.',
    preventiveMeasures: 'Keep hutches clean, dry, and ammonia-free; quarantine new rabbits for 21 days; treat all in-contact rabbits for mites.',
  },
];

/**
 * Return ONLY clinical protocols belonging to the selected animal category.
 */
export function getProtocolsForCategory(animalCategory: string): {
  recommended: VetClinicalProtocol[];
  others: VetClinicalProtocol[];
} {
  const cat = (animalCategory || '').toLowerCase();
  let targetGroup: VetClinicalProtocol['speciesGroup'] = 'Cattle / Buffalo';
  if (cat.includes('cattle') || cat.includes('buffalo') || cat.includes('dairy') || cat.includes('cow')) {
    targetGroup = 'Cattle / Buffalo';
  } else if (cat.includes('sheep') || cat.includes('goat') || cat.includes('small ruminant')) {
    targetGroup = 'Sheep / Goat';
  } else if (cat.includes('dog') || cat.includes('cat') || cat.includes('pet')) {
    targetGroup = 'Dog / Cat';
  } else if (cat.includes('poultry') || cat.includes('broiler') || cat.includes('layer') || cat.includes('bird')) {
    targetGroup = 'Poultry';
  } else if (
    cat.includes('other') ||
    cat.includes('equine') ||
    cat.includes('horse') ||
    cat.includes('swine') ||
    cat.includes('pig') ||
    cat.includes('rabbit')
  ) {
    targetGroup = 'Other Livestock';
  }

  const recommended = VET_CLINICAL_PROTOCOLS.filter((p) => p.speciesGroup === targetGroup);
  return { recommended, others: [] };
}

/**
 * Find the best matching clinical protocol from free text within the selected animal category only.
 */
export function findMatchingClinicalProtocol(
  queryText: string,
  animalCategory: string
): VetClinicalProtocol | null {
  const q = queryText.trim().toLowerCase();
  if (q.length < 3) return null;

  const { recommended } = getProtocolsForCategory(animalCategory);

  let best: VetClinicalProtocol | null = null;
  let bestScore = 0;

  for (const protocol of recommended) {
    let score = 0;
    if (protocol.label.toLowerCase().includes(q)) score += 6;
    for (const kw of protocol.keywords) {
      if (q.includes(kw) || kw.includes(q)) {
        score += kw.length >= 6 ? 5 : 3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = protocol;
    }
  }

  return bestScore >= 3 ? best : null;
}

/**
 * Build a ClinicalCaseSheetData object from an existing VetConsultation record,
 * maintaining graceful fallback for older consultations created before the 10-box fields.
 */
export function extractClinicalCaseSheet(c?: {
  chiefComplaint?: string;
  clinicalHistory?: string;
  symptoms?: string;
  clinicalFindings?: string;
  vitals?: string;
  tentativeDiagnosis?: string;
  sampleCollection?: string;
  confirmatoryDiagnosis?: string;
  diagnosis?: string;
  treatment?: string;
  prescription?: string;
  prognosis?: string;
  preventiveMeasures?: string;
} | null): ClinicalCaseSheetData {
  if (!c) return { ...EMPTY_CLINICAL_CASE_SHEET };
  return {
    chiefComplaint: c.chiefComplaint || '',
    clinicalHistory: c.clinicalHistory || '',
    symptoms: c.symptoms || '',
    clinicalFindings: c.clinicalFindings || c.vitals || '',
    tentativeDiagnosis: c.tentativeDiagnosis || c.diagnosis || '',
    sampleCollection: c.sampleCollection || '',
    confirmatoryDiagnosis: c.confirmatoryDiagnosis || '',
    treatment: c.treatment || c.prescription || '',
    prognosis: c.prognosis || '',
    preventiveMeasures: c.preventiveMeasures || '',
  };
}
