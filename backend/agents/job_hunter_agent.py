"""
Job Hunter: a separate agent that finds current openings that fit the user's
profile (India first) and keeps an apply queue, one consented step at a time.

Steps (the UI asks the user to choose at every one):
  1. permissions - which tools may the agent use, and where to look
                   (India, abroad, or both)                       (agents/harness.py)
  2. find        - search job boards, rank against the user's skills, and build
                   search links to India's main job sites (LinkedIn, Naukri, Unstop, ...)
  3. queue       - the user marks jobs and says yes once: "Apply to these jobs?"
                   They go into an apply queue (explicit `confirmed=True` required).
  4. open        - one job at a time, the agent asks "Open this job's site?" and only
                   then records it as opened. The user fills in the application on
                   that site themselves.
  5. applied     - the user says when they have applied; the agent records it and
                   asks "Start preparing for this role?" (the UI opens My plan).

What the agent never does: ask for or check passwords, create accounts, fill in
forms, write cover notes or submit anything. Everything typed on a job site stays
between the user and that site.

Guardrails enforced here (not in the UI):
  * a tool runs only with the user's permission (harness);
  * only jobs this agent discovered can be queued;
  * queueing needs an explicit yes; opening is recorded one job at a time;
  * a role already queued, opened or applied to is refused, never repeated.
Every step is written to the user's activity record (repositories/progress_store.py).
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Any, Callable
from urllib.parse import quote, quote_plus, urlparse

from agents.harness import PERMISSION_INFO, AgentHarness, Permission, Tool
from core import config
from core.exceptions import ConflictError, InvalidInputError, PermissionDeniedError
from integrations.job_sources.base import JobPosting
from integrations.llm.client import LLMClient
from repositories.application_store import (
    APPLIED,
    CANCELLED,
    HANDED_OFF,
    QUEUED,
    ApplicationStore,
)
from services import job_matching_service, role_matching_service
from services.job_discovery_service import REGIONS, JobDiscoveryService
from services.skill_extraction import normalise_skill_list

logger = logging.getLogger("pathforge.agents.job_hunter")

AGENT_NAME = "Job Hunter"
ALREADY_APPLIED = "You have already applied for this role."
ALREADY_STARTED = "You have already opened this application. Finish it on the job's site, then mark it as applied."
ALREADY_QUEUED = "This role is already in your apply queue."
QUEUE_QUESTION = "Apply to {what}? They'll go into your apply queue, and Job Hunter will ask before opening each job's site."
OPEN_QUESTION = "Open the application page for {title} at {company} on {site}?"
ON_SITE = "Fill in the application on {site} yourself. Job Hunter doesn't see or fill in anything you enter there."
PREPARE_QUESTION = "Start preparing for {what}?"
REGION_WORDS = {"india": "in India", "abroad": "outside India", "both": "in India and abroad"}
STATUS_LABELS = {QUEUED: "In your queue", HANDED_OFF: "Waiting for you to submit", APPLIED: "Applied"}

# Job sites with no public API: Job Hunter only builds a search link and opens nothing itself.
INDIA_SITES: list[tuple[str, Callable[[str], str]]] = [
    ("LinkedIn", lambda r: f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(r)}&location=India"),
    ("Naukri", lambda r: f"https://www.naukri.com/{_slug(r)}-jobs-in-india"),
    ("Unstop", lambda r: f"https://unstop.com/job?oppstatus=open&searchTerm={quote(r)}"),
    ("Indeed India", lambda r: f"https://in.indeed.com/jobs?q={quote_plus(r)}&l=India"),
    ("Foundit", lambda r: f"https://www.foundit.in/srp/results?query={quote(r)}&locations=India"),
    ("Internshala", lambda r: f"https://internshala.com/jobs/keywords-{_slug(r)}/"),
    ("Wellfound", lambda r: f"https://wellfound.com/role/l/{_slug(r)}/india"),
]
ABROAD_SITES: list[tuple[str, Callable[[str], str]]] = [
    ("LinkedIn", lambda r: f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(r)}"),
    ("Indeed", lambda r: f"https://www.indeed.com/jobs?q={quote_plus(r)}"),
    ("Google Jobs", lambda r: f"https://www.google.com/search?q={quote_plus(r)}+jobs"),
]


def _slug(role: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", role.lower()).strip("-")


def site_of(url: str) -> str:
    """'https://www.jobicy.com/jobs/1' -> 'jobicy.com'"""
    host = urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def _label(row: dict) -> str:
    return f"{row['title']} at {row['company']}"


@dataclass
class HunterProfile:
    profile_id: str
    target_role: str | None = None
    current_skills: list[str] = field(default_factory=list)
    skill_evidence: dict[str, str] = field(default_factory=dict)

    def skills(self) -> list[str]:
        return normalise_skill_list(self.current_skills)


class JobHunterAgent:
    def __init__(
        self,
        store: ApplicationStore,
        discovery: JobDiscoveryService,
        llm: LLMClient | None = None,
        activity: Callable[[str, str, Any], Any] | None = None,
    ):
        self.store = store
        self.discovery = discovery
        self.llm = llm            # not used for anything the user submits
        self.activity = activity  # ProgressStore.log_event, so every step joins the user's record

    # ------------------------------------------------------------------ info
    def info(self) -> dict:
        india_live = [s.display_name for s in self.discovery.sources if "india" in getattr(s, "markets", set())]
        return {
            "name": AGENT_NAME,
            "tagline": "Finds openings in India that fit your resume and keeps an apply queue, only with your say-so.",
            "permissions": [{"id": p.value, **PERMISSION_INFO[p]} for p in Permission],
            "regions": [{"id": r, "label": label} for r, label in
                        (("india", "India"), ("both", "India and abroad"), ("abroad", "Abroad only"))],
            "steps": [
                "You choose what Job Hunter may do, and whether to look outside India.",
                "It searches job boards, ranks openings against your skills, and links to India's main job sites.",
                "You mark the jobs you want. Job Hunter asks once: add these to your apply queue?",
                "One job at a time, it asks before opening that job's own site. You fill in the application there yourself.",
                "You tell it when you've applied. It keeps the record and offers to start preparing for the role.",
            ],
            "novelty": [
                {"title": "India first, from real employers",
                 "text": "It reads the career pages of employers hiring in India, such as Razorpay, Paytm, Meesho, "
                         "MongoDB and Okta, so every opening links to the company's own application page. One-tap "
                         "searches on LinkedIn, Naukri, Unstop and more cover the rest. Abroad only when you ask."},
                {"title": "You hold the keys",
                 "text": "Every ability is a separate tool that runs only if you allowed it. Say no and Job Hunter "
                         "falls back to simply showing you links."},
                {"title": "A queue you control",
                 "text": "Mark the jobs you like and say yes once to queue them. Job Hunter then goes one job at a "
                         "time and asks before opening each job's site."},
                {"title": "Your details stay yours",
                 "text": "Job Hunter never asks for a password, never fills in a form and never sees what you type "
                         "on a job site. You apply on the employer's page yourself."},
                {"title": "Matched to what you can show",
                 "text": "Openings are ranked against the skills your resume actually shows, using fixed rules "
                         "rather than an AI's guess, so the same resume always gets the same ranking."},
                {"title": "Never applies twice",
                 "text": "It refuses a role that's already in your queue, opened or applied for."},
                {"title": "A record of your search",
                 "text": "Every search, queued job and application is saved to your activity history on the "
                         "Profile page."},
                {"title": "From applying to preparing",
                 "text": "Once you've applied, Job Hunter offers to start your preparation and opens your learning "
                         "plan for that role."},
            ],
            "sources": [{"name": s.display_name, "site_url": s.site_url,
                         "market": "india" if "india" in getattr(s, "markets", set()) else "abroad"}
                        for s in self.discovery.sources],
            "link_sites": {"india": [n for n, _ in INDIA_SITES], "abroad": [n for n, _ in ABROAD_SITES]},
            "limits": [
                self._live_sources_sentence(india_live),
                "A listing shown here was on the board when searched; it may close at any time.",
                "Fit labels compare skills in the posting with yours. They are not a chance of being hired.",
            ],
        }

    def _employer_count(self) -> int:
        return sum(len(getattr(s, "employers", [])) for s in self.discovery.sources)

    def _live_sources_sentence(self, india_live: list[str]) -> str:
        parts = []
        if self._employer_count():
            parts.append(f"the career pages of {self._employer_count()} employers")
        parts += [n for n in dict.fromkeys(india_live) if n != "Company career pages"]
        where = " and ".join([", ".join(parts[:-1]), parts[-1]] if len(parts) > 1 else parts) or "public job boards"
        return (f"Live listings in India come from {where}. For many more, use the links to LinkedIn, Naukri, "
                "Unstop and other Indian job sites.")

    # --------------------------------------------------------------- helpers
    def _harness(self, permissions: set[Permission]) -> AgentHarness:
        return AgentHarness(
            tools=[
                Tool("suggest_similar_roles", "Roles close to the user's skills", None, self._similar_roles),
                Tool("search_job_boards", "Search public job boards by role name", Permission.WEB_SEARCH, self._search),
                Tool("rank_jobs", "Rank postings against the user's skills", None, job_matching_service.rank_jobs),
                Tool("check_application_history", "Which roles are queued or applied to", None,
                     self.store.active_job_keys),
                Tool("add_to_apply_queue", "Queue a job the user chose", Permission.APPLY, self.store.add_to_queue),
                Tool("open_application", "Record that the user is opening a job's site", Permission.APPLY,
                     self._mark_opened),
            ],
            granted=permissions,
        )

    def _log(self, profile_id: str, kind: str, detail: Any = "") -> None:
        if self.activity is None:
            return
        try:
            self.activity(profile_id, kind, detail)
        except Exception:  # the record is helpful, never a reason to fail the user's action
            logger.exception("Could not record activity %s", kind)

    @staticmethod
    def _require_apply(permissions: set[Permission]) -> None:
        if Permission.APPLY not in permissions:
            raise PermissionDeniedError("Keeping an apply queue has not been allowed. Job Hunter can only show you links.")

    def _similar_roles(self, profile: HunterProfile) -> list[str]:
        """Target role first, then the best-fitting roles for the user's skills."""
        roles = [profile.target_role] if profile.target_role else []
        if profile.skills():
            matches = role_matching_service.match_roles(
                profile.skills(), top_k=4, use_semantic=False, skill_evidence=profile.skill_evidence or None)
            roles += [r["role"] for r in matches["roles"] if r["role"] not in roles]
        return [r for r in roles if r][:3]

    def _search(self, queries: list[str], region: str) -> dict:
        result = self.discovery.search(queries, region=region)
        self.store.save_jobs([j.to_dict() for j in result["jobs"]])
        return result

    @staticmethod
    def search_links(roles: list[str], region: str = "india") -> list[dict]:
        """Ready-made searches on well-known job sites (the agent itself fetches nothing from them)."""
        sites = ([(n, f, "india") for n, f in INDIA_SITES] if region in ("india", "both") else []) + \
                ([(n, f, "abroad") for n, f in ABROAD_SITES] if region in ("abroad", "both") else [])
        return [{"role": role, "links": [{"site": n, "url": f(role), "market": m} for n, f, m in sites]}
                for role in roles]

    @staticmethod
    def _public_job(job: JobPosting | dict, match: dict, status: str | None) -> dict:
        j = job.to_dict() if isinstance(job, JobPosting) else job
        excerpt = re.sub(r"\s+", " ", j["description"])[:220]
        return {
            "job_key": j["job_key"], "title": j["title"], "company": j["company"], "location": j["location"],
            "workplace_type": j["workplace_type"], "employment_type": j["employment_type"],
            "source_name": j["source_name"], "source_url": j["source_url"],
            "application_url": j["application_url"], "apply_site": site_of(j["application_url"]),
            "posted_at": j["posted_at"], "job_status": j["job_status"], "market": j.get("market", "abroad"),
            "excerpt": excerpt + ("…" if len(j["description"]) > 220 else ""),
            "application_status": status,
            **match,
        }

    @staticmethod
    def _public_entry(row: dict) -> dict:
        return {
            "job_key": row["job_key"], "title": row["title"], "company": row["company"],
            "source_name": row["source_name"], "application_url": row["application_url"],
            "apply_site": site_of(row["application_url"]), "status": row["status"],
            "status_label": STATUS_LABELS.get(row["status"], row["status"]),
            "added_at": row["created_at"], "updated_at": row["updated_at"],
        }

    # ------------------------------------------------------------- 2. find
    def find(self, profile: HunterProfile, permissions: set[Permission], region: str = "india") -> dict:
        if region not in REGIONS:
            raise InvalidInputError("Choose where to look: India, abroad, or both.")
        harness = self._harness(permissions)
        roles = harness.call("suggest_similar_roles", profile=profile)
        if not roles:
            raise InvalidInputError("Add your skills or pick a target role first, so Job Hunter knows what to look for.")
        can_queue = Permission.APPLY in permissions
        where = REGION_WORDS[region]
        links = self.search_links(roles, region)

        if not harness.allowed(Permission.WEB_SEARCH):
            return {
                "agent": AGENT_NAME, "step": "jobs", "mode": "search_links", "region": region,
                "apply_blocked_reason": None if can_queue else "permission",
                "message": f"Web search is off, so here are ready-made searches {where} for roles that fit you.",
                "roles_searched": roles, "jobs": [], "sources": [], "search_links": links,
                "options": [{"id": "allow_web_search", "label": "Let Job Hunter search for me"},
                            {"id": "done", "label": "These links are enough"}],
                "trace": harness.trace,
            }

        result = harness.call("search_job_boards", queries=roles, region=region)
        ranked = harness.call("rank_jobs", jobs=result["jobs"], current_skills=profile.skills(),
                              target_role=profile.target_role)
        history = harness.call("check_application_history", profile_id=profile.profile_id)
        jobs = [self._public_job(r["job"], r["match"], history.get(r["job"].job_key))
                for r in ranked[:config.JOB_SEARCH_MAX_RESULTS]]
        self._log(profile.profile_id, "jobs_searched", {"where": where, "found": len(jobs)})

        if not jobs:
            message = f"No live openings came back {where} for your roles. These job sites will have more."
        elif can_queue:
            message = f"Here are openings {where} that fit your skills. Mark the ones you want to apply to."
        else:
            message = f"Here are openings {where} that fit your skills. The apply queue is off, so these are links only."

        return {
            "agent": AGENT_NAME, "step": "jobs", "mode": "can_apply" if can_queue else "links_only", "region": region,
            "apply_blocked_reason": None if can_queue else "permission", "message": message,
            "roles_searched": roles, "jobs": jobs, "sources": result["sources"], "search_links": links,
            "options": ([{"id": "queue_selected", "label": "Apply to the jobs I marked"}] if can_queue and jobs else [])
                       + [{"id": "search_again", "label": "Search again"}, {"id": "done", "label": "Done for now"}],
            "trace": harness.trace,
        }

    # ------------------------------------------------------------ 3. queue
    def queue_jobs(self, profile: HunterProfile, job_keys: list[str], permissions: set[Permission],
                   confirmed: bool) -> dict:
        self._require_apply(permissions)
        if not confirmed:
            raise InvalidInputError("Nothing was queued. Job Hunter needs a clear yes first.")
        job_keys = list(dict.fromkeys(job_keys))
        if not job_keys:
            raise InvalidInputError("Mark at least one job.")
        if len(job_keys) > config.MAX_QUEUE_BATCH:
            raise InvalidInputError(f"Please mark at most {config.MAX_QUEUE_BATCH} jobs at a time.")

        harness = self._harness(permissions)
        history = harness.call("check_application_history", profile_id=profile.profile_id)
        added, refused = [], []
        for key in job_keys:
            job = self.store.get_job(key)
            if job is None:
                raise InvalidInputError("One of those jobs is no longer in Job Hunter's list. Please search again.")
            if key in history:
                status = history[key]
                refused.append({"job_key": key, "title": job["title"], "company": job["company"], "status": status,
                                "message": {QUEUED: ALREADY_QUEUED, HANDED_OFF: ALREADY_STARTED}.get(status, ALREADY_APPLIED)})
                continue
            if harness.call("add_to_apply_queue", profile_id=profile.profile_id, job=job):
                added.append(_label(job))
        if added:
            self._log(profile.profile_id, "jobs_queued", {"roles": added})
        return {"agent": AGENT_NAME, "step": "queue", "added": len(added), "refused": refused,
                **self.queue(profile.profile_id), "trace": harness.trace}

    def queue(self, profile_id: str) -> dict:
        items = [self._public_entry(r) for r in self.store.queue(profile_id)]
        nxt = items[0] if items else None
        return {
            "queue": items,
            "next": nxt,
            "question": OPEN_QUESTION.format(title=nxt["title"], company=nxt["company"], site=nxt["apply_site"])
                        if nxt else None,
        }

    # ------------------------------------------------------------- 4. open
    def _mark_opened(self, profile_id: str, job_key: str) -> dict:
        row = self.store.get_application(profile_id, job_key)
        if row is None or row["status"] not in (QUEUED, HANDED_OFF):
            if row and row["status"] == APPLIED:
                raise ConflictError(ALREADY_APPLIED)
            raise InvalidInputError("That job isn't in your apply queue.")
        if row["status"] == QUEUED:
            self.store.set_status(profile_id, job_key, HANDED_OFF, only_from=(QUEUED,))
            self._log(profile_id, "job_opened", _label(row))
        return row

    def open_job(self, profile_id: str, job_key: str, permissions: set[Permission]) -> dict:
        """The user said yes to "Open this job's site?". Records it; the browser opens the page."""
        self._require_apply(permissions)
        row = self._harness(permissions).call("open_application", profile_id=profile_id, job_key=job_key)
        site = site_of(row["application_url"])
        return {"agent": AGENT_NAME, "step": "on_site", "job_key": job_key, "application_url": row["application_url"],
                "apply_site": site, "message": ON_SITE.format(site=site), **self.queue(profile_id)}

    def skip(self, profile_id: str, job_key: str) -> dict:
        """'Not now': the job moves to the back of the queue."""
        if not self.store.move_to_back(profile_id, job_key):
            raise InvalidInputError("That job isn't waiting in your apply queue.")
        return self.queue(profile_id)

    # -------------------------------------------------------------- ledger
    def applications(self, profile_id: str) -> dict:
        return {"applications": [self._public_entry(r) for r in self.store.list_applications(profile_id)]}

    def mark_submitted(self, profile_id: str, job_key: str) -> dict:
        row = self.store.get_application(profile_id, job_key)
        if not self.store.set_status(profile_id, job_key, APPLIED, only_from=(QUEUED, HANDED_OFF)):
            if row and row["status"] == APPLIED:
                raise ConflictError(ALREADY_APPLIED)
            raise InvalidInputError("That job isn't in your apply queue.")
        self._log(profile_id, "job_applied", _label(row))
        return {**self.applications(profile_id), "applied": _label(row),
                "next_question": PREPARE_QUESTION.format(what="this role")}

    def cancel(self, profile_id: str, job_key: str) -> dict:
        """Take a job off the queue (or out of 'waiting to submit'). It can be queued again later."""
        row = self.store.get_application(profile_id, job_key)
        if not self.store.set_status(profile_id, job_key, CANCELLED, only_from=(QUEUED, HANDED_OFF)):
            raise InvalidInputError("Only a job you haven't applied for can be removed.")
        self._log(profile_id, "job_removed", _label(row))
        return self.applications(profile_id)
