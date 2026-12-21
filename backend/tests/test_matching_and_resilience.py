import pytest

from core import config, data_store
from services.resilience_service import profile_resilience, skill_resilience
from services.role_matching_service import match_roles


def test_weights_sum_to_one():
    assert sum(config.ROLE_MATCH_WEIGHTS.values()) == pytest.approx(1.0)
    assert sum(config.RESILIENCE_WEIGHTS.values()) == pytest.approx(1.0)


def test_skill_only_matching_bounds_and_order():
    result = match_roles(["python", "sql", "tableau", "power bi"], top_k=500, use_semantic=False)
    assert result["semantic_used"] is False
    scores = [r["match_score"] for r in result["roles"]]
    assert scores == sorted(scores, reverse=True)
    assert all(0 <= s <= 100 for s in scores)
    assert all(r["role_job_count"] >= config.LOW_SAMPLE_ROLE_JOBS for r in result["roles"])


def test_ranking_is_stable():
    a = match_roles(["java", "spring boot"], use_semantic=False)
    b = match_roles(["java", "spring boot"], use_semantic=False)
    assert [r["role"] for r in a["roles"]] == [r["role"] for r in b["roles"]]


def test_full_role_profile_scores_100():
    df = data_store.load_role_skills()
    skills = df[df["role"] == "Data Engineer"]["skill"].tolist()
    top = match_roles(skills, top_k=500, use_semantic=False)["roles"]
    de = next(r for r in top if r["role"] == "Data Engineer")
    assert de["skill_coverage_pct"] == 100.0


def test_no_skills_gives_zero_coverage():
    result = match_roles([], use_semantic=False)
    assert all(r["match_score"] == 0 for r in result["roles"])


def test_min_role_jobs_includes_low_sample_roles():
    result = match_roles(["python"], top_k=500, use_semantic=False, min_role_jobs=5)
    assert result["roles_evaluated"] == len(data_store.list_roles())
    assert any(r["low_sample"] for r in result["roles"])


def test_semantic_note_without_resume_text():
    assert "needs resume text" in match_roles(["python"])["note"]


def test_resilience_known_pending_and_unknown():
    python = skill_resilience("python")
    assert python["exposure_status"] == "available_preliminary"
    assert 0 <= python["resilience_score"] <= 100
    pending = skill_resilience("docker")  # in demand data; check status is honest either way
    assert pending["exposure_status"] in {"available_preliminary", "pending"}
    if pending["exposure_status"] == "pending":
        assert pending["resilience_score"] is None
    unknown = skill_resilience("some niche tool")
    assert unknown["exposure_status"] == "not_in_dataset" and unknown["resilience_score"] is None


def test_resilience_formula():
    r = skill_resilience("python")
    max_demand = data_store.load_skill_demand()["demand_pct"].max()
    expected = 100 * (0.40 * (r["market_demand_pct"] / max_demand)
                      + 0.30 * (r["transferability_pct"] / 100)
                      + 0.30 * (1 - r["ai_exposure_score"]))
    assert r["resilience_score"] == pytest.approx(expected, abs=0.05)


def test_profile_resilience_average_only_over_scored():
    result = profile_resilience(["python", "some niche tool"])
    assert result["scored_skill_count"] == 1
    assert result["average_resilience_score"] == result["skills"][0]["resilience_score"]


@pytest.mark.slow
def test_semantic_matching_with_resume_text():
    text = ("Machine learning engineer. Trained deep learning models in PyTorch and TensorFlow, "
            "deployed models with Docker, built NLP pipelines and computer vision systems.")
    result = match_roles(["python", "pytorch", "tensorflow", "docker"], resume_text=text, top_k=10)
    assert result["semantic_used"] is True
    assert all(r["semantic_similarity_pct"] is not None for r in result["roles"])
    roles = [r["role"] for r in result["roles"]]
    assert any("Machine Learning" in r or "Data Scientist" in r or "AI" in r or "Artificial" in r for r in roles)


def test_listed_only_skills_count_half():
    plain = match_roles(["python", "sql"], top_k=500, use_semantic=False)
    listed = match_roles(["python", "sql"], top_k=500, use_semantic=False,
                         skill_evidence={"python": "listed", "sql": "listed"})
    shown = match_roles(["python", "sql"], top_k=500, use_semantic=False,
                        skill_evidence={"Python": "demonstrated", "SQL": "demonstrated"})
    by_role = lambda r: {x["role"]: x for x in r["roles"]}
    p, l, s = by_role(plain), by_role(listed), by_role(shown)
    for role in p:
        assert l[role]["skill_coverage_pct"] == p[role]["skill_coverage_pct"]          # unweighted unchanged
        assert l[role]["evidence_weighted_coverage_pct"] == pytest.approx(p[role]["skill_coverage_pct"] / 2, abs=0.02)
        assert s[role]["match_score"] == p[role]["match_score"]                        # demonstrated = full credit
    assert listed["evidence_weighting_used"] is True and plain["evidence_weighting_used"] is False
