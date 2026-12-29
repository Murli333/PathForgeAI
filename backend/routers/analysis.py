"""
HTTP layer for deterministic career analysis.

Routers only translate HTTP <-> Python: validate the request with Pydantic,
call one service, return its result. Errors raised by services
(core.exceptions) are turned into HTTP status codes in main.py.

FastAPI runs plain `def` endpoints in a worker thread pool, so CPU-bound
work here (pandas, embeddings) does not block the event loop.
"""

from fastapi import APIRouter, Query

from core import data_store

from schemas.analysis import (
    AnalyzeRequest,
    ResilienceRequest,
    RoadmapRequest,
    RoleMatchRequest,
    RoleMatchResponse,
)
from services.analysis_services import analyze_skills
from services.resilience_service import profile_resilience, skill_resilience
from services.roadmap_services import generate_roadmap
from services.role_matching_service import match_roles
from services.skill_extraction import display_skill

router = APIRouter(tags=["analysis"])


@router.post("/analyze")
def analyze_endpoint(request: AnalyzeRequest):
    return analyze_skills(target_role=request.target_role, current_skills=request.current_skills)


@router.post("/roadmap")
def roadmap_endpoint(request: RoadmapRequest):
    return generate_roadmap(
        target_role=request.target_role,
        current_skills=request.current_skills,
        max_skills=request.max_skills,
    )


@router.post("/resilience")
def resilience_endpoint(request: ResilienceRequest):
    return profile_resilience(request.skills)


@router.post("/roles/match", response_model=RoleMatchResponse)
def match_roles_endpoint(request: RoleMatchRequest):
    return match_roles(
        current_skills=request.current_skills,
        resume_text=request.resume_text,
        top_k=request.top_k,
        use_semantic=request.use_semantic,
        min_role_jobs=request.min_role_jobs,
        skill_evidence=request.skill_evidence,
    )


@router.get("/skills/trending")
def trending_skills(limit: int = Query(default=24, ge=1, le=60)):
    """The technical skills most often asked for across all postings (soft skills left out), with plain labels."""
    demand = data_store.load_skill_demand()
    demand = demand[demand["category"].astype(str).str.casefold() != "soft skills"]
    top = demand.sort_values("job_count", ascending=False).head(limit)
    out = []
    for row in top.itertuples():
        info = skill_resilience(row.skill)
        out.append({"skill": row.skill, "name": display_skill(row.skill), "category": row.category,
                    "outlook_label": info.get("outlook_label"), "ai_label": info.get("ai_label")})
    return {"skills": out}
