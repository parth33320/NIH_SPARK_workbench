/**
 * Port of common/dbgap_terms.py shared vocabulary, assay/design extraction, and age normalization.
 */
export const ASSAY_PATTERNS: Record<string, RegExp> = {
  WGS: /\bwgs\b|wgs_markerset|whole[\s_-]+genom\w*(?:[\s_-]+(?:sequenc\w*|seq\b))?|genome[\s_-]+sequenc\w*/i,
  WXS: /\bwxs\b|\bwes\b|wes_markerset|whole[\s_-]+exom\w*(?:[\s_-]+(?:sequenc\w*|seq\b))?|exome[\s_-]+sequenc\w*/i,
  'RNA-Seq': /\brna[\s_-]*seq\b|rnaseq|rna[\s_-]+sequenc\w*|transcriptom\w*|seq_rna_expression|single[\s_-]+cell[\s_-]+rna|scrna/i,
  'scRNA-Seq': /single[\s_-]+cell[\s_-]+rna|scrna|snrna|seq_rna_expression_sc/i,
  'miRNA-Seq': /mirna[\s_-]*seq|small[\s_-]+rna/i,
  SNP: /\bsnp\b|_snp|snp_|\bgwas\b|genome[\s_-]+wide[\s_-]+association|genotyp\w*[\s_-]+array|array_snp|imputation|global_(?:diversity|screening)_array|humancoreexome|multi-ethnic_global/i,
  CNV: /\bcnv\b|_cnv|copy[\s_-]+number/i,
  SV: /_sv\b|structural[\s_-]+variant/i,
  Methylation: /methylat\w*|bisulfite/i,
  'ATAC-Seq': /atac[\s_-]*seq/i,
  'ChIP-Seq': /chip[\s_-]*seq/i,
  Amplicon: /\bamplicon\b/i,
  'Targeted-Seq': /targeted[\s_-]*capture|target_markerset|seq_dna_snp_target|targeted[\s_-]+(?:sequenc|panel)\w*/i,
  Metabolomics: /metabolom\w*/i,
  Proteomics: /proteom\w*|\bproteome\b/i,
};

const ASSAY_IMPLIES: Record<string, string[]> = {
  'scRNA-Seq': ['RNA-Seq'],
};

export const DESIGN_PATTERNS: Record<string, RegExp> = {
  Interventional: /interventional|clinical[\s_-]+trial|phase[\s_-]+(?:iv|i{1,3}|[1-4])\b|double[\s_-]*blind|placebo|randomi[sz]ed/i,
  Randomized: /randomi[sz]ed/i,
  Observational: /observational/i,
  Cohort: /\bcohort\b/i,
  'Case-Control': /case[\s_-]*control/i,
  'Case Set': /case[\s_-]+set/i,
  'Control Set': /control[\s_-]+set/i,
  'Cross-Sectional': /cross[\s_-]*sectional/i,
  Longitudinal: /longitudinal/i,
  Prospective: /prospective/i,
  Family: /\bfamily\b|\btrios?\b|pedigree/i,
  Multicenter: /multi[\s_-]*cent\w+/i,
  'Meta-Analysis': /meta[\s_-]*analysis/i,
};

const QUERY_DESIGN_EXCLUDED = new Set(['Family', 'Multicenter']);

export function normText(text: string): string {
  const t = String(text ?? '').toLowerCase().replace(/[\u2019'`]s\b/g, '');
  return t.replace(/[^a-z0-9]+/g, ' ').trim();
}

export function extractAssayTerms(text: string): string[] {
  const found: string[] = [];
  for (const [canon, pat] of Object.entries(ASSAY_PATTERNS)) {
    if (pat.test(text || '')) found.push(canon);
  }
  for (const canon of [...found]) {
    for (const implied of ASSAY_IMPLIES[canon] ?? []) {
      if (!found.includes(implied)) found.push(implied);
    }
  }
  return found;
}

export function extractDesignTerms(text: string, explicitOnly = true): string[] {
  const found: string[] = [];
  for (const [canon, pat] of Object.entries(DESIGN_PATTERNS)) {
    if (QUERY_DESIGN_EXCLUDED.has(canon)) continue;
    const rx = canon === 'Cohort' && explicitOnly ? /\bcohort[\s_-]+stud/i : pat;
    if (rx.test(text || '')) found.push(canon);
  }
  return found;
}

export function assaySpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const pat of Object.values(ASSAY_PATTERNS)) {
    const g = new RegExp(pat.source, pat.flags.includes('g') ? pat.flags : pat.flags + 'g');
    for (const m of (text || '').matchAll(g)) {
      if (m.index !== undefined) spans.push([m.index, m.index + m[0].length]);
    }
  }
  return spans;
}

export function designSpans(text: string, explicitOnly = true): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const [canon, pat] of Object.entries(DESIGN_PATTERNS)) {
    if (QUERY_DESIGN_EXCLUDED.has(canon)) continue;
    const base = canon === 'Cohort' && explicitOnly ? /\bcohort[\s_-]+stud\w*/i : pat;
    const g = new RegExp(base.source, base.flags.includes('g') ? base.flags : base.flags + 'g');
    for (const m of (text || '').matchAll(g)) {
      if (m.index !== undefined) spans.push([m.index, m.index + m[0].length]);
    }
  }
  return spans;
}

export function canonicalAssay(term: string): string | null {
  return extractAssayTerms(term)[0] ?? null;
}

const UNIT_FACTORS: Record<string, number> = {
  year: 1,
  years: 1,
  yr: 1,
  yrs: 1,
  y: 1,
  yo: 1,
  month: 1 / 12,
  months: 1 / 12,
  mo: 1 / 12,
  mos: 1 / 12,
  week: 7 / 365.25,
  weeks: 7 / 365.25,
  wk: 7 / 365.25,
  wks: 7 / 365.25,
  day: 1 / 365.25,
  days: 1 / 365.25,
};

export function unitToYearsFactor(unit?: string | null): number | null {
  const cleaned = String(unit ?? '')
    .toLowerCase()
    .replace(/\bof age\b/g, '')
    .replace(/^[ .]+|[ .]+$/g, '');
  return UNIT_FACTORS[cleaned] ?? null;
}

const NOT_PARTICIPANT_AGE_RE =
  /onset|diagnos|menarche|menopaus|gestation|death|died|parent|father|mother|spouse|sibling|first[\s_-]+(?:birth|child)|z[\s_-]?score|standardi[sz]ed|\bscores?\b|percentile|\bindex\b|based on|calculat|adjusted/i;
const AGE_DESCRIPTION_RE = /^\s*(?:(?:current|baseline|participant|subject|patient|enrol\w*)\s+)*ages?\b/i;

export function isAgeVariable(name: string, description: string): boolean {
  const spaced = String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const text = `${spaced} ${description ?? ''}`;
  if (NOT_PARTICIPANT_AGE_RE.test(text)) return false;
  const toks = spaced.match(/[a-z]+/gi) ?? [];
  if (toks.some((t) => t.toLowerCase() === 'age' || t.toLowerCase() === 'ages')) return true;
  return AGE_DESCRIPTION_RE.test(String(description ?? ''));
}
