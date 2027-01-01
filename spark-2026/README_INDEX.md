# Prebuilt indexes (no startup indexing, zero egress)

`run.sh` only **loads** prebuilt SQLite indexes. It never calls `build_dbgap_index` or `build_pubmed_index`
and makes no network calls. If an index is missing it exits with an error that names the fix.

## Where the indexes live

| File | Used by tasks | Built from |
|---|---|---|
| `<index dir>/dbgap.sqlite` | 67, 100 | `dbgap.tar.gz` |
| `<index dir>/pubmed.sqlite` | 166, 199 | `pubmed_snapshot/` + `Challenge_PMCIDs.txt` |
| `<index dir>/build_report.json` | n/a | counts, sha256 of each index, `ingest_flags` list |

`<index dir>` is `$SPARK_INDEX_DIR`, default `/index`. `run.sh --index <dir>` overrides it per run.

## 1. Build (once, on a build machine)

```bash
python -m scripts.build_indexes --input /path/to/nih_spark_data --index-dir ./index
# dbGaP only / quick check on the first 25 studies:
python -m scripts.build_indexes --input /path/to/nih_spark_data --index-dir ./index --only dbgap --max-studies 25
```

The build is streaming (constant memory) and atomic: each index is written to `<name>.building` and renamed only on
success. Journal mode is switched to `DELETE`, so the files open from a read-only mount.

## 2. Ship the index with the container (pick one)

* **Copy into the image (default).** The `Dockerfile` has `COPY index/ /index/`, so run step 1 with
  `--index-dir ./index` before `docker build`. The build fails if `./index` is missing.
* **Mount at run time.** `docker run --network none -v "$PWD/index:/index:ro" -v "$PWD/data:/data:ro" -v "$PWD/out:/out" <image> --task 100`

## PubMed / PMC sources

`<input>/pubmed_snapshot/` (or each `--pubmed-source <dir-or-file>`, repeatable) may mix:

* PubMed baseline `pubmed*.xml.gz` / `.xml`. Kept: publication date 1959-01-01 to 2026-07-31 and not the Preprint
  publication type (MeSH UI D000076942). Not filtered by `Challenge_PMCIDs.txt`.
* PMC articles in the `s3://pmc-oa-opendata` layout: `PMC<id>.<ver>.xml` (JATS) or `.txt` plain text (used only when no XML
  exists), each with a `PMC<id>.<ver>.json` sidecar. The sidecar is metadata only (no abstract or body) and is paired with
  the body file of the same stem, so any version (`.1`, `.2`, ...) works; `xml_url` / `text_url` (with `?md5=...` stripped)
  are a fallback for naming variants. A sidecar without a body file creates no document (`skipped_no_body`).
  Persisted in `articles`: `pmid` (NULL when null), `article_version` (int), `doi`, `mid`, `title` (verbatim), `citation`,
  `is_pmc_openaccess`, `is_manuscript`, `is_historical_ocr`, `is_retracted` (0/1/NULL) and `license_code`. Retracted articles
  are indexed and counted (`pmc_retracted`, plus an `ingest_flags` row), not dropped.
  Strictly filtered by `Challenge_PMCIDs.txt`; non-listed files are skipped by file name before they are parsed. If a PMCID
  has several versions the lowest is kept and the rest are listed in `ingest_flags`.

There is no fallback to the whole input directory (it also holds `dbgap.tar.gz`). Passages carry the citation rule from
the SOP: abstract text is cited as `PMID: <id>`, PMC full text as `PMCID: PMC<id>`; section boundaries are kept.

## Task 100 (offline)

`dbgap/task100_feasibility.py` parses the information need with deterministic rules (no model is loaded). A study must
satisfy every predicate. Numeric age ranges (from `var_summary.xml`, normalised to years) decide whenever a study has them.
For a study with no numeric age data, a keyword request (adult / pediatric / elderly) falls back to the study text, is
marked `inferred` in the evidence and scores lower; `strict_age=True` disables that fallback. There is no cap on the number
of returned studies (the FAQ sets none).

## Versioned dbGaP accessions

Study accessions come from `_meta.accession` of `dbgap/studies/<phs.vN.pM>/<phs.vN.pM>.json`. A study without a
versioned accession is stored with `accession = NULL` and listed in the `ingest_flags` table (and in
`build_report.json`). Task 100 skips such studies, logs a warning count with the list, and never invents a version.
