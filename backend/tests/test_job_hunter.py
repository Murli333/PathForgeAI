"""Job Hunter: India-first search, the apply queue, and what it must never do."""

import re
from datetime import datetime, timedelta, timezone

import pytest

from agents.harness import AgentHarness, Permission, Tool, parse_permissions
from agents.job_hunter_agent import (
    ALREADY_APPLIED,
    ALREADY_QUEUED,
    ALREADY_STARTED,
    HunterProfile,
    JobHunterAgent,
)
from conftest import FakeLLM
from core import config
from core.exceptions import ConflictError, InvalidInputError, PermissionDeniedError
from integrations.job_sources import boards
from integrations.job_sources.base import JobPosting, JobSourceError, clean_html, now_iso
from repositories.application_store import ApplicationStore
from repositories.progress_store import ProgressStore
from services.job_discovery_service import JobDiscoveryService
from services.job_matching_service import match_job, rank_jobs

BOTH = {Permission.WEB_SEARCH, Permission.APPLY}
PROFILE = HunterProfile(
    profile_id="test-profile-1", target_role="Data Analyst",
    current_skills=["python", "sql", "tableau", "git"],
    skill_evidence={"python": "demonstrated", "sql": "demonstrated", "tableau": "listed", "git": "listed"},
)
PID = PROFILE.profile_id


def posting(n, title="Data Analyst", company="Acme", description="We need SQL, Python and Tableau.", expires=None,
            source="fake", market="india"):
    return JobPosting(
        job_key=f"{source}:{n}", source=source, source_name="FakeBoard", source_url="https://fake.example",
        external_id=str(n), title=title, company=company, location="Bengaluru", workplace_type="onsite",
        employment_type="Full-Time", description=description, application_url=f"https://www.fake.example/jobs/{n}",
        posted_at=now_iso(), expires_at=expires, retrieved_at=now_iso(), market=market,
    )


class FakeSource:
    display_name, site_url = "FakeBoard", "https://fake.example"

    def __init__(self, jobs=None, error=False, name="fake", markets=("india",)):
        self.jobs, self.error, self.calls = jobs or [], error, []
        self.name, self.markets = name, set(markets)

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
def abroad():
    return FakeSource([posting(9, company="Berlin GmbH", source="far", market="abroad")], name="far", markets=("abroad",))


@pytest.fixture
def progress(tmp_path):
    return ProgressStore(tmp_path / "test.db")


@pytest.fixture
def agent(tmp_path, source, abroad, progress):
    return JobHunterAgent(store=ApplicationStore(tmp_path / "test.db"), discovery=JobDiscoveryService([source, abroad]),
                          activity=progress.log_event)


def queue(agent, keys):
    agent.find(PROFILE, BOTH)
    return agent.queue_jobs(PROFILE, keys, BOTH, confirmed=True)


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
def test_india_is_the_default_and_abroad_only_on_request(agent, source, abroad):
    india = agent.find(PROFILE, BOTH)
    assert india["region"] == "india" and abroad.calls == [] and source.calls
    assert {j["market"] for j in india["jobs"]} == {"india"}
    both = agent.find(PROFILE, BOTH, "both")
    assert {j["company"] for j in both["jobs"]} >= {"Acme", "Berlin GmbH"}
    only_abroad = agent.find(PROFILE, BOTH, "abroad")
    assert [j["company"] for j in only_abroad["jobs"]] == ["Berlin GmbH"]
    with pytest.raises(InvalidInputError):
        agent.find(PROFILE, BOTH, "mars")


def test_india_job_site_links(agent):
    links = agent.find(PROFILE, BOTH)["search_links"][0]
    sites = {l["site"]: l["url"] for l in links["links"]}
    assert links["role"] == "Data Analyst"
    assert sites["Naukri"] == "https://www.naukri.com/data-analyst-jobs-in-india"
    assert sites["Unstop"] == "https://unstop.com/job?oppstatus=open&searchTerm=Data%20Analyst"
    assert sites["LinkedIn"].endswith("keywords=Data+Analyst&location=India")
    assert {"Indeed India", "Foundit", "Internshala", "Wellfound"} <= set(sites)
    abroad_links = agent.find(PROFILE, BOTH, "abroad")["search_links"][0]["links"]
    assert {l["market"] for l in abroad_links} == {"abroad"} and "Naukri" not in {l["site"] for l in abroad_links}


def test_without_web_permission_only_links_are_returned(agent, source):
    result = agent.find(PROFILE, set())
    assert result["mode"] == "search_links" and result["jobs"] == [] and source.calls == []
    assert all(l["url"].startswith("https://") for l in result["search_links"][0]["links"])


def test_find_ranks_dedupes_and_drops_expired(agent):
    result = agent.find(PROFILE, {Permission.WEB_SEARCH})
    keys = [j["job_key"] for j in result["jobs"]]
    assert keys[0] == "fake:1" and "fake:3" not in keys and "fake:5" not in keys
    assert result["mode"] == "links_only" and result["apply_blocked_reason"] == "permission"
    assert result["jobs"][0]["apply_site"] == "fake.example"


def test_failed_board_is_reported_not_hidden(tmp_path):
    agent = JobHunterAgent(ApplicationStore(tmp_path / "t.db"), JobDiscoveryService([FakeSource(error=True)]))
    result = agent.find(PROFILE, {Permission.WEB_SEARCH})
    assert result["sources"][0]["status"] == "unavailable" and result["jobs"] == []
    assert result["search_links"]


# ------------------------------------------------------------------ sources
def test_jobicy_india_asks_for_roles_open_to_india(monkeypatch):
    seen = {}

    def fake_get(url, params=None):
        seen.update(params)
        return {"jobs": [{"id": 7, "url": "https://jobicy.com/jobs/7-x", "jobTitle": "Data Analyst", "companyName": "Remote Co",
                          "jobGeo": "APAC", "jobDescription": "<p>SQL</p>", "pubDate": "2026-12-01"}]}

    monkeypatch.setattr(boards, "_get_json", fake_get)
    job = boards.JobicySource(geo="india").search("data analyst", 10)[0]
    assert seen["geo"] == "india" and job.market == "india" and job.location == "Remote, open to India"
    assert boards.JobicySource().markets == {"abroad"}


def test_adzuna_india_adapter(monkeypatch):
    def fake_get(url, params=None):
        assert url.endswith("/jobs/in/search/1") and params["what"] == "data analyst"
        return {"results": [
            {"id": 1, "title": "Data Analyst", "company": {"display_name": "Infra Ltd"},
             "location": {"display_name": "Pune, Maharashtra"}, "description": "SQL and Excel",
             "created": "2026-12-20T10:00:00Z", "redirect_url": "https://www.adzuna.in/land/ad/1", "contract_time": "full_time"},
            {"id": 2, "title": "Bad link", "redirect_url": "http://evil.example/2"},
        ]}

    monkeypatch.setattr(boards, "_get_json", fake_get)
    jobs = boards.AdzunaSource("id", "key").search("data analyst", 10)
    assert len(jobs) == 1 and jobs[0].market == "india" and jobs[0].location == "Pune, Maharashtra"
    assert jobs[0].employment_type == "Full time" and jobs[0].application_url.startswith("https://www.adzuna.in/")


def test_adzuna_only_with_a_key(monkeypatch):
    monkeypatch.setattr(config, "ADZUNA_APP_ID", "")
    assert "adzuna_india" not in {s.name for s in boards.default_sources()}
    monkeypatch.setattr(config, "ADZUNA_APP_ID", "id")
    monkeypatch.setattr(config, "ADZUNA_APP_KEY", "key")
    assert [s.name for s in boards.default_sources()][:3] == ["company_boards", "jobicy_india", "adzuna_india"]


@pytest.mark.parametrize("query,title,ok", [
    ("Business Intelligence Developer", "BI Engineer", True),
    ("Machine Learning Engineer", "Senior ML Engineer, Search", True),
    ("Frontend Developer", "Front-End Engineer", True),
    ("Data Analyst", "Senior Data Analyst", True),
    ("Data Analyst", "Data Engineer", False),
    ("Data Scientist", "Office Manager", False),
    ("Cloud Security Engineer", "Security Engineer", True),     # one of three words may be missing ...
    ("Cloud Security Engineer", "Cloud Security Architect", False),  # ... but never the job itself
])
def test_title_matching(query, title, ok):
    assert boards.title_matches(query, title) is ok


def test_company_boards_read_all_four_platforms(monkeypatch):
    from integrations.job_sources import company_boards as cb

    def fake_get(url, params=None):
        if url.endswith("/boards/acme/jobs"):
            return {"jobs": [{"id": 1, "title": "Data Analyst", "location": {"name": "Bengaluru, India"},
                              "absolute_url": "https://boards.greenhouse.io/acme/jobs/1", "first_published": "2026-12-20"},
                             {"id": 2, "title": "Data Analyst", "location": {"name": "London"},
                              "absolute_url": "https://boards.greenhouse.io/acme/jobs/2", "first_published": "2026-12-21"}]}
        if "/boards/acme/jobs/" in url:
            return {"content": "&lt;p&gt;SQL and Python&lt;/p&gt;"}
        if "api.lever.co" in url:
            return [{"id": "L1", "text": "Senior Data Analyst", "country": "IN", "workplaceType": "hybrid",
                     "categories": {"location": "multiple", "allLocations": ["multiple"], "commitment": "Full time"},
                     "hostedUrl": "https://jobs.lever.co/bolt/L1", "createdAt": 1766000000000,
                     "descriptionPlain": "Tableau and SQL", "lists": [{"text": "You have", "content": "<li>Excel</li>"}]}]
        if "ashbyhq" in url:
            return {"jobs": [{"id": "A1", "title": "Data Analyst", "location": "Remote", "isRemote": True,
                              "secondaryLocations": [{"location": "Pune"}], "jobUrl": "https://jobs.ashbyhq.com/c/A1",
                              "publishedAt": "2026-12-10", "descriptionPlain": "Power BI"},
                             {"id": "A2", "title": "Data Analyst", "isListed": False, "jobUrl": "https://jobs.ashbyhq.com/c/A2"}]}
        if url.endswith("/companies/Dee/postings"):
            assert params["q"] == "Data Analyst"
            if params.get("country") != "in":                       # the abroad search asks without the India filter
                return {"content": []}
            return {"content": [{"id": "S1", "name": "Data Analyst", "releasedDate": "2026-12-01",
                                 "location": {"city": "mumbai", "country": "in", "fullLocation": "mumbai, , India"}}]}
        if url.endswith("/companies/Dee/postings/S1"):
            return {"postingUrl": "https://jobs.smartrecruiters.com/Dee/S1-data-analyst",
                    "jobAd": {"sections": {"jobDescription": {"text": "<p>Excel</p>"}}}}
        raise AssertionError(url)

    monkeypatch.setattr(cb, "_get_json", fake_get)
    source = cb.CompanyBoardsSource([("Acme", "greenhouse", "acme"), ("Bolt", "lever", "bolt"),
                                     ("Cee", "ashby", "c"), ("Dee", "smartrecruiters", "Dee")], workers=2)
    jobs = {j.company: j for j in source.search("Data Analyst", 20, region="india")}
    assert set(jobs) == {"Acme", "Bolt", "Cee", "Dee"}                     # London and the unlisted job are left out
    assert jobs["Acme"].description == "SQL and Python" and jobs["Acme"].source_name == "Acme careers"
    assert jobs["Bolt"].location == "India" and "Excel" in jobs["Bolt"].description
    assert jobs["Cee"].workplace_type == "remote" and jobs["Cee"].location == "Remote, Pune"
    assert jobs["Dee"].location == "Mumbai, India" and jobs["Dee"].application_url.endswith("S1-data-analyst")
    assert all(j.market == "india" for j in jobs.values())
    abroad = source.search("Data Analyst", 20, region="abroad")
    assert [j.location for j in abroad if j.company == "Acme"] == ["London"]


def test_discovery_keeps_only_the_chosen_region(tmp_path):
    mixed = FakeSource([posting(1), posting(2, company="Far Co", market="abroad")], markets=("india", "abroad"))
    service = JobDiscoveryService([mixed])
    assert {j.company for j in service.search(["Data Analyst"], region="india")["jobs"]} == {"Acme"}
    assert {j.company for j in service.search(["Data Analyst"], region="both")["jobs"]} == {"Acme", "Far Co"}


# -------------------------------------------------------------------- queue
def test_queue_needs_permission_and_a_clear_yes(agent):
    agent.find(PROFILE, BOTH)
    with pytest.raises(PermissionDeniedError):
        agent.queue_jobs(PROFILE, ["fake:1"], {Permission.WEB_SEARCH}, confirmed=True)
    with pytest.raises(InvalidInputError):
        agent.queue_jobs(PROFILE, ["fake:1"], BOTH, confirmed=False)
    with pytest.raises(InvalidInputError):
        agent.queue_jobs(PROFILE, ["evil:999"], BOTH, confirmed=True)       # only jobs Job Hunter found
    with pytest.raises(InvalidInputError):
        agent.queue_jobs(PROFILE, [f"fake:{i}" for i in range(config.MAX_QUEUE_BATCH + 1)], BOTH, confirmed=True)


def test_queue_asks_before_opening_each_site(agent):
    result = queue(agent, ["fake:1", "fake:2"])
    assert result["added"] == 2 and [q["job_key"] for q in result["queue"]] == ["fake:1", "fake:2"]
    assert result["question"] == "Open the application page for Data Analyst at Acme on fake.example?"
    opened = agent.open_job(PID, "fake:1", BOTH)
    assert opened["application_url"] == "https://www.fake.example/jobs/1"
    assert "yourself" in opened["message"] and "doesn't see or fill in" in opened["message"]
    assert opened["next"]["job_key"] == "fake:2"                         # next in line, still waiting for a yes
    statuses = {a["job_key"]: a["status_label"] for a in agent.applications(PID)["applications"]}
    assert statuses == {"fake:1": "Waiting for you to submit", "fake:2": "In your queue"}


def test_opening_needs_permission_and_a_queued_job(agent):
    queue(agent, ["fake:1"])
    with pytest.raises(PermissionDeniedError):
        agent.open_job(PID, "fake:1", {Permission.WEB_SEARCH})
    with pytest.raises(InvalidInputError):
        agent.open_job(PID, "fake:4", BOTH)


def test_skip_moves_a_job_to_the_back(agent):
    queue(agent, ["fake:1", "fake:2", "fake:4"])
    assert agent.skip(PID, "fake:1")["next"]["job_key"] == "fake:2"
    assert [q["job_key"] for q in agent.queue(PID)["queue"]] == ["fake:2", "fake:4", "fake:1"]


def test_never_twice(agent):
    queue(agent, ["fake:1"])
    again = agent.queue_jobs(PROFILE, ["fake:1"], BOTH, confirmed=True)
    assert again["added"] == 0 and again["refused"][0]["message"] == ALREADY_QUEUED
    agent.open_job(PID, "fake:1", BOTH)
    assert agent.queue_jobs(PROFILE, ["fake:1"], BOTH, confirmed=True)["refused"][0]["message"] == ALREADY_STARTED
    done = agent.mark_submitted(PID, "fake:1")
    assert done["next_question"] == "Start preparing for this role?" and done["applied"] == "Data Analyst at Acme"
    assert agent.queue_jobs(PROFILE, ["fake:1"], BOTH, confirmed=True)["refused"][0]["message"] == ALREADY_APPLIED
    with pytest.raises(ConflictError):
        agent.mark_submitted(PID, "fake:1")
    assert agent.find(PROFILE, BOTH)["jobs"][0]["application_status"] == "applied"


def test_remove_allows_queueing_again_and_profiles_are_separate(agent):
    queue(agent, ["fake:1"])
    agent.cancel(PID, "fake:1")
    assert agent.queue(PID)["queue"] == []
    assert agent.queue_jobs(PROFILE, ["fake:1"], BOTH, confirmed=True)["added"] == 1
    other = HunterProfile("another-profile", "Data Analyst", ["sql"])
    assert agent.queue_jobs(other, ["fake:1"], BOTH, confirmed=True)["added"] == 1
    agent.mark_submitted(PID, "fake:1")                                 # applied without opening through us
    with pytest.raises(InvalidInputError):
        agent.cancel(PID, "fake:1")


def test_every_step_joins_the_activity_record(agent, progress):
    queue(agent, ["fake:1", "fake:2"])
    agent.open_job(PID, "fake:1", BOTH)
    agent.mark_submitted(PID, "fake:1")
    agent.cancel(PID, "fake:2")
    log = progress.activity(PID, "jobs")
    assert [e["text"] for e in log["events"]] == [
        "Removed from your queue: Senior Data Analyst at Beta",
        "Applied: Data Analyst at Acme",
        "Opened the application page: Data Analyst at Acme",
        "Added 2 jobs to your apply queue",
        "Searched for jobs in India: 3 openings found",
    ]
    assert log["counts"]["jobs"] == 5


def test_no_password_note_or_form_feature_remains(agent, tmp_path):
    import sqlite3

    info = agent.info()
    text = str(info).lower()
    assert "password" in text  # only to say it never asks for one
    assert "never asks for a password" in text and info["regions"][0]["id"] == "india"
    assert {"LinkedIn", "Naukri", "Unstop"} <= set(info["link_sites"]["india"])
    queue(agent, ["fake:1"])
    entry = agent.applications(PID)["applications"][0]
    assert "note" not in entry and "package_hash" not in entry
    tables = {r[0] for r in sqlite3.connect(tmp_path / "test.db").execute("SELECT name FROM sqlite_master")}
    assert "employer_accounts" not in tables and "approvals" not in tables
    for name in ("prepare", "approve", "apply", "set_account", "accounts"):
        assert not hasattr(agent, name)


# ---------------------------------------------------------------------- API
def test_job_hunter_api_flow(client, tmp_path, source):
    from main import app
    from routers import job_hunter as router

    test_agent = JobHunterAgent(ApplicationStore(tmp_path / "api.db"), JobDiscoveryService([source]))
    app.dependency_overrides[router.get_job_hunter] = lambda: test_agent
    base = {"profile_id": "api-profile-01", "target_role": "Data Analyst", "current_skills": ["python", "sql"]}
    granted = {**base, "permissions": ["web_search", "apply"]}
    try:
        info = client.get("/job-hunter/info").json()
        assert info["name"] == "Job Hunter" and len(info["novelty"]) >= 5 and len(info["permissions"]) == 2

        assert client.post("/job-hunter/find", json=base).json()["mode"] == "search_links"
        found = client.post("/job-hunter/find", json={**granted, "region": "india"}).json()
        assert found["mode"] == "can_apply" and found["region"] == "india"
        assert client.post("/job-hunter/find", json={**granted, "region": "moon"}).status_code == 422

        no_yes = client.post("/job-hunter/queue", json={**granted, "job_keys": ["fake:1"], "confirmed": False})
        assert no_yes.status_code == 400
        q = client.post("/job-hunter/queue", json={**granted, "job_keys": ["fake:1"], "confirmed": True}).json()
        assert q["added"] == 1 and q["question"].startswith("Open the application page for Data Analyst")
        opened = client.post("/job-hunter/queue/open", json={"profile_id": base["profile_id"], "job_key": "fake:1",
                                                              "permissions": ["apply"]}).json()
        assert opened["application_url"].startswith("https://")
        marked = client.post("/job-hunter/applications/mark-submitted",
                             json={"profile_id": base["profile_id"], "job_key": "fake:1"}).json()
        assert marked["applications"][0]["status_label"] == "Applied"
        assert client.get("/job-hunter/queue", params={"profile_id": base["profile_id"]}).json()["queue"] == []
        assert client.get("/job-hunter/applications", params={"profile_id": "bad id!"}).status_code == 422
        for gone in ("/job-hunter/prepare", "/job-hunter/approve", "/job-hunter/apply", "/job-hunter/accounts",
                     "/job-hunter/security/pwned-range"):
            assert client.post(gone, json={}).status_code in (404, 405)
    finally:
        app.dependency_overrides.clear()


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
