"""
Agent endpoints.

The agent is supplied through FastAPI dependency injection (Depends): the
endpoint asks for "a RoadmapAgent" and FastAPI calls get_roadmap_agent() to
build it. Tests replace that function (app.dependency_overrides) with one
that returns an agent using a fake LLM, so no real API call is ever made.
"""

from functools import lru_cache

from fastapi import APIRouter, Depends, File, Form, UploadFile

from agents.career_chat_agent import CareerChatAgent
from agents.roadmap_agent import RoadmapAgent
from integrations.llm.client import LLMClient, get_llm_client
from routers.resume import read_upload
from schemas.agent import ChatRequest, ChatResponse, RoadmapAgentRequest, RoadmapAgentResponse
from services.resume_service import build_resume_profile, parse_resume, public_profile
from tools.career_tools import ChatContext

router = APIRouter(prefix="/agents", tags=["agents"])


@lru_cache(maxsize=1)
def _llm() -> LLMClient | None:
    return get_llm_client()


def get_roadmap_agent() -> RoadmapAgent:
    return RoadmapAgent(llm=_llm())


def get_chat_agent() -> CareerChatAgent:
    return CareerChatAgent(llm=_llm())


@router.post("/chat", response_model=ChatResponse)
def chat_endpoint(request: ChatRequest, agent: CareerChatAgent = Depends(get_chat_agent)):
    """Career Copilot: one conversational turn, grounded in PathForge tools."""
    return agent.chat(
        message=request.message,
        history=[t.model_dump() for t in request.history],
        context=ChatContext(target_role=request.target_role, current_skills=request.current_skills),
        plain_language=request.plain_language,
    )


@router.post("/roadmap", response_model=RoadmapAgentResponse)
def roadmap_agent_endpoint(request: RoadmapAgentRequest, agent: RoadmapAgent = Depends(get_roadmap_agent)):
    """Roadmap from a skill list and/or pasted resume text."""
    profile = build_resume_profile(request.resume_text) if request.resume_text else None
    # Evidence from an earlier /resume/parse call lets matching weigh shown vs. listed skills
    # without the resume itself being sent again.
    evidence_profile = profile or (
        {"skills": [{"skill": s, "evidence_strength": e} for s, e in request.skill_evidence.items()]}
        if request.skill_evidence else None
    )
    result = agent.run(
        current_skills=request.current_skills,
        target_role=request.target_role,
        resume_profile=evidence_profile,
        max_skills=request.max_skills,
        top_roles=request.top_roles,
        use_llm=request.use_llm,
        plain_language=request.plain_language,
    )
    result["resume_profile"] = public_profile(profile) if profile else None
    return result


@router.post("/roadmap/upload", response_model=RoadmapAgentResponse)
def roadmap_agent_upload_endpoint(
    file: UploadFile = File(..., description="PDF or DOCX resume"),
    target_role: str | None = Form(default=None),
    current_skills: str = Form(default="", description="Optional extra skills, comma-separated"),
    max_skills: int = Form(default=15, ge=1, le=100),
    top_roles: int = Form(default=5, ge=1, le=20),
    use_llm: bool = Form(default=True),
    agent: RoadmapAgent = Depends(get_roadmap_agent),
):
    """Full pipeline from an uploaded resume: parse -> match roles -> gap -> roadmap -> explanation."""
    profile = parse_resume(file.filename, file.content_type, read_upload(file))
    extra = [s for s in current_skills.split(",") if s.strip()]
    result = agent.run(
        current_skills=extra,
        target_role=target_role,
        resume_profile=profile,
        max_skills=max_skills,
        top_roles=top_roles,
        use_llm=use_llm,
    )
    result["resume_profile"] = public_profile(profile)
    return result
