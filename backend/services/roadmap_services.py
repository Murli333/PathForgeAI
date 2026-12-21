"""
Importance-ordered learning roadmap for one target role.

This is the logic that used to live inside routers/analysis.py, moved here
unchanged so the router only handles HTTP and the roadmap agent can reuse it.

Ordering: requirement weight first (Core before Common ...), then priority_score.
Phases group skills by requirement level. They are NOT a verified
prerequisite graph and the response says so.
"""

from __future__ import annotations

from core import config
from services.analysis_services import get_role_requirements
from services.skill_extraction import normalise_skill_list

ROADMAP_NOTE = (
    "Phases reflect role importance, not verified prerequisites. "
    "Learning duration and resources are not yet personalized."
)


def phase_for_level(level: str) -> str:
    return config.PHASE_BY_LEVEL.get(level, config.DEFAULT_PHASE)


def generate_roadmap(target_role: str, current_skills: list[str], max_skills: int = 15) -> dict:
    role_name, role_df = get_role_requirements(target_role)
    current = set(normalise_skill_list(current_skills))

    roadmap_df = (
        role_df[~role_df["skill"].isin(current)]
        .sort_values(["requirement_weight", "priority_score"], ascending=False)
        .head(max_skills)
    )

    roadmap = [
        {
            "step": step,
            "skill": row.skill,
            "phase": phase_for_level(row.requirement_level),
            "requirement_level": row.requirement_level,
            "role_demand_pct": round(float(row.skill_demand_pct), 2),
            "priority_score": round(float(row.priority_score), 4),
        }
        for step, row in enumerate(roadmap_df.itertuples(), start=1)
    ]

    return {
        "target_role": role_name,
        "roadmap_steps": len(roadmap),
        "roadmap": roadmap,
        "note": ROADMAP_NOTE,
    }
