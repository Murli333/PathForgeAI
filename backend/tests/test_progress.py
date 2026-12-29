"""Progress tracker: the store records plain events and the API round-trips a profile."""

from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from repositories.progress_store import ProgressStore

PID = "test-profile-0001"


@pytest.fixture
def store(tmp_path):
    return ProgressStore(tmp_path / "progress.db")


def kinds(events):
    return [e["kind"] for e in events]


def test_first_save_records_start_skills_and_goal(store):
    events = store.save_profile(PID, ["Python", "SQL", "python"], {"Python": "demonstrated"}, [], "Data Analyst")
    assert kinds(events) == ["started", "skills_added", "goal_set"]
    assert events[1]["text"] == "Added Python and SQL"
    profile = store.get_profile(PID)
    assert profile["skills"] == ["Python", "SQL"]  # de-duplicated, case-insensitive
    assert profile["evidence"] == {"python": "demonstrated"}


def test_changes_become_events_and_repeats_do_not(store):
    store.save_profile(PID, ["Python"], {}, [], None)
    events = store.save_profile(PID, ["Python"], {}, ["Docker"], "Data Engineer", stage="Developing")
    assert kinds(events) == ["learned", "goal_set", "stage"]
    assert store.save_profile(PID, ["Python"], {}, ["Docker"], "Data Engineer", stage="Developing") == []
    # A missing stage keeps the old one instead of clearing it.
    assert store.save_profile(PID, ["Python"], {}, ["Docker"], "Data Engineer") == []
    assert store.get_profile(PID)["stage"] == "Developing"


def test_undo_and_goal_clear(store):
    store.save_profile(PID, ["Python"], {}, ["Docker"], "Data Engineer")
    events = store.save_profile(PID, ["Python"], {}, [], None)
    assert kinds(events) == ["unlearned", "goal_cleared"]


def test_skill_batch_summary(store):
    events = store.save_profile(PID, ["A1", "B2", "C3", "D4", "E5"], {}, [], None)
    assert events[1]["text"] == "Added A1, B2, C3 and 2 more"


def test_journey_counts_streak_and_week(store):
    store.save_profile(PID, ["Python"], {}, ["Docker", "Git"], "Data Engineer", stage="Developing")
    today = datetime.now(timezone.utc).date()
    j = store.journey(PID, today=today)
    assert j["learned_count"] == 2 and j["learned_this_week"] == 2
    assert j["streak_days"] == 1
    assert len(j["week"]) == 7 and j["week"][-1] == {"day": today.isoformat(), "active": True}
    assert j["goal"] == "Data Engineer" and j["stage"] == "Developing"
    assert j["timeline"][0]["text"] == "Reached the Developing stage"  # newest first
    # Seen from two days later, yesterday was quiet, so the streak is broken.
    assert store.journey(PID, today=today + timedelta(days=2))["streak_days"] == 0
    # From the next day, the streak still counts (nothing done yet today).
    assert store.journey(PID, today=today + timedelta(days=1))["streak_days"] == 1


def test_unknown_profile_and_delete(store):
    j = store.journey("nobody-here-1")
    assert j["profile"] is None and j["timeline"] == [] and j["streak_days"] == 0
    store.save_profile(PID, ["Python"], {}, [], None)
    assert store.delete_profile(PID) is True
    assert store.get_profile(PID) is None and store.journey(PID)["timeline"] == []


def test_api_round_trip(tmp_path, monkeypatch):
    from main import app
    from routers import progress as progress_router

    test_store = ProgressStore(tmp_path / "api.db")
    app.dependency_overrides[progress_router.get_progress_store] = lambda: test_store
    try:
        client = TestClient(app)
        body = {"profile_id": PID, "skills": ["Python"], "learned": ["SQL"], "target_role": "Data Analyst",
                "stage": "Foundation"}
        r = client.post("/progress/profile", json=body)
        assert r.status_code == 200 and r.json()["saved"] is True
        j = client.get(f"/progress/{PID}").json()
        assert j["profile"]["skills"] == ["Python"] and j["learned_count"] == 1
        assert client.get("/progress/bad id!").status_code in (404, 422)
        assert client.post("/progress/profile", json={**body, "profile_id": "x"}).status_code == 422
        d = client.delete(f"/progress/{PID}").json()
        assert d["removed"] is True
        assert client.get(f"/progress/{PID}").json()["profile"] is None
    finally:
        app.dependency_overrides.clear()


def test_resume_text_has_nowhere_to_go():
    from schemas.progress import ProfileSync

    assert set(ProfileSync.model_fields) == {"profile_id", "skills", "evidence", "learned", "target_role", "stage"}


def test_timeline_uses_display_names(store):
    events = store.save_profile(PID, ["power bi", "sql"], {}, ["machine learning"], None)
    texts = [e["text"] for e in events]
    assert "Added Power BI and SQL" in texts and "Learned Machine learning" in texts


def test_activity_record_and_categories(store):
    store.save_profile(PID, ["Python"], {}, ["SQL"], "Data Analyst")
    store.log_event(PID, "resume_uploaded")
    store.log_event(PID, "assistant_asked")
    store.log_event(PID, "jobs_searched", {"where": "in India", "found": 1})
    log = store.activity(PID)
    assert log["counts"] == {"learning": 5, "jobs": 1, "assistant": 1} and log["total"] == 7
    assert log["events"][0]["text"] == "Searched for jobs in India: 1 opening found"
    assert log["events"][1] == {**log["events"][1], "category": "assistant", "text": "Asked the career assistant a question"}
    assert [e["category"] for e in store.activity(PID, "jobs")["events"]] == ["jobs"]
    with pytest.raises(ValueError):
        store.log_event(PID, "made_up_kind")


def test_activity_api_accepts_only_safe_kinds(tmp_path):
    from main import app
    from routers import progress as progress_router

    test_store = ProgressStore(tmp_path / "api.db")
    app.dependency_overrides[progress_router.get_progress_store] = lambda: test_store
    try:
        client = TestClient(app)
        ok = client.post("/progress/activity", json={"profile_id": PID, "kind": "resume_uploaded"})
        assert ok.status_code == 200 and ok.json()["text"] == "Uploaded a resume"
        assert client.post("/progress/activity", json={"profile_id": PID, "kind": "job_applied"}).status_code == 422
        assert client.post("/progress/activity", json={"profile_id": PID, "kind": "assistant_asked",
                                                       "detail": "my secret question"}).json()["text"] == \
            "Asked the career assistant a question"
        log = client.get(f"/progress/{PID}/activity").json()
        assert log["total"] == 2 and "secret" not in str(log)
        assert client.get(f"/progress/{PID}/activity", params={"category": "nope"}).status_code == 422
    finally:
        app.dependency_overrides.clear()
