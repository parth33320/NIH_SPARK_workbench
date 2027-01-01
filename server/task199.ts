import { INDEXED_ARTICLES } from './datasets.js';
import { DeterministicMockSuite, defaultModelSuite } from './modelSuite.js';
import { buildTask199Record, resolveMetadata, type SynthesisReference, type SynthesisSentence } from './submissionSchema.js';
import { retrieveProvenanceCandidates } from './task166.js';

const MAX_BODY_WORDS = 100;
const MIN_POOL = 12;
const MAX_POOL = 60;
const MIN_RELEVANCE = 0.05;
const CONFLICT_CANDIDATES = 20;

export function splitBiomedicalSentences(text: string): string[] {
  const protectedText = text
    .replaceAll('et al.', 'et al<DOT>')
    .replaceAll('vs.', 'vs<DOT>')
    .replaceAll('e.g.', 'e<DOT>g<DOT>')
    .replaceAll('i.e.', 'i<DOT>e<DOT>')
    .replaceAll('Dr.', 'Dr<DOT>')
    .replaceAll('Fig.', 'Fig<DOT>');
  return protectedText
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.replaceAll('<DOT>', '.').trim())
    .filter((s) => s.length >= 20);
}

export function extractAtomicNugget(sentence: string) {
  const sLower = sentence.toLowerCase();
  let direction: 'positive' | 'negative' | 'neutral' = 'neutral';
  if (
    ['no significant difference', 'did not improve', 'failed to', 'no benefit', 'not associated', 'null effect'].some((k) =>
      sLower.includes(k),
    )
  ) {
    direction = 'negative';
  } else if (
    ['significantly reduced', 'significantly improved', 'increased survival', 'superior', 'lower risk', 'associated with reduced', 'effective'].some(
      (k) => sLower.includes(k),
    )
  ) {
    direction = 'positive';
  }
  const quantitative_spans = sLower.match(/(?:hr|or|rr|p)\s*[=<>]\s*[0-9.]+|\b\d+(?:\.\d+)?%/g) ?? [];
  return { effect_direction: direction, quantitative_spans };
}

export function cleanProse(text: string): string {
  return text
    .replace(/[*_`#]+/g, '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/^\s*[-\u2022]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface PoolItem {
  record_id: string;
  section: string;
  excerpt: string;
  premise: string;
  overlap: number;
  direction: 'positive' | 'negative' | 'neutral';
  relevance: number;
  entailment: number;
}

export function synthesizeGroundedResponse(
  query: string,
  options?: {
    maxArticles?: number;
    entailmentThreshold?: number;
    conflictThreshold?: number;
    suite?: DeterministicMockSuite;
    info_need_id?: string;
    team_id?: string;
    submission_id?: string;
  },
) {
  const suite = options?.suite ?? defaultModelSuite;
  const maxArticles = options?.maxArticles ?? 5;
  const entailmentThreshold = options?.entailmentThreshold ?? 0.55;
  const conflictThreshold = options?.conflictThreshold ?? 0.7;

  const retrieval = retrieveProvenanceCandidates(query, { topK: maxArticles, suite });
  const { team_id, submission_id } = resolveMetadata(options ?? {});
  const qid = options?.info_need_id || 'q_syn_1';

  if (retrieval.candidates.length === 0) {
    return {
      query,
      sentences: [],
      references: [],
      conflicts: [],
      word_count: 0,
      considered_count: 0,
      official_record: buildTask199Record(team_id, submission_id, qid, query, [], []),
    };
  }

  const qTerms = new Set(query.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const pool: PoolItem[] = [];

  for (const cand of retrieval.candidates) {
    const art = INDEXED_ARTICLES.find((a) => a.doc_id === cand.doc_id);
    if (!art) continue;
    // Per SOP: abstract cites PMID: <id>, PMC full text cites PMCID: PMC<id>
    const passages: Array<{ section: string; text: string; record_id: string }> = [];
    if (art.abstract && art.pmid) {
      passages.push({ section: 'abstract', text: art.abstract, record_id: `PMID: ${art.pmid}` });
    }
    if (art.methods && art.pmcid) {
      passages.push({ section: 'methods', text: art.methods, record_id: `PMCID: ${art.pmcid}` });
    }
    if (art.results && art.pmcid) {
      passages.push({ section: 'results', text: art.results, record_id: `PMCID: ${art.pmcid}` });
    }

    for (const passage of passages) {
      const sents = splitBiomedicalSentences(passage.text);
      sents.forEach((sent, i) => {
        const sTokens = new Set(sent.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
        let hits = 0;
        for (const t of qTerms) if (sTokens.has(t)) hits++;
        const overlap = qTerms.size > 0 ? hits / qTerms.size : 0;
        if (overlap <= 0) return;
        const premise = sents.slice(Math.max(0, i - 1), i + 1).join(' ');
        pool.push({
          record_id: passage.record_id,
          section: passage.section,
          excerpt: sent,
          premise,
          overlap,
          direction: extractAtomicNugget(sent).effect_direction,
          relevance: 0,
          entailment: 0,
        });
      });
    }
  }

  pool.sort((a, b) => b.overlap - a.overlap || a.record_id.localeCompare(b.record_id) || a.excerpt.localeCompare(b.excerpt));
  let keep = pool.filter((p) => p.overlap >= 0.15);
  if (keep.length < MIN_POOL) keep = pool.slice(0, MIN_POOL);
  const trimmed = keep.slice(0, MAX_POOL);

  if (trimmed.length === 0) {
    return {
      query,
      sentences: [],
      references: [],
      conflicts: [],
      word_count: 0,
      considered_count: 0,
      official_record: buildTask199Record(team_id, submission_id, qid, query, [], []),
    };
  }

  const relScores = suite.rerank(query, trimmed.map((p) => p.excerpt));
  trimmed.forEach((item, i) => {
    item.relevance = Number(relScores[i].toFixed(4));
  });
  const evidencePool = [...trimmed].sort(
    (a, b) => b.relevance - a.relevance || b.overlap - a.overlap || a.record_id.localeCompare(b.record_id),
  );

  const sentences: SynthesisSentence[] = [];
  const references: SynthesisReference[] = [];
  const seenDirections = new Set<string>();
  const used = new Set<string>();
  let words = 0;

  const add = (item: PoolItem, text: string) => {
    const refId = String(references.length + 1);
    used.add(`${item.record_id}::${item.excerpt}`);
    seenDirections.add(item.direction);
    words += text.split(/\s+/).length + 1;
    sentences.push({ text, reference_ids: [refId] });
    references.push({ reference_id: refId, ref_excerpt: item.excerpt, record_id: item.record_id });
  };

  for (const item of evidencePool) {
    const key = `${item.record_id}::${item.excerpt}`;
    if (used.has(key)) continue;
    if (
      sentences.length >= 2 &&
      seenDirections.has(item.direction) &&
      evidencePool.length > 3 &&
      evidencePool.some((e) => !seenDirections.has(e.direction))
    ) {
      continue;
    }
    if (item.relevance < MIN_RELEVANCE) break;
    const text = cleanProse(item.excerpt);
    if (!text || words + text.split(/\s+/).length + 1 > MAX_BODY_WORDS) continue;
    const entailment = suite.verifyEntailment(item.premise, text);
    item.entailment = Number(entailment.toFixed(4));
    if (entailment < entailmentThreshold) continue;
    add(item, text);
  }

  // Conflict stage: pairwise check + optional contradicting passage from a different source
  const conflicts: Array<{ a: string; b: string; p_contradiction: number }> = [];
  if (sentences.length >= 2) {
    const pairs: Array<[number, number]> = [];
    for (let i = 0; i < sentences.length; i++) {
      for (let j = i + 1; j < sentences.length; j++) {
        pairs.push([i, j]);
      }
    }
    const batch = [
      ...pairs.map(([i, j]): [string, string] => [sentences[i].text, sentences[j].text]),
      ...pairs.map(([i, j]): [string, string] => [sentences[j].text, sentences[i].text]),
    ];
    const probs = suite.nliProbsBatch(batch);
    pairs.forEach(([i, j], k) => {
      const p = Math.max(probs[k].contradiction, probs[k + pairs.length].contradiction);
      if (p >= conflictThreshold) {
        conflicts.push({
          a: references[i].reference_id,
          b: references[j].reference_id,
          p_contradiction: Number(p.toFixed(4)),
        });
      }
    });
  }

  const rest = evidencePool
    .filter((e) => !used.has(`${e.record_id}::${e.excerpt}`) && e.relevance >= MIN_RELEVANCE)
    .slice(0, CONFLICT_CANDIDATES);

  if (rest.length > 0 && sentences.length > 0 && conflicts.length === 0) {
    let best: { p: number; idx: number; item: PoolItem } | null = null;
    for (let i = 0; i < sentences.length; i++) {
      const other = rest.filter((e) => e.record_id !== references[i].record_id);
      if (other.length === 0) continue;
      const probs = suite.nliProbsBatch(other.map((e) => [sentences[i].text, cleanProse(e.excerpt)]));
      other.forEach((e, k) => {
        if (probs[k].contradiction >= conflictThreshold && (!best || probs[k].contradiction > best.p)) {
          best = { p: probs[k].contradiction, idx: i, item: e };
        }
      });
    }
    if (best !== null) {
      const chosen = best as { p: number; idx: number; item: PoolItem };
      const text = cleanProse(chosen.item.excerpt);
      if (text && words + text.split(/\s+/).length + 1 <= MAX_BODY_WORDS) {
        add(chosen.item, text);
        conflicts.push({
          a: references[chosen.idx].reference_id,
          b: references[references.length - 1].reference_id,
          p_contradiction: Number(chosen.p.toFixed(4)),
        });
      }
    }
  }

  return {
    query,
    sentences,
    references,
    conflicts,
    word_count: words,
    considered_count: evidencePool.length,
    official_record: buildTask199Record(team_id, submission_id, qid, query, sentences, references),
  };
}
