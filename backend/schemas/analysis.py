"""Request/response schemas for skill-gap, roadmap, resilience and role matching."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    target_role: str = Field(min_length=1)
    current_skills: list[str] = Field(default_factory=list)


class RoadmapRequest(BaseModel):
    target_role: str = Field(min_length=1)
    current_skills: list[str] = Field(default_factory=list)
    max_skills: int = Field(default=15, ge=1, le=100)


class ResilienceRequest(BaseModel):
    skills: list[str] = Field(min_length=1, max_length=200)


class RoleMatchRequest(BaseModel):
    current_skills: list[str] = Field(default_factory=list, max_length=300)
    resume_text: str | None = Field(default=None, max_length=50_000)
    top_k: int = Field(default=10, ge=1, le=500)
    use_semantic: bool = True
    min_role_jobs: int = Field(default=10, ge=5, le=200,
                               description="Ignore roles built from fewer postings (5 = include all).")
    skill_evidence: dict[str, Literal["demonstrated", "certified", "listed", "mentioned"]] | None = Field(
        default=None, description="Optional {skill: evidence_strength} from /resume/parse.")


class RoleMatch(BaseModel):
    rank: int
    role: str
    fit_label: str
    match_score: float
    skill_coverage_pct: float
    evidence_weighted_coverage_pct: float
    semantic_similarity_pct: float | None
    core_coverage_pct: float | None
    core_skill_count: int
    core_matched_count: int
    matched_skill_count: int
    required_skill_count: int
    matched_skills: list[str]
    missing_core_skills: list[str]
    role_job_count: int
    low_sample: bool
    match_reasons: list[str]


class RoleMatchResponse(BaseModel):
    current_skill_count: int
    roles_evaluated: int
    min_role_jobs: int
    semantic_used: bool
    evidence_weighting_used: bool
    evidence_weights: dict[str, float] | None
    weights: dict[str, float]
    note: str | None
    roles: list[RoleMatch]
    caveat: str
