import { useEffect, useState } from 'react';

type TabId = 'task67' | 'task100' | 'task166' | 'task199' | 'validator';

interface OverviewData {
  counts: {
    studies: number;
    variables: number;
    vocab_entries: number;
    articles_indexed: number;
    articles_filtered_out: number;
  };
  models: {
    embedders: Array<{ name: string; pooling: string; queryPrefix: string; license: string }>;
    reranker: { name: string; role: string; license: string; notes: string };
    nli: { name: string; role: string; license: string; labels: string[] };
  };
  presets: {
    task67: Array<{
      mapping_id: string;
      study_accession: string;
      variable_accession: string;
      variable_name: string;
      variable_description: string;
      units: string;
    }>;
    task100: string[];
    task166: string[];
    task199: string[];
  };
}

interface DatasetResponse {
  studies: Array<{
    phs: string;
    accession: string | null;
    title: string;
    main_disease: string;
    modalities: string[];
    consent_codes: string[];
    design_terms: string[];
  }>;
  vocab: Array<{
    code: string;
    vocab: string;
    domain: string;
    label: string;
    synonyms: string[];
    allowed_units: string[];
  }>;
  articles: Array<{
    doc_id: string;
    pmcid: string | null;
    pmid: string | null;
    pub_year: number;
    pub_month: number;
    pub_type: string;
    journal: string;
    title: string;
    filter_status: { ok: boolean; reason?: string };
  }>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data as T;
}

export default function App() {
  const [tab, setTab] = useState<TabId>('task67');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [datasets, setDatasets] = useState<DatasetResponse | null>(null);

  // Task 67 state
  const [t67Form, setT67Form] = useState({
    mapping_id: 'dbT1_001',
    study_accession: 'phs000111.v2.p1',
    variable_accession: 'phv000333.v1.p1',
    variable_name: 'FBG_VAL',
    variable_description: 'Fasting blood glucose measurement',
    units: 'mg/dL',
    emitOntNone: false,
  });
  const [t67Result, setT67Result] = useState<Record<string, unknown> | null>(null);
  const [t67Error, setT67Error] = useState('');

  // Task 100 state
  const [t100Query, setT100Query] = useState('Find WGS studies of adults with type 2 diabetes and GRU consent.');
  const [t100StrictAge, setT100StrictAge] = useState(false);
  const [t100MinPartial, setT100MinPartial] = useState(0.5);
  const [t100Result, setT100Result] = useState<Record<string, unknown> | null>(null);
  const [t100Error, setT100Error] = useState('');

  // Task 166 state
  const [t166Query, setT166Query] = useState(
    'Which pivotal trial led to FDA approval of dapagliflozin for heart failure?',
  );
  const [t166Neural, setT166Neural] = useState(true);
  const [t166Result, setT166Result] = useState<Record<string, unknown> | null>(null);
  const [t166Error, setT166Error] = useState('');

  // Task 199 state
  const [t199Query, setT199Query] = useState(
    'What is the clinical evidence for dapagliflozin in heart failure outcomes?',
  );
  const [t199Entailment, setT199Entailment] = useState(0.55);
  const [t199Conflict, setT199Conflict] = useState(0.7);
  const [t199Result, setT199Result] = useState<Record<string, unknown> | null>(null);
  const [t199Error, setT199Error] = useState('');

  // Validator state
  const [valTaskId, setValTaskId] = useState<67 | 100 | 166 | 199>(67);
  const [valEmitOntNone, setValEmitOntNone] = useState(false);
  const [valJsonl, setValJsonl] = useState('');
  const [valResult, setValResult] = useState<{
    total: number;
    valid_count: number;
    invalid_count: number;
    results: Array<{ line: number; valid: boolean; error?: string }>;
  } | null>(null);
  const [valError, setValError] = useState('');

  useEffect(() => {
    fetch('/api/overview')
      .then((r) => r.json())
      .then((d: OverviewData) => setOverview(d))
      .catch(() => {});
    fetch('/api/data')
      .then((r) => r.json())
      .then((d: DatasetResponse) => setDatasets(d))
      .catch(() => {});
  }, []);

  const runTask67 = async (override?: typeof t67Form) => {
    const payload = override ?? t67Form;
    setT67Error('');
    try {
      const data = await postJson<Record<string, unknown>>('/api/task67/normalize', payload);
      setT67Result(data);
    } catch (e) {
      setT67Error(e instanceof Error ? e.message : 'Request failed');
    }
  };

  const runTask100 = async (overrideQuery?: string) => {
    const q = overrideQuery ?? t100Query;
    setT100Error('');
    try {
      const data = await postJson<Record<string, unknown>>('/api/task100/query', {
        info_need: q,
        strictAge: t100StrictAge,
        minPartialFraction: t100MinPartial,
      });
      setT100Result(data);
    } catch (e) {
      setT100Error(e instanceof Error ? e.message : 'Request failed');
    }
  };

  const runTask166 = async (overrideQuery?: string) => {
    const q = overrideQuery ?? t166Query;
    setT166Error('');
    try {
      const data = await postJson<Record<string, unknown>>('/api/task166/retrieve', {
        query: q,
        neural: t166Neural,
        topK: 5,
      });
      setT166Result(data);
    } catch (e) {
      setT166Error(e instanceof Error ? e.message : 'Request failed');
    }
  };

  const runTask199 = async (overrideQuery?: string) => {
    const q = overrideQuery ?? t199Query;
    setT199Error('');
    try {
      const data = await postJson<Record<string, unknown>>('/api/task199/synthesize', {
        query: q,
        entailmentThreshold: t199Entailment,
        conflictThreshold: t199Conflict,
      });
      setT199Result(data);
    } catch (e) {
      setT199Error(e instanceof Error ? e.message : 'Request failed');
    }
  };

  const runValidate = async () => {
    setValError('');
    try {
      const data = await postJson<NonNullable<typeof valResult>>('/api/validate', {
        taskId: valTaskId,
        emitOntNone: valEmitOntNone,
        jsonl: valJsonl,
      });
      setValResult(data);
    } catch (e) {
      setValError(e instanceof Error ? e.message : 'Validation failed');
    }
  };

  const sendToValidator = (taskId: 67 | 100 | 166 | 199, record: unknown) => {
    setValTaskId(taskId);
    setValJsonl(JSON.stringify(record));
    setValResult(null);
    setTab('validator');
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>NIH SPARK 2026 Workbench</h1>
          <p className="subtitle">
            dbGaP harmonization, cohort feasibility, PubMed/PMC provenance retrieval &amp; grounded synthesis
          </p>
        </div>
        {overview && (
          <div className="summary-bar">
            <span>{overview.counts.studies} studies</span>
            <span>{overview.counts.variables} variables</span>
            <span>{overview.counts.vocab_entries} vocab concepts</span>
            <span>
              {overview.counts.articles_indexed} articles indexed ({overview.counts.articles_filtered_out} filtered)
            </span>
          </div>
        )}
      </header>

      <nav className="tabs" role="tablist">
        {(
          [
            ['task67', 'Task 67: Normalization'],
            ['task100', 'Task 100: Cohort Feasibility'],
            ['task166', 'Task 166: Provenance'],
            ['task199', 'Task 199: Synthesis'],
            ['validator', 'Validator & Datasets'],
          ] as Array<[TabId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'task67' && (
        <div className="panel">
          <h2>Task 67 — dbGaP Semantic Variable Normalization</h2>
          <p className="desc">
            Cleans variable text, routes to semantic domain (LOINC / RxNorm / SNOMED CT / UMLS), enforces unit
            compatibility guards, and scores candidates using hybrid lexical + hashed embedding cosine similarity.
          </p>

          {overview && (
            <div className="presets">
              <span className="muted" style={{ alignSelf: 'center' }}>
                Presets:
              </span>
              {overview.presets.task67.map((p) => (
                <button
                  key={p.mapping_id}
                  className="btn-secondary"
                  onClick={() => {
                    const next = { ...p, emitOntNone: t67Form.emitOntNone };
                    setT67Form(next);
                    runTask67(next);
                  }}
                >
                  {p.variable_name} {p.units ? `(${p.units})` : ''}
                </button>
              ))}
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label>Variable Name</label>
              <input
                type="text"
                value={t67Form.variable_name}
                onChange={(e) => setT67Form({ ...t67Form, variable_name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Units</label>
              <input
                type="text"
                value={t67Form.units}
                onChange={(e) => setT67Form({ ...t67Form, units: e.target.value })}
                placeholder="e.g. mg/dL, years, mmHg, kg"
              />
            </div>
            <div className="field">
              <label>Study Accession (phs)</label>
              <input
                type="text"
                value={t67Form.study_accession}
                onChange={(e) => setT67Form({ ...t67Form, study_accession: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Variable Accession (phv)</label>
              <input
                type="text"
                value={t67Form.variable_accession}
                onChange={(e) => setT67Form({ ...t67Form, variable_accession: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label>Variable Description</label>
            <input
              type="text"
              value={t67Form.variable_description}
              onChange={(e) => setT67Form({ ...t67Form, variable_description: e.target.value })}
            />
          </div>
          <div className="row">
            <button className="btn" onClick={() => runTask67()}>
              Normalize Variable
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={t67Form.emitOntNone}
                onChange={(e) => setT67Form({ ...t67Form, emitOntNone: e.target.checked })}
              />
              Emit <code>ONT_NONE</code> when unmapped
            </label>
          </div>

          {t67Error && <div className="error-box">{t67Error}</div>}

          {t67Result && (
            <>
              <div className="kv-row">
                <div className="kv">
                  <div className="kv-label">Semantic Domain</div>
                  <div className="kv-val">{String(t67Result.semantic_domain)}</div>
                </div>
                <div className="kv">
                  <div className="kv-label">Target Vocabulary</div>
                  <div className="kv-val">{String(t67Result.target_vocabulary)}</div>
                </div>
                <div className="kv">
                  <div className="kv-label">Mapping Type</div>
                  <div className="kv-val">
                    <span
                      className={`badge ${
                        t67Result.mapping_type === 'exact'
                          ? 'badge-ok'
                          : t67Result.mapping_type
                          ? 'badge-accent'
                          : 'badge-warn'
                      }`}
                    >
                      {String(t67Result.mapping_type || 'unmapped')}
                    </span>
                  </div>
                </div>
                <div className="kv">
                  <div className="kv-label">Confidence</div>
                  <div className="kv-val">{String(t67Result.confidence)}</div>
                </div>
              </div>

              <h3>Cleaned Retrieval Query</h3>
              <pre className="pre">{String(t67Result.cleaned_query)}</pre>

              {Array.isArray(t67Result.candidates_scored) && t67Result.candidates_scored.length > 0 && (
                <>
                  <h3>Scored Candidates</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Label</th>
                        <th>Lexical</th>
                        <th>Dense</th>
                        <th>Hybrid (0.55L + 0.45D)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        t67Result.candidates_scored as Array<{
                          code: string;
                          label: string;
                          lex_score: number;
                          dense_score: number;
                          hybrid_score: number;
                        }>
                      ).map((c) => (
                        <tr key={c.code}>
                          <td className="mono">{c.code}</td>
                          <td>{c.label}</td>
                          <td className="mono">{c.lex_score.toFixed(4)}</td>
                          <td className="mono">{c.dense_score.toFixed(4)}</td>
                          <td className="mono">
                            <strong>{c.hybrid_score.toFixed(4)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              {Array.isArray(t67Result.rejected_by_unit) && t67Result.rejected_by_unit.length > 0 && (
                <>
                  <h3>Rejected by Unit Compatibility Guard</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Label</th>
                        <th>Allowed Units</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        t67Result.rejected_by_unit as Array<{
                          code: string;
                          label: string;
                          allowed_units: string[];
                        }>
                      ).map((r) => (
                        <tr key={r.code}>
                          <td className="mono">{r.code}</td>
                          <td>{r.label}</td>
                          <td className="mono">{r.allowed_units.filter(Boolean).join(', ') || '(unitless)'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                <h3 style={{ margin: 0 }}>Official JSONL Output Record</h3>
                <button
                  className="btn-secondary"
                  onClick={() => sendToValidator(67, t67Result.official_record)}
                >
                  Open in Schema Validator
                </button>
              </div>
              <pre className="pre">{JSON.stringify(t67Result.official_record, null, 2)}</pre>
            </>
          )}
        </div>
      )}

      {tab === 'task100' && (
        <div className="panel">
          <h2>Task 100 — dbGaP Cohort Feasibility</h2>
          <p className="desc">
            Deterministic, model-free parser extracting typed predicates (age, assay modality, study design, consent,
            condition, medication), topic requirements, and unverifiable temporal clauses. Returns <code>[]</code> when no
            study satisfies every requirement.
          </p>

          {overview && (
            <div className="presets">
              <span className="muted" style={{ alignSelf: 'center' }}>
                Presets:
              </span>
              {overview.presets.task100.map((q, i) => (
                <button
                  key={i}
                  className="btn-secondary"
                  onClick={() => {
                    setT100Query(q);
                    runTask100(q);
                  }}
                >
                  Query {i + 1}
                </button>
              ))}
            </div>
          )}

          <div className="field">
            <label>Information Need</label>
            <textarea
              rows={2}
              value={t100Query}
              onChange={(e) => setT100Query(e.target.value)}
            />
          </div>
          <div className="row">
            <button className="btn" onClick={() => runTask100()}>
              Evaluate Cohort Query
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={t100StrictAge}
                onChange={(e) => setT100StrictAge(e.target.checked)}
              />
              Strict numeric age (disable text inference)
            </label>
            <label className="checkbox-label">
              Min partial fraction:
              <input
                type="number"
                step={0.1}
                min={0}
                max={1}
                value={t100MinPartial}
                onChange={(e) => setT100MinPartial(parseFloat(e.target.value) || 0)}
                style={{ width: 68 }}
              />
            </label>
          </div>

          {t100Error && <div className="error-box">{t100Error}</div>}

          {t100Result && (
            <>
              <h3>Parsed Requirements</h3>
              <div className="row" style={{ marginTop: 4 }}>
                {(
                  t100Result.predicates as Array<{
                    type: string;
                    value?: string;
                    raw: string;
                    min?: number | null;
                    max?: number | null;
                    secondary?: boolean;
                  }>
                ).map((p, idx) => (
                  <span key={idx} className="badge badge-accent">
                    {p.type}:{' '}
                    {p.type === 'age'
                      ? `[${p.min ?? '-∞'}, ${p.max ?? '+∞'}] yrs (${p.raw})`
                      : `${p.value ?? p.raw}${p.secondary ? ' (secondary)' : ''}`}
                  </span>
                ))}
                {(t100Result.predicates as unknown[]).length === 0 && (
                  <span className="muted">No requirements parsed.</span>
                )}
              </div>

              {(t100Result.unverifiable as Array<{ text: string; reason: string }>).length > 0 && (
                <>
                  <h3>Unverifiable Clauses (Reported, Not Filtered)</h3>
                  {(t100Result.unverifiable as Array<{ text: string; reason: string }>).map((u, i) => (
                    <div key={i} className="muted">
                      <span className="badge badge-warn">{u.text}</span> — {u.reason}
                    </div>
                  ))}
                </>
              )}

              {(t100Result.relaxed as string[]).length > 0 && (
                <>
                  <h3>Relaxed Unsatisfiable Topics</h3>
                  <div className="row">
                    {(t100Result.relaxed as string[]).map((t) => (
                      <span key={t} className="badge">
                        {t}
                      </span>
                    ))}
                  </div>
                </>
              )}

              <h3>Ranked Qualifying Studies ({(t100Result.studies as unknown[]).length})</h3>
              {(t100Result.studies as unknown[]).length === 0 ? (
                <p className="muted">No study satisfied all requirements (calibrated abstention: results = []).</p>
              ) : (
                <div className="card-list">
                  {(
                    t100Result.studies as Array<{
                      accession: string | null;
                      phs: string;
                      title: string;
                      main_disease: string;
                      matched: number;
                      total: number;
                      unmet: string[];
                      score: number;
                      provenance: Array<{ predicate: string; source: string; span: string }>;
                    }>
                  ).map((s) => (
                    <div className="card" key={s.phs}>
                      <div className="row" style={{ justifyContent: 'space-between', marginTop: 0 }}>
                        <div>
                          <strong className="mono">{s.accession ?? s.phs}</strong> — {s.title}
                        </div>
                        <div className="row" style={{ marginTop: 0, gap: 6 }}>
                          <span className={`badge ${s.matched === s.total ? 'badge-ok' : 'badge-warn'}`}>
                            {s.matched}/{s.total} matched
                          </span>
                          <span className="badge">score {s.score}</span>
                        </div>
                      </div>
                      <div className="muted" style={{ marginTop: 4 }}>
                        Main disease: {s.main_disease}
                        {s.unmet.length > 0 ? ` · Unmet: ${s.unmet.join(', ')}` : ''}
                      </div>
                      <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
                        {s.provenance.map((ev, i) => (
                          <li key={i}>
                            <span className="mono">{ev.source}</span> ({ev.predicate}): {ev.span}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                <h3 style={{ margin: 0 }}>Official JSONL Output Record</h3>
                <button
                  className="btn-secondary"
                  onClick={() => sendToValidator(100, t100Result.official_record)}
                >
                  Open in Schema Validator
                </button>
              </div>
              <pre className="pre">{JSON.stringify(t100Result.official_record, null, 2)}</pre>
            </>
          )}
        </div>
      )}

      {tab === 'task166' && (
        <div className="panel">
          <h2>Task 166 — PubMed / PMC Provenance Retrieval</h2>
          <p className="desc">
            Multi-query expansion + BM25-weighted lexical ranking, fused with dense + cross-encoder rerank via
            reciprocal-rank fusion (RRF), multiplied by provenance weight (1.25× primary trial, 0.72× review). Returns up
            to 5 citations (<code>PMID:</code> preferred).
          </p>

          {overview && (
            <div className="presets">
              <span className="muted" style={{ alignSelf: 'center' }}>
                Presets:
              </span>
              {overview.presets.task166.map((q, i) => (
                <button
                  key={i}
                  className="btn-secondary"
                  onClick={() => {
                    setT166Query(q);
                    runTask166(q);
                  }}
                >
                  Query {i + 1}
                </button>
              ))}
            </div>
          )}

          <div className="field">
            <label>Provenance Query</label>
            <input
              type="text"
              value={t166Query}
              onChange={(e) => setT166Query(e.target.value)}
            />
          </div>
          <div className="row">
            <button className="btn" onClick={() => runTask166()}>
              Retrieve Origin Studies
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={t166Neural}
                onChange={(e) => setT166Neural(e.target.checked)}
              />
              Enable dense + cross-encoder RRF fusion
            </label>
          </div>

          {t166Error && <div className="error-box">{t166Error}</div>}

          {t166Result && (
            <>
              <h3>Expanded Query Variants</h3>
              <ul style={{ margin: '4px 0 8px', paddingLeft: 18, fontSize: 12 }}>
                {(t166Result.expanded_queries as string[]).map((v, i) => (
                  <li key={i} className="mono">
                    {v}
                  </li>
                ))}
              </ul>

              <h3>Ranked Candidates</h3>
              {(t166Result.candidates as unknown[]).length === 0 ? (
                <p className="muted">No matching indexed articles found (response = []).</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Identifier</th>
                      <th>Title / Journal</th>
                      <th>Type &amp; Mult.</th>
                      <th>Dense</th>
                      <th>Rerank</th>
                      <th>Final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      t166Result.candidates as Array<{
                        doc_id: string;
                        pmid: string | null;
                        pmcid: string | null;
                        title: string;
                        journal: string;
                        pub_year: number;
                        pub_type: string;
                        provenance_multiplier: number;
                        dense_score?: number;
                        rerank_score?: number;
                        score: number;
                      }>
                    ).map((c, idx) => (
                      <tr key={c.doc_id}>
                        <td>{idx + 1}</td>
                        <td className="mono">
                          {c.pmid ? `PMID: ${c.pmid}` : `PMCID: ${c.pmcid}`}
                          <div className="muted">{c.pmcid}</div>
                        </td>
                        <td>
                          <strong>{c.title}</strong>
                          <div className="muted">
                            {c.journal} ({c.pub_year})
                          </div>
                        </td>
                        <td>
                          {c.pub_type}
                          <div className="mono muted">{c.provenance_multiplier}×</div>
                        </td>
                        <td className="mono">{c.dense_score !== undefined ? c.dense_score.toFixed(4) : '—'}</td>
                        <td className="mono">{c.rerank_score !== undefined ? c.rerank_score.toFixed(4) : '—'}</td>
                        <td className="mono">
                          <strong>{c.score.toFixed(6)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                <h3 style={{ margin: 0 }}>Official JSONL Output Record</h3>
                <button
                  className="btn-secondary"
                  onClick={() => sendToValidator(166, t166Result.official_record)}
                >
                  Open in Schema Validator
                </button>
              </div>
              <pre className="pre">{JSON.stringify(t166Result.official_record, null, 2)}</pre>
            </>
          )}
        </div>
      )}

      {tab === 'task199' && (
        <div className="panel">
          <h2>Task 199 — Grounded Evidence Synthesis</h2>
          <p className="desc">
            Selects verbatim biomedical sentences under a 100-word budget with NLI entailment gating, checks pairwise and
            cross-source contradictions, and cites abstract excerpts via <code>PMID:</code> and full-text excerpts via{' '}
            <code>PMCID:</code>.
          </p>

          {overview && (
            <div className="presets">
              <span className="muted" style={{ alignSelf: 'center' }}>
                Presets:
              </span>
              {overview.presets.task199.map((q, i) => (
                <button
                  key={i}
                  className="btn-secondary"
                  onClick={() => {
                    setT199Query(q);
                    runTask199(q);
                  }}
                >
                  Query {i + 1}
                </button>
              ))}
            </div>
          )}

          <div className="field">
            <label>Research Question</label>
            <input
              type="text"
              value={t199Query}
              onChange={(e) => setT199Query(e.target.value)}
            />
          </div>
          <div className="row">
            <button className="btn" onClick={() => runTask199()}>
              Synthesize Evidence
            </button>
            <label className="checkbox-label">
              Entailment ≥
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={t199Entailment}
                onChange={(e) => setT199Entailment(parseFloat(e.target.value) || 0)}
                style={{ width: 64 }}
              />
            </label>
            <label className="checkbox-label">
              Conflict ≥
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={t199Conflict}
                onChange={(e) => setT199Conflict(parseFloat(e.target.value) || 0)}
                style={{ width: 64 }}
              />
            </label>
          </div>

          {t199Error && <div className="error-box">{t199Error}</div>}

          {t199Result && (
            <>
              <div className="kv-row">
                <div className="kv">
                  <div className="kv-label">Sentences Selected</div>
                  <div className="kv-val">{(t199Result.sentences as unknown[]).length}</div>
                </div>
                <div className="kv">
                  <div className="kv-label">Words (Budget 100)</div>
                  <div className="kv-val">{String(t199Result.word_count)}</div>
                </div>
                <div className="kv">
                  <div className="kv-label">Pool Considered</div>
                  <div className="kv-val">{String(t199Result.considered_count)}</div>
                </div>
                <div className="kv">
                  <div className="kv-label">Conflicts Detected</div>
                  <div className="kv-val">
                    {(t199Result.conflicts as unknown[]).length > 0 ? (
                      <span className="badge badge-warn">
                        {(t199Result.conflicts as unknown[]).length} conflict(s)
                      </span>
                    ) : (
                      '0'
                    )}
                  </div>
                </div>
              </div>

              {(t199Result.conflicts as Array<{ a: string; b: string; p_contradiction: number }>).length > 0 && (
                <>
                  <h3>Detected Evidence Disagreements</h3>
                  {(t199Result.conflicts as Array<{ a: string; b: string; p_contradiction: number }>).map((c, i) => (
                    <div key={i} className="muted">
                      References <span className="mono">[{c.a}]</span> and <span className="mono">[{c.b}]</span> — p(contradiction) ={' '}
                      <strong className="mono">{c.p_contradiction}</strong>
                    </div>
                  ))}
                </>
              )}

              <h3>Response String (Official Format)</h3>
              <pre className="pre">
                {String((t199Result.official_record as { response_str: string }).response_str)}
              </pre>

              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                <h3 style={{ margin: 0 }}>Official JSONL Output Record</h3>
                <button
                  className="btn-secondary"
                  onClick={() => sendToValidator(199, t199Result.official_record)}
                >
                  Open in Schema Validator
                </button>
              </div>
              <pre className="pre">{JSON.stringify(t199Result.official_record, null, 2)}</pre>
            </>
          )}
        </div>
      )}

      {tab === 'validator' && (
        <>
          <div className="panel">
            <h2>Strict Submission Schema Validator</h2>
            <p className="desc">
              Validates JSONL lines against the official NIH SPARK task contracts (<code>common/submission_schema.py</code>).
            </p>
            <div className="row" style={{ marginBottom: 10 }}>
              <label className="checkbox-label">
                Task:
                <select
                  value={valTaskId}
                  onChange={(e) => setValTaskId(Number(e.target.value) as 67 | 100 | 166 | 199)}
                >
                  <option value={67}>Task 67 (Normalization)</option>
                  <option value={100}>Task 100 (Cohort Feasibility)</option>
                  <option value={166}>Task 166 (Provenance)</option>
                  <option value={199}>Task 199 (Synthesis)</option>
                </select>
              </label>
              {valTaskId === 67 && (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={valEmitOntNone}
                    onChange={(e) => setValEmitOntNone(e.target.checked)}
                  />
                  Allow <code>ONT_NONE</code>
                </label>
              )}
              <button className="btn" onClick={runValidate}>
                Validate JSONL
              </button>
            </div>
            <div className="field">
              <textarea
                rows={6}
                placeholder="Paste one JSON record per line (or send an output record from any task tab)."
                value={valJsonl}
                onChange={(e) => setValJsonl(e.target.value)}
              />
            </div>
            {valError && <div className="error-box">{valError}</div>}
            {valResult && (
              <div style={{ marginTop: 10 }}>
                <span
                  className={`badge ${valResult.invalid_count === 0 ? 'badge-ok' : 'badge-err'}`}
                >
                  {valResult.valid_count}/{valResult.total} valid
                </span>
                <table>
                  <thead>
                    <tr>
                      <th>Line</th>
                      <th>Status</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valResult.results.map((r) => (
                      <tr key={r.line}>
                        <td className="mono">{r.line}</td>
                        <td>
                          <span className={`badge ${r.valid ? 'badge-ok' : 'badge-err'}`}>
                            {r.valid ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                        <td className="mono">{r.error || 'Schema contract satisfied'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {overview && (
            <div className="panel">
              <h2>Configured Offline Models (Reference Registry)</h2>
              <p className="desc">
                In-browser Node.js runtime uses the deterministic mock scoring backend from{' '}
                <code>common/local_llm.py</code> (64-dim CRC32 hashed embeddings, lexical reranker, negation-aware NLI).
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Role / Pooling</th>
                    <th>License</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.models.embedders.map((m) => (
                    <tr key={m.name}>
                      <td className="mono">{m.name}</td>
                      <td>Embedder ({m.pooling})</td>
                      <td>{m.license}</td>
                      <td>{m.queryPrefix ? 'Query prefix enabled' : 'No prefix'}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="mono">{overview.models.reranker.name}</td>
                    <td>{overview.models.reranker.role}</td>
                    <td>{overview.models.reranker.license}</td>
                    <td>{overview.models.reranker.notes}</td>
                  </tr>
                  <tr>
                    <td className="mono">{overview.models.nli.name}</td>
                    <td>{overview.models.nli.role}</td>
                    <td>{overview.models.nli.license}</td>
                    <td>Labels: {overview.models.nli.labels.join(', ')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {datasets && (
            <div className="panel">
              <h2>Loaded Fixture Datasets</h2>
              <h3>PubMed / PMC Articles (with Ingest Filter Status)</h3>
              <table>
                <thead>
                  <tr>
                    <th>Doc / PMCID / PMID</th>
                    <th>Title</th>
                    <th>Date / Type</th>
                    <th>Ingest Status</th>
                  </tr>
                </thead>
                <tbody>
                  {datasets.articles.map((a) => (
                    <tr key={a.doc_id}>
                      <td className="mono">
                        {a.pmcid}
                        <div className="muted">PMID {a.pmid}</div>
                      </td>
                      <td>{a.title}</td>
                      <td>
                        {a.pub_year}-{String(a.pub_month).padStart(2, '0')} · {a.pub_type}
                      </td>
                      <td>
                        <span className={`badge ${a.filter_status.ok ? 'badge-ok' : 'badge-warn'}`}>
                          {a.filter_status.ok ? 'INDEXED' : `SKIPPED`}
                        </span>
                        {a.filter_status.reason && (
                          <div className="muted">{a.filter_status.reason}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3>Built-in Terminology Index ({datasets.vocab.length} concepts)</h3>
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Vocab</th>
                    <th>Domain</th>
                    <th>Label</th>
                    <th>Allowed Units</th>
                  </tr>
                </thead>
                <tbody>
                  {datasets.vocab.map((v) => (
                    <tr key={v.code}>
                      <td className="mono">{v.code}</td>
                      <td>{v.vocab}</td>
                      <td>{v.domain}</td>
                      <td>{v.label}</td>
                      <td className="mono">{v.allowed_units.filter(Boolean).join(', ') || '(unitless)'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3>dbGaP Study Index ({datasets.studies.length} studies)</h3>
              <table>
                <thead>
                  <tr>
                    <th>Accession</th>
                    <th>Title</th>
                    <th>Main Disease</th>
                    <th>Modalities</th>
                    <th>Consent</th>
                  </tr>
                </thead>
                <tbody>
                  {datasets.studies.map((s) => (
                    <tr key={s.phs}>
                      <td className="mono">{s.accession ?? s.phs}</td>
                      <td>{s.title}</td>
                      <td>{s.main_disease}</td>
                      <td>{s.modalities.join(', ')}</td>
                      <td className="mono">{s.consent_codes.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
