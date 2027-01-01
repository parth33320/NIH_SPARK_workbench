import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_VOCAB_INDEX,
  INDEXED_ARTICLES,
  PRESET_TASK100_QUERIES,
  PRESET_TASK166_QUERIES,
  PRESET_TASK199_QUERIES,
  PRESET_TASK67_VARIABLES,
  RAW_ARTICLES,
  STUDIES,
  VARIABLES,
  isIndexedArticle,
} from './server/datasets.js';
import { computeMAA, computeMRR, computeNDCG, computeTask2QualityStub } from './server/metrics.js';
import { MODEL_REGISTRY } from './server/modelSuite.js';
import { SchemaValidationError, validateTaskRecord } from './server/submissionSchema.js';
import { evaluateCohortQuery } from './server/task100.js';
import { retrieveProvenanceCandidates } from './server/task166.js';
import { synthesizeGroundedResponse } from './server/task199.js';
import { normalizeVariable } from './server/task67.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', runtime: 'node', backend: process.env.SPARK_MODEL_BACKEND || 'mock' });
  });

  app.get('/api/overview', (_req, res) => {
    res.json({
      counts: {
        studies: STUDIES.length,
        variables: VARIABLES.length,
        vocab_entries: DEFAULT_VOCAB_INDEX.length,
        articles_indexed: INDEXED_ARTICLES.length,
        articles_filtered_out: RAW_ARTICLES.length - INDEXED_ARTICLES.length,
      },
      models: MODEL_REGISTRY,
      presets: {
        task67: PRESET_TASK67_VARIABLES,
        task100: PRESET_TASK100_QUERIES,
        task166: PRESET_TASK166_QUERIES,
        task199: PRESET_TASK199_QUERIES,
      },
    });
  });

  app.get('/api/data', (_req, res) => {
    res.json({
      studies: STUDIES,
      variables: VARIABLES,
      vocab: DEFAULT_VOCAB_INDEX,
      articles: RAW_ARTICLES.map((a) => ({
        ...a,
        filter_status: isIndexedArticle(a),
      })),
    });
  });

  app.post('/api/task67/normalize', (req, res) => {
    try {
      const body = req.body ?? {};
      const emitOntNone = Boolean(body.emitOntNone);
      const result = normalizeVariable(
        {
          phs: String(body.study_accession ?? body.phs ?? ''),
          phv: String(body.variable_accession ?? body.phv ?? ''),
          name: String(body.variable_name ?? body.name ?? ''),
          description: String(body.variable_description ?? body.description ?? ''),
          units: String(body.units ?? ''),
          mapping_id: String(body.mapping_id ?? 'dbT1_001'),
          team_id: body.team_id ? String(body.team_id) : undefined,
          submission_id: body.submission_id ? String(body.submission_id) : undefined,
        },
        { emitOntNone },
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Normalization failed' });
    }
  });

  app.post('/api/task100/query', (req, res) => {
    try {
      const body = req.body ?? {};
      const infoNeed = String(body.info_need ?? body.query ?? '').trim();
      if (!infoNeed) {
        res.status(400).json({ error: 'info_need is required' });
        return;
      }
      const strictAge = Boolean(body.strictAge);
      const rawFrac = Number(body.minPartialFraction);
      const minPartialFraction = Number.isFinite(rawFrac) ? Math.min(1, Math.max(0, rawFrac)) : 0.5;
      const topK = body.topK !== undefined && Number.isFinite(Number(body.topK)) && Number(body.topK) > 0
        ? Math.floor(Number(body.topK))
        : undefined;
      const result = evaluateCohortQuery({
        info_need_id: String(body.info_need_id ?? 'q_feas_1'),
        info_need: infoNeed,
        strictAge,
        minPartialFraction,
        topK,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cohort query failed' });
    }
  });

  app.post('/api/task166/retrieve', (req, res) => {
    try {
      const body = req.body ?? {};
      const query = String(body.query ?? body.info_need ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'query is required' });
        return;
      }
      const neural = body.neural !== undefined ? Boolean(body.neural) : true;
      const topK = body.topK !== undefined && Number.isFinite(Number(body.topK))
        ? Math.min(10, Math.max(1, Math.floor(Number(body.topK))))
        : 5;
      const result = retrieveProvenanceCandidates(query, {
        neural,
        topK,
        info_need_id: String(body.info_need_id ?? 'q_prov_1'),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Retrieval failed' });
    }
  });

  app.post('/api/task199/synthesize', (req, res) => {
    try {
      const body = req.body ?? {};
      const query = String(body.query ?? body.info_need ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'query is required' });
        return;
      }
      const entailment = Number(body.entailmentThreshold);
      const conflict = Number(body.conflictThreshold);
      const maxArticles = Number(body.maxArticles);
      const result = synthesizeGroundedResponse(query, {
        entailmentThreshold: Number.isFinite(entailment) ? Math.min(1, Math.max(0, entailment)) : 0.55,
        conflictThreshold: Number.isFinite(conflict) ? Math.min(1, Math.max(0, conflict)) : 0.7,
        maxArticles: Number.isFinite(maxArticles) ? Math.min(10, Math.max(1, Math.floor(maxArticles))) : 5,
        info_need_id: String(body.info_need_id ?? 'q_syn_1'),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Synthesis failed' });
    }
  });

  app.post('/api/validate', (req, res) => {
    const body = req.body ?? {};
    const taskId = Number(body.taskId) as 67 | 100 | 166 | 199;
    const emitOntNone = Boolean(body.emitOntNone);
    const raw = String(body.jsonl ?? '').trim();
    if (![67, 100, 166, 199].includes(taskId)) {
      res.status(400).json({ error: 'taskId must be one of 67, 100, 166, 199' });
      return;
    }
    if (!raw) {
      res.status(400).json({ error: 'jsonl input is empty' });
      return;
    }

    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const results = lines.map((line, idx) => {
      try {
        const parsed = JSON.parse(line);
        validateTaskRecord(taskId, parsed, { emitOntNone });
        return { line: idx + 1, valid: true };
      } catch (err) {
        const message =
          err instanceof SchemaValidationError || err instanceof Error
            ? err.message
            : 'Invalid JSON';
        return { line: idx + 1, valid: false, error: message };
      }
    });
    res.json({
      taskId,
      total: results.length,
      valid_count: results.filter((r) => r.valid).length,
      invalid_count: results.filter((r) => !r.valid).length,
      results,
    });
  });

  app.post('/api/metrics', (req, res) => {
    try {
      const { metric, predictions, groundTruth, k } = req.body ?? {};
      if (metric === 'MAA') {
        res.json({ metric, value: computeMAA(predictions, groundTruth) });
      } else if (metric === 'MRR') {
        res.json({ metric, value: computeMRR(predictions, groundTruth, k ? Number(k) : 5) });
      } else if (metric === 'NDCG') {
        res.json({ metric, value: computeNDCG(predictions, groundTruth, k ? Number(k) : undefined) });
      } else if (metric === 'TASK199') {
        res.json({ metric, value: computeTask2QualityStub(predictions, groundTruth) });
      } else {
        res.status(400).json({ error: 'Unsupported metric. Choose MAA, MRR, NDCG, or TASK199.' });
      }
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Metric calculation failed' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NIH SPARK 2026 Workbench listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
