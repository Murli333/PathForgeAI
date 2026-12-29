"""
Job Hunter endpoints. One endpoint per step, so the UI can ask the user to
choose before each one. Permissions travel with every request and are
enforced in the agent, not just in the UI.
"""

from functools import lru_cache

from fastapi import APIRouter, Depends, Query

from agents.harness import parse_permissions
from agents.job_hunter_agent import HunterProfile, JobHunterAgent
from integrations.llm.client import get_llm_client
from repositories.application_store import ApplicationStore
from routers.progress import get_progress_store
from schemas.job_hunter import ApplicationAction, FindRequest, ProfileOnly, QueueAction, QueueRequest
from services.job_discovery_service import JobDiscoveryService

router = APIRouter(prefix="/job-hunter", tags=["job hunter"])
PROFILE_QUERY = Query(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")


@lru_cache(maxsize=1)
def _agent() -> JobHunterAgent:
    return JobHunterAgent(store=ApplicationStore(), discovery=JobDiscoveryService(), llm=get_llm_client(),
                          activity=get_progress_store().log_event)


def get_job_hunter() -> JobHunterAgent:
    return _agent()


def _profile(request: FindRequest) -> HunterProfile:
    return HunterProfile(
        profile_id=request.profile_id, target_role=request.target_role,
        current_skills=request.current_skills, skill_evidence=request.skill_evidence,
    )


@router.get("/info")
def info(agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.info()


@router.post("/find")
def find(request: FindRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.find(_profile(request), parse_permissions(request.permissions), request.region)


@router.post("/queue")
def add_to_queue(request: QueueRequest, agent: JobHunterAgent = Depends(get_job_hunter)):
    """The user's yes to "Apply to these jobs?": queue them, one site at a time."""
    return agent.queue_jobs(HunterProfile(profile_id=request.profile_id), request.job_keys,
                            parse_permissions(request.permissions), request.confirmed)


@router.get("/queue")
def queue(profile_id: str = PROFILE_QUERY, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.queue(profile_id)


@router.post("/queue/open")
def open_job(request: QueueAction, agent: JobHunterAgent = Depends(get_job_hunter)):
    """The user's yes to "Open this job's site?". The browser opens it; the user applies there."""
    return agent.open_job(request.profile_id, request.job_key, parse_permissions(request.permissions))


@router.post("/queue/skip")
def skip(request: ApplicationAction, agent: JobHunterAgent = Depends(get_job_hunter)):
    return agent.skip(request.profile_id, request.job_key)


@router.get("/applications")
def applications(profile_id: str = PROFILE_QUERY, agent: JobHunterAgent = Depends(get_job_hunter)):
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
