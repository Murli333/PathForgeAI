"""
Regenerate notebook 10's example outputs from the current datasets:

  data/role_skill_priorities.csv  missing skills for the example profile, ranked
  data/learning_roadmap.csv       the same skills ordered into learning phases

These are for ONE example (the notebook's test resume, target role
"Data Architect"), not global market data. The steps and formulas are
notebook 10's, unchanged, including its own ranking score:
    role_priority_score = 0.50*role demand + 0.25*market demand + 0.25*transferability
(The API's /roadmap uses the original PathForge priority_score instead.)

Run from the backend folder:
    python scripts/build_example_outputs.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core import config  # noqa: E402
from services.skill_extraction import extract_skills_with_evidence  # noqa: E402

TARGET_ROLE = "Data Architect"
TEST_RESUME = """
Computer Science student with experience in Python, C++, JavaScript,
React, SQL, MongoDB, Git, machine learning and TensorFlow.
Built machine learning projects and web applications.
"""
TASK_EXPOSURE_WEIGHTS = {"AI-substitutable": 1.00, "AI-augmented": 0.60, "AI-complementary": 0.20}


def resume_skills(text: str) -> set[str]:
    skills, _ = extract_skills_with_evidence(text)
    return {s["skill"] for s in skills}


def build(data_dir: Path, current_skills: set[str], target_role: str = TARGET_ROLE):
    roles = pd.read_csv(data_dir / "req_skill_graph.csv").drop(columns=["Unnamed: 0"], errors="ignore")
    roles["skill"] = roles["skill"].astype(str).str.lower().str.strip()

    ai = pd.read_csv(data_dir / "ai_exposure_results.csv")
    exposure = []
    for _, row in ai.iterrows():
        tasks = json.loads(row["tasks"])
        weights = [TASK_EXPOSURE_WEIGHTS[t["classification"]] for t in tasks]
        exposure.append({"skill": row["skill"], "task_based_score": sum(weights) / len(weights) if weights else None,
                         "task_count": len(tasks)})
    exposure_df = pd.DataFrame(exposure)
    exposure_df["skill"] = exposure_df["skill"].str.lower().str.strip()

    demand = pd.read_csv(data_dir / "skill_demand.csv")
    market_df = demand[["skill", "job_count", "demand_pct", "category"]].copy()
    market_df["skill"] = market_df["skill"].str.lower().str.strip()

    transfer_df = roles.groupby("skill")["role"].nunique().reset_index(name="role_count")
    transfer_df["transferability_score"] = transfer_df["role_count"] / roles["role"].nunique()

    res = market_df.merge(transfer_df, on="skill", how="left").merge(exposure_df, on="skill", how="left")
    max_demand = res["demand_pct"].max()
    res["market_demand_score"] = res["demand_pct"] / max_demand if max_demand > 0 else 0
    res["exposure_status"] = np.where(res["task_based_score"].notna(), "Available - preliminary", "Pending analysis")
    res["resilience_score"] = np.nan
    valid = res["task_based_score"].notna()
    res.loc[valid, "resilience_score"] = (
        0.40 * res.loc[valid, "market_demand_score"]
        + 0.30 * res.loc[valid, "transferability_score"]
        + 0.30 * (1 - res.loc[valid, "task_based_score"])
    ) * 100
    res = res.sort_values("resilience_score", ascending=False, na_position="last").reset_index(drop=True)

    target = roles[roles["role"].str.lower() == target_role.lower()].copy()
    if target.empty:
        raise SystemExit(f"Role not found: {target_role}")
    target["skill"] = target["skill"].str.lower().str.strip()
    missing = target[~target["skill"].isin(current_skills)].copy()

    priority_df = missing.merge(
        res[["skill", "market_demand_score", "transferability_score", "task_based_score",
             "resilience_score", "exposure_status"]],
        on="skill", how="left",
    )
    priority_df["role_priority_score"] = (
        0.50 * priority_df["skill_demand_pct"].div(100)
        + 0.25 * priority_df["market_demand_score"].fillna(0)
        + 0.25 * priority_df["transferability_score"].fillna(0)
    )
    priority_df = priority_df.sort_values(["role_priority_score", "skill_demand_pct"], ascending=False).reset_index(drop=True)

    roadmap = priority_df.copy()
    roadmap["requirement_weight"] = roadmap["requirement_level"].map({"Core": 4, "Common": 3, "Supporting": 2, "Rare": 1}).fillna(0)
    roadmap = roadmap.sort_values(["requirement_weight", "role_priority_score", "skill_demand_pct"], ascending=False).reset_index(drop=True)
    roadmap["priority"] = range(1, len(roadmap) + 1)
    roadmap["learning_phase"] = roadmap["requirement_level"].map(
        {"Core": "Phase 1 - Core Skills", "Common": "Phase 2 - Important Skills",
         "Supporting": "Phase 3 - Supporting Skills"}).fillna("Phase 4 - Optional Skills")
    roadmap = roadmap[["priority", "skill", "learning_phase", "requirement_level", "skill_demand_pct",
                       "role_priority_score", "task_based_score", "exposure_status"]]
    return priority_df, roadmap


def main() -> None:
    skills = resume_skills(TEST_RESUME)
    priority_df, roadmap = build(config.DATA_DIR, skills)
    priority_df.to_csv(config.DATA_DIR / "role_skill_priorities.csv", index=False)
    roadmap.to_csv(config.DATA_DIR / "learning_roadmap.csv", index=False)
    print(f"Example profile skills: {sorted(skills)}")
    print(f"{TARGET_ROLE}: {len(priority_df)} missing skills written to role_skill_priorities.csv and learning_roadmap.csv")


if __name__ == "__main__":
    main()
