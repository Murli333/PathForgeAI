"""
Job Hunter endpoints. One endpoint per step, so the UI can ask the user to
choose before each one. Permissions and the safety-check outcome travel with
every request and are enforced in the agent, not just in the UI.
"""

from functools import lru_cache

import httpx
from fastapi import APIRouter, Depends, Query

from agents.harness import parse_permissions
from agents.job_hunter_agent import HunterProfile, JobHunterAgent
from core.exceptions import ServiceUnavailableError
from integrations.job_sources.base import USER_AGENT
from integrations.llm.client import get_llm_client
from repositories.application_store import ApplicationStore
from schemas.job_hunter import (
    AccountRequest,
    ApplicationAction,
    ApplyRequest,
    ApproveRequest,
    FindRequest,
    ForgetAccountRequest,
    PrepareRequest,
    ProfileOnly,
    PwnedRangeRequest,
)
from services.job_discovery_service import JobDiscoveryService

router = APIRouter(prefix="/job-hunter", tags=["job hunter"])


@lru_cache(maxsize=1)
def _agent() -> JobHunterAgent:
    return JobHunterAgent(store=ApplicationStore(), discovery=JobDiscoveryService(), llm=get_llm_client())


def get_job_hunter() -> JobHunterAgent:
    return _agent()


def _profile(request: FindRequest) -> HunterProfile:
    return HunterProfile(
        profile_id=request.profile_id, target_role=request.target_role,
        current_skills=request.current_skills, skill_evidence=request.skill_evidence,
    )


@router.get("/info")
def info():
    return JobHunterAgent.info()


@router.post("/find")
def find(request: FindRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.find(_profile(request), parse_permissions(request.permissions))


@router.post("/prepare")
def prepare(request: PrepareRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.prepare(_profile(request), request.job_keys, parse_permissions(request.permissions))


@router.post("/approve")
def approve(request: ApproveRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.approve(request.profile_id, [i.model_dump() for i in request.items], request.confirmed)


@router.post("/apply")
def apply(request: ApplyRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.apply(request.profile_id, request.approval_id, parse_permissions(request.permissions))


@router.get("/applications")
def applications(profile_id: str = Query(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$"),
                 agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.applications(profile_id)


@router.post("/applications/mark-submitted")
def mark_submitted(request: ApplicationAction, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.mark_submitted(request.profile_id, request.job_key)


@router.post("/applications/cancel")
def cancel(request: ApplicationAction, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.cancel(request.profile_id, request.job_key)


@router.post("/applications/clear")
def clear(request: ProfileOnly, agent: JobHunterAgent = Depends(get_job_hunter)):
    """Forget everything stored for this browser profile (used by 'Clear my data')."""
    return {"removed": agent.store.delete_profile(request.profile_id)}


@router.get("/accounts")
def accounts(profile_id: str = Query(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$"),
             agent: JobHunterAgent = Depends(get_job_hunter)):
    """Employers this profile has an account with, and when each password last passed the check."""
    return agent.accounts(profile_id)


@router.post("/accounts")
def save_account(request: AccountRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    """Remember the account answer (and check outcome) for the employer behind a job. Never a password."""
    return agent.set_account(request.profile_id, request.job_key, request.has_account, request.check)


@router.post("/accounts/forget")
def forget_account(request: ForgetAccountRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.forget_account(request.profile_id, request.employer)


@router.post("/security/pwned-range")
def pwned_range(request: PwnedRangeRequest):
    """
    Breach check with k-anonymity (Have I Been Pwned "range" API).

    The browser hashes the password (SHA-1) and sends only the first 5 of 40
    hex characters. This endpoint returns every breached hash ending that
    shares the prefix (several hundred); the browser looks for its own ending
    locally. Neither this server nor the breach service ever sees the password
    or its full hash. POST keeps even the prefix out of access logs.
    """
    try:
        response = httpx.get(
            f"https://api.pwnedpasswords.com/range/{request.prefix.upper()}",
            headers={"User-Agent": USER_AGENT, "Add-Padding": "true"}, timeout=10,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise ServiceUnavailableError("The breach-check service is not reachable right now.") from exc
    return {"suffixes": [line.strip() for line in response.text.splitlines() if line.strip()]}
