# Offline models

Four open models, loaded strictly offline from `$SPARK_MODELS_DIR/<name>/` (`model.safetensors` only):

| Folder | Role | License | Notes |
|---|---|---|---|
| `bge-small-en-v1.5` | embeddings | MIT | CLS pooling; the query prefix `Represent this sentence for searching relevant passages: ` is added to **queries only** |
| `pubmedbert-base-embeddings` | embeddings | Apache-2.0 | mean pooling, no prefix |
| `ms-marco-MiniLM-L6-v2` | cross-encoder reranker | Apache-2.0 | one relevance logit, reported as its sigmoid |
| `nli-deberta-v3-xsmall` | NLI | Apache-2.0 | label order read from `config.json` (`contradiction`, `entailment`, `neutral`) |

## Switches

| Variable | Values | Default |
|---|---|---|
| `SPARK_MODEL_BACKEND` | `mock` / `real` | `mock` (unit tests; the Docker image sets `real`) |
| `SPARK_MODELS_DIR` | folder with the four model folders | `/models` |
| `SPARK_EMBEDDER` | `bge-small-en-v1.5` / `pubmedbert-base-embeddings` | `bge-small-en-v1.5` |
| `SPARK_NEURAL_RETRIEVAL` | `0` turns off the dense + cross-encoder stage of Task 166 / 199 retrieval | on |

`SPARK_EMBEDDER` wins over the `model.embedder_id` key in `configs/*.yaml` (the YAML files are not read automatically by
`run.sh`; they document the defaults, and `resolve_model_config(yaml_model_block)` accepts them). An unknown name is an
error at start-up. The real backend checks that every model folder exists when it is created, so a missing model fails
before a long run starts.

## Where the models are used

* **Task 67**: the variable text is embedded as a *query*, ontology candidates as *documents*.
* **Task 166 / 199 retrieval**: BM25 candidate pool, then dense similarity and cross-encoder relevance (title + abstract),
  fused with the lexical order by reciprocal-rank fusion; the provenance multiplier is applied after fusion. This re-scores a
  lexically retrieved pool. There is no dense first-stage index, so a document with no lexical overlap is never retrieved.
* **Task 199**: cross-encoder orders candidate sentences (floor 0.05); NLI entailment gates each sentence against its
  preceding sentence + itself; NLI conflict check reports contradictions between selected sentences and adds one
  contradicting passage from a different source when the 100-word budget allows.

Measured on `nli-deberta-v3-xsmall`: entailment of a verbatim sentence drops from 0.99 to 0.004-0.2 when unrelated text
*follows* it in the premise, and stays 0.99 when the context comes first. The premise therefore never includes the next sentence.
NLI can also misfire on loosely related statements (it scored "bleeding events were more frequent" against "aspirin reduced
recurrence" as a 0.96 contradiction); the relevance floor keeps such sentences out of the evidence in the first place.

## Docker and format hygiene

Downloaded folders carry duplicate weights (`pytorch_model.bin`, ONNX variants, OpenVINO, Flax): 4.4 GB for these four models.

```bash
python -m scripts.stage_models --src ../models --dst ./models   # one weight format per model: about 0.96 GB
python -m scripts.smoke_test_models --models-dir ./models       # offline check of all four models
```

`pytorch_model.bin` is never loaded (`use_safetensors=True`), which also avoids pickle deserialisation.
`requirements.txt` pins the versions tested here; the Docker build (which installs them) has not been run.
