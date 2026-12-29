# PathForge backend (FastAPI) with its data, for any host that runs a Docker image:
# Hugging Face Spaces (Docker), Render, Railway, Fly.io ...
# Build from the repository root:  docker build -t pathforge-api .
FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.cache/huggingface

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
# CPU-only PyTorch: no GPU on these hosts, and the image is about 1.5 GB smaller.
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.13.0 \
 && pip install -r backend/requirements.txt

# Download the embedding model once, at build time, so the server starts without it.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

COPY backend backend
COPY data data

# Run as a normal user (Hugging Face Spaces requires uid 1000). app_state/ holds the SQLite database.
RUN useradd -m -u 1000 app && mkdir -p data/app_state && chown -R app /app
USER app
WORKDIR /app/backend

# Hosts pass the port in $PORT (Hugging Face Spaces uses 7860 by default).
EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
