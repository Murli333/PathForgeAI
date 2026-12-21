"""
Sentence-embedding access (all-MiniLM-L6-v2, 384 dimensions) and the FAISS
job index built in notebook 03.

Loading the model takes a few seconds, so it happens once per process on
first use (lru_cache) rather than at import time; the API starts instantly
and endpoints that do not need embeddings never pay that cost.

Verified on 2026-12-21: FAISS row i is the normalised embedding of
jobs_tech_master.csv row i's 'cleaned' text (cosine 1.0 on sampled rows).
"""

from __future__ import annotations

import logging
import re
from functools import lru_cache

import numpy as np
import pandas as pd

from core import config, data_store
from core.exceptions import ServiceUnavailableError

logger = logging.getLogger("pathforge.embeddings")

CHUNK_WORDS = 180  # MiniLM truncates at 256 word-pieces; ~180 words stays under that


@lru_cache(maxsize=1)
def get_model():
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError as exc:
        raise ServiceUnavailableError("sentence-transformers is not installed.") from exc
    try:
        # Prefer the local Hugging Face cache; fall back to a download if missing.
        return SentenceTransformer(config.EMBEDDING_MODEL, local_files_only=True)
    except Exception:
        try:
            return SentenceTransformer(config.EMBEDDING_MODEL)
        except Exception as exc:
            raise ServiceUnavailableError(f"Embedding model could not be loaded: {exc}") from exc


@lru_cache(maxsize=1)
def get_job_vectors() -> np.ndarray:
    """All job vectors from the FAISS index, shape (n_jobs, 384), L2-normalised."""
    try:
        import faiss
    except ImportError as exc:
        raise ServiceUnavailableError("faiss is not installed.") from exc
    if not config.FAISS_INDEX_PATH.exists():
        raise ServiceUnavailableError("FAISS index not found.")
    index = faiss.read_index(str(config.FAISS_INDEX_PATH))
    return index.reconstruct_n(0, index.ntotal)


@lru_cache(maxsize=1)
def get_role_centroids() -> dict[str, np.ndarray]:
    """
    One vector per reliable role: the normalised mean of the vectors of the
    postings whose title equals that role name (how notebook 07 defined roles).
    Re-posts of the same ad under the same title are counted once, as in
    req_skill_graph.csv. job_skills.csv rows are aligned with the FAISS index.
    """
    vectors = get_job_vectors()
    if config.JOB_SKILLS_PATH.exists():
        jobs = pd.read_csv(config.JOB_SKILLS_PATH, usecols=["title", "duplicate_in_role"])
        keep = ~jobs["duplicate_in_role"].astype(bool)
    else:
        jobs = pd.read_csv(config.JOBS_PATH, usecols=["title"])
        keep = pd.Series(True, index=jobs.index)
    titles = jobs["title"].astype(str).str.strip()
    if len(titles) != len(vectors):
        raise ServiceUnavailableError("FAISS index and job dataset have different lengths.")
    titles = titles[keep]
    roles = set(data_store.list_roles())
    centroids: dict[str, np.ndarray] = {}
    for role, positions in titles.groupby(titles).groups.items():
        if role in roles:
            mean = vectors[np.asarray(list(positions))].mean(axis=0)
            norm = np.linalg.norm(mean)
            if norm > 0:
                centroids[role] = mean / norm
    return centroids


def clean_for_embedding(text: str) -> str:
    """Rough equivalent of the jobs' 'cleaned' column: lowercase words, no contact noise."""
    text = re.sub(r"\S+@\S+|https?://\S+|www\.\S+|\S+\.com\S*", " ", text.lower())
    text = re.sub(r"[^a-z0-9+#.\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def embed_document(text: str) -> np.ndarray:
    """Embed a long document as the normalised mean of ~180-word chunk embeddings."""
    words = clean_for_embedding(text).split()
    if not words:
        raise ServiceUnavailableError("No text to embed.")
    chunks = [" ".join(words[i:i + CHUNK_WORDS]) for i in range(0, len(words), CHUNK_WORDS)]
    vectors = get_model().encode(chunks, convert_to_numpy=True, normalize_embeddings=True)
    mean = vectors.mean(axis=0)
    return mean / np.linalg.norm(mean)


def semantic_available() -> bool:
    try:
        get_role_centroids()
        get_model()
        return True
    except ServiceUnavailableError as exc:
        logger.warning("Semantic matching unavailable: %s", exc.message)
        return False
