"""
Progress tracker endpoints: keep each browser profile's plan in the database
and report the journey (what was learned and when) in plain terms.
"""

from functools import lru_cache

from fastapi import APIRouter, Depends, Path, Query

from repositories.application_store import ApplicationStore
from repositories.progress_store import CATEGORIES, ProgressStore
from schemas.progress import ActivityReport, ProfileSync

router = APIRouter(prefix="/progress", tags=["progress"])

PROFILE_ID = Path(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")


@lru_cache(maxsize=1)
def _store() -> ProgressStore:
    return ProgressStore()


def get_progress_store() -> ProgressStore:
    return _store()


@router.post("/profile")
def sync_profile(request: ProfileSync, store: ProgressStore = Depends(get_progress_store)):
    """Save the profile; returns what changed as plain events."""
    events = store.save_profile(
        request.profile_id, request.skills, request.evidence, request.learned, request.target_role, request.stage
    )
    return {"saved": True, "events": events}


@router.post("/activity")
def report_activity(request: ActivityReport, store: ProgressStore = Depends(get_progress_store)):
    """The browser reports one of the few things only it sees (a resume upload, an assistant question)."""
    return store.log_event(request.profile_id, request.kind)


@router.get("/{profile_id}/activity")
def activity(profile_id: str = PROFILE_ID,
             category: str | None = Query(default=None, pattern="^(" + "|".join(CATEGORIES) + ")$"),
             store: ProgressStore = Depends(get_progress_store)):
    """The user's full activity record, newest first."""
    return store.activity(profile_id, category)


@router.get("/{profile_id}")
def journey(profile_id: str = PROFILE_ID, store: ProgressStore = Depends(get_progress_store)):
    """Profile plus journey: learned skills, active days, stage history and a timeline."""
    return store.journey(profile_id)


@router.delete("/{profile_id}")
def forget(profile_id: str = PROFILE_ID, store: ProgressStore = Depends(get_progress_store)):
    """'Start over and clear my data': removes the profile, its history and its applications."""
    removed = store.delete_profile(profile_id)
    applications = ApplicationStore(store.path).delete_profile(profile_id)
    return {"removed": removed, "applications_removed": applications}
