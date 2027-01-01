import { DEFAULT_VOCAB_INDEX, STUDIES, TABLES_META, VARIABLES, type VocabEntry } from './datasets.js';
import { DeterministicMockSuite, defaultModelSuite } from './modelSuite.js';
import {
  baseAccession,
  buildTask67Record,
  formatTarget,
  resolveMetadata,
} from './submissionSchema.js';

export type SemanticDomain = 'lab_test' | 'medication' | 'condition' | 'demographic';

export const DOMAIN_TO_VOCAB: Record<SemanticDomain, VocabEntry['vocab']> = {
  lab_test: 'LOINC',
  medication: 'RxNorm',
  condition: 'SNOMED_CT',
  demographic: 'UMLS',
};

const DEMOGRAPHIC_WORDS = new Set(
  'age ages aged sex gender race races ethnicity ethnic ancestry birth birthdate birthplace dob yob'.split(' '),
);
const LAB_WORDS = new Set(
  'glucose cholesterol assay assays serum plasma biomarker biomarkers lab labs laboratory'.split(' '),
);
const MED_WORDS = new Set(
  'medication medications medicine medicines drug drugs statin statins metformin dose doses dosage dosing mg prescription prescriptions prescribed rx therapy therapies'.split(' '),
);
const LAB_UNITS = new Set(['mg/dl', 'mmol/l', 'mmhg', 'iu/l', 'ng/ml', 'g/dl', 'u/l']);
const NOT_AGE_AFTER = new Set(['related', 'dependent', 'adjusted', 'standardized', 'specific']);

const TIME_UNITS = '(?:year|yr|visit|wave|exam|examination|round|cycle|session|time ?point|follow[- ]?up|month|week|day)';
const VISIT_NUMBER_RE = new RegExp(`\\b(?:(?:at|during|from|of|in|on|for)\\s+)?(?:the\\s+)?${TIME_UNITS}\\s*(?:#|no\\.?|number)?\\s*\\d+\\b`, 'gi');
const VISIT_ORDINAL_RE = /\b(?:(?:at|during|from|of|in|on|for)\s+)?(?:the\s+)?(?:first|second|third|fourth|fifth|sixth|baseline|initial|final|last|\d+(?:st|nd|rd|th))\s+(?:visit|exam|examination|wave|follow[- ]?up|clinic visit)\b/gi;
const POP_WORDS = '(?:participants?|subjects?|individuals?|respondents?|patients?|persons?|people|cohort members?)';
const POP_PAREN_RE = new RegExp(`\\([^()]*\\b${POP_WORDS}\\b[^()]*\\)`, 'gi');
const POP_CLAUSE_RE = new RegExp(`[,;]?\\s*\\b(?:among|for|in)\\s+(?:all\\s+)?${POP_WORDS}\\b[^.;]*$`, 'gi');
const NUMBER_PAREN_RE = /\(\s*\d+\s*\)/g;
const BRACKET_RE = /(?<![A-Za-z0-9])\[([^\[\]]*)\]/g;
const ADMIN_WORDS = new Set('form forms questionnaire questionnaires assessment interview worksheet crf section module page'.split(' '));
const COMMON_WORDS = new Set('all any each every other others some most it its us we our they them their this that these those who whom whose which what'.split(' '));
const CONTENT_STOP = new Set('the a an of and or for in on at to with by from is was were are as total number'.split(' '));

const EXACT_SCORE_THRESHOLD = 0.6;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normTextSimple(text: unknown): string {
  return (String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ');
}

function splitName(name: string): string[] {
  const spaced = String(name ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2');
  return spaced.replace(/_/g, ' ').match(/[A-Za-z]+|\d+/g) ?? [];
}

function contentWords(text: string): string[] {
  return (text.match(/[A-Za-z][A-Za-z0-9]*|\d+/g) ?? []).filter(
    (w) => !CONTENT_STOP.has(w.toLowerCase()) && !COMMON_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w),
  );
}

function dropCommonWords(text: string): string {
  const allCaps = text.toUpperCase() === text;
  return text.replace(/(?<![A-Za-z0-9])[A-Za-z]+(?![A-Za-z0-9])/g, (word) => {
    if (!COMMON_WORDS.has(word.toLowerCase())) return word;
    if (word === word.toUpperCase() && word.length > 1 && !allCaps) return word;
    return ' ';
  });
}

export function cleanDescription(description: string, variableName = ''): string {
  let t = String(description ?? '');
  if (variableName && /[0-9_]/.test(variableName)) {
    const esc = escapeRegExp(variableName);
    t = t.replace(new RegExp(`\\(\\s*${esc}\\s*\\)`, 'gi'), ' ');
    t = t.replace(new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'gi'), ' ');
  }
  t = t.replace(POP_PAREN_RE, ' ');
  t = t.replace(POP_CLAUSE_RE, ' ');
  t = t.replace(VISIT_ORDINAL_RE, ' ');
  t = t.replace(VISIT_NUMBER_RE, ' ');
  t = t.replace(NUMBER_PAREN_RE, ' ');
  t = t.replace(BRACKET_RE, (_m, inner: string) => {
    const kept = (inner.match(/\S+/g) ?? []).filter(
      (w) => !ADMIN_WORDS.has(w.replace(/^[.,:;]+|[.,:;]+$/g, '').toLowerCase()),
    );
    return kept.length ? ` ${kept.join(' ')} ` : ' ';
  });
  t = dropCommonWords(t);
  t = t.replace(/\(\s*\)|\[\s*\]/g, ' ');
  t = t.replace(/\s+([,.;:)\]])/g, '$1');
  t = t.replace(/([(\[])\s+/g, '$1');
  t = t.replace(/(?:^|\s)[,.;:\-]+(?=\s|$)/g, ' ');
  return t.replace(/\s+/g, ' ').replace(/^[ ,;:\-.]+|[ ,;:\-.]+$/g, '');
}

export function cleanVariableQuery(name: string, description: string): string {
  const desc = cleanDescription(description, name);
  if (contentWords(desc).length >= 2) {
    return desc;
  }
  const nameWords = splitName(name).filter((w) => w.length > 1 && !/\d/.test(w));
  const nameText = dropCommonWords(nameWords.join(' '));
  const out = [nameText, desc].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return out || `${name ?? ''} ${description ?? ''}`.replace(/\s+/g, ' ').trim();
}

export interface VariableInput {
  phs?: string;
  phv?: string;
  pht?: string;
  name?: string;
  description?: string;
  units?: string;
  value_codes?: Record<string, string>;
  mapping_id?: string;
  team_id?: string;
  submission_id?: string;
}

export function synthesizeVariableContext(
  v: VariableInput,
  tableMeta?: { name?: string; description?: string },
  studyMeta?: { title?: string },
): string {
  const parts = [
    `variable=${v.name ?? ''}`,
    `description=${v.description ?? ''}`,
  ];
  const units = String(v.units ?? '').trim();
  if (units) parts.push(`units=${units}`);
  if (v.value_codes && Object.keys(v.value_codes).length > 0) {
    const formatted = Object.entries(v.value_codes)
      .map(([k, val]) => `${k}:${val}`)
      .join(', ');
    parts.push(`values=[${formatted}]`);
  }
  if (tableMeta) parts.push(`table=${tableMeta.name ?? ''} ${tableMeta.description ?? ''}`);
  if (studyMeta) parts.push(`study=${studyMeta.title ?? ''}`);
  return parts.join(' | ');
}

function routeTokens(text: string): string[] {
  const spaced = String(text ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2');
  return spaced.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function routeSemanticType(v: VariableInput): SemanticDomain {
  const labels = v.value_codes ? Object.values(v.value_codes).join(' ') : '';
  const toks = routeTokens(`${v.name ?? ''} ${v.description ?? ''} ${labels}`);
  const words = new Set(toks);
  const units = String(v.units ?? '').trim().toLowerCase();

  const agePositions = toks
    .map((t, i) => (t === 'age' || t === 'ages' || t === 'aged' ? i : -1))
    .filter((i) => i >= 0);
  const ageIsCondition =
    agePositions.length > 0 &&
    agePositions.every((i) => i + 1 < toks.length && NOT_AGE_AFTER.has(toks[i + 1]));

  const hasDemographic = [...words].some(
    (w) => DEMOGRAPHIC_WORDS.has(w) && !(ageIsCondition && (w === 'age' || w === 'ages' || w === 'aged')),
  );
  if (hasDemographic) return 'demographic';

  const hasBloodPressure = toks.some((t, i) => t === 'blood' && toks[i + 1] === 'pressure');
  if (LAB_UNITS.has(units) || [...words].some((w) => LAB_WORDS.has(w)) || hasBloodPressure) {
    return 'lab_test';
  }
  if ([...words].some((w) => MED_WORDS.has(w))) return 'medication';
  return 'condition';
}

export function isUnitCompatible(varUnit: string, allowedUnits: string[]): boolean {
  const norm = varUnit.trim().toLowerCase();
  if (!norm) return true;
  const allowed = new Set(allowedUnits.map((u) => u.trim().toLowerCase()).filter(Boolean));
  if (allowed.size === 0) return false;
  return allowed.has(norm);
}

function isExact(v: VariableInput, entry: VocabEntry, score: number): boolean {
  const names = new Set([normTextSimple(entry.label), ...entry.synonyms.map(normTextSimple)]);
  const own = [normTextSimple(v.name), normTextSimple(v.description)].filter(Boolean);
  return own.some((o) => names.has(o)) || score >= EXACT_SCORE_THRESHOLD;
}

function targetsFor(entry: VocabEntry): Record<string, string[]> {
  const targets: Record<string, string[]> = {
    [entry.vocab]: [formatTarget(entry.code, entry.label)],
  };
  for (const extra of entry.also_maps_to ?? []) {
    targets[extra.vocab] = [...(targets[extra.vocab] ?? []), formatTarget(extra.code, extra.label)];
  }
  return targets;
}

export function normalizeVariable(
  input: VariableInput,
  options?: { emitOntNone?: boolean; suite?: DeterministicMockSuite },
) {
  const suite = options?.suite ?? defaultModelSuite;
  const dbVar = VARIABLES.find((v) => v.phv.toLowerCase() === baseAccession(input.phv ?? ''));
  const merged: VariableInput = {
    ...(dbVar ?? {}),
    ...Object.fromEntries(Object.entries(input).filter(([, val]) => val !== undefined && val !== null && val !== '')),
  };
  const tableMeta = TABLES_META.find((t) => t.pht === (merged.pht ?? '').toLowerCase());
  const studyMeta = STUDIES.find((s) => s.phs === baseAccession(merged.phs ?? ''));

  const context = synthesizeVariableContext(merged, tableMeta, studyMeta);
  const cleanedQuery = cleanVariableQuery(merged.name ?? '', merged.description ?? '');
  const domain = routeSemanticType(merged);
  const targetVocab = DOMAIN_TO_VOCAB[domain];
  const varUnit = String(merged.units ?? '');

  const vocabPool = DEFAULT_VOCAB_INDEX.filter((c) => c.vocab === targetVocab);
  const candidates = vocabPool.filter((c) => isUnitCompatible(varUnit, c.allowed_units));
  const rejectedByUnit = vocabPool
    .filter((c) => !isUnitCompatible(varUnit, c.allowed_units))
    .map((c) => ({ code: c.code, label: c.label, allowed_units: c.allowed_units }));

  const { team_id, submission_id } = resolveMetadata(merged);
  const emitOntNone = options?.emitOntNone ?? false;

  if (candidates.length === 0) {
    const officialRecord = buildTask67Record({
      team_id,
      submission_id,
      mapping_id: merged.mapping_id || 'dbT1_001',
      source_variable: {
        study_accession: input.phs ?? '',
        variable_accession: input.phv ?? '',
        variable_name: input.name ?? '',
        variable_description: input.description ?? '',
      },
      mapping_type: '',
      targets_by_vocab: {},
      emit_ont_none: emitOntNone,
    });
    return {
      semantic_domain: domain,
      target_vocabulary: targetVocab,
      cleaned_query: cleanedQuery,
      synthesized_context: context,
      mapped_code: null as string | null,
      mapped_label: null as string | null,
      confidence: 0,
      mapping_type: '',
      candidates_scored: [],
      rejected_by_unit: rejectedByUnit,
      official_record: officialRecord,
    };
  }

  const queryText = `${merged.name ?? ''} ${merged.description ?? ''}`.trim();
  const queryTokens = new Set(context.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const candTexts = candidates.map((c) => `${c.label}: ${c.synonyms.join(', ')}`);
  const qVec = suite.embedQuery([queryText])[0];
  const cVecs = suite.embedDocuments(candTexts);

  const scored = candidates
    .map((entry, i) => {
      const candTokens = new Set(candTexts[i].toLowerCase().match(/[a-z0-9]+/g) ?? []);
      let overlap = 0;
      for (const t of candTokens) if (queryTokens.has(t)) overlap++;
      const lexScore = candTokens.size > 0 ? overlap / candTokens.size : 0;
      const denseScore = Math.max(0, suite.cosineSimilarity(qVec, cVecs[i]));
      const hybridScore = 0.55 * lexScore + 0.45 * denseScore;
      return {
        entry,
        lex_score: Number(lexScore.toFixed(4)),
        dense_score: Number(denseScore.toFixed(4)),
        hybrid_score: Number(hybridScore.toFixed(4)),
      };
    })
    .sort((a, b) => b.hybrid_score - a.hybrid_score);

  const best = scored[0];
  const accepted = best.hybrid_score > 0.1;
  const mappingType = accepted ? (isExact(merged, best.entry, best.hybrid_score) ? 'exact' : 'related') : '';
  const targets = accepted ? targetsFor(best.entry) : {};

  const officialRecord = buildTask67Record({
    team_id,
    submission_id,
    mapping_id: merged.mapping_id || 'dbT1_001',
    source_variable: {
      study_accession: input.phs ?? '',
      variable_accession: input.phv ?? '',
      variable_name: input.name ?? '',
      variable_description: input.description ?? '',
    },
    mapping_type: mappingType,
    targets_by_vocab: targets,
    emit_ont_none: emitOntNone,
  });

  return {
    semantic_domain: domain,
    target_vocabulary: targetVocab,
    cleaned_query: cleanedQuery,
    synthesized_context: context,
    mapped_code: accepted ? best.entry.code : null,
    mapped_label: accepted ? best.entry.label : null,
    confidence: best.hybrid_score,
    mapping_type: mappingType,
    candidates_scored: scored.map((s) => ({
      code: s.entry.code,
      label: s.entry.label,
      vocab: s.entry.vocab,
      lex_score: s.lex_score,
      dense_score: s.dense_score,
      hybrid_score: s.hybrid_score,
    })),
    rejected_by_unit: rejectedByUnit,
    official_record: officialRecord,
  };
}
