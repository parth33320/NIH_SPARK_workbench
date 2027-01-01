import { STUDIES, VARIABLES, type StudyRecord, type VariableRecord } from './datasets.js';
import {
  assaySpans,
  canonicalAssay,
  designSpans,
  extractAssayTerms,
  extractDesignTerms,
  normText,
  unitToYearsFactor,
} from './dbgapTerms.js';
import { buildTask100Record, resolveMetadata, VERSIONED_PHS_RE } from './submissionSchema.js';

export interface Predicate {
  type: 'age' | 'modality' | 'design' | 'consent' | 'condition' | 'medication' | 'topic';
  value?: string;
  min?: number | null;
  max?: number | null;
  group?: string;
  aliases?: string[];
  alternatives?: string[];
  primary?: boolean;
  secondary?: boolean;
  raw: string;
  spans?: Array<[number, number]>;
  sentence?: number;
  facet?: string | null;
}

const NUM = '(\\d{1,3}(?:\\.\\d+)?)';
const UNIT = '(years?|yrs?|months?|mos?|weeks?|wks?|days?)';
const DASH = '(?:to|and|-|\\u2013|\\u2014|through)';

const AGE_RANGE_RES = [
  new RegExp(`\\bage[sd]?\\s*(?:between|from)?\\s*${NUM}\\s*${DASH}\\s*${NUM}\\s*(?:${UNIT})?(?:\\s*(?:old|of age))?`),
  new RegExp(`\\bbetween\\s+${NUM}\\s+and\\s+${NUM}\\s*${UNIT}(?:\\s*(?:old|of age))?`),
  new RegExp(`\\b${NUM}\\s*${DASH}\\s*${NUM}\\s*${UNIT}\\s*(?:old|of age)`),
];
const AGE_MIN_RE = new RegExp(`(\\bage[sd]?\\s*)?(?:>=|\\u2265|>|over|older than|above|greater than|at least|more than|minimum age of)\\s*${NUM}\\s*(?:${UNIT})?(?:\\s*(?:old|of age))?`, 'g');
const AGE_MAX_RE = new RegExp(`(\\bage[sd]?\\s*)?(?:<=|\\u2264|<|under|younger than|below|less than|at most|up to|maximum age of)\\s*${NUM}\\s*(?:${UNIT})?(?:\\s*(?:old|of age))?`, 'g');

const AGE_GROUPS: Array<[RegExp, number | null, number | null, string]> = [
  [/\b(?:older adults?|elderly|geriatric|seniors?|aged)\b(?!\s*\d)/, 65, null, 'elderly'],
  [/\b(?:newborns?|neonat\w*)\b/, null, 0.08, 'pediatric'],
  [/\binfants?\b/, null, 2, 'pediatric'],
  [/\badolescen\w*|\bteen\w*/, 12, 17.99, 'pediatric'],
  [/\b(?:pediatric|paediatric|children|child(?![\s-]*bearing)|childhood|kids?|juvenile)\b/, null, 17.99, 'pediatric'],
  [/\badults?\b(?![\s-]*onset)/, 18, null, 'adult'],
];

const GROUP_TEXT_RES: Record<string, RegExp> = {
  pediatric: /\b(?:child|children|childhood|pediatric|paediatric|infants?|neonat\w*|newborns?|adolescen\w*|juvenile|youth|teen\w*)\b/,
  adult: /\badults?\b/,
  elderly: /\b(?:elderly|older adults?|geriatric|seniors?)\b/,
};

const PEOPLE_BEFORE_RE = /(?:adults?|patients?|people|participants?|individuals?|persons?|women|men|subjects?|children)\s*$/;
const COUNT_NOUN_AFTER_RE = /^\s*(?:participants?|patients?|subjects?|individuals?|people|studies|samples|variables|cases)\b/;

const CONSENT_PATTERNS: Array<[RegExp, string]> = [
  [/\bgru\b|general research use/, 'GRU'],
  [/\bhmb\b|health\/medical\/biomedical/, 'HMB'],
];

const DELIM =
  '(?=\\s+(?:and|or|but|who|whom|that|which|where|whose|aged?|ages|with|having|has|have|in|among|at|from|for|data|including|include|includes|received|receiving|treated|taking|undergoing|enrolled|following|after|before|during|within|by|using|participating|studied|studies|study|cohorts?|as|on|to|than)\\b|[,.;?!()]|\\s*$)';
const TERM = '(?<term>[a-z0-9][a-z0-9\\-\'/ ]{1,60}?)(?:\\s*\\((?<alias>[^)]{2,40})\\))?';

const COND_PREFIXES = [
  `\\bwith\\s+(?<term>[a-z0-9][a-z0-9\\-'/ ]{1,60}?)\\s+as\\s+(?:the\\s+)?(?:primary|main|principal)\\s+(?:disease|condition|diagnosis|illness)\\b(?<alias>)`,
  `\\b(?:in\\s+which|where)\\s+(?<term>[a-z0-9][a-z0-9\\-'/ ]{1,60}?)\\s+is\\s+(?:a|an)\\s+(?:related|secondary|comorbid)(?:\\s+or\\s+(?:related|secondary))?\\s+(?:condition|disease|diagnosis)\\b(?<alias>)`,
  `\\bhistory\\s+of\\s+${TERM}${DELIM}`,
  `\\b(?:diagnosed\\s+with|diagnosis\\s+of|suffering\\s+from|affected\\s+by|having)\\s+${TERM}${DELIM}`,
  `\\b(?:related\\s+to|associated\\s+with|focused\\s+on|focus\\s+on|concerning|regarding)\\s+${TERM}${DELIM}`,
  `\\b(?:participants?|patients?|subjects?|individuals?|people|persons?|cases?|children|adults?|women|men|volunteers?|cohorts?)\\s+(?:with|having|who\\s+have|who\\s+had)\\s+${TERM}${DELIM}`,
  `\\bwith\\s+${TERM}${DELIM}`,
];

const NOUN_PAT =
  '\\b(?:find|show|list|identify|which|get)?\\s*(?:pediatric|paediatric|adult|childhood|juvenile|elderly|infant|neonatal|dbgap)?\\s*(?<term>[a-z][a-z0-9\\-\' ]{2,40}?)\\s+(?:studies|study|cohorts?|trials?)\\b';
const MED_PAT =
  `\\b(?:received|receiving|receive|treated\\s+with|treatment\\s+with|therapy\\s+with|were\\s+given|taking|administered|prescribed|exposed\\s+to)\\s+(?<term>[a-z][a-z0-9\\-' ]{2,40}?)(?:\\s*\\((?<alias>[^)]{2,40})\\))?${DELIM}`;

const SECONDARY_RE =
  /\b(?:(?:is |as )?an? )?(?:related|secondary|comorbid)(?: or (?:related|secondary|comorbid))? (?:condition|disease|diagnosis)(?: rather than (?:the |a )?(?:main|primary|principal) (?:disease|condition|focus))?|\brather than (?:the |a )?(?:main|primary|principal) (?:disease|condition|focus)/;

const GENERIC_TERMS = new Set([
  'data', 'information', 'history', 'exposure', 'participant-level data', 'participant level data',
  'genomic data', 'sequence', 'sequences', 'whole genomic sequences', 'treatment', 'treatments',
  'therapy', 'therapies', 'drug', 'drugs', 'medication', 'medications', 'it', 'them', 'placebo',
  'dbgap', 'dbgap studies', 'participants', 'patients', 'subjects', 'studies', 'study', 'cohort',
  'consent', 'the', 'a', 'an', 'any', 'all', 'some', 'variable', 'variables', 'phenotype', 'phenotypes',
  'treatment response', 'response', 'adverse events', 'genomic', 'genetic', 'gwas', 'samples', 'sample',
  'adult', 'adults', 'children', 'elderly', 'pediatric', 'paediatric', 'men', 'women', 'find', 'show',
  'list', 'identify', 'get', 'which', 'what', 'dbgap study', 'randomized', 'case-control',
]);

const CONDITION_SYNONYMS: Record<string, string[]> = {
  cancer: [
    'cancer', 'carcinoma', 'neoplasm', 'tumor', 'tumour', 'malignan', 'leukemia', 'leukaemia',
    'lymphoma', 'melanoma', 'sarcoma', 'glioma', 'glioblastoma', 'myeloma', 'adenocarcinoma', 'blastoma',
  ],
};
const CONDITION_ALIASES: Record<string, string> = {
  cancers: 'cancer',
  tumor: 'cancer',
  tumors: 'cancer',
  tumour: 'cancer',
  tumours: 'cancer',
  neoplasm: 'cancer',
  neoplasms: 'cancer',
  malignancy: 'cancer',
  malignancies: 'cancer',
};

const STOP = new Set(
  'a an the and or but nor of for in on at to from by with without within as is are was were be been being do does did have has had which what who whom whose that this these those there where when how also any all some such than then too very can could would should may might must will shall not no if into over under about between among other others rather main find show list identify get give dbgap study studies cohort cohorts trial trials dataset datasets involving involve involves focused focus focuses related relate relates regarding concerning include includes included including participants participant patients patient subjects subject individuals individual people persons person adults adult children child women men whether yes specifically namely like'.split(' '),
);

const GENERIC_FACET = new Set(
  'data information info level participant-level samples sample collected collection available availability record records measurement measurements measure measured variable variables condition conditions disease diseases disorder disorders history marker markers set sets genotype genotypes genotyping treatment treatments therapy therapies consent consents'.split(' '),
);

const TEMPORAL_RE = /\b(?:prior to|before|after|during|baseline|at baseline|following|pre-?treatment|post-?treatment|follow-?up|at diagnosis|since)\b[^,;.?!]*/g;
const LIST_INTRO_RE = /\b(?:such as|for example|e\.g\.?|namely)\b/g;
const TOKEN_RE = /[a-z0-9]+(?:[-/][a-z0-9]+)*|[,;:.?!()|]/g;

const PLATFORM_PRODUCTS: Record<string, string[]> = {
  affymetrix: ['affy', 'axiom', 'genechip', 'genome wide human snp array', 'mapping 500k', 'mapping 250k', 'mapping 100k', 'cytoscan', 'thermo fisher'],
  illumina: ['infinium', 'humanhap', 'humanomni', 'omniexpress', 'omni2', 'omni5', 'human610', 'human660w', 'human1m', 'humancnv370', 'humancoreexome', 'humanexome', 'global screening array', 'multi ethnic genotyping array', 'beadchip'],
};

const FACETS: Array<[string, RegExp, string[]]> = [
  ['treatment response', /\brespon\w*/, ['response', 'responder', 'responders', 'recist', 'remission', 'objective response', 'best overall response', 'tumor response', 'progression free', 'progression-free', 'clinical benefit']],
  ['adverse events', /\badverse\b|\btoxicit\w*|\bside[- ]effects?\b|\bsafety\b/, ['adverse', 'toxicity', 'toxicities', 'ctcae', 'side effect', 'side effects', 'safety', 'irae']],
  ['survival', /\bsurviv\w*|\bmortality\b/, ['survival', 'overall survival', 'mortality', 'death', 'vital status', 'deceased']],
  ['genomic data', /\bgenomic\w*|\bsequenc\w*/, ['assay_any']],
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanTerm(raw: string): string {
  return raw
    .trim()
    .replace(/^[-/' ]+|[-/' ]+$/g, '')
    .replace(/^(?:the|a|an|any|their|his|her)\s+/, '')
    .replace(/\s+/g, ' ');
}

function usableTerm(term: string): boolean {
  if (!term || GENERIC_TERMS.has(term) || term.length < 3 || term.length > 60) return false;
  if (extractAssayTerms(term).length || extractDesignTerms(term, false).length) return false;
  if (CONSENT_PATTERNS.some(([rx]) => rx.test(term))) return false;
  if (/\b(?:aged?|years?|months?|old|older|younger)\b/.test(term) || /^[\d\s.\-]+$/.test(term)) return false;
  return !/^(?:a\s+)?(?:history|histories)\b/.test(term);
}

function toYears(val: string, unit?: string): number {
  return Number((parseFloat(val) * (unitToYearsFactor(unit ?? 'years') ?? 1)).toFixed(4));
}

function agePredicates(q: string): Predicate[] {
  const groupSpans: Array<[number, number]> = [];
  for (const [rx] of AGE_GROUPS) {
    const g = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g');
    for (const m of q.matchAll(g)) {
      if (m.index !== undefined) groupSpans.push([m.index, m.index + m[0].length]);
    }
  }
  for (const rx of AGE_RANGE_RES) {
    const m = q.match(rx);
    if (m && m.index !== undefined) {
      return [{
        type: 'age',
        min: toYears(m[1], m[3]),
        max: toYears(m[2], m[3]),
        raw: m[0].trim(),
        spans: [[m.index, m.index + m[0].length], ...groupSpans],
      }];
    }
  }
  const preds: Predicate[] = [];
  for (const [rx, key] of [[AGE_MIN_RE, 'min'], [AGE_MAX_RE, 'max']] as const) {
    rx.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(q)) !== null) {
      const [, hasAgeWord, val, unit] = m;
      const before = q.slice(Math.max(0, m.index - 14), m.index);
      const after = q.slice(m.index + m[0].length, m.index + m[0].length + 14);
      const aboutPeople = PEOPLE_BEFORE_RE.test(before) && !COUNT_NOUN_AFTER_RE.test(after);
      if (!(hasAgeWord || unit || aboutPeople)) continue;
      preds.push({
        type: 'age',
        min: key === 'min' ? toYears(val, unit) : null,
        max: key === 'max' ? toYears(val, unit) : null,
        raw: m[0].trim(),
        spans: [[m.index, m.index + m[0].length]],
      });
      break;
    }
  }
  if (preds.length > 0) {
    const merged: Predicate = {
      type: 'age',
      min: null,
      max: null,
      raw: preds.map((p) => p.raw).join(' '),
      spans: [...preds.flatMap((p) => p.spans ?? []), ...groupSpans],
    };
    for (const p of preds) {
      if (p.min !== null && p.min !== undefined) merged.min = p.min;
      if (p.max !== null && p.max !== undefined) merged.max = p.max;
    }
    return [merged];
  }
  for (const [rx, lo, hi, group] of AGE_GROUPS) {
    const m = q.match(rx);
    if (m && m.index !== undefined) {
      return [{ type: 'age', min: lo, max: hi, raw: m[0], group, spans: [[m.index, m.index + m[0].length]] }];
    }
  }
  return [];
}

function extractTerms(q: string, patterns: string[], primary = false): Array<{
  value: string;
  aliases: string[];
  raw: string;
  primary: boolean;
  spans: Array<[number, number]>;
}> {
  const found: Array<{
    value: string;
    aliases: string[];
    raw: string;
    primary: boolean;
    spans: Array<[number, number]>;
  }> = [];
  for (const pat of patterns) {
    const rx = new RegExp(pat, 'g');
    for (const m of q.matchAll(rx)) {
      const term = cleanTerm(m.groups?.term ?? '');
      if (usableTerm(term) && !found.some((f) => f.value === term) && m.index !== undefined) {
        const aliases = (m.groups?.alias ?? '')
          .split(/[;,/]| or /)
          .map(cleanTerm)
          .filter(Boolean);
        found.push({
          value: term,
          aliases,
          raw: m[0].trim(),
          primary,
          spans: [[m.index, m.index + m[0].length]],
        });
      }
    }
  }
  return found;
}

export function parseCohortQuery(query: string): Predicate[] {
  const q = String(query ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const predicates: Predicate[] = agePredicates(q);
  for (const mod of extractAssayTerms(q)) {
    predicates.push({ type: 'modality', value: mod, raw: mod, spans: assaySpans(q) });
  }
  for (const design of extractDesignTerms(q)) {
    predicates.push({ type: 'design', value: design, raw: design, spans: designSpans(q) });
  }
  for (const [rx, code] of CONSENT_PATTERNS) {
    const m = q.match(rx);
    if (m && m.index !== undefined) {
      predicates.push({ type: 'consent', value: code, raw: code, spans: [[m.index, m.index + m[0].length]] });
      break;
    }
  }
  const meds = extractTerms(q, [MED_PAT]);
  const medTerms = new Set(meds.map((m) => m.value));
  let conds = extractTerms(q, [COND_PREFIXES[0]], true).filter((c) => !medTerms.has(c.value));
  const seen = new Set(conds.map((c) => c.value));
  for (const c of extractTerms(q, COND_PREFIXES.slice(1))) {
    if (!medTerms.has(c.value) && !seen.has(c.value)) {
      conds.push(c);
      seen.add(c.value);
    }
  }
  if (conds.length === 0) {
    conds = extractTerms(q, [NOUN_PAT], true).filter((c) => !medTerms.has(c.value));
  }
  const secMatch = q.match(SECONDARY_RE);
  for (const c of conds) {
    const pred: Predicate = { type: 'condition', ...c };
    if (
      secMatch &&
      secMatch.index !== undefined &&
      !c.primary &&
      q.slice(Math.max(0, secMatch.index - 80), secMatch.index).includes(c.value)
    ) {
      pred.secondary = true;
      pred.spans = [...(pred.spans ?? []), [secMatch.index, secMatch.index + secMatch[0].length]];
    }
    predicates.push(pred);
  }
  for (const m of meds) predicates.push({ type: 'medication', ...m });
  return predicates;
}

function tokenizeReq(text: string): string[] {
  return (text.match(TOKEN_RE) ?? []).filter((t) => !',;:.?!()|'.includes(t));
}

function stems(tokens: string[]): Set<string> {
  return new Set(tokens.map((t) => t.replace(/([a-z]{3})s$/, '$1')));
}

export function parseRequirements(query: string) {
  const q = String(query ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const typed = parseCohortQuery(q);
  const typedTokens = new Set<string>();
  for (const p of typed) {
    for (const t of tokenizeReq([p.value ?? '', ...(p.aliases ?? []), p.raw].join(' '))) {
      typedTokens.add(t);
    }
  }
  const masked = q.split('');
  const blank = (a: number, b: number, ch = '|') => {
    for (let i = a; i < Math.min(b, masked.length); i++) masked[i] = ' ';
    if (b > a && a < masked.length) masked[a] = ch;
  };
  for (const p of typed) {
    for (const [a, b] of p.spans ?? []) blank(a, b);
  }
  const unverifiable: Array<{ text: string; reason: string }> = [];
  for (const m of masked.join('').matchAll(TEMPORAL_RE)) {
    if (m.index !== undefined) {
      unverifiable.push({
        text: m[0].trim(),
        reason: 'temporal qualifier: dbGaP metadata cannot say when samples were collected',
      });
      blank(m.index, m.index + m[0].length);
    }
  }
  let text = masked.join('').replace(LIST_INTRO_RE, 'specifically');
  const aliasesAt: Array<[number, string]> = [];
  for (const m of text.matchAll(/\(([^()]{1,40})\)/g)) {
    if (m.index !== undefined) aliasesAt.push([m.index, m[1]]);
  }
  text = text.replace(/\([^()]{1,40}\)/g, (m) => ' '.repeat(m.length));

  const groups: Array<{ tokens: string[]; start: number; end: number; sentence: number; alt: boolean; aliases: string[] }> = [];
  let cur: string[] = [];
  let start = 0;
  let sentence = 0;
  let listMode = false;
  const close = (end: number) => {
    if (cur.length) groups.push({ tokens: cur, start, end, sentence, alt: listMode, aliases: [] });
    cur = [];
  };
  for (const m of text.matchAll(TOKEN_RE)) {
    const tok = m[0];
    const idx = m.index ?? 0;
    if ('.?!'.includes(tok)) {
      close(idx);
      sentence++;
      listMode = false;
    } else if (',;:|()'.includes(tok)) {
      close(idx);
    } else if (tok === 'specifically') {
      close(idx);
      listMode = true;
    } else if (STOP.has(tok)) {
      close(idx);
    } else {
      if (cur.length === 0) start = idx;
      cur.push(tok);
    }
  }
  close(text.length);
  for (const [pos, alias] of aliasesAt) {
    const owner = groups.find((g) => g.start <= pos && pos <= g.end + 3);
    if (owner) {
      owner.aliases.push(...alias.split(/[;,/]| or /).map((a) => a.trim()).filter(Boolean));
    }
  }

  const typedValues = typed
    .filter((p) => p.type === 'condition' || p.type === 'medication')
    .map((p) => stems(tokenizeReq(p.value ?? '')));
  const seenStems = stems([...typedTokens]);
  const topics: Predicate[] = [];
  const ignored: Array<{ text: string; reason: string }> = [];

  for (const g of groups) {
    const core = g.tokens.filter((t) => !GENERIC_FACET.has(t));
    const phrase = g.tokens.join(' ');
    if (core.length === 0) {
      ignored.push({ text: phrase, reason: 'contentless facet words' });
      continue;
    }
    const gStems = stems(core);
    if ([...gStems].every((s) => seenStems.has(s))) {
      ignored.push({ text: phrase, reason: 'repeats a requirement already kept' });
      continue;
    }
    if (typedValues.some((v) => v.size > 0 && [...v].every((s) => gStems.has(s)) && gStems.size - v.size <= 1)) {
      ignored.push({ text: phrase, reason: 'restates a typed requirement' });
      continue;
    }
    for (const t of g.tokens) {
      if (GENERIC_FACET.has(t)) ignored.push({ text: t, reason: 'generic facet word' });
    }
    const corePhrase = core.join(' ');
    for (const s of gStems) seenStems.add(s);
    for (const a of g.aliases) {
      for (const s of stems(tokenizeReq(a))) seenStems.add(s);
    }
    if (g.alt && topics.length > 0 && topics[topics.length - 1].sentence === g.sentence) {
      const prev = topics[topics.length - 1];
      prev.alternatives = [...(prev.alternatives ?? []), corePhrase];
      prev.aliases = [...(prev.aliases ?? []), ...g.aliases];
      continue;
    }
    const facetMatch = FACETS.find(([, trig]) => trig.test(corePhrase));
    topics.push({
      type: 'topic',
      value: corePhrase,
      aliases: g.aliases,
      alternatives: [],
      raw: phrase,
      primary: false,
      sentence: g.sentence,
      facet: facetMatch ? facetMatch[0] : null,
    });
  }

  return { query: q, predicates: [...typed, ...topics], unverifiable, ignored };
}

interface StudyView {
  study: StudyRecord;
  variables: VariableRecord[];
  headline: string;
  description: string;
  search: string;
  ageText: string;
  modalities: Set<string>;
  designs: Set<string>;
  consents: Set<string>;
  variableBlobs: Array<{ v: VariableRecord; blob: string }>;
}

function buildStudyView(study: StudyRecord): StudyView {
  const vars = VARIABLES.filter((v) => v.phs === study.phs);
  const headline = normText(`${study.title} ${study.main_disease}`);
  const description = normText(study.description);
  const search = normText(`${study.title} ${study.main_disease} ${study.description} ${study.search_extra ?? ''}`);
  const ageText = `${study.title} ${study.description}`.toLowerCase().replace(/child[\s-]*bearing/g, '');
  return {
    study,
    variables: vars,
    headline,
    description,
    search,
    ageText,
    modalities: new Set(study.modalities.map((m) => m.toUpperCase())),
    designs: new Set(study.design_terms.map((d) => d.toUpperCase())),
    consents: new Set(study.consent_codes.map((c) => c.toUpperCase())),
    variableBlobs: vars.map((v) => ({ v, blob: normText(`${v.name} ${v.description}`) })),
  };
}

function termRegex(term: string): RegExp {
  const norm = normText(term);
  const body = norm.split(/\s+/).map(escapeRegExp).join('\\s+');
  return new RegExp(`(?<![a-z0-9])${body}${norm.length <= 4 ? '(?![a-z0-9])' : ''}`);
}

function termVariants(pred: Predicate): RegExp[] {
  const term = (pred.value ?? '').toLowerCase();
  const group = CONDITION_ALIASES[term] ?? term;
  const names = pred.type === 'condition' ? [...(CONDITION_SYNONYMS[group] ?? [term])] : [term];
  names.push(...(pred.aliases ?? []).map((a) => a.toLowerCase()));
  return Array.from(new Set(names)).map(termRegex);
}

function findTermEvidence(pred: Predicate, view: StudyView): { span: string; source: string; weight: number } | null {
  const variants = termVariants(pred);
  const main = normText(view.study.main_disease);
  if (pred.secondary) {
    if (variants.some((rx) => rx.test(main))) return null;
  } else {
    for (const rx of variants) {
      const m = view.headline.match(rx);
      if (m) return { span: `title / main disease matches '${m[0]}'`, source: 'study', weight: 1.0 };
    }
  }
  if (pred.primary) return null;
  for (const [tier, text, weight] of [
    ['description', view.description, 0.7],
    ['related study text', view.search, 0.6],
  ] as const) {
    for (const rx of variants) {
      const m = text.match(rx);
      if (m) return { span: `${tier} matches '${m[0]}'`, source: 'study', weight };
    }
  }
  for (const { v, blob } of view.variableBlobs) {
    if (variants.some((rx) => rx.test(blob))) {
      return { span: `${v.name}: ${v.description}`, source: v.phv, weight: 0.5 };
    }
  }
  return null;
}

const PRIORITY: Record<string, number> = { consent: 0, modality: 1, design: 1, condition: 2, medication: 2, age: 3 };

function checkPredicate(pred: Predicate, view: StudyView, strictAge: boolean): { weight: number; provenance: { predicate: string; source: string; span: string } } | null {
  const phs = view.study.phs;
  if (pred.type === 'age') {
    const reqMin = pred.min ?? null;
    const reqMax = pred.max ?? null;
    const ageVars = view.variables.filter(
      (v) => v.is_age && (v.age_min_years !== undefined || v.age_max_years !== undefined),
    );
    for (const av of ageVars) {
      const sMin = av.age_min_years ?? 0;
      const sMax = av.age_max_years ?? 120;
      if ((reqMin !== null && sMax < reqMin) || (reqMax !== null && sMin > reqMax)) continue;
      return {
        weight: 1.0,
        provenance: {
          predicate: pred.raw,
          source: av.phv,
          span: `${av.name} [${sMin}, ${sMax}] years (reported units: ${av.units || 'n/a'}, ${av.age_unit_basis ?? 'reported'})`,
        },
      };
    }
    if (ageVars.length > 0 || strictAge || !pred.group) return null;
    const group = pred.group;
    if (group === 'adult') {
      const stated = GROUP_TEXT_RES.adult.test(view.ageText);
      if (GROUP_TEXT_RES.pediatric.test(view.ageText) && !stated) return null;
      return {
        weight: stated ? 0.75 : 0.5,
        provenance: {
          predicate: pred.raw,
          source: phs,
          span: `inferred from study text (${stated ? 'text mentions adults' : 'no numeric age data and no pediatric terms'}); no numeric age data`,
        },
      };
    }
    if (GROUP_TEXT_RES[group]?.test(view.ageText)) {
      return {
        weight: 0.75,
        provenance: {
          predicate: pred.raw,
          source: phs,
          span: `inferred from study text (text mentions ${group} participants); no numeric age data`,
        },
      };
    }
    return null;
  }
  if (pred.type === 'modality') {
    const reqMod = (canonicalAssay(pred.value ?? '') ?? pred.value ?? '').toUpperCase();
    if (!view.modalities.has(reqMod)) return null;
    return {
      weight: 1.0,
      provenance: { predicate: pred.raw, source: phs, span: `modalities=[${[...view.modalities].sort().join(', ')}]` },
    };
  }
  if (pred.type === 'design') {
    if (!view.designs.has((pred.value ?? '').toUpperCase())) return null;
    return {
      weight: 1.0,
      provenance: { predicate: pred.raw, source: phs, span: `design_terms=[${[...view.designs].sort().join(', ')}]` },
    };
  }
  if (pred.type === 'consent') {
    if (!view.consents.has((pred.value ?? '').toUpperCase())) return null;
    return {
      weight: 1.0,
      provenance: { predicate: pred.raw, source: phs, span: `consent_codes=[${[...view.consents].sort().join(', ')}]` },
    };
  }
  if (pred.type === 'condition' || pred.type === 'medication') {
    const found = findTermEvidence(pred, view);
    if (!found) return null;
    return {
      weight: found.weight,
      provenance: { predicate: pred.raw, source: found.source === 'study' ? phs : found.source, span: found.span },
    };
  }
  return null;
}

function tokenRx(tok: string): RegExp {
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(tok)}${tok.length <= 3 ? '(?![a-z0-9])' : ''}`);
}

function phraseIn(blob: string, phrase: string, partial: boolean): boolean {
  const toks = normText(phrase).split(/\s+/).filter(Boolean);
  if (toks.length === 0) return false;
  const hits = toks.filter((t) => tokenRx(t).test(blob)).length;
  const needed = partial ? (toks.length <= 3 ? toks.length : toks.length - 1) : toks.length;
  return hits >= needed;
}

function topicEvidence(pred: Predicate, view: StudyView): { span: string; source: string; weight: number } | null {
  let options = [pred.value ?? '', ...(pred.aliases ?? []), ...(pred.alternatives ?? [])];
  const facetEntry = FACETS.find(([name]) => name === pred.facet);
  let facetTerms = facetEntry ? [...facetEntry[2]] : [];
  if (facetTerms.includes('assay_any')) {
    if (view.modalities.size > 0) {
      return { span: `study has assay data: ${[...view.modalities].sort().join(', ')}`, source: 'study', weight: 0.7 };
    }
    facetTerms = [];
  }
  options = [...options, ...facetTerms];
  for (const [vendor, products] of Object.entries(PLATFORM_PRODUCTS)) {
    if (options.some((o) => normText(o).split(/\s+/).includes(vendor))) {
      options.push(...products);
    }
  }
  for (const opt of options) {
    if (phraseIn(view.search, opt, false)) {
      return { span: `study text matches '${opt}'`, source: 'study', weight: 0.7 };
    }
  }
  for (const { v, blob } of view.variableBlobs) {
    for (const opt of options) {
      if (phraseIn(blob, opt, normText(opt).split(/\s+/).length > 3)) {
        return { span: `${v.name}: ${v.description}`, source: v.phv, weight: 0.5 };
      }
    }
  }
  return null;
}

export function evaluateCohortQuery(params: {
  info_need_id?: string;
  info_need: string;
  strictAge?: boolean;
  minPartialFraction?: number;
  topK?: number;
  team_id?: string;
  submission_id?: string;
}) {
  const qid = params.info_need_id || 'q1';
  const strictAge = params.strictAge ?? false;
  const frac = params.minPartialFraction ?? 0.5;
  const parsed = parseRequirements(params.info_need);
  const typed = parsed.predicates
    .filter((p) => p.type !== 'topic')
    .sort((a, b) => (PRIORITY[a.type] ?? 9) - (PRIORITY[b.type] ?? 9));
  const topics = parsed.predicates.filter((p) => p.type === 'topic');

  const views = STUDIES.map(buildStudyView);
  const rows =
    typed.length > 0 || topics.length > 0
      ? views.map((view) => ({
          view,
          checks: typed.map((p) => checkPredicate(p, view, strictAge)),
          topicEv: topics.map((t) => topicEvidence(t, view)),
        }))
      : [];

  const satisfiable = topics.map((_, i) => rows.some((r) => r.topicEv[i] !== null));
  const relaxed = topics.filter((_, i) => !satisfiable[i]).map((t) => t.value ?? t.raw);
  const countedIndices = topics.map((_, i) => i).filter((i) => satisfiable[i]);
  const total = typed.length + countedIndices.length;

  let ranked: Array<{
    phs: string;
    accession: string | null;
    title: string;
    main_disease: string;
    modalities: string[];
    consent_codes: string[];
    matched: number;
    total: number;
    unmet: string[];
    score: number;
    provenance: Array<{ predicate: string; source: string; span: string }>;
  }> = [];

  for (const { view, checks, topicEv } of rows) {
    const spans: Array<{ predicate: string; source: string; span: string }> = [];
    const unmet: string[] = [];
    let score = 0;

    typed.forEach((p, idx) => {
      const got = checks[idx];
      if (!got) unmet.push(p.raw);
      else {
        score += got.weight;
        spans.push(got.provenance);
      }
    });
    for (const idx of countedIndices) {
      const got = topicEv[idx];
      if (!got) unmet.push(topics[idx].raw);
      else {
        score += got.weight;
        spans.push({
          predicate: topics[idx].raw,
          source: got.source === 'study' ? view.study.phs : got.source,
          span: got.span,
        });
      }
    }

    const matched = total - unmet.length;
    if (total === 0 || matched === 0 || (matched < total && matched < frac * total)) continue;
    ranked.push({
      phs: view.study.phs,
      accession: view.study.accession,
      title: view.study.title,
      main_disease: view.study.main_disease,
      modalities: view.study.modalities,
      consent_codes: view.study.consent_codes,
      matched,
      total,
      unmet,
      score: Number((score + 0.01 * spans.length).toFixed(4)),
      provenance: spans,
    });
  }

  // Abstention rule from FAQ: return [] when no study satisfies every requirement
  if (!ranked.some((r) => r.matched === r.total)) {
    ranked = [];
  }
  ranked.sort((a, b) => b.matched - a.matched || b.score - a.score || a.phs.localeCompare(b.phs));
  const finalStudies = params.topK !== undefined ? ranked.slice(0, params.topK) : ranked;

  const { team_id, submission_id } = resolveMetadata(params);
  const officialResults = finalStudies
    .map((s) => s.accession)
    .filter((a): a is string => Boolean(a && VERSIONED_PHS_RE.test(a)));

  return {
    info_need_id: qid,
    info_need: params.info_need,
    predicates: parsed.predicates,
    unverifiable: parsed.unverifiable,
    ignored: parsed.ignored,
    relaxed,
    studies: finalStudies,
    official_record: buildTask100Record(team_id, submission_id, qid, params.info_need, officialResults),
  };
}
