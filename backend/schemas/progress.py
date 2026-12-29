"""Request schemas for the progress tracker."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from schemas.job_hunter import ProfileId


class ProfileSync(BaseModel):
    """The browser's whole profile. Skill names only: never resume text."""

    profile_id: str = ProfileId
    skills: list[str] = Field(default_factory=list, max_length=300)
    evidence: dict[str, str] = Field(default_factory=dict)
    learned: list[str] = Field(default_factory=list, max_length=300)
    target_role: str | None = Field(default=None, max_length=200)
    stage: str | None = Field(default=None, max_length=40,
                              description="Plan stage name (e.g. 'Developing'); omit when unknown.")


class ActivityReport(BaseModel):
    """Only the event kind: never the resume, the file name or the question asked."""

    profile_id: str = ProfileId
    kind: Literal["resume_uploaded", "assistant_asked"]
