"""
Cached, validated access to the analytical datasets.

Each loader reads its CSV once per process (functools.lru_cache), checks the
columns it depends on and normalises skill names the same way everywhere
(strip + lowercase). Services ask this module for data instead of calling
pd.read_csv themselves, so a schema problem is reported in one place.
"""

from __future__ import annotations

import json
from functools import lru_cache

import numpy as np
import pandas as pd

from core import config
from core.exceptions import DatasetError


def _read_csv(path, required: set[str], **kwargs) -> pd.DataFrame:
    if not path.exists():
        raise DatasetError(f"Dataset not found: {path.name}")
    try:
        df = pd.read_csv(path, **kwargs)
    except Exception as exc:  # malformed file
        raise DatasetError(f"Could not read {path.name}: {exc}") from exc
    df = df.drop(columns=[c for c in df.columns if str(c).startswith("Unnamed:")])
    missing = required - set(df.columns)
    if missing:
        raise DatasetError(f"{path.name} is missing required columns: {sorted(missing)}")
    return df


def normalise_text_key(value: str) -> str:
    return " ".join(str(value).strip().casefold().split())


@lru_cache(maxsize=1)
def load_role_skills() -> pd.DataFrame:
    """
    Role -> skill requirements (req_skill_graph.csv, built by scripts/build_skill_graph.py).

    Only roles with at least 5 postings were kept by the notebook. Columns:
    role, skill, job_count, role_job_count, skill_demand_pct, requirement_level,
    plus role_key (casefolded role name for lookups).
    """
    df = _read_csv(
        config.ROLE_SKILL_PATH,
        {"role", "skill", "job_count", "role_job_count", "skill_demand_pct", "requirement_level"},
    )
    df = df.dropna(subset=["role", "skill"]).copy()
    df["role"] = df["role"].astype(str).str.strip()
    df["role_key"] = df["role"].map(normalise_text_key)
    df["skill"] = df["skill"].astype(str).str.strip().str.casefold()
    df["skill_demand_pct"] = pd.to_numeric(df["skill_demand_pct"], errors="coerce").fillna(0.0)
    df["requirement_weight"] = (
        df["requirement_level"].map(config.REQUIREMENT_WEIGHTS).fillna(config.DEFAULT_REQUIREMENT_WEIGHT)
    )
    # Existing PathForge formula, unchanged.
    df["priority_score"] = df["skill_demand_pct"] / 100 * df["requirement_weight"]
    return df


@lru_cache(maxsize=1)
def list_roles() -> list[str]:
    return sorted(load_role_skills()["role"].unique().tolist())


@lru_cache(maxsize=1)
def load_skill_demand() -> pd.DataFrame:
    """Global demand per skill across all tech postings (skill_demand.csv)."""
    df = _read_csv(config.SKILL_DEMAND_PATH, {"skill", "job_count", "demand_pct", "category"})
    df["skill"] = df["skill"].astype(str).str.strip().str.casefold()
    return df.drop_duplicates("skill").reset_index(drop=True)


def task_based_exposure(tasks: list[dict]) -> float | None:
    """Mean of task weights (notebook 10). Unknown classifications are skipped, never guessed."""
    weights = [
        config.TASK_EXPOSURE_WEIGHTS[t.get("classification")]
        for t in tasks
        if t.get("classification") in config.TASK_EXPOSURE_WEIGHTS
    ]
    return sum(weights) / len(weights) if weights else None


@lru_cache(maxsize=1)
def load_ai_exposure() -> pd.DataFrame:
    """
    LLM-classified AI task exposure per skill (notebook 09). Only ~60 skills
    have been analysed; everything else is reported as pending, not imputed.
    """
    df = _read_csv(config.AI_EXPOSURE_PATH, {"skill", "overall_classification", "tasks"})
    df["skill"] = df["skill"].astype(str).str.strip().str.casefold()

    def parse_tasks(raw) -> list[dict]:
        try:
            tasks = json.loads(raw)
            return tasks if isinstance(tasks, list) else []
        except (TypeError, ValueError):
            return []

    df["task_list"] = df["tasks"].map(parse_tasks)
    df["task_count"] = df["task_list"].map(len)
    df["task_based_score"] = df["task_list"].map(task_based_exposure)
    return df.drop_duplicates("skill").reset_index(drop=True)


@lru_cache(maxsize=1)
def load_job_skill_matrix() -> tuple[list[str], np.ndarray] | None:
    """
    Binary job x skill matrix from job_skills.csv (built by
    backend/scripts/build_skill_graph.py with the same extractor as the role data).

    Re-posted ads (duplicate_text) are left out so one employer's repeated
    ad cannot dominate the statistics.

    Returns (skills, matrix) or None when the artefact has not been built:
    callers must treat co-occurrence evidence as unavailable in that case.
    """
    if not config.JOB_SKILLS_PATH.exists():
        return None
    df = _read_csv(config.JOB_SKILLS_PATH, {"job_id", "skills"})
    if "duplicate_text" in df.columns:
        df = df[~df["duplicate_text"].astype(bool)].reset_index(drop=True)
    skill_lists = df["skills"].fillna("").map(lambda s: [x for x in str(s).split("|") if x])
    skills = sorted({s for row in skill_lists for s in row})
    position = {s: i for i, s in enumerate(skills)}
    matrix = np.zeros((len(df), len(skills)), dtype=np.uint8)
    for row_idx, row in enumerate(skill_lists):
        for s in row:
            matrix[row_idx, position[s]] = 1
    return skills, matrix


def clear_caches() -> None:
    """Used by tests (and after regenerating datasets) to force a reload."""
    for fn in (load_role_skills, list_roles, load_skill_demand, load_ai_exposure, load_job_skill_matrix):
        fn.cache_clear()
