"""Schemas for the Roadmap Agent."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from schemas.analysis import RoleMatchResponse
from schemas.resume import ResumeProfile


class RoadmapAgentRequest(BaseModel):
    current_skills: list[str] = Field(default_factory=list, max_length=300)
    target_role: str | None = Field(default=None, description="Leave empty to use the best-matching role.")
    resume_text: str | None = Field(default=None, max_length=50_000,
                                    description="Optional plain-text resume; skills are extracted from it.")
    skill_evidence: dict[str, str] = Field(default_factory=dict,
                                           description="Optional {skill: evidence_strength} from /resume/parse.")
    max_skills: int = Field(default=15, ge=1, le=100)
    top_roles: int = Field(default=5, ge=1, le=20)
    use_llm: bool = True
    plain_language: bool = Field(default=False, description="Number-free summary for at-a-glance screens.")


class CoRequested(BaseModel):
    skill: str
    share_pct: float
    postings: int


class RoadmapItem(BaseModel):
    step: int
    skill: str
    importance_label: str
    plain_reason: str
    category: str | None
    phase: str
    requirement_level: str
    role_demand_pct: float
    priority_score: float
    market_demand_pct: float | None
    transferability_pct: float | None
    roles_requiring_skill: int | None
    ai_exposure_classification: str | None
    ai_exposure_score: float | None
    exposure_status: str
    resilience_score: float | None
    builds_on: list[CoRequested]
    reason: str
    estimated_duration: str | None
    learning_resources: list[str]


class WhereYouStand(BaseModel):
    core_status: str
    stage_index: int
    stage_count: int
    readiness_pct: float
    core_coverage_pct: float | None
    core_matched_count: int
    core_skill_count: int
    matched_skill_count: int
    required_skill_count: int
    stage: str
    guidance: str
    threshold_pct: float


class QuickWin(BaseModel):
    skill: str
    builds_on: CoRequested


class Strength(BaseModel):
    skill: str
    requirement_level: str
    role_demand_pct: float
    evidence_strength: str


class Phase(BaseModel):
    phase: str
    skills: list[str]


class TraceStep(BaseModel):
    step: str
    status: str
    duration_ms: float
    detail: str | None = None


class RoadmapAgentResponse(BaseModel):
    target_role: str
    target_role_source: str
    profile_skills: list[str]
    where_you_stand: WhereYouStand
    start_here: RoadmapItem | None
    quick_wins: list[QuickWin]
    strengths: list[Strength]
    strengths_needing_evidence: list[str]
    roadmap_steps: int
    roadmap: list[RoadmapItem]
    phases: list[Phase]
    relevant_roles: RoleMatchResponse
    current_skill_resilience: dict
    narrative: str
    narrative_source: str
    narrative_note: str | None
    trace: list[TraceStep]
    limitations: list[str]
    resume_profile: ResumeProfile | None = None


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=6000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=30,
                                    description="Earlier turns, oldest first (the backend keeps no chat state).")
    target_role: str | None = Field(default=None, max_length=200)
    current_skills: list[str] = Field(default_factory=list, max_length=300)
    plain_language: bool = False


class ToolCallInfo(BaseModel):
    name: str
    args: dict[str, Any]
    status: str
    duration_ms: float | None = None


class ChatResponse(BaseModel):
    reply: str
    follow_ups: list[str]
    tool_calls: list[ToolCallInfo]
    source: str
    note: str | None
    duration_ms: float
