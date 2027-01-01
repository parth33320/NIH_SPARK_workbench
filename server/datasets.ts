/**
 * In-memory datasets derived directly from spark-2026 fixtures and unit tests:
 * - DEFAULT_VOCAB_INDEX from dbgap/task67_normalize.py
 * - Studies, tables, and variables from tests/test_dbgap_phase1.py & tests/test_task100_parser.py
 * - PubMed/PMC articles from tests/test_pubmed.py
 */

export interface VocabEntry {
  code: string;
  vocab: 'LOINC' | 'RxNorm' | 'SNOMED_CT' | 'UMLS';
  domain: 'lab_test' | 'medication' | 'condition' | 'demographic';
  label: string;
  synonyms: string[];
  allowed_units: string[];
  also_maps_to?: Array<{ vocab: 'LOINC' | 'RxNorm' | 'SNOMED_CT' | 'UMLS'; code: string; label: string }>;
}

export interface StudyRecord {
  phs: string;
  accession: string | null;
  title: string;
  description: string;
  main_disease: string;
  consent_codes: string[];
  modalities: string[];
  design_terms: string[];
  search_extra?: string;
}

export interface VariableRecord {
  phv: string;
  pht: string;
  phs: string;
  name: string;
  description: string;
  units: string;
  value_codes?: Record<string, string>;
  is_age?: boolean;
  age_min_years?: number | null;
  age_max_years?: number | null;
  age_unit_basis?: string;
}

export interface TableMeta {
  pht: string;
  phs: string;
  name: string;
  description: string;
}

export interface ArticleRecord {
  doc_id: string;
  pmcid: string | null;
  pmid: string | null;
  pub_year: number;
  pub_month: number;
  pub_type: string;
  journal: string;
  title: string;
  abstract: string;
  methods: string;
  results: string;
  in_challenge_pmcids: boolean;
  is_retracted?: boolean;
}

export const DEFAULT_VOCAB_INDEX: VocabEntry[] = [
  {
    code: 'LOINC:2339-0',
    vocab: 'LOINC',
    domain: 'lab_test',
    label: 'Glucose [Mass/volume] in Blood',
    synonyms: ['fasting blood glucose', 'glucose', 'fbg', 'blood sugar', 'serum glucose'],
    allowed_units: ['mg/dl', 'mmol/l'],
  },
  {
    code: 'LOINC:2093-3',
    vocab: 'LOINC',
    domain: 'lab_test',
    label: 'Cholesterol [Mass/volume] in Serum or Plasma',
    synonyms: ['total cholesterol', 'cholesterol', 'chol'],
    allowed_units: ['mg/dl', 'mmol/l'],
  },
  {
    code: 'LOINC:8480-6',
    vocab: 'LOINC',
    domain: 'lab_test',
    label: 'Systolic blood pressure',
    synonyms: ['systolic blood pressure', 'sbp', 'sys bp'],
    allowed_units: ['mmhg'],
  },
  {
    code: 'RxNorm:6809',
    vocab: 'RxNorm',
    domain: 'medication',
    label: 'Metformin',
    synonyms: ['metformin', 'glucophage', 'metformin hydrochloride'],
    allowed_units: ['mg', 'tablet', ''],
  },
  {
    code: 'RxNorm:83367',
    vocab: 'RxNorm',
    domain: 'medication',
    label: 'Atorvastatin',
    synonyms: ['atorvastatin', 'lipitor', 'statin'],
    allowed_units: ['mg', 'tablet', ''],
  },
  {
    code: 'SNOMED:44054006',
    vocab: 'SNOMED_CT',
    domain: 'condition',
    label: 'Type 2 diabetes mellitus',
    synonyms: ['type 2 diabetes', 't2d', 't2dm', 'diabetes mellitus type 2', 'non-insulin dependent diabetes'],
    allowed_units: [''],
  },
  {
    code: 'SNOMED:38341003',
    vocab: 'SNOMED_CT',
    domain: 'condition',
    label: 'Hypertensive disorder',
    synonyms: ['hypertension', 'htn', 'high blood pressure'],
    allowed_units: [''],
  },
  {
    code: 'UMLS:C0001779',
    vocab: 'UMLS',
    domain: 'demographic',
    label: 'Age',
    synonyms: ['age', 'age at enrollment', 'subject age', 'age_yrs'],
    allowed_units: ['years', 'yrs', 'yr', 'months', ''],
    also_maps_to: [
      { vocab: 'SNOMED_CT', code: 'SNOMED:424144002', label: 'Current chronological age' },
    ],
  },
  {
    code: 'UMLS:C0036864',
    vocab: 'UMLS',
    domain: 'demographic',
    label: 'Biological Sex',
    synonyms: ['sex', 'gender', 'biological sex'],
    allowed_units: [''],
  },
];

export const TABLES_META: TableMeta[] = [
  {
    pht: 'pht000222',
    phs: 'phs000111',
    name: 'Lab_Biomarkers',
    description: 'Fasting serum glucose and lipid measurements',
  },
  {
    pht: 'pht000990',
    phs: 'phs000999',
    name: 'Demographics',
    description: 'Pediatric cohort demographics',
  },
];

export const STUDIES: StudyRecord[] = [
  {
    phs: 'phs000111',
    accession: 'phs000111.v2.p1',
    title: 'Genetics of Type 2 Diabetes Cohort',
    description: 'Whole genome sequencing of adult subjects with type 2 diabetes.',
    main_disease: 'Type 2 Diabetes',
    consent_codes: ['GRU'],
    modalities: ['WGS'],
    design_terms: ['Cohort'],
  },
  {
    phs: 'phs000999',
    accession: 'phs000999.v1.p1',
    title: 'Pediatric Hypertension Exome Study',
    description: 'Whole exome sequencing of pediatric hypertension patients.',
    main_disease: 'Hypertension',
    consent_codes: ['HMB'],
    modalities: ['WXS'],
    design_terms: [],
  },
  {
    phs: 'phs100001',
    accession: 'phs100001.v1.p1',
    title: 'Pembrolizumab in advanced melanoma',
    description: 'A study of pembrolizumab immunotherapy in melanoma patients.',
    main_disease: 'Melanoma',
    consent_codes: ['GRU'],
    modalities: ['WXS'],
    design_terms: ['Interventional'],
  },
  {
    phs: 'phs100002',
    accession: 'phs100002.v1.p1',
    title: 'Melanoma observational cohort',
    description: 'A study.',
    main_disease: 'Melanoma',
    consent_codes: ['GRU'],
    modalities: ['WGS'],
    design_terms: ['Observational', 'Cohort'],
  },
  {
    phs: 'phs100003',
    accession: 'phs100003.v1.p1',
    title: 'Pembrolizumab in childhood leukemia',
    description: 'A study.',
    main_disease: 'Leukemia',
    consent_codes: ['GRU'],
    modalities: ['WXS'],
    design_terms: [],
  },
  {
    phs: 'phs100004',
    accession: 'phs100004.v1.p1',
    title: 'Pediatric asthma airway expression',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
  {
    phs: 'phs100005',
    accession: 'phs100005.v1.p1',
    title: 'Adult asthma airway expression',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
  {
    phs: 'phs100006',
    accession: 'phs100006.v1.p1',
    title: 'Pediatric asthma genomes',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['WGS'],
    design_terms: [],
  },
  {
    phs: 'phs100007',
    accession: 'phs100007.v1.p1',
    title: 'Immunotherapy response in carcinoma',
    description: 'A study evaluating immunotherapy response.',
    main_disease: 'Carcinoma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
  {
    phs: 'phs100008',
    accession: 'phs100008.v1.p1',
    title: 'Pembrolizumab in melanoma',
    description: 'A study with no numeric age summary.',
    main_disease: 'Melanoma',
    consent_codes: ['GRU'],
    modalities: ['WXS'],
    design_terms: [],
  },
  {
    phs: 'phs100009',
    accession: 'phs100009.v1.p1',
    title: 'Children with asthma airway expression',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
  {
    phs: 'phs100010',
    accession: 'phs100010.v1.p1',
    title: 'Asthma airway expression',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
  {
    phs: 'phs100011',
    accession: 'phs100011.v1.p1',
    title: 'Human Epidemiology and Response to SARS-CoV-2',
    description: 'Participants include people with asthma and other conditions.',
    main_disease: 'COVID-19',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: ['Case-Control'],
    search_extra: 'genotype platform affymetrix axiom gw lat',
  },
  {
    phs: 'phs100012',
    accession: 'phs100012.v1.p1',
    title: 'Asthma in young adults',
    description: 'A study.',
    main_disease: 'Asthma',
    consent_codes: ['GRU'],
    modalities: ['RNA-Seq'],
    design_terms: [],
  },
];

export const VARIABLES: VariableRecord[] = [
  {
    phv: 'phv000333',
    pht: 'pht000222',
    phs: 'phs000111',
    name: 'FBG_VAL',
    description: 'Fasting blood glucose measurement',
    units: 'mg/dL',
  },
  {
    phv: 'phv000334',
    pht: 'pht000222',
    phs: 'phs000111',
    name: 'AGE_ENROLL',
    description: 'Subject age at enrollment',
    units: 'years',
    is_age: true,
    age_min_years: 21,
    age_max_years: 82,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv000335',
    pht: 'pht000222',
    phs: 'phs000111',
    name: 'GLUCOSE_BAD_UNIT',
    description: 'Fasting blood glucose',
    units: 'kg',
  },
  {
    phv: 'phv000991',
    pht: 'pht000990',
    phs: 'phs000999',
    name: 'AGE_YR',
    description: 'Age in years',
    units: 'years',
    is_age: true,
    age_min_years: 4,
    age_max_years: 16,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000101',
    pht: 'pht000001',
    phs: 'phs100001',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 30,
    age_max_years: 80,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000201',
    pht: 'pht000001',
    phs: 'phs100002',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 20,
    age_max_years: 70,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000301',
    pht: 'pht000001',
    phs: 'phs100003',
    name: 'AGE',
    description: 'Age',
    units: 'months',
    is_age: true,
    age_min_years: 2,
    age_max_years: 10,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000401',
    pht: 'pht000001',
    phs: 'phs100004',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 3,
    age_max_years: 15,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000501',
    pht: 'pht000001',
    phs: 'phs100005',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 20,
    age_max_years: 60,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000601',
    pht: 'pht000001',
    phs: 'phs100006',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 4,
    age_max_years: 12,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10000701',
    pht: 'pht000001',
    phs: 'phs100007',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 35,
    age_max_years: 85,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv99900001',
    pht: 'pht000001',
    phs: 'phs100007',
    name: 'TX_DRUG',
    description: 'Received pembrolizumab (Keytruda) infusion',
    units: '',
  },
  {
    phv: 'phv10001101',
    pht: 'pht000001',
    phs: 'phs100011',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 0,
    age_max_years: 80,
    age_unit_basis: 'reported',
  },
  {
    phv: 'phv10001201',
    pht: 'pht000001',
    phs: 'phs100012',
    name: 'AGE',
    description: 'Age',
    units: 'years',
    is_age: true,
    age_min_years: 23,
    age_max_years: 33,
    age_unit_basis: 'reported',
  },
];

export const RAW_ARTICLES: ArticleRecord[] = [
  {
    doc_id: 'PMC1001',
    pmcid: 'PMC1001',
    pmid: '31000001',
    pub_year: 2021,
    pub_month: 5,
    pub_type: 'Randomized Controlled Trial',
    journal: 'New England Journal of Medicine',
    title: 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction',
    abstract:
      'In this phase 3 randomized trial, dapagliflozin significantly reduced worsening heart failure or cardiovascular death.',
    methods:
      'We randomly assigned 4744 patients with heart failure to receive dapagliflozin or placebo.',
    results:
      'Dapagliflozin significantly reduced the primary composite outcome with HR=0.74 and p<0.001.',
    in_challenge_pmcids: true,
  },
  {
    doc_id: 'PMC1002',
    pmcid: 'PMC1002',
    pmid: '35000002',
    pub_year: 2024,
    pub_month: 2,
    pub_type: 'Review',
    journal: 'Cardiology Reviews',
    title: 'A Narrative Review of Dapagliflozin After FDA Approval for Heart Failure',
    abstract:
      'Following FDA approval for heart failure, dapagliflozin has been widely adopted in clinical guidelines.',
    methods: 'Narrative literature overview.',
    results: 'Guidelines recommend SGLT2 inhibitors for heart failure.',
    in_challenge_pmcids: true,
  },
  {
    doc_id: 'PMC1003',
    pmcid: 'PMC1003',
    pmid: '36000003',
    pub_year: 2025,
    pub_month: 6,
    pub_type: 'Clinical Trial',
    journal: 'Journal of Cardiac Trials',
    title: 'Dapagliflozin in Acute Decompensated Heart Failure Outcomes',
    abstract:
      'In acute hospitalized heart failure, early dapagliflozin initiation showed no significant difference in 30-day readmission.',
    methods: 'Multicenter trial of 600 hospitalized patients.',
    results:
      'Early dapagliflozin did not improve 30-day readmission rates with HR=0.96 and p=0.68.',
    in_challenge_pmcids: true,
  },
  {
    doc_id: 'PMC9999',
    pmcid: 'PMC9999',
    pmid: '39999999',
    pub_year: 2023,
    pub_month: 4,
    pub_type: 'Journal Article',
    journal: 'Closed Access Journal',
    title: 'Dapagliflozin Restricted Non-CC-BY Study',
    abstract: 'This article is not in Challenge_PMCIDs.txt and must never be indexed.',
    methods: '',
    results: 'Restricted result.',
    in_challenge_pmcids: false,
  },
  {
    doc_id: 'PMC1001_preprint',
    pmcid: 'PMC1001',
    pmid: '38888888',
    pub_year: 2025,
    pub_month: 1,
    pub_type: 'Preprint',
    journal: 'medRxiv',
    title: 'Preprint version of Dapagliflozin trial',
    abstract: 'Preprint text.',
    methods: '',
    results: '',
    in_challenge_pmcids: true,
  },
  {
    doc_id: 'PMC1001_future',
    pmcid: 'PMC1001',
    pmid: '37777777',
    pub_year: 2026,
    pub_month: 9,
    pub_type: 'Journal Article',
    journal: 'Future Medicine',
    title: 'September 2026 Dapagliflozin Follow-up',
    abstract: 'Outside frozen July 2026 window.',
    methods: '',
    results: '',
    in_challenge_pmcids: true,
  },
];

// Applies the exact ingest filters from README_INDEX.md / test_pubmed.py
export function isIndexedArticle(art: ArticleRecord): { ok: boolean; reason?: string } {
  if (!art.in_challenge_pmcids) return { ok: false, reason: 'not in Challenge_PMCIDs.txt' };
  if (art.pub_type.toLowerCase() === 'preprint') return { ok: false, reason: 'Preprint excluded (D000076942)' };
  if (art.pub_year < 1959 || art.pub_year > 2026 || (art.pub_year === 2026 && art.pub_month > 7)) {
    return { ok: false, reason: 'outside frozen window 1959-01 to 2026-07' };
  }
  return { ok: true };
}

export const INDEXED_ARTICLES: ArticleRecord[] = RAW_ARTICLES.filter((a) => isIndexedArticle(a).ok);

export const PRESET_TASK67_VARIABLES = [
  {
    mapping_id: 'dbT1_001',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000333.v1.p1',
    variable_name: 'FBG_VAL',
    variable_description: 'Fasting blood glucose measurement',
    units: 'mg/dL',
  },
  {
    mapping_id: 'dbT1_002',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000334',
    variable_name: 'AGE_ENROLL',
    variable_description: 'Subject age at enrollment',
    units: 'years',
  },
  {
    mapping_id: 'dbT1_003',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000335',
    variable_name: 'GLUCOSE_BAD_UNIT',
    variable_description: 'Fasting blood glucose',
    units: 'kg',
  },
  {
    mapping_id: 'dbT1_004',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000401',
    variable_name: 'T2DM_STATUS',
    variable_description: 'Type 2 diabetes mellitus diagnosis (at visit 2)',
    units: '',
  },
  {
    mapping_id: 'dbT1_005',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000402',
    variable_name: 'METFORMIN_DOSE',
    variable_description: 'Daily metformin dose (participants with diabetes)',
    units: 'mg',
  },
  {
    mapping_id: 'dbT1_006',
    study_accession: 'phs000999.v1.p1',
    variable_accession: 'phv000992',
    variable_name: 'SYST04',
    variable_description: 'SYST04 Systolic blood pressure at baseline visit [Vitals Form]',
    units: 'mmHg',
  },
];

export const PRESET_TASK100_QUERIES = [
  'Find WGS studies of adults with type 2 diabetes and GRU consent.',
  'Find dbGaP studies involving adult participants with cancer who received pembrolizumab.',
  'Find pediatric asthma studies with RNA-Seq data.',
  'Find studies in which asthma is a related or secondary condition rather than the main disease.',
  'Find adult studies of melanoma with immunotherapy response data prior to treatment.',
  'Find WGS studies of patients with type 2 diabetes aged 5 to 12.',
];

export const PRESET_TASK166_QUERIES = [
  'Which pivotal trial led to FDA approval of dapagliflozin for heart failure?',
  'Dapagliflozin acute decompensated heart failure readmission trial',
  'Clinical guidelines for SGLT2 inhibitors after FDA approval',
  'Unrelated nonexistent rare biomarker xyz123',
];

export const PRESET_TASK199_QUERIES = [
  'What is the clinical evidence for dapagliflozin in heart failure outcomes?',
  'Does early dapagliflozin reduce 30-day readmission in acute heart failure?',
  'zzzz qqqq wwww',
];
