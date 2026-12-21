"""
Skill-gap analysis for one target role (deterministic, no LLM).

Formula (unchanged from the original implementation):
    priority_score = (skill_demand_pct / 100) * requirement_weight
with requirement weights Core 1.00, Common 0.75, Supporting 0.50, Rare 0.25.

New fields are additive; the original response keys keep their meaning so
the frontend's existing /analyze integration keeps working.
"""

from __future__ import annotations

import pandas as pd

from core import data_store
from core.exceptions import NotFoundError
from services.skill_extraction import normalise_skill_list


def get_role_requirements(target_role: str) -> tuple[str, pd.DataFrame]:
    """Return (canonical role name, that role's rows), or raise NotFoundError."""
    df = data_store.load_role_skills()
    role_df = df[df["role_key"] == data_store.normalise_text_key(target_role)].copy()
    if role_df.empty:
        raise NotFoundError(f"Target role not found: {target_role}")
    return role_df["role"].iloc[0], role_df


def readiness_metrics(role_df: pd.DataFrame, current_skills: set[str]) -> dict:
    """
    readiness_pct  = share of the role's total priority score the user already covers
                     (sum of priority_score of matched skills / sum over all role skills).
    core_coverage  = matched Core skills / all Core skills for the role.
    Both are coverage measures of the dataset's requirements, not hiring probabilities.
    """
    matched_mask = role_df["skill"].isin(current_skills)
    total_priority = float(role_df["priority_score"].sum())
    readiness = float(role_df.loc[matched_mask, "priority_score"].sum()) / total_priority if total_priority else 0.0

    core = role_df[role_df["requirement_level"] == "Core"]
    core_total = len(core)
    core_matched = int(core["skill"].isin(current_skills).sum())
    return {
        "readiness_pct": round(readiness * 100, 2),
        "core_skill_count": core_total,
        "core_matched_count": core_matched,
        "core_coverage_pct": round(core_matched / core_total * 100, 2) if core_total else None,
    }


def analyze_skills(target_role: str, current_skills: list[str]) -> dict:
    """
    Compare a user's skills with a role's requirements and rank the gaps.
    """
    role_name, role_df = get_role_requirements(target_role)
    current = set(normalise_skill_list(current_skills))

    matched_df = role_df[role_df["skill"].isin(current)].sort_values("priority_score", ascending=False)
    missing_df = role_df[~role_df["skill"].isin(current)].sort_values("priority_score", ascending=False)

    missing_skills = [
        {
            "skill": row.skill,
            "requirement_level": row.requirement_level,
            "role_demand_pct": round(float(row.skill_demand_pct), 2),
            "priority_score": round(float(row.priority_score), 4),
        }
        for row in missing_df.itertuples()
    ]
    matched_skills = [
        {
            "skill": row.skill,
            "requirement_level": row.requirement_level,
            "role_demand_pct": round(float(row.skill_demand_pct), 2),
        }
        for row in matched_df.itertuples()
    ]
    # Skills the user has that this role's postings never asked for (still useful context).
    other_skills = sorted(current - set(role_df["skill"]))

    return {
        "target_role": role_name,
        "current_skill_count": len(current),
        "matched_skill_count": len(matched_skills),
        "missing_skill_count": len(missing_skills),
        "missing_skills": missing_skills,
        # --- additive fields ---
        "required_skill_count": int(len(role_df)),
        "role_job_count": int(role_df["role_job_count"].iloc[0]),
        "matched_skills": matched_skills,
        "skills_not_required_by_role": other_skills,
        **readiness_metrics(role_df, current),
    }
