export const TASK67_KEYS = ['metadata', 'source_variable', 'mapping_targets'] as const;
export const TASK67_METADATA_KEYS = ['team_id', 'submission_id', 'mapping_id'] as const;
export const TASK67_SOURCE_VARIABLE_KEYS = [
  'study_accession',
  'variable_accession',
  'variable_name',
  'variable_description',
] as const;
export const TASK67_MAPPING_TYPES = ['exact', 'related', 'related/compound', ''] as const;

export const VOCAB_TO_TARGET_KEY: Record<string, string> = {
  UMLS: 'UMLS_targets',
  RxNorm: 'RxNorm_targets',
  SNOMED_CT: 'SNOMED_CT_targets',
  LOINC: 'LOINC_targets',
};

export const TASK67_MAPPING_TARGET_KEYS = [
  'mapping_type',
  ...Object.values(VOCAB_TO_TARGET_KEY),
];

export const ONT_NONE_MAPPING_TARGETS = { ONT_NONE: [] as string[] };
export const NEED_METADATA_KEYS = ['team_id', 'submission_id', 'info_need_id', 'info_need'] as const;
export const TASK100_KEYS = ['metadata', 'results'] as const;
export const TASK166_KEYS = ['metadata', 'response'] as const;
export const TASK199_KEYS = ['metadata', 'response_str', 'sentences', 'references'] as const;
export const TASK199_UNANSWERABLE_KEYS = ['metadata', 'response_str'] as const;

export const TARGET_RE = /^\S+ \| \S.*$/;
export const VERSIONED_PHS_RE = /^phs\d{6}\.v\d+\.p\d+$/;
export const PM_ID_RE = /^(?:PMID: \d+|PMCID: PMC\d+)$/;
export const TASK166_MAX_RESULTS = 5;
export const TASK199_UNANSWERABLE = 'Unanswerable';
export const TASK199_REFERENCES_MARKER = '\nReferences\n';

const CITATION_RE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
const MARKDOWN_RE = /\*|__|`|^\s*#|^\s*[-•]\s|^\s*\d+[.)]\s/m;

export class SchemaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaValidationError';
  }
}

export function baseAccession(value: string): string {
  return String(value || '').trim().toLowerCase().split('.')[0];
}

export function formatTarget(code: string, name: string): string {
  const bare = code.includes(':') ? code.split(':', 2)[1] : code;
  return `${bare.trim()} | ${name.trim()}`;
}

export function resolveMetadata(
  rec: { team_id?: string; submission_id?: string },
  teamId?: string,
  submissionId?: string,
): { team_id: string; submission_id: string } {
  return {
    team_id: rec.team_id || teamId || process.env.SPARK_TEAM_ID || 'spark_demo_team',
    submission_id: rec.submission_id || submissionId || process.env.SPARK_SUBMISSION_ID || 'sub_001',
  };
}

function uniq(items: string[]): string[] {
  return Array.from(new Set(items));
}

export function buildTask67Record(params: {
  team_id: string;
  submission_id: string;
  mapping_id: string;
  source_variable: Record<string, string | undefined>;
  mapping_type?: string;
  targets_by_vocab?: Record<string, string[]>;
  emit_ont_none?: boolean;
}) {
  const targets: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(params.targets_by_vocab ?? {})) {
    if (v && v.length > 0) {
      if (!(k in VOCAB_TO_TARGET_KEY)) {
        throw new SchemaValidationError(`Task 67 unknown target vocabulary: ${k}`);
      }
      targets[k] = uniq(v);
    }
  }
  const hasTargets = Object.keys(targets).length > 0;
  const mappingType = hasTargets ? params.mapping_type || 'related' : '';

  let mapping_targets: Record<string, unknown>;
  if (!hasTargets && params.emit_ont_none) {
    mapping_targets = { ONT_NONE: [] };
  } else {
    mapping_targets = { mapping_type: mappingType };
    for (const [vocab, key] of Object.entries(VOCAB_TO_TARGET_KEY)) {
      mapping_targets[key] = targets[vocab] ?? [];
    }
  }

  return {
    metadata: {
      team_id: params.team_id,
      submission_id: params.submission_id,
      mapping_id: params.mapping_id,
    },
    source_variable: {
      study_accession: String(params.source_variable.study_accession ?? ''),
      variable_accession: String(params.source_variable.variable_accession ?? ''),
      variable_name: String(params.source_variable.variable_name ?? ''),
      variable_description: String(params.source_variable.variable_description ?? ''),
    },
    mapping_targets,
  };
}

export function buildTask100Record(
  team_id: string,
  submission_id: string,
  info_need_id: string,
  info_need: string,
  results: string[],
) {
  return {
    metadata: { team_id, submission_id, info_need_id, info_need },
    results: uniq(results),
  };
}

export function buildTask166Record(
  team_id: string,
  submission_id: string,
  info_need_id: string,
  info_need: string,
  candidates: Array<{ pmid?: string | null; pmcid?: string | null }>,
) {
  const response: string[] = [];
  for (const c of candidates) {
    const pmid = String(c.pmid ?? '').trim();
    const pmcid = String(c.pmcid ?? '').trim().toUpperCase();
    const ident = /^\d+$/.test(pmid) ? `PMID: ${pmid}` : pmcid ? `PMCID: ${pmcid}` : '';
    if (ident && !response.includes(ident)) {
      response.push(ident);
    }
    if (response.length === TASK166_MAX_RESULTS) break;
  }
  return {
    metadata: { team_id, submission_id, info_need_id, info_need },
    response,
  };
}

export interface SynthesisSentence {
  text: string;
  reference_ids: string[];
}

export interface SynthesisReference {
  reference_id: string;
  ref_excerpt: string;
  record_id: string;
}

export function buildTask199Record(
  team_id: string,
  submission_id: string,
  info_need_id: string,
  info_need: string,
  sentences: SynthesisSentence[],
  references: SynthesisReference[],
) {
  const metadata = { team_id, submission_id, info_need_id, info_need };
  if (sentences.length === 0 || references.length === 0) {
    return { metadata, response_str: TASK199_UNANSWERABLE };
  }

  const parts = sentences.map((s) => {
    const text = s.text.trim();
    const match = text.match(/^(.*?)([.!?]?)$/s);
    const core = match ? match[1] : text;
    const punct = match && match[2] ? match[2] : '.';
    return s.reference_ids.length > 0
      ? `${core} [${s.reference_ids.join(', ')}]${punct}`
      : `${core}${punct}`;
  });
  const body = parts.join(' ');
  const refLines = references.map((r) => {
    const label = r.record_id.startsWith('PMID:') ? 'Abstract' : 'Full-text';
    return `[${r.reference_id}] ${r.record_id}. ${label} excerpt: \u201c${r.ref_excerpt}\u201d`;
  });

  return {
    metadata,
    response_str: `${body}${TASK199_REFERENCES_MARKER}${refLines.join('\n')}`,
    sentences: sentences.map((s, i) => ({
      [`sentence${i + 1}`]: {
        text: s.text.trim(),
        supported_citations: s.reference_ids.map(String),
      },
    })),
    references: references.map((r) => ({
      reference_id: String(r.reference_id),
      ref_excerpt: String(r.ref_excerpt),
      record_id: String(r.record_id),
    })),
  };
}

function fail(task: number, msg: string): never {
  throw new SchemaValidationError(`Task ${task}: ${msg}`);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkExactKeys(task: number, obj: unknown, keys: readonly string[], where: string): asserts obj is Record<string, unknown> {
  if (!isPlainObject(obj)) fail(task, `${where} must be an object`);
  const missing = keys.filter((k) => !(k in obj));
  const extra = Object.keys(obj).filter((k) => !keys.includes(k));
  if (missing.length || extra.length) {
    fail(task, `${where} key mismatch; missing=[${missing.join(', ')}] unexpected=[${extra.join(', ')}]`);
  }
}

function checkStrFields(task: number, obj: Record<string, unknown>, keys: readonly string[], where: string): void {
  for (const k of keys) {
    if (typeof obj[k] !== 'string') fail(task, `${where}.${k} must be a string`);
  }
}

function checkRankedStrings(
  task: number,
  arr: unknown,
  name: string,
  pattern: RegExp,
  expected: string,
): void {
  if (!Array.isArray(arr)) fail(task, `${name} must be a list (use [] when there is no answer)`);
  for (const item of arr) {
    if (typeof item !== 'string' || !pattern.test(item)) {
      fail(task, `${name} entry must match ${expected}: ${JSON.stringify(item)}`);
    }
  }
  if (new Set(arr).size !== arr.length) {
    fail(task, `${name} contains duplicates`);
  }
}

export function validateTaskRecord(
  task: 67 | 100 | 166 | 199,
  rec: unknown,
  options?: { emitOntNone?: boolean },
): void {
  if (task === 67) {
    checkExactKeys(67, rec, TASK67_KEYS, 'record');
    checkExactKeys(67, rec.metadata, TASK67_METADATA_KEYS, 'metadata');
    checkStrFields(67, rec.metadata, TASK67_METADATA_KEYS, 'metadata');
    checkExactKeys(67, rec.source_variable, TASK67_SOURCE_VARIABLE_KEYS, 'source_variable');
    checkStrFields(67, rec.source_variable, TASK67_SOURCE_VARIABLE_KEYS, 'source_variable');
    for (const k of ['study_accession', 'variable_name']) {
      if (!String(rec.source_variable[k]).trim()) fail(67, `source_variable.${k} must not be empty`);
    }
    const mt = rec.mapping_targets;
    if (
      isPlainObject(mt) &&
      Object.keys(mt).length === 1 &&
      Array.isArray(mt.ONT_NONE) &&
      mt.ONT_NONE.length === 0
    ) {
      if (!options?.emitOntNone) {
        fail(67, 'ONT_NONE mapping_targets emitted but emit_ont_none flag is off');
      }
      return;
    }
    checkExactKeys(67, mt, TASK67_MAPPING_TARGET_KEYS, 'mapping_targets');
    if (!(TASK67_MAPPING_TYPES as readonly unknown[]).includes(mt.mapping_type)) {
      fail(67, `mapping_type ${JSON.stringify(mt.mapping_type)} not allowed`);
    }
    for (const key of Object.values(VOCAB_TO_TARGET_KEY)) {
      const arr = mt[key];
      if (!Array.isArray(arr)) fail(67, `mapping_targets.${key} must be a list`);
      for (const item of arr) {
        if (typeof item !== 'string' || !TARGET_RE.test(item)) {
          fail(67, `mapping_targets.${key} item must look like '<code> | <name>': ${JSON.stringify(item)}`);
        }
      }
    }
    return;
  }

  if (task === 100) {
    checkExactKeys(100, rec, TASK100_KEYS, 'record');
    checkExactKeys(100, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    checkStrFields(100, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    checkRankedStrings(100, rec.results, 'results', VERSIONED_PHS_RE, 'phsXXXXXX.vY.pZ');
    return;
  }

  if (task === 166) {
    checkExactKeys(166, rec, TASK166_KEYS, 'record');
    checkExactKeys(166, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    checkStrFields(166, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    checkRankedStrings(166, rec.response, 'response', PM_ID_RE, "'PMID: <id>' or 'PMCID: PMC<id>'");
    if ((rec.response as string[]).length > TASK166_MAX_RESULTS) {
      fail(166, `response has ${(rec.response as string[]).length} entries; maximum is ${TASK166_MAX_RESULTS}`);
    }
    return;
  }

  // Task 199
  if (!isPlainObject(rec) || typeof rec.response_str !== 'string') {
    fail(199, 'response_str must be a string');
  }
  if (rec.response_str === TASK199_UNANSWERABLE) {
    checkExactKeys(199, rec, TASK199_UNANSWERABLE_KEYS, 'record');
    checkExactKeys(199, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    checkStrFields(199, rec.metadata, NEED_METADATA_KEYS, 'metadata');
    return;
  }
  checkExactKeys(199, rec, TASK199_KEYS, 'record');
  checkExactKeys(199, rec.metadata, NEED_METADATA_KEYS, 'metadata');
  checkStrFields(199, rec.metadata, NEED_METADATA_KEYS, 'metadata');

  const resp = rec.response_str as string;
  const sentences = rec.sentences;
  const refs = rec.references;
  if (!Array.isArray(sentences) || !Array.isArray(refs)) {
    fail(199, 'sentences and references must be lists');
  }
  const splitParts = resp.split(TASK199_REFERENCES_MARKER);
  if (splitParts.length !== 2) {
    fail(199, "response_str must contain exactly one '\\nReferences\\n' section");
  }
  const [body, refSection] = splitParts;
  if (MARKDOWN_RE.test(body)) {
    fail(199, 'response body must be plain prose (no markdown, bullets, or bold)');
  }
  const stripped = body.replace(CITATION_RE, '');
  if (stripped.includes('[') || stripped.includes(']')) {
    fail(199, 'square brackets in the response body are reserved for [n] citations');
  }
  const refIds: string[] = [];
  refs.forEach((ref, i) => {
    checkExactKeys(199, ref, ['reference_id', 'ref_excerpt', 'record_id'], `references[${i}]`);
    checkStrFields(199, ref, ['reference_id', 'ref_excerpt', 'record_id'], `references[${i}]`);
    if (!String(ref.ref_excerpt).trim()) fail(199, `references[${i}].ref_excerpt must not be empty`);
    if (!PM_ID_RE.test(String(ref.record_id))) {
      fail(199, `references[${i}].record_id must be 'PMID: <id>' or 'PMCID: PMC<id>'`);
    }
    if (!refSection.includes(`[${ref.reference_id}] ${ref.record_id}`)) {
      fail(199, `reference ${ref.reference_id} missing from the References section`);
    }
    refIds.push(String(ref.reference_id));
  });
  if (new Set(refIds).size !== refIds.length) {
    fail(199, 'reference_id values must be unique (separate IDs per passage)');
  }
  const cited = new Set<string>();
  for (const m of body.matchAll(CITATION_RE)) {
    for (const part of m[1].split(',')) cited.add(part.trim());
  }
  const unknownCited = [...cited].filter((id) => !refIds.includes(id));
  if (unknownCited.length) {
    fail(199, `response body cites unknown reference ids: ${unknownCited.join(', ')}`);
  }
  sentences.forEach((entry, i) => {
    const key = `sentence${i + 1}`;
    checkExactKeys(199, entry, [key], `sentences[${i}]`);
    const inner = entry[key];
    checkExactKeys(199, inner, ['text', 'supported_citations'], key);
    if (typeof inner.text !== 'string' || !inner.text.trim()) {
      fail(199, `${key}.text must be a non-empty string`);
    }
    if (new RegExp(CITATION_RE.source).test(inner.text)) {
      fail(199, `${key}.text must not contain inline [n] citation markers`);
    }
    if (!Array.isArray(inner.supported_citations) || inner.supported_citations.some((c) => typeof c !== 'string')) {
      fail(199, `${key}.supported_citations must be a list of strings`);
    }
    const unknown = (inner.supported_citations as string[]).filter((c) => !refIds.includes(c));
    if (unknown.length) fail(199, `${key} cites unknown reference ids: ${unknown.join(', ')}`);
  });
}
