"""
Skill-level career resilience (notebook 10, provisional heuristic).

    D = demand_pct / max(demand_pct)                      (skill_demand.csv)
    T = roles requiring the skill / all reliable roles    (req_skill_graph.csv)
    E = mean task weight of the skill's AI-classified tasks (ai_exposure_results.csv)
    resilience = 100 * (0.40*D + 0.30*T + 0.30*(1 - E))

This describes how broadly useful and how AI-exposed a skill's typical tasks
are in the analysed postings. It does not predict anyone's job loss.
When E is missing the score is None and exposure_status is "pending".
"""

from __future__ import annotations

from functools import lru_cache

import pandas as pd

from core import config, data_store
from services.skill_extraction import SKILL_TO_CATEGORY, normalise_skill_list

METHODOLOGY = {
    "formula": "100 * (0.40*D + 0.30*T + 0.30*(1 - E))",
    "D": "global demand_pct / highest demand_pct among tech postings",
    "T": "reliable roles requiring the skill / all reliable roles",
    "E": "mean AI task exposure: substitutable 1.0, augmented 0.6, complementary 0.2",
    "caveat": (
        "Provisional heuristic built from an April 2024 job-posting snapshot and "
        "LLM task classifications. It is not a validated prediction of displacement."
    ),
}


@lru_cache(maxsize=1)
def skill_resilience_table() -> pd.DataFrame:
    demand = data_store.load_skill_demand()[["skill", "job_count", "demand_pct", "category"]].copy()
    roles = data_store.load_role_skills()
    exposure = data_store.load_ai_exposure()[["skill", "overall_classification", "task_based_score", "task_count"]]

    total_roles = roles["role"].nunique()
    transfer = roles.groupby("skill")["role"].nunique().rename("role_count").reset_index()

    # Union of every skill we know anything about.
    table = demand.merge(transfer, on="skill", how="outer").merge(exposure, on="skill", how="left")
    max_demand = float(demand["demand_pct"].max()) if len(demand) else 0.0
    table["market_demand_score"] = table["demand_pct"] / max_demand if max_demand > 0 else None
    table["transferability_score"] = table["role_count"].fillna(0) / total_roles if total_roles else None

    w = config.RESILIENCE_WEIGHTS
    has_all = table["task_based_score"].notna() & table["market_demand_score"].notna()
    table["resilience_score"] = None
    table.loc[has_all, "resilience_score"] = 100 * (
        w["market_demand"] * table.loc[has_all, "market_demand_score"]
        + w["transferability"] * table.loc[has_all, "transferability_score"]
        + w["ai_resistance"] * (1 - table.loc[has_all, "task_based_score"])
    )
    table["exposure_status"] = table["task_based_score"].notna().map({True: "available_preliminary", False: "pending"})
    return table.set_index("skill")


def _num(value, digits: int = 2, scale: float = 1.0):
    if value is None or pd.isna(value):
        return None
    return round(float(value) * scale, digits)


def _band(value, bands: list[tuple[float, str]]) -> str | None:
    if value is None or pd.isna(value):
        return None
    for threshold, label in bands:
        if float(value) >= threshold:
            return label
    return bands[-1][1]


def skill_resilience(skill: str) -> dict:
    table = skill_resilience_table()
    if skill not in table.index:
        return {
            "skill": skill,
            "category": SKILL_TO_CATEGORY.get(skill),
            "in_dataset": False,
            "market_demand_pct": None,
            "transferability_pct": None,
            "role_count": None,
            "ai_exposure_classification": None,
            "ai_exposure_score": None,
            "exposure_status": "not_in_dataset",
            "resilience_score": None,
            "outlook_label": None,
            "ai_label": None,
        }
    row = table.loc[skill]
    return {
        "skill": skill,
        "category": row["category"] if isinstance(row["category"], str) else SKILL_TO_CATEGORY.get(skill),
        "in_dataset": True,
        "market_demand_pct": _num(row["demand_pct"]),
        "transferability_pct": _num(row["transferability_score"], scale=100),
        "role_count": None if pd.isna(row["role_count"]) else int(row["role_count"]),
        "ai_exposure_classification": row["overall_classification"] if isinstance(row["overall_classification"], str) else None,
        "ai_exposure_score": _num(row["task_based_score"], digits=3),
        "exposure_status": row["exposure_status"],
        "resilience_score": _num(row["resilience_score"]),
        # plain-language versions for the UI (None = not rated yet)
        "outlook_label": _band(row["resilience_score"], config.OUTLOOK_BANDS),
        "ai_label": _band(row["task_based_score"], config.AI_EXPOSURE_BANDS),
    }


def profile_resilience(skills: list[str]) -> dict:
    """Per-skill resilience plus a simple average over skills that have a score."""
    canonical = normalise_skill_list(skills)
    items = [skill_resilience(s) for s in canonical]
    scored = [i["resilience_score"] for i in items if i["resilience_score"] is not None]
    return {
        "skills": items,
        "scored_skill_count": len(scored),
        "pending_skill_count": sum(1 for i in items if i["resilience_score"] is None),
        "average_resilience_score": round(sum(scored) / len(scored), 2) if scored else None,
        "methodology": METHODOLOGY,
    }
