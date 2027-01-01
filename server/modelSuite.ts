export interface EmbedderSpec {
  name: string;
  pooling: 'cls' | 'mean';
  queryPrefix: string;
  license: string;
  maxLength: number;
}

export const EMBEDDERS: Record<string, EmbedderSpec> = {
  'bge-small-en-v1.5': {
    name: 'bge-small-en-v1.5',
    pooling: 'cls',
    queryPrefix: 'Represent this sentence for searching relevant passages: ',
    license: 'MIT',
    maxLength: 512,
  },
  'pubmedbert-base-embeddings': {
    name: 'pubmedbert-base-embeddings',
    pooling: 'mean',
    queryPrefix: '',
    license: 'Apache-2.0',
    maxLength: 512,
  },
};

export const MODEL_REGISTRY = {
  embedders: Object.values(EMBEDDERS),
  reranker: {
    name: 'ms-marco-MiniLM-L6-v2',
    role: 'Cross-encoder reranker',
    license: 'Apache-2.0',
    notes: 'Single relevance logit reported via sigmoid',
  },
  nli: {
    name: 'nli-deberta-v3-xsmall',
    role: 'NLI entailment & conflict detection',
    license: 'Apache-2.0',
    labels: ['contradiction', 'entailment', 'neutral'] as const,
  },
  defaultEmbedder: 'bge-small-en-v1.5',
};

export interface NliProbs {
  contradiction: number;
  entailment: number;
  neutral: number;
}

// Standard CRC32 table so token hashing matches Python zlib.crc32 deterministically
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(str: string): number {
  const bytes = Buffer.from(str, 'utf8');
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const NEGATION_RE = /\b(?:no|not|never|without|none|neither|nor|cannot|fail(?:s|ed)?)\b|n't/;

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/**
 * TypeScript port of common/local_llm.py DeterministicMockSuite.
 * Runs fully in-memory without Python, PyTorch, or model weights.
 */
export class DeterministicMockSuite {
  readonly backend = 'mock';
  readonly embedderId: string;

  constructor(embedderId?: string) {
    const requested = embedderId || process.env.SPARK_EMBEDDER || MODEL_REGISTRY.defaultEmbedder;
    this.embedderId = EMBEDDERS[requested] ? requested : MODEL_REGISTRY.defaultEmbedder;
  }

  embed(texts: string[]): number[][] {
    const dim = 64;
    return texts.map((text) => {
      const vec = new Array<number>(dim).fill(0);
      for (const tok of tokenize(text)) {
        const idx = crc32(tok) % dim;
        vec[idx] += 1;
      }
      const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
      return vec.map((v) => v / norm);
    });
  }

  embedQuery(texts: string[]): number[][] {
    return this.embed(texts);
  }

  embedDocuments(texts: string[]): number[][] {
    return this.embed(texts);
  }

  cosineSimilarity(a: number[], b: number[]): number {
    let dot = 0;
    let na = 0;
    let nb = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom === 0 ? 0 : dot / denom;
  }

  rerank(query: string, passages: string[]): number[] {
    const qTokens = new Set(tokenize(query));
    if (qTokens.size === 0) return passages.map(() => 0);
    return passages.map((p) => {
      const pTokens = new Set(tokenize(p));
      let overlap = 0;
      for (const t of qTokens) {
        if (pTokens.has(t)) overlap++;
      }
      return overlap / qTokens.size;
    });
  }

  verifyEntailment(premise: string, hypothesis: string): number {
    const cleanHyp = hypothesis.replace(/\[PMC\d+\]/gi, '');
    const pTokens = new Set(tokenize(premise));
    const hTokens = new Set(tokenize(cleanHyp));
    if (hTokens.size === 0) return 1;
    let overlap = 0;
    for (const t of hTokens) {
      if (pTokens.has(t)) overlap++;
    }
    return overlap / hTokens.size;
  }

  nliProbs(premise: string, hypothesis: string): NliProbs {
    const pTokens = new Set(tokenize(premise));
    const hTokens = new Set(tokenize(hypothesis));
    const union = new Set([...pTokens, ...hTokens]);
    let inter = 0;
    for (const t of pTokens) {
      if (hTokens.has(t)) inter++;
    }
    const jaccard = union.size > 0 ? inter / union.size : 0;
    const pNeg = NEGATION_RE.test(premise.toLowerCase());
    const hNeg = NEGATION_RE.test(hypothesis.toLowerCase());
    if (pNeg !== hNeg && jaccard >= 0.35) {
      return { contradiction: 0.9, entailment: 0.05, neutral: 0.05 };
    }
    const e = this.verifyEntailment(premise, hypothesis);
    return { contradiction: 0, entailment: e, neutral: 1 - e };
  }

  nliProbsBatch(pairs: Array<[string, string]>): NliProbs[] {
    return pairs.map(([p, h]) => this.nliProbs(p, h));
  }
}

export const defaultModelSuite = new DeterministicMockSuite();
