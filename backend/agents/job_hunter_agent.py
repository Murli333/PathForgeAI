"""
Job Hunter: a separate agent that finds current openings similar to the
user's profile and helps them apply, one consented step at a time.

Steps (the UI asks the user to choose at every one):
  1. permissions - which tools may the agent use?        (agents/harness.py)
  2. find        - search job boards, rank against the user's skills
  3. accounts    - per employer picked: does the user already have an account there?
                     * no  -> "register": the user creates it on the employer's page and
                              chooses the password there (case 1)
                     * yes -> "sign_in": the password for THAT employer is checked against
                              known breaches in the browser first; this agent only receives
                              the outcome, and the user signs in on the employer's page (case 2)
                   Answers are remembered per employer (never a password), so a returning
                   user skips straight to signing in while the check is recent.
  4. prepare     - draft a short note per selected role, flag duplicates
  5. approve     - "Are you sure?" The confirmation is bound to the exact content
  6. apply       - hand off to the official application page and record it, then ask
                   whether to start preparing for the role (case 3)

What "apply" means here, honestly: no job board offers a public API to
submit an application, and filling employer forms with a bot would mean
getting past logins and CAPTCHAs, which this agent will not do. So the agent
prepares everything, opens the official page, and records the application
as "waiting for you to submit". Only the user can mark it as applied.
A Submitter for an authorised provider can be plugged in later.

Guardrails enforced here (not in the UI):
  * a tool runs only with the user's permission (harness);
  * a role is held back until its employer account step is clear: unknown account,
    no recent check, or a breached password all stop it (checked again at hand-off);
  * only jobs this agent discovered can be prepared;
  * approval must be explicit, matches exact content, expires, single use;
  * a role already applied to is refused: "You have already applied for this role."
  * notes come from a template filled with the user's own skills only (no AI writing).
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Protocol
from datetime import datetime, timedelta, timezone
from urllib.parse import quote_plus, urlparse

from agents.harness import PERMISSION_INFO, AgentHarness, Permission, Tool
from core import config
from core.exceptions import ConflictError, InvalidInputError, PermissionDeniedError
from integrations.job_sources.base import JobPosting
from integrations.llm.client import LLMClient
from repositories.application_store import ACTIVE_STATES, APPLIED, CANCELLED, HANDED_OFF, PREPARED, ApplicationStore
from services import job_matching_service, role_matching_service
from services.job_discovery_service import JobDiscoveryService
from services.skill_extraction import display_skill, normalise_skill_list

logger = logging.getLogger("pathforge.agents.job_hunter")

AGENT_NAME = "Job Hunter"

# Account steps for one employer (see account_state).
REGISTER, SIGN_IN = "register", "sign_in"
ACCOUNT_UNKNOWN, CHECK_NEEDED, PASSWORD_COMPROMISED = "account_unknown", "check_needed", "password_compromised"
ACCOUNT_BLOCK_MESSAGES = {
    ACCOUNT_UNKNOWN: "Tell Job Hunter whether you already have an account with {company}.",
    CHECK_NEEDED: "Run the safety check on your {company} password first.",
    PASSWORD_COMPROMISED: "Your {company} password appeared in a data breach. Change it on their site, then check "
                          "the new one.",
}
HANDOFF_MESSAGES = {
    REGISTER: "Create your account on their page. You choose the password there; Job Hunter never sees it. "
              "Then paste your note and submit.",
    SIGN_IN: "Sign in on their page with your password; Job Hunter never sees it. Then paste your note and submit.",
}
PREPARE_QUESTION = "Start preparing for {what}?"
ALREADY_APPLIED = "You have already applied for this role."
ALREADY_STARTED = "You have already started an application for this role. Finish it from your applications list."

def site_of(url: str) -> str:
    """'https://www.jobicy.com/jobs/1' -> 'jobicy.com'"""
    host = urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


@dataclass
class HunterProfile:
    profile_id: str
    target_role: str | None = None
    current_skills: list[str] = field(default_factory=list)
    skill_evidence: dict[str, str] = field(default_factory=dict)

    def skills(self) -> list[str]:
        return normalise_skill_list(self.current_skills)


class Submitter(Protocol):
    def submit(self, job: dict, note: str) -> dict: ...


class ManualHandoffSubmitter:
    """No authorised submission API exists, so the user finishes on the official page."""

    def submit(self, job: dict, note: str) -> dict:
        return {"outcome": "manual_action_required", "url": job["application_url"]}


class JobHunterAgent:
    def __init__(
        self,
        store: ApplicationStore,
        discovery: JobDiscoveryService,
        llm: LLMClient | None = None,
        submitter: Submitter | None = None,
    ):
        self.store = store
        self.discovery = discovery
        self.llm = llm
        self.submitter = submitter or ManualHandoffSubmitter()

    # ------------------------------------------------------------------ info
    @staticmethod
    def info() -> dict:
        return {
            "name": AGENT_NAME,
            "tagline": "Finds current openings that fit your resume and helps you apply, only with your say-so.",
            "permissions": [{"id": p.value, **PERMISSION_INFO[p]} for p in Permission],
            "steps": [
                "You choose what Job Hunter may do.",
                "Job Hunter searches job boards and ranks openings against your skills.",
                "You pick roles. For each employer, you say whether you already have an account there. If you do, "
                "Job Hunter checks that password against known breaches first.",
                "Job Hunter drafts a short note for each role and asks you to confirm.",
                "It opens the official page: you create your account or sign in there, paste the note and submit.",
                "Then it asks whether to start preparing for the role, and takes you to your plan.",
            ],
            "novelty": [
                {"title": "You hold the keys",
                 "text": "Every ability is a separate tool that runs only if you allowed it. Say no and Job Hunter "
                         "falls back to simply showing you links."},
                {"title": "Safety before action",
                 "text": "Before you sign in with an employer, Job Hunter checks that employer's password against "
                         "known data breaches. The password is scrambled in your browser and never leaves your "
                         "device."},
                {"title": "Remembers your accounts, never your passwords",
                 "text": "It remembers which employers you have an account with and when that password last passed "
                         "the check, so next time you go straight to signing in. Passwords are only ever typed on "
                         "the employer's own page."},
                {"title": "Matched to what you can show",
                 "text": "Openings are ranked against the skills your resume actually shows, using fixed rules "
                         "rather than an AI's guess, so the same resume always gets the same ranking."},
                {"title": "Notes that cannot exaggerate",
                 "text": "Your application note is built only from skills your resume shows. No AI writes it, so it "
                         "never claims experience you don't have."},
                {"title": "A yes that means exactly this",
                 "text": "Your confirmation covers the exact roles and notes you saw. If anything changes, or time "
                         "runs out, Job Hunter asks again."},
                {"title": "Never applies twice",
                 "text": "It keeps a record on this computer and refuses a role you have already applied for."},
                {"title": "Honest about the last step",
                 "text": "Job boards do not let software submit applications, and Job Hunter will not sneak past "
                         "logins or CAPTCHAs. It prepares everything and opens the official page; you press submit. "
                         "It never says you applied until you say so."},
                {"title": "From applying to preparing",
                 "text": "Once an application is on its way, Job Hunter offers to start your preparation and opens "
                         "your learning plan for that role."},
            ],
            "sources": [{"name": s.display_name, "site_url": s.site_url} for s in JobHunterAgent._sources_static()],
            "limits": [
                "Openings come from Jobicy and Arbeitnow, which list mostly remote and European roles.",
                "A listing shown here was on the board when searched; it may close at any time.",
                "Fit labels compare skills in the posting with yours. They are not a chance of being hired.",
            ],
        }

    @staticmethod
    def _sources_static():
        from integrations.job_sources.boards import ArbeitnowSource, JobicySource

        return [JobicySource, ArbeitnowSource]

    # --------------------------------------------------------------- helpers
    def _harness(self, permissions: set[Permission]) -> AgentHarness:
        return AgentHarness(
            tools=[
                Tool("suggest_similar_roles", "Roles close to the user's skills", None, self._similar_roles),
                Tool("search_job_boards", "Search public job boards by role name", Permission.WEB_SEARCH, self._search),
                Tool("rank_jobs", "Rank postings against the user's skills", None, job_matching_service.rank_jobs),
                Tool("check_application_history", "Which roles were already applied to", None,
                     self.store.active_job_keys),
                Tool("check_employer_account", "Whether the user has an account with an employer (never a password)",
                     None, self._account_for),
                Tool("draft_application_note", "Draft a short, grounded note", Permission.APPLY, self._draft_note),
                Tool("hand_off_application", "Record the application and open the official page", Permission.APPLY,
                     self._hand_off),
            ],
            granted=permissions,
        )

    @staticmethod
    def _apply_block(permissions: set[Permission]) -> str | None:
        return None if Permission.APPLY in permissions else "permission"

    def _require_apply(self, permissions: set[Permission]) -> None:
        if self._apply_block(permissions):
            raise PermissionDeniedError("Applying has not been allowed. Job Hunter can only show you the links.")

    # ------------------------------------------------------ employer accounts
    @staticmethod
    def account_state(record: dict | None, now: datetime | None = None) -> str:
        """register | sign_in, or why the role must wait (unknown account, check needed, breached)."""
        if record is None:
            return ACCOUNT_UNKNOWN
        if not record["has_account"]:
            return REGISTER
        if record["check_result"] == "compromised":
            return PASSWORD_COMPROMISED
        if record["check_result"] == "passed" and record["checked_at"]:
            age = (now or datetime.now(timezone.utc)) - datetime.fromisoformat(record["checked_at"])
            if age <= timedelta(days=config.ACCOUNT_CHECK_FRESH_DAYS):
                return SIGN_IN
        return CHECK_NEEDED

    @classmethod
    def _public_account(cls, record: dict | None) -> dict | None:
        if record is None:
            return None
        return {"employer": record["employer"], "site": record["site"], "has_account": bool(record["has_account"]),
                "check_result": record["check_result"], "checked_at": record["checked_at"],
                "state": cls.account_state(record), "updated_at": record["updated_at"]}

    def _account_for(self, profile_id: str, company: str) -> dict | None:
        return self.store.get_account(profile_id, company)

    def accounts(self, profile_id: str) -> dict:
        return {"accounts": [self._public_account(r) for r in self.store.list_accounts(profile_id)]}

    def set_account(self, profile_id: str, job_key: str, has_account: bool, check: str | None = None) -> dict:
        """Record the account answer for the employer behind a discovered job."""
        job = self.store.get_job(job_key)
        if job is None:
            raise InvalidInputError("That role is no longer in Job Hunter's list. Please search again.")
        if not has_account and check is not None:
            raise InvalidInputError("There is no password to check for an account you don't have yet.")
        record = self.store.save_account(profile_id, job["company"], site_of(job["application_url"]), has_account, check)
        return {"account": self._public_account(record)}

    def forget_account(self, profile_id: str, employer: str) -> dict:
        self.store.forget_account(profile_id, employer)
        return self.accounts(profile_id)

    def _similar_roles(self, profile: HunterProfile) -> list[str]:
        """Target role first, then the best-fitting roles for the user's skills."""
        roles = [profile.target_role] if profile.target_role else []
        if profile.skills():
            matches = role_matching_service.match_roles(
                profile.skills(), top_k=4, use_semantic=False, skill_evidence=profile.skill_evidence or None)
            roles += [r["role"] for r in matches["roles"] if r["role"] not in roles]
        return [r for r in roles if r][:3]

    def _search(self, queries: list[str]) -> dict:
        result = self.discovery.search(queries)
        self.store.save_jobs([j.to_dict() for j in result["jobs"]])
        return result

    @staticmethod
    def search_links(roles: list[str]) -> list[dict]:
        """Ready-made searches on well-known job sites (the agent itself fetches nothing)."""
        out = []
        for role in roles:
            q = quote_plus(role)
            out.append({"role": role, "links": [
                {"site": "LinkedIn", "url": f"https://www.linkedin.com/jobs/search/?keywords={q}"},
                {"site": "Indeed", "url": f"https://www.indeed.com/jobs?q={q}"},
                {"site": "Google", "url": f"https://www.google.com/search?q={q}+jobs"},
            ]})
        return out

    @classmethod
    def _public_job(cls, job: JobPosting | dict, match: dict, status: str | None, account: dict | None = None) -> dict:
        j = job.to_dict() if isinstance(job, JobPosting) else job
        excerpt = re.sub(r"\s+", " ", j["description"])[:220]
        return {
            "job_key": j["job_key"], "title": j["title"], "company": j["company"], "location": j["location"],
            "workplace_type": j["workplace_type"], "employment_type": j["employment_type"],
            "source_name": j["source_name"], "source_url": j["source_url"],
            "application_url": j["application_url"], "posted_at": j["posted_at"], "job_status": j["job_status"],
            "excerpt": excerpt + ("…" if len(j["description"]) > 220 else ""),
            "application_status": status,
            "apply_site": site_of(j["application_url"]),
            "account": cls._public_account(account),
            **match,
        }

    # ------------------------------------------------------------- 3. find
    def find(self, profile: HunterProfile, permissions: set[Permission]) -> dict:
        harness = self._harness(permissions)
        roles = harness.call("suggest_similar_roles", profile=profile)
        if not roles:
            raise InvalidInputError("Add your skills or pick a target role first, so Job Hunter knows what to look for.")
        block = self._apply_block(permissions)

        if not harness.allowed(Permission.WEB_SEARCH):
            return {
                "agent": AGENT_NAME, "step": "jobs", "mode": "search_links", "apply_blocked_reason": block,
                "message": "Web search is off, so here are ready-made searches for roles that fit you.",
                "roles_searched": roles, "jobs": [], "sources": [],
                "search_links": self.search_links(roles),
                "options": [{"id": "allow_web_search", "label": "Let Job Hunter search for me"},
                            {"id": "done", "label": "These links are enough"}],
                "trace": harness.trace,
            }

        result = harness.call("search_job_boards", queries=roles)
        ranked = harness.call("rank_jobs", jobs=result["jobs"], current_skills=profile.skills(),
                              target_role=profile.target_role)
        history = harness.call("check_application_history", profile_id=profile.profile_id)
        jobs = [self._public_job(r["job"], r["match"], history.get(r["job"].job_key),
                                 self.store.get_account(profile.profile_id, r["job"].company))
                for r in ranked[:config.JOB_SEARCH_MAX_RESULTS]]

        if not jobs:
            message = "No current openings came back for your roles. Here are searches you can run yourself."
        elif block is None:
            message = "Here are openings that fit your skills. Pick the ones you want to apply to."
        else:
            message = "Here are openings that fit your skills. Applying is off, so these are links only."

        return {
            "agent": AGENT_NAME, "step": "jobs",
            "mode": "can_apply" if block is None else "links_only",
            "apply_blocked_reason": block, "message": message,
            "roles_searched": roles, "jobs": jobs, "sources": result["sources"],
            "search_links": self.search_links(roles) if not jobs else [],
            "options": ([{"id": "apply_selected", "label": "Apply to the roles I picked"}] if block is None and jobs else [])
                       + [{"id": "search_again", "label": "Search again"}, {"id": "done", "label": "Done for now"}],
            "trace": harness.trace,
        }

    # ---------------------------------------------------------- 4. prepare
    @staticmethod
    def _template_note(job: dict, matched: list[str], evidence: dict[str, str]) -> str:
        shown = [display_skill(s) for s in matched if evidence.get(s) in ("demonstrated", "certified")]
        other = [display_skill(s) for s in matched if evidence.get(s) not in ("demonstrated", "certified")]
        lines = [f"I am applying for the {job['title']} role at {job['company']}."]
        if shown:
            lines.append(f"My project and work experience includes {_join(shown[:5])}.")
        if other:
            lines.append(("I have also worked with " if shown else "My skills include ") + f"{_join(other[:5])}.")
        if not matched:
            lines.append("I would welcome the chance to discuss how my background fits this role.")
        else:
            lines.append("I would welcome the chance to discuss how I can contribute.")
        return " ".join(lines)

    def _draft_note(self, job: dict, matched: list[str], profile: HunterProfile) -> tuple[str, str]:
        """
        The note is built from a fixed template and the user's own matched skills only.
        An LLM was tried here, but in live testing it added experience the resume never
        mentioned (tasks, working styles), which must never go into an application.
        """
        return self._template_note(job, matched, profile.skill_evidence), "template"

    @staticmethod
    def _package_hash(job: dict, note: str) -> str:
        payload = json.dumps({"job_key": job["job_key"], "url": job["application_url"], "note": note}, sort_keys=True)
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def prepare(self, profile: HunterProfile, job_keys: list[str], permissions: set[Permission]) -> dict:
        self._require_apply(permissions)
        job_keys = list(dict.fromkeys(job_keys))
        if not job_keys:
            raise InvalidInputError("Pick at least one role.")
        if len(job_keys) > config.MAX_APPLICATIONS_PER_BATCH:
            raise InvalidInputError(f"Please pick at most {config.MAX_APPLICATIONS_PER_BATCH} roles at a time.")

        harness = self._harness(permissions)
        history = harness.call("check_application_history", profile_id=profile.profile_id)
        skills = set(profile.skills())
        to_draft, items = [], {}
        for key in job_keys:
            job = self.store.get_job(key)
            if job is None:
                raise InvalidInputError("One of those roles is no longer in Job Hunter's list. Please search again.")
            if key in history:
                items[key] = {"job_key": key, "title": job["title"], "company": job["company"],
                              "status": "already_applied",
                              "message": ALREADY_APPLIED if history[key] == APPLIED else ALREADY_STARTED}
                continue
            account = harness.call("check_employer_account", profile_id=profile.profile_id, company=job["company"])
            state = self.account_state(account)
            if state not in (REGISTER, SIGN_IN):
                items[key] = {"job_key": key, "title": job["title"], "company": job["company"], "status": state,
                              "apply_site": site_of(job["application_url"]),
                              "account": self._public_account(account),
                              "message": ACCOUNT_BLOCK_MESSAGES[state].format(company=job["company"])}
                continue
            match = job_matching_service.match_job(JobPosting(**job), skills, profile.target_role)
            to_draft.append((key, job, match, state))

        def draft(entry):
            key, job, match, state = entry
            return key, job, match, state, harness.call("draft_application_note", job=job,
                                                        matched=match["matched_skills"], profile=profile)

        with ThreadPoolExecutor(max_workers=max(1, len(to_draft))) as pool:
            drafted = list(pool.map(draft, to_draft))

        for key, job, match, state, (note, note_source) in drafted:
            package_hash = self._package_hash(job, note)
            self.store.save_prepared(profile.profile_id, job, package_hash, note)
            items[key] = {
                "job_key": key, "title": job["title"], "company": job["company"],
                "source_name": job["source_name"], "application_url": job["application_url"],
                "status": "ready", "fit_label": match["fit_label"],
                "account_step": state, "apply_site": site_of(job["application_url"]),
                "skills_you_bring": match["matched_skills"],
                "skills_you_cannot_show_yet": match["missing_skills"],
                "note": note, "note_source": note_source, "package_hash": package_hash,
            }

        ordered = [items[k] for k in job_keys]
        ready = [i for i in ordered if i["status"] == "ready"]
        return {
            "agent": AGENT_NAME, "step": "confirm",
            "items": ordered,
            "ready_count": len(ready),
            "question": ("Are you sure you want to apply to "
                         + ("this role" if len(ready) == 1 else "these roles")
                         + " matched to your resume?") if ready else None,
            "message": None if ready else (
                ALREADY_APPLIED if all(i["status"] == "already_applied" for i in ordered)
                else "Finish the account step for these roles first."),
            "options": ([{"id": "confirm_apply", "label": "Yes, apply"}] if ready else [])
                       + [{"id": "back", "label": "Go back"}],
            "trace": harness.trace,
        }

    # ---------------------------------------------------------- 5. approve
    def approve(self, profile_id: str, items: list[dict], confirmed: bool) -> dict:
        if not confirmed:
            raise InvalidInputError("Nothing was applied. Job Hunter needs a clear yes to continue.")
        if not items:
            raise InvalidInputError("There is nothing to confirm.")
        approved = []
        for item in items:
            row = self.store.get_application(profile_id, item["job_key"])
            if row and row["status"] in ACTIVE_STATES:
                raise ConflictError(ALREADY_APPLIED if row["status"] == APPLIED else ALREADY_STARTED)
            if not row or row["status"] != PREPARED or row["package_hash"] != item["package_hash"]:
                raise ConflictError("Something changed since you reviewed this. Please review and confirm again.")
            approved.append({"job_key": item["job_key"], "package_hash": item["package_hash"]})
        return {"agent": AGENT_NAME, "step": "approved", **self.store.create_approval(profile_id, approved)}

    # ------------------------------------------------------------ 6. apply
    def _hand_off(self, profile_id: str, job_key: str, package_hash: str) -> dict:
        row = self.store.get_application(profile_id, job_key)
        if row and row["status"] in ACTIVE_STATES:
            return {"job_key": job_key, "title": row["title"], "company": row["company"],
                    "status": "already_applied",
                    "message": ALREADY_APPLIED if row["status"] == APPLIED else ALREADY_STARTED}
        if not row or row["status"] != PREPARED or row["package_hash"] != package_hash:
            return {"job_key": job_key, "status": "changed",
                    "message": "This changed after you confirmed, so it was not applied. Please review it again."}
        state = self.account_state(self.store.get_account(profile_id, row["company"]))
        if state not in (REGISTER, SIGN_IN):   # e.g. marked breached after the yes
            return {"job_key": job_key, "title": row["title"], "company": row["company"], "status": state,
                    "message": ACCOUNT_BLOCK_MESSAGES[state].format(company=row["company"])}
        outcome = self.submitter.submit(dict(row), row["note"])
        if outcome["outcome"] == "submitted":      # only an authorised provider integration can report this
            self.store.set_status(profile_id, job_key, APPLIED, only_from=(PREPARED,))
            status, message = "applied", "Application submitted."
        else:
            if not self.store.set_status(profile_id, job_key, HANDED_OFF, only_from=(PREPARED,)):
                return {"job_key": job_key, "title": row["title"], "company": row["company"],
                        "status": "already_applied", "message": ALREADY_STARTED}
            status = "handed_off"
            message = HANDOFF_MESSAGES[state]
        return {"job_key": job_key, "title": row["title"], "company": row["company"],
                "source_name": row["source_name"], "application_url": row["application_url"],
                "apply_site": site_of(row["application_url"]), "account_step": state,
                "note": row["note"], "status": status, "message": message}

    def apply(self, profile_id: str, approval_id: str, permissions: set[Permission]) -> dict:
        self._require_apply(permissions)
        items = self.store.consume_approval(profile_id, approval_id)
        if items is None:
            raise InvalidInputError("That confirmation has expired or was already used. Please confirm again.")
        harness = self._harness(permissions)
        results = [harness.call("hand_off_application", profile_id=profile_id, **item) for item in items]
        handed = sum(1 for r in results if r["status"] == "handed_off")
        return {
            "agent": AGENT_NAME, "step": "done", "results": results,
            "message": ("Nothing has been sent on your behalf. Finish each application on its official page."
                        if handed else "Nothing new was applied."),
            # Case 3: once an application is on its way, offer to start preparing for it.
            "next_question": PREPARE_QUESTION.format(what="this role" if handed == 1 else "these roles")
                             if handed else None,
            "options": ([{"id": "start_preparing", "label": "Yes, start preparing"}] if handed else [])
                       + [{"id": "view_applications", "label": "See my applications"},
                          {"id": "search_again", "label": "Find more roles"}],
            "trace": harness.trace,
        }

    # -------------------------------------------------------------- ledger
    def applications(self, profile_id: str) -> dict:
        rows = self.store.list_applications(profile_id)
        return {"applications": [
            {"job_key": r["job_key"], "title": r["title"], "company": r["company"], "source_name": r["source_name"],
             "application_url": r["application_url"], "note": r["note"], "status": r["status"],
             "status_label": "Applied" if r["status"] == APPLIED else "Waiting for you to submit",
             "updated_at": r["updated_at"]}
            for r in rows
        ]}

    def mark_submitted(self, profile_id: str, job_key: str) -> dict:
        if not self.store.set_status(profile_id, job_key, APPLIED, only_from=(HANDED_OFF,)):
            row = self.store.get_application(profile_id, job_key)
            if row and row["status"] == APPLIED:
                raise ConflictError(ALREADY_APPLIED)
            raise InvalidInputError("That application is not waiting to be submitted.")
        return self.applications(profile_id)

    def cancel(self, profile_id: str, job_key: str) -> dict:
        """The user did not go through with it; the role can be applied to again later."""
        if not self.store.set_status(profile_id, job_key, CANCELLED, only_from=(HANDED_OFF, PREPARED)):
            raise InvalidInputError("Only an application that has not been submitted can be removed.")
        return self.applications(profile_id)
