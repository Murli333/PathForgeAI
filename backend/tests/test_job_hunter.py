import re
from datetime import datetime, timedelta, timezone

import pytest

from agents.harness import AgentHarness, Permission, Tool, parse_permissions
from agents.job_hunter_agent import ALREADY_APPLIED, ALREADY_STARTED, HunterProfile, JobHunterAgent
from conftest import FakeLLM
from core import config
from core.exceptions import ConflictError, InvalidInputError, PermissionDeniedError
from integrations.job_sources.base import JobPosting, JobSourceError, clean_html, now_iso
from repositories.application_store import ApplicationStore
from services.job_discovery_service import JobDiscoveryService
from services.job_matching_service import match_job, rank_jobs

BOTH = {Permission.WEB_SEARCH, Permission.APPLY}
PROFILE = HunterProfile(
    profile_id="test-profile-1", target_role="Data Analyst",
    current_skills=["python", "sql", "tableau", "git"],
    skill_evidence={"python": "demonstrated", "sql": "demonstrated", "tableau": "listed", "git": "listed"},
)


def posting(n, title="Data Analyst", company="Acme", description="We need SQL, Python and Tableau.", expires=None,
            source="fake"):
    return JobPosting(
        job_key=f"{source}:{n}", source=source, source_name="FakeBoard", source_url="https://fake.example",
        external_id=str(n), title=title, company=company, location="Remote", workplace_type="remote",
        employment_type="Full-Time", description=description, application_url=f"https://fake.example/jobs/{n}",
        posted_at=now_iso(), expires_at=expires, retrieved_at=now_iso(),
    )


class FakeSource:
    name, display_name, site_url = "fake", "FakeBoard", "https://fake.example"

    def __init__(self, jobs=None, error=False):
        self.jobs, self.error, self.calls = jobs or [], error, []

    def search(self, query, limit):
        self.calls.append(query)
        if self.error:
            raise JobSourceError("ConnectTimeout")
        return self.jobs


@pytest.fixture
def source():
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    return FakeSource([
        posting(1),
        posting(2, title="Senior Data Analyst", company="Beta", description="Kubernetes, Java and Go. Strong communication."),
        posting(3, title="Data Analyst", company="Acme"),                      # duplicate of 1 (same company + title)
        posting(4, title="Office Manager", company="Gamma", description="Friendly and organised."),
        posting(5, title="Data Analyst", company="Old Co", expires=past),      # expired
    ])


@pytest.fixture
def agent(tmp_path, source):
    return JobHunterAgent(store=ApplicationStore(tmp_path / "test.db"), discovery=JobDiscoveryService([source]))


def find_ready(agent, has_account=False, check=None):
    """Search, then answer the account question for every employer found (no account by default)."""
    result = agent.find(PROFILE, BOTH)
    for job in result["jobs"]:
        agent.set_account(PROFILE.profile_id, job["job_key"], has_account, check)
    return result


def prepare_and_apply(agent, keys, profile=PROFILE):
    prepared = agent.prepare(profile, keys, BOTH)
    ready = [{"job_key": i["job_key"], "package_hash": i["package_hash"]} for i in prepared["items"] if i["status"] == "ready"]
    approval = agent.approve(profile.profile_id, ready, confirmed=True)
    return agent.apply(profile.profile_id, approval["approval_id"], BOTH)


# ------------------------------------------------------------------ harness
def test_harness_refuses_tools_without_permission():
    harness = AgentHarness([Tool("search", "", Permission.WEB_SEARCH, lambda: "ran")], granted=set())
    with pytest.raises(PermissionDeniedError):
        harness.call("search")
    assert harness.trace == [{"tool": "search", "status": "denied", "permission": "web_search", "duration_ms": 0.0}]
    with pytest.raises(InvalidInputError):
        harness.call("rm_rf")


def test_harness_runs_and_budgets():
    harness = AgentHarness([Tool("echo", "", None, lambda x: x)], granted=set(), max_calls=2)
    assert harness.call("echo", x=1) == 1 and harness.call("echo", x=2) == 2
    with pytest.raises(InvalidInputError):
        harness.call("echo", x=3)


def test_unknown_permissions_are_ignored():
    assert parse_permissions(["web_search", "root", "apply"]) == BOTH


# ----------------------------------------------------------------- matching
def test_match_ignores_soft_skills_and_handles_no_skills():
    user = {"python", "sql"}
    m = match_job(posting(1, description="SQL and Python. Great communication and teamwork."), user, "Data Analyst")
    assert m["skill_coverage_pct"] == 100.0 and m["fit_label"] == "Strong fit"
    thin = match_job(posting(3, title="Compliance Analyst", description="SQL is a plus."), user, "Data Analyst")
    assert thin["skill_coverage_pct"] == 100.0 and thin["fit_label"] == "Possible fit"   # 1 of 1 is not a strong fit
    none = match_job(posting(2, description="A friendly office."), user, "Data Analyst")
    assert none["match_score"] is None and none["fit_label"] == "Not enough detail"
    assert sum(config.JOB_MATCH_WEIGHTS.values()) == pytest.approx(1.0)


def test_ranking_puts_unscored_last():
    ranked = rank_jobs([posting(4, description="Nice place."), posting(1), posting(2, description="Kubernetes and Java")],
                       ["python", "sql", "tableau"], "Data Analyst")
    assert [r["job"].external_id for r in ranked] == ["1", "2", "4"]


def test_clean_html():
    assert clean_html("<p>SQL &amp; Python</p><ul><li>ETL</li></ul>") == "SQL & Python\nETL"


# --------------------------------------------------------------------- find
def test_without_web_permission_only_links_are_returned(agent, source):
    result = agent.find(PROFILE, set())
    assert result["mode"] == "search_links" and result["jobs"] == []
    assert source.calls == []                                   # nothing was fetched
    assert result["search_links"][0]["role"] == "Data Analyst"
    assert all(l["url"].startswith("https://") for l in result["search_links"][0]["links"])


def test_find_ranks_dedupes_and_drops_expired(agent):
    result = agent.find(PROFILE, {Permission.WEB_SEARCH})
    keys = [j["job_key"] for j in result["jobs"]]
    assert keys[0] == "fake:1" and "fake:3" not in keys and "fake:5" not in keys
    assert result["mode"] == "links_only" and result["apply_blocked_reason"] == "permission"
    assert result["jobs"][-1]["fit_label"] == "Not enough detail"
    assert all(j["application_url"].startswith("https://fake.example/jobs/") for j in result["jobs"])


def test_apply_mode_needs_only_the_apply_permission(agent):
    assert agent.find(PROFILE, BOTH)["mode"] == "can_apply"
    assert agent.find(PROFILE, {Permission.WEB_SEARCH})["apply_blocked_reason"] == "permission"


def test_failed_board_is_reported_not_hidden(tmp_path):
    agent = JobHunterAgent(ApplicationStore(tmp_path / "t.db"), JobDiscoveryService([FakeSource(error=True)]))
    result = agent.find(PROFILE, {Permission.WEB_SEARCH})
    assert result["sources"][0]["status"] == "unavailable" and result["jobs"] == []
    assert result["search_links"]                                # still gives the user somewhere to go


# ------------------------------------------------------------ prepare/apply
def test_prepare_refused_without_apply_permission(agent):
    find_ready(agent)
    with pytest.raises(PermissionDeniedError):
        agent.prepare(PROFILE, ["fake:1"], {Permission.WEB_SEARCH})


# --------------------------------------------------------- employer accounts
def test_unknown_account_holds_the_role_back(agent):
    agent.find(PROFILE, BOTH)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    assert item["status"] == "account_unknown" and "Acme" in item["message"] and "note" not in item
    assert agent.find(PROFILE, BOTH)["jobs"][0]["account"] is None


def test_case_1_no_account_means_register_on_their_site(agent):
    find_ready(agent, has_account=False)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    assert item["status"] == "ready" and item["account_step"] == "register" and item["apply_site"] == "fake.example"
    result = prepare_and_apply(agent, ["fake:1"])["results"][0]
    assert result["account_step"] == "register" and "You choose the password there" in result["message"]


@pytest.mark.parametrize("check,state", [(None, "check_needed"), ("compromised", "password_compromised")])
def test_case_2_existing_account_needs_a_clean_check(agent, check, state):
    find_ready(agent, has_account=True, check=check)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    assert item["status"] == state and item["account"]["has_account"] is True


def test_case_2_passed_check_signs_in_and_is_remembered(agent):
    find_ready(agent, has_account=True, check="passed")
    # Answering again without a new check keeps the earlier result (the agent remembers it).
    agent.set_account(PROFILE.profile_id, "fake:1", True)
    found = agent.find(PROFILE, BOTH)
    acme = next(j for j in found["jobs"] if j["company"] == "Acme")
    assert acme["account"]["state"] == "sign_in" and acme["account"]["check_result"] == "passed"
    result = prepare_and_apply(agent, ["fake:1"])["results"][0]
    assert result["status"] == "handed_off" and result["account_step"] == "sign_in"
    assert "Sign in on their page" in result["message"]


def test_old_check_is_not_trusted(agent):
    record = {"has_account": 1, "check_result": "passed", "checked_at": "2020-01-01T00:00:00+00:00"}
    assert JobHunterAgent.account_state(record) == "check_needed"
    assert JobHunterAgent.account_state({**record, "has_account": 0}) == "register"
    assert JobHunterAgent.account_state(None) == "account_unknown"


def test_breach_after_the_yes_stops_the_hand_off(agent):
    find_ready(agent, has_account=True, check="passed")
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    approval = agent.approve(PROFILE.profile_id, [{"job_key": "fake:1", "package_hash": item["package_hash"]}], True)
    agent.set_account(PROFILE.profile_id, "fake:1", True, "compromised")
    result = agent.apply(PROFILE.profile_id, approval["approval_id"], BOTH)["results"][0]
    assert result["status"] == "password_compromised"
    assert agent.applications(PROFILE.profile_id)["applications"] == []


def test_accounts_never_hold_a_password_and_can_be_forgotten(agent):
    find_ready(agent, has_account=True, check="passed")
    with pytest.raises(InvalidInputError):
        agent.set_account(PROFILE.profile_id, "fake:1", False, "passed")   # nothing to check without an account
    with pytest.raises(InvalidInputError):
        agent.set_account(PROFILE.profile_id, "evil:1", True)
    accounts = agent.accounts(PROFILE.profile_id)["accounts"]
    assert {a["employer"] for a in accounts} == {"Acme", "Beta", "Gamma"}
    assert not any("password" in key for a in accounts for key in a)
    assert {a["employer"] for a in agent.forget_account(PROFILE.profile_id, "acme")["accounts"]} == {"Beta", "Gamma"}
    agent.store.delete_profile(PROFILE.profile_id)
    assert agent.accounts(PROFILE.profile_id)["accounts"] == []


def test_case_3_offers_to_start_preparing(agent):
    find_ready(agent)
    result = prepare_and_apply(agent, ["fake:1"])
    assert result["next_question"] == "Start preparing for this role?"
    assert result["options"][0] == {"id": "start_preparing", "label": "Yes, start preparing"}


def test_only_discovered_jobs_can_be_prepared(agent):
    with pytest.raises(InvalidInputError):
        agent.prepare(PROFILE, ["evil:999"], BOTH)


def test_template_note_uses_only_matched_skills(agent):
    find_ready(agent)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    assert item["status"] == "ready" and item["note_source"] == "template"
    assert "Python" in item["note"] and "SQL" in item["note"] and "Tableau" in item["note"]
    assert "Kubernetes" not in item["note"] and not re.search(r"\d", item["note"])
    assert item["skills_you_cannot_show_yet"] == []


def test_llm_is_never_used_for_notes(tmp_path, source):
    llm = FakeLLM(reply="I use Python daily to automate complex pipelines and thrive in remote teams.")
    agent = JobHunterAgent(ApplicationStore(tmp_path / "t.db"), JobDiscoveryService([source]), llm=llm)
    find_ready(agent)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    assert item["note_source"] == "template" and llm.prompts == [] and "automate" not in item["note"]


def test_approval_must_be_explicit_and_match_content(agent):
    find_ready(agent)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    good = [{"job_key": item["job_key"], "package_hash": item["package_hash"]}]
    with pytest.raises(InvalidInputError):
        agent.approve(PROFILE.profile_id, good, confirmed=False)
    with pytest.raises(ConflictError):
        agent.approve(PROFILE.profile_id, [{"job_key": "fake:1", "package_hash": "0" * 64}], confirmed=True)


def test_apply_hands_off_and_never_claims_submission(agent):
    find_ready(agent)
    result = prepare_and_apply(agent, ["fake:1", "fake:2"])
    assert [r["status"] for r in result["results"]] == ["handed_off", "handed_off"]
    assert "Nothing has been sent" in result["message"]
    apps = agent.applications(PROFILE.profile_id)["applications"]
    assert {a["status_label"] for a in apps} == {"Waiting for you to submit"}


def test_approval_is_single_use(agent):
    find_ready(agent)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    approval = agent.approve(PROFILE.profile_id, [{"job_key": "fake:1", "package_hash": item["package_hash"]}], True)
    agent.apply(PROFILE.profile_id, approval["approval_id"], BOTH)
    with pytest.raises(InvalidInputError):
        agent.apply(PROFILE.profile_id, approval["approval_id"], BOTH)


def test_repeat_apply_is_refused(agent):
    find_ready(agent)
    prepare_and_apply(agent, ["fake:1"])
    again = agent.prepare(PROFILE, ["fake:1"], BOTH)
    assert again["ready_count"] == 0 and again["question"] is None
    assert again["items"][0] == {"job_key": "fake:1", "title": "Data Analyst", "company": "Acme",
                                 "status": "already_applied", "message": ALREADY_STARTED}
    agent.mark_submitted(PROFILE.profile_id, "fake:1")
    assert agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]["message"] == ALREADY_APPLIED
    assert agent.prepare(PROFILE, ["fake:1"], BOTH)["message"] == "You have already applied for this role."
    with pytest.raises(ConflictError):
        agent.mark_submitted(PROFILE.profile_id, "fake:1")
    # the search list shows it too
    assert agent.find(PROFILE, BOTH)["jobs"][0]["application_status"] == "applied"


def test_change_after_approval_is_not_applied(agent):
    find_ready(agent)
    item = agent.prepare(PROFILE, ["fake:1"], BOTH)["items"][0]
    approval = agent.approve(PROFILE.profile_id, [{"job_key": "fake:1", "package_hash": item["package_hash"]}], True)
    other = HunterProfile(PROFILE.profile_id, "Data Analyst", ["sql"], {"sql": "demonstrated"})
    agent.prepare(other, ["fake:1"], BOTH)            # content changes after the yes
    result = agent.apply(PROFILE.profile_id, approval["approval_id"], BOTH)
    assert result["results"][0]["status"] == "changed" and agent.applications(PROFILE.profile_id)["applications"] == []


def test_cancel_allows_applying_again_and_profiles_are_separate(agent):
    find_ready(agent)
    prepare_and_apply(agent, ["fake:1"])
    agent.cancel(PROFILE.profile_id, "fake:1")
    assert agent.prepare(PROFILE, ["fake:1"], BOTH)["ready_count"] == 1
    other = HunterProfile("another-profile", "Data Analyst", ["sql"])
    # Accounts belong to a profile too: the other profile must answer for itself.
    assert agent.prepare(other, ["fake:1"], BOTH)["items"][0]["status"] == "account_unknown"
    agent.set_account(other.profile_id, "fake:1", False)
    assert agent.prepare(other, ["fake:1"], BOTH)["ready_count"] == 1


def test_batch_limit(agent):
    with pytest.raises(InvalidInputError):
        agent.prepare(PROFILE, [f"fake:{i}" for i in range(config.MAX_APPLICATIONS_PER_BATCH + 1)], BOTH)


# ---------------------------------------------------------------------- API
def test_job_hunter_api_flow(client, tmp_path, source, monkeypatch):
    from main import app
    from routers import job_hunter as router

    test_agent = JobHunterAgent(ApplicationStore(tmp_path / "api.db"), JobDiscoveryService([source]))
    app.dependency_overrides[router.get_job_hunter] = lambda: test_agent
    base = {"profile_id": "api-profile-01", "target_role": "Data Analyst", "current_skills": ["python", "sql"]}
    try:
        info = client.get("/job-hunter/info").json()
        assert info["name"] == "Job Hunter" and len(info["novelty"]) >= 5 and len(info["permissions"]) == 2

        links = client.post("/job-hunter/find", json=base).json()
        assert links["mode"] == "search_links"

        granted = {**base, "permissions": ["web_search", "apply"]}
        found = client.post("/job-hunter/find", json=granted).json()
        assert found["mode"] == "can_apply"
        acct = client.post("/job-hunter/accounts", json={"profile_id": base["profile_id"], "job_key": "fake:1",
                                                          "has_account": True, "check": "passed"})
        assert acct.status_code == 200 and acct.json()["account"]["state"] == "sign_in"
        assert client.post("/job-hunter/accounts", json={"profile_id": base["profile_id"], "job_key": "fake:1",
                                                          "has_account": True, "check": "maybe"}).status_code == 422
        listed = client.get("/job-hunter/accounts", params={"profile_id": base["profile_id"]}).json()
        assert listed["accounts"][0]["employer"] == "Acme"
        denied = client.post("/job-hunter/prepare", json={**base, "permissions": ["web_search"], "job_keys": ["fake:1"]})
        assert denied.status_code == 403

        prepared = client.post("/job-hunter/prepare", json={**granted, "job_keys": ["fake:1"]}).json()
        assert prepared["question"] == "Are you sure you want to apply to this role matched to your resume?"
        items = [{"job_key": i["job_key"], "package_hash": i["package_hash"]} for i in prepared["items"]]
        approval = client.post("/job-hunter/approve", json={"profile_id": base["profile_id"], "items": items, "confirmed": True}).json()
        applied = client.post("/job-hunter/apply", json={"profile_id": base["profile_id"], "approval_id": approval["approval_id"],
                                                         "permissions": ["web_search", "apply"]}).json()
        assert applied["results"][0]["status"] == "handed_off"

        marked = client.post("/job-hunter/applications/mark-submitted", json={"profile_id": base["profile_id"], "job_key": "fake:1"}).json()
        assert marked["applications"][0]["status_label"] == "Applied"
        repeat = client.post("/job-hunter/prepare", json={**granted, "job_keys": ["fake:1"]}).json()
        assert repeat["message"] == "You have already applied for this role."
        assert client.get("/job-hunter/applications", params={"profile_id": "bad id!"}).status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_pwned_range_proxy(client, monkeypatch):
    import httpx

    seen = {}

    class Response:
        text = "0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0\r\n"

        def raise_for_status(self):
            pass

    def fake_get(url, **kwargs):
        seen["url"], seen["headers"] = url, kwargs["headers"]
        return Response()

    monkeypatch.setattr(httpx, "get", fake_get)
    ok = client.post("/job-hunter/security/pwned-range", json={"prefix": "5baa6"})
    assert ok.status_code == 200 and len(ok.json()["suffixes"]) == 2
    assert seen["url"].endswith("/range/5BAA6") and seen["headers"]["Add-Padding"] == "true"
    for bad in ("5BAA", "5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8", "zzzzz", "password"):
        assert client.post("/job-hunter/security/pwned-range", json={"prefix": bad}).status_code == 422


# ------------------------------------------------------- plain-language labels
def test_plain_labels_and_number_free_summary():
    from agents.roadmap_agent import RoadmapAgent
    from services.resilience_service import skill_resilience
    from services.role_matching_service import role_fit_label

    assert role_fit_label(45, 80) == "Strong fit" and role_fit_label(32, 55) == "Good fit"
    assert role_fit_label(25, 0) == "Possible fit" and role_fit_label(10, 100) == "Stretch"
    python = skill_resilience("python")
    assert python["outlook_label"] == "Widely valued" and python["ai_label"] == "AI can do much of this"
    assert skill_resilience("some niche tool")["outlook_label"] is None

    plan = RoadmapAgent(use_semantic=False).run(current_skills=["python", "sql", "git"], target_role="Data Architect",
                                                use_llm=False, plain_language=True)
    assert not re.search(r"\d", plan["narrative"])
    first = plan["roadmap"][0]
    assert first["importance_label"] == "Must-have" and not re.search(r"\d", first["plain_reason"])
    stand = plan["where_you_stand"]
    assert stand["stage_index"] == 1 and stand["stage_count"] == 4 and stand["core_status"] == "some"

    numbered = FakeLLM(reply="You are 16 percent ready.")
    plan = RoadmapAgent(llm=numbered, use_semantic=False).run(current_skills=["python"], target_role="Data Architect",
                                                              plain_language=True)
    assert plan["narrative_source"] == "template" and not re.search(r"\d", plan["narrative"])
