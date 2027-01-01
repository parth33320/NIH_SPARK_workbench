/**
 * Port of common/metrics.py (MAA, MRR@k, NDCG, and Task 199 quality stub).
 */
export function computeMRR(
  rankings: Record<string, string[]>,
  groundTruth: Record<string, string[]>,
  k?: number,
): number {
  const qids = Object.keys(groundTruth);
  if (qids.length === 0) return 0;
  let totalRR = 0;
  for (const qid of qids) {
    const goldSet = new Set(groundTruth[qid] ?? []);
    if (goldSet.size === 0) continue;
    const rawPreds = rankings[qid] ?? [];
    const preds = k !== undefined ? rawPreds.slice(0, k) : rawPreds;
    let rr = 0;
    for (let idx = 0; idx < preds.length; idx++) {
      if (goldSet.has(preds[idx])) {
        rr = 1 / (idx + 1);
        break;
      }
    }
    totalRR += rr;
  }
  return Number((totalRR / qids.length).toFixed(6));
}

export function computeMAA(
  predictions: Record<string, string | null>,
  groundTruth: Record<string, string | string[]>,
): number {
  const ids = Object.keys(groundTruth);
  if (ids.length === 0) return 0;
  let correct = 0;
  for (const id of ids) {
    const pred = predictions[id];
    if (pred === null || pred === undefined) continue;
    const gold = groundTruth[id];
    if (Array.isArray(gold)) {
      if (gold.includes(pred)) correct++;
    } else if (pred === gold) {
      correct++;
    }
  }
  return Number((correct / ids.length).toFixed(6));
}

export function computeNDCG(
  rankings: Record<string, string[]>,
  qrels: Record<string, Record<string, number>>,
  k?: number,
): number {
  const qids = Object.keys(qrels);
  if (qids.length === 0) return 0;
  let total = 0;
  for (const qid of qids) {
    const relMap = qrels[qid] ?? {};
    const rawPreds = rankings[qid] ?? [];
    const preds = k !== undefined ? rawPreds.slice(0, k) : rawPreds;

    let dcg = 0;
    for (let i = 0; i < preds.length; i++) {
      const rel = relMap[preds[i]] ?? 0;
      if (rel > 0) dcg += (Math.pow(2, rel) - 1) / Math.log2(i + 2);
    }

    const idealRels = Object.values(relMap)
      .filter((r) => r > 0)
      .sort((a, b) => b - a);
    const ideal = k !== undefined ? idealRels.slice(0, k) : idealRels;
    const idcg = ideal.reduce((acc, rel, i) => acc + (Math.pow(2, rel) - 1) / Math.log2(i + 2), 0);

    total += idcg === 0 ? (preds.length === 0 ? 1 : 0) : dcg / idcg;
  }
  return Number((total / qids.length).toFixed(6));
}

export function computeTask2QualityStub(
  predictions: Array<{ id: string; sentences?: unknown[]; references?: string[] }>,
  references: Array<{ id: string; references?: string[] }>,
): { gnf1: number; gnp: number; cca: number; quality_score: number } {
  if (references.length === 0) {
    return { gnf1: 0, gnp: 0, cca: 0, quality_score: 0 };
  }
  const refById = new Map(references.map((r, i) => [String(r.id ?? i), r]));
  let sumP = 0;
  let sumF1 = 0;

  predictions.forEach((pred, i) => {
    const pid = String(pred.id ?? i);
    const ref = refById.get(pid);
    const predSents = pred.sentences ?? [];
    const predRefs = new Set(pred.references ?? []);
    const goldRefs = new Set(ref?.references ?? []);

    if (predSents.length === 0) {
      const s = goldRefs.size === 0 ? 1 : 0;
      sumP += s;
      sumF1 += s;
      return;
    }
    if (predRefs.size === 0 && goldRefs.size === 0) {
      sumP += 1;
      sumF1 += 1;
      return;
    }
    if (predRefs.size === 0 || goldRefs.size === 0) {
      return;
    }
    let overlap = 0;
    for (const r of predRefs) {
      if (goldRefs.has(r)) overlap++;
    }
    const gnp = overlap / predRefs.size;
    const gnr = overlap / goldRefs.size;
    const gnf1 = gnp + gnr > 0 ? (2 * gnp * gnr) / (gnp + gnr) : 0;
    sumP += gnp;
    sumF1 += gnf1;
  });

  const meanGnp = sumP / references.length;
  const meanGnf1 = sumF1 / references.length;
  return {
    gnf1: Number(meanGnf1.toFixed(6)),
    gnp: Number(meanGnp.toFixed(6)),
    cca: Number(meanGnf1.toFixed(6)),
    quality_score: Number(((meanGnf1 + meanGnp + meanGnf1) / 3).toFixed(6)),
  };
}
