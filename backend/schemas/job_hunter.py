"""Request schemas for the Job Hunter agent. None of them carry a password or form data, by design."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ProfileId = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$",
                  description="Random id kept in the browser; it only separates one browser profile from another.")
JobKey = Field(min_length=3, max_length=200)
Region = Literal["india", "abroad", "both"]


class HunterBase(BaseModel):
    profile_id: str = ProfileId
    permissions: list[str] = Field(default_factory=list, max_length=10)


class FindRequest(HunterBase):
    target_role: str | None = Field(default=None, max_length=200)
    current_skills: list[str] = Field(default_factory=list, max_length=300)
    skill_evidence: dict[str, str] = Field(default_factory=dict)
    region: Region = Field(default="india", description="Where to look: India (default), abroad, or both.")


class QueueRequest(HunterBase):
    job_keys: list[str] = Field(min_length=1, max_length=20)
    confirmed: bool = Field(description="Must be true: the user's explicit yes to 'Apply to these jobs?'.")


class QueueAction(HunterBase):
    job_key: str = JobKey


class ApplicationAction(BaseModel):
    profile_id: str = ProfileId
    job_key: str = JobKey


class ProfileOnly(BaseModel):
    profile_id: str = ProfileId
