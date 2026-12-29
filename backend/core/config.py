"""
Central configuration for the PathForge backend.

Every path, formula weight and tunable threshold lives here so that:
  * services never guess file locations from the current working directory,
  * a formula can be tuned in one place and is covered by tests,
  * secrets come only from the environment (.env), never from code.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent

# .env sits at the project root (PathForgeAI/.env) and is git-ignored.
load_dotenv(PROJECT_ROOT / ".env")


def _path_from_env(name: str, default: Path) -> Path:
    """Read a path from the environment; relative values are resolved from the project root."""
    raw = os.getenv(name)
    if not raw:
        return default
    path = Path(raw)
    return path if path.is_absolute() else (PROJECT_ROOT / path).resolve()


# ---------------------------------------------------------------------------
# Data artefacts (produced by the notebooks in /notebooks)
# ---------------------------------------------------------------------------
DATA_DIR = _path_from_env("DATA_DIR", PROJECT_ROOT / "data")

ROLE_SKILL_PATH = DATA_DIR / "req_skill_graph.csv"          # backend/scripts/build_skill_graph.py (notebook 07 method)
SKILL_DEMAND_PATH = DATA_DIR / "skill_demand.csv"           # backend/scripts/build_skill_graph.py
AI_EXPOSURE_PATH = DATA_DIR / "ai_exposure_results.csv"     # notebook 09
JOBS_PATH = DATA_DIR / "jobs_tech_master.csv"               # cleaned job postings (April 2024 snapshot)
JOB_SKILLS_PATH = DATA_DIR / "job_skills.csv"               # backend/scripts/build_skill_graph.py
FAISS_INDEX_PATH = _path_from_env("FAISS_INDEX_PATH", DATA_DIR / "PathForge.index")  # notebook 03

# ---------------------------------------------------------------------------
# Skill-gap and roadmap scoring (existing semantics, unchanged)
#   priority_score = (skill_demand_pct / 100) * requirement_weight
# ---------------------------------------------------------------------------
REQUIREMENT_WEIGHTS: dict[str, float] = {
    "Core": 1.00,
    "Common": 0.75,
    "Supporting": 0.50,
    "Rare": 0.25,
}
DEFAULT_REQUIREMENT_WEIGHT = 0.25  # the existing code used fillna(0.25)

PHASE_BY_LEVEL: dict[str, str] = {
    "Core": "Phase 1 - Core Skills",
    "Common": "Phase 2 - Important Skills",
    "Supporting": "Phase 3 - Supporting Skills",
    "Rare": "Phase 4 - Optional Skills",
}
DEFAULT_PHASE = "Phase 4 - Optional Skills"

# ---------------------------------------------------------------------------
# Career resilience (notebook 10, provisional heuristic - not a prediction)
#   resilience = 100 * (0.40*D + 0.30*T + 0.30*(1 - E))
# ---------------------------------------------------------------------------
TASK_EXPOSURE_WEIGHTS: dict[str, float] = {
    "AI-substitutable": 1.00,
    "AI-augmented": 0.60,
    "AI-complementary": 0.20,
}
RESILIENCE_WEIGHTS: dict[str, float] = {
    "market_demand": 0.40,
    "transferability": 0.30,
    "ai_resistance": 0.30,  # applied to (1 - task-based exposure)
}

# ---------------------------------------------------------------------------
# Role matchmaking (new, proposed starting weights - tune with real feedback)
# ---------------------------------------------------------------------------
ROLE_MATCH_WEIGHTS: dict[str, float] = {
    "skill_coverage": 0.60,       # demand-weighted share of the role's skills the user has
    "semantic_similarity": 0.40,  # resume text vs. postings for that role (MiniLM + FAISS vectors)
}
LOW_SAMPLE_ROLE_JOBS = 10

# Credit a resume skill gets in role matching, by where the resume shows it.
# Heuristic, tunable: a skill only listed (or mentioned in passing) counts half,
# so a long skills list cannot outrank real project/work evidence.
# Skills the user types in themselves are not weighted (full credit).
EVIDENCE_WEIGHTS: dict[str, float] = {
    "demonstrated": 1.0,
    "certified": 1.0,
    "listed": 0.5,
    "mentioned": 0.5,
}  # roles built from fewer postings than this are flagged as low-sample

# Readiness stages used by the roadmap agent to say "where to start".
# Heuristic cut-offs on readiness_pct (demand-weighted coverage of the target role).
READINESS_STAGES: list[tuple[float, str, str]] = [
    # (lower bound inclusive, stage, guidance)
    (75.0, "Job-ready", "You have most of what this role asks for. Close the last gaps and show your work in projects."),
    (50.0, "Advancing", "You have a solid base. Focus on the remaining must-have and often-asked skills."),
    (25.0, "Developing", "You have some relevant skills. Learn the must-have skills before anything else."),
    (0.0, "Foundation", "Most must-have skills are still ahead of you. Start with the first one below, one step at a time."),
]

# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
# Default is the model notebook 09 used successfully; override via .env.
LLM_MODEL = os.getenv("LLM_MODEL", "gemini-3.1-flash-lite")
LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.2"))
LLM_MAX_OUTPUT_TOKENS = int(os.getenv("LLM_MAX_OUTPUT_TOKENS", "900"))
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "25"))
# Bounded retries for transient provider errors (HTTP 408/429/5xx and timeouts).
LLM_RETRY_ATTEMPTS = int(os.getenv("LLM_RETRY_ATTEMPTS", "3"))


def get_gemini_api_key() -> str | None:
    """Read the key at call time; it is never stored on objects that get logged or returned."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return key or None


# ---------------------------------------------------------------------------
# Uploads and API
# ---------------------------------------------------------------------------
# Load the embedding model + role vectors in a background thread at startup,
# so the first resume request does not wait ~10 s. Off by default for fast --reload.
WARMUP_MODELS = os.getenv("WARMUP_MODELS", "false").strip().lower() in ("1", "true", "yes")

MAX_RESUME_SIZE_MB = float(os.getenv("MAX_RESUME_SIZE_MB", "5"))
MAX_RESUME_PAGES = int(os.getenv("MAX_RESUME_PAGES", "10"))
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGIN", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]


# ---------------------------------------------------------------------------
# Plain-language labels (the UI shows these words instead of numbers)
# ---------------------------------------------------------------------------
IMPORTANCE_LABELS: dict[str, str] = {
    "Core": "Must-have",
    "Common": "Often asked",
    "Supporting": "Sometimes asked",
    "Rare": "Rarely asked",
}
# How many postings ask for something, in words (same cut-offs as requirement levels).
FREQUENCY_WORDS: dict[str, str] = {"Core": "Most", "Common": "Many", "Supporting": "Some", "Rare": "A few"}

# Role fit: (min core coverage %, min match score, label). First rule that holds wins. Heuristic.
ROLE_FIT_RULES: list[tuple[float, float, str]] = [
    (75.0, 40.0, "Strong fit"),
    (50.0, 30.0, "Good fit"),
    (0.0, 20.0, "Possible fit"),
]
ROLE_FIT_DEFAULT = "Stretch"

# Skill outlook from the resilience score, and AI wording from task exposure E. Heuristic bands.
OUTLOOK_BANDS: list[tuple[float, str]] = [(55.0, "Widely valued"), (30.0, "Solid"), (0.0, "Specialised")]
AI_EXPOSURE_BANDS: list[tuple[float, str]] = [
    (0.66, "AI can do much of this"),
    (0.46, "AI assists here"),
    (0.0, "Mostly human work"),
]

# ---------------------------------------------------------------------------
# Job Hunter agent
# ---------------------------------------------------------------------------
APP_DB_PATH = _path_from_env("APP_DB_PATH", DATA_DIR / "app_state" / "pathforge.db")  # git-ignored
JOB_SEARCH_CACHE_SECONDS = int(os.getenv("JOB_SEARCH_CACHE_SECONDS", "3600"))  # be polite to free APIs
JOB_SEARCH_TIMEOUT_SECONDS = float(os.getenv("JOB_SEARCH_TIMEOUT_SECONDS", "15"))
JOB_SEARCH_MAX_RESULTS = 40
JOB_MATCH_WEIGHTS: dict[str, float] = {
    "skill_coverage": 0.70,   # share of the posting's technical skills the user has
    "title_alignment": 0.30,  # overlap between the posting title and the target role
}
# A posting that names only one or two skills says little about fit, so coverage is
# counted as if it named at least this many (1 of 1 becomes 1 of 3).
JOB_MIN_SKILLS_FOR_FULL_COVERAGE = 3
JOB_FIT_BANDS: list[tuple[float, str]] = [
    (0.65, "Strong fit"), (0.45, "Good fit"), (0.25, "Possible fit"), (0.0, "Stretch"),
]
WARMUP_JOB_BOARDS = os.getenv("WARMUP_JOB_BOARDS", "true").lower() == "true"  # preload company boards at start-up
MAX_QUEUE_BATCH = 10  # jobs that can be added to the apply queue at once
# Optional India job source (free key from developer.adzuna.com). Without it, India
# results come from Jobicy's "open to India" remote roles plus links to Indian job sites.
ADZUNA_APP_ID = os.getenv("ADZUNA_APP_ID", "").strip()
ADZUNA_APP_KEY = os.getenv("ADZUNA_APP_KEY", "").strip()


def validate_weights() -> None:
    """Fail fast at import time if a weight table no longer sums to 1."""
    for name, weights in {
        "RESILIENCE_WEIGHTS": RESILIENCE_WEIGHTS,
        "ROLE_MATCH_WEIGHTS": ROLE_MATCH_WEIGHTS,
        "JOB_MATCH_WEIGHTS": JOB_MATCH_WEIGHTS,
    }.items():
        total = sum(weights.values())
        if abs(total - 1.0) > 1e-9:
            raise ValueError(f"{name} must sum to 1.0, got {total}")


validate_weights()
