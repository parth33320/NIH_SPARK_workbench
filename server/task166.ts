import { INDEXED_ARTICLES, type ArticleRecord } from './datasets.js';
import { DeterministicMockSuite, defaultModelSuite } from './modelSuite.js';
import { buildTask166Record, resolveMetadata } from './submissionSchema.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'were', 'was', 'are',
  'which', 'into', 'using', 'based', 'study', 'trial', 'patients', 'clinical',
  'approval', 'guideline', 'fda', 'approved', 'what', 'who', 'when', 'where',
]);

export function expandProvenanceQuery(query: string): string[] {
  const qClean = query.trim();
  const variants = [qClean];
  const stripped = qClean
    .replace(/\b(fda\s+approv\w*|clinical\s+guideline\w*|breakthrough\s+therapy|landmark\s+trial|pivotal\s+study)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped && stripped.toLowerCase() !== qClean.toLowerCase()) {
    variants.push(stripped);
  }
  const acronyms = qClean.match(/\b[A-Z][A-Z0-9\-]{2,}\b/g) ?? [];
  const contentTokens = (qClean.toLowerCase().match(/[a-z0-9\-]{3,}/g) ?? []).filter(
    (t) => !STOPWORDS.has(t),
  );
  if (acronyms.length || contentTokens.length) {
    const origin = Array.from(new Set([...acronyms, ...contentTokens.slice(0, 8), 'randomized', 'phase', 'efficacy']));
    variants.push(origin.join(' '));
  }
  return Array.from(new Set(variants.filter(Boolean)));
}

function queryTokens(text: string): string[] {
  return Array.from(
    new Set((text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).filter((t) => !STOPWORDS.has(t))),
  ).slice(0, 16);
}

function fieldTermScore(text: string, tokens: string[], weight: number): number {
  if (!text) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    const matches = lower.match(new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'));
    if (matches) {
      // BM25-inspired saturated term frequency
      const tf = matches.length;
      score += weight * ((tf * 2.2) / (tf + 1.2));
    }
  }
  return score;
}

function docText(art: ArticleRecord): string {
  return (art.abstract ? `${art.title}. ${art.abstract}` : art.title).slice(0, 2000);
}

export interface RetrievalCandidate {
  doc_id: string;
  pmcid: string | null;
  pmid: string | null;
  title: string;
  journal: string;
  pub_year: number;
  pub_type: string;
  lexical_score: number;
  coverage: number;
  provenance_multiplier: number;
  dense_score?: number;
  rerank_score?: number;
  score: number;
}

function ranks(values: number[]): number[] {
  const order = values
    .map((v, i) => ({ v, i }))
    .sort((a, b) => b.v - a.v || a.i - b.i);
  const out = new Array<number>(values.length).fill(0);
  order.forEach(({ i }, idx) => {
    out[i] = idx + 1;
  });
  return out;
}

export function retrieveProvenanceCandidates(
  query: string,
  options?: {
    neural?: boolean;
    topK?: number;
    suite?: DeterministicMockSuite;
    info_need_id?: string;
    team_id?: string;
    submission_id?: string;
  },
) {
  const suite = options?.suite ?? defaultModelSuite;
  const neural = options?.neural ?? true;
  const topK = options?.topK ?? 5;
  const variants = expandProvenanceQuery(query);
  const rrfK = 60;
  const rrfScores = new Map<string, number>();

  for (const variant of variants) {
    const tokens = queryTokens(variant);
    if (tokens.length === 0) continue;
    const scored = INDEXED_ARTICLES.map((art) => {
      const bm25 =
        fieldTermScore(art.title, tokens, 4.0) +
        fieldTermScore(art.abstract, tokens, 2.5) +
        fieldTermScore(art.methods, tokens, 2.0) +
        fieldTermScore(art.results, tokens, 1.5);
      return { art, bm25 };
    })
      .filter((x) => x.bm25 > 0)
      .sort((a, b) => b.bm25 - a.bm25);

    scored.forEach(({ art }, idx) => {
      rrfScores.set(art.doc_id, (rrfScores.get(art.doc_id) ?? 0) + 1 / (rrfK + idx + 1));
    });
  }

  const qTerms = new Set(
    (query.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((t) => !STOPWORDS.has(t)),
  );

  const items: Array<RetrievalCandidate & { _text: string }> = [];
  for (const [docId, rrf] of rrfScores.entries()) {
    const art = INDEXED_ARTICLES.find((a) => a.doc_id === docId);
    if (!art) continue;
    const tLow = art.title.toLowerCase();
    const aLow = art.abstract.toLowerCase();
    const rLow = art.results.toLowerCase();
    const pLow = art.pub_type.toLowerCase();

    const docTokens = new Set(`${tLow} ${aLow} ${rLow}`.match(/[a-z0-9]{3,}/g) ?? []);
    let hits = 0;
    for (const t of qTerms) if (docTokens.has(t)) hits++;
    const coverage = qTerms.size > 0 ? hits / qTerms.size : 0;

    let multiplier = 1.0;
    if (pLow.includes('review') || tLow.includes('systematic review') || tLow.includes('meta-analysis')) {
      multiplier = 0.72;
    } else if (
      ['randomized', 'phase iii', 'phase 3', 'first-in-human', 'we report', 'trial'].some(
        (k) => `${tLow} ${aLow}`.includes(k),
      )
    ) {
      multiplier = 1.25;
    }

    const lexFinal = (rrf * 10 + coverage) * multiplier;
    items.push({
      doc_id: art.doc_id,
      pmcid: art.pmcid,
      pmid: art.pmid,
      title: art.title,
      journal: art.journal,
      pub_year: art.pub_year,
      pub_type: art.pub_type,
      lexical_score: Number(lexFinal.toFixed(6)),
      coverage: Number(coverage.toFixed(4)),
      provenance_multiplier: multiplier,
      score: Number(lexFinal.toFixed(6)),
      _text: docText(art),
    });
  }

  items.sort((a, b) => b.score - a.score || a.doc_id.localeCompare(b.doc_id));

  if (neural && items.length > 1) {
    const texts = items.map((i) => i._text);
    const qVec = suite.embedQuery([query])[0];
    const dense = suite.embedDocuments(texts).map((v) => suite.cosineSimilarity(qVec, v));
    const cross = suite.rerank(query, texts);
    const lexRank = items.map((_, i) => i + 1);
    const dRank = ranks(dense);
    const cRank = ranks(cross);

    items.forEach((it, i) => {
      const fused = 1 / (rrfK + lexRank[i]) + 1 / (rrfK + dRank[i]) + 1 / (rrfK + cRank[i]);
      it.score = Number((fused * it.provenance_multiplier).toFixed(6));
      it.dense_score = Number(dense[i].toFixed(4));
      it.rerank_score = Number(cross[i].toFixed(4));
    });
    items.sort((a, b) => b.score - a.score || a.doc_id.localeCompare(b.doc_id));
  }

  const results: RetrievalCandidate[] = items.slice(0, topK).map(({ _text: _, ...rest }) => rest);
  const { team_id, submission_id } = resolveMetadata(options ?? {});
  const qid = options?.info_need_id || 'q_prov_1';
  return {
    query,
    expanded_queries: variants,
    neural_fusion: neural,
    candidates: results,
    official_record: buildTask166Record(team_id, submission_id, qid, query, results),
  };
}
