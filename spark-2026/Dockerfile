FROM --platform=linux/amd64 python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    SPARK_INDEX_DIR=/index \
    SPARK_MODEL_BACKEND=real \
    SPARK_MODELS_DIR=/models
WORKDIR /app
# Dependencies are installed at BUILD time; the running container needs no network.
COPY requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt
COPY common/ /app/common/
COPY dbgap/ /app/dbgap/
COPY pubmed/ /app/pubmed/
COPY configs/ /app/configs/
COPY tests/ /app/tests/
COPY scripts/ /app/scripts/
# Prebuilt indexes (dbgap.sqlite, pubmed.sqlite) produced beforehand by `python -m scripts.build_indexes`.
# The build fails here if ./index is missing, by design: run.sh never builds an index at startup.
COPY index/ /index/
# Models: run `python -m scripts.stage_models` first. It copies ONE weight format per model (model.safetensors plus the
# config / tokenizer files) into ./models, about 1 GB instead of 4.4 GB of duplicate formats. .dockerignore guards this too.
COPY models/ /models/
COPY run.sh /app/run.sh
RUN chmod +x /app/run.sh
ENTRYPOINT ["/app/run.sh"]
