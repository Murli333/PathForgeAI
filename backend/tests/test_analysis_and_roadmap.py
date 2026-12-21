import pandas as pd
import pytest

from core import config, data_store
from core.exceptions import DatasetError, NotFoundError
from services.analysis_services import analyze_skills
from services.roadmap_services import generate_roadmap


def legacy_roadmap(target_role, current_skills, max_skills=15):
    """The original router implementation, kept here as a regression oracle."""
    df = pd.read_csv(config.ROLE_SKILL_PATH)
    role_df = df[df["role"].astype(str).str.strip().str.casefold() == target_role.strip().casefold()].copy()
    role_df["skill"] = role_df["skill"].astype(str).str.strip().str.casefold()
    current = {s.strip().casefold() for s in current_skills if s.strip()}
    rd = role_df[~role_df["skill"].isin(current)].copy()
    weights = {"Core": 1.00, "Common": 0.75, "Supporting": 0.50, "Rare": 0.25}
    rd["requirement_weight"] = rd["requirement_level"].map(weights).fillna(0.25)
    rd["priority_score"] = rd["skill_demand_pct"].fillna(0) / 100 * rd["requirement_weight"]
    rd = rd.sort_values(["requirement_weight", "priority_score"], ascending=False).head(max_skills)
    return [(r["skill"], r["requirement_level"], round(float(r["priority_score"]), 4)) for _, r in rd.iterrows()]


@pytest.mark.parametrize("role,skills", [
    ("Data Architect", ["python", "sql", "git"]),
    ("Machine Learning Engineer", []),
    ("DevOps Engineer", ["docker", "linux"]),
])
def test_roadmap_matches_original_logic(role, skills):
    new = generate_roadmap(role, skills, max_skills=15)
    assert [(i["skill"], i["requirement_level"], i["priority_score"]) for i in new["roadmap"]] == \
        legacy_roadmap(role, skills)
    assert new["note"].startswith("Phases reflect role importance")


def test_analyze_contract_and_counts():
    result = analyze_skills("data architect", ["Python", "SQL", "Git"])
    for key in ("target_role", "current_skill_count", "matched_skill_count", "missing_skill_count", "missing_skills"):
        assert key in result
    assert result["target_role"] == "Data Architect"
    assert result["matched_skill_count"] + result["missing_skill_count"] == result["required_skill_count"]
    scores = [m["priority_score"] for m in result["missing_skills"]]
    assert scores == sorted(scores, reverse=True)
    assert 0 <= result["readiness_pct"] <= 100


def test_alias_now_matches_role_skill():
    result = analyze_skills("Data Architect", ["AWS"])
    assert "amazon web services" in [m["skill"] for m in result["matched_skills"]]


def test_empty_skills_and_all_skills():
    empty = analyze_skills("Data Architect", [])
    assert empty["matched_skill_count"] == 0 and empty["readiness_pct"] == 0
    every = data_store.load_role_skills()
    role_skills = every[every["role"] == "Data Architect"]["skill"].tolist()
    full = analyze_skills("Data Architect", role_skills)
    assert full["missing_skill_count"] == 0 and full["readiness_pct"] == 100
    assert generate_roadmap("Data Architect", role_skills)["roadmap"] == []


def test_unknown_role():
    with pytest.raises(NotFoundError):
        analyze_skills("Chief Vibes Officer", ["python"])


def test_max_skills_limit():
    assert generate_roadmap("Data Architect", [], max_skills=3)["roadmap_steps"] == 3


def test_missing_columns_reported(tmp_path, monkeypatch):
    bad = tmp_path / "req_skill_graph.csv"
    bad.write_text("role,skill\nX,python\n")
    monkeypatch.setattr(config, "ROLE_SKILL_PATH", bad)
    data_store.clear_caches()
    try:
        with pytest.raises(DatasetError):
            data_store.load_role_skills()
    finally:
        monkeypatch.undo()
        data_store.clear_caches()
