# Terminology index for dbGaP Task 1 (Task 67)

Task 67 maps dbGaP variables to SNOMED CT, LOINC, RxNorm and UMLS. The application reads a prebuilt `vocab.sqlite`.
It never reads the licensed downloads, and it builds nothing at container start.

## 1. Get the downloads (each needs your own licence / UMLS account)

| Vocabulary | Download | Needed files |
|---|---|---|
| SNOMED CT | US Edition RF2 release (NLM / SNOMED International) | `Snapshot/Terminology/sct2_Concept_Snapshot*`, `sct2_Description_Snapshot-en*`, `Snapshot/Refset/Language/der2_cRefset_Language*` |
| LOINC | loinc.org download | `Loinc.csv` (`LoincTableCore.csv` also works) |
| RxNorm | RxNorm Full Monthly Release | `rrf/RXNCONSO.RRF` |
| UMLS | UMLS Metathesaurus Full Subset | `META/MRCONSO.RRF` (plain, or split `.aa.gz`, `.ab.gz`) |

Put them under `spark-2026/vocab_src/{snomed,loinc,rxnorm,umls}/`. That folder, the RF2 / `Loinc.csv` / `RXN*.RRF` / `MR*.RRF`
names and `vocab.sqlite*` are in `.gitignore`. Each path may be an unzipped folder or the `.zip` itself.

## 2. Build once, on your machine

```
cd spark-2026
python -m scripts.build_vocab_index --snomed vocab_src/snomed --loinc vocab_src/loinc --rxnorm vocab_src/rxnorm --umls vocab_src/umls
```

Output: `spark-2026/index/vocab.sqlite` (or `$SPARK_INDEX_DIR`). Any subset of the four flags works. `--limit 1000` does a quick
check run. `--umls-max-terms` (default 6) and `--umls-sab` keep the UMLS part small. The file is written as `vocab.sqlite.building`
and renamed only when complete.

Expected size is a rough estimate, not measured: a few GB with full UMLS, well under 1 GB for SNOMED + LOINC + RxNorm.

## 3. Check it

```
python -m unittest discover -s tests
python -m scripts.eval_task1_sample --index-dir index     # recall on the 13 official sample rows
```

The thresholds in `dbgap/task67_vocab.py` (`EXACT_THRESHOLD`, `RELATED_THRESHOLD`, `MULTI_MARGIN`) are placeholders until
you run the second command against a real index and calibrate them.

## 4. Licensing before you ship

Only `vocab.sqlite` goes into the Docker image (`COPY index/ /index/`). It contains terms and codes from licensed content.
Confirm that the UMLS, SNOMED CT, LOINC and RxNorm licences allow redistributing derived term lists inside your submission image
before you push it. If not, do not include that vocabulary; Task 67 still works with the others.
